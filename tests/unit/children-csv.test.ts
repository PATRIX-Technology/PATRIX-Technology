import { describe, expect, it } from 'vitest';
import { MAX_CSV_IMPORT_ROWS, parseChildrenCsv, parseCsv } from '@/lib/domain/children';

describe('parseCsv', () => {
  it('parses simple rows', () => {
    expect(parseCsv('a,b,c\n1,2,3')).toEqual([
      ['a', 'b', 'c'],
      ['1', '2', '3'],
    ]);
  });

  it('handles quoted fields containing commas', () => {
    expect(parseCsv('name,note\n"Doe, Jane",hello')).toEqual([
      ['name', 'note'],
      ['Doe, Jane', 'hello'],
    ]);
  });

  it('handles escaped quotes inside quoted fields', () => {
    expect(parseCsv('name\n"She said ""hi"""')).toEqual([['name'], ['She said "hi"']]);
  });

  it('drops fully blank lines', () => {
    expect(parseCsv('a,b\n\n1,2\n')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });
});

describe('parseChildrenCsv', () => {
  it('reports a header error when required columns are missing', () => {
    const { headerError } = parseChildrenCsv('name,age\nMaya,4');
    expect(headerError).toMatch(/first_name/);
  });

  it('reports a header error when nationality is missing', () => {
    const { headerError } = parseChildrenCsv(
      'first_name,pronoun,class_name,preferred_language\nMaya,she,Sunflower,en',
    );
    expect(headerError).toMatch(/nationality/);
  });

  it('parses a well-formed row', () => {
    const { results, headerError } = parseChildrenCsv(
      'first_name,pronoun,nationality,class_name,preferred_language\nMaya,she,emirati,Sunflower,en',
    );
    expect(headerError).toBeUndefined();
    expect(results).toHaveLength(1);
    expect(results[0]!.data).toMatchObject({
      firstName: 'Maya',
      pronoun: 'she',
      nationality: 'emirati',
      className: 'Sunflower',
      preferredLanguage: 'en',
    });
  });

  it('normalizes loose pronoun, nationality, and language spellings', () => {
    const { results } = parseChildrenCsv(
      'first_name,arabic_first_name,pronoun,nationality,class_name,preferred_language\nZayd,زيد,Male,UAE,Starfish,Arabic',
    );
    expect(results[0]!.data).toMatchObject({ pronoun: 'he', nationality: 'emirati', preferredLanguage: 'ar' });
  });

  it('flags a row with an unrecognized pronoun as an error rather than guessing', () => {
    const { results } = parseChildrenCsv(
      'first_name,pronoun,nationality,class_name,preferred_language\nRami,unspecified,other,,en',
    );
    expect(results[0]!.data).toBeUndefined();
    expect(results[0]!.errors).toBeDefined();
    expect(results[0]!.errors![0]).toMatch(/pronoun/i);
  });

  it('flags a row with a blank pronoun cell as an error', () => {
    const { results } = parseChildrenCsv(
      'first_name,pronoun,nationality,class_name,preferred_language\nRami,,other,,en',
    );
    expect(results[0]!.data).toBeUndefined();
    expect(results[0]!.errors).toBeDefined();
  });

  it('flags a row with an unrecognized nationality as an error rather than guessing', () => {
    const { results } = parseChildrenCsv(
      'first_name,pronoun,nationality,class_name,preferred_language\nRami,he,Atlantean,,en',
    );
    expect(results[0]!.data).toBeUndefined();
    expect(results[0]!.errors).toBeDefined();
    expect(results[0]!.errors![0]).toMatch(/nationality/i);
  });

  it('flags a row with a blank nationality cell as an error', () => {
    const { results } = parseChildrenCsv(
      'first_name,pronoun,nationality,class_name,preferred_language\nRami,he,,,en',
    );
    expect(results[0]!.data).toBeUndefined();
    expect(results[0]!.errors).toBeDefined();
    expect(results[0]!.errors![0]).toMatch(/nationality/i);
  });

  it('accepts "other" for a nationality not in the recognized list', () => {
    const { results } = parseChildrenCsv(
      'first_name,pronoun,nationality,class_name,preferred_language\nRami,he,other,,en',
    );
    expect(results[0]!.data).toMatchObject({ nationality: 'other' });
  });

  it('flags a row with an empty first name', () => {
    const { results } = parseChildrenCsv(
      'first_name,pronoun,nationality,class_name,preferred_language\n,she,emirati,Sunflower,en',
    );
    expect(results[0]!.errors).toBeDefined();
    expect(results[0]!.data).toBeUndefined();
  });

  it('flags a first name containing digits', () => {
    const { results } = parseChildrenCsv(
      'first_name,pronoun,nationality,class_name,preferred_language\nMaya2,she,emirati,,en',
    );
    expect(results[0]!.errors?.[0]).toMatch(/numbers/);
  });

  it('reports the empty-file case explicitly', () => {
    const { headerError } = parseChildrenCsv('');
    expect(headerError).toMatch(/empty/i);
  });

  it('defaults bilingual to false when the optional column is absent', () => {
    const { results } = parseChildrenCsv(
      'first_name,pronoun,nationality,class_name,preferred_language\nMaya,she,emirati,Sunflower,en',
    );
    expect(results[0]!.data).toMatchObject({ bilingualStories: false });
  });

  it('reads the optional bilingual column with loose yes/true/both spellings', () => {
    const { results } = parseChildrenCsv(
      'first_name,arabic_first_name,pronoun,nationality,class_name,preferred_language,bilingual\nMaya,مايا,she,emirati,Sunflower,en,yes\nZayd,زيد,he,emirati,Starfish,en,Both\nRami,,he,emirati,Starfish,en,no',
    );
    expect(results[0]!.data).toMatchObject({ bilingualStories: true });
    expect(results[1]!.data).toMatchObject({ bilingualStories: true });
    expect(results[2]!.data).toMatchObject({ bilingualStories: false });
  });

  describe('Arabic first name is required when Arabic is in play', () => {
    it('flags a row as an error when preferred_language is "ar" and arabic_first_name is blank', () => {
      const { results } = parseChildrenCsv(
        'first_name,pronoun,nationality,class_name,preferred_language\nZayd,he,emirati,Starfish,ar',
      );
      expect(results[0]!.data).toBeUndefined();
      expect(results[0]!.errors).toBeDefined();
      expect(results[0]!.errors![0]).toMatch(/arabic first name/i);
    });

    it('flags a row as an error when bilingual is "yes" and arabic_first_name is blank, even if preferred_language is "en"', () => {
      const { results } = parseChildrenCsv(
        'first_name,pronoun,nationality,class_name,preferred_language,bilingual\nZayd,he,emirati,Starfish,en,yes',
      );
      expect(results[0]!.data).toBeUndefined();
      expect(results[0]!.errors).toBeDefined();
      expect(results[0]!.errors![0]).toMatch(/arabic first name/i);
    });

    it('does not require arabic_first_name when preferred_language is "en" and bilingual is "no"/absent', () => {
      const { results } = parseChildrenCsv(
        'first_name,pronoun,nationality,class_name,preferred_language\nMaya,she,emirati,Sunflower,en',
      );
      expect(results[0]!.errors).toBeUndefined();
      expect(results[0]!.data).toMatchObject({ firstName: 'Maya' });
    });

    it('accepts a row when preferred_language is "ar" and arabic_first_name is provided', () => {
      const { results } = parseChildrenCsv(
        'first_name,arabic_first_name,pronoun,nationality,class_name,preferred_language\nZayd,زيد,he,emirati,Starfish,ar',
      );
      expect(results[0]!.errors).toBeUndefined();
      expect(results[0]!.data).toMatchObject({ firstName: 'Zayd', arabicFirstName: 'زيد', preferredLanguage: 'ar' });
    });
  });

  it('reads optional last_name/arabic_first_name/arabic_last_name columns when present', () => {
    const { results, headerError } = parseChildrenCsv(
      'first_name,last_name,arabic_first_name,arabic_last_name,pronoun,nationality,class_name,preferred_language\nHala,Al Mansoori,هالة,المنصوري,she,emirati,Sunflower,ar',
    );
    expect(headerError).toBeUndefined();
    expect(results[0]!.data).toMatchObject({
      firstName: 'Hala',
      lastName: 'Al Mansoori',
      arabicFirstName: 'هالة',
      arabicLastName: 'المنصوري',
    });
  });

  it('does not require last_name/arabic_first_name/arabic_last_name columns at all', () => {
    const { results, headerError } = parseChildrenCsv(
      'first_name,pronoun,nationality,class_name,preferred_language\nMaya,she,emirati,Sunflower,en',
    );
    expect(headerError).toBeUndefined();
    expect(results[0]!.data?.lastName).toBeUndefined();
    expect(results[0]!.data?.arabicFirstName).toBeUndefined();
    expect(results[0]!.data?.arabicLastName).toBeUndefined();
  });

  it('rejects a file with more rows than MAX_CSV_IMPORT_ROWS, before inserting anything', () => {
    const header = 'first_name,pronoun,nationality,class_name,preferred_language';
    const rows = Array.from({ length: MAX_CSV_IMPORT_ROWS + 1 }, (_, i) => `Child${i},she,emirati,Room,en`);
    const { results, headerError } = parseChildrenCsv([header, ...rows].join('\n'));
    expect(headerError).toMatch(new RegExp(`${MAX_CSV_IMPORT_ROWS}-row limit`));
    expect(results).toHaveLength(0);
  });

  it('accepts a file with exactly MAX_CSV_IMPORT_ROWS rows', () => {
    const header = 'first_name,pronoun,nationality,class_name,preferred_language';
    const rows = Array.from({ length: MAX_CSV_IMPORT_ROWS }, (_, i) => `Child${i},she,emirati,Room,en`);
    const { results, headerError } = parseChildrenCsv([header, ...rows].join('\n'));
    expect(headerError).toBeUndefined();
    expect(results).toHaveLength(MAX_CSV_IMPORT_ROWS);
  });
});
