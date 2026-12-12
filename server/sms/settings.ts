import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';

export interface TsmsSettings {
  username: string;
  password: string;
  sender: string;
}

export class TsmsSettingsRepository {
  private readonly db: DatabaseSync;

  constructor(filePath = path.resolve(process.cwd(), 'data', 'tsms.sqlite')) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    this.db = new DatabaseSync(filePath);
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS tsms_settings (
        setting_key TEXT PRIMARY KEY,
        setting_value TEXT NOT NULL DEFAULT ''
      );
    `);
    const insert = this.db.prepare(
      'INSERT OR IGNORE INTO tsms_settings (setting_key, setting_value) VALUES (?, ?)'
    );
    insert.run('username', process.env.TSMS_USERNAME?.trim() || '');
    insert.run('password', process.env.TSMS_PASSWORD?.trim() || '');
    insert.run('sender', process.env.TSMS_SENDER?.trim() || '');
  }

  get(): TsmsSettings {
    const rows = this.db.prepare('SELECT setting_key, setting_value FROM tsms_settings').all() as Array<{
      setting_key: string;
      setting_value: string;
    }>;
    const values = new Map(rows.map((row) => [row.setting_key, row.setting_value]));
    return {
      username: values.get('username') || '',
      password: values.get('password') || '',
      sender: values.get('sender') || '',
    };
  }

  save(patch: Partial<TsmsSettings>): TsmsSettings {
    const current = this.get();
    const next: TsmsSettings = {
      username: patch.username?.trim() ?? current.username,
      password: patch.password?.trim() ?? current.password,
      sender: patch.sender?.trim() ?? current.sender,
    };
    const update = this.db.prepare(
      'INSERT INTO tsms_settings (setting_key, setting_value) VALUES (?, ?) ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value'
    );
    this.db.exec('BEGIN IMMEDIATE');
    try {
      for (const [key, value] of Object.entries(next)) update.run(key, value);
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
    return next;
  }

  close(): void {
    this.db.close();
  }
}

let repository: TsmsSettingsRepository | null = null;

export function getTsmsSettingsRepository(): TsmsSettingsRepository {
  if (!repository) repository = new TsmsSettingsRepository();
  return repository;
}

export function closeTsmsSettingsRepository(): void {
  repository?.close();
  repository = null;
}
