import { SatelliteData } from './analysis';
import { Ring } from './geometry';
import { Mosaic, mosaicAtZoom } from './highResolution';
import { RAMP_CANOPY, RAMP_TEMPERATURE, cropAroundArea, gridToJpeg, toBase64 } from './images';
import { percentile } from './planetary';
import { ReportImages } from './report';

async function pngDataUri(url: string): Promise<string | undefined> {
  try {
    const response = await fetch(url);
    if (!response.ok) return undefined;
    return `data:image/png;base64,${toBase64(new Uint8Array(await response.arrayBuffer()))}`;
  } catch {
    return undefined;
  }
}

/** Largest crop side (pixels) worth fetching one zoom level closer for. */
const SHARPER_MAX_SIDE = 2600;

/**
 * Crop of the area for the reports. Where Esri has imagery one zoom level
 * closer than the one used to count the crowns, the report image comes from
 * it, so small areas are not shown blown up from a few hundred pixels.
 */
async function sharpestCrop(ring: Ring, mosaic: Mosaic) {
  const base = cropAroundArea(mosaic, ring, 15);
  if (Math.max(base.width, base.height) * 2 > SHARPER_MAX_SIDE) return base;
  try {
    const closer = await mosaicAtZoom(ring, mosaic.zoom + 1, undefined, 0.0003);
    return cropAroundArea(closer, ring, 15);
  } catch {
    return base;
  }
}

/** Images that come from the high resolution mosaic (kept only while it is in memory). */
export async function buildMosaicImages(ring: Ring, mosaic: Mosaic): Promise<Pick<ReportImages, 'vhr' | 'location'>> {
  const images: Pick<ReportImages, 'vhr' | 'location'> = { vhr: await sharpestCrop(ring, mosaic) };
  try {
    const loc = await mosaicAtZoom(ring, 16, undefined, 0.006);
    images.location = {
      ...cropAroundArea(loc, ring, 700, 1600),
      mosaic: { left: loc.left, top: loc.top, resolution: loc.resolution },
    };
  } catch {
    // location map is optional
  }
  return images;
}

/** Images built from the collected data: Sentinel-2, canopy height and surface temperature. */
export async function buildDataImages(data: SatelliteData): Promise<Omit<ReportImages, 'vhr' | 'location'>> {
  const images: Omit<ReportImages, 'vhr' | 'location'> = {};
  const scene = data.sentinel2?.lastScene;
  if (scene) {
    images.s2TrueColor = await pngDataUri(scene.trueColor);
    images.s2Ndvi = await pngDataUri(scene.ndvi);
  }
  const yearly = data.sentinel2?.yearly ?? [];
  if (yearly.length) {
    images.s2Yearly = await Promise.all(
      yearly.map(async y => ({
        year: y.year,
        date: y.date,
        bounds: y.bounds,
        trueColor: await pngDataUri(y.trueColor),
        ndvi: await pngDataUri(y.ndvi),
      })),
    );
  }
  const canopy = data.canopy?.grid;
  if (canopy) {
    const max = Math.max(10, percentile(Array.from(canopy.values), 99));
    images.canopy = { ...gridToJpeg(canopy.values, canopy.width, canopy.height, 0, max, RAMP_CANOPY), bounds: canopy.bounds };
    images.canopyMax = max;
  }
  const temp = data.temperature?.grid;
  if (temp) {
    // NaN becomes null once the data goes through JSON
    const values = temp.values.map(v => (v === null || v === undefined ? NaN : v));
    const finite = values.filter(v => !Number.isNaN(v));
    const min = percentile(finite, 2);
    const max = percentile(finite, 98);
    images.temperature = {
      ...gridToJpeg(values, temp.width, temp.height, min, max, RAMP_TEMPERATURE),
      bounds: temp.bounds,
      min,
      max,
    };
  }
  return images;
}

export async function buildReportImages(data: SatelliteData, mosaic: Mosaic): Promise<ReportImages> {
  return { ...(await buildMosaicImages(data.ring, mosaic)), ...(await buildDataImages(data)) };
}
