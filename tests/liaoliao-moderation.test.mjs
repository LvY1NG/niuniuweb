import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { submissionStatus } from '../liaoliao-submissions.mjs';
import { createCosmosService } from '../cosmos.mjs';

test('Compose 把预审选项传给 API 服务，留空时与直接启动保持一致', () => {
  const compose = readFileSync(new URL('../deploy/docker-compose.yml', import.meta.url), 'utf8');
  const api = compose.split(/^  api:\s*$/m)[1]?.split(/^  \S/m)[0];
  const env = api?.split(/^    environment:\s*$/m)[1]?.split(/^    \S/m)[0];
  assert.ok(env, '缺少 api.environment');
  assert.match(env, /^ +LIAOLIAO_REVIEW_TYPES:\s*"?\$\{LIAOLIAO_REVIEW_TYPES:-\}"?\s*$/m);
});

test('分站按投稿类型选择预审，未启用时保持原规则', () => {
  for (const kind of ['wall','clip','meme','sticker','wallpaper','fanart']) {
    assert.equal(submissionStatus('liaoliao', kind, ''), 'approved');
    assert.equal(submissionStatus('liaoliao', kind, 'all'), 'pending');
    assert.equal(submissionStatus('bangbang', kind, 'all'), 'approved');
    const review = ['meme','sticker','wallpaper','fanart'].includes(kind);
    assert.equal(submissionStatus('liaoliao', kind, ' MEME， gallery '), review ? 'pending' : 'approved');
    assert.equal(submissionStatus('liaoliao', kind, 'fanart'), kind === 'fanart' ? 'pending' : 'approved');
  }
});

// 走实际接口和绑定参数。仅用内存记录替代持久化，不需要主站账号或外部接口。
async function setup(t, policy) {
  const before = process.env.LIAOLIAO_REVIEW_TYPES;
  process.env.LIAOLIAO_REVIEW_TYPES = policy;
  const dataDir = mkdtempSync(join(tmpdir(), 'll-review-'));
  t.after(() => {
    if (before == null) delete process.env.LIAOLIAO_REVIEW_TYPES;
    else process.env.LIAOLIAO_REVIEW_TYPES = before;
    rmSync(dataDir, { recursive:true, force:true });
  });
  t.mock.method(globalThis, 'fetch', async () => { throw Error('offline'); });
  const rows = [];
  const db = {
    withTx: fn => fn(db),
    async qGet(sql, id, clipId) {
      if(sql.includes("FROM clips WHERE star_slug = ? AND status = 'approved' AND id = ?"))
        return rows.find(r=>r.table==='clips' && r.star_slug===id && r.status==='approved' && r.id===clipId);
      if (sql.includes('FROM admin_sessions')) return { id:1, role:'star_admin', username:'editor',
        allowed_stars:'["liaoliao"]', disabled:0, expires_at:Date.now()+30000 };
      if (sql.includes('FROM star_profiles')) return {slug:'liaoliao',room_id:'31460383'};
      if (sql.includes('COUNT(')) return {c:1};
      if (/SELECT \* FROM (memes|clips|gallery_items|wall_notes) WHERE id/.test(sql)) return rows.find(r=>r.id===id);
      return null;
    },
    async qRun(sql,...values) {
      const insert = sql.match(/INSERT INTO (wall_notes|memes|clips|gallery_items) \(([^)]+)\)\s+VALUES \(([^)]+)\)/);
      if (insert) {
        const [,table,columns,args] = insert;
        const row = {id:rows.length+1,table};
        const params = args.split(',').map(x=>x.trim());
        assert.equal(params.length,columns.split(',').length);
        assert.equal(params.filter(x=>x==='?').length,values.length);
        columns.split(',').forEach((column,i)=>{
          const arg = params[i];
          row[column.trim()] = arg==='?' ? values.shift() : arg.replaceAll("'",'');
        });
        rows.push(row);
        return {lastInsertRowid:row.id};
      }
      const update=sql.match(/UPDATE (?:memes|clips|gallery_items|wall_notes) SET (status|featured) = '?(\w+)'? WHERE id = \?/);
      if(update) rows.find(r=>r.id===values[0])[update[1]]=update[2];
      return {};
    },
    async qAll(sql, slug,...rest) {
      if(sql.includes("status = 'pending'")){
        const counts=sql.includes('UNION ALL');
        const args=[slug,...rest];
        const queries=sql.split(' UNION ALL ');
        assert.equal(args.length,counts ? queries.length : 2);
        if(!counts)assert.equal(args[0],args[1]);
        return queries.flatMap((query,i)=>{
          assert.match(query,/star_slug IN \(\?\)/);
          const table=query.match(/FROM (\w+) WHERE/)[1];
          const visible=rows.filter(r=>r.table===table && r.status==='pending' && r.star_slug===args[i]);
          if(counts)return [{c:String(visible.length)}];
          assert.match(query,/\(SELECT COUNT\(\*\) FROM \w+ WHERE .*\) AS pending_count/);
          assert.match(query,/ORDER BY created_at DESC, id DESC LIMIT 100$/);
          return visible.slice(0,100).map(r=>({...r,pending_count:String(visible.length)}));
        });
      }
      const table=sql.match(/FROM (memes|clips|gallery_items|wall_notes) WHERE star_slug = \?/);
      if(!table)return [];
      assert.match(sql,/status = 'approved'/);
      const list = rows.filter(row=>row.table===table[1] && row.star_slug===slug && row.status==='approved');
      return sql.includes('LIMIT 200') ? list.slice(0,200) : list;
    }
  };
  const service=await createCosmosService({
    db,dataDir,log(){},checkRateLimit:()=>true,getClientIp:()=>'127.0.0.1',
    async getLiveOverviewToday(){return {rooms:[],totals:{},generated_at:Date.now(),validUntil:Date.now()+60000};}
  });
  t.after(()=>service.close());
  async function call(path, body, expected=201) {
    const url = new URL(path,'http://localhost');
    const req=Readable.from(body?[Buffer.from(JSON.stringify(body))]:[]);
    req.method=body?'POST':'GET';
    req.headers={host:'localhost', origin:'http://localhost','content-type':'application/json'};
    if (path.startsWith('/api/admin/')) req.headers.cookie='nn_admin_sid=local-test-admin-session-only';
    let result;
    await service.handleRequest(req,{setHeader(){}},url,url.pathname,(_,code,data)=>{
      assert.equal(code,expected,JSON.stringify(data));
      result=typeof data==='string'?JSON.parse(data):data;
    });
    assert.ok(result);
    return result;
  }
  return {rows,call};
}

test('实际提交按服务端策略入库，已审稿公开，待审不进列表，管理员可以通过或下架',async t=>{
  const {rows,call}=await setup(t,'meme,gallery');
  for (const [type,fields,expected] of [
    ['wall',{nick:'水友',content:'今天也开心呀'},'approved'],
    ['clip',{title:'林间散步',url:'https://www.huya.com/31460383'},'approved'],
    ['meme',{term:'例子',meaning:'一段小故事'},'pending'],
    ['gallery',{kind:'fanart',title:'窗外的雨',image_url:'/assets/demo.webp'},'pending']
  ]) {
    const result=await call('/api/cosmos/submit/'+type,{star_slug:'liaoliao',status:'approved',featured:1,...fields});
    const row=rows.at(-1);
    assert.equal(result.status,expected);
    assert.equal(row.status,result.status);
    assert.equal(row.id,result.id);
    if(type==='clip') assert.equal(Number(row.featured),0);
    if(expected==='pending') assert.match(result.message,/审核/);
  }
  const get=()=>call('/api/cosmos/star/liaoliao',null,200);
  const first=await get();
  assert.equal(first.notes.length,1);
  assert.equal(first.clips.length,1);
  assert.equal(first.memes.length+first.fanart.length,0);
  const moderate=(type,id,action)=>call('/api/admin/moderate',{type,id,action},200);
  await moderate('meme',rows[2].id,'approve');
  await moderate('gallery',rows[3].id,'reject');
  await moderate('clip',rows[1].id,'feature');
  const next=await get();
  assert.equal(next.memes[0].term,'例子');
  assert.equal(next.fanart.length,0);
  assert.equal(Number(next.clips[0].featured),1);
  await moderate('meme',rows[2].id,'takedown');
  await moderate('clip',rows[1].id,'unfeature');
  const end=await get();
  assert.equal(end.memes.length,0);
  assert.equal(Number(end.clips[0].featured),0);
});

test('全审选项只作用于了了水友提交，管理台普通选项 "0" 不误精选',async t=>{
  const {call,rows}=await setup(t,'all');
  const clip={title:'出门了',url:'https://www.huya.com/31460383'};
  for(const star_slug of ['liaoliao','bangbang']){
    const result=await call('/api/cosmos/submit/clip',{...clip,star_slug});
    assert.equal(result.status,star_slug==='liaoliao'?'pending':'approved');
  }
  for(const featured of ['0','1',false,true]){
    await call('/api/admin/star/liaoliao/clips',{...clip,featured});
    assert.equal(rows.at(-1).status,'approved');
    assert.equal(rows.at(-1).featured,Number(featured));
  }
});

test('统一审核下六类水友稿只在通过后进入自己的公开分组，撤下、恢复无需重新加工', async t=>{
  const {call}=await setup(t,'all');
  const incoming=[
    ['wall','notes',{nick:'晚风',content:'今天也要开心呀'}],
    ['meme','memes',{term:'小故事',meaning:'直播间里发生的一件趣事'}],
    ['clip','clips',{url:'https://v.douyin.com/example/',tags:'日常'}],
    ...[['wallpaper','wallpapers'],['fanart','fanart'],['sticker','stickers']].map(([kind,group])=>
      ['gallery',group,{kind,title:'窗外的雨',aspect:'mobile',image_url:'/assets/'+kind+'.webp'}])
  ];
  const tasks=[];
  for(const [type,group,fields] of incoming){
    const result=await call('/api/cosmos/submit/'+type,{star_slug:'liaoliao',...fields,status:'approved'});
    assert.equal(result.status,'pending');
    tasks.push({type,group,id:result.id});
  }
  const check=async visible=>{
    const d=await call('/api/cosmos/star/liaoliao',null,200);
    for(const {group,id} of tasks)assert.deepEqual(d[group].map(x=>x.id),visible.has(id)?[id]:[],group);
  };
  const visible=new Set();
  await check(visible);
  for(const action of ['approve','takedown','approve']){
    for(const {type,id} of tasks){
      await call('/api/admin/moderate',{type,id,action},200);
      if(action==='approve')visible.add(id);else visible.delete(id);
      await check(visible);
    }
  }
});

test('直达旧片只补一条已公开同站记录，普通列表缓存不扩容', async t=>{
  const {call,rows}=await setup(t,'');
  const path='/api/cosmos/star/liaoliao';
  for(let id=1;id<=201;id++) rows.push({id,table:'clips',star_slug:'liaoliao',status:'approved',title:'同题',cover_url:''});
  rows.push({...rows[0],id:202,status:'pending'},{...rows[0],id:203,star_slug:'bangbang'},{...rows[0],id:204,status:'rejected'});
  const get=async id=>(await call(path+(id?'?clip_id='+id:''),null,200)).clips;
  const extra=await get(201);
  assert.equal(extra.length,201);
  assert.equal(extra.at(-1).id,201);
  for(const id of [0,22,202,203,204,'-1','4.5']) assert.equal((await get(id)).length,200);
});

test('投稿表单读取期间会员已切换或会话失效，不得沿用原表单写入其他账号',async t=>{
  const {call,rows}=await setup(t,'meme,gallery');
  for(const type of ['meme','gallery','clip','wall']){
    await call('/api/cosmos/submit/'+type,{star_slug:'liaoliao',senderId:81},409);
  }
  assert.equal(rows.length,0);
  await call('/api/cosmos/submit/meme',{star_slug:'liaoliao',senderId:0,term:'小窗',meaning:'灯光下的一扇小窗'},201);
  assert.equal(rows.length,1);
  assert.equal(rows[0].member_id,0);
});

test('了了管理台按授权范围计数，工作台只列每类前 100 条，批量审核后只补数字',async t=>{
  const {call,rows}=await setup(t,'meme,gallery');
  const path='/api/admin/pending';
  for (const star_slug of ['bangbang','liaoliao']) {
    for(let i=0;i<107;i++) rows.push({id:rows.length+1,table:'memes',star_slug,status:'pending'});
  }
  rows.push({id:rows.length+1,table:'gallery_items',star_slug:'liaoliao',status:'pending'});
  const overview=await call(path,null,200);
  assert.equal(overview.memes.length,100);
  assert.ok(overview.memes.every(row=>row.star_slug==='liaoliao' && !('pending_count' in row)));
  assert.equal(overview.total,108);
  await call('/api/admin/moderate',{type:'meme',id:overview.memes[0].id,action:'reject'},200);
  assert.deepEqual(await call(path+'?count=1',null,200),{total:107});
});
