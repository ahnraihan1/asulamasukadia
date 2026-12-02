import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  AccountHistoryDisposition,
  AccountHistoryRecord,
  AccountHistorySource,
  db,
} from '../db/index.js';
import { CredentialVault, EncryptedEnvelope } from '../vault/credentialVault.js';

export interface AccountHistoryItemDTO {
  id: string;
  robloxUsername: string;
  robloxUserId: string | null;
  disposition: AccountHistoryDisposition;
  source: AccountHistorySource;
  recipient: string | null;
  actor: string | null;
  notes: string | null;
  occurredAt: string;
  hasCredential: boolean;
}

export interface AccountHistorySummaryDTO {
  total: number;
  soldCount: number;
  replaceCount: number;
  takenVaultCount: number;
  takenDiscordCount: number;
  clearedCount: number;
  deletedCount: number;
}

export interface RecordAccountHistoryInput {
  robloxUsername: string;
  robloxUserId?: string | null;
  credentialId?: string | null;
  rawFormattedPayload?: string | null;
  disposition: AccountHistoryDisposition;
  source: AccountHistorySource;
  recipient?: string | null;
  actor?: string | null;
  notes?: string | null;
  occurredAt?: string | null;
  botItemKey?: string | null;
}

export class AccountHistoryService {
  private static lastBackfillStamp = new Map<string, string>();

  public static resolveBotDbPath(customPath?: string): string {
    if (customPath && customPath.trim()) {
      return path.resolve(customPath.trim());
    }
    const fromEnv = (process.env.DISCORD_BOT_DB_PATH || '').trim();
    if (fromEnv) {
      return path.resolve(fromEnv);
    }
    return path.resolve(process.cwd(), 'discord-store-bot', 'data', 'store.sqlite');
  }

  public static resolveActorName(userId?: string | null): string | null {
    if (!userId) return null;
    try {
      const row = db.raw
        .prepare('SELECT username FROM users WHERE id = ?')
        .get(userId) as { username: string } | undefined;
      return row?.username ?? null;
    } catch {
      return null;
    }
  }

  public static recordEntries(entries: RecordAccountHistoryInput[]): number {
    if (!Array.isArray(entries) || entries.length === 0) return 0;
    const now = new Date().toISOString();
    let inserted = 0;

    db.transaction(() => {
      const stmt = db.raw.prepare(`
        INSERT OR IGNORE INTO account_history (
          id, roblox_username, roblox_user_id, credential_id, formatted_credential_enc,
          disposition, source, recipient, actor, notes, occurred_at, bot_item_key
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const entry of entries) {
        const username = String(entry.robloxUsername || '').trim();
        if (!username) continue;

        let encryptedPayloadJson: string | null = null;
        if (!entry.credentialId && entry.rawFormattedPayload && entry.rawFormattedPayload.trim()) {
          encryptedPayloadJson = JSON.stringify(
            CredentialVault.encryptSecret(entry.rawFormattedPayload.trim())
          );
        }

        const res = stmt.run(
          crypto.randomUUID(),
          username,
          entry.robloxUserId ?? null,
          entry.credentialId ?? null,
          encryptedPayloadJson,
          entry.disposition,
          entry.source,
          entry.recipient ?? null,
          entry.actor ?? null,
          entry.notes ?? null,
          entry.occurredAt || now,
          entry.botItemKey ?? null
        );
        inserted += Number(res.changes ?? 0);
      }
    });

    return inserted;
  }

  /**
   * Imports any SOLD / REPLACE items present in local `discord-store-bot/data/store.sqlite`
   * that are not yet recorded in `account_history`, so historical Discord sales and `/replace`
   * entries appear immediately in the website history table.
   */
  public static backfillFromLocalBotDb(customBotDbPath?: string, force = false): number {
    const botDbPath = this.resolveBotDbPath(customBotDbPath);
    if (!fs.existsSync(botDbPath)) return 0;

    const readStamp = (): string => {
      let dbStat = '0:0';
      let walStat = '0:0';
      try {
        const s = fs.statSync(botDbPath);
        dbStat = `${s.mtimeMs}:${s.size}`;
      } catch {
        // ignore
      }
      try {
        const ws = fs.statSync(`${botDbPath}-wal`);
        walStat = `${ws.mtimeMs}:${ws.size}`;
      } catch {
        // ignore
      }
      return `${dbStat}|${walStat}`;
    };

    const stamp = readStamp();
    if (!force && this.lastBackfillStamp.get(botDbPath) === stamp) {
      return 0;
    }

    let soldRows: Array<{
      id: number;
      payload: string;
      sold_to_user_id: string | null;
      sold_at: string | null;
      reserved_by_order_id: string | null;
      created_at: string;
    }> = [];

    try {
      const botDb = new DatabaseSync(botDbPath);
      try {
        botDb.exec('PRAGMA busy_timeout = 5000;');
        const cols = botDb
          .prepare('PRAGMA table_info(stock_items)')
          .all() as Array<{ name: string }>;
        const colNames = new Set(cols.map((c) => c.name));
        if (!colNames.has('payload') || !colNames.has('status')) {
          return 0;
        }
        const selectSoldTo = colNames.has('sold_to_user_id') ? 'sold_to_user_id' : 'NULL AS sold_to_user_id';
        const selectSoldAt = colNames.has('sold_at') ? 'sold_at' : 'NULL AS sold_at';
        const selectOrder = colNames.has('reserved_by_order_id')
          ? 'reserved_by_order_id'
          : 'NULL AS reserved_by_order_id';
        const selectCreated = colNames.has('created_at') ? 'created_at' : 'NULL AS created_at';

        soldRows = botDb
          .prepare(
            `SELECT id, payload, ${selectSoldTo}, ${selectSoldAt}, ${selectOrder}, ${selectCreated}
             FROM stock_items
             WHERE status = 'SOLD'
             ORDER BY id ASC`
          )
          .all() as typeof soldRows;
      } finally {
        botDb.close();
      }
    } catch {
      return 0;
    }

    if (soldRows.length === 0) {
      this.lastBackfillStamp.set(botDbPath, stamp);
      return 0;
    }

    const existingKeys = new Set(
      (
        db.raw
          .prepare('SELECT bot_item_key FROM account_history WHERE bot_item_key IS NOT NULL')
          .all() as Array<{ bot_item_key: string }>
      ).map((r) => r.bot_item_key)
    );

    const existingSoldUsernames = new Set(
      (
        db.raw
          .prepare(
            "SELECT LOWER(roblox_username) AS uname FROM account_history WHERE disposition IN ('SOLD', 'REPLACE')"
          )
          .all() as Array<{ uname: string }>
      ).map((r) => r.uname)
    );

    const toInsert: RecordAccountHistoryInput[] = [];
    for (const row of soldRows) {
      const botItemKey = `bot_sold:${row.id}`;
      if (existingKeys.has(botItemKey)) continue;

      const trimmedPayload = String(row.payload || '').trim();
      if (!trimmedPayload) continue;
      const colonIdx = trimmedPayload.indexOf(':');
      const username = (colonIdx > 0 ? trimmedPayload.slice(0, colonIdx) : trimmedPayload).trim();
      if (!username) continue;
      if (existingSoldUsernames.has(username.toLowerCase())) continue;

      const rawSoldTo = String(row.sold_to_user_id || '').trim();
      const isReplace = rawSoldTo.startsWith('REPLACE:');
      const recipient = isReplace
        ? rawSoldTo.slice('REPLACE:'.length).trim() || null
        : rawSoldTo || null;
      const disposition: AccountHistoryDisposition = isReplace ? 'REPLACE' : 'SOLD';
      const notes = isReplace
        ? 'Warranty replacement via Discord /replace'
        : row.reserved_by_order_id
          ? `Discord Order ${row.reserved_by_order_id}`
          : 'Sold via Discord Store Bot';

      toInsert.push({
        robloxUsername: username,
        rawFormattedPayload: trimmedPayload,
        disposition,
        source: 'BOT_DISCORD',
        recipient,
        actor: 'discord-bot',
        notes,
        occurredAt: row.sold_at || row.created_at || new Date().toISOString(),
        botItemKey,
      });
      existingKeys.add(botItemKey);
      existingSoldUsernames.add(username.toLowerCase());
    }

    const added = this.recordEntries(toInsert);
    this.lastBackfillStamp.set(botDbPath, readStamp());
    return added;
  }

  private static formatRecordCredential(row: {
    roblox_username: string;
    credential_id: string | null;
    formatted_credential_enc: string | null;
  }): string {
    if (row.credential_id) {
      return CredentialVault.formatAccountCredentialLine(row.roblox_username, row.credential_id);
    }
    if (row.formatted_credential_enc) {
      try {
        const env = JSON.parse(row.formatted_credential_enc) as EncryptedEnvelope;
        const decrypted = CredentialVault.decryptSecret(env).trim();
        if (decrypted) return decrypted;
      } catch {
        // fallback to username
      }
    }
    return row.roblox_username;
  }

  public static getSummary(): AccountHistorySummaryDTO {
    const row = db.raw
      .prepare(
        `SELECT
           COUNT(*) AS total,
           COALESCE(SUM(CASE WHEN disposition = 'SOLD' THEN 1 ELSE 0 END), 0) AS sold_cnt,
           COALESCE(SUM(CASE WHEN disposition = 'REPLACE' THEN 1 ELSE 0 END), 0) AS replace_cnt,
           COALESCE(SUM(CASE WHEN disposition = 'TAKEN_VAULT' THEN 1 ELSE 0 END), 0) AS taken_vault_cnt,
           COALESCE(SUM(CASE WHEN disposition = 'TAKEN_DISCORD' THEN 1 ELSE 0 END), 0) AS taken_discord_cnt,
           COALESCE(SUM(CASE WHEN disposition = 'CLEARED' THEN 1 ELSE 0 END), 0) AS cleared_cnt,
           COALESCE(SUM(CASE WHEN disposition = 'DELETED' THEN 1 ELSE 0 END), 0) AS deleted_cnt
         FROM account_history`
      )
      .get() as {
      total: number;
      sold_cnt: number;
      replace_cnt: number;
      taken_vault_cnt: number;
      taken_discord_cnt: number;
      cleared_cnt: number;
      deleted_cnt: number;
    };

    return {
      total: Number(row?.total ?? 0),
      soldCount: Number(row?.sold_cnt ?? 0),
      replaceCount: Number(row?.replace_cnt ?? 0),
      takenVaultCount: Number(row?.taken_vault_cnt ?? 0),
      takenDiscordCount: Number(row?.taken_discord_cnt ?? 0),
      clearedCount: Number(row?.cleared_cnt ?? 0),
      deletedCount: Number(row?.deleted_cnt ?? 0),
    };
  }

  public static listHistory(params?: {
    page?: number;
    limit?: number;
    search?: string;
    disposition?: string;
    source?: string;
    customBotDbPath?: string;
  }): {
    items: AccountHistoryItemDTO[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    summary: AccountHistorySummaryDTO;
  } {
    this.backfillFromLocalBotDb(params?.customBotDbPath);

    const page = Math.max(1, params?.page ?? 1);
    const limit = Math.max(1, Math.min(200, params?.limit ?? 25));
    const offset = (page - 1) * limit;

    const conditions: string[] = [];
    const values: Array<string | number> = [];

    if (params?.search && params.search.trim()) {
      const pat = `%${params.search.trim().toLowerCase()}%`;
      conditions.push(
        `(LOWER(roblox_username) LIKE ? OR LOWER(COALESCE(recipient, '')) LIKE ? OR LOWER(COALESCE(actor, '')) LIKE ? OR LOWER(COALESCE(notes, '')) LIKE ?)`
      );
      values.push(pat, pat, pat, pat);
    }

    if (params?.disposition && params.disposition !== 'ALL') {
      if (params.disposition === 'TAKEN') {
        conditions.push("disposition IN ('TAKEN_VAULT', 'TAKEN_DISCORD')");
      } else if (params.disposition === 'REMOVED') {
        conditions.push("disposition IN ('CLEARED', 'DELETED')");
      } else {
        conditions.push('disposition = ?');
        values.push(params.disposition);
      }
    }

    if (params?.source && params.source !== 'ALL') {
      conditions.push('source = ?');
      values.push(params.source);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const countRow = db.raw
      .prepare(`SELECT COUNT(*) AS total FROM account_history ${whereClause}`)
      .get(...values) as { total: number };
    const total = Number(countRow?.total ?? 0);

    const rows = db.raw
      .prepare(
        `SELECT * FROM account_history
         ${whereClause}
         ORDER BY occurred_at DESC, rowid DESC
         LIMIT ? OFFSET ?`
      )
      .all(...values, limit, offset) as unknown as AccountHistoryRecord[];

    return {
      items: rows.map((r) => ({
        id: r.id,
        robloxUsername: r.roblox_username,
        robloxUserId: r.roblox_user_id,
        disposition: r.disposition,
        source: r.source,
        recipient: r.recipient,
        actor: r.actor,
        notes: r.notes,
        occurredAt: r.occurred_at,
        hasCredential: Boolean(r.credential_id || r.formatted_credential_enc),
      })),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      summary: this.getSummary(),
    };
  }

  public static getFormattedCredentialById(id: string): {
    id: string;
    robloxUsername: string;
    formatted: string;
  } | null {
    const row = db.raw
      .prepare(
        `SELECT id, roblox_username, credential_id, formatted_credential_enc
         FROM account_history
         WHERE id = ?`
      )
      .get(id) as
      | {
          id: string;
          roblox_username: string;
          credential_id: string | null;
          formatted_credential_enc: string | null;
        }
      | undefined;

    if (!row) return null;
    return {
      id: row.id,
      robloxUsername: row.roblox_username,
      formatted: this.formatRecordCredential(row),
    };
  }

  public static exportHistoryFormatted(params?: {
    search?: string;
    disposition?: string;
    source?: string;
    customBotDbPath?: string;
  }): {
    count: number;
    lines: string[];
    text: string;
  } {
    this.backfillFromLocalBotDb(params?.customBotDbPath);

    const conditions: string[] = [];
    const values: string[] = [];

    if (params?.search && params.search.trim()) {
      const pat = `%${params.search.trim().toLowerCase()}%`;
      conditions.push(
        `(LOWER(roblox_username) LIKE ? OR LOWER(COALESCE(recipient, '')) LIKE ? OR LOWER(COALESCE(actor, '')) LIKE ? OR LOWER(COALESCE(notes, '')) LIKE ?)`
      );
      values.push(pat, pat, pat, pat);
    }

    if (params?.disposition && params.disposition !== 'ALL') {
      if (params.disposition === 'TAKEN') {
        conditions.push("disposition IN ('TAKEN_VAULT', 'TAKEN_DISCORD')");
      } else if (params.disposition === 'REMOVED') {
        conditions.push("disposition IN ('CLEARED', 'DELETED')");
      } else {
        conditions.push('disposition = ?');
        values.push(params.disposition);
      }
    }

    if (params?.source && params.source !== 'ALL') {
      conditions.push('source = ?');
      values.push(params.source);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = db.raw
      .prepare(
        `SELECT roblox_username, credential_id, formatted_credential_enc
         FROM account_history
         ${whereClause}
         ORDER BY occurred_at DESC, rowid DESC`
      )
      .all(...values) as Array<{
      roblox_username: string;
      credential_id: string | null;
      formatted_credential_enc: string | null;
    }>;

    const rawLines = rows.map((r) => this.formatRecordCredential(r));
    const lines = CredentialVault.deduplicateFormattedLines(rawLines);
    return {
      count: lines.length,
      lines,
      text: lines.join('\n'),
    };
  }

  public static deleteHistory(params: {
    ids?: string[];
    clearAll?: boolean;
    disposition?: string;
    performedById?: string | null;
  }): { deletedCount: number; summary: AccountHistorySummaryDTO } {
    let deletedCount = 0;
    const now = new Date().toISOString();

    db.transaction(() => {
      let credIdsToCheck: string[] = [];
      if (params.clearAll) {
        if (params.disposition && params.disposition !== 'ALL') {
          let whereDisp = 'disposition = ?';
          const vals: string[] = [];
          if (params.disposition === 'TAKEN') {
            whereDisp = "disposition IN ('TAKEN_VAULT', 'TAKEN_DISCORD')";
          } else if (params.disposition === 'REMOVED') {
            whereDisp = "disposition IN ('CLEARED', 'DELETED')";
          } else {
            vals.push(params.disposition);
          }
          credIdsToCheck = (
            db.raw
              .prepare(
                `SELECT credential_id FROM account_history WHERE ${whereDisp} AND credential_id IS NOT NULL`
              )
              .all(...vals) as Array<{ credential_id: string }>
          ).map((r) => r.credential_id);
          const res = db.raw.prepare(`DELETE FROM account_history WHERE ${whereDisp}`).run(...vals);
          deletedCount = Number(res.changes ?? 0);
        } else {
          credIdsToCheck = (
            db.raw
              .prepare('SELECT credential_id FROM account_history WHERE credential_id IS NOT NULL')
              .all() as Array<{ credential_id: string }>
          ).map((r) => r.credential_id);
          const res = db.raw.prepare('DELETE FROM account_history').run();
          deletedCount = Number(res.changes ?? 0);
        }
      } else if (Array.isArray(params.ids) && params.ids.length > 0) {
        const uniqueIds = Array.from(new Set(params.ids.map((id) => id.trim()).filter(Boolean)));
        for (let i = 0; i < uniqueIds.length; i += 500) {
          const chunk = uniqueIds.slice(i, i + 500);
          const placeholders = chunk.map(() => '?').join(',');
          const credRows = db.raw
            .prepare(
              `SELECT credential_id FROM account_history WHERE id IN (${placeholders}) AND credential_id IS NOT NULL`
            )
            .all(...chunk) as Array<{ credential_id: string }>;
          credIdsToCheck.push(...credRows.map((r) => r.credential_id));
          const res = db.raw
            .prepare(`DELETE FROM account_history WHERE id IN (${placeholders})`)
            .run(...chunk);
          deletedCount += Number(res.changes ?? 0);
        }
      }

      const uniqueCreds = Array.from(new Set(credIdsToCheck));
      for (let i = 0; i < uniqueCreds.length; i += 500) {
        const chunk = uniqueCreds.slice(i, i + 500);
        const placeholders = chunk.map(() => '?').join(',');
        db.raw
          .prepare(
            `UPDATE credential_metadata
             SET deleted_at = ?, updated_at = ?
             WHERE deleted_at IS NULL
               AND id IN (${placeholders})
               AND id NOT IN (SELECT credential_id FROM accounts WHERE deleted_at IS NULL AND credential_id IS NOT NULL)
               AND id NOT IN (SELECT credential_id FROM discord_account_stock WHERE deleted_at IS NULL AND credential_id IS NOT NULL)
               AND id NOT IN (SELECT credential_id FROM account_history WHERE credential_id IS NOT NULL)`
          )
          .run(now, now, ...chunk);
      }

      if (deletedCount > 0) {
        db.logActivity({
          userId: params.performedById ?? null,
          action: 'DELETE_ACCOUNT_HISTORY',
          entityType: 'ACCOUNT_HISTORY',
          details: {
            deletedCount,
            clearAll: Boolean(params.clearAll),
            disposition: params.disposition ?? null,
          },
        });
      }
    });

    return {
      deletedCount,
      summary: this.getSummary(),
    };
  }
}
