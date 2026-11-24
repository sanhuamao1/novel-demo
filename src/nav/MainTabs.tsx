import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { ComponentType } from 'react';
import { AiHomeScreen } from '../features/ai/AiHomeScreen';
import { ChaptersHomeScreen } from '../features/chapters/ChaptersHomeScreen';
import { PocScreen } from '../features/dev/PocScreen';
import { LoreHomeScreen } from '../features/lore/LoreHomeScreen';
import { OutlineHomeScreen } from '../features/outline/OutlineHomeScreen';
import { SettingsHomeScreen } from '../features/settings/SettingsHomeScreen';
import { colors } from '../theme/tokens';
import type { SettingsStackParamList, TabParamList } from './types';

const Tab = createBottomTabNavigator<TabParamList>();

function makeTabStack(Screen: ComponentType) {
  const Stack = createNativeStackNavigator();
  return function TabStackScreen() {
    return (
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="Home" component={Screen} />
      </Stack.Navigator>
    );
  };
}

const ChaptersStackScreen = makeTabStack(ChaptersHomeScreen);
const LoreStackScreen = makeTabStack(LoreHomeScreen);
const OutlineStackScreen = makeTabStack(OutlineHomeScreen);
const AiStackScreen = makeTabStack(AiHomeScreen);

const SettingsStack = createNativeStackNavigator<SettingsStackParamList>();

function SettingsStackScreen() {
  return (
    <SettingsStack.Navigator screenOptions={{ headerShown: false }}>
      <SettingsStack.Screen name="SettingsHome" component={SettingsHomeScreen} />
      <SettingsStack.Screen
        name="Poc"
        component={PocScreen}
        options={{
          headerShown: true,
          title: 'PoC 实验台',
          headerStyle: { backgroundColor: colors.surface },
          headerTintColor: colors.text,
        }}
      />
    </SettingsStack.Navigator>
  );
}

export function MainTabs() {
  return (
    <Tab.Navigator
      screenOptions={{
        lazy: false,
        freezeOnBlur: false,
        headerShown: false,
        tabBarHideOnKeyboard: true,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textMuted,
      }}>
      <Tab.Screen name="Chapters" component={ChaptersStackScreen} options={{ title: '章节' }} />
      <Tab.Screen name="Lore" component={LoreStackScreen} options={{ title: '设定' }} />
      <Tab.Screen name="Outline" component={OutlineStackScreen} options={{ title: '大纲' }} />
      <Tab.Screen name="Ai" component={AiStackScreen} options={{ title: 'AI' }} />
      <Tab.Screen name="Settings" component={SettingsStackScreen} options={{ title: '设置' }} />
    </Tab.Navigator>
  );
}
