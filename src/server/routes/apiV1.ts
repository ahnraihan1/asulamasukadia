import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { db, UserRecord, ActivityLogRecord } from '../db/index.js';
import { env } from '../config/env.js';
import {
  AuthService,
  requireAuth,
  requireRole,
  SESSION_COOKIE_NAME,
} from '../middleware/auth.js';
import { ApiError } from '../middleware/errorHandler.js';
import { GeneratorService } from '../services/generatorService.js';
import { JobManager } from '../queue/jobManager.js';
import {
  RegistrationService,
  resolveRobloxSignupUrl,
} from '../services/registrationService.js';
import { AccountService } from '../services/accountService.js';
import { BrowserAssistService } from '../services/browserAssistService.js';
import { DiscordStockService } from '../services/discordStockService.js';
import { AccountHistoryService } from '../services/accountHistoryService.js';
import { BulkToolsService } from '../services/bulkToolsService.js';
import { VaultHubSyncService } from '../services/vaultHubSyncService.js';
import { WsrbSyncService } from '../services/wsrbSyncService.js';
import {
  buildManualBookmarkletHref,
  buildManualUserscriptSource,
  renderManualAutofillBridgeHtml,
} from '../services/robloxFormFiller.js';
import { CredentialVault } from '../vault/credentialVault.js';
import { isChromeMainBootTokenReady } from '../services/chromeMainManualService.js';

export const apiV1Router = Router();

// Helper wrapper for async route handlers
const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<void> | void) =>
    (req: Request, res: Response, next: NextFunction) => {
      Promise.resolve(fn(req, res, next)).catch(next);
    };

// ============================================================================
// SYSTEM HEALTH
// ============================================================================
apiV1Router.get(
  '/system/health',
  asyncHandler((_req, res) => {
    const dbHealth = db.healthCheck();
    const counts = db.raw
      .prepare(
        `SELECT
          (SELECT COUNT(*) FROM accounts WHERE deleted_at IS NULL) as accounts_count,
          (SELECT COUNT(*) FROM generated_account_data) as candidates_count,
          (SELECT COUNT(*) FROM account_generation_jobs) as jobs_count,
          (SELECT COUNT(*) FROM credential_metadata WHERE deleted_at IS NULL) as vault_items_count`
      )
      .get() as {
        accounts_count: number;
        candidates_count: number;
        jobs_count: number;
        vault_items_count: number;
      };

    res.json({
      success: true,
      data: {
        status: 'healthy',
        version: '1.0.0',
        timestamp: new Date().toISOString(),
        database: dbHealth,
        vault: {
          algorithm: 'AES-256-GCM',
          keyConfigured: env.VAULT_MASTER_KEY.length === 64,
          encryptedRecords: Number(counts.vault_items_count ?? 0),
        },
        metrics: {
          registeredAccounts: Number(counts.accounts_count ?? 0),
          generatedCandidates: Number(counts.candidates_count ?? 0),
          totalJobs: Number(counts.jobs_count ?? 0),
        },
      },
    });
  })
);

// ============================================================================
// AUTHENTICATION (/api/v1/auth)
// ============================================================================
const loginSchema = z.object({
  username: z.string().min(1, 'Username is required').max(64),
  password: z.string().min(1, 'Password is required').max(128),
});

apiV1Router.post(
  '/auth/login',
  asyncHandler(async (req, res) => {
    const { username, password } = loginSchema.parse(req.body);

    const user = db.raw
      .prepare(
        'SELECT * FROM users WHERE LOWER(username) = LOWER(?) AND deleted_at IS NULL AND is_active = 1'
      )
      .get(username.trim()) as UserRecord | undefined;

    if (!user) {
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid username or password');
    }

    const valid = await AuthService.verifyPassword(password, user.password_hash);
    if (!valid) {
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid username or password');
    }

    const session = AuthService.createSession(user.id);

    db.logActivity({
      userId: user.id,
      action: 'AUTH_LOGIN',
      entityType: 'USER',
      entityId: user.id,
      details: { username: user.username, role: user.role },
      ipAddress: req.ip ?? null,
    });

    const isHttpsRequest =
      req.secure ||
      req.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase() === 'https';

    res.cookie(SESSION_COOKIE_NAME, session.sessionId, {
      httpOnly: true,
      secure: env.NODE_ENV === 'production' && isHttpsRequest,
      sameSite: 'strict',
      maxAge: 24 * 60 * 60 * 1000,
      path: '/',
    });

    res.json({
      success: true,
      data: {
        user: {
          id: user.id,
          username: user.username,
          email: user.email,
          role: user.role,
        },
        csrfToken: session.csrfToken,
        token: session.sessionId,
        expiresAt: session.expiresAt,
      },
    });
  })
);

apiV1Router.post(
  '/auth/logout',
  requireAuth,
  asyncHandler((req, res) => {
    if (req.sessionId) {
      AuthService.revokeSession(req.sessionId);
    }
    db.logActivity({
      userId: req.user?.id ?? null,
      action: 'AUTH_LOGOUT',
      entityType: 'USER',
      entityId: req.user?.id ?? null,
      ipAddress: req.ip ?? null,
    });
    const isHttpsRequest =
      req.secure ||
      req.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase() === 'https';
    res.clearCookie(SESSION_COOKIE_NAME, {
      path: '/',
      httpOnly: true,
      secure: env.NODE_ENV === 'production' && isHttpsRequest,
      sameSite: 'strict',
    });
    res.json({
      success: true,
      data: { message: 'Logged out successfully' },
    });
  })
);

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required').max(128),
  newPassword: z.string().min(8, 'New password must be at least 8 characters').max(128),
});

apiV1Router.post(
  '/auth/change-password',
  requireAuth,
  asyncHandler(async (req, res) => {
    const parsed = changePasswordSchema.parse(req.body);
    const userRow = db.raw
      .prepare('SELECT id, password_hash FROM users WHERE id = ? AND deleted_at IS NULL')
      .get(req.user!.id) as { id: string; password_hash: string } | undefined;

    if (!userRow) {
      throw new ApiError(404, 'USER_NOT_FOUND', 'User not found');
    }

    const ok = await AuthService.verifyPassword(parsed.currentPassword, userRow.password_hash);
    if (!ok) {
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'Password lama tidak cocok');
    }

    const nextHash = await AuthService.hashPassword(parsed.newPassword);
    const now = new Date().toISOString();
    db.raw
      .prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?')
      .run(nextHash, now, userRow.id);

    db.logActivity({
      userId: req.user!.id,
      action: 'AUTH_CHANGE_PASSWORD',
      entityType: 'USER',
      entityId: req.user!.id,
      details: { username: req.user!.username },
      ipAddress: req.ip ?? null,
    });

    res.json({
      success: true,
      data: { message: 'Password berhasil diperbarui' },
    });
  })
);

apiV1Router.get(
  '/auth/me',
  requireAuth,
  asyncHandler((req, res) => {
    res.json({
      success: true,
      data: {
        user: req.user,
        csrfToken: req.csrfToken,
      },
    });
  })
);

// ============================================================================
// ACCOUNT DATA GENERATOR & JOBS (/api/v1/generator)
// ============================================================================
const generateSchema = z.object({
  quantity: z.coerce.number().int().min(1).default(10),
  prefix: z
    .string()
    .trim()
    .max(15)
    .regex(/^[a-zA-Z0-9_]*$/, 'Prefix may only contain letters, numbers, or underscore')
    .optional()
    .default(''),
  suffix: z
    .string()
    .max(15)
    .regex(/^[a-zA-Z0-9_]*$/, 'Suffix may only contain letters, numbers, or underscore')
    .optional()
    .default(''),
  length: z.coerce.number().int().min(3).max(20).default(12),
  passwordPrefix: z.string().max(32).optional().default(''),
  passwordLength: z.coerce.number().int().min(12).max(64).default(16),
  includeSymbols: z.boolean().optional().default(true),
  createPreparationJob: z.boolean().optional().default(true),
  jobName: z.string().max(128).optional(),
});

apiV1Router.post(
  '/generator/generate',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler((req, res) => {
    const parsed = generateSchema.parse(req.body);

    if (parsed.createPreparationJob) {
      const job = JobManager.createJob({
        name: parsed.jobName,
        generationConfig: {
          quantity: parsed.quantity,
          prefix: parsed.prefix,
          suffix: parsed.suffix,
          length: parsed.length,
          passwordPrefix: parsed.passwordPrefix,
          passwordLength: parsed.passwordLength,
          includeSymbols: parsed.includeSymbols,
        },
        createdById: req.user?.id ?? null,
        autoStart: true,
      });

      res.status(201).json({
        success: true,
        data: {
          job,
          candidates: job.candidates ?? [],
          totalGenerated: job.totalCount,
        },
      });
      return;
    }

    const result = GeneratorService.generateBatch({
      quantity: parsed.quantity,
      prefix: parsed.prefix,
      suffix: parsed.suffix,
      length: parsed.length,
      passwordPrefix: parsed.passwordPrefix,
      passwordLength: parsed.passwordLength,
      includeSymbols: parsed.includeSymbols,
      createdById: req.user?.id ?? null,
    });

    res.status(201).json({
      success: true,
      data: {
        job: null,
        candidates: result.candidates,
        duplicatesSkipped: result.duplicatesSkipped,
        totalGenerated: result.candidates.length,
      },
    });
  })
);

apiV1Router.get(
  '/generator/candidates',
  requireAuth,
  asyncHandler((req, res) => {
    const page = Number(req.query.page) || 1;
    const limit = Number(req.query.limit) || 100;
    const jobId = typeof req.query.jobId === 'string' ? req.query.jobId : undefined;
    const state = typeof req.query.state === 'string' ? req.query.state : undefined;
    const validationStatus =
      typeof req.query.validationStatus === 'string' ? req.query.validationStatus : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;

    const list = GeneratorService.listCandidates({
      page,
      limit,
      jobId,
      state,
      validationStatus,
      search,
    });

    res.json({
      success: true,
      data: list.items,
      meta: {
        total: list.total,
        page: list.page,
        limit: list.limit,
        totalPages: list.totalPages,
      },
    });
  })
);

apiV1Router.post(
  '/generator/candidates/prune-failed',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler((req, res) => {
    const result = GeneratorService.pruneFailedCandidates(req.user?.id ?? null);
    res.json({
      success: true,
      data: result,
    });
  })
);

apiV1Router.post(
  '/generator/candidates/:id/regenerate',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler((req, res) => {
    const updated = GeneratorService.regenerateCandidate(String(req.params.id), req.user?.id ?? null);
    res.json({
      success: true,
      data: updated,
    });
  })
);

apiV1Router.get(
  '/generator/jobs',
  requireAuth,
  asyncHandler((req, res) => {
    const page = Number(req.query.page) || 1;
    const limit = Number(req.query.limit) || 20;
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;

    const jobs = JobManager.listJobs({ page, limit, status });
    res.json({
      success: true,
      data: jobs.items,
      meta: {
        total: jobs.total,
        page: jobs.page,
        limit: jobs.limit,
        totalPages: jobs.totalPages,
      },
    });
  })
);

const createJobFromCandidatesSchema = z.object({
  name: z.string().max(128).optional(),
  candidateIds: z.array(z.string().uuid()).min(1),
});

apiV1Router.post(
  '/generator/jobs',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler((req, res) => {
    const parsed = createJobFromCandidatesSchema.parse(req.body);
    const job = JobManager.createJob({
      name: parsed.name,
      candidateIds: parsed.candidateIds,
      createdById: req.user?.id ?? null,
      autoStart: true,
    });
    res.status(201).json({
      success: true,
      data: job,
    });
  })
);

apiV1Router.get(
  '/generator/jobs/:id',
  requireAuth,
  asyncHandler((req, res) => {
    const job = JobManager.getJobById(String(req.params.id), true);
    if (!job) {
      throw new ApiError(404, 'JOB_NOT_FOUND', 'Registration job not found');
    }
    res.json({
      success: true,
      data: job,
    });
  })
);

apiV1Router.post(
  '/generator/jobs/:id/pause',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler((req, res) => {
    const job = JobManager.pauseJob(String(req.params.id), req.user?.id ?? null);
    res.json({
      success: true,
      data: job,
    });
  })
);

apiV1Router.post(
  '/generator/jobs/:id/resume',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler(async (req, res) => {
    const job = await JobManager.resumeJob(String(req.params.id), req.user?.id ?? null);
    res.json({
      success: true,
      data: job,
    });
  })
);

apiV1Router.post(
  '/generator/jobs/:id/cancel',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler((req, res) => {
    const job = JobManager.cancelJob(String(req.params.id), req.user?.id ?? null);
    res.json({
      success: true,
      data: job,
    });
  })
);

// ============================================================================
// HUMAN-SUPERVISED REGISTRATION WORKFLOW (/api/v1/registration)
// ============================================================================
apiV1Router.get(
  '/registration/history',
  requireAuth,
  asyncHandler((req, res) => {
    const page = Number(req.query.page) || 1;
    const limit = Number(req.query.limit) || 100;
    const jobId = typeof req.query.jobId === 'string' ? req.query.jobId : undefined;
    const candidateId = typeof req.query.candidateId === 'string' ? req.query.candidateId : undefined;
    const eventType = typeof req.query.eventType === 'string' ? req.query.eventType : undefined;

    const history = RegistrationService.getHistory({
      page,
      limit,
      jobId,
      candidateId,
      eventType,
    });

    res.json({
      success: true,
      data: history.items,
      meta: {
        total: history.total,
        page: history.page,
        limit: history.limit,
        totalPages: history.totalPages,
      },
    });
  })
);

apiV1Router.get(
  '/registration/:id/checklist',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler((req, res) => {
    const pkg = RegistrationService.getPreparationPackage(String(req.params.id));
    res.json({
      success: true,
      data: pkg,
    });
  })
);

const confirmRegistrationSchema = z.object({
  robloxUserId: z
    .string()
    .trim()
    .regex(/^\d{1,20}$/, 'Roblox User ID must be a numeric ID (e.g. 123456789)'),
  robloxUsername: z
    .string()
    .trim()
    .min(3)
    .max(20)
    .regex(/^[a-zA-Z0-9_]+$/)
    .optional(),
  cookie: z.string().max(4096).optional().nullable(),
  category: z.string().max(64).optional().default('STANDARD'),
  verificationStatus: z
    .enum(['UNVERIFIED', 'VERIFICATION_REQUIRED', 'VERIFIED'])
    .optional()
    .default('VERIFIED'),
  notes: z.string().max(1000).optional(),
  tags: z.array(z.string().max(32)).max(20).optional(),
});

apiV1Router.post(
  '/registration/:id/confirm',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler((req, res) => {
    const parsed = confirmRegistrationSchema.parse(req.body);
    const result = RegistrationService.confirmRegistration(String(req.params.id), {
      ...parsed,
      performedById: req.user?.id ?? null,
    });
    if (result.formattedCredential) {
      BrowserAssistService.appendExportFile(result.formattedCredential);
    }
    res.status(201).json({
      success: true,
      data: result,
    });
  })
);

apiV1Router.post(
  '/registration/:id/assist-browser',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler(async (req, res) => {
    const status = await BrowserAssistService.startAssistedSession(
      String(req.params.id),
      req.user?.id ?? null
    );
    res.json({
      success: true,
      data: status,
    });
  })
);

apiV1Router.get(
  '/registration/:id/assist-status',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler((req, res) => {
    const status = BrowserAssistService.getSessionStatus(String(req.params.id));
    res.json({
      success: true,
      data: status,
    });
  })
);

const batchStartSchema = z.object({
  usernamePrefix: z
    .string()
    .trim()
    .max(15)
    .regex(/^[a-zA-Z0-9_]*$/, 'Prefix username hanya boleh huruf/angka/underscore')
    .optional()
    .default(''),
  usernameLength: z.coerce.number().int().min(3).max(20).optional().default(12),
  passwordPrefix: z.string().max(32).optional().default(''),
  passwordLength: z.coerce.number().int().min(12).max(64).optional().default(16),
  birthDay: z.string().max(10).optional().default('RANDOM'),
  birthMonth: z.string().max(10).optional().default('RANDOM'),
  birthYear: z.string().max(10).optional().default('RANDOM'),
  gender: z.enum(['MALE', 'FEMALE', 'RANDOM']).optional().default('RANDOM'),
  quantity: z.coerce.number().int().min(1).default(1),
  workerCount: z.coerce.number().int().min(1).default(1),
  browserVariant: z
    .enum([
      'CHROME',
      'CHROME_MANUAL',
      'EDGE_MANUAL',
      'PUR_BROWSER',
      'CHROME_FINGERPRINT',
      'FINGERPRINT_CHROMIUM',
      'EDGE',
      'FIREFOX',
      'FIREFOX_MAIN',
      'FIREFOX_MANUAL',
      'CAMOUFOX_MANUAL',
      'CHROMIUM',
      'ROTATE',
    ])
    .optional()
    .default('CHROME'),
  clearProfileBeforeRun: z.boolean().optional().default(true),
  customFirefoxProfilePath: z.string().max(512).optional(),
  useMasterWarmProfile: z.boolean().optional().default(true),
  camoufoxUseGeoIp: z.boolean().optional().default(true),
  camoufoxHeadless: z.boolean().optional().default(false),
  fingerprintChromiumUseGeoIp: z.boolean().optional().default(true),
  fingerprintChromiumHeadless: z.boolean().optional().default(false),
  chromeFingerprintUseGeoIp: z.boolean().optional().default(true),
  chromeFingerprintHeadless: z.boolean().optional().default(false),
  chromeFingerprintCompactApp: z.boolean().optional().default(true),
  chromeManualAutofillMode: z
    .enum(['RAGE_ADAPTED', 'MAIN_CHROME_RAW', 'RAGE_ADAPTED_CLOSE'])
    .optional()
    .default('RAGE_ADAPTED'),
  chromeManualNoDebugPort: z.boolean().optional().default(false),
  purBrowserApiUrl: z.string().max(256).optional(),
  purBrowserApiToken: z.string().max(256).optional(),
  purBrowserProfileId: z.string().max(160).optional(),
  useProxy: z.boolean().optional().default(false),
  proxyList: z.array(z.string()).optional().default([]),
  proxyDataSaver: z.boolean().optional().default(true),
  proxyBlockHeavyMedia: z.boolean().optional().default(false),
  proxyStaticBypassMode: z
    .enum(['OFF', 'AUTO', 'MANUAL', 'DATA_SAVER'])
    .optional()
    .default('OFF'),
  proxyStaticBypassRules: z.string().max(1024).optional().default(''),
  proxyDisableImages: z.boolean().optional().default(false),
  signupUrlMode: z.enum(['ROOT', 'CREATE_ACCOUNT']).optional().default('ROOT'),
  autoCloseOnTryAgain: z.boolean().optional().default(true),
  autoSplitWindow: z.boolean().optional().default(true),
  windowSplitMode: z.enum(['AUTO', 'COLUMNS', 'GRID']).optional().default('AUTO'),
  workerTimeoutSeconds: z.coerce.number().int().min(0).max(3600).optional().default(120),
  proxyOneAccountOneSticky: z.boolean().optional().default(true),
  proxyStickyMode: z.enum(['SESSION_ID', 'STICKY_PORT']).optional().default('SESSION_ID'),
  proxyDistributionMode: z.enum(['WORKER_GROUP', 'RANDOM']).optional().default('WORKER_GROUP'),
  autoDepositToDiscord: z.boolean().optional(),
});

apiV1Router.get(
  '/registration/firefox-profile-info',
  requireAuth,
  asyncHandler((req, res) => {
    const customPath =
      typeof req.query.customPath === 'string' ? req.query.customPath : undefined;
    const info = BrowserAssistService.getFirefoxProfileInfo(customPath);
    res.json({
      success: true,
      data: info,
    });
  })
);

apiV1Router.get(
  '/registration/camoufox-info',
  requireAuth,
  asyncHandler((_req, res) => {
    res.json({
      success: true,
      data: BrowserAssistService.getCamoufoxStatus(),
    });
  })
);

apiV1Router.get(
  '/registration/fingerprint-chromium-info',
  requireAuth,
  asyncHandler((_req, res) => {
    res.json({
      success: true,
      data: BrowserAssistService.getFingerprintChromiumStatus(),
    });
  })
);

apiV1Router.post(
  '/registration/fingerprint-chromium/install',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler((req, res) => {
    const replace = Boolean(req.body?.replace);
    const status = BrowserAssistService.startFingerprintChromiumInstall(replace);
    db.logActivity({
      userId: req.user?.id ?? null,
      action: 'INSTALL_FINGERPRINT_CHROMIUM',
      entityType: 'FINGERPRINT_CHROMIUM',
      details: { replace, installed: status.installed, installing: status.installing },
    });
    res.json({
      success: true,
      data: status,
    });
  })
);

apiV1Router.post(
  '/registration/fingerprint-chromium/omo-api-key',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler((req, res) => {
    const apiKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : '';
    const result = BrowserAssistService.saveAndInjectFingerprintChromiumOmoApiKey(apiKey);
    db.logActivity({
      userId: req.user?.id ?? null,
      action: 'SET_FINGERPRINT_CHROMIUM_OMO_KEY',
      entityType: 'FINGERPRINT_CHROMIUM',
      details: { verified: result.verified, configured: result.status.omoApiKeyConfigured },
    });
    res.json({
      success: true,
      data: result,
    });
  })
);

apiV1Router.post(
  '/registration/camoufox/install',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler((req, res) => {
    const replace = Boolean(req.body?.replace);
    const status = BrowserAssistService.startCamoufoxInstall(replace);
    db.logActivity({
      userId: req.user?.id ?? null,
      action: 'INSTALL_CAMOUFOX',
      entityType: 'CAMOUFOX',
      details: { replace, installed: status.installed, installing: status.installing },
    });
    res.json({
      success: true,
      data: status,
    });
  })
);

apiV1Router.post(
  '/registration/camoufox/master-setup',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler((req, res) => {
    const sourceProfilePath =
      typeof req.body?.sourceProfilePath === 'string' && req.body.sourceProfilePath.trim()
        ? req.body.sourceProfilePath.trim()
        : undefined;
    const apiBaseUrl = resolveLocalApiBaseUrl(req);
    const status = BrowserAssistService.openMasterCamoufoxForSetup({
      sourceProfilePath,
      apiBaseUrl,
    });
    db.logActivity({
      userId: req.user?.id ?? null,
      action: 'OPEN_CAMOUFOX_MASTER_SETUP',
      entityType: 'CAMOUFOX',
      details: {
        masterProfileDir: status.masterProfile?.masterProfileDir,
        extensionCount: status.masterProfile?.extensionCount ?? 0,
      },
    });
    res.json({
      success: true,
      data: status,
    });
  })
);

apiV1Router.post(
  '/registration/camoufox/master-sync',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler((req, res) => {
    const sourceProfilePath =
      typeof req.body?.sourceProfilePath === 'string' && req.body.sourceProfilePath.trim()
        ? req.body.sourceProfilePath.trim()
        : undefined;
    BrowserAssistService.syncMasterCamoufoxProfile(sourceProfilePath);
    const status = BrowserAssistService.getCamoufoxStatus();
    res.json({
      success: true,
      data: status,
    });
  })
);

apiV1Router.post(
  '/registration/camoufox/omo-api-key',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler(async (req, res) => {
    const apiKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : '';
    const sourceProfilePath =
      typeof req.body?.sourceProfilePath === 'string' && req.body.sourceProfilePath.trim()
        ? req.body.sourceProfilePath.trim()
        : undefined;
    const result = await BrowserAssistService.saveAndInjectCamoufoxOmoApiKey({
      apiKey,
      sourceProfilePath,
    });
    db.logActivity({
      userId: req.user?.id ?? null,
      action: 'SET_CAMOUFOX_OMO_KEY',
      entityType: 'CAMOUFOX',
      details: { verified: result.verified },
    });
    res.json({
      success: true,
      data: result,
    });
  })
);

apiV1Router.get(
  '/registration/chrome-extension-info',
  requireAuth,
  asyncHandler((_req, res) => {
    const info = BrowserAssistService.detectChromeExtensions();
    res.json({
      success: true,
      data: info,
    });
  })
);

apiV1Router.get(
  '/registration/pur-browser-status',
  requireAuth,
  asyncHandler(async (req, res) => {
    const apiUrl = typeof req.query.apiUrl === 'string' ? req.query.apiUrl : undefined;
    const apiToken = typeof req.query.apiToken === 'string' ? req.query.apiToken : undefined;
    const info = await BrowserAssistService.getPurBrowserStatus(apiUrl, apiToken);
    res.json({
      success: true,
      data: info,
    });
  })
);

apiV1Router.post(
  '/registration/chrome-extension-sync',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler((req, res) => {
    const workerCount = Number(req.body?.workerCount) || 5;
    const result = BrowserAssistService.syncChromeExtensionsToAllWorkers(workerCount);
    db.logActivity({
      userId: req.user?.id ?? null,
      action: 'SYNC_CHROME_WORKER_EXTENSIONS',
      entityType: 'CHROME_EXTENSIONS',
      details: {
        syncedWorkers: result.syncedWorkers,
        extensionCount: result.info.extensions.length,
      },
    });
    res.json({
      success: true,
      data: result,
    });
  })
);

apiV1Router.get(
  '/registration/proxy-config',
  requireAuth,
  asyncHandler((_req, res) => {
    const cfg = BrowserAssistService.getProxyConfig();
    res.json({
      success: true,
      data: cfg,
    });
  })
);

const saveProxyConfigSchema = z.object({
  useProxy: z.boolean(),
  proxyText: z.string().max(32768),
});

apiV1Router.post(
  '/registration/proxy-config',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler((req, res) => {
    const parsed = saveProxyConfigSchema.parse(req.body ?? {});
    const saved = BrowserAssistService.saveProxyConfig(parsed);
    res.json({
      success: true,
      data: saved,
    });
  })
);

const hproxyImportSchema = z.object({
  apiKey: z.string().trim().min(10).max(256),
  country: z.string().trim().max(10).optional(),
  count: z.coerce.number().int().min(1).max(50).optional(),
  stickyMinutes: z.coerce.number().int().min(1).max(1440).optional(),
  saveConfig: z.boolean().optional(),
});

apiV1Router.post(
  '/registration/hproxy-import',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler(async (req, res) => {
    const parsed = hproxyImportSchema.parse(req.body ?? {});
    const imported = await BrowserAssistService.importHProxyProxies({
      apiKey: parsed.apiKey,
      country: parsed.country,
      count: parsed.count,
      stickyMinutes: parsed.stickyMinutes,
    });
    if (parsed.saveConfig !== false) {
      BrowserAssistService.saveProxyConfig({
        useProxy: true,
        proxyText: imported.proxyText,
      });
    }
    res.json({
      success: true,
      data: imported,
    });
  })
);

apiV1Router.post(
  '/registration/batch-start',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler(async (req, res) => {
    const parsed = batchStartSchema.parse(req.body ?? {});
    if (typeof parsed.autoDepositToDiscord === 'boolean') {
      DiscordStockService.updateAutoDepositConfig({
        enabled: parsed.autoDepositToDiscord,
        performedById: req.user?.id ?? null,
      });
    }
    const state = await BrowserAssistService.startBatchWorkers(
      parsed,
      req.user?.id ?? null
    );
    res.status(201).json({
      success: true,
      data: state,
    });
  })
);

const syncMasterProfileSchema = z.object({
  sourceProfilePath: z.string().max(512).optional(),
});

apiV1Router.post(
  '/registration/master-profile/sync',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler((req, res) => {
    const parsed = syncMasterProfileSchema.parse(req.body ?? {});
    const status = BrowserAssistService.syncMasterFirefoxProfile(parsed.sourceProfilePath);
    db.logActivity({
      userId: req.user?.id ?? null,
      action: 'SYNC_MASTER_FIREFOX_PROFILE',
      entityType: 'MASTER_FIREFOX_PROFILE',
      details: status as unknown as Record<string, unknown>,
    });
    res.json({
      success: true,
      data: status,
    });
  })
);

apiV1Router.post(
  '/registration/reset-profiles',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler((req, res) => {
    const result = BrowserAssistService.resetAllWorkerProfiles();
    db.logActivity({
      userId: req.user?.id ?? null,
      action: 'RESET_WORKER_PROFILES',
      entityType: 'WORKER_PROFILES',
      details: result,
    });
    res.json({
      success: true,
      data: result,
    });
  })
);

apiV1Router.post(
  '/registration/batch-pause',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler((_req, res) => {
    const state = BrowserAssistService.pauseBatchWorkers();
    res.json({
      success: true,
      data: state,
    });
  })
);

apiV1Router.post(
  '/registration/batch-resume',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler((_req, res) => {
    const state = BrowserAssistService.resumeBatchWorkers();
    res.json({
      success: true,
      data: state,
    });
  })
);

apiV1Router.post(
  '/registration/batch-stop',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler(async (_req, res) => {
    const state = await BrowserAssistService.stopBatchWorkers();
    res.json({
      success: true,
      data: state,
    });
  })
);

apiV1Router.get(
  '/registration/batch-status',
  requireAuth,
  asyncHandler((_req, res) => {
    const state = BrowserAssistService.getBatchState();
    res.json({
      success: true,
      data: state,
    });
  })
);

apiV1Router.get(
  '/registration/batch-output',
  requireAuth,
  asyncHandler((_req, res) => {
    const lines = BrowserAssistService.getBatchRegisteredLinesFull();
    res.json({
      success: true,
      data: {
        lines,
        total: lines.length,
        text: lines.join('\n'),
      },
    });
  })
);

const resolveLocalApiBaseUrl = (req: Request): string => {
  const hostHeader = req.get('host');
  return hostHeader && /^(127\.0\.0\.1|localhost)(:\d+)?$/i.test(hostHeader)
    ? `http://${hostHeader.replace(/:5173$/, ':4000')}`
    : 'http://127.0.0.1:4000';
};

const isLoopbackRequest = (req: Request): boolean => {
  if (
    req.headers['cf-connecting-ip'] ||
    req.headers['x-forwarded-for'] ||
    req.headers['x-real-ip'] ||
    req.headers['forwarded']
  ) {
    return false;
  }
  const remote = req.socket.remoteAddress || req.ip || '';
  return remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1';
};

apiV1Router.get(
  '/registration/manual-bookmarklet',
  requireAuth,
  asyncHandler((req, res) => {
    const apiBaseUrl = resolveLocalApiBaseUrl(req);
    res.json({
      success: true,
      data: {
        bookmarkletHref: buildManualBookmarkletHref(apiBaseUrl),
        userscriptUrl: `${apiBaseUrl}/api/v1/registration/rage-autofill.user.js`,
      },
    });
  })
);

apiV1Router.get(
  '/registration/rage-autofill.user.js',
  asyncHandler((req, res) => {
    if (!isLoopbackRequest(req)) {
      throw new ApiError(403, 'FORBIDDEN_NON_LOOPBACK', 'Userscript only accessible on loopback');
    }
    const apiBaseUrl = resolveLocalApiBaseUrl(req);
    const stripDecorativeBg = BrowserAssistService.getBatchState().config?.proxyDataSaver ?? true;
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.send(buildManualUserscriptSource(apiBaseUrl, { stripDecorativeBg }));
  })
);

const resolveManualWorkerId = (req: Request, bodyWorkerId?: unknown): number | undefined => {
  const fromQuery = Number(req.query.workerId);
  if (Number.isInteger(fromQuery) && fromQuery > 0) return fromQuery;
  const fromBody = Number(bodyWorkerId);
  if (Number.isInteger(fromBody) && fromBody > 0) return fromBody;
  const fromCookie = Number(req.cookies?.rage_worker_id);
  if (Number.isInteger(fromCookie) && fromCookie > 0) return fromCookie;
  return undefined;
};

apiV1Router.get(
  '/registration/manual-autofill-json',
  asyncHandler((req, res) => {
    if (!isLoopbackRequest(req)) {
      throw new ApiError(403, 'FORBIDDEN_NON_LOOPBACK', 'Autofill endpoint only accessible on loopback');
    }
    const workerId = resolveManualWorkerId(req);
    if (!workerId && BrowserAssistService.getBatchState().workers.length > 1) {
      BrowserAssistService.recordMissingWorkerIdWarning();
      res.setHeader('Cache-Control', 'no-store, max-age=0');
      res.json({
        success: true,
        data: null,
        errorCode: 'MISSING_WORKER_ID',
      });
      return;
    }
    const activeTargets = BrowserAssistService.getActiveAutofillTargets(workerId);
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    res.json({
      success: true,
      data: activeTargets[0] ?? null,
    });
  })
);

apiV1Router.post(
  '/registration/manual-home-signal',
  asyncHandler((req, res) => {
    if (!isLoopbackRequest(req)) {
      throw new ApiError(403, 'FORBIDDEN_NON_LOOPBACK', 'Signal endpoint only accessible on loopback');
    }
    const body = (req.body ?? {}) as { workerId?: unknown; cookie?: unknown };
    const workerId = resolveManualWorkerId(req, body.workerId);
    if (typeof body.cookie === 'string' && body.cookie.trim().length > 20) {
      BrowserAssistService.notifyManualCookieCaptured(workerId, body.cookie);
    }
    BrowserAssistService.notifyManualHomeRedirect(workerId);
    res.json({ success: true, data: { received: true, workerId: workerId ?? 0 } });
  })
);

apiV1Router.post(
  '/registration/manual-cookie-signal',
  asyncHandler((req, res) => {
    if (!isLoopbackRequest(req)) {
      throw new ApiError(403, 'FORBIDDEN_NON_LOOPBACK', 'Cookie signal endpoint only accessible on loopback');
    }
    const body = (req.body ?? {}) as {
      workerId?: unknown;
      cookie?: unknown;
      robloxUserId?: unknown;
      robloxUsername?: unknown;
      password?: unknown;
    };
    const workerId = resolveManualWorkerId(req, body.workerId);
    const cookieVal = typeof body.cookie === 'string' ? body.cookie.trim() : '';
    const accepted =
      cookieVal.length > 20
        ? BrowserAssistService.notifyManualCookieCaptured(workerId, cookieVal, {
          robloxUserId:
            typeof body.robloxUserId === 'string' && body.robloxUserId.trim()
              ? body.robloxUserId.trim()
              : null,
          robloxUsername:
            typeof body.robloxUsername === 'string' && body.robloxUsername.trim()
              ? body.robloxUsername.trim()
              : null,
          password:
            typeof body.password === 'string' && body.password.length >= 8
              ? body.password
              : null,
        })
        : false;
    res.json({ success: true, data: { received: accepted, workerId: workerId ?? 0 } });
  })
);

apiV1Router.get(
  '/registration/chrome-main-boot',
  asyncHandler((req, res) => {
    if (!isLoopbackRequest(req)) {
      throw new ApiError(403, 'FORBIDDEN_NON_LOOPBACK', 'Boot endpoint only accessible on loopback');
    }
    const bootToken =
      typeof req.query.bootToken === 'string' && /^[a-f0-9]{8,64}$/i.test(req.query.bootToken)
        ? req.query.bootToken
        : null;
    if (String(req.query.checkReady || '') === '1') {
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        success: true,
        data: {
          ready: isChromeMainBootTokenReady(bootToken),
        },
      });
      return;
    }

    const rawWid = Number(req.query.workerId);
    const workerId = Number.isInteger(rawWid) && rawWid > 0 ? rawWid : 1;
    res.cookie('rage_worker_id', String(workerId), {
      httpOnly: false,
      sameSite: 'lax',
      maxAge: 30 * 24 * 60 * 60 * 1000,
      path: '/',
    });
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    const rawSignupMode =
      typeof req.query.signupMode === 'string'
        ? req.query.signupMode
        : BrowserAssistService.getBatchState().config?.signupUrlMode;
    const targetSignupUrl = resolveRobloxSignupUrl(rawSignupMode);
    const redirectScript = bootToken
      ? `<script>(function(){var target=${JSON.stringify(targetSignupUrl)};var done=false;function go(){if(done)return;done=true;var s=document.getElementById('boot-msg');if(s){s.textContent='Ekstensi siap! Menghubungkan ke '+target+' (lewat proxy)...';}location.replace(target);}var fallback=setTimeout(go,3000);function poll(){if(done)return;fetch('/api/v1/registration/chrome-main-boot?checkReady=1&bootToken=${bootToken}',{cache:'no-store'}).then(function(r){return r.json();}).then(function(j){if(j&&j.data&&j.data.ready){clearTimeout(fallback);setTimeout(go,80);}else{setTimeout(poll,100);}}).catch(function(){setTimeout(poll,180);});}poll();})();</script>`
      : `<script>setTimeout(function(){location.replace(${JSON.stringify(targetSignupUrl)});},60);</script>`;
    res.send(
      `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="rage-worker-id" content="${workerId}"><title>RAGE Chrome Worker #${workerId}</title></head>` +
      `<body style="background:#0b0b12;color:#e2e8f0;font:13px monospace;padding:20px"><div id="boot-msg">Menyiapkan ekstensi autofill RAGE Google Chrome Utama Worker #${workerId}...</div>` +
      `${redirectScript}</body></html>`
    );
  })
);

apiV1Router.get(
  '/registration/chrome-extension-webhook',
  asyncHandler((req, res) => {
    if (!isLoopbackRequest(req)) {
      throw new ApiError(403, 'FORBIDDEN_NON_LOOPBACK', 'Webhook endpoint only accessible on loopback');
    }
    res.json({
      success: true,
      data: {
        ready: true,
        method: 'POST',
        usage:
          'Tempel URL ini ke kolom Webhook di popup ekstensi roblox-autofill (ekstensi mengirim akun otomatis lewat HTTP POST).',
      },
    });
  })
);

apiV1Router.post(
  '/registration/chrome-extension-webhook',
  asyncHandler((req, res) => {
    if (!isLoopbackRequest(req)) {
      throw new ApiError(403, 'FORBIDDEN_NON_LOOPBACK', 'Webhook endpoint only accessible on loopback');
    }
    const body = (req.body ?? {}) as { content?: unknown; workerId?: unknown };
    const content = typeof body.content === 'string' ? body.content : '';
    const explicitWid = resolveManualWorkerId(req, body.workerId);
    const result = BrowserAssistService.notifyChromeExtensionWebhookLine(content, explicitWid);
    res.json({
      success: true,
      data: result,
    });
  })
);

apiV1Router.post(
  '/registration/chrome-main-setup',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler((req, res) => {
    const mode = req.body?.mode === 'main' ? 'main' : 'template';
    const browserEngine = req.body?.browserEngine === 'EDGE' ? 'EDGE' : 'CHROME';
    const data = BrowserAssistService.openChromeMainSetupWindow(mode, browserEngine);
    res.json({
      success: true,
      data,
    });
  })
);

apiV1Router.post(
  '/registration/manual-error-signal',
  asyncHandler((req, res) => {
    if (!isLoopbackRequest(req)) {
      throw new ApiError(403, 'FORBIDDEN_NON_LOOPBACK', 'Signal endpoint only accessible on loopback');
    }
    const body = (req.body ?? {}) as { workerId?: unknown; reason?: unknown };
    const workerId = resolveManualWorkerId(req, body.workerId);
    const reason = typeof body.reason === 'string' ? body.reason : undefined;
    BrowserAssistService.notifyManualSignupError(workerId, reason);
    res.json({ success: true, data: { received: true, workerId: workerId ?? 0 } });
  })
);

apiV1Router.post(
  '/registration/manual-username-update',
  asyncHandler((req, res) => {
    if (!isLoopbackRequest(req)) {
      throw new ApiError(
        403,
        'FORBIDDEN_NON_LOOPBACK',
        'Username update endpoint only accessible on loopback'
      );
    }
    const body = (req.body ?? {}) as {
      workerId?: unknown;
      candidateId?: unknown;
      username?: unknown;
    };
    const workerId = resolveManualWorkerId(req, body.workerId);
    const candidateId = typeof body.candidateId === 'string' ? body.candidateId : undefined;
    const username = typeof body.username === 'string' ? body.username : '';
    const updated = BrowserAssistService.updateActiveWorkerUsername(workerId, candidateId, username);
    res.json({ success: true, data: { updated, workerId: workerId ?? 0 } });
  })
);

apiV1Router.get(
  '/registration/manual-autofill-bridge',
  asyncHandler((req, res) => {
    if (!isLoopbackRequest(req)) {
      throw new ApiError(403, 'FORBIDDEN_NON_LOOPBACK', 'Autofill bridge only accessible on loopback');
    }

    const originParam = typeof req.query.origin === 'string' ? req.query.origin : 'https://www.roblox.com';
    const workerId = resolveManualWorkerId(req);
    const activeTargets =
      !workerId && BrowserAssistService.getBatchState().workers.length > 1
        ? []
        : BrowserAssistService.getActiveAutofillTargets(workerId);

    // Izinkan popup window.opener menerima postMessage dari bridge lokal (override default COOP helmet)
    res.setHeader('Cross-Origin-Opener-Policy', 'unsafe-none');
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    res.type('html').send(
      renderManualAutofillBridgeHtml({
        targetOrigin: originParam,
        activeTargets,
      })
    );
  })
);

const markVerificationSchema = z.object({
  notes: z.string().max(1000).optional(),
});

apiV1Router.post(
  '/registration/:id/mark-verification-required',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler((req, res) => {
    const parsed = markVerificationSchema.parse(req.body ?? {});
    const event = RegistrationService.markVerificationRequired(String(req.params.id), {
      notes: parsed.notes,
      performedById: req.user?.id ?? null,
    });
    res.json({
      success: true,
      data: event,
    });
  })
);

// ============================================================================
// ACCOUNT RECORDS CRUD (/api/v1/accounts)
// ============================================================================
apiV1Router.get(
  '/accounts/export-formatted',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler((_req, res) => {
    const exported = AccountService.exportFormattedCredentials();

    res.json({
      success: true,
      data: exported,
    });
  })
);

const bulkIdsSchema = z.object({
  ids: z.array(z.string().trim().min(1)).min(1).max(5000),
});

const bulkUpdateAccountsSchema = z
  .object({
    ids: z.array(z.string().trim().min(1)).min(1).max(5000),
    category: z.string().trim().min(1).max(64).optional(),
    registrationStatus: z
      .enum(['REGISTERED', 'PENDING_CONFIRMATION', 'SUSPENDED', 'ARCHIVED'])
      .optional(),
    verificationStatus: z
      .enum(['UNVERIFIED', 'VERIFICATION_REQUIRED', 'VERIFIED'])
      .optional(),
  })
  .refine(
    (d) =>
      Boolean(d.category) ||
      Boolean(d.registrationStatus) ||
      Boolean(d.verificationStatus),
    { message: 'At least one field to update is required' }
  );

apiV1Router.post(
  '/accounts/bulk-export-formatted',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler((req, res) => {
    const parsed = bulkIdsSchema.parse(req.body);
    const exported = AccountService.exportFormattedCredentials(parsed.ids);
    res.json({
      success: true,
      data: exported,
    });
  })
);

apiV1Router.post(
  '/accounts/bulk-update',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler((req, res) => {
    const parsed = bulkUpdateAccountsSchema.parse(req.body);
    const result = AccountService.bulkUpdateAccounts(
      parsed.ids,
      {
        category: parsed.category,
        registrationStatus: parsed.registrationStatus,
        verificationStatus: parsed.verificationStatus,
      },
      req.user?.id ?? null
    );
    res.json({
      success: true,
      data: result,
    });
  })
);

apiV1Router.post(
  '/accounts/bulk-delete',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler((req, res) => {
    const parsed = bulkIdsSchema.parse(req.body);
    const result = AccountService.bulkDeleteAccounts(parsed.ids, req.user?.id ?? null);
    res.json({
      success: true,
      data: result,
    });
  })
);

apiV1Router.post(
  '/accounts/delete-all',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler((req, res) => {
    const result = AccountService.deleteAllAccounts(req.user?.id ?? null);
    res.json({
      success: true,
      data: result,
    });
  })
);

const takeAccountsSchema = z.object({
  quantity: z.coerce.number().int().min(1).max(5000),
  order: z.enum(['oldest', 'newest']).optional().default('oldest'),
  search: z.string().max(200).optional(),
  category: z.string().max(64).optional(),
  registrationStatus: z.string().max(64).optional(),
  verificationStatus: z.string().max(64).optional(),
});

apiV1Router.post(
  '/accounts/take',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler((req, res) => {
    const parsed = takeAccountsSchema.parse(req.body);
    const result = AccountService.takeAndDeleteAccounts(parsed, req.user?.id ?? null);
    res.json({
      success: true,
      data: result,
    });
  })
);

apiV1Router.get(
  '/accounts/ids',
  requireAuth,
  asyncHandler((req, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const registrationStatus =
      typeof req.query.registrationStatus === 'string' ? req.query.registrationStatus : undefined;
    const verificationStatus =
      typeof req.query.verificationStatus === 'string' ? req.query.verificationStatus : undefined;
    const tag = typeof req.query.tag === 'string' ? req.query.tag : undefined;

    const ids = AccountService.listMatchingAccountIds({
      search,
      category,
      registrationStatus,
      verificationStatus,
      tag,
    });

    res.json({
      success: true,
      data: {
        ids,
        total: ids.length,
      },
    });
  })
);

apiV1Router.get(
  '/accounts/:id/formatted-credential',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler((req, res) => {
    const acc = AccountService.getAccountById(String(req.params.id));
    if (!acc) {
      throw new ApiError(404, 'ACCOUNT_NOT_FOUND', 'Account record not found');
    }
    const formatted = CredentialVault.formatAccountCredentialLine(
      acc.robloxUsername,
      acc.credentialId
    );
    res.json({
      success: true,
      data: {
        id: acc.id,
        robloxUsername: acc.robloxUsername,
        formatted,
      },
    });
  })
);

apiV1Router.get(
  '/accounts',
  requireAuth,
  asyncHandler((req, res) => {
    const page = Number(req.query.page) || 1;
    const limit = Number(req.query.limit) || 100;
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const registrationStatus =
      typeof req.query.registrationStatus === 'string' ? req.query.registrationStatus : undefined;
    const verificationStatus =
      typeof req.query.verificationStatus === 'string' ? req.query.verificationStatus : undefined;
    const tag = typeof req.query.tag === 'string' ? req.query.tag : undefined;
    const sortBy = (
      ['created_at', 'updated_at', 'roblox_username', 'category'].includes(
        String(req.query.sortBy)
      )
        ? String(req.query.sortBy)
        : 'created_at'
    ) as 'created_at' | 'updated_at' | 'roblox_username' | 'category';
    const sortOrder = String(req.query.sortOrder).toLowerCase() === 'asc' ? 'asc' : 'desc';

    const list = AccountService.listAccounts({
      page,
      limit,
      search,
      category,
      registrationStatus,
      verificationStatus,
      tag,
      sortBy,
      sortOrder,
    });

    res.json({
      success: true,
      data: list.items,
      meta: {
        total: list.total,
        page: list.page,
        limit: list.limit,
        totalPages: list.totalPages,
      },
    });
  })
);

const createAccountSchema = z.object({
  robloxUsername: z
    .string()
    .trim()
    .min(3)
    .max(20)
    .regex(/^[a-zA-Z0-9_]+$/, 'Invalid Roblox username format'),
  robloxUserId: z
    .string()
    .trim()
    .regex(/^\d{1,20}$/, 'Roblox User ID must be numeric')
    .optional()
    .nullable(),
  password: z.string().min(8).max(128).optional().nullable(),
  category: z.string().trim().min(1).max(64).optional().default('STANDARD'),
  registrationStatus: z
    .enum(['REGISTERED', 'PENDING_CONFIRMATION', 'SUSPENDED', 'ARCHIVED'])
    .optional()
    .default('REGISTERED'),
  verificationStatus: z
    .enum(['UNVERIFIED', 'VERIFICATION_REQUIRED', 'VERIFIED'])
    .optional()
    .default('UNVERIFIED'),
  notes: z.string().max(2000).optional().nullable(),
  tags: z.array(z.string().max(32)).max(20).optional().default([]),
});

apiV1Router.post(
  '/accounts',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler((req, res) => {
    const parsed = createAccountSchema.parse(req.body);
    const created = AccountService.createAccount({
      ...parsed,
      createdById: req.user?.id ?? null,
    });
    res.status(201).json({
      success: true,
      data: created,
    });
  })
);

apiV1Router.get(
  '/accounts/:id',
  requireAuth,
  asyncHandler((req, res) => {
    const acc = AccountService.getAccountById(String(req.params.id));
    if (!acc) {
      throw new ApiError(404, 'ACCOUNT_NOT_FOUND', 'Account record not found');
    }
    res.json({
      success: true,
      data: acc,
    });
  })
);

const updateAccountSchema = z.object({
  robloxUsername: z
    .string()
    .trim()
    .min(3)
    .max(20)
    .regex(/^[a-zA-Z0-9_]+$/)
    .optional(),
  robloxUserId: z
    .string()
    .trim()
    .regex(/^\d{1,20}$/)
    .optional()
    .nullable(),
  password: z.string().min(8).max(128).optional().nullable(),
  category: z.string().trim().min(1).max(64).optional(),
  registrationStatus: z
    .enum(['REGISTERED', 'PENDING_CONFIRMATION', 'SUSPENDED', 'ARCHIVED'])
    .optional(),
  verificationStatus: z
    .enum(['UNVERIFIED', 'VERIFICATION_REQUIRED', 'VERIFIED'])
    .optional(),
  notes: z.string().max(2000).optional().nullable(),
  tags: z.array(z.string().max(32)).max(20).optional(),
});

apiV1Router.patch(
  '/accounts/:id',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler((req, res) => {
    const parsed = updateAccountSchema.parse(req.body);
    const updated = AccountService.updateAccount(String(req.params.id), {
      ...parsed,
      updatedById: req.user?.id ?? null,
    });
    res.json({
      success: true,
      data: updated,
    });
  })
);

apiV1Router.delete(
  '/accounts/:id',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler((req, res) => {
    AccountService.deleteAccount(String(req.params.id), req.user?.id ?? null);
    res.json({
      success: true,
      data: { id: req.params.id, deleted: true },
    });
  })
);

// ============================================================================
// ACTIVITY LOGS & SETTINGS (/api/v1/logs, /api/v1/settings)
// ============================================================================
apiV1Router.get(
  '/logs',
  requireAuth,
  asyncHandler((req, res) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(req.query.limit) || 25));
    const offset = (page - 1) * limit;
    const action = typeof req.query.action === 'string' ? req.query.action : undefined;
    const entityType = typeof req.query.entityType === 'string' ? req.query.entityType : undefined;

    const conditions: string[] = [];
    const values: (string | number)[] = [];
    if (action) {
      conditions.push('l.action = ?');
      values.push(action);
    }
    if (entityType) {
      conditions.push('l.entity_type = ?');
      values.push(entityType);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const countRow = db.raw
      .prepare(`SELECT COUNT(*) as total FROM activity_logs l ${whereClause}`)
      .get(...values) as { total: number };
    const total = Number(countRow?.total ?? 0);

    const rows = db.raw
      .prepare(
        `SELECT l.*, u.username as user_username
         FROM activity_logs l
         LEFT JOIN users u ON l.user_id = u.id
         ${whereClause}
         ORDER BY l.created_at DESC
         LIMIT ? OFFSET ?`
      )
      .all(...values, limit, offset) as unknown as Array<ActivityLogRecord & { user_username: string | null }>;

    const items = rows.map((r) => {
      let details: Record<string, unknown> = {};
      try {
        details = JSON.parse(r.details_json);
      } catch {
        details = {};
      }
      return {
        id: r.id,
        userId: r.user_id,
        username: r.user_username ?? 'system',
        action: r.action,
        entityType: r.entity_type,
        entityId: r.entity_id,
        details,
        ipAddress: r.ip_address,
        createdAt: r.created_at,
      };
    });

    res.json({
      success: true,
      data: items,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  })
);

const DEFAULT_SETTINGS = {
  generator: {
    defaultPrefix: 'rbx',
    defaultSuffix: '',
    defaultLength: 12,
    defaultPasswordLength: 16,
    includeSymbols: true,
    maxBatchSize: 'UNLIMITED',
  },
  security: {
    passwordHashing: 'Argon2id (19 MiB, 2 iterations)',
    sessionPolicy: 'HttpOnly + SameSite=Strict + CSRF Token',
    rbacEnabled: true,
    captchaBypassProhibited: true,
    humanSupervisionRequired: true,
  },
  storage: {
    vaultAlgorithm: 'AES-256-GCM (96-bit IV, 128-bit AuthTag)',
    keyLocation: 'External Environment Variable (VAULT_MASTER_KEY)',
    databaseEngine: 'PostgreSQL / ACID WAL SQL Engine',
    queueEngine: 'BullMQ / Persistent Job Queue',
  },
};

apiV1Router.get(
  '/settings',
  requireAuth,
  asyncHandler((_req, res) => {
    const row = db.raw
      .prepare('SELECT value_json FROM system_settings WHERE key = ?')
      .get('app_settings') as { value_json: string } | undefined;

    let saved: Record<string, unknown> = {};
    if (row) {
      try {
        saved = JSON.parse(row.value_json);
      } catch {
        saved = {};
      }
    }

    res.json({
      success: true,
      data: {
        ...DEFAULT_SETTINGS,
        generator: {
          ...DEFAULT_SETTINGS.generator,
          ...((saved.generator as Record<string, unknown>) ?? {}),
        },
      },
    });
  })
);

const updateSettingsSchema = z.object({
  generator: z.object({
    defaultPrefix: z.string().max(15).optional(),
    defaultSuffix: z.string().max(15).optional(),
    defaultLength: z.coerce.number().int().min(3).max(20).optional(),
    defaultPasswordLength: z.coerce.number().int().min(12).max(64).optional(),
    includeSymbols: z.boolean().optional(),
  }),
});

apiV1Router.patch(
  '/settings',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler((req, res) => {
    const parsed = updateSettingsSchema.parse(req.body);
    const now = new Date().toISOString();

    const merged = {
      ...DEFAULT_SETTINGS,
      generator: {
        ...DEFAULT_SETTINGS.generator,
        ...parsed.generator,
      },
    };

    db.raw
      .prepare(
        `INSERT INTO system_settings (key, value_json, updated_at)
         VALUES ('app_settings', ?, ?)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
      )
      .run(JSON.stringify(merged), now);

    db.logActivity({
      userId: req.user?.id ?? null,
      action: 'UPDATE_SETTINGS',
      entityType: 'SYSTEM_SETTINGS',
      entityId: 'app_settings',
      details: parsed.generator,
    });

    res.json({
      success: true,
      data: merged,
    });
  })
);

// ============================================================================
// DISCORD ACCOUNT STOCK & AUTO-DEPOSIT (20 MINUTES) (/api/v1/discord-stock)
// ============================================================================
const discordStockConfigSchema = z.object({
  enabled: z.boolean().optional(),
  intervalMinutes: z.coerce.number().int().min(1).max(1440).optional(),
  remoteSyncUrl: z.string().max(512).optional(),
  remoteSyncSecret: z.string().max(256).optional(),
  clearRemoteSyncSecret: z.boolean().optional(),
  vpsLabel: z.string().max(48).optional(),
});

const discordStockTestRemoteSchema = z.object({
  remoteSyncUrl: z.string().max(512).optional(),
  remoteSyncSecret: z.string().max(256).optional(),
});

const discordStockDepositSchema = z.object({
  quantity: z.coerce.number().int().min(1).optional(),
});

const discordStockDeleteSchema = z.object({
  ids: z.array(z.string().trim().min(1)).optional(),
  clearAll: z.boolean().optional(),
});

const discordStockTakeSchema = z.object({
  quantity: z.coerce.number().int().min(1).max(5000),
  order: z.enum(['oldest', 'newest']).optional().default('oldest'),
  search: z.string().max(200).optional(),
  syncFilter: z.enum(['ALL', 'SYNCED', 'PENDING']).optional().default('ALL'),
});

apiV1Router.get(
  '/discord-stock/status',
  requireAuth,
  asyncHandler(async (_req, res) => {
    await DiscordStockService.reconcileConsumedFromRemoteBot();
    res.json({
      success: true,
      data: DiscordStockService.getStatus(),
    });
  })
);

apiV1Router.patch(
  '/discord-stock/config',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler((req, res) => {
    const parsed = discordStockConfigSchema.parse(req.body ?? {});
    const status = DiscordStockService.updateAutoDepositConfig({
      ...parsed,
      performedById: req.user?.id ?? null,
    });
    res.json({
      success: true,
      data: status,
    });
  })
);

apiV1Router.post(
  '/discord-stock/test-remote',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler(async (req, res) => {
    const parsed = discordStockTestRemoteSchema.parse(req.body ?? {});
    const result = await DiscordStockService.testRemoteConnection(parsed);
    res.json({
      success: true,
      data: result,
    });
  })
);

apiV1Router.post(
  '/discord-stock/deposit-now',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler(async (req, res) => {
    const parsed = discordStockDepositSchema.parse(req.body ?? {});
    const result = await DiscordStockService.depositAccountsToDiscordStock({
      quantity: parsed.quantity,
      mode: 'MANUAL',
      performedById: req.user?.id ?? null,
    });
    res.json({
      success: true,
      data: result,
    });
  })
);

apiV1Router.post(
  '/discord-stock/sync-bot',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler(async (_req, res) => {
    DiscordStockService.reconcileConsumedFromLocalBot(undefined, true);
    await DiscordStockService.reconcileConsumedFromRemoteBot(true);
    const syncRes = await DiscordStockService.retrySyncPendingToBot();
    res.json({
      success: true,
      data: {
        ...syncRes,
        status: DiscordStockService.getStatus(),
      },
    });
  })
);

apiV1Router.get(
  '/discord-stock',
  requireAuth,
  asyncHandler(async (req, res) => {
    await DiscordStockService.reconcileConsumedFromRemoteBot();
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.max(1, Math.min(200, Number(req.query.limit) || 25));
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const syncFilter =
      req.query.syncFilter === 'SYNCED' || req.query.syncFilter === 'PENDING'
        ? req.query.syncFilter
        : 'ALL';
    const data = DiscordStockService.listDiscordStock({ page, limit, search, syncFilter });
    res.json({
      success: true,
      data: data.items,
      meta: {
        total: data.total,
        page: data.page,
        limit: data.limit,
        totalPages: data.totalPages,
      },
    });
  })
);

apiV1Router.get(
  '/discord-stock/export',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler(async (req, res) => {
    await DiscordStockService.reconcileConsumedFromRemoteBot(true);
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const syncFilter =
      req.query.syncFilter === 'SYNCED' || req.query.syncFilter === 'PENDING'
        ? req.query.syncFilter
        : 'ALL';
    const exported = DiscordStockService.exportDiscordStockFormatted({ search, syncFilter });
    res.json({
      success: true,
      data: exported,
    });
  })
);

apiV1Router.get(
  '/discord-stock/:id/formatted-credential',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler((req, res) => {
    const item = DiscordStockService.getFormattedCredentialById(String(req.params.id));
    if (!item) {
      throw new ApiError(404, 'DISCORD_STOCK_NOT_FOUND', 'Discord stock record not found');
    }
    res.json({
      success: true,
      data: item,
    });
  })
);

apiV1Router.post(
  '/discord-stock/take',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler(async (req, res) => {
    const parsed = discordStockTakeSchema.parse(req.body ?? {});
    const result = await DiscordStockService.takeAndDeleteDiscordStock({
      ...parsed,
      performedById: req.user?.id ?? null,
    });
    res.json({
      success: true,
      data: result,
    });
  })
);

const discordStockReturnToVaultSchema = z.object({
  quantity: z.coerce.number().int().min(1).max(5000).optional(),
  ids: z.array(z.string().trim().min(1)).max(5000).optional(),
  order: z.enum(['oldest', 'newest']).optional().default('oldest'),
  search: z.string().max(200).optional(),
  syncFilter: z.enum(['ALL', 'SYNCED', 'PENDING']).optional().default('ALL'),
});

apiV1Router.post(
  '/discord-stock/return-to-vault',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler(async (req, res) => {
    const parsed = discordStockReturnToVaultSchema.parse(req.body ?? {});
    const result = await DiscordStockService.returnDiscordStockToVault({
      ...parsed,
      performedById: req.user?.id ?? null,
    });
    res.json({
      success: true,
      data: result,
    });
  })
);

apiV1Router.delete(
  '/discord-stock',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler((req, res) => {
    const parsed = discordStockDeleteSchema.parse(req.body ?? {});
    const result = DiscordStockService.deleteDiscordStock({
      ids: parsed.ids,
      clearAll: parsed.clearAll,
      performedById: req.user?.id ?? null,
    });
    res.json({
      success: true,
      data: {
        ...result,
        status: DiscordStockService.getStatus(),
      },
    });
  })
);

// ============================================================================
// ACCOUNT HISTORY (SOLD / REPLACE / TAKEN / CLEARED / DELETED)
// ============================================================================
const accountHistoryDeleteSchema = z.object({
  ids: z.array(z.string().trim().min(1)).optional(),
  clearAll: z.boolean().optional(),
  disposition: z.string().max(32).optional(),
});

apiV1Router.get(
  '/account-history',
  requireAuth,
  asyncHandler(async (req, res) => {
    DiscordStockService.reconcileConsumedFromLocalBot();
    await DiscordStockService.reconcileConsumedFromRemoteBot();
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.max(1, Math.min(200, Number(req.query.limit) || 25));
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const disposition =
      typeof req.query.disposition === 'string' ? req.query.disposition : undefined;
    const source = typeof req.query.source === 'string' ? req.query.source : undefined;
    const data = AccountHistoryService.listHistory({
      page,
      limit,
      search,
      disposition,
      source,
    });
    res.json({
      success: true,
      data: {
        items: data.items,
        summary: data.summary,
      },
      meta: {
        total: data.total,
        page: data.page,
        limit: data.limit,
        totalPages: data.totalPages,
      },
    });
  })
);

apiV1Router.get(
  '/account-history/export',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler(async (req, res) => {
    DiscordStockService.reconcileConsumedFromLocalBot();
    await DiscordStockService.reconcileConsumedFromRemoteBot();
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const disposition =
      typeof req.query.disposition === 'string' ? req.query.disposition : undefined;
    const source = typeof req.query.source === 'string' ? req.query.source : undefined;
    const exported = AccountHistoryService.exportHistoryFormatted({
      search,
      disposition,
      source,
    });
    res.json({
      success: true,
      data: exported,
    });
  })
);

apiV1Router.get(
  '/account-history/:id/formatted-credential',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler((req, res) => {
    const item = AccountHistoryService.getFormattedCredentialById(String(req.params.id));
    if (!item) {
      throw new ApiError(404, 'HISTORY_ITEM_NOT_FOUND', 'Account history record not found');
    }
    res.json({
      success: true,
      data: item,
    });
  })
);

apiV1Router.delete(
  '/account-history',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler((req, res) => {
    const parsed = accountHistoryDeleteSchema.parse(req.body ?? {});
    const result = AccountHistoryService.deleteHistory({
      ids: parsed.ids,
      clearAll: parsed.clearAll,
      disposition: parsed.disposition,
      performedById: req.user?.id ?? null,
    });
    res.json({
      success: true,
      data: result,
    });
  })
);

// ============================================================================
// BULK TOOLS (IMPORT ACCOUNTS & DELETE ACCOUNTS BY PASTE) (/api/v1/bulk-tools)
// ============================================================================
const bulkToolsImportSchema = z.object({
  lines: z.array(z.string().max(4096)).min(1).max(100000),
  target: z.enum(['ACCOUNTS_VAULT', 'DISCORD_STOCK']).default('ACCOUNTS_VAULT'),
  category: z.string().trim().min(1).max(64).optional().default('STANDARD'),
});

const bulkToolsDeleteSchema = z.object({
  lines: z.array(z.string().max(4096)).min(1).max(100000),
  scope: z.enum(['ALL', 'ACCOUNTS_VAULT', 'DISCORD_STOCK']).default('ALL'),
});

apiV1Router.post(
  '/bulk-tools/import',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler(async (req, res) => {
    const parsed = bulkToolsImportSchema.parse(req.body ?? {});
    const result = await BulkToolsService.bulkImportAccounts({
      lines: parsed.lines,
      target: parsed.target,
      category: parsed.category,
      performedById: req.user?.id ?? null,
    });
    res.json({
      success: true,
      data: result,
    });
  })
);

apiV1Router.post(
  '/bulk-tools/delete',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const parsed = bulkToolsDeleteSchema.parse(req.body ?? {});
    const result = await BulkToolsService.bulkDeleteByUsernames({
      lines: parsed.lines,
      scope: parsed.scope,
      performedById: req.user?.id ?? null,
    });
    res.json({
      success: true,
      data: result,
    });
  })
);

// ============================================================================
// MULTI-VPS VAULT HUB SYNC (VAULT-TO-VAULT AUTO-PUSH) (/api/v1/vault-hub)
// ============================================================================
const vaultHubConfigSchema = z.object({
  enabled: z.boolean().optional(),
  allowRemoteControl: z.boolean().optional(),
  hubUrl: z.string().max(500).optional(),
  hubSecret: z.string().max(300).optional(),
  clearHubSecret: z.boolean().optional(),
  vpsLabel: z.string().max(48).optional(),
  deleteLocalAfterPush: z.boolean().optional(),
});

const vaultHubCommandSchema = z.object({
  action: z.enum([
    'BATCH_START',
    'BATCH_PAUSE',
    'BATCH_RESUME',
    'BATCH_STOP',
    'SAVE_PROXY',
    'HPROXY_IMPORT',
    'SYNC_MASTER_PROFILE',
    'INSTALL_CAMOUFOX',
    'INSTALL_FINGERPRINT_CHROMIUM',
    'SET_FINGERPRINT_CHROMIUM_OMO_KEY',
    'OPEN_CAMOUFOX_MASTER_SETUP',
    'SET_CAMOUFOX_OMO_KEY',
    'RESET_PROFILES',
    'GET_STATE',
  ]),
  payload: z.record(z.unknown()).optional(),
});

const vaultHubTestSchema = z.object({
  hubUrl: z.string().max(500).optional(),
  hubSecret: z.string().max(300).optional(),
});

const vaultHubReceivePushSchema = z.object({
  sourceLabel: z.string().max(64).optional(),
  accounts: z
    .array(
      z.object({
        robloxUsername: z.string().min(1).max(64),
        robloxUserId: z.string().max(32).nullable().optional(),
        password: z.string().max(500).nullable().optional(),
        cookie: z.string().max(4096).nullable().optional(),
        category: z.string().max(64).optional(),
        verificationStatus: z
          .enum(['UNVERIFIED', 'VERIFICATION_REQUIRED', 'VERIFIED'])
          .optional(),
        notes: z.string().max(1000).nullable().optional(),
        tags: z.array(z.string().max(64)).max(20).optional(),
        createdAt: z.string().max(64).nullable().optional(),
      })
    )
    .min(1)
    .max(500),
});

apiV1Router.get(
  '/vault-hub/status',
  requireAuth,
  asyncHandler((req, res) => {
    const includeSecret = req.user?.role === 'ADMIN' || req.user?.role === 'OPERATOR';
    res.json({
      success: true,
      data: VaultHubSyncService.getStatus(includeSecret),
    });
  })
);

apiV1Router.post(
  '/vault-hub/config',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler((req, res) => {
    const parsed = vaultHubConfigSchema.parse(req.body ?? {});
    const status = VaultHubSyncService.updateConfig({
      ...parsed,
      performedById: req.user?.id ?? null,
    });
    res.json({
      success: true,
      data: status,
    });
  })
);

apiV1Router.post(
  '/vault-hub/regenerate-secret',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler((req, res) => {
    const status = VaultHubSyncService.regenerateReceiveSecret(req.user?.id ?? null);
    res.json({
      success: true,
      data: status,
    });
  })
);

apiV1Router.post(
  '/vault-hub/test',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler(async (req, res) => {
    const parsed = vaultHubTestSchema.parse(req.body ?? {});
    const result = await VaultHubSyncService.testRemoteHubConnection(parsed);
    res.json({
      success: true,
      data: result,
    });
  })
);

apiV1Router.post(
  '/vault-hub/push-now',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler(async (_req, res) => {
    const pushRes = await VaultHubSyncService.pushPendingToHub(true);
    res.json({
      success: true,
      data: {
        ...pushRes,
        status: VaultHubSyncService.getStatus(true),
      },
    });
  })
);

apiV1Router.get(
  '/vault-hub/receive/ping',
  asyncHandler((req, res) => {
    if (!VaultHubSyncService.isAuthorizedBearer(req.headers.authorization)) {
      throw new ApiError(401, 'UNAUTHORIZED_VAULT_HUB', 'Sync Secret Key tidak valid');
    }
    const status = VaultHubSyncService.getStatus(false);
    res.json({
      success: true,
      data: {
        ok: true,
        vpsLabel: status.vpsLabel,
        activeVaultCount: status.activeVaultCount,
      },
    });
  })
);

apiV1Router.post(
  '/vault-hub/receive/push',
  asyncHandler((req, res) => {
    if (!VaultHubSyncService.isAuthorizedBearer(req.headers.authorization)) {
      throw new ApiError(401, 'UNAUTHORIZED_VAULT_HUB', 'Sync Secret Key tidak valid');
    }
    const parsed = vaultHubReceivePushSchema.parse(req.body ?? {});
    const result = VaultHubSyncService.receiveAccountsFromRemoteVps({
      sourceLabel: parsed.sourceLabel,
      accounts: parsed.accounts,
    });
    res.json({
      success: true,
      data: result,
    });
  })
);

apiV1Router.post(
  '/vault-hub/receive/worker-poll',
  asyncHandler(async (req, res) => {
    if (!VaultHubSyncService.isAuthorizedBearer(req.headers.authorization)) {
      throw new ApiError(401, 'UNAUTHORIZED_VAULT_HUB', 'Sync Secret Key tidak valid');
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const result = await VaultHubSyncService.handleWorkerPoll({
      nodeId: typeof body.nodeId === 'string' ? body.nodeId : '',
      vpsLabel: typeof body.vpsLabel === 'string' ? body.vpsLabel : undefined,
      allowRemoteControl:
        typeof body.allowRemoteControl === 'boolean' ? body.allowRemoteControl : undefined,
      hostname: typeof body.hostname === 'string' ? body.hostname : undefined,
      platform: typeof body.platform === 'string' ? body.platform : undefined,
      batchState: (body.batchState as any) ?? undefined,
      firefoxProfileInfo: (body.firefoxProfileInfo as any) ?? undefined,
      proxyConfig: (body.proxyConfig as any) ?? undefined,
      discordAutoDepositEnabled:
        typeof body.discordAutoDepositEnabled === 'boolean'
          ? body.discordAutoDepositEnabled
          : undefined,
      holdMs: typeof body.holdMs === 'number' ? body.holdMs : undefined,
      commandResult: (body.commandResult as any) ?? undefined,
    });
    res.json({
      success: true,
      data: result,
    });
  })
);

apiV1Router.get(
  '/vault-hub/nodes',
  requireAuth,
  asyncHandler((req, res) => {
    const watchNodeId = typeof req.query.watchNodeId === 'string' ? req.query.watchNodeId : undefined;
    const nodes = VaultHubSyncService.listRemoteNodes(watchNodeId);
    res.json({
      success: true,
      data: { nodes },
    });
  })
);

apiV1Router.post(
  '/vault-hub/nodes/:nodeId/command',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler(async (req, res) => {
    const parsed = vaultHubCommandSchema.parse(req.body ?? {});
    const result = await VaultHubSyncService.dispatchRemoteCommand({
      nodeId: String(req.params.nodeId),
      action: parsed.action,
      payload: parsed.payload ?? {},
    });
    res.json({
      success: true,
      data: result,
    });
  })
);

apiV1Router.delete(
  '/vault-hub/nodes/:nodeId',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler((req, res) => {
    const removed = VaultHubSyncService.removeRemoteNode(String(req.params.nodeId));
    res.json({
      success: true,
      data: { removed },
    });
  })
);

// --- WSRB (W Service) Auto-Push Routes ---
const wsrbConfigSchema = z.object({
  enabled: z.boolean().optional(),
  apiBaseUrl: z.string().max(300).optional(),
  apiKey: z.string().max(300).optional(),
  clearApiKey: z.boolean().optional(),
  folderId: z.union([z.coerce.number().int().min(1), z.null()]).optional(),
  folderName: z.string().max(120).nullable().optional(),
  folderKind: z.string().max(32).nullable().optional(),
  intervalMinutes: z.coerce.number().int().min(1).max(1440).optional(),
  maxAccountsPerRun: z.coerce.number().int().min(0).max(5000).optional(),
  lineFormat: z.enum(['USER_PASS_COOKIE', 'USER_COOKIE', 'COOKIE_ONLY']).optional(),
  proxyMode: z.enum(['auto', 'none']).optional(),
  startOnImport: z.boolean().optional(),
  order: z.enum(['oldest', 'newest']).optional(),
  deleteLocalAfterPush: z.boolean().optional(),
});

const wsrbFoldersSchema = z.object({
  apiKey: z.string().max(300).optional(),
  apiBaseUrl: z.string().max(300).optional(),
});

apiV1Router.get(
  '/wsrb-sync/status',
  requireAuth,
  asyncHandler((_req, res) => {
    res.json({
      success: true,
      data: WsrbSyncService.getStatus(),
    });
  })
);

apiV1Router.put(
  '/wsrb-sync/config',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler((req, res) => {
    const parsed = wsrbConfigSchema.parse(req.body ?? {});
    const status = WsrbSyncService.updateConfig(parsed);
    db.logActivity({
      userId: req.user?.id ?? null,
      action: 'WSRB_CONFIG_UPDATED',
      entityType: 'WSRB_SYNC',
      details: {
        enabled: status.enabled,
        folderId: status.folderId,
        folderName: status.folderName,
        intervalMinutes: status.intervalMinutes,
        maxAccountsPerRun: status.maxAccountsPerRun,
        lineFormat: status.lineFormat,
        deleteLocalAfterPush: status.deleteLocalAfterPush,
      },
    });
    res.json({
      success: true,
      data: status,
    });
  })
);

apiV1Router.post(
  '/wsrb-sync/folders',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler(async (req, res) => {
    const parsed = wsrbFoldersSchema.parse(req.body ?? {});
    const result = await WsrbSyncService.listFolders(parsed);
    res.json({
      success: true,
      data: result,
    });
  })
);

apiV1Router.post(
  '/wsrb-sync/push-now',
  requireAuth,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler(async (req, res) => {
    const result = await WsrbSyncService.pushNow({
      force: true,
      trigger: 'MANUAL',
      performedById: req.user?.id ?? null,
    });
    res.json({
      success: true,
      data: result,
    });
  })
);
