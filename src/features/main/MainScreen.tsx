import React, {useCallback, useState} from 'react';
import {useDispatch} from 'react-redux';
import {XStack, YStack} from 'tamagui';

import SafeScreen from '@/shared/ui/SafeScreen';
import SIMSelector from '@/features/main/SIMSelector';
import type {RootScreenProps} from '@/app/navigation/types';
import {setupDevices} from '@/lpa/deviceManager';
import AppHeader from '@/features/main/components/AppHeader';
import ActionButtons from '@/features/main/components/ActionButtons';

function Main({navigation}: RootScreenProps<'Main'>) {
  const dispatch = useDispatch();

  const [refreshing, setRefreshing] = useState(false);
  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await setupDevices(dispatch);
    } catch (e) {
      // Keep the current reader list if discovery fails.
    } finally {
      setRefreshing(false);
    }
  }, [dispatch]);

  return (
    <SafeScreen>
      <YStack flex={1} minHeight={0}>
        <XStack
          alignItems="center"
          justifyContent="space-between"
          gap={8}
          paddingHorizontal={16}
          paddingVertical={10}>
          <AppHeader />
          <ActionButtons
            navigation={navigation}
            refreshing={refreshing}
            onRefresh={handleRefresh}
          />
        </XStack>

        <SIMSelector />
      </YStack>
    </SafeScreen>
  );
}

export default Main;
