import { AllGeoJSON, bbox, booleanPointInPolygon, point } from '@turf/turf';
import type { Polygon } from 'geojson';

export function getRandomPointInPolygon(polygonCoords: [number, number][]): {
  latitude: number;
  longitude: number;
} {
  const polygon: Polygon = {
    type: 'Polygon',
    coordinates: [polygonCoords],
  };

  const [minLng, minLat, maxLng, maxLat] = bbox(polygon as AllGeoJSON);

  let attempts = 0;
  while (attempts < 1000) {
    const randomLng = minLng + Math.random() * (maxLng - minLng);
    const randomLat = minLat + Math.random() * (maxLat - minLat);
    const randomPoint = point([randomLng, randomLat]);

    if (booleanPointInPolygon(randomPoint, polygon)) {
      return {
        latitude: randomLat,
        longitude: randomLng,
      };
    }

    attempts++;
  }

  throw new Error(
    'No point found inside the polygon after several attempts.',
  );
}
