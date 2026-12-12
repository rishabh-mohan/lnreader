import { getPlugin } from '@plugins/pluginManager';
import { showToast } from '@utils/showToast';
import { backfillLncrawlLibrary, mirrorToLncrawl } from '../mirror';

jest.mock('@plugins/pluginManager', () => ({ getPlugin: jest.fn() }));
jest.mock('@utils/showToast', () => ({ showToast: jest.fn() }));
jest.mock('@i18n/translations', () => ({ getString: (k: string) => k }));
const mockRows = [{ path: 'n1' }, { path: 'n2' }];
jest.mock('@database/db', () => {
  const chain = { from: () => chain, where: () => chain };
  return {
    dbManager: { select: () => chain, allSync: () => mockRows },
  };
});

const flush = () => new Promise(resolve => setTimeout(resolve, 0));

describe('mirrorToLncrawl', () => {
  const calls: string[] = [];
  const plugin = {
    saveToLibrary(path: string) {
      calls.push(`save:${path}:${this === plugin}`);
      return path === 'bad'
        ? Promise.reject(new Error('x'))
        : Promise.resolve();
    },
    removeFromLibrary(path: string) {
      calls.push(`remove:${path}`);
      return Promise.resolve();
    },
  };

  beforeEach(() => {
    calls.length = 0;
    jest.mocked(getPlugin).mockReturnValue(plugin as never);
  });

  it('saves only lncrawl novels, in order, surviving a failure', async () => {
    mirrorToLncrawl([
      { pluginId: 'lncrawl', path: 'bad' },
      { pluginId: 'other', path: 'skip' },
      { pluginId: 'lncrawl', path: 'b' },
    ]);
    await flush();
    expect(calls).toEqual(['save:bad:true', 'save:b:true']);
  });

  it('removes when the novel left the library', async () => {
    mirrorToLncrawl([{ pluginId: 'lncrawl', path: 'a' }], false);
    await flush();
    expect(calls).toEqual(['remove:a']);
  });

  it('does nothing when the plugin is missing or too old', async () => {
    jest.mocked(getPlugin).mockReturnValue({} as never);
    mirrorToLncrawl([{ pluginId: 'lncrawl', path: 'a' }]);
    jest.mocked(getPlugin).mockReturnValue(undefined);
    mirrorToLncrawl([{ pluginId: 'lncrawl', path: 'a' }], false);
    await flush();
    expect(calls).toEqual([]);
  });

  it('back-fills the library once per session, retrying after a failure', async () => {
    const sync = jest
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(2);
    jest.mocked(getPlugin).mockReturnValue({ syncLibrary: sync } as never);

    backfillLncrawlLibrary();
    await flush();
    expect(sync).toHaveBeenLastCalledWith(['n1', 'n2']);
    expect(showToast).toHaveBeenLastCalledWith('lncrawl: offline');

    backfillLncrawlLibrary(); // failed before, so it runs again
    await flush();
    expect(showToast).toHaveBeenLastCalledWith('lncrawl.backfilled');

    backfillLncrawlLibrary(); // succeeded: not again this session
    await flush();
    expect(sync).toHaveBeenCalledTimes(2);
  });
});
