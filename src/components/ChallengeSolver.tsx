import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import WebView from 'react-native-webview';

import { getUserAgent } from '@hooks/persisted/useUserAgent';
import {
  PROBE_SCRIPT,
  attachBrowserHost,
  onBrowserLoadError,
  onBrowserMessage,
} from '@services/network/browserTier';

/**
 * The hidden WebView behind @services/network/browserTier. Mounted once at the
 * app root, under everything; it exists only while a site is being cleared.
 * It is full-size and attached so the page sees a normal visible browser, and
 * uses the same User-Agent as fetch(): a clearance only holds for the
 * User-Agent that earned it.
 */
const ChallengeSolver = () => {
  const webView = useRef<WebView<object> | null>(null);
  const [page, setPage] = useState<{ uri: string; load: number } | null>(null);

  useEffect(
    () =>
      attachBrowserHost({
        load: uri => setPage(prev => ({ uri, load: (prev?.load ?? 0) + 1 })),
        inject: js => webView.current?.injectJavaScript(js),
        unload: () => setPage(null),
      }),
    [],
  );

  const source = useMemo(() => ({ uri: page?.uri ?? '' }), [page]);
  if (!page) {
    return null;
  }
  return (
    <View pointerEvents="none" style={styles.hidden}>
      <WebView<object>
        key={page.load}
        ref={webView}
        source={source}
        userAgent={getUserAgent()}
        injectedJavaScript={PROBE_SCRIPT}
        setSupportMultipleWindows={false}
        onMessage={({ nativeEvent }: { nativeEvent: { data: string } }) =>
          onBrowserMessage(nativeEvent.data)
        }
        onError={onBrowserLoadError}
      />
    </View>
  );
};

export default ChallengeSolver;

const styles = StyleSheet.create({
  hidden: { ...StyleSheet.absoluteFill, opacity: 0 },
});
