import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import MaterialCommunityIcons from '@react-native-vector-icons/material-design-icons';

import { NovelCoverImage } from '@components';
import { useLibraryContext } from '@components/Context/LibraryContext';
import { useTheme } from '@hooks/persisted';
import { RootStackParamList } from '@navigators/types';
import { getPlugin } from '@plugins/pluginManager';
import { MergedNovel, SourceHit } from '@services/aggregate/merge';
import { useMergeControls } from './MergeControls';

export const useOpenHit = () => {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  return (hit: SourceHit) =>
    navigation.push('ReaderStack', {
      screen: 'Novel',
      params: {
        name: hit.novel.name,
        path: hit.novel.path,
        pluginId: hit.pluginId,
        cover: hit.novel.cover,
      },
    });
};

export const SourceHitRow = ({
  hit,
  onPress,
  onLongPress,
  indent = 0,
}: {
  hit: SourceHit;
  onPress: () => void;
  onLongPress?: () => void;
  indent?: number;
}) => {
  const theme = useTheme();
  const { novelInLibrary } = useLibraryContext();
  return (
    <Pressable
      accessibilityRole="button"
      android_ripple={{ color: theme.rippleColor }}
      style={[styles.source, { paddingLeft: indent }]}
      onPress={onPress}
      onLongPress={onLongPress}
    >
      <Text
        numberOfLines={1}
        style={[styles.sourceName, { color: theme.onSurface }]}
      >
        {hit.pluginName}
      </Text>
      <Text
        numberOfLines={1}
        style={[styles.sourceTitle, { color: theme.onSurfaceVariant }]}
      >
        {hit.novel.name}
      </Text>
      {novelInLibrary(hit.pluginId, hit.novel.path) ? (
        <MaterialCommunityIcons
          name="bookmark-check"
          size={18}
          color={theme.primary}
        />
      ) : null}
    </Pressable>
  );
};

const MergedNovelRow = ({ item }: { item: MergedNovel }) => {
  const theme = useTheme();
  const open = useOpenHit();
  const { novelInLibrary } = useLibraryContext();
  const [expanded, setExpanded] = useState(false);
  const controls = useMergeControls();

  const inLibrary = item.sources.some(hit =>
    novelInLibrary(hit.pluginId, hit.novel.path),
  );
  const single = item.sources.length === 1;

  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${item.name}, ${item.sources.length} sources`}
        android_ripple={{ color: theme.rippleColor }}
        style={styles.row}
        onPress={() => {
          if (controls?.completeMerge(item)) return;
          if (single) open(item.sources[0]);
          else setExpanded(!expanded);
        }}
        onLongPress={() => controls?.openNovelMenu(item)}
      >
        <NovelCoverImage
          uri={item.cover}
          theme={theme}
          iconSize={24}
          style={styles.cover}
          requestInit={getPlugin(item.sources[0].pluginId)?.imageRequestInit}
        />
        <View style={styles.text}>
          <Text
            numberOfLines={2}
            style={[styles.name, { color: theme.onSurface }]}
          >
            {item.name}
          </Text>
          <Text
            numberOfLines={1}
            style={[styles.sources, { color: theme.onSurfaceVariant }]}
          >
            {item.sources.map(hit => hit.pluginName).join(' · ')}
          </Text>
          {inLibrary ? (
            <Text style={[styles.badge, { color: theme.primary }]}>
              In library
            </Text>
          ) : null}
        </View>
        {single ? null : (
          <View
            style={[
              styles.count,
              { backgroundColor: theme.secondaryContainer },
            ]}
          >
            <Text style={{ color: theme.onSecondaryContainer }}>
              {item.sources.length}
            </Text>
            <MaterialCommunityIcons
              name={expanded ? 'chevron-up' : 'chevron-down'}
              size={18}
              color={theme.onSecondaryContainer}
            />
          </View>
        )}
      </Pressable>
      {expanded
        ? item.sources.map(hit => (
            <SourceHitRow
              key={hit.pluginId + hit.novel.path}
              hit={hit}
              indent={78}
              onPress={() => open(hit)}
              onLongPress={() => controls?.openSourceMenu(item, hit)}
            />
          ))
        : null}
    </View>
  );
};

export default React.memo(MergedNovelRow);

const styles = StyleSheet.create({
  badge: { fontSize: 12, marginTop: 2 },
  count: {
    alignItems: 'center',
    borderRadius: 12,
    flexDirection: 'row',
    gap: 2,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  cover: { borderRadius: 4, height: 72, width: 50 },
  name: { fontSize: 15, fontWeight: '600' },
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  source: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    paddingRight: 16,
    paddingVertical: 8,
  },
  sourceName: { fontSize: 14, fontWeight: '500', maxWidth: '40%' },
  sourceTitle: { flex: 1, fontSize: 13 },
  sources: { fontSize: 12, marginTop: 2 },
  text: { flex: 1 },
});
