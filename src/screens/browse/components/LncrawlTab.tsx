import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { FAB } from 'react-native-paper';
import type { BottomSheetRef } from '@components/BottomSheet/BottomSheet';

import {
  EmptyView,
  ErrorScreenV2,
  IconButtonV2,
  SelectableChip,
} from '@components';
import { FilterTypes } from '@plugins/types/filterTypes';
import {
  backfillLncrawlLibrary,
  getLncrawlExtras,
} from '@services/lncrawl/mirror';
import NovelList from '@components/NovelList';
import NovelCover from '@components/NovelCover';
import { useLibraryContext } from '@components/Context/LibraryContext';
import { useInstalledPlugins } from '@hooks/persisted';
import { LNCRAWL_PLUGIN_ID } from '@hooks/persisted/pluginSelectors';
import { getPlugin } from '@plugins/pluginManager';
import { getString } from '@i18n/translations';
import { BrowseScreenProps } from '@navigators/types';
import { ThemeColors } from '@theme/types';
import SourceScreenSkeletonLoading from '@screens/browse/loadingAnimation/SourceScreenSkeletonLoading';
import FilterBottomSheet from '@screens/BrowseSourceScreen/components/FilterBottomSheet';
import {
  useBrowseSource,
  useSearchSource,
} from '@screens/BrowseSourceScreen/useBrowseSource';

type Navigation = BrowseScreenProps['navigation'];

interface LncrawlTabProps {
  navigation: Navigation;
  theme: ThemeColors;
  /** Submitted query from the Browse search bar; '' shows the browse list. */
  query: string;
  onOpenPlugins: () => void;
}

/** lncrawl's catalogue, shown in its own Browse tab instead of the Sources list. */
export const LncrawlTab = memo((props: LncrawlTabProps) => {
  const installed = useInstalledPlugins().some(p => p.id === LNCRAWL_PLUGIN_ID);
  if (!installed || !getPlugin(LNCRAWL_PLUGIN_ID)) {
    return (
      <EmptyView
        description={getString('lncrawl.notInstalled')}
        theme={props.theme}
        actions={[
          {
            iconName: 'puzzle-outline',
            title: getString('browseScreen.plugins'),
            onPress: props.onOpenPlugins,
          },
        ]}
      />
    );
  }
  return <LncrawlCatalogue {...props} />;
});

const LncrawlCatalogue = ({ navigation, theme, query }: LncrawlTabProps) => {
  const pluginId = LNCRAWL_PLUGIN_ID;
  const plugin = getPlugin(pluginId);
  const browse = useBrowseSource(pluginId);
  const search = useSearchSource(pluginId);
  const { searchSource, clearSearchResults } = search;

  useEffect(() => {
    if (query) searchSource(query);
    else clearSearchResults();
    // searchSource is recreated every render; only a new query should search.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, clearSearchResults]);

  const searching = Boolean(query);
  const active = searching ? search : browse;
  const page = active.page;
  const novels = page?.novels ?? [];
  const loading = !page || (page.isLoading && !novels.length);
  const error = page?.error;
  const hasMore = page?.nextPage != null && !page.isLoading && !error;

  const { novelInLibrary, switchNovelToLibrary } = useLibraryContext();
  const [inActivity, setInActivity] = useState<Record<string, boolean>>({});
  const filterSheetRef = useRef<BottomSheetRef | null>(null);

  // The user's lncrawl libraries as chips; '' is the whole catalogue.
  const [libraries, setLibraries] = useState<{ id: string; name: string }[]>(
    [],
  );
  const [library, setLibrary] = useState('');
  const hasError = Boolean(browse.page?.error);
  useEffect(() => {
    getLncrawlExtras()
      ?.listLibraries?.()
      .then(libs => {
        setLibraries(libs);
        backfillLncrawlLibrary(); // logged in now, so this can't fail on auth
      })
      .catch(() => {}); // not logged in yet: the catalogue shows the error
    // Re-run once an error clears, e.g. after the login is entered and retried.
  }, [hasError]);
  const selectLibrary = (id: string) => {
    setLibrary(id);
    browse.setFilters(
      id ? { library: { type: FilterTypes.Picker, value: id } } : undefined,
    );
  };

  const openSettings = useCallback(
    () => navigation.navigate('PluginDetails', { pluginId }),
    [navigation, pluginId],
  );
  const openSite = useCallback(
    () =>
      navigation.navigate('WebviewScreen', {
        name: plugin?.name ?? pluginId,
        url: plugin?.site ?? '',
        pluginId,
      }),
    [navigation, plugin, pluginId],
  );
  const retry = error
    ? active.retryPage
    : () =>
        searching
          ? searchSource(query)
          : browse.setFilters(browse.page?.params);

  const toolbar = (
    <View style={styles.toolbar}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chips}
        style={styles.flex}
      >
        {libraries.length
          ? [
              { id: '', name: getString('lncrawl.catalogue') },
              ...libraries,
            ].map(l => (
              <SelectableChip
                key={l.id}
                label={l.name}
                selected={library === l.id}
                showCheckIcon={false}
                theme={theme}
                onPress={() => selectLibrary(l.id)}
              />
            ))
          : null}
      </ScrollView>
      <IconButtonV2
        name="earth"
        accessibilityLabel={getString('browseScreen.openWebsite', {
          name: 'lncrawl',
        })}
        color={theme.onSurfaceVariant}
        onPress={openSite}
        theme={theme}
      />
      <IconButtonV2
        name="cog-outline"
        accessibilityLabel={getString('browseScreen.openPluginSettings', {
          name: 'lncrawl',
        })}
        color={theme.onSurfaceVariant}
        onPress={openSettings}
        theme={theme}
      />
    </View>
  );

  return (
    <View style={styles.flex}>
      {toolbar}
      {loading ? (
        <SourceScreenSkeletonLoading theme={theme} />
      ) : error || novels.length === 0 ? (
        <ErrorScreenV2
          error={error || getString('sourceScreen.noResultsFound')}
          actions={[
            {
              iconName: 'refresh',
              title: getString('common.retry'),
              onPress: retry,
            },
            {
              iconName: 'cog-outline',
              title: getString('lncrawl.login'),
              onPress: openSettings,
            },
          ]}
        />
      ) : (
        <NovelList
          data={novels}
          inSource
          onEndReached={() => {
            if (!hasMore) return;
            active.fetchNextPage();
          }}
          onEndReachedThreshold={1.5}
          ListFooterComponent={
            hasMore ? (
              <SourceScreenSkeletonLoading theme={theme} completeRow={2} />
            ) : null
          }
          renderItem={({ item }) => (
            <NovelCover
              item={item}
              theme={theme}
              libraryStatus={novelInLibrary(pluginId, item.path)}
              inActivity={inActivity[item.path]}
              onPress={() =>
                navigation.navigate('ReaderStack', {
                  screen: 'Novel',
                  params: { ...item, pluginId },
                })
              }
              isSelected={false}
              addSkeletonLoading={hasMore}
              onLongPress={async () => {
                setInActivity(prev => ({ ...prev, [item.path]: true }));
                await switchNovelToLibrary(item.path, pluginId);
                setInActivity(prev => ({ ...prev, [item.path]: false }));
              }}
              hasSelection={false}
              imageRequestInit={plugin?.imageRequestInit}
            />
          )}
        />
      )}
      {browse.filterValues && !searching && !library ? (
        <>
          <FAB
            icon="filter-variant"
            style={[styles.filterFab, { backgroundColor: theme.primary }]}
            label={getString('common.filter')}
            uppercase={false}
            color={theme.onPrimary}
            onPress={() => filterSheetRef.current?.present()}
          />
          <FilterBottomSheet
            pluginId={pluginId}
            filterSheetRef={filterSheetRef}
            filters={browse.filterValues}
            setFilters={browse.setFilters}
            clearFilters={browse.clearFilters}
          />
        </>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
  toolbar: { flexDirection: 'row', alignItems: 'center' },
  chips: { gap: 8, paddingHorizontal: 12 },
  filterFab: { position: 'absolute', margin: 16, right: 0, bottom: 0 },
});
