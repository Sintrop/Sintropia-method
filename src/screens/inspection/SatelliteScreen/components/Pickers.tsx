import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AREA_CLASSES, AreaClass } from '../../../../services/satellite/era';
import { Icon } from '../../../../components/Icon/Icon';

export function ClassPicker({
  value,
  onChange,
  disabled,
}: {
  value: AreaClass;
  onChange: (c: AreaClass) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <>
      {AREA_CLASSES.map(c => (
        <Option
          key={c}
          label={`${c} · ${t(`satelliteMethod.classes.${c}`)}`}
          selected={value === c}
          disabled={disabled}
          onPress={() => onChange(c)}
        />
      ))}
    </>
  );
}

export function Option({
  label,
  selected,
  onPress,
  disabled,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.85}
      className={`flex-row items-center rounded-2xl px-4 py-3 mb-2 border-2 ${
        selected ? 'border-brand bg-brand-soft' : 'border-line bg-surface'
      }`}
    >
      <Text className={`flex-1 text-sm ${selected ? 'font-semibold text-ink' : 'text-ink'}`}>{label}</Text>
      <View
        className={`w-5 h-5 rounded-full border-2 items-center justify-center ${
          selected ? 'border-brand bg-brand' : 'border-line'
        }`}
      >
        {selected && <Icon name="check" size={12} color="#FFFFFF" />}
      </View>
    </TouchableOpacity>
  );
}
