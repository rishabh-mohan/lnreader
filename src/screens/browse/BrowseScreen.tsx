import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useWindowDimensions } from 'react-native';
import { TabView, type TabBarProps } from 'react-native-tab-view';

import { useSearch } from '@hooks';
import { useAppSettings, useTheme } from '@hooks/persisted';
import { getString } from '@i18n/translations';
import { runWhenIdle } from '@utils/runWhenIdle';

import { SafeAreaView, SearchbarV2, TopTabBar } from '@components';
import { BrowseScreenProps } from '@navigators/types';
import { PluginsTab } from './components/PluginsTab';
import { SourcesTab } from './components/SourcesTab';
import { LncrawlTab } from './components/LncrawlTab';

type BrowseRoute = {
  key: 'sources' | 'plugins' | 'lncrawl';
  title: string;
};

const routes: BrowseRoute[] = [
  { key: 'sources', title: getString('browseScreen.sources') },
  { key: 'plugins', title: getString('browseScreen.plugins') },
  { key: 'lncrawl', title: 'lncrawl' },
];
const LNCRAWL_TAB = 2;

const BrowseScreen = ({ navigation }: BrowseScreenProps) => {
  const theme = useTheme();
  const { reduceAppAnimations = false } = useAppSettings();
  const { searchText, setSearchText, clearSearchbar } = useSearch();
  // The lncrawl tab searches its server on submit; the other tabs filter as you type.
  const [lncrawlQuery, setLncrawlQuery] = React.useState('');
  const onChangeSearch = useCallback(
    (text: string) => {
      setSearchText(text);
      if (!text) setLncrawlQuery('');
    },
    [setSearchText],
  );
  const onClearSearch = useCallback(() => {
    clearSearchbar();
    setLncrawlQuery('');
  }, [clearSearchbar]);
  const layout = useWindowDimensions();

  const searchbarActions = useMemo(
    () =>
      [
        {
          accessibilityLabel: 'Browse all sources',
          iconName: 'view-dashboard-variant',
          onPress: () => navigation.navigate('CombinedBrowse'),
        },
        {
          accessibilityLabel: getString('browseScreen.globalSearch'),
          iconName: 'book-search',
          onPress: () => navigation.navigate('GlobalSearchScreen', {}),
        },
      ] as const,
    [navigation],
  );

  const menuButtons = useMemo(
    () => [
      {
        title: getString('novelScreen.migrate'),
        onPress: () => navigation.navigate('Migration'),
      },
      {
        title: getString('browseScreen.repositories'),
        onPress: () =>
          navigation.navigate('MoreStack', {
            screen: 'SettingsStack',
            params: { screen: 'RespositorySettings' },
          }),
      },
      {
        title: getString('browseSettings'),
        onPress: () => navigation.navigate('BrowseSettings'),
      },
    ],
    [navigation],
  );

  const [index, setIndex] = React.useState(0);
  // Mounting the Plugins tab on its first tap freezes the tab switch, so mount
  // it offscreen once the Browse screen has settled instead.
  const [preloadPlugins, setPreloadPlugins] = useState(false);
  useEffect(() => runWhenIdle(() => setPreloadPlugins(true), 1000), []);
  const openPlugins = useCallback(() => setIndex(1), []);
  const navigationState = useMemo(() => ({ index, routes }), [index]);
  const initialLayout = useMemo(
    () => ({ width: layout.width }),
    [layout.width],
  );
  const indicatorStyle = useMemo(
    () => ({ backgroundColor: theme.primary, height: 3 }),
    [theme.primary],
  );
  const tabBarStyle = useMemo(
    () => ({
      backgroundColor: theme.surface,
      elevation: 0,
      borderBottomWidth: 1,
      borderBottomColor: theme.outlineVariant,
    }),
    [theme.outlineVariant, theme.surface],
  );
  const androidRipple = useMemo(
    () => ({ color: theme.rippleColor }),
    [theme.rippleColor],
  );

  const renderScene = useCallback(
    ({ route }: { route: BrowseRoute }) => {
      switch (route.key) {
        case 'lncrawl':
          return (
            <LncrawlTab
              navigation={navigation}
              theme={theme}
              query={lncrawlQuery}
              onOpenPlugins={openPlugins}
            />
          );
        case 'plugins':
          return (
            <PluginsTab
              navigation={navigation}
              theme={theme}
              searchText={searchText}
            />
          );
        default:
          return (
            <SourcesTab
              navigation={navigation}
              onOpenPlugins={openPlugins}
              theme={theme}
              searchText={searchText}
            />
          );
      }
    },
    [lncrawlQuery, navigation, openPlugins, searchText, theme],
  );

  const renderTabBar = useCallback(
    (props: TabBarProps<BrowseRoute>) => (
      <TopTabBar
        {...props}
        indicatorStyle={indicatorStyle}
        style={tabBarStyle}
        inactiveColor={theme.secondary}
        activeColor={theme.primary}
        android_ripple={androidRipple}
      />
    ),
    [
      androidRipple,
      indicatorStyle,
      tabBarStyle,
      theme.primary,
      theme.secondary,
    ],
  );

  return (
    <SafeAreaView excludeBottom>
      <SearchbarV2
        searchText={searchText}
        placeholder={
          index === LNCRAWL_TAB
            ? getString('lncrawl.search')
            : getString('browseScreen.searchbar')
        }
        leftIcon="magnify"
        onChangeText={onChangeSearch}
        onSubmitEditing={() => {
          if (index === LNCRAWL_TAB) setLncrawlQuery(searchText.trim());
        }}
        clearSearchbar={onClearSearch}
        theme={theme}
        rightIcons={searchbarActions}
        menuButtons={menuButtons}
      />
      <TabView<BrowseRoute>
        animationEnabled={!reduceAppAnimations}
        navigationState={navigationState}
        initialLayout={initialLayout}
        renderScene={renderScene}
        onIndexChange={setIndex}
        renderTabBar={renderTabBar}
        lazy
        lazyPreloadDistance={preloadPlugins ? 1 : 0}
        swipeEnabled={false}
      />
    </SafeAreaView>
  );
};

export default BrowseScreen;
