import { Bounds } from './geometry';

const STAC = 'https://planetarycomputer.microsoft.com/api/stac/v1';
const DATA = 'https://planetarycomputer.microsoft.com/api/data/v1';

export interface StacItem {
  id: string;
  collection: string;
  datetime: string;
  properties: Record<string, any>;
}

/** Band array cropped by the Planetary Computer data API, row-major from the north-west corner. */
export interface Grid {
  width: number;
  height: number;
  bands: Float64Array[];
  /** 0 where the source has no data. */
  valid: Uint8Array;
  bounds: Bounds;
}

async function fetchJson(url: string, init?: RequestInit, tries = 4): Promise<any> {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(url, init);
    if (response.ok) return response.json();
    if (attempt + 1 >= tries || (response.status < 500 && response.status !== 429)) {
      throw new Error(`${url.split('?')[0]}: ${response.status}`);
    }
    await new Promise(r => setTimeout(r, 1500 * (attempt + 1)));
  }
}

export async function searchItems(
  collection: string,
  bounds: Bounds,
  start: string,
  end: string,
  query?: Record<string, unknown>,
): Promise<StacItem[]> {
  const items: StacItem[] = [];
  let body: any = {
    collections: [collection],
    bbox: [bounds.minLon, bounds.minLat, bounds.maxLon, bounds.maxLat],
    datetime: `${start}T00:00:00Z/${end}T23:59:59Z`,
    limit: 250,
    ...(query ? { query } : {}),
  };
  for (let page = 0; page < 20; page++) {
    const json = await fetchJson(`${STAC}/search`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    for (const f of json.features ?? []) {
      items.push({
        id: f.id,
        collection: f.collection,
        datetime: f.properties.datetime ?? f.properties.start_datetime,
        properties: f.properties,
      });
    }
    const next = (json.links ?? []).find((l: any) => l.rel === 'next');
    if (!next?.body) break;
    body = next.body;
  }
  return items.sort((a, b) => a.datetime.localeCompare(b.datetime));
}

function bboxPath(b: Bounds) {
  return `${b.minLon},${b.minLat},${b.maxLon},${b.maxLat}`;
}

/** Reads a NumPy .npy buffer into separate bands. */
export function parseNpy(buffer: ArrayBuffer): { shape: number[]; bands: Float64Array[] } {
  const bytes = new Uint8Array(buffer);
  const major = bytes[6];
  const view = new DataView(buffer);
  const headerLen = major === 1 ? view.getUint16(8, true) : view.getUint32(8, true);
  const headerStart = major === 1 ? 10 : 12;
  let header = '';
  for (let i = 0; i < headerLen; i++) header += String.fromCharCode(bytes[headerStart + i]);
  const descr = /'descr':\s*'([^']+)'/.exec(header)![1];
  const shape = /'shape':\s*\(([^)]*)\)/
    .exec(header)![1]
    .split(',')
    .map(s => s.trim())
    .filter(Boolean)
    .map(Number);
  const offset = headerStart + headerLen;
  const little = descr[0] !== '>';
  const type = descr.slice(1);
  const size = Number(type.slice(1));
  const count = shape.reduce((a, b) => a * b, 1);
  const values = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    const p = offset + i * size;
    switch (type) {
      case 'u1': values[i] = view.getUint8(p); break;
      case 'i1': values[i] = view.getInt8(p); break;
      case 'u2': values[i] = view.getUint16(p, little); break;
      case 'i2': values[i] = view.getInt16(p, little); break;
      case 'u4': values[i] = view.getUint32(p, little); break;
      case 'i4': values[i] = view.getInt32(p, little); break;
      case 'f4': values[i] = view.getFloat32(p, little); break;
      case 'f8': values[i] = view.getFloat64(p, little); break;
      default: throw new Error(`npy type ${descr}`);
    }
  }
  const [nb, h, w] = shape.length === 3 ? shape : [1, ...shape];
  const bands: Float64Array[] = [];
  for (let k = 0; k < nb; k++) bands.push(values.subarray(k * h * w, (k + 1) * h * w));
  return { shape: [nb, h, w], bands };
}

/** Grid size in pixels for a target resolution in meters (at least 3 × 3). */
export function gridSize(b: Bounds, meters: number): { width: number; height: number } {
  const lat = (b.minLat + b.maxLat) / 2;
  const wM = (b.maxLon - b.minLon) * 111320 * Math.cos((lat * Math.PI) / 180);
  const hM = (b.maxLat - b.minLat) * 111320;
  return {
    width: Math.max(3, Math.round(wM / meters)),
    height: Math.max(3, Math.round(hM / meters)),
  };
}

/** Crops the given assets of an item to the bounds, resampled to width × height. */
export async function cropItem(
  item: StacItem,
  assets: string[],
  bounds: Bounds,
  size: { width: number; height: number },
  resampling: 'nearest' | 'bilinear' = 'nearest',
): Promise<Grid> {
  const params = new URLSearchParams({
    collection: item.collection,
    item: item.id,
    width: String(size.width),
    height: String(size.height),
    resampling,
  });
  for (const a of assets) params.append('assets', a);
  const url = `${DATA}/item/bbox/${bboxPath(bounds)}.npy?${params.toString()}`;
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(url);
    if (response.ok) {
      const { shape, bands } = parseNpy(await response.arrayBuffer());
      const mask = bands[bands.length - 1];
      const valid = new Uint8Array(mask.length);
      for (let i = 0; i < mask.length; i++) valid[i] = mask[i] > 0 ? 1 : 0;
      return {
        width: shape[2],
        height: shape[1],
        bands: bands.slice(0, assets.length),
        valid,
        bounds,
      };
    }
    if (attempt >= 3 || (response.status < 500 && response.status !== 429)) {
      throw new Error(`${item.id}: ${response.status}`);
    }
    await new Promise(r => setTimeout(r, 1500 * (attempt + 1)));
  }
}

/** URL of a rendered PNG crop, for the reports. */
export function cropPngUrl(
  item: StacItem,
  bounds: Bounds,
  size: { width: number; height: number },
  options: Record<string, string | string[]>,
): string {
  const params = new URLSearchParams({
    collection: item.collection,
    item: item.id,
    width: String(size.width),
    height: String(size.height),
  });
  for (const [k, v] of Object.entries(options)) {
    for (const value of Array.isArray(v) ? v : [v]) params.append(k, value);
  }
  return `${DATA}/item/bbox/${bboxPath(bounds)}.png?${params.toString()}`;
}

export function median(values: number[]): number {
  if (!values.length) return NaN;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** numpy.percentile with linear interpolation. */
export function percentile(values: number[], p: number): number {
  if (!values.length) return NaN;
  const s = [...values].sort((a, b) => a - b);
  const pos = ((s.length - 1) * p) / 100;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}
