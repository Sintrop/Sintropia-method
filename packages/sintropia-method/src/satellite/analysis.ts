import type { Feature, MultiPolygon, Polygon } from 'geojson';
import {
  AreaClass,
  BiodiversityLevel,
  CARBON_KG_PER_TREE,
  CHANGE_ALERT,
  CLASS_FACTORS,
  FISHER_ALPHAS,
  METHOD_VERSION,
  fisherSpecies,
  indexPoints,
} from './era';
import { analyzeCrowns } from './crowns';
import {
  Bounds,
  LonLat,
  Ring,
  areaM2,
  expandBounds,
  centroid,
  clipPolygon,
  contains,
  difference,
  polygonFeature,
  ringBounds,
  union,
} from './geometry';
import { Mosaic, downloadMosaic, imageMetadata, ImageMetadata } from './highResolution';
import {
  CanopyResult,
  FireResult,
  LandCoverResult,
  ReliefResult,
  TemperatureResult,
  biome,
  canopyHeight,
  fireHistory,
  landCover,
  relief,
  surfaceTemperature,
} from './indicators';
import { S2History, S2Window, history, loadScenes, sceneImages, windowStats, yearlyScenes } from './sentinel2';

export type StepKey =
  | 'highResolution'
  | 'crowns'
  | 'sentinel2'
  | 'fire'
  | 'temperature'
  | 'canopy'
  | 'context';

export const STEPS: StepKey[] = [
  'highResolution',
  'crowns',
  'sentinel2',
  'fire',
  'temperature',
  'canopy',
  'context',
];

export type StepStatus = 'pending' | 'running' | 'done' | 'error';

export interface StepProgress {
  key: StepKey;
  status: StepStatus;
  /** 0..1 while running. */
  progress?: number;
  error?: string;
}

/** Everything the satellites give about the area: fetched once per inspection. */
export interface SatelliteData {
  version: string;
  createdAt: string;
  today: string;
  ring: Ring;
  declaredAreaM2: number;
  geodesicAreaM2: number;
  highResolution: ImageMetadata & {
    zoom: number;
    pixelM: number;
    width: number;
    height: number;
    left: number;
    top: number;
    resolution: number;
  };
  crowns: {
    list: LonLat[];
    pixels: [number, number][];
    crownAreaM2: number;
    vegetationAreaM2: number;
    polygonAreaM2: number;
    cover: number;
  };
  sentinel2?: {
    now: S2Window | null;
    atHighResolution: S2Window | null;
    history: S2History | null;
    series: [string, number][];
    lastScene: { date: string; bounds: Bounds; trueColor: string; ndvi: string } | null;
    /** One clear pass per year, the closest to 1 August (dry season), to show how the area changed. */
    yearly?: { year: number; date: string; bounds: Bounds; trueColor: string; ndvi: string }[];
  };
  fire?: FireResult;
  temperature?: TemperatureResult;
  canopy?: CanopyResult;
  landCover?: LandCoverResult;
  relief?: ReliefResult;
  biome?: string | null;
  errors: Partial<Record<StepKey, string>>;
}

/** Zone drawn by the inspector over the high resolution image. */
export interface Plot {
  id: string;
  name: string;
  areaClass: AreaClass;
  ring: Ring;
}

export interface InspectorInputs {
  plots: Plot[];
  remainderName: string;
  remainderClass: AreaClass;
  biodiversityLevel: BiodiversityLevel;
}

export interface PlotResult {
  id: string;
  name: string;
  areaClass: AreaClass;
  factor: number;
  areaM2: number;
  crowns: number;
  trees: number;
  remainder: boolean;
  /** Part of the area that counts for this zone (inside the area, minus the zones drawn before it). */
  shape: Feature<Polygon | MultiPolygon> | null;
}

export interface SatelliteResult {
  plots: PlotResult[];
  /** Index in `plots` of the zone each crown was counted in. */
  crownPlot: number[];
  crowns: number;
  trees: number;
  alpha: number;
  species: number;
  speciesCappedByTrees: boolean;
  carbonT: number;
  score: { trees: number; species: number; total: number };
  change: { gain: boolean; loss: boolean; imageAgeMonths: number | null; oldImage: boolean };
}

function monthsBetween(a: string, b: string): number {
  const [ya, ma] = a.split('-').map(Number);
  const [yb, mb] = b.split('-').map(Number);
  return (yb - ya) * 12 + (mb - ma);
}

function shiftDays(iso: string, days: number) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Downloads and processes every satellite source for the area. The high
 * resolution image and the crown count are required; the other sources
 * are optional and their failures are recorded in `errors`.
 */
export async function collectSatelliteData(
  ring: Ring,
  declaredAreaM2: number,
  today: string,
  onStep: (p: StepProgress) => void,
  onMosaic?: (m: Mosaic) => Promise<void> | void,
): Promise<SatelliteData> {
  const errors: SatelliteData['errors'] = {};
  const report = (key: StepKey, status: StepStatus, extra: Partial<StepProgress> = {}) =>
    onStep({ key, status, ...extra });

  report('highResolution', 'running');
  const mosaic = await downloadMosaic(ring, (done, total) =>
    report('highResolution', 'running', { progress: done / total }),
  );
  const metadata = await imageMetadata(centroid(ring));
  await onMosaic?.(mosaic);
  report('highResolution', 'done');

  report('crowns', 'running');
  await new Promise(r => setTimeout(r, 30));
  const crowns = analyzeCrowns(mosaic, ring);
  report('crowns', 'done');

  const data: SatelliteData = {
    version: METHOD_VERSION,
    createdAt: new Date().toISOString(),
    today,
    ring,
    declaredAreaM2,
    geodesicAreaM2: areaM2(polygonFeature(ring)),
    highResolution: {
      ...metadata,
      zoom: mosaic.zoom,
      pixelM: mosaic.pixelM,
      width: mosaic.width,
      height: mosaic.height,
      left: mosaic.left,
      top: mosaic.top,
      resolution: mosaic.resolution,
    },
    crowns: {
      list: crowns.crowns,
      pixels: crowns.crownPixels,
      crownAreaM2: crowns.crownAreaM2,
      vegetationAreaM2: crowns.vegetationAreaM2,
      polygonAreaM2: crowns.polygonAreaM2,
      cover: crowns.crownCover,
    },
    errors,
  };

  async function optional(key: StepKey, run: () => Promise<void>) {
    report(key, 'running');
    try {
      await run();
      report(key, 'done');
    } catch (e: any) {
      errors[key] = String(e?.message ?? e);
      report(key, 'error', { error: errors[key] });
    }
  }

  await optional('sentinel2', async () => {
    const vhrDate = metadata.date ?? today;
    const start = shiftDays(vhrDate, -365) < '2018-01-01' ? shiftDays(vhrDate, -365) : '2018-01-01';
    const { scenes, items } = await loadScenes(ring, start, today, (done, total) =>
      report('sentinel2', 'running', { progress: done / total }),
    );
    const last = scenes[scenes.length - 1];
    const lastItem = last ? items.find(i => i.id === last.itemId) : undefined;
    data.sentinel2 = {
      now: windowStats(scenes, today),
      atHighResolution: windowStats(scenes, vhrDate),
      history: history(scenes, today),
      series: scenes.map(s => [s.date, s.ndviMedian]),
      lastScene: lastItem ? { date: last.date, ...sceneImages(lastItem, expandBounds(ringBounds(ring), 60)) } : null,
      yearly: yearlyScenes(scenes).flatMap(scene => {
        const item = items.find(i => i.id === scene.itemId);
        return item
          ? [{ year: Number(scene.date.slice(0, 4)), date: scene.date, ...sceneImages(item, expandBounds(ringBounds(ring), 60)) }]
          : [];
      }),
    };
  });
  await optional('fire', async () => {
    data.fire = await fireHistory(ring, today, (done, total) =>
      report('fire', 'running', { progress: done / total }),
    );
  });
  await optional('temperature', async () => {
    data.temperature = await surfaceTemperature(ring, today);
  });
  await optional('canopy', async () => {
    data.canopy = await canopyHeight(ring);
  });
  await optional('context', async () => {
    data.biome = biome(ring);
    const [lc, rl] = await Promise.all([landCover(ring), relief(ring)]);
    data.landCover = lc;
    data.relief = rl;
  });
  return data;
}

/** Applies the era parameters and the inspector's choices to the satellite data. */
export function computeResult(data: SatelliteData, inputs: InspectorInputs): SatelliteResult {
  const area = data.ring;
  let taken: Feature<Polygon | MultiPolygon> | null = null;
  let free = data.crowns.list.map((_, i) => i);
  const plots: PlotResult[] = [];
  const crownPlot: number[] = data.crowns.list.map(() => inputs.plots.length);
  for (const plot of inputs.plots) {
    const shape = clipPolygon(plot.ring, area, taken);
    taken = union(taken, shape);
    const inside = free.filter(i => contains(shape, data.crowns.list[i]));
    const set = new Set(inside);
    free = free.filter(i => !set.has(i));
    for (const i of inside) crownPlot[i] = plots.length;
    const factor = CLASS_FACTORS[plot.areaClass];
    plots.push({
      id: plot.id,
      name: plot.name,
      areaClass: plot.areaClass,
      factor,
      areaM2: areaM2(shape),
      crowns: inside.length,
      trees: inside.length * factor,
      remainder: false,
      shape,
    });
  }
  const areaShape = polygonFeature(area);
  const total = areaM2(areaShape);
  const remainderShape = taken ? difference(areaShape, taken) : areaShape;
  const remainderFactor = CLASS_FACTORS[inputs.remainderClass];
  plots.push({
    id: 'remainder',
    name: inputs.remainderName,
    areaClass: inputs.remainderClass,
    factor: remainderFactor,
    areaM2: Math.max(0, total - plots.reduce((a, p) => a + p.areaM2, 0)),
    crowns: free.length,
    trees: free.length * remainderFactor,
    remainder: true,
    shape: remainderShape,
  });

  const trees = Math.round(plots.reduce((a, p) => a + p.trees, 0));
  const alpha = FISHER_ALPHAS[inputs.biodiversityLevel];
  let species = Math.round(fisherSpecies(trees, alpha));
  const speciesCappedByTrees = species > trees;
  if (speciesCappedByTrees) {
    species = trees;
  }
  const s2 = data.sentinel2;
  const imageAgeMonths = data.highResolution.date ? monthsBetween(data.highResolution.date, data.today) : null;
  const gain =
    !!s2?.now && !!s2.atHighResolution && s2.now.woodyFraction > s2.atHighResolution.woodyFraction + CHANGE_ALERT.gain;
  const loss =
    !!s2?.now && !!s2.atHighResolution && s2.now.woodyFraction < s2.atHighResolution.woodyFraction - CHANGE_ALERT.loss;
  return {
    plots,
    crownPlot,
    crowns: data.crowns.list.length,
    trees,
    alpha,
    species,
    speciesCappedByTrees,
    carbonT: (trees * CARBON_KG_PER_TREE) / 1000,
    score: indexPoints(trees, species),
    change: {
      gain,
      loss,
      imageAgeMonths,
      oldImage: imageAgeMonths !== null && imageAgeMonths >= CHANGE_ALERT.oldImageMonths,
    },
  };
}
