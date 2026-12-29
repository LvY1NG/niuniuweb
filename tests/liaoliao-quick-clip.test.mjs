import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createCosmosService } from '../cosmos.mjs';

const bv = 'BV123456789a';
const video = 'https://www.bilibili.com/video/' + bv;
const submit = '/api/cosmos/submit/clip';
function setup(t, policy) {
  const dir = mkdtempSync(join(tmpdir(), 'll-quick-clip-'));
  const settings = { LIAOLIAO_REVIEW_TYPES:policy, LIAOLIAO_OFFLINE:'1', LIAOLIAO_PREVIEW_DATA_DIR:dir };
  for (const [key,value] of Object.entries(settings)) {
    const previous = process.env[key];
    process.env[key] = value;
    t.after(() => { if (previous == null) delete process.env[key]; else process.env[key] = previous; });
  }
  t.after(() => rmSync(dir, {recursive:true, force:true}));
  t.mock.method(globalThis, 'fetch', async () => { throw Error('offline'); });
  return dir;
}

// 真投稿、审稿和 B 站解析代码。仅替代数据库和外部响应。
async function fixture(t, policy = 'clip', getVideo = () => ({title:'林间散步'})) {
  const dataDir = setup(t, policy);
  const rows = [], calls = [];
  const db = {
    withTx: fn => fn(db),
    async qGet(sql, id, value) {
      if (sql.includes('FROM admin_sessions')) return {id:1,role:'star_admin',username:'editor',
        allowed_stars:'["liaoliao"]',disabled:0,expires_at:Date.now()+60000};
      if (sql.includes('SELECT * FROM clips WHERE id')) return rows.find(r => r.id === id);
      if (sql.includes('SELECT id FROM clips WHERE star_slug')) {
        const key = sql.includes('AND bvid =') ? 'bvid' : 'url';
        return rows.find(r => r.star_slug === id && r[key] === value && r.status !== 'rejected');
      }
      return null;
    },
    async qAll() { return []; },
    async qRun(sql, ...args) {
      if (sql.includes('INSERT INTO clips')) {
        const [star_slug,title,platform,url,cover_url,duration,tags,author_nick,status,bvid,description] = args;
        const id = rows.length+1;
        rows.push({id,star_slug,title,platform,url,cover_url,duration,tags,author_nick,status,bvid,description});
        return {lastInsertRowid:id};
      }
      if (sql.includes("UPDATE clips SET status = 'approved'")) rows.find(r=>r.id===args[0]).status = 'approved';
      return {};
    }
  };
  const service = await createCosmosService({
    db,dataDir,log(){},getClientIp:()=>'127.0.0.1',checkRateLimit:()=>true,
    biliSyncOptions:{cookie:'',async fetchImpl(url) {
      calls.push(url);
      const data = url.endsWith('/spi') ? {b_3:'test'} : await getVideo();
      return Response.json({code:0,data});
    }}
  });
  t.after(()=>service.close());
  async function post(fields, expected=201, path=submit) {
    const url = new URL(path,'http://localhost');
    const req = Readable.from([Buffer.from(JSON.stringify({star_slug:'liaoliao',...fields}))]);
    req.method = 'POST';
    req.headers = {host:'localhost',origin:url.origin,'content-type':'application/json'};
    if (path.startsWith('/api/admin/')) req.headers.cookie='nn_admin_sid=local-test-admin-session-only';
    let result;
    await service.handleRequest(req,{setHeader(){}},url,url.pathname,(_,code,body)=>{
      assert.equal(code,expected,JSON.stringify(body)); result = body;
    });
    assert.ok(result);
    return result;
  }
  return {rows,calls,post};
}

test('只贴 BV 链接自动补题、封面和时长，保留署名，待审后可批准', async t => {
  const {post,rows,calls} = await fixture(t,'clip',()=>({
    title:'<em>早安</em> 了了',pic:'//i0.hdslb.com/demo.jpg',duration:63,owner:{name:'原片作者'}
  }));
  const result = await post({url:video,author_nick:'投稿人'});
  assert.equal(result.status,'pending');
  const row = rows[0];
  assert.equal(row.status,'pending');
  assert.equal(row.author_nick,'投稿人');
  assert.equal(row.title,'早安 了了');
  assert.equal(row.duration,'01:03');
  assert.match(row.cover_url,/^\/api\/bili-cover\?/);
  assert.equal(row.bvid,bv);
  assert.equal(calls.at(-1),'https://api.bilibili.com/x/web-interface/view?bvid='+bv);
  await post({url:video+'?t=30'},409);
  await post({type:'clip',id:result.id,action:'approve'},200,'/api/admin/moderate');
  assert.equal(row.status,'approved');
});

test('自填优先，自选封面不阻止补题，默认审核规则不变',async t=>{
  const {post,rows} = await fixture(t,'',()=>({title:'原题',duration:22,pic:'//i0.hdslb.com/demo.jpg'}));
  const cover_url='/uploads/demo.jpg';
  await post({url:video,title:' 自己取的标题 ',cover_url});
  assert.equal(rows[0].title,'自己取的标题');
  assert.equal(rows[0].duration,'00:22');
  assert.equal(rows[0].cover_url,cover_url);
  await post({url:video.slice(0,-1)+'b',cover_url,duration:'00:13'});
  assert.equal(rows[1].title,'原题');
  assert.equal(rows[1].cover_url,cover_url);
  assert.equal(rows[1].duration,'00:13');
  assert.equal(rows[1].status,'approved');
});

test('非 BV 链接、短链、其他网站内嵌 BV 不取元数据，不改他站必填或原有校验',async t=>{
  const {post,rows,calls} = await fixture(t);
  for(const [url,title] of [
    ['https://v.douyin.com/abc','抖音切片'],['https://b23.tv/abc','B站切片'],
    ['https://www.huya.com/?next='+video,'虎牙切片'],['https://bilibili.com.example.org/video/'+bv,'水友切片']
  ]) {
    await post({url});
    assert.equal(rows.at(-1).title,title);
    assert.equal(rows.at(-1).bvid,'');
  }
  await post({star_slug:'bangbang',url:video},400);
  await post({url:'file:///tmp/demo'},400);
  await post({url:video,title:'代刷'},400);
  await post({url:video,tags:'代刷'},400);
  await post({url:video,senderId:4},409);
  assert.deepEqual(calls,[]);
  assert.equal(rows.length,4);
});

test('元数据异常、违规原标题、长时无响应，均用稳定短标题',async t=>{
  let count=0;
  const {post,rows} = await fixture(t,'clip',()=>{
    if(++count===1) throw Error('offline');
    if(count===2) return {title:'代刷',desc:'加微'};
    return new Promise(()=>{});
  });
  for(const suffix of ['a','b','c']) {
    const url = video.slice(0,-1)+suffix;
    await post({url});
    assert.equal(rows.at(-1).title,'B站切片 · '+bv.slice(0,-1)+suffix);
    assert.equal(rows.at(-1).description,'');
  }
  assert.equal(count,3);
});
