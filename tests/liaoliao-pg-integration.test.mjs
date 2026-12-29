import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Readable } from 'node:stream';
import { randomUUID } from 'node:crypto';
import { createDbPool, initPgSchema } from '../db.mjs';
import { createCosmosService } from '../cosmos.mjs';
import { FAVORITES_LIMIT } from '../liaoliao-favorites.mjs';

// 显式指定本机专用临时库才运行。不得从默认连接回退或沿用外部 search_path。
const target = process.env.LIAOLIAO_TEST_DATABASE_URL;
const star = '/api/cosmos/star/liaoliao';
const receipts = '/api/member/liaoliao/receipts';
const favorites = '/api/member/liaoliao/favorites';
const pending = '/api/admin/pending';
const moderate = '/api/admin/moderate';
const batch = '/api/admin/content/batch';

async function isolatedDb(t) {
  let url;
  try { url = new URL(target); } catch { assert.fail('测试库连接无效'); }
  assert.ok(['postgres:', 'postgresql:'].includes(url.protocol) &&
    ['127.0.0.1', '[::1]'].includes(url.hostname) && url.port && url.username &&
    /^\/ll_qa_[a-z0-9_]+$/.test(url.pathname) && !url.search && !url.hash,
    '仅允许指定本机回环、显式端口及 ll_qa_* 专用测试库，禁止额外连接参数');
  const schema = 'll_qa_' + randomUUID().replaceAll('-', '');
  // public 仅用于解析临时库中可能预先安装的 pg_trgm 操作符。
  url.searchParams.set('options', '-c search_path=' + schema + ',public -c lock_timeout=8000 -c statement_timeout=15000');
  const db = createDbPool({ connectionString: url.href, max: 8 });
  let created = false;
  t.after(async () => {
    try {
      if (created) {
        await db.pool.query('DROP SCHEMA ' + schema + ' CASCADE');
        assert.equal((await db.qGet('SELECT to_regnamespace(?) AS ns', schema)).ns, null);
      }
    } finally {
      await db.pool.end();
    }
  });
  const endpoint = await db.qGet('SELECT current_database() AS name, host(inet_server_addr()) AS host, inet_server_port() AS port');
  assert.deepEqual(endpoint, { name: url.pathname.slice(1), host: url.hostname.replace(/[[\]]/g, ''), port: Number(url.port) });
  await db.pool.query('CREATE SCHEMA ' + schema);
  created = true;
  assert.equal((await db.qGet('SELECT current_schema() AS ns')).ns, schema);
  // 先建不含 C+ 对象的旧结构，随后并发模拟 API、采集器与跳过重索引的任务进程。
  await initPgSchema({pool:{query(sql, ...params) {
    if (sql.includes('nncm:liaoliao:ddl')) return Promise.resolve({rows:[]});
    return db.pool.query(sql, ...params);
  }}});
  const hasTable = async () => (await db.qGet('SELECT to_regclass(?) IS NOT NULL AS ok', schema + '.liaoliao_favorites')).ok;
  assert.equal(await hasTable(), false);
  await Promise.all([initPgSchema(db), initPgSchema(db), initPgSchema(db,{skipHeavyIndexes:true})]);
  assert.equal(await hasTable(), true);
  const indexes = await db.qAll('SELECT indexname FROM pg_indexes WHERE schemaname = ?',schema);
  for (const name of ['idx_ll_gallery_history','idx_ll_notes_history','idx_ll_memes_history',
    'idx_wall_notes_pending','idx_memes_pending','idx_clips_pending','idx_gallery_items_pending']) {
    assert.ok(indexes.some(row => row.indexname === name), name);
  }
  return db;
}

function client(service) {
  let cookie = '';
  return async (path, body, expected = 200) => {
    const url = new URL(path, 'http://127.0.0.1');
    const req = Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []);
    req.headers = { host: url.host, origin: url.origin, cookie, 'content-type': 'application/json' };
    req.method = body ? 'POST' : 'GET';
    const headers = {};
    let response;
    const handled = await service.handleRequest(req, {
      setHeader(key, value) { headers[key.toLowerCase()] = value; },
    }, url, url.pathname, (_, status, data, extra) => {
      if (extra?.['Set-Cookie']) cookie = extra['Set-Cookie'].split(';')[0];
      // 公共详情命中预序列化快照时由 sendPublicEntry 传入 JSON 字符串。
      response = { status, data: typeof data === 'string' ? JSON.parse(data) : data };
    });
    assert.ok(handled && response, url.pathname);
    if (!path.startsWith('/api/cosmos/')) assert.equal(headers['cache-control'], 'private, no-store');
    assert.ok([expected].flat().includes(response.status),
      url.pathname + ' 返回 ' + response.status + '，预期 ' + expected + '。' + (response.data?.error || ''));
    return Array.isArray(expected) ? response : response.data;
  };
}

async function boot(t, db) {
  // 正式路由与持久化逻辑保持原样，隔离外部网络和启动时的目录、临时管理员凭据文件。
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => { throw Error('仅允许本机数据库'); });
  t.mock.method(fs, 'mkdirSync', () => {});
  t.mock.method(fs, 'readdirSync', () => []);
  t.mock.method(fs, 'writeFileSync', () => {});
  const rootLogin = { username: 'local_qa_root', password: randomUUID() };
  const settings = {
    COSMOS_ADMIN_USER: rootLogin.username, COSMOS_ADMIN_PASSWORD: rootLogin.password,
    LIAOLIAO_REVIEW_TYPES: 'all',
  };
  for (const [key, value] of Object.entries(settings)) {
    const prev = process.env[key];
    process.env[key] = value;
    t.after(() => {
      if (prev === undefined) delete process.env[key];
      else process.env[key] = prev;
    });
  }
  const service = await createCosmosService({
    db, dataDir: 'll-qa-no-disk', log() {}, getClientIp: () => '127.0.0.1', checkRateLimit: () => true,
    getLiveOverviewToday: async () => ({ rooms: [], validUntil: Date.now() + 60000 }),
  });
  t.after(() => { service.close(); assert.equal(fetchMock.mock.callCount(), 0); });
  const root = client(service), editor = client(service), guest = client(service);
  assert.equal((await root('/api/admin/login', rootLogin)).admin.role, 'super_admin');
  const staff = { username: 'local_qa_editor', password: randomUUID() };
  await root('/api/admin/users', { ...staff, role: 'editor', allowed_stars: ['liaoliao'] }, 201);
  assert.equal((await editor('/api/admin/login', staff)).admin.role, 'editor');
  assert.deepEqual((await editor('/api/admin/me')).admin.allowed_stars, ['liaoliao']);

  // 只在随机 schema 内准备两个虚构水友，使用本轮临时口令。会话必须走真实登录接口。
  const accounts = ['local_qa_first', 'local_qa_second'];
  for (const username of accounts) {
    await db.qRun('INSERT INTO member_users(username,username_lower,display_name,password_hash,created_at)' +
      ' SELECT ?,?,?,password_hash,? FROM admin_users WHERE username=?', username, username, username, Date.now(), rootLogin.username);
  }
  async function login(username) {
    const ask = client(service);
    const { member } = await ask('/api/member/login', { username, password: rootLogin.password });
    assert.equal((await ask('/api/member/me')).member.id, member.id);
    return Object.assign(ask, { id: member.id });
  }
  const first = await login(accounts[0]), otherTab = await login(accounts[0]), second = await login(accounts[1]);
  assert.equal(first.id, otherTab.id);
  assert.notEqual(first.id, second.id);
  return { first, otherTab, second, root, editor, guest };
}

test('了了 · 独立 PostgreSQL 完整建表、登录、审核、会员投稿与收藏', {
  skip: !target && '仅显式指定 LIAOLIAO_TEST_DATABASE_URL 时运行',
}, async t => {
  const db = await isolatedDb(t);
  const { first, otherTab, second, root, editor, guest } = await boot(t, db);
  async function submit(type, fields) {
    const data = await first('/api/cosmos/submit/' + type,
      { star_slug: 'liaoliao', senderId: first.id, ...fields }, 201);
    assert.equal(data.status, 'pending');
    assert.ok(Number.isSafeInteger(data.id) && data.id > 0);
    return { type, id: data.id };
  }
  await t.test('新库和旧库公开档案均显示户外，保留管理员定制并且不回写', async () => {
    const initial = await db.qGet("SELECT role, category, badge_name FROM star_profiles WHERE slug = 'liaoliao'");
    assert.deepEqual(initial, { role: '虎牙户外主播', category: '户外', badge_name: '知了' });
    await db.qRun(`UPDATE star_profiles SET role='CS2 主播',category='CS2',badge_name='i了',tags_json=?,
      tagline='风吹过树梢',schedule_text='以本人预告为准' WHERE slug='liaoliao'`,
      JSON.stringify(['法式胶片画报', 'i了', 'CS2']));
    const profile = (await guest(star)).star;
    assert.equal(profile.role, initial.role);
    assert.equal(profile.category, initial.category);
    assert.equal(profile.badge_name, initial.badge_name);
    assert.deepEqual(profile.tags, ['户外', '清唱', '知了']);
    assert.equal(profile.tagline, '风吹过树梢');
    assert.equal(profile.schedule_text, '以本人预告为准');
    assert.equal((await db.qGet("SELECT role FROM star_profiles WHERE slug = 'liaoliao'")).role, 'CS2 主播');
  });
  await t.test('管理员授权、两端同账号并发收藏、下架隐藏、恢复与彻底删除', async () => {
    await guest(receipts, null, 401);
    await root(favorites, null, 401);
    await first(pending, null, 401);
    await second('/api/cosmos/submit/wall',
      { senderId: first.id, star_slug: 'liaoliao', nick: '甲', content: '不应发表' }, 409);
    const outside = await db.qGet("SELECT id FROM wall_notes WHERE star_slug='qiaoqiao' LIMIT 1");
    await editor(moderate, { type: 'wall', id: outside.id, action: 'takedown' }, 403);
    const row = await submit('gallery', { title: '灯下小画', kind: 'fanart', image_url: '/assets/test.png' });
    const lookup = async () => (await guest(star + '/gallery/lookup', { ids: [row.id, row.id] })).gallery;
    const locate = star + '?work=gallery&id=' + row.id;
    const pick = { memberId: first.id, item: 'gallery:' + row.id, active: true };
    const state = async () => (await first(receipts)).items.find(x => x.type === row.type && x.id === row.id)?.status;
    const count = async () => (await db.qGet('SELECT COUNT(*) AS n FROM liaoliao_favorites WHERE gallery_id=?', row.id)).n;
    assert.equal(await state(), 'pending');
    assert.deepEqual(await lookup(), []);
    assert.deepEqual((await second(receipts)).items, []);
    assert.equal((await editor(pending + '?count=1')).total, 1);
    assert.equal((await editor(pending)).gallery[0].id, row.id);
    await guest(locate, null, 404);
    await first(favorites, pick, 404);
    await second(favorites, pick, 409);
    await editor(moderate, { ...row, action: 'approve' });
    assert.equal(await state(), 'approved');
    assert.equal((await guest(locate)).fanart[0].id, row.id);
    assert.deepEqual((await lookup()).map(x => x.id), [row.id]);
    const updates = await Promise.all(Array.from({ length: 8 }, (_, i) => (i % 2 ? first : otherTab)(favorites, pick)));
    for (const update of updates) assert.deepEqual(update.items, [pick.item]);
    assert.equal(await count(), 1);
    assert.deepEqual((await second(favorites)).items, []);
    await second(favorites, { ...pick, memberId: second.id });
    assert.equal((await editor(batch, { items: [row], action: 'takedown' })).affected, 1);
    assert.equal(await state(), 'rejected');
    assert.deepEqual(await lookup(), []);
    await guest(locate, null, 404);
    for (const user of [first, second]) assert.deepEqual((await user(favorites)).items, []);
    assert.equal(await count(), 2);
    await editor(moderate, { ...row, action: 'delete' }, 403);
    await editor(batch, { items: [row], action: 'approve' });
    assert.equal(await state(), 'approved');
    assert.deepEqual((await lookup()).map(x => x.id), [row.id]);
    for (const user of [first, second]) assert.deepEqual((await user(favorites)).items, [pick.item]);
    await root(moderate, { ...row, action: 'delete' });
    assert.equal(await count(), 0);
    assert.deepEqual(await lookup(), []);
    assert.equal(await state(), undefined);
    await guest(locate, null, 404);
    assert.deepEqual((await second(favorites)).items, []);
  });

  await t.test('四类同毫秒跨表回执，翻页时切号与新投稿互不串号，不返回链接和审核资料', async () => {
    const rows = [];
    for (let i = 0; i < 3; i++) {
      rows.push(await submit('wall', { nick: '本地水友', content: '期待下一次相遇，山野月色都很美 ' + i }));
      rows.push(await submit('meme', { term: '小故事' + i, meaning: '仅供本轮测试' }));
      rows.push(await submit('gallery', { kind: ['wallpaper', 'fanart', 'sticker'][i], title: '画稿' + i, image_url: '/assets/test.png' }));
      rows.push(await submit('clip', { title: '出门散步' + i, url: 'https://example.invalid/demo/' + i }));
    }
    const timestamp = Date.now() - 60000;
    for (const table of ['wall_notes','memes','gallery_items','clips']) {
      await db.qRun('UPDATE ' + table + ' SET created_at=? WHERE member_id=?', timestamp, first.id);
    }
    assert.equal((await editor(pending + '?count=1')).total, 12);
    const page = await first(receipts);
    assert.ok(page.next);
    assert.equal(page.items.length, 10);
    const more = receipts + '?before=' + encodeURIComponent(page.next);
    await second(more, null, 400);
    await submit('meme', { term: '翻页时新投稿', meaning: '不挤占第二页' });
    const rest = await otherTab(more);
    assert.equal(rest.next, null);
    const all = [...page.items, ...rest.items];
    const keys = list => list.map(x => x.type + ':' + x.id).sort();
    assert.deepEqual(keys(all), keys(rows));
    assert.deepEqual(all.filter(x => x.type === 'gallery').map(x => x.kind).sort(), ['fanart', 'sticker', 'wallpaper']);
    assert.doesNotMatch(JSON.stringify(all), /example\.invalid|member_id|author_nick|ip_hash|image_url|仅供本轮测试/);
    const visible = rows.slice(0, 4);
    assert.equal((await editor(batch, { action: 'approve', items: visible })).affected, 4);
    for (const { type, id } of visible) {
      const detail = await guest(star + '?work=' + type + '&id=' + id);
      const collection = { gallery: 'wallpapers', wall: 'notes', clip: 'clips', meme: 'memes' }[type];
      assert.ok(detail[collection].some(x => x.id === id));
    }
    // 最新一条作锚点，中间一条保留待审，历史列表只能读到第一条公开稿。
    for (const [type, section] of [['wall', 'notes'], ['meme', 'memes']]) {
      const [oldest, , latest] = rows.filter(row => row.type === type);
      const path = star + '/history?section=' + section + '&before=' + latest.id;
      await guest(path, null, 409);
      await editor(moderate, { ...latest, action: 'approve' });
      const older = await guest(path);
      assert.deepEqual(older.items.map(x => x.id), [oldest.id]);
      assert.equal(older.next, null);
      assert.doesNotMatch(JSON.stringify(older), /member_id|huya_uid|ip_hash/);
      if (type === 'wall') assert.deepEqual(older.items[0].cosmetics, []);
    }
  });

  await t.test('从较早图库读取公开项目，同一会员仅余一个收藏名额时并发请求只有一个成功', async () => {
    await db.qRun("WITH seed AS (INSERT INTO gallery_items(star_slug,kind,title,image_url,status,created_at)" +
      " SELECT 'liaoliao','wallpaper','临时作品' || n,'/assets/test.png','approved',n FROM generate_series(1,?::int) n RETURNING id)" +
      ' INSERT INTO liaoliao_favorites(member_id,gallery_id,created_at) SELECT ?,id,id FROM seed',
    FAVORITES_LIMIT - 1, second.id);
    assert.equal((await second(favorites)).items.length, FAVORITES_LIMIT - 1);
    const anchor = await db.qGet('SELECT MAX(gallery_id) AS id FROM liaoliao_favorites WHERE member_id=?', second.id);
    const history = star + '/history?section=gallery&before=';
    const one = await guest(history + anchor.id);
    const two = await guest(history + one.next);
    assert.equal(one.items.length, 24);
    assert.equal(one.next, one.items.at(-1).id);
    assert.equal(new Set([...one.items, ...two.items].map(x => x.id)).size, 48);
    assert.doesNotMatch(JSON.stringify(one), /member_id|ip_hash|pending/);
    const results = await Promise.all(['photo:portrait-1', 'photo:noon-hero'].map(item =>
      second(favorites, { memberId: second.id, item, active: true }, [200,409])));
    assert.deepEqual(results.map(x => x.status).sort(), [200,409]);
    assert.equal(results.find(x => x.status === 409).data.code, 'limit');
    assert.equal((await second(favorites)).items.length, FAVORITES_LIMIT);
    assert.equal((await db.qGet('SELECT COUNT(*) AS n FROM liaoliao_favorites WHERE member_id=?', second.id)).n, FAVORITES_LIMIT);
    await editor(moderate, { type: 'gallery', id: anchor.id, action: 'takedown' });
    await guest(history + anchor.id, null, 409);
  });
  // 只在本次随机 schema 内放大并发窗口。两次写入走真实投稿路由和不同会员会话。
  await db.pool.query(`
    CREATE FUNCTION qa_clip_delay() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN PERFORM pg_sleep(0.15); RETURN NEW; END;
    $$;
    CREATE TRIGGER qa_clip_delay BEFORE INSERT ON clips FOR EACH ROW EXECUTE FUNCTION qa_clip_delay();
  `);
  const bv = 'BV12Ab34Cd56';
  const baseLink = 'https://www.bilibili.com/video/' + bv;
  const sameLink = 'https://example.invalid/qa/same-url';
  for (const [label, key, links] of [
    ['同 BV 不同进度', bv, [baseLink + '?t=5', baseLink + '?t=13']],
    ['相同非 BV 链接', sameLink, [sameLink, sameLink]],
  ]) await t.test(label + '并发只收一稿，公开后不能重投，撤下后可再投一次', async () => {
    // 填全标题、封面和时长，确保不会走外部元数据接口。
    const post = (user, url, expected) => user('/api/cosmos/submit/clip', {
      star_slug: 'liaoliao', senderId: user.id, url, title: '并发测试 ' + user.id,
      cover_url: '/uploads/qa-test.png', duration: '00:21',
    }, expected);
    const stored = () => db.qAll("SELECT id, status, member_id FROM clips WHERE star_slug = 'liaoliao' AND " +
      (key === bv ? 'bvid' : 'url') + ' = ? ORDER BY id', key);
    async function race() {
      const users = [first, second];
      const results = await Promise.all(users.map((user, i) => post(user, links[i], [201, 409])));
      assert.deepEqual(results.map(x => x.status).sort(), [201, 409]);
      const winner = results.findIndex(x => x.status === 201);
      const { id, status } = results[winner].data;
      assert.equal(status, 'pending');
      return { id, status, member_id: users[winner].id };
    }
    const original = await race();
    assert.deepEqual(await stored(), [original]);
    const row = { type: 'clip', id: original.id };
    await editor(moderate, { ...row, action: 'approve' });
    await post(first, links[1], 409);
    await editor(moderate, { ...row, action: 'takedown' });
    const replacement = await race();
    assert.notEqual(replacement.id, original.id);
    assert.deepEqual(await stored(), [{ ...original, status: 'rejected' }, replacement]);
  });
  await first('/api/member/logout', {});
  await first(receipts, null, 401);
  assert.equal((await otherTab(receipts)).memberId, first.id);
  await editor('/api/admin/logout', {});
  await editor(pending, null, 401);
});
