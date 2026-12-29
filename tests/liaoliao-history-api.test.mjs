import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Readable } from 'node:stream';
import { createCosmosService } from '../cosmos.mjs';
import { GALLERY_LOOKUP_PATH, readGalleryLookup, readHistory } from '../liaoliao-history.mjs';

test('访客查图只接受 1 至 100 个正安全整数，整批校验后单次参数化查询', async () => {
  for (const ids of [null, {}, 3, [], Array(101).fill(1), [1, 0], ['3'], [-1], [1.2], [NaN], [null], [true],
    [Number.MAX_SAFE_INTEGER + 1]]) {
    await assert.rejects(readGalleryLookup(null, ids), {historyStatus:400});
  }
  const keys = Array.from({length:100}, (_, i) => Number.MAX_SAFE_INTEGER - i);
  let reads = 0;
  const result = await readGalleryLookup({qAll(query, ...args) {
    reads++;
    assert.equal(query.match(/\?/g).length, 100);
    assert.doesNotMatch(query, /\*|ip_hash|source_url|member_id|member_verified|tags|downloads/i);
    assert.deepEqual(args, keys);
    return [];
  }}, keys);
  assert.equal(reads,1);
  assert.deepEqual(result,{gallery:[]});
});

test('只接受公开栏目和正整数游标', async () => {
  for (const section of ['clips', 'unknown', 'constructor', ['gallery'], null]) {
    await assert.rejects(readHistory(null, section, 1), { historyStatus: 400 });
  }
  for (const before of [0, -1, NaN, '3', 1.1, null, Number.MAX_SAFE_INTEGER + 1]) {
    await assert.rejects(readHistory(null, 'notes', before), { historyStatus: 400 });
  }
});

test('从字段白名单生成结果，不向前端传递账户、IP、审核状态等内部数据', async () => {
  const row = { id: 8, nick: '样例', content: '晚安', pinned: 1, likes: 3, member_verified: 1, created_at: 1,
    member_id: 20, huya_uid: 'private', ip_hash: 'private', status: 'approved',
    cosmetics: [{ item_id: 'leaf', category: 'badge', member_id: 20 }] };
  const db = { qAll(query, ...args) {
    assert.doesNotMatch(query, /SELECT\s+(?:\w+\.)?\*/i);
    assert.deepEqual(args, [9, 'liaoliao', 26]);
    return [{ id: 9 }, row];
  }};
  assert.deepEqual(await readHistory(db, 'notes', 9), { next: null, items: [{
    id: 8, nick: '样例', content: '晚安', pinned: 1, likes: 3, member_verified: 1, created_at: 1,
    cosmetics: [{ item_id: 'leaf', category: 'badge' }],
  }] });
  assert.deepEqual(Object.keys((await readHistory(db,'memes',9)).items[0]).sort(),
    ['author_nick','category','created_at','example','id','meaning','member_verified','term']);
  assert.deepEqual(Object.keys((await readHistory(db,'gallery',9)).items[0]).sort(),
    ['aspect','author_nick','created_at','downloads','id','image_url','kind','likes','member_verified','source_url','tags','title']);
});

// 在内存数据库执行实际翻页 SQL。仅适配 PostgreSQL 的 JSON 函数和返回类型。
const DatabaseSync = process.getBuiltinModule?.('node:sqlite')?.DatabaseSync;
const memory = { skip: DatabaseSync ? false : '当前 Node 未提供内置内存 SQLite' };
function fixture(t) {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  const common = "id INTEGER PRIMARY KEY, star_slug TEXT DEFAULT 'liaoliao', status TEXT DEFAULT 'approved', created_at INTEGER, member_id INTEGER, member_verified INTEGER DEFAULT 1";
  sql.exec(`
    CREATE TABLE memes (${common}, term TEXT, meaning TEXT, category TEXT, example TEXT, author_nick TEXT);
    CREATE TABLE gallery_items (${common}, kind TEXT, title TEXT, image_url TEXT, aspect TEXT, tags TEXT,
      author_nick TEXT, source_url TEXT, downloads INTEGER, likes INTEGER);
    CREATE TABLE wall_notes (${common}, pinned INTEGER DEFAULT 0, nick TEXT, content TEXT, likes INTEGER DEFAULT 0);
    CREATE TABLE member_users (id INTEGER PRIMARY KEY, disabled INTEGER DEFAULT 0, profile_public INTEGER DEFAULT 1,
      leaderboard_visibility TEXT DEFAULT 'public', huya_uid TEXT);
    CREATE TABLE member_cosmetics (member_id INTEGER, item_id TEXT, category TEXT, equipped INTEGER DEFAULT 1);
    CREATE TABLE hidden_uids (uid TEXT);
  `);
  const db = { qAll(query, ...args) {
    const adapted = query.replaceAll('json_agg(', 'json_group_array(')
      .replaceAll('json_build_object(', 'json_object(').replaceAll("'[]'::json", "'[]'");
    return sql.prepare(adapted).all(...args).map(row => {
      if (row.cosmetics) row.cosmetics = JSON.parse(row.cosmetics);
      return row;
    });
  }};
  return { sql, db, read: (section, before) => readHistory(db, section, before) };
}

test('正式路由允许未登录访客查公开旧稿，过滤跨站、待审、下架与表情包，无缓存和写入', memory, async t => {
  t.mock.method(globalThis, 'fetch', async () => { throw Error('offline'); });
  t.mock.method(fs, 'mkdirSync', () => {});
  t.mock.method(fs, 'readdirSync', () => []);
  t.mock.method(fs, 'writeFileSync', () => assert.fail('不能写入访客数据'));
  const {sql, db} = fixture(t);
  const add = sql.prepare("INSERT INTO gallery_items(id,kind,title,aspect,image_url,author_nick,created_at,member_id,source_url)" +
    " VALUES (?,?,'作品','square','/assets/test.png','水友',1,99,'private')");
  for (let i=1; i<=128; i++) add.run(i, i===3 ? 'sticker' : i===2 ? 'fanart' : 'wallpaper');
  sql.exec("UPDATE gallery_items SET status='pending' WHERE id=4; UPDATE gallery_items SET status='rejected' WHERE id=5;" +
    "UPDATE gallery_items SET star_slug='other' WHERE id=6");
  let allowed = true, writes = 0;
  const service = await createCosmosService({
    dataDir:'ll-memory-lookup', log(){}, getClientIp:()=>'127.0.0.1',
    checkRateLimit: (ip, key) => key !== 'liaoliao_gallery_lookup' || allowed,
    db: {
      async qRun() { writes++; },
      async qGet(query) { if(query.includes('COUNT(')) return {c:1}; },
      async qAll(query, ...args) { return query.includes('FROM gallery_items') ? db.qAll(query,...args) : []; },
    },
  });
  t.after(() => service.close());
  writes = 0; // 忽略启动时的星球资料初始化
  const port = 12345, origin = 'http://127.0.0.1:' + port;
  assert.equal(GALLERY_LOOKUP_PATH, '/api/cosmos/star/liaoliao/gallery/lookup');
  const url = new URL(GALLERY_LOOKUP_PATH, origin);
  async function call(ids, expected=200, method='POST', from=origin) {
    const buf = Buffer.from(JSON.stringify({ids}));
    const req = Object.assign(Readable.from([buf]), {method, url:url.pathname, socket:{remoteAddress:'127.0.0.1'},
      headers:{origin:from, host:url.host, 'content-type':'application/json', 'content-length':String(buf.length)}});
    const headers = {};
    let status, data;
    await service.handleRequest(req, {setHeader(key,value){headers[key]=value;}}, url, url.pathname,
      (_, code, body, extra) => { status=code; data=body; Object.assign(headers,extra); });
    assert.equal(status,expected);
    assert.equal(headers['Cache-Control'],'no-store');
    assert.equal(headers['Set-Cookie'],undefined);
    return data;
  }
  {
    const result = await call([2,1,3,2,4,5,6,999]);
    assert.deepEqual(result.gallery.map(x=>x.id), [2,1]);
    for (const x of result.gallery) assert.deepEqual(Object.keys(x).sort(),
      ['aspect','author_nick','created_at','id','image_url','kind','title']);
    await call([],400);
    await call([1,'2'],400);
    await call([1],405,'GET');
    await call([1],403,'POST','http://other.invalid');
    await call(['x'.repeat(4096)],413);
  }
  sql.exec("UPDATE gallery_items SET status='rejected' WHERE id=2");
  assert.deepEqual(await call([2]), {gallery:[]});
  allowed = false;
  await call([1],429);
  assert.equal(writes, 0);
});

async function checkPages(read, section, records, initial) {
  const rest = records.slice(initial).map(r => r.id);
  let before = records[initial - 1].id;
  const seen = [];
  for (let i = 0; i < rest.length; i += 24) {
    const page = await read(section, before);
    assert.deepEqual(page.items.map(r => r.id), rest.slice(i, i + 24));
    assert.equal(page.next, i + 24 < rest.length ? rest[i + 23] : null);
    before = page.next;
    seen.push(...page.items);
  }
  assert.deepEqual(seen.map(r => r.id), rest);
  return seen;
}

test('图片按发布时间和 ID 衔接首批 120 张，三类作品都能取回，末页恰满 24 张时结束', memory, async t => {
  const { sql, read } = fixture(t);
  const insert = sql.prepare('INSERT INTO gallery_items (id,kind,created_at) VALUES (?,?,?)');
  const records = Array.from({ length: 173 }, (_, i) => {
    const id = i + 1, at = (id * 37) % 13;
    insert.run(id, ['wallpaper','fanart','sticker'][id % 3], at);
    return { id, at };
  }).sort((a,b) => b.at - a.at || b.id - a.id);
  insert.run(200, 'unknown', 1);
  const items = await checkPages(read, 'gallery', records, 120);
  assert.deepEqual(new Set(items.map(r=>r.kind)), new Set(['fanart','sticker','wallpaper']));
  const exact = await read('gallery', records.at(-25).id);
  assert.equal(exact.items.length, 24);
  assert.equal(exact.next, null);
  assert.deepEqual(await read('gallery', records.at(-1).id), {items:[],next:null});
  await assert.rejects(read('gallery', 200), {historyStatus:409});
});

test('留言跨过首屏及页内置顶边界不跳条、不重复，置顶数量可超过首批 100 条', memory, async t => {
  const { sql, read } = fixture(t);
  const insert = sql.prepare('INSERT INTO wall_notes (id,pinned,created_at) VALUES (?,?,?)');
  for (const pins of [0, 4, 100, 106, 126]) {
    sql.exec('DELETE FROM wall_notes');
    const records = Array.from({ length: 170 }, (_, i) => {
      const id = i + 1, pin = Number(i < pins), at = id % 11;
      insert.run(id, pin, at);
      return { id, pin, at };
    }).sort((a,b) => b.pin - a.pin || b.at - a.at || b.id - a.id);
    await checkPages(read, 'notes', records, 100);
  }
});

test('新梗按 ID 衔接。待审、退回和其他星球均不可见，锚点失效要求刷新', memory, async t => {
  const { sql, read } = fixture(t);
  const insert = sql.prepare('INSERT INTO memes (id,created_at) VALUES (?,?)');
  for (let id = 1; id <= 167; id++) insert.run(id, 200 - id);
  sql.exec("UPDATE memes SET status='pending' WHERE id=14; UPDATE memes SET status='rejected' WHERE id=13; UPDATE memes SET star_slug='other' WHERE id=12");
  const records = Array.from({length:167},(_,i)=>({id:167-i})).filter(r=>![12,13,14].includes(r.id));
  await checkPages(read, 'memes', records, 100);
  for (const id of [12,13,14,168]) await assert.rejects(read('memes',id), {historyStatus:409});
  sql.exec("UPDATE memes SET status='rejected' WHERE id=68");
  await assert.rejects(read('memes',68), {historyStatus:409});
});

test('历史留言与首屏执行相同的装扮公开条件', memory, async t => {
  const { sql, read } = fixture(t);
  for (let id=1; id<=8; id++) {
    sql.prepare('INSERT INTO member_users(id,huya_uid) VALUES (?,?)').run(id,'user-'+id);
    sql.prepare('INSERT INTO member_cosmetics(member_id,item_id,category) VALUES (?,?,?)').run(id,'leaf','badge');
    sql.prepare('INSERT INTO wall_notes (id,member_id,created_at) VALUES (?,?,?)').run(id,id,id);
  }
  sql.exec(`
    UPDATE member_users SET disabled=1 WHERE id=2;
    UPDATE member_users SET profile_public=0 WHERE id=3;
    UPDATE member_users SET leaderboard_visibility='masked' WHERE id=4;
    INSERT INTO hidden_uids VALUES ('user-5');
    UPDATE wall_notes SET member_verified=0 WHERE id=6;
    UPDATE member_cosmetics SET equipped=0 WHERE member_id=7;
  `);
  const {items} = await read('notes',8);
  assert.equal(items.length,7);
  assert.deepEqual(items.at(-1).cosmetics,[{item_id:'leaf',category:'badge'}]);
  for(const note of items.slice(0,-1))assert.deepEqual(note.cosmetics,[]);
});

test('分站首屏游标可直接送入历史路由，未超出首屏的栏目不发游标', memory, async t => {
  t.mock.method(globalThis, 'fetch', async () => { throw Error('offline'); });
  t.mock.method(fs, 'mkdirSync', () => {});
  t.mock.method(fs, 'readdirSync', () => []);
  t.mock.method(fs, 'writeFileSync', () => assert.fail('仅使用内存数据'));
  const { sql, db } = fixture(t);
  const pic = sql.prepare("INSERT INTO gallery_items(id,created_at,kind,image_url) VALUES (?,10,?,'/uploads/test.jpg')");
  const note = sql.prepare('INSERT INTO wall_notes(id,created_at,pinned) VALUES (?,10,?)');
  const meme = sql.prepare('INSERT INTO memes(id,created_at) VALUES (?,10)');
  for(let id=1;id<=121;id++) {
    pic.run(id,id%2?'wallpaper':'sticker');
    if(id<=101)note.run(id,id===1?0:1);
    if(id<=100)meme.run(id);
  }
  const service = await createCosmosService({
    dataDir:'ll-memory-history',log(){},checkRateLimit:()=>true,getClientIp:()=>'127.0.0.1',
    async getLiveOverviewToday(){return {rooms:[],totals:{},generated_at:Date.now(),validUntil:Date.now()+60000};},
    db:{
      async qGet(query,slug,...params){
        if(query.includes('FROM star_profiles'))return {slug,room_id:'31460383'};
        if(/FROM (memes|gallery_items|wall_notes) h\b/.test(query))return db.qAll(query,slug,...params)[0];
        if(query.includes('COUNT('))return {c:1};
      },
      async qRun(){},
      async qAll(query,...args){
        return /FROM (memes|gallery_items|wall_notes)\b/.test(query)?db.qAll(query,...args):[];
      },
    },
  });
  t.after(()=>service.close());
  async function get(suffix='',expected=200) {
    const url=new URL('/api/cosmos/star/liaoliao'+suffix,'http://localhost');
    const req=Object.assign(Readable.from([]),{method:'GET',headers:{host:url.host}});
    let result;
    await service.handleRequest(req,{setHeader(){}},url,url.pathname,(_,code,body,headers)=>{
      assert.equal(code,expected);
      if(suffix&&expected===200)assert.equal(headers['Cache-Control'],'no-store');
      result=typeof body==='string'?JSON.parse(body):body;
    });
    assert.ok(result);
    return result;
  }
  const first=await get();
  assert.deepEqual(first.history,{notes:2,gallery:2,memes:null});
  assert.equal(first.notes.length,100);
  assert.equal(first.wallpapers.length+first.stickers.length,120);
  const older=await get('/history?section=gallery&before='+first.history.gallery);
  assert.equal(older.items[0].id,1);
  assert.equal(older.items[0].thumb_url,'/uploads/test.jpg');
  assert.equal(older.next,null);
  const notes=await get('/history?section=notes&before='+first.history.notes);
  assert.equal(notes.items[0].pinned,0);
  assert.deepEqual(await get('/history?section=notes&ids=1,2,2,999'),{ids:[1,2]});
  for (const bad of ['','0','1,-1','1&before=2','1&ids=1','9007199254740992',Array(101).fill(1).join(',')]) {
    await get('/history?section=notes&ids='+bad,400);
  }
  await get('/history?section=constructor&ids=1',400);
  sql.exec("UPDATE wall_notes SET status='rejected' WHERE id=1; UPDATE wall_notes SET star_slug='other' WHERE id=2");
  assert.deepEqual(await get('/history?section=notes&ids=1,2,3'),{ids:[3]});
  sql.exec("UPDATE wall_notes SET status='approved', star_slug='liaoliao' WHERE id IN (1,2)");
  await get('/history?section=notes',400);
  await get('/history?section=notes&before=999',409);
  // 本人直达只补单条，不改随后公开列表。首屏缓存中尚有条目也必须复核它的实际状态。
  const art=await get('?work=gallery&id=1');
  assert.equal(art.wallpapers.at(-1).id,1);
  assert.equal(art.wallpapers.at(-1).thumb_url,'/uploads/test.jpg');
  assert.equal((await get()).wallpapers.length,first.wallpapers.length);
  assert.equal((await get('?work=wall&id=1')).notes.at(-1).id,1);
  assert.equal((await get('?work=meme&id=1')).memes.length,100);
  assert.deepEqual((await get('?work=wall&id=1')).notes.at(-1).cosmetics,[]);
  sql.exec("UPDATE gallery_items SET status='rejected' WHERE id=120; UPDATE memes SET status='pending' WHERE id=2; UPDATE wall_notes SET star_slug='other' WHERE id=3");
  for(const [type,id] of [['gallery',120],['meme',2],['wall',3]])await get('?work='+type+'&id='+id,404);
  await get('?work=other&id=1',400);
  await get('?work=meme&id=-1',400);
});
