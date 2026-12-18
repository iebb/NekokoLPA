import React from 'react';
import {ActivityIndicator, TouchableOpacity} from 'react-native';
import {useTranslation} from 'react-i18next';
import {Eye, EyeOff, RefreshCcw, Settings} from '@tamagui/lucide-icons';
import {useTheme, XStack} from 'tamagui';

import type {RootScreenProps} from '@/app/navigation/types';
import {usePreference} from '@/shared/hooks/usePreference';
import {preferences} from '@/shared/storage';
import {iconSize, radius} from '@/shared/theme/tokens';
import {isRedactMode} from '@/shared/utils/redact';

const target = {width: 44, height: 44, alignItems: 'center', justifyContent: 'center'} as const;

export default function ActionButtons({
  navigation,
  refreshing,
  onRefresh,
}: {
  navigation: RootScreenProps<'Main'>['navigation'];
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const {t} = useTranslation(['main']);
  const theme = useTheme();
  const redact = usePreference('redactMode', 'none');
  const masked = isRedactMode(redact) && redact !== 'none';
  const VisibilityIcon = masked ? EyeOff : Eye;

  return (
    <XStack
      flexShrink={0}
      alignItems="center"
      paddingHorizontal={3}
      borderRadius={radius.pill}
      backgroundColor="$surfaceRow"
      borderWidth={1}
      borderColor="$borderColor">
      <TouchableOpacity
        style={target}
        accessibilityRole="button"
        accessibilityLabel={masked ? t('main:show_identifiers') : t('main:hide_identifiers')}
        onPress={() => preferences.set('redactMode', masked ? 'none' : 'medium')}>
        <VisibilityIcon
          size={iconSize.sm}
          color={masked ? theme.primaryColor?.val : theme.textDefault?.val}
        />
      </TouchableOpacity>
      <TouchableOpacity
        style={target}
        accessibilityRole="button"
        accessibilityLabel={t('main:refresh')}
        accessibilityState={{busy: refreshing, disabled: refreshing}}
        disabled={refreshing}
        onPress={onRefresh}>
        {refreshing ? (
          <ActivityIndicator color={theme.primaryColor?.val} />
        ) : (
          <RefreshCcw size={iconSize.sm} color={theme.textDefault?.val} />
        )}
      </TouchableOpacity>
      <TouchableOpacity
        style={target}
        accessibilityRole="button"
        accessibilityLabel={t('main:settings_settings')}
        onPress={() => navigation.navigate('Settings', {})}>
        <Settings size={iconSize.sm} color={theme.textDefault?.val} />
      </TouchableOpacity>
    </XStack>
  );
}
