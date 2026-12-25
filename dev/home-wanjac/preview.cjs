const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const port=require.main===module?39496:Number(process.env.PORT)||3000,base=__dirname,file=path.join(base,'wall.local.json'),star='/api/cosmos/star/liaoliao',origin='http://127.0.0.1:'+port;
const preview=require.main===module && Promise.all([import('../guide-preview.mjs'),import('../liaoliao-preview.mjs')])
  .then(([{guidePreview,previewMemberHtml},{renderPreview,subscribe}])=>({
    handle:guidePreview(path.resolve(base,'../../data/liaoliao-preview'),port),previewMemberHtml,renderPreview,subscribe
  }));
const state=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{items:[],likes:{}};
const mime={'.mp4':'video/mp4','.mp3':'audio/mpeg','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.html':'text/html; charset=utf-8','.woff2':'font/woff2','.jpg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml','.webp':'image/webp'};
const profile=()=>JSON.parse(fs.readFileSync(path.join(base,'profile.json'),'utf8'));
let live=null,refreshing=false,lastGood=0;
async function refresh(){if(refreshing||Date.now()-lastGood<30000)return;refreshing=true;try{const r=await fetch('https://nncm.top/api/cosmos/star/liaoliao',{redirect:'error',signal:AbortSignal.timeout(5000)});const v=(await r.json()).star;live=String(v?.room_id)==='31460383'&&['ON','OFF'].includes(v.live?.live_status)?v.live:null;if(live)lastGood=Date.now()}catch{if(Date.now()-lastGood>180000)live=null}finally{refreshing=false}}
refresh();
function data(){
 const d=profile();d.star.live=Date.now()-lastGood<180000?live:null;
 for(const {group,item} of state.items)d[group].unshift({...item,created_at:item.created_at<1e11?item.created_at*1000:item.created_at});
 for(const n of d.notes)n.likes=(+n.likes||0)+(state.likes[n.id]||0);
 return d
}
function persist(){fs.writeFileSync(file+'.tmp',JSON.stringify(state));fs.renameSync(file+'.tmp',file)}
async function serveWanjac(q,r){
 const json=(code,obj)=>{r.writeHead(code,{'Content-Type':'application/json; charset=utf-8'});r.end(JSON.stringify(obj))};
 r.setHeader('Cache-Control','no-store');r.setHeader('Referrer-Policy','no-referrer');r.setHeader('X-Robots-Tag','noindex');r.setHeader('X-Content-Type-Options','nosniff');
 try{
 if(!['127.0.0.1:'+port,'localhost:'+port].includes(q.headers.host))return json(403,{});
 const p=new URL(q.url,origin).pathname;
 if(p==='/__liaoliao_events'&&q.method==='GET')return (await preview).subscribe(r);
 if(p.startsWith('/api/member/')||p==='/api/liaoliao/guides'||p.startsWith('/api/liaoliao/guides/')){
   return await (await preview).handle(q,r,p);
 }
 if(q.method==='POST'){
 if(q.headers.origin!=='http://'+q.headers.host)return json(403,{});
 const like=p.match(/^\/api\/cosmos\/wall\/(\d+)\/like$/);
 if(like){let note=data().notes.find(x=>String(x.id)===like[1]);if(!note)return json(404,{});state.likes[note.id]=(state.likes[note.id]||0)+1;persist();return json(200,{ok:true,likes:note.likes+1})}
 if(/^\/api\/cosmos\/gallery\/\d+\/download$/.test(p))return json(200,{ok:true});
 if(!/^\/api\/cosmos\/submit\/(wall|gallery|meme|clip)$/.test(p))return json(404,{});
 let chunks=[],size=0;for await(const buf of q){size+=buf.length;if(size>14000000)return json(413,{error:'图片太大'});chunks.push(buf)}
 const b=JSON.parse(Buffer.concat(chunks).toString()),type=p.split('/').pop(),id=Date.now(),created_at=id;
 if(b.star_slug && b.star_slug!=='liaoliao')return json(403,{});
 const t=k=>String(b[k]||'').trim().slice(0,1500),nick=t('nick')||t('author_nick')||'知了';
 const photo=x=>/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(x)?x:'';
 let item={id,created_at,member_verified:0,author_nick:nick,title:t('title')},group;
 if(type==='wall'&&(!t('nick')||t('nick').length>24||t('content').length<2||t('content').length>120))return json(400,{error:'请检查署名和留言长度'});
 if(type==='wall'&&t('content')){group='notes';Object.assign(item,{nick,content:t('content').slice(0,120),likes:0,pinned:0})}
 if(type==='meme'&&t('term')&&t('meaning')){group='memes';Object.assign(item,{term:t('term'),meaning:t('meaning'),category:t('category'),example:t('example')})}
 if(type==='clip'&&/^https?:\/\//.test(t('url'))){group='clips';Object.assign(item,{url:t('url'),cover_url:photo(b.cover_data),platform:t('url').includes('bilibili')?'bilibili':'other',tags:[]})}
 if(type==='gallery'&&photo(b.image_data)){group=t('kind')==='sticker'?'stickers':t('kind')==='fanart'?'fanart':'wallpapers';Object.assign(item,{image_url:photo(b.image_data),kind:t('kind'),aspect:t('aspect')})}
 if(!group)return json(400,{error:'请检查内容'});state.items.push({group,item});persist();return json(200,{ok:true,message:type==='wall'?'已贴上应援墙':'已收下'})
 }
 if(!['GET','HEAD'].includes(q.method))return json(405,{});
 if(p===star){await Promise.race([refresh(),new Promise(resolve=>setTimeout(resolve,900))]);return json(200,data())}
 const f=['/','/star/liaoliao','/star/liaoliao/'].includes(p)?'/stars/liaoliao/index.html':p;
 if(['/assets/member-ui.js','/assets/star-modules.js','/assets/star-modules.css'].includes(f)){
   r.writeHead(200,{'Content-Type':mime[path.extname(f)]});
   return r.end(fs.readFileSync(path.resolve(base,'../../public'+f)));
 }
 if(f==='/stars/liaoliao/index.html'){
   const html=fs.readFileSync(path.resolve(base,'../../stars/liaoliao/index.html'),'utf8');
   r.writeHead(200,{'Content-Type':mime['.html'],'X-Liaoliao-Preview':'snapshot'});
   const {previewMemberHtml,renderPreview}=await preview;
   return r.end(previewMemberHtml(renderPreview(html)));
 }
 if(!f.startsWith('/stars/liaoliao/'))return json(404,{});
 // 快照专用的切片封面、表情和头像放在 dev 下，正式分站目录跟随主站。
 if(/^\/stars\/liaoliao\/(?:media\/[\w-]+\.jpg|assets\/player-card-480\.webp)$/.test(f)){
   const image=path.join(base,'snapshot',path.basename(f));
   if(fs.existsSync(image)){
     r.writeHead(200,{'Content-Type':mime[path.extname(image)]});
     return r.end(fs.readFileSync(image));
   }
 }
 const site=path.resolve(base,'../../stars/liaoliao');
 let name=path.resolve(site,f.slice('/stars/liaoliao/'.length)),ext=path.extname(name);if(!mime[ext]||!name.startsWith(site+path.sep)||!fs.existsSync(name)||!fs.statSync(name).isFile())return json(404,{});

 const size=fs.statSync(name).size, headers={'Content-Type':mime[ext],'Accept-Ranges':'bytes'};
 const range=/^bytes=(\d*)-(\d*)$/.exec(q.headers.range||'');
 let start=0,end=size-1;
 if(range){
   start=range[1]?Number(range[1]):Math.max(0,size-Number(range[2]));
   if(range[1]&&range[2])end=Math.min(end,Number(range[2]));
   if(start>end){r.writeHead(416,{'Content-Range':'bytes */'+size});return r.end()}
   headers['Content-Range']='bytes '+start+'-'+end+'/'+size;
 }
 r.writeHead(range?206:200,{...headers,'Content-Length':end-start+1});
 if(q.method==='HEAD'||!size)return r.end();
 fs.createReadStream(name,{start,end}).on('error',()=>r.destroy()).pipe(r)
 }catch{if(!r.headersSent)json(400,{error:'请求未完成'});else r.end()}
}
module.exports=serveWanjac;
if(require.main===module)http.createServer(serveWanjac).listen(port,'127.0.0.1',()=>console.log(origin+'/star/liaoliao?motion=full#/home'));
