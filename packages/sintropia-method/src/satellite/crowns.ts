import { CROWN } from './era';
import { LonLat, Ring, rasterize } from './geometry';
import { Mosaic, pixelToLonLat, toPixel } from './highResolution';

export interface CrownAnalysis {
  pixelM: number;
  polygonAreaM2: number;
  vegetationAreaM2: number;
  crownAreaM2: number;
  crownCover: number;
  /** Crown apexes inside the area, [lon, lat]. */
  crowns: LonLat[];
  /** Crown apexes in mosaic pixels (col, row), same order as `crowns`. */
  crownPixels: [number, number][];
  /** Tree canopy mask (1 = canopy), mosaic size. */
  canopy: Uint8Array;
  inside: Uint8Array;
}

/** scipy.ndimage.gaussian_filter (truncate 4, mode "reflect"), separable. */
export function gaussian(src: Float32Array, w: number, h: number, sigma: number): Float32Array {
  const radius = Math.floor(4 * sigma + 0.5);
  const k = new Float32Array(2 * radius + 1);
  let sum = 0;
  for (let i = -radius; i <= radius; i++) {
    k[i + radius] = Math.exp((-0.5 * i * i) / (sigma * sigma));
    sum += k[i + radius];
  }
  for (let i = 0; i < k.length; i++) k[i] /= sum;
  const reflect = (i: number, n: number) => {
    // half-sample symmetric: d c b a | a b c d | d c b a
    const period = 2 * n;
    let j = ((i % period) + period) % period;
    return j < n ? j : period - 1 - j;
  };
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  for (let r = 0; r < h; r++) {
    const row = r * w;
    for (let c = 0; c < w; c++) {
      let acc = 0;
      for (let i = -radius; i <= radius; i++) {
        const cc = c + i < 0 || c + i >= w ? reflect(c + i, w) : c + i;
        acc += src[row + cc] * k[i + radius];
      }
      tmp[row + c] = acc;
    }
  }
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      let acc = 0;
      for (let i = -radius; i <= radius; i++) {
        const rr = r + i < 0 || r + i >= h ? reflect(r + i, h) : r + i;
        acc += tmp[rr * w + c] * k[i + radius];
      }
      out[r * w + c] = acc;
    }
  }
  return out;
}

/** Binary erosion or dilation with the 3×3 cross, border treated as 0. */
function morph(src: Uint8Array, w: number, h: number, erode: boolean): Uint8Array {
  const out = new Uint8Array(w * h);
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      const i = r * w + c;
      const n = [
        src[i],
        c > 0 ? src[i - 1] : 0,
        c < w - 1 ? src[i + 1] : 0,
        r > 0 ? src[i - w] : 0,
        r < h - 1 ? src[i + w] : 0,
      ];
      out[i] = erode ? (n.every(v => v) ? 1 : 0) : n.some(v => v) ? 1 : 0;
    }
  }
  return out;
}

function opening(src: Uint8Array, w: number, h: number): Uint8Array {
  return morph(morph(src, w, h, true), w, h, false);
}

/** Removes 4-connected patches smaller than `minPixels`. */
function removeSmall(mask: Uint8Array, w: number, h: number, minPixels: number): Uint8Array {
  const out = new Uint8Array(mask);
  const seen = new Uint8Array(w * h);
  const stack: number[] = [];
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || seen[start]) continue;
    const patch: number[] = [];
    stack.push(start);
    seen[start] = 1;
    while (stack.length) {
      const i = stack.pop()!;
      patch.push(i);
      const r = Math.floor(i / w);
      const c = i - r * w;
      const next = [
        c > 0 ? i - 1 : -1,
        c < w - 1 ? i + 1 : -1,
        r > 0 ? i - w : -1,
        r < h - 1 ? i + w : -1,
      ];
      for (const j of next) {
        if (j >= 0 && mask[j] && !seen[j]) {
          seen[j] = 1;
          stack.push(j);
        }
      }
    }
    if (patch.length < minPixels) for (const i of patch) out[i] = 0;
  }
  return out;
}

/** Square maximum filter of half-size `d`, mode "nearest". */
function maxFilter(src: Float32Array, w: number, h: number, d: number): Float32Array {
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      let m = -Infinity;
      for (let i = Math.max(0, c - d); i <= Math.min(w - 1, c + d); i++) {
        m = Math.max(m, src[r * w + i]);
      }
      tmp[r * w + c] = m;
    }
  }
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      let m = -Infinity;
      for (let i = Math.max(0, r - d); i <= Math.min(h - 1, r + d); i++) {
        m = Math.max(m, tmp[i * w + c]);
      }
      out[r * w + c] = m;
    }
  }
  return out;
}

/**
 * Local maxima inside the mask, at least `d` pixels apart (Chebyshev),
 * brightest first: the same rule as skimage.feature.peak_local_max.
 */
function peaks(image: Float32Array, mask: Uint8Array, w: number, h: number, d: number): number[] {
  const masked = new Float32Array(w * h);
  let min = Infinity;
  for (let i = 0; i < image.length; i++) min = Math.min(min, image[i]);
  for (let i = 0; i < image.length; i++) masked[i] = mask[i] ? image[i] : -Infinity;
  const mx = maxFilter(masked, w, h, d);
  const candidates: number[] = [];
  for (let i = 0; i < masked.length; i++) {
    if (mask[i] && masked[i] === mx[i] && masked[i] > min) candidates.push(i);
  }
  candidates.sort((a, b) => masked[b] - masked[a] || a - b);
  const kept: number[] = [];
  const cell = d + 1;
  const grid = new Map<string, number[]>();
  for (const i of candidates) {
    const r = Math.floor(i / w);
    const c = i - r * w;
    const gr = Math.floor(r / cell);
    const gc = Math.floor(c / cell);
    let close = false;
    for (let dr = -1; dr <= 1 && !close; dr++) {
      for (let dc = -1; dc <= 1 && !close; dc++) {
        for (const j of grid.get(`${gr + dr},${gc + dc}`) ?? []) {
          const rj = Math.floor(j / w);
          const cj = j - rj * w;
          if (Math.max(Math.abs(rj - r), Math.abs(cj - c)) <= d) {
            close = true;
            break;
          }
        }
      }
    }
    if (close) continue;
    kept.push(i);
    const key = `${gr},${gc}`;
    grid.set(key, [...(grid.get(key) ?? []), i]);
  }
  return kept;
}

/** Tree canopy and crown apexes on the high resolution mosaic. */
export function analyzeCrowns(mosaic: Mosaic, ring: Ring): CrownAnalysis {
  const { width: w, height: h, rgb, pixelM: px } = mosaic;
  const n = w * h;
  const exg = new Float32Array(n);
  const lum = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r = rgb[i * 3] / 255;
    const g = rgb[i * 3 + 1] / 255;
    const b = rgb[i * 3 + 2] / 255;
    const s = r + g + b + 1e-6;
    exg[i] = (2 * g) / s - r / s - b / s;
    lum[i] = (r + g + b) / 3;
  }
  const inside = rasterize(
    ring.map(p => toPixel(mosaic, p)),
    w,
    h,
  );
  const vegRaw = new Uint8Array(n);
  for (let i = 0; i < n; i++) vegRaw[i] = exg[i] > CROWN.exgMin ? 1 : 0;
  const veg = opening(vegRaw, w, h);

  const lumS = gaussian(lum, w, h, 1.0 / px);
  const exgS = gaussian(exg, w, h, 1.0 / px);
  const raw = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    raw[i] = exgS[i] > CROWN.exgCrown && lumS[i] < CROWN.lumCrown ? 1 : 0;
  }
  let canopy = opening(raw, w, h);
  for (let i = 0; i < n; i++) canopy[i] = canopy[i] && inside[i] ? 1 : 0;
  canopy = removeSmall(canopy, w, h, CROWN.minCrownM2 / (px * px));

  const smooth = gaussian(lum, w, h, CROWN.sigmaM / px);
  const minDist = Math.max(1, Math.round(CROWN.minDistanceM / px));
  const apex = peaks(smooth, canopy, w, h, minDist);

  let insideCount = 0;
  let vegCount = 0;
  let canopyCount = 0;
  for (let i = 0; i < n; i++) {
    if (!inside[i]) continue;
    insideCount++;
    if (veg[i]) vegCount++;
    if (canopy[i]) canopyCount++;
  }
  const crownPixels: [number, number][] = apex.map(i => [i % w, Math.floor(i / w)]);
  const area = px * px;
  return {
    pixelM: px,
    polygonAreaM2: insideCount * area,
    vegetationAreaM2: vegCount * area,
    crownAreaM2: canopyCount * area,
    crownCover: insideCount ? canopyCount / insideCount : 0,
    crowns: crownPixels.map(([c, r]) => pixelToLonLat(mosaic, c, r)),
    crownPixels,
    canopy,
    inside,
  };
}
