import * as turf from '@turf/turf';
import type { Feature, MultiPolygon, Polygon } from 'geojson';

export type LonLat = [number, number];
/** Closed or open ring of [lon, lat] points. */
export type Ring = LonLat[];

export interface Bounds {
  minLon: number;
  minLat: number;
  maxLon: number;
  maxLat: number;
}

export function ringFromCoordinates(
  coords: { latitude: string | number; longitude: string | number }[],
): Ring {
  return coords.map(c => [Number(c.longitude), Number(c.latitude)]);
}

export function closeRing(ring: Ring): Ring {
  const [a, b] = [ring[0], ring[ring.length - 1]];
  return a[0] === b[0] && a[1] === b[1] ? ring : [...ring, a];
}

export function ringBounds(ring: Ring): Bounds {
  const lons = ring.map(p => p[0]);
  const lats = ring.map(p => p[1]);
  return {
    minLon: Math.min(...lons),
    minLat: Math.min(...lats),
    maxLon: Math.max(...lons),
    maxLat: Math.max(...lats),
  };
}

export function expandBounds(b: Bounds, meters: number): Bounds {
  const lat = (b.minLat + b.maxLat) / 2;
  const dLat = meters / 111320;
  const dLon = meters / (111320 * Math.cos((lat * Math.PI) / 180));
  return {
    minLon: b.minLon - dLon,
    minLat: b.minLat - dLat,
    maxLon: b.maxLon + dLon,
    maxLat: b.maxLat + dLat,
  };
}

export function centroid(ring: Ring): LonLat {
  const c = turf.centroid(polygonFeature(ring)).geometry.coordinates;
  return [c[0], c[1]];
}

export function polygonFeature(ring: Ring): Feature<Polygon> {
  return turf.polygon([closeRing(ring)]);
}

/** Geodesic area in square meters. */
export function areaM2(geometry: Feature<Polygon | MultiPolygon> | null): number {
  return geometry ? turf.area(geometry) : 0;
}

export function pointInRing([x, y]: LonLat, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

/**
 * Boolean mask (1 = inside) of a polygon given in pixel coordinates
 * (col, row), testing each pixel center.
 */
export function rasterize(
  pixelRing: [number, number][],
  width: number,
  height: number,
): Uint8Array {
  const mask = new Uint8Array(width * height);
  const rows = pixelRing.map(p => p[1]);
  const r0 = Math.max(0, Math.floor(Math.min(...rows)));
  const r1 = Math.min(height - 1, Math.ceil(Math.max(...rows)));
  for (let r = r0; r <= r1; r++) {
    const y = r + 0.5;
    const xs: number[] = [];
    for (let i = 0, j = pixelRing.length - 1; i < pixelRing.length; j = i++) {
      const [xi, yi] = pixelRing[i];
      const [xj, yj] = pixelRing[j];
      if (yi > y !== yj > y) xs.push(((xj - xi) * (y - yi)) / (yj - yi) + xi);
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const c0 = Math.max(0, Math.ceil(xs[k] - 0.5));
      const c1 = Math.min(width - 1, Math.floor(xs[k + 1] - 0.5));
      for (let c = c0; c <= c1; c++) mask[r * width + c] = 1;
    }
  }
  return mask;
}

/** Part of `part` that falls inside `area`, minus what is already taken. */
export function clipPolygon(
  part: Ring,
  area: Ring,
  taken: Feature<Polygon | MultiPolygon> | null,
): Feature<Polygon | MultiPolygon> | null {
  let clipped = turf.intersect(
    turf.featureCollection([polygonFeature(part), polygonFeature(area)]),
  ) as Feature<Polygon | MultiPolygon> | null;
  if (clipped && taken) {
    clipped = turf.difference(
      turf.featureCollection([clipped, taken]),
    ) as Feature<Polygon | MultiPolygon> | null;
  }
  return clipped;
}

export function union(
  a: Feature<Polygon | MultiPolygon> | null,
  b: Feature<Polygon | MultiPolygon> | null,
): Feature<Polygon | MultiPolygon> | null {
  if (!a) return b;
  if (!b) return a;
  return turf.union(turf.featureCollection([a, b])) as Feature<
    Polygon | MultiPolygon
  > | null;
}

export function contains(
  geometry: Feature<Polygon | MultiPolygon> | null,
  p: LonLat,
): boolean {
  return geometry ? turf.booleanPointInPolygon(p, geometry) : false;
}

export function difference(
  a: Feature<Polygon | MultiPolygon>,
  b: Feature<Polygon | MultiPolygon>,
): Feature<Polygon | MultiPolygon> | null {
  return turf.difference(turf.featureCollection([a, b])) as Feature<Polygon | MultiPolygon> | null;
}

/** Outer rings of each part of a polygon or multipolygon. */
export function outerRings(g: Feature<Polygon | MultiPolygon> | null): Ring[] {
  if (!g) return [];
  const polys = g.geometry.type === 'Polygon' ? [g.geometry.coordinates] : g.geometry.coordinates;
  return polys.map(rings => rings[0] as Ring);
}

/** Every ring (outer and holes) of each part, for drawing with the even-odd rule. */
export function allRings(g: Feature<Polygon | MultiPolygon> | null): Ring[] {
  if (!g) return [];
  const polys = g.geometry.type === 'Polygon' ? [g.geometry.coordinates] : g.geometry.coordinates;
  return polys.flat() as Ring[];
}

/**
 * Part of a zone drawn by the inspector that lies inside the area, as a single
 * ring (the largest piece when the drawing crosses the area border more than once).
 */
export function zoneInsideArea(zone: Ring, area: Ring): Ring | null {
  const g = clipPolygon(zone, area, null);
  const rings = outerRings(g)
    .map(r => ({ r, a: turf.area(polygonFeature(r)) }))
    .sort((x, y) => y.a - x.a);
  return rings.length && rings[0].a > 1 ? rings[0].r : null;
}
