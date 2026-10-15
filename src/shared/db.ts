import Dexie, { type EntityTable } from 'dexie';
import type { FeedEvent, GdprArchiveSummary, SettingRow, ShadowProfile } from './types';

/**
 * Unified local store — the single source of truth for Live, Simulation and
 * History modes. Nothing in here ever leaves the browser.
 */
export class GetDiffDB extends Dexie {
  events!: EntityTable<FeedEvent, 'id'>;
  profiles!: EntityTable<ShadowProfile, 'id'>;
  archives!: EntityTable<GdprArchiveSummary, 'id'>;
  settings!: EntityTable<SettingRow, 'key'>;

  constructor() {
    super('getdiff');
    this.version(1).stores({
      events: '++id, sessionId, ts, platform, source, sponsored',
      profiles: '++id, sessionId, ts, engine',
      archives: '++id, importedAt, platform',
      settings: 'key',
    });
  }
}

export const db = new GetDiffDB();

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const row = await db.settings.get(key);
  return row === undefined ? fallback : (row.value as T);
}

export async function setSetting<T>(key: string, value: T): Promise<void> {
  await db.settings.put({ key, value });
}

/** Wipe all live/simulated session data (keeps archives + settings). */
export async function clearLiveData(): Promise<void> {
  await db.transaction('rw', db.events, db.profiles, async () => {
    await db.events.clear();
    await db.profiles.clear();
  });
}
