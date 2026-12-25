// 单机演示。仅由绑定到 127.0.0.1 的 dev-preview 引入，不复制到正式镜像。
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes, randomInt } from 'node:crypto';
import { buildCookie, hashPassword, normalizeMemberUsername, parseCookies, readJsonBody,
  validateMemberPassword, verifyPassword, verifySameOriginPost } from './preview-auth.mjs';
import { createGuideHandler, starterGuides } from '../liaoliao-guides.mjs';

function send(res, status, data, headers) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(JSON.stringify(data));
}

// 两个本地预览入口共用提示，避免在模拟登录框里输入正式密码。
export function previewMemberHtml(html) {
  return html.replace('</head>', `<style>
      #nnMemberDialog .nnm-card::before { content:"本地预览 · 仅使用测试账号，请勿输入主站密码"; display:block; margin-bottom:12px; color:#a3431a; font-size:14px }
      #nnMemberDialog [data-tab="reset"], #nnMemberDialog [data-switch="reset"], #nnmGoPwd, #nnmGoDel { display:none }
    </style></head>`);
}

export function guidePreview(dir, port) {
  const file = path.join(dir, 'guides.local.json');
  const read = () => fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8'))
    : { members: [], articles: starterGuides() };
  function update(fn) {
    const data = read();
    if (!fn(data)) return false;
    fs.mkdirSync(dir, { recursive: true });
    const tmp = file + '.' + process.pid;
    fs.writeFileSync(tmp, JSON.stringify(data), { mode: 0o600 });
    fs.renameSync(tmp, file);
    return true;
  }
  const store = {
    list: () => read().articles,
    get: id => read().articles.find(row => row.id === id),
    editors: () => read().members.filter(m => m.editor).map(({ id, username }) => ({ id, username })),
    isEditor: id => read().members.some(m => m.id === id && m.editor),
    grant: name => update(({ members }) => {
      const user = members.find(m => m.username_lower === name);
      if (!user || user.editor) return false;
      user.editor = true;
      return true;
    }),
    revoke: id => update(({ members }) => {
      const user = members.find(m => m.id === id);
      if (!user?.editor) return false;
      user.editor = false;
      return true;
    }),
    create: row => update(({ articles }) => articles.push(row)),
    change: (id, version, next) => update(({ articles }) => {
      const index = articles.findIndex(row => row.id === id && row.version === version);
      if (index < 0) return false;
      if (next) Object.assign(articles[index], next, { version: version + 1 });
      else articles.splice(index, 1);
      return true;
    }),
  };

  const cookie = 'll_preview_' + port;
  const sessions = new Map(), captchas = new Map();
  const token = () => randomBytes(32).toString('hex');
  const session = req => sessions.get(parseCookies(req)[cookie]);
  const guides = createGuideHandler(store, {
    readJsonBody, verifySameOriginPost,
    getMemberFromReq: req => session(req)?.member,
    getAdminFromReq: req => session(req)?.admin,
  });

  return async (req, res, pathname) => {
    if (!['127.0.0.1:' + port, 'localhost:' + port].includes(req.headers.host) ||
        req.socket.remoteAddress !== '127.0.0.1') return send(res, 403, { error: '仅限本机预览' });
    try {
      for (const map of [sessions, captchas]) {
        for (const [key, item] of map) if (item.until < Date.now()) map.delete(key);
      }
      const base = '/api/liaoliao/guides';
      if (pathname === base) return await guides(req, res, send);
      if (pathname === '/api/member/me' && req.method === 'GET') {
        const current = session(req);
        const member = current?.member || null;
        return send(res, 200, {
          logged_in: Boolean(member), member, is_admin: Boolean(current?.admin),
          is_super_admin: Boolean(current?.admin), revenue_policy: 'admin_only',
        });
      }
      if (pathname === '/api/member/captcha' && req.method === 'GET') {
        const a = randomInt(1, 10), b = randomInt(1, 10), id = token();
        captchas.set(id, { answer: a + b, until: Date.now() + 300000 });
        return send(res, 200, { captcha_id: id, question: a + ' + ' + b + ' = ?' });
      }
      const action = pathname === base + '/owner' ? 'owner'
        : pathname.match(/^\/api\/member\/(login|register|logout)$/)?.[1];
      if (!action) return send(res, 404, { error: '此账号功能仅在正式站开放' });
      if (req.method !== 'POST' || req.headers.origin !== 'http://' + req.headers.host) {
        return send(res, 403, { error: '仅限本机页面操作' });
      }
      if (!verifySameOriginPost(req, res, send)) return;
      const body = await readJsonBody(req, 16384);
      const current = parseCookies(req)[cookie];
      const next = { until: Date.now() + 86400000 };
      if (action === 'owner') {
        next.admin = { id: 0, role: 'super_admin', username: '本地站长' };
        next.member = { id: 0, username: '本地站长', display_name: '本地站长' };
      } else if (action === 'register' || action === 'login') {
        const name = normalizeMemberUsername(body.username);
        const pw = validateMemberPassword(body.password);
        if (!name.ok || !pw.ok) return send(res, 400, { error: name.error || pw.error });
        if (action === 'register') {
          const check = captchas.get(body.captcha_id);
          captchas.delete(body.captcha_id);
          if (!check || check.answer !== Number(body.captcha_answer)) return send(res, 400, { error: '验证码错误或已过期' });
          const hash = await hashPassword(pw.password);
          if (!update(({ members }) => {
            if (members.some(m => m.username_lower === name.username_lower)) return false;
            const display_name = String(body.display_name || '').trim().slice(0, 24) || name.username;
            return members.push({ id: members.length + 1, username: name.username, username_lower: name.username_lower, display_name, hash });
          })) return send(res, 409, { error: '该用户名已注册' });
        }
        const user = read().members.find(m => m.username_lower === name.username_lower);
        if (!user || !await verifyPassword(pw.password, user.hash)) return send(res, 401, { error: '用户名或密码错误' });
        next.member = { id: user.id, username: user.username, display_name: user.display_name || user.username };
      }
      sessions.delete(current);
      const sid = action === 'logout' ? '' : token();
      if (sid) sessions.set(sid, next);
      send(res, 200, { ok: true, member: next.member }, { 'Set-Cookie': buildCookie(cookie, sid, sid ? 86400 : 0, req, '/api/') });
    } catch (error) {
      console.warn('本地攻略请求失败', error.message);
      send(res, 500, { error: '本地攻略读写失败，请检查预览终端' });
    }
  };
}
