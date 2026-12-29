import {
  isSubsequence,
  matchesTextQuery,
  normalizeSearchText,
  pinyinForms,
  secondaryMatchTier,
  textMatchTier,
} from '../pinyin-search';

describe('normalizeSearchText', () => {
  it('folds case, spacing, hyphens, underscores and ü', () => {
    expect(normalizeSearchText('Dai-Ma_Zhu Shou')).toBe('daimazhushou');
    expect(normalizeSearchText('LÜ')).toBe('lv');
    expect(normalizeSearchText('ＤＭ')).toBe('dm');
  });
});

describe('pinyinForms', () => {
  it('builds full pinyin and initials for Chinese names', () => {
    expect(pinyinForms('代码助手')).toEqual({ full: 'daimazhushou', initials: 'dmzs' });
  });

  it('keeps Latin text searchable as itself', () => {
    expect(pinyinForms('Ops Bot')).toEqual({ full: 'opsbot', initials: 'opsbot' });
  });

  it('mixes Chinese and Latin', () => {
    const forms = pinyinForms('AI助手');
    expect(forms.full).toBe('aizhushou');
    expect(forms.initials).toBe('aizs');
  });
});

describe('textMatchTier', () => {
  it('ranks exact over prefix over initials over full pinyin', () => {
    expect(textMatchTier('代码助手', '代码助手')).toBe(0);
    expect(textMatchTier('代码助手', '代码')).toBe(1);
    expect(textMatchTier('代码助手', 'dm')).toBe(2);
    expect(textMatchTier('代码助手', 'dmzs')).toBe(2);
    expect(textMatchTier('代码助手', 'daima')).toBe(3);
  });

  it('ranks substrings below prefixes and pinyin substrings below those', () => {
    expect(textMatchTier('代码助手', '助手')).toBe(4);
    expect(textMatchTier('代码助手', 'mz')).toBe(5);
    expect(textMatchTier('代码助手', 'zhushou')).toBe(5);
  });

  it('falls back to in-order fuzzy characters for 2+ character queries', () => {
    expect(textMatchTier('代码助手', 'dz')).toBe(7);
    expect(textMatchTier('Data Analyst', 'dta')).toBe(7);
    expect(textMatchTier('代码助手', 'q')).toBeNull();
    // A single character still matches as a plain substring.
    expect(textMatchTier('代码助手', 'z')).toBe(5);
  });

  it('returns null when nothing matches', () => {
    expect(textMatchTier('代码助手', 'yunwei')).toBeNull();
    expect(matchesTextQuery('代码助手', 'yunwei')).toBe(false);
    expect(matchesTextQuery('代码助手', '')).toBe(true);
  });
});

describe('secondaryMatchTier', () => {
  it('matches description substrings and pinyin at tier 6 only', () => {
    expect(secondaryMatchTier('写代码、查问题', '代码')).toBe(6);
    expect(secondaryMatchTier('写代码、查问题', 'daima')).toBe(6);
    expect(secondaryMatchTier('写代码、查问题', 'xdm')).toBe(6);
    expect(secondaryMatchTier('写代码、查问题', 'xq')).toBeNull();
  });
});

describe('isSubsequence', () => {
  it('requires in-order characters', () => {
    expect(isSubsequence('dm', 'dmzs')).toBe(true);
    expect(isSubsequence('md', 'dmzs')).toBe(false);
    expect(isSubsequence('', 'dmzs')).toBe(true);
  });
});
