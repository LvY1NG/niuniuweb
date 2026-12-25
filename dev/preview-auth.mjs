// 仅供回环地址上的模拟账号使用。保留团队旧版的本机测试账号和 Cookie 格式。
// 正式服务的内部函数不对外导出，生产镜像不复制此目录。
import crypto from 'node:crypto';
import { promisify } from 'node:util';

const MAX_SCRYPT_CONCURRENCY = 4;
const MAX_SCRYPT_QUEUE = 16;
const scryptAsync = promisify(crypto.scrypt);
let scryptActive = 0;
const scryptQueue = [];

function withScryptSlot(fn) {
  return new Promise((resolve, reject) => {
    const run = async () => {
      scryptActive++;
      try {
        resolve(await fn());
      } catch (e) {
        reject(e);
      } finally {
        scryptActive--;
        const next = scryptQueue.shift();
        if (next) next();
      }
    };
    if (scryptActive < MAX_SCRYPT_CONCURRENCY) {
      run();
    } else if (scryptQueue.length < MAX_SCRYPT_QUEUE) {
      scryptQueue.push(run);
    } else {
      const err = new Error('SCRYPT_BUSY');
      err.code = 'SCRYPT_BUSY';
      reject(err);
    }
  });
}

async function hashPassword(plain) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await withScryptSlot(() => scryptAsync(String(plain), salt, 64));
  return `scrypt$${salt}$${derived.toString('hex')}`;
}

async function verifyPassword(plain, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hex] = parts;
  let derived;
  try {
    derived = await withScryptSlot(() => scryptAsync(String(plain), salt, 64));
  } catch (e) {
    if (e && e.code === 'SCRYPT_BUSY') throw e;
    return false;
  }
  try {
    const target = Buffer.from(hex, 'hex');
    if (derived.length !== target.length) return false;
    return crypto.timingSafeEqual(derived, target);
  } catch {
    return false;
  }
}

const RESERVED_USER_PREFIXES = ['admin', 'root', 'system', 'super_admin', '官方', '管理员', '神秘水友'];
const MEMBER_USERNAME_RE = /^[\u4e00-\u9fa5a-zA-Z0-9_]{3,24}$/;
const MEMBER_CTRL_RE = /[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;

function normalizeMemberUsername(raw) {
  const normalized = String(raw == null ? '' : raw).normalize('NFKC').replace(MEMBER_CTRL_RE, '').trim();
  const len = Array.from(normalized).length;
  if (len < 3 || len > 24 || !MEMBER_USERNAME_RE.test(normalized)) {
    return { ok: false, error: '用户名须为 3–24 位中英文、数字或下划线' };
  }
  const lower = normalized.toLowerCase();
  for (const prefix of RESERVED_USER_PREFIXES) {
    if (lower.startsWith(prefix.toLowerCase())) {
      return { ok: false, error: '该用户名为系统保留前缀，请更换其他名称' };
    }
  }
  return { ok: true, username: normalized, username_lower: lower };
}

function validateMemberPassword(raw) {
  const pw = String(raw == null ? '' : raw);
  if (pw.length < 6 || pw.length > 72) {
    return { ok: false, error: '密码长度须为 6–72 位字符' };
  }
  return { ok: true, password: pw };
}

function parseCookies(req) {
  const out = {};
  const raw = String(req.headers.cookie || '');
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (!k) continue;
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

function isHttpsReq(req) {
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return proto === 'https' || Boolean(req.socket && req.socket.encrypted);
}

function buildCookie(name, val, maxAgeSec, req, pathStr = '/') {
  const sec = isHttpsReq(req) ? '; Secure' : '';
  return `${name}=${encodeURIComponent(String(val == null ? '' : val))}; Path=${pathStr}; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${sec}`;
}

function extractUrlHost(raw) {
  try {
    return new URL(String(raw || '')).host.toLowerCase();
  } catch {
    return '';
  }
}

function verifySameOriginPost(req, res, sendJson) {
  const reqHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim().toLowerCase();
  const ct = String(req.headers['content-type'] || '').toLowerCase();
  const origin = String(req.headers.origin || '').trim();
  const referer = String(req.headers.referer || '').trim();
  const hasBody = Number(req.headers['content-length'] || 0) > 0;

  if (origin) {
    const originHost = extractUrlHost(origin);
    if (!originHost || !reqHost || originHost !== reqHost) {
      sendJson(res, 403, { error: '非法跨站请求' });
      return false;
    }
  } else if (referer) {
    const refHost = extractUrlHost(referer);
    if (!refHost || !reqHost || refHost !== reqHost) {
      sendJson(res, 403, { error: '非法跨站请求' });
      return false;
    }
  } else if (!ct.includes('application/json')) {
    sendJson(res, 403, { error: '非法跨站请求' });
    return false;
  }

  if (hasBody && !ct.includes('application/json')) {
    sendJson(res, 403, { error: '非法跨站请求' });
    return false;
  }
  return true;
}

function readJsonBody(req, maxBytes = 16384) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) { resolve({}); return; }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });
}

export { normalizeMemberUsername, validateMemberPassword, hashPassword, verifyPassword,
  parseCookies, buildCookie, verifySameOriginPost, readJsonBody };
