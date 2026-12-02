import crypto from 'node:crypto';
import http from 'node:http';
import { StoreDatabase } from './storeDb.js';

export interface SyncServerHandle {
  server: http.Server;
  port: number;
  secret: string;
  close: () => Promise<void>;
}

export function resolveOrCreateSyncSecret(store: StoreDatabase, envSecret: string): string {
  const fromEnv = envSecret.trim();
  if (fromEnv && fromEnv !== 'CHANGE_THIS_TO_A_STRONG_SECRET_KEY') {
    return fromEnv;
  }
  const existing = store.getSetting('sync_api_secret');
  if (existing && existing.trim().length >= 16) {
    return existing.trim();
  }
  const generated = `kzx_${crypto.randomBytes(24).toString('hex')}`;
  store.setSetting('sync_api_secret', generated);
  return generated;
}

function isAuthorizedBearer(authHeader: string | undefined, expectedSecret: string): boolean {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
  const provided = authHeader.slice('Bearer '.length).trim();
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expectedSecret, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function readJsonBody(req: http.IncomingMessage, maxBytes = 10 * 1024 * 1024): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8').trim();
      if (!text) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(text));
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res: http.ServerResponse, statusCode: number, body: Record<string, unknown>): void {
  const payload = JSON.stringify(body);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
  });
  res.end(payload);
}

export async function startRemoteSyncServer(params: {
  store: StoreDatabase;
  brandName: string;
  port: number;
  secret: string;
  onRestocked?: (info: {
    added: number;
    duplicates: number;
    totalAvailable: number;
    sourceName: string;
    ping: boolean;
  }) => Promise<void> | void;
  onStockRemoved?: (info: {
    removedCount: number;
    remainingAvailable: number;
  }) => Promise<void> | void;
}): Promise<SyncServerHandle> {
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://127.0.0.1');

      if (!isAuthorizedBearer(req.headers.authorization, params.secret)) {
        sendJson(res, 401, { ok: false, error: 'Unauthorized: invalid Sync Secret Key' });
        return;
      }

      if (req.method === 'GET' && url.pathname === '/api/health') {
        const fresh = params.store.getProduct('fresh');
        sendJson(res, 200, {
          ok: true,
          brand: params.brandName,
          availableStock: fresh?.availableStock ?? 0,
          soldCount: fresh?.soldCount ?? 0,
        });
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/restock') {
        const body = (await readJsonBody(req)) as {
          lines?: unknown;
          sourceName?: unknown;
          ping?: unknown;
        };

        const rawLines = Array.isArray(body.lines)
          ? body.lines.map((l) => String(l ?? '').trim()).filter((l) => l.length > 0)
          : [];

        if (rawLines.length === 0) {
          sendJson(res, 400, { ok: false, error: 'lines array must contain at least 1 stock item' });
          return;
        }

        const sourceName =
          typeof body.sourceName === 'string' && body.sourceName.trim()
            ? body.sourceName.trim().slice(0, 64)
            : 'Remote-VPS';
        const ping = body.ping !== false;

        const result = params.store.addStock('fresh', rawLines);
        if (result.added > 0 && params.onRestocked) {
          await params.onRestocked({
            added: result.added,
            duplicates: result.duplicates,
            totalAvailable: result.totalAvailable,
            sourceName,
            ping,
          });
        }

        sendJson(res, 200, {
          ok: true,
          added: result.added,
          duplicates: result.duplicates,
          totalAvailable: result.totalAvailable,
        });
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/check-consumed') {
        const body = (await readJsonBody(req)) as { usernames?: unknown };
        const usernames = Array.isArray(body.usernames)
          ? body.usernames.map((u) => String(u ?? '').trim()).filter((u) => u.length > 0)
          : [];
        const consumedDetails = params.store.findConsumedDetails(usernames);
        const consumedUsernames = consumedDetails.map((d) => d.username);
        const fresh = params.store.getProduct('fresh');
        sendJson(res, 200, {
          ok: true,
          consumedUsernames,
          consumedDetails,
          availableStock: fresh?.availableStock ?? 0,
        });
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/remove-stock') {
        const body = (await readJsonBody(req)) as { lines?: unknown };
        const lines = Array.isArray(body.lines)
          ? body.lines.map((l) => String(l ?? '').trim()).filter((l) => l.length > 0)
          : [];
        const result = params.store.removeAvailableByPayloads('fresh', lines);
        if (result.removedCount > 0 && params.onStockRemoved) {
          await params.onStockRemoved(result);
        }
        sendJson(res, 200, {
          ok: true,
          removedCount: result.removedCount,
          remainingAvailable: result.remainingAvailable,
        });
        return;
      }

      sendJson(res, 404, { ok: false, error: 'Endpoint not found' });
    } catch (err) {
      sendJson(res, 400, {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(params.port, '0.0.0.0', () => {
      server.removeListener('error', reject);
      resolve();
    });
  });

  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : params.port;

  return {
    server,
    port: actualPort,
    secret: params.secret,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  };
}
