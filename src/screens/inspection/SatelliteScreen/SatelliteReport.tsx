import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Screen } from '../../../components/Screen/Screen';
import { useSatelliteInspection } from '../../../hooks/useSatelliteInspection';
import { AreaDBProps } from '../../../types/database';
import colors from '../../../theme/colors';
import { ResultPane } from './components/ResultPane';

/** Finished satellite inspection: result and the two reports to share again. */
export function SatelliteReport({ area }: { area: AreaDBProps }) {
  const { t } = useTranslation();
  const s = useSatelliteInspection(area);

  return (
    <Screen screenTitle={area.name} subtitle={t('satelliteMethod.satellite')} showBackButton>
      {s.data && s.result ? (
        <View className="flex-1 -mx-5">
          <ResultPane
            data={s.data}
            images={s.images}
            inputs={s.inputs}
            result={s.result}
            meta={s.meta}
            bottomInset={24}
          />
        </View>
      ) : (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color={colors.brand} />
        </View>
      )}
    </Screen>
  );
}
