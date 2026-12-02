import { S2 } from './era';
import { Bounds, Ring, centroid, rasterize, ringBounds } from './geometry';
import { runPool } from './highResolution';
import {
  Grid,
  StacItem,
  cropItem,
  cropPngUrl,
  gridSize,
  median,
  percentile,
  searchItems,
} from './planetary';

/** Clear-sky Sentinel-2 scene reduced to the area pixels. */
export interface S2Scene {
  date: string;
  itemId: string;
  /** NDVI of each pixel inside the area. */
  ndvi: number[];
  ndviMedian: number;
}

export interface S2Window {
  scenes: number;
  first: string;
  last: string;
  ndviMedian: number;
  woodyFraction: number;
}

export interface S2History {
  years: Record<string, { woodyFraction: number; ndviMedian: number }>;
  establishedSince: number | null;
  establishedBeforeSeries: boolean;
  ndviTrendPerYear: number;
  trend: 'gaining' | 'losing' | 'stable';
}

const CLEAR_SCL = new Set([4, 5]);

/** Pixel mask of the area on a lon/lat grid (pixel centers; the nearest pixel when the area is tiny). */
export function gridMask(ring: Ring, bounds: Bounds, width: number, height: number): Uint8Array {
  const toPx = ([lon, lat]: [number, number]): [number, number] => [
    ((lon - bounds.minLon) / (bounds.maxLon - bounds.minLon)) * width,
    ((bounds.maxLat - lat) / (bounds.maxLat - bounds.minLat)) * height,
  ];
  const mask = rasterize(ring.map(toPx), width, height);
  if (!mask.some(v => v)) {
    const [c, r] = toPx(centroid(ring));
    mask[Math.min(height - 1, Math.floor(r)) * width + Math.min(width - 1, Math.floor(c))] = 1;
  }
  return mask;
}

function reflectanceOffset(item: StacItem): number {
  // Processing baseline 04.00 (from 2022-01-25) adds 1000 to every digital number.
  const baseline = Number(item.properties['s2:processing_baseline'] ?? '0');
  return baseline >= 4 ? 1000 : 0;
}

function reduceScene(item: StacItem, g: Grid, mask: Uint8Array): S2Scene | null {
  const [blue, red, nir, scl] = g.bands;
  const off = reflectanceOffset(item);
  const ndvi: number[] = [];
  const blues: number[] = [];
  let clear = 0;
  let total = 0;
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    total++;
    if (!g.valid[i]) continue;
    if (CLEAR_SCL.has(scl[i])) clear++;
    const r = Math.min(Math.max((red[i] - off) / 10000, 0), 1);
    const n = Math.min(Math.max((nir[i] - off) / 10000, 0), 1);
    blues.push((blue[i] - off) / 10000);
    ndvi.push((n - r) / (n + r + 1e-6));
  }
  if (!total || clear / total < 0.95 || median(blues) > S2.maxBlue) return null;
  return {
    date: item.datetime.slice(0, 10),
    itemId: item.id,
    ndvi,
    ndviMedian: median(ndvi),
  };
}

/** Clear scenes over the area between two dates (one per day). */
export async function loadScenes(
  ring: Ring,
  start: string,
  end: string,
  onProgress?: (done: number, total: number) => void,
): Promise<{ scenes: S2Scene[]; items: StacItem[] }> {
  const bounds = ringBounds(ring);
  const all = await searchItems('sentinel-2-l2a', bounds, start, end, {
    'eo:cloud_cover': { lt: 40 },
  });
  const byDay = new Map<string, StacItem>();
  for (const it of all) {
    const day = it.datetime.slice(0, 10);
    const prev = byDay.get(day);
    if (!prev || it.properties['eo:cloud_cover'] < prev.properties['eo:cloud_cover']) {
      byDay.set(day, it);
    }
  }
  const items = [...byDay.values()].sort((a, b) => a.datetime.localeCompare(b.datetime));
  const size = gridSize(bounds, 10);
  const mask = gridMask(ring, bounds, size.width, size.height);
  const scenes: (S2Scene | null)[] = new Array(items.length).fill(null);
  let done = 0;
  await runPool(items, 8, async (item, i) => {
    try {
      const g = await cropItem(item, ['B02', 'B04', 'B08', 'SCL'], bounds, size);
      scenes[i] = reduceScene(item, g, mask);
    } catch (e) {
      scenes[i] = null;
    }
    onProgress?.(++done, items.length);
  });
  return { scenes: scenes.filter((s): s is S2Scene => !!s), items };
}

function shiftDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Woody fraction and NDVI over the 12 months that end on `end`. */
export function windowStats(scenes: S2Scene[], end: string, days = 365): S2Window | null {
  const start = shiftDays(end, -days);
  const sel = scenes.filter(s => s.date >= start && s.date <= end);
  if (sel.length < S2.minClearScenes) return null;
  const pixels = Math.min(...sel.map(s => s.ndvi.length));
  let woody = 0;
  for (let p = 0; p < pixels; p++) {
    const dry = percentile(
      sel.map(s => s.ndvi[p]),
      S2.dryPercentile,
    );
    if (dry > S2.woodyNdvi) woody++;
  }
  return {
    scenes: sel.length,
    first: sel[0].date,
    last: sel[sel.length - 1].date,
    ndviMedian: median(sel.map(s => s.ndviMedian)),
    woodyFraction: pixels ? woody / pixels : 0,
  };
}

/** Woody fraction per year, age of the woody cover and NDVI trend of the last 5 years. */
export function history(scenes: S2Scene[], today: string): S2History | null {
  const years: S2History['years'] = {};
  for (let year = 2018; year <= Number(today.slice(0, 4)); year++) {
    const end = `${year}-12-31` < today ? `${year}-12-31` : today;
    const w = windowStats(scenes, end);
    if (w && w.last.slice(0, 4) === String(year)) {
      years[year] = { woodyFraction: w.woodyFraction, ndviMedian: w.ndviMedian };
    }
  }
  const list = Object.keys(years).map(Number).sort();
  if (!list.length) return null;
  let since: number | null = null;
  for (let i = 0; i < list.length; i++) {
    if (list.slice(i).every(y => years[y].woodyFraction >= S2.woodyEstablished)) {
      since = list[i];
      break;
    }
  }
  const last = list.filter(y => y >= list[list.length - 1] - 4);
  let slope = 0;
  if (last.length >= 3) {
    const xs = last;
    const ys = last.map(y => years[y].ndviMedian);
    const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
    const my = ys.reduce((a, b) => a + b, 0) / ys.length;
    const num = xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0);
    const den = xs.reduce((a, x) => a + (x - mx) ** 2, 0);
    slope = den ? num / den : 0;
  }
  return {
    years,
    establishedSince: since,
    establishedBeforeSeries: since === list[0],
    ndviTrendPerYear: slope,
    trend: slope > 0.01 ? 'gaining' : slope < -0.01 ? 'losing' : 'stable',
  };
}

/** For each year, the clear scene closest to 1 August (dry season), oldest year first. */
export function yearlyScenes(scenes: S2Scene[]): S2Scene[] {
  const byYear = new Map<number, { scene: S2Scene; distance: number }>();
  for (const scene of scenes) {
    const year = Number(scene.date.slice(0, 4));
    const distance = Math.abs(Date.parse(scene.date) - Date.parse(`${year}-08-01`));
    const best = byYear.get(year);
    if (!best || distance < best.distance) byYear.set(year, { scene, distance });
  }
  return [...byYear.keys()].sort((a, b) => a - b).map(year => byYear.get(year)!.scene);
}

/** True color and NDVI renders of a scene, for the reports. */
export function sceneImages(item: StacItem, bounds: Bounds) {
  const size = gridSize(bounds, 10);
  const scale = Math.max(1, Math.round(960 / Math.max(size.width, size.height)));
  const big = { width: size.width * scale, height: size.height * scale };
  const off = reflectanceOffset(item);
  return {
    bounds,
    trueColor: cropPngUrl(item, bounds, big, {
      assets: 'visual',
      resampling: 'nearest',
    }),
    ndvi: cropPngUrl(item, bounds, big, {
      expression: off ? `(B08-B04)/(B08+B04-${2 * off})` : '(B08-B04)/(B08+B04)',
      asset_as_band: 'true',
      rescale: '0,1',
      colormap_name: 'rdylgn',
      resampling: 'nearest',
    }),
  };
}
