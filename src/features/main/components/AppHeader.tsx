import React, {useEffect, useState} from 'react';
import {Image, Linking, Platform, TouchableOpacity} from 'react-native';
import {useTranslation} from 'react-i18next';
import {Text as TText, XStack, YStack} from 'tamagui';

import {AppCheckForUpdates, AppLogo, AppTitle, AppVersion} from '@/shared/config/app';
import {fontSize, tracking} from '@/shared/theme/tokens';

type Update = {tag: string; url: string};

export default function AppHeader() {
  const {t} = useTranslation(['main']);
  const [update, setUpdate] = useState<Update>();

  useEffect(() => {
    if (!AppCheckForUpdates || Platform.OS !== 'android') return;

    const controller = new AbortController();
    const checkRelease = async () => {
      try {
        const response = await fetch(
          'https://api.github.com/repos/iebb/NekokoLPA/releases/latest',
          {
            signal: controller.signal,
          },
        );
        if (!response.ok) return;
        const {tag_name: tag, assets} = await response.json();
        const url = assets?.[0]?.browser_download_url;
        const build = (version: string) => Number(version.split('.').pop());
        if (url && typeof tag === 'string' && build(tag) > build(AppVersion)) {
          setUpdate({tag, url});
        }
      } catch {
        // The header also works offline.
      }
    };
    void checkRelease();
    return () => controller.abort();
  }, []);

  const brand = (
    <XStack alignItems="center" gap={8} minHeight={44} flexShrink={1}>
      <Image source={AppLogo} style={{width: 40, height: 40, borderRadius: 10}} />
      <YStack flexShrink={1}>
        <TText
          color="$textDefault"
          fontSize={fontSize.xxl}
          fontWeight="700"
          letterSpacing={tracking.title}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.72}>
          {AppTitle}
        </TText>
        {update && (
          <TText color="$primaryColor" fontSize={fontSize.xs}>
            {t('main:update_available', {version: update.tag})}
          </TText>
        )}
      </YStack>
    </XStack>
  );

  // The installed version is always visible in Settings → About.
  if (!update) return brand;
  return (
    <TouchableOpacity
      style={{flexShrink: 1}}
      accessibilityRole="link"
      onPress={() => Linking.openURL(update.url)}>
      {brand}
    </TouchableOpacity>
  );
}
