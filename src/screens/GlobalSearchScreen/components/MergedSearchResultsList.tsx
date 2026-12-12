import React, { useMemo } from 'react';
import { FlatList, StyleSheet } from 'react-native';

import {
  attachToExisting,
  mergeSources,
  rankSearch,
} from '@services/aggregate/merge';
import { NovelItem } from '@plugins/types';
import { LNCRAWL_PLUGIN_ID } from '@hooks/persisted/pluginSelectors';
import {
  MergeBanner,
  MergeContext,
  useMergeList,
} from '@screens/browse/combined/MergeControls';
import MergedNovelRow from '@screens/browse/combined/MergedNovelRow';
import FailedSources, {
  FailedSource,
} from '@screens/browse/combined/FailedSources';
import { GlobalSearchResult } from '../hooks/useGlobalSearch';

interface Props {
  searchResults: GlobalSearchResult[];
  searchText: string;
  lncrawlNovels?: NovelItem[];
  skippedSources?: FailedSource[];
  ListEmptyComponent?: React.JSX.Element;
}

const NO_NOVELS: NovelItem[] = [];

const MergedSearchResultsList = ({
  searchResults,
  searchText,
  lncrawlNovels = NO_NOVELS,
  skippedSources,
  ListEmptyComponent,
}: Props) => {
  const mergeList = useMergeList();
  const { rules } = mergeList;
  const merged = useMemo(
    () =>
      attachToExisting(
        rankSearch(
          mergeSources(
            searchResults
              .filter(result => !result.isLoading && !result.error)
              .map(result => ({
                pluginId: result.plugin.id,
                pluginName: result.plugin.name,
                novels: result.novels,
              })),
            rules,
          ),
          searchText,
        ),
        {
          pluginId: LNCRAWL_PLUGIN_ID,
          pluginName: 'lncrawl',
          novels: lncrawlNovels,
        },
        rules,
      ),
    [lncrawlNovels, rules, searchResults, searchText],
  );
  const failed = useMemo(
    () =>
      searchResults
        .filter(result => result.error)
        .map(result => ({
          id: result.plugin.id,
          name: result.plugin.name,
          site: result.plugin.site,
          error: String(result.error),
        })),
    [searchResults],
  );

  return (
    <MergeContext.Provider value={mergeList}>
      <FlatList
        data={merged}
        keyExtractor={item => item.key}
        renderItem={({ item }) => <MergedNovelRow item={item} />}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={ListEmptyComponent}
        ListFooterComponent={
          <FailedSources sources={failed} skipped={skippedSources} />
        }
      />
      <MergeBanner />
    </MergeContext.Provider>
  );
};

export default MergedSearchResultsList;

const styles = StyleSheet.create({
  list: { flexGrow: 1, paddingBottom: 60, paddingTop: 8 },
});
