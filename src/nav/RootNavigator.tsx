import { ConnectionReviewScreen } from '../features/ai/ConnectionReviewScreen';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { AiConfigEditScreen } from '../features/settings/AiConfigEditScreen';
import { AiConfigListScreen } from '../features/settings/AiConfigListScreen';
import { PresetEditScreen } from '../features/settings/PresetEditScreen';
import { PresetCapabilityScreen } from '../features/settings/PresetCapabilityScreen';
import { CapabilityEditScreen } from '../features/settings/CapabilityEditScreen';
import { BookFormScreen } from '../features/shelf/BookFormScreen';
import { BookIdeaScreen } from '../features/shelf/BookIdeaScreen';
import { CardDraftDetailScreen } from '../features/ai/CardDraftDetailScreen';
import { ShelfScreen } from '../features/shelf/ShelfScreen';
import { TemplateEditScreen } from '../features/templates/TemplateEditScreen';
import { TemplateListScreen } from '../features/templates/TemplateListScreen';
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
      <Stack.Screen name="BookIdea" component={BookIdeaScreen} />
      <Stack.Screen name="ConnectionReview" component={ConnectionReviewScreen} />
      <Stack.Screen name="CardDraftDetail" component={CardDraftDetailScreen} />
      <Stack.Screen name="AiConfigList" component={AiConfigListScreen} />
      <Stack.Screen name="AiConfigEdit" component={AiConfigEditScreen} />
      <Stack.Screen name="PresetCapability" component={PresetCapabilityScreen} />
      <Stack.Screen name="PresetEdit" component={PresetEditScreen} />
      <Stack.Screen name="CapabilityEdit" component={CapabilityEditScreen} />
      <Stack.Screen name="TemplateList" component={TemplateListScreen} />
      <Stack.Screen name="TemplateEdit" component={TemplateEditScreen} />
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
