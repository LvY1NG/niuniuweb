const fs=require('node:fs'), path=require('node:path');
global.window={};
require('../../stars/liaoliao/collection98.js');
const {catalog,spreads,reels}=window.collection98;
const ids=new Set(),keys=new Set(),used=new Set(),clips=new Set(),issues=[];
function unique(set,value,what){
 if(set.has(value))issues.push(what+'重复 '+value);
 set.add(value);
}
function asset(name){
 const file=path.join(__dirname,'../../stars/liaoliao/media',name);
 if(!fs.existsSync(file)||!fs.statSync(file).size)issues.push('缺少文件 '+name);
}
// 写真页复用了首页和档案中的原图，按 folio89.js 的实际映射校验。
const folio=fs.readFileSync(path.join(__dirname,'../../stars/liaoliao/folio89.js'),'utf8');
const shared=folio.match(/const originals\s*=\s*\{([^}]+)\}/)?.[1]||'';
const originals=new Map([...shared.matchAll(/(\d+)\s*:\s*['"]([\w-]+)['"]/g)].map(([,id,name])=>[Number(id),name]));
let liveCount=0;
for(const [id,title,key,live=key!==false] of catalog){
 unique(ids,id,'照片编号');unique(keys,key||'portrait-'+id,'收藏标识');
 if(!title?.trim())issues.push('缺少照片标题 '+id);
 asset('folio/'+id+'-s.webp');
 asset((originals.has(id)?'../assets/'+originals.get(id):'folio/'+id)+'.webp');
 if(live){asset('folio/'+id+'.mp4');liveCount++}
}
for(const [title,line,group] of spreads){
 if(!title?.trim()||!line?.trim()||!group.length)issues.push('分组不完整 '+title);
 for(const id of group){
  if(!ids.has(id))issues.push('未登记的照片 '+id);
  unique(used,id,'分组照片');
 }
}
for(const [bv,name,start,duration] of reels){
 unique(clips,bv,'切片来源');
 if(!Number.isInteger(start)||start<0||!Number.isInteger(duration)||duration<=0)issues.push('时间不正确 '+bv);
 asset(name+'-88.jpg');asset(name+'-88.mp4');
}
if(issues.length){console.error(issues.join('\n'));process.exitCode=1}
else console.log('素材文件检查通过',spreads.length,'组',used.size,'张写真',liveCount,'个实况文件',reels.length,'条精选切片');
