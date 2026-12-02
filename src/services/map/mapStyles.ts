import RNFS from 'react-native-fs';
import { ESRI_TILE_TEMPLATE } from '../satellite/highResolution';

/**
 * Map styles built only on free imagery, so the maps never depend on an
 * account, a key or a usage bill.
 *
 * - Esri World Imagery: high resolution, used online. Its tiles stay in the
 *   map's ordinary cache and are never downloaded in bulk.
 * - EOxCloudless 2016 (Sentinel-2, 10 m, CC BY 4.0): coarser, but its license
 *   allows apps to keep tiles on the device, so it is the layer downloaded for
 *   use in the field without signal and the one that shows when Esri cannot
 *   be reached.
 */
export const EOX_TILE_TEMPLATE =
  'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg';

/** Sentinel-2 has 10 m pixels: deeper zooms only enlarge the same image. */
export const EOX_MAX_ZOOM = 14;

/**
 * Deepest Esri zoom requested by default. Beyond the imagery Esri has for a
 * place it serves a gray "Map data not yet available" tile, and level 17 exists
 * almost everywhere, so deeper views enlarge level 17 instead.
 */
export const ESRI_MAX_ZOOM = 17;

/** Free font server (OpenFreeMap) for the labels drawn over the maps. */
const GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';

/** Font every SymbolLayer must name in `textFont`. */
export const MAP_FONT = ['Noto Sans Bold'];

const ESRI_ATTRIBUTION = 'Esri, Maxar, Earthstar Geographics';
const EOX_ATTRIBUTION =
  'EOxCloudless 2016 by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016)';

const BACKGROUND = {
  id: 'background',
  type: 'background',
  paint: { 'background-color': '#1f2a24' },
};

const eoxSource = {
  type: 'raster',
  tiles: [EOX_TILE_TEMPLATE],
  tileSize: 256,
  maxzoom: EOX_MAX_ZOOM,
  attribution: EOX_ATTRIBUTION,
};

/** Esri imagery over the Sentinel-2 layer, which covers gaps and offline use. */
export function satelliteStyle(esriMaxZoom: number = ESRI_MAX_ZOOM) {
  return {
    version: 8,
    glyphs: GLYPHS,
    sources: {
      eox: eoxSource,
      esri: {
        type: 'raster',
        tiles: [ESRI_TILE_TEMPLATE],
        tileSize: 256,
        maxzoom: esriMaxZoom,
        attribution: ESRI_ATTRIBUTION,
      },
    },
    layers: [
      BACKGROUND,
      { id: 'eox', type: 'raster', source: 'eox' },
      { id: 'esri', type: 'raster', source: 'esri' },
    ],
  };
}

export const SATELLITE_STYLE = satelliteStyle();

/** Only the layer whose license allows keeping tiles on the device. */
const OFFLINE_STYLE = {
  version: 8,
  glyphs: GLYPHS,
  sources: {
    eox: eoxSource,
    // empty: only there so the pack also stores the font used by the labels
    labels: {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    },
  },
  layers: [
    BACKGROUND,
    { id: 'eox', type: 'raster', source: 'eox' },
    {
      id: 'labels',
      type: 'symbol',
      source: 'labels',
      layout: { 'text-field': '', 'text-font': MAP_FONT },
    },
  ],
};

/**
 * Offline packs take a style URL, so the offline style is written to a local
 * file. Tiles are stored by URL, which lets the online style reuse them.
 */
export async function offlineStyleURL(): Promise<string> {
  const path = `${RNFS.DocumentDirectoryPath}/offline-map-style.json`;
  await RNFS.writeFile(path, JSON.stringify(OFFLINE_STYLE), 'utf8');
  return `file://${path}`;
}
