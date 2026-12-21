import { execFile, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import tls from 'node:tls';
import {
  CamoucatFetcher,
  INSTALL_DIR,
  installedVerStr,
  launchOptions,
  listInstalled,
} from 'camoucat';

import { env } from '../config/env.js';
import { buildManualUserscriptSource } from './robloxFormFiller.js';
import type { MasterCamoufoxProfileStatus } from './firefoxManualCapture.js';
import { isFirefoxProfileLocked } from './firefoxMarionetteDriver.js';
import {
  MEDIA_FILE_EXTENSIONS,
  normalizeStaticMediaPolicy,
  VERIFICATION_EXCLUDED_DOMAINS,
  type ProxyStaticBypassMode,
  type StaticMediaPolicy,
} from './localProxyBridge.js';
import type { WindowRect } from './windowTiling.js';

export interface CamoufoxStatus {
  installed: boolean;
  executablePath: string | null;
  version: string | null;
  installDir: string;
  installing: boolean;
  installMessage: string | null;
  installError: string | null;
  updatedAt: string;
  masterProfile?: MasterCamoufoxProfileStatus;
}

export interface CamoufoxManualLaunchBundle {
  executablePath: string;
  env: Record<string, string>;
  extraPrefs: Record<string, unknown>;
  headless: boolean;
  geoipRequested: boolean;
  geoipApplied: boolean;
  geoipFallbackReason?: string;
}

function getCamoufoxBinaryRelPaths(): string[] {
  if (process.platform === 'win32') return ['camoucat.exe', 'camoufox.exe'];
  if (process.platform === 'darwin') {
    return [
      path.join('Camoucat.app', 'Contents', 'MacOS', 'camoucat'),
      path.join('Camoufox.app', 'Contents', 'MacOS', 'camoufox'),
    ];
  }
  return ['camoucat-bin', 'camoufox-bin'];
}

function findExecutableUnderDir(rootDir: string, maxDepth = 4): string | null {
  if (!rootDir || !fs.existsSync(rootDir)) return null;
  for (const binRel of getCamoufoxBinaryRelPaths()) {
    const direct = path.join(rootDir, binRel);
    if (fs.existsSync(direct)) return direct;
  }
  if (maxDepth <= 0) return null;

  try {
    for (const ent of fs.readdirSync(rootDir, { withFileTypes: true })) {
      if (!ent.isDirectory()) continue;
      const found = findExecutableUnderDir(path.join(rootDir, ent.name), maxDepth - 1);
      if (found) return found;
    }
  } catch {
    // ignore unreadable directory
  }
  return null;
}

export function getBundledCamoufoxExtensionsDir(): string {
  return path.resolve(process.cwd(), 'assets', 'camoufox_extensions');
}

export function getCamoufoxAutofillAddonDir(workerId?: number): string {
  const folder =
    workerId && Number.isInteger(workerId) && workerId > 0
      ? `rage-autofill-w${workerId}`
      : 'rage-autofill';
  return path.resolve(process.cwd(), 'data', 'camoufox_addons', folder);
}

/**
 * Menghasilkan/memperbarui ekstensi WebExtension unpacked bawaan (`data/camoufox_addons/rage-autofill-w<N>/`)
 * dari `buildManualUserscriptSource()` agar seluruh worker Camoufox (Headed maupun Headless)
 * langsung memiliki RAGE Autofill 0-Klik aktif secara native lewat `CAMOU_CONFIG.addons`
 * dengan `workerId` tertanam langsung (kebal terhadap Total Cookie Protection / `cookieBehavior=5`
 * yang sebelumnya membuat `fetch()` dari background script mengirim `Cookie: ""` pada multi-worker).
 */
export function ensureCamoufoxRageAutofillAddon(
  apiBaseUrl = 'http://127.0.0.1:4000',
  workerId?: number,
  stripDecorativeMedia = true,
  staticMediaPolicy?: Partial<StaticMediaPolicy>
): string {
  const validWorkerId =
    workerId && Number.isInteger(workerId) && workerId > 0 ? workerId : null;
  const addonDir = getCamoufoxAutofillAddonDir(validWorkerId ?? undefined);
  const cleanBase = apiBaseUrl.replace(/\/+$/, '');
  const initialStaticPolicy = normalizeStaticMediaPolicy(staticMediaPolicy);
  const userscriptBody = buildManualUserscriptSource(cleanBase, {
    stripDecorativeBg: stripDecorativeMedia,
  });

  const manifestJson = JSON.stringify(
    {
      manifest_version: 2,
      name: validWorkerId
        ? `RAGE Autofill Worker #${validWorkerId} (Camoufox Built-in)`
        : 'RAGE Autofill (Camoufox Built-in)',
      version: '1.6.3',
      description: 'Autofill & kontrol worker Roblox CreateAccount 0-Klik bawaan RAGE untuk Camoufox',
      browser_specific_settings: {
        gecko: {
          id: 'rage-autofill@camoufox.local',
          strict_min_version: '102.0',
        },
      },
      permissions: ['<all_urls>', 'cookies', 'webRequest', 'webRequestBlocking'],
      background: {
        scripts: ['background.js'],
      },
      content_scripts: [
        {
          matches: [
            'https://www.roblox.com/CreateAccount*',
            'https://www.roblox.com/createaccount*',
            'https://www.roblox.com/*/CreateAccount*',
            'https://www.roblox.com/*/createaccount*',
            'https://www.roblox.com/*',
            'https://web.roblox.com/CreateAccount*',
            'https://web.roblox.com/createaccount*',
            'https://web.roblox.com/*/CreateAccount*',
            'https://web.roblox.com/*/createaccount*',
            'https://web.roblox.com/*',
            'https://www.roblox.com/home*',
            'https://www.roblox.com/*/home*',
            'https://web.roblox.com/home*',
            'https://web.roblox.com/*/home*',
            'https://www.roblox.cn/*',
            'https://roblox.cn/*',
            'http://www.roblox.cn/*',
            'http://roblox.cn/*',
            'https://*.px-cdn.net/*',
            'https://*.px-cloud.net/*',
            'https://*.perimeterx.net/*',
            'https://*.arkoselabs.com/*',
            'https://*.funcaptcha.com/*',
          ],
          js: ['content.js'],
          run_at: 'document_start',
          all_frames: true,
        },
      ],
    },
    null,
    2
  );

  const backgroundJs = [
    "'use strict';",
    `const API_BASE_URL = ${JSON.stringify(cleanBase)};`,
    `const PINNED_WORKER_ID = ${validWorkerId !== null ? String(validWorkerId) : 'null'};`,
    `const STRIP_DECORATIVE_MEDIA = ${stripDecorativeMedia ? 'true' : 'false'};`,
    "const TRANSPARENT_GIF_URL = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';",
    `const VERIFICATION_EXCLUDED_DOMAINS = ${JSON.stringify(VERIFICATION_EXCLUDED_DOMAINS)};`,
    `const MEDIA_EXTS = ${JSON.stringify(MEDIA_FILE_EXTENSIONS)};`,
    'function parseManualExtsFx(raw) {',
    "  if (!raw || typeof raw !== 'string') return [];",
    '  const out = [];',
    '  const seen = new Set();',
    '  const tokens = raw.split(/[;,\\s]+/).map((t) => t.trim().toLowerCase()).filter(Boolean);',
    '  for (const tok of tokens) {',
    "    let ext = '';",
    '    if (/^\\*\\.[a-z0-9]{1,10}$/.test(tok)) ext = tok.slice(1);',
    '    else if (/^\\.[a-z0-9]{1,10}$/.test(tok)) ext = tok;',
    "    else if (/^[a-z0-9]{1,8}$/.test(tok)) ext = '.' + tok;",
    '    if (ext && !seen.has(ext) && out.length < 32) { seen.add(ext); out.push(ext); }',
    '  }',
    '  return out;',
    '}',
    'function isVerificationHostFx(h) {',
    '  for (let i = 0; i < VERIFICATION_EXCLUDED_DOMAINS.length; i++) {',
    '    const d = VERIFICATION_EXCLUDED_DOMAINS[i];',
    "    if (h === d || h.endsWith('.' + d)) return true;",
    '  }',
    '  return false;',
    '}',
    'function endsWithAnyExtFx(urlStr, exts) {',
    '  if (!exts || exts.length === 0) return false;',
    '  let p = "";',
    '  try { p = new URL(urlStr).pathname.toLowerCase(); } catch (_e) { p = String(urlStr || "").split(/[?#]/)[0].toLowerCase(); }',
    '  for (let i = 0; i < exts.length; i++) {',
    '    if (p.endsWith(exts[i])) return true;',
    '  }',
    '  return false;',
    '}',
    `const activeStaticPolicy = { mode: ${JSON.stringify(initialStaticPolicy.staticBypassMode)}, rules: ${JSON.stringify(initialStaticPolicy.staticBypassRules)}, disableImages: ${initialStaticPolicy.disableImages ? 'true' : 'false'}, extensions: parseManualExtsFx(${JSON.stringify(initialStaticPolicy.staticBypassRules)}) };`,
    'function updateStaticPolicyFx(data) {',
    '  if (!data) return;',
    '  const m = data.proxyStaticBypassMode;',
    "  if (m === 'OFF' || m === 'AUTO' || m === 'MANUAL' || m === 'DATA_SAVER') activeStaticPolicy.mode = m;",
    "  if (typeof data.proxyStaticBypassRules === 'string') { activeStaticPolicy.rules = data.proxyStaticBypassRules; activeStaticPolicy.extensions = parseManualExtsFx(data.proxyStaticBypassRules); }",
    "  if (typeof data.proxyDisableImages === 'boolean') activeStaticPolicy.disableImages = data.proxyDisableImages;",
    '}',
    'if (browser.webRequest && browser.webRequest.onBeforeRequest) {',
    '  try {',
    '    browser.webRequest.onBeforeRequest.addListener(',
    '      (details) => {',
    "        if (activeStaticPolicy.mode === 'OFF' && !activeStaticPolicy.disableImages) return {};",
    '        const reqUrl = String((details && details.url) || "");',
    "        if (!reqUrl.startsWith('http://') && !reqUrl.startsWith('https://')) return {};",
    '        let host = "";',
    '        try { host = new URL(reqUrl).hostname.toLowerCase(); } catch (_e) { return {}; }',
    "        if (!host || host === '127.0.0.1' || host === 'localhost') return {};",
    '        const rtype = (details && details.type) || "";',
    "        if (activeStaticPolicy.disableImages && (rtype === 'image' || rtype === 'imageset') && !isVerificationHostFx(host)) {",
    '          return { redirectUrl: TRANSPARENT_GIF_URL };',
    '        }',
    "        if (activeStaticPolicy.mode === 'DATA_SAVER' && (rtype === 'media' || endsWithAnyExtFx(reqUrl, MEDIA_EXTS))) {",
    '          return { cancel: true };',
    '        }',
    "        if (activeStaticPolicy.mode === 'MANUAL' && !isVerificationHostFx(host) && rtype !== 'main_frame' && rtype !== 'sub_frame' && rtype !== 'xmlhttprequest' && endsWithAnyExtFx(reqUrl, activeStaticPolicy.extensions)) {",
    '          return { cancel: true };',
    '        }',
    '        return {};',
    '      },',
    "      { urls: ['<all_urls>'] },",
    "      ['blocking']",
    '    );',
    '  } catch (_e) {}',
    '}',
    'if (STRIP_DECORATIVE_MEDIA && browser.webRequest && browser.webRequest.onBeforeRequest) {',
    '  try {',
    '    browser.webRequest.onBeforeRequest.addListener(',
    '      () => ({ redirectUrl: TRANSPARENT_GIF_URL }),',
    '      {',
    '        urls: [',
    "          '*://images.rbxcdn.com/*',",
    "          '*://static.rbxcdn.com/*',",
    "          '*://tr.rbxcdn.com/*',",
    "          '*://t0.rbxcdn.com/*',",
    "          '*://t1.rbxcdn.com/*',",
    "          '*://t2.rbxcdn.com/*',",
    "          '*://t3.rbxcdn.com/*',",
    "          '*://t4.rbxcdn.com/*',",
    "          '*://t5.rbxcdn.com/*',",
    "          '*://t6.rbxcdn.com/*',",
    "          '*://t7.rbxcdn.com/*',",
    "          '*://t8.rbxcdn.com/*',",
    "          '*://t9.rbxcdn.com/*',",
    '        ],',
    "        types: ['image', 'media'],",
    '      },',
    '      ["blocking"]',
    '    );',
    '    browser.webRequest.onBeforeRequest.addListener(',
    '      async (details) => {',
    '        try {',
    '          const liveCk = lastPushedCookie || (await readRoblosecurityInBg());',
    '          if (liveCk && liveCk.length > 20) {',
    "            void pushCapturedCookieBg(liveCk, 'webrequest_home_halt');",
    '            const wid = await resolveWorkerIdBg();',
    "            fetch(API_BASE_URL + '/api/v1/registration/manual-home-signal', {",
    "              method: 'POST',",
    "              headers: { 'Content-Type': 'application/json' },",
    "              credentials: 'include',",
    "              body: JSON.stringify({ workerId: wid || 0, url: (details && details.url) || 'https://www.roblox.com/home', cookie: liveCk }),",
    '            }).catch(() => {});',
    "            return { redirectUrl: 'about:blank' };",
    '          }',
    '        } catch (_e) {}',
    '        return {};',
    '      },',
    '      {',
    '        urls: [',
    "          '*://www.roblox.com/home*',",
    "          '*://www.roblox.com/*/home*',",
    "          '*://web.roblox.com/home*',",
    "          '*://web.roblox.com/*/home*',",
    '        ],',
    "        types: ['main_frame'],",
    '      },',
    "      ['blocking']",
    '    );',
    '  } catch (_e) {}',
    '}',
    'async function resolveWorkerIdBg() {',
    '  if (PINNED_WORKER_ID) return PINNED_WORKER_ID;',
    '  try {',
    "    const ck = (await browser.cookies.get({ url: 'http://127.0.0.1/', name: 'rage_worker_id' })) ||",
    "               (await browser.cookies.get({ url: 'http://localhost/', name: 'rage_worker_id' }));",
    '    const n = ck && Number(ck.value);',
    '    if (Number.isInteger(n) && n > 0) return n;',
    '  } catch (_e) {}',
    '  return null;',
    '}',
    'async function readRoblosecurityInBg() {',
    '  try {',
    '    let list = [];',
    '    try {',
    "      list = await browser.cookies.getAll({ name: '.ROBLOSECURITY', firstPartyDomain: null });",
    '    } catch (_e) {',
    "      list = await browser.cookies.getAll({ name: '.ROBLOSECURITY' });",
    '    }',
    '    for (const c of list || []) {',
    "      if (c && c.value && c.value.length > 20 && /roblox\\.com$/i.test(String(c.domain || ''))) {",
    '        return c.value;',
    '      }',
    '    }',
    '  } catch (_e) {}',
    '  return null;',
    '}',
    "let lastPushedCookie = '';",
    'async function pushCapturedCookieBg(cookieVal, source) {',
    '  if (!cookieVal || cookieVal.length <= 20 || cookieVal === lastPushedCookie) return;',
    '  lastPushedCookie = cookieVal;',
    '  const wid = await resolveWorkerIdBg();',
    '  try {',
    "    await fetch(API_BASE_URL + '/api/v1/registration/manual-cookie-signal', {",
    "      method: 'POST',",
    "      headers: { 'Content-Type': 'application/json' },",
    "      credentials: 'include',",
    "      body: JSON.stringify({ workerId: wid || 0, cookie: cookieVal, source: source || 'cookies_api' }),",
    '    });',
    '  } catch (_e) {',
    "    lastPushedCookie = '';",
    '  }',
    '}',
    'if (browser.cookies && browser.cookies.onChanged) {',
    '  browser.cookies.onChanged.addListener((info) => {',
    '    try {',
    '      if (!info || info.removed || !info.cookie) return;',
    '      const c = info.cookie;',
    "      if (c.name === '.ROBLOSECURITY' && c.value && c.value.length > 20 && /roblox\\.com$/i.test(String(c.domain || ''))) {",
    "        void pushCapturedCookieBg(c.value, 'cookies_onChanged');",
    '      }',
    '    } catch (_e) {}',
    '  });',
    '}',
    'browser.runtime.onMessage.addListener((msg) => {',
    "  if (!msg || msg.type !== 'RAGE_GM_XHR') return;",
    '  return (async () => {',
    '    try {',
    '      let targetUrl = String(msg.url || "");',
    '      let bodyData = msg.data;',
    '      const wid = await resolveWorkerIdBg();',
    '      if (wid && targetUrl.includes("/api/v1/registration/")) {',
    '        try {',
    '          const u = new URL(targetUrl);',
    '          if (!u.searchParams.get("workerId")) {',
    '            u.searchParams.set("workerId", String(wid));',
    '            targetUrl = u.toString();',
    '          }',
    '        } catch (_e) {}',
    '        if (typeof bodyData === "string" && bodyData.trim().startsWith("{")) {',
    '          try {',
    '            const parsedBody = JSON.parse(bodyData);',
    '            if (!parsedBody.workerId || Number(parsedBody.workerId) <= 0) {',
    '              parsedBody.workerId = wid;',
    '            }',
    '            if (targetUrl.includes("/manual-home-signal") && !parsedBody.cookie) {',
    '              const liveCk = await readRoblosecurityInBg();',
    '              if (liveCk) parsedBody.cookie = liveCk;',
    '            }',
    '            bodyData = JSON.stringify(parsedBody);',
    '          } catch (_e) {}',
    '        }',
    '      }',
    '      const init = {',
    "        method: msg.method || 'GET',",
    '        headers: msg.headers || {},',
    "        credentials: 'include',",
    '      };',
    "      if (bodyData !== undefined && init.method !== 'GET' && init.method !== 'HEAD') {",
    "        init.body = typeof bodyData === 'string' ? bodyData : String(bodyData);",
    '      }',
    '      const ac = typeof AbortController === "function" ? new AbortController() : null;',
    '      const fetchTimer = ac ? setTimeout(() => ac.abort(), 8000) : null;',
    '      if (ac) init.signal = ac.signal;',
    '      let r;',
    '      try {',
    '        r = await fetch(targetUrl, init);',
    '      } finally {',
    '        if (fetchTimer) clearTimeout(fetchTimer);',
    '      }',
    '      const responseText = await r.text();',
    "      if (targetUrl.includes('/manual-autofill-json') && responseText && responseText.startsWith('{')) {",
    '        try {',
    '          const parsed = JSON.parse(responseText);',
    '          if (parsed && parsed.data) updateStaticPolicyFx(parsed.data);',
    '        } catch (_e) {}',
    '      }',
    '      return { ok: true, status: r.status, responseText };',
    '    } catch (err) {',
    '      return { ok: false, status: 0, error: String(err) };',
    '    }',
    '  })();',
    '});',
    '',
  ].join('\n');

  const contentJs = [
    '(function() {',
    "  'use strict';",
    '  var __RAGE_IS_BUILTIN_ADDON__ = true;',
    ...(validWorkerId !== null
      ? [
          `  var __RAGE_PINNED_WORKER_ID__ = '${validWorkerId}';`,
          `  try { if (window.top === window.self) window.sessionStorage.setItem('rage_worker_id', '${validWorkerId}'); } catch (_e) {}`,
        ]
      : ["  var __RAGE_PINNED_WORKER_ID__ = '';"]),
    '  var rageGmXhr = function(opts) {',
    '    var settled = false;',
    '    var msgTimer = setTimeout(function() {',
    '      if (settled) return;',
    '      settled = true;',
    "      if (opts && typeof opts.onerror === 'function') opts.onerror(new Error('RAGE_GM_XHR timeout'));",
    '    }, 6000);',
    '    try {',
    '      browser.runtime.sendMessage({',
    "        type: 'RAGE_GM_XHR',",
    "        method: (opts && opts.method) || 'GET',",
    '        url: opts && opts.url,',
    '        headers: (opts && opts.headers) || {},',
    '        data: opts && opts.data,',
    '      }).then(function(res) {',
    '        if (settled) return;',
    '        settled = true;',
    '        clearTimeout(msgTimer);',
    '        if (res && res.ok) {',
    "          if (opts && typeof opts.onload === 'function') {",
    '            opts.onload({ status: res.status, responseText: res.responseText });',
    '          }',
    "        } else if (opts && typeof opts.onerror === 'function') {",
    '          opts.onerror(res);',
    '        }',
    '      }).catch(function(err) {',
    '        if (settled) return;',
    '        settled = true;',
    '        clearTimeout(msgTimer);',
    "        if (opts && typeof opts.onerror === 'function') opts.onerror(err);",
    '      });',
    '    } catch (e) {',
    '      if (!settled) {',
    '        settled = true;',
    '        clearTimeout(msgTimer);',
    "        if (opts && typeof opts.onerror === 'function') opts.onerror(e);",
    '      }',
    '    }',
    '  };',
    '  var GM_xmlhttpRequest = rageGmXhr;',
    userscriptBody,
    '})();',
    '',
  ].join('\n');

  const sig = crypto
    .createHash('sha256')
    .update(manifestJson)
    .update(backgroundJs)
    .update(contentJs)
    .digest('hex');

  const stampPath = path.join(addonDir, '.rage-addon-sig');
  if (
    fs.existsSync(stampPath) &&
    fs.existsSync(path.join(addonDir, 'manifest.json')) &&
    fs.existsSync(path.join(addonDir, 'background.js')) &&
    fs.existsSync(path.join(addonDir, 'content.js'))
  ) {
    try {
      if (fs.readFileSync(stampPath, 'utf8').trim() === sig) {
        return addonDir;
      }
    } catch {
      // rewrite below
    }
  }

  fs.mkdirSync(addonDir, { recursive: true, mode: 0o700 });
  fs.writeFileSync(path.join(addonDir, 'manifest.json'), manifestJson, 'utf8');
  fs.writeFileSync(path.join(addonDir, 'background.js'), backgroundJs, 'utf8');
  fs.writeFileSync(path.join(addonDir, 'content.js'), contentJs, 'utf8');
  fs.writeFileSync(stampPath, sig, 'utf8');
  return addonDir;
}

function execTaskkillSilent(args: string[]): Promise<void> {
  return new Promise((resolve) => {
    execFile('taskkill.exe', args, { windowsHide: true, timeout: 4000 }, () => resolve());
  });
}

export function serializeFirefoxPrefLine(key: string, value: unknown): string | null {
  if (!key || typeof key !== 'string') return null;
  if (typeof value === 'boolean' || typeof value === 'number') {
    if (typeof value === 'number' && !Number.isFinite(value)) return null;
    return `user_pref(${JSON.stringify(key)}, ${value});`;
  }
  if (typeof value === 'string') {
    return `user_pref(${JSON.stringify(key)}, ${JSON.stringify(value)});`;
  }
  return null;
}

const EXIT_IP_HTTP_ENDPOINTS = [
  'http://checkip.amazonaws.com/',
  'http://api.ipify.org/',
  'http://icanhazip.com/',
];

function fetchPlainHttpViaProxy(
  proxyUrl: URL,
  targetUrl: string,
  timeoutMs: number,
  signal?: AbortSignal
): Promise<string | null> {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve(null);
      return;
    }
    const parsedTarget = new URL(targetUrl);
    const proxyPort = Number(proxyUrl.port) || 80;
    const headers: Record<string, string> = {
      Host: parsedTarget.host,
      'User-Agent': 'curl/8.7.1',
      Connection: 'close',
    };
    if (proxyUrl.username || proxyUrl.password) {
      const creds = `${decodeURIComponent(proxyUrl.username)}:${decodeURIComponent(proxyUrl.password)}`;
      headers['Proxy-Authorization'] = `Basic ${Buffer.from(creds).toString('base64')}`;
    }

    let settled = false;
    let req: http.ClientRequest | null = null;
    const onAbort = () => {
      try {
        req?.destroy();
      } catch {
        // ignore
      }
      finish(null);
    };
    const finish = (val: string | null) => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', onAbort);
      resolve(val);
    };
    signal?.addEventListener('abort', onAbort, { once: true });

    req = http.request(
      {
        host: proxyUrl.hostname,
        port: proxyPort,
        method: 'GET',
        path: targetUrl,
        headers,
        timeout: timeoutMs,
      },
      (res) => {
        if ((res.statusCode ?? 0) < 200 || (res.statusCode ?? 0) >= 300) {
          res.resume();
          finish(null);
          return;
        }
        const chunks: Buffer[] = [];
        let total = 0;
        res.on('data', (chunk: Buffer) => {
          total += chunk.length;
          if (total <= 1024) chunks.push(chunk);
        });
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8').trim();
          finish(net.isIP(text) !== 0 ? text : null);
        });
        res.on('error', () => finish(null));
      }
    );
    req.on('timeout', () => {
      req?.destroy();
      finish(null);
    });
    req.on('error', () => finish(null));
    req.end();
  });
}

function fetchHttpsIpifyViaConnect(proxyUrl: URL, timeoutMs: number): Promise<string | null> {
  return new Promise((resolve) => {
    const proxyPort = Number(proxyUrl.port) || 80;
    const authHeader =
      proxyUrl.username || proxyUrl.password
        ? `Proxy-Authorization: Basic ${Buffer.from(
            `${decodeURIComponent(proxyUrl.username)}:${decodeURIComponent(proxyUrl.password)}`
          ).toString('base64')}\r\n`
        : '';

    let settled = false;
    let tlsSock: tls.TLSSocket | null = null;
    const sock = net.connect(proxyPort, proxyUrl.hostname);
    const finish = (val: string | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        tlsSock?.destroy();
      } catch {
        // ignore
      }
      try {
        sock.destroy();
      } catch {
        // ignore
      }
      resolve(val);
    };

    const timer = setTimeout(() => finish(null), timeoutMs);
    timer.unref?.();

    sock.once('error', () => finish(null));
    sock.once('connect', () => {
      sock.write(
        `CONNECT api.ipify.org:443 HTTP/1.1\r\nHost: api.ipify.org:443\r\n${authHeader}\r\n`
      );
      let headBuf = Buffer.alloc(0);
      const onConnectData = (chunk: Buffer) => {
        headBuf = Buffer.concat([headBuf, chunk]);
        const idx = headBuf.indexOf('\r\n\r\n');
        if (idx === -1) {
          if (headBuf.length > 8192) finish(null);
          return;
        }
        sock.off('data', onConnectData);
        const statusLine = headBuf.subarray(0, idx).toString('latin1').split('\r\n')[0] || '';
        if (!/^HTTP\/\d\.\d\s+200\b/i.test(statusLine)) {
          finish(null);
          return;
        }
        tlsSock = tls.connect({ socket: sock, servername: 'api.ipify.org' }, () => {
          tlsSock!.write('GET / HTTP/1.1\r\nHost: api.ipify.org\r\nConnection: close\r\n\r\n');
        });
        let respBuf = Buffer.alloc(0);
        tlsSock.on('data', (d: Buffer) => {
          if (respBuf.length < 4096) respBuf = Buffer.concat([respBuf, d]);
        });
        tlsSock.on('end', () => {
          const raw = respBuf.toString('utf8');
          const bodyIdx = raw.indexOf('\r\n\r\n');
          if (bodyIdx === -1) {
            finish(null);
            return;
          }
          const body = raw.slice(bodyIdx + 4).trim().split(/\s+/)[0] || '';
          finish(net.isIP(body) !== 0 ? body : null);
        });
        tlsSock.on('error', () => finish(null));
      };
      sock.on('data', onConnectData);
    });
  });
}

/**
 * Mengambil exit IP asli SEGAR (tanpa cache) melalui LocalProxyBridge HTTP untuk setiap akun baru.
 * Mencegah cache `publicIPCache` bawaan camoufox memakai ulang GeoIP akun sebelumnya saat 1 worker
 * merotasi upstream sticky session pada port bridge lokal yang sama.
 * Memperlombakan 2 endpoint HTTP tercepat secara paralel (membatalkan yang kalah seketika)
 * agar tidak tertahan 3,5 detik jika salah satu endpoint lambat di proxy mobile.
 */
export async function resolveProxyExitIp(
  proxyServer: string,
  timeoutMs = 5500
): Promise<string | null> {
  let parsed: URL;
  try {
    parsed = new URL(proxyServer);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:') {
    return null;
  }

  const raceTimeout = Math.min(timeoutMs, 3200);
  const hedgeDelayMs = Math.min(380, Math.max(120, Math.floor(raceTimeout / 3)));
  const ac = new AbortController();
  try {
    const primaryEndpoints = EXIT_IP_HTTP_ENDPOINTS.slice(0, 2);
    const raceWinner = await new Promise<string | null>((resolve) => {
      let pending = 1;
      let won = false;
      let secondLaunched = false;
      let hedgeTimer: ReturnType<typeof setTimeout> | null = null;

      const finishWin = (ip: string | null) => {
        if (won) return;
        won = true;
        if (hedgeTimer) {
          clearTimeout(hedgeTimer);
          hedgeTimer = null;
        }
        ac.abort();
        resolve(ip);
      };

      const launchEndpoint = (endpoint: string) => {
        void fetchPlainHttpViaProxy(parsed, endpoint, raceTimeout, ac.signal).then((ip) => {
          if (won) return;
          if (ip) {
            finishWin(ip);
            return;
          }
          pending--;
          if (!secondLaunched && primaryEndpoints[1]) {
            launchSecond();
            return;
          }
          if (pending <= 0) {
            finishWin(null);
          }
        });
      };

      const launchSecond = () => {
        if (won || secondLaunched || !primaryEndpoints[1]) return;
        secondLaunched = true;
        if (hedgeTimer) {
          clearTimeout(hedgeTimer);
          hedgeTimer = null;
        }
        pending++;
        launchEndpoint(primaryEndpoints[1]);
      };

      if (primaryEndpoints[1]) {
        hedgeTimer = setTimeout(launchSecond, hedgeDelayMs);
        hedgeTimer.unref?.();
      }
      launchEndpoint(primaryEndpoints[0]);
    });
    if (raceWinner) return raceWinner;
  } finally {
    ac.abort();
  }

  const fallbackEndpoint = EXIT_IP_HTTP_ENDPOINTS[2];
  if (fallbackEndpoint) {
    const ip = await fetchPlainHttpViaProxy(parsed, fallbackEndpoint, Math.min(timeoutMs, 3000));
    if (ip) return ip;
  }
  return fetchHttpsIpifyViaConnect(parsed, timeoutMs);
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timeout (${Math.round(timeoutMs / 1000)}s)`)), timeoutMs);
    timer.unref?.();
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export class CamoufoxService {
  private static installing = false;
  private static installMessage: string | null = null;
  private static installError: string | null = null;
  private static activeInstallPromise: Promise<void> | null = null;
  private static geoipEnsurePromise: Promise<void> | null = null;
  private static mmdbCacheInstalled = false;
  private static cachedMmdbEntry: {
    filePath: string;
    mtimeMs: number;
    reader: { get: (ip: string) => any; metadata?: { buildEpoch: Date } };
  } | null = null;
  private static engineWarmedUp = false;
  private static engineWarmupPromise: Promise<void> | null = null;

  /**
   * Memasang cache singleton `maxmind.Reader` ke hook resmi `geoipDeps.openDatabase` milik Camoufox.
   * Tanpa cache ini, setiap panggilan `launchOptions({ geoip: ip })` membaca ulang 54,2 MB file `.mmdb`
   * dari disk ke RAM (~133 MB spike + 150-450ms) pada SETIAP akun baru!
   */
  public static async installCachedMmdbReader(): Promise<void> {
    if (this.mmdbCacheInstalled) return;
    try {
      const geoMod = await import('camoucore/geolocation.js');
      if (!geoMod?.geoipDeps || typeof geoMod.geoipDeps.openDatabase !== 'function') {
        return;
      }
      const origOpen = geoMod.geoipDeps.openDatabase.bind(geoMod.geoipDeps);
      geoMod.geoipDeps.openDatabase = async (mmdbPath: string) => {
        try {
          const stat = fs.statSync(mmdbPath);
          if (
            !CamoufoxService.cachedMmdbEntry ||
            CamoufoxService.cachedMmdbEntry.filePath !== mmdbPath ||
            CamoufoxService.cachedMmdbEntry.mtimeMs !== stat.mtimeMs
          ) {
            const realReader = await origOpen(mmdbPath);
            CamoufoxService.cachedMmdbEntry = {
              filePath: mmdbPath,
              mtimeMs: stat.mtimeMs,
              reader: realReader,
            };
          }
          const entry = CamoufoxService.cachedMmdbEntry;
          return {
            get: (ip: string) => entry.reader.get(ip),
            metadata: entry.reader.metadata,
            // No-op close agar `finally { reader.close?.() }` di geolocation.js tidak membuang singleton
            close: () => {},
          };
        } catch {
          return origOpen(mmdbPath);
        }
      };
      this.mmdbCacheInstalled = true;
    } catch {
      // non-fatal fallback ke openDatabase bawaan
    }
  }

  /**
   * Memanaskan model fingerprint `fpgen` & cache GeoIP MMDB SEKALI secara single-flight
   * sebelum batch multi-worker memicu N worker serentak (menghindari badai cold-start ~9-10 detik).
   */
  public static async warmupEngine(useGeoIp = true): Promise<void> {
    await this.installCachedMmdbReader();
    if (useGeoIp) {
      await this.ensureGeoipDatabaseReady().catch(() => {});
    }
    if (this.engineWarmedUp) return;
    if (this.engineWarmupPromise) return this.engineWarmupPromise;

    const det = this.detectExecutable();
    if (!det.executablePath) return;

    this.engineWarmupPromise = (async () => {
      try {
        const targetOs =
          process.platform === 'win32'
            ? 'windows'
            : process.platform === 'darwin'
              ? 'macos'
              : 'linux';
        await withTimeout(
          launchOptions({
            os: targetOs,
            executable_path: det.executablePath!,
            headless: true,
            exclude_addons: ['UBO'],
            block_webrtc: true,
            enable_cache: true,
            geoip: false,
            i_know_what_im_doing: true,
          }),
          30_000,
          'Camoufox engine warmup'
        );
        this.engineWarmedUp = true;
      } catch {
        // non-fatal
      } finally {
        this.engineWarmupPromise = null;
      }
    })();

    return this.engineWarmupPromise;
  }

  /**
   * Memastikan database MaxMind GeoIP AIO (~54,2 MB) tersedia di disk secara single-flight
   * agar 18 worker paralel tidak berebut mengunduh/mengekstrak file .mmdb yang sama,
   * sekaligus menonaktifkan progress-bar terminal yang tampak berhenti di baris "Extracting...".
   */
  public static async ensureGeoipDatabaseReady(): Promise<void> {
    if (this.geoipEnsurePromise) {
      return this.geoipEnsurePromise;
    }

    const run = async (): Promise<void> => {
      try {
        const geoMod = await import('camoucore/geolocation.js');
        const cfg = geoMod.loadGeoipConfig();
        const mmdbPath = geoMod.getMmdbPath('ipv4', cfg);

        // Migrasi cepat (<40ms) database MMDB 54 MB dari cache lama `camoufox/geoip/mmdb` ke `camoucore`
        // agar upgrade camoufox -> camoucat tidak mengunduh ulang 54 MB saat klik Mulai
        if (!fs.existsSync(mmdbPath)) {
          const legacyDir = path.join(INSTALL_DIR, 'geoip', 'mmdb');
          if (fs.existsSync(legacyDir)) {
            try {
              const legacyFiles = fs
                .readdirSync(legacyDir)
                .filter((f) => f.toLowerCase().endsWith('.mmdb'))
                .sort((a, b) => (a.includes('combined') ? 0 : 1) - (b.includes('combined') ? 0 : 1));
              if (legacyFiles.length > 0) {
                const srcMmdb = path.join(legacyDir, legacyFiles[0]);
                const srcStat = fs.statSync(srcMmdb);
                if (srcStat.size > 1_000_000) {
                  fs.mkdirSync(path.dirname(mmdbPath), { recursive: true, mode: 0o700 });
                  fs.copyFileSync(srcMmdb, mmdbPath);
                  console.log('[Camoucat] Migrasi lokal database GeoIP MMDB dari cache camoufox selesai.');
                }
              }
            } catch {
              // non-fatal; lanjut download jika gagal salin
            }
          }
        }

        let missingOrStale = !fs.existsSync(mmdbPath);
        if (!missingOrStale) {
          try {
            const st = fs.statSync(mmdbPath);
            const ageMs = Date.now() - st.mtimeMs;
            if (ageMs >= 7 * 24 * 60 * 60 * 1000) {
              missingOrStale = await geoMod.needsUpdate(cfg);
            }
          } catch {
            missingOrStale = await geoMod.needsUpdate(cfg);
          }
        }
        if (missingOrStale) {
          console.log('[Camoucat] Menyiapkan database GeoIP AIO (~54,2 MB) sekali saja...');
          await withTimeout(
            geoMod.downloadMmdb(undefined, () => {}, true),
            120_000,
            'Camoufox GeoIP AIO download'
          );
          console.log('[Camoucat] Database GeoIP AIO siap digunakan.');
        }
      } finally {
        this.geoipEnsurePromise = null;
      }
    };

    this.geoipEnsurePromise = run();
    return this.geoipEnsurePromise;
  }

  public static detectExecutable(customPath?: string): {
    executablePath: string | null;
    version: string | null;
    installDir: string;
  } {
    const binRels = getCamoufoxBinaryRelPaths();

    if (customPath && customPath.trim()) {
      const p = path.resolve(customPath.trim());
      if (fs.existsSync(p)) {
        const stat = fs.statSync(p);
        if (stat.isFile()) {
          return { executablePath: p, version: 'custom', installDir: path.dirname(p) };
        }
        const nested = findExecutableUnderDir(p, 2);
        if (nested) {
          return { executablePath: nested, version: 'custom', installDir: p };
        }
      }
    }

    // 1. Cek daftar instalasi resmi camoucat / camoufox (multiversion layout)
    try {
      const installed = listInstalled();
      const active = installed.find((v) => v.isActive) ?? installed[0];
      if (active?.path) {
        for (const binRel of binRels) {
          const execPath = path.join(active.path, binRel);
          if (fs.existsSync(execPath)) {
            return {
              executablePath: execPath,
              version: active.version?.fullString || active.folderName || null,
              installDir: INSTALL_DIR,
            };
          }
        }
      }
    } catch {
      // ignore if not installed yet
    }

    // 2. Cek layout flat di INSTALL_DIR
    for (const binRel of binRels) {
      const flatExec = path.join(INSTALL_DIR, binRel);
      if (fs.existsSync(flatExec)) {
        let ver: string | null = null;
        try {
          ver = installedVerStr();
        } catch {
          ver = null;
        }
        return { executablePath: flatExec, version: ver, installDir: INSTALL_DIR };
      }
    }

    // 3. Fallback scan browsers/ di INSTALL_DIR
    const scanned = findExecutableUnderDir(path.join(INSTALL_DIR, 'browsers'), 3);
    if (scanned) {
      return { executablePath: scanned, version: null, installDir: INSTALL_DIR };
    }

    // 4. Fallback folder portable lokal `data/camoucat/` atau `data/camoufox/`
    for (const portableFolder of ['camoucat', 'camoufox']) {
      const portableRoot = path.resolve(process.cwd(), 'data', portableFolder);
      const localPortable = findExecutableUnderDir(portableRoot, 2);
      if (localPortable) {
        return {
          executablePath: localPortable,
          version: 'portable',
          installDir: portableRoot,
        };
      }
    }

    return { executablePath: null, version: null, installDir: INSTALL_DIR };
  }

  public static getStatus(customPath?: string): CamoufoxStatus {
    const det = this.detectExecutable(customPath);
    return {
      installed: Boolean(det.executablePath),
      executablePath: det.executablePath,
      version: det.version,
      installDir: det.installDir,
      installing: this.installing,
      installMessage: this.installMessage,
      installError: this.installError,
      updatedAt: new Date().toISOString(),
    };
  }

  /**
   * Memulai proses download & ekstraksi binary Camoufox (~1.27 GB) secara async di background
   * agar HTTP request tidak terkena timeout Cloudflare (100 dtk) maupun Multi-VPS remote relay.
   */
  public static startInstallInBackground(replace = false): CamoufoxStatus {
    if (this.installing && this.activeInstallPromise) {
      return this.getStatus();
    }

    const existing = this.detectExecutable();
    if (existing.executablePath && !replace) {
      this.installError = null;
      this.installMessage = `Camoufox sudah terpasang (${existing.version || 'aktif'}).`;
      return this.getStatus();
    }

    this.installing = true;
    this.installError = null;
    this.installMessage =
      'Sedang mengunduh & mengekstrak Camoucat/Camoufox (~1,35 GB) dari GitHub Releases... Mohon tunggu 1–4 menit.';

    this.activeInstallPromise = (async () => {
      try {
        const fetcher = await new CamoucatFetcher().init();
        this.installMessage = `Mengunduh Camoucat/Camoufox ${fetcher.verstr || ''} (~1,35 GB)...`;
        await fetcher.install(replace);
        const verify = this.detectExecutable();
        if (!verify.executablePath) {
          throw new Error(
            'Download selesai tetapi binary camoucat.exe / camoufox.exe tidak ditemukan. Periksa Windows Defender / antivirus.'
          );
        }
        this.installMessage = `Menyiapkan database GeoIP (~54 MB) & model fingerprint...`;
        try {
          await this.ensureGeoipDatabaseReady();
        } catch {
          // Non-fatal: akan dicoba lagi otomatis saat worker GeoIP pertama kali berjalan
        }
        try {
          const targetOs =
            process.platform === 'win32'
              ? 'windows'
              : process.platform === 'darwin'
                ? 'macos'
                : 'linux';
          await withTimeout(
            launchOptions({
              os: targetOs,
              executable_path: verify.executablePath,
              headless: true,
              exclude_addons: ['UBO'],
              block_webrtc: true,
              geoip: false,
              i_know_what_im_doing: true,
            }),
            60_000,
            'Camoufox fpgen warmup'
          );
        } catch {
          // Non-fatal
        }
        this.installMessage = `Camoufox ${verify.version || ''} + GeoIP berhasil dipasang dan siap digunakan!`;
        this.installError = null;
      } catch (err) {
        this.installError = err instanceof Error ? err.message : String(err);
        this.installMessage = null;
      } finally {
        this.installing = false;
        this.activeInstallPromise = null;
      }
    })();

    return this.getStatus();
  }

  /**
   * Membangun bundle konfigurasi peluncuran Camoufox mode Manual (tanpa Playwright/WebDriver)
   * dengan identitas perangkat C++ unik per akun (`CAMOU_CONFIG_*`), dukungan GeoIP proxy,
   * serta pilihan mode Headed (jendela tampil) atau Headless (background tanpa jendela).
   */
  public static async buildManualLaunchBundle(params: {
    executablePath?: string;
    proxyServer?: string | null;
    useGeoIp?: boolean;
    headless?: boolean;
    workerId?: number;
    tileRect?: WindowRect | null;
    screenArea?: { width: number; height: number } | null;
    prefetchedExitIp?: string | null;
    stripDecorativeMedia?: boolean;
    staticBypassMode?: ProxyStaticBypassMode;
    staticBypassRules?: string;
    disableImages?: boolean;
  }): Promise<CamoufoxManualLaunchBundle> {
    const det = this.detectExecutable(params.executablePath);
    if (!det.executablePath) {
      throw new Error(
        'Binary Camoufox belum terpasang di VPS ini. Klik tombol "DOWNLOAD CAMOUFOX" di panel Browser terlebih dahulu.'
      );
    }

    const targetOs =
      process.platform === 'win32'
        ? 'windows'
        : process.platform === 'darwin'
          ? 'macos'
          : 'linux';
    const headless = Boolean(params.headless);
    const geoipRequested = Boolean(params.useGeoIp && params.proxyServer);
    const proxyArg = params.proxyServer ? { server: params.proxyServer } : undefined;
    const effectiveTile = !headless && params.tileRect ? params.tileRect : null;
    const tileW = effectiveTile ? Math.max(320, Math.round(effectiveTile.width)) : null;
    const tileH = effectiveTile ? Math.max(240, Math.round(effectiveTile.height)) : null;
    const tileX = effectiveTile ? Math.max(0, Math.round(effectiveTile.x)) : null;
    const tileY = effectiveTile ? Math.max(0, Math.round(effectiveTile.y)) : null;

    const autofillAddonDir = ensureCamoufoxRageAutofillAddon(
      `http://127.0.0.1:${env.PORT || 4000}`,
      params.workerId,
      params.stripDecorativeMedia ?? true,
      {
        staticBypassMode: params.staticBypassMode,
        staticBypassRules: params.staticBypassRules,
        disableImages: params.disableImages,
      }
    );

    await this.installCachedMmdbReader();
    // Jika single-flight warmup fpgen sedang berjalan dari startBatchWorkers, tunggu selesai bersama
    // agar N worker tidak memuat model fpgen 2-3 dtk secara paralel serentak
    if (this.engineWarmupPromise) {
      await this.engineWarmupPromise.catch(() => {});
    }

    const defaultScreenBounds = !headless
      ? {
          maxWidth: Math.max(1280, Math.round(params.screenArea?.width || 1920), tileW ?? 0),
          maxHeight: Math.max(720, Math.round(params.screenArea?.height || 1080), tileH ?? 0),
        }
      : null;

    const invokeLaunchOptions = async (
      geoipValue: boolean | string,
      constrainSmallScreen = false,
      applyTileWindow = true
    ): Promise<Record<string, any>> => {
      const useGeo = Boolean(geoipValue);
      const useTile = Boolean(applyTileWindow && tileW && tileH);
      const screenBounds = constrainSmallScreen
        ? {
            maxWidth: Math.max(1280, tileW ?? 1280),
            maxHeight: Math.max(720, tileH ?? 720),
          }
        : defaultScreenBounds;
      const opts: Record<string, any> = {
        os: targetOs,
        executable_path: det.executablePath!,
        headless,
        exclude_addons: ['UBO'],
        addons: [autofillAddonDir],
        allow_addon_new_tab: true,
        block_webrtc: true,
        enable_cache: true,
        i_know_what_im_doing: true,
        // Kunci ukuran & posisi C++ Camoufox agar selaras dengan koordinat Auto-Grid multi-worker
        ...(useTile
          ? {
              window: [tileW!, tileH!],
              config: {
                'window.screenX': tileX ?? 0,
                'window.screenY': tileY ?? 0,
              },
            }
          : {}),
        // Kirim proxy HANYA saat useGeo=true (mencegah probe IPv6 host di keepsIPv6,
        // sekaligus menghilangkan LeakWarning proxy_without_geoip saat GeoIP OFF).
        ...(useGeo && proxyArg ? { proxy: proxyArg } : {}),
        ...(useGeo ? { geoip: geoipValue } : { geoip: false }),
        // Selalu kirim screen bounds saat headed agar camoufox tidak men-spawn PowerShell getScreenCons (~240ms/akun!)
        ...(screenBounds ? { screen: screenBounds } : {}),
      };
      return withTimeout(
        launchOptions(opts),
        useGeo ? 14_000 : 12_000,
        useGeo ? 'Camoufox GeoIP launchOptions' : 'Camoufox launchOptions'
      );
    };

    let rawOpts: Record<string, any>;
    let geoipApplied = false;
    let geoipFallbackReason: string | undefined;

    const runWithSmallScreenFallback = async (
      geoipValue: boolean | string
    ): Promise<Record<string, any>> => {
      try {
        return await invokeLaunchOptions(geoipValue, false, true);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (!headless && /monitor has|needs .* pixels|window/i.test(msg)) {
          try {
            return await invokeLaunchOptions(geoipValue, true, true);
          } catch {
            return invokeLaunchOptions(geoipValue, true, false);
          }
        }
        throw err;
      }
    };

    if (geoipRequested) {
      try {
        await this.ensureGeoipDatabaseReady();
        const prefetched =
          params.prefetchedExitIp && net.isIP(params.prefetchedExitIp) !== 0
            ? params.prefetchedExitIp
            : null;
        const freshExitIp =
          prefetched ??
          (params.proxyServer ? await resolveProxyExitIp(params.proxyServer, 3500) : null);
        if (!freshExitIp && params.proxyServer?.startsWith('http://')) {
          throw new Error('Gagal membaca exit IP proxy untuk GeoIP');
        }
        rawOpts = await runWithSmallScreenFallback(freshExitIp || true);
        geoipApplied = true;
      } catch (err) {
        geoipFallbackReason = err instanceof Error ? err.message : String(err);
        rawOpts = await runWithSmallScreenFallback(false);
        geoipApplied = false;
      }
    } else {
      rawOpts = await runWithSmallScreenFallback(false);
    }

    const envOut: Record<string, string> = {};
    const rawEnv = (rawOpts.env ?? {}) as Record<string, unknown>;
    for (const [k, v] of Object.entries(rawEnv)) {
      if (v === undefined || v === null) continue;
      if (
        k.startsWith('CAMOU_CONFIG') ||
        k.startsWith('CAMOU_PREFS') ||
        k === 'CAMOU_HEADLESS_RENDER_NODE' ||
        k === 'FONTCONFIG_FILE' ||
        k === 'MOZ_HEADLESS'
      ) {
        envOut[k] = String(v);
      }
    }
    if (headless) {
      envOut.MOZ_HEADLESS = '1';
    }

    // Saring firefoxUserPrefs agar tidak bentrok dengan pengaturan LocalProxyBridge & bypass RAGE
    const extraPrefs: Record<string, unknown> = {};
    const rawPrefs = (rawOpts.firefoxUserPrefs ?? {}) as Record<string, unknown>;
    for (const [k, v] of Object.entries(rawPrefs)) {
      if (k.startsWith('network.proxy.')) continue;
      extraPrefs[k] = v;
    }

    return {
      executablePath: String(rawOpts.executablePath || det.executablePath),
      env: envOut,
      extraPrefs,
      headless,
      geoipRequested,
      geoipApplied,
      geoipFallbackReason,
    };
  }

  /**
   * Menyuntikkan API Key OMOcaptcha secara otomatis & headless ke dalam `data/master_camoufox_profile`
   * memanfaatkan listener bawaan OMOcaptcha (`https://omocaptcha.com/?api_key=<KEY>`), sehingga
   * database IndexedDB native Camoufox (`user_version = 416`) langsung menyimpan key tanpa klik manual.
   */
  public static async injectOmoCaptchaApiKeyHeadless(params: {
    profileDir: string;
    apiKey: string;
    executablePath?: string;
    timeoutMs?: number;
  }): Promise<{ ok: boolean; verified: boolean }> {
    const cleanKey = params.apiKey.trim();
    if (!cleanKey) {
      throw new Error('API Key OMOcaptcha tidak boleh kosong.');
    }
    const det = this.detectExecutable(params.executablePath);
    if (!det.executablePath) {
      throw new Error(
        'Binary Camoufox belum terpasang di mesin ini. Klik "DOWNLOAD CAMOUFOX" terlebih dahulu.'
      );
    }
    if (isFirefoxProfileLocked(params.profileDir)) {
      throw new Error(
        'Master Camoufox Profile sedang terbuka. Tutup jendela Setup Camoufox dulu sebelum menyuntikkan API key.'
      );
    }

    const targetUrl = `https://omocaptcha.com/?api_key=${encodeURIComponent(cleanKey)}`;
    const child = spawn(
      det.executablePath,
      ['-no-remote', '-new-instance', '-headless', '-profile', params.profileDir, targetUrl],
      {
        env: { ...process.env, MOZ_HEADLESS: '1' },
        stdio: 'ignore',
        windowsHide: true,
      }
    );

    const checkKeyOnDisk = (): boolean => {
      const sd = path.join(params.profileDir, 'storage', 'default');
      if (!fs.existsSync(sd)) return false;
      try {
        for (const entry of fs.readdirSync(sd)) {
          if (!entry.startsWith('moz-extension+++')) continue;
          const idbDir = path.join(sd, entry, 'idb');
          if (!fs.existsSync(idbDir)) continue;
          for (const f of fs.readdirSync(idbDir)) {
            if (!f.endsWith('.sqlite') && !f.endsWith('.sqlite-wal')) continue;
            try {
              const buf = fs.readFileSync(path.join(idbDir, f));
              if (buf.includes(Buffer.from(cleanKey, 'utf8'))) {
                return true;
              }
            } catch {
              // ignore locked file
            }
          }
        }
      } catch {
        // ignore
      }
      return false;
    };

    const maxWaitMs = Math.max(5000, Math.min(20_000, params.timeoutMs ?? 9500));
    const deadline = Date.now() + maxWaitMs;
    let verified = false;
    try {
      await new Promise((r) => setTimeout(r, 3000));
      while (Date.now() < deadline) {
        if (checkKeyOnDisk()) {
          verified = true;
          await new Promise((r) => setTimeout(r, 700));
          break;
        }
        await new Promise((r) => setTimeout(r, 600));
      }
    } finally {
      if (process.platform === 'win32' && child.pid) {
        await execTaskkillSilent(['/PID', String(child.pid)]);
        await new Promise((r) => setTimeout(r, 900));
        if (isFirefoxProfileLocked(params.profileDir)) {
          await execTaskkillSilent(['/T', '/F', '/PID', String(child.pid)]);
        }
      } else {
        try {
          child.kill('SIGTERM');
        } catch {
          // ignore
        }
      }
      const unlockDeadline = Date.now() + 3500;
      while (Date.now() < unlockDeadline && isFirefoxProfileLocked(params.profileDir)) {
        await new Promise((r) => setTimeout(r, 200));
      }
    }

    if (!verified) {
      verified = checkKeyOnDisk();
    }
    return { ok: true, verified };
  }
}
