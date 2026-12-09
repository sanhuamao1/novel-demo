import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigation, type NavigationAction } from '@react-navigation/native';

type Options = {
  /** True when there are unsaved edits; checked when the screen is left. */
  isDirty: () => boolean;
  /** Persists edits when the writer chooses "保存并返回". */
  save: () => Promise<void>;
  onSaveError?: (error: unknown) => void;
};

/**
 * Intercepts navigation away from an editor. When dirty, the leave is held and
 * `pendingLeave` becomes true so the caller can show a save/discard dialog.
 */
export function useUnsavedChangesGuard({ isDirty, save, onSaveError }: Options) {
  const navigation = useNavigation();
  const [pendingAction, setPendingAction] = useState<NavigationAction | null>(null);
  const allowLeaveRef = useRef(false);
  const isDirtyRef = useRef(isDirty);
  const saveRef = useRef(save);
  const errorRef = useRef(onSaveError);
  isDirtyRef.current = isDirty;
  saveRef.current = save;
  errorRef.current = onSaveError;

  useEffect(() => {
    const sub = navigation.addListener('beforeRemove', event => {
      if (allowLeaveRef.current || !isDirtyRef.current()) {
        return;
      }
      event.preventDefault();
      setPendingAction(event.data.action);
    });
    return sub;
  }, [navigation]);

  const leave = useCallback(
    async (saveFirst: boolean) => {
      const action = pendingAction;
      setPendingAction(null);
      if (!action) {
        return;
      }
      if (saveFirst) {
        try {
          await saveRef.current();
        } catch (error) {
          errorRef.current?.(error);
          return;
        }
      }
      allowLeaveRef.current = true;
      navigation.dispatch(action);
    },
    [pendingAction, navigation],
  );

  /** Skip the guard on a programmatic exit after an explicit save. */
  const allowLeave = useCallback(() => {
    allowLeaveRef.current = true;
  }, []);

  const cancelLeave = useCallback(() => {
    setPendingAction(null);
  }, []);

  return { pendingLeave: pendingAction !== null, leave, allowLeave, cancelLeave };
}
