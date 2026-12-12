import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';

export const DEFAULT_OTP_MESSAGE_TEMPLATE =
  'کد ورود شما به اشراق:{otp}\nwww.masalname.ir';

export function renderOtpMessage(template: string, code: string): string {
  const normalized = template.trim() || DEFAULT_OTP_MESSAGE_TEMPLATE;
  if (/\{otp\}/i.test(normalized)) {
    return normalized.replace(/\{otp\}/gi, code);
  }
  return `${normalized}\n${code}`;
}

export interface BaleSettings {
  botToken: string;
  botUsername: string;
  webhookSecret: string;
  otpMessageTemplate: string;
}

export class BaleSettingsRepository {
  private readonly db: DatabaseSync;

  constructor(
    filePath =
      process.env.BALE_SETTINGS_DB_PATH?.trim() ||
      path.resolve(process.cwd(), 'data', 'bale.sqlite')
  ) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    this.db = new DatabaseSync(filePath);
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS bale_settings (
        setting_key TEXT PRIMARY KEY,
        setting_value TEXT NOT NULL DEFAULT ''
      );
    `);
    const insert = this.db.prepare(
      'INSERT OR IGNORE INTO bale_settings (setting_key, setting_value) VALUES (?, ?)'
    );
    insert.run('botToken', process.env.BALE_BOT_TOKEN?.trim() || '');
    insert.run('botUsername', process.env.BALE_BOT_USERNAME?.trim() || '');
    insert.run('webhookSecret', process.env.BALE_WEBHOOK_SECRET?.trim() || '');
    insert.run(
      'otpMessageTemplate',
      process.env.OTP_MESSAGE_TEMPLATE?.trim() || DEFAULT_OTP_MESSAGE_TEMPLATE
    );
  }

  get(): BaleSettings {
    const rows = this.db
      .prepare('SELECT setting_key, setting_value FROM bale_settings')
      .all() as Array<{ setting_key: string; setting_value: string }>;
    const values = new Map(rows.map((row) => [row.setting_key, row.setting_value]));
    return {
      botToken: values.get('botToken') || '',
      botUsername: values.get('botUsername') || '',
      webhookSecret: values.get('webhookSecret') || '',
      otpMessageTemplate:
        values.get('otpMessageTemplate')?.trim() || DEFAULT_OTP_MESSAGE_TEMPLATE,
    };
  }

  save(patch: Partial<BaleSettings>): BaleSettings {
    const current = this.get();
    const next: BaleSettings = {
      botToken: patch.botToken?.trim() ?? current.botToken,
      botUsername: patch.botUsername?.trim().replace(/^@/, '') ?? current.botUsername,
      webhookSecret: patch.webhookSecret?.trim() ?? current.webhookSecret,
      otpMessageTemplate:
        patch.otpMessageTemplate !== undefined
          ? patch.otpMessageTemplate.trim() || DEFAULT_OTP_MESSAGE_TEMPLATE
          : current.otpMessageTemplate,
    };
    const update = this.db.prepare(
      `INSERT INTO bale_settings (setting_key, setting_value) VALUES (?, ?)
       ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value`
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

let repository: BaleSettingsRepository | null = null;

export function getBaleSettingsRepository(): BaleSettingsRepository {
  if (!repository) repository = new BaleSettingsRepository();
  return repository;
}

export function closeBaleSettingsRepository(): void {
  repository?.close();
  repository = null;
}
