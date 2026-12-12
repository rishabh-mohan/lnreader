import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Button } from 'react-native-paper';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { useTheme } from '@hooks/persisted';
import { RootStackParamList } from '@navigators/types';
import { getString } from '@i18n/translations';
import { forgetSourceFailures } from '@services/aggregate/sourceHealth';
import { showToast } from '@utils/showToast';

export interface FailedSource {
  id: string;
  name: string;
  site: string;
  error: string;
}

/**
 * Sources that errored; most are Cloudflare checks, which opening the site once
 * in the WebView clears. `skipped` are sources left out because they keep failing.
 */
const FailedSources = ({
  sources,
  skipped = [],
}: {
  sources: FailedSource[];
  skipped?: FailedSource[];
}) => {
  const theme = useTheme();
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [retried, setRetried] = useState<ReadonlySet<string>>(new Set());
  const stillSkipped = skipped.filter(source => !retried.has(source.id));
  const openSite = (source: FailedSource) =>
    navigation.navigate('WebviewScreen', {
      name: source.name,
      url: source.site,
      pluginId: source.id,
    });
  if (!sources.length && !stillSkipped.length) {
    return null;
  }
  return (
    <View style={styles.container}>
      {sources.length ? (
        <>
          <Text style={[styles.title, { color: theme.onSurfaceVariant }]}>
            {sources.length} source{sources.length === 1 ? '' : 's'} failed ·
            tap to open in WebView, then retry
          </Text>
          {sources.map(source => (
            <Pressable
              key={source.id}
              accessibilityRole="button"
              android_ripple={{ color: theme.rippleColor }}
              style={styles.row}
              onPress={() => openSite(source)}
            >
              <Text style={{ color: theme.onSurface }}>{source.name}</Text>
              <Text
                numberOfLines={1}
                style={[styles.error, { color: theme.error }]}
              >
                {source.error}
              </Text>
            </Pressable>
          ))}
        </>
      ) : null}
      {stillSkipped.length ? (
        <Text
          style={[
            styles.title,
            styles.skippedTitle,
            { color: theme.onSurfaceVariant },
          ]}
        >
          {getString('sourceHealth.skipped', { count: stillSkipped.length })}
        </Text>
      ) : null}
      {stillSkipped.map(source => (
        <View key={source.id} style={styles.skippedRow}>
          <Pressable
            accessibilityRole="button"
            android_ripple={{ color: theme.rippleColor }}
            style={styles.skippedText}
            onPress={() => openSite(source)}
          >
            <Text style={{ color: theme.onSurface }}>{source.name}</Text>
            <Text
              numberOfLines={1}
              style={[styles.error, { color: theme.error }]}
            >
              {source.error}
            </Text>
          </Pressable>
          <Button
            compact
            textColor={theme.primary}
            onPress={() => {
              forgetSourceFailures(source.id);
              setRetried(prev => new Set(prev).add(source.id));
              showToast(
                getString('sourceHealth.willRetry', { name: source.name }),
              );
            }}
          >
            {getString('sourceHealth.tryAgain')}
          </Button>
        </View>
      ))}
    </View>
  );
};

export default FailedSources;

const styles = StyleSheet.create({
  container: { paddingBottom: 24, paddingTop: 16 },
  error: { fontSize: 12, marginTop: 2 },
  row: { paddingHorizontal: 16, paddingVertical: 8 },
  title: { fontSize: 12, paddingBottom: 4, paddingHorizontal: 16 },
  skippedTitle: { paddingTop: 12 },
  skippedRow: { alignItems: 'center', flexDirection: 'row', paddingRight: 8 },
  skippedText: { flex: 1, paddingHorizontal: 16, paddingVertical: 8 },
});
