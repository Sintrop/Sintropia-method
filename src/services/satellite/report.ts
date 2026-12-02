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

export const CLASS_NAMES: Record<number, string> = {
  1: 'Deserto, semiárido ou área totalmente degradada',
  2: 'Pastagem ou monocultura com poucas árvores',
  3: 'Pousio',
  4: 'Regeneração em fase inicial',
  5: 'Regeneração em fase avançada',
  6: 'Floresta madura',
};

export const LEVEL_NAMES: Record<number, string> = {
  1: 'Sem aceleração da biodiversidade (pousio, pasto, regeneração natural)',
  2: 'Aceleração moderada da biodiversidade',
  3: 'Aceleração alta da biodiversidade (sistemas muito biodiversos e florestas nativas)',
};

export interface ReportImages {
  vhr: ImageCrop;
  location?: ImageCrop & { mosaic: Pick<Mosaic, 'left' | 'top' | 'resolution'> };
  s2TrueColor?: string;
  s2Ndvi?: string;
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
}

/* ------------------------------------------------------------- formatting */

export function num(n: number, digits = 0): string {
  const fixed = Math.abs(n).toFixed(digits);
  const [int, dec] = fixed.split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${n < 0 ? '-' : ''}${grouped}${dec ? `,${dec}` : ''}`;
}

export function dateBr(iso?: string | null): string {
  if (!iso) return '—';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return d ? `${d}/${m}/${y}` : `${m}/${y}`;
}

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
.sw{display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:4px;vertical-align:baseline;border:1px solid rgba(0,0,0,.25)}
.cap{font-size:8pt;color:#4a6154;margin:2px 0 10px} .eq{font-family:Fraunces,Georgia,serif;font-size:10.5pt;background:#faf8f3;border-radius:8px;padding:8px 12px;margin:6px 0}
.chart{width:100%} .pb{page-break-before:always} .mono{font-family:Menlo,monospace;font-size:8pt;word-break:break-all}
h2.sec{font-size:9pt;font-family:Figtree,Helvetica,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:#0a6a3d;border-bottom:1px solid #e4dfd2;padding-bottom:4px}
.cols{display:flex;gap:6px} pre{font-family:Menlo,monospace;font-size:6.3pt;line-height:1.35;margin:0;flex:1}
.legend{display:flex;align-items:center;gap:8px;font-size:8pt;color:#4a6154;margin:-2px 0 10px} .legend .bar{flex:0 0 160px;height:8px;border-radius:4px} ul{margin:4px 0;padding-left:18px}
dl.gl{margin:6px 0} dl.gl dt{font-weight:600;color:#13342a;margin-top:7px;page-break-after:avoid} dl.gl dd{margin:1px 0 0 0;font-size:9pt;color:#33453a}
</style>`;

function header(input: ReportInput, kind: string) {
  return `<div class="top"><img src="${input.logo}"/><div class="marca">CRÉDITO DE REGENERAÇÃO</div>
<div class="dir">${kind} · ${input.data.version}<br/>Gerado em ${dateBr(input.generatedAt)} · app ${input.appVersion}</div></div>`;
}

/* ------------------------------------------------------- calculation report */

/** Regenerator and area data, the same in both reports. */
function regeneratorTable({ data, regenerator }: ReportInput): string {
  const coords = data.ring.map(([lon, lat]) => `${lat.toFixed(5)}, ${lon.toFixed(5)}`).join(' · ');
  return `<table class="kv">
${regenerator.id !== undefined ? `<tr><td>Regenerador</td><td>#${regenerator.id} · ${esc(regenerator.name)}</td></tr>` : ''}
${regenerator.address ? `<tr><td>Carteira</td><td class="mono">${regenerator.address}</td></tr>` : ''}
<tr><td>Área declarada (on-chain)</td><td>${num(data.declaredAreaM2)} m²</td></tr>
<tr><td>Área geodésica do polígono</td><td>${num(data.geodesicAreaM2)} m²</td></tr>
<tr><td>Coordenadas do polígono</td><td class="mono">${coords}</td></tr>
</table>`;
}

type Term = [string, string];

const TERMS: Record<string, Term> = {
  polygon: ['Polígono on-chain', 'Contorno da área registrado pelo regenerador na blockchain. Tudo o que o relatório mede fica dentro dele, e as zonas não podem passar dos seus limites.'],
  declared: ['Área declarada e área geodésica', 'A área declarada é a que está registrada on-chain. A geodésica é a área do mesmo polígono medida sobre a curvatura da Terra; a diferença entre as duas vem do modo de cálculo usado no registro.'],
  vhr: ['Imagem de alta resolução', 'Foto de satélite em que cada pixel cobre menos de 1,5 m do chão, nítida o bastante para distinguir copas de árvore. Vem da Esri World Imagery e tem uma data fixa de captura, que pode ter meses ou anos.'],
  pixel: ['Pixel e resolução', 'O menor quadrado de uma imagem de satélite. Uma resolução de 10 m quer dizer que cada pixel resume tudo o que existe num quadrado de 10 × 10 m do chão.'],
  crown: ['Copa e ápice de copa', 'A copa é a parte de cima da árvore vista do alto. O ápice é o ponto central de cada copa identificada na imagem, e cada ápice conta como uma copa visível.'],
  classe: ['Classe da área e fator', 'O estágio da vegetação, de 1 (área degradada) a 6 (floresta madura), escolhido pelo inspetor. Cada classe tem um fator: quantas árvores existem, em média, para cada copa visível, contando mudas, sub-bosque e árvores encobertas.'],
  zone: ['Zona e restante da área', 'Parte da área desenhada pelo inspetor por estar num estágio diferente do resto. O que não está em nenhuma zona é o restante da área, que tem a sua própria classe.'],
  biodiversity: ['Nível de biodiversidade e α', 'O inspetor indica se a área tem diversidade baixa, média ou alta. Cada nível corresponde a um α (alfa), número que mede a diversidade na série logarítmica de Fisher, o modelo usado para estimar quantas espécies existem a partir do número de árvores.'],
  ndvi: ['NDVI', 'Índice de vegetação calculado pela diferença entre a luz vermelha e o infravermelho que a planta reflete. Vai de −1 a 1: perto de 0 é solo exposto ou capim seco, e acima de 0,6 costuma ser vegetação densa e vigorosa.'],
  sentinel2: ['Sentinel-2', 'Par de satélites europeus (programa Copernicus) que fotografa toda a Terra a cada 5 dias com pixels de 10 m. É menos nítido que a alta resolução, mas é recente e mostra como a área mudou ao longo dos anos.'],
  woody: ['Fração lenhosa', 'Parte da área que continua verde mesmo no período seco, sinal de árvores e arbustos em vez de capim. É medida pelo NDVI do Sentinel-2.'],
  canopy: ['Altura do dossel', 'Altura do topo da vegetação, estimada pela Meta e pelo World Resources Institute a partir de imagens de satélite, com pixel de 1 m. Vale para a data da imagem usada por eles.'],
  temperature: ['Temperatura da superfície', 'Temperatura do chão e da vegetação medida pelo sensor térmico dos satélites Landsat. Áreas com mais árvores costumam ficar mais frescas que o entorno.'],
  fire: ['Queimada (MODIS)', 'Área queimada detectada pelos satélites MODIS da NASA desde 2000, em pixels de 500 m.'],
  landcover: ['Uso do solo (WorldCover)', 'Mapa da Agência Espacial Europeia que classifica cada pixel de 10 m como árvores, pasto, lavoura, área construída e outros, com dados de 2021.'],
  biome: ['Bioma', 'Grande região natural, como Mata Atlântica ou Cerrado, segundo o mapa oficial do IBGE.'],
  score: ['Regeneration Score', 'Pontuação de 0 a 64 do Crédito de Regeneração, somando uma escala para o número de árvores e outra para o número de espécies, conforme o contrato RegenerationIndexRules.'],
  carbon: ['Carbono', 'Estimativa do contrato RegenerationCreditImpact: 100 kg de carbono por árvore, o equivalente a 10 kg por ano ao longo de 10 anos.'],
};

function glossary(keys: string[]): string {
  const items = keys.map(k => `<dt>${TERMS[k][0]}</dt><dd>${TERMS[k][1]}</dd>`).join('');
  return `<h2>Glossário</h2><dl class="gl">${items}</dl>`;
}

export function calculationReportHtml(input: ReportInput): string {
  const { data, result: r, inputs, regenerator } = input;
  const hr = data.highResolution;
  const s2 = data.sentinel2;
  const several = inputs.plots.length > 0;
  const level = inputs.biodiversityLevel;

  const plotRows = r.plots
    .map((p, i) => `<tr><td>${swatch(i, p.remainder)}</td><td>${esc(p.remainder ? 'Restante da área' : p.name)}</td><td>${p.areaClass} · ${CLASS_NAMES[p.areaClass]}</td><td>${num(p.areaM2 / 1e4, 2)} ha</td><td>${num(p.crowns)}</td><td>${num(p.factor, 2)}</td><td>${num(p.trees)}</td></tr>`)
    .join('');
  const params = several
    ? `<div class="box"><b>Parâmetros informados pelo inspetor</b><br/>Zonas desenhadas sobre a imagem de alta resolução, cada uma com a sua classe; o restante da área (R) tem a classe própria:
<table><tr><th></th><th>Zona</th><th>Classe</th><th>Área</th><th>Copas</th><th>Fator</th><th>Árvores</th></tr>${plotRows}
<tr class="hl"><td></td><td>Total</td><td></td><td>${num(r.plots.reduce((a, p) => a + p.areaM2, 0) / 1e4, 2)} ha</td><td>${num(r.crowns)}</td><td></td><td>${num(r.trees)}</td></tr></table>
Nível de biodiversidade da área: ${level} · ${LEVEL_NAMES[level]}</div>`
    : `<div class="box"><b>Parâmetros informados pelo inspetor</b><br/>Classe da área: ${inputs.remainderClass} · ${CLASS_NAMES[inputs.remainderClass]} (área avaliada como uma zona única)<br/>Nível de biodiversidade: ${level} · ${LEVEL_NAMES[level]}</div>`;

  const eqTrees = several
    ? `Árvores = Σ (Copas da zona × Fator da classe) = ${r.plots.map(p => `${num(p.crowns)} × ${num(p.factor, 2)}`).join(' + ')} = ${num(r.trees)}`
    : `Árvores = Copas identificadas × Fator da classe = ${num(r.crowns)} × ${num(r.plots[0].factor, 2)} = ${num(r.trees)}`;

  const h = s2?.history;
  const years = h ? Object.keys(h.years) : [];
  const established = !h ? '—' : h.establishedBeforeSeries ? 'antes de 2018' : h.establishedSince ? String(h.establishedSince) : 'ainda não estabelecida';
  const trend = !h ? '—' : { gaining: 'ganhando vegetação', losing: 'perdendo vegetação', stable: 'estável' }[h.trend];

  const lc = data.landCover;
  const uses = lc ? Object.entries(lc.classes).filter(([, v]) => v >= 0.01).map(([k, v]) => `${k} ${pct(v)}`).join(', ') : '—';
  const nearest = !lc ? '—' : lc.nearestTreeM === null ? 'nenhuma num raio de 500 m' : lc.nearestTreeM < 15 ? 'dentro ou encostada na área' : `${num(lc.nearestTreeM)} m`;

  const fo = data.fire;
  const monthBr = (m: string) => `${m.slice(5, 7)}/${m.slice(0, 4)}`;
  const fireText = !fo ? 'indisponível'
    : `${fo.yearsInArea.length ? `queimada detectada em ${fo.yearsInArea.join(', ')} (última em ${monthBr(fo.lastInArea!)})` : 'nenhuma queimada detectada na área'} · ${fo.yearsAround.length ? `queimadas no entorno de 1 km em ${fo.yearsAround.join(', ')}` : 'nenhuma no entorno de 1 km'}`;
  const tp = data.temperature;
  const tempText = !tp ? 'indisponível' : !tp.scenes || tp.differenceC === null ? 'sem passagens sem nuvem suficientes nos últimos 12 meses'
    : `área ${num(tp.areaC!, 1)} °C · entorno de ${tp.ringM} m ${num(tp.aroundC!, 1)} °C · a área fica <b>${num(Math.abs(tp.differenceC), 1)} °C ${tp.differenceC < 0 ? 'mais fresca' : 'mais quente'}</b> que o entorno (mediana de ${tp.scenes} passagens sem nuvem)`;
  const cn = data.canopy;
  const canopyAge = cn?.imageDate ? (new Date(data.today).getTime() - new Date(cn.imageDate).getTime()) / (365.25 * 864e5) : null;
  const canopyText = !cn ? 'indisponível'
    : `imagem de <b>${dateBr(cn.imageDate)}</b>${canopyAge !== null ? ` (há ${num(canopyAge, 1)} anos)` : ''} · ${pct(cn.tallFraction)} da área com dossel de ${cn.tallM} m ou mais · altura média desse dossel ${num(cn.meanTallHeightM, 1)} m · 5% mais altos acima de ${num(cn.p95HeightM)} m`;

  const ch = r.change;
  const changeText = ch.loss
    ? 'Queda da cobertura lenhosa detectada desde a imagem de alta resolução. A estimativa deve ser revista pelo inspetor.'
    : ch.gain
      ? 'Aumento grande da cobertura lenhosa desde a imagem de alta resolução, que não representa mais o estado atual da área. Árvores plantadas depois da data da imagem não entram na contagem, e a estimativa deve ser revista pelo inspetor.'
      : 'Sem mudança relevante desde a imagem de alta resolução: a cobertura lenhosa e o NDVI se mantiveram estáveis.';
  const changeNumbers = s2?.now && s2.atHighResolution
    ? ` NDVI mediano: ${num(s2.atHighResolution.ndviMedian, 3)} na data da imagem de alta resolução e ${num(s2.now.ndviMedian, 3)} hoje. Fração lenhosa: ${pct(s2.atHighResolution.woodyFraction)} e ${pct(s2.now.woodyFraction)}.`
    : '';

  const classRows = AREA_CLASSES.map(c => `<tr${r.plots.some(p => p.areaClass === c) ? ' class="hl"' : ''}><td>${c}</td><td>${CLASS_NAMES[c]}</td><td>${num(CLASS_FACTORS[c], 2)}</td></tr>`).join('');
  const levelRows = BIODIVERSITY_LEVELS.map(n => `<tr${n === level ? ' class="hl"' : ''}><td>${n}</td><td>${LEVEL_NAMES[n]}</td><td>${num(FISHER_ALPHAS[n], 1)}</td></tr>`).join('');

  const marks: [string, string, string][] = [];
  if (hr.date) marks.push(['alta resolução', hr.date, '#e09f2e']);
  marks.push(['inspeção', data.today, '#b8452f']);

  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"/><title>Inspeção por satélite</title>${STYLE}</head><body>
${header(input, 'Inspeção por satélite')}
<div class="kicker">Relatório de inspeção por satélite</div>
<h1>${esc(regenerator.name)}</h1>
<div class="sub">${regenerator.id !== undefined ? `Regenerador #${regenerator.id} · ` : ''}área declarada de ${num(data.declaredAreaM2)} m² · estimativa feita com imagens de satélite gratuitas</div>

<h2 class="sec">1 · Resultado</h2>
<div class="cards">
<div class="card"><div class="l">Árvores</div><div class="n">${num(r.trees)}</div><div class="f">${num(r.crowns)} copas identificadas × fator da classe</div></div>
<div class="card"><div class="l">Espécies</div><div class="n">${num(r.species)}</div><div class="f">Nível de biodiversidade ${level} (α ${num(r.alpha, 1)})</div></div>
<div class="card"><div class="l">Carbono</div><div class="n">${tons(r.carbonT)} t</div><div class="f">${CARBON_KG_PER_TREE} kg por árvore (RegenerationCreditImpact)</div></div>
<div class="card score"><div class="l">Regeneration Score</div><div class="n">${r.score.total}</div><div class="f">${r.score.trees} (árvores) + ${r.score.species} (biodiversidade), pela tabela do RegenerationIndexRules</div></div>
</div>
${params}

<h2 class="sec">2 · Dados da área</h2>
<h3>Regenerador</h3>
${regeneratorTable(input)}
<h3>Contexto</h3>
<table>
<tr><td>Bioma (IBGE)</td><td>${data.biome ?? '—'}</td></tr>
<tr><td>Relevo (Copernicus DEM, 30 m)</td><td>${data.relief ? `altitude ${num(data.relief.altitudeM)} m · declividade média ${num(data.relief.meanSlopeDeg, 1)}° (máxima ${num(data.relief.maxSlopeDeg, 1)}°)` : '—'}</td></tr>
<tr><td>Uso do solo em 2021 (ESA WorldCover)</td><td>${uses}</td></tr>
<tr><td>Árvores na vizinhança (anel de ${INDICATORS.neighbourhoodM} m)</td><td>${lc ? `${pct(lc.neighbourhoodTrees)} · árvore mais próxima fora da área: ${nearest}` : '—'}</td></tr>
<tr><td>Cobertura lenhosa estabelecida</td><td>${established} · tendência dos últimos 5 anos: ${trend}</td></tr>
</table>
${years.length ? `<table><tr><th>Ano</th>${years.map(y => `<td>${y}</td>`).join('')}</tr><tr><td>Fração lenhosa</td>${years.map(y => `<td>${pct(h!.years[y].woodyFraction)}</td>`).join('')}</tr></table>
<div class="cap">Fração lenhosa: parte da área com NDVI acima de ${num(S2.woodyNdvi, 2)} mesmo no período seco de cada ano (Sentinel-2).</div>` : ''}
<h3>Indicadores ambientais</h3>
<table>
<tr><td>Fogo (MODIS, ${fo?.period ? `${fo.period[0].slice(0, 4)} a ${fo.period[1].slice(0, 4)}` : '—'})</td><td>${fireText}</td></tr>
<tr><td>Temperatura da superfície (Landsat 8/9, últimos 12 meses)</td><td>${tempText}</td></tr>
<tr><td>Altura do dossel (Meta/WRI, 1 m)</td><td>${canopyText}</td></tr>
</table>
<h3>Atualidade das imagens</h3>
<div class="pair">
<div class="box"><b>Alta resolução</b><br/>${hr.source ?? ''} ${hr.product ?? ''} ${hr.sensor ? `(${hr.sensor})` : ''}, ${num(hr.resolutionM ?? hr.pixelM, 2)} m<br/>Capturada em <b>${dateBr(hr.date)}</b><br/><small>Esri World Imagery${hr.release ? `, versão ${hr.release}` : ''}</small></div>
<div class="box"><b>Sentinel-2 (ESA/Copernicus)</b><br/>10 m, nova passagem a cada 5 dias<br/>Cena limpa mais recente: <b>${dateBr(s2?.now?.last)}</b><br/><small>${s2?.now?.scenes ?? 0} cenas sem nuvem nos últimos 12 meses</small></div>
</div>
<div class="${ch.gain || ch.loss ? 'alerta' : 'ok'}">${changeText}${changeNumbers}</div>

<div class="pb"></div>
<h2 class="sec">3 · Imagens</h2>
<h2>Imagem de alta resolução, ${dateBr(hr.date)}</h2>
<div class="${ch.oldImage ? 'alerta' : 'ok'}">Capturada em ${dateBr(hr.date)}${ch.imageAgeMonths !== null ? `, há ${ch.imageAgeMonths} meses` : ''}. ${ch.oldImage ? 'Imagem antiga: plantios recentes podem não aparecer e a área pode ter mudado.' : 'Imagem recente.'}</div>
<div class="pair"><div>${vhrFigure(input, several, several)}</div><div>${vhrFigure(input, true, false)}</div></div>
<div class="cap">Polígono on-chain em amarelo${several ? '; à esquerda, as zonas definidas pelo inspetor (Z1, Z2...) e o restante da área (R, em amarelo), com cada copa na cor da zona em que foi contada' : ''}. À direita, os ${num(r.crowns)} ápices de copa de árvore identificados (pontos), base da contagem de árvores. Copa de árvore é vegetação verde e escura com pelo menos 3 m² (${num(data.crowns.crownAreaM2)} m², ${pct(data.crowns.cover)} da área); o capim, mesmo verde, é mais claro e fica de fora. A localização de cada copa está no Apêndice A.</div>
${input.images.s2TrueColor ? `<h2>Imagem atual (Sentinel-2), ${dateBr(s2?.lastScene?.date)}</h2>
<div class="pair"><div>${gridFigure(input.images.s2TrueColor, 600, 600, data.ring, data.sentinel2!.lastScene!.bounds, '')}</div><div>${input.images.s2Ndvi ? gridFigure(input.images.s2Ndvi, 600, 600, data.ring, data.sentinel2!.lastScene!.bounds, '') : ''}</div></div>
<div class="cap">Cor natural e NDVI (vermelho: solo e capim seco; verde-escuro: vegetação vigorosa) da passagem mais recente sem nuvem. Cada quadrado tem 10 × 10 m.</div>` : ''}
${s2?.series?.length ? `<h2>Histórico da vegetação</h2>${ndviChart(s2.series, marks)}<div class="cap">NDVI mediano da área em cada passagem limpa do Sentinel-2 (pontos) e mediana móvel de 90 dias (linha).</div>` : ''}

<div class="pb"></div>
<h2 class="sec">4 · Metodologia</h2>
<p>O método tem dois passos. A imagem de alta resolução conta as copas de árvore visíveis, e a classe informada pelo inspetor define quantas árvores existem, em média, para cada copa vista do alto: mudas, sub-bosque e árvores encobertas. Os fatores de cada classe são parâmetros da era, calibrados com as inspeções de campo da rede.</p>
<div class="eq">${eqTrees}</div>
${several ? '<p>O inspetor dividiu a área em zonas e escolheu a classe de cada uma, porque partes diferentes da área estão em estágios diferentes. As zonas ficam sempre dentro do polígono on-chain; as copas de cada zona são multiplicadas pelo fator da sua classe.</p>' : ''}
<table><tr><th>Classe</th><th>Descrição</th><th>Árvores por copa visível</th></tr>${classRows}</table>
<div class="cap">O fator mede quantas plantas existem para cada copa vista do alto: mudas, sub-bosque e árvores encobertas. Quanto mais madura a vegetação, mais indivíduos ficam sob a copa sem aparecer na imagem.</div>
<div class="eq">Espécies = α · ln(1 + Árvores / α) = ${num(r.alpha, 1)} · ln(1 + ${num(r.trees)} / ${num(r.alpha, 1)}) = ${num(r.species)}</div>
<p>É a série logarítmica de Fisher, um modelo clássico de ecologia que liga o número de espécies ao número de indivíduos. O α mede o quanto a comunidade é diversa e vem do nível de biodiversidade informado pelo inspetor:</p>
<table><tr><th>Nível</th><th>Descrição</th><th class="nc">α</th></tr>${levelRows}</table>
<div class="cap">Cada nível tem cerca do dobro de diversidade do anterior.${r.speciesCappedByTrees ? ' Como não pode haver mais espécies que árvores, a estimativa foi limitada ao número de árvores.' : ''}</div>
<div class="eq">Carbono = Árvores × ${CARBON_KG_PER_TREE} kg = ${num(r.trees)} × ${CARBON_KG_PER_TREE} kg = ${tons(r.carbonT)} t</div>
<p>É a mesma regra do contrato RegenerationCreditImpact, que estima em média 10 kg de carbono por árvore ao ano ao longo de 10 anos. O valor real varia com a espécie, o porte e a idade de cada árvore.</p>
<p>O score aplica os limites do contrato RegenerationIndexRules ao número de árvores e de espécies estimado.</p>
<h2>Limitações</h2>
<ul>
<li>A contagem vem da imagem de alta resolução, com data fixa definida pela Esri (${dateBr(hr.date)} nesta área). Árvores plantadas depois dessa data não entram, e o Sentinel-2 indica se a área mudou desde então.</li>
<li>Em dossel fechado, várias copas pequenas aparecem como uma só, e o fator da classe compensa isso só em média.</li>
<li>A espécie não é visível por satélite. A estimativa de biodiversidade depende do número de árvores estimado e do nível de biodiversidade informado pelo inspetor.</li>
<li>O uso do solo do WorldCover é de 2021, e a altura do dossel da Meta/WRI vem de uma imagem de ${dateBr(cn?.imageDate)}: plantios mais novos não aparecem nela.</li>
<li>O fogo é detectado em pixels de 500 m, então uma queimada indicada na área pode ter ocorrido logo ao lado. A temperatura vem de pixels térmicos de 100 m, e em áreas pequenas a diferença para o entorno é aproximada.</li>
</ul>
<h2>Fontes</h2>
<div class="cap">Alta resolução: Esri World Imagery${hr.source ? ` (${hr.source})` : ''}. Sentinel-2 L2A: Copernicus/ESA. Fogo: NASA MODIS MCD64A1 v6.1. Temperatura: USGS Landsat 8/9 Collection 2 nível 2. Uso do solo: ESA WorldCover 2021. Relevo: Copernicus DEM GLO-30. Esses dados via Microsoft Planetary Computer. Altura do dossel: Meta e World Resources Institute (AWS Open Data). Biomas: IBGE 1:250.000. Pontuação: RegenerationIndexRules. Carbono: RegenerationCreditImpact.</div>

<div class="pb"></div>
${glossary(['polygon', 'declared', 'vhr', 'pixel', 'crown', 'classe', 'zone', 'biodiversity', 'score', 'carbon', 'sentinel2', 'ndvi', 'woody', 'canopy', 'temperature', 'fire', 'landcover', 'biome'])}

<div class="pb"></div>
<h2>Apêndice A · Copas identificadas (${num(r.crowns)})</h2>
<div class="cap">Ápices de copa de árvore detectados na imagem de alta resolução de ${dateBr(hr.date)}, em graus decimais (WGS84).</div>
${crownAppendix(data)}
</body></html>`;
}

function crownAppendix(data: SatelliteData): string {
  const list = data.crowns.list;
  if (!list.length) return '<p>Nenhuma copa de árvore identificada dentro do polígono.</p>';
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
    add('Localização', fit(`<div class="fig"><img src="data:image/jpeg;base64,${loc.jpeg}"/><svg viewBox="0 0 ${loc.width} ${loc.height}" preserveAspectRatio="none"><polygon points="${pts}" fill="none" stroke="#e09f2e" stroke-width="${3 * (loc.width / 700)}"/></svg></div>`, loc.width, loc.height, 540),
      'Polígono on-chain da área (amarelo) e entorno. Esri World Imagery.');
  }
  add(`Imagem de alta resolução, ${dateBr(hr.date)}`, fit(vhrFigure(input, false, false), vhr.width, vhr.height),
    `${hr.source ?? ''} ${hr.product ?? ''} ${hr.sensor ? `(${hr.sensor})` : ''}, capturada em ${dateBr(hr.date)}. Polígono on-chain em amarelo.`);
  add('Copas de árvore identificadas', fit(vhrFigure(input, true, false), vhr.width, vhr.height),
    `${num(r.crowns)} ápices de copa de árvore (pontos amarelos), base da contagem de árvores.`);
  if (inputs.plots.length) {
    const list = r.plots.map((p, i) => `${p.remainder ? 'R Restante da área' : `Z${i + 1} ${esc(p.name)}`} (classe ${p.areaClass}, ${num(p.crowns)} copas)`).join('; ');
    add('Zonas definidas pelo inspetor', fit(vhrFigure(input, true, true), vhr.width, vhr.height), `${list}. Cada copa aparece na cor da zona em que foi contada.`);
  }
  if (images.s2TrueColor) {
    add(`Sentinel-2, ${dateBr(data.sentinel2?.lastScene?.date)}`,
      `<div class="pair"><div>${gridFigure(images.s2TrueColor, 600, 600, data.ring, data.sentinel2!.lastScene!.bounds, '')}</div><div>${images.s2Ndvi ? gridFigure(images.s2Ndvi, 600, 600, data.ring, data.sentinel2!.lastScene!.bounds, '') : ''}</div></div>`,
      'Passagem mais recente sem nuvem sobre a área, em cor natural e NDVI. Pixel de 10 m.');
  }
  if (images.canopy && data.canopy) {
    const c = images.canopy;
    add(`Altura do dossel, imagem de ${dateBr(data.canopy.imageDate)}`,
      fit(gridFigure(`data:image/jpeg;base64,${c.jpeg}`, c.width, c.height, data.ring, c.bounds,
        rampLegend('0 m', `${num(images.canopyMax ?? 20)} m`, ['#ffffe5', '#d9f0a3', '#78c679', '#238443', '#004529'], 'Altura do dossel')), c.width, c.height, 520),
      `Meta e World Resources Institute, altura do dossel com pixel de 1 m estimada a partir de imagem de satélite de ${dateBr(data.canopy.imageDate)}. Plantios feitos depois dessa data não aparecem.`);
  }
  if (images.temperature && data.temperature?.scenes) {
    const t = images.temperature;
    const tp = data.temperature;
    add('Temperatura da superfície',
      fit(gridFigure(`data:image/jpeg;base64,${t.jpeg}`, t.width, t.height, data.ring, t.bounds,
        rampLegend(`${num(t.min, 1)} °C`, `${num(t.max, 1)} °C`, ['#313695', '#74add1', '#ffffbf', '#f46d43', '#a50026'], 'Temperatura da superfície')), t.width, t.height, 520),
      `Landsat 8/9, mediana de ${tp.scenes} passagens sem nuvem entre ${dateBr(tp.dates[0])} e ${dateBr(tp.dates[tp.dates.length - 1])}, pixel de 30 m (sensor térmico de 100 m). A área fica ${num(Math.abs(tp.differenceC ?? 0), 1)} °C ${(tp.differenceC ?? 0) < 0 ? 'mais fresca' : 'mais quente'} que o entorno de ${tp.ringM} m.`);
  }

  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"/><title>Fotos da inspeção por satélite</title>${STYLE}</head><body>
${header(input, 'Relatório de fotos')}
<div class="kicker">Relatório de fotos da inspeção por satélite</div>
<h1>${esc(regenerator.name)}</h1>
<div class="sub">${regenerator.id !== undefined ? `Regenerador #${regenerator.id} · ` : ''}área declarada de ${num(data.declaredAreaM2)} m² · complemento do relatório de cálculo da mesma inspeção</div>
<h2 class="sec">Dados do regenerador</h2>
${regeneratorTable(input)}
${sections.join('\n')}
<div class="pb"></div>
${glossary(['polygon', 'declared', 'vhr', 'pixel', 'crown', 'zone', 'sentinel2', 'ndvi', 'canopy', 'temperature'])}
</body></html>`;
}
