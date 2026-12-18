import { memo, useDeferredValue, useMemo } from 'react';
import type { ReactNode } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { Renderer, useMarkdown, type MarkedStyles } from 'react-native-marked';
import { tightenListMarkdown } from '../lib/mdNormalize';
import type { MentionSelection, MentionToken } from '../lib/mentions';
import { maskMentions } from '../lib/mentions';
import { colors, fonts, fontSize, radius, spacing } from '../theme/tokens';
import { RefChip } from './RefChip';

type Props = {
  value: string;
  /** Confirmed mentions; matching body text renders as clickable chips. */
  mentions?: MentionSelection[];
  onRefPress?: (id: string) => void;
  onRefRemove?: (ref: MentionToken) => void;
  style?: StyleProp<ViewStyle>;
  /** Extra padding below the last line (e.g. bottom safe-area inset). */
  contentPaddingBottom?: number;
  /** Make the rendered text selectable (default false). */
  selectable?: boolean;
  /** Partial style overrides merged on top of the shared dark theme. */
  styleOverrides?: MarkedStyles;
};

const PLACEHOLDER_RE = /\u241E(\d+)\u241E/g;

const PUNCT_RE = /[，。、；：！？）」』】…—,.!?;:()["'“”‘’]/;
const SPACE_RE = /\s/;

type Segment = { text: string } | { index: number };

function splitPlaceholders(text: string): Segment[] {
  const re = new RegExp(PLACEHOLDER_RE.source, 'g');
  const out: Segment[] = [];
  let last = 0;
  let match: RegExpExecArray | null = re.exec(text);
  while (match !== null) {
    if (match.index > last) {
      out.push({ text: text.slice(last, match.index) });
    }
    out.push({ index: Number(match[1]) });
    last = match.index + match[0].length;
    match = re.exec(text);
  }
  if (last < text.length) {
    out.push({ text: text.slice(last) });
  }
  return out;
}

type RefRendererOptions = {
  tokens: MentionToken[];
  selectable: boolean;
  onRefPress?: (id: string) => void;
  onRefRemove?: (ref: MentionToken) => void;
};

const LIST_ROW_STYLE = { flexDirection: 'row' as const, alignItems: 'flex-start' as const };
const LIST_MARKER_STYLE = {
  color: colors.text,
  fontSize: fontSize.md,
  lineHeight: fontSize.md + 10,
  fontFamily: fonts.serif,
  includeFontPadding: false,
  minWidth: 14,
  marginRight: spacing.xs,
};
const listLayout = StyleSheet.create({
  container: { marginVertical: 2 },
  firstBlock: { marginTop: 0 },
  row: { marginVertical: 1 },
  body: { flex: 1 },
});

class RefRenderer extends Renderer {
  private tokens: MentionToken[];
  private isSelectable: boolean;
  private onRefPress?: (id: string) => void;
  private onRefRemove?: (ref: MentionToken) => void;

  /** Set once the first block-level element starts rendering. */
  private started = false;

  constructor(options: RefRendererOptions) {
    super({ selectable: options.selectable });
    this.tokens = options.tokens;
    this.isSelectable = options.selectable;
    this.onRefPress = options.onRefPress;
    this.onRefRemove = options.onRefRemove;
  }

  /** True only for the very first block; used to drop its top spacing. */
  private claimFirstBlock(): boolean {
    if (this.started) {
      return false;
    }
    this.started = true;
    return true;
  }

  /**
   * Remove top margin/padding so a preview doesn't open with a blank band above
   * its first heading/paragraph (headings otherwise carry a large `marginTop`).
   */
  private stripTop<T extends ViewStyle | TextStyle>(styles: T | undefined): T | undefined {
    if (!styles) {
      return styles;
    }
    return { ...styles, marginTop: 0, paddingTop: 0 } as T;
  }

  paragraph(children: ReactNode[], styles?: ViewStyle): ReactNode {
    return super.paragraph(children, this.claimFirstBlock() ? this.stripTop(styles) : styles);
  }

  blockquote(children: ReactNode[], styles?: ViewStyle): ReactNode {
    return super.blockquote(children, this.claimFirstBlock() ? this.stripTop(styles) : styles);
  }

  code(
    text: string,
    language?: string,
    containerStyle?: ViewStyle,
    textStyle?: TextStyle,
  ): ReactNode {
    return super.code(
      text,
      language,
      this.claimFirstBlock() ? this.stripTop(containerStyle) : containerStyle,
      textStyle,
    );
  }

  hr(styles?: ViewStyle): ReactNode {
    return super.hr(this.claimFirstBlock() ? this.stripTop(styles) : styles);
  }

  table(
    header: ReactNode[][],
    rows: ReactNode[][][],
    tableStyle?: ViewStyle,
    rowStyle?: ViewStyle,
    cellStyle?: ViewStyle,
  ): ReactNode {
    return super.table(
      header,
      rows,
      this.claimFirstBlock() ? this.stripTop(tableStyle) : tableStyle,
      rowStyle,
      cellStyle,
    );
  }

  /**
   * Custom list layout: one compact row per item (marker + body) with no extra
   * vertical padding, so bullet lists render the same everywhere regardless of
   * whether the source Markdown was tight or loose.
   */
  list(
    ordered: boolean,
    li: ReactNode[],
    _listStyle?: ViewStyle,
    _textStyle?: TextStyle,
    startIndex = 1,
  ): ReactNode {
    const first = this.claimFirstBlock();
    return (
      <View key={this.getKey()} style={[listLayout.container, first && listLayout.firstBlock]}>
        {li.map((item, index) => (
          <View key={`${this.getKey()}-row-${index}`} style={[LIST_ROW_STYLE, listLayout.row]}>
            <Text style={LIST_MARKER_STYLE}>
              {ordered ? `${startIndex + index}.` : '•'}
            </Text>
            <View style={listLayout.body}>{item}</View>
          </View>
        ))}
      </View>
    );
  }

  listItem(children: ReactNode[]): ReactNode {
    return (
      <View key={this.getKey()} style={listLayout.body}>
        {children}
      </View>
    );
  }

  private renderTokens(text: string, styles?: TextStyle): ReactNode {
    const segments = splitPlaceholders(text);
    const nodes: ReactNode[] = [];
    for (let i = 0; i < segments.length; i++) {
      const segment = segments[i];
      if ('text' in segment) {
        if (segment.text) {
          nodes.push(segment.text);
        }
        continue;
      }
      const token = this.tokens[segment.index];
      if (!token) {
        continue;
      }
      const prev = segments[i - 1];
      const next = segments[i + 1];
      const prevText = prev && 'text' in prev ? prev.text : '';
      const nextText = next && 'text' in next ? next.text : '';
      const needBefore =
        prev === undefined
          ? false
          : 'index' in prev
            ? true
            : prevText.length > 0 &&
              !SPACE_RE.test(prevText.slice(-1)) &&
              !PUNCT_RE.test(prevText.slice(-1));
      const needAfter =
        next === undefined
          ? false
          : 'index' in next
            ? true
            : nextText.length > 0 &&
              !SPACE_RE.test(nextText[0]) &&
              !PUNCT_RE.test(nextText[0]);

      const name = token.name;
      if (needBefore) {
        nodes.push('\u2009');
      }
      nodes.push(
        <RefChip
          key={`ref-${i}`}
          name={name}
          onPress={this.onRefPress ? () => this.onRefPress?.(token.id) : undefined}
          onRemove={this.onRefRemove ? () => this.onRefRemove?.(token) : undefined}
        />,
      );
      if (needAfter) {
        nodes.push('\u2009');
      }
    }
    return (
      <Text key={this.getKey()} style={styles} selectable={this.isSelectable}>
        {nodes}
      </Text>
    );
  }

  text(text: string | ReactNode[], styles?: TextStyle): ReactNode {
    if (typeof text === 'string' && text.includes('\u241E')) {
      return this.renderTokens(text, styles);
    }
    return super.text(text, styles);
  }

  heading(text: string | ReactNode[], styles?: TextStyle): ReactNode {
    const nextStyles = this.claimFirstBlock() ? this.stripTop(styles) : styles;
    if (typeof text === 'string' && text.includes('\u241E')) {
      return this.renderTokens(text, nextStyles);
    }
    return super.heading(text, nextStyles);
  }

  strong(children: string | ReactNode[], styles?: TextStyle): ReactNode {
    if (typeof children === 'string' && children.includes('\u241E')) {
      return this.renderTokens(children, styles);
    }
    return super.strong(children, styles);
  }

  em(children: string | ReactNode[], styles?: TextStyle): ReactNode {
    if (typeof children === 'string' && children.includes('\u241E')) {
      return this.renderTokens(children, styles);
    }
    return super.em(children, styles);
  }

  codespan(text: string, styles?: TextStyle): ReactNode {
    if (text.includes('\u241E')) {
      return this.renderTokens(text, styles);
    }
    return super.codespan(text, styles);
  }
}

const THEME = {
  colors: {
    background: colors.bg,
    text: colors.text,
    border: colors.border,
    code: colors.surfaceAlt,
    link: colors.accent,
  },
};

const MD_STYLES: MarkedStyles = {
  text: { color: colors.text, fontSize: fontSize.md, lineHeight: 28, fontFamily: fonts.serif },
  paragraph: { paddingVertical: spacing.sm },
  h2: {
    color: colors.text,
    fontSize: fontSize.xl,
    lineHeight: 32,
    fontWeight: '800',
    fontFamily: fonts.serif,
    borderBottomWidth: 0,
    marginTop: spacing.xl,
    marginBottom: spacing.sm,
    paddingBottom: 0,
  },
  h3: {
    color: colors.text,
    fontSize: fontSize.lg,
    lineHeight: 28,
    fontWeight: '700',
    fontFamily: fonts.serif,
    marginTop: spacing.lg,
    marginBottom: spacing.xs,
  },
  h4: {
    color: colors.text,
    fontSize: fontSize.md,
    lineHeight: 24,
    fontWeight: '700',
    fontFamily: fonts.serif,
    marginTop: spacing.md,
    marginBottom: 2,
  },
  h5: {
    color: colors.text,
    fontSize: fontSize.sm,
    lineHeight: 22,
    fontWeight: '700',
    fontFamily: fonts.serif,
    marginTop: spacing.sm,
    marginBottom: 2,
  },
  strong: { color: colors.text, fontWeight: '700', fontFamily: fonts.serif },
  em: { color: colors.text, fontStyle: 'italic', fontFamily: fonts.serif },
  link: { color: colors.accent },
  codespan: {
    color: colors.text,
    backgroundColor: colors.surfaceAlt,
    fontStyle: 'normal',
    fontWeight: '500',
    paddingHorizontal: 5,
    borderRadius: 4,
  },
  code: { backgroundColor: colors.surface, padding: spacing.md, minWidth: '100%' },
  codeText: { color: colors.text, fontSize: fontSize.sm, lineHeight: 22 },
  blockquote: {
    borderLeftColor: colors.accent,
    borderLeftWidth: 3,
    paddingLeft: spacing.md,
    opacity: 0.9,
  },
  hr: {
    borderBottomColor: colors.border,
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginVertical: spacing.lg,
  },
  list: {},
  li: { color: colors.text, fontSize: fontSize.md, lineHeight: 28, fontFamily: fonts.serif },
  table: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    borderRadius: radius.sm,
    overflow: 'hidden',
    marginVertical: spacing.sm,
  },
  tableRow: { flexDirection: 'row' },
  tableCell: { paddingHorizontal: spacing.sm, paddingVertical: spacing.sm },
};

const CONTENT_STYLE = { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm };

/** Shared render pipeline so the scrolling and embedded variants never diverge. */
function useMarkdownElements({
  value,
  mentions,
  onRefPress,
  onRefRemove,
  selectable,
  styleOverrides,
}: Pick<
  Props,
  'value' | 'mentions' | 'onRefPress' | 'onRefRemove' | 'selectable' | 'styleOverrides'
>): ReactNode {
  // Parse Markdown from a deferred value so keystrokes / stream chunks stay
  // responsive even when a full re-lex is still in flight.
  const deferredValue = useDeferredValue(value);
  // Drop leading blank lines so a preview doesn't start with an empty block.
  const masked = useMemo(
    () =>
      maskMentions(
        tightenListMarkdown(deferredValue.replace(/^(?:[ \t\u3000]*\r?\n)+/, '')),
        mentions ?? [],
      ),
    [deferredValue, mentions],
  );
  const styles = useMemo(
    () => (styleOverrides ? { ...MD_STYLES, ...styleOverrides } : MD_STYLES),
    [styleOverrides],
  );
  const renderer = useMemo(
    () =>
      new RefRenderer({
        tokens: masked.map,
        selectable: selectable ?? false,
        onRefPress,
        onRefRemove,
      }),
    [masked.map, selectable, onRefPress, onRefRemove],
  );
  return useMarkdown(masked.masked, {
    renderer,
    theme: THEME,
    styles,
  });
}

/**
 * Scrolling preview used by card/document/template editors and the ref popover.
 * Rendered with the same pipeline as `MarkdownBlockImpl` (no FlatList wrapper) so
 * GFM tables and other block elements render identically to chat bubbles.
 */
export const MarkdownView = memo(function MarkdownViewImpl({
  value,
  mentions,
  onRefPress,
  onRefRemove,
  style,
  contentPaddingBottom,
  selectable = false,
  styleOverrides,
}: Props) {
  const elements = useMarkdownElements({
    value,
    mentions,
    onRefPress,
    onRefRemove,
    selectable,
    styleOverrides,
  });

  return (
    <ScrollView
      style={[{ backgroundColor: colors.bg }, style]}
      contentContainerStyle={
        contentPaddingBottom
          ? [CONTENT_STYLE, { paddingBottom: contentPaddingBottom }]
          : CONTENT_STYLE
      }
      showsVerticalScrollIndicator={false}>
      {elements}
    </ScrollView>
  );
});

/**
 * Non-scrolling variant for embedding inside a chat bubble (a scroller cannot
 * nest inside another list).
 */
export const MarkdownBlock = memo(function MarkdownBlockImpl({
  value,
  mentions,
  onRefPress,
  onRefRemove,
  style,
  selectable = false,
  styleOverrides,
}: Props) {
  const elements = useMarkdownElements({
    value,
    mentions,
    onRefPress,
    onRefRemove,
    selectable,
    styleOverrides,
  });
  return <View style={style}>{elements}</View>;
});
