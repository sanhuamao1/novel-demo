import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Markdown from 'react-native-marked';
import Share from 'react-native-share';
import { getDb } from '../../db/db';
import { SEED_EXPECTED } from '../../db/seed';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

const SAMPLE_MD = [
  '## 章节标题',
  '',
  '这是一段正文，含 **粗体** 与 *斜体*。',
  '',
  '- 列表第一项',
  '- 列表第二项',
  '',
  '> 一段引用。',
  '',
  '---',
  '',
  '分隔线之后。',
].join('\n');

type Stats = {
  version: number;
  categories: number;
  templates: number;
  scenes: number;
};

export function LibsPoc() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [shareMsg, setShareMsg] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const db = await getDb();
        const version = (await db.execute('PRAGMA user_version')).rows[0]?.user_version;
        const count = async (table: string) =>
          Number((await db.execute(`SELECT COUNT(*) AS n FROM ${table}`)).rows[0]?.n ?? 0);
        const next: Stats = {
          version: Number(version ?? 0),
          categories: await count('lore_categories'),
          templates: await count('md_templates'),
          scenes: await count('scenes'),
        };
        if (alive) {
          setStats(next);
        }
      } catch (e) {
        if (alive) {
          setShareMsg(`读取数据库失败：${e instanceof Error ? e.message : String(e)}`);
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const handleShare = useCallback(async () => {
    try {
      await Share.open({
        url: `data:text/plain;charset=utf-8,${encodeURIComponent('墨匣 · 分享冒烟测试')}`,
        filename: 'moxia-test',
        type: 'text/plain',
        failOnCancel: false,
      });
      setShareMsg('分享面板已打开');
    } catch (e) {
      setShareMsg(`分享失败：${e instanceof Error ? e.message : String(e)}`);
    }
  }, []);

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.section}>数据库</Text>
      {stats ? (
        <Text style={styles.line}>
          user_version={stats.version} · 分类 {stats.categories}/{SEED_EXPECTED.categories} · 模板{' '}
          {stats.templates}/{SEED_EXPECTED.skeletons + SEED_EXPECTED.prompts} · 场景{' '}
          {stats.scenes}/{SEED_EXPECTED.scenes}
        </Text>
      ) : (
        <Text style={styles.muted}>读取中…</Text>
      )}

      <Text style={[styles.section, styles.sectionGap]}>Markdown 渲染</Text>
      <View style={styles.mdBox}>
        <Markdown
          value={SAMPLE_MD}
          flatListProps={{ scrollEnabled: false, style: styles.mdList }}
          theme={{
            colors: {
              text: colors.text,
              code: colors.text,
              link: colors.accent,
              border: colors.border,
            },
          }}
        />
      </View>

      <Text style={[styles.section, styles.sectionGap]}>系统分享</Text>
      <Pressable
        style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
        onPress={handleShare}>
        <Text style={styles.buttonText}>打开分享面板</Text>
      </Pressable>
      {shareMsg ? <Text style={styles.muted}>{shareMsg}</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.lg,
  },
  section: {
    color: colors.accent,
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
  sectionGap: {
    marginTop: spacing.xl,
  },
  line: {
    color: colors.text,
    fontSize: fontSize.sm,
    marginTop: spacing.xs,
    lineHeight: 20,
  },
  muted: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    marginTop: spacing.xs,
  },
  mdBox: {
    marginTop: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    padding: spacing.md,
  },
  mdList: {
    backgroundColor: colors.surface,
  },
  button: {
    marginTop: spacing.sm,
    backgroundColor: colors.accent,
    borderRadius: radius.md,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    alignSelf: 'flex-start',
  },
  buttonPressed: {
    opacity: 0.8,
  },
  buttonText: {
    color: colors.onAccent,
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
});
