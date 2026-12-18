import {useTranslation} from 'react-i18next';
import React from 'react';
import {ScrollView, View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {AlertTriangle, CheckCircle, Info} from '@tamagui/lucide-icons';
import {Card, Spinner, Text as TText, useTheme, XStack, YStack} from 'tamagui';
import {fontSize, radius} from '@/shared/theme/tokens';

export type LoaderState = 'loading' | 'success' | 'error' | 'info' | 'warning';

export interface BlockingLoaderProps {
  visible?: boolean;
  title?: string;
  subtitle?: string;
  /** Backwards-compatible alias for `subtitle`. */
  message?: string;
  state?: LoaderState;
  /** Accepts either a 0–1 fraction or a 0–100 percentage. */
  progress?: number;
}

/** Normalises a 0–1 fraction or 0–100 percentage to an integer percentage. */
function toPercent(progress: number | undefined): number | undefined {
  if (progress === undefined || Number.isNaN(progress)) {
    return undefined;
  }
  const pct = progress <= 1 ? progress * 100 : progress;
  return Math.max(0, Math.min(100, Math.round(pct)));
}

/**
 * Full-screen modal spinner that blocks interaction while a device operation
 * is in flight.
 */
export default function BlockingLoader({
  visible = true,
  title,
  subtitle,
  message,
  state = 'loading',
  progress,
}: BlockingLoaderProps) {
  const {t} = useTranslation(['main']);
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  if (!visible) {
    return null;
  }

  const effectiveTitle = title ?? t('main:loading');
  const effectiveSubtitle = subtitle ?? message;
  const normalizedProgress = toPercent(progress);

  const stateColor = (() => {
    switch (state) {
      case 'error':
        return '#ff6b6b';
      case 'warning':
        return '#f5a524';
      case 'info':
        return theme.colorFocus?.val || theme.primaryColor?.val || theme.color?.val;
      default:
        return theme.primaryColor?.val || theme.color?.val;
    }
  })();

  const StateIcon = state === 'success' ? CheckCircle : state === 'error' ? AlertTriangle : Info;

  return (
    <View
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        top: 0,
        bottom: 0,
        paddingTop: insets.top,
        paddingBottom: insets.bottom,
        paddingLeft: insets.left,
        paddingRight: insets.right,
        zIndex: 999,
      }}
      pointerEvents="auto"
      accessibilityLabel={[effectiveTitle, effectiveSubtitle].filter(Boolean).join(', ')}
      accessible>
      <View
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 0,
          bottom: 0,
          backgroundColor: 'rgba(0,0,0,0.35)',
        }}
      />

      <ScrollView
        style={{flex: 1}}
        contentContainerStyle={{
          flexGrow: 1,
          alignItems: 'center',
          justifyContent: 'center',
          padding: 20,
        }}>
        <Card
          elevate
          bordered
          size="$4"
          backgroundColor={theme.surfaceRow?.val || theme.background?.val}
          borderColor={theme.borderColor?.val}
          borderRadius={radius.md}
          padding={20}
          maxWidth={320}
          width="100%">
          <YStack alignItems="center" gap={10}>
            {state !== 'loading' ? (
              <XStack alignItems="center" justifyContent="center">
                <StateIcon size={24} color={stateColor} />
              </XStack>
            ) : normalizedProgress === undefined ? (
              <Spinner size="large" color={stateColor} />
            ) : (
              <YStack width="100%" gap={6}>
                <View
                  style={{
                    width: '100%',
                    height: 8,
                    borderRadius: radius.pill,
                    backgroundColor: theme.color0?.val,
                  }}>
                  <View
                    style={{
                      width: `${normalizedProgress}%`,
                      height: '100%',
                      borderRadius: radius.pill,
                      backgroundColor: stateColor,
                    }}
                  />
                </View>
                <TText fontSize={fontSize.sm} color="$color6" textAlign="center">
                  {normalizedProgress}%
                </TText>
              </YStack>
            )}
            {effectiveTitle ? (
              <TText
                fontSize={fontSize.lg}
                fontWeight="700"
                color="$textDefault"
                textAlign="center">
                {effectiveTitle}
              </TText>
            ) : null}
            {effectiveSubtitle ? (
              <TText fontSize={fontSize.sm} color="$color6" textAlign="center">
                {effectiveSubtitle}
              </TText>
            ) : null}
          </YStack>
        </Card>
      </ScrollView>
    </View>
  );
}
