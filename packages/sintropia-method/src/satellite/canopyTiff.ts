import { inflate } from 'pako';

/**
 * Minimal reader for the Meta/WRI canopy height tiles: BigTIFF, uint8,
 * one row per strip, deflate with horizontal predictor. Only the rows of
 * the requested window are downloaded.
 */

interface Directory {
  width: number;
  height: number;
  littleEndian: boolean;
  offsetsAt: number;
  offsetsSize: number;
  countsAt: number;
  countsSize: number;
  originX: number;
  originY: number;
  resX: number;
  resY: number;
  predictor: number;
}

export async function range(url: string, start: number, end: number): Promise<DataView> {
  const response = await fetch(url, { headers: { Range: `bytes=${start}-${end - 1}` } });
  if (!response.ok && response.status !== 206) throw new Error(`${url}: ${response.status}`);
  return new DataView(await response.arrayBuffer());
}

const TYPE_SIZE: Record<number, number> = { 3: 2, 4: 4, 12: 8, 16: 8 };

function readValue(v: DataView, at: number, type: number, le: boolean): number {
  switch (type) {
    case 3: return v.getUint16(at, le);
    case 4: return v.getUint32(at, le);
    case 12: return v.getFloat64(at, le);
    case 16: return Number(v.getBigUint64(at, le));
    default: throw new Error(`tiff type ${type}`);
  }
}

async function readDirectory(url: string): Promise<Directory> {
  const head = await range(url, 0, 16);
  const le = head.getUint16(0) === 0x4949;
  if (head.getUint16(2, le) !== 43) throw new Error('not a BigTIFF');
  const ifd = Number(head.getBigUint64(8, le));
  const countView = await range(url, ifd, ifd + 8);
  const n = Number(countView.getBigUint64(0, le));
  const entries = await range(url, ifd + 8, ifd + 8 + n * 20);
  const tags = new Map<number, { type: number; count: number; at: number }>();
  for (let i = 0; i < n; i++) {
    const p = i * 20;
    tags.set(entries.getUint16(p, le), {
      type: entries.getUint16(p + 2, le),
      count: Number(entries.getBigUint64(p + 4, le)),
      at: p + 12,
    });
  }
  const inline = (tag: number) => {
    const t = tags.get(tag)!;
    return readValue(entries, t.at, t.type, le);
  };
  const pointer = (tag: number) => Number(entries.getBigUint64(tags.get(tag)!.at, le));
  const doubles = async (tag: number) => {
    const t = tags.get(tag)!;
    const v = await range(url, pointer(tag), pointer(tag) + t.count * 8);
    return Array.from({ length: t.count }, (_, i) => v.getFloat64(i * 8, le));
  };
  const scale = await doubles(33550);
  const tie = await doubles(33922);
  return {
    width: inline(256),
    height: inline(257),
    littleEndian: le,
    offsetsAt: pointer(273),
    offsetsSize: TYPE_SIZE[tags.get(273)!.type],
    countsAt: pointer(279),
    countsSize: TYPE_SIZE[tags.get(279)!.type],
    originX: tie[3] - tie[0] * scale[0],
    originY: tie[4] + tie[1] * scale[1],
    resX: scale[0],
    resY: -scale[1],
    predictor: tags.has(317) ? inline(317) : 1,
  };
}

export interface TiffWindow {
  width: number;
  height: number;
  data: Uint8Array;
  /** Projected coordinates of the window's top-left corner and pixel size. */
  originX: number;
  originY: number;
  resX: number;
  resY: number;
  col0: number;
  row0: number;
}

/** Reads the window covering projected bounds [x0, y0, x1, y1] (y0 < y1). */
export async function readWindow(
  url: string,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): Promise<TiffWindow> {
  const d = await readDirectory(url);
  const le = d.littleEndian;
  const col0 = Math.max(0, Math.floor((x0 - d.originX) / d.resX));
  const col1 = Math.min(d.width, Math.ceil((x1 - d.originX) / d.resX));
  const row0 = Math.max(0, Math.floor((y1 - d.originY) / d.resY));
  const row1 = Math.min(d.height, Math.ceil((y0 - d.originY) / d.resY));
  const rows = row1 - row0;
  const offsets = await range(url, d.offsetsAt + row0 * d.offsetsSize, d.offsetsAt + row1 * d.offsetsSize);
  const counts = await range(url, d.countsAt + row0 * d.countsSize, d.countsAt + row1 * d.countsSize);
  const read = (v: DataView, i: number, size: number) =>
    size === 8 ? Number(v.getBigUint64(i * 8, le)) : v.getUint32(i * 4, le);
  const strips = Array.from({ length: rows }, (_, i) => ({
    offset: read(offsets, i, d.offsetsSize),
    count: read(counts, i, d.countsSize),
  }));
  const start = Math.min(...strips.map(s => s.offset));
  const end = Math.max(...strips.map(s => s.offset + s.count));
  const blob = new Uint8Array((await range(url, start, end)).buffer);
  const width = col1 - col0;
  const data = new Uint8Array(width * rows);
  strips.forEach((s, r) => {
    const row = inflate(blob.subarray(s.offset - start, s.offset - start + s.count));
    if (d.predictor === 2) {
      for (let i = 1; i < row.length; i++) row[i] = (row[i] + row[i - 1]) & 255;
    }
    data.set(row.subarray(col0, col1), r * width);
  });
  return {
    width,
    height: rows,
    data,
    originX: d.originX + col0 * d.resX,
    originY: d.originY + row0 * d.resY,
    resX: d.resX,
    resY: d.resY,
    col0,
    row0,
  };
}
