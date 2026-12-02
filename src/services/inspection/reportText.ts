import { Lang, num } from '../report/format';
import { INDEX_POINTS, SPECIES_THRESHOLDS, TREES_THRESHOLDS } from '../satellite/era';

/** Text of the in-person inspection reports in each app language. */

const pt = {
  htmlLang: 'pt-BR',
  trees: 'Árvores',
  species: 'Espécies',
  biodiversity: 'Biodiversidade',
  intro: (version: string) =>
    `Este relatório foi gerado automaticamente pelo Método Sintropia, versão ${version}. O objetivo é medir quantas árvores com mais de 1 m de altura e 3 cm de diâmetro existem na área de regeneração, e de quantas espécies diferentes.`,
  introPhotos: (version: string) =>
    `Este relatório foi gerado automaticamente pelo Método Sintropia, versão ${version}, criado para ajudar os inspetores a realizar as inspeções do Crédito de Regeneração. O objetivo é medir quantas árvores com mais de 1 m de altura e 3 cm de diâmetro existem na área de regeneração, e de quantas espécies diferentes.`,
  generatedOn: (date: string) => `Gerado em: ${date}`,
  regeneratorData: 'Dados do regenerador',
  regeneratorWallet: 'Carteira do regenerador:',
  areaSize: (size: string) => `Tamanho da área: ${size}`,
  justification: 'Relatório de justificativa',
  inspectorReport: 'Relatório do inspetor:',
  coordinate: 'Coordenada',
  sampling: (n: number) => `Amostra #${n}`,
  radius: 'Raio',
  area: 'Área',
  samplingRadius: (m: number) => `Raio da amostra: ${m} m`,
  samplingArea: (m2: string) => `Área da amostra: ${m2} m²`,
  treesResult: 'Resultado de árvores',
  formula: [
    'Ai = Área inspecionada',
    'P1 = Árvores na amostra 1',
    'Pn = Árvores na amostra n',
    'Ap = Área de cada amostra',
    'n = Número de amostras',
  ],
  formulaResult: 'Resultado = {[(P1 + ... + Pn) / n] × Ai} / Ap',
  regenerationIndex: 'Índice de Regeneração',
  treesIndicator:
    'Indicador que mede a quantidade total de árvores, palmeiras e outras plantas com mais de 1 m de altura e 3 cm de diâmetro na área em regeneração. Quantas árvores, palmeiras e outras plantas com mais de 1 m de altura e 3 cm de diâmetro existem na área? Justifique a resposta no relatório.',
  biodiversityIndicator:
    'Indicador que mede o nível de biodiversidade de árvores, palmeiras e outras plantas com mais de 1 m de altura e 3 cm de diâmetro na área em regeneração. Quantas espécies diferentes existem na área? Cada espécie diferente vale um ponto, e só devem ser contadas as árvores e plantas manejadas ou plantadas pelo regenerador.',
  index: 'Índice',
  description: 'Descrição',
  result: 'Resultado',
  regenerative: 'REGENERATIVO',
  neutral: 'NEUTRO',
  proofPhotos: 'Fotos de prova',
  photoWithRegenerator: 'Foto de prova com o regenerador',
  photosOfArea: 'Fotos de prova da área',
  legend: {
    area: 'Área de regeneração',
    samplings: 'Amostras',
    trees: 'Árvores',
    biodiversity: 'Biodiversidade',
  },
};

export type InspectionReportText = typeof pt;

const en: InspectionReportText = {
  htmlLang: 'en',
  trees: 'Trees',
  species: 'Species',
  biodiversity: 'Biodiversity',
  intro: version =>
    `This report was generated automatically by the Sintropia Method, version ${version}. Its goal is to measure how many trees over 1 m high and 3 cm in diameter there are in the regeneration area, and of how many different species.`,
  introPhotos: version =>
    `This report was generated automatically by the Sintropia Method, version ${version}, made to help inspectors carry out Regeneration Credit inspections. Its goal is to measure how many trees over 1 m high and 3 cm in diameter there are in the regeneration area, and of how many different species.`,
  generatedOn: date => `Generated on: ${date}`,
  regeneratorData: 'Regenerator data',
  regeneratorWallet: 'Regenerator wallet:',
  areaSize: size => `Area size: ${size}`,
  justification: 'Justification report',
  inspectorReport: 'Inspector report:',
  coordinate: 'Coordinate',
  sampling: n => `Sampling #${n}`,
  radius: 'Radius',
  area: 'Area',
  samplingRadius: m => `Sampling radius: ${m} m`,
  samplingArea: m2 => `Sampling area: ${m2} m²`,
  treesResult: 'Trees result',
  formula: [
    'Ai = Inspected area',
    'P1 = Trees in sampling 1',
    'Pn = Trees in sampling n',
    'Ap = Area of each sampling',
    'n = Number of samplings',
  ],
  formulaResult: 'Result = {[(P1 + ... + Pn) / n] × Ai} / Ap',
  regenerationIndex: 'Regeneration Index',
  treesIndicator:
    'Indicator that measures the total number of trees, palm trees and other plants over 1 m high and 3 cm in diameter in the regenerating area. How many trees, palm trees and other plants over 1 m high and 3 cm in diameter are there in the area? Justify your answer in the report.',
  biodiversityIndicator:
    'Indicator that measures the level of biodiversity of trees, palm trees and other plants over 1 m high and 3 cm in diameter in the regenerating area. How many different species are there in the area? Each different species is worth one point, and only trees and plants managed or planted by the regenerator should be counted.',
  index: 'Index',
  description: 'Description',
  result: 'Result',
  regenerative: 'REGENERATIVE',
  neutral: 'NEUTRAL',
  proofPhotos: 'Proof photos',
  photoWithRegenerator: 'Proof photo with the regenerator',
  photosOfArea: 'Proof photos of the area',
  legend: {
    area: 'Regeneration area',
    samplings: 'Samplings',
    trees: 'Trees',
    biodiversity: 'Biodiversity',
  },
};

const es: InspectionReportText = {
  htmlLang: 'es',
  trees: 'Árboles',
  species: 'Especies',
  biodiversity: 'Biodiversidad',
  intro: version =>
    `Este informe fue generado automáticamente por el Método Sintropia, versión ${version}. Su objetivo es medir cuántos árboles de más de 1 m de altura y 3 cm de diámetro hay en el área de regeneración, y de cuántas especies diferentes.`,
  introPhotos: version =>
    `Este informe fue generado automáticamente por el Método Sintropia, versión ${version}, creado para ayudar a los inspectores a realizar las inspecciones del Crédito de Regeneración. Su objetivo es medir cuántos árboles de más de 1 m de altura y 3 cm de diámetro hay en el área de regeneración, y de cuántas especies diferentes.`,
  generatedOn: date => `Generado el: ${date}`,
  regeneratorData: 'Datos del regenerador',
  regeneratorWallet: 'Billetera del regenerador:',
  areaSize: size => `Tamaño del área: ${size}`,
  justification: 'Informe de justificación',
  inspectorReport: 'Informe del inspector:',
  coordinate: 'Coordenada',
  sampling: n => `Muestra #${n}`,
  radius: 'Radio',
  area: 'Área',
  samplingRadius: m => `Radio de la muestra: ${m} m`,
  samplingArea: m2 => `Área de la muestra: ${m2} m²`,
  treesResult: 'Resultado de árboles',
  formula: [
    'Ai = Área inspeccionada',
    'P1 = Árboles en la muestra 1',
    'Pn = Árboles en la muestra n',
    'Ap = Área de cada muestra',
    'n = Número de muestras',
  ],
  formulaResult: 'Resultado = {[(P1 + ... + Pn) / n] × Ai} / Ap',
  regenerationIndex: 'Índice de Regeneración',
  treesIndicator:
    'Indicador que mide la cantidad total de árboles, palmeras y otras plantas de más de 1 m de altura y 3 cm de diámetro en el área en regeneración. ¿Cuántos árboles, palmeras y otras plantas de más de 1 m de altura y 3 cm de diámetro hay en el área? Justifique la respuesta en el informe.',
  biodiversityIndicator:
    'Indicador que mide el nivel de biodiversidad de árboles, palmeras y otras plantas de más de 1 m de altura y 3 cm de diámetro en el área en regeneración. ¿Cuántas especies diferentes hay en el área? Cada especie diferente vale un punto, y solo deben contarse los árboles y plantas manejados o plantados por el regenerador.',
  index: 'Índice',
  description: 'Descripción',
  result: 'Resultado',
  regenerative: 'REGENERATIVO',
  neutral: 'NEUTRO',
  proofPhotos: 'Fotos de prueba',
  photoWithRegenerator: 'Foto de prueba con el regenerador',
  photosOfArea: 'Fotos de prueba del área',
  legend: {
    area: 'Área de regeneración',
    samplings: 'Muestras',
    trees: 'Árboles',
    biodiversity: 'Biodiversidad',
  },
};

export const INSPECTION_REPORT_TEXT: Record<Lang, InspectionReportText> = { pt, en, es };

/**
 * Score table of one indicator, from the highest level down; below the last
 * threshold the area is neutral. Thresholds and points mirror RegenerationIndexRules.
 */
function indexTable(T: InspectionReportText, lang: Lang, word: string, thresholds: number[]) {
  const neutralBelow = thresholds[thresholds.length - 1];
  const n = (v: number) => num(v, 0, lang);
  const rows = thresholds.map((min, i) => {
    const range = i === 0 ? `${word} ≥ ${n(min)}` : `${n(min)} ≤ ${word} &lt; ${n(thresholds[i - 1])}`;
    return `<tr><th>${i + 1}</th><th>${range}</th><th>${T.regenerative} ${6 - i} = +${INDEX_POINTS[i]} pts</th></tr>`;
  });
  rows.push(`<tr><th>${thresholds.length + 1}</th><th>${word} &lt; ${n(neutralBelow)}</th><th>${T.neutral} = 0 pts</th></tr>`);
  return `<table><thead><tr><th>${T.index}</th><th>${T.description}</th><th>${T.result}</th></tr></thead><tbody>${rows.join('')}</tbody></table>`;
}

/** Regeneration Index section shared by the manual and sampling reports. */
export function regenerationIndexSection(lang: Lang): string {
  const T = INSPECTION_REPORT_TEXT[lang];
  return `
    <h3>${T.regenerationIndex}</h3>
    <h4>${T.trees}</h4>
    <p>${T.treesIndicator}</p>
    ${indexTable(T, lang, T.trees, TREES_THRESHOLDS)}
    <div class="margin-vertical-50"></div>
    <h4>${T.biodiversity}</h4>
    <p>${T.biodiversityIndicator}</p>
    ${indexTable(T, lang, T.biodiversity, SPECIES_THRESHOLDS)}
  `;
}
