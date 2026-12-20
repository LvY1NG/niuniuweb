(()=>{
 const photos=[
 [68,'林荫道'],[1,'白绒围巾',false],[96,'黑框眼镜'],
 [31,'星屑'],[27,'窗边'],[60,'青花','noon-hero'],
 [104,'魔法帽'],[12,'一笑','dusk-2'],[17,'夕照','dusk-hero'],
 [15,'草地','dawn-1'],[97,'暖灯','night-hero'],[64,'花影','noon-3'],
 [95,'回眸','night-1'],[20,'树影','dawn-hero'],[54,'薄衫']
 ].map(([id,title,key])=>{
  const path='/stars/liaoliao/media/folio/'+id;
  return {shot: key||'portrait-'+id,title,image_url:path+'.webp',cover:path+'-s.webp',live:key!==false&&id!==95?path+'.mp4':''};
 });
 const covers=[];
 function warm(){
  if(covers.length)return;
  for(const p of photos.slice(0,3)){
   const image=new Image();image.fetchPriority='low';image.alt=p.title;image.width=720;image.height=960;
   image.src=p.cover;image.decode().catch(()=>{});covers.push(image);
  }
 }
 if(location.hash.startsWith('#/gallery'))warm();
 else if(!navigator.connection?.saveData){
  addEventListener('load',()=>window.requestIdleCallback?requestIdleCallback(warm,{timeout:1400}):setTimeout(warm,300),{once:true});
  document.querySelector('[data-route=gallery]')?.addEventListener('pointerenter',warm,{once:true});
 }
 const icon='<svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor"><circle cx="12" cy="12" r="10" stroke-dasharray="1 2.14"/><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="3.8"/></svg>';
 function album(){
  return '<div class="g-groups album89">'+photos.map((p,i)=>
   (i%3===0?'<section class="g-set leaf89">':'')+
   `<button type="button" class="portrait89" data-shot="${p.shot}" aria-label="${p.title}"><img src="${p.cover}" alt="${p.title}" width="720" height="${i===12?480:960}" ${i<3?'fetchpriority="high"':'loading="lazy"'} decoding="async">${p.live?icon:''}</button>`+
   (i%3===2?'</section>':'')).join('')+'</div>';
 }
 const allow=()=>document.documentElement.hasAttribute('data-preview-motion')||!matchMedia('(prefers-reduced-motion:reduce)').matches;
 let active;
 function stop(){
  if(!active)return;
  const v=active;active=null;v.pause();v.removeAttribute('src');v.load();v.remove();
 }
 function play(p,host){
  stop();if(!p?.live)return;
  const v=active=document.createElement('video');
  v.playsInline=v.muted=true;v.className='motion89';v.src=p.live;
  v.onplaying=()=>v.classList.add('lit');
  v.onended=()=>{v.classList.remove('lit');setTimeout(()=>{if(active===v)stop()},260)};
  host.append(v);v.play().catch(()=>{if(active===v)stop()});
 }
 function mount(view,open){
  const group=view.querySelector('.album89');if(!group||group.dataset.bound)return;
  group.dataset.bound='1';
  const buttons=[...group.querySelectorAll('[data-shot]')];
  buttons.forEach((b,i)=>{
   if(covers[i]?.naturalWidth)b.querySelector("img").replaceWith(covers[i]);
   b.onpointerenter=e=>{if(e.pointerType==='mouse'&&allow()&&!document.querySelector('dialog[open]'))play(photos[i],b)};
   b.onpointerleave=()=>{if(active?.parentNode===b)stop()};
   b.onclick=()=>{stop();open(photos[i],photos.filter((_,j)=>!buttons[j].hidden))};
  });
 }
 function show(item,body){
  stop();
  let replay=body.querySelector('.replay89');
  if(!replay){
   replay=document.createElement('button');replay.className='replay89';replay.type='button';
   replay.setAttribute('aria-label','重播实况');replay.innerHTML=icon;body.append(replay);
  }
  replay.hidden=!item.live;replay.onclick=()=>play(item,body);
  if(item.live&&allow())play(item,body);
 }
 addEventListener('hashchange',stop);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
 window.Folio89={album,mount,show,stop};
})();
