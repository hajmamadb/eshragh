import { DatabaseSync } from 'node:sqlite';
import { openDatabase } from '../database/unified';

export interface BaleLoginApproval {
  token: string;
  phone: string;
  chatId: string;
  expiresAt: number;
  approved: boolean;
  traceId?: string;
}

interface BaleLoginApprovalRow {
  token: string;
  phone: string;
  chat_id: string;
  expires_at: number;
  approved: number;
  trace_id: string | null;
}

export class BaleLoginApprovalRepository {
  private readonly db: DatabaseSync;

  constructor(filePath?: string) {
    this.db = openDatabase(filePath);
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS bale_login_approvals (
        token TEXT PRIMARY KEY,
        phone TEXT NOT NULL,
        chat_id TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        approved INTEGER NOT NULL DEFAULT 0,
        trace_id TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_bale_login_approvals_phone
        ON bale_login_approvals(phone);
      CREATE INDEX IF NOT EXISTS idx_bale_login_approvals_expiration
        ON bale_login_approvals(expires_at);
    `);
  }

  save(approval: BaleLoginApproval): void {
    this.db
      .prepare(
        `INSERT INTO bale_login_approvals
          (token, phone, chat_id, expires_at, approved, trace_id)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        approval.token,
        approval.phone,
        approval.chatId,
        approval.expiresAt,
        approval.approved ? 1 : 0,
        approval.traceId ?? null
      );
  }

  get(token: string): BaleLoginApproval | null {
    const row = this.db
      .prepare(
        `SELECT token, phone, chat_id, expires_at, approved, trace_id
         FROM bale_login_approvals WHERE token = ?`
      )
      .get(token) as BaleLoginApprovalRow | undefined;
    return row
      ? {
          token: row.token,
          phone: row.phone,
          chatId: row.chat_id,
          expiresAt: row.expires_at,
          approved: row.approved === 1,
          ...(row.trace_id ? { traceId: row.trace_id } : {}),
        }
      : null;
  }

  delete(token: string): void {
    this.db.prepare('DELETE FROM bale_login_approvals WHERE token = ?').run(token);
  }

  deleteForPhone(phone: string): void {
    this.db.prepare('DELETE FROM bale_login_approvals WHERE phone = ?').run(phone);
  }

  approve(token: string, now: number): boolean {
    const result = this.db
      .prepare(
        `UPDATE bale_login_approvals SET approved = 1
         WHERE token = ? AND expires_at > ?`
      )
      .run(token, now);
    return Number(result.changes) > 0;
  }

  consume(token: string, now: number): {
    status: 'pending' | 'approved' | 'expired';
    phone?: string;
  } {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const approval = this.get(token);
      if (!approval || approval.expiresAt <= now) {
        this.delete(token);
        this.db.exec('COMMIT');
        return { status: 'expired' };
      }
      if (!approval.approved) {
        this.db.exec('COMMIT');
        return { status: 'pending' };
      }
      this.delete(token);
      this.db.exec('COMMIT');
      return { status: 'approved', phone: approval.phone };
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  close(): void {
    this.db.close();
  }
}

let repository: BaleLoginApprovalRepository | null = null;

export function getBaleLoginApprovalRepository(): BaleLoginApprovalRepository {
  if (!repository) repository = new BaleLoginApprovalRepository();
  return repository;
}

export function closeBaleLoginApprovalRepository(): void {
  repository?.close();
  repository = null;
}
