import { useCallback, useEffect, useRef, useState } from 'react';
import type { TextInputInstance, TextInputSelectionChangeEvent } from 'react-native';
import { insertAnyRef, type RefKind, type Sel } from '../lib/refs';
import {
  applyListContinuation,
  toggleHeading,
  toggleOrdered,
  toggleUnordered,
  type Result,
} from '../lib/mdInsert';

type Options = {
  initialContent?: string;
  /** Called after any edit or toolbar transformation (e.g. to schedule autosave). */
  onChange?: () => void;
};

/**
 * Shared Markdown source-editing pipeline: list continuation on Enter, toolbar
 * transforms, ref insertion, and post-transformation caret restoration.
 */
export function useMarkdownEditor({ initialContent = '', onChange }: Options = {}) {
  const [content, setContentState] = useState(initialContent);
  const contentRef = useRef(initialContent);
  const selectionRef = useRef<Sel>({ start: 0, end: 0 });
  const pendingCursorRef = useRef<Sel | null>(null);
  const inputRef = useRef<TextInputInstance | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const notify = useCallback(() => {
    onChangeRef.current?.();
  }, []);

  const setContent = useCallback((value: string, selection?: Sel) => {
    contentRef.current = value;
    if (selection) {
      selectionRef.current = selection;
    }
    setContentState(value);
  }, []);

  const applyResult = useCallback(
    (result: Result) => {
      contentRef.current = result.text;
      selectionRef.current = result.selection;
      pendingCursorRef.current = result.selection;
      setContentState(result.text);
      notify();
    },
    [notify],
  );

  const handleChangeText = useCallback(
    (value: string) => {
      const continued = applyListContinuation(contentRef.current, value);
      const next = continued ? continued.text : value;
      contentRef.current = next;
      if (continued) {
        pendingCursorRef.current = continued.selection;
      }
      setContentState(next);
      notify();
    },
    [notify],
  );

  const handleSelectionChange = useCallback((event: TextInputSelectionChangeEvent) => {
    selectionRef.current = event.nativeEvent.selection;
  }, []);

  useEffect(() => {
    const pending = pendingCursorRef.current;
    if (!pending) {
      return;
    }
    pendingCursorRef.current = null;
    const raf = requestAnimationFrame(() => {
      inputRef.current?.setSelection(pending.start, pending.end);
    });
    return () => cancelAnimationFrame(raf);
  }, [content]);

  const heading = useCallback(
    (level: 2 | 3) => applyResult(toggleHeading(contentRef.current, selectionRef.current, level)),
    [applyResult],
  );

  const unordered = useCallback(
    () => applyResult(toggleUnordered(contentRef.current, selectionRef.current)),
    [applyResult],
  );

  const ordered = useCallback(
    () => applyResult(toggleOrdered(contentRef.current, selectionRef.current)),
    [applyResult],
  );

  const insertRefAt = useCallback(
    (selection: Sel, id: string, name: string, kind: RefKind = 'card') =>
      applyResult(insertAnyRef(contentRef.current, selection, kind, id, name)),
    [applyResult],
  );

  return {
    content,
    contentRef,
    selectionRef,
    inputRef,
    setContent,
    handleChangeText,
    handleSelectionChange,
    heading,
    unordered,
    ordered,
    insertRefAt,
  };
}
