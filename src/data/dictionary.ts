import { importDatabaseFromAssetAsync, openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';

import english from '../../assets/dictionary/english.db';
import { type DictionaryEntry, lookUp } from '../services/dictionary';

/** Raise the number when the dictionary changes, so that phones copy the new one. */
const NAME = 'english-1.db';

let database: Promise<SQLiteDatabase> | null = null;

const open = async (forceOverwrite: boolean) => {
  await importDatabaseFromAssetAsync(NAME, { assetId: english, forceOverwrite });
  return openDatabaseAsync(NAME);
};

/** Looks a word up in the dictionary that comes with the app. Empty if it isn't there. */
export async function define(text: string): Promise<DictionaryEntry[]> {
  const search = async (forceOverwrite = false) => {
    const sqlite = await (database ??= open(forceOverwrite));
    return lookUp((sql, params) => sqlite.getAllAsync(sql, params), text);
  };
  try {
    return await search();
  } catch (error) {
    // The first copy may have been cut short, by a full phone for example.
    console.warn('Copying the dictionary again', error);
    await database?.then((sqlite) => sqlite.closeAsync()).catch(() => {});
    database = null;
    try {
      return await search(true);
    } catch (again) {
      database = null;
      throw again;
    }
  }
}
