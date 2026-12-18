import {useTranslation} from 'react-i18next';
import {createStackNavigator, TransitionPresets} from '@react-navigation/stack';
import {
  NavigationContainer,
  NavigationContainerRef,
  DefaultTheme,
  DarkTheme,
  Theme as NavTheme,
} from '@react-navigation/native';
import {SafeAreaProvider} from 'react-native-safe-area-context';
import type {RootStackParamList} from '@/app/navigation/types';
import React from 'react';
import EuiccInfo from '@/features/euicc/EuiccInfoScreen';
import Main from '@/features/main/MainScreen';
import Scanner from '@/features/download/DownloadScreen';
import Profile from '@/features/profile/ProfileScreen';
import Settings from '@/features/settings/SettingsScreen';
import Index from '@/features/stats/StatsScreen';
import Notifications from '@/features/notifications/NotificationsScreen';
import {useTheme} from 'tamagui';
import {ToastProvider} from '@/app/providers/ToastProvider';
import {LoadingProvider} from '@/app/providers/LoadingProvider';

/**
 * react-native-screens' native component views do not resolve on Mac
 * Catalyst: RN falls back to a plain RCTView and then crashes applying
 * RNSScreen props to it ("-[RCTView setSheetLargestUndimmedDetent:]:
 * unrecognized selector"). The JS stack and drawer work without native
 * screens — they just lose the native-screen optimisation — so turn them
 * off there. iOS, Android and tvOS keep native screens.
 */
const Stack = createStackNavigator<RootStackParamList>();

function StackNavigator() {
  const theme = useTheme();
  return (
    <Stack.Navigator
      screenOptions={{
        headerShown: false,
        cardStyle: {
          backgroundColor: theme.background?.val,
        },
      }}>
      <Stack.Screen name="Main" component={Main} />
      <Stack.Screen
        name="Scanner"
        component={Scanner}
        options={TransitionPresets.SlideFromRightIOS}
      />
      <Stack.Screen
        name="Profile"
        component={Profile}
        options={TransitionPresets.SlideFromRightIOS}
      />
      <Stack.Screen name="Stats" component={Index} options={TransitionPresets.SlideFromRightIOS} />
      <Stack.Screen
        name="EuiccInfo"
        component={EuiccInfo}
        options={TransitionPresets.SlideFromRightIOS}
      />
      <Stack.Screen
        name="Notifications"
        component={Notifications}
        options={TransitionPresets.SlideFromRightIOS}
      />
      <Stack.Screen
        name="Settings"
        component={Settings}
        options={TransitionPresets.SlideFromRightIOS}
      />
    </Stack.Navigator>
  );
}
function ApplicationNavigator() {
  const {i18n} = useTranslation();
  const tamaguiTheme = useTheme();
  const navigationRef = React.createRef<NavigationContainerRef<RootStackParamList>>();

  const navTheme: NavTheme = {
    ...(tamaguiTheme.color?.val ? DarkTheme : DefaultTheme),
    colors: {
      ...(tamaguiTheme.color?.val ? DarkTheme : DefaultTheme).colors,
      background: tamaguiTheme.background?.val,
      card: tamaguiTheme.background?.val,
      border:
        tamaguiTheme.borderColor?.val ||
        (tamaguiTheme.color?.val ? DarkTheme : DefaultTheme).colors.border,
      text:
        tamaguiTheme.textDefault?.val ||
        (tamaguiTheme.color?.val ? DarkTheme : DefaultTheme).colors.text,
      primary:
        tamaguiTheme.primaryColor?.val ||
        (tamaguiTheme.color?.val ? DarkTheme : DefaultTheme).colors.primary,
    },
  };

  return (
    <SafeAreaProvider style={{backgroundColor: tamaguiTheme.background?.val}}>
      <NavigationContainer direction={i18n.dir()} theme={navTheme} ref={navigationRef}>
        <ToastProvider>
          <LoadingProvider>
            <StackNavigator />
          </LoadingProvider>
        </ToastProvider>
      </NavigationContainer>
    </SafeAreaProvider>
  );
}

export default ApplicationNavigator;
