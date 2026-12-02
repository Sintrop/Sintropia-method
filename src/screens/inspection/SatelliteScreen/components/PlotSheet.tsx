import React, { useEffect, useState } from 'react';
import { ScrollView, Text, TextInput, TouchableOpacity } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Plot } from '../../../../services/satellite/analysis';
import { BottomSheet } from '../../../../components/ui/BottomSheet';
import { AppButton } from '../../../../components/ui/AppButton';
import colors from '../../../../theme/colors';
import { ClassPicker } from './Pickers';

export interface PlotEditing {
  plot: Plot;
  isNew: boolean;
  /** The remainder of the area: only its class can change. */
  remainder?: boolean;
}

interface Props {
  editing: PlotEditing | null;
  onClose: () => void;
  onSave: (plot: Plot) => void;
  onDelete: (id: string) => void;
}

/** Name and class of a zone, right after drawing it or when tapping it in the list. */
export function PlotSheet({ editing, onClose, onSave, onDelete }: Props) {
  const { t } = useTranslation();
  const [plot, setPlot] = useState<Plot | null>(null);

  useEffect(() => {
    if (editing) setPlot(editing.plot);
  }, [editing]);

  return (
    <BottomSheet visible={!!editing} onClose={onClose}>
      {plot && (
        <ScrollView style={{ maxHeight: 560 }} keyboardShouldPersistTaps="handled">
          {editing?.remainder ? (
            <>
              <Text className="text-lg font-bold text-ink">{t('satelliteMethod.remainderTitle')}</Text>
              <Text className="text-sm text-muted mt-1">{t('satelliteMethod.remainderHint')}</Text>
            </>
          ) : (
            <>
              <Text className="text-xs text-muted mb-1">{t('satelliteMethod.plotName')}</Text>
              <TextInput
                value={plot.name}
                onChangeText={name => setPlot({ ...plot, name })}
                className="bg-canvas border border-line rounded-2xl px-4 py-3 text-ink text-base"
                placeholderTextColor={colors.muted}
              />
            </>
          )}
          <Text className="text-base font-bold text-ink mt-4 mb-2">{t('satelliteMethod.areaClass')}</Text>
          <ClassPicker value={plot.areaClass} onChange={areaClass => setPlot({ ...plot, areaClass })} />
          <AppButton title={t('satelliteMethod.save')} icon="check" onPress={() => onSave(plot)} className="mt-3" />
          {!editing?.isNew && !editing?.remainder && (
            <TouchableOpacity onPress={() => onDelete(plot.id)} className="items-center mt-4 mb-1">
              <Text className="text-danger font-semibold">{t('satelliteMethod.deletePlot')}</Text>
            </TouchableOpacity>
          )}
        </ScrollView>
      )}
    </BottomSheet>
  );
}
