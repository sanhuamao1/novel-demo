import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import {
  getFocusedRouteNameFromRoute,
  useRoute,
  type RouteProp,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { AiTabScreen } from '../features/ai/AiTabScreen';
import { AiWireScreen } from '../features/debug/AiWireScreen';
import { ChapterEditorScreen } from '../features/chapters/ChapterEditorScreen';
import { ChapterListScreen } from '../features/chapters/ChapterListScreen';
import { VersionDiffScreen } from '../features/chapters/VersionDiffScreen';
import { VersionListScreen } from '../features/chapters/VersionListScreen';
import { CategoryEditScreen } from '../features/lore/CategoryEditScreen';
import { CategoryListScreen } from '../features/lore/CategoryListScreen';
import { ItemEditScreen } from '../features/lore/ItemEditScreen';
import { ItemPreviewScreen } from '../features/lore/ItemPreviewScreen';
import { OutlineHomeScreen } from '../features/outline/OutlineHomeScreen';
import { AiConfigEditScreen } from '../features/settings/AiConfigEditScreen';
import { AiConfigListScreen } from '../features/settings/AiConfigListScreen';
import { PresetEditScreen } from '../features/settings/PresetEditScreen';
import { PresetCapabilityScreen } from '../features/settings/PresetCapabilityScreen';
import { CapabilityEditScreen } from '../features/settings/CapabilityEditScreen';
import { SettingsHomeScreen } from '../features/settings/SettingsHomeScreen';
import { AboutScreen } from '../features/settings/AboutScreen';
import { TemplateEditScreen } from '../features/templates/TemplateEditScreen';
import { TemplateListScreen } from '../features/templates/TemplateListScreen';
import { useCurrentBook } from '../state/CurrentBookContext';
import { colors } from '../theme/tokens';
import { AiIcon, ChaptersIcon, LoreIcon, OutlineIcon, SettingsIcon } from './TabIcons';
import type {
  ChaptersStackParamList,
  LoreStackParamList,
  OutlineStackParamList,
  RootStackParamList,
  SettingsStackParamList,
  TabParamList,
} from './types';

const Tab = createBottomTabNavigator<TabParamList>();

const ChaptersStack = createNativeStackNavigator<ChaptersStackParamList>();

function ChaptersStackScreen() {
  return (
    <ChaptersStack.Navigator screenOptions={{ headerShown: false }}>
      <ChaptersStack.Screen name="ChapterList" component={ChapterListScreen} />
      <ChaptersStack.Screen name="ChapterEditor" component={ChapterEditorScreen} />
      <ChaptersStack.Screen name="VersionList" component={VersionListScreen} />
      <ChaptersStack.Screen name="VersionDiff" component={VersionDiffScreen} />
      <ChaptersStack.Screen name="ItemPreview" component={ItemPreviewScreen} />
      <ChaptersStack.Screen name="ItemEdit" component={ItemEditScreen} />
    </ChaptersStack.Navigator>
  );
}

const OutlineStack = createNativeStackNavigator<OutlineStackParamList>();

function OutlineStackScreen() {
  return (
    <OutlineStack.Navigator screenOptions={{ headerShown: false }}>
      <OutlineStack.Screen name="OutlineHome" component={OutlineHomeScreen} />
      <OutlineStack.Screen name="ItemPreview" component={ItemPreviewScreen} />
      <OutlineStack.Screen name="ItemEdit" component={ItemEditScreen} />
    </OutlineStack.Navigator>
  );
}

const LoreStack = createNativeStackNavigator<LoreStackParamList>();

function LoreStackScreen() {
  return (
    <LoreStack.Navigator screenOptions={{ headerShown: false }}>
      <LoreStack.Screen name="CategoryList" component={CategoryListScreen} />
      <LoreStack.Screen name="ItemPreview" component={ItemPreviewScreen} />
      <LoreStack.Screen name="ItemEdit" component={ItemEditScreen} />
      <LoreStack.Screen name="CategoryEdit" component={CategoryEditScreen} />
    </LoreStack.Navigator>
  );
}

const SettingsStack = createNativeStackNavigator<SettingsStackParamList>();

function SettingsStackScreen() {
  return (
    <SettingsStack.Navigator screenOptions={{ headerShown: false }}>
      <SettingsStack.Screen name="SettingsHome" component={SettingsHomeScreen} />
      <SettingsStack.Screen name="About" component={AboutScreen} />
      <SettingsStack.Screen name="TemplateList" component={TemplateListScreen} />
      <SettingsStack.Screen name="TemplateEdit" component={TemplateEditScreen} />
      <SettingsStack.Screen name="PresetCapability" component={PresetCapabilityScreen} />
      <SettingsStack.Screen name="PresetEdit" component={PresetEditScreen} />
      <SettingsStack.Screen name="CapabilityEdit" component={CapabilityEditScreen} />
      <SettingsStack.Screen name="AiConfigList" component={AiConfigListScreen} />
      <SettingsStack.Screen name="AiConfigEdit" component={AiConfigEditScreen} />
      <SettingsStack.Screen name="AiWire" component={AiWireScreen} />
    </SettingsStack.Navigator>
  );
}

type TabIconArgs = { focused: boolean; color: string; size: number };

const CHAPTERS_OPTIONS = {
  title: '章节',
  tabBarIcon: ({ color, focused, size }: TabIconArgs) => (
    <ChaptersIcon color={color} focused={focused} size={size} />
  ),
};
const LORE_OPTIONS = {
  title: '设定',
  tabBarIcon: ({ color, focused, size }: TabIconArgs) => (
    <LoreIcon color={color} focused={focused} size={size} />
  ),
};
const OUTLINE_OPTIONS = {
  title: '规划',
  tabBarIcon: ({ color, focused, size }: TabIconArgs) => (
    <OutlineIcon color={color} focused={focused} size={size} />
  ),
};
/**
 * The AI tab shows a single unified conversation view; the 导向 stages live inside
 * it as selectable sessions, so no mode-toggle glyph is needed.
 */
function AiTabBarIcon({ color, focused, size }: TabIconArgs) {
  const glyphSize = Math.round(size * 0.72);
  const activeColor = focused ? colors.accent : color;
  return <AiIcon color={activeColor} size={glyphSize} focused={focused} />;
}

const AI_OPTIONS = {
  title: 'AI',
  tabBarIcon: ({ color, focused, size }: TabIconArgs) => (
    <AiTabBarIcon color={color} focused={focused} size={size} />
  ),
};
const SETTINGS_OPTIONS = {
  title: '设置',
  tabBarIcon: ({ color, focused, size }: TabIconArgs) => (
    <SettingsIcon color={color} focused={focused} size={size} />
  ),
};

/**
 * Only keep the bottom tab bar visible on a tab's top-level screen(s); hide it
 * on deeper pushed screens so they get the full height.
 */
function tabBarVisibility(
  route: RouteProp<Record<string, object | undefined>, string>,
  topLevelScreens: string[],
) {
  const focused = getFocusedRouteNameFromRoute(route) ?? topLevelScreens[0];
  return topLevelScreens.includes(focused)
    ? {}
    : { tabBarStyle: { display: 'none' as const } };
}

export function MainTabs() {
  const { bookId } = useCurrentBook();
  const mainRoute = useRoute<RouteProp<RootStackParamList, 'Main'>>();
  const initialTab = mainRoute.params?.tab;

  return (
    <Tab.Navigator
      key={bookId ?? 'no-book'}
      initialRouteName={initialTab}
      screenOptions={{
        lazy: false,
        freezeOnBlur: false,
        headerShown: false,
        tabBarHideOnKeyboard: true,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
      }}>
      <Tab.Screen
        name="Chapters"
        component={ChaptersStackScreen}
        options={({ route }) => ({
          ...CHAPTERS_OPTIONS,
          ...tabBarVisibility(route, ['ChapterList', 'ItemPreview']),
        })}
      />
      <Tab.Screen
        name="Outline"
        component={OutlineStackScreen}
        options={({ route }) => ({
          ...OUTLINE_OPTIONS,
          ...tabBarVisibility(route, ['OutlineHome', 'ItemPreview']),
        })}
      />
      <Tab.Screen
        name="Lore"
        component={LoreStackScreen}
        options={({ route }) => ({
          ...LORE_OPTIONS,
          ...tabBarVisibility(route, ['CategoryList', 'ItemPreview']),
        })}
      />
      <Tab.Screen
        name="Ai"
        component={AiTabScreen}
        options={{ ...AI_OPTIONS, tabBarHideOnKeyboard: false }}
      />
      <Tab.Screen
        name="Settings"
        component={SettingsStackScreen}
        options={({ route }) => ({
          ...SETTINGS_OPTIONS,
          ...tabBarVisibility(route, ['SettingsHome']),
        })}
      />
    </Tab.Navigator>
  );
}
