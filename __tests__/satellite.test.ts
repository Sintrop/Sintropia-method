import { describe, expect, it } from '@jest/globals';
import { fisherSpecies, indexPoints } from '../src/services/satellite/era';
import { computeResult, SatelliteData } from '../src/services/satellite/analysis';
import { rasterize } from '../src/services/satellite/geometry';
import { parseNpy } from '../src/services/satellite/planetary';

// 100 m × 100 m square near Santa Terra
const d = 100 / 111320;
const lat0 = -20.58;
const lon0 = -47.23;
const dl = 100 / (111320 * Math.cos((lat0 * Math.PI) / 180));
const square: [number, number][] = [
  [lon0, lat0],
  [lon0 + dl, lat0],
  [lon0 + dl, lat0 + d],
  [lon0, lat0 + d],
];

function fakeData(crowns: [number, number][]): SatelliteData {
  return {
    version: 'test',
    createdAt: '2026-12-01',
    today: '2026-12-01',
    ring: square,
    declaredAreaM2: 10000,
    geodesicAreaM2: 10000,
    highResolution: { date: '2026-06-01', resolutionM: 0.5, source: null, product: null, sensor: null, release: null, zoom: 18, pixelM: 0.56, width: 0, height: 0, left: 0, top: 0, resolution: 0.6 },
    crowns: { list: crowns, pixels: crowns.map(() => [0, 0]), crownAreaM2: 0, vegetationAreaM2: 0, polygonAreaM2: 10000, cover: 0 },
    errors: {},
  };
}

describe('satellite method', () => {
  it('applies the RegenerationIndexRules ranges', () => {
    expect(indexPoints(29, 9)).toEqual({ trees: 0, species: 0, total: 0 });
    expect(indexPoints(30, 10)).toEqual({ trees: 1, species: 1, total: 2 });
    expect(indexPoints(2640, 98)).toEqual({ trees: 1, species: 8, total: 9 });
    expect(indexPoints(3125, 120)).toEqual({ trees: 2, species: 16, total: 18 });
    expect(indexPoints(50000, 160)).toEqual({ trees: 32, species: 32, total: 64 });
  });

  it('uses the Fisher log-series for species', () => {
    expect(fisherSpecies(0, 8)).toBe(0);
    expect(Math.round(fisherSpecies(2640, 20))).toBe(98);
  });

  it('multiplies the crowns of each plot by its class factor', () => {
    // 10 crowns in the west half, 4 in the east half
    const west = Array.from({ length: 10 }, (_, i) => [lon0 + dl * 0.2, lat0 + d * (0.05 + i * 0.09)] as [number, number]);
    const east = Array.from({ length: 4 }, (_, i) => [lon0 + dl * 0.8, lat0 + d * (0.1 + i * 0.2)] as [number, number]);
    const data = fakeData([...west, ...east]);
    const westPlot: [number, number][] = [
      [lon0 - dl, lat0 - d],
      [lon0 + dl / 2, lat0 - d],
      [lon0 + dl / 2, lat0 + 2 * d],
      [lon0 - dl, lat0 + 2 * d],
    ];
    const r = computeResult(data, {
      plots: [{ id: 'a', name: 'SAF', areaClass: 5, ring: westPlot }],
      remainderName: 'Pasto',
      remainderClass: 2,
      biodiversityLevel: 2,
    });
    expect(r.plots.map(p => p.crowns)).toEqual([10, 4]);
    expect(r.trees).toBe(10 * 10 + 4 * 1.5);
    expect(Math.round(r.plots[0].areaM2 / 100)).toBe(50);
    expect(r.carbonT).toBeCloseTo(10.6, 5);
  });

  it('never estimates more species than trees', () => {
    const data = fakeData([[lon0 + dl / 2, lat0 + d / 2]]);
    const r = computeResult(data, { plots: [], remainderName: 'Área', remainderClass: 1, biodiversityLevel: 3 });
    expect(r.trees).toBe(1);
    expect(r.species).toBeLessThanOrEqual(r.trees);
  });

  it('rasterizes a polygon by pixel centers', () => {
    const mask = rasterize([[1, 1], [3, 1], [3, 3], [1, 3]], 4, 4);
    expect(Array.from(mask)).toEqual([0, 0, 0, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 0, 0, 0]);
  });

  it('reads NumPy arrays from the data API', () => {
    const header = "{'descr': '<u2', 'fortran_order': False, 'shape': (2, 1, 2), }";
    const padded = header.padEnd(117, ' ') + '\n';
    const bytes = new Uint8Array(10 + padded.length + 8);
    bytes.set([0x93, 78, 85, 77, 80, 89, 1, 0, padded.length, 0]);
    for (let i = 0; i < padded.length; i++) bytes[10 + i] = padded.charCodeAt(i);
    new Uint16Array(bytes.buffer, 10 + padded.length, 4).set([1, 2, 255, 0]);
    const { shape, bands } = parseNpy(bytes.buffer);
    expect(shape).toEqual([2, 1, 2]);
    expect(Array.from(bands[0])).toEqual([1, 2]);
    expect(Array.from(bands[1])).toEqual([255, 0]);
  });
});
