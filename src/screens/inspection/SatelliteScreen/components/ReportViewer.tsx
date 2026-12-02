import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Platform, Text, TouchableOpacity, View } from 'react-native';
import { WebView } from 'react-native-webview';
import Share from 'react-native-share';
import { useTranslation } from 'react-i18next';
import { InspectorInputs, SatelliteData } from '../../../../services/satellite/analysis';
import { ReportImages } from '../../../../services/satellite/report';
import { SatelliteMeta } from '../../../../services/satellite/storage';
import {
  SatelliteReportKind,
  exportSatelliteReport,
  satelliteReportHtml,
} from '../../../../services/satellite/exportReports';
import { useSafeAreaApp } from '../../../../hooks/useSafeAreaApp';
import { Icon } from '../../../../components/Icon/Icon';
import colors from '../../../../theme/colors';

interface Props {
  kind: SatelliteReportKind | null;
  meta: SatelliteMeta;
  data: SatelliteData;
  inputs: InspectorInputs;
  images: ReportImages;
  onClose: () => void;
}

type Source = { uri: string } | { html: string };

/**
 * Report preview inside the app. iOS shows the PDF itself, exactly as it is
 * shared; Android has no PDF renderer in the WebView, so it shows the same HTML
 * the PDF is printed from.
 */
export function ReportViewer({ kind, meta, data, inputs, images, onClose }: Props) {
  const { t } = useTranslation();
  const { top } = useSafeAreaApp();
  const [source, setSource] = useState<Source | null>(null);
  const [pdf, setPdf] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    setSource(null);
    setPdf(null);
    if (!kind) return;
    let alive = true;
    (async () => {
      try {
        if (Platform.OS === 'ios') {
          const url = await exportSatelliteReport(kind, meta, data, inputs, images);
          if (!alive) return;
          setPdf(url);
          setSource({ uri: url });
        } else {
          setSource({ html: satelliteReportHtml(kind, meta, data, inputs, images) });
        }
      } catch (e) {
        console.warn(e);
        if (!alive) return;
        Alert.alert(t('atention'), t('reportScreen.exportError'));
        onClose();
      }
    })();
    return () => {
      alive = false;
    };
    // the report is built once each time it is opened
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);

  async function share() {
    if (!kind || sharing) return;
    setSharing(true);
    try {
      const url = pdf ?? (await exportSatelliteReport(kind, meta, data, inputs, images));
      setPdf(url);
      setSharing(false);
      await Share.open({ url, type: 'application/pdf', failOnCancel: false });
    } catch (e) {
      console.warn(e);
      setSharing(false);
      Alert.alert(t('atention'), t('reportScreen.exportError'));
    }
  }

  const title = kind === 'photos' ? t('satelliteMethod.photoReport') : t('satelliteMethod.calculationReport');

  return (
    <Modal visible={!!kind} animationType="slide" onRequestClose={onClose} presentationStyle="fullScreen">
      <View className="flex-1 bg-canvas">
        <View className="flex-row items-center px-4 pb-3 bg-surface border-b border-line" style={{ paddingTop: top + 8 }}>
          <TouchableOpacity onPress={onClose} className="w-10 h-10 rounded-xl bg-canvas items-center justify-center">
            <Icon name="close" size={20} color={colors.ink} />
          </TouchableOpacity>
          <Text className="flex-1 text-base font-bold text-ink mx-3" numberOfLines={1}>
            {title}
          </Text>
          <TouchableOpacity
            onPress={share}
            disabled={!source || sharing}
            className="h-10 px-3 rounded-xl bg-brand flex-row items-center justify-center"
            style={{ opacity: !source ? 0.5 : 1 }}
          >
            {sharing ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <Icon name="share" size={18} color="#FFFFFF" />
                <Text className="text-white font-semibold ml-1.5">{t('satelliteMethod.share')}</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
        {source ? (
          <WebView
            source={source}
            originWhitelist={['*']}
            allowFileAccess
            allowingReadAccessToURL={pdf ? pdf.replace(/[^/]+$/, '') : undefined}
            style={{ flex: 1, backgroundColor: colors.canvas }}
          />
        ) : (
          <View className="flex-1 items-center justify-center">
            <ActivityIndicator color={colors.brand} />
            <Text className="text-sm text-muted mt-3">{t('satelliteMethod.buildingReport')}</Text>
          </View>
        )}
      </View>
    </Modal>
  );
}
