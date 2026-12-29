import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Readable } from 'node:stream';
import { createCosmosService } from '../cosmos.mjs';
import collection from '../stars/liaoliao/collection98.js';
import withReels from '../liaoliao-detail-reels.cjs';

const [a,b,c] = collection.reels.map(([bv]) => bv);
const clip = (id,bvid='',fields={}) => ({
  id,bvid,platform:'bilibili',url:'https://www.bilibili.com/video/'+bvid,
  star_slug:'liaoliao',status:'approved',...fields
});
const first = [clip(300,a),clip(299,b,{url:'https://www.bilibili.com/video/'+b+'?p=2&t=30'}),
  ...Array.from({length:198},(_,i)=>clip(298-i))];
const all = [...first,clip(100,b,{url:'https://www.bilibili.com/video/'+b+'?t=5&p=1'}),
  clip(99,b),clip(98,b),clip(97,c,{status:'pending'}),clip(96,c,{star_slug:'other'}),
  clip(95,c,{status:'rejected'}),clip(94,c,{platform:'other'}),clip(93)];

test('未满页、正好 200 条、手剪已齐时不查。超出时仅查缺失 BV，排除分 P，原顺序不变',async()=>{
  for(const [items,total] of [[first.slice(0,199),199],[first,200],[[clip(400,b),clip(399,c),...first.slice(0,198)],250]]) {
    assert.equal(await withReels(items,total,()=>assert.fail('不应补查')),items);
  }
  const result=await withReels(first,'205',missing=>{
    assert.deepEqual(missing,[b,c]);
    return all.slice(200);
  });
  assert.deepEqual(result,[...first,clip(99,b)]);
  assert.equal(first.length,200);
});

const path='/api/cosmos/star/liaoliao';
async function checkDetail(get) {
  const firstIds=first.map(row=>row.id);
  for(const [suffix,tail] of [['',[99]],['?clip_id=99',[99]],['?work=clip&id=99',[99]],
    ['?work=clip&id=93',[99,93]],['?clip_id=93',[99,93]],['',[99]]]){
    const page=await get(path+suffix);
    assert.equal(page.clips_total,205);
    assert.deepEqual(page.clips.map(c=>c.id),[...firstIds,...tail]);
  }
}

const DatabaseSync=process.getBuiltinModule?.('node:sqlite')?.DatabaseSync;
test('详情真实查询只补本站已审核的手剪，一次查询后复用缓存，回执不会重复或改变总数',
  {skip:!DatabaseSync},async t=>{
  t.mock.method(globalThis,'fetch',async()=>{ throw Error('offline'); });
  t.mock.method(fs,'mkdirSync',()=>{});
  t.mock.method(fs,'readdirSync',()=>[]);
  t.mock.method(fs,'writeFileSync',()=>assert.fail('仅供内存验证'));
  const sql=new DatabaseSync(':memory:');
  sql.exec(`CREATE TABLE clips(id INTEGER PRIMARY KEY,bvid,platform,url,star_slug,status,title,cover_url,
    duration,tags,featured,author_nick,description,play_count,pub_ts,source,member_verified,created_at)`);
  const insert=sql.prepare('INSERT INTO clips(id,bvid,platform,url,star_slug,status) VALUES(?,?,?,?,?,?)');
  for(const row of all) insert.run(row.id,row.bvid,row.platform,row.url,row.star_slug,row.status);
  const lookups=[];
  const service=await createCosmosService({
    dataDir:'ll-memory-reels',log(){},checkRateLimit:()=>true,getClientIp:()=>'127.0.0.1',
    async getLiveOverviewToday(){return {rooms:[],totals:{},generated_at:Date.now(),validUntil:Date.now()+60000};},
    db:{
      async qGet(query,...args){
        if(query.includes('FROM star_profiles'))return {slug:args[0],room_id:'31460383'};
        if(query.includes('FROM clips'))return sql.prepare(query).get(...args);
        if(query.includes('COUNT('))return {c:1};
      },
      async qRun(){},
      async qAll(query,...args){
        if(!query.includes('FROM clips'))return [];
        if(args.length>1)lookups.push(args);
        return sql.prepare(query).all(...args);
      }
    }
  });
  t.after(async()=>{await service.close();sql.close()});
  await checkDetail(async route=>{
    const url=new URL(route,'http://localhost');
    const req=Object.assign(Readable.from([]),{method:'GET',headers:{host:url.host}});
    let result;
    await service.handleRequest(req,{setHeader(){}},url,url.pathname,(_,code,body)=>{
      assert.equal(code,200);
      result=typeof body==='string'?JSON.parse(body):body;
    });
    return result;
  });
  assert.deepEqual(lookups,[['liaoliao',b,c]]);
});

test('旧片新投按收录时间保留三个名额，站内原片、精选与非公开稿不挤掉普通稿', async () => {
  const newest=(id,bv,extra)=>clip(id,bv,{created_at:9000+id,featured:0,...extra});
  const first200=[newest(401,a),newest(400,b),newest(399,c),newest(398,'one'),...first.slice(4)];
  const arrivals=[newest(405,'hidden',{status:'pending'}),newest(404,'other',{star_slug:'other'}),
    newest(403,'pin',{featured:1}),newest(402,'empty',{created_at:0}),...first200.slice(0,4),
    newest(397,b,{url:'https://www.bilibili.com/video/'+b+'?p=2'}),newest(396,'two'),newest(395,'three')];
  const never=()=>assert.fail('无需补查');
  for(const [list,total] of [[first200,200],[first200.slice(1),199]]) {
    assert.equal(await withReels(list,total,never,never),list);
  }
  const result=await withReels(first200,207,never,limit=>{
    assert.equal(limit,3+new Set(collection.reels.map(([bv])=>bv)).size);
    return arrivals;
  });
  assert.deepEqual(result,[...first200,arrivals.at(-3),arrivals.at(-2)]);
  assert.equal(first200.length,200);
});
