import React, { useState } from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import {
  InspectorInputs,
  SatelliteData,
  SatelliteResult,
} from '../../../../services/satellite/analysis';
import { ReportImages } from '../../../../services/satellite/report';
import { dateText as dateBr, num } from '../../../../services/report/format';
import { SatelliteMeta } from '../../../../services/satellite/storage';
import { SatelliteReportKind } from '../../../../services/satellite/exportReports';
import { zoneColor } from '../../../../services/satellite/era';
import { Card } from '../../../../components/ui/Card';
import { Icon, IconName } from '../../../../components/Icon/Icon';
import colors from '../../../../theme/colors';
import { ReportViewer } from './ReportViewer';

interface Props {
  data: SatelliteData;
  images: ReportImages | null;
  inputs: InspectorInputs;
  result: SatelliteResult;
  meta: SatelliteMeta | null;
  bottomInset: number;
  footer?: React.ReactNode;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

export function ResultPane({ data, images, inputs, result: r, meta, bottomInset, footer }: Props) {
  const { t } = useTranslation();
  const [viewing, setViewing] = useState<SatelliteReportKind | null>(null);

  const fire = data.fire;
  const temp = data.temperature;
  const canopy = data.canopy;
  const indicators: [string, string][] = [
    [
      t('satelliteMethod.fire'),
      !fire ? t('satelliteMethod.unavailable')
        : fire.yearsInArea.length ? t('satelliteMethod.fireYears', { years: fire.yearsInArea.join(', ') })
        : t('satelliteMethod.noFire'),
    ],
    [
      t('satelliteMethod.temperature'),
      !temp || temp.differenceC === null ? t('satelliteMethod.unavailable')
        : t(temp.differenceC < 0 ? 'satelliteMethod.cooler' : 'satelliteMethod.warmer', { value: num(Math.abs(temp.differenceC), 1) }),
    ],
    [
      t('satelliteMethod.canopy'),
      !canopy ? t('satelliteMethod.unavailable')
        : t('satelliteMethod.canopyValue', { share: pct(canopy.tallFraction), date: dateBr(canopy.imageDate) }),
    ],
  ];

  return (
    <ScrollView className="flex-1 px-5" contentContainerStyle={{ paddingTop: 16, paddingBottom: bottomInset + 24 }}>
      <View className="flex-row" style={{ gap: 8 }}>
        <Metric label={t('satelliteMethod.trees')} value={num(r.trees)} hint={t('satelliteMethod.treesHint', { crowns: num(r.crowns) })} />
        <Metric label={t('satelliteMethod.species')} value={num(r.species)} hint={t('satelliteMethod.speciesHint', { level: inputs.biodiversityLevel, alpha: num(r.alpha, 1) })} />
      </View>
      <View className="flex-row mt-2" style={{ gap: 8 }}>
        <Metric label={t('satelliteMethod.carbon')} value={`${num(r.carbonT, r.carbonT < 100 ? 1 : 0)} t`} hint={t('satelliteMethod.carbonHint')} />
        <View className="flex-1 rounded-2xl px-4 py-3" style={{ backgroundColor: '#13342a' }}>
          <Text className="text-xs font-semibold uppercase tracking-widest" style={{ color: '#b9cabf' }}>{t('satelliteMethod.score')}</Text>
          <Text className="text-3xl font-bold mt-1" style={{ color: '#f3eee2' }}>{r.score.total}</Text>
          <Text className="text-xs mt-1" style={{ color: '#b9cabf' }}>{r.score.trees} + {r.score.species}</Text>
        </View>
      </View>

      {(r.change.gain || r.change.loss || r.change.oldImage) && (
        <View className="bg-warning-soft rounded-2xl p-3 mt-4">
          {r.change.oldImage && <Text className="text-sm text-warning">{t('satelliteMethod.oldImage', { months: r.change.imageAgeMonths })}</Text>}
          {r.change.gain && <Text className="text-sm text-warning mt-1">{t('satelliteMethod.changeGain')}</Text>}
          {r.change.loss && <Text className="text-sm text-warning mt-1">{t('satelliteMethod.changeLoss')}</Text>}
        </View>
      )}

      <Card style={{ marginTop: 16 }}>
        <Text className="text-base font-bold text-ink mb-2">{t('satelliteMethod.plotsTitle')}</Text>
        {r.plots.map((p, i) => (
          <View key={p.id} className="flex-row items-center justify-between py-1.5 border-b border-line">
            {inputs.plots.length > 0 && (
              <View className="w-3 h-3 rounded mr-2" style={{ backgroundColor: zoneColor(i, p.remainder) }} />
            )}
            <Text className="flex-1 text-sm text-ink" numberOfLines={1}>
              {p.remainder ? (inputs.plots.length ? t('satelliteMethod.remainderTitle') : t('satelliteMethod.wholeArea')) : `Z${i + 1} ${p.name}`}
            </Text>
            <Text className="text-sm text-muted">
              {num(p.crowns)} × {num(p.factor, 2)} = <Text className="font-semibold text-ink">{num(p.trees)}</Text>
            </Text>
          </View>
        ))}
        <Text className="text-sm text-muted mt-2">
          {t('satelliteMethod.biodiversityLevel')}: {inputs.biodiversityLevel} · α {num(r.alpha, 1)}
        </Text>
      </Card>

      <Card style={{ marginTop: 12 }}>
        <Text className="text-base font-bold text-ink mb-2">{t('satelliteMethod.indicators')}</Text>
        {indicators.map(([label, value]) => (
          <View key={label} className="py-1.5 border-b border-line">
            <Text className="text-xs text-muted">{label}</Text>
            <Text className="text-sm text-ink">{value}</Text>
          </View>
        ))}
      </Card>

      <Text className="text-base font-bold text-ink mt-6 mb-2">{t('satelliteMethod.reportsTitle')}</Text>
      <ReportLink
        icon="report"
        title={t('satelliteMethod.calculationReport')}
        hint={t('satelliteMethod.calculationReportHint')}
        disabled={!images || !meta}
        onPress={() => setViewing('calculation')}
      />
      <ReportLink
        icon="image"
        title={t('satelliteMethod.photoReport')}
        hint={t('satelliteMethod.photoReportHint')}
        disabled={!images || !meta}
        onPress={() => setViewing('photos')}
      />
      {footer}
      {meta && images && (
        <ReportViewer
          kind={viewing}
          meta={meta}
          data={data}
          inputs={inputs}
          images={images}
          onClose={() => setViewing(null)}
        />
      )}
    </ScrollView>
  );
}

function ReportLink({ icon, title, hint, disabled, onPress }: { icon: IconName; title: string; hint: string; disabled?: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.85}
      className="flex-row items-center bg-surface border border-line rounded-2xl px-4 py-3 mb-2"
      style={{ opacity: disabled ? 0.5 : 1 }}
    >
      <View className="w-10 h-10 rounded-xl bg-brand-soft items-center justify-center">
        <Icon name={icon} size={20} color={colors.brand} />
      </View>
      <View className="flex-1 ml-3">
        <Text className="font-semibold text-ink">{title}</Text>
        <Text className="text-xs text-muted">{hint}</Text>
      </View>
      <Icon name="chevronRight" size={18} color={colors.muted} />
    </TouchableOpacity>
  );
}

function Metric({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <View className="flex-1 rounded-2xl px-4 py-3" style={{ backgroundColor: colors['brand-soft'] }}>
      <Text className="text-xs font-semibold text-brand uppercase tracking-widest">{label}</Text>
      <Text className="text-3xl font-bold text-ink mt-1">{value}</Text>
      <Text className="text-xs text-muted mt-1">{hint}</Text>
    </View>
  );
}
