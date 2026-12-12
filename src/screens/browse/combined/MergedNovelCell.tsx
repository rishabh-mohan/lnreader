import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import MaterialCommunityIcons from '@react-native-vector-icons/material-design-icons';

import { Dialog, NovelCoverImage } from '@components';
import { useLibraryContext } from '@components/Context/LibraryContext';
import { useTheme } from '@hooks/persisted';
import { getPlugin } from '@plugins/pluginManager';
import { MergedNovel } from '@services/aggregate/merge';
import { SourceHitRow, useOpenHit } from './MergedNovelRow';
import { useMergeControls } from './MergeControls';

const MergedNovelCell = ({ item }: { item: MergedNovel }) => {
  const theme = useTheme();
  const open = useOpenHit();
  const { novelInLibrary } = useLibraryContext();
  const [picking, setPicking] = useState(false);
  const controls = useMergeControls();

  const single = item.sources.length === 1;
  const inLibrary = item.sources.some(hit =>
    novelInLibrary(hit.pluginId, hit.novel.path),
  );

  return (
    <View style={styles.cell}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${item.name}, ${item.sources.length} sources`}
        android_ripple={{ color: theme.rippleColor }}
        onPress={() => {
          if (controls?.completeMerge(item)) return;
          if (single) open(item.sources[0]);
          else setPicking(true);
        }}
        onLongPress={() => controls?.openNovelMenu(item)}
      >
        <View>
          <NovelCoverImage
            uri={item.cover}
            theme={theme}
            iconSize={28}
            style={styles.cover}
            requestInit={getPlugin(item.sources[0].pluginId)?.imageRequestInit}
          />
          <View style={styles.badges}>
            {inLibrary ? (
              <View style={[styles.badge, { backgroundColor: theme.primary }]}>
                <MaterialCommunityIcons
                  name="bookmark-check"
                  size={12}
                  color={theme.onPrimary}
                />
              </View>
            ) : null}
            {single ? null : (
              <View
                style={[
                  styles.badge,
                  { backgroundColor: theme.secondaryContainer },
                ]}
              >
                <Text
                  style={[
                    styles.badgeText,
                    { color: theme.onSecondaryContainer },
                  ]}
                >
                  {item.sources.length}
                </Text>
              </View>
            )}
          </View>
        </View>
        <Text
          numberOfLines={2}
          style={[styles.title, { color: theme.onSurface }]}
        >
          {item.name}
        </Text>
      </Pressable>
      <Dialog.Root visible={picking} onDismiss={() => setPicking(false)}>
        <Dialog.Header>
          <Dialog.Title numberOfLines={2}>{item.name}</Dialog.Title>
        </Dialog.Header>
        <Dialog.Content>
          {item.sources.map(hit => (
            <SourceHitRow
              key={hit.pluginId + hit.novel.path}
              hit={hit}
              onPress={() => {
                setPicking(false);
                open(hit);
              }}
              onLongPress={() => {
                setPicking(false);
                controls?.openSourceMenu(item, hit);
              }}
            />
          ))}
        </Dialog.Content>
      </Dialog.Root>
    </View>
  );
};

export default React.memo(MergedNovelCell);

const styles = StyleSheet.create({
  badge: {
    alignItems: 'center',
    borderRadius: 4,
    justifyContent: 'center',
    minWidth: 20,
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  badgeText: { fontSize: 11, fontWeight: '700' },
  badges: {
    flexDirection: 'row',
    gap: 4,
    left: 4,
    position: 'absolute',
    top: 4,
  },
  cell: { padding: 4, width: '33.333%' },
  cover: { aspectRatio: 2 / 3, borderRadius: 6, width: '100%' },
  title: { fontSize: 12, lineHeight: 15, marginTop: 4 },
});
