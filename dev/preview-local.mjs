#!/usr/bin/env node
/**
 * 牛牛宇宙 · 粉丝共建 10 秒本地预览工具（零依赖 / 无需本地数据库与虎牙采集）
 *
 * 用法：
 *   node dev/preview-local.mjs --liaoliao
 *   npm run preview:liaoliao  # 浮光版资料、互动和媒体使用分支自带的预览服务
 *   PORT=3000 API_ORIGIN=https://nncm.top node dev/preview-local.mjs --liaoliao
 *
 * 效果：
 *   - 本地所有 stars/<slug>/ 与 public/ 的修改实时生效（无缓存，改完直接刷新浏览器即可）
 *   - 了了攻略和模拟账号只读写本机，其他 /api/* 与 /uploads/* 代理到线上只读接口
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { dataMode as fallbackMode, renderPreview, serveSnapshot, subscribe } from './liaoliao-preview.mjs';
import { guidePreview, previewMemberHtml } from './guide-preview.mjs';

const __dirname = fileURLToPath(new URL('../', import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const STARS_DIR = path.join(__dirname, 'stars');
const PORT = Number(process.env.PORT) || 3000;
const previewGuides = guidePreview(path.join(__dirname, 'data', 'liaoliao-preview'), PORT);
// 复用群友交接版本的内容、模拟投稿与音视频分段读取，避免误用四季来信的快照。
const serveWanjac = process.argv.includes('--liaoliao')
  ? (await import('./home-wanjac/preview.cjs')).default : null;
const dataMode = serveWanjac ? 'snapshot' : fallbackMode;
const API_ORIGIN = String(process.env.API_ORIGIN || 'https://nncm.top').replace(/\/+$/, '');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.avif': 'image/avif',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
};

function safeJoin(base, rel) {
  const clean = String(rel || '').replace(/^\/+/, '');
  if (/^qiaoqiao\/+quiz-bank\.json$/i.test(clean)) return null;
  if (!clean || clean.includes('..') || clean.includes('\\')) return null;
  const full = path.resolve(base, clean);
  return full.startsWith(base + path.sep) ? full : null;
}

function sendLocalFile(res, filePath, replaceTokens = false) {
  if (!filePath || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  if (replaceTokens && ext === '.html') {
    const v = String(Date.now());
    const source = fs.readFileSync(filePath, 'utf8');
    const isLiaoliao = filePath === path.join(STARS_DIR, 'liaoliao', 'index.html');
    const html = isLiaoliao ? renderPreview(source) : source.replace(/__V_[A-Z0-9_]+__/g, v);
    if (isLiaoliao) res.setHeader('X-Liaoliao-Preview', dataMode);
    res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-store' });
    // 本机主站、数据页和分站共用模拟会话，避免在预览中误输正式凭据。
    res.end(previewMemberHtml(html));
    return;
  }
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(filePath).pipe(res);
}

async function proxyUpstream(req, res, urlPath) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: '本地预览模式仅代理只读 GET 接口，写操作请在本地启动完整 server.mjs 测试' }));
    return;
  }
  try {
    const upstream = await fetch(API_ORIGIN + urlPath, {
      method: req.method,
      headers: { 'User-Agent': 'niuniu-dev-preview/1.0' },
    });
    const headers = { 'Cache-Control': 'no-store' };
    const ct = upstream.headers.get('content-type');
    if (ct) headers['Content-Type'] = ct;
    res.writeHead(upstream.status, headers);
    if (req.method === 'HEAD') { res.end(); return; }
    res.end(Buffer.from(await upstream.arrayBuffer()));
  } catch (e) {
    res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: '无法连接上游预览接口', detail: e.message }));
  }
}

const server = http.createServer(async (req, res) => {
  if (process.argv.includes('--liaoliao') &&
      ![`127.0.0.1:${PORT}`, `localhost:${PORT}`].includes(req.headers.host)) {
    res.writeHead(403).end('Local preview only');
    return;
  }
  const u = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
  const p = u.pathname;

  if (p === '/api/liaoliao/guides' || p.startsWith('/api/liaoliao/guides/') || p.startsWith('/api/member/')) {
    await previewGuides(req, res, p);
    return;
  }
  if (serveWanjac && (p === '/api/cosmos/star/liaoliao' ||
      p.startsWith('/stars/liaoliao/media/') || p === '/stars/liaoliao/assets/player-card-480.webp' ||
      (req.method === 'POST' && /^\/api\/cosmos\/(?:wall|gallery|submit)\//.test(p)))) {
    await serveWanjac(req, res);
    return;
  }
  if (p === '/__liaoliao_events' && req.method === 'GET') {
    subscribe(res);
    return;
  }
  if (p === '/stars/liaoliao/index.html') {
    sendLocalFile(res, path.join(STARS_DIR, 'liaoliao', 'index.html'), true);
    return;
  }
  if (p === '/stars/liaoliao/style.css' || p === '/assets/star-modules.css') {
    console.log('CSS', req.url);
  }
  if (p.startsWith('/api/') || p.startsWith('/uploads/')) {
    if (['GET', 'HEAD'].includes(req.method)) {
      try {
        if (serveSnapshot(res, p + u.search)) return;
      } catch (error) {
        console.warn('本地媒体读取失败，改用只读接口', error.message);
      }
    }
    await proxyUpstream(req, res, p + u.search);
    return;
  }
  if (p === '/' || p === '/cosmos.html') {
    sendLocalFile(res, path.join(PUBLIC_DIR, 'cosmos.html'), true);
    return;
  }
  if (p === '/data' || p === '/data/') {
    sendLocalFile(res, path.join(PUBLIC_DIR, 'index.html'), true);
    return;
  }
  if (p === '/admin' || p === '/admin/') {
    sendLocalFile(res, path.join(PUBLIC_DIR, 'admin.html'), true);
    return;
  }
  const mStar = p.match(/^\/star\/([a-z0-9_-]+)\/?$/i);
  if (mStar) {
    const slug = mStar[1].toLowerCase();
    const custom = safeJoin(STARS_DIR, `${slug}/index.html`);
    if (custom && fs.existsSync(custom)) {
      sendLocalFile(res, custom, true);
      return;
    }
    sendLocalFile(res, path.join(PUBLIC_DIR, 'star.html'), true);
    return;
  }
  if (p.startsWith('/stars/')) {
    sendLocalFile(res, safeJoin(STARS_DIR, p.slice('/stars/'.length)));
    return;
  }
  if (p.startsWith('/assets/')) {
    sendLocalFile(res, safeJoin(path.join(PUBLIC_DIR, 'assets'), p.slice('/assets/'.length)));
    return;
  }
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not Found');
});

server.listen(PORT, '127.0.0.1', () => {
  const slugs = fs.existsSync(STARS_DIR)
    ? fs.readdirSync(STARS_DIR).filter((d) => fs.existsSync(path.join(STARS_DIR, d, 'index.html')))
    : [];
  console.log(`\n🐄 牛牛宇宙本地预览已启动：http://127.0.0.1:${PORT}/`);
  console.log(`   上游实时数据代理：${API_ORIGIN}`);
  console.log(`\n✨ 8 座主播独立站直达预览：`);
  if (serveWanjac) console.log('   浮光版完整预览 http://127.0.0.1:' + PORT + '/star/liaoliao?motion=full#/home');
  for (const s of slugs) {
    console.log(`   - http://127.0.0.1:${PORT}/star/${s}   (编辑 stars/${s}/)`);
  }
  console.log(`\n了了分站支持 CSS 热替换和保存后自动刷新，数据来源为 ${dataMode}。其他页面请手动刷新。\n`);
});
