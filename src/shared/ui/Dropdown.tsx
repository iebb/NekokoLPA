import {useTranslation} from 'react-i18next';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {Check} from '@tamagui/lucide-icons';
import {Text as TText, useTheme, XStack, YStack} from 'tamagui';

import {fontSize, iconSize, radius} from '@/shared/theme/tokens';

export interface DropdownOption {
  value: string;
  label: string;
}

interface Anchor {
  x: number;
  y: number;
  width: number;
  height: number;
}

const MENU_MAX_HEIGHT = 380;
const EDGE_MARGIN = 12;
const MENU_WIDTH = 260;

/**
 * A menu anchored to its trigger, in the platform idiom.
 *
 * Replaces a bottom sheet for choosing one value. A sheet is a destination —
 * it covers the screen, animates in from the bottom, and asks the user to come
 * back — which is a lot of ceremony for picking a unit. Anchoring the list to
 * the row keeps the setting it belongs to on screen and lets a choice be made
 * without leaving the page.
 *
 * The menu is anchored to the trigger's trailing edge, not its leading one: a
 * settings row spans the full width, so aligning to its left put the menu at
 * the far side of the screen from the control that opened it. Platform menus
 * hang from the control you tapped, which here is the value and chevron.
 *
 * It flips above the anchor when there is not enough room below, so a row near
 * the bottom of a long list does not open off-screen.
 */
export default function Dropdown({
  options,
  value,
  onChange,
  children,
}: {
  options: DropdownOption[];
  value: string;
  onChange: (value: string) => void;
  /** The row that opens the menu. Rendered in place and used as the anchor. */
  children: React.ReactNode;
}) {
  const {i18n} = useTranslation();
  const theme = useTheme();
  const triggerRef = useRef<React.ComponentRef<typeof View>>(null);
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();

  // Window changes invalidate coordinates measured before a fold or rotation.
  useEffect(() => {
    setAnchor(null);
  }, [window.width, window.height, insets.top, insets.bottom, insets.left, insets.right]);

  const open = useCallback(() => {
    triggerRef.current?.measureInWindow((x, y, width, height) => {
      setAnchor({x, y, width, height});
    });
  }, []);

  const menuWidth = Math.max(
    0,
    Math.min(MENU_WIDTH, window.width - insets.left - insets.right - EDGE_MARGIN * 2),
  );
  const spaceBelow = anchor ? window.height - insets.bottom - (anchor.y + anchor.height) : 0;
  const spaceAbove = anchor ? anchor.y - insets.top : 0;
  const flipAbove = spaceBelow < 160 && spaceAbove > spaceBelow;
  const maxHeight = Math.max(
    0,
    Math.min(
      MENU_MAX_HEIGHT,
      anchor ? (flipAbove ? spaceAbove : spaceBelow) - EDGE_MARGIN - 4 : MENU_MAX_HEIGHT,
    ),
  );

  return (
    <>
      <View ref={triggerRef} collapsable={false}>
        <TouchableOpacity activeOpacity={0.6} onPress={open}>
          {children}
        </TouchableOpacity>
      </View>

      <Modal
        visible={anchor !== null}
        transparent
        supportedOrientations={[
          'portrait',
          'portrait-upside-down',
          'landscape-left',
          'landscape-right',
        ]}
        animationType="fade"
        onRequestClose={() => setAnchor(null)}>
        {/* The backdrop is the dismiss target, so a tap anywhere outside
            closes the menu the way a platform menu does. */}
        <Pressable
          style={{flex: 1, backgroundColor: 'rgba(0,0,0,0.18)'}}
          onPress={() => setAnchor(null)}>
          {anchor && (
            <YStack
              position="absolute"
              left={Math.max(
                insets.left + EDGE_MARGIN,
                Math.min(
                  i18n.dir() === 'rtl' ? anchor.x : anchor.x + anchor.width - menuWidth,
                  window.width - insets.right - menuWidth - EDGE_MARGIN,
                ),
              )}
              top={flipAbove ? undefined : anchor.y + anchor.height + 4}
              bottom={flipAbove ? window.height - anchor.y + 4 : undefined}
              width={menuWidth}
              maxHeight={maxHeight}
              backgroundColor="$surfaceSpecial"
              borderRadius={radius.lg}
              borderWidth={1}
              borderColor="$borderColor"
              overflow="hidden"
              style={{
                direction: i18n.dir(),
                shadowColor: '#000',
                shadowOpacity: 0.34,
                shadowRadius: 28,
                shadowOffset: {width: 0, height: 12},
                elevation: 16,
              }}>
              <ScrollView bounces={false}>
                {options.map((option, index) => {
                  const selected = option.value === value;
                  return (
                    <TouchableOpacity
                      key={option.value}
                      activeOpacity={0.6}
                      onPress={() => {
                        onChange(option.value);
                        setAnchor(null);
                      }}>
                      <XStack
                        alignItems="center"
                        gap={10}
                        paddingHorizontal={16}
                        paddingVertical={12}
                        borderTopWidth={index === 0 ? 0 : 1}
                        borderTopColor="$borderColor">
                        <TText flex={1} color="$textDefault" fontSize={fontSize.lg}>
                          {option.label}
                        </TText>
                        {selected && (
                          <Check size={iconSize.sm} color={theme.primaryColor?.val as string} />
                        )}
                      </XStack>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </YStack>
          )}
        </Pressable>
      </Modal>
    </>
  );
}
