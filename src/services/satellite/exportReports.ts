import RNHTMLtoPDF from 'react-native-html-to-pdf';
import { format } from 'date-fns';
import { InspectorInputs, SatelliteData, computeResult } from '@sintrop/sintropia-method';
import { ReportImages, calculationReportHtml, photoReportHtml } from '@sintrop/sintropia-method';
import { SatelliteMeta } from './storage';
import { RCLogoBase64 } from '../../data/base64/images';
import { reportFileName } from '../report/reportFileName';
import { APP_VERSION } from '../../constants/app';
import { Lang, appLang } from '../report/format';

export type SatelliteReportKind = 'calculation' | 'photos';

/** HTML of one of the two reports of a satellite inspection, in the app language. */
export function satelliteReportHtml(
  kind: SatelliteReportKind,
  meta: SatelliteMeta,
  data: SatelliteData,
  inputs: InspectorInputs,
  images: ReportImages,
  now = new Date(),
  lang: Lang = appLang(),
): string {
  const input = {
    regenerator: { id: meta.regeneratorId, name: meta.regeneratorName, address: meta.regeneratorAddress },
    data,
    inputs,
    result: computeResult(data, inputs),
    images,
    logo: RCLogoBase64,
    appVersion: APP_VERSION,
    generatedAt: format(now, 'yyyy-MM-dd'),
    lang,
  };
  return kind === 'calculation' ? calculationReportHtml(input) : photoReportHtml(input);
}

/** Builds one of the two PDFs of a satellite inspection and returns its path. */
export async function exportSatelliteReport(
  kind: SatelliteReportKind,
  meta: SatelliteMeta,
  data: SatelliteData,
  inputs: InspectorInputs,
  images: ReportImages,
): Promise<string> {
  const now = new Date();
  const html = satelliteReportHtml(kind, meta, data, inputs, images, now);
  const file = await RNHTMLtoPDF.convert({
    html,
    fileName: reportFileName(meta.regeneratorName, now, kind === 'calculation' ? 'satellite' : 'satellite-photos'),
    directory: 'Documents',
    width: 595,
    height: 842,
  });
  if (!file.filePath) throw new Error('PDF not created');
  return `file://${file.filePath}`;
}
