// 应援墙 · 信纸和邮戳
window.BangbangWall = (() => {
  const {esc, arrow, heading, enter, monthDay} = BangbangPages;
  const LIMIT = 120, LIKED = 'liaoliao.likedNotes';

  // 只记在这台设备上，防止手滑连点；存不了（隐私模式）也不影响使用
  const liked = new Set((() => {
    try { const ids = JSON.parse(localStorage.getItem(LIKED)); return Array.isArray(ids) ? ids : []; } catch { return []; }
  })());
  const remember = () => { try { localStorage.setItem(LIKED, JSON.stringify([...liked].slice(-500))); } catch {} };

  const count = n => (Number(n) || 0).toLocaleString('zh-CN');
  function day(time) {
    const at = new Date(Number(time) || NaN), now = new Date();
    if (isNaN(at)) return '';
    const days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 864e5);
    return days <= 0 ? '今天' : days === 1 ? '昨天'
      : monthDay(time);
  }

  const heart = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.3C6.4 16 3 12.9 3 9.1 3 6.3 5.1 4.4 7.6 4.4c1.8 0 3.4 1 4.4 2.7 1-1.7 2.6-2.7 4.4-2.7C18.9 4.4 21 6.3 21 9.1c0 3.8-3.4 6.9-9 11.2z"/></svg>';

  function card(n) {
    const on = liked.has(n.id);
    return `<article class="w-note" data-note="${Number(n.id)}" data-tone="${Number(n.id) % 4}">
      ${stamp(Number(n.id))}
      ${n.pinned ? '<span class="w-pin">置顶</span>' : ''}
      <p class="w-text">${esc(n.content)}</p>
      <div class="w-foot"><span class="w-who"><b>${esc(n.nick)}</b><small>${day(n.created_at)}</small></span>
        <button type="button" class="w-like" data-like="${Number(n.id)}" aria-pressed="${on}" aria-label="喜欢 ${esc(n.nick)} 的留言">${heart}<span>${count(n.likes)}</span></button></div>
      ${Number(n.member_verified) === 1 ? `<span class="w-fan" tabindex="0" aria-describedby="fan${Number(n.id)}">✓ 已认证虎牙</span>
        <span class="w-tip" role="tooltip" id="fan${Number(n.id)}">已通过牛牛宇宙虎牙弹幕认证的真实水友</span>` : ''}
    </article>`;
  }

  const seals=[
   'M5 30Q13 9 21 29Q33 6 39 29M14 21a8 8 0 1 1 16 0M5 34h34M22 5v4M8 12l4 3M36 12l-4 3',
   'M22 34C17 29 6 37 7 21Q8 11 22 25C28 11 39 10 37 23Q35 32 22 34ZM22 34V12M18 7q5-5 8 0l-4 6Z',
   'M18 6Q16 24 36 24A15 15 0 1 1 18 6ZM31 5l2 6 5 2-5 1-2 6-2-6-5-1 5-2Z',
   'M22 23C5 0 0 20 15 24Q4 38 22 29Q39 38 29 24C45 20 39 0 22 23ZM19 15l-4-6M25 15l4-6M22 20v12'
  ];
  const stamp=id=>`<svg class="post90" viewBox="0 0 78 48" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" aria-hidden="true"><path d="M2 17q8-4 15 0t16 0M2 23q8-4 15 0t16 0M2 29q8-4 15 0t16 0"/><g transform="translate(31 2)"><circle cx="22" cy="22" r="21"/><circle cx="22" cy="22" r="18.5" stroke-dasharray="1 3"/><path d="${seals[id%4]}"/></g></svg>`;
  function wall(){
   return `<section class="w-wall letters90">
    <div class="head90">${heading('应援墙','')}
    <button type="button" class="write90" aria-haspopup="dialog">
     <svg viewBox="0 0 68 50" width="60" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" aria-hidden="true">
      <path fill="#efdcb4" d="M4 9H64V45H4Z"/><path d="M4 44L28 23H40L64 44"/>
      <path class="flap90" fill="#fff3d6" d="M4 9H64L36 30H32Z"/>
      <circle cx="34" cy="27" r="8" fill="#a64d3d"/><path stroke="#fff3d6" d="M34 22Q34 27 39 27Q34 27 34 32Q34 27 29 27Q34 27 34 22"/>
     </svg>写给了了</button></div>
    <dialog class="paper90 w-blank" aria-labelledby="letterTitle90">
      <form id="smWallForm">
       <label id="letterTitle90" for="wText">给了了</label>${stamp(3)}
       <textarea id="wText" name="content" required maxlength="${LIMIT}" rows="4" autofocus></textarea>
       <p class="w-hint"><span id="wHint" role="status"></span><small>0/${LIMIT}</small></p>
       <label for="wNick">署名</label><input id="wNick" name="nick" required maxlength="24" autocomplete="nickname">
       <div class="w-do"><button type="button" class="w-close">收起</button><button type="submit" class="send90">贴上去</button></div>
      </form>
    </dialog>
    <div class="tools90">
      <button data-order="time" aria-pressed="true">最新</button><button data-order="likes" aria-pressed="false">最多喜欢</button>
      <label><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="M15 15l6 6"/></svg><input type="search" placeholder="找留言" aria-label="找留言" maxlength="120"></label>
    </div>
    <div class="grid90"></div><button class="more90" hidden>再看一些</button>
   </section>`;
  }

  let notes=[],order='time',limit=9,query='';
  const draft='ll.letter90';
  function render(root){
   const grid=root.querySelector('.grid90'),more=root.querySelector('.more90');
   const filtered=notes.filter(n=>!query||[n.nick,n.content].some(v=>String(v).toLowerCase().includes(query)))
    .sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned)||(order==='likes'?b.likes-a.likes:0)||b.created_at-a.created_at||b.id-a.id);
   grid.innerHTML=filtered.slice(0,limit).map(card).join('')||'<p class="empty90">'+(query?'没有找到这条留言':'还没有留言')+'</p>';
   more.hidden=filtered.length<=limit;
   root.querySelectorAll('[data-order]').forEach(b=>b.setAttribute('aria-pressed',order===b.dataset.order));
  }
  function setup(root){
   const dialog=root.querySelector('dialog'),form=dialog.querySelector('form'),text=form.elements.content,nick=form.elements.nick,hint=form.querySelector('#wHint'),counter=form.querySelector('small');
   const sync=()=>{
    counter.textContent=text.value.length+'/'+LIMIT;
    hint.textContent=/(\S)(?:\s*\1){10,}/u.test(text.value)?'换点别的话吧':'';
    try{sessionStorage.setItem(draft,JSON.stringify([text.value,nick.value]))}catch{}
   };
   try{const saved=JSON.parse(sessionStorage.getItem(draft));if(saved){[text.value,nick.value]=saved;sync()}}catch{}
   form.oninput=sync;
   root.querySelector('.write90').onclick=()=>dialog.showModal();
   form.querySelector('.w-close').onclick=()=>dialog.close();
   dialog.oncancel=e=>{if(form.busy)e.preventDefault()};
   dialog.onclick=e=>{if(e.target===dialog&&!form.busy)dialog.close()};
   form.onsubmit=e=>{
    sync();
    const missing=nick.value.trim()==='';
    if(form.busy||hint.textContent||text.value.trim().length<2||missing){
      e.preventDefault();e.stopPropagation();
      if(!form.busy){hint.textContent=missing?'写个署名吧':hint.textContent||'至少写两个字吧';(missing?nick:text).focus()}
      return;
    }
    settle(form,true);
   };
   form.onreset=()=>{
    try{sessionStorage.removeItem(draft)}catch{}
    dialog.close();counter.textContent='0/'+LIMIT;hint.textContent='';
    order='time';limit=9;query='';root.querySelector('input[type=search]').value='';
   };
   const input=root.querySelector('input[type=search]');
   input.oninput=()=>{query=input.value.trim().toLowerCase();limit=9;render(root)};
   for(const b of root.querySelectorAll('[data-order]'))b.onclick=()=>{order=b.dataset.order;limit=9;render(root)};
   root.querySelector('.more90').onclick=()=>{limit+=9;render(root)};
  }
  function settle(form=document.getElementById('smWallForm'),busy=false){
    if(!form)return;
    form.busy=busy;
    form.elements.content.readOnly=form.elements.nick.readOnly=busy;
    form.querySelector('.w-close').disabled=busy;
    const send=form.querySelector('.send90');send.disabled=busy;send.textContent=busy?'…':'贴上去';
  }
  // ---- 点赞 ----
  async function like(button, toast) {
    const id = Number(button.dataset.like), note = notes.find(n => n.id === id);
    if (!note) return;
    if (liked.has(id)) return;
    const show = on => {
      button=document.querySelector('[data-like="'+id+'"]')||button;
      button.setAttribute('aria-pressed', on);
      button.querySelector('span').textContent = count(note.likes);
    };
    liked.add(id);
    note.likes = (Number(note.likes) || 0) + 1;
    show(true);
    button.classList.add('is-pop');
    try {
      const r = await fetch(`/api/cosmos/wall/${id}/like`, {method: 'POST'});
      const j = await r.json();
      if (!r.ok || !j.ok) throw new Error(r.status);
      note.likes = j.likes;
      show(true);
      remember();
    } catch {
      liked.delete(id);
      note.likes--;
      show(false);
      toast('没点上，过一会儿再试试');
    }
  }


  function paint(view,html,data,toast){
    let root=view.querySelector('.letters90');
    const incoming=Array.isArray(data.notes)?data.notes:[];
    const fresh=root&&incoming.find(n=>!notes.some(prev=>prev.id===n.id));
    notes=incoming;
    if(!root){
      order='time';limit=9;query='';view.innerHTML=html;root=view.querySelector('.letters90');
      setup(root);enter(view);
      root.addEventListener('click',e=>{const b=e.target.closest('[data-like]');if(b)like(b,toast)});
      root.onanimationend=e=>e.target.closest('.w-like')?.classList.remove('is-pop');
      if(location.hash==='#/wall?write=1'){root.querySelector('.write90').click();history.replaceState(null,'','#/wall')}
    }
    render(root);
    if(fresh){
      const n=root.querySelector('[data-note="'+Number(fresh.id)+'"]');
      if(n){n.classList.add('new90');n.scrollIntoView({block:'nearest'})}
    }
  }
  return {wall,paint,settle:()=>settle()};
})();
