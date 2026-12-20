/* 了了 · 四季来信。只依赖牛牛宇宙的同源接口和公共栏目。 */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const root = document.documentElement;
  const view = $('view');
  const modules = window.NiuniuStarModules;
  const ui = { clipPlat:'all', galFilter:'all', memeQ:'', memeCat:'all', openMemeId:0, submitKind:'clip' };
  const pageRenderers = {
    home: renderHome, archive: modules.renderArchivePage, clips: modules.renderClipsPage,
    gallery: modules.renderGalleryPage, wall: renderWall, submit: modules.renderSubmitPage
  };
  // dev-preview 用同一个毫秒时间戳替换版本号，正式服务器使用每个文件自己的 hash。
  const preview = /[?&]v=\d{13}$/.test(document.currentScript.src);
  const previewTip = '本地只读预览，留言、点赞和投稿不会发布。';
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  // 只监听一次 click，触屏轻点与鼠标共用，忽略键盘激活和 label 转发的点击。
  function popBib(event) {
    if (event.button !== 0 || !event.detail || !Element.prototype.animate) return;
    const bib = document.createElement('span');
    bib.className = 'bib-pop';
    bib.setAttribute('aria-hidden', 'true');
    const { clientX:x, clientY:y } = event;
    bib.style.left = x + 'px';
    bib.style.top = y + 'px';
    // 打开原图或来信后，特效也要放在当前模态框所在的顶层。
    (document.querySelector('dialog[open]') || document.body).append(bib);
    const side = Math.random() < .5 ? -1 : 1;
    const dx = Math.max(44, Math.min(root.clientWidth - 44, x + side * 15)) - x;
    const dy = y < 112 ? 1 : -1;
    const pose = (lift, scale, tilt) =>
      `translate(${dx * Math.min(lift / 44, 1)}px,${dy * lift}px) rotate(${tilt * side}deg) scale(${scale})`;
    const still = reduced.matches;
    const frames = still ? [
      { transform:pose(44, .8, 0), opacity:1 },
      { transform:pose(44, .8, 0), opacity:0 }
    ] : [
      { transform:pose(0, .16, -16), opacity:0, easing:'ease-out' },
      { transform:pose(44, 1.08, 9), opacity:1, offset:.23, easing:'ease-in-out' },
      { transform:pose(52, .94, -5), opacity:1, offset:.42, easing:'ease-out' },
      { transform:pose(60, 1, 3), opacity:1, offset:.63, easing:'ease-in' },
      { transform:pose(80, .76, 12), opacity:0 }
    ];
    const animation = bib.animate(frames, { duration:still ? 300 : 880, fill:'both' });
    animation.onfinish = animation.oncancel = () => bib.remove();
  }
  document.addEventListener('click', popBib, { passive:true });
  const fallback = '/stars/liaoliao/cover.jpg';
  let data, toastTimer, loading = false;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  })[c]);
  const icon = name => `<svg class="icon" aria-hidden="true"><use href="#${name}"/></svg>`;
  function toast(message) {
    $('toast').textContent = message;
    $('toast').hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $('toast').hidden = true, 3400);
  }

  // 站内写真，按稳定的文件名取图，不依赖图库排序。position 和 mobile 控制两种屏幕的取景。
  const seasons = {
    spring: { name:'春日', file:'19', title:'浅蓝印花旗袍写真', position:'50% 24%', mobile:'50% 28%',
      line:'把春天的第一朵花，寄给了了。', sound:'林间清风', notes:[523,659,784,988,1047], picks:[18,15,19] },
    summer: { name:'盛夏', file:'03', title:'浅蓝微笑抓拍', position:'59% 50%', mobile:'63% 50%',
      line:'海风吹过，捎来一整个夏天。', sound:'海边潮声', notes:[392,494,587,740,784], picks:[8,3,10] },
    autumn: { name:'金秋', file:'14', title:'美拉德衬衫造型', position:'50% 26%', mobile:'50% 25%',
      line:'捡一片秋叶，夹进给了了的信。', sound:'秋日微风', notes:[330,392,494,587,659], picks:[14,20,16] },
    winter: { name:'冬日', file:'01', title:'鹿角暖阳', position:'50% 30%', mobile:'50% 24%',
      line:'把初雪和想念，一起寄给了了。', sound:'冬日风铃', notes:[659,784,880,988,1175], picks:[12,2,24] }
  };
  const keys = Object.keys(seasons);
  const stamps = [...document.querySelectorAll('.stamps button')];
  const storageKey = 'liaoliao.season';
  let preference = 'auto';
  try {
    const saved = localStorage.getItem(storageKey);
    if (keys.includes(saved)) preference = saved;
  } catch { /* 隐私模式下仍可切换 */ }
  let season;
  const currentSeason = () => keys[Math.floor((new Date().getMonth() + 10) % 12 / 3)];

  function choose(value) {
    preference = value;
    try { localStorage.setItem(storageKey, value); } catch {}
    applySeason();
  }

  function applySeason() {
    const key = preference === 'auto' ? currentSeason() : preference;
    $('auto').setAttribute('aria-checked', preference === 'auto');
    if (key === season) return;
    season = key;
    root.dataset.season = key;
    const s = seasons[key];
    stamps.forEach(b => b.setAttribute('aria-pressed', b.dataset.value === key));
    $('seal').style.left = (keys.indexOf(key) * 26 + 14) + '%';
    $('seasonIcon').setAttribute('href', '#' + key);
    $('seasonTitle').textContent = s.name + '来信';
    $('seasonEn').textContent = key;
    $('verse').textContent = s.line;
    let img = $(key + 'Photo');
    if (!img) {
      img = new Image();
      img.id = key + 'Photo';
      img.alt = '';
      img.style.setProperty('--position', s.position);
      img.style.setProperty('--mobile', s.mobile);
      img.fetchPriority = 'high';
      img.onload = () => { if (season === key) showPhoto(img); };
      img.onerror = () => {
        if (img.getAttribute('src') !== fallback && !retryImage(img)) img.src = fallback;
      };
      img.src = '/uploads/liaoliao_' + s.file + '.jpg';
      $('photos').append(img);
    }
    if (img.complete && img.naturalWidth) showPhoto(img);
    drawWeather();
    updateSound();
    if (data && root.dataset.page === 'home') render();
  }
  function showPhoto(img) {
    for (const photo of $('photos').children) photo.classList.toggle('active', photo === img);
    $('original').disabled = img.getAttribute('src') === fallback;
  }
  function retryImage(img) {
    const attempt = Number(img.dataset.attempt || 0);
    if (attempt >= 2) return false;
    const src = img.src;
    img.dataset.attempt = attempt + 1;
    setTimeout(() => {
      if (img.isConnected && img.src === src && !img.naturalWidth) img.src = src;
    }, 700 + 1200 * attempt);
    return true;
  }
  function drawWeather() {
    $('weather').replaceChildren();
    if (reduced.matches) return;
    const winter = season === 'winter';
    const count = winter ? 54 : 21;
    for (let i = 0; i < count; i++) {
      const speck = document.createElement('i');
      const size = winter ? 2 + Math.random() ** 3 * 10 : 5 + Math.random() * 12;
      speck.style.cssText = `--x:${Math.random()*100}%; --size:${size}px;
        --blur:${size > 8 ? 2 : .5}px; --speed:${10 + Math.random()*15}s;
        --delay:-${Math.random()*25}s; --alpha:${.24 + Math.random()*.5}`;
      $('weather').append(speck);
    }
  }
  reduced.addEventListener('change', drawWeather);
  stamps.forEach(b => b.onclick = () => choose(b.dataset.value));
  $('auto').onclick = () => {
    choose(preference === 'auto' ? season : 'auto');
    toast(preference === 'auto' ? '已按当前月份换季' : '已固定为' + seasons[season].name);
  };
  $('scroll').onclick = () => {
    view.focus({preventScroll:true});
    view.scrollIntoView({behavior:reduced.matches ? 'instant' : 'smooth'});
  };

  // 用户点开才合成轻微的风声与风铃，切换季节时调整音色。
  let audio, wind, gain, bellTimer;
  const soundButton = $('audio');
  function chime() {
    const t = audio.currentTime;
    const notes = seasons[season].notes;
    const tone = audio.createOscillator(), amp = audio.createGain();
    tone.frequency.value = notes[Math.floor(Math.random()*notes.length)];
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(.023, t+.035);
    amp.gain.exponentialRampToValueAtTime(.0001, t+3);
    tone.connect(amp).connect(audio.destination);
    tone.start(t);
    tone.stop(t+3);
    bellTimer = setTimeout(chime, 1400 + Math.random()*4900);
  }
  function updateSound() {
    clearTimeout(bellTimer);
    const enabled = audio?.state === 'running';
    soundButton.setAttribute('aria-pressed', enabled);
    soundButton.title = (enabled ? '关闭' : '开启') + '环境音 · ' + seasons[season].sound;
    soundButton.setAttribute('aria-label', soundButton.title);
    if (!enabled) return;
    wind.frequency.setTargetAtTime([620,380,460,240][keys.indexOf(season)], audio.currentTime, .3);
    gain.gain.setTargetAtTime(season === 'summer' ? .095 : .045, audio.currentTime, .35);
    chime();
  }
  soundButton.onclick = async () => {
    soundButton.disabled = true;
    try {
      if (!audio) {
        audio = new AudioContext();
        const noise = audio.createBuffer(1, audio.sampleRate * 5, audio.sampleRate);
        const values = noise.getChannelData(0);
        for (let i=0; i<values.length; i++) values[i] = Math.random()*2-1;
        const source = audio.createBufferSource();
        source.buffer = noise;
        source.loop = true;
        wind = audio.createBiquadFilter();
        gain = audio.createGain();
        gain.gain.value = 0;
        source.connect(wind).connect(gain).connect(audio.destination);
        const wave = audio.createOscillator(), depth = audio.createGain();
        wave.frequency.value = .14;
        depth.gain.value = .036;
        wave.connect(depth).connect(gain.gain);
        wave.start();
        source.start();
        await audio.resume();
      } else if (audio.state === 'running') await audio.suspend();
      else await audio.resume();
      updateSound();
    } catch { toast('当前浏览器暂时无法播放环境音'); }
    finally { soundButton.disabled = false; }
  };

  // 站内照片与应援信
  const box = $('lightbox');
  let album = [], photoIndex = 0;
  $('full').onerror = () => {
    if (!retryImage($('full'))) $('full').alt = '原图加载失败，请稍后再试';
  };
  function openLightbox(item, items) {
    album = items || (item.kind === 'sticker' ? data.stickers : gallery());
    photoIndex = Math.max(0, album.findIndex(g => g.image_url === item.image_url));
    $('full').dataset.attempt = 0;
    $('full').src = item.image_url;
    $('full').alt = item.title;
    $('photoTitle').textContent = item.title + (item.author_nick ? ' · @' + item.author_nick : '');
    $('download').href = item.image_url;
    box.querySelectorAll('.prev,.next').forEach(btn => btn.hidden = album.length < 2);
    if (!box.open) box.showModal();
  }
  function browse(step) { openLightbox(album[(photoIndex+step+album.length)%album.length], album); }
  box.querySelector('.next').onclick = () => browse(1);
  box.querySelector('.prev').onclick = () => browse(-1);
  box.onkeydown = event => {
    if (event.key === 'ArrowRight') browse(1);
    if (event.key === 'ArrowLeft') browse(-1);
  };
  $('original').onclick = () => {
    const src = $(season + 'Photo').getAttribute('src');
    const item = data?.wallpapers.find(g => g.image_url === src) || { image_url:src, title:seasons[season].title };
    openLightbox(item, [item]);
  };
  for (const dialog of [box, $('letter')]) {
    dialog.querySelector('.close').onclick = () => dialog.close();
    dialog.onclick = e => { if (e.target === dialog) dialog.close(); };
  }

  let lastNote;
  function readLetter() {
    const letters = (data?.notes || []).filter(n => !n.pinned);
    const other = letters.length > 1 ? letters.filter(n => n.id !== lastNote) : letters;
    const note = other[Math.floor(Math.random()*other.length)];
    lastNote = note?.id;
    $('letterTitle').textContent = note ? '致了了' : '致 i了';
    $('message').textContent = note?.content || seasons[season].line;
    $('sender').textContent = note ? '—— ' + note.nick : '—— 四季来信';
    $('another').hidden = letters.length < 2;
    if (!$('letter').open) $('letter').showModal();
  }
  $('bird').onclick = $('another').onclick = readLetter;

  function gallery() {
    return [...data.wallpapers, ...data.fanart].filter(g => {
      if (ui.galFilter === 'all' || root.dataset.page !== 'gallery') return true;
      if (ui.galFilter === 'fanart') return g.kind === 'fanart';
      return g.kind === 'wallpaper' && (g.aspect === 'mobile' ? 'mobile' : 'desktop') === ui.galFilter;
    });
  }
  function liveText(star) {
    const live = star.live;
    if (!live) return '直播状态暂不可用';
    const mins = Math.floor((Number(live.live_seconds) || 0)/60);
    const length = (mins >= 60 ? Math.floor(mins/60) + ' 小时 ' : '') + mins%60 + ' 分钟';
    return `<b class="${live.live_status === 'ON' ? 'on' : ''}">${live.live_status === 'ON' ? '正在直播' : '休息中'}</b>
      <span>今日直播 ${length}</span><span>弹幕 ${Number(live.chats || 0).toLocaleString('zh-CN')} 条</span>`;
  }
  function renderHome(d) {
    const pictures = seasons[season].picks.map(id => d.wallpapers.find(g => g.id === id)).filter(Boolean);
    const selection = [...new Set([...pictures,...d.wallpapers])].slice(0,3);
    const note = d.notes.find(n => !n.pinned);
    const notices = (d.star.notices || []).filter(n => !n.text?.includes('胶片画报星球'));
    return `<section class="today">
        <h2>了了今天</h2><div id="live">${liveText(d.star)}</div>
        <a href="/data#/room/31460383">直播数据</a>
      </section>
      <section class="collection">
        <div class="heading"><h2>${seasons[season].name}相册</h2><a href="#/gallery">翻开写真集</a></div>
        <div class="prints">${selection.map(g => `<button class="print" data-sm-lb="${Number(g.id)}">
          <img src="${esc(g.image_url)}" alt="" loading="lazy"><span>${esc(g.title)}</span>
        </button>`).join('') || '<a href="#/submit">投递第一张写真</a>'}</div>
      </section>
      <div class="mailbag">
        <section><div class="heading"><h2>直播间公告</h2><a href="#/archive">认识了了</a></div>
          ${notices.map(n => `<p><strong>${esc(n.date)}</strong>${esc(n.text)}</p>`).join('') || `<p>${esc(d.star.schedule_text)}</p>`}
          <a href="#/clips">重温名场面</a> · <a href="#/submit">我要投稿</a></section>
        <section><div class="heading"><h2>i了的来信</h2><a href="#/wall">查看应援墙</a></div>
          <p>${esc(note?.content || '把想说的话，写成给了了的第一封信吧。')}</p>
          ${note ? '<small>—— ' + esc(note.nick) + '</small>' : '<a href="#/wall">写信给了了</a>'}
        </section>
      </div>`;
  }
  function renderWall(d) {
    return `<section class="wall">
      <div class="heading"><h2>写信给了了</h2><span>应援墙 · ${d.notes.length} 封来信</span></div>
      <form class="sm-wall-form paper" id="smWallForm">
        <div class="mini-stamp"></div>
        <label>致了了<textarea class="sm-ta" name="content" required maxlength="240" placeholder="把这一季的心里话写在这里…"></textarea></label>
        <div class="sign"><input class="sm-inp" name="nick" aria-label="署名" required maxlength="24" placeholder="你的署名">
          <button class="btn primary" type="submit">${icon('mail')}公开寄出</button></div>
      </form>
      <div class="sm-notes-grid">${d.notes.map(n => `<article class="note">
        <small>${n.pinned ? '置顶 · ' : ''}${esc(new Date(Number(n.created_at)).toLocaleDateString('zh-CN'))}</small>
        <p>${esc(n.content)}</p>
        <div class="sign"><span>@${esc(n.nick)}${n.member_verified ? ' ✓' : ''}</span>
          <button class="sm-like-btn" aria-label="喜欢这封信" data-sm-like="${Number(n.id)}">♥ ${Number(n.likes)}</button></div>
      </article>`).join('')}</div></section>`;
  }

  // 切换栏目或投稿类别时保留本页文字草稿。文件不缓存，发布成功后由公共模块 reset。
  const drafts = new Map();
  function setupForm(page) {
    const form = view.querySelector('form');
    const key = page === 'wall' ? page : ui.submitKind;
    const draft = drafts.get(key) || {};
    for (const input of form.elements) {
      if (!input.name || input.type === 'file') continue;
      if (Object.hasOwn(draft, input.name)) input.value = draft[input.name];
    }
    form.oninput = ({target}) => {
      if (!target.name || target.type === 'file') return;
      draft[target.name] = target.value;
      drafts.set(key, draft);
    };
    form.onreset = () => drafts.delete(key);
    if (page === 'submit') {
      const kinds = { clip:'名场面切片', gallery:'写真与二创', sticker:'表情包', meme:'直播间热梗' };
      view.querySelectorAll('[data-sm-skind]').forEach(button => {
        button.textContent = kinds[button.dataset.smSkind];
        button.setAttribute('aria-pressed', button.dataset.smSkind === ui.submitKind);
      });
      view.querySelectorAll('.sm-field').forEach((field,i) => {
        const input = field.querySelector('input,select,textarea');
        input.id = 'entry' + i;
        field.querySelector('label').htmlFor = input.id;
      });
    }
    if (!preview) return;
    const info = document.createElement('p');
    info.className = 'preview';
    info.textContent = previewTip;
    form.before(info);
    view.querySelectorAll('[type=submit], [data-sm-like]').forEach(b => b.disabled = true);
    if (page === 'submit') {
      view.querySelector('.sm-sec-meta').textContent = '本地预览';
      form.firstElementChild.textContent = '请只投稿已获授权的内容。切换栏目后需要重新选择图片。';
      $('smSubmitBtn').textContent = '预览模式 · 暂不可发布';
    }
  }

  function render() {
    if (!data) return;
    const page = root.dataset.page;
    view.innerHTML = pageRenderers[page](data, ui);
    if (page === 'submit' || page === 'wall') setupForm(page);
    view.querySelectorAll('img[data-sm-lb]').forEach(img => {
      if (page === 'gallery') {
        const item = data.wallpapers.find(g => g.id === Number(img.dataset.smLb));
        if (item?.aspect === 'mobile') img.classList.add('portrait');
      }
      img.tabIndex = 0;
      img.setAttribute('role','button');
      img.onkeydown = e => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); img.click(); }
      };
    });
  }

  view.addEventListener('error', e => {
    const img = e.target;
    // 公共模块已经处理 B 站封面。
    if (img.tagName !== 'IMG' || img.src.includes('/api/bili-cover')) return;
    if (!retryImage(img)) {
      img.alt = '图片暂时无法加载';
      img.classList.add('unavailable');
    }
  }, true);
  if (preview) view.addEventListener('submit', e => {
    e.preventDefault();
    e.stopImmediatePropagation();
    toast(previewTip);
  }, true);
  modules.bindInteractions({ root:view, slug:'liaoliao', getData:() => data, ui, rerender:render, toast, openLightbox });
  view.addEventListener('click', e => {
    const link = e.target.closest('a[href="#/submit"]');
    if (link) ui.submitKind = ({ archive:'meme', gallery:'gallery', clips:link.closest('#smStickersSec') ? 'sticker' : 'clip' })[root.dataset.page] || 'clip';
    if (e.target.closest('[data-retry]')) load();
  });
  function menu(open) {
    $('nav').classList.toggle('open',open);
    $('menu').setAttribute('aria-expanded', open);
    $('menu').setAttribute('aria-label',open ? '收起导航' : '展开导航');
  }
  $('menu').onclick = () => menu(!$('nav').classList.contains('open'));
  document.addEventListener('click', e => { if (!e.target.closest('#menu')) menu(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') menu(false); });
  function navigate() {
    const hash = location.hash.replace(/^#\/?/,'').split('?')[0].toLowerCase();
    const page = hash === 'memes' ? 'archive' : hash === 'stickers' ? 'clips' :
      Object.hasOwn(pageRenderers,hash) ? hash : 'home';
    root.dataset.page = page;
    $('hero').hidden = page !== 'home';
    box.close();
    $('letter').close();
    for (const link of $('nav').children) {
      if (link.hash === '#/' + page) link.setAttribute('aria-current','page');
      else link.removeAttribute('aria-current');
    }
    render();
    window.scrollTo(0,0);
  }
  async function load() {
    if (loading) return;
    loading = true;
    if (!data) view.innerHTML = '<p class="loading" role="status">正在收取来信…</p>';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    const refreshing = Boolean(data);
    try {
      const r = await fetch('/api/cosmos/star/liaoliao', {cache:'no-store', signal:controller.signal});
      if (!r.ok) throw Error('API ' + r.status);
      const result = await r.json();
      if (result.star?.slug !== 'liaoliao') throw Error('Unknown star');
      data = { wallpapers:[], fanart:[], notes:[], clips:[], stickers:[], ...result };
    } catch {
      if (!data) view.innerHTML = '<div class="loading">暂时收不到站内数据。<button class="btn" data-retry>重新加载</button></div>';
      else if ($('live')) $('live').textContent = '直播状态暂不可用';
      return;
    } finally {
      clearTimeout(timer);
      loading = false;
    }
    // 后台状态刷新不能清掉用户正在输入的信件或投稿。
    if (!refreshing) render();
    else if ($('live')) $('live').innerHTML = liveText(data.star);
  }
  applySeason();
  navigate();
  load();
  window.addEventListener('hashchange', navigate);
  setInterval(() => {
    if (document.hidden) return;
    if (preference === 'auto') applySeason();
    if (root.dataset.page === 'home' && data) load();
  }, 120000);
})();
