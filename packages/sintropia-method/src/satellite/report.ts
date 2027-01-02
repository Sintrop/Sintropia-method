import { InspectorInputs, SatelliteData, SatelliteResult } from './analysis';
import {
  AREA_CLASSES,
  BIODIVERSITY_LEVELS,
  CARBON_KG_PER_TREE,
  CLASS_FACTORS,
  FISHER_ALPHAS,
  INDICATORS,
  zoneColor,
  S2,
} from './era';
import { Bounds, Ring, allRings, centroid, closeRing, outerRings } from './geometry';
import { Mosaic, toPixel } from './highResolution';
import { ImageCrop, cropProjector } from './images';
import { REPORT_TEXT, ReportText } from './reportText';
import { Lang, dateText, num as formatNum } from '../format';

export interface ReportImages {
  vhr: ImageCrop;
  location?: ImageCrop & { mosaic: Pick<Mosaic, 'left' | 'top' | 'resolution'> };
  s2TrueColor?: string;
  s2Ndvi?: string;
  /** One dry-season Sentinel-2 pass per year, as data URIs. */
  s2Yearly?: { year: number; date: string; bounds: Bounds; trueColor?: string; ndvi?: string }[];
  canopy?: { jpeg: string; width: number; height: number; bounds: Bounds };
  temperature?: { jpeg: string; width: number; height: number; bounds: Bounds; min: number; max: number };
  canopyMax?: number;
}

export interface ReportInput {
  regenerator: { id?: number; name: string; address?: string };
  data: SatelliteData;
  inputs: InspectorInputs;
  result: SatelliteResult;
  images: ReportImages;
  logo: string;
  appVersion: string;
  generatedAt: string;
  lang?: Lang;
}

/* ------------------------------------------------------------- formatting */

// Language of the report being built; set at the start of each report.
let L: Lang = 'pt';
let T: ReportText = REPORT_TEXT.pt;

function setLang(lang: Lang = 'pt') {
  L = lang;
  T = REPORT_TEXT[lang];
}

const num = (n: number, digits = 0) => formatNum(n, digits, L);
const dateBr = (iso?: string | null) => dateText(iso, L);

const pct = (x: number) => `${Math.round(x * 100)}%`;
const tons = (x: number) => num(x, x < 100 ? 1 : 0);
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function plotLabel(i: number, remainder: boolean) {
  return remainder ? 'R' : `Z${i + 1}`;
}

function swatch(i: number, remainder: boolean) {
  return `<span class="sw" style="background:${zoneColor(i, remainder)}"></span>${plotLabel(i, remainder)}`;
}

/* ------------------------------------------------------------------ figures */

const points = (ring: Ring, xy: (p: [number, number]) => [number, number]) =>
  closeRing(ring)
    .map(p => xy(p).map(v => v.toFixed(1)).join(','))
    .join(' ');

/**
 * High resolution image with the area and, optionally, the crown apexes and
 * the zones. With zones, each crown takes the color of the zone it counts in.
 */
function vhrFigure(input: ReportInput, withCrowns: boolean, withZones: boolean): string {
  const { data, images, result: r } = input;
  const crop = images.vhr;
  const base = data.highResolution as unknown as Mosaic;
  const xy = cropProjector(crop, base);
  const scale = crop.width / 700;
  const zones = withZones
    ? r.plots
        .map((p, i) => {
          const color = zoneColor(i, p.remainder);
          const d = allRings(p.shape).map(ring => `M${points(ring, xy).replace(/ /g, 'L')}Z`).join('');
          const label = outerRings(p.shape)[0];
          return (
            (d ? `<path d="${d}" fill-rule="evenodd" fill="${color}" fill-opacity="0.22" stroke="${color}" stroke-width="${2 * scale}"/>` : '') +
            (label && !p.remainder ? labelAt(label, xy, plotLabel(i, p.remainder), color, scale) : '')
          );
        })
        .join('')
    : '';
  const crowns = withCrowns
    ? data.crowns.list
        .map((c, i) => {
          const [x, y] = xy(c);
          const k = r.crownPlot[i];
          const fill = withZones ? zoneColor(k, r.plots[k]?.remainder ?? true) : '#ffe066';
          return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${3.6 * scale}" fill="${fill}" stroke="#13342a" stroke-width="${0.8 * scale}"/>`;
        })
        .join('')
    : '';
  const pixelM = data.highResolution.pixelM * ((crop.geo ?? base).resolution / base.resolution);
  return `<div class="fig"><img src="data:image/jpeg;base64,${crop.jpeg}"/>
<svg viewBox="0 0 ${crop.width} ${crop.height}" preserveAspectRatio="none">${zones}
<polygon points="${points(data.ring, xy)}" fill="none" stroke="#e09f2e" stroke-width="${3 * scale}"/>${crowns}${scaleBar(crop.width, crop.height, pixelM, scale)}</svg></div>`;
}

function labelAt(ring: Ring, xy: (p: [number, number]) => [number, number], text: string, color: string, figureScale: number) {
  const scale = figureScale * 1.8;
  const c = centroid(ring);
  const [cx, cy] = xy(c);
  return `<rect x="${cx - 16 * scale}" y="${cy - 10 * scale}" width="${32 * scale}" height="${20 * scale}" rx="${5 * scale}" fill="#13342a" stroke="${color}" stroke-width="${1.5 * scale}"/><text x="${cx}" y="${cy + 5 * scale}" font-size="${13 * scale}" font-weight="700" fill="#fff" text-anchor="middle" font-family="Helvetica">${text}</text>`;
}

function scaleBar(w: number, h: number, pixelM: number, scale: number) {
  const target = w * pixelM * 0.2;
  const meters = [5, 10, 20, 50, 100, 200, 500].filter(v => v <= target).pop() ?? 5;
  const len = meters / pixelM;
  const x = w * 0.05;
  const y = h * 0.94;
  return `<line x1="${x}" y1="${y}" x2="${x + len}" y2="${y}" stroke="#fff" stroke-width="${5 * scale}"/><text x="${x + len / 2}" y="${y - 8 * scale}" font-size="${14 * scale}" fill="#fff" text-anchor="middle" font-family="Helvetica">${meters} m</text>`;
}

function gridFigure(img: string, w: number, h: number, ring: Ring, bounds: Bounds, legend: string): string {
  const pts = closeRing(ring)
    .map(([lon, lat]) => `${(((lon - bounds.minLon) / (bounds.maxLon - bounds.minLon)) * w).toFixed(1)},${(((bounds.maxLat - lat) / (bounds.maxLat - bounds.minLat)) * h).toFixed(1)}`)
    .join(' ');
  const s = w / 600;
  return `<div class="fig"><img src="${img}"/><svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><polygon points="${pts}" fill="none" stroke="#fff" stroke-width="${5 * s}"/><polygon points="${pts}" fill="none" stroke="#e09f2e" stroke-width="${3 * s}"/></svg></div>${legend}`;
}

function rampLegend(min: string, max: string, colors: string[], label: string) {
  return `<div class="legend"><span>${min}</span><div class="bar" style="background:linear-gradient(90deg,${colors.join(',')})"></div><span>${max}</span><small>${label}</small></div>`;
}

/** NDVI of each clear scene and 90-day rolling median, with the image dates marked. */
function ndviChart(series: [string, number][], marks: [string, string, string][]): string {
  if (series.length < 2) return '';
  const W = 700;
  const H = 230;
  const L = 40;
  const R = 34;
  const T = 24;
  const B = 28;
  const t = (d: string) => new Date(`${d}T00:00:00Z`).getTime();
  const t0 = t(series[0][0]);
  const t1 = Math.max(t(series[series.length - 1][0]), ...marks.map(m => t(m[1])));
  const x = (d: string) => L + ((t(d) - t0) / (t1 - t0 || 1)) * (W - L - R);
  const y = (v: number) => T + (1 - Math.max(0, Math.min(1, v))) * (H - T - B);
  const pts = series.map(([d, v]) => `<circle cx="${x(d).toFixed(1)}" cy="${y(v).toFixed(1)}" r="1.8" fill="#0a6a3d" opacity="0.45"/>`).join('');
  const rolling = series.map(([d]) => {
    const vals = series.filter(([e]) => Math.abs(t(e) - t(d)) <= 45 * 864e5).map(s => s[1]).sort((a, b) => a - b);
    return `${x(d).toFixed(1)},${y(vals[Math.floor(vals.length / 2)]).toFixed(1)}`;
  });
  const grid = [0, 0.2, 0.4, 0.6, 0.8, 1]
    .map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="#e4dfd2"/><text x="${L - 6}" y="${y(v) + 3}" font-size="9" text-anchor="end" fill="#56615b">${num(v, 1)}</text>`)
    .join('');
  const y0 = Number(series[0][0].slice(0, 4));
  const y1 = new Date(t1).getUTCFullYear();
  const years = Array.from({ length: y1 - y0 + 2 }, (_, i) => y0 + i)
    .filter(yr => t(`${yr}-01-01`) >= t0 && t(`${yr}-01-01`) <= t1)
    .map(yr => `<text x="${x(`${yr}-01-01`)}" y="${H - 8}" font-size="9" text-anchor="middle" fill="#56615b">${yr}</text>`)
    .join('');
  const markLines = marks
    .map(([label, d, color]) => `<line x1="${x(d)}" x2="${x(d)}" y1="${T - 6}" y2="${H - B}" stroke="${color}" stroke-dasharray="4,3" stroke-width="1.4"/><text x="${x(d)}" y="${T - 10}" font-size="9" text-anchor="middle" fill="${color}">${label}</text>`)
    .join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}">${grid}${years}${pts}<polyline points="${rolling.join(' ')}" fill="none" stroke="#0a6a3d" stroke-width="1.8"/>${markLines}</svg>`;
}

/* ------------------------------------------------------------------- style */

const STYLE = `<link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,500&family=Figtree:wght@400;500;600&family=Anta&display=swap" rel="stylesheet">
<style>
@page{size:A4;margin:16mm 14mm 18mm}
*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact} body{font-family:Figtree,Helvetica,Arial,sans-serif;color:#1c3a2c;font-size:10pt;line-height:1.5;margin:0}
h1,h2,h3{font-family:Fraunces,Georgia,serif;font-weight:500;margin:0} h1{font-size:24pt;line-height:1.1}
h2{font-size:14pt;margin:18px 0 6px;color:#13342a;page-break-after:avoid} h3{font-size:11pt;margin:12px 0 4px;page-break-after:avoid}
.top{display:flex;align-items:center;gap:12px;border-bottom:1px solid #e4dfd2;padding-bottom:10px;margin-bottom:14px}
.top img{width:34px;height:34px} .marca{font-family:Anta,monospace;letter-spacing:.06em;color:#0a6a3d}
.top .dir{margin-left:auto;text-align:right;font-size:8.5pt;color:#4a6154}
.kicker{font-size:8pt;letter-spacing:.15em;text-transform:uppercase;color:#0a6a3d;font-weight:600;margin-bottom:4px}
.sub{color:#4a6154;margin:6px 0 14px}
.cards{display:flex;gap:8px;margin:10px 0 8px} .card{flex:1;background:#e9f3ec;border-radius:10px;padding:10px 12px}
.card.score{background:#13342a;color:#f3eee2} .card .n{font-family:Fraunces,Georgia,serif;font-size:22pt;line-height:1.1}
.card .l{font-size:7.5pt;text-transform:uppercase;letter-spacing:.12em;font-weight:600;opacity:.8} .card .f{font-size:8pt;color:#4a6154;margin-top:4px} .card.score .f{color:#b9cabf}
table{width:100%;border-collapse:collapse;font-size:9pt;margin:6px 0;page-break-inside:avoid} th,td{text-align:left;padding:5px 6px;border-bottom:1px solid #e4dfd2;vertical-align:top}
th{font-weight:600;color:#4a6154;font-size:7.5pt;text-transform:uppercase;letter-spacing:.06em} th.nc{text-transform:none;font-size:9pt} table.kv td:first-child{width:30%} tr.hl td{font-weight:600;background:#fdf6e8}
.box{border:1px solid #e4dfd2;border-radius:10px;padding:10px 12px;margin:8px 0}
.ok{border-left:4px solid #159a57;background:#e9f3ec;padding:8px 12px;border-radius:6px;margin:8px 0}
.alerta{border-left:4px solid #e09f2e;background:#fdf6e8;padding:8px 12px;border-radius:6px;margin:8px 0}
.fig{position:relative;margin:8px 0;page-break-inside:avoid} .fig img{width:100%;display:block;border-radius:6px} .fig svg{position:absolute;left:0;top:0;width:100%;height:100%}
.pair{display:flex;gap:10px} .pair>div{flex:1}
.years{display:grid;grid-template-columns:repeat(4,1fr);gap:6px 8px;page-break-inside:avoid} .years .fig{margin:0} .years .cap{margin:2px 0 4px;text-align:center}
.sw{display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:4px;vertical-align:baseline;border:1px solid rgba(0,0,0,.25)}
.cap{font-size:8pt;color:#4a6154;margin:2px 0 10px} .eq{font-family:Fraunces,Georgia,serif;font-size:10.5pt;background:#faf8f3;border-radius:8px;padding:8px 12px;margin:6px 0}
.chart{width:100%} .pb{page-break-before:always} .mono{font-family:Menlo,monospace;font-size:8pt;word-break:break-all}
h2.sec{font-size:9pt;font-family:Figtree,Helvetica,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:#0a6a3d;border-bottom:1px solid #e4dfd2;padding-bottom:4px}
.cols{display:flex;gap:6px} pre{font-family:Menlo,monospace;font-size:6.3pt;line-height:1.35;margin:0;flex:1}
.legend{display:flex;align-items:center;gap:8px;font-size:8pt;color:#4a6154;margin:-2px 0 10px} .legend .bar{flex:0 0 160px;height:8px;border-radius:4px} ul{margin:4px 0;padding-left:18px}
dl.gl{margin:6px 0} dl.gl dt{font-weight:600;color:#13342a;margin-top:7px;page-break-after:avoid} dl.gl dd{margin:1px 0 0 0;font-size:9pt;color:#33453a}
</style>`;

function header(input: ReportInput, kind: string) {
  return `<div class="top"><img src="${input.logo}"/><div class="marca">${T.brand}</div>
<div class="dir">${kind} · ${T.methodName(input.data.version)}<br/>${T.generated(dateBr(input.generatedAt), input.appVersion)}</div></div>`;
}

/** Land cover classes are stored with their Portuguese names. */
const LAND_COVER_CODES = Object.fromEntries(
  Object.entries(REPORT_TEXT.pt.landCover).map(([code, name]) => [name, Number(code)]),
);
const landCoverName = (name: string) => T.landCover[LAND_COVER_CODES[name]] ?? name;

/* ------------------------------------------------------- calculation report */

/** Regenerator and area data, the same in both reports. */
function regeneratorTable({ data, regenerator }: ReportInput): string {
  const coords = data.ring.map(([lon, lat]) => `${lat.toFixed(5)}, ${lon.toFixed(5)}`).join(' · ');
  return `<table class="kv">
${regenerator.id !== undefined ? `<tr><td>${T.regenerator}</td><td>#${regenerator.id} · ${esc(regenerator.name)}</td></tr>` : ''}
${regenerator.address ? `<tr><td>${T.wallet}</td><td class="mono">${regenerator.address}</td></tr>` : ''}
<tr><td>${T.declaredArea}</td><td>${num(data.declaredAreaM2)} m²</td></tr>
<tr><td>${T.geodesicArea}</td><td>${num(data.geodesicAreaM2)} m²</td></tr>
<tr><td>${T.polygonCoords}</td><td class="mono">${coords}</td></tr>
</table>`;
}

function glossary(keys: string[]): string {
  const items = keys.map(k => `<dt>${T.terms[k][0]}</dt><dd>${T.terms[k][1]}</dd>`).join('');
  return `<h2>${T.glossary}</h2><dl class="gl">${items}</dl>`;
}

export function calculationReportHtml(input: ReportInput): string {
  setLang(input.lang);
  const { data, result: r, inputs, regenerator } = input;
  const hr = data.highResolution;
  const s2 = data.sentinel2;
  const several = inputs.plots.length > 0;
  const level = inputs.biodiversityLevel;

  const plotRows = r.plots
    .map((p, i) => `<tr><td>${swatch(i, p.remainder)}</td><td>${esc(p.remainder ? T.remainder : p.name)}</td><td>${p.areaClass} · ${T.classNames[p.areaClass]}</td><td>${num(p.areaM2 / 1e4, 2)} ha</td><td>${num(p.crowns)}</td><td>${num(p.factor, 2)}</td><td>${num(p.trees)}</td></tr>`)
    .join('');
  const params = several
    ? `<div class="box"><b>${T.paramsTitle}</b><br/>${T.zonesIntro}
<table><tr><th></th><th>${T.zone}</th><th>${T.areaClassCol}</th><th>${T.area}</th><th>${T.crowns}</th><th>${T.factor}</th><th>${T.trees}</th></tr>${plotRows}
<tr class="hl"><td></td><td>${T.total}</td><td></td><td>${num(r.plots.reduce((a, p) => a + p.areaM2, 0) / 1e4, 2)} ha</td><td>${num(r.crowns)}</td><td></td><td>${num(r.trees)}</td></tr></table>
${T.areaLevel}: ${level} · ${T.levelNames[level]}</div>`
    : `<div class="box"><b>${T.paramsTitle}</b><br/>${T.singleClass}: ${inputs.remainderClass} · ${T.classNames[inputs.remainderClass]} ${T.singleZone}<br/>${T.level}: ${level} · ${T.levelNames[level]}</div>`;

  const eqTrees = several
    ? `${T.trees} = Σ (${T.eqZoneCrowns} × ${T.eqClassFactor}) = ${r.plots.map(p => `${num(p.crowns)} × ${num(p.factor, 2)}`).join(' + ')} = ${num(r.trees)}`
    : `${T.trees} = ${T.eqCrownsFound} × ${T.eqClassFactor} = ${num(r.crowns)} × ${num(r.plots[0].factor, 2)} = ${num(r.trees)}`;

  const h = s2?.history;
  const years = h ? Object.keys(h.years) : [];
  const established = !h ? '—' : h.establishedBeforeSeries ? T.establishedBefore2018 : h.establishedSince ? String(h.establishedSince) : T.notEstablished;
  const trend = !h ? '—' : T.trend[h.trend];

  const lc = data.landCover;
  const uses = lc ? Object.entries(lc.classes).filter(([, v]) => v >= 0.01).map(([k, v]) => `${landCoverName(k)} ${pct(v)}`).join(', ') : '—';
  const nearest = !lc ? '—' : lc.nearestTreeM === null ? T.nearestNone : lc.nearestTreeM < 15 ? T.nearestAdjacent : `${num(lc.nearestTreeM)} m`;

  const fo = data.fire;
  const monthText = (m: string) => dateBr(m.slice(0, 7));
  const fireText = !fo ? T.unavailable
    : `${fo.yearsInArea.length ? T.fireInArea(fo.yearsInArea.join(', '), monthText(fo.lastInArea!)) : T.noFireInArea} · ${fo.yearsAround.length ? T.fireAround(fo.yearsAround.join(', ')) : T.noFireAround}`;
  const tp = data.temperature;
  const tempText = !tp ? T.unavailable : !tp.scenes || tp.differenceC === null ? T.tempNoScenes
    : T.tempText(num(tp.areaC!, 1), tp.ringM, num(tp.aroundC!, 1), num(Math.abs(tp.differenceC), 1), tp.differenceC < 0, tp.scenes);
  const cn = data.canopy;
  const canopyAge = cn?.imageDate ? (new Date(data.today).getTime() - new Date(cn.imageDate).getTime()) / (365.25 * 864e5) : null;
  const canopyText = !cn ? T.unavailable
    : T.canopyText(dateBr(cn.imageDate), canopyAge !== null ? num(canopyAge, 1) : null, pct(cn.tallFraction), cn.tallM, num(cn.meanTallHeightM, 1), num(cn.p95HeightM));

  const ch = r.change;
  const changeText = ch.loss ? T.changeLoss : ch.gain ? T.changeGain : T.changeNone;
  const changeNumbers = s2?.now && s2.atHighResolution
    ? T.changeNumbers(num(s2.atHighResolution.ndviMedian, 3), num(s2.now.ndviMedian, 3), pct(s2.atHighResolution.woodyFraction), pct(s2.now.woodyFraction))
    : '';

  const classRows = AREA_CLASSES.map(c => `<tr${r.plots.some(p => p.areaClass === c) ? ' class="hl"' : ''}><td>${c}</td><td>${T.classNames[c]}</td><td>${num(CLASS_FACTORS[c], 2)}</td></tr>`).join('');
  const levelRows = BIODIVERSITY_LEVELS.map(n => `<tr${n === level ? ' class="hl"' : ''}><td>${n}</td><td>${T.levelNames[n]}</td><td>${num(FISHER_ALPHAS[n], 1)}</td></tr>`).join('');

  const marks: [string, string, string][] = [];
  if (hr.date) marks.push([T.markHighRes, hr.date, '#e09f2e']);
  marks.push([T.markInspection, data.today, '#b8452f']);

  return `<!doctype html><html lang="${T.htmlLang}"><head><meta charset="utf-8"/><title>${T.calcTitle}</title>${STYLE}</head><body>
${header(input, T.calcTitle)}
<div class="kicker">${T.calcKicker}</div>
<h1>${esc(regenerator.name)}</h1>
<div class="sub">${regenerator.id !== undefined ? T.regeneratorId(regenerator.id) : ''}${T.calcSub(num(data.declaredAreaM2))}</div>

<h2 class="sec">${T.secResult}</h2>
<div class="cards">
<div class="card"><div class="l">${T.cardTrees}</div><div class="n">${num(r.trees)}</div><div class="f">${T.cardTreesHint(num(r.crowns))}</div></div>
<div class="card"><div class="l">${T.cardSpecies}</div><div class="n">${num(r.species)}</div><div class="f">${T.cardSpeciesHint(level, num(r.alpha, 1))}</div></div>
<div class="card"><div class="l">${T.cardCarbon}</div><div class="n">${tons(r.carbonT)} t</div><div class="f">${T.cardCarbonHint(CARBON_KG_PER_TREE)}</div></div>
<div class="card score"><div class="l">${T.cardScore}</div><div class="n">${r.score.total}</div><div class="f">${T.cardScoreHint(r.score.trees, r.score.species)}</div></div>
</div>
${params}

<h2 class="sec">${T.secArea}</h2>
<h3>${T.regenerator}</h3>
${regeneratorTable(input)}
<h3>${T.context}</h3>
<table>
<tr><td>${T.biome}</td><td>${data.biome ?? '—'}</td></tr>
<tr><td>${T.relief}</td><td>${data.relief ? T.reliefText(num(data.relief.altitudeM), num(data.relief.meanSlopeDeg, 1), num(data.relief.maxSlopeDeg, 1)) : '—'}</td></tr>
<tr><td>${T.landUse}</td><td>${uses}</td></tr>
<tr><td>${T.neighbourhood(INDICATORS.neighbourhoodM)}</td><td>${lc ? `${pct(lc.neighbourhoodTrees)} · ${T.nearestTree}: ${nearest}` : '—'}</td></tr>
<tr><td>${T.woodyEstablished}</td><td>${established} · ${T.trend5}: ${trend}</td></tr>
</table>
${years.length ? `<table><tr><th>${T.year}</th>${years.map(y => `<td>${y}</td>`).join('')}</tr><tr><td>${T.woody}</td>${years.map(y => `<td>${pct(h!.years[y].woodyFraction)}</td>`).join('')}</tr></table>
<div class="cap">${T.woodyCap(num(S2.woodyNdvi, 2))}</div>` : ''}
<h3>${T.indicators}</h3>
<table>
<tr><td>${T.fireRow(fo?.period ? T.period(fo.period[0].slice(0, 4), fo.period[1].slice(0, 4)) : '—')}</td><td>${fireText}</td></tr>
<tr><td>${T.tempRow}</td><td>${tempText}</td></tr>
<tr><td>${T.canopyRow}</td><td>${canopyText}</td></tr>
</table>
<h3>${T.imageCurrency}</h3>
<div class="pair">
<div class="box"><b>${T.highRes}</b><br/>${hr.source ?? ''} ${hr.product ?? ''} ${hr.sensor ? `(${hr.sensor})` : ''}, ${num(hr.resolutionM ?? hr.pixelM, 2)} m<br/>${T.capturedOn} <b>${dateBr(hr.date)}</b><br/><small>Esri World Imagery${hr.release ? T.release(hr.release) : ''}</small></div>
<div class="box"><b>Sentinel-2 (ESA/Copernicus)</b><br/>${T.s2Box}<br/>${T.s2Last} <b>${dateBr(s2?.now?.last)}</b><br/><small>${T.s2Scenes(s2?.now?.scenes ?? 0)}</small></div>
</div>
<div class="${ch.gain || ch.loss ? 'alerta' : 'ok'}">${changeText}${changeNumbers}</div>

<div class="pb"></div>
<h2 class="sec">${T.secImages}</h2>
<h2>${T.highResTitle(dateBr(hr.date))}</h2>
<div class="${ch.oldImage ? 'alerta' : 'ok'}">${T.capturedAgo(dateBr(hr.date), ch.imageAgeMonths)} ${ch.oldImage ? T.oldImage : T.recentImage}</div>
<div class="pair"><div>${vhrFigure(input, several, several)}</div><div>${vhrFigure(input, true, false)}</div></div>
<div class="cap">${T.vhrCaption(several, num(r.crowns), num(data.crowns.crownAreaM2), pct(data.crowns.cover))}</div>
${input.images.s2TrueColor ? `<h2>${T.s2Title(dateBr(s2?.lastScene?.date))}</h2>
<div class="pair"><div>${gridFigure(input.images.s2TrueColor, 600, 600, data.ring, data.sentinel2!.lastScene!.bounds, '')}</div><div>${input.images.s2Ndvi ? gridFigure(input.images.s2Ndvi, 600, 600, data.ring, data.sentinel2!.lastScene!.bounds, '') : ''}</div></div>
<div class="cap">${T.s2Caption}</div>` : ''}
${s2?.series?.length ? `<h2>${T.history}</h2>${ndviChart(s2.series, marks)}<div class="cap">${T.historyCaption}</div>` : ''}

<div class="pb"></div>
<h2 class="sec">${T.secMethod}</h2>
<p>${T.methodIntro}</p>
<div class="eq">${eqTrees}</div>
${several ? `<p>${T.methodZones}</p>` : ''}
<table><tr><th>${T.areaClassCol}</th><th>${T.description}</th><th>${T.treesPerCrown}</th></tr>${classRows}</table>
<div class="cap">${T.classCaption}</div>
<div class="eq">${T.species} = α · ln(1 + ${T.trees} / α) = ${num(r.alpha, 1)} · ln(1 + ${num(r.trees)} / ${num(r.alpha, 1)}) = ${num(r.species)}</div>
<p>${T.fisher}</p>
<table><tr><th>${T.levelCol}</th><th>${T.description}</th><th class="nc">α</th></tr>${levelRows}</table>
<div class="cap">${T.levelCaption}${r.speciesCappedByTrees ? T.speciesCapped : ''}</div>
<div class="eq">${T.carbon} = ${T.trees} × ${CARBON_KG_PER_TREE} kg = ${num(r.trees)} × ${CARBON_KG_PER_TREE} kg = ${tons(r.carbonT)} t</div>
<p>${T.carbonText}</p>
<p>${T.scoreText}</p>
<h2>${T.limitations}</h2>
<ul>
${T.limitationItems(dateBr(hr.date), dateBr(cn?.imageDate)).map(item => `<li>${item}</li>`).join('\n')}
</ul>
<h2>${T.sources}</h2>
<div class="cap">${T.sourcesText(hr.source ?? '')}</div>

<div class="pb"></div>
${glossary(['polygon', 'declared', 'vhr', 'pixel', 'crown', 'classe', 'zone', 'biodiversity', 'score', 'carbon', 'sentinel2', 'ndvi', 'woody', 'canopy', 'temperature', 'fire', 'landcover', 'biome'])}

<div class="pb"></div>
<h2>${T.appendixTitle(num(r.crowns))}</h2>
<div class="cap">${T.appendixCaption(dateBr(hr.date))}</div>
${crownAppendix(data)}
</body></html>`;
}

function crownAppendix(data: SatelliteData): string {
  const list = data.crowns.list;
  if (!list.length) return `<p>${T.noCrowns}</p>`;
  const COLS = 4;
  const ROWS = 88;
  const pages: string[] = [];
  for (let p0 = 0; p0 < list.length; p0 += COLS * ROWS) {
    const cols: string[] = [];
    for (let c = 0; c < COLS; c++) {
      const start = p0 + c * ROWS;
      const part = list.slice(start, start + ROWS);
      if (!part.length) break;
      cols.push(`<pre>${'#'.padStart(5)}  ${'Lat'.padStart(10)}  ${'Lon'.padStart(10)}\n${part
        .map(([lon, lat], j) => `${String(start + j + 1).padStart(5)}  ${lat.toFixed(6).padStart(10)}  ${lon.toFixed(6).padStart(10)}`)
        .join('\n')}</pre>`);
    }
    pages.push(`<div class="cols">${cols.join('')}</div>`);
  }
  return pages.join('<div class="pb"></div>');
}

/* ------------------------------------------------------------ photo report */

export function photoReportHtml(input: ReportInput): string {
  setLang(input.lang);
  const { data, images, inputs, result: r, regenerator } = input;
  const hr = data.highResolution;
  const sections: string[] = [];
  const add = (title: string, body: string, caption: string, pageBreak = true) =>
    sections.push(`${pageBreak ? '<div class="pb"></div>' : ''}<h2>${title}</h2>${body}<div class="cap">${caption}</div>`);
  // each figure is at most `maxH` tall, so it shares the page with its title and caption
  const fit = (body: string, w: number, h: number, maxH = 640) =>
    `<div style="width:min(100%, ${Math.round((maxH * w) / h)}px);margin:0 auto">${body}</div>`;
  const vhr = images.vhr;

  if (images.location) {
    const loc = images.location;
    const pts = closeRing(data.ring)
      .map(p => {
        const [c, rr] = toPixel(loc.mosaic as Mosaic, p);
        return `${(c - loc.col0).toFixed(1)},${(rr - loc.row0).toFixed(1)}`;
      })
      .join(' ');
    add(T.location, fit(`<div class="fig"><img src="data:image/jpeg;base64,${loc.jpeg}"/><svg viewBox="0 0 ${loc.width} ${loc.height}" preserveAspectRatio="none"><polygon points="${pts}" fill="none" stroke="#e09f2e" stroke-width="${3 * (loc.width / 700)}"/></svg></div>`, loc.width, loc.height, 540),
      T.locationCaption);
  }
  const source = `${hr.source ?? ''} ${hr.product ?? ''} ${hr.sensor ? `(${hr.sensor})` : ''}`;
  add(T.highResTitle(dateBr(hr.date)), fit(vhrFigure(input, false, false), vhr.width, vhr.height),
    T.highResCaption(source, dateBr(hr.date)));
  add(T.crownsTitle, fit(vhrFigure(input, true, false), vhr.width, vhr.height),
    T.crownsCaption(num(r.crowns)));
  if (inputs.plots.length) {
    const list = r.plots.map((p, i) => T.zoneItem(p.remainder ? `R ${T.remainder}` : `Z${i + 1} ${esc(p.name)}`, p.areaClass, num(p.crowns))).join('; ');
    add(T.zonesTitle, fit(vhrFigure(input, true, true), vhr.width, vhr.height), T.zonesCaption(list));
  }
  if (images.s2TrueColor) {
    add(T.s2PhotoTitle(dateBr(data.sentinel2?.lastScene?.date)),
      `<div class="pair"><div>${gridFigure(images.s2TrueColor, 600, 600, data.ring, data.sentinel2!.lastScene!.bounds, '')}</div><div>${images.s2Ndvi ? gridFigure(images.s2Ndvi, 600, 600, data.ring, data.sentinel2!.lastScene!.bounds, '') : ''}</div></div>`,
      T.s2PhotoCaption);
  }
  const yearly = (images.s2Yearly ?? []).filter(y => y.trueColor || y.ndvi);
  if (yearly.length > 1) {
    const grid = (pick: 'trueColor' | 'ndvi') =>
      `<div class="years">${yearly
        .map(
          y =>
            `<div>${y[pick] ? gridFigure(y[pick]!, 600, 600, data.ring, y.bounds, '') : ''}<div class="cap">${y.year} · ${dateBr(y.date)}</div></div>`,
        )
        .join('')}</div>`;
    const span = [yearly[0].year, yearly[yearly.length - 1].year] as const;
    add(T.yearlyTrueTitle(span[0], span[1]), grid('trueColor'), T.yearlyTrueCaption);
    add(T.yearlyNdviTitle(span[0], span[1]), grid('ndvi'), T.yearlyNdviCaption);
  }
  const series = data.sentinel2?.series;
  if (series?.length) {
    const marks: [string, string, string][] = [];
    if (hr.date) marks.push([T.markHighRes, hr.date, '#e09f2e']);
    marks.push([T.markInspection, data.today, '#b8452f']);
    add(T.history, ndviChart(series, marks), T.historyCaption);
  }
  if (images.canopy && data.canopy) {
    const c = images.canopy;
    add(T.canopyTitle(dateBr(data.canopy.imageDate)),
      fit(gridFigure(`data:image/jpeg;base64,${c.jpeg}`, c.width, c.height, data.ring, c.bounds,
        rampLegend('0 m', `${num(images.canopyMax ?? 20)} m`, ['#ffffe5', '#d9f0a3', '#78c679', '#238443', '#004529'], T.canopyLegend)), c.width, c.height, 520),
      T.canopyCaption(dateBr(data.canopy.imageDate)));
  }
  if (images.temperature && data.temperature?.scenes) {
    const t = images.temperature;
    const tp = data.temperature;
    add(T.temperatureTitle,
      fit(gridFigure(`data:image/jpeg;base64,${t.jpeg}`, t.width, t.height, data.ring, t.bounds,
        rampLegend(`${num(t.min, 1)} °C`, `${num(t.max, 1)} °C`, ['#313695', '#74add1', '#ffffbf', '#f46d43', '#a50026'], T.temperatureTitle)), t.width, t.height, 520),
      T.temperatureCaption(tp.scenes, dateBr(tp.dates[0]), dateBr(tp.dates[tp.dates.length - 1]), num(Math.abs(tp.differenceC ?? 0), 1), (tp.differenceC ?? 0) < 0, tp.ringM));
  }

  return `<!doctype html><html lang="${T.htmlLang}"><head><meta charset="utf-8"/><title>${T.photoTitle}</title>${STYLE}</head><body>
${header(input, T.photoHeader)}
<div class="kicker">${T.photoKicker}</div>
<h1>${esc(regenerator.name)}</h1>
<div class="sub">${regenerator.id !== undefined ? T.regeneratorId(regenerator.id) : ''}${T.photoSub(num(data.declaredAreaM2))}</div>
<h2 class="sec">${T.regeneratorData}</h2>
${regeneratorTable(input)}
${sections.join('\n')}
<div class="pb"></div>
${glossary(['polygon', 'declared', 'vhr', 'pixel', 'crown', 'zone', 'sentinel2', 'ndvi', 'canopy', 'temperature'])}
</body></html>`;
}
