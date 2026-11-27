/**
 * 墨匣 Moxia
 *
 * @format
 */

import { DarkTheme, NavigationContainer, type Theme } from '@react-navigation/native';
import { StatusBar, StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { BootGate } from './src/components/BootGate';
import { ToastProvider } from './src/components/Toast';
import { RootNavigator } from './src/nav/RootNavigator';
import { CurrentBookProvider } from './src/state/CurrentBookContext';
import { colors } from './src/theme/tokens';

const navigationTheme: Theme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: colors.accent,
    background: colors.bg,
    card: colors.surface,
    text: colors.text,
    border: colors.border,
  },
};

function App() {
  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <StatusBar barStyle="light-content" />
        <BootGate>
          <CurrentBookProvider>
            <ToastProvider>
              <NavigationContainer theme={navigationTheme}>
                <RootNavigator />
              </NavigationContainer>
            </ToastProvider>
          </CurrentBookProvider>
        </BootGate>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg,
  },
});

export default App;
