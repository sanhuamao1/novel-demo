import { useEffect, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import EventSource from 'react-native-sse';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

export function SsePoc() {
  const [baseUrl, setBaseUrl] = useState('https://api.openai.com/v1');
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState('gpt-4o-mini');
  const [output, setOutput] = useState('');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const esRef = useRef<EventSource | null>(null);

  const stop = () => {
    esRef.current?.close();
    esRef.current = null;
    setRunning(false);
  };

  useEffect(() => stop, []);

  const send = () => {
    if (running) {
      return;
    }
    const trimmedBaseUrl = baseUrl.trim().replace(/\/+$/, '');
    const trimmedModel = model.trim();
    if (!trimmedBaseUrl) {
      setError('请填写 Base URL');
      return;
    }
    if (!trimmedModel) {
      setError('请填写模型名');
      return;
    }

    setOutput('');
    setError(null);
    setRunning(true);

    const url = `${trimmedBaseUrl}/chat/completions`;
    const es = new EventSource(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey.trim()}`,
      },
      body: JSON.stringify({
        model: trimmedModel,
        stream: true,
        temperature: 0.8,
        max_tokens: 256,
        messages: [{ role: 'user', content: '用一句话介绍你自己。' }],
      }),
      pollingInterval: 0,
      timeout: 0,
    });

    esRef.current = es;

    es.addEventListener('message', event => {
      if (event.data === '[DONE]') {
        stop();
        return;
      }
      try {
        const delta = JSON.parse(event.data ?? '').choices?.[0]?.delta?.content;
        if (delta) {
          setOutput(prev => prev + delta);
        }
      } catch {
        // ignore keep-alive / non-JSON frames
      }
    });

    es.addEventListener('error', event => {
      const status = 'xhrStatus' in event ? event.xhrStatus : undefined;
      const message = 'message' in event ? event.message : undefined;
      setError(
        `SSE 错误${status ? `（HTTP ${status}）` : ''}：${message ?? JSON.stringify(event)}`,
      );
      stop();
    });
  };

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.hint}>
        填入 OpenAI 兼容端点与 Key，验证流式增量。Key 只存在内存，不会落库。
      </Text>

      <Text style={styles.label}>Base URL</Text>
      <TextInput
        style={styles.input}
        value={baseUrl}
        onChangeText={setBaseUrl}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder="https://api.openai.com/v1"
        placeholderTextColor={colors.textMuted}
      />

      <Text style={styles.label}>API Key</Text>
      <TextInput
        style={styles.input}
        value={apiKey}
        onChangeText={setApiKey}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        placeholder="sk-..."
        placeholderTextColor={colors.textMuted}
      />

      <Text style={styles.label}>模型</Text>
      <TextInput
        style={styles.input}
        value={model}
        onChangeText={setModel}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder="gpt-4o-mini"
        placeholderTextColor={colors.textMuted}
      />

      <View style={styles.actions}>
        <Pressable
          style={({ pressed }) => [styles.button, pressed && styles.buttonPressed, running && styles.buttonDisabled]}
          onPress={send}
          disabled={running}>
          <Text style={styles.buttonText}>{running ? '生成中…' : '发送'}</Text>
        </Pressable>
        <Pressable
          style={({ pressed }) => [styles.button, styles.stopButton, pressed && styles.buttonPressed]}
          onPress={stop}
          disabled={!running}>
          <Text style={styles.buttonText}>停止</Text>
        </Pressable>
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Text style={styles.label}>增量输出</Text>
      <View style={styles.output}>
        <Text style={styles.outputText}>{output || '（尚未收到内容）'}</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.lg,
  },
  hint: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
  label: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    marginTop: spacing.md,
    marginBottom: spacing.xs,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    color: colors.text,
    fontSize: fontSize.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.lg,
  },
  button: {
    backgroundColor: colors.accent,
    borderRadius: radius.md,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
  },
  stopButton: {
    backgroundColor: colors.surfaceAlt,
  },
  buttonPressed: {
    opacity: 0.8,
  },
  buttonDisabled: {
    opacity: 0.5,
  },
  buttonText: {
    color: colors.onAccent,
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
  error: {
    color: colors.danger,
    fontSize: fontSize.xs,
    marginTop: spacing.md,
  },
  output: {
    minHeight: 120,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    padding: spacing.md,
  },
  outputText: {
    color: colors.text,
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
});
