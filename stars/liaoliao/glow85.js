(()=>{
const m=document.querySelector('#glow85'),shot=m.querySelector('.shot85'),less=matchMedia('(prefers-reduced-motion:reduce)'),root=document.documentElement
const photos=[['photo-night-1','night','回眸','#ffe1ac'],['photo-noon-1','sea','青花与绿叶','#f6efc6'],['hero-night','sunset','暖灯','#f9d8c9']]
const src=i=>'/stars/liaoliao/assets/'+photos[i][0]+'.webp'
let shown=0,target=0,request=0,down=null,dragged=false
shot.firstElementChild.dataset.id=0
const animate=(el,a,d,delay=0)=>el.animate(a,{duration:d,delay,easing:'cubic-bezier(.22,.74,.22,1)',fill:'backwards'})
async function change(dir){
 const i=target=(target+dir+photos.length)%photos.length,n=++request
 if(i===shown)return
 const img=new Image();img.src=src(i);img.alt=photos[i][2];img.dataset.id=i;img.draggable=false
 try{await img.decode()}catch{if(n===request)target=shown;return}
 if(n!==request)return
 shown=i
 const old=shot.lastElementChild
 shot.replaceChildren(old,img)
 m.dataset.id=i
 root.style.setProperty('--glow-ink',photos[i][3])
 dayCycle.select(photos[i][1]);dayCycle.apply(photos[i][1])
 document.dispatchEvent(new Event('portraitchange'))
 if(less.matches){old.remove();return}
 const start=dir>0?'polygon(0 0,0 0,0 100%,0 100%)':'polygon(100% 0,100% 0,100% 100%,100% 100%)'
 const mid=dir>0?'polygon(0 0,76% 0,45% 100%,0 100%)':'polygon(45% 0,100% 0,100% 100%,14% 100%)'
 const wipe=animate(img,[{clipPath:start,opacity:.25},{clipPath:mid,opacity:.94,offset:.52},{clipPath:'polygon(0 0,100% 0,100% 100%,0 100%)',opacity:1}],920)
 animate(old,[{opacity:1},{opacity:0}],850)
 wipe.onfinish=()=>old.remove()
 animate(m.querySelector('.wash85'),[{transform:'translateX('+(-dir*48)+'%)',opacity:0},{opacity:.19},{transform:'translateX('+dir*70+'%)',opacity:0}],990)
 animate(m.querySelector('.sig85'),[{rotate:'-9deg'},{rotate:(-9+dir*4)+'deg'},{rotate:'-9deg'}],950)
 animate(m.querySelector('.tail'),[{strokeDashoffset:0},{strokeDashoffset:dir,offset:.32},{strokeDashoffset:0}],1180)
 animate(m.querySelector('.seal85'),[{scale:1},{scale:.78,opacity:.4},{scale:1,opacity:1}],540,360)
 animate(m.querySelector('.switch85 b'),[{rotate:'0deg'},{rotate:dir*180+'deg'}],700)
}
m.querySelectorAll('.switch85 button').forEach((b,i)=>b.onclick=()=>change(i?1:-1))
m.onpointerdown=e=>{dragged=false;down=e.target.closest('.switch85,a')?null:[e.clientX,e.clientY]}
m.onpointercancel=()=>{down=null;dragged=true}
m.onpointerup=e=>{if(!down)return;const dx=e.clientX-down[0],dy=e.clientY-down[1];down=null;dragged=Math.hypot(dx,dy)>7;if(Math.abs(dx)>50&&Math.abs(dx)>Math.abs(dy)*1.3)change(dx<0?1:-1)}
shot.onclick=e=>{if(!dragged||!e.detail)BangbangLightbox.open({title:photos[shown][2],image_url:src(shown)})}
document.addEventListener('keydown',e=>{if(!m.offsetWidth||scrollY>m.offsetHeight*.5||document.querySelector('dialog[open]')||e.target.closest('input,textarea,select,[contenteditable]')||e.altKey||e.ctrlKey)return
if(['ArrowRight','ArrowLeft'].includes(e.key)){e.preventDefault();change(e.key==='ArrowRight'?1:-1)}})
const dust=m.querySelector('.dust85')
for(let i=0;i<34;i++){let dot=document.createElement('i');dot.style.cssText='left:'+Math.random()*99+'%;top:'+Math.random()*98+'%;--dur:'+(2+Math.random()*5)+'s;--wait:-'+Math.random()*6+'s';dust.append(dot)}
let x=0,y=0,tx=0,ty=0,frame=0
function move(){x+=(tx-x)*.105;y+=(ty-y)*.105;m.style.setProperty('--x',x);m.style.setProperty('--y',y);frame=Math.abs(tx-x)+Math.abs(ty-y)>.002?requestAnimationFrame(move):0}
m.onpointermove=e=>{if(less.matches||e.pointerType!=='mouse')return;tx=2*e.clientX/innerWidth-1;ty=2*e.clientY/innerHeight-1;if(!frame)frame=requestAnimationFrame(move)}
m.onpointerleave=()=>{tx=ty=0;if(!frame)frame=requestAnimationFrame(move)}
addEventListener('scroll',()=>{if(!less.matches&&m.offsetHeight)m.style.setProperty('--sy',Math.min(1,scrollY/m.offsetHeight))},{passive:true})
if(less.matches)m.querySelector('animateMotion')?.remove()
if(!navigator.connection?.saveData)addEventListener('load',()=>{for(let i=1;i<photos.length;i++){const img=new Image();img.fetchPriority='low';img.src=src(i)}})
})()
