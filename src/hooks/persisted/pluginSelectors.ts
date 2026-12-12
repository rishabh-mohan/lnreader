import type { PluginItem } from '@plugins/types';
import { newer } from '@utils/compareVersion';

export const getLastUsedPluginId = (storedValue: unknown) => {
  if (typeof storedValue === 'string') return storedValue;
  if (
    storedValue &&
    typeof storedValue === 'object' &&
    'id' in storedValue &&
    typeof storedValue.id === 'string'
  ) {
    return storedValue.id;
  }

  return undefined;
};

// lncrawl mirrors novels from the other sources, so it lives in its own Browse
// tab and stays out of the Sources list, global search and combined browse.
export const LNCRAWL_PLUGIN_ID = 'lncrawl';

export const withoutLncrawl = (plugins: readonly PluginItem[]) =>
  plugins.filter(plugin => plugin.id !== LNCRAWL_PLUGIN_ID);

export const filterInstalledPlugins = (
  installedPlugins: readonly PluginItem[],
  languagesFilter: readonly string[],
) => {
  const enabledLanguages = new Set(languagesFilter);

  return installedPlugins.filter(plugin => enabledLanguages.has(plugin.lang));
};

export const filterAvailablePlugins = (
  availablePlugins: readonly PluginItem[],
  installedPlugins: readonly PluginItem[],
  languagesFilter: readonly string[],
) => {
  const enabledLanguages = new Set(languagesFilter);
  const installedPluginIds = new Set(installedPlugins.map(plugin => plugin.id));

  return availablePlugins.filter(
    plugin =>
      enabledLanguages.has(plugin.lang) && !installedPluginIds.has(plugin.id),
  );
};

export const reconcileInstalledPluginUpdates = (
  installedPlugins: readonly PluginItem[],
  availablePlugins: readonly PluginItem[],
  clearUnavailableUpdates = false,
) => {
  const availablePluginsById = new Map(
    availablePlugins.map(plugin => [plugin.id, plugin]),
  );

  return installedPlugins.map(installedPlugin => {
    const availablePlugin = availablePluginsById.get(installedPlugin.id);

    if (
      !availablePlugin ||
      !newer(availablePlugin.version, installedPlugin.version)
    ) {
      return clearUnavailableUpdates && installedPlugin.hasUpdate
        ? { ...installedPlugin, hasUpdate: false }
        : installedPlugin;
    }

    return {
      ...installedPlugin,
      hasUpdate: true,
      iconUrl: availablePlugin.iconUrl,
      url: availablePlugin.url,
    };
  });
};
