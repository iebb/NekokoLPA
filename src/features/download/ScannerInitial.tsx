import Screen from '@/shared/ui/Screen';
import {useWindowDimensions, View} from 'react-native';
import {
  Button as TButton,
  Card,
  Input,
  Text as TText,
  useTheme,
  View as TView,
  XStack,
  YStack,
} from 'tamagui';
import {
  Camera,
  useCameraDevice,
  useCameraPermission,
  useCodeScanner,
} from 'react-native-vision-camera';
import {isImageScanningAvailable, scanBarcodeFromImage} from '@/shared/utils/barcodeScanner';
import {
  Clipboard as ClipboardIcon,
  Download,
  Image as ImageIcon,
  QrCode,
  Search,
} from '@tamagui/lucide-icons';
import React, {useEffect, useState} from 'react';
import {useTranslation} from 'react-i18next';
import {makeLoading} from '@/shared/utils/loading';
import {LPACode} from '@/shared/utils/lpaRegex';
import {launchImageLibrary} from 'react-native-image-picker';
import type {ProgressUpdate} from '@/lpa/types/euicc';
import {Adapters} from '@/lpa/adapters/registry';
import {useSelector} from 'react-redux';
import {selectDeviceState} from '@/store';
import {useFormatSize} from '@/shared/hooks/useFormatSize';
import {useLoading} from '@/app/providers/LoadingProvider';
import {useToast} from '@/app/providers/ToastProvider';
import {toCIName} from '@/shared/utils/friendlyName';
import Clipboard from '@react-native-clipboard/clipboard';
import {fontSize, radius} from '@/shared/theme/tokens';

export function ScannerInitial({appLink, deviceId, finishAuthenticate}: any) {
  const theme = useTheme();
  const {width} = useWindowDimensions();
  const formatSize = useFormatSize();
  const DeviceState = useSelector(selectDeviceState(deviceId));

  const {showToast} = useToast();
  const {setLoading} = useLoading();

  const [showCamera, setShowCamera] = useState(false);

  const {t} = useTranslation(['main']);
  const [acToken, setAcToken] = useState('');
  const [, setOid] = useState('');
  const [imei, setImei] = useState('');
  const [confirmationCode, setConfirmationCode] = useState('');
  const {hasPermission, requestPermission} = useCameraPermission();
  const {euiccAddress, euiccInfo2} = DeviceState;
  const adapter = Adapters[deviceId];
  const [smdp, setSmdp] = useState('');
  // ML Kit is absent on Mac Catalyst builds; hide the gallery entry point there.
  const imageScanningAvailable = isImageScanningAvailable();

  useEffect(() => {
    if (appLink) {
      processLPACode(appLink);
    }
  }, [appLink]);

  const processLPACode = (str: string) => {
    const match = str.match(LPACode);
    if (match) {
      const [, , SMDP, AC_TOKEN, OID, , CONFIRMATION_CODE] = match;
      setSmdp(SMDP);
      setAcToken(AC_TOKEN);
      setOid(OID);
      setConfirmationCode(CONFIRMATION_CODE);
    }
  };

  useEffect(() => {
    if (!hasPermission) {
      void requestPermission();
    }
  }, [hasPermission, requestPermission]);

  // No license required for ZXing

  const codeScanner = useCodeScanner({
    codeTypes: ['qr'],
    onCodeScanned: codes => {
      for (const code of codes) {
        if (code.value) {
          processLPACode(code.value);
          break;
        }
      }
    },
  });

  const cameraDevice = useCameraDevice('back');

  const size = Math.max(0, Math.min(250, width - 50));

  const showProgress = ({message, progress, total}: ProgressUpdate) => {
    setLoading(
      t(`main:progress_${message}`, {
        progress,
        total,
        defaultValue: t('main:profile_loading_validating_profile'),
      }),
    );
  };

  const handleDiscovery = async () => {
    await makeLoading(setLoading, async () => {
      const authenticateResult = await adapter.smdsDiscovery(showProgress);

      setTimeout(() => {
        if (authenticateResult.success) {
          if (authenticateResult.smdp_list.length === 1) {
            setSmdp(authenticateResult.smdp_list[0]);
            showToast(t('main:scanner_found'), 'success');
          } else if (authenticateResult.smdp_list.length === 0) {
            showToast(t('main:scanner_no_servers'), 'success');
          } else {
            setSmdp(authenticateResult.smdp_list[0]);
            showToast(t('main:scanner_multiple'), 'success');
          }
        } else {
          showToast(t('main:scanner_discovery_failed'), 'error');
        }
      }, 100);
    });
  };

  return (
    <Screen title={t('main:profile_title_download_profile')}>
      <YStack gap={20}>
        {/* Device Info Card */}
        <Card
          backgroundColor="$surfaceSpecial"
          borderRadius={radius.lg}
          padding={16}
          borderWidth={0}>
          <YStack gap={8}>
            <TText color="$textDefault" fontSize={fontSize.lg} fontWeight={'600' as any}>
              {t('main:profile_current_euicc', {device: adapter.device.deviceName})}
            </TText>
            <XStack gap={8}>
              <TText color="$color6" fontSize={fontSize.md} flex={1}>
                {t('main:available_space', {
                  size: formatSize(euiccInfo2?.extCardResource?.freeNonVolatileMemory),
                })}
              </TText>
              <TText color="$color6" fontSize={fontSize.md} maxWidth="50%">
                CI:{' '}
                {DeviceState.euiccInfo2?.euiccCiPKIdListForSigning
                  .map((x: any) => toCIName(x))
                  .join(', ')}
              </TText>
            </XStack>
          </YStack>
        </Card>

        {/* QR Scanner */}
        <TView
          borderRadius={radius.lg}
          padding={showCamera ? 0 : 24}
          backgroundColor="$surfaceSpecial"
          overflow="hidden"
          style={{
            justifyContent: 'center',
            alignItems: 'center',
          }}>
          {!showCamera && (
            <YStack gap={24} alignItems="center">
              <XStack gap={20} alignItems="center" flexWrap="wrap" justifyContent="center">
                <YStack gap={6} alignItems="center" justifyContent="center">
                  <TButton
                    w={64}
                    h={64}
                    backgroundColor="$btnBackground"
                    borderRadius={radius.lg}
                    icon={<QrCode size={32} color="#ffffff" />}
                    onPress={() => setShowCamera(true)}
                  />
                  <TText color="$color6" fontSize={fontSize.sm}>
                    {t('main:scanner_camera')}
                  </TText>
                </YStack>
                {imageScanningAvailable && (
                  <YStack gap={6} alignItems="center" justifyContent="center">
                    <TButton
                      w={64}
                      h={64}
                      backgroundColor="$btnBackground"
                      borderRadius={radius.lg}
                      icon={<ImageIcon size={32} color="#ffffff" />}
                      onPress={() => {
                        launchImageLibrary(
                          {
                            mediaType: 'photo',
                          },
                          result => {
                            const asset = result.assets?.[0];
                            if (asset?.uri) {
                              void (async () => {
                                try {
                                  const text = await scanBarcodeFromImage(asset.uri!);
                                  if (text) {
                                    processLPACode(text);
                                  } else {
                                    showToast(t('main:scanner_no_qr'), 'error');
                                  }
                                } catch (e) {
                                  console.error('Failed to decode image', e);
                                  showToast(t('main:scanner_image_error'), 'error');
                                }
                              })();
                            }
                          },
                        );
                      }}
                    />
                    <TText color="$color6" fontSize={fontSize.sm}>
                      {t('main:scanner_gallery')}
                    </TText>
                  </YStack>
                )}
                <YStack gap={6} alignItems="center" justifyContent="center">
                  <TButton
                    w={64}
                    h={64}
                    backgroundColor="$btnBackground"
                    borderRadius={radius.lg}
                    icon={<ClipboardIcon size={32} color="#ffffff" />}
                    onPress={async () => {
                      try {
                        const text = await Clipboard.getString();
                        if (text && text.trim().length > 0) {
                          if (text.includes('$')) {
                            processLPACode(text);
                            showToast(t('main:scanner_pasted'), 'success');
                          } else {
                            showToast(t('main:scanner_invalid'), 'error');
                          }
                        } else {
                          showToast(t('main:scanner_empty'), 'error');
                        }
                      } catch (e) {
                        showToast(t('main:scanner_clipboard_error'), 'error');
                      }
                    }}
                  />
                  <TText color="$color6" fontSize={fontSize.sm}>
                    {t('main:scanner_paste')}
                  </TText>
                </YStack>
                <YStack gap={6} alignItems="center" justifyContent="center">
                  <TButton
                    w={64}
                    h={64}
                    backgroundColor="$btnBackground"
                    borderRadius={radius.lg}
                    icon={<Search size={32} color="#ffffff" />}
                    onPress={handleDiscovery}
                  />
                  <TText color="$color6" fontSize={fontSize.sm}>
                    {t('main:scanner_discover')}
                  </TText>
                </YStack>
              </XStack>
            </YStack>
          )}
          {cameraDevice && hasPermission && showCamera && (
            <Camera
              device={cameraDevice}
              isActive
              codeScanner={codeScanner}
              style={{width: '100%', minHeight: size}}
            />
          )}
        </TView>
        {/* Input Form Card */}
        <Card
          backgroundColor="$surfaceSpecial"
          borderRadius={radius.lg}
          padding={20}
          borderWidth={0}>
          <YStack gap={20}>
            {/* SM-DP+ Address */}
            <YStack gap={8}>
              <View>
                <Input
                  placeholder={t('main:scanner_address')}
                  value={smdp}
                  onChangeText={c => (c.includes('$') ? processLPACode(c) : setSmdp(c.trim()))}
                  backgroundColor="$background"
                  color={theme.textDefault?.val}
                  placeholderTextColor={theme.color6?.val}
                  borderRadius={radius.md}
                />
              </View>
            </YStack>

            {/* Matching ID */}
            <YStack gap={8}>
              <Input
                placeholder={t('main:scanner_matching_id')}
                value={acToken}
                onChangeText={c => (c.includes('$') ? processLPACode(c) : setAcToken(c))}
                borderWidth={1}
                borderColor={theme.outlineNeutral?.val || theme.borderColor?.val}
                backgroundColor="$background"
                color={theme.textDefault?.val}
                placeholderTextColor={theme.color6?.val}
                borderRadius={radius.md}
              />
            </YStack>

            {/* IMEI */}
            <YStack gap={8}>
              <Input
                placeholder={t('main:scanner_imei')}
                value={imei}
                onChangeText={c => setImei(c)}
                borderWidth={1}
                borderColor={theme.outlineNeutral?.val || theme.borderColor?.val}
                backgroundColor="$background"
                color={theme.textDefault?.val}
                placeholderTextColor={theme.color6?.val}
                borderRadius={radius.md}
              />
            </YStack>
          </YStack>
        </Card>

        {/* Download Button */}
        <TButton
          marginTop={8}
          marginBottom={12}
          height={56}
          borderRadius={radius.lg}
          disabled={smdp.length === 0 && !euiccAddress?.defaultDpAddress}
          backgroundColor="$btnBackground"
          opacity={smdp.length === 0 && !euiccAddress?.defaultDpAddress ? 0.5 : 1}
          onPress={() => {
            makeLoading(setLoading, async () => {
              if (smdp.length === 0 && euiccAddress?.defaultDpAddress) {
                setSmdp(euiccAddress?.defaultDpAddress);
              } else if (smdp.length > 0) {
                const authenticateResult = await adapter.authenticateProfile(
                  smdp,
                  acToken,
                  showProgress,
                  imei.length === 15 ? imei : '356303455555555',
                );
                finishAuthenticate({
                  authenticateResult,
                  smdp,
                  confirmationCode,
                });
              }
            });
          }}>
          <XStack alignItems="center" gap={12}>
            <Download size={20} color="$btnForeground" />
            <TText color="$btnForeground" fontSize={fontSize.lg} fontWeight={'600' as any}>
              {t('main:profile_ui_download')}
            </TText>
          </XStack>
        </TButton>
      </YStack>
    </Screen>
  );
}
