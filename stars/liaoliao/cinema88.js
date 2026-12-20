(()=>{
 const reels=[
  ['BV1PPUjzxEx1','sing',36,12],
  ['BV1CEUiz2E7z','street',0,12],
  ['BV1xhUvzUEYL','dance',912,13]
 ];
 function build(items,topics,esc,safe,clip){
  const picks=[],rest=items.slice();
  for(const [key,name,start,duration] of reels){
   const i=rest.findIndex(c=>c.bvid===key && c.platform==='bilibili');
   if(i<0)continue;
   const [c]=rest.splice(i,1),title=topics[key][1],src='/stars/liaoliao/media/'+name+'-88';
   picks.push(`<button class="take88" data-src="${src}" data-link="https://www.bilibili.com/video/${key}/?t=${start}" aria-pressed="${!picks.length}" aria-label="${esc(title)}"><span class="still88"><img src="${src}.jpg" alt=""><i>0${picks.length+1}</i></span><span><b>${esc(title)}</b><small>${esc(c.author_nick)}<time>00:${duration}</time></small></span></button>`);
  }
  const rows=rest.map(c=>{
   const meta=Object.hasOwn(topics,c.bvid)&&topics[c.bvid];
   if(!meta||/\.(mp4|webm)(\?|$)/i.test(c.url||''))return clip(c,0);
   const [topic,title]=meta;
   return `<article data-topic="${topic}" class="film84 row84"><a class="filmLink" href="${esc(safe(c.url))}" target="_blank" rel="noopener noreferrer"><span class="filmType">${topic}</span><span class="filmText"><b>${esc(title)}</b><span class="byFilm">${esc(c.author_nick||'知了')}</span></span><time>${esc(c.duration||'')} ↗</time></a>${window.clipMarks?.(c.bvid)||''}</article>`;
  });
  const filters=['全部','户外','清唱','日常','初见'].filter(x=>x==='全部'||rest.some(c=>topics[c.bvid]?.[0]===x));
  return `<div class="cinema88">${picks.length?`<div class="theatre88"><div class="stage88"><video muted playsinline preload="none"></video><button class="start88" aria-label="播放片段"><span></span></button></div><div class="rail88"><div class="caption88"><em>✦</em><a target="_blank" rel="noopener noreferrer">原片 ↗</a></div>${picks.join('')}</div></div>`:''}
  ${rows.length?`<div class="filter84">${filters.map((x,i)=>'<button type="button" aria-pressed="'+(!i)+'">'+x+'</button>').join('')}</div><div class="rows84">${rows.join('')}</div>`:''}</div>`;
 }
 let dispose;
 function mount(view){
  const root=view.querySelector('.cinema88');
  if(!root||root.dataset.ready)return;
  dispose?.();root.dataset.ready='1';
  const all=s=>[...root.querySelectorAll(s)];
  for(const b of all('.filter84 button'))b.onclick=()=>{
   all('.filter84 button').forEach(x=>x.setAttribute('aria-pressed',x===b));
   all('.rows84>article').forEach(x=>x.hidden=b.textContent!=='全部'&&x.dataset.topic!==b.textContent);
  };
  const stage=root.querySelector('.stage88');if(!stage)return;
  const film=stage.querySelector('video'),play=stage.querySelector('button'),takes=all('.take88');
  let current,active=false,thumb=null,serial=0;
  const motion=()=>document.documentElement.hasAttribute('data-preview-motion')||!matchMedia('(prefers-reduced-motion:reduce)').matches;
  function sound(on){
   if(active===on)return;
   active=on;document.dispatchEvent(new CustomEvent('voice87',{detail:on}));
   root.classList.toggle('running88',on);
  }
  function stop(){
   ++serial;film.pause();sound(false);film.controls=false;film.muted=true;film.loop=false;
   stage.classList.remove('view88');film.removeAttribute('src');film.load();
  }
  function select(t){
   current=t;takes.forEach(x=>x.setAttribute('aria-pressed',x===t));
   film.poster=t.dataset.src+'.jpg';root.querySelector('.caption88 a').href=t.dataset.link;
  }
  function run(t,quiet){
   clearThumb();
   const id=++serial;
   if(t!==current)select(t);
   film.loop=quiet;film.muted=quiet;film.controls=!quiet;
   if(!quiet){stage.classList.add('view88');sound(true)}
   if(film.getAttribute('src')!==t.dataset.src+'.mp4')film.src=t.dataset.src+'.mp4';
   else film.currentTime=0;
   film.play().catch(()=>{if(id===serial)stop()});
  }
  film.onplay=()=>{if(!film.muted)sound(true)};
  film.onpause=()=>{if(film.paused)sound(false)};
  film.onended=stop;
  function clearThumb(){
   if(!thumb)return;
   thumb.pause();thumb.removeAttribute('src');thumb.load();thumb.remove();thumb=null;
  }
  for(const t of takes){
   t.onclick=()=>run(t,false);
   t.onpointerenter=e=>{
    if(e.pointerType!=='mouse'||!motion()||active||t===current)return;
    clearThumb();const v=document.createElement('video');thumb=v;
    v.muted=v.loop=v.playsInline=true;v.src=t.dataset.src+'.mp4';
    t.firstElementChild.append(v);v.play().catch(()=>{if(v===thumb)clearThumb()});
   };
   t.onpointerleave=clearThumb;
  }
  play.onclick=()=>run(current,false);
  let hover;
  stage.onpointerenter=e=>{
   clearTimeout(hover);
   if(e.pointerType==='mouse'&&motion()&&!film.controls)hover=setTimeout(()=>{
    if(root.isConnected&&stage.matches(':hover')&&!film.controls&&!document.hidden)run(current,true);
   },95)
  };
  stage.onpointerdown=()=>clearTimeout(hover);
  stage.onpointerleave=()=>{clearTimeout(hover);if(!film.controls&&film.hasAttribute('src'))stop()};
  const hide=()=>{if(document.hidden){clearThumb();if(film.controls)film.pause();else stop()}};
  const watch=new MutationObserver(()=>{if(!root.isConnected)dispose()});
  watch.observe(view,{childList:true,subtree:true});
  document.addEventListener('closevoice87',stop);
  document.addEventListener('visibilitychange',hide);
  dispose=()=>{clearTimeout(hover);watch.disconnect();document.removeEventListener('closevoice87',stop);document.removeEventListener('visibilitychange',hide);clearThumb();stop()};
  select(takes[0]);
 }
 window.Cinema88={build,mount};
})();
