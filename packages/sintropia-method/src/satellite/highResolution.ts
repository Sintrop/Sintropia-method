import { decode } from 'jpeg-js';
import { LonLat, Ring, ringBounds } from './geometry';

const TILE_URL =
  'https://services.arcgisonline.com/arcgis/rest/services/World_Imagery/MapServer/tile';
const IDENTIFY_URL =
  'https://services.arcgisonline.com/arcgis/rest/services/World_Imagery/MapServer/identify';
const EARTH_RADIUS = 6378137;
const TILE_SIZE = 256;
/** Margin around the area, in degrees (about 40 m). */
const MARGIN_DEG = 0.0004;

export const ESRI_TILE_TEMPLATE = `${TILE_URL}/{z}/{y}/{x}`;

/** RGB mosaic in Web Mercator. */
export interface Mosaic {
  width: number;
  height: number;
  rgb: Uint8Array;
  left: number;
  top: number;
  /** Mosaic pixel size in Web Mercator meters. */
  resolution: number;
  /** Ground pixel size in meters at the area latitude. */
  pixelM: number;
  zoom: number;
}

export interface ImageMetadata {
  date: string | null;
  resolutionM: number | null;
  source: string | null;
  product: string | null;
  sensor: string | null;
  release: string | null;
}

export function toMercator([lon, lat]: LonLat): [number, number] {
  const x = (EARTH_RADIUS * lon * Math.PI) / 180;
  const y =
    EARTH_RADIUS * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
  return [x, y];
}

export function fromMercator(x: number, y: number): LonLat {
  const lon = (x / EARTH_RADIUS) * (180 / Math.PI);
  const lat =
    (2 * Math.atan(Math.exp(y / EARTH_RADIUS)) - Math.PI / 2) * (180 / Math.PI);
  return [lon, lat];
}

/** Column and row (fractional) of a lon/lat point in the mosaic. */
export function toPixel(m: Mosaic, p: LonLat): [number, number] {
  const [x, y] = toMercator(p);
  return [(x - m.left) / m.resolution, (m.top - y) / m.resolution];
}

export function pixelToLonLat(m: Mosaic, col: number, row: number): LonLat {
  return fromMercator(
    m.left + (col + 0.5) * m.resolution,
    m.top - (row + 0.5) * m.resolution,
  );
}

function tileOf(lon: number, lat: number, z: number): [number, number] {
  const n = 2 ** z;
  const x = ((lon + 180) / 360) * n;
  const latRad = (lat * Math.PI) / 180;
  const y = ((1 - Math.asinh(Math.tan(latRad)) / Math.PI) / 2) * n;
  return [Math.floor(x), Math.floor(y)];
}

async function fetchTile(z: number, x: number, y: number): Promise<Uint8Array> {
  const response = await fetch(`${TILE_URL}/${z}/${y}/${x}`);
  if (!response.ok) throw new Error(`tile ${z}/${y}/${x}: ${response.status}`);
  const image = decode(new Uint8Array(await response.arrayBuffer()), {
    useTArray: true,
    formatAsRGBA: false,
  });
  return image.data;
}

/** Esri shows a gray "Map data not yet available" tile where there is no imagery at that zoom. */
function isEmptyTile(rgb: Uint8Array): boolean {
  let gray = 0;
  const pixels = rgb.length / 3;
  for (let i = 0; i < rgb.length; i += 3) {
    const d =
      Math.abs(rgb[i] - 204) + Math.abs(rgb[i + 1] - 204) + Math.abs(rgb[i + 2] - 204);
    if (d < 6) gray++;
  }
  return gray / pixels > 0.8;
}

export async function mosaicAtZoom(
  ring: Ring,
  zoom: number,
  onProgress?: (done: number, total: number) => void,
  marginDeg = MARGIN_DEG,
): Promise<Mosaic> {
  const b = ringBounds(ring);
  const [x0, y0] = tileOf(b.minLon - marginDeg, b.maxLat + marginDeg, zoom);
  const [x1, y1] = tileOf(b.maxLon + marginDeg, b.minLat - marginDeg, zoom);
  const cols = x1 - x0 + 1;
  const rows = y1 - y0 + 1;
  const width = cols * TILE_SIZE;
  const height = rows * TILE_SIZE;
  const rgb = new Uint8Array(width * height * 3);
  const jobs: [number, number][] = [];
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) jobs.push([tx, ty]);
  }
  let done = 0;
  await runPool(jobs, 6, async ([tx, ty]) => {
    const tile = await fetchTile(zoom, tx, ty);
    if (isEmptyTile(tile)) throw new EmptyImageryError(zoom);
    const ox = (tx - x0) * TILE_SIZE;
    const oy = (ty - y0) * TILE_SIZE;
    for (let r = 0; r < TILE_SIZE; r++) {
      const src = r * TILE_SIZE * 3;
      rgb.set(tile.subarray(src, src + TILE_SIZE * 3), ((oy + r) * width + ox) * 3);
    }
    onProgress?.(++done, jobs.length);
  });
  const n = 2 ** zoom;
  const resolution = (2 * Math.PI * EARTH_RADIUS) / n / TILE_SIZE;
  const left = -Math.PI * EARTH_RADIUS + x0 * TILE_SIZE * resolution;
  const top = Math.PI * EARTH_RADIUS - y0 * TILE_SIZE * resolution;
  const lat = (b.minLat + b.maxLat) / 2;
  return {
    width,
    height,
    rgb,
    left,
    top,
    resolution,
    pixelM: resolution * Math.cos((lat * Math.PI) / 180),
    zoom,
  };
}

class EmptyImageryError extends Error {
  constructor(zoom: number) {
    super(`no high resolution imagery at zoom ${zoom}`);
  }
}

/** Zoom 18 (about 0.5 m) where available, otherwise 17. */
export async function downloadMosaic(
  ring: Ring,
  onProgress?: (done: number, total: number) => void,
): Promise<Mosaic> {
  try {
    return await mosaicAtZoom(ring, 18, onProgress);
  } catch (e) {
    if (!(e instanceof EmptyImageryError)) throw e;
    return mosaicAtZoom(ring, 17, onProgress);
  }
}

/** Capture date and sensor of the imagery under a point. */
export async function imageMetadata([lon, lat]: LonLat): Promise<ImageMetadata> {
  const params = new URLSearchParams({
    geometry: `${lon},${lat}`,
    geometryType: 'esriGeometryPoint',
    sr: '4326',
    layers: 'all',
    tolerance: '1',
    mapExtent: `${lon - 0.01},${lat - 0.01},${lon + 0.01},${lat + 0.01}`,
    imageDisplay: '400,400,96',
    returnGeometry: 'false',
    f: 'json',
  });
  const response = await fetch(`${IDENTIFY_URL}?${params.toString()}`);
  const json = await response.json();
  const layer = (json.results ?? []).find((r: any) => r.layerId === 0);
  const a = layer?.attributes ?? {};
  const raw: string | undefined = a['DATE (YYYYMMDD)'];
  return {
    date: raw ? `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}` : null,
    resolutionM: a['RESOLUTION (M)'] ? Number(a['RESOLUTION (M)']) : null,
    source: a.SOURCE ?? null,
    product: a.SOURCE_INFO ?? null,
    sensor: a.DESCRIPTION ?? null,
    release: a.ReleaseName ?? null,
  };
}

export async function runPool<T>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<void>,
): Promise<void> {
  let next = 0;
  async function lane() {
    while (next < items.length) {
      const i = next++;
      await worker(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, lane));
}
