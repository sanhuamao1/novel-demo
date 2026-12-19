import {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
} from 'react';
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { BottomSheet } from '../../components/BottomSheet';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { PinIcon } from '../../components/PinIcon';
import { Popover, type PopoverItem } from '../../components/Popover';
import { PromptDialog } from '../../components/PromptDialog';
import { SearchInput } from '../../components/SearchInput';
import { CloseIcon } from '../../components/SearchIcon';
import { getDb } from '../../db/db';
import {
  deleteSession,
  listSessions,
  setPinned,
  setTitle,
} from '../../db/repos/aiSessions';
import type { AiSessionRow } from '../../db/types';
import { getCapability } from '../../lib/capabilities';
import { relativeTime } from '../../lib/time';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

type Props = {
  visible: boolean;
  /** `null` = global scope (book-idea history). */
  bookId: string | null;
  scope?: 'book' | 'global';
  /** Only list sessions bound to this capability (导向 stage mode). */
  capabilityKey?: string;
  /** Hide sessions bound to these capabilities (e.g. 导向 stages in 常规). */
  excludeCapabilityKeys?: string[];
  /** Include 导向 stage sessions in the list (global 起书 history). */
  includeStageSessions?: boolean;
  /** preset id → name (for custom preset labels). */
  presetNames?: Map<string, string>;
  activeSessionId: string | null;
  onSelect: (session: AiSessionRow) => void;
  onChanged: () => void;
  onActiveDeleted: () => void;
  onClose: () => void;
};

type Anchor = { x: number; y: number; w: number; h: number };

function sessionPrefix(
  session: AiSessionRow,
  presetNames: Map<string, string> | undefined,
  scope: 'book' | 'global',
): string {
  if (session.preset_id) {
    const presetName = presetNames?.get(session.preset_id);
    if (presetName) {
      return presetName;
    }
  }
  if (session.capability_key === 'chat') {
    return scope === 'global' ? '导向' : '对话';
  }
  return getCapability(session.capability_key)?.name ?? (scope === 'global' ? '导向' : '对话');
}

const keyExtractor = (item: AiSessionRow) => item.id;

type SessionRowProps = {
  session: AiSessionRow;
  prefix: string;
  active: boolean;
  onSelect: (session: AiSessionRow) => void;
  onOpenMenu: (session: AiSessionRow) => void;
  onRegisterRef: (id: string, node: ComponentRef<typeof Pressable> | null) => void;
};

const SessionRowView = memo(function SessionRow({
  session,
  prefix,
  active,
  onSelect,
  onOpenMenu,
  onRegisterRef,
}: SessionRowProps) {
  const handlePress = useCallback(() => onSelect(session), [onSelect, session]);
  const handleMenu = useCallback(() => onOpenMenu(session), [onOpenMenu, session]);
  const setRef = useCallback(
    (node: ComponentRef<typeof Pressable> | null) => {
      onRegisterRef(session.id, node);
    },
    [onRegisterRef, session.id],
  );
  return (
    <Pressable
      onPress={handlePress}
      style={({ pressed }) => [
        styles.row,
        active && styles.rowActive,
        pressed && styles.rowPressed,
      ]}>
      <View style={styles.rowMain}>
        <View style={styles.rowTitleLine}>
          {session.unread === 1 ? <View style={styles.unreadDot} /> : null}
          {session.pinned === 1 ? <PinIcon color={colors.accent} size={13} /> : null}
          <Text style={styles.rowTitle} numberOfLines={1}>
            {prefix} · {session.title}
          </Text>
        </View>
        <Text style={styles.rowTime}>
          {relativeTime(session.last_message_at ?? session.created_at)}
        </Text>
      </View>
      <Pressable ref={setRef} onPress={handleMenu} hitSlop={8} style={styles.moreButton}>
        <Text style={styles.moreText}>⋯</Text>
      </Pressable>
    </Pressable>
  );
});

export const SessionSwitcherSheet = memo(function SessionSwitcherSheetView({
  visible,
  bookId,
  scope = 'book',
  capabilityKey,
  excludeCapabilityKeys,
  includeStageSessions,
  presetNames,
  activeSessionId,
  onSelect,
  onChanged,
  onActiveDeleted,
  onClose,
}: Props) {
  const { width, height } = useWindowDimensions();
  const [sessions, setSessions] = useState<AiSessionRow[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [renaming, setRenaming] = useState<AiSessionRow | null>(null);
  const [deleting, setDeleting] = useState<AiSessionRow | null>(null);
  const [menuSession, setMenuSession] = useState<AiSessionRow | null>(null);
  const [menuAnchor, setMenuAnchor] = useState<Anchor | null>(null);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const moreRefs = useRef(new Map<string, ComponentRef<typeof Pressable> | null>());

  useEffect(() => {
    if (!visible) {
      return;
    }
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, event => {
      setKeyboardHeight(event.endCoordinates.height);
    });
    const hideSub = Keyboard.addListener(hideEvent, () => setKeyboardHeight(0));
    return () => {
      showSub.remove();
      hideSub.remove();
      setKeyboardHeight(0);
    };
  }, [visible]);

  const excludeKey = excludeCapabilityKeys?.join('\u0001') ?? '';

  const load = useCallback(async () => {
    if (scope === 'book' && !bookId) {
      setSessions([]);
      return;
    }
    const db = await getDb();
    const all = await listSessions(db, bookId, { includeStageSessions });
    let next = capabilityKey ? all.filter(s => s.capability_key === capabilityKey) : all;
    if (excludeKey) {
      const excluded = new Set(excludeKey.split('\u0001'));
      next = next.filter(s => !excluded.has(s.capability_key));
    }
    setSessions(next);
  }, [bookId, scope, capabilityKey, excludeKey, includeStageSessions]);

  useEffect(() => {
    if (!visible) {
      return;
    }
    setQuery('');
    setLoading(true);
    load()
      .catch(error => console.log('[Moxia] load sessions failed', error))
      .finally(() => setLoading(false));
  }, [visible, load]);

  const deferredQuery = useDeferredValue(query);
  const filtered = useMemo(() => {
    const term = deferredQuery.trim().toLowerCase();
    if (!term) {
      return sessions;
    }
    return sessions.filter(session => {
      const prefix = sessionPrefix(session, presetNames, scope);
      return (
        session.title.toLowerCase().includes(term) ||
        prefix.toLowerCase().includes(term)
      );
    });
  }, [sessions, deferredQuery, presetNames, scope]);

  const openMenu = useCallback((session: AiSessionRow) => {
    const node = moreRefs.current.get(session.id);
    setMenuSession(session);
    node?.measureInWindow((x, y, w, h) => setMenuAnchor({ x, y, w, h }));
  }, []);

  const registerMoreRef = useCallback(
    (id: string, node: ComponentRef<typeof Pressable> | null) => {
      if (node) {
        moreRefs.current.set(id, node);
      } else {
        moreRefs.current.delete(id);
      }
    },
    [],
  );

  const handlePin = useCallback(async () => {
    const target = menuSession;
    setMenuSession(null);
    if (!target) {
      return;
    }
    const db = await getDb();
    await setPinned(db, target.id, target.pinned === 1 ? 0 : 1);
    await load();
    onChanged();
  }, [menuSession, load, onChanged]);

  const handleRename = useCallback(
    async (title: string) => {
      if (!renaming) {
        return;
      }
      const db = await getDb();
      await setTitle(db, renaming.id, title);
      setRenaming(null);
      await load();
      onChanged();
    },
    [renaming, load, onChanged],
  );

  const handleDelete = useCallback(async () => {
    if (!deleting) {
      return;
    }
    const db = await getDb();
    const wasActive = deleting.id === activeSessionId;
    await deleteSession(db, deleting.id);
    setDeleting(null);
    await load();
    if (wasActive) {
      onActiveDeleted();
      onClose();
      return;
    }
    onChanged();
  }, [deleting, activeSessionId, load, onChanged, onActiveDeleted, onClose]);

  const menuItems: PopoverItem[] = menuSession
    ? [
        {
          key: 'pin',
          label: menuSession.pinned === 1 ? '取消置顶' : '置顶',
          onPress: () => {
            handlePin().catch(error => console.log('[Moxia] pin session failed', error));
          },
        },
        {
          key: 'rename',
          label: '重命名',
          onPress: () => setRenaming(menuSession),
        },
        {
          key: 'delete',
          label: '删除',
          color: colors.danger,
          onPress: () => setDeleting(menuSession),
        },
      ]
    : [];

  const renderItem = useCallback(
    ({ item }: { item: AiSessionRow }) => (
      <SessionRowView
        session={item}
        prefix={sessionPrefix(item, presetNames, scope)}
        active={item.id === activeSessionId}
        onSelect={onSelect}
        onOpenMenu={openMenu}
        onRegisterRef={registerMoreRef}
      />
    ),
    [presetNames, scope, activeSessionId, onSelect, openMenu, registerMoreRef],
  );

  const closeMenu = useCallback(() => {
    setMenuAnchor(null);
    setMenuSession(null);
  }, []);

  const cancelRename = useCallback(() => setRenaming(null), []);
  const cancelDelete = useCallback(() => setDeleting(null), []);

  return (
    <>
      <BottomSheet
        visible={visible}
        onClose={onClose}
        handle
        bottomOffset={keyboardHeight}
        style={styles.sheet}>
        <View style={styles.headerRow}>
              <Text style={styles.sheetTitle}>{scope === 'global' ? '导向历史' : '会话'}</Text>
              <SearchInput
                value={query}
                onChangeText={setQuery}
                placeholder={scope === 'global' ? '搜索记录' : '搜索会话'}
                autoCorrect={false}
                style={styles.search}
              />
              <Pressable onPress={onClose} hitSlop={10} style={styles.closeButton}>
                <CloseIcon color={colors.textMuted} size={20} />
              </Pressable>
            </View>
            {loading ? (
              <View style={styles.loading}>
                <ActivityIndicator color={colors.accent} />
              </View>
            ) : filtered.length === 0 ? (
              <Text style={styles.empty}>
                {scope === 'global' ? '还没有导向记录' : '还没有已发消息的会话'}
              </Text>
            ) : (
              <FlatList
                data={filtered}
                keyExtractor={keyExtractor}
                renderItem={renderItem}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.list}
              />
            )}
      </BottomSheet>

      <Popover
        visible={menuAnchor !== null && menuSession !== null}
        items={menuItems}
        onClose={closeMenu}
        bottom={menuAnchor ? height - menuAnchor.y + 4 : 0}
        width={110}
        right={
          menuAnchor
            ? Math.max(spacing.lg, width - (menuAnchor.x + menuAnchor.w))
            : spacing.lg
        }
      />

      <PromptDialog
        visible={renaming !== null}
        title="重命名会话"
        initialValue={renaming?.title ?? ''}
        placeholder="会话标题"
        onConfirm={handleRename}
        onCancel={cancelRename}
      />

      <ConfirmDialog
        visible={deleting !== null}
        title={`删除「${deleting?.title ?? ''}」？`}
        message="会话及其全部消息将被永久删除。"
        confirmLabel="删除"
        destructive
        onConfirm={handleDelete}
        onCancel={cancelDelete}
      />
    </>
  );
});

const styles = StyleSheet.create({
  sheet: {
    maxHeight: '78%',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
  },
  sheetTitle: {
    color: colors.text,
    fontSize: fontSize.lg,
    fontWeight: '800',
  },
  closeButton: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  search: {
    flex: 1,
  },
  loading: {
    paddingVertical: spacing.xl,
    alignItems: 'center',
  },
  empty: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    textAlign: 'center',
    paddingVertical: spacing.xl,
  },
  list: {
    paddingBottom: spacing.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  rowActive: {
    backgroundColor: 'rgba(56,189,248,0.12)',
  },
  rowPressed: {
    opacity: 0.85,
  },
  rowMain: {
    flex: 1,
  },
  rowTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  unreadDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: colors.danger,
  },
  rowTitle: {
    flexShrink: 1,
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: '700',
  },
  rowTime: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    marginTop: 4,
  },
  moreButton: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    marginLeft: spacing.sm,
  },
  moreText: {
    color: colors.textMuted,
    fontSize: fontSize.lg,
    fontWeight: '800',
  },
});
