import { describe, expect, it } from '@jest/globals';
import { DateScanner } from '../src/satellite/canopyDate';

const square = (x: number, y: number, size: number) => [
  [x, y], [x + size, y], [x + size, y + size], [x, y + size], [x, y],
];
const feature = (date: string, coordinates: number[][][][]) => ({
  type: 'Feature',
  properties: { acq_date: date },
  geometry: { type: 'MultiPolygon', coordinates },
});
const file = JSON.stringify({
  type: 'FeatureCollection',
  features: [
    feature('2017-01-01', [[square(-50, -20, 1)], [square(-48, -20, 1)]]),
    feature('2018-02-02', [[square(-46, -20, 4), square(-45, -19, 1)]]),
    feature('2019-03-03', [[square(-45, -19, 1)]]),
  ],
});

function dateAt(point: [number, number], chunk: number) {
  const scanner = new DateScanner(point);
  const bytes = Uint8Array.from(file, c => c.charCodeAt(0));
  for (let i = 0; i < bytes.length; i += chunk) scanner.push(bytes.subarray(i, i + chunk));
  return scanner.finish();
}

describe('canopy image date', () => {
  it.each([1, 7, 100000])('finds the image over the point in pieces of %i bytes', chunk => {
    expect(dateAt([-49.5, -19.5], chunk)).toBe('2017-01-01');
    expect(dateAt([-47.5, -19.5], chunk)).toBe('2017-01-01');
    expect(dateAt([-45.5, -18.5], chunk)).toBe('2018-02-02');
    expect(dateAt([-44.5, -18.5], chunk)).toBe('2019-03-03');
    expect(dateAt([-10, 0], chunk)).toBeNull();
  });
});
