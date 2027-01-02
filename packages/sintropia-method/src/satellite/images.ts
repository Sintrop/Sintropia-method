import { encode } from 'jpeg-js';
import { Buffer } from 'buffer';
import { Bounds, LonLat, Ring } from './geometry';
import { Mosaic, toPixel } from './highResolution';

// jpeg-js writes its output with the global Buffer, which browsers and Electron
// renderers do not define; React Native gets it from the app's polyfills.
const scope = globalThis as unknown as { Buffer?: typeof Buffer };
scope.Buffer ??= Buffer;

/** Web Mercator placement of a mosaic. */
export type Georef = Pick<Mosaic, 'left' | 'top' | 'resolution'>;

/** Rectangular piece of the mosaic, with its offset, for the reports. */
export interface ImageCrop {
  jpeg: string; // base64
  width: number;
  height: number;
  col0: number;
  row0: number;
  /** Mosaic the crop was cut from; crops saved before it existed use the analysis mosaic. */
  geo?: Georef;
}

/** Position of a lon/lat point in the crop, in crop pixels. */
export function cropProjector(crop: ImageCrop, fallback: Georef) {
  const geo = crop.geo ?? fallback;
  return (p: LonLat): [number, number] => {
    const [c, r] = toPixel(geo as Mosaic, p);
    return [c - crop.col0, r - crop.row0];
  };
}

export function toBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64');
}

export function encodeJpeg(rgb: Uint8Array, width: number, height: number, quality = 92): string {
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0, j = 0; i < rgb.length; i += 3, j += 4) {
    rgba[j] = rgb[i];
    rgba[j + 1] = rgb[i + 1];
    rgba[j + 2] = rgb[i + 2];
    rgba[j + 3] = 255;
  }
  const out = encode({ data: rgba, width, height }, quality);
  return toBase64(new Uint8Array(out.data));
}

/** Side, in pixels, that small report images are enlarged to. */
const UPSCALE_TARGET = 1600;

/** Bilinear enlargement of an RGB image by an integer factor. */
export function upscale(rgb: Uint8Array, width: number, height: number, k: number): Uint8Array {
  const w = width * k;
  const h = height * k;
  const out = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    const sy = Math.min(height - 1, Math.max(0, (y + 0.5) / k - 0.5));
    const y0 = Math.floor(sy);
    const y1 = Math.min(height - 1, y0 + 1);
    const fy = sy - y0;
    for (let x = 0; x < w; x++) {
      const sx = Math.min(width - 1, Math.max(0, (x + 0.5) / k - 0.5));
      const x0 = Math.floor(sx);
      const x1 = Math.min(width - 1, x0 + 1);
      const fx = sx - x0;
      const a = (y0 * width + x0) * 3;
      const b = (y0 * width + x1) * 3;
      const c = (y1 * width + x0) * 3;
      const d = (y1 * width + x1) * 3;
      const o = (y * w + x) * 3;
      for (let ch = 0; ch < 3; ch++) {
        const top = rgb[a + ch] + (rgb[b + ch] - rgb[a + ch]) * fx;
        const bottom = rgb[c + ch] + (rgb[d + ch] - rgb[c + ch]) * fx;
        out[o + ch] = Math.round(top + (bottom - top) * fy);
      }
    }
  }
  return out;
}

/** Crop of the mosaic around the area, with a margin in meters. */
export function cropAroundArea(m: Mosaic, ring: Ring, marginM = 15, maxSide = 2600): ImageCrop {
  const px = ring.map(p => toPixel(m, p));
  const margin = marginM / m.pixelM;
  const col0 = Math.max(0, Math.floor(Math.min(...px.map(p => p[0])) - margin));
  const row0 = Math.max(0, Math.floor(Math.min(...px.map(p => p[1])) - margin));
  const col1 = Math.min(m.width, Math.ceil(Math.max(...px.map(p => p[0])) + margin));
  const row1 = Math.min(m.height, Math.ceil(Math.max(...px.map(p => p[1])) + margin));
  const step = Math.max(1, Math.ceil(Math.max(col1 - col0, row1 - row0) / maxSide));
  const width = Math.floor((col1 - col0) / step);
  const height = Math.floor((row1 - row0) / step);
  const rgb = new Uint8Array(width * height * 3);
  for (let r = 0; r < height; r++) {
    for (let c = 0; c < width; c++) {
      const src = ((row0 + r * step) * m.width + col0 + c * step) * 3;
      const dst = (r * width + c) * 3;
      rgb[dst] = m.rgb[src];
      rgb[dst + 1] = m.rgb[src + 1];
      rgb[dst + 2] = m.rgb[src + 2];
    }
  }
  // small crops are enlarged here (bilinear) instead of by the PDF viewer, which blurs them
  const k = Math.min(4, Math.floor(UPSCALE_TARGET / Math.max(width, height)));
  const out = k >= 2 ? upscale(rgb, width, height, k) : rgb;
  return {
    jpeg: encodeJpeg(out, width * (k >= 2 ? k : 1), height * (k >= 2 ? k : 1)),
    width: width * step,
    height: height * step,
    col0,
    row0,
    geo: { left: m.left, top: m.top, resolution: m.resolution },
  };
}

type Ramp = [number, [number, number, number]][];

export const RAMP_CANOPY: Ramp = [
  [0, [255, 255, 229]],
  [0.25, [217, 240, 163]],
  [0.5, [120, 198, 121]],
  [0.75, [35, 132, 67]],
  [1, [0, 69, 41]],
];

export const RAMP_TEMPERATURE: Ramp = [
  [0, [49, 54, 149]],
  [0.25, [116, 173, 209]],
  [0.5, [255, 255, 191]],
  [0.75, [244, 109, 67]],
  [1, [165, 0, 38]],
];

export function rampColor(ramp: Ramp, t: number): [number, number, number] {
  const x = Math.min(1, Math.max(0, t));
  for (let i = 1; i < ramp.length; i++) {
    if (x <= ramp[i][0]) {
      const [a, ca] = ramp[i - 1];
      const [b, cb] = ramp[i];
      const k = (x - a) / (b - a);
      return [0, 1, 2].map(j => Math.round(ca[j] + (cb[j] - ca[j]) * k)) as [number, number, number];
    }
  }
  return ramp[ramp.length - 1][1];
}

/** Grid of values painted with a color ramp (NaN in gray), enlarged to about `target` pixels wide. */
export function gridToJpeg(
  values: ArrayLike<number>,
  width: number,
  height: number,
  min: number,
  max: number,
  ramp: Ramp,
  target = 1200,
): { jpeg: string; width: number; height: number } {
  const scale = Math.max(1, Math.round(target / width));
  const w = width * scale;
  const h = height * scale;
  const rgb = new Uint8Array(w * h * 3);
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      const v = values[Math.floor(r / scale) * width + Math.floor(c / scale)];
      const color = Number.isNaN(v) ? [200, 200, 200] : rampColor(ramp, (v - min) / (max - min || 1));
      rgb.set(color, (r * w + c) * 3);
    }
  }
  return { jpeg: encodeJpeg(rgb, w, h), width: w, height: h };
}

/** Points of a ring in a lon/lat grid image of size w × h. */
export function ringOnBounds(ring: Ring, b: Bounds, w: number, h: number): [number, number][] {
  return ring.map(([lon, lat]: LonLat) => [
    ((lon - b.minLon) / (b.maxLon - b.minLon)) * w,
    ((b.maxLat - lat) / (b.maxLat - b.minLat)) * h,
  ]);
}
