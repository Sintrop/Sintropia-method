import { describe, expect, it } from '@jest/globals';
import { computeResult, InspectorInputs, SatelliteData } from '../src/services/satellite/analysis';
import { calculationReportHtml, photoReportHtml, ReportInput } from '../src/services/satellite/report';
import { REPORT_TEXT } from '../src/services/satellite/reportText';
import { regenerationIndexSection } from '../src/services/inspection/reportText';
import { LANGS, dateText, num, toLang } from '../src/services/report/format';

const d = 100 / 111320;
const lat0 = -20.58;
const lon0 = -47.23;
const dl = 100 / (111320 * Math.cos((lat0 * Math.PI) / 180));

const data: SatelliteData = {
  version: 'Sintropia Satélite v0.5',
  createdAt: '2026-12-01',
  today: '2026-12-01',
  ring: [
    [lon0, lat0],
    [lon0 + dl, lat0],
    [lon0 + dl, lat0 + d],
    [lon0, lat0 + d],
  ],
  declaredAreaM2: 12345,
  geodesicAreaM2: 12000,
  highResolution: { date: '2026-06-01', resolutionM: 0.5, source: null, product: null, sensor: null, release: null, zoom: 18, pixelM: 0.56, width: 0, height: 0, left: 0, top: 0, resolution: 0.6 },
  crowns: { list: [[lon0 + dl / 2, lat0 + d / 2]], pixels: [[0, 0]], crownAreaM2: 0, vegetationAreaM2: 0, polygonAreaM2: 10000, cover: 0 },
  landCover: { source: 'ESA WorldCover', classes: { Árvores: 0.6, 'Campo/pasto': 0.4 }, neighbourhoodTrees: 0.3, nearestTreeM: null },
  errors: {},
} as SatelliteData;

const inputs: InspectorInputs = { plots: [], remainderName: 'Restante', remainderClass: 4, biodiversityLevel: 2 };

const input = (lang: 'pt' | 'en' | 'es'): ReportInput => ({
  regenerator: { id: 7, name: 'Sítio Teste' },
  data,
  inputs,
  result: computeResult(data, inputs),
  images: { vhr: { jpeg: '', width: 700, height: 700, col0: 0, row0: 0 } },
  logo: '',
  appVersion: '1.0.0',
  generatedAt: '2026-12-02',
  lang,
});

describe('report languages', () => {
  it('formats numbers and dates by language', () => {
    expect(num(12345.6, 1, 'pt')).toBe('12.345,6');
    expect(num(12345.6, 1, 'es')).toBe('12.345,6');
    expect(num(12345.6, 1, 'en')).toBe('12,345.6');
    expect(dateText('2026-12-02', 'pt')).toBe('02/12/2026');
    expect(dateText('2026-12-02', 'en')).toBe('2026-12-02');
    expect(toLang('es-AR')).toBe('es');
    expect(toLang(undefined)).toBe('pt');
  });

  it('writes the satellite reports in the chosen language', () => {
    const pt = calculationReportHtml(input('pt'));
    const en = calculationReportHtml(input('en'));
    const es = calculationReportHtml(input('es'));
    expect(pt).toContain('Relatório de inspeção por satélite');
    expect(pt).toContain('12.345 m²');
    expect(en).toContain('Satellite inspection report');
    expect(en).toContain('12,345 m²');
    expect(en).toContain('Sintropia Satellite v0.5');
    expect(en).toContain('Trees 60%');
    expect(en).not.toMatch(/Árvores|Relatório|Glossário/);
    expect(es).toContain('Informe de inspección satelital');
    expect(es).toContain('Árboles 60%');
    expect(es).toContain('Glosario');
    expect(photoReportHtml(input('en'))).toContain('Satellite inspection photo report');
    expect(photoReportHtml(input('es'))).toContain('Informe de fotos de la inspección satelital');
  });

  it('has the same terms in every language', () => {
    const keys = Object.keys(REPORT_TEXT.pt.terms).sort();
    LANGS.forEach(lang => expect(Object.keys(REPORT_TEXT[lang].terms).sort()).toEqual(keys));
  });

  it('writes the in-person score tables in the chosen language', () => {
    expect(regenerationIndexSection('pt')).toContain('Árvores ≥ 50.000');
    expect(regenerationIndexSection('en')).toContain('25,000 ≤ Trees &lt; 50,000');
    expect(regenerationIndexSection('es')).toContain('Biodiversidad &lt; 10');
  });
});
