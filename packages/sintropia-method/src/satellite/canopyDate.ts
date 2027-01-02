import { range } from './canopyTiff';
import type { LonLat } from './geometry';

const CHUNK_BYTES = 8 * 1024 * 1024;
/** Bytes read between pauses, so the screen keeps responding. */
const SLICE_BYTES = 512 * 1024;

const QUOTE = 34;
const COMMA = 44;
const MINUS = 45;
const DOT = 46;
const ZERO = 48;
const NINE = 57;
const CLOSE = 93;

/**
 * Finds the acquisition date of the source image that covers a point, reading
 * the metadata GeoJSON in pieces. These files reach tens of megabytes, too much
 * to parse whole on a phone. Each feature brings its date before its geometry.
 */
export class DateScanner {
  /** Date of the image over the point, once its feature was fully read. */
  found: string | null = null;
  private inText = false;
  private text = '';
  private key = '';
  private date: string | null = null;
  /** Number being read: digits so far, scale of the decimals and sign. */
  private digits = 0;
  private scale = 0;
  private negative = false;
  private reading = false;
  /** Numbers read in the current bracket. */
  private count = 0;
  private x = 0;
  private y = 0;
  private hasPrevious = false;
  private previousX = 0;
  private previousY = 0;
  private inside = false;

  constructor(private readonly point: LonLat) {}

  push(bytes: Uint8Array) {
    for (let i = 0; i < bytes.length && !this.found; i++) {
      const b = bytes[i];
      if (this.inText) {
        if (b === QUOTE) this.endText();
        else this.text += String.fromCharCode(b);
      } else if (b >= ZERO && b <= NINE) {
        this.reading = true;
        this.digits = this.digits * 10 + (b - ZERO);
        this.scale *= 10;
      } else if (b === COMMA || b === CLOSE) {
        if (this.reading) this.endNumber();
        if (b === CLOSE) this.closeBracket();
      } else if (b === DOT) {
        this.scale = 1;
      } else if (b === MINUS) {
        this.negative = true;
      } else if (b === QUOTE) {
        this.inText = true;
        this.text = '';
      }
    }
  }

  /** Ends the last feature. */
  finish() {
    if (!this.found && this.inside) this.found = this.date;
    return this.found;
  }

  private endText() {
    this.inText = false;
    if (this.key === 'acq_date') {
      this.finish();
      this.date = this.text;
      this.inside = false;
      this.hasPrevious = false;
    }
    this.key = this.text;
  }

  private endNumber() {
    let value = this.scale > 1 ? this.digits / this.scale : this.digits;
    if (this.negative) value = -value;
    if (this.count === 0) this.x = value;
    else if (this.count === 1) this.y = value;
    this.count++;
    this.digits = 0;
    this.scale = 0;
    this.negative = false;
    this.reading = false;
  }

  private closeBracket() {
    if (this.count >= 2) {
      if (this.hasPrevious) this.cross();
      this.previousX = this.x;
      this.previousY = this.y;
      this.hasPrevious = true;
    } else {
      this.hasPrevious = false;
    }
    this.count = 0;
  }

  /** Even-odd rule: each edge crossed by the ray from the point flips the side. */
  private cross() {
    const px = this.point[0];
    const py = this.point[1];
    const x0 = this.previousX;
    const y0 = this.previousY;
    if (y0 > py !== this.y > py && px < ((this.x - x0) * (py - y0)) / (this.y - y0) + x0) {
      this.inside = !this.inside;
    }
  }
}

export async function canopyImageDate(url: string, point: LonLat): Promise<string | null> {
  const scanner = new DateScanner(point);
  for (let start = 0; ; start += CHUNK_BYTES) {
    const view = await range(url, start, start + CHUNK_BYTES);
    const bytes = new Uint8Array(view.buffer);
    for (let i = 0; i < bytes.length; i += SLICE_BYTES) {
      scanner.push(bytes.subarray(i, i + SLICE_BYTES));
      if (scanner.found) return scanner.found;
      await new Promise(r => setTimeout(r, 0));
    }
    if (bytes.length < CHUNK_BYTES) return scanner.finish();
  }
}
