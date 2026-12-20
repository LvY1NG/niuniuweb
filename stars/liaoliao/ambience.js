// Theme scores follow the photo. Vocal tracks only start on request.
(() => {
  const button = document.querySelector('#ambience');
  const root = document.documentElement;
  const scenes = {
    summer: {name:'晨风与鸟鸣', low:420, high:2300, period:6, gain:.085},
    sea: {name:'青叶微风', low:550, high:3350, period:5, gain:.048},
    sunset: {name:'暖灯晚风', low:320, high:1550, period:9, gain:.065},
    christmas: {name:'冬夜松林', low:180, high:1250, period:10, gain:.055},
    night: {name:'窗边细雨', low:480, high:6500, period:4, gain:.075}
  };
  let context, noise, current, enabled = false;
  function label() {
    const title = (enabled ? '关闭' : '开启') + '环境音 · ' + scenes[root.dataset.theme].name;
    if (typeof syncMusic === 'function') {syncMusic();return}
    button.title = title;
    button.setAttribute('aria-label', title);
    button.setAttribute('aria-pressed', enabled);
  }

  // Eight-bar instrumental miniatures. Schedule by audio clock, not frame rate.
  const scores={
    night:{bpm:62,attack:.055,decay:3.9,timbre:[1,.16,.035],chords:[
      [45,52,59,60,64],[41,48,57,60,64],[48,55,59,62,64],[43,50,57,59,62],
      [45,52,55,60,64],[41,48,55,57,60],[38,45,53,57,60],[43,50,53,59,62]],
      melody:[[76,0,72,71],[69,0,67,0],[64,67,71,0],[69,67,0,0],[72,76,79,76],[72,0,69,67],[65,69,72,0],[71,0,67,0]]},
    sea:{bpm:82,attack:.018,decay:2,timbre:[1,.31,.11],chords:[
      [50,57,61,64,66],[47,54,57,62,66],[43,50,57,59,62],[45,52,57,61,64],
      [42,49,57,61,64],[47,54,57,62,66],[43,50,54,59,62],[45,52,55,59,64]],
      melody:[[69,73,76,0],[74,71,0,69],[67,69,71,74],[73,0,69,0],[66,69,73,76],[78,0,74,71],[69,67,0,71],[69,0,64,0]]},
    sunset:{bpm:71,attack:.12,decay:4.2,timbre:[1,.09,.095],chords:[
      [41,48,52,57,60],[40,47,55,59,62],[38,45,53,57,60],[48,55,59,62,64],
      [41,48,52,57,60],[43,50,53,57,62],[45,52,55,60,64],[48,55,58,60,64]],
      melody:[[69,0,72,76],[74,71,67,0],[65,0,69,72],[67,64,0,0],[69,72,76,79],[77,74,0,69],[72,71,69,0],[67,0,64,0]]}
  };
  function score(key,bus){
    const ctx=context, s=scores[key]||scores.sea, beat=60/s.bpm;
    const echo=ctx.createDelay(),wet=ctx.createGain();
    echo.delayTime.value=beat*.75;wet.gain.value=.16;echo.connect(wet).connect(bus);
    let bar=0,at=ctx.currentTime+.08;
    function note(n,t,level,length){
      if(!n)return;
      const env=ctx.createGain(),pan=ctx.createStereoPanner();
      pan.pan.value=n>65?.18:-.15;
      env.connect(pan);pan.connect(bus);pan.connect(echo);
      env.gain.setValueAtTime(0,t);
      env.gain.linearRampToValueAtTime(level,t+s.attack);
      env.gain.exponentialRampToValueAtTime(.00005,t+length);
      s.timbre.forEach((v,h)=>{
        const osc=ctx.createOscillator(),gain=ctx.createGain();
        osc.frequency.value=440*2**((n-69)/12)*(h+1);
        gain.gain.value=v;osc.connect(gain).connect(env);
        osc.start(t);osc.stop(t+length+.02);
      });
    }
    function phrase(){
      if(at<ctx.currentTime)at=ctx.currentTime+.03;
      while(at<ctx.currentTime+1.2){
        const i=bar%8,c=s.chords[i],m=s.melody[i];
        note(c[0],at,.084,beat*4.8);
        const order=key==='sea'?[1,2,4,3,2,1,3]:key==='night'?[1,2,4,3]:[1,3,2,4];
        order.forEach((j,k)=>note(c[j],at+beat*(key==='sea'?(k+1)/2:k*.84+.15),.039,s.decay));
        m.forEach((n,k)=>{if(bar%16<8||k!==1)note(n,at+beat*[0,1.5,2,3][k],.061,s.decay)});
        at+=beat*4;bar++;
      }
    }
    phrase();const interval=setInterval(phrase,500);
    return ()=>clearInterval(interval);
  }
  function createScene(key) {
    const cfg = scenes[key];
    const ctx = context;
    const start = ctx.currentTime;
    const bus = ctx.createGain();
    bus.gain.value = 0;
    bus.gain.linearRampToValueAtTime(1, start + 1.4);
    bus.connect(master);
    const sources = [];
    const endScore=score(key,bus);
    // Two overlapping filtered noise layers, moving at different speeds.
    for (let i = 0; i < 2; i++) {
      const source = ctx.createBufferSource();
      source.buffer = noise;
      source.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = i ? 'bandpass' : 'lowpass';
      filter.frequency.value = i ? cfg.high : cfg.low;
      filter.Q.value = .85;
      const volume = ctx.createGain();
      const strength = cfg.gain * .32 * (i ? .38 : 1);
      volume.gain.value = strength;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = (i ? 1 : .78)/cfg.period;
      const depth = ctx.createGain();
      depth.gain.value = strength * (key === 'night' ? .12 : .73);
      lfo.connect(depth).connect(volume.gain);
      source.connect(filter).connect(volume).connect(bus);
      source.start(start, i*3);
      lfo.start(start);
      sources.push(source,lfo);
    }
    return () => {
      endScore();
      const t = ctx.currentTime;
      bus.gain.cancelScheduledValues(t);
      bus.gain.setValueAtTime(Math.min(1, (t-start)/1.4), t);
      bus.gain.linearRampToValueAtTime(0, t+.75);
      sources.forEach(source => source.stop(t+.8));
      sources[0].onended = () => bus.disconnect();
    };
  }

  function refresh() {
    current?.();
    current = enabled ? createScene(root.dataset.theme) : null;
    label();
  }
  function initScene(){
    if(context)return;
    context=new AudioContext();
    master=context.createGain();master.gain.value=volume;master.connect(context.destination);
    noise=context.createBuffer(1,context.sampleRate*8,context.sampleRate);
    const data=noise.getChannelData(0);
    for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
  }
  let auto=true;
  try{auto=localStorage.getItem('ll-score')!=='off'}catch{}
  function startScene(){
    try{
      initScene();
      if(context.state!=='running')context.resume().catch(()=>{});
      if(!enabled){enabled=true;refresh()}
    }catch{enabled=false;syncMusic()}
  }
  function toggleScene(){
    auto=!enabled;
    try{localStorage.setItem('ll-score',auto?'on':'off')}catch{}
    if(auto)startScene();
    else{enabled=false;refresh()}
  }
  function unlock(){
    if(enabled&&context?.state==='suspended')context.resume().catch(()=>{});
  }
  for(const event of ['pointerdown','touchend','keydown','click'])document.addEventListener(event,unlock,true);
  new MutationObserver(refresh).observe(root, {attributes:true,attributeFilter:['data-theme']});
  const songs=window.songs94, audio=new Audio(), menu=document.createElement('section');
  let selected=0, mix=false, bag=[], backing='', master, volume=.55, resume=false;
  try{volume=Number(localStorage.getItem('ll-volume')??.55)}catch{}
  audio.volume=volume;
  audio.preload='none';
  const paths={
    close:'M6 6l12 12M18 6L6 18',play:'M7 4v16l13-8Z',pause:'M7 5h3v14H7zM14 5h3v14h-3z',
    prev:'M5 5v14M19 5L8 12l11 7Z',next:'M19 5v14M5 5l11 7-11 7Z',
    shuffle:'M3 6h2c6 0 8 12 13 12h3m-3-3 3 3-3 3M3 18h2q2 0 5-4M14 9q2-3 4-3h3m-3-3 3 3-3 3',
    loop:'M3 11V8q0-3 3-3h14l-3-3m3 3-3 3m4 5v3q0 3-3 3H4l3 3m-3-3 3-3m4-5 1.5-1v5',
    sound:'M3 9h4l5-4v14l-5-4H3zM16 9q3 3 0 6M19 6q6 6 0 12',
    rain:'M7 14a4 4 0 0 1 0-8 5 5 0 0 1 10 1 3.5 3.5 0 0 1 0 7M10 13l-2 5m6-5-3 8m6-5-1 3',
    wind:'M3 8h11a3 3 0 1 0-3-3M2 12h17a2 2 0 1 0-2-2M4 16h9a3 3 0 1 1-3 3'
  };
  const icon=k=>`<svg aria-hidden="true" viewBox="0 0 24 24" fill="${['play','pause','prev','next'].includes(k)?'currentColor':'none'}" stroke="currentColor" stroke-width="1.55" stroke-linejoin="round" stroke-linecap="round"><path d="${paths[k]}"/></svg>`;
  const ctrl=(k,name)=>`<button data-key="${k}" aria-label="${name}" title="${name}">${icon(k)}</button>`;
  const time=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
  menu.id='radio94';menu.hidden=true;menu.setAttribute('aria-label','听了了');
  menu.innerHTML=`<div class="rHead"><b>听了了</b><i></i>✦ ${ctrl('close','关闭')}</div>
  <div class="rScore"><img alt=""><div><small>浮 光</small><b></b><div class="rBars">${Array.from({length:32},(_,i)=>`<i style="height:${6+Math.round(16*Math.sin(i*.23)**2)}px;animation-delay:-${i*.09}s"></i>`).join("")}</div></div></div>
  <div class="rMain"><div class="rArt"><i></i><img alt=""></div><div class="rMeta"><strong></strong><div class="rKeys">${ctrl('prev','上一首')}${ctrl('play','播放')}${ctrl('next','下一首')}</div></div></div>
  <div class="rSeek"><time></time><div class="rWave"><div></div><input type="range" min="0" step=".1" value="0" aria-label="播放进度"></div><time></time></div>
  <div class="rTools">${ctrl('shuffle','随机播放')}${ctrl('loop','单曲循环')}<span>${icon('sound')}<input type="range" min="0" max="100" value="${Math.round(volume*100)}" aria-label="音量"></span></div>
  <div class="rList">${songs.map((s,i)=>`<button data-index="${i}"><span>0${i+1}</span><i><em></em><em></em><em></em></i>${s.title}<time>${time(s.duration)}</time></button>`).join('')}</div>
  <button class="rScene" data-key="scene"></button>`;
  document.body.append(menu);
  const $=s=>menu.querySelector(s), key=k=>$('[data-key="'+k+'"]'), seek=$('.rSeek input'),vol=$('.rTools input'),rows=[...menu.querySelectorAll('.rList button')];
  button.insertAdjacentHTML('beforeend','<label>听了了</label>');
  button.setAttribute('aria-controls',menu.id);button.setAttribute('aria-label','听了了');
  function show(open){
    menu.hidden=!open;button.setAttribute('aria-expanded',open);
    if(open){position();if(!enabled)rows[selected].scrollIntoView({block:'nearest'})}
  }
  function position(){
    const rect=button.getBoundingClientRect();
    menu.style.setProperty('--right',Math.max(16,innerWidth-rect.right-115)+'px');
    menu.style.setProperty('--top',(rect.bottom+12)+'px');
  }
  show(false);
  button.onclick=()=>show(menu.hidden);
  window.addEventListener('resize',position);
  document.addEventListener('pointerdown',e=>{if(!menu.contains(e.target)&&!button.contains(e.target))show(false)});
  document.addEventListener('keydown',e=>{if(!menu.hidden&&e.key==='Escape'){show(false);button.focus()}});
  window.addEventListener('hashchange',()=>show(false));
  function progress(){
    const t=audio.currentTime||0;
    seek.value=t;$('.rSeek time').textContent=time(t);
    $('.rWave div').childNodes.forEach((el,i)=>el.classList.toggle('done',i<84*t/seek.max));
    seek.setAttribute('aria-valuetext',time(t));
  }
  function renderSong(){
    const s=songs[selected];
    $('.rArt img').src='/stars/liaoliao/media/folio/'+s.cover+'-s.webp';
    $('strong').textContent=s.title;
    $('.rWave div').innerHTML=s.wave.map(h=>'<i style="height:'+h+'px"></i>').join('');
    seek.max=s.duration;$('.rSeek time:last-child').textContent=time(s.duration);
    rows.forEach((b,i)=>b.setAttribute('aria-current',i===selected));
    const list=$('.rList'),row=rows[selected];
    if(!menu.hidden)list.scrollTop+=row.getBoundingClientRect().top-list.getBoundingClientRect().top-list.clientHeight/2+row.clientHeight/2;
    progress();
  }
  function syncMusic(){
    const on=!audio.paused;
    menu.classList.toggle('singing',on);menu.classList.toggle('scoring',enabled);
    button.setAttribute('aria-pressed',enabled||on);
    key('play').innerHTML=icon(on?'pause':'play');
    key('play').setAttribute('aria-label',key('play').title=on?'暂停':'播放');
    key('shuffle').setAttribute('aria-pressed',mix&&!enabled);
    key('loop').setAttribute('aria-pressed',!mix&&!enabled);
    key('scene').setAttribute('aria-pressed',enabled);
    const theme=root.dataset.theme;
    if(enabled){
      $('.rScore img').src='/stars/liaoliao/assets/'+({night:'photo-night-1',sea:'photo-noon-1',sunset:'hero-night'}[theme]||'photo-night-1')+'-640.webp';
      $('.rScore b').textContent=scenes[theme].name;
    }
    key('scene').innerHTML=icon(theme==='night'?'rain':'wind')+(enabled?'氛围音乐':scenes[theme].name+'<small>氛围音乐</small>')+'<i></i>';
    audio.loop=!mix;
  }
  function source(){
    const path='/stars/liaoliao/media/'+songs[selected].id+'.mp3';
    if(audio.getAttribute('src')!==path)audio.src=path;
  }
  function play(i){
    if(enabled){enabled=false;refresh()}
    selected=i;source();renderSong();syncMusic();
    audio.play().catch(e=>{if(e.name!=='AbortError'&&selected===i)$('strong').textContent='暂时无法播放'});
  }
  function next(){
    if(!mix)return (selected+1)%songs.length;
    if(!bag.length)bag=songs.map((_,i)=>i).filter(i=>i!==selected);
    return bag.splice(Math.floor(Math.random()*bag.length),1)[0];
  }
  audio.onplay=audio.onpause=syncMusic;
  audio.onended=()=>{if(mix)play(next())};
  audio.ontimeupdate=progress;
  seek.oninput=()=>{const t=+seek.value;source();audio.currentTime=t;progress()};
  vol.oninput=()=>{
    audio.volume=volume=vol.value/100;
    if(master)master.gain.value=volume;
    vol.style.setProperty('--vol',vol.value+'%');
    try{localStorage.setItem('ll-volume',volume)}catch{}
  };
  menu.onclick=e=>{
    const b=e.target.closest('button');if(!b||button.disabled)return;
    const k=b.dataset.key;
    if(k==='close'){show(false);button.focus();return}
    backing='';resume=false;document.dispatchEvent(new Event('closevoice87'));
    if(k==='scene'){audio.pause();toggleScene();return}
    if(k==='play'){if(audio.paused)play(selected);else audio.pause()}
    else if(k==='next')play(next());
    else if(k==='prev'){bag=[];play((selected+songs.length-1)%songs.length)}
    else if(k==='shuffle'){mix=true;bag=[];if(audio.paused)play(next())}
    else if(k==='loop'){mix=false;if(audio.paused)play(selected)}
    else {mix=false;bag=[];play(+b.dataset.index)}
    syncMusic();
  };
  document.addEventListener('voice87',e=>{
    if(e.detail){
      if(!audio.paused){backing='music';audio.pause()}
      else if(enabled){backing='scene';enabled=false;refresh()}
    }else{
      const was=backing;backing='';
      if(was==='music')play(selected);
      if(was==='scene'){enabled=true;refresh()}
    }
  });
  document.addEventListener('play',e=>{if(e.target.tagName==='VIDEO'&&!e.target.closest('.cinema88')&&!e.target.muted&&!audio.paused){resume=true;audio.pause()}},true);
  document.addEventListener('pause',e=>{if(e.target.tagName==='VIDEO'&&resume&&!e.target.muted){resume=false;play(selected)}},true);
  vol.style.setProperty('--vol',vol.value+'%');renderSong();syncMusic();
  if(auto)startScene();
})();
