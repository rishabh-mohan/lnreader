import {
  attachToExisting,
  hitId,
  mergeSources,
  normalizeTitle,
  rankBrowse,
  rankSearch,
  runPool,
} from '../merge';

const novel = (name: string, path = name, cover?: string) => ({
  id: undefined,
  name,
  path,
  cover,
});

describe('normalizeTitle', () => {
  it('ignores tags, punctuation, articles, accents and suffixes', () => {
    const variants = [
      'The Legendary Mechanic',
      'Legendary Mechanic (WN)',
      'legendary mechanic [MTL]',
      'Legendary  Mechanic - Novel',
      'Légendary Mechanic!',
    ];
    expect(new Set(variants.map(normalizeTitle))).toEqual(
      new Set(['legendary mechanic']),
    );
  });

  it('keeps distinct titles apart and handles non-Latin text', () => {
    expect(normalizeTitle('Shadow Slave')).not.toEqual(
      normalizeTitle('Shadow Slave 2'),
    );
    expect(normalizeTitle('诡秘之主')).toBe('诡秘之主');
  });
});

describe('mergeSources', () => {
  const lists = [
    {
      pluginId: 'a',
      pluginName: 'Site A',
      novels: [
        novel('Shadow Slave', '/a/1'),
        novel('Lord of Mysteries', '/a/2', 'a.jpg'),
      ],
    },
    {
      pluginId: 'b',
      pluginName: 'Site B',
      novels: [
        novel('Lord Of Mysteries (WN)', '/b/9'),
        novel('Solo Story', '/b/3'),
      ],
    },
  ];

  it('collapses the same novel from several sources into one entry', () => {
    const merged = mergeSources(lists);
    const lom = merged.find(item => item.key === 'lord of mysteries');
    expect(merged).toHaveLength(3);
    expect(lom?.sources.map(source => source.pluginId)).toEqual(['a', 'b']);
    expect(lom?.cover).toBe('a.jpg');
    expect(lom?.bestPosition).toBe(0);
    expect(lom?.name).toBe('Lord Of Mysteries (WN)');
  });

  it('counts a duplicate listing within one source once', () => {
    const merged = mergeSources([
      {
        pluginId: 'a',
        pluginName: 'A',
        novels: [novel('X', '/1'), novel('X', '/2')],
      },
    ]);
    expect(merged[0].sources).toHaveLength(1);
  });

  it('ranks browse by overlap, then position', () => {
    expect(rankBrowse(mergeSources(lists)).map(item => item.key)).toEqual([
      'lord of mysteries',
      'shadow slave',
      'solo story',
    ]);
  });

  it('ranks search by title match before overlap', () => {
    expect(rankSearch(mergeSources(lists), 'shadow slave')[0].key).toBe(
      'shadow slave',
    );
    expect(rankSearch(mergeSources(lists), 'mysteries')[0].key).toBe(
      'lord of mysteries',
    );
  });
});

describe('merge rules', () => {
  const lists = [
    {
      pluginId: 'a',
      pluginName: 'A',
      novels: [
        novel('Shadow Slave', '/a/1'),
        novel('Tales of Herding', '/a/2'),
      ],
    },
    {
      pluginId: 'b',
      pluginName: 'B',
      novels: [
        novel('Shadow Slave', '/b/1'),
        novel('Tales of Herding Gods', '/b/2'),
      ],
    },
  ];

  it('splits one source out of a title group', () => {
    const merged = mergeSources(lists, {
      aliases: {},
      splits: new Set([hitId('b', '/b/1')]),
    });
    const slaves = merged.filter(m => m.name === 'Shadow Slave');
    expect(slaves.map(m => m.sources.map(s => s.pluginId))).toEqual([
      ['a'],
      ['b'],
    ]);
    // A split group still ranks by its title.
    expect(rankSearch(merged, 'shadow slave')[1].name).toBe('Shadow Slave');
  });

  it('merges two titles, following chains', () => {
    const merged = mergeSources(lists, {
      aliases: {
        'tales of herding': 'x',
        x: 'tales of herding gods',
      },
      splits: new Set(),
    });
    expect(merged).toHaveLength(2);
    expect(
      merged.find(m => m.key === 'tales of herding gods')?.sources,
    ).toHaveLength(2);
  });

  it('survives a cycle in saved aliases', () => {
    const merged = mergeSources(lists, {
      aliases: { 'shadow slave': 'loop', loop: 'shadow slave' },
      splits: new Set(),
    });
    expect(merged.length).toBeGreaterThan(0);
  });

  it('attaches extra hits to existing groups only', () => {
    const merged = mergeSources(lists);
    const out = attachToExisting(merged, {
      pluginId: 'lncrawl',
      pluginName: 'lncrawl',
      novels: [novel('Shadow Slave (MTL)', 'L1'), novel('Only Here', 'L2')],
    });
    expect(out).toHaveLength(merged.length);
    expect(
      out.find(m => m.key === 'shadow slave')?.sources.map(s => s.pluginId),
    ).toEqual(['a', 'b', 'lncrawl']);
    expect(merged.find(m => m.key === 'shadow slave')?.sources).toHaveLength(2);
  });
});

describe('runPool', () => {
  it('limits concurrency, survives failures and honours stop', async () => {
    let running = 0;
    let peak = 0;
    const done: number[] = [];
    await runPool([1, 2, 3, 4, 5, 6], 2, async n => {
      running++;
      peak = Math.max(peak, running);
      await new Promise(resolve => setTimeout(resolve, 5));
      running--;
      if (n === 3) {
        throw new Error('source down');
      }
      done.push(n);
    });
    expect(peak).toBe(2);
    expect(done.sort()).toEqual([1, 2, 4, 5, 6]);

    const started: number[] = [];
    await runPool(
      [1, 2, 3, 4],
      1,
      async n => {
        started.push(n);
      },
      () => started.length >= 2,
    );
    expect(started).toEqual([1, 2]);
  });
});
