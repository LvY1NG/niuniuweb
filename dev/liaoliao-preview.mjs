// 仅供本地开发使用。源码始终来自当前工作区，快照只提供只读数据和媒体。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const star = path.join(root, 'stars/liaoliao');
const shared = path.join(root, 'public/assets');
const cache = path.join(root, 'data/share-input');
const snapshotPath = path.join(cache, 'preview.json');
const media = new Map();
let snapshot;

function loadSnapshot() {
  const data = JSON.parse(fs.readFileSync(snapshotPath, 'utf8'));
  data.star.live = null;
  snapshot = JSON.stringify(data);
  media.set(data.star.avatar_proxy, 'avatar');
  for (const item of data.wallpapers) media.set(item.image_url, 'photo-' + Number(item.id));
  for (const item of data.clips) media.set(item.cover_url, 'clip-' + Number(item.id));
}

if (process.argv.includes('--liaoliao') && fs.existsSync(snapshotPath)) {
  try {
    loadSnapshot();
  } catch (error) {
    snapshot = undefined;
    console.warn('本地数据快照不可用，改用只读接口', error.message);
  }
}

export const dataMode = snapshot ? 'snapshot' : 'upstream';

export function serveSnapshot(res, url) {
  if (!snapshot) return false;
  let type, body;
  if (url === '/api/cosmos/star/liaoliao') {
    type = 'application/json';
    body = snapshot;
  } else {
    const asset = media.get(url);
    if (!asset) return false;
    const file = path.join(cache, asset + '.json');
    if (!fs.existsSync(file)) return false;
    const image = JSON.parse(fs.readFileSync(file, 'utf8'));
    type = image.type;
    body = Buffer.from(image.base64, 'base64');
  }
  res.writeHead(200, {'Content-Type':type, 'Cache-Control':'no-store'});
  res.end(body);
  return true;
}

let version = Date.now(), timer;
const clients = new Set(), pending = new Set();
function changed(file) {
  pending.add(file);
  clearTimeout(timer);
  timer = setTimeout(() => {
    version = Math.max(version + 1, Date.now());
    const css = [...pending].every(p => p.toLowerCase().endsWith('.css'));
    console.log(css ? 'CSS update' : 'Page reload', [...pending].join(', '), version);
    pending.clear();
    for (const client of clients) client.write('data: ' + JSON.stringify({version, css}) + '\n\n');
  }, 120);
}
let watching = false;
function watchSources() {
  if (watching) return;
  fs.watch(star, {recursive:true}, (_, file) => {
    if (!file || /\.(?:html?|css|m?js|json|svg|jpe?g|png|gif|webp|avif|ico|woff2?|ttf|otf|mp3|wav|ogg|mp4|webm)$/i.test(file)) changed(file || '*');
  });
  fs.watch(shared, (_, file) => {
    if (!file || /^star-modules\.(js|css)$/.test(file)) changed(file || '*');
  });
  watching = true;
}

export function subscribe(res) {
  res.writeHead(200, {'Content-Type':'text/event-stream', 'Cache-Control':'no-store'});
  res.write('data: ' + JSON.stringify({version}) + '\n\n');
  clients.add(res);
  console.log('Live preview connected', version);
  const ping = setInterval(() => res.write(':ping\n\n'), 20000);
  res.on('close', () => { clearInterval(ping); clients.delete(res); });
}

export function renderPreview(html) {
  watchSources();
  return html.replace(/__V_[A-Z0-9_]+__/g, String(version))
    .replace('<title>', '<title>【本地同步】')
    .replace('</body>', () => '<script>(' + liveReload + ')(' + version + ')</script></body>');
}

// Injected into the local response only. Keep the existing stylesheet until its replacement loads.
function liveReload(current) {
  const stream = new EventSource('/__liaoliao_events');
  stream.onmessage = event => {
    const update = JSON.parse(event.data);
    if (current === update.version) return;
    if (!update.css) return location.reload();
    current = update.version;
    for (const old of document.querySelectorAll('link[rel="stylesheet"]:not([data-loading])')) {
      const url = new URL(old.href);
      if (url.origin !== location.origin) continue;
      const next = old.cloneNode();
      next.dataset.loading = '';
      url.searchParams.set('v', current);
      next.href = url.href;
      next.onload = () => {
        if (current !== update.version) return next.remove();
        delete next.dataset.loading;
        old.remove();
      };
      next.onerror = () => {
        next.remove();
        console.warn('预览样式加载失败，暂时保留上一版', url.pathname);
      };
      old.after(next);
    }
  };
}
