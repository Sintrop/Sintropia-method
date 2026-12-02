import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useInspectionContext } from '../../../hooks/useInspectionContext';
import { useSafeAreaApp } from '../../../hooks/useSafeAreaApp';
import { useSatelliteInspection } from '../../../hooks/useSatelliteInspection';
import { Icon } from '../../../components/Icon/Icon';
import { AppButton } from '../../../components/ui/AppButton';
import colors from '../../../theme/colors';
import { ImagesPane } from './components/ImagesPane';
import { PlotsPane } from './components/PlotsPane';
import { ResultPane } from './components/ResultPane';

const STEPS = ['images', 'plots', 'result'] as const;
type Step = (typeof STEPS)[number];

/**
 * Satellite inspection, one step after the other: 1. fetch the images,
 * 2. draw the zones and pick their classes, 3. review the result and the
 * reports, then finish.
 */
export function SatelliteScreen() {
  const { t } = useTranslation();
  const { top, bottom } = useSafeAreaApp();
  const { areaOpened: area, exitInspectionMode, finishInspection, deleteAreaInspection } =
    useInspectionContext();
  const s = useSatelliteInspection(area);
  const [step, setStep] = useState<Step>('images');
  const started = useRef(false);

  // an inspection reopened with its images already fetched goes back to the zones
  useEffect(() => {
    if (s.loaded && !started.current) {
      started.current = true;
      if (s.data) setStep('plots');
    }
  }, [s.loaded, s.data]);

  if (!area || !s.loaded) {
    return (
      <View className="flex-1 items-center justify-center bg-canvas">
        <ActivityIndicator color={colors.brand} />
      </View>
    );
  }

  const index = STEPS.indexOf(step);
  const ready = !!(s.data && s.result);

  function confirmFinish() {
    Alert.alert(t('atention'), t('textConfirmFinishInspection'), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('finishInspection'), onPress: () => finishInspection(area!.id) },
    ]);
  }

  function confirmDelete() {
    Alert.alert(t('atention'), t('textConfirmDeleteInspection'), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('deleteInspection'), style: 'destructive', onPress: () => deleteAreaInspection(area!.id) },
    ]);
  }

  return (
    <View className="flex-1 bg-canvas">
      <View className="px-5 pb-3 bg-surface border-b border-line" style={{ paddingTop: top + 8 }}>
        <View className="flex-row items-center">
          <View className="flex-1">
            <Text className="text-xs font-semibold text-brand uppercase tracking-widest">
              {t('satelliteMethod.satellite')}
            </Text>
            <Text className="text-lg font-bold text-ink" numberOfLines={1}>
              {area.name}
            </Text>
          </View>
          <TouchableOpacity onPress={exitInspectionMode} className="w-10 h-10 rounded-xl bg-canvas items-center justify-center">
            <Icon name="exit" size={20} color={colors.ink} />
          </TouchableOpacity>
        </View>
        <View className="flex-row items-center mt-3">
          {STEPS.map((key, i) => {
            const done = i < index;
            const current = i === index;
            const reachable = i === 0 || ready;
            return (
              <React.Fragment key={key}>
                {i > 0 && <View className="flex-1 h-0.5 mx-1.5" style={{ backgroundColor: i <= index ? colors.brand : colors.line }} />}
                <TouchableOpacity
                  disabled={!reachable || s.running}
                  onPress={() => setStep(key)}
                  className="flex-row items-center"
                >
                  <View
                    className="w-6 h-6 rounded-full items-center justify-center"
                    style={{ backgroundColor: current || done ? colors.brand : colors.line }}
                  >
                    {done ? (
                      <Icon name="check" size={13} color="#FFFFFF" />
                    ) : (
                      <Text className="text-xs font-bold" style={{ color: current ? '#FFFFFF' : colors.muted }}>
                        {i + 1}
                      </Text>
                    )}
                  </View>
                  <Text
                    className="text-xs font-semibold ml-1.5"
                    style={{ color: current ? colors.ink : colors.muted }}
                  >
                    {t(`satelliteMethod.tabs.${key}`)}
                  </Text>
                </TouchableOpacity>
              </React.Fragment>
            );
          })}
        </View>
      </View>

      <View className="flex-1">
        {step === 'images' && (
          <ImagesPane
            data={s.data}
            images={s.images}
            steps={s.steps}
            running={s.running}
            error={s.error}
            onFetch={s.collect}
            bottomInset={0}
          />
        )}
        {step === 'plots' && ready && (
          <PlotsPane data={s.data!} inputs={s.inputs} result={s.result!} onChange={s.setInputs} bottomInset={0} />
        )}
        {step === 'result' && ready && (
          <ResultPane
            data={s.data!}
            images={s.images}
            inputs={s.inputs}
            result={s.result!}
            meta={s.meta}
            bottomInset={0}
            footer={
              <TouchableOpacity onPress={confirmDelete} className="items-center mt-8">
                <Text className="text-danger font-semibold">{t('deleteInspection')}</Text>
              </TouchableOpacity>
            }
          />
        )}
      </View>

      <View
        className="flex-row items-center px-5 pt-3 bg-surface border-t border-line"
        style={{ paddingBottom: bottom + 12, gap: 10 }}
      >
        {index > 0 && (
          <AppButton
            title={t('satelliteMethod.back')}
            variant="secondary"
            onPress={() => setStep(STEPS[index - 1])}
            style={{ flex: 1 }}
          />
        )}
        {step === 'images' && (
          <AppButton
            title={t('satelliteMethod.nextPlots')}
            disabled={!ready || s.running}
            onPress={() => setStep('plots')}
            style={{ flex: 2 }}
          />
        )}
        {step === 'plots' && (
          <AppButton title={t('satelliteMethod.nextResult')} onPress={() => setStep('result')} style={{ flex: 2 }} />
        )}
        {step === 'result' && (
          <AppButton title={t('satelliteMethod.saveAndFinish')} icon="check" onPress={confirmFinish} style={{ flex: 2 }} />
        )}
      </View>
    </View>
  );
}
