import { offlineManager } from '@maplibre/maplibre-react-native';
import { EOX_MAX_ZOOM, offlineStyleURL } from './mapStyles';
import { CoordinateProps } from '../../types/regenerator';
import { boundsOf, coordinateToLngLat } from '../../utils/geo';

/**
 * Downloads the Sentinel-2 tiles of the area so the map keeps working in the
 * field without signal. Only that layer is downloaded: its license allows
 * keeping tiles on the device, while the high resolution imagery is only
 * cached as it is viewed online. Packs are named by regenerator, so starting
 * a new collection for the same area replaces the previous pack.
 */
export async function downloadAreaOfflineMap(
  packName: string,
  coordinates: CoordinateProps[],
): Promise<void> {
  const bounds = boundsOf(coordinates.map(coordinateToLngLat));
  if (!bounds) return;

  try {
    const existing = await offlineManager.getPack(packName);
    if (existing) {
      await offlineManager.deletePack(packName);
    }

    await offlineManager.createPack(
      {
        name: packName,
        styleURL: await offlineStyleURL(),
        minZoom: 10,
        maxZoom: EOX_MAX_ZOOM,
        bounds: [bounds.ne, bounds.sw],
      },
      () => {},
      (_pack, error) => {
        console.warn('Offline map download failed', error);
      },
    );
  } catch (error) {
    console.warn('Offline map download failed', error);
  }
}
