import React from 'react';
import { ActivityIndicator, Alert, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SatelliteData, StepProgress } from '../../../../services/satellite/analysis';
import { ReportImages } from '../../../../services/satellite/report';
import { dateText as dateBr, num } from '../../../../services/report/format';
import { AppButton } from '../../../../components/ui/AppButton';
import { Card } from '../../../../components/ui/Card';
import { Icon } from '../../../../components/Icon/Icon';
import colors from '../../../../theme/colors';
import { VhrPreview } from './VhrPreview';

interface Props {
  data: SatelliteData | null;
  images: ReportImages | null;
  steps: StepProgress[];
  running: boolean;
  error: string | null;
  onFetch: () => void;
  bottomInset: number;
  readOnly?: boolean;
}

export function ImagesPane({ data, images, steps, running, error, onFetch, bottomInset, readOnly }: Props) {
  const { t } = useTranslation();
  const failed = data ? Object.keys(data.errors) : [];

  function confirmFetchAgain() {
    Alert.alert(t('satelliteMethod.fetchAgain'), t('satelliteMethod.fetchAgainConfirm'), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('satelliteMethod.fetchAgain'), onPress: onFetch },
    ]);
  }

  return (
    <ScrollView className="flex-1 px-5" contentContainerStyle={{ paddingTop: 16, paddingBottom: bottomInset + 24 }}>
      {!data && !running && (
        <Card>
          <View className="w-12 h-12 rounded-2xl bg-brand-soft items-center justify-center">
            <Icon name="globe" size={26} color={colors.brand} />
          </View>
          <Text className="text-xl font-bold text-ink mt-4">{t('satelliteMethod.fetchTitle')}</Text>
          <Text className="text-sm text-muted mt-1">{t('satelliteMethod.fetchHint')}</Text>
          {error && <Text className="text-sm text-danger mt-3">{t('satelliteMethod.fetchError')}</Text>}
          <AppButton title={t('satelliteMethod.fetch')} icon="globe" onPress={onFetch} className="mt-5" />
        </Card>
      )}

      {running && (
        <Card>
          <Text className="text-lg font-bold text-ink mb-3">{t('satelliteMethod.fetching')}</Text>
          {steps.map(step => (
            <View key={step.key} className="flex-row items-center py-2">
              <View className="w-7 items-center">
                {step.status === 'running' ? (
                  <ActivityIndicator size="small" color={colors.brand} />
                ) : step.status === 'done' ? (
                  <Icon name="check" size={18} color={colors.brand} />
                ) : step.status === 'error' ? (
                  <Icon name="alert" size={18} color={colors.warning} />
                ) : (
                  <View className="w-2 h-2 rounded-full bg-line" />
                )}
              </View>
              <Text className={`flex-1 ml-2 ${step.status === 'pending' ? 'text-muted' : 'text-ink'}`}>
                {t(`satelliteMethod.steps.${step.key}`)}
              </Text>
              {step.status === 'running' && step.progress !== undefined && (
                <Text className="text-xs text-muted">{Math.round(step.progress * 100)}%</Text>
              )}
            </View>
          ))}
        </Card>
      )}

      {data && !running && (
        <>
          <Text className="text-xs font-semibold text-muted uppercase tracking-widest mb-2">
            {t('satelliteMethod.highResolutionImage')}
          </Text>
          {images?.vhr && <VhrPreview data={data} crop={images.vhr} />}
          <View className="flex-row mt-3" style={{ gap: 8 }}>
            <Fact label={t('satelliteMethod.imageDate')} value={dateBr(data.highResolution.date)} wide />
            <Fact label={t('satelliteMethod.crownsLabel')} value={num(data.crowns.list.length)} />
            <Fact label="Pixel" value={`${num(data.highResolution.pixelM, 2)} m`} />
          </View>
          <Text className="text-xs text-muted mt-2">
            {[data.highResolution.source, data.highResolution.product, data.highResolution.sensor].filter(Boolean).join(' · ')}
          </Text>
          {failed.length > 0 && (
            <View className="bg-warning-soft rounded-2xl p-3 mt-4">
              {failed.map(key => (
                <Text key={key} className="text-sm text-warning">
                  {t(`satelliteMethod.steps.${key}`)}: {t('satelliteMethod.optionalFailed')}
                </Text>
              ))}
              {!readOnly && (
                <TouchableOpacity onPress={onFetch} className="mt-2">
                  <Text className="text-sm font-semibold text-warning underline">{t('satelliteMethod.fetchAgain')}</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
          {!readOnly && failed.length === 0 && (
            <Text className="text-xs text-muted mt-6 text-center">
              {t('satelliteMethod.fetchAgainHint')}{' '}
              <Text className="text-xs text-muted underline" onPress={confirmFetchAgain}>
                {t('satelliteMethod.fetchAgain')}
              </Text>
            </Text>
          )}
        </>
      )}
    </ScrollView>
  );
}

function Fact({ label, value, wide }: { label: string; value: string; wide?: boolean }) {
  return (
    <View className="bg-surface border border-line rounded-2xl px-3 py-2.5" style={{ flex: wide ? 1.5 : 1 }}>
      <Text className="text-xs text-muted" numberOfLines={1}>
        {label}
      </Text>
      <Text className="text-base font-bold text-ink mt-0.5">{value}</Text>
    </View>
  );
}
