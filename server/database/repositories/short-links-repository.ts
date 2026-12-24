import crypto from 'crypto';
import type { DatabaseSync } from 'node:sqlite';

export class ShortLinksRepository {
  constructor(private readonly db: DatabaseSync) {}

  public createOrGetShortLink(targetUrl: string): string {
    const cleanTarget = String(targetUrl || '').trim();
    if (!cleanTarget) return '';
    const existing = this.db
      .prepare('SELECT code FROM short_links WHERE target_url = ? LIMIT 1')
      .get(cleanTarget) as { code?: string } | undefined;
    if (existing?.code) return existing.code;

    const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
    for (let attempt = 0; attempt < 10; attempt++) {
      const bytes = crypto.randomBytes(6);
      let code = '';
      for (let i = 0; i < 6; i++) {
        code += alphabet[bytes[i] % alphabet.length];
      }
      const collision = this.db
        .prepare('SELECT code FROM short_links WHERE code = ?')
        .get(code);
      if (!collision) {
        this.db
          .prepare(
            'INSERT INTO short_links (code, target_url, clicks, created_at) VALUES (?, ?, 0, ?)'
          )
          .run(code, cleanTarget, new Date().toISOString());
        return code;
      }
    }
    const fallback = crypto.randomBytes(4).toString('hex');
    this.db
      .prepare(
        'INSERT OR REPLACE INTO short_links (code, target_url, clicks, created_at) VALUES (?, ?, 0, ?)'
      )
      .run(fallback, cleanTarget, new Date().toISOString());
    return fallback;
  }

  public resolveShortLink(code: string): string | null {
    const clean = String(code || '').trim().toLowerCase();
    if (!/^[a-z0-9_-]{4,16}$/.test(clean)) return null;
    const row = this.db
      .prepare('SELECT target_url FROM short_links WHERE code = ?')
      .get(clean) as { target_url?: string } | undefined;
    if (!row?.target_url) return null;
    this.db.prepare('UPDATE short_links SET clicks = clicks + 1 WHERE code = ?').run(clean);
    return row.target_url;
  }
}
