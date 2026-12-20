(()=>{
 const doc=document.documentElement,media=matchMedia('(prefers-reduced-motion:reduce)');
 const enabled=()=>!document.hidden&&(doc.hasAttribute('data-preview-motion')||!media.matches);
 const nav=document.querySelector('header nav'), links=[...nav.querySelectorAll('[data-route]')];
 let turns=[];
 const wash=document.createElement('div');
 wash.className='cross92';wash.setAttribute('aria-hidden','true');document.body.append(wash);
 const stopTurn=()=>{turns.forEach(a=>a.cancel());turns=[]};
 window.turn92=(from,to,draw)=>{
  stopTurn();
  const rank=k=>links.findIndex(a=>a.dataset.route===k);
  const dir=rank(to)>rank(from)?1:-1;
  draw();window.scrollTo({left:0,top:0,behavior:'instant'});
  if(!enabled()||from===to||document.querySelector('dialog[open]'))return;
  const main=document.querySelector('main');
  const title=main.querySelector('#home:not([hidden]) .sig85,#bbView .m-h2,#bbView h2');
  const timing={duration:320,easing:'cubic-bezier(.17,.72,.28,1)'};
  turns.push(main.animate([{opacity:.76},{opacity:1}],timing));
  if(title)turns.push(title.animate([{translate:(dir*13)+'px 3px'},{translate:'0 0'}],timing));
  turns.push(wash.animate([{opacity:.09,transform:'translateX('+(-dir*24)+'%)'},{opacity:.15,offset:.34},{opacity:0,transform:'translateX('+(dir*28)+'%)'}],{duration:425,easing:'ease-out'}));
 };
 document.addEventListener('pointerdown',stopTurn,true);
 const dust=document.createElement('div');dust.id='dust92';dust.setAttribute('aria-hidden','true');document.body.append(dust);
 let previous=null,frame=0,cursor=null,carry=0,index=0;
 const clear=()=>{previous=null;carry=0;cancelAnimationFrame(frame);frame=0;dust.replaceChildren()};
 function spark(x,y,dx,dy,burst=false){
  if(dust.childElementCount>=16)return;
  const i=document.createElement('i'),star=(++index%4===0||burst);
  if(star)i.className='star92';
  const size=star?6+Math.random()*4:2+Math.random()*1.6;
  i.style.cssText='left:'+x+'px;top:'+y+'px;width:'+size+'px;height:'+size+'px';
  dust.append(i);
  const life=burst?460:410+Math.random()*210;
  const anim=i.animate([{opacity:0,transform:'scale(.28)'},{opacity:star ? .8 : .5,transform:'scale(1)',offset:.15},{opacity:0,transform:'translate('+dx+'px,'+dy+'px) rotate(50deg) scale(.1)'}],{duration:life,easing:'ease-out'});
  anim.onfinish=()=>i.remove();
 }
 function trace(){
  frame=0;
  const {x,y,time}=cursor,old=previous;previous=cursor;
  if(!old||time-old.time>360){carry=0;return;}
  const dx=x-old.x,dy=y-old.y,len=Math.hypot(dx,dy);
  if(len<1||len>240){carry=0;return;}
  const step=Math.max(27,len/2);
  for(let j=step-carry;j<=len;j+=step){
   const offset=(Math.random()-.5)*4;
   spark(old.x+dx*j/len+offset,old.y+dy*j/len-offset,offset*1.5-dx*.045,-5-Math.random()*6-dy*.045);
  }
  carry=(carry+len)%step;
 }
 const skip='#radio94,header,#companion,.photo87,.letters90,article p,summary,input,textarea,select,dialog,video,.stage88,.portrait89,.m-shot,.w-note,.rail88,.pet-actor,.pet-menu,header nav,.m-today';
 document.addEventListener('pointermove',e=>{
  if(e.pointerType!=='mouse'||!enabled()||e.buttons||innerWidth<=860||e.target.closest(skip)||(!document.body.classList.contains('inside')&&e.clientX>innerWidth*.48&&scrollY<innerHeight*.8)){
   previous=null;carry=0;cancelAnimationFrame(frame);frame=0;return;
  }
  cursor={x:e.clientX,y:e.clientY,time:e.timeStamp};
  if(!frame)frame=requestAnimationFrame(trace);
 },{passive:true});
 for(const type of ['visibilitychange','pointerleave'])document.addEventListener(type,clear);
 for(const type of ['scroll','hashchange','blur'])addEventListener(type,clear,{passive:true});
 media.addEventListener('change',clear);
 document.addEventListener('click',e=>{
  if(!enabled())return;
  const action=e.target.closest('header nav a,.subjects87 button,.filter84 button,.tools90 button,.note87 summary,.primary,.reel button');
  if(action&&e.detail&&innerWidth>860){
   const rect=action.getBoundingClientRect();
   const x=Math.min(e.clientX,rect.right-4),y=Math.min(rect.bottom-3,e.clientY+4);
   spark(x,y,-9,7,true);spark(x+2,y,8,6);spark(x,y+2,3,12);
  }
  const like=e.target.closest('.w-like');
  if(like&&like.getAttribute('aria-pressed')==='false'){
   const r=like.getBoundingClientRect();
   for(let n=0;n<5;n++)spark(r.x+16,r.y+19,(n-2)*11,-22-Math.random()*20,true);
  }
  const t=e.target.closest('.take88,.filter84 button,.tools90 button,.replay89,.write90,.play87');
  if(t)t.animate([{scale:'1'},{scale:'.966',offset:.28},{scale:'1'}],{duration:260,easing:'ease-out'});
 },true);
 const arc=nav.querySelector('.arc91 svg path');
 if(arc)arc.setAttribute('pathLength','1');
 new MutationObserver(()=>{
  if(!arc||!enabled())return;
  arc.getAnimations().forEach(a=>a.cancel());
  arc.animate([{strokeDasharray:'1 1',strokeDashoffset:'.44',opacity:.56},{strokeDasharray:'1 1',strokeDashoffset:'0',opacity:1}],{duration:490,easing:'cubic-bezier(.15,.65,.25,1)'});
 }).observe(nav,{attributes:true,subtree:true,attributeFilter:['aria-current']});
})();
