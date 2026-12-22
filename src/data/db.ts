import { drizzle } from 'drizzle-orm/sqlite-proxy';
import { openDatabaseAsync, type SQLiteBindValue } from 'expo-sqlite';

import { createRepository, type Repository } from './repository';
import { migrations } from './schema';

async function open(): Promise<Repository> {
  const sqlite = await openDatabaseAsync('aklat.db');
  await sqlite.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const row = await sqlite.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  for (let version = row?.user_version ?? 0; version < migrations.length; version++) {
    await sqlite.withTransactionAsync(async () => {
      await sqlite.execAsync(migrations[version]);
      await sqlite.execAsync(`PRAGMA user_version = ${version + 1}`);
    });
  }

  // Drizzle's own Expo driver runs queries synchronously, which blocks the screen.
  const db = drizzle(async (query, params: SQLiteBindValue[], method) => {
    if (method === 'run') {
      await sqlite.runAsync(query, params);
      return { rows: [] };
    }
    const statement = await sqlite.prepareAsync(query);
    try {
      const result = await statement.executeForRawResultAsync(params);
      return { rows: await result.getAllAsync() };
    } finally {
      await statement.finalizeAsync();
    }
  });
  return createRepository(db);
}

let repository: Promise<Repository> | null = null;
export const getRepository = () => (repository ??= open());
