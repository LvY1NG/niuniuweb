import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Readable } from 'node:stream';
import { createCosmosService } from '../cosmos.mjs';
import { toPgSql } from '../db.mjs';
import { pageReceipts, readReceipts } from '../liaoliao-receipts.mjs';

const DatabaseSync = process.getBuiltinModule?.('node:sqlite')?.DatabaseSync;
const memory = { skip: !DatabaseSync && '此版本 Node 不支持内存 SQLite' };
const types = ['wall', 'meme', 'gallery', 'clip'];
const now = 1720000000000;
const member = 37;
const sample = (type, id, overrides = {}) => ({
  id, member_id: member, star_slug: 'liaoliao', created_at: now, type, status: 'approved',
  kind: type === 'gallery' ? 'fanart' : '', title: type + '-' + id,
  ...overrides,
});
const sharedTime = () => Array.from({ length: 7 }, (_, i) => types.map(type => sample(type, i + 1))).flat();

function inMemory(t, rows) {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  for (const [type, table, text] of [
    ['wall', 'wall_notes', 'content'], ['meme', 'memes', 'term'],
    ['gallery', 'gallery_items', 'title'], ['clip', 'clips', 'title'],
  ]) {
    const isGallery = type === 'gallery';
    sql.exec('CREATE TABLE ' + table + ' (id INTEGER PRIMARY KEY, member_id INTEGER, star_slug TEXT,' +
      ' created_at INTEGER, status TEXT, ' + text + ' TEXT' + (isGallery ? ', kind TEXT' : '') + ')');
    const add = sql.prepare('INSERT INTO ' + table + ' VALUES (?,?,?,?,?,?' + (isGallery ? ',?' : '') + ')');
    for (const row of rows.filter(r => r.type === type)) {
      add.run(row.id, row.member_id, row.star_slug, row.created_at, row.status, row.title, ...(isGallery ? [row.kind] : []));
    }
  }
  return { sql, qAll: async (query, ...params) => sql.prepare(query).all(...params) };
}

test('未登录及无效分页位置在查库前拒绝，包括其他账号曾返回的游标', async () => {
  const db = { qAll: () => assert.fail('不应查询投稿数据') };
  for (const invalid of [undefined, null, '', 0, -1, false, '37', 1.2, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => pageReceipts(invalid, []), { receiptStatus: 401 });
    await assert.rejects(readReceipts(db, invalid), { receiptStatus: 401 });
  }
  const { next } = pageReceipts(member, sharedTime());
  const encode = arr => Buffer.from(JSON.stringify(arr)).toString('base64url');
  for (const bad of [1, {}, [next], next + '!', 'abc', 'x'.repeat(129), ' ', encode([member, now, 7, 'toString']),
    encode([member, now, -1, 'clip']), encode([member, now, 7, 'clip', 0]), encode([member, -1, 8, 'wall'])]) {
    assert.throws(() => pageReceipts(member, [], bad), { receiptStatus: 400 });
    await assert.rejects(readReceipts(db, member, bad), { receiptStatus: 400 });
  }
  await assert.rejects(readReceipts(db, member + 1, next), { receiptStatus: 400 });
  assert.equal(pageReceipts(member, sharedTime().slice(0, 10), '').next, null);
  assert.deepEqual(pageReceipts(member, [], null), { memberId: member, items: [], next: null });
});

test('单次 PostgreSQL 查询绑定四份会员 ID 和翻页位置，限定字段与行数', async () => {
  const queries = [];
  const db = { qAll: async (query, ...args) => {
    const pg = toPgSql(query);
    assert.equal(pg.match(/star_slug = 'liaoliao' AND member_id = \$\d/g)?.length, 4);
    assert.equal(pg.match(/\bUNION ALL\b/g)?.length, 3);
    assert.doesNotMatch(pg, /\*|\?|ip_hash|image_url|source_url|\burl\b|author_nick|huya_uid|description|meaning/i);
    assert.match(pg, /LIMIT 11\s*$/);
    queries.push({ pg, args });
    return sharedTime();
  }};
  const first = await readReceipts(db, member);
  const second = await readReceipts(db, member, first.next);
  assert.equal(queries.length, 2);
  assert.deepEqual(queries[0].args, Array(4).fill(member));
  assert.deepEqual(queries[1].args, Array(4).fill([member, now, 5]).flat());
  assert.equal(queries[1].pg.match(/LIMIT 11/g).length, 5);
  assert.equal(queries[1].pg.match(/\(created_at, id\) < \(\$\d+, \$\d+\)/g).length, 2);
  assert.equal(queries[1].pg.match(/\(created_at, id\) <= \(\$\d+, \$\d+\)/g).length, 2);
  assert.equal(first.items.at(-1).title, 'meme-5');
  assert.equal(second.items[0].title, 'gallery-5');
});

test('只保留必要标题、种类及真实状态，避免返回附件、IP、长信和其他用户资料', () => {
  const rows = [
    sample('wall', 8, { title: '⭐'.repeat(30) + '🌸' + '长文不回传', content: '长信正文', ip_hash: '不回传' }),
    sample('meme', 7, { title: '夏天的知了', status: 'pending', kind: '无关', meaning: '不回传' }),
    sample('clip', 6, { title: '清晨\nhttps://example.test/clip 127.0.0.1 b23.tv/demo 2001:db8::1 08:30', status: 'rejected', url: '不回传' }),
    ...['fanart', 'wallpaper', 'sticker'].map((kind, i) => sample('gallery', 5 - i, { kind, image_url: '不回传' })),
    sample('invalid', 2), sample('wall', 1, { member_id: null }),
  ];
  const { items } = pageReceipts(member, rows);
  assert.equal(items[0].title, '⭐'.repeat(30) + '🌸…');
  assert.equal(items[1].title, '夏天的知了');
  assert.equal(items[2].title, '清晨 [链接] [地址] [链接] [地址] 08:30');
  assert.deepEqual(items.map(x => x.kind), ['', '', '', 'fanart', 'wallpaper', 'sticker']);
  assert.deepEqual(items.slice(0, 3).map(x => x.status), ['approved', 'pending', 'rejected']);
  for (const item of items) assert.deepEqual(Object.keys(item).sort(), ['created_at', 'id', 'kind', 'status', 'title', 'type']);
  assert.doesNotMatch(JSON.stringify(items), /长信正文|不回传|example\.test|127\.0\.0\.1/);
});

test('内存 SQLite 与预览逐页一致，同一时间四表同号无重复遗漏，排除其他站、其他人和未知状态', memory, async t => {
  const rows = [...sharedTime(), ...types.flatMap(type => [
    sample(type, 8, { star_slug: 'another' }), sample(type, 9, { member_id: member + 1 }),
    sample(type, 10, { member_id: 0 }), sample(type, 11, { status: 'draft' }),
  ]), sample('gallery', 12, { kind: 'unknown' })];
  const db = inMemory(t, rows);
  const seen = [];
  let before;
  for (const size of [10, 10, 8]) {
    const result = await readReceipts(db, member, before);
    assert.deepEqual(result, pageReceipts(member, rows, before));
    assert.equal(result.items.length, size);
    seen.push(...result.items.map(x => x.title));
    before = result.next;
    if (size === 10) assert.match(before, /^[\w-]+$/);
  }
  assert.equal(before, null);
  assert.deepEqual(seen, [7, 6, 5, 4, 3, 2, 1].flatMap(id => types.map(type => type + '-' + id)));
  assert.deepEqual((await readReceipts(db, member + 1)).items.map(x => x.id), [9, 9, 9, 9]);
});

test('较大 ID 不挤占新记录，首屏后新增、改状态、删除锚点不影响后页', memory, async t => {
  const rows = [...sharedTime().slice(0, 10), sample('wall', 99, { created_at: now - 1, title: '🌸'.repeat(40) })];
  const db = inMemory(t, rows);
  const first = await readReceipts(db, member);
  assert.equal(first.items.length, 10);
  assert.equal(first.items.at(-1).title, 'clip-1');
  db.sql.exec("DELETE FROM clips WHERE id=1; UPDATE wall_notes SET status='rejected' WHERE id=99;" +
    "INSERT INTO clips VALUES (5,37,'liaoliao',1720000000001,'pending','刚提交')");
  const rest = await readReceipts(db, member, first.next);
  assert.deepEqual(rest, { memberId: member, next: null, items: [
    { id: 99, type: 'wall', kind: '', title: '🌸'.repeat(31) + '…', created_at: now - 1, status: 'rejected' },
  ] });
  assert.equal((await readReceipts(db, member)).items[0].title, '刚提交');
});

test('主站只按当前会话读取，禁止改写、未登录查询和跨账号续页，响应不缓存', memory, async t => {
  t.mock.method(globalThis, 'fetch', async () => { throw Error('offline'); });
  t.mock.method(fs, 'mkdirSync', () => {});
  t.mock.method(fs, 'readdirSync', () => []);
  t.mock.method(fs, 'writeFileSync', () => assert.fail('仅使用内存数据'));
  const db = inMemory(t, sharedTime());
  const sessions = new Map([['test-member-one-session', member], ['test-member-two-session', member + 1]]);
  const [one, two] = sessions.keys();
  const service = await createCosmosService({
    dataDir: 'in-memory-ll-receipts', log() {}, getClientIp: () => '127.0.0.1', checkRateLimit: () => true,
    db: {
      async qRun() {},
      async qAll(query, ...args) { return query.includes('AS receipts') ? db.qAll(query, ...args) : []; },
      async qGet(query, token) {
        if (query.includes('FROM member_sessions') && sessions.has(token)) {
          return { id: String(sessions.get(token)), token, username: 'test', expires_at: Date.now() + 60000 };
        }
        if (query.includes('COUNT(')) return { c: 1 };
      },
    },
  });
  t.after(() => service.close());
  async function call(token, code, before = '', method = 'GET') {
    const url = new URL('http://localhost/api/member/liaoliao/receipts?memberId=' + member);
    if (before) url.searchParams.set('before', before);
    const req = Readable.from([]);
    req.method = method;
    req.headers = { host: url.host, origin: url.origin };
    if (token) req.headers.cookie = 'nn_member_sid=' + token;
    const headers = {};
    let body;
    const handled = await service.handleRequest(req, {
      setHeader(name, value) { headers[name.toLowerCase()] = value; },
    }, url, url.pathname, (_, status, data) => {
      assert.equal(status, code);
      body = data;
    });
    assert.equal(handled, true);
    assert.equal(headers['cache-control'], 'private, no-store');
    assert.ok(body);
    return body;
  }
  await call(null, 401);
  await call(one, 405, '', 'POST');
  const first = await call(one, 200);
  assert.deepEqual(first, pageReceipts(member, sharedTime()));
  assert.deepEqual(await call(one, 200, first.next), pageReceipts(member, sharedTime(), first.next));
  await call(two, 400, first.next);
  assert.deepEqual(await call(two, 200), { memberId: member + 1, items: [], next: null });
  sessions.delete(one);
  await call(one, 401);
});
