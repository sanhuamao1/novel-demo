import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { BookFormScreen } from '../features/shelf/BookFormScreen';
import { ShelfScreen } from '../features/shelf/ShelfScreen';
import { MainTabs } from './MainTabs';
import type { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();

export function RootNavigator() {
  return (
    <Stack.Navigator initialRouteName="Shelf" screenOptions={{ headerShown: false }}>
      <Stack.Screen name="Shelf" component={ShelfScreen} />
      <Stack.Screen name="Main" component={MainTabs} />
      <Stack.Screen name="BookForm" component={BookFormScreen} />
    </Stack.Navigator>
  );
}
