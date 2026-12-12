import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import MaterialCommunityIcons from '@react-native-vector-icons/material-design-icons';
import { TextInput } from 'react-native-paper';
import * as Clipboard from 'expo-clipboard';

import { getString } from '@i18n/translations';
import { Dialog, SelectableChip } from '@components';
import { ThemeColors } from '@theme/types';
import { NovelInfo } from '@database/types';
import { showToast } from '@utils/showToast';
import {
  GLOBAL_GLOSSARY_KEY,
  glossaryKey,
  parseGlossary,
  useGlossary,
} from '@services/glossary/glossary';

interface GlossaryModalProps {
  theme: ThemeColors;
  hideModal: () => void;
  modalVisible: boolean;
  novel: NovelInfo;
}

const GlossaryModalContent = ({
  theme,
  hideModal,
  novel,
}: Omit<GlossaryModalProps, 'modalVisible'>) => {
  const [isGlobal, setIsGlobal] = useState(false);
  const [glossary, setGlossary] = useGlossary(
    isGlobal ? GLOBAL_GLOSSARY_KEY : glossaryKey(novel),
  );
  const [term, setTerm] = useState('');
  const [replacement, setReplacement] = useState('');
  const entries = Object.entries(glossary).sort(([a], [b]) =>
    a.localeCompare(b),
  );
  const textColor = { color: theme.onSurface };
  const mutedColor = { color: theme.onSurfaceVariant };

  const save = () => {
    const t = term.trim();
    if (!t) return;
    setGlossary({ ...glossary, [t]: replacement.trim() });
    setTerm('');
    setReplacement('');
  };

  const remove = (t: string) => {
    const { [t]: _removed, ...rest } = glossary;
    setGlossary(rest);
  };

  const importFromClipboard = async () => {
    const parsed = parseGlossary(await Clipboard.getStringAsync());
    if (!parsed) {
      showToast(getString('glossary.importFailed'));
      return;
    }
    setGlossary({ ...glossary, ...parsed });
    showToast(
      getString('glossary.imported', { count: Object.keys(parsed).length }),
    );
  };

  const exportToClipboard = async () => {
    await Clipboard.setStringAsync(JSON.stringify(glossary, null, 2));
    showToast(getString('glossary.exported', { count: entries.length }));
  };

  return (
    <Dialog.Root visible onDismiss={hideModal}>
      <Dialog.Title>{getString('glossary.title')}</Dialog.Title>
      <Dialog.ScrollArea>
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.scopes}>
            <SelectableChip
              label={getString('glossary.thisNovel')}
              selected={!isGlobal}
              showCheckIcon={false}
              theme={theme}
              onPress={() => setIsGlobal(false)}
            />
            <SelectableChip
              label={getString('glossary.allNovels')}
              selected={isGlobal}
              showCheckIcon={false}
              theme={theme}
              onPress={() => setIsGlobal(true)}
            />
          </View>
          <TextInput
            value={term}
            label={getString('glossary.term')}
            mode="outlined"
            dense
            autoCorrect={false}
            onChangeText={setTerm}
            theme={{ colors: { ...theme } }}
            style={styles.input}
          />
          <TextInput
            value={replacement}
            label={getString('glossary.replacement')}
            mode="outlined"
            dense
            autoCorrect={false}
            onChangeText={setReplacement}
            onSubmitEditing={save}
            theme={{ colors: { ...theme } }}
            style={styles.input}
            right={
              <TextInput.Icon
                icon="plus"
                onPress={save}
                accessibilityLabel={getString('glossary.add')}
              />
            }
          />
          <Text style={[styles.note, mutedColor]}>
            {getString('glossary.readerNote')}
          </Text>
          {entries.length === 0 ? (
            <Text style={[styles.note, mutedColor]}>
              {getString('glossary.empty')}
            </Text>
          ) : (
            entries.map(([t, r]) => (
              <View key={t} style={styles.row}>
                <Pressable
                  style={styles.rowText}
                  android_ripple={{ color: theme.rippleColor }}
                  onPress={() => {
                    setTerm(t);
                    setReplacement(r);
                  }}
                >
                  <Text style={textColor}>{t}</Text>
                  <Text style={mutedColor}>â†’ {r || 'âˆ…'}</Text>
                </Pressable>
                <MaterialCommunityIcons
                  name="delete-outline"
                  size={22}
                  color={theme.onSurfaceVariant}
                  onPress={() => remove(t)}
                  accessibilityLabel={getString('common.delete')}
                  style={styles.icon}
                />
              </View>
            ))
          )}
        </ScrollView>
      </Dialog.ScrollArea>
      <Dialog.Actions>
        <Dialog.Action
          title={getString('glossary.import')}
          onPress={importFromClipboard}
        />
        <Dialog.Action
          title={getString('glossary.export')}
          disabled={entries.length === 0}
          onPress={exportToClipboard}
        />
        <Dialog.Action title={getString('common.ok')} onPress={hideModal} />
      </Dialog.Actions>
    </Dialog.Root>
  );
};

const GlossaryModal = ({ modalVisible, ...props }: GlossaryModalProps) =>
  modalVisible ? <GlossaryModalContent {...props} /> : null;

export default GlossaryModal;

const styles = StyleSheet.create({
  content: { paddingHorizontal: 24, paddingBottom: 8 },
  scopes: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  input: { fontSize: 14, marginBottom: 8 },
  note: { fontSize: 12, marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center' },
  rowText: { flex: 1, paddingVertical: 8 },
  icon: { padding: 8 },
});
