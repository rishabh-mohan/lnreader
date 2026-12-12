import { useMemo, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';

import {
  Appbar,
  EmptyView,
  LoadingMoreIndicator,
  SafeAreaView,
  SelectableChip,
} from '@components';
import { useLibraryContext } from '@components/Context/LibraryContext';
import { useTheme } from '@hooks/persisted';
import { CombinedBrowseScreenProps } from '@navigators/types';
import { mergeSources, rankBrowse } from '@services/aggregate/merge';
import FailedSources from './FailedSources';
import MergedNovelCell from './MergedNovelCell';
import { MergeBanner, MergeContext, useMergeList } from './MergeControls';
import { useCombinedBrowse } from './useCombinedBrowse';

const CombinedBrowseScreen = ({ navigation }: CombinedBrowseScreenProps) => {
  const theme = useTheme();
  const { novelInLibrary } = useLibraryContext();
  const [latest, setLatest] = useState(false);
  const [hideLibrary, setHideLibrary] = useState(false);
  const {
    lists,
    failed,
    skipped,
    isLoading,
    rounds,
    hasMore,
    sourceCount,
    loadMore,
  } = useCombinedBrowse(latest);

  const mergeList = useMergeList();
  const { rules } = mergeList;
  const ranked = useMemo(
    () => rankBrowse(mergeSources(Object.values(lists), rules)),
    [lists, rules],
  );
  // Rank live while the first round streams in; after that keep what's on
  // screen in place and only append, so loading more never reshuffles the list.
  const [order, setOrder] = useState<string[]>([]);
  const [orderedFrom, setOrderedFrom] = useState(ranked);
  if (orderedFrom !== ranked) {
    setOrderedFrom(ranked);
    const shown = new Set(order);
    setOrder(
      rounds < 1
        ? ranked.map(item => item.key)
        : [
            ...order,
            ...ranked
              .filter(item => !shown.has(item.key))
              .map(item => item.key),
          ],
    );
  }

  const data = useMemo(() => {
    const byKey = new Map(ranked.map(item => [item.key, item]));
    return order.flatMap(key => {
      const item = byKey.get(key);
      if (
        !item ||
        (hideLibrary &&
          item.sources.some(hit =>
            novelInLibrary(hit.pluginId, hit.novel.path),
          ))
      ) {
        return [];
      }
      return [item];
    });
  }, [hideLibrary, novelInLibrary, order, ranked]);

  return (
    <MergeContext.Provider value={mergeList}>
      <SafeAreaView excludeTop>
        <Appbar
          title="Browse all sources"
          handleGoBack={navigation.goBack}
          theme={theme}
        />
        <View style={styles.chips}>
          <SelectableChip
            label="Popular"
            selected={!latest}
            showCheckIcon={false}
            theme={theme}
            mode="outlined"
            onPress={() => setLatest(false)}
          />
          <SelectableChip
            label="Latest"
            selected={latest}
            showCheckIcon={false}
            theme={theme}
            mode="outlined"
            onPress={() => setLatest(true)}
          />
          <SelectableChip
            label="Hide library"
            selected={hideLibrary}
            icon="bookmark-off-outline"
            showCheckIcon={false}
            theme={theme}
            mode="outlined"
            onPress={() => setHideLibrary(!hideLibrary)}
          />
        </View>
        <Text style={[styles.summary, { color: theme.onSurfaceVariant }]}>
          {sourceCount} sources · {Object.keys(lists).length} responded · novels
          on more sources rank higher
        </Text>
        <FlatList
          data={data}
          keyExtractor={item => item.key}
          numColumns={3}
          renderItem={({ item }) => <MergedNovelCell item={item} />}
          onEndReachedThreshold={1.5}
          onEndReached={() => {
            if (!isLoading && hasMore && rounds > 0) {
              loadMore();
            }
          }}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            isLoading ? undefined : (
              <EmptyView
                icon="(・・;)"
                description={
                  sourceCount
                    ? 'No novels came back. Check the failed sources below.'
                    : 'Install sources from Browse → Plugins first.'
                }
                theme={theme}
              />
            )
          }
          ListFooterComponent={
            <>
              {isLoading ? <LoadingMoreIndicator theme={theme} /> : null}
              <FailedSources sources={failed} skipped={skipped} />
            </>
          }
        />
        <MergeBanner />
      </SafeAreaView>
    </MergeContext.Provider>
  );
};

export default CombinedBrowseScreen;

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 8 },
  list: { flexGrow: 1, paddingBottom: 40, paddingHorizontal: 12 },
  summary: { fontSize: 12, paddingHorizontal: 16, paddingVertical: 8 },
});
