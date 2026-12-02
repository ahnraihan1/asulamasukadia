import crypto from 'node:crypto';
import { db } from '../db/index.js';
import { CredentialVault } from '../vault/credentialVault.js';
import { AccountHistoryService } from './accountHistoryService.js';
import { DiscordStockService } from './discordStockService.js';

export type BulkImportTarget = 'ACCOUNTS_VAULT' | 'DISCORD_STOCK';
export type BulkDeleteScope = 'ALL' | 'ACCOUNTS_VAULT' | 'DISCORD_STOCK';

export interface ParsedBulkAccountLine {
  username: string;
  password: string | null;
  cookie: string | null;
}

const VALID_ROBLOX_USERNAME_RE = /^[a-zA-Z0-9_]{3,20}$/;

/**
 * Parses a single pasted line into `{ username, password, cookie }`.
 * Supports:
 * - `username`
 * - `username:password`
 * - `username:_|WARNING:-DO-NOT-SHARE-THIS...` (`user:cookie`)
 * - `username:password:_|WARNING:-DO-NOT-SHARE-THIS...` (`user:pass:cookie`, preserving colons inside cookie)
 */
export function parseBulkAccountLine(rawLine: string): ParsedBulkAccountLine | null {
  const trimmed = String(rawLine || '').trim();
  if (!trimmed) return null;

  const idx1 = trimmed.indexOf(':');
  if (idx1 === -1) {
    if (!VALID_ROBLOX_USERNAME_RE.test(trimmed)) return null;
    return { username: trimmed, password: null, cookie: null };
  }

  const username = trimmed.slice(0, idx1).trim();
  if (!VALID_ROBLOX_USERNAME_RE.test(username)) return null;

  const rest = trimmed.slice(idx1 + 1);
  if (!rest.trim()) {
    return { username, password: null, cookie: null };
  }

  if (rest.trimStart().startsWith('_|WARNING:')) {
    return { username, password: null, cookie: rest.trim() };
  }

  const idx2 = rest.indexOf(':');
  if (idx2 === -1) {
    return { username, password: rest.trim() || null, cookie: null };
  }

  const password = rest.slice(0, idx2).trim() || null;
  const cookie = rest.slice(idx2 + 1).trim() || null;
  return { username, password, cookie };
}

/**
 * Extracts a Roblox username from a pasted line (`username`, `user:pass`, `user:cookie`, `user:pass:cookie`).
 */
export function extractBulkDeleteUsername(rawLine: string): string | null {
  const trimmed = String(rawLine || '').trim();
  if (!trimmed) return null;
  const idx = trimmed.indexOf(':');
  const candidate = (idx === -1 ? trimmed : trimmed.slice(0, idx)).trim();
  if (!candidate || !VALID_ROBLOX_USERNAME_RE.test(candidate)) return null;
  return candidate;
}

export class BulkToolsService {
  /**
   * Bulk imports pasted account lines into either `ACCOUNTS_VAULT` (`accounts`)
   * or `DISCORD_STOCK` (`discord_account_stock` + immediate sync to Bot Discord).
   */
  public static async bulkImportAccounts(params: {
    lines: string[];
    target: BulkImportTarget;
    category?: string;
    performedById?: string | null;
    customBotDbPath?: string;
  }): Promise<{
    target: BulkImportTarget;
    totalLines: number;
    importedCount: number;
    duplicateCount: number;
    invalidCount: number;
    botAddedCount: number;
    syncError: string | null;
    invalidSamples: string[];
  }> {
    const rawLines = Array.isArray(params.lines)
      ? params.lines.map((l) => String(l ?? '').trim()).filter((l) => l.length > 0)
      : [];
    const category = (params.category || 'STANDARD').trim().toUpperCase().slice(0, 64) || 'STANDARD';
    const now = new Date().toISOString();

    const parsedUnique: ParsedBulkAccountLine[] = [];
    const seenInputLower = new Set<string>();
    const invalidSamples: string[] = [];
    let duplicateCount = 0;
    let invalidCount = 0;

    for (const raw of rawLines) {
      const parsed = parseBulkAccountLine(raw);
      if (!parsed) {
        invalidCount++;
        if (invalidSamples.length < 5) invalidSamples.push(raw.slice(0, 64));
        continue;
      }
      const lower = parsed.username.toLowerCase();
      if (seenInputLower.has(lower)) {
        duplicateCount++;
        continue;
      }
      seenInputLower.add(lower);
      parsedUnique.push(parsed);
    }

    let importedCount = 0;

    if (params.target === 'ACCOUNTS_VAULT') {
      db.transaction(() => {
        const existingActive = new Set(
          (
            db.raw
              .prepare(
                `SELECT LOWER(roblox_username) AS u FROM accounts WHERE deleted_at IS NULL
                 UNION
                 SELECT LOWER(roblox_username) AS u FROM discord_account_stock WHERE deleted_at IS NULL`
              )
              .all() as Array<{ u: string }>
          ).map((r) => r.u)
        );
        const existingCookies = new Set(
          (
            db.raw
              .prepare(
                `SELECT c.cookie_sha256 AS h
                 FROM credential_metadata c
                 WHERE c.deleted_at IS NULL AND c.cookie_sha256 IS NOT NULL
                   AND (
                     c.id IN (SELECT credential_id FROM accounts WHERE deleted_at IS NULL AND credential_id IS NOT NULL)
                     OR c.id IN (SELECT credential_id FROM discord_account_stock WHERE deleted_at IS NULL AND credential_id IS NOT NULL)
                   )`
              )
              .all() as Array<{ h: string }>
          ).map((r) => r.h)
        );

        const findSoftDeleted = db.raw.prepare(
          'SELECT id FROM accounts WHERE LOWER(roblox_username) = LOWER(?) AND deleted_at IS NOT NULL LIMIT 1'
        );
        const restoreSoftDeleted = db.raw.prepare(
          `UPDATE accounts
           SET roblox_username = ?,
               credential_id = COALESCE(?, credential_id),
               category = ?,
               registration_status = 'REGISTERED',
               verification_status = 'VERIFIED',
               notes = 'Imported via Bulk Tools',
               tags_json = ?,
               updated_at = ?,
               deleted_at = NULL
           WHERE id = ?`
        );
        const insertAccount = db.raw.prepare(
          `INSERT INTO accounts (
             id, roblox_username, roblox_user_id, credential_id, category,
             registration_status, verification_status, notes, tags_json, created_by_id,
             created_at, updated_at, deleted_at
           )
           VALUES (?, ?, NULL, ?, ?, 'REGISTERED', 'VERIFIED', 'Imported via Bulk Tools', ?, ?, ?, ?, NULL)`
        );

        const tagsJson = JSON.stringify(['bulk-import']);

        for (const item of parsedUnique) {
          const lower = item.username.toLowerCase();
          const cookieHash =
            item.cookie && item.cookie.trim().length > 20
              ? CredentialVault.computeCookieHash(item.cookie)
              : null;
          if (existingActive.has(lower) || (cookieHash && existingCookies.has(cookieHash))) {
            duplicateCount++;
            continue;
          }

          let credId: string | null = null;
          if (item.password || item.cookie) {
            const cred = CredentialVault.storeCredential(
              item.password ?? '',
              item.cookie ? 'PASSWORD_AND_COOKIE' : 'PASSWORD',
              item.cookie
            );
            credId = cred.id;
          }

          const softDeleted = findSoftDeleted.get(item.username) as { id: string } | undefined;
          if (softDeleted) {
            restoreSoftDeleted.run(item.username, credId, category, tagsJson, now, softDeleted.id);
          } else {
            insertAccount.run(
              crypto.randomUUID(),
              item.username,
              credId,
              category,
              tagsJson,
              params.performedById ?? null,
              now,
              now
            );
          }
          existingActive.add(lower);
          if (cookieHash) existingCookies.add(cookieHash);
          importedCount++;
        }

        if (importedCount > 0) {
          db.logActivity({
            userId: params.performedById ?? null,
            action: 'BULK_IMPORT_ACCOUNTS',
            entityType: 'ACCOUNT',
            details: {
              target: 'ACCOUNTS_VAULT',
              category,
              importedCount,
              duplicateCount,
              invalidCount,
            },
          });
        }
      });

      return {
        target: 'ACCOUNTS_VAULT',
        totalLines: rawLines.length,
        importedCount,
        duplicateCount,
        invalidCount,
        botAddedCount: 0,
        syncError: null,
        invalidSamples,
      };
    }

    // Target === 'DISCORD_STOCK'
    db.transaction(() => {
      const existingActive = new Set(
        (
          db.raw
            .prepare(
              'SELECT LOWER(roblox_username) AS u FROM discord_account_stock WHERE deleted_at IS NULL'
            )
            .all() as Array<{ u: string }>
        ).map((r) => r.u)
      );
      const existingStockCookies = new Set(
        (
          db.raw
            .prepare(
              `SELECT c.cookie_sha256 AS h
               FROM discord_account_stock d
               JOIN credential_metadata c ON d.credential_id = c.id
               WHERE d.deleted_at IS NULL AND c.deleted_at IS NULL AND c.cookie_sha256 IS NOT NULL`
            )
            .all() as Array<{ h: string }>
        ).map((r) => r.h)
      );

      const insertStock = db.raw.prepare(`
        INSERT INTO discord_account_stock (
          id, source_account_id, roblox_username, roblox_user_id, credential_id,
          source_mode, discord_bot_synced, discord_bot_synced_at, deposited_by_id, deposited_at, deleted_at
        )
        VALUES (?, NULL, ?, NULL, ?, 'MANUAL', 0, NULL, ?, ?, NULL)
      `);

      for (const item of parsedUnique) {
        const lower = item.username.toLowerCase();
        const cookieHash =
          item.cookie && item.cookie.trim().length > 20
            ? CredentialVault.computeCookieHash(item.cookie)
            : null;
        if (existingActive.has(lower) || (cookieHash && existingStockCookies.has(cookieHash))) {
          duplicateCount++;
          continue;
        }

        let credId: string | null = null;
        if (item.password || item.cookie) {
          const cred = CredentialVault.storeCredential(
            item.password ?? '',
            item.cookie ? 'PASSWORD_AND_COOKIE' : 'PASSWORD',
            item.cookie
          );
          credId = cred.id;
        }

        insertStock.run(
          crypto.randomUUID(),
          item.username,
          credId,
          params.performedById ?? null,
          now
        );
        existingActive.add(lower);
        if (cookieHash) existingStockCookies.add(cookieHash);
        importedCount++;
      }

      if (importedCount > 0) {
        db.logActivity({
          userId: params.performedById ?? null,
          action: 'BULK_IMPORT_ACCOUNTS',
          entityType: 'DISCORD_STOCK',
          details: {
            target: 'DISCORD_STOCK',
            importedCount,
            duplicateCount,
            invalidCount,
          },
        });
      }
    });

    let botAddedCount = 0;
    let syncError: string | null = null;
    if (importedCount > 0) {
      const syncRes = await DiscordStockService.retrySyncPendingToBot(params.customBotDbPath);
      botAddedCount = syncRes.botAddedCount;
      syncError = syncRes.syncError;
    }

    return {
      target: 'DISCORD_STOCK',
      totalLines: rawLines.length,
      importedCount,
      duplicateCount,
      invalidCount,
      botAddedCount,
      syncError,
      invalidSamples,
    };
  }

  /**
   * Bulk deletes accounts by pasted lines (`username`, `user:pass`, `user:cookie`, `user:pass:cookie`)
   * across Accounts Vault, Stock Akun Discord, or both (`ALL`), recording history and removing
   * matching AVAILABLE items from the Discord bot.
   */
  public static async bulkDeleteByUsernames(params: {
    lines: string[];
    scope: BulkDeleteScope;
    performedById?: string | null;
    customBotDbPath?: string;
  }): Promise<{
    scope: BulkDeleteScope;
    totalRequested: number;
    deletedFromVault: number;
    deletedFromDiscordStock: number;
    botRemovedCount: number;
    notFoundCount: number;
    notFoundSamples: string[];
  }> {
    const rawLines = Array.isArray(params.lines)
      ? params.lines.map((l) => String(l ?? '').trim()).filter((l) => l.length > 0)
      : [];

    const uniqueUsernames: string[] = [];
    const seenLower = new Set<string>();
    for (const raw of rawLines) {
      const uname = extractBulkDeleteUsername(raw);
      if (!uname) continue;
      const lower = uname.toLowerCase();
      if (seenLower.has(lower)) continue;
      seenLower.add(lower);
      uniqueUsernames.push(uname);
    }

    if (uniqueUsernames.length === 0) {
      return {
        scope: params.scope,
        totalRequested: 0,
        deletedFromVault: 0,
        deletedFromDiscordStock: 0,
        botRemovedCount: 0,
        notFoundCount: 0,
        notFoundSamples: [],
      };
    }

    const now = new Date().toISOString();
    const actor = AccountHistoryService.resolveActorName(params.performedById);
    const matchedLower = new Set<string>();
    let deletedFromVault = 0;
    let deletedFromDiscordStock = 0;
    const syncedPayloadsToRemove: string[] = [];

    db.transaction(() => {
      if (params.scope === 'ALL' || params.scope === 'ACCOUNTS_VAULT') {
        const vaultFound: Array<{
          id: string;
          roblox_username: string;
          roblox_user_id: string | null;
          credential_id: string | null;
        }> = [];
        for (let i = 0; i < uniqueUsernames.length; i += 400) {
          const chunkLower = uniqueUsernames.slice(i, i + 400).map((u) => u.toLowerCase());
          const placeholders = chunkLower.map(() => '?').join(',');
          const rows = db.raw
            .prepare(
              `SELECT id, roblox_username, roblox_user_id, credential_id
               FROM accounts
               WHERE deleted_at IS NULL AND LOWER(roblox_username) IN (${placeholders})`
            )
            .all(...chunkLower) as typeof vaultFound;
          vaultFound.push(...rows);
        }

        if (vaultFound.length > 0) {
          const ids = vaultFound.map((r) => r.id);
          for (let i = 0; i < ids.length; i += 400) {
            const chunk = ids.slice(i, i + 400);
            const placeholders = chunk.map(() => '?').join(',');
            const res = db.raw
              .prepare(
                `UPDATE accounts SET deleted_at = ?, updated_at = ?
                 WHERE deleted_at IS NULL AND id IN (${placeholders})`
              )
              .run(now, now, ...chunk);
            deletedFromVault += Number(res.changes ?? 0);
          }

          for (const r of vaultFound) {
            matchedLower.add(r.roblox_username.toLowerCase());
          }

          AccountHistoryService.recordEntries(
            vaultFound.map((r) => ({
              robloxUsername: r.roblox_username,
              robloxUserId: r.roblox_user_id,
              credentialId: r.credential_id,
              disposition: 'DELETED',
              source: 'ACCOUNTS_VAULT',
              actor,
              notes: `Bulk Delete Tools (${vaultFound.length} akun)`,
              occurredAt: now,
            }))
          );
        }
      }

      if (params.scope === 'ALL' || params.scope === 'DISCORD_STOCK') {
        const dcFound: Array<{
          id: string;
          roblox_username: string;
          roblox_user_id: string | null;
          credential_id: string | null;
          discord_bot_synced: number;
        }> = [];
        for (let i = 0; i < uniqueUsernames.length; i += 400) {
          const chunkLower = uniqueUsernames.slice(i, i + 400).map((u) => u.toLowerCase());
          const placeholders = chunkLower.map(() => '?').join(',');
          const rows = db.raw
            .prepare(
              `SELECT id, roblox_username, roblox_user_id, credential_id, discord_bot_synced
               FROM discord_account_stock
               WHERE deleted_at IS NULL AND LOWER(roblox_username) IN (${placeholders})`
            )
            .all(...chunkLower) as typeof dcFound;
          dcFound.push(...rows);
        }

        if (dcFound.length > 0) {
          const ids = dcFound.map((r) => r.id);
          for (let i = 0; i < ids.length; i += 400) {
            const chunk = ids.slice(i, i + 400);
            const placeholders = chunk.map(() => '?').join(',');
            const res = db.raw
              .prepare(
                `UPDATE discord_account_stock SET deleted_at = ?
                 WHERE deleted_at IS NULL AND id IN (${placeholders})`
              )
              .run(now, ...chunk);
            deletedFromDiscordStock += Number(res.changes ?? 0);
          }

          for (const r of dcFound) {
            matchedLower.add(r.roblox_username.toLowerCase());
            if (r.discord_bot_synced === 1) {
              const line = CredentialVault.formatAccountCredentialLine(
                r.roblox_username,
                r.credential_id
              ).trim();
              if (line) syncedPayloadsToRemove.push(line);
            }
          }

          AccountHistoryService.recordEntries(
            dcFound.map((r) => ({
              robloxUsername: r.roblox_username,
              robloxUserId: r.roblox_user_id,
              credentialId: r.credential_id,
              disposition: 'CLEARED',
              source: 'DISCORD_STOCK',
              actor,
              notes: `Bulk Delete Tools (${dcFound.length} akun)`,
              occurredAt: now,
            }))
          );
        }
      }

      if (deletedFromVault > 0 || deletedFromDiscordStock > 0) {
        db.logActivity({
          userId: params.performedById ?? null,
          action: 'BULK_DELETE_BY_USERNAMES',
          entityType: 'ACCOUNT',
          details: {
            scope: params.scope,
            totalRequested: uniqueUsernames.length,
            deletedFromVault,
            deletedFromDiscordStock,
          },
        });
      }
    });

    const botRemovedCount = await DiscordStockService.removeAvailablePayloadsFromBot(
      syncedPayloadsToRemove,
      params.customBotDbPath
    );

    const notFound = uniqueUsernames.filter((u) => !matchedLower.has(u.toLowerCase()));

    return {
      scope: params.scope,
      totalRequested: uniqueUsernames.length,
      deletedFromVault,
      deletedFromDiscordStock,
      botRemovedCount,
      notFoundCount: notFound.length,
      notFoundSamples: notFound.slice(0, 8),
    };
  }
}
