import React from 'react';
import {usePreference} from '@/shared/hooks/usePreference';
import {useTranslation} from 'react-i18next';
import {Text as TText, XStack, useTheme} from 'tamagui';
import {preferences} from '@/shared/storage';
import {ChevronDown} from '@tamagui/lucide-icons';
import type {SettingRow} from '@/features/settings/types';
import {fontSize, iconSize} from '@/shared/theme/tokens';
import Dropdown from '@/shared/ui/Dropdown';

const SelectRow = React.memo(function SelectRow({row}: {row: SettingRow}) {
  const {t, i18n} = useTranslation(['main']);
  const theme = useTheme();
  const stored = usePreference(row.key, row.defaultValue ?? '');
  const value = row.key === 'language' ? i18n.resolvedLanguage ?? 'en' : stored;

  const options = (row.options ?? []).map(option => ({
    value: option,
    label: t(`main:settings_item_${row.key}_${option}`),
  }));
  const currentLabel = options.find(option => option.value === value)?.label ?? value;

  const commit = (next: string) => {
    preferences.set(row.key, next);
    row.onChange?.(next);
  };

  return (
    <Dropdown value={value} onChange={commit} options={options}>
      <XStack alignItems="center" gap={12}>
        <TText flex={1} color="$textDefault" fontSize={fontSize.lg}>
          {t(`main:settings_title_${row.key}`)}
        </TText>
        <TText
          color="$color6"
          fontSize={fontSize.md}
          textAlign={i18n.dir() === 'rtl' ? 'left' : 'right'}
          maxWidth="50%">
          {currentLabel}
        </TText>
        <ChevronDown size={iconSize.sm} color={theme.color9?.val} />
      </XStack>
    </Dropdown>
  );
});

export default SelectRow;
