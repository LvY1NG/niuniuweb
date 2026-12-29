import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs, { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { createCosmosService } from '../cosmos.mjs';
import collection from '../stars/liaoliao/collection98.js';
import {
  FAVORITES_LIMIT, validateFavorite, readFavorites, updateFavorite,
} from '../liaoliao-favorites.mjs';

const request = (memberId, item, active = true) => ({ memberId, item, active });
const status = favoriteStatus => ({ favoriteStatus });

test('封面和人物原片与写真共用白名单，收藏键和文件一一对应', () => {
  const keys = new Set(collection.catalog.map(([id,,key]) => key || 'portrait-' + id));
  for (const [key,,file,cover = file] of collection.extras) {
    assert.ok(!keys.has(key));
    keys.add(key);
    assert.equal(validateFavorite(1, request(1, 'photo:' + key)).photoKey, key);
    for (const src of [file, cover]) assert.ok(fs.existsSync(new URL('../stars/liaoliao/assets/' + src, import.meta.url)));
  }
});

test('收藏键由现有写真目录决定，保留旧键与静态写真，拒绝路径及伪造的数字 ID', () => {
  for (const [id, , key] of collection.catalog) {
    const photoKey = key || 'portrait-' + id;
    const item = 'photo:' + photoKey;
    assert.deepEqual(validateFavorite(1, request(1, item)), { item, photoKey, galleryId: null, active: true });
  }
  assert.equal(validateFavorite(1, request(1, 'photo:portrait-1')).photoKey, 'portrait-1');
  assert.equal(validateFavorite(1, request(1, 'photo:noon-hero')).photoKey, 'noon-hero');
  assert.deepEqual(validateFavorite(1, request(1, 'gallery:8', false)),
    { item: 'gallery:8', active: false, galleryId: 8, photoKey: null });
  for (const key of ['photo:portrait-60', 'photo:portrait-99999999', 'photo:../secret', 'gallery:08', 'gallery:0',
    'gallery:1e3', 'gallery:1.2', 'gallery:-1', 'gallery:9007199254740992', 'clip:8', [], 42, null]) {
    assert.throws(() => validateFavorite(1, request(1, key)), status(400));
  }
});

test('身份始终以会话为准，切号和无效请求在访问存储前拦截', async () => {
  await assert.rejects(readFavorites(null, null), status(401));
  await assert.rejects(updateFavorite(null, 0, request(1, 'gallery:8')), status(401));
  await assert.rejects(updateFavorite(null, 2, request(1, 'gallery:8')), status(409));
  for (const bad of [null, {}, request('1', 'gallery:8'), request(1, 'gallery:8', 1), request(1, 'gallery:8', 'false')]) {
    await assert.rejects(updateFavorite(null, 1, bad), status(400));
  }
});

// 离线运行真实表约束、查询和回滚，不连接 PostgreSQL。SQLite 没有 PG 行锁语法。
const DatabaseSync = process.getBuiltinModule?.('node:sqlite')?.DatabaseSync;
const memory = { skip: DatabaseSync ? false : '当前 Node 未提供内置内存 SQLite' };
function fixture(t) {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  const source = readFileSync(new URL('../db.mjs', import.meta.url), 'utf8');
  const schema = source.match(/CREATE TABLE IF NOT EXISTS liaoliao_favorites [^;]+;/)[0];
  sql.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE member_users (id INTEGER PRIMARY KEY, disabled INTEGER);
    INSERT INTO member_users VALUES (1,0),(2,0),(3,1);
    CREATE TABLE gallery_items (
      id INTEGER PRIMARY KEY, star_slug TEXT DEFAULT 'liaoliao', status TEXT DEFAULT 'approved',
      kind TEXT DEFAULT 'wallpaper', title TEXT DEFAULT '样例', aspect TEXT DEFAULT 'mobile',
      image_url TEXT DEFAULT '/uploads/sample.jpg', author_nick TEXT DEFAULT '水友', created_at INTEGER DEFAULT 100
    );
    ${schema}
    ${schema}
  `);
  const seed = sql.prepare('INSERT INTO gallery_items(id) VALUES (?)');
  for (let i=1; i<=FAVORITES_LIMIT+1; i++) seed.run(i);
  const stmt = query => sql.prepare(query.replace(/ FOR (?:UPDATE|SHARE)\s*$/, ''));
  const db = {
    qGet: (query, ...args) => stmt(query).get(...args),
    qAll: (query, ...args) => stmt(query).all(...args),
    qRun: (query, ...args) => stmt(query).run(...args),
    async withTx(fn) {
      sql.exec('BEGIN');
      try {
        const data = await fn(db);
        sql.exec('COMMIT');
        return data;
      } catch (err) {
        sql.exec('ROLLBACK');
        throw err;
      }
    },
  };
  return { sql, db, read: id => readFavorites(db, id), set: (id, key, active = true) => updateFavorite(db, id, request(id, key, active)) };
}

test('主站会员路由使用实际会话身份，登录态切换、同源和缓存策略生效', memory, async t => {
  // 仅让主站路由分发请求。拦住初始化的磁盘与网络操作，不启动监听端口。
  t.mock.method(globalThis, 'fetch', async () => { throw Error('offline'); });
  t.mock.method(fs, 'mkdirSync', () => {});
  t.mock.method(fs, 'readdirSync', () => []);
  t.mock.method(fs, 'writeFileSync', () => assert.fail('仅使用内存数据'));
  const { db, sql } = fixture(t);
  const sessions = new Map([
    ['temporary-session-for-member-one', '1'],
    ['temporary-session-for-member-two', '2'],
  ]);
  const [one, two] = sessions.keys();
  const service = await createCosmosService({
    dataDir: 'in-memory-ll-test', log() {}, getClientIp: () => '127.0.0.1', checkRateLimit: () => true,
    db: {
      ...db,
      async qRun(query,...params) {
        // 单条审核与批量审核、收藏共用一份内存图库，不处理无关的启动任务。
        if (query.startsWith('UPDATE gallery_items SET status')) return db.qRun(query,...params);
      },
      async qGet(query, token) {
        if (query.includes('FROM admin_sessions')) return {id:5,role:'star_admin',username:'tester',
          allowed_stars:'["liaoliao"]',disabled:0,expires_at:Date.now()+60000};
        if (query.includes('SELECT * FROM gallery_items WHERE id')) return db.qGet(query,token);
        if (query.includes('FROM member_sessions')) {
          const id = sessions.get(token);
          // 模拟 PostgreSQL 驱动返回字符串形式的 BIGINT，路由仍应转成数字。
          if (id) return { token, id, username: 'fake' + id, expires_at: Date.now() + 60000 };
        }
        if (query.includes('COUNT(')) return { c: 1 };
      },
    },
  });
  t.after(() => service.close());
  async function call(session, body, code = 200, origin = 'http://localhost', method = body ? 'POST' : 'GET', path='/api/member/liaoliao/favorites') {
    const url = new URL(path, 'http://localhost');
    const req = Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []);
    req.method = method;
    req.headers = { host: url.host, origin, 'content-type': 'application/json' };
    if (session) req.headers.cookie = 'nn_member_sid=' + session;
    if (path.startsWith('/api/admin/')) req.headers.cookie = 'nn_admin_sid=local-test-admin-session-only';
    const headers = {};
    let response;
    const handled = await service.handleRequest(req, {
      setHeader(name, value) { headers[name.toLowerCase()] = value; },
    }, url, url.pathname, (_, statusCode, data) => {
      assert.equal(statusCode, code, JSON.stringify(data));
      response = data;
    });
    assert.equal(handled, true);
    if (path.startsWith('/api/member/')) assert.equal(headers['cache-control'], 'private, no-store');
    assert.ok(response);
    return response;
  }
  const add = request(1, 'photo:noon-hero');
  await call(null, null, 401);
  await call(null, add, 401);
  await call(one, null, 405, 'http://localhost', 'PUT');
  await call(one, add, 403, 'https://other.invalid');
  assert.deepEqual(await call(one), { memberId: 1, items: [], gallery: [] });
  assert.deepEqual((await call(one, add)).items, [add.item]);
  await call(two, add, 409);
  assert.deepEqual(await call(two), { memberId: 2, items: [], gallery: [] });
  assert.equal((await call(two, request(2, 'gallery:1'))).gallery[0].id, 1);
  assert.deepEqual(await call(one), { memberId: 1, items: [add.item], gallery: [] });
  // 同一条作品走主站真实审核与收藏处理器，不在两者之间手改状态。
  sql.exec("UPDATE gallery_items SET status='pending' WHERE id=2");
  const item={type:'gallery',id:2}, pick=request(1,'gallery:2');
  const review=(action,batch=false)=>call(null,batch?{items:[item],action}:{...item,action},200,'http://localhost','POST',
    batch?'/api/admin/content/batch':'/api/admin/moderate');
  await call(one,pick,404);
  await review('reject');
  await call(one,pick,404);
  await review('approve');
  assert.equal((await call(one,pick)).gallery[0].id,2);
  await review('takedown',true);
  assert.deepEqual((await call(one)).items,[add.item]);
  assert.equal((await call(two)).gallery[0].id,1);
  await review('approve',true);
  assert.equal((await call(one)).gallery[0].id,2);
  await review('takedown');
  assert.deepEqual((await call(one)).gallery,[]);
  sessions.delete(one);
  await call(one, null, 401);
});

test('同账号重复增删幂等，两个身份互不影响，已停用与已删除账号不能写入', memory, async t => {
  const { sql, set, read } = fixture(t);
  const k = 'photo:noon-hero';
  await set(1, k);
  assert.deepEqual(await set(1, k), { memberId: 1, items: [k], gallery: [] });
  assert.deepEqual(await read(2), { memberId: 2, items: [], gallery: [] });
  await set(2, k);
  await set(1, k, false);
  assert.deepEqual((await set(1, k, false)).items, []);
  assert.deepEqual((await read(2)).items, [k]);
  await assert.rejects(set(3, k), status(401));
  sql.exec('DELETE FROM member_users WHERE id=2');
  assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM liaoliao_favorites').get().n, 0);
  await assert.rejects(set(2, k), status(401));
});

test('只收藏了了已公开写真和二创。较早作品、下架隐藏、恢复及彻底删除均随公开记录变化', memory, async t => {
  const { sql, set, read } = fixture(t);
  sql.exec(`
    UPDATE gallery_items SET kind='fanart' WHERE id=2;
    UPDATE gallery_items SET star_slug='other' WHERE id=3;
    UPDATE gallery_items SET kind='sticker' WHERE id=4;
    UPDATE gallery_items SET status='pending' WHERE id=5;
    UPDATE gallery_items SET status='rejected' WHERE id=6;
  `);
  for (const id of [3, 4, 5, 6, 999999]) await assert.rejects(set(1, 'gallery:' + id), status(404));
  const first = await set(1, 'gallery:1');
  assert.deepEqual(first.gallery, [{ id: 1, title: '样例', kind: 'wallpaper', aspect: 'mobile',
    image_url: '/uploads/sample.jpg', author_nick: '水友', created_at: 100 }]);
  assert.equal((await set(1, 'gallery:1')).items.length, 1);
  await set(1, 'gallery:2');
  await set(2, 'gallery:1');
  sql.exec("UPDATE gallery_items SET status='rejected' WHERE id=1; UPDATE gallery_items SET status='pending' WHERE id=2");
  assert.deepEqual(await read(1), { memberId: 1, items: [], gallery: [] });
  await assert.rejects(set(1, 'gallery:1', false), status(404));
  sql.exec("UPDATE gallery_items SET status='approved', title='新标题' WHERE id IN (1,2)");
  const restored = await read(1);
  assert.deepEqual(restored.items.slice().sort(), ['gallery:1','gallery:2']);
  assert.equal(restored.gallery.find(x=>x.kind==='fanart').title, '新标题');
  await set(1, 'gallery:1', false);
  assert.deepEqual((await read(2)).items, ['gallery:1']);
  sql.exec("UPDATE gallery_items SET star_slug='other' WHERE id=2; DELETE FROM gallery_items WHERE id=1");
  assert.deepEqual((await read(1)).items, []);
  assert.deepEqual((await read(2)).items, []);
  assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM liaoliao_favorites').get().n, 1);
});

test('达到上限时再次收藏不报错，超额事务回滚，移除后可添加', memory, async t => {
  const { sql, set, read } = fixture(t);
  sql.prepare('INSERT INTO liaoliao_favorites(member_id,gallery_id,created_at) SELECT 1,id,id FROM gallery_items WHERE id<=?').run(FAVORITES_LIMIT);
  const full = await set(1, 'gallery:1');
  assert.equal(full.items.length, FAVORITES_LIMIT);
  assert.equal(full.items[0], 'gallery:' + FAVORITES_LIMIT);
  await assert.rejects(set(1, 'photo:noon-hero'), status(409));
  assert.equal((await read(1)).items.includes('photo:noon-hero'), false);
  assert.equal((await set(2, 'photo:noon-hero')).items.length, 1);
  await set(1, 'gallery:1', false);
  assert.equal((await set(1, 'photo:noon-hero')).items[0], 'photo:noon-hero');
});

test('下架不占可见名额，恢复后即使暂时超限也不丢失收藏，仍可取消', memory, async t => {
  const { sql, set, read } = fixture(t);
  sql.prepare('INSERT INTO liaoliao_favorites(member_id,gallery_id,created_at) SELECT 1,id,id FROM gallery_items WHERE id<=?').run(FAVORITES_LIMIT);
  sql.exec("UPDATE gallery_items SET status='rejected' WHERE id=1");
  assert.equal((await set(1, 'photo:noon-hero')).items.length, FAVORITES_LIMIT);
  sql.exec("UPDATE gallery_items SET status='approved' WHERE id=1");
  assert.equal((await read(1)).items.length, FAVORITES_LIMIT+1);
  assert.equal((await set(1, 'gallery:1')).items.length, FAVORITES_LIMIT+1);
  await assert.rejects(set(1, 'gallery:'+(FAVORITES_LIMIT+1)), {favoriteStatus:409, favoriteCode:'limit'});
  assert.equal((await set(1, 'gallery:1', false)).items.length, FAVORITES_LIMIT);
});
