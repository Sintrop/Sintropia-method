import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { format } from 'date-fns';
import { AreaDBProps } from '../types/database';
import { CoordinateProps } from '../types/regenerator';
import {
  InspectorInputs,
  SatelliteData,
  STEPS,
  StepProgress,
  collectSatelliteData,
  computeResult,
} from '../services/satellite/analysis';
import { ringFromCoordinates } from '../services/satellite/geometry';
import { buildDataImages, buildMosaicImages } from '../services/satellite/reportImages';
import { ReportImages } from '../services/satellite/report';
import { SatelliteMeta, satelliteStorage } from '../services/satellite/storage';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const DEFAULT_INPUTS: InspectorInputs = {
  plots: [],
  remainderName: 'Área inteira',
  remainderClass: 4,
  biodiversityLevel: 2,
};

/** Zones were once called "talhões"; names saved back then follow the current wording. */
function renameLegacyPlots(inputs: InspectorInputs): InspectorInputs {
  const rename = (name: string) =>
    name.replace(/\btalh(?:ões|oes)\b/gi, 'Zonas').replace(/\btalh(?:ão|ao)\b/gi, 'Zona');
  return { ...inputs, plots: inputs.plots.map(p => ({ ...p, name: rename(p.name) })), remainderName: rename(inputs.remainderName) };
}

export function regeneratorIdKey(address?: string) {
  return `regenerator-id-${(address ?? '').toLowerCase()}`;
}

/** State of a satellite inspection: collected data, report images and the inspector's choices. */
export function useSatelliteInspection(area: AreaDBProps | undefined) {
  const [loaded, setLoaded] = useState(false);
  const [data, setData] = useState<SatelliteData | null>(null);
  const [images, setImages] = useState<ReportImages | null>(null);
  const [inputs, setInputsState] = useState<InspectorInputs>(DEFAULT_INPUTS);
  const [meta, setMeta] = useState<SatelliteMeta | null>(null);
  const [steps, setSteps] = useState<StepProgress[]>([]);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const areaId = area?.id;
  const saveTimer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    if (!area) return;
    let alive = true;
    (async () => {
      const [d, img, inp, m] = await Promise.all([
        satelliteStorage.loadData(area.id),
        satelliteStorage.loadImages(area.id),
        satelliteStorage.loadInputs(area.id),
        satelliteStorage.loadMeta(area.id),
      ]);
      let currentMeta = m;
      if (!currentMeta) {
        const id = await AsyncStorage.getItem(regeneratorIdKey(area.regeneratorAddress));
        currentMeta = {
          regeneratorId: id ? Number(id) : undefined,
          regeneratorName: area.name,
          regeneratorAddress: area.regeneratorAddress,
        };
        await satelliteStorage.saveMeta(area.id, currentMeta);
      }
      if (!alive) return;
      setData(d);
      setImages(img);
      if (inp) setInputsState(renameLegacyPlots(inp));
      setMeta(currentMeta);
      setLoaded(true);
    })();
    return () => {
      alive = false;
    };
    // reload only when another area is opened, not when the same row is fetched again
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [area?.id]);

  const setInputs = useCallback(
    (next: InspectorInputs) => {
      setInputsState(next);
      if (areaId === undefined) return;
      clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => satelliteStorage.saveInputs(areaId, next), 300);
    },
    [areaId],
  );

  const collect = useCallback(async () => {
    if (!area || running) return;
    setRunning(true);
    setError(null);
    setSteps(STEPS.map(key => ({ key, status: 'pending' })));
    try {
      const ring = ringFromCoordinates(JSON.parse(area.coordinates) as CoordinateProps[]);
      let mosaicImages: Pick<ReportImages, 'vhr' | 'location'> | null = null;
      const collected = await collectSatelliteData(
        ring,
        area.size,
        format(new Date(), 'yyyy-MM-dd'),
        p => setSteps(prev => prev.map(s => (s.key === p.key ? p : s))),
        async mosaic => {
          // the mosaic is too large to keep, so its images are made right away
          mosaicImages = await buildMosaicImages(ring, mosaic);
        },
      );
      const finalImages: ReportImages | null = mosaicImages
        ? { ...(mosaicImages as Pick<ReportImages, 'vhr' | 'location'>), ...(await buildDataImages(collected).catch(() => ({}))) }
        : null;
      await satelliteStorage.saveData(area.id, collected);
      if (finalImages) await satelliteStorage.saveImages(area.id, finalImages);
      setData(collected);
      setImages(finalImages);
    } catch (e: any) {
      console.warn('Satellite collection failed', e);
      setError(String(e?.message ?? e));
    } finally {
      setRunning(false);
    }
  }, [area, running]);

  const result = useMemo(() => (data ? computeResult(data, inputs) : null), [data, inputs]);

  return { loaded, data, images, inputs, setInputs, meta, steps, running, error, collect, result };
}
