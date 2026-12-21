import { describe, it, expect, beforeEach } from 'vitest';
import crypto from 'node:crypto';
import request from 'supertest';
import { db, DatabaseManager } from '../src/server/db/index.js';
import { CredentialVault } from '../src/server/vault/credentialVault.js';
import { redactSecrets } from '../src/server/config/env.js';
import { GeneratorService } from '../src/server/services/generatorService.js';
import { JobManager } from '../src/server/queue/jobManager.js';
import { RegistrationService } from '../src/server/services/registrationService.js';
import { AccountService } from '../src/server/services/accountService.js';
import { BrowserAssistService } from '../src/server/services/browserAssistService.js';
import { DiscordStockService } from '../src/server/services/discordStockService.js';
import { AccountHistoryService } from '../src/server/services/accountHistoryService.js';
import {
  BulkToolsService,
  extractBulkDeleteUsername,
  parseBulkAccountLine,
} from '../src/server/services/bulkToolsService.js';
import { VaultHubSyncService } from '../src/server/services/vaultHubSyncService.js';
import {
  formatWsrbAccountLine,
  WsrbSyncService,
} from '../src/server/services/wsrbSyncService.js';
import http from 'node:http';
import {
  CamoufoxService,
  ensureCamoufoxRageAutofillAddon,
  resolveProxyExitIp,
  serializeFirefoxPrefLine,
} from '../src/server/services/camoufoxService.js';
import {
  buildChromeClientHintsHeaders,
  buildChromeFingerprintInitScript,
  detectChromeRuntimeStatus,
  generateChromeFingerprintProfile,
  getChromeProxyBypassList,
  lookupGeoIpInLocalMmdb,
  mapCountryToLocaleInfo,
} from '../src/server/services/chromeFingerprintService.js';
import {
  buildChromiumWatcherContentScript,
  buildFingerprintChromiumLaunchArgs,
  ensureBundledChromiumExtensionsPrepared,
  ensureChromiumRageAutofillAddon,
  FingerprintChromiumService,
  syncWorkerOmoExtensionSettingsState,
  wipeChromiumHistoryKeepExtensions,
} from '../src/server/services/fingerprintChromiumService.js';
import {
  applyWindowRectAccountJitter,
  buildCamoufoxPerfPrefs,
  buildFirefoxDataSaverPrefs,
  buildFirefoxDisableWebAuthnPrefs,
  buildFirefoxMainPerfPrefs,
  buildFirefoxUniqueAccountFingerprintPrefs,
  CAMOUFOX_MAX_IDB_USER_VERSION,
  captureCamoufoxCompatibilityIni,
  cleanupStaleEphemeralFirefoxClones,
  FIREFOX_PROXY_BYPASS_LIST,
  getFirefoxProxyBypassList,
  getMasterCamoufoxProfileDir,
  prepareMainFirefoxProfileForWorker,
  readSqliteUserVersionFast,
  removeEphemeralFirefoxCloneDir,
  seedCamoufoxCompatibilityIni,
} from '../src/server/services/firefoxMarionetteDriver.js';
import {
  cleanFirefoxWorkerRobloxTracesAsync,
  clearRobloxAndCaptchaStorage,
  clearRobloxAuthCookiesInSqlite,
  clearRobloxPlacesHistoryInSqlite,
  createOrSyncMasterCamoufoxProfile,
  createOrSyncMasterFirefoxProfile,
  getMasterCamoufoxProfileStatus,
  getMasterFirefoxProfileStatus,
  harvestSafeStaticCache2EntriesAsync,
  hasRecentRobloxHomeVisit,
  hasRecentRobloxHomeVisitAsync,
  injectBundledCamoufoxExtensionsIntoProfile,
  injectCustomFirefoxExtensionsIntoProfile,
  listCustomFirefoxExtensions,
  purgePoisonedRoblox301Cache,
  readRoblosecurityIfChangedAsync,
  readXpiManifestMetadata,
  seedWorkerStaticCache2IfColdAsync,
  setWorkerLoopbackCookieInSqlite,
  wipeAllBrowserHistoryAndSiteDataKeepExtensions,
} from '../src/server/services/firefoxManualCapture.js';
import {
  extractEmbeddedStickyToken,
  handlePlaywrightStaticMediaRoute,
  hasEmbeddedStickySession,
  isBlockedByDataSaver,
  isDecorativeRobloxMediaUrl,
  isMediaRequestUrl,
  LocalProxyBridge,
  parseStaticBypassRules,
  replaceEmbeddedStickySession,
  resolveHProxyStickyPort,
  shouldDirectBypassStaticHost,
  TRANSPARENT_1X1_GIF_BUFFER,
} from '../src/server/services/localProxyBridge.js';
import {
  computeGridDimensions,
  computeWorkerWindowRect,
  matchesProcessCommandLineToken,
  patchFirefoxXulstoreRect,
} from '../src/server/services/windowTiling.js';
import {
  ROBLOX_SIGNUP_AUTOFILL_BROWSER_FN,
  buildManualUserscriptSource,
  buildStripDecorativeBgInitScript,
  renderManualAutofillBridgeHtml,
} from '../src/server/services/robloxFormFiller.js';
import { formatCredentialLines, parseCredentialLine } from '../src/client/components/types.js';
import { AuthService } from '../src/server/middleware/auth.js';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import tls from 'node:tls';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from '../src/server/app.js';

describe('Roblox Account Generator Engine - Comprehensive Suite', () => {
  beforeEach(async () => {
    db.resetForTests();
    await AuthService.ensureDefaultUsers();
  });

  // ==========================================================================
  // 1. CREDENTIAL VAULT (AES-256-GCM) & SECRET REDACTION TESTS
  // ==========================================================================
  describe('Credential Vault (AES-256-GCM) & Security Controls', () => {
    it('encrypts and decrypts secrets accurately with AES-256-GCM and unique 96-bit IVs', () => {
      const secret = 'SuperSecretRobloxPass#2026!';
      const env1 = CredentialVault.encryptSecret(secret);
      const env2 = CredentialVault.encryptSecret(secret);

      expect(env1.algorithm).toBe('AES-256-GCM');
      expect(env1.ivHex).not.toBe(env2.ivHex);
      expect(env1.ciphertextHex).not.toBe(env2.ciphertextHex);
      expect(env1.fingerprintSha256).toBe(env2.fingerprintSha256);

      expect(CredentialVault.decryptSecret(env1)).toBe(secret);
      expect(CredentialVault.decryptSecret(env2)).toBe(secret);
    });

    it('rejects tampered ciphertext or authentication tag', () => {
      const env = CredentialVault.encryptSecret('ValidSecret123!');
      const tamperedTag = {
        ...env,
        authTagHex: env.authTagHex.replace(/^../, env.authTagHex.startsWith('aa') ? 'bb' : 'aa'),
      };
      expect(() => CredentialVault.decryptSecret(tamperedTag)).toThrow();
    });

    it('rejects decryption with an incorrect master key', () => {
      const env = CredentialVault.encryptSecret('AnotherSecret#99');
      const wrongKey = crypto.randomBytes(32);
      expect(() => CredentialVault.decryptSecret(env, wrongKey)).toThrow();
    });

    it('stores credential metadata without exposing secret values in public metadata queries', () => {
      const stored = CredentialVault.storeCredential('VaultStoredPassword$1', 'PASSWORD');
      const pub = CredentialVault.getPublicMetadata(stored.id);

      expect(pub).not.toBeNull();
      expect(pub?.algorithm).toBe('AES-256-GCM');
      expect((pub as any).ciphertextHex).toBeUndefined();
      expect((pub as any).ivHex).toBeUndefined();
      expect((pub as any).password).toBeUndefined();
    });

    it('redacts sensitive fields and tokens from objects and logs', () => {
      const dirty = {
        username: 'testuser',
        password: 'PlaintextPassword123',
        passwordHash: '$argon2id$v=19$m=19456...',
        nested: {
          ciphertextHex: 'deadbeef',
          note: 'Auth header Bearer secret_token_12345 and _|WARNING:-DO-NOT-SHARE-THIS.--cookie',
        },
      };

      const cleaned = redactSecrets(dirty);
      expect(cleaned.password).toBe('[REDACTED]');
      expect(cleaned.passwordHash).toBe('[REDACTED]');
      expect(cleaned.nested.ciphertextHex).toBe('[REDACTED]');
      expect(cleaned.nested.note).toContain('Bearer [REDACTED]');
      expect(cleaned.nested.note).toContain('[REDACTED_ROBLOX_COOKIE]');
    });
  });

  // ==========================================================================
  // 2. DATABASE ACID TRANSACTION & CONSTRAINT TESTS
  // ==========================================================================
  describe('Database ACID Transactions & Constraints', () => {
    it('rolls back entire transaction when an error occurs mid-flight', () => {
      const beforeCount = (
        db.raw.prepare('SELECT COUNT(*) as cnt FROM accounts').get() as { cnt: number }
      ).cnt;

      expect(() => {
        db.transaction(() => {
          db.raw
            .prepare(
              `INSERT INTO accounts (
                id, roblox_username, roblox_user_id, credential_id, category,
                registration_status, verification_status, notes, tags_json, created_by_id, created_at, updated_at
              ) VALUES (?, 'tx_rollback_user', '999111', NULL, 'STANDARD', 'REGISTERED', 'VERIFIED', NULL, '[]', NULL, ?, ?)`
            )
            .run(crypto.randomUUID(), new Date().toISOString(), new Date().toISOString());

          throw new Error('Simulated mid-transaction failure');
        });
      }).toThrow('Simulated mid-transaction failure');

      const afterCount = (
        db.raw.prepare('SELECT COUNT(*) as cnt FROM accounts').get() as { cnt: number }
      ).cnt;
      expect(afterCount).toBe(beforeCount);
    });
  });

  // ==========================================================================
  // 3. ACCOUNT DATA GENERATOR TESTS
  // ==========================================================================
  describe('Account Data Generator Service', () => {
    it('generates valid username candidates respecting prefix, suffix, and length, plus passwordPrefix and proxy parsing', () => {
      const passWithPrefix = GeneratorService.generateStrongPassword(16, true, 'DimasPass');
      expect(passWithPrefix.startsWith('DimasPass')).toBe(true);
      expect(passWithPrefix.length).toBeGreaterThanOrEqual(16);

      const p1 = BrowserAssistService.parseProxyString('192.168.1.10:8080');
      expect(p1?.server).toBe('http://192.168.1.10:8080');

      const p2 = BrowserAssistService.parseProxyString('user1:pass1@203.0.113.5:3128');
      expect(p2?.server).toBe('http://203.0.113.5:3128');
      expect(p2?.username).toBe('user1');
      expect(p2?.password).toBe('pass1');

      const p3 = BrowserAssistService.parseProxyString('203.0.113.9:8000:myuser:mypass');
      expect(p3?.server).toBe('http://203.0.113.9:8000');
      expect(p3?.username).toBe('myuser');
      expect(p3?.password).toBe('mypass');

      const batch = GeneratorService.generateBatch({
        quantity: 25,
        prefix: 'rbx',
        suffix: 'z',
        length: 14,
        passwordPrefix: 'MyPre',
        passwordLength: 18,
        includeSymbols: true,
      });

      expect(batch.candidates).toHaveLength(25);
      const seen = new Set<string>();

      for (const c of batch.candidates) {
        expect(c.candidateUsername.startsWith('rbx')).toBe(true);
        expect(c.candidateUsername.endsWith('z')).toBe(true);
        expect(c.candidateUsername.length).toBe(14);
        expect(c.validationStatus).toBe('VALID');
        expect(c.registrationState).toBe('GENERATED_CANDIDATE');
        expect(c.accountId).toBeNull();
        expect(seen.has(c.candidateUsername.toLowerCase())).toBe(false);
        seen.add(c.candidateUsername.toLowerCase());
      }
    });

    it('regenerates an unconfirmed candidate with a new username and vault credential', () => {
      const batch = GeneratorService.generateBatch({
        quantity: 1,
        prefix: 'regen',
        length: 12,
      });
      const original = batch.candidates[0];
      const regenerated = GeneratorService.regenerateCandidate(original.id);

      expect(regenerated.id).toBe(original.id);
      expect(regenerated.candidateUsername).not.toBe(original.candidateUsername);
      expect(regenerated.credentialId).not.toBe(original.credentialId);
      expect(regenerated.validationStatus).toBe('VALID');
    });
  });

  // ==========================================================================
  // 4. REGISTRATION JOB MANAGER & HUMAN-SUPERVISED WORKFLOW TESTS
  // ==========================================================================
  describe('Registration Job Manager & Human-Supervised Confirmation', () => {
    it('processes jobs, retries transient errors, supports pause/resume/cancel, and gates COMPLETED on human confirmation', async () => {
      const job = JobManager.createJob({
        name: 'Supervised-Queue-Test',
        generationConfig: {
          quantity: 3,
          prefix: 'job',
          length: 11,
        },
        autoStart: false,
      });

      expect(job.status).toBe('PENDING');
      expect(job.totalCount).toBe(3);

      // Pause and verify state
      const paused = JobManager.pauseJob(job.id);
      expect(paused.status).toBe('PAUSED');

      // Process with simulated transient failure to verify automatic retry recovery
      await JobManager.resumeJob(job.id);
      await JobManager.processJob(job.id, { simulateTransientFailures: 1 });

      const afterPrep = JobManager.getJobById(job.id, true)!;
      // Job MUST NOT be marked COMPLETED until human confirms actual registration!
      expect(afterPrep.status).toBe('VERIFICATION_REQUIRED');
      expect(afterPrep.processedCount).toBe(3);
      expect(afterPrep.completedCount).toBe(0);
      expect(afterPrep.verificationRequiredCount).toBe(3);

      // Confirm all 3 candidates through the human-supervised workflow
      const candidates = afterPrep.candidates!;
      for (let i = 0; i < candidates.length; i++) {
        const c = candidates[i];
        const pkg = RegistrationService.getPreparationPackage(c.id);
        expect(pkg.officialRegistrationUrl).toBe('https://www.roblox.com/');
        expect(pkg.generatedPasswordForHumanCopy?.length).toBeGreaterThanOrEqual(12);

        RegistrationService.confirmRegistration(c.id, {
          robloxUserId: `80000000${i + 1}`,
          robloxUsername: c.candidateUsername,
          category: 'STANDARD',
        });
      }

      const finalJob = JobManager.getJobById(job.id, true)!;
      expect(finalJob.status).toBe('COMPLETED');
      expect(finalJob.completedCount).toBe(3);
      expect(finalJob.progressPercent).toBe(100);
    });
  });

  // ==========================================================================
  // 5. REST API (/api/v1), RBAC, & CSRF SECURITY INTEGRATION TESTS
  // ==========================================================================
  describe('REST API /api/v1 Integration & RBAC/CSRF Protection', () => {
    const app = createApp();

    it('authenticates via /api/v1/auth/login, enforces CSRF on cookie requests, and enforces RBAC roles', async () => {
      const loginRes = await request(app).post('/api/v1/auth/login').send({
        username: 'admin',
        password: 'Admin@RobloxEngine2026!',
      });

      expect(loginRes.status).toBe(200);
      expect(loginRes.body.success).toBe(true);
      const token = loginRes.body.data.token as string;
      const csrfToken = loginRes.body.data.csrfToken as string;
      const cookies = loginRes.headers['set-cookie'];

      // Mutating request with cookie but WITHOUT X-CSRF-Token must be blocked (403)
      const csrfFailRes = await request(app)
        .post('/api/v1/generator/generate')
        .set('Cookie', cookies)
        .send({ quantity: 2, length: 10 });
      expect(csrfFailRes.status).toBe(403);
      expect(csrfFailRes.body.error.code).toBe('CSRF_TOKEN_MISMATCH');

      // Mutating request WITH valid X-CSRF-Token succeeds
      const genRes = await request(app)
        .post('/api/v1/generator/generate')
        .set('Cookie', cookies)
        .set('X-CSRF-Token', csrfToken)
        .send({
          quantity: 2,
          prefix: 'api',
          length: 10,
          createPreparationJob: false,
        });
      expect(genRes.status).toBe(201);
      expect(genRes.body.data.candidates).toHaveLength(2);

      // Confirm one candidate via API with cookie and verify username:password:cookie format
      const candidateId = genRes.body.data.candidates[0].id;
      const confirmRes = await request(app)
        .post(`/api/v1/registration/${candidateId}/confirm`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          robloxUserId: '918273645',
          cookie: '_|WARNING:-DO-NOT-SHARE-THIS.--sample_session_cookie_123',
          category: 'VIP',
          tags: ['api-test'],
        });
      expect(confirmRes.status).toBe(201);
      const accountId = confirmRes.body.data.account.id;
      expect(confirmRes.body.data.formattedCredential).toContain(
        ':_|WARNING:-DO-NOT-SHARE-THIS.--sample_session_cookie_123'
      );

      // Verify authorized formatted export endpoint returns username:password:cookie
      const formattedRes = await request(app)
        .get(`/api/v1/accounts/${accountId}/formatted-credential`)
        .set('Authorization', `Bearer ${token}`);
      expect(formattedRes.status).toBe(200);
      expect(formattedRes.body.data.formatted.split(':').length).toBeGreaterThanOrEqual(3);

      // Verify GET /api/v1/accounts NEVER leaks password or ciphertext
      const listRes = await request(app)
        .get('/api/v1/accounts')
        .set('Authorization', `Bearer ${token}`);
      expect(listRes.status).toBe(200);
      const rawJson = JSON.stringify(listRes.body);
      expect(rawJson).not.toContain('ciphertext');
      expect(rawJson).not.toContain('iv_hex');
      expect(rawJson).not.toContain('auth_tag_hex');

      // Verify VIEWER role cannot create or delete accounts (RBAC 403)
      const viewerLogin = await request(app).post('/api/v1/auth/login').send({
        username: 'viewer',
        password: 'Viewer@RobloxEngine2026!',
      });
      const viewerToken = viewerLogin.body.data.token as string;

      const viewerDelete = await request(app)
        .delete(`/api/v1/accounts/${accountId}`)
        .set('Authorization', `Bearer ${viewerToken}`);
      expect(viewerDelete.status).toBe(403);

      // Verify Firefox Main Profile detection endpoint & manual bookmarklet / bridge
      const ffInfoRes = await request(app)
        .get('/api/v1/registration/firefox-profile-info')
        .set('Authorization', `Bearer ${token}`);
      expect(ffInfoRes.status).toBe(200);
      expect(ffInfoRes.body.success).toBe(true);
      expect(Array.isArray(ffInfoRes.body.data.profiles)).toBe(true);

      const bmRes = await request(app)
        .get('/api/v1/registration/manual-bookmarklet')
        .set('Authorization', `Bearer ${token}`);
      expect(bmRes.status).toBe(200);
      expect(bmRes.body.success).toBe(true);
      expect(bmRes.body.data.bookmarkletHref).toMatch(/^javascript:/);
      expect(bmRes.body.data.userscriptUrl).toContain('rage-autofill.user.js');

      const usRes = await request(app).get('/api/v1/registration/rage-autofill.user.js');
      expect(usRes.status).toBe(200);
      expect(usRes.text).toContain('GM_xmlhttpRequest');
      expect(usRes.text).toContain('manual-autofill-json');
      expect(usRes.text).toContain('manual-home-signal');
      expect(usRes.text).toContain('Add password');

      const sigRes = await request(app)
        .post('/api/v1/registration/manual-home-signal')
        .send({ workerId: 2, url: 'https://www.roblox.com/home' });
      expect(sigRes.status).toBe(200);
      expect(sigRes.body.data.received).toBe(true);
      expect(sigRes.body.data.workerId).toBe(2);

      // Verify per-worker isolation across concurrent manual targets
      const targetMap = (BrowserAssistService as any).activeAutofillTargets as Map<number, any>;
      targetMap.set(1, {
        workerId: 1,
        candidateId: 'cand-w1',
        birthMonth: 'Jan',
        birthDay: '05',
        birthYear: '2001',
        username: 'worker1_user',
        gender: 'MALE',
        password: 'PassWorker1#2026',
      });
      targetMap.set(2, {
        workerId: 2,
        candidateId: 'cand-w2',
        birthMonth: 'Dec',
        birthDay: '20',
        birthYear: '2000',
        username: 'worker2_user',
        gender: 'FEMALE',
        password: 'PassWorker2#2026',
      });
      try {
        const w2Json = await request(app).get('/api/v1/registration/manual-autofill-json?workerId=2');
        expect(w2Json.status).toBe(200);
        expect(w2Json.body.data.username).toBe('worker2_user');
        expect(w2Json.body.data.workerId).toBe(2);

        const w2Bridge = await request(app).get(
          '/api/v1/registration/manual-autofill-bridge?origin=https://www.roblox.com&workerId=2'
        );
        expect(w2Bridge.status).toBe(200);
        expect(w2Bridge.text).toContain('worker2_user');
        expect(w2Bridge.text).not.toContain('worker1_user');
      } finally {
        targetMap.delete(1);
        targetMap.delete(2);
      }

      const jsonRes = await request(app).get('/api/v1/registration/manual-autofill-json');
      expect(jsonRes.status).toBe(200);
      expect(jsonRes.body.success).toBe(true);
      expect(jsonRes.body.data).toBeNull();

      const bridgeRes = await request(app).get(
        '/api/v1/registration/manual-autofill-bridge?origin=https://www.roblox.com'
      );
      expect(bridgeRes.status).toBe(200);
      expect(bridgeRes.headers['cross-origin-opener-policy']).toBe('unsafe-none');
      expect(bridgeRes.text).toContain('RAGE');

      // ADMIN can soft-delete the account
      const adminDelete = await request(app)
        .delete(`/api/v1/accounts/${accountId}`)
        .set('Authorization', `Bearer ${token}`);
      expect(adminDelete.status).toBe(200);
    });

    it('preserves Firefox extensions and extension storage when syncing main profile copy', () => {
      const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'rage-ext-test-'));
      try {
        const srcProfile = path.join(tmpBase, 'main.default-release');
        const workersRoot = path.join(tmpBase, 'worker_profiles');
        fs.mkdirSync(path.join(srcProfile, 'extensions'), { recursive: true });
        fs.mkdirSync(path.join(srcProfile, 'extension-store'), { recursive: true });
        fs.mkdirSync(path.join(srcProfile, 'storage', 'default', 'moz-extension+++abc123'), {
          recursive: true,
        });
        fs.mkdirSync(path.join(srcProfile, 'storage', 'default', 'https+++example.com'), {
          recursive: true,
        });

        fs.writeFileSync(
          path.join(srcProfile, 'extensions.json'),
          JSON.stringify({
            addons: [
              {
                id: '{aecec67f-0d10-4fa7-b7c7-609a2db280cf}',
                location: 'app-profile',
                active: true,
                userDisabled: false,
                appDisabled: true,
                path: 'C:\\Users\\OldPcUser\\AppData\\Roaming\\Mozilla\\Firefox\\Profiles\\abc.default-release\\extensions\\{aecec67f-0d10-4fa7-b7c7-609a2db280cf}.xpi',
                rootURI: 'jar:file:///C:/Users/OldPcUser/AppData/Roaming/Mozilla/Firefox/Profiles/abc.default-release/extensions/%7Baecec67f-0d10-4fa7-b7c7-609a2db280cf%7D.xpi!/',
              },
            ],
          })
        );
        fs.writeFileSync(path.join(srcProfile, 'addonStartup.json.lz4'), 'stale-startup-cache');
        fs.writeFileSync(path.join(srcProfile, 'extensions', '{aecec67f-0d10-4fa7-b7c7-609a2db280cf}.xpi'), 'xpi-bytes');
        fs.writeFileSync(path.join(srcProfile, 'extension-store', 'settings.json'), '{"ok":true}');
        fs.writeFileSync(path.join(srcProfile, 'storage-sync-v2.sqlite'), 'sync-db');
        fs.writeFileSync(
          path.join(srcProfile, 'storage', 'default', 'moz-extension+++abc123', 'idb.sqlite'),
          'ext-idb'
        );
        fs.writeFileSync(
          path.join(srcProfile, 'storage', 'default', 'https+++example.com', 'idb.sqlite'),
          'site-idb'
        );

        const res = prepareMainFirefoxProfileForWorker({
          workerId: 1,
          profilesRootDir: workersRoot,
          customProfilePath: srcProfile,
          forceCopy: true,
        });

        expect(res.mode).toBe('SYNCED_MAIN');
        expect(
          fs.existsSync(path.join(res.profileDir, 'extensions', '{aecec67f-0d10-4fa7-b7c7-609a2db280cf}.xpi'))
        ).toBe(true);
        expect(fs.existsSync(path.join(res.profileDir, 'extensions.json'))).toBe(true);
        expect(fs.existsSync(path.join(res.profileDir, 'addonStartup.json.lz4'))).toBe(false);
        const relocatedExtJson = JSON.parse(
          fs.readFileSync(path.join(res.profileDir, 'extensions.json'), 'utf8')
        );
        expect(relocatedExtJson.addons[0].path).toBe(
          path.join(res.profileDir, 'extensions', '{aecec67f-0d10-4fa7-b7c7-609a2db280cf}.xpi')
        );
        expect(relocatedExtJson.addons[0].rootURI).toContain('jar:file:///');
        expect(relocatedExtJson.addons[0].rootURI).not.toContain('OldPcUser');
        expect(relocatedExtJson.addons[0].appDisabled).toBe(false);
        expect(fs.existsSync(path.join(res.profileDir, 'extension-store', 'settings.json'))).toBe(true);
        expect(fs.existsSync(path.join(res.profileDir, 'storage-sync-v2.sqlite'))).toBe(true);
        expect(
          fs.existsSync(
            path.join(res.profileDir, 'storage', 'default', 'moz-extension+++abc123', 'idb.sqlite')
          )
        ).toBe(true);
        expect(
          fs.existsSync(
            path.join(res.profileDir, 'storage', 'default', 'https+++example.com', 'idb.sqlite')
          )
        ).toBe(false);
      } finally {
        fs.rmSync(tmpBase, { recursive: true, force: true });
      }
    });

    it('creates a fresh ephemeral Firefox Utama & Camoufox clone per account and deletes it safely without touching master/source', async () => {
      const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'rage-ff-ephemeral-'));
      try {
        const srcProfile = path.join(tmpBase, 'main.default-release');
        const workersRoot = path.join(tmpBase, 'worker_profiles');
        const masterDir = path.join(workersRoot, 'master_firefox_profile');
        const masterCamDir = getMasterCamoufoxProfileDir(workersRoot);
        const chromeWorkerDir = path.join(workersRoot, 'chrome_main_sync_worker_1');
        fs.mkdirSync(path.join(srcProfile, 'extensions'), { recursive: true });
        fs.writeFileSync(path.join(srcProfile, 'prefs.js'), 'user_pref("test.pref", true);\n');
        fs.writeFileSync(path.join(srcProfile, 'compatibility.ini'), '[Compatibility]\nLastVersion=161.0\n');
        fs.writeFileSync(path.join(srcProfile, 'extensions', 'addon@test.xpi'), 'xpi-bytes');
        fs.mkdirSync(masterDir, { recursive: true });
        fs.writeFileSync(path.join(masterDir, 'prefs.js'), 'user_pref("master.keep", true);\n');
        fs.mkdirSync(path.join(masterCamDir, 'extensions'), { recursive: true });
        fs.writeFileSync(path.join(masterCamDir, 'prefs.js'), 'user_pref("cam.master.keep", true);\n');
        fs.writeFileSync(path.join(masterCamDir, 'extensions', 'omo@test.xpi'), 'omo-xpi');
        fs.mkdirSync(chromeWorkerDir, { recursive: true });
        fs.writeFileSync(path.join(chromeWorkerDir, 'Preferences'), '{}');

        // 1. freshClone: true untuk Firefox Utama tidak pernah memakai DIRECT_MAIN (meski workerId=1 & forceCopy=false)
        const clone1 = prepareMainFirefoxProfileForWorker({
          workerId: 1,
          profilesRootDir: workersRoot,
          customProfilePath: srcProfile,
          forceCopy: false,
          useMasterProfile: false,
          freshClone: true,
          ephemeralTag: 'acc00001',
        });
        expect(clone1.mode).toBe('SYNCED_MAIN');
        expect(clone1.fastResetApplied).toBe(false);
        expect(path.basename(clone1.profileDir)).toBe('firefox_main_sync_worker_1_acc00001');
        expect(fs.existsSync(path.join(clone1.profileDir, 'extensions', 'addon@test.xpi'))).toBe(true);
        expect(fs.existsSync(path.join(clone1.profileDir, '.rage_master_sync.json'))).toBe(false);

        // 2. Akun berikutnya membuat direktori clone baru yang berbeda
        const clone2 = prepareMainFirefoxProfileForWorker({
          workerId: 1,
          profilesRootDir: workersRoot,
          customProfilePath: srcProfile,
          freshClone: true,
        });
        expect(clone2.mode).toBe('SYNCED_MAIN');
        expect(clone2.fastResetApplied).toBe(false);
        expect(clone2.profileDir).not.toBe(clone1.profileDir);
        expect(path.basename(clone2.profileDir)).toMatch(/^firefox_main_sync_worker_1_[a-f0-9]{8}$/);

        // 3. freshClone: true untuk Camoufox membuat clone unik dari master_camoufox_profile tiap akun
        const camClone1 = prepareMainFirefoxProfileForWorker({
          workerId: 1,
          profilesRootDir: workersRoot,
          customProfilePath: srcProfile,
          forceCopy: true,
          useMasterProfile: true,
          fastReset: false,
          freshClone: true,
          ephemeralTag: 'cam00001',
          workerFolderPrefix: 'camoufox_sync_worker',
        });
        const camClone2 = prepareMainFirefoxProfileForWorker({
          workerId: 1,
          profilesRootDir: workersRoot,
          customProfilePath: srcProfile,
          forceCopy: true,
          useMasterProfile: true,
          fastReset: false,
          freshClone: true,
          workerFolderPrefix: 'camoufox_sync_worker',
        });
        expect(camClone1.mode).toBe('SYNCED_MAIN');
        expect(camClone1.usedMasterProfile).toBe(true);
        expect(camClone1.fastResetApplied).toBe(false);
        expect(path.basename(camClone1.profileDir)).toBe('camoufox_sync_worker_1_cam00001');
        expect(fs.existsSync(path.join(camClone1.profileDir, 'extensions', 'omo@test.xpi'))).toBe(true);
        expect(fs.existsSync(path.join(camClone1.profileDir, 'compatibility.ini'))).toBe(false);
        expect(camClone2.profileDir).not.toBe(camClone1.profileDir);
        expect(path.basename(camClone2.profileDir)).toMatch(/^camoufox_sync_worker_1_[a-f0-9]{8}$/);

        // 4. removeEphemeralFirefoxCloneDir menghapus clone Firefox & Camoufox dengan aman & menolak hapus master/chrome/source
        expect(await removeEphemeralFirefoxCloneDir(clone1.profileDir, workersRoot)).toBe(true);
        expect(fs.existsSync(clone1.profileDir)).toBe(false);
        expect(await removeEphemeralFirefoxCloneDir(camClone1.profileDir, workersRoot)).toBe(true);
        expect(fs.existsSync(camClone1.profileDir)).toBe(false);
        expect(await removeEphemeralFirefoxCloneDir(masterDir, workersRoot)).toBe(false);
        expect(await removeEphemeralFirefoxCloneDir(masterCamDir, workersRoot)).toBe(false);
        expect(await removeEphemeralFirefoxCloneDir(chromeWorkerDir, workersRoot)).toBe(false);
        expect(await removeEphemeralFirefoxCloneDir(srcProfile, workersRoot)).toBe(false);
        expect(fs.existsSync(masterDir)).toBe(true);
        expect(fs.existsSync(masterCamDir)).toBe(true);
        expect(fs.existsSync(chromeWorkerDir)).toBe(true);
        expect(fs.existsSync(srcProfile)).toBe(true);

        // 5. cleanupStaleEphemeralFirefoxClones menghormati batas workerId & folderPrefix
        const legacyW1 = path.join(workersRoot, 'firefox_main_sync_worker_1');
        const worker10Clone = path.join(workersRoot, 'firefox_main_sync_worker_10_abcd1234');
        const worker2Clone = path.join(workersRoot, 'firefox_main_sync_worker_2_ef567890');
        const legacyCamW1 = path.join(workersRoot, 'camoufox_sync_worker_1');
        const camWorker2 = path.join(workersRoot, 'camoufox_sync_worker_2_11223344');
        fs.mkdirSync(legacyW1, { recursive: true });
        fs.mkdirSync(worker10Clone, { recursive: true });
        fs.mkdirSync(worker2Clone, { recursive: true });
        fs.mkdirSync(legacyCamW1, { recursive: true });
        fs.mkdirSync(camWorker2, { recursive: true });

        const removedFxW1 = cleanupStaleEphemeralFirefoxClones(workersRoot, 1, 'firefox_main_sync_worker');
        expect(removedFxW1).toBe(2); // clone2 + legacyW1
        expect(fs.existsSync(clone2.profileDir)).toBe(false);
        expect(fs.existsSync(legacyW1)).toBe(false);
        expect(fs.existsSync(worker10Clone)).toBe(true);
        expect(fs.existsSync(worker2Clone)).toBe(true);
        expect(fs.existsSync(camClone2.profileDir)).toBe(true);
        expect(fs.existsSync(legacyCamW1)).toBe(true);

        const removedCamW1 = cleanupStaleEphemeralFirefoxClones(workersRoot, 1, 'camoufox_sync_worker');
        expect(removedCamW1).toBe(2); // camClone2 + legacyCamW1
        expect(fs.existsSync(camClone2.profileDir)).toBe(false);
        expect(fs.existsSync(legacyCamW1)).toBe(false);
        expect(fs.existsSync(camWorker2)).toBe(true);

        // 6. cleanupStaleEphemeralFirefoxClones tanpa prefix menyapu semua clone Firefox Utama & Camoufox sisa
        const removedAll = cleanupStaleEphemeralFirefoxClones(workersRoot);
        expect(removedAll).toBe(3); // worker10Clone + worker2Clone + camWorker2
        expect(fs.existsSync(worker10Clone)).toBe(false);
        expect(fs.existsSync(worker2Clone)).toBe(false);
        expect(fs.existsSync(camWorker2)).toBe(false);
        expect(fs.existsSync(masterDir)).toBe(true);
        expect(fs.existsSync(masterCamDir)).toBe(true);
        expect(fs.existsSync(chromeWorkerDir)).toBe(true);

        // 7. captureCamoufoxCompatibilityIni + seedCamoufoxCompatibilityIni menanamkan compatibility.ini persis untuk clone baru
        const fakeCamBinDir = path.join(tmpBase, 'camoucat-159');
        const fakeCamExe = path.join(fakeCamBinDir, 'camoucat.exe');
        const compatCloneA = path.join(workersRoot, 'camoufox_sync_worker_9_aaaaaaaa');
        const compatCloneB = path.join(workersRoot, 'camoufox_sync_worker_9_bbbbbbbb');
        fs.mkdirSync(fakeCamBinDir, { recursive: true });
        fs.mkdirSync(compatCloneA, { recursive: true });
        fs.mkdirSync(compatCloneB, { recursive: true });
        fs.writeFileSync(fakeCamExe, 'camoucat-exe');
        const nativeCompatIni = [
          '[Compatibility]',
          'LastVersion=159.0-beta.48_20261214084429/20261214084429',
          'LastOSABI=WINNT_x86_64-msvc',
          `LastPlatformDir=${fakeCamBinDir}`,
          `LastAppDir=${path.join(fakeCamBinDir, 'browser')}`,
          '',
        ].join('\r\n');
        fs.writeFileSync(path.join(compatCloneA, 'compatibility.ini'), nativeCompatIni, 'utf8');

        expect(captureCamoufoxCompatibilityIni(compatCloneA, fakeCamExe, workersRoot)).toBe(true);
        expect(fs.existsSync(path.join(masterCamDir, 'compatibility.ini'))).toBe(true);
        expect(seedCamoufoxCompatibilityIni(compatCloneB, fakeCamExe, workersRoot)).toBe(true);
        expect(fs.readFileSync(path.join(compatCloneB, 'compatibility.ini'), 'utf8')).toBe(
          nativeCompatIni
        );
      } finally {
        fs.rmSync(tmpBase, { recursive: true, force: true });
      }
    });

    it('retries transient upstream 407 in LocalProxyBridge and never leaks 407 Sign-In challenge to browser', async () => {
      let attemptCount = 0;
      let always407 = false;
      const mockUpstream = net.createServer((sock) => {
        sock.once('data', (chunk) => {
          attemptCount++;
          const txt = chunk.toString('latin1');
          expect(txt).toContain('Proxy-Authorization: Basic ');
          if (always407 || attemptCount === 1) {
            sock.end('HTTP/1.1 407 Proxy Authentication Required\r\nProxy-Authenticate: Basic realm="Mock"\r\nContent-Length: 0\r\n\r\n');
          } else {
            sock.write('HTTP/1.1 200 Connection Established\r\n\r\n');
            sock.on('data', (d) => sock.write(d));
          }
        });
      });
      await new Promise<void>((resolve) => mockUpstream.listen(0, '127.0.0.1', resolve));
      const upPort = (mockUpstream.address() as net.AddressInfo).port;
      const bridge = await LocalProxyBridge.start({
        server: `http://127.0.0.1:${upPort}`,
        username: 'demoUser',
        password: 'demoPassword',
      });

      try {
        // 1) Transient 407 on attempt 1 recovers cleanly on retry without exposing 407
        const resp1 = await new Promise<string>((resolve, reject) => {
          const c = net.connect(bridge.port, '127.0.0.1');
          c.once('connect', () => {
            c.write('CONNECT www.roblox.com:443 HTTP/1.1\r\nHost: www.roblox.com:443\r\n\r\n');
          });
          c.once('data', (d) => {
            c.destroy();
            resolve(d.toString('latin1'));
          });
          c.once('error', reject);
        });
        expect(resp1).toContain('200 Connection Established');
        expect(attemptCount).toBe(2);

        // 2) Persistent upstream 407 is sanitized into 502 without Proxy-Authenticate
        always407 = true;
        const resp2 = await new Promise<string>((resolve, reject) => {
          const c = net.connect(bridge.port, '127.0.0.1');
          c.once('connect', () => {
            c.write('CONNECT www.roblox.com:443 HTTP/1.1\r\nHost: www.roblox.com:443\r\n\r\n');
          });
          c.once('data', (d) => {
            c.destroy();
            resolve(d.toString('latin1'));
          });
          c.once('error', reject);
        });
        expect(resp2).toContain('502 Bad Gateway');
        expect(resp2).not.toContain('407');
        expect(resp2).not.toContain('Proxy-Authenticate');
      } finally {
        bridge.close();
        mockUpstream.close();
      }
    });

    it('detects roblox/home visit in places.sqlite and clears only Roblox auth cookies in cookies.sqlite', () => {
      const tmpProf = fs.mkdtempSync(path.join(os.tmpdir(), 'rage-ff-sqlite-'));
      try {
        const cookiesDb = new DatabaseSync(path.join(tmpProf, 'cookies.sqlite'));
        cookiesDb.exec(
          'CREATE TABLE moz_cookies (id INTEGER PRIMARY KEY, name TEXT, value TEXT, host TEXT, lastAccessed INTEGER);'
        );
        cookiesDb
          .prepare('INSERT INTO moz_cookies (name, value, host, lastAccessed) VALUES (?, ?, ?, ?)')
          .run('.ROBLOSECURITY', 'secret_rbx_cookie_1234567890123456', '.roblox.com', 100);
        cookiesDb
          .prepare('INSERT INTO moz_cookies (name, value, host, lastAccessed) VALUES (?, ?, ?, ?)')
          .run('_px3', 'spent_px3_token', '.roblox.com', 100);
        cookiesDb
          .prepare('INSERT INTO moz_cookies (name, value, host, lastAccessed) VALUES (?, ?, ?, ?)')
          .run('RBXEventTrackerV2', 'spent_tracker', '.roblox.com', 100);
        cookiesDb
          .prepare('INSERT INTO moz_cookies (name, value, host, lastAccessed) VALUES (?, ?, ?, ?)')
          .run('timestamp', 'ark_session', '.arkoselabs.com', 100);
        cookiesDb
          .prepare('INSERT INTO moz_cookies (name, value, host, lastAccessed) VALUES (?, ?, ?, ?)')
          .run('SID', 'google_session_keep_intact', '.google.com', 100);
        cookiesDb.close();

        fs.mkdirSync(path.join(tmpProf, 'storage', 'default', 'https+++www.roblox.com', 'ls'), {
          recursive: true,
        });
        fs.mkdirSync(path.join(tmpProf, 'storage', 'default', 'https+++roblox-api.arkoselabs.com', 'ls'), {
          recursive: true,
        });
        fs.mkdirSync(path.join(tmpProf, 'storage', 'default', 'moz-extension+++abc123'), {
          recursive: true,
        });

        const removed = clearRobloxAuthCookiesInSqlite(tmpProf);
        expect(removed).toBe(4);
        const removedStorage = clearRobloxAndCaptchaStorage(tmpProf);
        expect(removedStorage).toBe(2);
        expect(fs.existsSync(path.join(tmpProf, 'storage', 'default', 'https+++www.roblox.com'))).toBe(false);
        expect(
          fs.existsSync(path.join(tmpProf, 'storage', 'default', 'https+++roblox-api.arkoselabs.com'))
        ).toBe(false);
        expect(fs.existsSync(path.join(tmpProf, 'storage', 'default', 'moz-extension+++abc123'))).toBe(true);

        const verifyCookiesDb = new DatabaseSync(path.join(tmpProf, 'cookies.sqlite'));
        const rows = verifyCookiesDb.prepare('SELECT name, host FROM moz_cookies').all() as Array<{
          name: string;
          host: string;
        }>;
        verifyCookiesDb.close();
        expect(rows).toEqual([{ name: 'SID', host: '.google.com' }]);

        const nowMs = Date.now();
        const placesDb = new DatabaseSync(path.join(tmpProf, 'places.sqlite'));
        placesDb.exec(
          'CREATE TABLE moz_places (id INTEGER PRIMARY KEY, url TEXT); CREATE TABLE moz_historyvisits (id INTEGER PRIMARY KEY, place_id INTEGER, visit_date INTEGER);'
        );
        placesDb.prepare('INSERT INTO moz_places (id, url) VALUES (1, ?)').run('https://www.roblox.com/home?nu=true');
        placesDb.prepare('INSERT INTO moz_historyvisits (place_id, visit_date) VALUES (1, ?)').run(nowMs * 1000);
        placesDb.close();

        expect(hasRecentRobloxHomeVisit(tmpProf, nowMs - 1000)).toBe(true);
        expect(hasRecentRobloxHomeVisit(tmpProf, nowMs + 60000)).toBe(false);
      } finally {
        fs.rmSync(tmpProf, { recursive: true, force: true });
      }
    });

    it('blocks telemetry/safebrowsing/heavy-media locally in LocalProxyBridge data-saver without hitting upstream while preserving Roblox/CAPTCHA hosts', async () => {
      expect(isBlockedByDataSaver('safebrowsing.googleapis.com', { dataSaver: true })).toBe(true);
      expect(isBlockedByDataSaver('metrics.roblox.com', { dataSaver: true })).toBe(true);
      expect(isBlockedByDataSaver('ecsv2.roblox.com', { dataSaver: true })).toBe(true);
      expect(isBlockedByDataSaver('locale.roblox.com', { dataSaver: true })).toBe(true);
      expect(isBlockedByDataSaver('clients2.google.com', { dataSaver: true })).toBe(true);
      expect(isBlockedByDataSaver('mozilla.cloudflare-dns.com', { dataSaver: true })).toBe(true);
      expect(isBlockedByDataSaver('ciscobinary.openh264.org', { dataSaver: true })).toBe(true);
      expect(isBlockedByDataSaver('archive.mozilla.org', { dataSaver: true })).toBe(true);
      expect(isBlockedByDataSaver('redirector.gvt1.com', { dataSaver: true })).toBe(true);
      expect(isBlockedByDataSaver('assetdelivery.roblox.com', { dataSaver: true })).toBe(true);
      expect(isBlockedByDataSaver('catalog.roblox.com', { dataSaver: true })).toBe(true);
      expect(isBlockedByDataSaver('privatemessages.roblox.com', { dataSaver: true })).toBe(true);
      expect(isBlockedByDataSaver('usermoderation.roblox.com', { dataSaver: true })).toBe(true);
      expect(isBlockedByDataSaver('realtime-signalr.roblox.com', { dataSaver: true })).toBe(true);
      expect(isBlockedByDataSaver('sentry-relay.rbxinfra.com', { dataSaver: true })).toBe(true);
      // Pastikan subdomain account/UI/localization Roblox TIDAK diblokir agar tidak memicu "Please try again"
      expect(isBlockedByDataSaver('accountsettings.roblox.com', { dataSaver: true })).toBe(false);
      expect(isBlockedByDataSaver('accountinformation.roblox.com', { dataSaver: true })).toBe(false);
      expect(isBlockedByDataSaver('translations.roblox.com', { dataSaver: true })).toBe(false);
      expect(isBlockedByDataSaver('themes.roblox.com', { dataSaver: true })).toBe(false);
      expect(isBlockedByDataSaver('apis.roblox.com', { dataSaver: true })).toBe(false);
      expect(
        isBlockedByDataSaver('prod-games-particle.merino.prod.webservices.mozgcp.net', {
          dataSaver: true,
        })
      ).toBe(true);
      // Font & UI CreateAccount tetap diizinkan agar Arkose/PerimeterX tidak memicu "Please try again"
      expect(isBlockedByDataSaver('images.rbxcdn.com', { dataSaver: true, blockHeavyMedia: true })).toBe(
        false
      );
      expect(isBlockedByDataSaver('fonts.gstatic.com', { dataSaver: true, blockHeavyMedia: true })).toBe(
        false
      );
      expect(isBlockedByDataSaver('fonts.googleapis.com', { dataSaver: true, blockHeavyMedia: true })).toBe(
        false
      );
      expect(isBlockedByDataSaver('tr.rbxcdn.com', { dataSaver: true, blockHeavyMedia: false })).toBe(false);
      expect(isBlockedByDataSaver('tr.rbxcdn.com', { dataSaver: true, blockHeavyMedia: true })).toBe(true);
      expect(isBlockedByDataSaver('t3.rbxcdn.com', { dataSaver: true, blockHeavyMedia: true })).toBe(true);
      expect(isBlockedByDataSaver('roblox-api.arkoselabs.com', { dataSaver: true, blockHeavyMedia: true })).toBe(
        false
      );
      expect(isBlockedByDataSaver('client.px-cloud.net', { dataSaver: true, blockHeavyMedia: true })).toBe(
        false
      );
      expect(isBlockedByDataSaver('auth.roblox.com', { dataSaver: true, blockHeavyMedia: true })).toBe(
        false
      );
      expect(isBlockedByDataSaver('js.rbxcdn.com', { dataSaver: true, blockHeavyMedia: true })).toBe(
        false
      );

      let upstreamHits = 0;
      const mockUpstream = net.createServer((sock) => {
        sock.once('data', () => {
          upstreamHits++;
          sock.write('HTTP/1.1 200 Connection Established\r\n\r\n');
          sock.on('data', (d) => sock.write(d));
        });
      });
      await new Promise<void>((resolve) => mockUpstream.listen(0, '127.0.0.1', resolve));
      const upPort = (mockUpstream.address() as net.AddressInfo).port;

      const bridge = await LocalProxyBridge.start({
        server: `http://127.0.0.1:${upPort}`,
        username: 'u',
        password: 'p',
        dataSaver: true,
        blockHeavyMedia: true,
      });

      const sendConnect = (hostPort: string) =>
        new Promise<string>((resolve, reject) => {
          const c = net.connect(bridge.port, '127.0.0.1');
          c.once('connect', () => {
            c.write(`CONNECT ${hostPort} HTTP/1.1\r\nHost: ${hostPort}\r\n\r\n`);
          });
          c.once('data', (d) => {
            c.destroy();
            resolve(d.toString('latin1'));
          });
          c.once('error', reject);
        });

      try {
        const rBlocked1 = await sendConnect('safebrowsing.googleapis.com:443');
        const rBlocked2 = await sendConnect('tr.rbxcdn.com:443');
        const rBlocked3 = await sendConnect('www.googletagmanager.com:443');
        expect(rBlocked1).toContain('403 Forbidden');
        expect(rBlocked2).toContain('403 Forbidden');
        expect(rBlocked3).toContain('403 Forbidden');
        expect(upstreamHits).toBe(0);

        const rAllowed = await sendConnect('auth.roblox.com:443');
        expect(rAllowed).toContain('200 Connection Established');
        expect(upstreamHits).toBe(1);

        const stats = bridge.getStats();
        expect(stats.blockedRequests).toBe(3);
        expect(stats.proxiedRequests).toBe(1);
        expect(stats.bytesTransferred).toBeGreaterThan(0);

        const prefs = buildFirefoxDataSaverPrefs(true).join('\n');
        expect(prefs).toContain('browser.safebrowsing.malware.enabled", false');
        expect(prefs).toContain('toolkit.telemetry.enabled", false');
        expect(prefs).toContain('browser.startup.page", 0');
        expect(prefs).toContain('browser.cache.disk.enable", true');
        expect(prefs).toContain('network.trr.mode", 5');
        expect(prefs).toContain('media.gmp-provider.enabled", false');
        expect(prefs).toContain('dom.ipc.processCount", 1');
        expect(prefs).toContain('dom.ipc.processPrelaunch.enabled", false');
        expect(prefs).toContain('browser.cache.disk.capacity", 65536');
        expect(prefs).toContain('browser.cache.memory.capacity", 32768');
        expect(prefs).toContain('browser.cache.check_doc_frequency", 3');

        expect(FIREFOX_PROXY_BYPASS_LIST).toContain('localhost');
        expect(FIREFOX_PROXY_BYPASS_LIST).toContain('127.0.0.1');
        expect(FIREFOX_PROXY_BYPASS_LIST).toContain('.omocaptcha.com');
        expect(FIREFOX_PROXY_BYPASS_LIST).toContain('.omocaptcha.net');
        expect(FIREFOX_PROXY_BYPASS_LIST).toContain('.yescaptcha.com');
        expect(FIREFOX_PROXY_BYPASS_LIST).toContain('.cloudemulator.net');
        expect(FIREFOX_PROXY_BYPASS_LIST).not.toContain('roblox.com');
        expect(FIREFOX_PROXY_BYPASS_LIST).not.toContain('arkoselabs.com');

        const webAuthnPrefs = buildFirefoxDisableWebAuthnPrefs().join('\n');
        expect(webAuthnPrefs).toContain('user_pref("security.webauth.webauthn", false);');
        expect(webAuthnPrefs).toContain('user_pref("security.webauth.webauthn_enable_usbtoken", false);');
        expect(webAuthnPrefs).toContain('user_pref("security.webauth.webauthn_enable_softtoken", false);');
        expect(webAuthnPrefs).toContain('user_pref("security.webauth.ctap2", false);');
        expect(webAuthnPrefs).toContain('user_pref("dom.security.credentialmanagement.identity.enabled", false);');
        expect(webAuthnPrefs).toContain('user_pref("dom.webauthn.enabled", false);');
        expect(webAuthnPrefs).toContain('user_pref("media.peerconnection.enabled", false);');
        expect(webAuthnPrefs).toContain('user_pref("network.http.http3.enable", false);');

        const fpSamples = new Set<string>();
        const rectSamples = new Set<string>();
        for (let i = 0; i < 20; i++) {
          const fp = buildFirefoxUniqueAccountFingerprintPrefs().join('\n');
          expect(fp).toContain('user_pref("privacy.fingerprintingProtection", false);');
          expect(fp).toContain('user_pref("privacy.resistFingerprinting.randomDataOnCanvasExtract", false);');
          expect(fp).toContain('user_pref("security.ssl.disable_session_identifiers", false);');
          expect(fp).toMatch(/user_pref\("dom\.maxHardwareConcurrency", (4|6|8|12|16)\);/);
          fpSamples.add(fp);

          const jr = applyWindowRectAccountJitter({ x: 0, y: 0, width: 960, height: 520 });
          expect(jr.width).toBeGreaterThanOrEqual(380);
          expect(jr.height).toBeGreaterThanOrEqual(420);
          rectSamples.add(`${jr.x},${jr.y},${jr.width},${jr.height}`);
        }
        expect(fpSamples.size).toBeGreaterThan(1);
        expect(rectSamples.size).toBeGreaterThan(1);
      } finally {
        bridge.close();
        mockUpstream.close();
      }
    });

    it('preserves browser HTTP cache when prepareWorkerProfileDir cleans cookies with preserveCache=true and serves v1.3.1 data-saver userscript', async () => {
      const profileDir = BrowserAssistService.prepareWorkerProfileDir('CHROME', 9, true, false);
      const cacheDir = path.join(profileDir, 'Default', 'Cache');
      const cookiesFile = path.join(profileDir, 'Default', 'Cookies');
      const extIdbDir = path.join(
        profileDir,
        'Default',
        'IndexedDB',
        'chrome-extension_jinjaccalgkegednnccohejagnlnfdag_0.indexeddb.leveldb'
      );
      const siteIdbDir = path.join(
        profileDir,
        'Default',
        'IndexedDB',
        'https_www.roblox.com_0.indexeddb.leveldb'
      );
      try {
        fs.mkdirSync(cacheDir, { recursive: true });
        fs.mkdirSync(extIdbDir, { recursive: true });
        fs.mkdirSync(siteIdbDir, { recursive: true });
        fs.writeFileSync(path.join(cacheDir, 'data_0'), 'cached-rbx-js-bundle');
        fs.writeFileSync(path.join(extIdbDir, '000003.log'), 'vm-script-storage');
        fs.writeFileSync(path.join(siteIdbDir, '000003.log'), 'rbx-site-idb');
        fs.writeFileSync(cookiesFile, 'stale-cookie-bytes');

        BrowserAssistService.prepareWorkerProfileDir('CHROME', 9, true, true);
        expect(fs.existsSync(path.join(cacheDir, 'data_0'))).toBe(true);
        expect(fs.existsSync(path.join(extIdbDir, '000003.log'))).toBe(true);
        expect(fs.existsSync(siteIdbDir)).toBe(false);
        expect(fs.existsSync(cookiesFile)).toBe(false);
      } finally {
        fs.rmSync(profileDir, { recursive: true, force: true });
      }

      const app = createApp();
      const directScript = buildManualUserscriptSource();
      expect(directScript).toContain('/(?:^|;\\s*)_px3=/');
      expect(directScript).not.toContain('/(?:^|;s*)_px3=/');

      const res = await request(app)
        .get('/api/v1/registration/rage-autofill.user.js')
        .set('Host', '127.0.0.1:4000');
      expect(res.status).toBe(200);
      expect(res.text).toContain('1.6.2');
      expect(res.text).toContain('document-start');
      expect(res.text).toContain('window.stop()');
      expect(res.text).not.toContain('rw=');
      expect(res.text).toContain('/(?:^|;\\s*)_px3=/');
      expect(res.text).not.toContain('/(?:^|;s*)_px3=/');
      // Pastikan skrip autofill & userscript valid secara sintaksis
      expect(() => new Function(`return (${ROBLOX_SIGNUP_AUTOFILL_BROWSER_FN})`)).not.toThrow();
      expect(() => new Function('GM_xmlhttpRequest', res.text)).not.toThrow();
    });

    it('prevents cross-worker autofill leak when Worker #1 finishes before Worker #2 and binds loopback worker cookie in SQLite', async () => {
      const app = createApp();
      const tmpProf = fs.mkdtempSync(path.join(os.tmpdir(), 'rage-ff-wcookie-'));
      try {
        const dbFile = new DatabaseSync(path.join(tmpProf, 'cookies.sqlite'));
        dbFile.exec(
          `PRAGMA user_version = 17;
          CREATE TABLE moz_cookies (
            id INTEGER PRIMARY KEY,
            originAttributes TEXT NOT NULL DEFAULT '',
            name TEXT,
            value TEXT,
            host TEXT,
            path TEXT,
            expiry INTEGER,
            lastAccessed INTEGER,
            creationTime INTEGER,
            isSecure INTEGER,
            isHttpOnly INTEGER,
            inBrowserElement INTEGER DEFAULT 0,
            sameSite INTEGER DEFAULT 0,
            schemeMap INTEGER DEFAULT 0
          );`
        );
        dbFile.close();

        expect(setWorkerLoopbackCookieInSqlite(tmpProf, 2)).toBe(true);
        const verifyDb = new DatabaseSync(path.join(tmpProf, 'cookies.sqlite'));
        const rows = verifyDb
          .prepare('SELECT host, name, value, expiry FROM moz_cookies ORDER BY host ASC')
          .all() as Array<{ host: string; name: string; value: string; expiry: number }>;
        verifyDb.close();
        expect(rows.map(({ host, name, value }) => ({ host, name, value }))).toEqual([
          { host: '127.0.0.1', name: 'rage_worker_id', value: '2' },
          { host: 'localhost', name: 'rage_worker_id', value: '2' },
        ]);
        // Pastikan expiry ditulis dalam milidetik (> 20 hari ke depan dari epoch ms), bukan detik
        const minExpiryMs = Date.now() + 20 * 86400 * 1000;
        for (const row of rows) {
          expect(row.expiry).toBeGreaterThan(minExpiryMs);
        }
      } finally {
        fs.rmSync(tmpProf, { recursive: true, force: true });
      }

      // Simulasi bug yang dilaporkan: Worker #1 sudah selesai, sementara Worker #2 masih mengerjakan "dimsongkang1"
      const targetsMap = (BrowserAssistService as any).activeAutofillTargets as Map<number, any>;
      const batchStateRef = (BrowserAssistService as any).batchState;
      const origWorkers = batchStateRef.workers;
      try {
        batchStateRef.workers = [{ workerId: 1 }, { workerId: 2 }];
        targetsMap.clear();
        targetsMap.set(2, {
          workerId: 2,
          candidateId: 'cand-w2',
          username: 'dimsongkang1',
          password: 'Password!1234',
          birthMonth: 'Jan',
          birthDay: '02',
          birthYear: '2001',
          gender: 'MALE',
        });

        // 1) Worker #1 meminta ?workerId=1 -> HARUS null, tidak boleh ikut mengerjakan dimsongkang1
        const w1Res = await request(app)
          .get('/api/v1/registration/manual-autofill-json?workerId=1')
          .set('Host', '127.0.0.1:4000');
        expect(w1Res.status).toBe(200);
        expect(w1Res.body.data).toBeNull();

        // 2) Request tanpa workerId & tanpa cookie saat multi-worker -> HARUS ditolak (MISSING_WORKER_ID), tidak bocor ke dimsongkang1
        const noIdRes = await request(app)
          .get('/api/v1/registration/manual-autofill-json')
          .set('Host', '127.0.0.1:4000');
        expect(noIdRes.status).toBe(200);
        expect(noIdRes.body.data).toBeNull();
        expect(noIdRes.body.errorCode).toBe('MISSING_WORKER_ID');

        // 3) Request tanpa query workerId tetapi membawa cookie loopback rage_worker_id=2 -> tetap akurat ke Worker #2
        const cookieRes = await request(app)
          .get('/api/v1/registration/manual-autofill-json')
          .set('Host', '127.0.0.1:4000')
          .set('Cookie', 'rage_worker_id=2');
        expect(cookieRes.status).toBe(200);
        expect(cookieRes.body.data?.username).toBe('dimsongkang1');
        expect(cookieRes.body.data?.workerId).toBe(2);

        // 4) Bookmarklet bridge tanpa workerId saat multi-worker -> aman (tidak bocor), dengan cookie -> isi dimsongkang1
        const bridgeNoId = await request(app)
          .get('/api/v1/registration/manual-autofill-bridge?origin=https://www.roblox.com')
          .set('Host', '127.0.0.1:4000');
        expect(bridgeNoId.status).toBe(200);
        expect(bridgeNoId.text).not.toContain('dimsongkang1');

        const bridgeWithCookie = await request(app)
          .get('/api/v1/registration/manual-autofill-bridge?origin=https://www.roblox.com')
          .set('Host', '127.0.0.1:4000')
          .set('Cookie', 'rage_worker_id=2');
        expect(bridgeWithCookie.status).toBe(200);
        expect(bridgeWithCookie.text).toContain('dimsongkang1');
      } finally {
        targetsMap.clear();
        batchStateRef.workers = origWorkers;
      }
    });

    it('computes responsive split-screen worker window tiles and patches Firefox xulstore.json cleanly', () => {
      const workArea = { x: 0, y: 0, width: 1920, height: 1040 };

      expect(computeGridDimensions(1, 'AUTO')).toBeNull();
      expect(computeWorkerWindowRect({ workerId: 1, totalWorkers: 1, workingArea: workArea })).toBeNull();

      expect(computeGridDimensions(2, 'AUTO')).toEqual({ cols: 2, rows: 1 });
      expect(computeGridDimensions(3, 'AUTO')).toEqual({ cols: 3, rows: 1 });
      expect(computeGridDimensions(3, 'GRID')).toEqual({ cols: 2, rows: 2 });
      expect(computeGridDimensions(4, 'AUTO')).toEqual({ cols: 2, rows: 2 });
      expect(computeGridDimensions(5, 'AUTO')).toEqual({ cols: 3, rows: 2 });

      expect(computeWorkerWindowRect({ workerId: 1, totalWorkers: 2, workingArea: workArea })).toEqual({
        x: 0,
        y: 0,
        width: 960,
        height: 1040,
      });
      expect(computeWorkerWindowRect({ workerId: 2, totalWorkers: 2, workingArea: workArea })).toEqual({
        x: 960,
        y: 0,
        width: 960,
        height: 1040,
      });
      expect(computeWorkerWindowRect({ workerId: 4, totalWorkers: 4, workingArea: workArea })).toEqual({
        x: 960,
        y: 520,
        width: 960,
        height: 520,
      });

      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rage-xul-'));
      try {
        const xulPath = path.join(tmpDir, 'xulstore.json');
        fs.writeFileSync(
          xulPath,
          JSON.stringify({
            'chrome://browser/content/browser.xhtml': {
              'main-window': { sizemode: 'maximized', screenX: '0', screenY: '0', width: '1920', height: '1080' },
            },
            'chrome://browser/content/places/places.xhtml': { places: { width: '800' } },
          })
        );

        patchFirefoxXulstoreRect(tmpDir, { x: 960, y: 0, width: 960, height: 1040 });
        const updated = JSON.parse(fs.readFileSync(xulPath, 'utf8'));
        expect(updated['chrome://browser/content/browser.xhtml']['main-window']).toEqual({
          sizemode: 'normal',
          screenX: '960',
          screenY: '0',
          width: '960',
          height: '1040',
        });
        expect(updated['chrome://browser/content/places/places.xhtml']).toEqual({ places: { width: '800' } });
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });

    it('replaces timed-out or failed candidates with fresh username and password while marking old candidate FAILED', async () => {
      const job = JobManager.createJob({
        name: 'Timeout-Replacement-Test',
        generationConfig: {
          quantity: 1,
          prefix: 'dm',
          length: 10,
          passwordPrefix: 'PassKu',
          passwordLength: 16,
          includeSymbols: true,
        },
        autoStart: false,
      });
      await JobManager.processJob(job.id);
      const fullJob = JobManager.getJobById(job.id, true)!;
      const oldCand = fullJob.candidates![0];

      const replacement = BrowserAssistService.createReplacementCandidate({
        failedCandidateId: oldCand.id,
        reason: 'Worker #1: Batas waktu 120 detik habis',
        jobId: job.id,
        usernamePrefix: 'dm',
        usernameLength: 10,
        passwordPrefix: 'PassKu',
        passwordLength: 16,
        performedById: null,
      });

      const oldUpdated = GeneratorService.getCandidateById(oldCand.id)!;
      expect(oldUpdated.registrationState).toBe('FAILED');
      expect(oldUpdated.lastError).toContain('120 detik');

      expect(replacement.id).not.toBe(oldCand.id);
      expect(replacement.candidateUsername).not.toBe(oldCand.candidateUsername);
      expect(replacement.candidateUsername.startsWith('dm')).toBe(true);
      expect(replacement.candidateUsername.length).toBe(10);
      expect(replacement.registrationState).toBe('VERIFICATION_REQUIRED');

      const newSecret = CredentialVault.retrieveSecretPayload(replacement.credentialId!).password;
      expect(newSecret.startsWith('PassKu')).toBe(true);
      expect(newSecret.length).toBe(16);

      const jobAfter = JobManager.getJobById(job.id)!;
      expect(jobAfter.totalCount).toBe(2);
      expect(jobAfter.failedCount).toBe(1);
      expect(jobAfter.verificationRequiredCount).toBe(1);

      // Pastikan batch > 100 akun tidak terpotong di 100 kandidat pada JobManager.getJobById
      const largeJob = JobManager.createJob({
        name: 'Large-Batch-250-Test',
        generationConfig: {
          quantity: 250,
          prefix: 'lg',
          length: 12,
          passwordPrefix: 'PassKu',
          passwordLength: 16,
          includeSymbols: true,
        },
        autoStart: false,
      });
      await JobManager.processJob(largeJob.id);
      const largeJobFull = JobManager.getJobById(largeJob.id, true)!;
      expect(largeJobFull.candidates?.length).toBe(250);
    });

    it('parses curl -x proxy strings, expands sticky port ranges, and encrypts/decrypts proxy-config in database', async () => {
      const parsed = BrowserAssistService.parseProxyString(
        'curl -x "http://demoUser:demoPass@gw.example.net:10000" https://api.ipify.org/'
      );
      expect(parsed).toEqual({
        server: 'http://gw.example.net:10000',
        username: 'demoUser',
        password: 'demoPass',
        display: 'gw.example.net:10000 (auth)',
      });

      const decodoParsed = BrowserAssistService.parseProxyString(
        'curl -U "sptdqlem6a:=Vl8nLjbGfl8r5Un2y" -x "th.decodo.com:30001" "https://ip.decodo.com/json"'
      );
      expect(decodoParsed).toEqual({
        server: 'http://th.decodo.com:30001',
        username: 'sptdqlem6a',
        password: '=Vl8nLjbGfl8r5Un2y',
        display: 'th.decodo.com:30001 (auth)',
      });

      const decodoSticky1 = BrowserAssistService.allocateUniqueStickyProxy(decodoParsed!, 1, 1);
      const decodoSticky2 = BrowserAssistService.allocateUniqueStickyProxy(decodoParsed!, 2, 1);
      expect(decodoSticky1.isDynamicSession).toBe(true);
      expect(decodoSticky1.proxy.server).toBe('http://th.decodo.com:30001');
      expect(decodoSticky2.isDynamicSession).toBe(true);
      expect(decodoSticky2.proxy.server).toBe('http://th.decodo.com:30002');
      expect(decodoSticky2.proxy.password).toBe('=Vl8nLjbGfl8r5Un2y');

      const expanded = BrowserAssistService.expandProxyLines([
        'curl -x "http://demoUser:demoPass@gw.example.net:10000-10002" https://api.ipify.org/',
      ]);
      expect(expanded).toEqual([
        'http://demoUser:demoPass@gw.example.net:10000',
        'http://demoUser:demoPass@gw.example.net:10001',
        'http://demoUser:demoPass@gw.example.net:10002',
      ]);

      const app = createApp();
      const loginRes = await request(app).post('/api/v1/auth/login').send({
        username: 'admin',
        password: process.env.ADMIN_SEED_PASSWORD || 'Admin@RobloxEngine2026!',
      });
      const csrf = loginRes.body.data.csrfToken;
      const cookieHeader = (loginRes.headers['set-cookie'] as unknown as string[])
        .map((c) => c.split(';')[0])
        .join('; ');

      const saveRes = await request(app)
        .post('/api/v1/registration/proxy-config')
        .set('Cookie', cookieHeader)
        .set('X-CSRF-Token', csrf)
        .send({ useProxy: true, proxyText: expanded.join('\n') });
      expect(saveRes.status).toBe(200);
      expect(saveRes.body.data.configured).toBe(true);

      const getRes = await request(app)
        .get('/api/v1/registration/proxy-config')
        .set('Cookie', cookieHeader);
      expect(getRes.status).toBe(200);
      expect(getRes.body.data.useProxy).toBe(true);
      expect(getRes.body.data.proxyText).toBe(expanded.join('\n'));
    });

    it('allocates a distinct unique sticky session per account for DataImpulse and template proxies', () => {
      const baseDi = BrowserAssistService.parseProxyString(
        'http://demoUser__cr.th;sessid.old1:demoPass@gw.dataimpulse.com:10000'
      )!;
      const alloc1 = BrowserAssistService.allocateUniqueStickyProxy(baseDi, 1, 1);
      const alloc2 = BrowserAssistService.allocateUniqueStickyProxy(baseDi, 2, 2);
      const alloc25 = BrowserAssistService.allocateUniqueStickyProxy(baseDi, 25, 1);

      expect(alloc1.isDynamicSession).toBe(true);
      expect(alloc1.proxy.server).toBe('http://gw.dataimpulse.com:823');
      expect(alloc2.proxy.server).toBe('http://gw.dataimpulse.com:823');
      expect(alloc1.proxy.username).toMatch(/^demoUser__cr\.th;sessid\.rg1a1[0-9a-f]{4}$/);
      expect(alloc2.proxy.username).toMatch(/^demoUser__cr\.th;sessid\.rg2a2[0-9a-f]{4}$/);
      expect(alloc25.proxy.username).toMatch(/^demoUser__cr\.th;sessid\.rg1a25[0-9a-f]{4}$/);
      expect(new Set([alloc1.proxy.username, alloc2.proxy.username, alloc25.proxy.username]).size).toBe(3);

      // Pastikan endpoint IP DataImpulse (seperti 74.81.81.81 / username __cr.*) juga mendapat ;sessid unik di port 823
      const baseIpDi = BrowserAssistService.parseProxyString(
        'curl -x "http://demoUser__cr.sa:demoPass@74.81.81.81:10000" https://api.ipify.org/'
      )!;
      const ipAlloc1 = BrowserAssistService.allocateUniqueStickyProxy(baseIpDi, 1, 1);
      const ipAlloc2 = BrowserAssistService.allocateUniqueStickyProxy(baseIpDi, 2, 2);
      expect(ipAlloc1.isDynamicSession).toBe(true);
      expect(ipAlloc1.proxy.server).toBe('http://74.81.81.81:823');
      expect(ipAlloc2.proxy.server).toBe('http://74.81.81.81:823');
      expect(ipAlloc1.proxy.username).toMatch(/^demoUser__cr\.sa;sessid\.rg1a1[0-9a-f]{4}$/);
      expect(ipAlloc2.proxy.username).toMatch(/^demoUser__cr\.sa;sessid\.rg2a2[0-9a-f]{4}$/);

      const tpl = BrowserAssistService.parseProxyString(
        'http://user-{SESSION}:pass@proxy.custom.net:9000'
      )!;
      const tplAlloc = BrowserAssistService.allocateUniqueStickyProxy(tpl, 4, 2);
      expect(tplAlloc.isDynamicSession).toBe(true);
      expect(tplAlloc.proxy.username).toMatch(/^user-rg2a4[0-9a-f]{4}$/);

      // Legion Proxy embedded _session-<id> & -sid-<id> auto-rotation with pure random alnum token matching original length (no rg1a prefix)
      const legion = BrowserAssistService.parseProxyString(
        'uorder54042_country-TH_session-zflnht74p0_sesstime-10:GVV4QohtYUctGZGK@budget.legionproxy.io:1337'
      )!;
      const leg1 = BrowserAssistService.allocateUniqueStickyProxy(legion, 1, 1);
      const leg2 = BrowserAssistService.allocateUniqueStickyProxy(legion, 2, 1);
      expect(leg1.isDynamicSession).toBe(true);
      expect(leg2.isDynamicSession).toBe(true);
      expect(leg1.proxy.server).toBe('http://budget.legionproxy.io:1337');
      expect(leg1.proxy.password).toBe('GVV4QohtYUctGZGK');
      expect(leg1.proxy.username).toMatch(
        /^uorder54042_country-TH_session-[0-9a-z]{10}_sesstime-10$/
      );
      expect(leg2.proxy.username).toMatch(
        /^uorder54042_country-TH_session-[0-9a-z]{10}_sesstime-10$/
      );
      expect(leg1.proxy.username).not.toContain('_session-rg1a');
      expect(leg1.proxy.username).not.toBe(leg2.proxy.username);

      const legionSid = BrowserAssistService.parseProxyString(
        'r_ae29c3fa9d-country-br-sid-054duo94bb-ttl-1440m:50a1309c25@prem-eu.legionproxy.io:1111'
      )!;
      const sid1 = BrowserAssistService.allocateUniqueStickyProxy(legionSid, 1, 1);
      const sid2 = BrowserAssistService.allocateUniqueStickyProxy(legionSid, 2, 1);
      expect(sid1.isDynamicSession).toBe(true);
      expect(sid1.proxy.server).toBe('http://prem-eu.legionproxy.io:1111');
      expect(sid1.proxy.password).toBe('50a1309c25');
      expect(sid1.proxy.username).toMatch(
        /^r_ae29c3fa9d-country-br-sid-[0-9a-z]{10}-ttl-1440m$/
      );
      expect(sid2.proxy.username).toMatch(
        /^r_ae29c3fa9d-country-br-sid-[0-9a-z]{10}-ttl-1440m$/
      );
      expect(sid1.proxy.username).not.toContain('-sid-rg1a');
      expect(sid1.proxy.username).not.toBe('r_ae29c3fa9d-country-br-sid-054duo94bb-ttl-1440m');
      expect(sid1.proxy.username).not.toBe(sid2.proxy.username);

      const staticProxy = BrowserAssistService.parseProxyString('198.51.100.10:8080')!;
      const staticAlloc = BrowserAssistService.allocateUniqueStickyProxy(staticProxy, 1, 1);
      expect(staticAlloc.isDynamicSession).toBe(false);
      expect(staticAlloc.proxy.server).toBe('http://198.51.100.10:8080');
    });

    it('auto-rotates dead DataImpulse sticky session on 503 NO_RAY in LocalProxyBridge so browser never loses connection', async () => {
      const seenUsernames: string[] = [];
      const mockUpstream = net.createServer((sock) => {
        sock.once('data', (chunk) => {
          const raw = chunk.toString('latin1');
          const authMatch = raw.match(/Proxy-Authorization:\s*Basic\s+([A-Za-z0-9+/=]+)/i);
          const decoded = authMatch ? Buffer.from(authMatch[1], 'base64').toString('utf8') : '';
          const user = decoded.split(':')[0] || '';
          seenUsernames.push(user);

          if (seenUsernames.length <= 5) {
            sock.end('HTTP/1.1 503 NO_RAY\r\nContent-Length: 0\r\n\r\n');
          } else {
            sock.write('HTTP/1.1 200 Connection Established\r\n\r\n');
            sock.on('data', (d) => sock.write(d));
          }
        });
      });
      await new Promise<void>((resolve) => mockUpstream.listen(0, '127.0.0.1', resolve));
      const upPort = (mockUpstream.address() as net.AddressInfo).port;

      const bridge = await LocalProxyBridge.start({
        server: `http://127.0.0.1:${upPort}`,
        username: '7111f2ad64fd156330de__cr.sa;sessid.rg1a20dead',
        password: 'demoPass',
      });

      try {
        // Simulasikan 2 request paralel di awal pembukaan tab sebelum sessionPinned = true
        const sendConnect = () =>
          new Promise<string>((resolve, reject) => {
            const c = net.connect(bridge.port, '127.0.0.1');
            c.once('connect', () => {
              c.write('CONNECT www.roblox.com:443 HTTP/1.1\r\nHost: www.roblox.com:443\r\n\r\n');
            });
            c.once('data', (d) => {
              c.destroy();
              resolve(d.toString('latin1'));
            });
            c.once('error', reject);
          });

        const [resp1, resp2] = await Promise.all([sendConnect(), sendConnect()]);

        expect(resp1).toContain('200 Connection Established');
        expect(resp2).toContain('200 Connection Established');
        expect(resp1).not.toContain('503 NO_RAY');
        expect(seenUsernames.length).toBe(7);
        expect(seenUsernames[0]).toBe('7111f2ad64fd156330de__cr.sa;sessid.rg1a20dead');
        expect(seenUsernames[1]).toMatch(/^7111f2ad64fd156330de__cr\.sa;sessid\./);
        expect(seenUsernames[2]).toMatch(/^7111f2ad64fd156330de__cr\.sa;sessid\./);
        // Pada percobaan ke-4..6 (termasuk attempt >= 4), WAJIB tetap mempertahankan ;sessid.<token> unik agar tidak jatuh ke rotating proxy
        expect(seenUsernames[3]).toMatch(/^7111f2ad64fd156330de__cr\.id;sessid\./);
        expect(seenUsernames[4]).toMatch(/^7111f2ad64fd156330de__cr\.[a-z]{2};sessid\./);
        expect(seenUsernames[5]).toMatch(/^7111f2ad64fd156330de__cr\.[a-z]{2};sessid\./);
        // Request paralel kedua harus memakai token sticky ter-pin yang persis sama dengan pemenang pertama
        expect(seenUsernames[6]).toBe(seenUsernames[5]);
        expect(new Set(seenUsernames.slice(0, 6)).size).toBe(6);
      } finally {
        bridge.close();
        mockUpstream.close();
      }
    });

    it('auto-rotates embedded _session- sticky proxy (LegionProxy pattern) on 503 before pinning IP', async () => {
      const seenUsernames: string[] = [];
      const mockUpstream = net.createServer((sock) => {
        sock.once('data', (chunk) => {
          const raw = chunk.toString('latin1');
          const authMatch = raw.match(/Proxy-Authorization:\s*Basic\s+([A-Za-z0-9+/=]+)/i);
          const decoded = authMatch ? Buffer.from(authMatch[1], 'base64').toString('utf8') : '';
          seenUsernames.push(decoded.split(':')[0] || '');

          if (seenUsernames.length <= 2) {
            sock.end('HTTP/1.1 503 Service Unavailable\r\nContent-Length: 0\r\n\r\n');
          } else {
            sock.write('HTTP/1.1 200 Connection Established\r\n\r\n');
          }
        });
      });
      await new Promise<void>((resolve) => mockUpstream.listen(0, '127.0.0.1', resolve));
      const upPort = (mockUpstream.address() as net.AddressInfo).port;

      const bridge = await LocalProxyBridge.start({
        server: `http://127.0.0.1:${upPort}`,
        username: 'uorder54042_country-TH_session-zflnht74p0_sesstime-10',
        password: 'demoPass',
      });

      try {
        const resp = await new Promise<string>((resolve, reject) => {
          const c = net.connect(bridge.port, '127.0.0.1');
          c.once('connect', () => {
            c.write('CONNECT www.roblox.com:443 HTTP/1.1\r\nHost: www.roblox.com:443\r\n\r\n');
          });
          c.once('data', (d) => {
            c.destroy();
            resolve(d.toString('latin1'));
          });
          c.once('error', reject);
        });

        expect(resp).toContain('200 Connection Established');
        expect(seenUsernames.length).toBe(3);
        expect(seenUsernames[0]).toBe('uorder54042_country-TH_session-zflnht74p0_sesstime-10');
        expect(seenUsernames[1]).toMatch(/^uorder54042_country-TH_session-[a-z0-9]+_sesstime-10$/);
        expect(seenUsernames[2]).toMatch(/^uorder54042_country-TH_session-[a-z0-9]+_sesstime-10$/);
        expect(new Set(seenUsernames).size).toBe(3);
      } finally {
        bridge.close();
        mockUpstream.close();
      }
    });

    it('creates a sanitized Master Warm Profile (preserving other history/cookies/extensions, wiping Roblox) and fast-resets workers on close & reopen', () => {
      const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'rage-master-warm-'));
      try {
        const srcProfile = path.join(tmpBase, 'source.default-release');
        const workersRoot = path.join(tmpBase, 'worker_profiles');
        fs.mkdirSync(path.join(srcProfile, 'extensions'), { recursive: true });
        fs.mkdirSync(path.join(srcProfile, 'storage', 'default', 'moz-extension+++vm123'), {
          recursive: true,
        });
        fs.mkdirSync(path.join(srcProfile, 'storage', 'default', 'https+++www.roblox.com', 'ls'), {
          recursive: true,
        });
        fs.writeFileSync(path.join(srcProfile, 'extensions', 'vm.xpi'), 'vm-bytes');
        fs.writeFileSync(
          path.join(srcProfile, 'storage', 'default', 'moz-extension+++vm123', 'idb.sqlite'),
          'vm-idb'
        );
        fs.writeFileSync(
          path.join(srcProfile, 'prefs.js'),
          'user_pref("network.proxy.type", 1);\nuser_pref("network.proxy.http", "1.2.3.4");\nuser_pref("browser.startup.homepage", "https://www.google.com");\n'
        );
        fs.writeFileSync(path.join(srcProfile, 'sessionstore.jsonlz4'), 'old-tab-state');

        const cdb = new DatabaseSync(path.join(srcProfile, 'cookies.sqlite'));
        cdb.exec(
          'CREATE TABLE moz_cookies (id INTEGER PRIMARY KEY, originAttributes TEXT NOT NULL DEFAULT \'\', name TEXT, value TEXT, host TEXT, lastAccessed INTEGER);'
        );
        cdb
          .prepare('INSERT INTO moz_cookies (name, value, host, lastAccessed) VALUES (?, ?, ?, ?)')
          .run('.ROBLOSECURITY', 'secret_rbx_token_1234567890123456', '.roblox.com', 100);
        cdb
          .prepare('INSERT INTO moz_cookies (name, value, host, lastAccessed) VALUES (?, ?, ?, ?)')
          .run('__cf_bm', 'ark_cf_token', '.arkoselabs.com', 100);
        cdb
          .prepare('INSERT INTO moz_cookies (name, value, host, lastAccessed) VALUES (?, ?, ?, ?)')
          .run('PREF', 'yt_keep_me', '.youtube.com', 100);
        cdb
          .prepare('INSERT INTO moz_cookies (name, value, host, lastAccessed) VALUES (?, ?, ?, ?)')
          .run('NID', 'google_keep_me', '.google.com', 100);
        cdb.close();

        const pdb = new DatabaseSync(path.join(srcProfile, 'places.sqlite'));
        pdb.exec(`
          CREATE TABLE moz_origins (id INTEGER PRIMARY KEY, prefix TEXT, host TEXT, frecency INTEGER);
          CREATE TABLE moz_places (id INTEGER PRIMARY KEY, url TEXT, origin_id INTEGER);
          CREATE TABLE moz_historyvisits (id INTEGER PRIMARY KEY, place_id INTEGER, visit_date INTEGER);
        `);
        pdb.prepare('INSERT INTO moz_origins (id, prefix, host, frecency) VALUES (1, ?, ?, 10)').run('https://', 'www.roblox.com');
        pdb.prepare('INSERT INTO moz_origins (id, prefix, host, frecency) VALUES (2, ?, ?, 10)').run('https://', 'www.youtube.com');
        pdb.prepare('INSERT INTO moz_places (id, url, origin_id) VALUES (1, ?, 1)').run('https://www.roblox.com/CreateAccount');
        pdb.prepare('INSERT INTO moz_places (id, url, origin_id) VALUES (2, ?, 1)').run('https://js.rbxcdn.com/main.js');
        pdb.prepare('INSERT INTO moz_places (id, url, origin_id) VALUES (3, ?, 2)').run('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
        pdb.prepare('INSERT INTO moz_places (id, url, origin_id) VALUES (4, ?, 2)').run('https://github.com/explore');
        pdb.prepare('INSERT INTO moz_historyvisits (place_id, visit_date) VALUES (1, 1000), (3, 1000)').run();
        pdb.close();

        // 1. Buat & sterilkan Master Profile
        const masterStatus = createOrSyncMasterFirefoxProfile({
          sourceProfilePath: srcProfile,
          profilesRootDir: workersRoot,
        });
        expect(masterStatus.exists).toBe(true);
        expect(masterStatus.robloxCookiesCount).toBe(0);
        expect(masterStatus.robloxPlacesCount).toBe(0);
        expect(masterStatus.nonRobloxCookiesCount).toBe(2);
        expect(masterStatus.nonRobloxPlacesCount).toBe(2);
        expect(masterStatus.extensionCount).toBe(1);
        expect(fs.existsSync(path.join(masterStatus.masterProfileDir, 'sessionstore.jsonlz4'))).toBe(false);
        expect(fs.readFileSync(path.join(masterStatus.masterProfileDir, 'prefs.js'), 'utf8')).not.toContain(
          'network.proxy.http'
        );
        expect(getMasterFirefoxProfileStatus(workersRoot).exists).toBe(true);

        // 2. Worker #1 clone pertama kali dari Master
        const run1 = prepareMainFirefoxProfileForWorker({
          workerId: 1,
          profilesRootDir: workersRoot,
          useMasterProfile: true,
          fastReset: true,
        });
        expect(run1.mode).toBe('SYNCED_MAIN');
        expect(run1.usedMasterProfile).toBe(true);
        expect(run1.fastResetApplied).toBe(false);

        // Simulasi Akun 1 menuliskan sesi Roblox, storage & cache2 di Worker #1
        const wCdb = new DatabaseSync(path.join(run1.profileDir, 'cookies.sqlite'));
        wCdb
          .prepare('INSERT INTO moz_cookies (name, value, host, lastAccessed) VALUES (?, ?, ?, ?)')
          .run('.ROBLOSECURITY', 'account1_dirty_cookie_12345678901234', '.roblox.com', 999);
        wCdb.close();
        fs.mkdirSync(path.join(run1.profileDir, 'storage', 'default', 'https+++www.roblox.com'), {
          recursive: true,
        });
        fs.mkdirSync(path.join(run1.profileDir, 'cache2', 'entries'), { recursive: true });
        fs.writeFileSync(path.join(run1.profileDir, 'cache2', 'entries', 'cached_js'), 'js-ok');

        // 3. Close & buka lagi Worker #1 untuk Akun 2 -> fast reset balik ke Master
        const run2 = prepareMainFirefoxProfileForWorker({
          workerId: 1,
          profilesRootDir: workersRoot,
          useMasterProfile: true,
          fastReset: true,
        });
        expect(run2.usedMasterProfile).toBe(true);
        expect(run2.fastResetApplied).toBe(true);

        // Verifikasi cookie & storage Roblox hilang, history web lain & ekstensi & cache2 tetap ada!
        const w2Cdb = new DatabaseSync(path.join(run2.profileDir, 'cookies.sqlite'));
        const w2Cookies = w2Cdb.prepare('SELECT host FROM moz_cookies ORDER BY host').all() as Array<{ host: string }>;
        w2Cdb.close();
        expect(w2Cookies.map((c) => c.host)).toEqual(['.google.com', '.youtube.com']);

        const w2Pdb = new DatabaseSync(path.join(run2.profileDir, 'places.sqlite'));
        const w2Places = w2Pdb.prepare('SELECT url FROM moz_places ORDER BY url').all() as Array<{ url: string }>;
        w2Pdb.close();
        expect(w2Places.map((p) => p.url)).toEqual([
          'https://github.com/explore',
          'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        ]);

        expect(fs.existsSync(path.join(run2.profileDir, 'storage', 'default', 'https+++www.roblox.com'))).toBe(false);
        expect(fs.existsSync(path.join(run2.profileDir, 'storage', 'default', 'moz-extension+++vm123', 'idb.sqlite'))).toBe(true);
        expect(fs.existsSync(path.join(run2.profileDir, 'cache2', 'entries', 'cached_js'))).toBe(true);
        expect(clearRobloxPlacesHistoryInSqlite(run2.profileDir)).toBe(0);
      } finally {
        fs.rmSync(tmpBase, { recursive: true, force: true });
      }
    }, 15000);

    it('recovers from inappropriate username, transient Continue disable, and invisible Step 2 CSS grid trap in V2 & V1 autofill', async () => {
      // 1. Pastikan generator menghasilkan username humanized yang mudah dibaca, bebas substring terlarang,
      //    dan tetap menampung ribuan variasi unik meski panjang pengisian hanya 6 karakter
      const uniqueHuman = new Set<string>();
      for (let i = 0; i < 400; i++) {
        const u = GeneratorService.buildCandidateString('soknje', '', 12);
        expect(u).toHaveLength(12);
        expect(u.startsWith('soknje')).toBe(true);
        expect(u.toLowerCase()).not.toMatch(/fuk|fuck|vag|b4ll|ball|shit|porn|sex|cunt|slut/);
        // Pastikan segmen humanized tidak mengacak digit di tengah huruf (hanya di akhir bila ada angka)
        expect(u.slice(6)).toMatch(/^[A-Za-z]+\d*$/);
        uniqueHuman.add(u.toLowerCase());
      }
      expect(uniqueHuman.size).toBeGreaterThan(390);

      // 2. Simulasikan DOM V2 dengan:
      //    - panel Step 2 memakai class `invisible` + `aria-hidden="true"` sejak awal
      //    - username awal `soknjehIFukL` ditolak Roblox (`aria-invalid="true"` + "Username not appropriate for Roblox.")
      //    - setelah username dimutasi autofill, tombol Continue aktif namun sempat flash disabled saat klik pertama
      //    - cookie `_px3` muncul setelah `; ` untuk menguji regex `/(?:^|;\s*)_px3=/`
      const origWindow = (globalThis as any).window;
      const origDocument = (globalThis as any).document;
      const origEvent = (globalThis as any).Event;
      const origKeyboardEvent = (globalThis as any).KeyboardEvent;
      const origHtmlInput = (globalThis as any).HTMLInputElement;
      const origHtmlSelect = (globalThis as any).HTMLSelectElement;

      class MockEvent {
        type: string;
        constructor(type: string) {
          this.type = type;
        }
      }
      class MockInput {
        value = '';
        attrs: Record<string, string> = {};
        listeners: Record<string, Array<() => void>> = {};
        _valueTracker = { setValue: () => { } };
        focus() { }
        getAttribute(k: string) {
          return this.attrs[k] ?? null;
        }
        setAttribute(k: string, v: string) {
          this.attrs[k] = v;
        }
        closest() {
          return null;
        }
        addEventListener(t: string, cb: () => void) {
          this.listeners[t] = this.listeners[t] || [];
          this.listeners[t].push(cb);
        }
        dispatchEvent(ev: { type: string }) {
          for (const cb of this.listeners[ev.type] || []) cb();
          return true;
        }
      }
      class MockSelect extends MockInput {
        options: Array<{ value: string }> = [];
      }

      const setupMockDom = (mode: 'V2_MUTATE_FLASH' | 'V1_SIGNUP') => {
        const monthSel = new MockSelect();
        monthSel.options = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].map((v) => ({ value: v }));
        const daySel = new MockSelect();
        daySel.options = Array.from({ length: 28 }, (_, i) => ({ value: String(i + 1).padStart(2, '0') }));
        const yearSel = new MockSelect();
        yearSel.options = [{ value: '2000' }, { value: '2001' }];

        const userInput = new MockInput();
        const passInput = new MockInput();
        const maleBtn = { textContent: 'Male', disabled: false, clicked: 0, click() { this.clicked++; } };
        const femaleBtn = { textContent: 'Female', disabled: false, clicked: 0, click() { this.clicked++; } };

        const panel2Classes = new Set<string>(['self-start', 'invisible']);
        const panel2 = {
          classList: { contains: (c: string) => panel2Classes.has(c) },
          ariaHidden: 'true',
          innerText: '',
          getAttribute(k: string) {
            return k === 'aria-hidden' ? this.ariaHidden : null;
          },
          querySelectorAll() {
            return [addPassBtn];
          },
        };
        const panel1 = { innerText: 'Birthday *\nUsername *\nIs not already in use' };

        let contClickCount = 0;
        let submitClickCount = 0;
        let flashDone = false;

        const contBtn: any = {
          disabled: true,
          textContent: 'Continue',
          focus() { },
          scrollIntoView() { },
          form: null,
          click() {
            contClickCount++;
            panel2Classes.delete('invisible');
            panel2.ariaHidden = 'false';
          },
        };
        const addPassBtn: any = {
          disabled: true,
          textContent: 'Add password',
          focus() { },
          scrollIntoView() { },
          form: null,
          click() {
            submitClickCount++;
            this.disabled = true;
          },
        };
        const v1SignupBtn: any = {
          disabled: true,
          textContent: 'Sign Up',
          focus() { },
          scrollIntoView() { },
          form: null,
          click() {
            submitClickCount++;
            this.disabled = true;
          },
        };

        if (mode === 'V2_MUTATE_FLASH') {
          userInput.addEventListener('input', () => {
            if (userInput.value === 'soknjehIFukL') {
              userInput.setAttribute('aria-invalid', 'true');
              panel1.innerText = 'Birthday *\nUsername *\nUsername not appropriate for Roblox.';
              contBtn.disabled = true;
            } else if (userInput.value.length >= 6) {
              userInput.setAttribute('aria-invalid', 'false');
              panel1.innerText = 'Birthday *\nUsername *\nIs not already in use';
              contBtn.disabled = false;
              if (!flashDone) {
                flashDone = true;
                // Simulasi tombol sempat disabled sesaat selama jeda klik, lalu aktif lagi
                setTimeout(() => {
                  contBtn.disabled = true;
                  setTimeout(() => {
                    contBtn.disabled = false;
                  }, 250);
                }, 80);
              }
            }
          });
          passInput.addEventListener('input', () => {
            // Password hanya boleh mengaktifkan Add password bila Step 2 sudah visible
            if (!panel2.classList.contains('invisible') && passInput.value.length >= 8) {
              addPassBtn.disabled = false;
            }
          });
        } else {
          userInput.addEventListener('input', () => {
            if (userInput.value.length >= 6 && passInput.value.length >= 8) {
              v1SignupBtn.disabled = false;
            }
          });
          passInput.addEventListener('input', () => {
            if (userInput.value.length >= 6 && passInput.value.length >= 8) {
              v1SignupBtn.disabled = false;
            }
          });
        }

        const mockDoc: any = {
          cookie: '_pxvid=abc123; _px3=real_token_1',
          body: { innerText: '' },
          querySelectorAll(sel: string) {
            if (sel === 'select') return [monthSel, daySel, yearSel];
            if (sel === 'button') {
              return mode === 'V2_MUTATE_FLASH'
                ? [maleBtn, femaleBtn, contBtn, addPassBtn]
                : [maleBtn, femaleBtn, v1SignupBtn];
            }
            return [];
          },
          querySelector(sel: string) {
            if (sel.includes('#signup-username')) return userInput;
            if (sel.includes('signup-v2-add-auth-method-panel')) return mode === 'V2_MUTATE_FLASH' ? panel2 : null;
            if (sel.includes('signup-v2-form-panel')) return mode === 'V2_MUTATE_FLASH' ? panel1 : null;
            if (sel.includes('button[aria-label="Continue"]')) return mode === 'V2_MUTATE_FLASH' ? contBtn : null;
            if (sel.includes('button[aria-label="Add password"]')) return mode === 'V2_MUTATE_FLASH' ? addPassBtn : null;
            if (sel.includes('#signup-v2-password')) return mode === 'V2_MUTATE_FLASH' ? passInput : null;
            if (sel.includes('#signup-password')) return mode === 'V1_SIGNUP' ? passInput : null;
            if (sel.includes('#signup-button')) return mode === 'V1_SIGNUP' ? v1SignupBtn : null;
            return null;
          },
        };

        (globalThis as any).HTMLInputElement = MockInput;
        (globalThis as any).HTMLSelectElement = MockSelect;
        (globalThis as any).Event = MockEvent;
        (globalThis as any).KeyboardEvent = MockEvent;
        (globalThis as any).document = mockDoc;
        (globalThis as any).window = {
          HTMLInputElement: MockInput,
          HTMLSelectElement: MockSelect,
          innerWidth: 1000,
          getComputedStyle: () => ({ visibility: 'visible', display: 'block' }),
        };

        return {
          userInput,
          passInput,
          getCounts: () => ({ contClickCount, submitClickCount, finalUser: userInput.value }),
        };
      };

      try {
        const fn = new Function(`return (${ROBLOX_SIGNUP_AUTOFILL_BROWSER_FN})`)() as (d: any) => Promise<any>;

        // Kasus 1: V2 dengan username inappropriate + Continue flash disabled + Step 2 CSS Grid invisible trap
        const v2 = setupMockDom('V2_MUTATE_FLASH');
        const v2Res = await fn({
          birthMonth: 'Jan',
          birthDay: '15',
          birthYear: '2001',
          username: 'soknjehIFukL',
          gender: 'MALE',
          password: 'asKf73%^!HK!',
        });
        expect(v2Res.ok).toBe(true);
        expect(v2Res.continueClicked).toBe(true);
        expect(v2Res.passwordFilled).toBe(true);
        expect(v2Res.submitClicked).toBe(true);
        expect(v2.getCounts().finalUser).not.toBe('soknjehIFukL');
        expect(v2.getCounts().contClickCount).toBe(1);
        expect(v2.getCounts().submitClickCount).toBe(1);

        // Kasus 2: V1 dengan tombol #signup-button ("Sign Up")
        const v1 = setupMockDom('V1_SIGNUP');
        const v1Res = await fn({
          birthMonth: 'Jan',
          birthDay: '15',
          birthYear: '2001',
          username: 'soknjeValid99',
          gender: 'FEMALE',
          password: 'asKf73%^!HK!',
        });
        expect(v1Res.ok).toBe(true);
        expect(v1Res.continueClicked).toBe(false);
        expect(v1Res.passwordFilled).toBe(true);
        expect(v1Res.submitClicked).toBe(true);
        expect(v1.getCounts().submitClickCount).toBe(1);
      } finally {
        (globalThis as any).window = origWindow;
        (globalThis as any).document = origDocument;
        (globalThis as any).Event = origEvent;
        (globalThis as any).KeyboardEvent = origKeyboardEvent;
        (globalThis as any).HTMLInputElement = origHtmlInput;
        (globalThis as any).HTMLSelectElement = origHtmlSelect;
      }
    }, 30000);

    it('clicks Step 2 Add password button without aria-label and never clicks Create account header above password field', async () => {
      const origWindow = (globalThis as any).window;
      const origDocument = (globalThis as any).document;
      const origEvent = (globalThis as any).Event;
      const origKeyboardEvent = (globalThis as any).KeyboardEvent;
      const origHtmlInput = (globalThis as any).HTMLInputElement;
      const origHtmlSelect = (globalThis as any).HTMLSelectElement;

      class MockEvent {
        type: string;
        bubbles: boolean;
        constructor(type: string, opts?: { bubbles?: boolean }) {
          this.type = type;
          this.bubbles = Boolean(opts?.bubbles);
        }
      }
      class MockInput {
        private _val = '';
        disabled = false;
        readOnly = false;
        type = 'text';
        id = '';
        name = '';
        placeholder = '';
        listeners: Record<string, Array<() => void>> = {};
        closestForm: any = null;
        rect = { left: 20, top: 180, width: 280, height: 40 };
        get value() {
          return this._val;
        }
        set value(v: string) {
          this._val = String(v);
        }
        focus() {}
        blur() {}
        getAttribute(_k: string) {
          return null;
        }
        getBoundingClientRect() {
          return this.rect;
        }
        closest(sel: string) {
          return sel === 'form' ? this.closestForm : null;
        }
        addEventListener(ev: string, fn: () => void) {
          this.listeners[ev] = this.listeners[ev] || [];
          this.listeners[ev].push(fn);
        }
        dispatchEvent(ev: MockEvent) {
          for (const fn of this.listeners[ev.type] || []) fn();
          return true;
        }
      }
      class MockSelect {
        private _val = '';
        options: Array<{ value: string }>;
        constructor(vals: string[]) {
          this.options = vals.map((v) => ({ value: v }));
        }
        get value() {
          return this._val;
        }
        set value(v: string) {
          this._val = String(v);
        }
        focus() {}
        blur() {}
        dispatchEvent() {
          return true;
        }
      }

      let step2Visible = false;
      let headerClicks = 0;
      let addPassClicks = 0;
      let passkeyClicks = 0;

      const monthSel = new MockSelect(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']);
      const daySel = new MockSelect(Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, '0')));
      const yearSel = new MockSelect(Array.from({ length: 60 }, (_, i) => String(1965 + i)));
      const userInput = new MockInput();
      userInput.id = 'signup-username';
      const passInput = new MockInput();
      passInput.type = 'password';
      passInput.placeholder = 'At least 8 characters';

      const makeBtn = (
        textContent: string,
        top: number,
        onClick: () => void,
        opts?: { disabled?: boolean; type?: string }
      ) => ({
        tagName: 'BUTTON',
        type: opts?.type || 'button',
        textContent,
        disabled: Boolean(opts?.disabled),
        focus() {},
        scrollIntoView() {},
        dispatchEvent() {
          return true;
        },
        getAttribute(k: string) {
          if (k === 'type') return opts?.type || 'button';
          return null;
        },
        getBoundingClientRect() {
          return { left: 20, top, width: 280, height: 42 };
        },
        closest() {
          return null;
        },
        click() {
          onClick();
        },
      });

      const contBtn = makeBtn('Continue', 260, () => {
        step2Visible = true;
      });
      const headerCreateBtn = makeBtn('Create account', 40, () => {
        headerClicks++;
      });
      const addPassBtn = makeBtn(
        '  Add\n  password  ',
        240,
        () => {
          addPassClicks++;
          addPassBtn.disabled = true;
        },
        { disabled: true, type: 'submit' }
      );
      const passkeyBtn = makeBtn('Create a passkey', 300, () => {
        passkeyClicks++;
      });

      const step2Form = {
        id: 'step2-form',
        getAttribute() {
          return null;
        },
        querySelectorAll(sel: string) {
          if (sel.includes('button')) return [addPassBtn, passkeyBtn];
          return [];
        },
      };
      passInput.closestForm = step2Form;
      passInput.addEventListener('input', () => {
        if (step2Visible && passInput.value.length >= 8) {
          addPassBtn.disabled = false;
        }
      });

      const mockDoc: any = {
        cookie: '_px3=valid_tok',
        body: { textContent: '' },
        querySelectorAll(sel: string) {
          if (sel === 'select') return step2Visible ? [] : [monthSel, daySel, yearSel];
          if (sel === 'button') {
            return step2Visible ? [headerCreateBtn, addPassBtn, passkeyBtn] : [contBtn];
          }
          if (sel.includes('input[type="password"]')) {
            return step2Visible ? [passInput] : [];
          }
          return [];
        },
        querySelector(sel: string) {
          if (sel.includes('#signup-username')) return step2Visible ? null : userInput;
          if (sel.includes('#signup-v2-password')) return null;
          return null;
        },
      };

      (globalThis as any).HTMLInputElement = MockInput;
      (globalThis as any).HTMLSelectElement = MockSelect;
      (globalThis as any).Event = MockEvent;
      (globalThis as any).KeyboardEvent = MockEvent;
      (globalThis as any).document = mockDoc;
      (globalThis as any).window = {
        HTMLInputElement: MockInput,
        HTMLSelectElement: MockSelect,
        innerWidth: 1000,
        getComputedStyle: () => ({ visibility: 'visible', display: 'block', opacity: '1' }),
      };

      try {
        const fn = new Function(`return (${ROBLOX_SIGNUP_AUTOFILL_BROWSER_FN})`)() as (d: any) => Promise<any>;
        const res = await fn({
          birthMonth: 'Mar',
          birthDay: '20',
          birthYear: '1998',
          username: 'adminBolt712',
          gender: 'FEMALE',
          password: 'ValidPassword#98',
          pxAlreadyWaited: true,
        });
        expect(res.ok).toBe(true);
        expect(res.continueClicked).toBe(true);
        expect(res.passwordFilled).toBe(true);
        expect(res.submitClicked).toBe(true);
        expect(addPassClicks).toBe(1);
        expect(headerClicks).toBe(0);
        expect(passkeyClicks).toBe(0);
      } finally {
        (globalThis as any).window = origWindow;
        (globalThis as any).document = origDocument;
        (globalThis as any).Event = origEvent;
        (globalThis as any).KeyboardEvent = origKeyboardEvent;
        (globalThis as any).HTMLInputElement = origHtmlInput;
        (globalThis as any).HTMLSelectElement = origHtmlSelect;
      }
    }, 30000);

    it('supports account selection filtering, bulk export, bulk category update, and RBAC-enforced bulk delete', async () => {
      const adminLogin = await request(app).post('/api/v1/auth/login').send({
        username: 'admin',
        password: 'Admin@RobloxEngine2026!',
      });
      const adminToken = adminLogin.body.data.token as string;

      const operatorLogin = await request(app).post('/api/v1/auth/login').send({
        username: 'operator',
        password: 'Operator@RobloxEngine2026!',
      });
      const operatorToken = operatorLogin.body.data.token as string;

      const acc1 = await request(app)
        .post('/api/v1/accounts')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ robloxUsername: 'selAccOne11', password: 'PassSelect123!', category: 'STANDARD' });
      const acc2 = await request(app)
        .post('/api/v1/accounts')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ robloxUsername: 'selAccTwo22', password: 'PassSelect456!', category: 'TRADING' });
      const acc3 = await request(app)
        .post('/api/v1/accounts')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ robloxUsername: 'selAccThree3', password: 'PassSelect789!', category: 'STANDARD' });

      expect(acc1.status).toBe(201);
      expect(acc2.status).toBe(201);
      expect(acc3.status).toBe(201);

      const id1 = acc1.body.data.id as string;
      const id2 = acc2.body.data.id as string;
      const id3 = acc3.body.data.id as string;

      // Filter IDs by category=STANDARD
      const idsRes = await request(app)
        .get('/api/v1/accounts/ids?category=STANDARD')
        .set('Authorization', `Bearer ${operatorToken}`);
      expect(idsRes.status).toBe(200);
      expect(idsRes.body.data.ids).toContain(id1);
      expect(idsRes.body.data.ids).toContain(id3);
      expect(idsRes.body.data.ids).not.toContain(id2);

      // Bulk export ONLY selected accounts (id1 and id2)
      const exportRes = await request(app)
        .post('/api/v1/accounts/bulk-export-formatted')
        .set('Authorization', `Bearer ${operatorToken}`)
        .send({ ids: [id1, id2] });
      expect(exportRes.status).toBe(200);
      expect(exportRes.body.data.count).toBe(2);
      expect(exportRes.body.data.text).toContain('selAccOne11');
      expect(exportRes.body.data.text).toContain('selAccTwo22');
      expect(exportRes.body.data.text).not.toContain('selAccThree3');

      // Operator can bulk-update category
      const updateRes = await request(app)
        .post('/api/v1/accounts/bulk-update')
        .set('Authorization', `Bearer ${operatorToken}`)
        .send({ ids: [id1, id3], category: 'VIP' });
      expect(updateRes.status).toBe(200);
      expect(updateRes.body.data.updatedCount).toBe(2);

      // Operator CANNOT bulk-delete (403)
      const opDelete = await request(app)
        .post('/api/v1/accounts/bulk-delete')
        .set('Authorization', `Bearer ${operatorToken}`)
        .send({ ids: [id1] });
      expect(opDelete.status).toBe(403);

      // Admin bulk-deletes [id1, id2], leaving id3 intact
      const adminDelete = await request(app)
        .post('/api/v1/accounts/bulk-delete')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ ids: [id1, id2] });
      expect(adminDelete.status).toBe(200);
      expect(adminDelete.body.data.deletedCount).toBe(2);

      const remainingIds = await request(app)
        .get('/api/v1/accounts/ids')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(remainingIds.body.data.ids).toEqual([id3]);

      // Operator CANNOT delete all (403)
      const opDeleteAll = await request(app)
        .post('/api/v1/accounts/delete-all')
        .set('Authorization', `Bearer ${operatorToken}`);
      expect(opDeleteAll.status).toBe(403);

      // Admin CAN delete all remaining accounts cleanly
      const adminDeleteAll = await request(app)
        .post('/api/v1/accounts/delete-all')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(adminDeleteAll.status).toBe(200);
      expect(adminDeleteAll.body.data.deletedCount).toBe(1);

      const afterDeleteAllIds = await request(app)
        .get('/api/v1/accounts/ids')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(afterDeleteAllIds.body.data.ids).toEqual([]);

      // Unknown API route returns JSON 404 (never HTML <!DOCTYPE>)
      const missingApi = await request(app)
        .post('/api/v1/accounts/non-existent-endpoint')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(missingApi.status).toBe(404);
      expect(missingApi.headers['content-type']).toMatch(/application\/json/);
      expect(missingApi.body.success).toBe(false);
      expect(missingApi.body.error.code).toBe('API_ROUTE_NOT_FOUND');

      // Forwarded requests from Cloudflare Tunnel / external proxy are blocked from loopback autofill endpoints
      const forwardedAutofill = await request(app)
        .get('/api/v1/registration/manual-autofill-json')
        .set('CF-Connecting-IP', '203.0.113.5')
        .set('X-Forwarded-For', '203.0.113.5');
      expect(forwardedAutofill.status).toBe(403);
      expect(forwardedAutofill.body.error.code).toBe('FORBIDDEN_NON_LOOPBACK');

      // User password rotation verifies current password and persists new Argon2id hash
      const badPassChange = await request(app)
        .post('/api/v1/auth/change-password')
        .set('Authorization', `Bearer ${operatorToken}`)
        .send({ currentPassword: 'WrongPassword!', newPassword: 'NewOperator@Pass2026' });
      expect(badPassChange.status).toBe(401);

      const goodPassChange = await request(app)
        .post('/api/v1/auth/change-password')
        .set('Authorization', `Bearer ${operatorToken}`)
        .send({
          currentPassword: 'Operator@RobloxEngine2026!',
          newPassword: 'NewOperator@Pass2026',
        });
      expect(goodPassChange.status).toBe(200);

      const reloginRes = await request(app).post('/api/v1/auth/login').send({
        username: 'operator',
        password: 'NewOperator@Pass2026',
      });
      expect(reloginRes.status).toBe(200);

      // Prune FAILED candidates removes only FAILED rows & unreferenced vault credentials
      const genForPrune = GeneratorService.generateBatch({
        quantity: 3,
        prefix: 'prn',
        length: 12,
      });
      const failedCandId = genForPrune.candidates[0].id;
      const keptCandId = genForPrune.candidates[1].id;
      db.raw
        .prepare("UPDATE generated_account_data SET registration_state = 'FAILED' WHERE id = ?")
        .run(failedCandId);

      const pruneRes = await request(app)
        .post('/api/v1/generator/candidates/prune-failed')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(pruneRes.status).toBe(200);
      expect(pruneRes.body.data.deletedCount).toBe(1);
      expect(GeneratorService.getCandidateById(failedCandId)).toBeNull();
      expect(GeneratorService.getCandidateById(keptCandId)).not.toBeNull();

      // Batch Pause & Resume endpoints return valid BatchRunState
      const pauseRes = await request(app)
        .post('/api/v1/registration/batch-pause')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(pauseRes.status).toBe(200);
      expect(pauseRes.body.success).toBe(true);

      const resumeRes = await request(app)
        .post('/api/v1/registration/batch-resume')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(resumeRes.status).toBe(200);
      expect(resumeRes.body.success).toBe(true);

      // Export custom formatters preserve colons inside .ROBLOSECURITY cookie
      const sampleRaw = [
        'rbxAlpha1:Pass#111:_|WARNING:-DO-NOT-SHARE-THIS.--cookieAAA',
        'rbxBeta2:Pass#222:_|WARNING:-DO-NOT-SHARE-THIS.--cookieBBB',
      ].join('\n');
      const parsed0 = parseCredentialLine(sampleRaw.split('\n')[0])!;
      expect(parsed0.username).toBe('rbxAlpha1');
      expect(parsed0.password).toBe('Pass#111');
      expect(parsed0.cookie).toBe('_|WARNING:-DO-NOT-SHARE-THIS.--cookieAAA');

      expect(formatCredentialLines(sampleRaw, 'USER_PASS').formattedText).toBe(
        'rbxAlpha1:Pass#111\nrbxBeta2:Pass#222'
      );
      expect(formatCredentialLines(sampleRaw, 'COOKIE_ONLY').formattedText).toBe(
        '_|WARNING:-DO-NOT-SHARE-THIS.--cookieAAA\n_|WARNING:-DO-NOT-SHARE-THIS.--cookieBBB'
      );
      expect(
        formatCredentialLines(sampleRaw, 'CUSTOM', '{user}|{pass}|{cookie}').formattedText
      ).toBe(
        'rbxAlpha1|Pass#111|_|WARNING:-DO-NOT-SHARE-THIS.--cookieAAA\nrbxBeta2|Pass#222|_|WARNING:-DO-NOT-SHARE-THIS.--cookieBBB'
      );

      // Take & Auto-Delete (/api/v1/accounts/take) atomically dispenses N accounts and removes them from the table
      await request(app)
        .post('/api/v1/accounts')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ robloxUsername: 'takeStock01', password: 'TakePassword#01', category: 'STANDARD' });
      await request(app)
        .post('/api/v1/accounts')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ robloxUsername: 'takeStock02', password: 'TakePassword#02', category: 'STANDARD' });
      await request(app)
        .post('/api/v1/accounts')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ robloxUsername: 'takeStock03', password: 'TakePassword#03', category: 'STANDARD' });

      const take2Res = await request(app)
        .post('/api/v1/accounts/take')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ quantity: 2, order: 'oldest', category: 'STANDARD' });
      expect(take2Res.status).toBe(200);
      expect(take2Res.body.data.takenCount).toBe(2);
      expect(take2Res.body.data.remainingCount).toBe(1);
      expect(take2Res.body.data.lines).toEqual([
        'takeStock01:TakePassword#01:',
        'takeStock02:TakePassword#02:',
      ]);

      const afterTakeIds = await request(app)
        .get('/api/v1/accounts/ids')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(afterTakeIds.body.data.total).toBe(1);
    });

    it('skips redundant SQLite copies via mtime fingerprinting, wakes immediately on home-redirect signal, and chunk-processes large jobs cleanly', async () => {
      const tmpProf = fs.mkdtempSync(path.join(os.tmpdir(), 'rage-scale-opt-'));
      try {
        const cookiesPath = path.join(tmpProf, 'cookies.sqlite');
        const cdb = new DatabaseSync(cookiesPath);
        cdb.exec(
          `CREATE TABLE moz_cookies (id INTEGER PRIMARY KEY, name TEXT, value TEXT, host TEXT, lastAccessed INTEGER)`
        );
        cdb.close();

        const read1 = await readRoblosecurityIfChangedAsync(tmpProf, null, false);
        expect(read1.changed).toBe(true);
        expect(read1.cookie).toBeNull();

        // Identical mtime+size -> skips mkdtemp/copy/sqlite completely
        const read2 = await readRoblosecurityIfChangedAsync(tmpProf, read1.fingerprint, false);
        expect(read2.changed).toBe(false);
        expect(read2.cookie).toBeNull();

        // Force check overrides skip
        const readForce = await readRoblosecurityIfChangedAsync(tmpProf, read1.fingerprint, true);
        expect(readForce.changed).toBe(true);

        // Wait briefly & write new cookie -> mtime/size changes -> immediate capture
        await new Promise((r) => setTimeout(r, 25));
        const cdb2 = new DatabaseSync(cookiesPath);
        cdb2
          .prepare(
            `INSERT INTO moz_cookies (name, value, host, lastAccessed) VALUES (?, ?, ?, ?)`
          )
          .run('.ROBLOSECURITY', '_|WARNING:-DO-NOT-SHARE-THIS.--scaled-cookie-xyz', '.roblox.com', Date.now() * 1000);
        cdb2.close();

        const read3 = await readRoblosecurityIfChangedAsync(tmpProf, read2.fingerprint, false);
        expect(read3.changed).toBe(true);
        expect(read3.cookie).toBe('_|WARNING:-DO-NOT-SHARE-THIS.--scaled-cookie-xyz');

        const placesPath = path.join(tmpProf, 'places.sqlite');
        const pdb = new DatabaseSync(placesPath);
        pdb.exec(`CREATE TABLE moz_places (id INTEGER PRIMARY KEY, url TEXT)`);
        pdb.exec(`CREATE TABLE moz_historyvisits (id INTEGER PRIMARY KEY, place_id INTEGER, visit_date INTEGER)`);
        pdb.prepare(`INSERT INTO moz_places (id, url) VALUES (1, 'https://www.roblox.com/home')`).run();
        pdb
          .prepare(`INSERT INTO moz_historyvisits (id, place_id, visit_date) VALUES (1, 1, ?)`)
          .run(Date.now() * 1000);
        pdb.close();

        const visitedAsync = await hasRecentRobloxHomeVisitAsync(tmpProf, Date.now() - 1000);
        expect(visitedAsync).toBe(true);
      } finally {
        fs.rmSync(tmpProf, { recursive: true, force: true });
      }

      // Reactive event wakeup on manual-home-signal
      const waitStart = Date.now();
      const wakePromise = BrowserAssistService.waitForHomeRedirectSignal(9, 2500, waitStart);
      setTimeout(() => BrowserAssistService.notifyManualHomeRedirect(9), 25);
      const woke = await wakePromise;
      expect(woke).toBe(true);
      expect(Date.now() - waitStart).toBeLessThan(1000);

      const noWake = await BrowserAssistService.waitForHomeRedirectSignal(10, 40, Date.now());
      expect(noWake).toBe(false);

      // Chunked JobManager.processJob on 600 candidates
      const bulkJob = JobManager.createJob({
        name: 'Scale-Chunk-600-Test',
        generationConfig: {
          quantity: 600,
          prefix: 'sc',
          length: 12,
          passwordPrefix: 'PassScale',
          passwordLength: 16,
          includeSymbols: true,
        },
        autoStart: false,
      });
      const processed = await JobManager.processJob(bulkJob.id);
      expect(processed).not.toBeNull();
      expect(processed!.totalCount).toBe(600);
      expect(processed!.verificationRequiredCount).toBe(600);

      // HProxy gateway allocation: preserves/rotates -session- & upgrades bare HProxy lines to sticky
      const hpSticky = BrowserAssistService.parseProxyString(
        'mobile-gb.hproxy.com:8080:demoUser-country-th-session-init99:demoPass'
      )!;
      expect(hpSticky.server).toBe('http://mobile-gb.hproxy.com:8080');
      const hpAlloc = BrowserAssistService.allocateUniqueStickyProxy(hpSticky, 1, 1);
      expect(hpAlloc.isDynamicSession).toBe(true);
      expect(hpAlloc.proxy.username).toMatch(/^demoUser-country-th-session-rg1a1[0-9a-f]+$/);

      const hpBare = BrowserAssistService.parseProxyString(
        'mobile-gb.hproxy.com:8080:demoBareUser:demoPass'
      )!;
      const hpBareAlloc = BrowserAssistService.allocateUniqueStickyProxy(hpBare, 1, 2);
      expect(hpBareAlloc.isDynamicSession).toBe(true);
      expect(hpBareAlloc.proxy.username).toMatch(/^demoBareUser-session-rg2a1[0-9a-f]+$/);

      // HProxy import via API client wrapper (mocked fetch, no external call in tests)
      const mockFetcher: typeof fetch = async (input) => {
        const u = String(input);
        if (u.endsWith('/plans')) {
          return new Response(
            JSON.stringify({
              plans: [
                {
                  id: 'plan_mob_1',
                  name: 'Mobile Proxies',
                  productId: 'mobile-gb',
                  status: 'active',
                  dataGbRemaining: 10,
                  dataGbTotal: 10,
                },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(
          JSON.stringify({
            productId: 'mobile-gb',
            lines: [
              'mobile-gb.hproxy.com:8080:demoUser-session-aaaa1111:demoPass',
              'mobile-gb.hproxy.com:8080:demoUser-session-bbbb2222:demoPass',
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      };

      const importedHp = await BrowserAssistService.importHProxyProxies({
        apiKey: 'hpx_demo_unit_test_key_00000000',
        country: 'TH',
        count: 2,
        fetcher: mockFetcher,
      });
      expect(importedHp.lines).toHaveLength(2);
      expect(importedHp.dataGbRemaining).toBe(10);
      expect(importedHp.productId).toBe('mobile-gb');

      // LocalProxyBridge auto-rotates HProxy 568 Session error to a fresh -session- ID
      const hpObservedAuths: string[] = [];
      let hpUpstreamHits = 0;
      const hpMockUpstream = net.createServer((sock) => {
        let buf = '';
        sock.on('data', (chunk) => {
          buf += chunk.toString('latin1');
          if (!buf.includes('\r\n\r\n')) return;
          const m = buf.match(/Proxy-Authorization:\s*Basic\s+([A-Za-z0-9+/=]+)/i);
          const decoded = m ? Buffer.from(m[1], 'base64').toString('utf8') : '';
          hpObservedAuths.push(decoded);
          hpUpstreamHits++;
          if (hpUpstreamHits === 1) {
            sock.end('HTTP/1.1 568 Session error\r\nContent-Length: 0\r\n\r\n');
            return;
          }
          sock.end('HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\nOK');
        });
      });
      await new Promise<void>((resolve) => hpMockUpstream.listen(0, '127.0.0.1', resolve));
      const hpPort = (hpMockUpstream.address() as net.AddressInfo).port;
      const hpBridge = await LocalProxyBridge.start({
        server: `http://127.0.0.1:${hpPort}`,
        username: 'demoHproxy-country-th-session-old001',
        password: 'demoPass',
      });
      try {
        const respHp = await new Promise<string>((resolve, reject) => {
          const client = net.connect(hpBridge.port, '127.0.0.1', () => {
            client.write('GET http://www.roblox.com/ HTTP/1.1\r\nHost: www.roblox.com\r\n\r\n');
          });
          let out = '';
          client.on('data', (d) => (out += d.toString('latin1')));
          client.on('end', () => resolve(out));
          client.on('error', reject);
        });
        expect(respHp).toContain('200 OK');
        expect(hpObservedAuths.length).toBe(2);
        expect(hpObservedAuths[0]).toBe('demoHproxy-country-th-session-old001:demoPass');
        expect(hpObservedAuths[1]).toMatch(/^demoHproxy-country-th-session-.*:demoPass$/);
        expect(hpObservedAuths[1]).not.toBe(hpObservedAuths[0]);
      } finally {
        hpBridge.close();
        await new Promise<void>((resolve) => hpMockUpstream.close(() => resolve()));
      }
    });

    it('moves registered accounts into discord_account_stock, toggles 20m auto-deposit, and syncs directly to Discord bot SQLite', async () => {
      const os = await import('node:os');
      const fs = await import('node:fs');
      const path = await import('node:path');
      const { DatabaseSync } = await import('node:sqlite');

      // 1. Create a temporary Discord bot store.sqlite
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rage-discord-sync-'));
      const tmpBotDbPath = path.join(tmpDir, 'store.sqlite');
      const initBotDb = new DatabaseSync(tmpBotDbPath);
      initBotDb.exec(`
        CREATE TABLE stock_items (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          product_code TEXT NOT NULL,
          payload TEXT NOT NULL UNIQUE,
          status TEXT NOT NULL DEFAULT 'AVAILABLE',
          created_at TEXT NOT NULL
        );
      `);
      initBotDb.close();

      try {
        // 2. Seed 2 registered accounts in main Vault with AES-256-GCM password+cookie credentials
        const acc1 = AccountService.createAccount({
          robloxUsername: 'discStockUser1',
          password: 'PassWord!123456',
          registrationStatus: 'REGISTERED',
        });
        const acc2 = AccountService.createAccount({
          robloxUsername: 'discStockUser2',
          password: 'PassWord!654321',
          registrationStatus: 'REGISTERED',
        });
        CredentialVault.updateCredentialWithCookie(
          acc1.credentialId!,
          'PassWord!123456',
          '_|WARNING:-DO-NOT-SHARE-THIS|--cookie1'
        );
        CredentialVault.updateCredentialWithCookie(
          acc2.credentialId!,
          'PassWord!654321',
          '_|WARNING:-DO-NOT-SHARE-THIS|--cookie2'
        );

        // 3. Toggle 20-minute auto-deposit ON
        const cfgOn = DiscordStockService.updateAutoDepositConfig({
          enabled: true,
          intervalMinutes: 20,
        });
        expect(cfgOn.enabled).toBe(true);
        expect(cfgOn.intervalMinutes).toBe(20);
        expect(cfgOn.nextDepositAt).toBeTruthy();
        expect(cfgOn.availableInVault).toBe(2);

        // 4. Deposit accounts from `accounts` -> `discord_account_stock` + sync to bot DB
        const prevBotDbEnv = process.env.DISCORD_BOT_DB_PATH;
        process.env.DISCORD_BOT_DB_PATH = tmpBotDbPath;
        try {
          const dep = await DiscordStockService.depositAccountsToDiscordStock({
            mode: 'AUTO_20M',
            customBotDbPath: tmpBotDbPath,
          });
          expect(dep.movedCount).toBe(2);
          expect(dep.botAddedCount).toBe(2);
          expect(dep.botDbFound).toBe(true);
          expect(dep.status.availableInVault).toBe(0);
          expect(dep.status.totalInDiscordStock).toBe(2);
          expect(dep.status.syncedToBotCount).toBe(2);
          expect(dep.status.pendingBotSyncCount).toBe(0);

          // 5. Verify main accounts table is now empty & discord_account_stock has formatted credentials
          expect(AccountService.listAccounts({ page: 1, limit: 10 }).total).toBe(0);
          const stockList = DiscordStockService.listDiscordStock({ page: 1, limit: 10 });
          expect(stockList.total).toBe(2);
          expect(stockList.items.every((i) => i.discordBotSynced && i.sourceMode === 'AUTO_20M')).toBe(true);

          const exported = DiscordStockService.exportDiscordStockFormatted();
          expect(exported.count).toBe(2);
          expect(exported.text).toContain('discStockUser1:PassWord!123456:_|WARNING:-DO-NOT-SHARE-THIS|--cookie1');
        } finally {
          if (prevBotDbEnv === undefined) delete process.env.DISCORD_BOT_DB_PATH;
          else process.env.DISCORD_BOT_DB_PATH = prevBotDbEnv;
        }

        // 6. Verify Discord bot's store.sqlite actually received both items
        const verifyBotDb = new DatabaseSync(tmpBotDbPath);
        const rows = verifyBotDb
          .prepare("SELECT product_code, payload, status FROM stock_items WHERE status = 'AVAILABLE'")
          .all() as Array<{ product_code: string; payload: string; status: string }>;
        verifyBotDb.close();
        expect(rows).toHaveLength(2);
        expect(rows.every((r) => r.product_code === 'fresh')).toBe(true);

        // 7. Verify Multi-VPS Remote HTTP Sync (VPS #2 -> VPS #1 Hub with Bearer secret)
        const http = await import('node:http');
        const receivedPayloads: Array<{ auth: string; lines: string[]; sourceName: string }> = [];
        const mockHub = http.createServer((req, res) => {
          const auth = String(req.headers.authorization || '');
          if (auth !== 'Bearer kzx_test_secret_123456') {
            res.writeHead(401, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: false, error: 'Unauthorized' }));
            return;
          }
          if (req.url === '/api/health') {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: true, brand: 'KeztoxItems', availableStock: 2, soldCount: 0 }));
            return;
          }
          let body = '';
          req.on('data', (c) => (body += c));
          req.on('end', () => {
            const parsed = JSON.parse(body);
            receivedPayloads.push({ auth, lines: parsed.lines, sourceName: parsed.sourceName });
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: true, added: parsed.lines.length, duplicates: 0, totalAvailable: 3 }));
          });
        });
        await new Promise<void>((resolve) => mockHub.listen(0, '127.0.0.1', resolve));
        const hubPort = (mockHub.address() as { port: number }).port;
        try {
          const acc3 = AccountService.createAccount({
            robloxUsername: 'vps2RemoteUser',
            password: 'PassWord!999888',
            registrationStatus: 'REGISTERED',
          });
          CredentialVault.updateCredentialWithCookie(
            acc3.credentialId!,
            'PassWord!999888',
            '_|WARNING:-DO-NOT-SHARE-THIS|--cookie3'
          );

          const remoteCfg = DiscordStockService.updateAutoDepositConfig({
            remoteSyncUrl: `http://127.0.0.1:${hubPort}`,
            remoteSyncSecret: 'kzx_test_secret_123456',
            vpsLabel: 'VPS-2',
          });
          expect(remoteCfg.syncMode).toBe('REMOTE_HTTP');
          expect(remoteCfg.hasRemoteSyncSecret).toBe(true);

          const healthTest = await DiscordStockService.testRemoteConnection();
          expect(healthTest.ok).toBe(true);
          expect(healthTest.availableStock).toBe(2);

          const remoteDep = await DiscordStockService.depositAccountsToDiscordStock({ mode: 'AUTO_20M' });
          expect(remoteDep.movedCount).toBe(1);
          expect(remoteDep.botAddedCount).toBe(1);
          expect(remoteDep.syncMode).toBe('REMOTE_HTTP');
          expect(remoteDep.syncError).toBeNull();
          expect(receivedPayloads).toHaveLength(1);
          expect(receivedPayloads[0].sourceName).toBe('VPS-2');
          expect(receivedPayloads[0].lines[0]).toBe(
            'vps2RemoteUser:PassWord!999888:_|WARNING:-DO-NOT-SHARE-THIS|--cookie3'
          );
        } finally {
          await new Promise<void>((resolve) => mockHub.close(() => resolve()));
        }
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });

    it('strictly locks HProxy country across 4+ retries and immediately aborts roblox.cn China redirects', async () => {
      const net = await import('node:net');

      // 1) HProxy must NEVER drop -country-th even after 4+ retries (prevents leaking into global/CN pool)
      const observedAuths: string[] = [];
      let hits = 0;
      const mockServer = net.createServer((sock) => {
        sock.once('data', (chunk) => {
          const m = chunk.toString('latin1').match(/Proxy-Authorization:\s*Basic\s+([A-Za-z0-9+/=]+)/i);
          observedAuths.push(m ? Buffer.from(m[1], 'base64').toString('utf8') : '');
          hits++;
          if (hits <= 4) {
            sock.end('HTTP/1.1 568 Session error\r\nContent-Length: 0\r\n\r\n');
            return;
          }
          sock.end('HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\nOK');
        });
      });
      await new Promise<void>((resolve) => mockServer.listen(0, '127.0.0.1', resolve));
      const port = (mockServer.address() as net.AddressInfo).port;
      const chinaHosts: string[] = [];
      const bridge = await LocalProxyBridge.start({
        server: `http://127.0.0.1:${port}`,
        username: 'e6f9kwxo46-country-th-session-init0001',
        password: 'demoPass',
        onChinaRedirect: (host) => {
          chinaHosts.push(host);
          BrowserAssistService.notifyManualSignupError(9, `IP China (${host})`);
        },
      });

      try {
        // Verify roblox.cn is blocked locally with 403 and wakes the worker immediately
        const sinceMs = Date.now();
        const waiter = BrowserAssistService.waitForHomeRedirectSignal(9, 4000, sinceMs);
        const cnResp = await new Promise<string>((resolve, reject) => {
          const c = net.connect(bridge.port, '127.0.0.1', () => {
            c.write('CONNECT www.roblox.cn:443 HTTP/1.1\r\nHost: www.roblox.cn:443\r\n\r\n');
          });
          let out = '';
          c.on('data', (d) => (out += d.toString('latin1')));
          c.on('end', () => resolve(out));
          c.on('error', reject);
        });
        expect(cnResp).toContain('403 Forbidden');
        expect(cnResp).toContain('X-RAGE-Blocked: roblox-cn-geo');
        expect(chinaHosts).toEqual(['www.roblox.cn']);
        expect(await waiter).toBe(true);
        expect(BrowserAssistService.consumeManualSignupError(9, sinceMs)).toContain('www.roblox.cn');

        // Verify strict -country-th preservation across 5 attempts
        const okResp = await new Promise<string>((resolve, reject) => {
          const c = net.connect(bridge.port, '127.0.0.1', () => {
            c.write('GET http://www.roblox.com/ HTTP/1.1\r\nHost: www.roblox.com\r\n\r\n');
          });
          let out = '';
          c.on('data', (d) => (out += d.toString('latin1')));
          c.on('end', () => resolve(out));
          c.on('error', reject);
        });
        expect(okResp).toContain('200 OK');
        expect(observedAuths.length).toBe(5);
        for (const auth of observedAuths) {
          expect(auth).toMatch(/^e6f9kwxo46-country-th-session-[A-Za-z0-9]+:demoPass$/);
        }
        expect(new Set(observedAuths).size).toBe(5);
      } finally {
        bridge.close();
        await new Promise<void>((resolve) => mockServer.close(() => resolve()));
      }

      // 2) Verify userscript v1.5.9 includes 0-reflow modal-only error watcher, username mutation sync, roblox.cn fast-abort, & pushState hook
      const us = buildManualUserscriptSource();
      expect(us).toContain('@version      1.6.2');
      expect(us).toContain('choose\\s+how\\s+you\\s+sign\\s+in');
      expect(us).toContain('tryClickLandingCreateAccountCta');
      expect(us).toContain('getSignupScope');
      expect(us).toContain('Create Account');
      expect(us).toContain('https://www.roblox.cn/*');
      expect(us).toContain('manual-error-signal');
      expect(us).toContain('manual-username-update');
      expect(us).toContain('startStep2ErrorWatcher');
      expect(us).toContain('RAGE_TRY_AGAIN_ABORT');
      expect(us).toContain('hasTryAgainModalErrorText');
      expect(us).toContain('trustedIframeOriginRe');
      expect(us).toContain('collectSafeTextNoScripts');
      expect(us).toContain('tries >= 200');
      expect(us).not.toContain("querySelectorAll('*')");
      expect(us).not.toContain('panel2.innerText');
      expect(us).not.toContain('rage_af_done');
      expect(us).toContain('origPushState');
      expect(() => new Function(us)).not.toThrow();

      // 3) Verify Flame Proxy sticky format (-package-premium-country-th-session-XXXX-time-10) rotates uniquely per account
      const flameParsed = BrowserAssistService.parseProxyString(
        'flmDemoUser-package-premium-country-th-session-abc123def0-time-10:demoSecret@proxy.flameproxies.com:8989'
      )!;
      const flame1 = BrowserAssistService.allocateUniqueStickyProxy(flameParsed, 1, 1);
      const flame2 = BrowserAssistService.allocateUniqueStickyProxy(flameParsed, 2, 1);
      expect(flame1.isDynamicSession).toBe(true);
      expect(flame2.isDynamicSession).toBe(true);
      expect(flame1.proxy.server).toBe('http://proxy.flameproxies.com:8989');
      expect(flame1.proxy.password).toBe('demoSecret');
      expect(flame1.proxy.username).toMatch(
        /^flmDemoUser-package-premium-country-th-session-[0-9a-z]{10}-time-10$/
      );
      expect(flame2.proxy.username).toMatch(
        /^flmDemoUser-package-premium-country-th-session-[0-9a-z]{10}-time-10$/
      );
      expect(flame1.proxy.username).not.toBe(flame2.proxy.username);

      // 4) Verify LocalProxyBridge.precheckRobloxAccess skips 302 -> roblox.cn and 404 nginx before opening Firefox
      const precheckAuths: string[] = [];
      let precheckHits = 0;
      const precheckMock = net.createServer((sock) => {
        sock.once('data', (chunk) => {
          const m = chunk.toString('latin1').match(/Proxy-Authorization:\s*Basic\s+([A-Za-z0-9+/=]+)/i);
          precheckAuths.push(m ? Buffer.from(m[1], 'base64').toString('utf8') : '');
          precheckHits++;
          if (precheckHits === 1) {
            sock.end(
              'HTTP/1.1 302 Found\r\nLocation: https://www.roblox.cn/home\r\nContent-Length: 0\r\n\r\n'
            );
            return;
          }
          if (precheckHits === 2) {
            sock.end(
              'HTTP/1.1 404 Not Found\r\nServer: nginx/1.19.6\r\nContent-Length: 0\r\n\r\n'
            );
            return;
          }
          sock.end('HTTP/1.1 200 OK\r\nServer: public-gateway\r\nContent-Length: 0\r\n\r\n');
        });
      });
      await new Promise<void>((resolve) => precheckMock.listen(0, '127.0.0.1', resolve));
      const pcPort = (precheckMock.address() as net.AddressInfo).port;
      const pcBridge = await LocalProxyBridge.start({
        server: `http://127.0.0.1:${pcPort}`,
        username: 'flmDemoUser-package-premium-country-th-session-initcn01-time-10',
        password: 'demoSecret',
      });
      try {
        const pcRes = await pcBridge.precheckRobloxAccess({
          maxRotations: 5,
          timeoutMs: 3000,
          targetHost: 'www.roblox.com',
          targetPort: 80,
          targetPath: '/CreateAccount',
          useTls: false,
        });
        expect(pcRes.ok).toBe(true);
        expect(pcRes.rotated).toBeGreaterThanOrEqual(1);
        expect(precheckAuths.length).toBeGreaterThanOrEqual(3);
        for (const a of precheckAuths) {
          expect(a).toMatch(/^flmDemoUser-package-premium-country-th-session-[A-Za-z0-9]+-time-10:demoSecret$/);
        }
        expect(new Set(precheckAuths).size).toBe(precheckAuths.length);
      } finally {
        pcBridge.close();
        await new Promise<void>((resolve) => precheckMock.close(() => resolve()));
      }

      // 5) Verify purgePoisonedRoblox301Cache deletes poisoned 301 -> roblox.cn cache2 entries while keeping normal JS assets
      const tmpCacheProf = fs.mkdtempSync(path.join(os.tmpdir(), 'rage-cache2-poison-'));
      try {
        const entriesDir = path.join(tmpCacheProf, 'cache2', 'entries');
        fs.mkdirSync(entriesDir, { recursive: true });
        const poisonedFile = path.join(entriesDir, 'AAAA111122223333');
        const cleanJsFile = path.join(entriesDir, 'BBBB444455556666');
        const indexFile = path.join(tmpCacheProf, 'cache2', 'index');
        fs.writeFileSync(
          poisonedFile,
          'HTTP/1.1 301 Moved Permanently\r\nlocation: https://www.roblox.cn/home\r\n:https://www.roblox.com/CreateAccount',
          'latin1'
        );
        fs.writeFileSync(cleanJsFile, 'console.log("normal roblox asset");'.repeat(100), 'latin1');
        fs.writeFileSync(indexFile, 'mock-index', 'latin1');

        const purged = purgePoisonedRoblox301Cache(tmpCacheProf);
        expect(purged).toBe(1);
        expect(fs.existsSync(poisonedFile)).toBe(false);
        expect(fs.existsSync(indexFile)).toBe(false);
        expect(fs.existsSync(cleanJsFile)).toBe(true);
      } finally {
        fs.rmSync(tmpCacheProf, { recursive: true, force: true });
      }
    });

    it('splits workers evenly across proxy lines in WORKER_GROUP mode while keeping unique sticky sessions per account', () => {
      // 1) 30 workers / 3 countries => W1-W10 = idx 0, W11-W20 = idx 1, W21-W30 = idx 2
      for (let w = 1; w <= 30; w++) {
        const expected = w <= 10 ? 0 : w <= 20 ? 1 : 2;
        expect(BrowserAssistService.resolveWorkerGroupProxyIndex(w, 30, 3)).toBe(expected);
      }

      // 2) Uneven split: 32 workers / 3 countries => 11 / 11 / 10 contiguous distribution
      const counts32 = [0, 0, 0];
      let prevIdx = -1;
      for (let w = 1; w <= 32; w++) {
        const idx = BrowserAssistService.resolveWorkerGroupProxyIndex(w, 32, 3);
        expect(idx).toBeGreaterThanOrEqual(prevIdx);
        prevIdx = idx;
        counts32[idx]++;
      }
      expect(counts32).toEqual([11, 11, 10]);

      // 3) More proxies than workers (3 workers, 5 proxies) => modulo fallback 0, 1, 2
      expect(BrowserAssistService.resolveWorkerGroupProxyIndex(1, 3, 5)).toBe(0);
      expect(BrowserAssistService.resolveWorkerGroupProxyIndex(2, 3, 5)).toBe(1);
      expect(BrowserAssistService.resolveWorkerGroupProxyIndex(3, 3, 5)).toBe(2);

      // 4) 30 workers with 3 HProxy country lines (ID/MY/SG) preserve exact group country & generate 30 unique sticky sessions
      const countryProxies = [
        BrowserAssistService.parseProxyString(
          'mobile-gb.hproxy.com:8080:demoUser01-country-id-session-seed0001:demoPass'
        )!,
        BrowserAssistService.parseProxyString(
          'mobile-gb.hproxy.com:8080:demoUser01-country-my-session-seed0002:demoPass'
        )!,
        BrowserAssistService.parseProxyString(
          'mobile-gb.hproxy.com:8080:demoUser01-country-sg-session-seed0003:demoPass'
        )!,
      ];
      const allocatedUsernames = new Set<string>();
      for (let w = 1; w <= 30; w++) {
        const proxyIdx = BrowserAssistService.resolveWorkerGroupProxyIndex(w, 30, countryProxies.length);
        const alloc = BrowserAssistService.allocateUniqueStickyProxy(countryProxies[proxyIdx], w, w);
        expect(alloc.isDynamicSession).toBe(true);
        const expectedCountry = w <= 10 ? 'id' : w <= 20 ? 'my' : 'sg';
        expect(alloc.proxy.username).toMatch(
          new RegExp(`^demoUser01-country-${expectedCountry}-session-[A-Za-z0-9]+$`)
        );
        allocatedUsernames.add(alloc.proxy.username!);
      }
      expect(allocatedUsernames.size).toBe(30);
    });

    it('reconciles /replace & SOLD items from Discord bot automatically and takes remaining stock in FIFO/LIFO order', async () => {
      const tmpBotDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rage-bot-take-'));
      const tmpBotDbPath = path.join(tmpBotDir, 'store.sqlite');
      const prevBotDbEnv = process.env.DISCORD_BOT_DB_PATH;
      process.env.DISCORD_BOT_DB_PATH = tmpBotDbPath;
      try {
        const botDb = new DatabaseSync(tmpBotDbPath);
        botDb.exec(`
          CREATE TABLE stock_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            product_code TEXT NOT NULL,
            payload TEXT NOT NULL UNIQUE,
            status TEXT NOT NULL DEFAULT 'AVAILABLE',
            sold_to_user_id TEXT,
            sold_at TEXT,
            created_at TEXT NOT NULL
          );
        `);
        botDb.close();

        // Create 4 accounts in Vault and deposit to Discord Stock
        const names = ['dcTakeAlpha1', 'dcTakeBeta2', 'dcTakeGamma3', 'dcTakeDelta4'];
        for (const uname of names) {
          AccountService.createAccount({
            robloxUsername: uname,
            password: `Pass_${uname}!9`,
            registrationStatus: 'REGISTERED',
            verificationStatus: 'VERIFIED',
          });
        }

        const dep = await DiscordStockService.depositAccountsToDiscordStock({
          mode: 'MANUAL',
          customBotDbPath: tmpBotDbPath,
        });
        expect(dep.movedCount).toBe(4);
        expect(dep.botAddedCount).toBe(4);

        const listed = DiscordStockService.listDiscordStock({
          page: 1,
          limit: 10,
          customBotDbPath: tmpBotDbPath,
        });
        expect(listed.total).toBe(4);

        // Single-row formatted credential lookup
        const firstRow = listed.items[0];
        const formattedSingle = DiscordStockService.getFormattedCredentialById(firstRow.id);
        expect(formattedSingle).not.toBeNull();
        expect(formattedSingle!.formatted).toContain(
          `${firstRow.robloxUsername}:Pass_${firstRow.robloxUsername}!9`
        );

        // Simulate Discord /replace consuming dcTakeAlpha1 (sets status = 'SOLD' in store.sqlite)
        const botDbMark = new DatabaseSync(tmpBotDbPath);
        botDbMark
          .prepare(
            "UPDATE stock_items SET status = 'SOLD', sold_to_user_id = 'REPLACE:12345' WHERE payload LIKE 'dcTakeAlpha1:%'"
          )
          .run();
        botDbMark.close();

        // Website table & status automatically reconcile and drop 4 -> 3 (dcTakeAlpha1 gone from table!)
        const afterReplaceStatus = DiscordStockService.getStatus(tmpBotDbPath);
        expect(afterReplaceStatus.totalInDiscordStock).toBe(3);
        const afterReplaceList = DiscordStockService.listDiscordStock({
          page: 1,
          limit: 10,
          customBotDbPath: tmpBotDbPath,
        });
        expect(afterReplaceList.total).toBe(3);
        expect(afterReplaceList.items.some((i) => i.robloxUsername === 'dcTakeAlpha1')).toBe(false);

        // Take 1 oldest (FIFO) => must take dcTakeBeta2 (never re-dispensing replaced dcTakeAlpha1!)
        const takeOldest = await DiscordStockService.takeAndDeleteDiscordStock({
          quantity: 1,
          order: 'oldest',
          customBotDbPath: tmpBotDbPath,
        });
        expect(takeOldest.takenCount).toBe(1);
        expect(takeOldest.remainingCount).toBe(2);
        expect(takeOldest.botRemovedCount).toBe(1);
        expect(takeOldest.lines[0]).toMatch(/^dcTakeBeta2:Pass_dcTakeBeta2!9/);

        // Verify SOLD dcTakeAlpha1 still exists in local bot DB, while AVAILABLE dcTakeBeta2 was removed
        const botDbVerify = new DatabaseSync(tmpBotDbPath);
        const botRows = botDbVerify
          .prepare('SELECT payload, status FROM stock_items ORDER BY id ASC')
          .all() as Array<{ payload: string; status: string }>;
        botDbVerify.close();
        expect(botRows.some((r) => r.payload.startsWith('dcTakeAlpha1:') && r.status === 'SOLD')).toBe(
          true
        );
        expect(botRows.some((r) => r.payload.startsWith('dcTakeBeta2:'))).toBe(false);
        expect(botRows.filter((r) => r.status === 'AVAILABLE').length).toBe(2);

        // Take 1 newest (LIFO) via REST API /api/v1/discord-stock/take => dcTakeDelta4
        const app = createApp();
        const agent = request.agent(app);
        const loginRes = await agent
          .post('/api/v1/auth/login')
          .send({ username: 'admin', password: 'Admin@RobloxEngine2026!' });
        expect(loginRes.status).toBe(200);
        const csrfToken = loginRes.body.data.csrfToken;

        const apiTake = await agent
          .post('/api/v1/discord-stock/take')
          .set('x-csrf-token', csrfToken)
          .send({ quantity: 1, order: 'newest' });
        expect(apiTake.status).toBe(200);
        expect(apiTake.body.data.takenCount).toBe(1);
        expect(apiTake.body.data.remainingCount).toBe(1);
        expect(apiTake.body.data.lines[0]).toMatch(/^dcTakeDelta4:Pass_dcTakeDelta4!9/);

        // Remaining 1 item (dcTakeGamma3) can still be fetched via formatted-credential endpoint
        const remList = DiscordStockService.listDiscordStock({ page: 1, limit: 10 });
        expect(remList.total).toBe(1);
        expect(remList.items[0].robloxUsername).toBe('dcTakeGamma3');
        const credRes = await agent.get(
          `/api/v1/discord-stock/${remList.items[0].id}/formatted-credential`
        );
        expect(credRes.status).toBe(200);
        expect(credRes.body.data.formatted).toMatch(/^dcTakeGamma3:Pass_dcTakeGamma3!9/);
      } finally {
        if (prevBotDbEnv === undefined) delete process.env.DISCORD_BOT_DB_PATH;
        else process.env.DISCORD_BOT_DB_PATH = prevBotDbEnv;
        fs.rmSync(tmpBotDir, { recursive: true, force: true });
      }
    });

    it('tracks SOLD, REPLACE, TAKEN, CLEARED, DELETED in account_history and supports moving Discord stock back to Account Vault', async () => {
      const tmpBotDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rage-hist-vault-'));
      const tmpBotDbPath = path.join(tmpBotDir, 'store.sqlite');
      const prevBotDbEnv = process.env.DISCORD_BOT_DB_PATH;
      process.env.DISCORD_BOT_DB_PATH = tmpBotDbPath;
      try {
        // Seed local bot DB with 1 pre-existing SOLD item (to verify automatic backfill)
        const botDb = new DatabaseSync(tmpBotDbPath);
        botDb.exec(`
          CREATE TABLE stock_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            product_code TEXT NOT NULL,
            payload TEXT NOT NULL UNIQUE,
            status TEXT NOT NULL DEFAULT 'AVAILABLE',
            reserved_by_order_id TEXT,
            sold_to_user_id TEXT,
            sold_at TEXT,
            created_at TEXT NOT NULL
          );
        `);
        botDb
          .prepare(
            `INSERT INTO stock_items (product_code, payload, status, reserved_by_order_id, sold_to_user_id, sold_at, created_at)
             VALUES ('fresh', 'oldBotBuyerAcc:OldPass!99:old_cookie_xyz', 'SOLD', 'KZX-OLD001', '777888999', '2026-12-01T10:00:00.000Z', '2026-12-01T09:00:00.000Z')`
          )
          .run();
        botDb.close();

        // Create 6 accounts in Vault:
        // - histVaultTake1 -> taken via Vault takeAndDeleteAccounts (TAKEN_VAULT)
        // - histVaultDel2  -> deleted manually from Vault (DELETED)
        // - histDcReplace3 -> deposited to Discord, then /replace'd (REPLACE)
        // - histDcTake4    -> deposited to Discord, then taken via Discord take (TAKEN_DISCORD)
        // - histDcReturn5  -> deposited to Discord, then moved back to Account Vault!
        // - histDcReturn6  -> deposited to Discord, then moved back by single ID to Account Vault!
        const allNames = [
          'histVaultTake1',
          'histVaultDel2',
          'histDcReplace3',
          'histDcTake4',
          'histDcReturn5',
          'histDcReturn6',
        ];
        const createdIds: Record<string, string> = {};
        for (const uname of allNames) {
          const acc = AccountService.createAccount({
            robloxUsername: uname,
            password: `Pwd_${uname}!7`,
            registrationStatus: 'REGISTERED',
            verificationStatus: 'VERIFIED',
          });
          createdIds[uname] = acc.id;
        }

        // 1) Take 1 oldest from Vault (histVaultTake1) & delete histVaultDel2 manually
        const vaultTake = AccountService.takeAndDeleteAccounts({ quantity: 1, order: 'oldest' });
        expect(vaultTake.takenCount).toBe(1);
        expect(vaultTake.lines[0]).toMatch(/^histVaultTake1:Pwd_histVaultTake1!7/);
        AccountService.deleteAccount(createdIds['histVaultDel2']);

        // 2) Deposit remaining 4 accounts to Discord Stock & sync to bot DB
        const dep = await DiscordStockService.depositAccountsToDiscordStock({
          mode: 'MANUAL',
          customBotDbPath: tmpBotDbPath,
        });
        expect(dep.movedCount).toBe(4);
        expect(dep.botAddedCount).toBe(4);
        expect(AccountService.listAccounts({ page: 1, limit: 20 }).total).toBe(0);

        // 3) Simulate Discord /replace consuming histDcReplace3
        const botDbRep = new DatabaseSync(tmpBotDbPath);
        botDbRep
          .prepare(
            "UPDATE stock_items SET status = 'SOLD', sold_to_user_id = 'REPLACE:999111222', sold_at = '2026-12-02T10:00:00.000Z' WHERE payload LIKE 'histDcReplace3:%'"
          )
          .run();
        botDbRep.close();

        // 4) Take 1 oldest from Discord Stock (auto-reconciles histDcReplace3 -> REPLACE, then takes histDcTake4 -> TAKEN_DISCORD)
        const dcTake = await DiscordStockService.takeAndDeleteDiscordStock({
          quantity: 1,
          order: 'oldest',
          customBotDbPath: tmpBotDbPath,
        });
        expect(dcTake.takenCount).toBe(1);
        expect(dcTake.lines[0]).toMatch(/^histDcTake4:Pwd_histDcTake4!7/);
        expect(dcTake.remainingCount).toBe(2);

        // 5) Move 1 account back from Discord Stock to Account Vault via API (histDcReturn5), then 1 by ID (histDcReturn6)
        const app = createApp();
        const agent = request.agent(app);
        const loginRes = await agent
          .post('/api/v1/auth/login')
          .send({ username: 'admin', password: 'Admin@RobloxEngine2026!' });
        expect(loginRes.status).toBe(200);
        const csrfToken = loginRes.body.data.csrfToken;

        const retQty = await agent
          .post('/api/v1/discord-stock/return-to-vault')
          .set('x-csrf-token', csrfToken)
          .send({ quantity: 1, order: 'oldest' });
        expect(retQty.status).toBe(200);
        expect(retQty.body.data.movedCount).toBe(1);
        expect(retQty.body.data.botRemovedCount).toBe(1);
        expect(retQty.body.data.remainingDiscordStock).toBe(1);

        const remStock = DiscordStockService.listDiscordStock({ page: 1, limit: 10 });
        expect(remStock.total).toBe(1);
        expect(remStock.items[0].robloxUsername).toBe('histDcReturn6');

        const retSingle = await agent
          .post('/api/v1/discord-stock/return-to-vault')
          .set('x-csrf-token', csrfToken)
          .send({ ids: [remStock.items[0].id] });
        expect(retSingle.status).toBe(200);
        expect(retSingle.body.data.movedCount).toBe(1);
        expect(retSingle.body.data.botRemovedCount).toBe(1);
        expect(retSingle.body.data.remainingDiscordStock).toBe(0);

        // Verify both returned accounts are back in Account Vault and bot has 0 AVAILABLE items left!
        const vaultAfterReturn = AccountService.listAccounts({ page: 1, limit: 20 });
        expect(vaultAfterReturn.total).toBe(2);
        const vaultNames = vaultAfterReturn.items.map((a) => a.robloxUsername).sort();
        expect(vaultNames).toEqual(['histDcReturn5', 'histDcReturn6']);

        const botDbCheck = new DatabaseSync(tmpBotDbPath);
        const availCnt = botDbCheck
          .prepare("SELECT COUNT(*) AS c FROM stock_items WHERE status = 'AVAILABLE'")
          .get() as { c: number };
        botDbCheck.close();
        expect(Number(availCnt.c)).toBe(0);

        // 6) Verify GET /api/v1/account-history contains ALL 5 exit records (1 SOLD backfill, 1 REPLACE, 1 TAKEN_VAULT, 1 TAKEN_DISCORD, 1 DELETED)
        const histRes = await agent.get('/api/v1/account-history?page=1&limit=50');
        expect(histRes.status).toBe(200);
        const summary = histRes.body.data.summary;
        expect(summary.total).toBe(5);
        expect(summary.soldCount).toBe(1);
        expect(summary.replaceCount).toBe(1);
        expect(summary.takenVaultCount).toBe(1);
        expect(summary.takenDiscordCount).toBe(1);
        expect(summary.deletedCount).toBe(1);

        // Verify COPY works for BOTH backfilled bot SOLD row AND Vault-taken row
        const histItems = histRes.body.data.items as Array<{
          id: string;
          robloxUsername: string;
          disposition: string;
          recipient: string | null;
        }>;
        const backfilledRow = histItems.find((h) => h.robloxUsername === 'oldBotBuyerAcc');
        const replaceRow = histItems.find((h) => h.robloxUsername === 'histDcReplace3');
        const vaultTakenRow = histItems.find((h) => h.robloxUsername === 'histVaultTake1');
        expect(backfilledRow?.disposition).toBe('SOLD');
        expect(backfilledRow?.recipient).toBe('777888999');
        expect(replaceRow?.disposition).toBe('REPLACE');
        expect(replaceRow?.recipient).toBe('999111222');

        const copyBackfilled = await agent.get(
          `/api/v1/account-history/${backfilledRow!.id}/formatted-credential`
        );
        expect(copyBackfilled.status).toBe(200);
        expect(copyBackfilled.body.data.formatted).toBe('oldBotBuyerAcc:OldPass!99:old_cookie_xyz');

        const copyVaultTaken = await agent.get(
          `/api/v1/account-history/${vaultTakenRow!.id}/formatted-credential`
        );
        expect(copyVaultTaken.status).toBe(200);
        expect(copyVaultTaken.body.data.formatted).toMatch(/^histVaultTake1:Pwd_histVaultTake1!7/);

        // Verify export filter & delete history
        const expReplace = await agent.get('/api/v1/account-history/export?disposition=REPLACE');
        expect(expReplace.status).toBe(200);
        expect(expReplace.body.data.count).toBe(1);
        expect(expReplace.body.data.text).toMatch(/^histDcReplace3:Pwd_histDcReplace3!7/);

        const delHist = await agent
          .delete('/api/v1/account-history')
          .set('x-csrf-token', csrfToken)
          .send({ ids: [vaultTakenRow!.id] });
        expect(delHist.status).toBe(200);
        expect(delHist.body.data.deletedCount).toBe(1);
        expect(delHist.body.data.summary.total).toBe(4);
      } finally {
        if (prevBotDbEnv === undefined) delete process.env.DISCORD_BOT_DB_PATH;
        else process.env.DISCORD_BOT_DB_PATH = prevBotDbEnv;
        fs.rmSync(tmpBotDir, { recursive: true, force: true });
      }
    });

    it('supports Bulk Tools import (Vault & Discord Stock) and bulk delete by pasted username/cookie/credential lines', async () => {
      // 1) Line parser tests across all 4 formats
      expect(parseBulkAccountLine('Grenlyn8040')).toEqual({
        username: 'Grenlyn8040',
        password: null,
        cookie: null,
      });
      expect(parseBulkAccountLine('Pixrift7336:MyPass!99')).toEqual({
        username: 'Pixrift7336',
        password: 'MyPass!99',
        cookie: null,
      });
      expect(
        parseBulkAccountLine('CookieOnly1:_|WARNING:-DO-NOT-SHARE-THIS.--abc:def')
      ).toEqual({
        username: 'CookieOnly1',
        password: null,
        cookie: '_|WARNING:-DO-NOT-SHARE-THIS.--abc:def',
      });
      expect(
        parseBulkAccountLine('FullLine22:Pass#22:_|WARNING:-DO-NOT-SHARE-THIS.--xyz:123')
      ).toEqual({
        username: 'FullLine22',
        password: 'Pass#22',
        cookie: '_|WARNING:-DO-NOT-SHARE-THIS.--xyz:123',
      });
      expect(parseBulkAccountLine('bad user name!')).toBeNull();
      expect(extractBulkDeleteUsername('FullLine22:Pass#22:_|WARNING:...')).toBe('FullLine22');
      expect(extractBulkDeleteUsername('Grenlyn8040')).toBe('Grenlyn8040');

      const tmpBotDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rage-bulk-tools-'));
      const tmpBotDbPath = path.join(tmpBotDir, 'store.sqlite');
      const prevBotDbEnv = process.env.DISCORD_BOT_DB_PATH;
      process.env.DISCORD_BOT_DB_PATH = tmpBotDbPath;
      try {
        const botDb = new DatabaseSync(tmpBotDbPath);
        botDb.exec(`
          CREATE TABLE stock_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            product_code TEXT NOT NULL,
            payload TEXT NOT NULL UNIQUE,
            status TEXT NOT NULL DEFAULT 'AVAILABLE',
            reserved_by_order_id TEXT,
            sold_to_user_id TEXT,
            sold_at TEXT,
            created_at TEXT NOT NULL
          );
        `);
        botDb.close();

        const app = createApp();
        const agent = request.agent(app);
        const loginRes = await agent
          .post('/api/v1/auth/login')
          .send({ username: 'admin', password: 'Admin@RobloxEngine2026!' });
        expect(loginRes.status).toBe(200);
        const csrfToken = loginRes.body.data.csrfToken;

        // 2) Bulk Import into ACCOUNTS_VAULT (with duplicate & invalid line)
        const impVault = await agent
          .post('/api/v1/bulk-tools/import')
          .set('x-csrf-token', csrfToken)
          .send({
            target: 'ACCOUNTS_VAULT',
            category: 'VIP',
            lines: [
              'BulkVaultOne1:PassOne!1:_|WARNING:-DO-NOT-SHARE-THIS.--c1',
              'BulkVaultTwo2:PassTwo!2',
              'bulkVaultOne1:DupPass!1',
              'invalid space name',
            ],
          });
        expect(impVault.status).toBe(200);
        expect(impVault.body.data.importedCount).toBe(2);
        expect(impVault.body.data.duplicateCount).toBe(1);
        expect(impVault.body.data.invalidCount).toBe(1);

        const vaultExport = AccountService.exportFormattedCredentials();
        expect(vaultExport.text).toContain('BulkVaultOne1:PassOne!1:_|WARNING:-DO-NOT-SHARE-THIS.--c1');
        expect(vaultExport.text).toContain('BulkVaultTwo2:PassTwo!2:');

        // 3) Bulk Import into DISCORD_STOCK (auto-syncs to local bot DB)
        const impDiscord = await agent
          .post('/api/v1/bulk-tools/import')
          .set('x-csrf-token', csrfToken)
          .send({
            target: 'DISCORD_STOCK',
            lines: [
              'BulkDcAlpha1:DcPass!1:_|WARNING:-DO-NOT-SHARE-THIS.--dc1',
              'BulkDcBeta2:DcPass!2:_|WARNING:-DO-NOT-SHARE-THIS.--dc2',
            ],
          });
        expect(impDiscord.status).toBe(200);
        expect(impDiscord.body.data.importedCount).toBe(2);
        expect(impDiscord.body.data.botAddedCount).toBe(2);

        // 4) Bulk Delete across ALL (1 from Vault, 1 from Discord Stock, 1 not found) using mixed formats
        const delRes = await agent
          .post('/api/v1/bulk-tools/delete')
          .set('x-csrf-token', csrfToken)
          .send({
            scope: 'ALL',
            lines: [
              'BulkVaultOne1',
              'BulkDcAlpha1:_|WARNING:-DO-NOT-SHARE-THIS.--dc1',
              'NonExistent999',
            ],
          });
        expect(delRes.status).toBe(200);
        expect(delRes.body.data.deletedFromVault).toBe(1);
        expect(delRes.body.data.deletedFromDiscordStock).toBe(1);
        expect(delRes.body.data.botRemovedCount).toBe(1);
        expect(delRes.body.data.notFoundCount).toBe(1);
        expect(delRes.body.data.notFoundSamples).toContain('NonExistent999');

        // Verify remaining counts + AccountHistory recorded both deletions
        expect(AccountService.listAccounts({ page: 1, limit: 10 }).total).toBe(1);
        expect(DiscordStockService.listDiscordStock({ page: 1, limit: 10 }).total).toBe(1);
        const histSummary = AccountHistoryService.getSummary();
        expect(histSummary.deletedCount).toBe(1);
        expect(histSummary.clearedCount).toBe(1);
      } finally {
        if (prevBotDbEnv === undefined) delete process.env.DISCORD_BOT_DB_PATH;
        else process.env.DISCORD_BOT_DB_PATH = prevBotDbEnv;
        fs.rmSync(tmpBotDir, { recursive: true, force: true });
      }
    });

    it('parses Evomi https://user:pass:host:port formats, allocates 6-10 char password sticky sessions, and tunnels over real TLS HTTPS upstream proxy with session rotation', async () => {
      // 1) Parsing Evomi & 4-part URL variations
      const evomiShortPort = BrowserAssistService.parseProxyString(
        'https://demoUser:demoSecret_country-TH:mp.evomi-proxy.com:300'
      );
      expect(evomiShortPort).toEqual({
        server: 'https://mp.evomi-proxy.com:300',
        username: 'demoUser',
        password: 'demoSecret_country-TH',
        display: 'mp.evomi-proxy.com:300 (auth)',
      });

      const evomiHttps = BrowserAssistService.parseProxyString(
        'https://demoUser:demoSecret_country-TH:mp.evomi-proxy.com:3001'
      );
      expect(evomiHttps).toEqual({
        server: 'https://mp.evomi-proxy.com:3001',
        username: 'demoUser',
        password: 'demoSecret_country-TH',
        display: 'mp.evomi-proxy.com:3001 (auth)',
      });

      const evomiHostFirst = BrowserAssistService.parseProxyString(
        'http://rp.evomi.com:1000:demoUser:demoSecret_session-sgn34f3e'
      );
      expect(evomiHostFirst).toEqual({
        server: 'http://rp.evomi.com:1000',
        username: 'demoUser',
        password: 'demoSecret_session-sgn34f3e',
        display: 'rp.evomi.com:1000 (auth)',
      });

      const evomiBareHttpsHost = BrowserAssistService.parseProxyString(
        'demoUser:demoSecret_country-TH:mp.evomi-proxy.com:3001'
      );
      expect(evomiBareHttpsHost?.server).toBe('https://mp.evomi-proxy.com:3001');
      expect(evomiBareHttpsHost?.username).toBe('demoUser');
      expect(evomiBareHttpsHost?.password).toBe('demoSecret_country-TH');

      const evomiBareHttpHost = BrowserAssistService.parseProxyString(
        'demoUser:demoSecret_country-TH:mp.evomi.com:3000'
      );
      expect(evomiBareHttpHost?.server).toBe('http://mp.evomi.com:3000');

      const evomiAtStyle = BrowserAssistService.parseProxyString(
        'https://demoUser:demoSecret_country-TH@mp.evomi-proxy.com:3001'
      );
      expect(evomiAtStyle?.server).toBe('https://mp.evomi-proxy.com:3001');
      expect(evomiAtStyle?.username).toBe('demoUser');
      expect(evomiAtStyle?.password).toBe('demoSecret_country-TH');

      const httpsDefaultPort = BrowserAssistService.parseProxyString(
        'https://demoUser:demoSecret@proxy.example.com'
      );
      expect(httpsDefaultPort?.server).toBe('https://proxy.example.com:443');

      const numericPassDisambig = BrowserAssistService.parseProxyString(
        'demoUser:12345:mp.evomi.com:3000'
      );
      expect(numericPassDisambig).toEqual({
        server: 'http://mp.evomi.com:3000',
        username: 'demoUser',
        password: '12345',
        display: 'mp.evomi.com:3000 (auth)',
      });

      const hostPortUserNumericPass = BrowserAssistService.parseProxyString(
        '1.2.3.4:8080:demoUser:12345'
      );
      expect(hostPortUserNumericPass).toEqual({
        server: 'http://1.2.3.4:8080',
        username: 'demoUser',
        password: '12345',
        display: '1.2.3.4:8080 (auth)',
      });

      // 2) Sticky session allocation for Evomi (unique 6-10 alnum token in password, preserving _country-TH)
      const alloc1 = BrowserAssistService.allocateUniqueStickyProxy(evomiHttps!, 1, 1);
      const alloc2 = BrowserAssistService.allocateUniqueStickyProxy(evomiHttps!, 2, 1);
      expect(alloc1.isDynamicSession).toBe(true);
      expect(alloc2.isDynamicSession).toBe(true);
      expect(alloc1.proxy.server).toBe('https://mp.evomi-proxy.com:3001');
      expect(alloc1.proxy.username).toBe('demoUser');
      expect(alloc1.proxy.password).toMatch(/^demoSecret_country-TH_session-[a-z0-9]{6,10}$/i);
      expect(alloc2.proxy.password).toMatch(/^demoSecret_country-TH_session-[a-z0-9]{6,10}$/i);
      expect(alloc1.proxy.password).not.toBe(alloc2.proxy.password);

      // Replaces existing _hardsession- while keeping _country-TH & _lifetime-30
      const withHardSession = BrowserAssistService.parseProxyString(
        'https://demoUser:demoSecret_country-TH_hardsession-old12345_lifetime-30:mp.evomi-proxy.com:3001'
      )!;
      const allocHard = BrowserAssistService.allocateUniqueStickyProxy(withHardSession, 3, 1);
      expect(allocHard.isDynamicSession).toBe(true);
      expect(allocHard.proxy.password).toMatch(
        /^demoSecret_country-TH_hardsession-[a-z0-9]{6,10}_lifetime-30$/i
      );
      expect(allocHard.proxy.password).not.toContain('old12345');

      // Username-tag Evomi format injects _session- into username
      const userTaggedEvomi = BrowserAssistService.parseProxyString(
        'https://demoUser_country-US:demoSecret:mp.evomi-proxy.com:3001'
      )!;
      const allocUserTag = BrowserAssistService.allocateUniqueStickyProxy(userTaggedEvomi, 4, 1);
      expect(allocUserTag.isDynamicSession).toBe(true);
      expect(allocUserTag.proxy.username).toMatch(/^demoUser_country-US_session-[a-z0-9]{6,10}$/i);
      expect(allocUserTag.proxy.password).toBe('demoSecret');

      // 3) Real TLS HTTPS upstream proxy tunnel + password _session- rotation on 503
      const buildSelfSignedTestCert = () => {
        const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
        const spkiDer = publicKey.export({ type: 'spki', format: 'der' }) as Buffer;
        const privPem = privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;

        const derLen = (len: number): Buffer => {
          if (len < 0x80) return Buffer.from([len]);
          const bytes: number[] = [];
          let n = len;
          while (n > 0) {
            bytes.unshift(n & 0xff);
            n >>= 8;
          }
          return Buffer.from([0x80 | bytes.length, ...bytes]);
        };
        const derTag = (tag: number, content: Buffer): Buffer =>
          Buffer.concat([Buffer.from([tag]), derLen(content.length), content]);
        const derSeq = (...items: Buffer[]) => derTag(0x30, Buffer.concat(items));
        const derSet = (...items: Buffer[]) => derTag(0x31, Buffer.concat(items));
        const derInt = (buf: Buffer) => {
          const b = buf[0] & 0x80 ? Buffer.concat([Buffer.from([0x00]), buf]) : buf;
          return derTag(0x02, b);
        };
        const derOid = (oid: number[]) => {
          const out = [oid[0] * 40 + oid[1]];
          for (let i = 2; i < oid.length; i++) {
            let v = oid[i];
            const enc = [v & 0x7f];
            v >>= 7;
            while (v > 0) {
              enc.unshift((v & 0x7f) | 0x80);
              v >>= 7;
            }
            out.push(...enc);
          }
          return derTag(0x06, Buffer.from(out));
        };
        const derBitStr = (buf: Buffer) => derTag(0x03, Buffer.concat([Buffer.from([0x00]), buf]));
        const derUtf8 = (s: string) => derTag(0x0c, Buffer.from(s, 'utf8'));
        const derUtcTime = (d: Date) => {
          const pad = (n: number) => String(n).padStart(2, '0');
          const s =
            `${String(d.getUTCFullYear()).slice(-2)}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}` +
            `${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
          return derTag(0x17, Buffer.from(s, 'ascii'));
        };

        const sha256WithRsaAlg = derSeq(
          derOid([1, 2, 840, 113549, 1, 1, 11]),
          Buffer.from([0x05, 0x00])
        );
        const name = derSeq(derSet(derSeq(derOid([2, 5, 4, 3]), derUtf8('127.0.0.1'))));
        const notBefore = new Date(Date.now() - 86400_000);
        const notAfter = new Date(Date.now() + 365 * 86400_000);
        const tbsCert = derSeq(
          derTag(0xa0, derInt(Buffer.from([2]))),
          derInt(crypto.randomBytes(8)),
          sha256WithRsaAlg,
          name,
          derSeq(derUtcTime(notBefore), derUtcTime(notAfter)),
          name,
          spkiDer
        );
        const sig = crypto.sign('sha256', tbsCert, privateKey);
        const certDer = derSeq(tbsCert, sha256WithRsaAlg, derBitStr(sig));
        const certB64 = certDer.toString('base64').match(/.{1,64}/g)!.join('\n');
        return {
          key: privPem,
          cert: `-----BEGIN CERTIFICATE-----\n${certB64}\n-----END CERTIFICATE-----\n`,
        };
      };

      const { key, cert } = buildSelfSignedTestCert();
      const seenAuthCreds: string[] = [];
      const mockTlsUpstream = tls.createServer({ key, cert }, (sock) => {
        let reqBuf = '';
        const onData = (chunk: Buffer) => {
          reqBuf += chunk.toString('latin1');
          const hdrEnd = reqBuf.indexOf('\r\n\r\n');
          if (hdrEnd === -1) return;
          sock.off('data', onData);
          const m = reqBuf.match(/Proxy-Authorization:\s*Basic\s+([A-Za-z0-9+/=]+)/i);
          const decoded = m ? Buffer.from(m[1], 'base64').toString('utf8') : '';
          seenAuthCreds.push(decoded);
          if (seenAuthCreds.length === 1) {
            sock.end('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
            return;
          }
          sock.write('HTTP/1.1 200 Connection Established\r\n\r\n');
          sock.on('data', (payload) => {
            sock.write(Buffer.concat([Buffer.from('TLS-ECHO:'), payload]));
          });
        };
        sock.on('data', onData);
      });
      await new Promise<void>((resolve) => mockTlsUpstream.listen(0, '127.0.0.1', resolve));
      const tlsPort = (mockTlsUpstream.address() as net.AddressInfo).port;

      const mockPlainUpstream = net.createServer((sock) => {
        sock.once('data', () => {
          sock.write('HTTP/1.1 200 Connection Established\r\n\r\n');
          sock.on('data', (payload) => {
            sock.write(Buffer.concat([Buffer.from('PLAIN-ECHO:'), payload]));
          });
        });
      });
      await new Promise<void>((resolve) => mockPlainUpstream.listen(0, '127.0.0.1', resolve));
      const plainPort = (mockPlainUpstream.address() as net.AddressInfo).port;

      const bridge = await LocalProxyBridge.start({
        server: `https://127.0.0.1:${tlsPort}`,
        username: 'demoUser',
        password: 'demoSecret_country-TH_session-dead1234_lifetime-30',
      });

      try {
        const tlsEcho = await new Promise<string>((resolve, reject) => {
          const c = net.connect(bridge.port, '127.0.0.1');
          let stage = 0;
          c.once('connect', () => {
            c.write('CONNECT www.roblox.com:443 HTTP/1.1\r\nHost: www.roblox.com:443\r\n\r\n');
          });
          c.on('data', (d) => {
            const s = d.toString('latin1');
            if (stage === 0) {
              expect(s).toContain('200 Connection Established');
              stage = 1;
              c.write('PING');
            } else {
              c.destroy();
              resolve(s);
            }
          });
          c.once('error', reject);
        });

        expect(tlsEcho).toBe('TLS-ECHO:PING');
        expect(seenAuthCreds.length).toBe(2);
        expect(seenAuthCreds[0]).toBe('demoUser:demoSecret_country-TH_session-dead1234_lifetime-30');
        expect(seenAuthCreds[1]).toMatch(
          /^demoUser:demoSecret_country-TH_session-[a-z0-9]+_lifetime-30$/i
        );
        expect(seenAuthCreds[1]).not.toBe(seenAuthCreds[0]);

        // Switching same bridge instance from https:// back to http:// works cleanly
        bridge.updateUpstream({
          server: `http://127.0.0.1:${plainPort}`,
          username: 'plainUser',
          password: 'plainPass',
        });
        const plainEcho = await new Promise<string>((resolve, reject) => {
          const c = net.connect(bridge.port, '127.0.0.1');
          let stage = 0;
          c.once('connect', () => {
            c.write('CONNECT www.roblox.com:443 HTTP/1.1\r\nHost: www.roblox.com:443\r\n\r\n');
          });
          c.on('data', (d) => {
            const s = d.toString('latin1');
            if (stage === 0) {
              expect(s).toContain('200 Connection Established');
              stage = 1;
              c.write('PONG');
            } else {
              c.destroy();
              resolve(s);
            }
          });
          c.once('error', reject);
        });
        expect(plainEcho).toBe('PLAIN-ECHO:PONG');
      } finally {
        bridge.close();
        mockTlsUpstream.close();
        mockPlainUpstream.close();
      }
    });

    it('enforces single-click submit, escapes blocked username prefixes, syncs mutated username via loopback API, and supports localized Thai signup DOM', async () => {
      const origWindow = (globalThis as any).window;
      const origDocument = (globalThis as any).document;
      const origEvent = (globalThis as any).Event;
      const origKeyboardEvent = (globalThis as any).KeyboardEvent;
      const origHtmlInput = (globalThis as any).HTMLInputElement;
      const origHtmlSelect = (globalThis as any).HTMLSelectElement;

      class MockEvent {
        type: string;
        key?: string;
        constructor(type: string, init?: { key?: string }) {
          this.type = type;
          this.key = init?.key;
        }
      }
      class MockInput {
        private _val = '';
        private attrs = new Map<string, string>();
        private listeners: Record<string, Array<(e: any) => void>> = {};
        parentElement: any = null;
        get value() {
          return this._val;
        }
        set value(v: string) {
          this._val = String(v);
        }
        focus() { }
        closest() {
          return null;
        }
        getAttribute(k: string) {
          return this.attrs.get(k) ?? null;
        }
        setAttribute(k: string, v: string) {
          this.attrs.set(k, v);
        }
        addEventListener(ev: string, fn: (e: any) => void) {
          (this.listeners[ev] ||= []).push(fn);
        }
        dispatchEvent(ev: any) {
          for (const fn of this.listeners[ev.type] || []) fn(ev);
          return true;
        }
      }
      class MockSelect {
        private _val = '';
        options: Array<{ value: string }> = [];
        get value() {
          return this._val;
        }
        set value(v: string) {
          this._val = String(v);
        }
        dispatchEvent() {
          return true;
        }
      }

      try {
        const monthSel = new MockSelect();
        monthSel.options = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].map((v) => ({ value: v }));
        const daySel = new MockSelect();
        daySel.options = Array.from({ length: 28 }, (_, i) => ({ value: String(i + 1).padStart(2, '0') }));
        const yearSel = new MockSelect();
        yearSel.options = [{ value: '2000' }, { value: '2001' }];

        const userInput = new MockInput();
        const passInput = new MockInput();
        let maleClicked = 0;
        const thaiMaleBtn = {
          textContent: 'ชาย',
          disabled: false,
          getAttribute: () => null,
          click() {
            maleClicked++;
          },
        };
        const thaiFemaleBtn = {
          textContent: 'หญิง',
          disabled: false,
          getAttribute: () => null,
          click() { },
        };

        const panel2Classes = new Set<string>(['invisible']);
        const panel2 = {
          classList: { contains: (c: string) => panel2Classes.has(c) },
          ariaHidden: 'true',
          textContent: '',
          getAttribute(k: string) {
            return k === 'aria-hidden' ? this.ariaHidden : null;
          },
          querySelectorAll() {
            return [addPassBtn];
          },
        };
        const panel1 = { textContent: 'วันเกิด * ชื่อผู้ใช้ *' };

        let contNativeClicks = 0;
        let contDispatchedClicks = 0;
        let submitNativeClicks = 0;
        let submitDispatchedClicks = 0;

        const contBtn: any = {
          disabled: true,
          textContent: 'ดำเนินการต่อ',
          focus() { },
          scrollIntoView() { },
          form: null,
          getAttribute: () => null,
          dispatchEvent(ev: any) {
            if (ev?.type === 'click') contDispatchedClicks++;
            return true;
          },
          click() {
            contNativeClicks++;
            panel2Classes.delete('invisible');
            panel2.ariaHidden = 'false';
          },
        };
        const addPassBtn: any = {
          disabled: true,
          textContent: 'เพิ่มรหัสผ่าน',
          focus() { },
          scrollIntoView() { },
          form: null,
          getAttribute: () => null,
          dispatchEvent(ev: any) {
            if (ev?.type === 'click') submitDispatchedClicks++;
            return true;
          },
          click() {
            submitNativeClicks++;
            this.disabled = true;
          },
        };

        // Simulasi prefix 'BadPrefix' ditolak Roblox di mutasi 1 & 2, baru diterima setelah mutasi ke-3 mengganti seluruh akar kata
        userInput.addEventListener('input', () => {
          if (/^BadPrefix/i.test(userInput.value)) {
            userInput.setAttribute('aria-invalid', 'true');
            panel1.textContent = 'Username not appropriate for Roblox.';
            contBtn.disabled = true;
          } else if (userInput.value.length >= 6) {
            userInput.setAttribute('aria-invalid', 'false');
            panel1.textContent = 'OK';
            contBtn.disabled = false;
          }
        });
        passInput.addEventListener('input', () => {
          if (!panel2.classList.contains('invisible') && passInput.value.length >= 8) {
            addPassBtn.disabled = false;
          }
        });

        const mockDoc: any = {
          cookie: '_px3=valid_px3_tok',
          body: { textContent: '' },
          querySelectorAll(sel: string) {
            if (sel === 'select') return [monthSel, daySel, yearSel];
            if (sel === 'button') return [thaiMaleBtn, thaiFemaleBtn, contBtn, addPassBtn];
            return [];
          },
          querySelector(sel: string) {
            if (sel.includes('#signup-username')) return userInput;
            if (sel.includes('signup-v2-add-auth-method-panel')) return panel2;
            if (sel.includes('signup-v2-form-panel')) return panel1;
            if (sel.includes('#signup-v2-password')) return passInput;
            return null;
          },
        };

        (globalThis as any).HTMLInputElement = MockInput;
        (globalThis as any).HTMLSelectElement = MockSelect;
        (globalThis as any).Event = MockEvent;
        (globalThis as any).KeyboardEvent = MockEvent;
        (globalThis as any).document = mockDoc;
        (globalThis as any).window = {
          HTMLInputElement: MockInput,
          HTMLSelectElement: MockSelect,
          getComputedStyle: () => ({ visibility: 'visible', display: 'block' }),
        };

        const mutatedEvents: string[] = [];
        const fn = new Function(`return (${ROBLOX_SIGNUP_AUTOFILL_BROWSER_FN})`)() as (d: any) => Promise<any>;
        const res = await fn({
          birthMonth: 'Jan',
          birthDay: '15',
          birthYear: '2001',
          username: 'BadPrefix1234',
          gender: 'MALE',
          password: 'SafePass!2026',
          pxAlreadyWaited: true,
          onUsernameMutated: (u: string) => mutatedEvents.push(u),
        });

        expect(res.ok).toBe(true);
        expect(res.step1Filled).toBe(true);
        expect(res.continueClicked).toBe(true);
        expect(res.passwordFilled).toBe(true);
        expect(res.submitClicked).toBe(true);
        expect(maleClicked).toBe(1);
        // Harus tepat 1x native click dan 0x synthetic double-click!
        expect(contNativeClicks).toBe(1);
        expect(contDispatchedClicks).toBe(0);
        expect(submitNativeClicks).toBe(1);
        expect(submitDispatchedClicks).toBe(0);
        // Mutasi ke-3 harus meloloskan diri dari prefix BadPrefix
        expect(mutatedEvents.length).toBeGreaterThanOrEqual(3);
        expect(res.finalUsername).toBe(userInput.value);
        expect(res.finalUsername).not.toMatch(/^BadPrefix/i);
        expect(res.finalUsername).toMatch(/^[A-Za-z0-9_]{6,20}$/);

        // Verifikasi endpoint loopback /manual-username-update & Bookmarklet bridge workerId
        const app = createApp();
        (BrowserAssistService as any).activeAutofillTargets.set(4, {
          workerId: 4,
          candidateId: 'cand-mut-4',
          birthMonth: 'Jan',
          birthDay: '15',
          birthYear: '2001',
          username: 'BadPrefix1234',
          gender: 'MALE',
          password: 'SafePass!2026',
        });
        try {
          const blockedExt = await request(app)
            .post('/api/v1/registration/manual-username-update')
            .set('x-forwarded-for', '8.8.8.8')
            .send({ workerId: 4, candidateId: 'cand-mut-4', username: res.finalUsername });
          expect(blockedExt.status).toBe(403);

          const updRes = await request(app)
            .post('/api/v1/registration/manual-username-update')
            .send({ workerId: 4, candidateId: 'cand-mut-4', username: res.finalUsername });
          expect(updRes.status).toBe(200);
          expect(updRes.body.data.updated).toBe(true);
          expect(BrowserAssistService.consumeMutatedWorkerUsername(4, 'cand-mut-4')).toBe(
            res.finalUsername
          );
          expect(BrowserAssistService.consumeMutatedWorkerUsername(4, 'cand-mut-4')).toBeNull();

          const bridgeHtml = renderManualAutofillBridgeHtml({
            targetOrigin: 'https://www.roblox.com',
            activeTargets: [
              {
                workerId: 4,
                candidateId: 'cand-mut-4',
                birthMonth: 'Jan',
                birthDay: '15',
                birthYear: '2001',
                username: res.finalUsername,
                gender: 'MALE',
                password: 'SafePass!2026',
              },
            ],
          });
          expect(bridgeHtml).toContain('workerId: t.workerId');
        } finally {
          (BrowserAssistService as any).activeAutofillTargets.delete(4);
        }
      } finally {
        (globalThis as any).window = origWindow;
        (globalThis as any).document = origDocument;
        (globalThis as any).Event = origEvent;
        (globalThis as any).KeyboardEvent = origKeyboardEvent;
        (globalThis as any).HTMLInputElement = origHtmlInput;
        (globalThis as any).HTMLSelectElement = origHtmlSelect;
      }
    }, 20000);

    it('prevents duplicate .ROBLOSECURITY cookie capture, enforces uniqueness across Vault/DiscordStock/BulkImport, deduplicates exports, and cleans legacy stock duplicates', async () => {
      // 1) Stale .ROBLOSECURITY cookie from previous session (old creationTime) is rejected when minCreationMs is passed
      const tmpProf = fs.mkdtempSync(path.join(os.tmpdir(), 'rage-cookie-dedup-'));
      const tmpBotDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rage-bot-dedup-'));
      const tmpLegacyDbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rage-legacy-dup-'));
      try {
        const cookiesPath = path.join(tmpProf, 'cookies.sqlite');
        const cdb = new DatabaseSync(cookiesPath);
        cdb.exec(
          `CREATE TABLE moz_cookies (id INTEGER PRIMARY KEY, name TEXT, value TEXT, host TEXT, lastAccessed INTEGER, creationTime INTEGER);`
        );
        const oldSessionMs = Date.now() - 120_000;
        const staleCookie = '_|WARNING:-DO-NOT-SHARE-THIS.--stale-cookie-from-prev-run-99999999';
        cdb
          .prepare(
            `INSERT INTO moz_cookies (name, value, host, lastAccessed, creationTime) VALUES (?, ?, ?, ?, ?)`
          )
          .run('.ROBLOSECURITY', staleCookie, '.roblox.com', oldSessionMs * 1000, oldSessionMs * 1000);
        cdb.close();

        const sessionStartMs = Date.now();
        // Without minCreationMs, baseline sees stale cookie
        const baselineRead = await readRoblosecurityIfChangedAsync(tmpProf, null, true);
        expect(baselineRead.cookie).toBe(staleCookie);
        // With minCreationMs, stale cookie is ignored cleanly
        const filteredRead = await readRoblosecurityIfChangedAsync(
          tmpProf,
          null,
          true,
          sessionStartMs
        );
        expect(filteredRead.cookie).toBeNull();

        // Fresh cookie created in current session is accepted
        const freshCookie = '_|WARNING:-DO-NOT-SHARE-THIS.--fresh-cookie-current-run-11111111';
        const cdb2 = new DatabaseSync(cookiesPath);
        cdb2
          .prepare(
            `INSERT INTO moz_cookies (name, value, host, lastAccessed, creationTime) VALUES (?, ?, ?, ?, ?)`
          )
          .run('.ROBLOSECURITY', freshCookie, '.roblox.com', Date.now() * 1000, Date.now() * 1000);
        cdb2.close();

        const freshRead = await readRoblosecurityIfChangedAsync(
          tmpProf,
          null,
          true,
          sessionStartMs
        );
        expect(freshRead.cookie).toBe(freshCookie);

        // 2) RegistrationService blocks duplicate .ROBLOSECURITY cookie across two candidates
        const gen = GeneratorService.generateBatch({
          quantity: 2,
          prefix: 'DedupUser',
          length: 14,
          passwordLength: 14,
        });
        const [cand1, cand2] = gen.candidates;

        const conf1 = RegistrationService.confirmRegistration(cand1.id, {
          robloxUserId: '8800112201',
          robloxUsername: cand1.candidateUsername,
          cookie: freshCookie,
          category: 'STANDARD',
        });
        expect(conf1.account.robloxUsername).toBe(cand1.candidateUsername);

        expect(() =>
          RegistrationService.confirmRegistration(cand2.id, {
            robloxUserId: '8800112202',
            robloxUsername: cand2.candidateUsername,
            cookie: freshCookie,
          })
        ).toThrow(/duplikat diblokir/i);

        // 3) DiscordStockService blocks duplicate cookie/username deposit & deduplicates export/take
        const cand3Gen = GeneratorService.generateBatch({
          quantity: 1,
          prefix: 'DedupThree',
          length: 14,
          passwordLength: 14,
        }).candidates[0];
        const secondCookie = '_|WARNING:-DO-NOT-SHARE-THIS.--fresh-cookie-second-22222222';
        RegistrationService.confirmRegistration(cand3Gen.id, {
          robloxUserId: '8800112203',
          robloxUsername: cand3Gen.candidateUsername,
          cookie: secondCookie,
          category: 'STANDARD',
        });

        const botDbPath = path.join(tmpBotDir, 'store.sqlite');
        const botDb = new DatabaseSync(botDbPath);
        botDb.exec(`
          CREATE TABLE stock_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            product_code TEXT NOT NULL,
            payload TEXT NOT NULL UNIQUE,
            status TEXT NOT NULL DEFAULT 'AVAILABLE',
            reserved_by_order_id TEXT,
            sold_to_user_id TEXT,
            sold_at TEXT,
            created_at TEXT NOT NULL
          );
        `);
        botDb.close();

        const dep1 = await DiscordStockService.depositAccountsToDiscordStock({
          customBotDbPath: botDbPath,
        });
        expect(dep1.movedCount).toBe(2);

        // 4) BulkToolsService rejects importing account whose username OR cookie already lives in discord_account_stock
        const crossImp = await BulkToolsService.bulkImportAccounts({
          target: 'ACCOUNTS_VAULT',
          lines: [
            `${cand1.candidateUsername}:SomePass1!:${freshCookie}`,
            `BrandNewName99:SomePass2!:${secondCookie}`,
            'TotallyUniqueAcc1:UniquePass!1:_|WARNING:-DO-NOT-SHARE-THIS.--unique-cookie-33333333',
          ],
          customBotDbPath: botDbPath,
        });
        expect(crossImp.importedCount).toBe(1);
        expect(crossImp.duplicateCount).toBe(2);

        // 5) CredentialVault.deduplicateFormattedLines strips duplicate usernames & duplicate cookies
        const dedupedLines = CredentialVault.deduplicateFormattedLines([
          `userA:passA:${freshCookie}`,
          `USERA:passA2:${secondCookie}`,
          `userB:passB:${freshCookie}`,
          `userC:passC:${secondCookie}`,
        ]);
        expect(dedupedLines).toEqual([
          `userA:passA:${freshCookie}`,
          `userC:passC:${secondCookie}`,
        ]);

        // 6) DatabaseManager startup automatically cleans legacy duplicate rows in discord_account_stock & enforces partial UNIQUE index
        const legacyDbFile = path.join(tmpLegacyDbDir, 'legacy.db');
        const rawLegacy = new DatabaseSync(legacyDbFile);
        rawLegacy.exec(`
          CREATE TABLE discord_account_stock (
            id TEXT PRIMARY KEY,
            source_account_id TEXT,
            roblox_username TEXT NOT NULL,
            roblox_user_id TEXT,
            credential_id TEXT,
            source_mode TEXT NOT NULL DEFAULT 'AUTO_20M',
            discord_bot_synced INTEGER NOT NULL DEFAULT 0,
            discord_bot_synced_at TEXT,
            deposited_by_id TEXT,
            deposited_at TEXT NOT NULL,
            deleted_at TEXT
          );
          INSERT INTO discord_account_stock VALUES ('d1', NULL, 'SameStockUser', '1', NULL, 'MANUAL', 0, NULL, NULL, '2026-12-01T00:00:00Z', NULL);
          INSERT INTO discord_account_stock VALUES ('d2', NULL, 'samestockuser', '1', NULL, 'MANUAL', 1, '2026-12-01T01:00:00Z', NULL, '2026-12-01T01:00:00Z', NULL);
        `);
        rawLegacy.close();

        const migratedMgr = new DatabaseManager(legacyDbFile);
        try {
          const activeRows = migratedMgr.raw
            .prepare('SELECT id FROM discord_account_stock WHERE deleted_at IS NULL')
            .all() as Array<{ id: string }>;
          expect(activeRows).toEqual([{ id: 'd2' }]);

          expect(() =>
            migratedMgr.raw
              .prepare(
                `INSERT INTO discord_account_stock VALUES ('d3', NULL, 'SAMESTOCKUSER', '1', NULL, 'MANUAL', 0, NULL, NULL, '2026-12-02T00:00:00Z', NULL)`
              )
              .run()
          ).toThrow();
        } finally {
          migratedMgr.raw.close();
        }
      } finally {
        fs.rmSync(tmpProf, { recursive: true, force: true });
        fs.rmSync(tmpBotDir, { recursive: true, force: true });
        fs.rmSync(tmpLegacyDbDir, { recursive: true, force: true });
      }
    });

    it('pushes registered accounts from Worker VPS to Central Hub VPS Vault via Bearer API with idempotent deduplication', async () => {
      const app = createApp();
      const agent = request.agent(app);
      const loginRes = await agent
        .post('/api/v1/auth/login')
        .send({ username: 'admin', password: 'Admin@RobloxEngine2026!' });
      expect(loginRes.status).toBe(200);
      const csrfToken = loginRes.body.data.csrfToken;

      const statusRes = await agent.get('/api/v1/vault-hub/status');
      expect(statusRes.status).toBe(200);
      const initialSecret = statusRes.body.data.receiveSecret as string;
      expect(initialSecret).toMatch(/^rvh_[0-9a-f]{48}$/);

      // Unauthorized external push/ping rejected with 401
      const badPing = await request(app)
        .get('/api/v1/vault-hub/receive/ping')
        .set('Authorization', 'Bearer wrong-secret');
      expect(badPing.status).toBe(401);

      const badPush = await request(app)
        .post('/api/v1/vault-hub/receive/push')
        .send({ sourceLabel: 'VPS-2', accounts: [{ robloxUsername: 'TestRemote1' }] });
      expect(badPush.status).toBe(401);

      // Regenerate secret invalidates previous secret
      const regenRes = await agent
        .post('/api/v1/vault-hub/regenerate-secret')
        .set('x-csrf-token', csrfToken)
        .send({});
      expect(regenRes.status).toBe(200);
      const hubSecret = regenRes.body.data.receiveSecret as string;
      expect(hubSecret).not.toBe(initialSecret);

      const oldSecretPing = await request(app)
        .get('/api/v1/vault-hub/receive/ping')
        .set('Authorization', `Bearer ${initialSecret}`);
      expect(oldSecretPing.status).toBe(401);

      // Stand up mock Hub endpoint on local HTTP server forwarding to an isolated Hub DB check
      const receivedBatches: Array<{ sourceLabel: string; accounts: any[] }> = [];
      const hubMockServer = http.createServer((req, res) => {
        const chunks: Buffer[] = [];
        req.on('data', (c) => chunks.push(c));
        req.on('end', () => {
          if (req.headers.authorization !== `Bearer ${hubSecret}`) {
            res.writeHead(401, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: false, error: { message: 'Unauthorized' } }));
            return;
          }
          if (req.method === 'GET' && req.url === '/api/v1/vault-hub/receive/ping') {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(
              JSON.stringify({
                success: true,
                data: { ok: true, vpsLabel: 'VPS-HUB-1', activeVaultCount: 42 },
              })
            );
            return;
          }
          if (req.method === 'POST' && req.url === '/api/v1/vault-hub/receive/push') {
            const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
            receivedBatches.push(parsed);
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(
              JSON.stringify({
                success: true,
                data: {
                  addedCount: parsed.accounts.length,
                  duplicateCount: 0,
                  invalidCount: 0,
                  activeVaultCount: 42 + parsed.accounts.length,
                },
              })
            );
            return;
          }
          res.writeHead(404);
          res.end();
        });
      });
      await new Promise<void>((resolve) => hubMockServer.listen(0, '127.0.0.1', resolve));
      const hubPort = (hubMockServer.address() as net.AddressInfo).port;
      const hubUrl = `http://127.0.0.1:${hubPort}`;

      try {
        // Seed 2 registered accounts on Worker VPS
        const gen = GeneratorService.generateBatch({
          quantity: 2,
          prefix: 'VpsTwoAcc',
          length: 14,
          passwordLength: 14,
        });
        RegistrationService.confirmRegistration(gen.candidates[0].id, {
          robloxUserId: '991122001',
          robloxUsername: gen.candidates[0].candidateUsername,
          cookie: '_|WARNING:-DO-NOT-SHARE-THIS.--vps2-cookie-alpha-11111111',
        });
        RegistrationService.confirmRegistration(gen.candidates[1].id, {
          robloxUserId: '991122002',
          robloxUsername: gen.candidates[1].candidateUsername,
          cookie: '_|WARNING:-DO-NOT-SHARE-THIS.--vps2-cookie-beta-22222222',
        });

        // Test connection to Hub
        const pingTest = await agent
          .post('/api/v1/vault-hub/test')
          .set('x-csrf-token', csrfToken)
          .send({ hubUrl, hubSecret });
        expect(pingTest.status).toBe(200);
        expect(pingTest.body.data.ok).toBe(true);
        expect(pingTest.body.data.hubVpsLabel).toBe('VPS-HUB-1');
        expect(pingTest.body.data.hubVaultTotal).toBe(42);

        // Save config (enabled=true, deleteLocalAfterPush=true) -> auto-pushes pending accounts
        const cfgRes = await agent
          .post('/api/v1/vault-hub/config')
          .set('x-csrf-token', csrfToken)
          .send({
            enabled: true,
            hubUrl,
            hubSecret,
            vpsLabel: 'VPS-2',
            deleteLocalAfterPush: true,
          });
        expect(cfgRes.status).toBe(200);

        const pushRes = await agent
          .post('/api/v1/vault-hub/push-now')
          .set('x-csrf-token', csrfToken)
          .send({});
        expect(pushRes.status).toBe(200);
        expect(pushRes.body.data.error).toBeNull();
        expect(receivedBatches.length).toBe(1);
        expect(receivedBatches[0].sourceLabel).toBe('VPS-2');
        expect(receivedBatches[0].accounts).toHaveLength(2);
        expect(receivedBatches[0].accounts[0].cookie).toContain('--vps2-cookie-alpha');

        // Local Worker Vault is drained cleanly after verified Hub receipt
        expect(AccountService.listAccounts({ page: 1, limit: 10 }).total).toBe(0);

        // Now verify real Hub receiver endpoint ingests & deduplicates cleanly
        const recvRes1 = await request(app)
          .post('/api/v1/vault-hub/receive/push')
          .set('Authorization', `Bearer ${hubSecret}`)
          .send({
            sourceLabel: 'VPS-2',
            accounts: [
              {
                robloxUsername: 'HubRecvOne1',
                robloxUserId: '777000111',
                password: 'HubPassword!1',
                cookie: '_|WARNING:-DO-NOT-SHARE-THIS.--hub-recv-cookie-11111111',
                category: 'VIP',
              },
              {
                robloxUsername: 'HubRecvTwo2',
                robloxUserId: '777000222',
                password: 'HubPassword!2',
                cookie: '_|WARNING:-DO-NOT-SHARE-THIS.--hub-recv-cookie-22222222',
              },
            ],
          });
        expect(recvRes1.status).toBe(200);
        expect(recvRes1.body.data.addedCount).toBe(2);
        expect(recvRes1.body.data.duplicateCount).toBe(0);

        // Re-sending same accounts or different username with duplicate cookie is safely deduplicated
        const recvRes2 = await request(app)
          .post('/api/v1/vault-hub/receive/push')
          .set('Authorization', `Bearer ${hubSecret}`)
          .send({
            sourceLabel: 'VPS-2',
            accounts: [
              {
                robloxUsername: 'HubRecvOne1',
                password: 'HubPassword!1',
                cookie: '_|WARNING:-DO-NOT-SHARE-THIS.--hub-recv-cookie-11111111',
              },
              {
                robloxUsername: 'DiffUserDupCookie',
                password: 'HubPassword!3',
                cookie: '_|WARNING:-DO-NOT-SHARE-THIS.--hub-recv-cookie-22222222',
              },
            ],
          });
        expect(recvRes2.status).toBe(200);
        expect(recvRes2.body.data.addedCount).toBe(0);
        expect(recvRes2.body.data.duplicateCount).toBe(2);

        const exportedHub = AccountService.exportFormattedCredentials();
        expect(exportedHub.count).toBe(2);
        expect(exportedHub.text).toContain(
          'HubRecvOne1:HubPassword!1:_|WARNING:-DO-NOT-SHARE-THIS.--hub-recv-cookie-11111111'
        );
        expect(exportedHub.text).toContain(
          'HubRecvTwo2:HubPassword!2:_|WARNING:-DO-NOT-SHARE-THIS.--hub-recv-cookie-22222222'
        );
      } finally {
        VaultHubSyncService.stopScheduler();
        hubMockServer.close();
      }
    });

    it('supports reverse long-poll remote worker control across VPS nodes with instant wakeup and proxy/batch actions', async () => {
      const app = createApp();
      const agent = request.agent(app);
      const loginRes = await agent
        .post('/api/v1/auth/login')
        .send({ username: 'admin', password: 'Admin@RobloxEngine2026!' });
      expect(loginRes.status).toBe(200);
      const csrfToken = loginRes.body.data.csrfToken as string;

      const statusRes = await agent.get('/api/v1/vault-hub/status');
      expect(statusRes.status).toBe(200);
      const hubSecret = statusRes.body.data.receiveSecret as string;
      const localNodeId = statusRes.body.data.nodeId as string;
      expect(localNodeId).toMatch(/^vps_/);

      // 1) Unauthorized worker-poll is rejected
      const badPoll = await request(app)
        .post('/api/v1/vault-hub/receive/worker-poll')
        .set('Authorization', 'Bearer invalid-key')
        .send({ nodeId: localNodeId });
      expect(badPoll.status).toBe(401);

      const hubServer = http.createServer(app);
      await new Promise<void>((resolve) => hubServer.listen(0, '127.0.0.1', resolve));
      const port = (hubServer.address() as any).port as number;
      const hubUrl = `http://127.0.0.1:${port}`;

      try {
        // Configure worker agent config pointing to Hub HTTP endpoint
        const cfgRes = await agent
          .post('/api/v1/vault-hub/config')
          .set('x-csrf-token', csrfToken)
          .send({
            enabled: true,
            allowRemoteControl: true,
            hubUrl,
            hubSecret,
            vpsLabel: 'VPS-2',
            deleteLocalAfterPush: false,
          });
        expect(cfgRes.status).toBe(200);
        expect(cfgRes.body.data.allowRemoteControl).toBe(true);

        // 2) Initial poll registers VPS-2 on the Hub node directory
        const initPoll = await request(app)
          .post('/api/v1/vault-hub/receive/worker-poll')
          .set('Authorization', `Bearer ${hubSecret}`)
          .send({
            nodeId: localNodeId,
            vpsLabel: 'VPS-2',
            allowRemoteControl: true,
            hostname: 'vps-2-host',
            platform: 'win32',
            holdMs: 0,
          });
        expect(initPoll.status).toBe(200);
        expect(initPoll.body.data.commands).toEqual([]);

        const nodesRes = await agent.get(
          `/api/v1/vault-hub/nodes?watchNodeId=${encodeURIComponent(localNodeId)}`
        );
        expect(nodesRes.status).toBe(200);
        expect(nodesRes.body.data.nodes).toHaveLength(1);
        expect(nodesRes.body.data.nodes[0]).toMatchObject({
          nodeId: localNodeId,
          vpsLabel: 'VPS-2',
          online: true,
          watched: true,
          allowRemoteControl: true,
        });

        // 3) Instant long-poll wakeup & SAVE_PROXY execution over real HTTP
        const t0 = Date.now();
        const pollPromise = VaultHubSyncService.runSingleWorkerPollCycle(null);
        await new Promise((r) => setTimeout(r, 40));

        const cmdPromise = agent
          .post(`/api/v1/vault-hub/nodes/${encodeURIComponent(localNodeId)}/command`)
          .set('x-csrf-token', csrfToken)
          .send({
            action: 'SAVE_PROXY',
            payload: {
              useProxy: true,
              proxyText: 'http://proxyu:proxyp@45.55.66.77:8080',
            },
          })
          .then((r) => r);

        const cycle1 = await pollPromise;
        expect(cycle1.hadCommands).toBe(true);
        expect(cycle1.nextPendingResult?.ok).toBe(true);

        const cycle2 = await VaultHubSyncService.runSingleWorkerPollCycle(cycle1.nextPendingResult);
        expect(cycle2.hadCommands).toBe(false);

        const cmdRes = await cmdPromise;
        const elapsedMs = Date.now() - t0;
        expect(elapsedMs).toBeLessThan(2500);
        expect(cmdRes.status).toBe(200);
        expect(cmdRes.body.data.ok).toBe(true);
        expect(cmdRes.body.data.node?.proxyConfig).toEqual({
          configured: true,
          useProxy: true,
          proxyText: 'http://proxyu:proxyp@45.55.66.77:8080',
        });
        expect(BrowserAssistService.getProxyConfig()).toEqual({
          configured: true,
          useProxy: true,
          proxyText: 'http://proxyu:proxyp@45.55.66.77:8080',
        });

        // 4) RESET_PROFILES & BATCH_PAUSE remote execution round-trip
        const pollPromise2 = VaultHubSyncService.runSingleWorkerPollCycle(null);
        await new Promise((r) => setTimeout(r, 40));
        const pausePromise = agent
          .post(`/api/v1/vault-hub/nodes/${encodeURIComponent(localNodeId)}/command`)
          .set('x-csrf-token', csrfToken)
          .send({ action: 'BATCH_PAUSE', payload: {} })
          .then((r) => r);

        const pauseCycle = await pollPromise2;
        expect(pauseCycle.hadCommands).toBe(true);
        await VaultHubSyncService.runSingleWorkerPollCycle(pauseCycle.nextPendingResult);

        const pauseRes = await pausePromise;
        expect(pauseRes.status).toBe(200);
        expect(pauseRes.body.data.ok).toBe(true);
        expect(pauseRes.body.data.data).toMatchObject({ running: false, paused: false });

        // 5) Disabling allowRemoteControl blocks command execution both at local executor & Hub dispatch
        await VaultHubSyncService.updateConfig({
          allowRemoteControl: false,
          performedById: null,
        });
        const rejectedLocal = await VaultHubSyncService.executeLocalRemoteCommand({
          commandId: 'cmd-blocked',
          action: 'BATCH_STOP',
          payload: {},
          createdAt: Date.now(),
        });
        expect(rejectedLocal.ok).toBe(false);

        await request(app)
          .post('/api/v1/vault-hub/receive/worker-poll')
          .set('Authorization', `Bearer ${hubSecret}`)
          .send({
            nodeId: localNodeId,
            vpsLabel: 'VPS-2',
            allowRemoteControl: false,
            holdMs: 0,
          });
        const blockedCmdRes = await agent
          .post(`/api/v1/vault-hub/nodes/${encodeURIComponent(localNodeId)}/command`)
          .set('x-csrf-token', csrfToken)
          .send({ action: 'BATCH_STOP', payload: {} });
        expect(blockedCmdRes.status).toBe(500);

        // 6) Deleting remote node cleans it from directory
        const delRes = await agent
          .delete(`/api/v1/vault-hub/nodes/${encodeURIComponent(localNodeId)}`)
          .set('x-csrf-token', csrfToken);
        expect(delRes.status).toBe(200);
        expect(delRes.body.data.removed).toBe(true);

        const afterDel = await agent.get('/api/v1/vault-hub/nodes');
        expect(afterDel.body.data.nodes).toHaveLength(0);
      } finally {
        VaultHubSyncService.stopScheduler();
        VaultHubSyncService.removeRemoteNode(localNodeId);
        VaultHubSyncService.updateConfig({
          enabled: false,
          allowRemoteControl: true,
          hubUrl: '',
          clearHubSecret: true,
          performedById: null,
        });
        await new Promise<void>((resolve) => hubServer.close(() => resolve()));
      }
    });

    it('thoroughly eliminates Roblox, PerimeterX, Arkose cache2, storage.sqlite, sessionstore, HSTS, and isolated FIREFOX worker traces while preserving safe CDN assets and extensions', async () => {
      const tmpProf = fs.mkdtempSync(path.join(os.tmpdir(), 'rage-ff-forensic-clean-'));
      const buildCache2Entry = (body: string, key: string, headers = ''): Buffer => {
        const bodyBuf = Buffer.from(body, 'latin1');
        const metaStart = bodyBuf.length;
        const metaBuf = Buffer.from(`\x00\x00\x00\x00${key}\x00${headers}\x00`, 'latin1');
        const trailer = Buffer.alloc(4);
        trailer.writeUInt32BE(metaStart, 0);
        return Buffer.concat([bodyBuf, metaBuf, trailer]);
      };

      try {
        // 1) Seed cookies.sqlite + cookies.sqlite.bak
        const cdb = new DatabaseSync(path.join(tmpProf, 'cookies.sqlite'));
        cdb.exec(
          `CREATE TABLE moz_cookies (id INTEGER PRIMARY KEY, originAttributes TEXT, name TEXT, value TEXT, host TEXT);`
        );
        const insC = cdb.prepare(
          `INSERT INTO moz_cookies (originAttributes, name, value, host) VALUES (?, ?, ?, ?)`
        );
        insC.run('', '.ROBLOSECURITY', 'secret-val', '.roblox.com');
        insC.run('', '_px3', 'px-token', '.roblox.com');
        insC.run('', 'pxcts', 'px-cts', '.example-unrelated.com');
        insC.run('', 'pxsid', 'px-sid', '.humansecurity.com');
        insC.run('', 'GuestData', 'uid=123', '.roblox.com');
        insC.run('', 'fc_tok', 'ark-tok', '.arkoselabs.cn');
        insC.run('', 'SID', 'google-keep', '.google.com');
        insC.run('', 'rage_worker_id', '3', '127.0.0.1');
        cdb.close();
        fs.writeFileSync(path.join(tmpProf, 'cookies.sqlite.bak'), 'old-GuestData-backup', 'utf8');

        // 2) Seed storage.sqlite (QuotaManager), storage/{default,permanent,temporary}, ls-archive.sqlite
        const sdb = new DatabaseSync(path.join(tmpProf, 'storage.sqlite'));
        sdb.exec(
          `CREATE TABLE origin (repository_id INTEGER, suffix TEXT, group_ TEXT, origin TEXT, usage INTEGER);`
        );
        sdb.prepare(`INSERT INTO origin VALUES (2, '', 'roblox.com', 'https://www.roblox.com', 54626599)`).run();
        sdb
          .prepare(`INSERT INTO origin VALUES (2, '', 'arkoselabs.com', 'https://roblox-api.arkoselabs.com', 12000)`)
          .run();
        sdb.prepare(`INSERT INTO origin VALUES (2, '', 'px-cloud.net', 'https://ic.px-cloud.net', 4096)`).run();
        sdb.prepare(`INSERT INTO origin VALUES (2, '', 'google.com', 'https://www.google.com', 8192)`).run();
        sdb.close();

        fs.mkdirSync(path.join(tmpProf, 'storage', 'default', 'https+++www.roblox.com'), { recursive: true });
        fs.mkdirSync(path.join(tmpProf, 'storage', 'default', 'moz-extension+++keep-me'), { recursive: true });
        fs.mkdirSync(path.join(tmpProf, 'storage', 'permanent', 'https+++ic.px-cloud.net'), { recursive: true });
        fs.mkdirSync(path.join(tmpProf, 'storage', 'permanent', 'chrome'), { recursive: true });
        fs.mkdirSync(path.join(tmpProf, 'storage', 'temporary', 'https+++roblox-api.arkoselabs.com'), {
          recursive: true,
        });

        const lsdb = new DatabaseSync(path.join(tmpProf, 'storage', 'ls-archive.sqlite'));
        lsdb.exec(`CREATE TABLE webappsstore2 (originKey TEXT, key TEXT, value TEXT);`);
        lsdb.prepare(`INSERT INTO webappsstore2 VALUES ('moc.xolbor.www.:https:443', 'pxsid', 'abc')`).run();
        lsdb.prepare(`INSERT INTO webappsstore2 VALUES ('moc.elgoog.www.:https:443', 'pref', 'keep')`).run();
        lsdb.close();

        // 3) Seed sessionstore.jsonlz4 (with PX sessionStorage), SiteSecurityServiceState.bin, AlternateServices.bin, thumbnails/
        fs.writeFileSync(
          path.join(tmpProf, 'sessionstore.jsonlz4'),
          '{"url":"https://www.roblox.com/CreateAccount","PXbf8PROpW_px_c_p_1":"0","pxsid":"abc-123"}',
          'utf8'
        );
        fs.writeFileSync(
          path.join(tmpProf, 'SiteSecurityServiceState.bin'),
          'www.roblox.com^partitionKey=%28https%2Croblox.com%29',
          'utf8'
        );
        fs.writeFileSync(path.join(tmpProf, 'AlternateServices.bin'), 'apis.roblox.com', 'utf8');
        fs.mkdirSync(path.join(tmpProf, 'thumbnails'), { recursive: true });
        fs.writeFileSync(path.join(tmpProf, 'thumbnails', 'thumb.png'), 'png');

        // 4) Seed realistic binary Firefox cache2 entries
        const entriesDir = path.join(tmpProf, 'cache2', 'entries');
        fs.mkdirSync(entriesDir, { recursive: true });
        fs.writeFileSync(path.join(tmpProf, 'cache2', 'index'), 'idx');
        const cacheFixtures: Array<{ name: string; keep: boolean; buf: Buffer }> = [
          {
            name: 'px_sync',
            keep: false,
            buf: buildCache2Entry(
              '<html>px sync</html>',
              'O^partitionKey=%28https%2Croblox.com%29,:https://ic.px-cloud.net/bd/sync.html?v=1795908000000',
              'etag: "abc123"'
            ),
          },
          {
            name: 'px_captcha',
            keep: false,
            buf: buildCache2Entry(
              '/* px */',
              'O^partitionKey=%28https%2Croblox.com%29,:https://captcha.px-cdn.net/PXbf8PROpW/captcha.js?a=c'
            ),
          },
          {
            name: 'arkose_api',
            keep: false,
            buf: buildCache2Entry(
              '{"token":"1"}',
              'O^partitionKey=%28https%2Croblox.com%29,:https://roblox-api.arkoselabs.com/fc/gt2/public_key/123'
            ),
          },
          {
            name: 'rbx_api',
            keep: false,
            buf: buildCache2Entry(
              '{"challenge":"1"}',
              'O^partitionKey=%28https%2Croblox.com%29,:https://apis.roblox.com/rotating-client-service/v1/register'
            ),
          },
          {
            name: 'rbx_ecsv2',
            keep: false,
            buf: buildCache2Entry(
              'ok',
              'O^partitionKey=%28https%2Croblox.com%29,:https://ecsv2.roblox.com/pe'
            ),
          },
          {
            name: 'rbx_cdn_with_cookie',
            keep: false,
            buf: buildCache2Entry(
              'var x=1;',
              'O^partitionKey=%28https%2Croblox.com%29,:https://js.rbxcdn.com/suspicious.js',
              'set-cookie: _px=1'
            ),
          },
          {
            name: 'rbx_cdn_js_safe',
            keep: true,
            buf: buildCache2Entry(
              'console.log("static bundle");'.repeat(200),
              'O^partitionKey=%28https%2Croblox.com%29,:https://js.rbxcdn.com/static-bundle-v1.js',
              'content-type: application/javascript'
            ),
          },
          {
            name: 'rbx_foundation_font_safe',
            keep: true,
            buf: buildCache2Entry(
              'woff2data'.repeat(50),
              'O^partitionKey=%28https%2Croblox.com%29,:https://cdn.foundation.roblox.com/builder.woff2',
              'content-type: font/woff2'
            ),
          },
          {
            name: 'mozilla_safe',
            keep: true,
            buf: buildCache2Entry(
              'sig',
              ':https://content-signature-2.cdn.mozilla.net/chains/remote-settings.pem'
            ),
          },
        ];
        for (const f of cacheFixtures) {
          fs.writeFileSync(path.join(entriesDir, f.name), f.buf);
        }

        // Run full async worker cleaner
        await cleanFirefoxWorkerRobloxTracesAsync(tmpProf);

        // Assert cookies cleaned & non-Roblox + loopback preserved
        const cdbCheck = new DatabaseSync(path.join(tmpProf, 'cookies.sqlite'), { readOnly: true });
        const remCookies = cdbCheck.prepare('SELECT host, name FROM moz_cookies').all() as Array<{
          host: string;
          name: string;
        }>;
        cdbCheck.close();
        expect(remCookies.map((r) => `${r.host}:${r.name}`).sort()).toEqual([
          '.google.com:SID',
          '127.0.0.1:rage_worker_id',
        ]);
        expect(fs.existsSync(path.join(tmpProf, 'cookies.sqlite.bak'))).toBe(false);

        // Assert storage.sqlite + ls-archive + storage/{default,permanent,temporary} cleaned
        const sdbCheck = new DatabaseSync(path.join(tmpProf, 'storage.sqlite'), { readOnly: true });
        const remOrigins = sdbCheck.prepare('SELECT origin FROM origin').all() as Array<{ origin: string }>;
        sdbCheck.close();
        expect(remOrigins.map((r) => r.origin)).toEqual(['https://www.google.com']);

        expect(fs.existsSync(path.join(tmpProf, 'storage', 'default', 'https+++www.roblox.com'))).toBe(false);
        expect(fs.existsSync(path.join(tmpProf, 'storage', 'default', 'moz-extension+++keep-me'))).toBe(true);
        expect(fs.existsSync(path.join(tmpProf, 'storage', 'permanent', 'https+++ic.px-cloud.net'))).toBe(false);
        expect(fs.existsSync(path.join(tmpProf, 'storage', 'permanent', 'chrome'))).toBe(true);
        expect(
          fs.existsSync(path.join(tmpProf, 'storage', 'temporary', 'https+++roblox-api.arkoselabs.com'))
        ).toBe(false);

        const lsCheck = new DatabaseSync(path.join(tmpProf, 'storage', 'ls-archive.sqlite'), {
          readOnly: true,
        });
        const remLs = lsCheck.prepare('SELECT originKey FROM webappsstore2').all() as Array<{
          originKey: string;
        }>;
        lsCheck.close();
        expect(remLs.map((r) => r.originKey)).toEqual(['moc.elgoog.www.:https:443']);

        // Assert sessionstore, HSTS, Alt-Svc, thumbnails removed
        expect(fs.existsSync(path.join(tmpProf, 'sessionstore.jsonlz4'))).toBe(false);
        expect(fs.existsSync(path.join(tmpProf, 'SiteSecurityServiceState.bin'))).toBe(false);
        expect(fs.existsSync(path.join(tmpProf, 'AlternateServices.bin'))).toBe(false);
        expect(fs.existsSync(path.join(tmpProf, 'thumbnails'))).toBe(false);

        // Assert selective cache2 sanitization
        expect(fs.existsSync(path.join(tmpProf, 'cache2', 'index'))).toBe(false);
        for (const f of cacheFixtures) {
          expect(fs.existsSync(path.join(entriesDir, f.name))).toBe(f.keep);
        }

        // 5) Verify isolated FIREFOX prepareWorkerProfileDir with preserveCache=true wipes Firefox storage/session/anti-bot cache
        const ffIsoDir = BrowserAssistService.prepareWorkerProfileDir('FIREFOX', 98, true, false);
        try {
          fs.mkdirSync(path.join(ffIsoDir, 'storage', 'default', 'https+++www.roblox.com'), {
            recursive: true,
          });
          fs.mkdirSync(path.join(ffIsoDir, 'storage', 'default', 'moz-extension+++ext1'), {
            recursive: true,
          });
          fs.mkdirSync(path.join(ffIsoDir, 'storage', 'temporary', 'https+++roblox-api.arkoselabs.com'), {
            recursive: true,
          });
          fs.writeFileSync(path.join(ffIsoDir, 'sessionstore.jsonlz4'), 'pxsid-leak');
          fs.writeFileSync(path.join(ffIsoDir, 'SiteSecurityServiceState.bin'), 'www.roblox.com');
          fs.mkdirSync(path.join(ffIsoDir, 'cache2', 'entries'), { recursive: true });
          fs.writeFileSync(
            path.join(ffIsoDir, 'cache2', 'entries', 'px_bad'),
            buildCache2Entry('px', 'O^partitionKey=%28https%2Croblox.com%29,:https://ic.px-cloud.net/bd/sync.html')
          );
          fs.writeFileSync(
            path.join(ffIsoDir, 'cache2', 'entries', 'cdn_ok'),
            buildCache2Entry(
              'js',
              'O^partitionKey=%28https%2Croblox.com%29,:https://js.rbxcdn.com/app.js'
            )
          );

          BrowserAssistService.prepareWorkerProfileDir('FIREFOX', 98, true, true);
          expect(fs.existsSync(path.join(ffIsoDir, 'storage', 'default', 'https+++www.roblox.com'))).toBe(false);
          expect(
            fs.existsSync(path.join(ffIsoDir, 'storage', 'temporary', 'https+++roblox-api.arkoselabs.com'))
          ).toBe(false);
          expect(fs.existsSync(path.join(ffIsoDir, 'storage', 'default', 'moz-extension+++ext1'))).toBe(true);
          expect(fs.existsSync(path.join(ffIsoDir, 'sessionstore.jsonlz4'))).toBe(false);
          expect(fs.existsSync(path.join(ffIsoDir, 'SiteSecurityServiceState.bin'))).toBe(false);
          expect(fs.existsSync(path.join(ffIsoDir, 'cache2', 'entries', 'px_bad'))).toBe(false);
          expect(fs.existsSync(path.join(ffIsoDir, 'cache2', 'entries', 'cdn_ok'))).toBe(true);
        } finally {
          fs.rmSync(ffIsoDir, { recursive: true, force: true });
        }
      } finally {
        fs.rmSync(tmpProf, { recursive: true, force: true });
      }
    });

    it('parses HProxy residential premium.hproxy.com:9000 lines and automatically upgrades to sticky port 10000 with unique -session- tokens preserving -type-residential-country-*', () => {
      const parsed = BrowserAssistService.parseProxyString(
        'premium.hproxy.com:9000:hproxy_demo123-type-residential-country-br:11111111-2222-3333-4444-555555555555'
      );
      expect(parsed).not.toBeNull();
      expect(parsed!.server).toBe('http://premium.hproxy.com:9000');
      expect(parsed!.username).toBe('hproxy_demo123-type-residential-country-br');
      expect(parsed!.password).toBe('11111111-2222-3333-4444-555555555555');

      expect(resolveHProxyStickyPort('premium.hproxy.com', 9000)).toBe(10000);
      expect(resolveHProxyStickyPort('premium.hproxy.com', 10000)).toBe(10000);
      expect(resolveHProxyStickyPort('example.com', 9000)).toBe(9000);

      const alloc1 = BrowserAssistService.allocateUniqueStickyProxy(parsed!, 1, 1);
      const alloc2 = BrowserAssistService.allocateUniqueStickyProxy(parsed!, 2, 1);

      expect(alloc1.isDynamicSession).toBe(true);
      expect(alloc2.isDynamicSession).toBe(true);
      expect(alloc1.proxy.server).toBe('http://premium.hproxy.com:10000');
      expect(alloc2.proxy.server).toBe('http://premium.hproxy.com:10000');
      expect(alloc1.proxy.username).toMatch(
        /^hproxy_demo123-type-residential-country-br-session-[a-z0-9]+$/i
      );
      expect(alloc2.proxy.username).toMatch(
        /^hproxy_demo123-type-residential-country-br-session-[a-z0-9]+$/i
      );
      expect(alloc1.proxy.username).not.toBe(alloc2.proxy.username);
      expect(alloc1.proxy.password).toBe('11111111-2222-3333-4444-555555555555');

      // Also verify an already-embedded -session- line on port 9000 gets upgraded to port 10000
      const parsedWithSess = BrowserAssistService.parseProxyString(
        'premium.hproxy.com:9000:hproxy_demo123-type-residential-country-br-session-old123:11111111-2222-3333-4444-555555555555'
      );
      const alloc3 = BrowserAssistService.allocateUniqueStickyProxy(parsedWithSess!, 3, 2);
      expect(alloc3.isDynamicSession).toBe(true);
      expect(alloc3.proxy.server).toBe('http://premium.hproxy.com:10000');
      expect(alloc3.proxy.username).toMatch(
        /^hproxy_demo123-type-residential-country-br-session-[a-z0-9]+$/i
      );
      expect(alloc3.proxy.username).not.toContain('old123');

      // Verify Firefox password generator & Relay email mask popups are disabled in user.js prefs
      const uiPrefs = buildFirefoxDisableWebAuthnPrefs().join('\n');
      expect(uiPrefs).toContain('user_pref("signon.rememberSignons", false);');
      expect(uiPrefs).toContain('user_pref("signon.generation.enabled", false);');
      expect(uiPrefs).toContain('user_pref("signon.firefoxRelay.feature", "disabled");');
    });

    it('supports CAMOUFOX_MANUAL status detection, pref serialization, isolated worker profile sync (compatibility.ini stripped), and API validation with GeoIP/Headless options', async () => {
      // 1) Pref serializer
      expect(serializeFirefoxPrefLine('geo.enabled', true)).toBe('user_pref("geo.enabled", true);');
      expect(serializeFirefoxPrefLine('dom.maxHardwareConcurrency', 8)).toBe(
        'user_pref("dom.maxHardwareConcurrency", 8);'
      );
      expect(serializeFirefoxPrefLine('intl.accept_languages', 'en-US, en')).toBe(
        'user_pref("intl.accept_languages", "en-US, en");'
      );
      expect(serializeFirefoxPrefLine('bad.num', Number.NaN)).toBeNull();
      expect(serializeFirefoxPrefLine('bad.obj', { a: 1 })).toBeNull();

      // 1a) Deteksi binary camoucat.exe (v159+) dengan fallback camoufox.exe (v158)
      const tmpCamoucatBinDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rage-camoucat-bin-'));
      try {
        const legacyBin = path.join(
          tmpCamoucatBinDir,
          process.platform === 'win32' ? 'camoufox.exe' : 'camoufox-bin'
        );
        fs.writeFileSync(legacyBin, 'legacy-bin');
        expect(CamoufoxService.detectExecutable(tmpCamoucatBinDir).executablePath).toBe(legacyBin);

        const newBin = path.join(
          tmpCamoucatBinDir,
          process.platform === 'win32' ? 'camoucat.exe' : 'camoucat-bin'
        );
        fs.writeFileSync(newBin, 'camoucat-bin');
        expect(CamoufoxService.detectExecutable(tmpCamoucatBinDir).executablePath).toBe(newBin);
      } finally {
        fs.rmSync(tmpCamoucatBinDir, { recursive: true, force: true });
      }

      // 1b) Fresh per-account proxy exit IP lookup (never stale-cached across accounts on the same bridge port)
      let ipCallIdx = 0;
      const mockExitIps = ['203.0.113.10', '198.51.100.42'];
      const mockIpProxy = http.createServer((_req, res) => {
        const ip = mockExitIps[Math.min(ipCallIdx++, mockExitIps.length - 1)];
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end(`${ip}\n`);
      });
      await new Promise<void>((resolve) => mockIpProxy.listen(0, '127.0.0.1', resolve));
      const mockIpProxyPort = (mockIpProxy.address() as net.AddressInfo).port;
      try {
        const ip1 = await resolveProxyExitIp(`http://127.0.0.1:${mockIpProxyPort}`);
        const ip2 = await resolveProxyExitIp(`http://127.0.0.1:${mockIpProxyPort}`);
        expect(ip1).toBe('203.0.113.10');
        expect(ip2).toBe('198.51.100.42');
      } finally {
        await new Promise<void>((resolve) => mockIpProxy.close(() => resolve()));
      }

      // 2) Custom executable detection without triggering network download
      const tmpBinDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rage-camoufox-bin-'));
      const tmpSrcProf = fs.mkdtempSync(path.join(os.tmpdir(), 'rage-camoufox-src-'));
      const workerProfilesRoot = path.resolve(process.cwd(), 'data', 'worker_profiles');
      const expectedWorkerDir = path.join(workerProfilesRoot, 'camoufox_sync_worker_97');
      try {
        const fakeBinName = process.platform === 'win32' ? 'camoufox.exe' : 'camoufox-bin';
        const fakeBinPath = path.join(tmpBinDir, fakeBinName);
        fs.writeFileSync(fakeBinPath, 'stub-binary');

        const det = CamoufoxService.detectExecutable(tmpBinDir);
        expect(det.executablePath).toBe(fakeBinPath);
        expect(det.version).toBe('custom');

        const status = CamoufoxService.getStatus(tmpBinDir);
        expect(status.installed).toBe(true);
        expect(status.installing).toBe(false);
        expect(status.executablePath).toBe(fakeBinPath);

        // 3) Worker profile clone for camoufox_sync_worker_* copies extensions & removes compatibility.ini
        fs.mkdirSync(path.join(tmpSrcProf, 'extensions'), { recursive: true });
        fs.writeFileSync(path.join(tmpSrcProf, 'extensions', 'violentmonkey.xpi'), 'stub-xpi');
        fs.writeFileSync(path.join(tmpSrcProf, 'compatibility.ini'), '[Compatibility]\nLastVersion=135.0\n');
        fs.writeFileSync(path.join(tmpSrcProf, 'prefs.js'), 'user_pref("extensions.activeThemeID", "default");\n');

        // Simulasikan IDB ekstensi Firefox 161 (user_version=432) yang tidak kompatibel dengan Camoufox 158 (max 416)
        const ff161ExtIdbDir = path.join(
          tmpSrcProf,
          'storage',
          'default',
          'moz-extension+++vm-uuid-1^userContextId=4294967295',
          'idb'
        );
        fs.mkdirSync(ff161ExtIdbDir, { recursive: true });
        const ff161DbPath = path.join(ff161ExtIdbDir, '3647222921wleabcEoxlt-eengsairo.sqlite');
        const ff161Db = new DatabaseSync(ff161DbPath);
        ff161Db.exec(
          'PRAGMA user_version = 432; CREATE TABLE object_data (object_store_id INT, key BLOB, data BLOB); INSERT INTO object_data VALUES (1, X\'01\', X\'02\');'
        );
        ff161Db.close();
        expect(readSqliteUserVersionFast(ff161DbPath)).toBe(432);

        // Gunakan isolasi root sementara untuk menguji Master Camoufox Profile tanpa menyentuh data/ nyata
        const tmpRootBase = fs.mkdtempSync(path.join(os.tmpdir(), 'rage-cam-root-'));
        const tmpProfilesRoot = path.join(tmpRootBase, 'worker_profiles');
        fs.mkdirSync(tmpProfilesRoot, { recursive: true });
        try {
          const camMaster1 = createOrSyncMasterCamoufoxProfile({
            sourceProfilePath: tmpSrcProf,
            profilesRootDir: tmpProfilesRoot,
          });
          expect(camMaster1.exists).toBe(true);
          expect(camMaster1.incompatibleSourceDetected).toBe(true);
          expect(camMaster1.extensionStorageReady).toBe(false);
          const camMasterDir = getMasterCamoufoxProfileDir(tmpProfilesRoot);
          expect(fs.existsSync(path.join(camMasterDir, 'extensions', 'violentmonkey.xpi'))).toBe(true);
          // IDB versi 432 TIDAK boleh ikut disalin ke master_camoufox_profile
          expect(
            fs.existsSync(
              path.join(
                camMasterDir,
                'storage',
                'default',
                'moz-extension+++vm-uuid-1^userContextId=4294967295'
              )
            )
          ).toBe(false);

          // Simulasikan setelah operator menjalankan Setup Master Camoufox: Camoufox 158 menulis IDB user_version=416
          const nativeIdbDir = path.join(
            camMasterDir,
            'storage',
            'default',
            'moz-extension+++vm-uuid-1^userContextId=4294967295',
            'idb'
          );
          fs.mkdirSync(nativeIdbDir, { recursive: true });
          const nativeDbPath = path.join(nativeIdbDir, '3647222921wleabcEoxlt-eengsairo.sqlite');
          const nativeDb = new DatabaseSync(nativeDbPath);
          nativeDb.exec(
            `PRAGMA user_version = ${CAMOUFOX_MAX_IDB_USER_VERSION}; CREATE TABLE object_data (object_store_id INT, key BLOB, data BLOB); INSERT INTO object_data VALUES (1, X'AA', X'BB');`
          );
          nativeDb.close();
          expect(readSqliteUserVersionFast(nativeDbPath)).toBe(CAMOUFOX_MAX_IDB_USER_VERSION);

          const readyStatus = getMasterCamoufoxProfileStatus(tmpProfilesRoot);
          expect(readyStatus.extensionStorageReady).toBe(true);
          expect(readyStatus.compatibleExtStorageCount).toBe(1);

          // Sync ulang dari Firefox 161 (432) HARUS tetap mempertahankan storage native Camoufox (416)!
          const afterResync = createOrSyncMasterCamoufoxProfile({
            sourceProfilePath: tmpSrcProf,
            profilesRootDir: tmpProfilesRoot,
          });
          expect(afterResync.extensionStorageReady).toBe(true);
          expect(readSqliteUserVersionFast(nativeDbPath)).toBe(CAMOUFOX_MAX_IDB_USER_VERSION);

          // Worker Camoufox otomatis mewarisi storage native Camoufox (416) dari master_camoufox_profile
          const syncedFromCamMaster = prepareMainFirefoxProfileForWorker({
            workerId: 97,
            profilesRootDir: tmpProfilesRoot,
            customProfilePath: tmpSrcProf,
            forceCopy: true,
            useMasterProfile: true,
            workerFolderPrefix: 'camoufox_sync_worker',
          });
          const workerNativeDb = path.join(
            syncedFromCamMaster.profileDir,
            'storage',
            'default',
            'moz-extension+++vm-uuid-1^userContextId=4294967295',
            'idb',
            '3647222921wleabcEoxlt-eengsairo.sqlite'
          );
          expect(fs.existsSync(workerNativeDb)).toBe(true);
          expect(readSqliteUserVersionFast(workerNativeDb)).toBe(CAMOUFOX_MAX_IDB_USER_VERSION);
          expect(fs.existsSync(path.join(syncedFromCamMaster.profileDir, 'compatibility.ini'))).toBe(false);

          // 3b) Bundled 2 signed XPIs (OMOcaptcha + Violentmonkey) & built-in native RAGE Autofill addon
          const blankCamProf = path.join(tmpRootBase, 'blank_cam_prof');
          fs.mkdirSync(blankCamProf, { recursive: true });
          const injectedCount = injectBundledCamoufoxExtensionsIntoProfile(blankCamProf);
          expect(injectedCount).toBeGreaterThanOrEqual(2);
          expect(
            fs.existsSync(path.join(blankCamProf, 'extensions', 'omocaptcha@gmail.com.xpi'))
          ).toBe(true);
          expect(
            fs.existsSync(
              path.join(blankCamProf, 'extensions', '{aecec67f-0d10-4fa7-b7c7-609a2db280cf}.xpi')
            )
          ).toBe(true);
          const extPrefs = JSON.parse(
            fs.readFileSync(path.join(blankCamProf, 'extension-preferences.json'), 'utf8')
          ) as Record<string, { origins?: string[]; permissions?: string[] }>;
          expect(extPrefs['omocaptcha@gmail.com']?.origins).toContain('<all_urls>');
          expect(setWorkerLoopbackCookieInSqlite(blankCamProf, 4)).toBe(true);

          const nativeAddonDir = ensureCamoufoxRageAutofillAddon('http://127.0.0.1:4000', 7);
          expect(path.basename(nativeAddonDir)).toBe('rage-autofill-w7');
          expect(fs.existsSync(path.join(nativeAddonDir, 'manifest.json'))).toBe(true);
          const nativeBgJs = fs.readFileSync(path.join(nativeAddonDir, 'background.js'), 'utf8');
          expect(nativeBgJs).toContain("credentials: 'include'");
          expect(nativeBgJs).toContain('const PINNED_WORKER_ID = 7;');
          const nativeContentJs = fs.readFileSync(path.join(nativeAddonDir, 'content.js'), 'utf8');
          expect(nativeContentJs).toContain("window.sessionStorage.setItem('rage_worker_id', '7')");
          expect(nativeContentJs).toContain('rageAutofillBooted');
          expect(nativeContentJs).toContain('manual-autofill-json');
          fs.rmSync(nativeAddonDir, { recursive: true, force: true });
        } finally {
          fs.rmSync(tmpRootBase, { recursive: true, force: true });
        }

        const synced = prepareMainFirefoxProfileForWorker({
          workerId: 97,
          profilesRootDir: workerProfilesRoot,
          customProfilePath: tmpSrcProf,
          forceCopy: true,
          useMasterProfile: false,
          workerFolderPrefix: 'camoufox_sync_worker',
        });
        expect(path.resolve(synced.profileDir)).toBe(path.resolve(expectedWorkerDir));
        expect(fs.existsSync(path.join(synced.profileDir, 'extensions', 'violentmonkey.xpi'))).toBe(true);
        expect(fs.existsSync(path.join(synced.profileDir, 'compatibility.ini'))).toBe(false);

        // 4) Authenticated API endpoints expose Camoufox status cleanly
        const app = createApp();
        const agent = request.agent(app);
        const loginRes = await agent
          .post('/api/v1/auth/login')
          .send({ username: 'admin', password: 'Admin@RobloxEngine2026!' });
        expect(loginRes.status).toBe(200);
        const csrfToken = loginRes.body.data.csrfToken as string;

        const camInfoRes = await agent.get('/api/v1/registration/camoufox-info');
        expect(camInfoRes.status).toBe(200);
        expect(typeof camInfoRes.body.data.installed).toBe('boolean');
        expect(typeof camInfoRes.body.data.installDir).toBe('string');
        expect(camInfoRes.body.data.installing).toBe(false);

        const ffInfoRes = await agent.get('/api/v1/registration/firefox-profile-info');
        expect(ffInfoRes.status).toBe(200);
        expect(ffInfoRes.body.data.camoufox).toBeDefined();
        expect(typeof ffInfoRes.body.data.camoufox.installed).toBe('boolean');

        // 5) batchStartSchema accepts CAMOUFOX_MANUAL + camoufoxUseGeoIp + camoufoxHeadless
        //    (when Camoufox binary is not installed locally, fails cleanly with actionable message, NOT 400 validation)
        if (!camInfoRes.body.data.installed) {
          const startRes = await agent
            .post('/api/v1/registration/batch-start')
            .set('X-CSRF-Token', csrfToken)
            .send({
              usernamePrefix: 'camtest',
              usernameLength: 12,
              passwordPrefix: 'Pass',
              passwordLength: 16,
              quantity: 1,
              workerCount: 1,
              browserVariant: 'CAMOUFOX_MANUAL',
              camoufoxUseGeoIp: true,
              camoufoxHeadless: true,
              useProxy: false,
            });
          expect(startRes.status).toBeGreaterThanOrEqual(400);
          expect(JSON.stringify(startRes.body)).toContain('DOWNLOAD CAMOUFOX');
        }
      } finally {
        fs.rmSync(tmpBinDir, { recursive: true, force: true });
        fs.rmSync(tmpSrcProf, { recursive: true, force: true });
        fs.rmSync(expectedWorkerDir, { recursive: true, force: true });
      }
    });

    it('matches localized GeoIP Roblox URLs (/th/CreateAccount, /pt/home) and autofills localized Thai V1 form', async () => {
      // 1) Built-in Camoufox addon manifest & userscript @match must cover localized URLs
      const addonDir = ensureCamoufoxRageAutofillAddon('http://127.0.0.1:4000', 8);
      try {
        const manifest = JSON.parse(
          fs.readFileSync(path.join(addonDir, 'manifest.json'), 'utf8')
        ) as { content_scripts?: Array<{ matches?: string[] }> };
        const matches = manifest.content_scripts?.[0]?.matches ?? [];
        expect(matches).toContain('https://www.roblox.com/CreateAccount*');
        expect(matches).toContain('https://www.roblox.com/*/CreateAccount*');
        expect(matches).toContain('https://www.roblox.com/*/createaccount*');
        expect(matches).toContain('https://web.roblox.com/*/CreateAccount*');
        expect(matches).toContain('https://www.roblox.com/*/home*');
        expect(matches).toContain('https://web.roblox.com/*/home*');
      } finally {
        fs.rmSync(addonDir, { recursive: true, force: true });
      }

      const userscript = buildManualUserscriptSource('http://127.0.0.1:4000');
      expect(userscript).toContain('// @match        https://www.roblox.com/*/CreateAccount*');
      expect(userscript).toContain('// @match        https://www.roblox.com/*/home*');
      expect(userscript).toContain('ลงทะเบียน');
      expect(userscript).toContain('Cadastrar-se');
      expect(() => new Function(`return (${ROBLOX_SIGNUP_AUTOFILL_BROWSER_FN})`)).not.toThrow();
      expect(() => new Function('GM_xmlhttpRequest', userscript)).not.toThrow();

      // 2) Localized Thai V1 DOM (Day | Month | Year order, Thai month labels/values, button "ลงทะเบียน")
      const prevGlobals = {
        document: (globalThis as any).document,
        window: (globalThis as any).window,
        HTMLInputElement: (globalThis as any).HTMLInputElement,
        HTMLSelectElement: (globalThis as any).HTMLSelectElement,
        Event: (globalThis as any).Event,
        KeyboardEvent: (globalThis as any).KeyboardEvent,
      };
      try {
        class MockEvent {
          type: string;
          constructor(type: string) {
            this.type = type;
          }
        }
        class MockSelect {
          options: Array<{ value: string; text: string }>;
          private _val = '';
          private listeners: Record<string, Array<() => void>> = {};
          constructor(options: Array<{ value: string; text: string }>) {
            this.options = options;
          }
          get value() {
            return this._val;
          }
          set value(v: string) {
            if (this.options.some((o) => o.value === v)) {
              this._val = v;
            }
          }
          addEventListener(ev: string, fn: () => void) {
            (this.listeners[ev] ??= []).push(fn);
          }
          dispatchEvent(ev: MockEvent) {
            for (const fn of this.listeners[ev.type] ?? []) fn();
          }
        }
        class MockInput {
          private _val = '';
          private listeners: Record<string, Array<() => void>> = {};
          get value() {
            return this._val;
          }
          set value(v: string) {
            this._val = v;
          }
          focus() { }
          getAttribute() {
            return null;
          }
          addEventListener(ev: string, fn: () => void) {
            (this.listeners[ev] ??= []).push(fn);
          }
          dispatchEvent(ev: MockEvent) {
            for (const fn of this.listeners[ev.type] ?? []) fn();
          }
        }

        const dayOptions = [{ value: '', text: 'วัน' }].concat(
          Array.from({ length: 31 }, (_, i) => {
            const v = String(i + 1).padStart(2, '0');
            return { value: v, text: v };
          })
        );
        const thaiMonths = [
          'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
          'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
        ];
        // Simulasikan dropdown bulan dengan value terlokalisasi (bukan 'Jan'..'Dec')
        const monthOptions = [{ value: '', text: 'เดือน' }].concat(
          thaiMonths.map((label, idx) => ({ value: `m_${idx + 1}`, text: label }))
        );
        const yearOptions = [{ value: '', text: 'ปี' }].concat(
          Array.from({ length: 90 }, (_, i) => {
            const y = String(2020 - i);
            return { value: y, text: y };
          })
        );

        const daySel = new MockSelect(dayOptions);
        const monthSel = new MockSelect(monthOptions);
        const yearSel = new MockSelect(yearOptions);
        const userInput = new MockInput();
        const passInput = new MockInput();
        let maleClicked = 0;
        let submitClicked = 0;

        const femaleBtn = {
          textContent: '',
          disabled: false,
          getAttribute: (a: string) => (a === 'aria-label' ? 'หญิง' : null),
          click: () => { },
        };
        const maleBtn = {
          textContent: '',
          disabled: false,
          getAttribute: (a: string) => (a === 'aria-label' ? 'ชาย' : null),
          click: () => {
            maleClicked++;
          },
        };
        const thaiSubmitBtn = {
          textContent: 'ลงทะเบียน',
          disabled: true,
          getAttribute: () => null,
          focus: () => { },
          click: () => {
            submitClicked++;
            thaiSubmitBtn.disabled = true;
          },
        };
        const refreshSubmitState = () => {
          if (userInput.value.length >= 6 && passInput.value.length >= 8) {
            thaiSubmitBtn.disabled = false;
          }
        };
        userInput.addEventListener('input', refreshSubmitState);
        passInput.addEventListener('input', refreshSubmitState);

        (globalThis as any).HTMLInputElement = MockInput;
        (globalThis as any).HTMLSelectElement = MockSelect;
        (globalThis as any).Event = MockEvent;
        (globalThis as any).KeyboardEvent = MockEvent;
        (globalThis as any).document = {
          cookie: '_px3=valid_px_token',
          body: { innerText: '' },
          // Urutan DOM Thailand: Hari | Bulan | Tahun (berbeda dari EN Bulan | Hari | Tahun)
          querySelectorAll(sel: string) {
            if (sel === 'select') return [daySel, monthSel, yearSel];
            if (sel === 'button') return [femaleBtn, maleBtn, thaiSubmitBtn];
            return [];
          },
          querySelector(sel: string) {
            if (sel.includes('#signup-username')) return userInput;
            if (sel.includes('#signup-password')) return passInput;
            // Sengaja tidak mengembalikan #signup-button agar fallback teks "ลงทะเบียน" teruji langsung
            return null;
          },
        };
        (globalThis as any).window = {
          HTMLInputElement: MockInput,
          HTMLSelectElement: MockSelect,
          getComputedStyle: () => ({ visibility: 'visible', display: 'block' }),
        };

        const fn = new Function(`return (${ROBLOX_SIGNUP_AUTOFILL_BROWSER_FN})`)() as (
          d: any
        ) => Promise<any>;
        const res = await fn({
          birthMonth: 'Dec',
          birthDay: '24',
          birthYear: '2001',
          username: 'ThaiWorkerTwo99',
          gender: 'MALE',
          password: 'ThaiPass#2026!',
          pxAlreadyWaited: true,
        });

        expect(res.ok).toBe(true);
        expect(res.step1Filled).toBe(true);
        expect(res.passwordFilled).toBe(true);
        expect(res.submitClicked).toBe(true);
        expect(daySel.value).toBe('24');
        expect(monthSel.value).toBe('m_12');
        expect(yearSel.value).toBe('2001');
        expect(maleClicked).toBe(1);
        expect(submitClicked).toBe(1);
      } finally {
        (globalThis as any).document = prevGlobals.document;
        (globalThis as any).window = prevGlobals.window;
        (globalThis as any).HTMLInputElement = prevGlobals.HTMLInputElement;
        (globalThis as any).HTMLSelectElement = prevGlobals.HTMLSelectElement;
        (globalThis as any).Event = prevGlobals.Event;
        (globalThis as any).KeyboardEvent = prevGlobals.KeyboardEvent;
      }

      // 3) Localized /<locale>/home visits in places.sqlite must be recognized (without false positives)
      const tmpProf = fs.mkdtempSync(path.join(os.tmpdir(), 'rage-home-locale-'));
      try {
        const nowMs = Date.now();
        const placesDb = new DatabaseSync(path.join(tmpProf, 'places.sqlite'));
        placesDb.exec(`
          CREATE TABLE moz_places (id INTEGER PRIMARY KEY, url TEXT);
          CREATE TABLE moz_historyvisits (id INTEGER PRIMARY KEY, place_id INTEGER, visit_date INTEGER);
        `);
        placesDb
          .prepare('INSERT INTO moz_places (id, url) VALUES (1, ?)')
          .run('https://www.roblox.com/games/12345/home-tycoon');
        placesDb
          .prepare('INSERT INTO moz_historyvisits (id, place_id, visit_date) VALUES (1, 1, ?)')
          .run(nowMs * 1000);
        placesDb.close();

        expect(hasRecentRobloxHomeVisit(tmpProf, nowMs - 1000)).toBe(false);
        expect(await hasRecentRobloxHomeVisitAsync(tmpProf, nowMs - 1000)).toBe(false);

        const placesDb2 = new DatabaseSync(path.join(tmpProf, 'places.sqlite'));
        placesDb2
          .prepare('INSERT INTO moz_places (id, url) VALUES (2, ?)')
          .run('https://www.roblox.com/th/home?nu=true');
        placesDb2
          .prepare('INSERT INTO moz_historyvisits (id, place_id, visit_date) VALUES (2, 2, ?)')
          .run(nowMs * 1000);
        placesDb2.close();

        expect(hasRecentRobloxHomeVisit(tmpProf, nowMs - 1000)).toBe(true);
        expect(await hasRecentRobloxHomeVisitAsync(tmpProf, nowMs - 1000)).toBe(true);
      } finally {
        fs.rmSync(tmpProf, { recursive: true, force: true });
      }
    }, 15000);

    it('supports CHROME_FINGERPRINT (1-account-1-fingerprint + GeoIP + JS spoof) and drop-in custom extensions for Chrome & Firefox/Camoufox', async () => {
      // 1) 1 akun = 1 fingerprint konsisten + GeoIP mapping
      const thGeo = mapCountryToLocaleInfo('TH', 'Asia/Bangkok', 'MMDB', '1.2.3.4');
      expect(thGeo.locale).toBe('th-TH');
      expect(thGeo.timezone).toBe('Asia/Bangkok');
      expect(thGeo.acceptLanguage).toContain('th-TH');

      const fp1 = generateChromeFingerprintProfile({
        geo: thGeo,
        osKey: 'Windows',
        chromeVersion: '136.0.7103.93',
        tileRect: { x: 0, y: 0, width: 960, height: 1000 },
        headless: false,
      });
      const fp2 = generateChromeFingerprintProfile({
        geo: mapCountryToLocaleInfo('BR', 'America/Sao_Paulo', 'HTTP_PROXY', '5.6.7.8'),
        osKey: 'Windows',
        chromeVersion: '136.0.7103.93',
        headless: true,
      });

      expect(fp1.id).not.toBe(fp2.id);
      expect(fp1.noiseSeed).not.toBe(fp2.noiseSeed);
      expect(fp1.userAgent).toContain('Chrome/136.0.0.0');
      expect(fp1.userAgent).not.toContain('HeadlessChrome');
      expect(fp1.navPlatform).toBe('Win32');
      expect(fp1.chPlatform).toBe('Windows');
      expect(fp1.webglRenderer).toContain('Direct3D11');
      expect(fp1.screen.width).toBeGreaterThanOrEqual(960);
      expect(fp1.screen.height).toBeGreaterThanOrEqual(1000);
      expect(fp1.locale).toBe('th-TH');
      expect(fp1.timezone).toBe('Asia/Bangkok');
      expect(fp2.locale).toBe('pt-BR');
      expect(fp2.timezone).toBe('America/Sao_Paulo');

      const chHeaders = buildChromeClientHintsHeaders(fp1);
      expect(chHeaders['sec-ch-ua']).toContain('"Google Chrome";v="136"');
      expect(chHeaders['sec-ch-ua-platform']).toBe('"Windows"');
      expect(chHeaders['Accept-Language']).toBe(fp1.acceptLanguage);

      // Verifikasi offline MMDB lookup bila database GeoIP AIO sudah tersedia di mesin lokal
      const mmdbRes = await lookupGeoIpInLocalMmdb('8.8.8.8');
      if (mmdbRes) {
        expect(mmdbRes.countryCode).toBe('US');
        expect(mmdbRes.timezone.length).toBeGreaterThan(3);
      }

      // 2) Verifikasi eksekusi buildChromeFingerprintInitScript di mock environment browser
      const initScript = buildChromeFingerprintInitScript(fp1);
      expect(() => new Function(initScript)).not.toThrow();

      const mockNavProto: Record<string, any> = { webdriver: true };
      const mockNav: Record<string, any> = Object.create(mockNavProto);
      const mockScrProto: Record<string, any> = {};
      const mockScr: Record<string, any> = Object.create(mockScrProto);
      const mockWin: Record<string, any> = {};
      class MockWebGL {
        getParameter(p: number) {
          return p;
        }
      }
      class MockCanvas2D {
        getImageData() {
          return { data: new Uint8ClampedArray([100, 100, 100, 255, 120, 120, 120, 255]) };
        }
      }
      class MockAnalyser {
        getFloatFrequencyData(arr: Float32Array) {
          arr.fill(-50);
        }
      }
      const runInit = new Function(
        'navigator',
        'screen',
        'window',
        'WebGLRenderingContext',
        'WebGL2RenderingContext',
        'CanvasRenderingContext2D',
        'AnalyserNode',
        'AudioBuffer',
        initScript
      );
      runInit(mockNav, mockScr, mockWin, MockWebGL, undefined, MockCanvas2D, MockAnalyser, undefined);

      expect(mockNav.webdriver).toBe(false);
      expect(mockNav.platform).toBe('Win32');
      expect(mockNav.hardwareConcurrency).toBe(fp1.hardwareConcurrency);
      expect(mockNav.deviceMemory).toBe(fp1.deviceMemory);
      expect(mockNav.languages).toEqual(fp1.languages);
      expect(mockNav.userAgentData.platform).toBe('Windows');
      const hiEntropy = await mockNav.userAgentData.getHighEntropyValues(['uaFullVersion', 'bitness']);
      expect(hiEntropy.uaFullVersion).toBe('136.0.0.0');
      expect(hiEntropy.bitness).toBe('64');
      expect(mockScr.width).toBe(fp1.screen.width);
      expect(mockScr.height).toBe(fp1.screen.height);
      expect(mockWin.chrome).toBeDefined();

      const gl = new MockWebGL();
      expect(gl.getParameter(37445)).toBe(fp1.webglVendor);
      expect(gl.getParameter(37446)).toBe(fp1.webglRenderer);
      const c2d = new MockCanvas2D();
      const imgData = c2d.getImageData();
      expect(Math.abs(imgData.data[0] - 100)).toBe(1);

      // 3) Drop-in custom .xpi Firefox/Camoufox: pembacaan ZIP manifest.json + injeksi ke profil
      const buildMinimalStoredZip = (fileName: string, contentStr: string): Buffer => {
        const nameBuf = Buffer.from(fileName, 'utf8');
        const dataBuf = Buffer.from(contentStr, 'utf8');
        const lh = Buffer.alloc(30 + nameBuf.length);
        lh.writeUInt32LE(0x04034b50, 0);
        lh.writeUInt16LE(20, 4);
        lh.writeUInt16LE(0, 8); // STORE
        lh.writeUInt32LE(dataBuf.length, 18);
        lh.writeUInt32LE(dataBuf.length, 22);
        lh.writeUInt16LE(nameBuf.length, 26);
        nameBuf.copy(lh, 30);

        const cdOff = lh.length + dataBuf.length;
        const cd = Buffer.alloc(46 + nameBuf.length);
        cd.writeUInt32LE(0x02014b50, 0);
        cd.writeUInt16LE(20, 4);
        cd.writeUInt16LE(20, 6);
        cd.writeUInt16LE(0, 10); // STORE
        cd.writeUInt32LE(dataBuf.length, 20);
        cd.writeUInt32LE(dataBuf.length, 24);
        cd.writeUInt16LE(nameBuf.length, 28);
        cd.writeUInt32LE(0, 42); // local header offset
        nameBuf.copy(cd, 46);

        const eocd = Buffer.alloc(22);
        eocd.writeUInt32LE(0x06054b50, 0);
        eocd.writeUInt16LE(1, 8);
        eocd.writeUInt16LE(1, 10);
        eocd.writeUInt32LE(cd.length, 12);
        eocd.writeUInt32LE(cdOff, 16);

        return Buffer.concat([lh, dataBuf, cd, eocd]);
      };

      const tmpCustomDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rage-ff-custom-xpi-'));
      const tmpTargetProf = fs.mkdtempSync(path.join(os.tmpdir(), 'rage-ff-target-prof-'));
      const customChromeExtName = `_test_nested_ext_${Date.now()}`;
      const customChromeExtRoot = path.join(
        BrowserAssistService.getChromeExtensionsCustomDir(),
        customChromeExtName
      );
      const fpProfileDir = BrowserAssistService.prepareWorkerProfileDir(
        'CHROME_FINGERPRINT',
        98,
        true,
        true
      );
      try {
        const fakeXpiPath = path.join(tmpCustomDir, 'bebas_nama_file.xpi');
        fs.writeFileSync(
          fakeXpiPath,
          buildMinimalStoredZip(
            'manifest.json',
            JSON.stringify({
              manifest_version: 3,
              name: 'Custom Drop-In Helper',
              version: '2.1.0',
              host_permissions: ['<all_urls>'],
              browser_specific_settings: {
                gecko: { id: 'custom-dropin@test.local' },
              },
            })
          )
        );

        const meta = readXpiManifestMetadata(fakeXpiPath);
        expect(meta.id).toBe('custom-dropin@test.local');
        expect(meta.name).toBe('Custom Drop-In Helper');
        expect(meta.version).toBe('2.1.0');
        expect(meta.hostPermissions).toContain('<all_urls>');

        const listed = listCustomFirefoxExtensions(tmpCustomDir);
        expect(listed.extensions).toHaveLength(1);
        expect(listed.extensions[0].id).toBe('custom-dropin@test.local');

        const injectedCount = injectCustomFirefoxExtensionsIntoProfile(tmpTargetProf, tmpCustomDir);
        expect(injectedCount).toBe(1);
        expect(
          fs.existsSync(path.join(tmpTargetProf, 'extensions', 'custom-dropin@test.local.xpi'))
        ).toBe(true);
        const extPrefs = JSON.parse(
          fs.readFileSync(path.join(tmpTargetProf, 'extension-preferences.json'), 'utf8')
        ) as Record<string, { permissions?: string[]; origins?: string[] }>;
        expect(extPrefs['custom-dropin@test.local']?.permissions).toContain(
          'internal:privateBrowsingAllowed'
        );
        expect(extPrefs['custom-dropin@test.local']?.origins).toContain('<all_urls>');

        // 4) Drop-in custom Chrome extension (termasuk 1-level nested folder hasil ekstrak zip)
        const nestedDir = path.join(customChromeExtRoot, 'unpacked');
        fs.mkdirSync(nestedDir, { recursive: true });
        fs.writeFileSync(
          path.join(nestedDir, 'manifest.json'),
          JSON.stringify({ manifest_version: 3, name: 'Test Nested Chrome Ext', version: '1.2.3' }),
          'utf8'
        );
        const chrExtInfo = BrowserAssistService.detectChromeExtensions();
        expect(
          chrExtInfo.extensions.some(
            (e) => e.source === 'CUSTOM_DIR' && e.name === 'Test Nested Chrome Ext' && e.version === '1.2.3'
          )
        ).toBe(true);
        expect(chrExtInfo.runtime).toBeDefined();
        expect(typeof detectChromeRuntimeStatus().ready).toBe('boolean');

        // 5) CHROME_FINGERPRINT variant resolution & profile directory isolation
        expect(BrowserAssistService.resolveWorkerBrowserVariant('CHROME_FINGERPRINT', 1)).toBe(
          'CHROME_FINGERPRINT'
        );
        expect(path.basename(fpProfileDir)).toBe('chrome_fingerprint_worker_profile_98');

        // 6) REST API exposes custom extension folders & runtime cleanly
        const app = createApp();
        const agent = request.agent(app);
        const loginRes = await agent
          .post('/api/v1/auth/login')
          .send({ username: 'admin', password: 'Admin@RobloxEngine2026!' });
        expect(loginRes.status).toBe(200);

        const ffInfoRes = await agent.get('/api/v1/registration/firefox-profile-info');
        expect(ffInfoRes.status).toBe(200);
        expect(ffInfoRes.body.data.customExtensions).toBeDefined();
        expect(ffInfoRes.body.data.customExtensions.dir).toContain('firefox_extensions');

        const chrInfoRes = await agent.get('/api/v1/registration/chrome-extension-info');
        expect(chrInfoRes.status).toBe(200);
        expect(chrInfoRes.body.data.customExtensionsDir).toContain('chrome_extensions');
        expect(chrInfoRes.body.data.runtime).toBeDefined();

        // 7) 0-byte decorative background image blocker (aman font & CAPTCHA)
        expect(
          isDecorativeRobloxMediaUrl('https://images.rbxcdn.com/abcdef-bg.jpg', 'image')
        ).toBe(true);
        expect(
          isDecorativeRobloxMediaUrl('https://static.rbxcdn.com/img/badge.png', 'image')
        ).toBe(true);
        expect(
          isDecorativeRobloxMediaUrl('https://static.rbxcdn.com/fonts/builder.woff2', 'font')
        ).toBe(false);
        expect(
          isDecorativeRobloxMediaUrl('https://roblox-api.arkoselabs.com/fc/img.jpg', 'image')
        ).toBe(false);
        expect(
          isDecorativeRobloxMediaUrl('https://client.px-cloud.net/px.png', 'image')
        ).toBe(false);
        expect(TRANSPARENT_1X1_GIF_BUFFER.length).toBeGreaterThan(20);
        expect(() => new Function(buildStripDecorativeBgInitScript())).not.toThrow();

        const camAddonBg = ensureCamoufoxRageAutofillAddon('http://127.0.0.1:4000', 9, true);
        try {
          const mf = JSON.parse(
            fs.readFileSync(path.join(camAddonBg, 'manifest.json'), 'utf8')
          ) as { permissions?: string[] };
          expect(mf.permissions).toContain('webRequest');
          expect(mf.permissions).toContain('webRequestBlocking');
          const bgCode = fs.readFileSync(path.join(camAddonBg, 'background.js'), 'utf8');
          expect(bgCode).toContain('STRIP_DECORATIVE_MEDIA = true');
          expect(bgCode).toContain('*://images.rbxcdn.com/*');
        } finally {
          fs.rmSync(camAddonBg, { recursive: true, force: true });
        }

        // 8) Camoufox audit optimizations: safe perf prefs, cached MMDB reader, parallel exit-IP race
        const camPerfPrefs = buildCamoufoxPerfPrefs().join('\n');
        expect(camPerfPrefs).toContain('user_pref("media.rdd-process.enabled", false);');
        expect(camPerfPrefs).toContain('user_pref("media.utility-process.enabled", false);');
        expect(camPerfPrefs).toContain('user_pref("dom.webgpu.enabled", false);');
        expect(camPerfPrefs).toContain('user_pref("browser.cache.disk.capacity", 28672);');
        expect(camPerfPrefs).toContain('user_pref("browser.cache.memory.capacity", 16384);');
        expect(camPerfPrefs).toContain('user_pref("image.mem.surfacecache.max_size_kb", 16384);');
        // Pastikan tidak menyentuh pref yang merusak WebGL/GPU/fingerprint Camoufox
        expect(camPerfPrefs).not.toContain('layers.gpu-process.enabled');
        expect(camPerfPrefs).not.toContain('webgl');
        expect(camPerfPrefs).not.toContain('resistFingerprinting');

        await CamoufoxService.installCachedMmdbReader();

        // Uji parallel race resolveProxyExitIp: endpoint pertama lambat (1500ms), endpoint kedua instan (<100ms)
        const raceProxy = http.createServer((req, res) => {
          const u = String(req.url || '');
          if (u.includes('api.ipify.org')) {
            const t = setTimeout(() => {
              if (!res.writableEnded) {
                res.writeHead(200, { 'Content-Type': 'text/plain' });
                res.end('198.51.100.1');
              }
            }, 1500);
            t.unref?.();
            req.on('close', () => clearTimeout(t));
            return;
          }
          res.writeHead(200, { 'Content-Type': 'text/plain' });
          res.end('203.0.113.42\n');
        });
        await new Promise<void>((resolve) => raceProxy.listen(0, '127.0.0.1', () => resolve()));
        try {
          const rAddr = raceProxy.address();
          const rPort = typeof rAddr === 'object' && rAddr ? rAddr.port : 0;
          const tStart = Date.now();
          const winnerIp = await resolveProxyExitIp(`http://127.0.0.1:${rPort}`, 3000);
          const elapsed = Date.now() - tStart;
          expect(winnerIp).toBe('203.0.113.42');
          expect(elapsed).toBeLessThan(900);
        } finally {
          await new Promise<void>((resolve) => raceProxy.close(() => resolve()));
        }

        // 9) Patch kompatibilitas zstd (fzstd fallback) untuk Node.js < v22.15 di VPS
        const { createRequire } = await import('node:module');
        const reqCjs = createRequire(import.meta.url);
        const { patchFpgenModelFile } = reqCjs(
          path.resolve(process.cwd(), 'scripts', 'patch-fpgen-zstd.cjs')
        ) as {
          patchFpgenModelFile: (p: string) => { status: string };
        };
        const mockModelPath = path.join(tmpCustomDir, 'mock-fpgen-model.js');
        fs.writeFileSync(
          mockModelPath,
          [
            'import * as zlib from "node:zlib";',
            'function a(b) { return zlib.zstdDecompressSync(b); }',
            'function s() { return zlib.createZstdDecompress(); }',
          ].join('\n'),
          'utf8'
        );
        expect(patchFpgenModelFile(mockModelPath).status).toBe('patched');
        expect(patchFpgenModelFile(mockModelPath).status).toBe('already_patched');
        const patchedModelTxt = fs.readFileSync(mockModelPath, 'utf8');
        // Pastikan helper memanggil zlib native (tanpa rekursi diri sendiri) dan punya fallback fzstd
        expect(patchedModelTxt).toContain(
          'if (typeof zlib.zstdDecompressSync === "function") return zlib.zstdDecompressSync(buf);'
        );
        expect(patchedModelTxt).toContain('__rageReq("fzstd")');
        expect(patchedModelTxt).toContain('function a(b) { return __rageZstdDecompressSync(b); }');
        expect(patchedModelTxt).toContain('function s() { return __rageCreateZstdDecompress(); }');

        // 10) Regression test: token profil batas-kata tepat mencegah worker_1 membunuh worker_10..19!
        expect(
          matchesProcessCommandLineToken(
            'camoufox.exe -no-remote -profile "D:\\RAGE\\data\\worker_profiles\\camoufox_sync_worker_1" https://www.roblox.com/CreateAccount',
            'camoufox_sync_worker_1'
          )
        ).toBe(true);
        expect(
          matchesProcessCommandLineToken(
            'camoufox.exe -no-remote -profile D:\\RAGE\\data\\worker_profiles\\camoufox_sync_worker_1 https://www.roblox.com/CreateAccount',
            'camoufox_sync_worker_1'
          )
        ).toBe(true);
        for (let victim = 10; victim <= 19; victim++) {
          expect(
            matchesProcessCommandLineToken(
              `camoufox.exe -no-remote -profile "D:\\RAGE\\data\\worker_profiles\\camoufox_sync_worker_${victim}" https://www.roblox.com/CreateAccount`,
              'camoufox_sync_worker_1'
            )
          ).toBe(false);
        }
        expect(
          matchesProcessCommandLineToken(
            'camoufox.exe -no-remote -profile "D:\\RAGE\\data\\worker_profiles\\camoufox_sync_worker_20" https://www.roblox.com/CreateAccount',
            'camoufox_sync_worker_2'
          )
        ).toBe(false);

        // 11) Zero-loss 3-layer cookie capture: Camoufox background.js cookies.onChanged + loopback API
        const camAddonCk = ensureCamoufoxRageAutofillAddon('http://127.0.0.1:4000', 11, true);
        try {
          const bgCk = fs.readFileSync(path.join(camAddonCk, 'background.js'), 'utf8');
          expect(bgCk).toContain('browser.cookies.onChanged');
          expect(bgCk).toContain('firstPartyDomain: null');
          expect(bgCk).toContain('/api/v1/registration/manual-cookie-signal');
          expect(bgCk).toContain('if (liveCk) parsedBody.cookie = liveCk;');
          expect(() => new Function('browser', 'fetch', bgCk)).not.toThrow();
        } finally {
          fs.rmSync(camAddonCk, { recursive: true, force: true });
        }

        const sinceCk = Date.now();
        const wakePromise = BrowserAssistService.waitForHomeRedirectSignal(11, 2000, sinceCk);
        const testCookieVal = '_|WARNING:-DO-NOT-SHARE-THIS|--TestCamoufoxLiveCookie1234567890';
        const ckRes = await request(app)
          .post('/api/v1/registration/manual-cookie-signal')
          .send({ workerId: 11, cookie: testCookieVal });
        expect(ckRes.status).toBe(200);
        expect(ckRes.body.data.received).toBe(true);
        expect(await wakePromise).toBe(true);
        expect(BrowserAssistService.consumeManualCapturedCookie(11, sinceCk)).toBe(testCookieVal);

        const sinceHomeCk = Date.now();
        const testHomeCookieVal = '_|WARNING:-DO-NOT-SHARE-THIS|--TestHomeSignalCookie9876543210';
        const homeCkRes = await request(app)
          .post('/api/v1/registration/manual-home-signal')
          .send({ workerId: 12, url: 'https://www.roblox.com/th/home', cookie: testHomeCookieVal });
        expect(homeCkRes.status).toBe(200);
        expect(BrowserAssistService.consumeManualCapturedCookie(12, sinceHomeCk)).toBe(
          testHomeCookieVal
        );

        // 12) Regression test: Chrome Fingerprint Headed tidak boleh mengirim deviceScaleFactor bersama viewport: null
        const { buildChromeCdpUserAgentOverride } = await import(
          '../src/server/services/chromeFingerprintService.js'
        );
        const cdpUa = buildChromeCdpUserAgentOverride(fp1);
        expect(cdpUa.userAgent).toBe(fp1.userAgent);
        expect(cdpUa.acceptLanguage).toBe(fp1.acceptLanguage);
        expect(cdpUa.platform).toBe(fp1.navPlatform);
        expect(cdpUa.userAgentMetadata.platform).toBe(fp1.chPlatform);
        expect(cdpUa.userAgentMetadata.mobile).toBe(false);
        expect(cdpUa.userAgentMetadata.brands.some((b) => b.brand === 'Google Chrome')).toBe(true);

        const basSrc = fs.readFileSync(
          path.resolve(process.cwd(), 'src', 'server', 'services', 'browserAssistService.ts'),
          'utf8'
        );
        expect(basSrc).toContain(
          '{ screen: fingerprintProfile.screen, deviceScaleFactor: 1 }'
        );
        expect(basSrc).toContain('chromiumSandbox: useChromiumSandbox');
        expect(basSrc).toContain("cdp.send('Network.setUserAgentOverride', cdpUaOverride)");
        expect(basSrc).toContain('readContextRoblosecurity');

        // 13) Mode Sticky Port DataImpulse (10000-30000) vs Session ID (Port 823)
        const diBase = BrowserAssistService.parseProxyString(
          'demoUser__cr.th:demoPass@gw.dataimpulse.com:10000'
        );
        expect(diBase).toBeTruthy();
        const diSess = BrowserAssistService.allocateUniqueStickyProxy(diBase!, 1, 1, 'SESSION_ID');
        expect(diSess.isDynamicSession).toBe(true);
        expect(diSess.proxy.server).toBe('http://gw.dataimpulse.com:823');
        expect(diSess.proxy.username).toMatch(/^demoUser__cr\.th;sessid\./);

        const diPort1 = BrowserAssistService.allocateUniqueStickyProxy(diBase!, 1, 1, 'STICKY_PORT');
        const diPort2 = BrowserAssistService.allocateUniqueStickyProxy(diBase!, 2, 2, 'STICKY_PORT');
        const diPort3 = BrowserAssistService.allocateUniqueStickyProxy(diBase!, 3, 3, 'STICKY_PORT');
        expect(diPort1.isDynamicSession).toBe(true);
        expect(diPort1.proxy.server).toBe('http://gw.dataimpulse.com:10000');
        expect(diPort2.proxy.server).toBe('http://gw.dataimpulse.com:10001');
        expect(diPort3.proxy.server).toBe('http://gw.dataimpulse.com:10002');
        expect(diPort1.proxy.username).toBe('demoUser__cr.th');
        expect(diPort2.proxy.username).toBe('demoUser__cr.th');
        expect(diPort1.proxy.display).toContain('10000 (sticky-port)');
        expect(diPort2.proxy.display).toContain('10001 (sticky-port)');

        // Pastikan LocalProxyBridge tidak beralih ke port 823 saat failover pada mode Sticky Port (10000..20000)
        // dan menampilkan detail error 503 (mis. NO_RAY) pada log pre-check
        const stickyBridgeSrc = fs.readFileSync(
          path.resolve(process.cwd(), 'src', 'server', 'services', 'localProxyBridge.ts'),
          'utf8'
        );
        expect(stickyBridgeSrc).toContain('!/;sessid\\./i.test(user)');
        expect(stickyBridgeSrc).toContain('let nextPort = 10000 + crypto.randomInt(0, 10001);');
        expect(stickyBridgeSrc).toContain('Proxy CONNECT HTTP ${code || \'error\'}${detail}');

        // 14) Username random otomatis saat prefix kosong ('') di semua panjang 3..20 & API default
        for (const targetLen of [3, 6, 10, 12, 16, 20]) {
          const randUser = GeneratorService.buildCandidateString('', '', targetLen);
          expect(randUser).toHaveLength(targetLen);
          expect(GeneratorService.validateUsernameCandidate(randUser).valid).toBe(true);
        }
        const randBatch = GeneratorService.generateBatch({
          quantity: 15,
          prefix: '',
          suffix: '',
          length: 12,
        });
        expect(randBatch.candidates).toHaveLength(15);
        const firstChars = new Set(
          randBatch.candidates.map((c) => c.candidateUsername[0].toLowerCase())
        );
        expect(firstChars.size).toBeGreaterThan(2);
        for (const c of randBatch.candidates) {
          expect(c.prefix).toBeNull();
          expect(c.candidateUsername).toHaveLength(12);
          expect(GeneratorService.validateUsernameCandidate(c.candidateUsername).valid).toBe(true);
        }

        const apiV1Src = fs.readFileSync(
          path.resolve(process.cwd(), 'src', 'server', 'routes', 'apiV1.ts'),
          'utf8'
        );
        expect(apiV1Src).not.toContain(".default('rbx')");

        // 15) Pastikan jeda aman sensor PerimeterX (_px3) & human-like typing/pointer glide aktif
        const usSafe = buildManualUserscriptSource('http://127.0.0.1:4000');
        expect(usSafe).toContain('var minPx3JitterMs = 1500 + Math.floor(Math.random() * 950);');
        expect(usSafe).toContain('var maxPx3WaitMs = 4500 + Math.floor(Math.random() * 750);');
        expect(usSafe).toContain('layoutBtnReady || elapsed >= 6500');
        expect(usSafe).toContain('var glidePointerTo = function(el, cb)');
        expect(usSafe).toContain('var typeHumanInput = function(el, val, cb)');
        expect(usSafe).toContain('var applyBirthdayHuman = function(cb)');

        // 16) Firefox native chrome/userContent.css stripping untuk background CreateAccount (0-klik tanpa Violentmonkey)
        const { buildFirefoxUserContentStripBgCss } = await import(
          '../src/server/services/robloxFormFiller.js'
        );
        const { syncFirefoxProfileUserContentCss } = await import(
          '../src/server/services/firefoxManualCapture.js'
        );
        const ffUserCss = buildFirefoxUserContentStripBgCss();
        expect(ffUserCss).toContain('@-moz-document');
        expect(ffUserCss).toContain('url-prefix("https://www.roblox.com/CreateAccount")');
        expect(ffUserCss).toContain('background-image: none !important;');
        expect(buildFirefoxDataSaverPrefs(true)).toContain(
          'user_pref("toolkit.legacyUserProfileCustomizations.stylesheets", true);'
        );
        const tmpFfCssDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rage-ff-css-'));
        try {
          syncFirefoxProfileUserContentCss(tmpFfCssDir, true);
          const cssFile = path.join(tmpFfCssDir, 'chrome', 'userContent.css');
          expect(fs.existsSync(cssFile)).toBe(true);
          expect(fs.readFileSync(cssFile, 'utf8')).toContain('RAGE_AUTO_STRIP_CREATEACCOUNT_BG');
          syncFirefoxProfileUserContentCss(tmpFfCssDir, false);
          expect(fs.existsSync(cssFile)).toBe(false);
        } finally {
          fs.rmSync(tmpFfCssDir, { recursive: true, force: true });
        }

        // 17) Chrome Fingerprint Compact App Mode (--app=data:text/html) + CDP Fast Window Reuse + Pure Node.js Autofill
        const {
          CHROME_APP_IDLE_DARK_URL,
          detectChromiumFamilyExecutable,
        } = await import('../src/server/services/chromeFingerprintService.js');
        expect(CHROME_APP_IDLE_DARK_URL).toBe(
          'data:text/html,<html><body style=background:%230b0b12></body></html>'
        );
        const detFam = detectChromiumFamilyExecutable();
        expect(['chrome.exe', 'msedge.exe', 'chromium.exe']).toContain(detFam.processName);
        const basAppSrc = fs.readFileSync(
          path.resolve(process.cwd(), 'src', 'server', 'services', 'browserAssistService.ts'),
          'utf8'
        );
        expect(basAppSrc).toContain('launchChromeFingerprintAppCdp');
        expect(basAppSrc).toContain('applyChromeFingerprintAndResetSession');
        expect(basAppSrc).toContain('parkChromeAppWorkerIdle');
        expect(basAppSrc).toContain('closeAllPersistentChromeAppWorkers');
        const fillerSrc = fs.readFileSync(
          path.resolve(process.cwd(), 'src', 'server', 'services', 'robloxFormFiller.ts'),
          'utf8'
        );
        expect(fillerSrc).toContain('await page.mouse.move(x1, y1, { steps: 5 })');

        // 18) Brazilian Portuguese (pt-BR) Violentmonkey @match (/pt root), buttons, modal & Step 2 error handling
        const ptUs = buildManualUserscriptSource('http://127.0.0.1:4000');
        expect(ptUs).toContain('@version      1.6.2');
        expect(ptUs).toContain('@updateURL    http://127.0.0.1:4000/api/v1/registration/rage-autofill.user.js');
        expect(ptUs).toContain('// @match        https://www.roblox.com/*');
        expect(ptUs).toContain('button[aria-label="Continuar"]');
        expect(ptUs).toContain('button[aria-label="Adicionar senha"]');
        expect(ptUs).toContain('Cadastre-se');
        expect(ptUs).toContain('ocorreu um erro desconhecido');
        expect(ptUs).toContain('tente\\s+novamente');
        expect(() => new Function('GM_xmlhttpRequest', ptUs)).not.toThrow();
      } finally {
        fs.rmSync(tmpCustomDir, { recursive: true, force: true });
        fs.rmSync(tmpTargetProf, { recursive: true, force: true });
        fs.rmSync(customChromeExtRoot, { recursive: true, force: true });
        fs.rmSync(fpProfileDir, { recursive: true, force: true });
      }
    });

    it('disables all proxy data-saving, media blocking, and solver bypasses when dataSaver is OFF while keeping /home halt', () => {
      // 1. LocalProxyBridge Data Saver blocks NOTHING when dataSaver=false (even if blockHeavyMedia=true)
      expect(isBlockedByDataSaver('safebrowsing.googleapis.com', { dataSaver: false })).toBe(false);
      expect(isBlockedByDataSaver('metrics.roblox.com', { dataSaver: false })).toBe(false);
      expect(isBlockedByDataSaver('assetdelivery.roblox.com', { dataSaver: false })).toBe(false);
      expect(isBlockedByDataSaver('tr.rbxcdn.com', { dataSaver: false, blockHeavyMedia: true })).toBe(false);
      expect(isBlockedByDataSaver('t3.rbxcdn.com', { dataSaver: false, blockHeavyMedia: true })).toBe(false);

      // 2. Firefox & Chrome proxy bypass lists ONLY exclude loopback when dataSaver=false (solver APIs go via proxy)
      const ffBypassOff = getFirefoxProxyBypassList(false);
      expect(ffBypassOff).toBe('localhost, 127.0.0.1');
      expect(ffBypassOff).not.toContain('omocaptcha');
      expect(ffBypassOff).not.toContain('yescaptcha');
      expect(getFirefoxProxyBypassList(true)).toBe(FIREFOX_PROXY_BYPASS_LIST);

      const chBypassOff = getChromeProxyBypassList(false);
      expect(chBypassOff).toBe('localhost;127.0.0.1');
      expect(chBypassOff).not.toContain('omocaptcha');
      expect(chBypassOff).not.toContain('yescaptcha');

      // 3. Firefox Data Saver prefs return empty when OFF
      expect(buildFirefoxDataSaverPrefs(false)).toEqual([]);

      // 4. Userscript & Camoufox built-in addon disable background/media stripping when OFF, while keeping /home halt
      const usOff = buildManualUserscriptSource('http://127.0.0.1:4000', { stripDecorativeBg: false });
      expect(usOff).toContain('var RAGE_STRIP_BG_ENABLED = false;');
      expect(usOff).toContain('function haltHomeAndSignal()');
      expect(usOff).toContain('manual-home-signal');

      const camAddonOff = ensureCamoufoxRageAutofillAddon('http://127.0.0.1:4000', 12, false);
      const bgOff = fs.readFileSync(path.join(camAddonOff, 'background.js'), 'utf8');
      const contentOff = fs.readFileSync(path.join(camAddonOff, 'content.js'), 'utf8');
      expect(bgOff).toContain('const STRIP_DECORATIVE_MEDIA = false;');
      expect(contentOff).toContain('var RAGE_STRIP_BG_ENABLED = false;');
      expect(contentOff).toContain('function haltHomeAndSignal()');
    });

    it('wipes all browser history, cookies, and site storage for Camoufox while keeping extensions and moz-extension storage', () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rage-cam-zero-hist-'));
      try {
        // Seed browser history, favicons, formhistory, cookies, site storage, AND extension files + moz-extension IDB
        fs.writeFileSync(path.join(tmpDir, 'places.sqlite'), 'fake-history', 'utf8');
        fs.writeFileSync(path.join(tmpDir, 'favicons.sqlite'), 'fake-favicons', 'utf8');
        fs.writeFileSync(path.join(tmpDir, 'formhistory.sqlite'), 'fake-form', 'utf8');
        fs.writeFileSync(path.join(tmpDir, 'cookies.sqlite'), 'fake-cookies', 'utf8');
        fs.writeFileSync(path.join(tmpDir, 'SiteSecurityServiceState.txt'), 'fake-hsts', 'utf8');
        fs.mkdirSync(path.join(tmpDir, 'extensions'), { recursive: true });
        fs.writeFileSync(path.join(tmpDir, 'extensions', 'omocaptcha.xpi'), 'xpi-bytes', 'utf8');
        fs.mkdirSync(path.join(tmpDir, 'storage', 'default', 'moz-extension+++abc-123', 'idb'), {
          recursive: true,
        });
        fs.writeFileSync(
          path.join(tmpDir, 'storage', 'default', 'moz-extension+++abc-123', 'idb', 'key.sqlite'),
          'omo-api-key',
          'utf8'
        );
        fs.mkdirSync(path.join(tmpDir, 'storage', 'default', 'https+++www.google.com'), {
          recursive: true,
        });
        fs.writeFileSync(
          path.join(tmpDir, 'storage', 'default', 'https+++www.google.com', 'data.txt'),
          'site-data',
          'utf8'
        );

        wipeAllBrowserHistoryAndSiteDataKeepExtensions(tmpDir);

        // 0 history / 0 cookies / 0 site storage
        expect(fs.existsSync(path.join(tmpDir, 'places.sqlite'))).toBe(false);
        expect(fs.existsSync(path.join(tmpDir, 'favicons.sqlite'))).toBe(false);
        expect(fs.existsSync(path.join(tmpDir, 'formhistory.sqlite'))).toBe(false);
        expect(fs.existsSync(path.join(tmpDir, 'cookies.sqlite'))).toBe(false);
        expect(fs.existsSync(path.join(tmpDir, 'SiteSecurityServiceState.txt'))).toBe(false);
        expect(
          fs.existsSync(path.join(tmpDir, 'storage', 'default', 'https+++www.google.com'))
        ).toBe(false);

        // Extensions & moz-extension storage 100% preserved
        expect(fs.existsSync(path.join(tmpDir, 'extensions', 'omocaptcha.xpi'))).toBe(true);
        expect(
          fs.existsSync(
            path.join(tmpDir, 'storage', 'default', 'moz-extension+++abc-123', 'idb', 'key.sqlite')
          )
        ).toBe(true);
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });

    it('provides safe OS-only Firefox Utama perf prefs with zero network/proxy blocking and zero fingerprint overrides', () => {
      const prefs = buildFirefoxMainPerfPrefs();
      const joined = prefs.join('\n');
      expect(joined).toContain('dom.ipc.processCount');
      expect(joined).toContain('media.rdd-process.enabled');
      expect(joined).toContain('browser.sessionstore.resume_from_crash');
      expect(joined).not.toContain('network.proxy');
      expect(joined).not.toContain('safebrowsing');
      expect(joined).not.toContain('webgl');
      expect(joined).not.toContain('resistFingerprinting');
    });

    it('supports FINGERPRINT_CHROMIUM C++ seed/GeoIP flags, 0-history extensions-only wipe, and status endpoint', async () => {
      const launch1 = buildFingerprintChromiumLaunchArgs({
        geo: {
          ip: '1.2.3.4',
          countryCode: 'US',
          timezone: 'America/New_York',
          locale: 'en-US',
          languages: ['en-US', 'en'],
          acceptLanguage: 'en-US,en;q=0.9',
          source: 'MMDB',
        },
      });
      const launch2 = buildFingerprintChromiumLaunchArgs({});
      expect(launch1.seed).toBeGreaterThan(0);
      expect(launch2.seed).toBeGreaterThan(0);
      expect(launch1.seed).not.toBe(launch2.seed);
      expect(launch1.args).toContain(`--fingerprint=${launch1.seed}`);
      expect(launch1.args).toContain('--fingerprint-brand=Chrome');
      expect(launch1.args).toContain('--timezone=America/New_York');
      expect(launch1.args).toContain('--lang=en-US');
      expect(launch1.args).toContain('--accept-lang=en-US,en;q=0.9');
      expect(launch1.args).not.toContain('--disable-spoofing=canvas');

      // Auto-mitigation adds --disable-spoofing=canvas ONLY on known crashy v150.0.7871.186, not on stable v148.0.7778.215
      const crashyLaunch = buildFingerprintChromiumLaunchArgs({
        installedVersion: '150.0.7871.186',
      });
      expect(crashyLaunch.args).toContain('--disable-spoofing=canvas');
      const stableLaunch = buildFingerprintChromiumLaunchArgs({
        installedVersion: '148.0.7778.215',
      });
      expect(stableLaunch.args).not.toContain('--disable-spoofing=canvas');

      // Verify 0-history wipe keeps Chrome extension settings intact
      const tmpProf = fs.mkdtempSync(path.join(os.tmpdir(), 'rage-fp-chrom-wipe-'));
      try {
        const defDir = path.join(tmpProf, 'Default');
        fs.mkdirSync(path.join(defDir, 'Network'), { recursive: true });
        fs.mkdirSync(path.join(defDir, 'Local Extension Settings', 'omocaptcha-id'), {
          recursive: true,
        });
        fs.writeFileSync(path.join(defDir, 'History'), 'fake-history', 'utf8');
        fs.writeFileSync(path.join(defDir, 'Favicons'), 'fake-favicons', 'utf8');
        fs.writeFileSync(path.join(defDir, 'Network', 'Cookies'), 'fake-cookies', 'utf8');
        fs.writeFileSync(
          path.join(defDir, 'Local Extension Settings', 'omocaptcha-id', '000003.log'),
          'api-key',
          'utf8'
        );

        wipeChromiumHistoryKeepExtensions(tmpProf);

        expect(fs.existsSync(path.join(defDir, 'History'))).toBe(false);
        expect(fs.existsSync(path.join(defDir, 'Favicons'))).toBe(false);
        expect(fs.existsSync(path.join(defDir, 'Network', 'Cookies'))).toBe(false);
        expect(
          fs.existsSync(path.join(defDir, 'Local Extension Settings', 'omocaptcha-id', '000003.log'))
        ).toBe(true);
      } finally {
        fs.rmSync(tmpProf, { recursive: true, force: true });
      }

      // Status API check
      const st = FingerprintChromiumService.getStatus();
      expect(st.platformSupported).toBe(true);
      expect(typeof st.installDir).toBe('string');

      const agent = request.agent(app);
      const loginRes = await agent
        .post('/api/v1/auth/login')
        .send({ username: 'admin', password: 'Admin@RobloxEngine2026!' });
      expect(loginRes.status).toBe(200);

      const apiRes = await agent.get('/api/v1/registration/fingerprint-chromium-info');
      expect(apiRes.status).toBe(200);
      expect(apiRes.body.success).toBe(true);
      expect(apiRes.body.data.platformSupported).toBe(true);

      const ffInfoRes = await agent.get('/api/v1/registration/firefox-profile-info');
      expect(ffInfoRes.status).toBe(200);
      expect(ffInfoRes.body.data.fingerprintChromium).toBeDefined();
      expect(ffInfoRes.body.data.fingerprintChromium.platformSupported).toBe(true);
      expect(ffInfoRes.body.data.fingerprintChromium.bundledExtensionsReady).toBe(true);

      // Bundled MV3 OMOcaptcha + Violentmonkey auto-injection & API key configs.json verification
      const bundled = ensureBundledChromiumExtensionsPrepared('UNIT_TEST_OMO_KEY_XYZ');
      expect(bundled.bundledExtensionsReady).toBe(true);
      expect(bundled.omoApiKeyInjected).toBe(true);
      expect(bundled.omoDir).toBeTruthy();
      expect(bundled.violentmonkeyDir).toBeTruthy();

      const omoManifest = JSON.parse(
        fs.readFileSync(path.join(bundled.omoDir!, 'manifest.json'), 'utf8')
      );
      expect(omoManifest.manifest_version).toBe(3);
      expect(omoManifest.background?.service_worker).toBe('contents/background_165.bundle.js');
      expect(omoManifest.browser_specific_settings).toBeUndefined();

      const omoCfg = JSON.parse(
        fs.readFileSync(path.join(bundled.omoDir!, 'configs.json'), 'utf8')
      );
      expect(omoCfg.api_key).toBe('UNIT_TEST_OMO_KEY_XYZ');
      expect(omoCfg.power_on).toBe(true);

      const vmManifest = JSON.parse(
        fs.readFileSync(path.join(bundled.violentmonkeyDir!, 'manifest.json'), 'utf8')
      );
      expect(vmManifest.manifest_version).toBe(3);
      expect(vmManifest.background?.service_worker).toBe('sw.js');

      // Verify RAGE Error & Home Watcher MV3 extension (Shadow DOM + OOPIF Please try again fast-abort)
      expect(bundled.watcherDir).toBeTruthy();
      expect(() => new Function(buildChromiumWatcherContentScript())).not.toThrow();
      const watcherManifest = JSON.parse(
        fs.readFileSync(path.join(bundled.watcherDir!, 'manifest.json'), 'utf8')
      );
      expect(watcherManifest.manifest_version).toBe(3);
      expect(watcherManifest.content_scripts[0].all_frames).toBe(true);
      const watcherJs = fs.readFileSync(path.join(bundled.watcherDir!, 'watcher.js'), 'utf8');
      expect(watcherJs).toContain('RAGE_CHROMIUM_FATAL_ERROR');
      expect(watcherJs).toContain('shadowRoot');
      expect(watcherJs).toContain('please\\s+try\\s+again');

      // Verify Non-CDP Chrome MV3 RAGE Autofill addon (exact Camoufox architecture without CDP/Playwright)
      const chromAutofillDir = ensureChromiumRageAutofillAddon('http://127.0.0.1:4000', 14, false);
      try {
        const afManifest = JSON.parse(
          fs.readFileSync(path.join(chromAutofillDir, 'manifest.json'), 'utf8')
        );
        expect(afManifest.manifest_version).toBe(3);
        expect(afManifest.background?.service_worker).toBe('background.js');
        expect(afManifest.permissions).toContain('cookies');
        const afBg = fs.readFileSync(path.join(chromAutofillDir, 'background.js'), 'utf8');
        expect(afBg).toContain('const PINNED_WORKER_ID = 14;');
        expect(afBg).toContain('chrome.cookies.onChanged.addListener');
        expect(afBg).toContain('sendResponse');
        expect(afBg).toContain('AbortController');
        expect(() => new Function('chrome', 'fetch', 'AbortController', afBg)).not.toThrow();
        const afContent = fs.readFileSync(path.join(chromAutofillDir, 'content.js'), 'utf8');
        expect(afContent).toContain('var __RAGE_IS_BUILTIN_ADDON__ = true;');
        expect(afContent).toContain("var __RAGE_PINNED_WORKER_ID__ = '14';");
        expect(afContent).toContain('RAGE_GM_XHR timeout');
        expect(afContent).toContain('var MAX_FETCH_ATTEMPTS = 40;');
        expect(afContent).toContain('yieldedToBuiltinAddon');
        expect(afContent).toContain('var RAGE_STRIP_BG_ENABLED = false;');
        expect(afContent).toContain('manual-autofill-json');
        expect(afContent).toContain('manual-home-signal');
        expect(() => new Function('chrome', afContent)).not.toThrow();
      } finally {
        fs.rmSync(chromAutofillDir, { recursive: true, force: true });
      }

      // Reset configs.json back to clean placeholder after test
      ensureBundledChromiumExtensionsPrepared('');

      // Verify syncWorkerOmoExtensionSettingsState resets Local Extension Settings only when key hash changes
      const tmpOmoSync = fs.mkdtempSync(path.join(os.tmpdir(), 'rage-omo-hash-'));
      try {
        const lesFile = path.join(tmpOmoSync, 'Default', 'Local Extension Settings', 'ext', 'a.log');
        fs.mkdirSync(path.dirname(lesFile), { recursive: true });
        fs.writeFileSync(lesFile, 'old', 'utf8');
        syncWorkerOmoExtensionSettingsState(tmpOmoSync, 'hash_v1');
        expect(fs.existsSync(lesFile)).toBe(false);

        fs.mkdirSync(path.dirname(lesFile), { recursive: true });
        fs.writeFileSync(lesFile, 'kept', 'utf8');
        syncWorkerOmoExtensionSettingsState(tmpOmoSync, 'hash_v1');
        expect(fs.existsSync(lesFile)).toBe(true);

        syncWorkerOmoExtensionSettingsState(tmpOmoSync, 'hash_v2');
        expect(fs.existsSync(lesFile)).toBe(false);
      } finally {
        fs.rmSync(tmpOmoSync, { recursive: true, force: true });
      }
    });

    it('pushes Accounts Vault entries to WSRB folder, auto-deletes accepted accounts, and preserves rejected accounts', async () => {
      // Verify line formatter
      expect(
        formatWsrbAccountLine({
          username: 'userA',
          password: 'pass:123',
          cookie: '_|WARNING:-DO-NOT-SHARE-THIS.|_abc12345678901234567890',
          format: 'USER_PASS_COOKIE',
        })
      ).toBe('userA:pass:123:_|WARNING:-DO-NOT-SHARE-THIS.|_abc12345678901234567890');
      expect(
        formatWsrbAccountLine({
          username: 'userA',
          password: 'pass123',
          cookie: '_|WARNING:-DO-NOT-SHARE-THIS.|_abc12345678901234567890',
          format: 'USER_COOKIE',
        })
      ).toBe('userA:_|WARNING:-DO-NOT-SHARE-THIS.|_abc12345678901234567890');

      // Spin up local mock WSRB API server
      const receivedAuthHeaders: string[] = [];
      let receivedLines: string[] = [];
      let simulatePasswordSetupErr = false;

      const mockWsrb = http.createServer((req, res) => {
        receivedAuthHeaders.push(String(req.headers.authorization || ''));
        if (req.method === 'GET' && req.url === '/api/v1/folders') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              items: [
                {
                  id: 77,
                  name: 'Blox Fruits Main',
                  kind: 'farm',
                  game: 'Blox Fruits',
                  counts: { total: 12, running: 10, waiting: 2 },
                },
                {
                  id: 88,
                  name: 'Spares Pool',
                  kind: 'pool',
                  game: null,
                  counts: { total: 5, running: 0, waiting: 0 },
                },
              ],
            })
          );
          return;
        }
        if (req.method === 'GET' && req.url === '/api/v1/capacity') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ account_limit: { current: 17, limit: 100, remaining: 83 } }));
          return;
        }
        if (req.method === 'POST' && req.url === '/api/v1/folders/77/accounts') {
          let raw = '';
          req.on('data', (c) => {
            raw += c;
          });
          req.on('end', () => {
            const parsed = JSON.parse(raw || '{}') as { lines?: string[] };
            receivedLines = parsed.lines ?? [];
            if (simulatePasswordSetupErr) {
              res.writeHead(409, { 'Content-Type': 'application/json' });
              res.end(
                JSON.stringify({
                  error: {
                    code: 'password_setup_required',
                    message: 'Set up an account key first',
                  },
                })
              );
              return;
            }
            // Line 1 added, Line 2 duplicate(yours), Line 3 rejected(over your account limit)
            res.writeHead(201, { 'Content-Type': 'application/json' });
            res.end(
              JSON.stringify({
                added: [{ id: 1001, label: 'wsrb_acc_1', folder: 77 }],
                duplicates: [{ line: 2, kind: 'yours', account: 1002, folder: 77 }],
                rejected: [{ line: 3, reason: 'over your account limit' }],
                waiting: 1,
                account_limit: { current: 18, limit: 100, remaining: 82 },
              })
            );
          });
          return;
        }
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { code: 'not_found', message: 'Not found' } }));
      });

      await new Promise<void>((resolve) => mockWsrb.listen(0, '127.0.0.1', resolve));
      const mockPort = (mockWsrb.address() as any).port;
      const mockBaseUrl = `http://127.0.0.1:${mockPort}/api/v1`;

      try {
        const agent = request.agent(app);
        const loginRes = await agent
          .post('/api/v1/auth/login')
          .send({ username: 'admin', password: 'Admin@RobloxEngine2026!' });
        expect(loginRes.status).toBe(200);
        const csrfToken = loginRes.body.data.csrfToken as string;

        // Seed 3 accounts in Accounts Vault with valid cookies via real BulkToolsService Vault import
        const seedLines = [1, 2, 3].map(
          (i) =>
            `wsrb_acc_${i}:WsrbPass#${i}:_|WARNING:-DO-NOT-SHARE-THIS.--Sharing-this-will-allow-someone-to-log-in.|_WSRBCOOKIE000000${i}`
        );
        const imp = await BulkToolsService.bulkImportAccounts({
          target: 'ACCOUNTS_VAULT',
          lines: seedLines,
          category: 'STANDARD',
        });
        expect(imp.importedCount).toBe(3);
        const seededRows = db.raw
          .prepare(
            `SELECT id, roblox_username FROM accounts WHERE roblox_username IN ('wsrb_acc_1', 'wsrb_acc_2', 'wsrb_acc_3') ORDER BY roblox_username ASC`
          )
          .all() as Array<{ id: string; roblox_username: string }>;
        const createdIds = seededRows.map((r) => r.id);
        expect(createdIds).toHaveLength(3);

        // 1) Save encrypted config & list folders
        const cfgRes = await agent
          .put('/api/v1/wsrb-sync/config')
          .set('X-CSRF-Token', csrfToken)
          .send({
            enabled: false,
            apiBaseUrl: mockBaseUrl,
            apiKey: 'ws_live_TestSecretKey1234567890abcdef',
            folderId: 77,
            folderName: 'Blox Fruits Main',
            folderKind: 'farm',
            intervalMinutes: 5,
            maxAccountsPerRun: 50,
            lineFormat: 'USER_PASS_COOKIE',
            proxyMode: 'auto',
            startOnImport: true,
            order: 'oldest',
            deleteLocalAfterPush: true,
          });
        expect(cfgRes.status).toBe(200);
        expect(cfgRes.body.data.hasApiKey).toBe(true);
        expect(cfgRes.body.data.apiKeyHint).toContain('ws_live_');
        expect(JSON.stringify(cfgRes.body)).not.toContain('TestSecretKey1234567890abcdef');

        const foldersRes = await agent
          .post('/api/v1/wsrb-sync/folders')
          .set('X-CSRF-Token', csrfToken)
          .send({});
        expect(foldersRes.status).toBe(200);
        expect(foldersRes.body.data.ok).toBe(true);
        expect(foldersRes.body.data.folders).toHaveLength(2);
        expect(foldersRes.body.data.folders[0].name).toBe('Blox Fruits Main');
        expect(foldersRes.body.data.accountLimit?.limit).toBe(100);
        expect(receivedAuthHeaders[0]).toBe('Bearer ws_live_TestSecretKey1234567890abcdef');

        // 2) Test 409 password_setup_required preserves ALL 3 accounts
        simulatePasswordSetupErr = true;
        const errPushRes = await agent
          .post('/api/v1/wsrb-sync/push-now')
          .set('X-CSRF-Token', csrfToken)
          .send({});
        expect(errPushRes.status).toBe(200);
        expect(errPushRes.body.data.ok).toBe(false);
        expect(errPushRes.body.data.deletedLocalCount).toBe(0);
        expect(errPushRes.body.data.error).toContain('password_setup_required');

        // 3) Test normal push: line 1 added + line 2 dup -> auto-deleted; line 3 rejected -> preserved in Vault!
        simulatePasswordSetupErr = false;
        const pushRes = await agent
          .post('/api/v1/wsrb-sync/push-now')
          .set('X-CSRF-Token', csrfToken)
          .send({});
        expect(pushRes.status).toBe(200);
        expect(pushRes.body.data.ok).toBe(true);
        expect(receivedLines).toHaveLength(3);
        expect(receivedLines[0]).toContain('wsrb_acc_1:WsrbPass#1:_|WARNING:');
        expect(pushRes.body.data.addedCount).toBe(1);
        expect(pushRes.body.data.duplicateCount).toBe(1);
        expect(pushRes.body.data.rejectedCount).toBe(1);
        expect(pushRes.body.data.deletedLocalCount).toBe(2);

        // Verify in DB: acc1 & acc2 soft-deleted, acc3 still active!
        const rowsAfter = db.raw
          .prepare(`SELECT id, roblox_username, deleted_at FROM accounts WHERE id IN (?, ?, ?)`)
          .all(createdIds[0], createdIds[1], createdIds[2]) as Array<{
          id: string;
          roblox_username: string;
          deleted_at: string | null;
        }>;
        const byUser = new Map(rowsAfter.map((r) => [r.roblox_username, r.deleted_at]));
        expect(byUser.get('wsrb_acc_1')).not.toBeNull();
        expect(byUser.get('wsrb_acc_2')).not.toBeNull();
        expect(byUser.get('wsrb_acc_3')).toBeNull();
      } finally {
        WsrbSyncService.stopScheduler();
        await new Promise<void>((resolve) => mockWsrb.close(() => resolve()));
      }
    });

    it('maximizes proxy data-saver across Chromium MV3 DNR, static cache retention, cache2 seeding, OCSP/telemetry blocking, and hedged exit-IP', async () => {
      // 1) wipeChromiumHistoryKeepExtensions retains Cache/Code Cache/GPUCache when keepStaticHttpCache=true
      const tmpChromProf = fs.mkdtempSync(path.join(os.tmpdir(), 'rage-chrom-cache-keep-'));
      try {
        const defDir = path.join(tmpChromProf, 'Default');
        fs.mkdirSync(path.join(defDir, 'Network'), { recursive: true });
        fs.mkdirSync(path.join(defDir, 'Cache'), { recursive: true });
        fs.mkdirSync(path.join(defDir, 'Code Cache'), { recursive: true });
        fs.mkdirSync(path.join(defDir, 'GPUCache'), { recursive: true });
        fs.mkdirSync(path.join(defDir, 'Local Storage'), { recursive: true });
        fs.mkdirSync(path.join(defDir, 'IndexedDB'), { recursive: true });
        fs.mkdirSync(path.join(defDir, 'Service Worker'), { recursive: true });
        fs.mkdirSync(path.join(defDir, 'DIPS'), { recursive: true });
        fs.writeFileSync(path.join(defDir, 'History'), 'hist', 'utf8');
        fs.writeFileSync(path.join(defDir, 'Cookies'), 'ck', 'utf8');
        fs.writeFileSync(path.join(defDir, 'Network', 'Cookies'), 'net-ck', 'utf8');
        fs.writeFileSync(path.join(defDir, 'Cache', 'f_0001'), 'static-bundle', 'utf8');
        fs.writeFileSync(path.join(defDir, 'Code Cache', 'js_0001'), 'bytecode', 'utf8');

        wipeChromiumHistoryKeepExtensions(tmpChromProf, { keepStaticHttpCache: true });

        expect(fs.existsSync(path.join(defDir, 'History'))).toBe(false);
        expect(fs.existsSync(path.join(defDir, 'Cookies'))).toBe(false);
        expect(fs.existsSync(path.join(defDir, 'Network', 'Cookies'))).toBe(false);
        expect(fs.existsSync(path.join(defDir, 'Local Storage'))).toBe(false);
        expect(fs.existsSync(path.join(defDir, 'IndexedDB'))).toBe(false);
        expect(fs.existsSync(path.join(defDir, 'Service Worker'))).toBe(false);
        expect(fs.existsSync(path.join(defDir, 'DIPS'))).toBe(false);
        expect(fs.existsSync(path.join(defDir, 'Cache', 'f_0001'))).toBe(true);
        expect(fs.existsSync(path.join(defDir, 'Code Cache', 'js_0001'))).toBe(true);
        expect(fs.existsSync(path.join(defDir, 'GPUCache'))).toBe(true);

        // Without keepStaticHttpCache, Cache & Code Cache are wiped
        wipeChromiumHistoryKeepExtensions(tmpChromProf);
        expect(fs.existsSync(path.join(defDir, 'Cache'))).toBe(false);
        expect(fs.existsSync(path.join(defDir, 'Code Cache'))).toBe(false);
      } finally {
        fs.rmSync(tmpChromProf, { recursive: true, force: true });
      }

      // 2) Chromium MV3 RAGE addon: declarativeNetRequest rules.json + /home session rule 9001 when ON, clean when OFF
      const chromOnDir = ensureChromiumRageAutofillAddon('http://127.0.0.1:4000', 31, true);
      try {
        const mfOn = JSON.parse(fs.readFileSync(path.join(chromOnDir, 'manifest.json'), 'utf8'));
        expect(mfOn.permissions).toContain('declarativeNetRequest');
        expect(mfOn.declarative_net_request?.rule_resources?.[0]?.path).toBe('rules.json');
        const rules = JSON.parse(fs.readFileSync(path.join(chromOnDir, 'rules.json'), 'utf8')) as Array<any>;
        expect(rules).toHaveLength(2);
        expect(rules[0].action?.type).toBe('redirect');
        expect(rules[0].condition?.requestDomains).toContain('images.rbxcdn.com');
        expect(rules[0].condition?.resourceTypes).toEqual(['image', 'media']);
        expect(rules[1].action?.type).toBe('modifyHeaders');
        expect(rules[1].action?.requestHeaders?.map((h: any) => h.header)).toContain('if-none-match');
        expect(rules[1].action?.responseHeaders?.map((h: any) => h.header)).toContain('etag');
        expect(rules[1].condition?.excludedRequestDomains).toContain('cdn.foundation.roblox.com');

        const bgOn = fs.readFileSync(path.join(chromOnDir, 'background.js'), 'utf8');
        expect(bgOn).toContain('const STRIP_DECORATIVE_MEDIA = true;');
        expect(bgOn).toContain('updateSessionRules');
        expect(bgOn).toContain('id: 9001');
        expect(() => new Function('chrome', 'fetch', 'AbortController', bgOn)).not.toThrow();

        // Switching same worker to OFF removes declarative_net_request and rules.json
        ensureChromiumRageAutofillAddon('http://127.0.0.1:4000', 31, false);
        const mfOff = JSON.parse(fs.readFileSync(path.join(chromOnDir, 'manifest.json'), 'utf8'));
        expect(mfOff.permissions).toEqual(['cookies']);
        expect(mfOff.declarative_net_request).toBeUndefined();
        expect(fs.existsSync(path.join(chromOnDir, 'rules.json'))).toBe(false);
        const bgOff = fs.readFileSync(path.join(chromOnDir, 'background.js'), 'utf8');
        expect(bgOff).toContain('const STRIP_DECORATIVE_MEDIA = false;');
        expect(() => new Function('chrome', 'fetch', 'AbortController', bgOff)).not.toThrow();
      } finally {
        fs.rmSync(chromOnDir, { recursive: true, force: true });
      }

      // 3) Camoufox built-in addon has pre-proxy /home webRequest short-circuit guarded by liveCk
      const camHomeDir = ensureCamoufoxRageAutofillAddon('http://127.0.0.1:4000', 32, true);
      try {
        const camBg = fs.readFileSync(path.join(camHomeDir, 'background.js'), 'utf8');
        expect(camBg).toContain('webrequest_home_halt');
        expect(camBg).toContain("return { redirectUrl: 'about:blank' };");
        expect(camBg).toContain('*://www.roblox.com/home*');
        expect(() => new Function('browser', 'fetch', camBg)).not.toThrow();
      } finally {
        fs.rmSync(camHomeDir, { recursive: true, force: true });
      }

      // 4) Cross-worker static CDN cache2 harvest & seed (allows js/css/foundation/fonts; rejects arkose/px/www/roblox.cn/Set-Cookie)
      const tmpCacheRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'rage-cache2-seed-'));
      try {
        const warmProf = path.join(tmpCacheRoot, 'warm_worker');
        const coldProf = path.join(tmpCacheRoot, 'cold_worker');
        const seedRoot = path.join(tmpCacheRoot, 'shared_seed');
        const warmEntries = path.join(warmProf, 'cache2', 'entries');
        fs.mkdirSync(warmEntries, { recursive: true });

        const makeCacheEntry = (name: string, urlKey: string, extraMeta = '') => {
          const payload = Buffer.alloc(400, 0x41);
          const tail = Buffer.from(`\x00O^partitionKey=1:${urlKey}\x00${extraMeta}`, 'latin1');
          fs.writeFileSync(path.join(warmEntries, name), Buffer.concat([payload, tail]));
        };

        makeCacheEntry('HASH_JS_OK', 'https://js.rbxcdn.com/app.bundle.js');
        makeCacheEntry('HASH_CSS_OK', 'https://css.rbxcdn.com/main.css');
        makeCacheEntry('HASH_FOUNDATION_OK', 'https://cdn.foundation.roblox.com/foundation.js');
        makeCacheEntry('HASH_FONT_OK', 'https://fonts.gstatic.com/s/inter.woff2');
        makeCacheEntry('HASH_SETCOOKIE_REJECT', 'https://js.rbxcdn.com/bad.js', 'set-cookie: track=1');
        makeCacheEntry('HASH_ARKOSE_REJECT', 'https://roblox-api.arkoselabs.com/fc/api.js');
        makeCacheEntry('HASH_PX_REJECT', 'https://client.px-cloud.net/init.js');
        makeCacheEntry('HASH_WWW_REJECT', 'https://www.roblox.com/CreateAccount');
        makeCacheEntry('HASH_CN_REJECT', 'https://www.roblox.cn/home');

        const harvested = await harvestSafeStaticCache2EntriesAsync(warmProf, 'camoufox', seedRoot);
        expect(harvested).toBe(4);

        const seedEntriesDir = path.join(seedRoot, 'camoufox', 'entries');
        expect(fs.existsSync(path.join(seedEntriesDir, 'HASH_JS_OK'))).toBe(true);
        expect(fs.existsSync(path.join(seedEntriesDir, 'HASH_CSS_OK'))).toBe(true);
        expect(fs.existsSync(path.join(seedEntriesDir, 'HASH_FOUNDATION_OK'))).toBe(true);
        expect(fs.existsSync(path.join(seedEntriesDir, 'HASH_FONT_OK'))).toBe(true);
        expect(fs.existsSync(path.join(seedEntriesDir, 'HASH_SETCOOKIE_REJECT'))).toBe(false);
        expect(fs.existsSync(path.join(seedEntriesDir, 'HASH_ARKOSE_REJECT'))).toBe(false);
        expect(fs.existsSync(path.join(seedEntriesDir, 'HASH_PX_REJECT'))).toBe(false);
        expect(fs.existsSync(path.join(seedEntriesDir, 'HASH_WWW_REJECT'))).toBe(false);
        expect(fs.existsSync(path.join(seedEntriesDir, 'HASH_CN_REJECT'))).toBe(false);

        fs.mkdirSync(path.join(coldProf, 'cache2'), { recursive: true });
        fs.writeFileSync(path.join(coldProf, 'cache2', 'index'), 'old-idx', 'utf8');
        const seeded = await seedWorkerStaticCache2IfColdAsync(coldProf, 'camoufox', seedRoot);
        expect(seeded).toBe(4);
        expect(fs.existsSync(path.join(coldProf, 'cache2', 'entries', 'HASH_JS_OK'))).toBe(true);
        expect(fs.existsSync(path.join(coldProf, 'cache2', 'index'))).toBe(false);
      } finally {
        fs.rmSync(tmpCacheRoot, { recursive: true, force: true });
      }

      // 5) New OCSP/CRL & non-signup telemetry hosts blocked when dataSaver=true, bypassed when dataSaver=false
      for (const h of [
        'ocsp.digicert.com',
        'r3.o.lencr.org',
        'ephemeralcounters.api.roblox.com',
        'ads.roblox.com',
        'componentupdater.googleapis.com',
      ]) {
        expect(isBlockedByDataSaver(h, { dataSaver: true })).toBe(true);
        expect(isBlockedByDataSaver(h, { dataSaver: false })).toBe(false);
      }

      // 6) buildFirefoxDataSaverPrefs(true) disables OCSP & sets max_entry_size=8192
      const ffSaverPrefs = buildFirefoxDataSaverPrefs(true);
      expect(ffSaverPrefs).toContain('user_pref("security.OCSP.enabled", 0);');
      expect(ffSaverPrefs).toContain('user_pref("browser.cache.disk.max_entry_size", 8192);');

      // 7) resolveProxyExitIp sends only 1 request when primary responds fast (<100ms)
      let fastProxyHitCount = 0;
      const singleHitProxy = http.createServer((_req, res) => {
        fastProxyHitCount++;
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end('198.51.100.77\n');
      });
      await new Promise<void>((resolve) => singleHitProxy.listen(0, '127.0.0.1', () => resolve()));
      try {
        const sAddr = singleHitProxy.address();
        const sPort = typeof sAddr === 'object' && sAddr ? sAddr.port : 0;
        const resolvedIp = await resolveProxyExitIp(`http://127.0.0.1:${sPort}`, 3000);
        expect(resolvedIp).toBe('198.51.100.77');
        await new Promise((r) => setTimeout(r, 450));
        expect(fastProxyHitCount).toBe(1);
      } finally {
        await new Promise<void>((resolve) => singleHitProxy.close(() => resolve()));
      }
    });

    it('searches accounts across username, userId, notes (including NULL notes), and tags without SQLite DQS double-quote errors', async () => {
      AccountService.createAccount({
        robloxUsername: 'SearchAlphaUser',
        robloxUserId: '55512345',
        notes: null,
        tags: ['farm-bf'],
      });
      AccountService.createAccount({
        robloxUsername: 'SearchBetaUser',
        robloxUserId: null,
        notes: 'Akun spesial hasil batch malam',
        tags: ['vip-stock'],
      });

      const byName = AccountService.listAccounts({ search: 'alphauser' });
      expect(byName.total).toBe(1);
      expect(byName.items[0].robloxUsername).toBe('SearchAlphaUser');

      const byUserId = AccountService.listAccounts({ search: '555123' });
      expect(byUserId.total).toBe(1);
      expect(byUserId.items[0].robloxUsername).toBe('SearchAlphaUser');

      const byNotes = AccountService.listAccounts({ search: 'batch malam' });
      expect(byNotes.total).toBe(1);
      expect(byNotes.items[0].robloxUsername).toBe('SearchBetaUser');

      const byTag = AccountService.listAccounts({ search: 'farm-bf' });
      expect(byTag.total).toBe(1);
      expect(byTag.items[0].robloxUsername).toBe('SearchAlphaUser');

      const loginRes = await request(app).post('/api/v1/auth/login').send({
        username: 'admin',
        password: 'Admin@RobloxEngine2026!',
      });
      expect(loginRes.status).toBe(200);
      const token = loginRes.body.data.token as string;

      const apiSearchRes = await request(app)
        .get('/api/v1/accounts?search=SearchBeta&limit=500')
        .set('Authorization', `Bearer ${token}`);
      expect(apiSearchRes.status).toBe(200);
      expect(apiSearchRes.body.meta.total).toBe(1);
      expect(apiSearchRes.body.meta.limit).toBe(500);
      expect(apiSearchRes.body.data[0].robloxUsername).toBe('SearchBetaUser');
    });

    it('supports CHROME_MANUAL (Google Chrome Utama Persistent Loop) extension generation, boot route, and webhook/cookie signal capture', async () => {
      const {
        ensureChromeMainAutofillExtension,
        registerChromeMainBootToken,
        markChromeMainBootTokenReady,
      } = await import('../src/server/services/chromeMainManualService.js');

      // 1) Adapted friend's extension generates valid MV3 scripts (signup-home, auto-content, result-tracker, background, DNR rules)
      const extDir = ensureChromeMainAutofillExtension('http://127.0.0.1:4000', 19, {
        stripDecorativeMedia: true,
      });
      try {
        const mf = JSON.parse(fs.readFileSync(path.join(extDir, 'manifest.json'), 'utf8'));
        expect(mf.manifest_version).toBe(3);
        expect(String(mf.name)).toContain('Roblox Form Autofill');
        expect(mf.permissions).toContain('cookies');
        expect(mf.permissions).toContain('declarativeNetRequest');
        expect(mf.host_permissions).toContain('<all_urls>');
        expect(mf.declarative_net_request?.rule_resources?.[0]?.path).toBe('rules.json');
        const rulesCode = fs.readFileSync(path.join(extDir, 'rules.json'), 'utf8');
        expect(rulesCode).toContain('thumbnails.roblox.com');
        expect(rulesCode).toContain('if-none-match');

        const bgCode = fs.readFileSync(path.join(extDir, 'background.js'), 'utf8');
        expect(bgCode).toContain('activateHomeShortCircuitRule');
        expect(bgCode).toContain('chrome.cookies.onChanged');
        const autoCode = fs.readFileSync(path.join(extDir, 'auto-content.js'), 'utf8');
        const trackerCode = fs.readFileSync(path.join(extDir, 'result-tracker.js'), 'utf8');
        const signupHomeCode = fs.readFileSync(path.join(extDir, 'signup-home.js'), 'utf8');
        const bootCode = fs.readFileSync(path.join(extDir, 'boot-capture.js'), 'utf8');

        expect(bgCode).toContain('const PINNED_WORKER_ID = 19;');
        expect(bgCode).toContain('clearLocalSession');
        expect(bgCode).toContain('waitForNextRageCandidate');
        expect(bgCode).not.toContain('/v2/logout');
        expect(autoCode).toContain('ensureBirthday');
        expect(autoCode).toContain('fillRoblox');
        expect(autoCode).toContain('runSingleStepModalFlow');
        expect(autoCode).toContain('tryClickLandingCreateAccountBtn');
        expect(autoCode).toContain('isSingleStepModalReady');
        expect(autoCode).toContain('runV2MultiStepFlow');
        expect(autoCode).toContain('findV2ContinueButton');
        expect(autoCode).toContain('findV2AddPasswordButton');
        expect(autoCode).toContain('signup-v2-add-auth-method-panel');
        expect(trackerCode).toContain('autoClickSignup');
        expect(trackerCode).toContain('isV2Submitted');
        expect(trackerCode).toContain('getConfiguredSignupUrl');
        expect(trackerCode).toContain('https://www.roblox.com/');
        expect(signupHomeCode).not.toContain("location.replace('https://www.roblox.com/CreateAccount')");

        expect(() => new Function('chrome', 'fetch', 'AbortController', bgCode)).not.toThrow();
        expect(() => new Function('chrome', autoCode)).not.toThrow();
        expect(() => new Function('chrome', trackerCode)).not.toThrow();
        expect(() => new Function(signupHomeCode)).not.toThrow();
        expect(() => new Function('chrome', bootCode)).not.toThrow();
      } finally {
        fs.rmSync(extDir, { recursive: true, force: true });
      }

      // 2) Boot route sets rage_worker_id cookie and supports bootToken readiness handshake
      const bootRes = await request(app).get('/api/v1/registration/chrome-main-boot?workerId=4');
      expect(bootRes.status).toBe(200);
      expect(bootRes.headers['set-cookie']?.some((c: string) => c.includes('rage_worker_id=4'))).toBe(true);
      expect(bootRes.text).toContain('https://www.roblox.com/');
      expect(bootRes.text).not.toContain('https://www.roblox.com/CreateAccount');

      const bootCreateRes = await request(app).get(
        '/api/v1/registration/chrome-main-boot?workerId=4&signupMode=CREATE_ACCOUNT'
      );
      expect(bootCreateRes.status).toBe(200);
      expect(bootCreateRes.text).toContain('https://www.roblox.com/CreateAccount');

      const bootToken = registerChromeMainBootToken();
      const pendingRes = await request(app).get(
        `/api/v1/registration/chrome-main-boot?checkReady=1&bootToken=${bootToken}`
      );
      expect(pendingRes.status).toBe(200);
      expect(pendingRes.body.data.ready).toBe(false);

      const waitHtmlRes = await request(app).get(
        `/api/v1/registration/chrome-main-boot?workerId=4&bootToken=${bootToken}`
      );
      expect(waitHtmlRes.status).toBe(200);
      expect(waitHtmlRes.text).toContain(`checkReady=1&bootToken=${bootToken}`);

      markChromeMainBootTokenReady(bootToken);
      const readyRes = await request(app).get(
        `/api/v1/registration/chrome-main-boot?checkReady=1&bootToken=${bootToken}`
      );
      expect(readyRes.status).toBe(200);
      expect(readyRes.body.data.ready).toBe(true);

      // 3) Compatible webhook endpoint receives "username:password:cookie" and populates manualCapturedCookies
      const sinceMs = Date.now();
      const sampleCookie = '_|WARNING:-DO-NOT-SHARE-THIS|--ChromeManualPersistentTestCookie123456';
      const whRes = await request(app)
        .post('/api/v1/registration/chrome-extension-webhook')
        .send({
          workerId: 4,
          content: `ChromePersistUser:StrongPass#2026:${sampleCookie}`,
        });
      expect(whRes.status).toBe(200);
      expect(whRes.body.data.accepted).toBe(true);
      expect(whRes.body.data.workerId).toBe(4);
      expect(whRes.body.data.username).toBe('ChromePersistUser');

      const rec = BrowserAssistService.consumeManualCapturedCookieRecord(4, sinceMs);
      expect(rec?.cookie).toBe(sampleCookie);
      expect(rec?.robloxUsername).toBe('ChromePersistUser');
      expect(rec?.password).toBe('StrongPass#2026');

      // 4) Variant resolution supports CHROME_MANUAL & EDGE_MANUAL (100% parity)
      expect(BrowserAssistService.resolveWorkerBrowserVariant('CHROME_MANUAL', 1)).toBe('CHROME_MANUAL');
      expect(BrowserAssistService.resolveWorkerBrowserVariant('EDGE_MANUAL', 2)).toBe('EDGE_MANUAL');
      const { getChromeMainTemplateDir } = await import(
        '../src/server/services/chromeMainManualService.js'
      );
      expect(path.basename(getChromeMainTemplateDir('/tmp/profiles', 'CHROME'))).toBe('chrome_main_template');
      expect(path.basename(getChromeMainTemplateDir('/tmp/profiles', 'EDGE'))).toBe('edge_main_template');

      // 5) Full clone from Chrome Utama copies History, Bookmarks, Cookies & Extensions, skips lock/GPUCache,
      //    and NEVER overwrites or deletes worker History on subsequent syncs
      const { cloneChromeMainProfileToWorker } = await import(
        '../src/server/services/chromeMainManualService.js'
      );
      const osMod = await import('node:os');
      const tmpRoot = fs.mkdtempSync(path.join(osMod.tmpdir(), 'rage-chrome-clone-test-'));
      try {
        const srcUserData = path.join(tmpRoot, 'ChromeMain');
        const srcDefault = path.join(srcUserData, 'Default');
        const workerDir = path.join(tmpRoot, 'worker_1');
        fs.mkdirSync(path.join(srcDefault, 'Network'), { recursive: true });
        fs.mkdirSync(path.join(srcDefault, 'Extensions', 'ext1', '1.0'), { recursive: true });
        fs.mkdirSync(path.join(srcDefault, 'GPUCache'), { recursive: true });
        fs.writeFileSync(path.join(srcUserData, 'Local State'), '{"os_crypt":{}}', 'utf8');
        fs.writeFileSync(path.join(srcDefault, 'History'), 'MAIN_CHROME_HISTORY_SQLITE', 'utf8');
        fs.writeFileSync(path.join(srcDefault, 'Secure Preferences'), '{"extensions":{"settings":{"omo":{"state":1}}}}', 'utf8');
        fs.writeFileSync(path.join(srcDefault, 'Bookmarks'), '{"roots":{}}', 'utf8');
        fs.writeFileSync(path.join(srcDefault, 'Visited Links'), 'VISITED_LINKS_BLOB', 'utf8');
        fs.writeFileSync(path.join(srcDefault, 'Network', 'Cookies'), 'MAIN_COOKIES_DB', 'utf8');
        fs.writeFileSync(path.join(srcDefault, 'Extensions', 'ext1', '1.0', 'manifest.json'), '{"name":"Ext1"}', 'utf8');
        fs.writeFileSync(path.join(srcDefault, 'SingletonLock'), 'LOCKED', 'utf8');
        fs.writeFileSync(path.join(srcDefault, 'GPUCache', 'data_0'), 'GPU_BLOB', 'utf8');

        const firstClone = cloneChromeMainProfileToWorker({
          sourceUserDataDir: srcUserData,
          sourceProfileDir: srcDefault,
          workerProfileDir: workerDir,
          syncExtensionsOnlyIfAlreadyCloned: true,
        });
        expect(firstClone.cloned).toBe(true);
        expect(fs.readFileSync(path.join(workerDir, 'Local State'), 'utf8')).toBe('{"os_crypt":{}}');
        expect(fs.readFileSync(path.join(workerDir, 'Default', 'History'), 'utf8')).toBe('MAIN_CHROME_HISTORY_SQLITE');
        expect(fs.readFileSync(path.join(workerDir, 'Default', 'Bookmarks'), 'utf8')).toBe('{"roots":{}}');
        expect(fs.readFileSync(path.join(workerDir, 'Default', 'Network', 'Cookies'), 'utf8')).toBe('MAIN_COOKIES_DB');
        expect(fs.existsSync(path.join(workerDir, 'Default', 'Extensions', 'ext1', '1.0', 'manifest.json'))).toBe(true);
        expect(fs.existsSync(path.join(workerDir, 'Default', 'SingletonLock'))).toBe(false);
        expect(fs.existsSync(path.join(workerDir, 'Default', 'GPUCache'))).toBe(false);

        // Simulate worker accumulating its own browsing history + static HTTP Cache + Chrome 158 stripping Secure Preferences + Chrome Utama adding a new extension
        fs.writeFileSync(path.join(workerDir, 'Default', 'History'), 'WORKER_ACCUMULATED_HISTORY_V2', 'utf8');
        fs.mkdirSync(path.join(workerDir, 'Default', 'Cache'), { recursive: true });
        fs.writeFileSync(path.join(workerDir, 'Default', 'Cache', 'cached_bundle.js'), 'STATIC_RBXCDN_CACHE', 'utf8');
        fs.writeFileSync(path.join(workerDir, 'Default', 'Secure Preferences'), '{"extensions":{"settings":{"omo":{}}}}', 'utf8');
        fs.mkdirSync(path.join(srcDefault, 'Extensions', 'ext2', '2.0'), { recursive: true });
        fs.writeFileSync(path.join(srcDefault, 'Extensions', 'ext2', '2.0', 'manifest.json'), '{"name":"Ext2"}', 'utf8');

        // Default resetWorkerHistory=true wipes worker's accumulated history & re-clones fresh from Chrome Utama while preserving static HTTP Cache!
        const secondSync = cloneChromeMainProfileToWorker({
          sourceUserDataDir: srcUserData,
          sourceProfileDir: srcDefault,
          workerProfileDir: workerDir,
          resetWorkerHistory: true,
        });
        expect(secondSync.cloned).toBe(true);
        expect(fs.readFileSync(path.join(workerDir, 'Default', 'History'), 'utf8')).toBe('MAIN_CHROME_HISTORY_SQLITE');
        expect(fs.readFileSync(path.join(workerDir, 'Default', 'Cache', 'cached_bundle.js'), 'utf8')).toBe('STATIC_RBXCDN_CACHE');
        expect(fs.readFileSync(path.join(workerDir, 'Default', 'Secure Preferences'), 'utf8')).toContain('"state":1');
        expect(fs.existsSync(path.join(workerDir, 'Default', 'Extensions', 'ext2', '2.0', 'manifest.json'))).toBe(true);
      } finally {
        fs.rmSync(tmpRoot, { recursive: true, force: true });
      }
    });

    it('supports PUR_BROWSER Local API lifecycle (status, create, start CDP, stop, hard-delete & loopback validation)', async () => {
      const httpMod = await import('node:http');
      const {
        checkPurBrowserStatus,
        createPurBrowserProfile,
        startPurBrowserProfile,
        stopPurBrowserProfile,
        deletePurBrowserProfile,
        extractWritablePurProfileSettings,
        loadPurBrowserTemplateSettings,
        resolvePurBrowserProfileByQuery,
        updatePurBrowserProfile,
        normalizePurBrowserApiUrl,
      } = await import('../src/server/services/purBrowserService.js');

      expect(BrowserAssistService.resolveWorkerBrowserVariant('PUR_BROWSER', 1)).toBe('PUR_BROWSER');
      expect(() => normalizePurBrowserApiUrl('https://evil.example.com:50325')).toThrow();
      expect(normalizePurBrowserApiUrl('http://127.0.0.1:50325/')).toBe('http://127.0.0.1:50325');

      const seenCalls: Array<{ method: string; url: string; apiKey?: string; body?: string }> = [];
      const mockServer = httpMod.createServer((req, res) => {
        let body = '';
        req.on('data', (c) => {
          body += c.toString();
        });
        req.on('end', () => {
          const url = req.url || '';
          seenCalls.push({
            method: req.method || 'GET',
            url,
            apiKey: String(req.headers['x-api-key'] || ''),
            body,
          });
          res.setHeader('Content-Type', 'application/json');
          if (url === '/api/v1/status') {
            res.end(JSON.stringify({ success: true, data: { version: '1.0.0', running: true } }));
            return;
          }
          if (url === '/api/v1/browsers/versions') {
            res.end(JSON.stringify({ success: true, data: { chromium: ['153.0.8010.52'] } }));
            return;
          }
          if (url.startsWith('/api/v1/profiles?')) {
            res.end(
              JSON.stringify({
                success: true,
                data: {
                  total: 2,
                  items: [
                    { id: 'pur_prof_01', name: 'Profile 1', group_id: 'Main' },
                    { id: 'pur_prof_10', name: 'Profile 10', group_id: 'Main', serial_number: 10 },
                  ],
                },
              })
            );
            return;
          }
          if (url === '/api/v1/profiles/pur_prof_01' && req.method === 'GET') {
            res.end(
              JSON.stringify({
                success: true,
                data: {
                  id: 'pur_prof_01',
                  name: 'Profile 1',
                  group_id: 'Default',
                  browser: { name: 'chrome', version: '156' },
                  engine_version: '156.0.8078.12',
                  startup_urls: '',
                  fingerprint: {
                    seed: 1918506015,
                    os_type: 2,
                    webrtc_mode: 1,
                    fixed_webrtc_public_ip: '',
                    canvas_mode: 1,
                    webgl_image_mode: 1,
                    audio_mode: 1,
                    client_rect_mode: 1,
                    geolocation_mode: 3,
                    timezone_base_on_ip: true,
                    timezone: 'Auto (theo proxy)',
                    fixed_language: 'en-US',
                    custom_user_agent: '',
                  },
                },
              })
            );
            return;
          }
          if (url === '/api/v1/profiles/update/pur_prof_10' && req.method === 'POST') {
            res.end(JSON.stringify({ success: true, data: { id: 'pur_prof_10' } }));
            return;
          }
          if (url === '/api/v1/profiles/create' && req.method === 'POST') {
            const parsed = JSON.parse(body || '{}');
            res.end(
              JSON.stringify({
                success: true,
                data: { id: 'pur_prof_99', name: parsed.name },
              })
            );
            return;
          }
          if (url === '/api/v1/profiles/start/pur_prof_99') {
            res.end(
              JSON.stringify({
                success: true,
                data: {
                  profile_id: 'pur_prof_99',
                  remote_debugging_port: 40444,
                  websocket_debugging_url: 'ws://127.0.0.1:40444/devtools/browser/test',
                },
              })
            );
            return;
          }
          if (url === '/api/v1/profiles/stop/pur_prof_99') {
            res.end(JSON.stringify({ success: true, data: null }));
            return;
          }
          if (url === '/api/v1/profiles/delete/pur_prof_99?mode=hard') {
            res.end(JSON.stringify({ success: true, data: null }));
            return;
          }
          res.statusCode = 404;
          res.end(JSON.stringify({ success: false, message: 'Not found' }));
        });
      });

      await new Promise<void>((resolve) => mockServer.listen(0, '127.0.0.1', () => resolve()));
      try {
        const addr = mockServer.address();
        const port = typeof addr === 'object' && addr ? addr.port : 0;
        const apiBaseUrl = `http://127.0.0.1:${port}`;
        const apiToken = 'secret-pur-token';

        const st = await checkPurBrowserStatus({ apiBaseUrl, apiToken });
        expect(st.reachable).toBe(true);
        expect(st.running).toBe(true);
        expect(st.version).toBe('1.0.0');
        expect(st.installedCores).toEqual(['153.0.8010.52']);
        expect(st.profileCount).toBe(2);
        expect(st.profiles?.length).toBe(2);

        const resolvedByNum = await resolvePurBrowserProfileByQuery({
          apiBaseUrl,
          apiToken,
          query: '10',
        });
        expect(resolvedByNum.match?.id).toBe('pur_prof_10');
        expect(resolvedByNum.match?.name).toBe('Profile 10');

        const resolvedByName = await resolvePurBrowserProfileByQuery({
          apiBaseUrl,
          apiToken,
          query: 'profile 10',
        });
        expect(resolvedByName.match?.id).toBe('pur_prof_10');

        await updatePurBrowserProfile({
          apiBaseUrl,
          apiToken,
          profileId: 'pur_prof_10',
          rawProxy: '127.0.0.1:52000',
        });
        expect(
          seenCalls.some(
            (c) =>
              c.url === '/api/v1/profiles/update/pur_prof_10' &&
              c.body?.includes('127.0.0.1:52000')
          )
        ).toBe(true);

        const tplLoaded = await loadPurBrowserTemplateSettings({
          apiBaseUrl,
          apiToken,
          templateQuery: 'Profile 1',
        });
        expect(tplLoaded.sourceProfileName).toBe('Profile 1');
        expect(tplLoaded.settings.os_type).toBe(2);
        expect(tplLoaded.settings.engine_version).toBe('156.0.8078.12');
        expect(tplLoaded.settings.browser_version).toBe('156');
        expect(tplLoaded.settings.webrtc_mode).toBe(1);
        expect(tplLoaded.settings.geolocation_mode).toBe(3);
        expect(tplLoaded.settings.timezone_base_on_ip).toBe(true);
        expect(tplLoaded.settings.timezone).toBeUndefined();
        expect(tplLoaded.settings.fixed_language).toBe('en-US');
        expect(tplLoaded.settings.canvas_mode).toBe(1);
        expect((tplLoaded.settings as Record<string, unknown>).seed).toBeUndefined();
        expect(extractWritablePurProfileSettings({ fingerprint: { os_type: 3 } }).os_type).toBe(3);

        const created = await createPurBrowserProfile({
          apiBaseUrl,
          apiToken,
          name: 'RAGE-W1-TestUser',
          rawProxy: '127.0.0.1:51234',
          templateSettings: tplLoaded.settings,
        });
        expect(created.id).toBe('pur_prof_99');
        const createCall = seenCalls.find((c) => c.url === '/api/v1/profiles/create');
        const createPayload = JSON.parse(createCall?.body || '{}');
        expect(createPayload.os_type).toBe(2);
        expect(createPayload.engine_version).toBe('156.0.8078.12');
        expect(createPayload.geolocation_mode).toBe(3);
        expect(createPayload.fixed_language).toBe('en-US');

        const started = await startPurBrowserProfile({
          apiBaseUrl,
          apiToken,
          profileId: created.id,
        });
        expect(started.remoteDebuggingPort).toBe(40444);
        expect(started.cdpEndpoint).toBe('ws://127.0.0.1:40444/devtools/browser/test');

        await stopPurBrowserProfile({ apiBaseUrl, apiToken, profileId: created.id });
        await deletePurBrowserProfile({ apiBaseUrl, apiToken, profileId: created.id, mode: 'hard' });

        expect(seenCalls.some((c) => c.url === '/api/v1/profiles/create' && c.apiKey === apiToken)).toBe(true);
        expect(seenCalls.some((c) => c.url === '/api/v1/profiles/stop/pur_prof_99')).toBe(true);
        expect(seenCalls.some((c) => c.url === '/api/v1/profiles/delete/pur_prof_99?mode=hard')).toBe(true);
      } finally {
        await new Promise<void>((resolve) => mockServer.close(() => resolve()));
      }
    });
  });

  describe('Static File Proxy Bypass & Disable Images Policy', () => {
    it('parses extensions and host patterns accurately and enforces protected host exclusions', () => {
      const parsed = parseStaticBypassRules('.png; *.jpg, webp .mp4; js.rbxcdn.com; *.cdn.example.com');
      expect(parsed.extensions).toEqual(['.png', '.jpg', '.webp', '.mp4']);
      expect(parsed.hosts).toEqual(['js.rbxcdn.com', '*.cdn.example.com']);

      expect(shouldDirectBypassStaticHost('js.rbxcdn.com', 'OFF', '*.rbxcdn.com')).toBe(false);
      expect(shouldDirectBypassStaticHost('js.rbxcdn.com', 'DATA_SAVER', '*.rbxcdn.com')).toBe(false);

      expect(shouldDirectBypassStaticHost('js.rbxcdn.com', 'AUTO')).toBe(true);
      expect(shouldDirectBypassStaticHost('images.rbxcdn.com', 'AUTO')).toBe(true);
      expect(shouldDirectBypassStaticHost('cdn.foundation.roblox.com', 'AUTO')).toBe(true);
      expect(shouldDirectBypassStaticHost('www.roblox.com', 'AUTO')).toBe(false);
      expect(shouldDirectBypassStaticHost('auth.roblox.com', 'AUTO')).toBe(false);
      expect(shouldDirectBypassStaticHost('client-api.arkoselabs.com', 'AUTO')).toBe(false);
      expect(shouldDirectBypassStaticHost('captcha.px-cdn.net', 'AUTO')).toBe(false);
      expect(shouldDirectBypassStaticHost('www.roblox.cn', 'AUTO')).toBe(false);

      const manualRules = '*.rbxcdn.com;*.roblox.com;*.arkoselabs.com;assets.example.org';
      expect(shouldDirectBypassStaticHost('tr.rbxcdn.com', 'MANUAL', manualRules)).toBe(true);
      expect(shouldDirectBypassStaticHost('assets.example.org', 'MANUAL', manualRules)).toBe(true);
      expect(shouldDirectBypassStaticHost('other.example.org', 'MANUAL', manualRules)).toBe(false);
      expect(shouldDirectBypassStaticHost('www.roblox.com', 'MANUAL', manualRules)).toBe(false);
      expect(shouldDirectBypassStaticHost('auth.roblox.com', 'MANUAL', manualRules)).toBe(false);
      expect(shouldDirectBypassStaticHost('client-api.arkoselabs.com', 'MANUAL', manualRules)).toBe(false);

      expect(isMediaRequestUrl('https://cdn.example.com/intro.mp4?v=1')).toBe(true);
      expect(isMediaRequestUrl('https://cdn.example.com/stream', 'media')).toBe(true);
      expect(isMediaRequestUrl('https://js.rbxcdn.com/app.js', 'script')).toBe(false);
    });

    it('handles Playwright disableImages and DATA_SAVER media blocking while preserving verification hosts', async () => {
      const makeRoute = (url: string, resourceType: string) => {
        let action: string | null = null;
        let fulfilledBody: Buffer | string | undefined;
        const route = {
          request: () => ({
            url: () => url,
            resourceType: () => resourceType,
            method: () => 'GET',
            headers: () => ({}),
          }),
          fulfill: async (resp: { body?: Buffer | string }) => {
            action = 'fulfill';
            fulfilledBody = resp.body;
          },
          abort: async () => {
            action = 'abort';
          },
        };
        return { route, getAction: () => action, getBody: () => fulfilledBody };
      };

      const imgNormal = makeRoute('https://cdn.example.com/hero.png', 'image');
      expect(
        await handlePlaywrightStaticMediaRoute(imgNormal.route, {
          staticBypassMode: 'OFF',
          staticBypassRules: '',
          disableImages: true,
        })
      ).toBe(true);
      expect(imgNormal.getAction()).toBe('fulfill');
      expect(imgNormal.getBody()).toEqual(TRANSPARENT_1X1_GIF_BUFFER);

      const imgVerify = makeRoute('https://client-api.arkoselabs.com/fc/img.jpg', 'image');
      expect(
        await handlePlaywrightStaticMediaRoute(imgVerify.route, {
          staticBypassMode: 'OFF',
          staticBypassRules: '',
          disableImages: true,
        })
      ).toBe(false);
      expect(imgVerify.getAction()).toBeNull();

      const videoReq = makeRoute('https://cdn.example.com/clip.webm', 'media');
      expect(
        await handlePlaywrightStaticMediaRoute(videoReq.route, {
          staticBypassMode: 'DATA_SAVER',
          staticBypassRules: '',
          disableImages: false,
        })
      ).toBe(true);
      expect(videoReq.getAction()).toBe('abort');

      const imgUnderDataSaver = makeRoute('https://cdn.example.com/photo.jpg', 'image');
      expect(
        await handlePlaywrightStaticMediaRoute(imgUnderDataSaver.route, {
          staticBypassMode: 'DATA_SAVER',
          staticBypassRules: '',
          disableImages: false,
        })
      ).toBe(false);
    });

    it('embeds static media policy sync cleanly in Chrome Manual, Fingerprint Chromium, and Camoufox extensions', async () => {
      const { ensureChromeMainAutofillExtension } = await import(
        '../src/server/services/chromeMainManualService.js'
      );
      const chromeDir = ensureChromeMainAutofillExtension('http://127.0.0.1:4000', undefined, {
        stripDecorativeMedia: true,
        staticBypassMode: 'OFF',
        staticBypassRules: '',
        disableImages: false,
      });
      const chromeManifest = JSON.parse(fs.readFileSync(path.join(chromeDir, 'manifest.json'), 'utf8'));
      const chromeBg = fs.readFileSync(path.join(chromeDir, 'background.js'), 'utf8');
      const chromeBoot = fs.readFileSync(path.join(chromeDir, 'boot-capture.js'), 'utf8');
      expect(chromeManifest.version).toBe('2.1.5');
      const chromeAutoContent = fs.readFileSync(path.join(chromeDir, 'auto-content.js'), 'utf8');
      expect(chromeAutoContent).toContain('.replace(/\\s+/g, \' \')');
      expect(chromeAutoContent).toContain('passEl.closest(\'form\')');
      expect(chromeAutoContent).toContain('br.top < passTop');
      expect(chromeBg).toContain('syncSignupUrlMode');
      expect(chromeBg).toContain('rage-set-signup-url');
      const chromeErrWatcher = fs.readFileSync(path.join(chromeDir, 'error-watcher.js'), 'utf8');
      expect(chromeErrWatcher).toContain('choose\\s+how\\s+you\\s+sign\\s+in');
      expect(chromeBg).toContain('syncStaticMediaRules');
      expect(chromeBg).toContain('rage-set-media-policy');
      expect(chromeBoot).toContain("params.get('noimg')");

      const fpDir = ensureChromiumRageAutofillAddon('http://127.0.0.1:4000', 1, true, {
        staticBypassMode: 'DATA_SAVER',
        staticBypassRules: '',
        disableImages: true,
      });
      const fpRules = JSON.parse(fs.readFileSync(path.join(fpDir, 'rules.json'), 'utf8'));
      const fpBg = fs.readFileSync(path.join(fpDir, 'background.js'), 'utf8');
      expect(fpRules.length).toBe(2);
      expect(fpBg).toContain('syncStaticMediaRulesBg');

      const cfDir = ensureCamoufoxRageAutofillAddon('http://127.0.0.1:4000', 1, true, {
        staticBypassMode: 'DATA_SAVER',
        staticBypassRules: '',
        disableImages: true,
      });
      const cfBg = fs.readFileSync(path.join(cfDir, 'background.js'), 'utf8');
      expect(cfBg).toContain('updateStaticPolicyFx');
    });

    it('parses CrawlProxies -ssid-<token>-sst-<ttl> format and rotates only the ssid token', () => {
      const parsed = BrowserAssistService.parseProxyString(
        'prem.crawlproxies.com:8080:user123-ssid-9up9k4vh-sst-1800:dummyPass123'
      );
      expect(parsed).not.toBeNull();
      expect(parsed?.server).toBe('http://prem.crawlproxies.com:8080');
      expect(parsed?.username).toBe('user123-ssid-9up9k4vh-sst-1800');
      expect(parsed?.password).toBe('dummyPass123');
      expect(hasEmbeddedStickySession(parsed?.username)).toBe(true);
      expect(extractEmbeddedStickyToken(parsed?.username)).toBe('9up9k4vh');
      expect(replaceEmbeddedStickySession(parsed!.username!, 'abcd1234')).toBe(
        'user123-ssid-abcd1234-sst-1800'
      );
    });

    it('parses QuanticData curl --proxy / --proxy-user (single-line, equals, and multi-line) with -session- rotation', () => {
      const singleLine =
        "curl --proxy 'http://dc-br.quanticdata.io:1338' --proxy-user 'IPv4D_user123-session-4uo422hew4-ttl-600:dummyPass#1' https://api64.ipify.org";
      const parsed = BrowserAssistService.parseProxyString(singleLine);
      expect(parsed).not.toBeNull();
      expect(parsed?.server).toBe('http://dc-br.quanticdata.io:1338');
      expect(parsed?.username).toBe('IPv4D_user123-session-4uo422hew4-ttl-600');
      expect(parsed?.password).toBe('dummyPass#1');
      expect(hasEmbeddedStickySession(parsed?.username)).toBe(true);
      expect(extractEmbeddedStickyToken(parsed?.username)).toBe('4uo422hew4');
      expect(replaceEmbeddedStickySession(parsed!.username!, 'newtok1234')).toBe(
        'IPv4D_user123-session-newtok1234-ttl-600'
      );

      const withEquals =
        "curl.exe --proxy='http://dc-br.quanticdata.io:1338' --proxy-user='IPv4D_user123-session-4uo422hew4-ttl-600:dummyPass2' https://api64.ipify.org";
      const parsedEq = BrowserAssistService.parseProxyString(withEquals);
      expect(parsedEq?.server).toBe('http://dc-br.quanticdata.io:1338');
      expect(parsedEq?.username).toBe('IPv4D_user123-session-4uo422hew4-ttl-600');
      expect(parsedEq?.password).toBe('dummyPass2');

      const multiExpanded = BrowserAssistService.expandProxyLines([
        "curl --proxy 'http://dc-br.quanticdata.io:1338' \\",
        "--proxy-user 'IPv4D_user123-session-4uo422hew4-ttl-600:dummyPass3' \\",
        'https://api64.ipify.org',
      ]);
      expect(multiExpanded).toHaveLength(1);
      const parsedMulti = BrowserAssistService.parseProxyString(multiExpanded[0]);
      expect(parsedMulti?.server).toBe('http://dc-br.quanticdata.io:1338');
      expect(parsedMulti?.username).toBe('IPv4D_user123-session-4uo422hew4-ttl-600');
      expect(parsedMulti?.password).toBe('dummyPass3');
    });
  });
});
