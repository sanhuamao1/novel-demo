import { DeviceEventEmitter, NativeModules, Platform } from 'react-native';

export type SelectionAction = {
  id: string;
  label: string;
};

export type SelectionEvent = {
  actionId: string;
  text: string;
  start: number;
  end: number;
};

const { SelectionAction } = NativeModules;

/**
 * Install custom items into Android's native text selection menu (PoC ①).
 * Returns false when the native module is unavailable (non-Android / not
 * linked), so callers can fall back to a floating toolbar.
 */
export function installSelectionActions(actions: SelectionAction[]): boolean {
  if (Platform.OS !== 'android' || !SelectionAction?.install) {
    return false;
  }
  try {
    SelectionAction.install(JSON.stringify(actions));
    return true;
  } catch (e) {
    console.log('[Moxia] installSelectionActions failed', e);
    return false;
  }
}

export function addSelectionListener(handler: (event: SelectionEvent) => void): () => void {
  const subscription = DeviceEventEmitter.addListener('MoxiaSelection', handler);
  return () => subscription.remove();
}
