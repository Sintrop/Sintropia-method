import * as turf from '@turf/turf';
import { readWindow } from './canopyTiff';
import { INDICATORS } from './era';
import {
  Bounds,
  LonLat,
  Ring,
  areaM2,
  centroid,
  expandBounds,
  polygonFeature,
  rasterize,
  ringBounds,
} from './geometry';
import { runPool } from './highResolution';
import { cropItem, gridSize, median, percentile, searchItems } from './planetary';
import { gridMask } from './sentinel2';
import biomes from '../../data/biomes.json';

/* ------------------------------------------------------------------ helpers */

/** Distance in meters from a point to the polygon edge (0 inside). */
function distanceToArea(p: LonLat, ring: Ring): number {
  const poly = polygonFeature(ring);
  if (turf.booleanPointInPolygon(p, poly)) return 0;
  return turf.pointToLineDistance(p, turf.polygonToLine(poly) as any, { units: 'meters' });
}

function cellCenter(b: Bounds, width: number, height: number, i: number): LonLat {
  const c = i % width;
  const r = Math.floor(i / width);
  return [
    b.minLon + ((c + 0.5) / width) * (b.maxLon - b.minLon),
    b.maxLat - ((r + 0.5) / height) * (b.maxLat - b.minLat),
  ];
}

/** Cells of a grid split in area (pixel centers, or nearest pixel) and ring up to `ringM` around it. */
function areaAndRing(ring: Ring, b: Bounds, width: number, height: number, ringM: number) {
  const inside = gridMask(ring, b, width, height);
  const around = new Uint8Array(width * height);
  for (let i = 0; i < around.length; i++) {
    if (!inside[i] && distanceToArea(cellCenter(b, width, height, i), ring) <= ringM) around[i] = 1;
  }
  return { inside, around };
}

/* --------------------------------------------------------------------- fire */

export interface FireResult {
  source: string;
  monthsAnalyzed: number;
  period: [string, string] | null;
  monthsInArea: string[];
  yearsInArea: string[];
  lastInArea: string | null;
  monthsAround: string[];
  yearsAround: string[];
  ringM: number;
}

export async function fireHistory(
  ring: Ring,
  today: string,
  onProgress?: (done: number, total: number) => void,
): Promise<FireResult> {
  const area = ringBounds(ring);
  const b = expandBounds(area, INDICATORS.fireRingM + 500);
  const items = await searchItems('modis-64A1-061', b, '2000-11-01', today);
  const size = gridSize(b, 250);
  const results: { month: string; inArea: boolean; around: boolean }[] = [];
  // MODIS pixels are 500 m: a cell counts as the area when it overlaps the area bounds.
  const cellOverlapsArea = (i: number) => {
    const [lon, lat] = cellCenter(b, size.width, size.height, i);
    const hw = (b.maxLon - b.minLon) / size.width;
    const hh = (b.maxLat - b.minLat) / size.height;
    return lon + hw >= area.minLon && lon - hw <= area.maxLon && lat + hh >= area.minLat && lat - hh <= area.maxLat;
  };
  const kind = new Uint8Array(size.width * size.height);
  for (let i = 0; i < kind.length; i++) {
    if (cellOverlapsArea(i)) kind[i] = 1;
    else if (distanceToArea(cellCenter(b, size.width, size.height, i), ring) <= INDICATORS.fireRingM) kind[i] = 2;
  }
  let done = 0;
  await runPool(items, 8, async item => {
    try {
      const g = await cropItem(item, ['Burn_Date'], b, size);
      let inArea = false;
      let around = false;
      g.bands[0].forEach((v, i) => {
        if (v > 0 && g.valid[i]) {
          if (kind[i] === 1) inArea = true;
          if (kind[i] === 2) around = true;
        }
      });
      results.push({ month: item.datetime.slice(0, 7), inArea, around });
    } catch {
      // a missing month does not stop the inspection
    }
    onProgress?.(++done, items.length);
  });
  results.sort((x, y) => x.month.localeCompare(y.month));
  const inArea = results.filter(r => r.inArea).map(r => r.month);
  const around = results.filter(r => r.around).map(r => r.month);
  return {
    source: 'MODIS MCD64A1 v6.1, área queimada mensal (500 m)',
    monthsAnalyzed: results.length,
    period: results.length ? [results[0].month, results[results.length - 1].month] : null,
    monthsInArea: inArea,
    yearsInArea: [...new Set(inArea.map(m => m.slice(0, 4)))],
    lastInArea: inArea.length ? inArea[inArea.length - 1] : null,
    monthsAround: around,
    yearsAround: [...new Set(around.map(m => m.slice(0, 4)))],
    ringM: INDICATORS.fireRingM,
  };
}

/* ------------------------------------------------------------- temperature */

export interface TemperatureResult {
  source: string;
  scenes: number;
  dates: string[];
  areaC: number | null;
  aroundC: number | null;
  differenceC: number | null;
  ringM: number;
  /** Median surface temperature grid (°C, NaN = no data) for the photo report. */
  grid?: { width: number; height: number; values: number[]; bounds: Bounds };
}

function landsatClear(qa: number): boolean {
  // bit 6 clear sky; bits 1-4 dilated cloud, cirrus, cloud, shadow
  return ((qa >> 6) & 1) === 1 && ((qa >> 1) & 0b1111) === 0;
}

export async function surfaceTemperature(ring: Ring, today: string): Promise<TemperatureResult> {
  const b = expandBounds(ringBounds(ring), INDICATORS.temperatureRingM);
  const start = new Date(`${today}T00:00:00Z`);
  start.setUTCDate(start.getUTCDate() - 365);
  const items = await searchItems('landsat-c2-l2', b, start.toISOString().slice(0, 10), today, {
    'eo:cloud_cover': { lt: 40 },
    platform: { in: ['landsat-8', 'landsat-9'] },
  });
  const size = gridSize(b, 30);
  const { inside, around } = areaAndRing(ring, b, size.width, size.height, INDICATORS.temperatureRingM);
  const scenes: { date: string; values: Float64Array }[] = [];
  await runPool(items, 6, async item => {
    try {
      const g = await cropItem(item, ['lwir11', 'qa_pixel'], b, size);
      const [st, qa] = g.bands;
      let clear = 0;
      let used = 0;
      let areaClear = true;
      const values = new Float64Array(st.length).fill(NaN);
      for (let i = 0; i < st.length; i++) {
        if (!inside[i] && !around[i]) continue;
        used++;
        const ok = g.valid[i] && st[i] > 0 && landsatClear(qa[i]);
        if (ok) {
          clear++;
          values[i] = st[i] * 0.00341802 + 149.0 - 273.15;
        } else if (inside[i]) {
          areaClear = false;
        }
      }
      if (areaClear && used && clear / used >= 0.9) {
        scenes.push({ date: item.datetime.slice(0, 10), values });
      }
    } catch {
      // skipped scene
    }
  });
  scenes.sort((x, y) => x.date.localeCompare(y.date));
  const base = {
    source: 'Landsat 8/9 Collection 2 nível 2, banda térmica (100 m, reamostrada a 30 m)',
    ringM: INDICATORS.temperatureRingM,
  };
  if (!scenes.length) {
    return { ...base, scenes: 0, dates: [], areaC: null, aroundC: null, differenceC: null };
  }
  const pick = (values: Float64Array, mask: Uint8Array) =>
    median([...values].filter((v, i) => mask[i] && !Number.isNaN(v)));
  const diffs = scenes.map(s => pick(s.values, inside) - pick(s.values, around));
  const composite = Array.from({ length: size.width * size.height }, (_, i) => {
    const v = scenes.map(s => s.values[i]).filter(x => !Number.isNaN(x));
    return v.length ? median(v) : NaN;
  });
  const comp = Float64Array.from(composite);
  return {
    ...base,
    scenes: scenes.length,
    dates: scenes.map(s => s.date),
    areaC: pick(comp, inside),
    aroundC: pick(comp, around),
    differenceC: median(diffs),
    grid: { width: size.width, height: size.height, values: composite, bounds: b },
  };
}

/* ------------------------------------------------------------ canopy height */

const CHM_BASE = 'https://dataforgood-fb-data.s3.amazonaws.com/forests/v1/alsgedi_global_v6_float';

export interface CanopyResult {
  source: string;
  imageDate: string | null;
  meanHeightM: number;
  meanTallHeightM: number;
  p95HeightM: number;
  maxHeightM: number;
  tallFraction: number;
  tallM: number;
  bands: Record<string, number>;
  /** Heights (m) around the area at 1 m, for the photo report. */
  grid?: { width: number; height: number; values: number[]; bounds: Bounds };
}

function quadkey(lon: number, lat: number, z = 9) {
  const n = 2 ** z;
  const x = Math.floor(((lon + 180) / 360) * n);
  const latRad = (lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n);
  let key = '';
  for (let i = z; i > 0; i--) {
    const m = 1 << (i - 1);
    key += String((x & m ? 1 : 0) + (y & m ? 2 : 0));
  }
  return key;
}

export async function canopyHeight(ring: Ring): Promise<CanopyResult> {
  const [clon, clat] = centroid(ring);
  const key = quadkey(clon, clat);
  const R = 6378137;
  const merc = ([lon, lat]: LonLat) => [
    (R * lon * Math.PI) / 180,
    R * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)),
  ];
  const b = expandBounds(ringBounds(ring), 40);
  const [x0, y0] = merc([b.minLon, b.minLat]);
  const [x1, y1] = merc([b.maxLon, b.maxLat]);
  const win = await readWindow(`${CHM_BASE}/chm/${key}.tif`, x0, y0, x1, y1);
  const { width, height, data } = win;
  const pixelRing = ring.map(p => {
    const [x, y] = merc(p);
    return [(x - win.originX) / win.resX, (y - win.originY) / win.resY] as [number, number];
  });
  const inside = rasterize(pixelRing, width, height);
  const values: number[] = [];
  for (let i = 0; i < inside.length; i++) if (inside[i]) values.push(data[i]);
  const tall = values.filter(v => v >= INDICATORS.canopyTallM);
  const share = (f: (v: number) => boolean) => (values.length ? values.filter(f).length / values.length : 0);
  let imageDate: string | null = null;
  try {
    const meta = await (await fetch(`${CHM_BASE}/metadata/${key}.geojson`)).json();
    const poly = polygonFeature(ring);
    const dates = (meta.features ?? [])
      .filter((f: any) => turf.booleanIntersects(f, poly))
      .map((f: any) => f.properties.acq_date as string)
      .sort();
    imageDate = dates.length ? dates[dates.length - 1] : null;
  } catch {
    imageDate = null;
  }
  const toLonLat = (x: number, y: number): LonLat => [
    (x / R) * (180 / Math.PI),
    (2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) * (180 / Math.PI),
  ];
  const nw = toLonLat(win.originX, win.originY);
  const se = toLonLat(win.originX + width * win.resX, win.originY + height * win.resY);
  return {
    source: 'Meta e WRI, altura global do dossel 1 m (v1)',
    imageDate,
    meanHeightM: values.length ? values.reduce((a, v) => a + v, 0) / values.length : 0,
    meanTallHeightM: tall.length ? tall.reduce((a, v) => a + v, 0) / tall.length : 0,
    p95HeightM: percentile(values, 95),
    maxHeightM: values.length ? Math.max(...values) : 0,
    tallFraction: share(v => v >= INDICATORS.canopyTallM),
    tallM: INDICATORS.canopyTallM,
    bands: {
      '0-2 m': share(v => v < 2),
      '2-5 m': share(v => v >= 2 && v < 5),
      '5-10 m': share(v => v >= 5 && v < 10),
      '10-20 m': share(v => v >= 10 && v < 20),
      '20 m ou mais': share(v => v >= 20),
    },
    grid: {
      width,
      height,
      values: Array.from(data),
      bounds: { minLon: nw[0], maxLat: nw[1], maxLon: se[0], minLat: se[1] },
    },
  };
}

/* -------------------------------------------------- land cover, relief, biome */

export const WORLDCOVER_CLASSES: Record<number, string> = {
  10: 'Árvores',
  20: 'Arbustos',
  30: 'Campo/pasto',
  40: 'Agricultura',
  50: 'Área construída',
  60: 'Solo exposto',
  70: 'Neve',
  80: 'Água',
  90: 'Área úmida',
  95: 'Mangue',
  100: 'Musgo/líquen',
};

export interface LandCoverResult {
  source: string;
  classes: Record<string, number>;
  neighbourhoodTrees: number;
  nearestTreeM: number | null;
}

export async function landCover(ring: Ring): Promise<LandCoverResult> {
  const b = expandBounds(ringBounds(ring), INDICATORS.neighbourhoodM);
  const items = await searchItems('esa-worldcover', b, '2021-01-01', '2021-12-31');
  const size = gridSize(b, 10);
  const g = await cropItem(items[items.length - 1], ['map'], b, size);
  const { inside, around } = areaAndRing(ring, b, size.width, size.height, INDICATORS.neighbourhoodM);
  const counts: Record<number, number> = {};
  let total = 0;
  let aroundTotal = 0;
  let aroundTrees = 0;
  let nearest: number | null = null;
  const map = g.bands[0];
  for (let i = 0; i < map.length; i++) {
    if (inside[i]) {
      counts[map[i]] = (counts[map[i]] ?? 0) + 1;
      total++;
    } else if (around[i]) {
      aroundTotal++;
      if (map[i] === 10) aroundTrees++;
    }
  }
  const step = Math.max(1, Math.floor(map.length / 4000));
  for (let i = 0; i < map.length; i += step) {
    if (map[i] === 10 && !inside[i]) {
      const d = distanceToArea(cellCenter(b, size.width, size.height, i), ring);
      nearest = nearest === null ? d : Math.min(nearest, d);
    }
  }
  const classes: Record<string, number> = {};
  Object.entries(counts)
    .sort((x, y) => y[1] - x[1])
    .forEach(([k, v]) => (classes[WORLDCOVER_CLASSES[Number(k)] ?? k] = v / total));
  return {
    source: 'ESA WorldCover 2021 (10 m)',
    classes,
    neighbourhoodTrees: aroundTotal ? aroundTrees / aroundTotal : 0,
    nearestTreeM: nearest,
  };
}

export interface ReliefResult {
  altitudeM: number;
  meanSlopeDeg: number;
  maxSlopeDeg: number;
}

export async function relief(ring: Ring): Promise<ReliefResult> {
  const b = expandBounds(ringBounds(ring), 60);
  const items = await searchItems('cop-dem-glo-30', b, '2010-01-01', '2030-01-01');
  const size = gridSize(b, 30);
  const g = await cropItem(items[0], ['data'], b, size, 'bilinear');
  const z = g.bands[0];
  const { width: w, height: h } = size;
  const lat = (b.minLat + b.maxLat) / 2;
  const dx = ((b.maxLon - b.minLon) / w) * 111320 * Math.cos((lat * Math.PI) / 180);
  const dy = ((b.maxLat - b.minLat) / h) * 111320;
  const inside = gridMask(ring, b, w, h);
  const alt: number[] = [];
  const slopes: number[] = [];
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      const i = r * w + c;
      if (!inside[i]) continue;
      const gx =
        (z[r * w + Math.min(c + 1, w - 1)] - z[r * w + Math.max(c - 1, 0)]) /
        (dx * (Math.min(c + 1, w - 1) - Math.max(c - 1, 0)));
      const gy =
        (z[Math.min(r + 1, h - 1) * w + c] - z[Math.max(r - 1, 0) * w + c]) /
        (dy * (Math.min(r + 1, h - 1) - Math.max(r - 1, 0)));
      alt.push(z[i]);
      slopes.push((Math.atan(Math.hypot(gx, gy)) * 180) / Math.PI);
    }
  }
  return {
    altitudeM: median(alt),
    meanSlopeDeg: slopes.reduce((a, v) => a + v, 0) / slopes.length,
    maxSlopeDeg: Math.max(...slopes),
  };
}

export function biome(ring: Ring): string | null {
  const c = centroid(ring);
  const f = (biomes as any).features.find((feature: any) => turf.booleanPointInPolygon(c, feature));
  return f?.properties.bioma ?? null;
}
