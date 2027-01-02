# @sintrop/sintropia-method

The Sintropia evaluation method of the Regeneration Credit, independent of any
app or platform. It estimates the trees and species of a regeneration area,
computes the score with the ranges of the `RegenerationIndexRules` contract and
writes the reports in Portuguese, English or Spanish.

## Contents

- **Satellite method** (`src/satellite`): high resolution imagery and crown
  count, Sentinel-2 history, fire, surface temperature, canopy height, land
  cover, relief and biome; the class and biodiversity level set by the
  inspector turn crowns into trees and species (`computeResult`).
- **In-person method** (`src/inPerson`): random sampling points, extrapolation
  of the sampled trees to the whole area and the score tables of the reports.
- **Reports**: `calculationReportHtml` and `photoReportHtml` return complete
  HTML documents; the host turns them into PDF.
- **Formatting** (`src/format.ts`): numbers and dates in each language.

## What each host provides

The package only uses `fetch` and plain TypeScript, so it runs in React Native,
in the browser and in Electron. Each host supplies:

- where inspection data and images are stored;
- how report HTML becomes a PDF (react-native-html-to-pdf in the app,
  `webContents.printToPDF` in Electron, the print dialog in a browser);
- in a browser, a proxy for the canopy height files
  (`dataforgood-fb-data.s3.amazonaws.com` sends no CORS headers). Esri, EOX and
  Microsoft Planetary Computer can be read directly.

## Data sources

All free: Esri World Imagery, EOxCloudless 2016, Sentinel-2 L2A, MODIS
MCD64A1, Landsat 8/9, ESA WorldCover, Copernicus DEM (via Microsoft Planetary
Computer), Meta/WRI canopy height and IBGE biomes.

## Development

Inside the Sintropia app repository the package is resolved by path
(`tsconfig.json`, `metro.config.js`, `jest.config.js`).

```bash
npx tsc -p packages/sintropia-method
npx jest packages/sintropia-method
```

## License

GPL-3.0-or-later, the same as the Sintropia app.
