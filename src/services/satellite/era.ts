/**
 * Parameters of the satellite inspection method. They are fixed for every
 * inspection of an era and only change when the era changes.
 */

export const METHOD_VERSION = 'Sintropia Satélite v0.5';

export type AreaClass = 1 | 2 | 3 | 4 | 5 | 6;
export type BiodiversityLevel = 1 | 2 | 3;

export const AREA_CLASSES: AreaClass[] = [1, 2, 3, 4, 5, 6];
export const BIODIVERSITY_LEVELS: BiodiversityLevel[] = [1, 2, 3];

/** Trees per visible crown: the more mature the vegetation, the more plants under the canopy. */
export const CLASS_FACTORS: Record<AreaClass, number> = {
  1: 1.0,
  2: 1.5,
  3: 4.5,
  4: 8.0,
  5: 10.0,
  6: 12.21,
};

/** Fisher's alpha by biodiversity level, each level with about twice the diversity of the previous one. */
export const FISHER_ALPHAS: Record<BiodiversityLevel, number> = {
  1: 4.0,
  2: 8.0,
  3: 20.0,
};


/** RegenerationCreditImpact.CARBON_PER_TREE = 100000 g. */
export const CARBON_KG_PER_TREE = 100;

/**
 * RegenerationIndexRules thresholds of the v2 contracts: the first range whose
 * minimum is reached gives the points.
 */
export const TREES_THRESHOLDS = [50000, 25000, 12500, 6250, 3125, 30];
export const SPECIES_THRESHOLDS = [160, 120, 80, 40, 20, 10];
export const INDEX_POINTS = [32, 16, 8, 4, 2, 1, 0];

/** Crown detection on the high resolution image. */
export const CROWN = {
  exgMin: 0.15,
  exgCrown: 0.2,
  lumCrown: 0.27,
  minCrownM2: 3.0,
  sigmaM: 0.8,
  minDistanceM: 1.5,
};

/** Sentinel-2: woody cover is NDVI above this value even in the dry season. */
export const S2 = {
  woodyNdvi: 0.7,
  dryPercentile: 20,
  maxBlue: 0.08,
  minClearScenes: 6,
  woodyEstablished: 0.2,
};

export const CHANGE_ALERT = { gain: 0.15, loss: 0.1, oldImageMonths: 12 };

export const INDICATORS = {
  fireRingM: 1000,
  temperatureRingM: 500,
  canopyTallM: 5,
  neighbourhoodM: 500,
};

export function rangeIndex(value: number, thresholds: number[]): number {
  const i = thresholds.findIndex(limit => value >= limit);
  return i === -1 ? thresholds.length : i;
}

export function indexPoints(trees: number, species: number) {
  const treesPoints = INDEX_POINTS[rangeIndex(trees, TREES_THRESHOLDS)];
  const speciesPoints = INDEX_POINTS[rangeIndex(species, SPECIES_THRESHOLDS)];
  return { trees: treesPoints, species: speciesPoints, total: treesPoints + speciesPoints };
}

export function fisherSpecies(trees: number, alpha: number): number {
  return trees > 0 ? alpha * Math.log(1 + trees / alpha) : 0;
}

/** Colors of the zones (Z1, Z2...) on the map and in the reports; the remainder uses the last one. */
export const ZONE_COLORS = ['#38BDF8', '#F472B6', '#A78BFA', '#34D399', '#FB923C', '#F87171'];
export const REMAINDER_COLOR = '#FFE066';

export function zoneColor(index: number, remainder: boolean): string {
  return remainder ? REMAINDER_COLOR : ZONE_COLORS[index % ZONE_COLORS.length];
}
