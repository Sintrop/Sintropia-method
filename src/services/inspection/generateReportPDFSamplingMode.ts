import RNHTMLtoPDF from 'react-native-html-to-pdf';
import { BiodiversityDBProps, TreeDBProps } from '../../types/database';
import { CoordinateProps } from '../../types/regenerator';
import { calculateAreaCircle } from '@sintrop/sintropia-method';
import { LogoBase64 } from '../../data/base64/images';
import { RCLogoBase64 } from '../../data/base64/images';
import { reportMapSection } from './reportMapSection';
import { INSPECTION_REPORT_TEXT, InspectionReportText, regenerationIndexSection } from '@sintrop/sintropia-method';
import { Lang, num } from '../report/format';

export interface SamplingPDFProps {
  samplingNumber: number;
  size: number;
  trees: TreeDBProps[];
}

interface GenerateReportPDFProps {
  areaName: string;
  treesCount: number;
  biodiversityCount: number;
  biodiversity: BiodiversityDBProps[];
  samplings: SamplingPDFProps[];
  areaSize: string;
  coordinates: CoordinateProps[];
  regenerator: {
    address?: string;
  };
  date: string;
  version: string;
  mapImage?: string;
  fileName: string;
  lang: Lang;
  inspectorReport: string;
}

const styleHTML = `
  <style>
    @page { margin-top: 50px; }
    body { font-family: Arial; padding: 20px; }
    h1 { color: #1eb76f; }
    h3 { color: #1eb76f; margin-top: 50px; }
    h4 { margin: 0px }
    p { margin: 0px }
    img { border-radius: 5px; }


    .header-file { width: 100%; display: flex; align-items: center; justify-content: space-between; }
    .logo-sintropy { width: 150px; height: 50px; object-fit: contain; }
    .logo-rc { width: 50px; height: 50px; object-fit: contain; }
    .card-rc { width: 92%; display: flex; align-items: center; justify-content: space-between; background-color: #F0FFF0; padding: 30px; margin-top: 30px; margin-bottom: 30px; gap: 50px }
    .text-center { text-align: center; }
    .text-limit { max-width: 500px }
    .margin-vertical-50 { margin: 50px 0 50px 0 };
    .mt-20 {margin-top: 20px};
    .div-col { display: flex; flex-direction: column; };
    table { border: 1px solid black; margin: 10px 0 30px 0; }
    thead { font-weight: 800; }
    tr { border: 0 0 1px 0}
    th { border: 1px solid black; font-weight: 400; padding: 5px 10px;}

    .map-img { width: 100px; height: 100px; border-radius: 16px; object-fit: cover; }
    .map-coordinates-box { display: flex; flex-direction: column; }
    .div-flex-row { display: flex; flex-direction: row; gap: 20px; margin-top: 20px; margin-bottom: 20px; }
    .card-count { display: flex; flex-direction: column; align-items: center; justify-content: center; border-radius: 16px; border: 2px solid #000; width: 120px; height: 100px;}
    .card_p { font-weight: bold; color: black; font-size: 30px; }
    .sampling-item { display: flex; flex-direction: column; }
    .sampling-item_title { color: black; margin-top: 20px; margin-bottom: 10px; }
    .sampling-item_header-data { display: flex; gap: 10px; margin-top: 5px; margin-bottom: 10px; }
    .sampling-item_box-count { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px; background-color: #eee; width: 120px; height: 80px; border-radius: 16px }
    .sampling-item_count { color: black; font-weight: bold; font-size: 20px; }
    .register-item { background-color: #eee; display: flex; flex-direction: column; gap: 15px; padding: 10px; border-radius: 16px; margin-bottom: 10px; width: 110px }
    .register-item_img { width: 70px; height: 70px; border-radius: 16px; object-fit: cover; }
    .register-item_box { display: flex; flex-direction: column;}
    .div-flex-wrap { display: flex; gap: 15px; flex-wrap: wrap; }
    .p-coordinate { font-size: 10px; }
    .box-trees-result { display: flex; flex-direction: column; align-items: center; border: 2px black; border-radius: 16px; padding: 10px; margin-top: 20px }
    .box-trees-result_title { color: black; text-align: center; font-weight: bold; }
    .box-trees-result_p1 { color: black; text-align: center; margin-top: 10px }
    .box-trees-result_p { color: black; text-align: center }
    .box-trees-result_result { color: black; text-align: center; font-weight: bold; margin-top: 20px; }
  </style>
`;

function listBiodiversity(biodiversity: BiodiversityDBProps[], T: InspectionReportText) {
  const bioHTML = biodiversity
    .map(
      item => `
    <div class="register-item">
      <img
        src="${item.photo}"
        class="register-item_img"
      />
          
      <div class="register-item_box">
        <p class="p-coordinate">${T.coordinate}</p>
        <p class="p-coordinate">
          Lat: ${JSON.parse(item.coordinate)?.latitude}
        </p>
        <p class="p-coordinate">
          Lng: ${JSON.parse(item.coordinate)?.longitude}
        </p>
      </div>
    </div> 
  `,
    )
    .join('');

  return `
      ${bioHTML}
    `;
}

function listTrees(samplings: SamplingPDFProps[], T: InspectionReportText) {
  const samplingsHTML = samplings
    .map(
      item => `
    <div class="sampling-item">
      <p class="sampling-item_title">
        ${T.sampling(item.samplingNumber)}
      </p>
      <div class="sampling-item_header-data">
        <div class="sampling-item_box-count">
          <p class="sampling-item_count">${item.trees.length}</p>
          <p>${T.trees}</p>
        </div>
        <div class="sampling-item_box-count">
          <p class="sampling-item_count">${item.size} m</p>
          <p>${T.radius}</p>
        </div>
        <div class="sampling-item_box-count">
          <p class="sampling-item_count">${calculateAreaCircle(
            item.size,
          )} m²</p>
          <p>${T.area}</p>
        </div>
      </div>
      <div class="div-flex-wrap">
        ${trees(item.trees)}
      </div>
    </div> 
  `,
    )
    .join('');

  function trees(trees: TreeDBProps[]) {
    const treesHTML = trees
      .map(
        item => `
      <div class="register-item">
        <img
          src="${item.photo}"
          class="register-item_img"
        />
            
        <div class="register-item_box">
          <p class="p-coordinate">${T.coordinate}</p>
          <p class="p-coordinate">
            Lat: ${JSON.parse(item.coordinate)?.latitude}
          </p>
          <p class="p-coordinate">
            Lng: ${JSON.parse(item.coordinate)?.longitude}
          </p>
        </div>
      </div> 
    `,
      )
      .join('');

    return treesHTML;
  }

  return `
      <h3>${T.trees}</h3>
      ${samplingsHTML}
    `;
}

function listCoordinates(coords: CoordinateProps[]) {
  const coordsHTML = coords
    .map(item => `<p>Lat: ${item?.latitude}, Lng: ${item?.longitude}</p>`)
    .join('');
  return `${coordsHTML}`;
}

export async function generateReportPDFSamplingMode(
  props: GenerateReportPDFProps,
): Promise<string> {
  const {
    areaName,
    biodiversityCount,
    treesCount,
    biodiversity,
    samplings,
    areaSize,
    coordinates,
    regenerator,
    date,
    version,
    mapImage,
    fileName,
    inspectorReport,
    lang,
  } = props;
  const T = INSPECTION_REPORT_TEXT[lang];

  const htmlContent = `
    <html lang="${T.htmlLang}">
      <head>
        <meta charset="utf-8" />
        ${styleHTML}
      </head>
      <body>
        <div class="header-file">
          <div class="div-flex-row">
            <img
              src="${LogoBase64}"
              class="logo-sintropy"
            />
            <img
              src="${RCLogoBase64}"
              class="logo-rc"
            />
          </div>

          <div class="div-flex-row">
            <div class="card-count">
              <p class="card_p">
                ${treesCount}
              </p>
              <p>${T.trees}</p>
            </div>
            
            <div class="card-count">
              <p class="card_p">
                ${biodiversityCount}
              </p>
              <p>${T.species}</p>
            </div>
          </div>
        </div>

        <p class="text-center margin-vertical-50">
          ${T.intro(version)}
        </p>
        
        <h4 class="text-center">${areaName}</h4>
        <p class="text-center">${T.generatedOn(date)}</p>

        <h2 class="text-center">${T.regeneratorData}</h2>
        <h4>${T.regeneratorWallet}</h4>
        <p>${regenerator.address}</p>

        <div class="div-flex-row">
          <div class="map-coordinates-box">
            <h4>${T.areaSize(areaSize)}</h4>
            ${listCoordinates(coordinates)}
          </div>
        </div>

        ${reportMapSection(mapImage, true, lang)}

        <h2 class="text-center mt-20">${T.justification}</h2>

        <div class="header-file">
          <div class="div-col">
            <p>${samplings.length ? T.samplingRadius(samplings[0].size) : ''}</p>
            <p>${samplings.length ? T.samplingArea(num(calculateAreaCircle(samplings[0].size), 2, lang)) : ''}</p>
          </div>

          <div class="box-trees-result">
            <p class="box-trees-result_title">${T.treesResult}</p>
            <p class="box-trees-result_p1">${T.formula[0]}</p>
            <p class="box-trees-result_p">${T.formula[1]}</p>
            <p class="box-trees-result_p">${T.formula[2]}</p>
            <p class="box-trees-result_p">${T.formula[3]}</p>
            <p class="box-trees-result_p">${T.formula[4]}</p>
            <p class="box-trees-result_result">${T.formulaResult}</p>
          </div>
        </div>

        <h4>${T.inspectorReport}</h4>
        <p>${inspectorReport || '-'}</p>
        
        <h3>${T.biodiversity}</h3>
        <div class="div-flex-wrap">
          ${listBiodiversity(biodiversity, T)}
        </div>
        ${listTrees(samplings, T)}

        ${regenerationIndexSection(lang)}
      </body>
    </html>
  `;

  const options = {
    html: htmlContent,
    fileName,
    directory: 'Documents',
  };

  const file = await RNHTMLtoPDF.convert(options);

  return `file://${file.filePath}`;
}
