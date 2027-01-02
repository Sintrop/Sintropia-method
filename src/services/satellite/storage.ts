import RNFS from 'react-native-fs';
import { InspectorInputs, SatelliteData } from '@sintrop/sintropia-method';
import { ReportImages } from '@sintrop/sintropia-method';

/**
 * Files of a satellite inspection, kept per area in the app's documents
 * folder: the collected data, the report images and the inspector's
 * choices (plots, classes and biodiversity level).
 */

export interface SatelliteMeta {
  regeneratorId?: number;
  regeneratorName: string;
  regeneratorAddress?: string;
}

const ROOT = `${RNFS.DocumentDirectoryPath}/satellite`;
const dir = (areaId: number) => `${ROOT}/area-${areaId}`;

async function writeJson(path: string, value: unknown) {
  await RNFS.mkdir(path.slice(0, path.lastIndexOf('/')));
  await RNFS.writeFile(path, JSON.stringify(value), 'utf8');
}

async function readJson<T>(path: string): Promise<T | null> {
  if (!(await RNFS.exists(path))) return null;
  try {
    return JSON.parse(await RNFS.readFile(path, 'utf8')) as T;
  } catch {
    return null;
  }
}

export const satelliteStorage = {
  saveMeta: (areaId: number, meta: SatelliteMeta) => writeJson(`${dir(areaId)}/meta.json`, meta),
  loadMeta: (areaId: number) => readJson<SatelliteMeta>(`${dir(areaId)}/meta.json`),
  saveData: (areaId: number, data: SatelliteData) => writeJson(`${dir(areaId)}/data.json`, data),
  loadData: (areaId: number) => readJson<SatelliteData>(`${dir(areaId)}/data.json`),
  saveImages: (areaId: number, images: ReportImages) => writeJson(`${dir(areaId)}/images.json`, images),
  loadImages: (areaId: number) => readJson<ReportImages>(`${dir(areaId)}/images.json`),
  saveInputs: (areaId: number, inputs: InspectorInputs) => writeJson(`${dir(areaId)}/inputs.json`, inputs),
  loadInputs: (areaId: number) => readJson<InspectorInputs>(`${dir(areaId)}/inputs.json`),
  async remove(areaId: number) {
    if (await RNFS.exists(dir(areaId))) await RNFS.unlink(dir(areaId));
  },
};
