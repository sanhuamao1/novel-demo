import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { BookFormScreen } from '../features/shelf/BookFormScreen';
import { ShelfScreen } from '../features/shelf/ShelfScreen';
import { useCurrentBook } from '../state/CurrentBookContext';
import { colors } from '../theme/tokens';
import { MainTabs } from './MainTabs';
import type { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();

export function RootNavigator() {
  const { bookId, ready } = useCurrentBook();

  // Wait until the persisted `currentBookId` is resolved so `initialRouteName`
  // is decided once, instead of landing on Shelf then jumping to Main.
  if (!ready) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  return (
    <Stack.Navigator
      initialRouteName={bookId ? 'Main' : 'Shelf'}
      screenOptions={{ headerShown: false }}>
      <Stack.Screen name="Shelf" component={ShelfScreen} />
      <Stack.Screen name="Main" component={MainTabs} />
      <Stack.Screen name="BookForm" component={BookFormScreen} />
    </Stack.Navigator>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
