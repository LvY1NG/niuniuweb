/* 了了 · 四季来信 — 游乐场（5款深度互动小游戏：拼豆工坊 Pro、四季8兔签图鉴、哄了了早睡大作战、CS2护肝靶场、老i了浓度测试） */
(() => {
  'use strict';

  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[c]);

  const STORE_MEDALS = 'liaoliao.games.medals.v1';
  const STORE_DEX = 'liaoliao.games.fortuneDex.v1';
  const STORE_AIM_BOARD = 'liaoliao.games.aimBoard.v1';
  const STORE_SFX = 'liaoliao.games.sfx.v1';

  const MEDAL_DEFS = [
    { id: 'beads', icon: '🧩', label: '拼豆匠人' },
    { id: 'dex4', icon: '🐇', label: '兔签半图鉴' },
    { id: 'dex8', icon: '👑', label: '全兔集齐' },
    { id: 'sleep', icon: '🛏️', label: '护肝哄睡大师' },
    { id: 'aim', icon: '🎯', label: '大地球枪男' },
    { id: 'quiz', icon: '🎓', label: '十级老i了' }
  ];

  // -------------------- 零依赖 Web Audio 轻量游戏音效 --------------------
  let sfxCtx = null;
  let sfxEnabled = true;
  try {
    const savedSfx = localStorage.getItem(STORE_SFX);
    if (savedSfx === '0') sfxEnabled = false;
  } catch {}

  function tone(freq, dur = 0.14, type = 'sine', vol = 0.16, delay = 0) {
    if (!sfxEnabled) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!sfxCtx) sfxCtx = new AC();
      if (sfxCtx.state === 'suspended') sfxCtx.resume().catch(() => {});
      const t = sfxCtx.currentTime + delay;
      const osc = sfxCtx.createOscillator();
      const g = sfxCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(g).connect(sfxCtx.destination);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    } catch {}
  }

  const SFX = {
    pop: (n = 0) => tone(520 + (n % 8) * 32, 0.08, 'triangle', 0.15),
    erase: () => tone(310, 0.07, 'sine', 0.11),
    good: () => { tone(784, 0.08, 'triangle', 0.15); tone(1046.5, 0.12, 'sine', 0.14, 0.05); },
    bad: () => tone(210, 0.16, 'sawtooth', 0.12),
    win: () => [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, 0.34, 'sine', 0.15, i * 0.08)),
    draw: () => { tone(440, 0.1, 'triangle', 0.13); tone(659.25, 0.16, 'sine', 0.14, 0.09); tone(880, 0.25, 'sine', 0.14, 0.18); }
  };

  // -------------------- 成就勋章存储 --------------------
  function readJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch { return fallback; }
  }
  function writeJson(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch {}
  }

  let activeRoot = null;
  let activeCtx = null;
  let activeTab = null;
  let scenery;
  const playing = id => activeTab === id && !document.hidden;
  const cleanups = [];

  function registerCleanup(fn) { cleanups.push(fn); }

  function unlockMedal(id) {
    const unlocked = new Set(readJson(STORE_MEDALS, []));
    if (unlocked.has(id)) return;
    unlocked.add(id);
    writeJson(STORE_MEDALS, [...unlocked]);
    renderMedalsBar();
    const def = MEDAL_DEFS.find((m) => m.id === id);
    if (def && activeCtx?.toast) {
      activeCtx.toast(`🏅 解锁游乐场勋章：${def.icon} ${def.label}！`);
    }
  }

  function renderMedalsBar() {
    if (!activeRoot) return;
    const listEl = activeRoot.querySelector('#lgMedalsList');
    const titleEl = activeRoot.querySelector('#lgMedalsCount');
    if (!listEl) return;
    const unlocked = new Set(readJson(STORE_MEDALS, []));
    scenery?.light(unlocked);
    if (titleEl) titleEl.textContent = `${unlocked.size} / ${MEDAL_DEFS.length}`;
    listEl.innerHTML = MEDAL_DEFS.map((m) => `
      <span class="lg-medal ${unlocked.has(m.id) ? 'unlocked' : ''}" aria-label="${esc(m.label)}，${unlocked.has(m.id) ? '已解锁' : '未解锁'}" title="${unlocked.has(m.id) ? '已解锁' : '游玩对应小游戏解锁'}">
        ${m.icon} ${esc(m.label)}
      </span>
    `).join('');
  }

  // -------------------- 拼豆工坊数据（6套 16x16 图纸 + 16色） --------------------
  const BEAD_PALETTE = [
    { id: 'B01', name: '曜石黑', hex: '#202629' },
    { id: 'B02', name: '冷墨灰', hex: '#4A585D' },
    { id: 'B03', name: '松针绿', hex: '#2D5A4C' },
    { id: 'B04', name: '雾松绿', hex: '#5F8D7E' },
    { id: 'B05', name: '浅雾绿', hex: '#A7C4BA' },
    { id: 'B06', name: '云雾灰', hex: '#DCE5E2' },
    { id: 'B07', name: '纯奶白', hex: '#F9FAF8' },
    { id: 'B08', name: '象牙肤', hex: '#F7DFCE' },
    { id: 'B09', name: '桃腮粉', hex: '#F2A7B3' },
    { id: 'B10', name: '冬莓红', hex: '#C24A56' },
    { id: 'B11', name: '浅青旗袍', hex: '#8AB7C9' },
    { id: 'B12', name: '晴空蓝', hex: '#4982A8' },
    { id: 'B13', name: '暖琥珀', hex: '#C98B4B' },
    { id: 'B14', name: '鹿角棕', hex: '#7E5238' },
    { id: 'B15', name: '奶油黄', hex: '#F3D98B' },
    { id: 'B16', name: '胡萝卜橙', hex: '#E57A44' }
  ];

  const HEX_KEYS = '0123456789abcdef';
  const BEAD_TEMPLATES = [
    {
      id: 'liao-glasses',
      name: '黑长直眼镜了了',
      desc: '黑长直呆毛 + 窄框眼镜 + 右眼下泪痣 + 松绿围巾',
      grid: [
        '.......00.......',
        '......0.........',
        '....00000000....',
        '...0000000000...',
        '..000000000000..',
        '..000777777000..',
        '..007777777700..',
        '..001117711100..',
        '..001017710100..',
        '..007877778000..',
        '..000779977000..',
        '..000077770000..',
        '..003332233300..',
        '..003443344300..',
        '..00.223322.00..',
        '.....22..22.....'
      ]
    },
    {
      id: 'post-rabbit',
      name: '四季白兔邮差',
      desc: '软垂白兔耳 + 窄框眼镜 + 眼下泪痣 + 怀抱来信',
      grid: [
        '....66....66....',
        '...686....686...',
        '...686....686...',
        '...686....686...',
        '...6666666666...',
        '..666666666666..',
        '..611166661116..',
        '..610166661016..',
        '..686669966086..',
        '...6666666666...',
        '....66333366....',
        '...6666666666...',
        '...6669669666...',
        '....66699666....',
        '....66....66....',
        '................'
      ]
    },
    {
      id: 'winter-antler',
      name: '冬日鹿角暖阳',
      desc: '冬雪限定封面：小鹿角发箍 + 暖冬红围巾',
      grid: [
        '..d..........d..',
        '..dd........dd..',
        '...d.d....d.d...',
        '....d000000d....',
        '...0000000000...',
        '..000077770000..',
        '..007777777700..',
        '..007077770700..',
        '..007877778000..',
        '..000779977000..',
        '..009999999900..',
        '..009699996900..',
        '..00.669966.00..',
        '.....666666.....',
        '.....66..66.....',
        '................'
      ]
    },
    {
      id: 'qipao-moon',
      name: '浅蓝旗袍白月光',
      desc: '春日清冷造型：浅青印花旗袍',
      grid: [
        '.....000000.....',
        '...0000000000...',
        '..000000000000..',
        '..000777777000..',
        '..007777777700..',
        '..007077770700..',
        '..007877778000..',
        '..000779977000..',
        '..0000a66a0000..',
        '..00.aabbaa.00..',
        '....aa6aa6aa....',
        '....aabbbbaa....',
        '....aa6aa6aa....',
        '.....aaaaaa.....',
        '.....aa..aa.....',
        '................'
      ]
    },
    {
      id: 'spider-fun',
      name: '蜘蛛侠整活战衣',
      desc: '上一秒白月光校花，下一秒蜘蛛侠整活出击！',
      grid: [
        '.....999999.....',
        '...9999999999...',
        '..999099990999..',
        '..999909909999..',
        '..990669966099..',
        '..990669966099..',
        '..999009900999..',
        '...9990990999...',
        '....99999999....',
        '...bb990099bb...',
        '..bbb999999bbb..',
        '..bb.999999.bb..',
        '.....bbbbbb.....',
        '....bb9999bb....',
        '....99....99....',
        '................'
      ]
    },
    {
      id: 'egg-zero',
      name: '蛋神 0 分彩蛋',
      desc: '“打几分？0 分！因为蛋神就是个 🥚！”',
      grid: [
        '......eeee......',
        '....ee6666ee....',
        '...e66666666e...',
        '..e6666666666e..',
        '..e6600660066e..',
        '..e6600660066e..',
        '..e6688668866e..',
        '..e6666006666e..',
        '..e6666666666e..',
        '...e66699666e...',
        '...ee696696ee...',
        '....e696696e....',
        '....ee6996ee....',
        '.....eeeeee.....',
        '.....cc..cc.....',
        '................'
      ]
    }
  ];

  // -------------------- 四季抽兔签（8款手绘兔兔表情包） --------------------
  const FORTUNES = [
    { id: 'moonlight', level: '上上签 · 白月光兔', title: '清冷心动', quote: '“这真的不是女明星吗？今天的好运断层领先！”', yi: '准点蹲晚间开播、拼一幅了了拼豆', ji: '提前下班、熬夜不睡', cap: '今天也是满分心动 ✨' },
    { id: 'carrot', level: '大吉 · 元气呆毛兔', title: '呆毛满电', quote: '“呆毛竖起来啦！今天不管做什么都会顺顺利利！”', yi: '吃顿好吃的、刷两段名场面切片', ji: '忘记喝水、垂头丧气', cap: '呆毛满电，好运贴贴！' },
    { id: 'singer', level: '上吉 · 水瓶座歌姬兔', title: '温柔晚安', quote: '“把初雪与松风寄给你，今天也要被歌声温柔治愈。”', yi: '听一遍《可惜我是水瓶座》与《找自己》', ji: '独自内耗、太晚休息', cap: '晚安，听首水瓶座吧 🎧' },
    { id: 'drool', level: '中吉 · 口水流流兔', title: '嘴角沾甜', quote: '“祝你天天开心了，口水流流了，哈哈！”', yi: '炫一支便利店甜筒、随身带小口水巾', ji: '饿着肚子看深夜泡面图', cap: '口水流流了，快递口水巾！' },
    { id: 'sleepy', level: '好运签 · 护肝晚安兔', title: '早睡早安', quote: '“慢一点也没关系，累了就歇，bb 记得好好睡觉。”', yi: '喝杯热牛奶、十一点前盖好小被子', ji: '通宵排位、反复刷手机', cap: '求你好好睡觉 Zzz' },
    { id: 'egg', level: '彩蛋签 · 蛋神0分兔', title: '高情商附体', quote: '“遇到难缠的小事，像给蛋神打 0 分一样优雅化解！”', yi: '去群里斗图、开怀大笑', ji: '轻信一看就不像好人的人', cap: '0 分！因为蛋神是个🥚' },
    { id: 'postman', level: '限定签 · 四季邮差兔', title: '鸿雁传书', quote: '“你寄出去的每一份温柔，都会在下一季收到回信。”', yi: '去应援墙留一封信、拆一封水友来信', ji: '把想说的话憋在心里', cap: '叮咚！四季来信送达 ✉️' },
    { id: 'sudi', level: '老板签 · 合同卡死兔', title: '稳稳锁死', quote: '“苏哥看了都说好——今天的好运直接给你卡死！”', yi: '冲一波排位连胜、打卡应援墙', ji: '迟到忘记敬礼', cap: '把好运合同卡死！🐮' }
  ];

  function buildRabbitSvg(typeId, size = 132) {
    const base = `
      <ellipse cx="70" cy="128" rx="34" ry="7" fill="rgba(72,46,40,0.12)"/>
      <path d="M51 44 C43 16 54 8 61 18 C64 25 61 37 58 46 Z" fill="#FFFFFF" stroke="#482E28" stroke-width="2.3" stroke-linejoin="round"/>
      <path d="M52 40 C48 23 54 16 57 23 C59 27 57 35 56 41 Z" fill="#F7BAC6"/>
      <path d="M89 44 C97 16 86 8 79 18 C76 25 79 37 82 46 Z" fill="#FFFFFF" stroke="#482E28" stroke-width="2.3" stroke-linejoin="round"/>
      <path d="M88 40 C92 23 86 16 83 23 C81 27 83 35 84 41 Z" fill="#F7BAC6"/>
      <ellipse cx="70" cy="76" rx="35" ry="30" fill="#FFFFFF" stroke="#482E28" stroke-width="2.3"/>
      <ellipse cx="70" cy="112" rx="23" ry="16" fill="#F5EDE6" stroke="#482E28" stroke-width="2.1"/>
      <ellipse cx="48" cy="83" rx="6.5" ry="3.8" fill="#F9A8B8" opacity="0.72"/>
      <ellipse cx="92" cy="83" rx="6.5" ry="3.8" fill="#F9A8B8" opacity="0.72"/>
      <circle cx="88.5" cy="84" r="1.4" fill="#2B2224"/>
    `;
    const body = {
      moonlight: `${base}<path d="M68 47 C64 34 78 31 80 39" fill="none" stroke="#482E28" stroke-width="2.5" stroke-linecap="round"/><circle cx="57" cy="75" r="4.2" fill="#2C1D19"/><circle cx="58.6" cy="73.5" r="1.5" fill="#FFF"/><circle cx="83" cy="75" r="4.2" fill="#2C1D19"/><circle cx="84.6" cy="73.5" r="1.5" fill="#FFF"/><rect x="47" y="69" width="19" height="11" rx="3" fill="rgba(239,207,186,0.22)" stroke="#482E28" stroke-width="1.8"/><rect x="74" y="69" width="19" height="11" rx="3" fill="rgba(239,207,186,0.22)" stroke="#482E28" stroke-width="1.8"/><line x1="66" y1="74" x2="74" y2="74" stroke="#482E28" stroke-width="1.8"/><path d="M65 86 Q70 91 75 86" fill="none" stroke="#482E28" stroke-width="2" stroke-linecap="round"/><text x="104" y="56" font-size="16">✨</text><text x="16" y="62" font-size="15">✌️</text>`,
      carrot: `${base}<path d="M70 46 L66 31 L74 33 L70 18" fill="none" stroke="#E57A44" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><path d="M53 75 L57 71 L61 75 L57 79 Z" fill="#B7443F"/><path d="M79 75 L83 71 L87 75 L83 79 Z" fill="#B7443F"/><path d="M64 85 Q70 93 76 85 Z" fill="#F28FA0" stroke="#482E28" stroke-width="1.5"/><path d="M56 108 L88 100 L78 122 Z" fill="#F28749" stroke="#482E28" stroke-width="1.8" stroke-linejoin="round"/><text x="16" y="54" font-size="15">⚡</text><text x="105" y="58" font-size="16">🥕</text>`,
      singer: `${base}<path d="M35 74 C35 42 105 42 105 74" fill="none" stroke="#B7443F" stroke-width="4" stroke-linecap="round"/><rect x="29" y="65" width="9" height="19" rx="4.5" fill="#E07A74" stroke="#482E28" stroke-width="1.8"/><rect x="102" y="65" width="9" height="19" rx="4.5" fill="#E07A74" stroke="#482E28" stroke-width="1.8"/><path d="M51 75 Q57 70 63 75" fill="none" stroke="#2C1D19" stroke-width="2.4" stroke-linecap="round"/><path d="M77 75 Q83 70 89 75" fill="none" stroke="#2C1D19" stroke-width="2.4" stroke-linecap="round"/><ellipse cx="70" cy="87" rx="4.2" ry="5.2" fill="#F28FA0" stroke="#482E28" stroke-width="1.6"/><rect x="82" y="102" width="5" height="18" rx="2" fill="#482E28" transform="rotate(24 84 111)"/><circle cx="89" cy="100" r="6" fill="#B7443F" stroke="#482E28" stroke-width="1.8"/><text x="14" y="50" font-size="15">🎵</text><text x="108" y="48" font-size="15">🎶</text>`,
      drool: `${base}<circle cx="57" cy="75" r="4.6" fill="#2C1D19"/><circle cx="58.8" cy="73.2" r="1.8" fill="#FFF"/><circle cx="83" cy="75" r="4.6" fill="#2C1D19"/><circle cx="84.8" cy="73.2" r="1.8" fill="#FFF"/><path d="M64 85 Q70 90 76 85" fill="none" stroke="#482E28" stroke-width="2" stroke-linecap="round"/><path d="M74 87 C77 92 77 97 74 99 C71 97 71 92 74 87 Z" fill="#9CE0F6" stroke="#459BB8" stroke-width="1.2"/><path d="M55 101 Q70 116 85 101 Q84 118 70 121 Q56 118 55 101 Z" fill="#EFD3C2" stroke="#482E28" stroke-width="1.8"/><text x="102" y="108" font-size="22">🍦</text><text x="16" y="58" font-size="15">🤤</text>`,
      sleepy: `${base}<path d="M51 76 Q57 81 63 76" fill="none" stroke="#2C1D19" stroke-width="2.3" stroke-linecap="round"/><path d="M77 76 Q83 81 89 76" fill="none" stroke="#2C1D19" stroke-width="2.3" stroke-linecap="round"/><circle cx="70" cy="87" r="2.8" fill="#F29AA8"/><path d="M36 106 Q70 96 104 106 L108 128 Q70 135 32 128 Z" fill="#B9575B" stroke="#482E28" stroke-width="2.2"/><path d="M40 107 Q70 100 100 107" fill="none" stroke="#FFF9F2" stroke-width="4" stroke-linecap="round"/><text x="100" y="52" font-size="14" font-weight="800" fill="#B7443F">Zzz</text><text x="16" y="54" font-size="16">🌙</text><text x="98" y="122" font-size="17">🥛</text>`,
      egg: `${base}<path d="M41 67 Q70 61 99 67 L96 81 Q70 76 44 81 Z" fill="#C84B5B" stroke="#482E28" stroke-width="1.8"/><path d="M49 71 L62 74 L52 78 Z" fill="#FFFFFF" stroke="#2C1D19" stroke-width="1.2"/><path d="M91 71 L78 74 L88 78 Z" fill="#FFFFFF" stroke="#2C1D19" stroke-width="1.2"/><path d="M63 87 Q71 92 78 85" fill="none" stroke="#482E28" stroke-width="2.1" stroke-linecap="round"/><rect x="84" y="96" width="38" height="24" rx="6" fill="#FFFFFF" stroke="#482E28" stroke-width="2"/><text x="103" y="112" text-anchor="middle" font-size="11" font-weight="800" fill="#B7443F">0分🥚</text><text x="16" y="58" font-size="15">😎</text>`,
      postman: `${base}<circle cx="57" cy="75" r="4.3" fill="#2C1D19"/><circle cx="58.6" cy="73.4" r="1.6" fill="#FFF"/><circle cx="83" cy="75" r="4.3" fill="#2C1D19"/><circle cx="84.6" cy="73.4" r="1.6" fill="#FFF"/><path d="M65 86 Q70 90 75 86" fill="none" stroke="#482E28" stroke-width="2" stroke-linecap="round"/><rect x="52" y="102" width="36" height="23" rx="4" fill="#FFFDF8" stroke="#B7443F" stroke-width="2"/><path d="M53 104 L70 116 L87 104" fill="none" stroke="#B7443F" stroke-width="1.8"/><circle cx="70" cy="114" r="2.8" fill="#CC5351"/><text x="15" y="54" font-size="16">✉️</text><text x="106" y="56" font-size="15">🌸</text>`,
      sudi: `${base}<path d="M50 72 L63 75 M90 72 L77 75" stroke="#482E28" stroke-width="2.2" stroke-linecap="round"/><circle cx="57" cy="77" r="3.8" fill="#2C1D19"/><circle cx="83" cy="77" r="3.8" fill="#2C1D19"/><path d="M64 87 Q70 91 76 87" fill="none" stroke="#482E28" stroke-width="2" stroke-linecap="round"/><rect x="82" y="95" width="44" height="24" rx="6" fill="#FFF8E8" stroke="#B7443F" stroke-width="2"/><text x="104" y="111" text-anchor="middle" font-size="10.5" font-weight="800" fill="#B7443F">卡合同!</text><text x="16" y="56" font-size="16">🐮</text>`
    };
    return `<svg viewBox="0 0 140 140" width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg">${body[typeId] || body.moonlight}</svg>`;
  }

  // -------------------- 12道老 i 了真题库 --------------------
  const QUIZ_BANK = [
    { q: '了了在虎牙直播的房间号是多少？', options: ['31460383', '31415926', '88480383', '5201314'], answer: 0, explain: '虎牙 31460383，老 i 了刻进 DNA 里的数字！' },
    { q: '佛山面试互动中，了了给 danking（蛋神）的颜值打了几分？', options: ['10 分满昏', '6 分及格', '0 分，因为蛋神就是个 🥚', '9.9 分差一点'], answer: 2, explain: '“0 分！因为蛋神就是个 🥚！”一战封神的高情商名场面。' },
    { q: '以下哪首歌是了了下播前清唱、让水友念念不忘的晚安曲？', options: ['《可惜我是水瓶座》', '《最炫民族风》', '《好汉歌》', '《孤勇者》'], answer: 0, explain: '下播清唱《可惜我是水瓶座》，清冷温柔直接拉满！' },
    { q: '除了《可惜我是水瓶座》，了了还曾在直播与车上献唱过哪两首歌？', options: ['《青藏高原》与《套马杆》', '陶喆《找自己》与《带我走》', '《两只老虎》与《小星星》', '《精忠报国》与《向天再借五百年》'], answer: 1, explain: 'B 站切片里还有她献唱的《找自己》和甜美车内版《带我走》！' },
    { q: '水友和蛋哥最常在直播间里操心叮嘱了了的一件事是？', options: ['快去买彩票', 'bb 求你好好睡觉，别通宵！', '少喝热水', '早点把眼镜摘了'], answer: 1, explain: '前期早起给车企播卖车、晚上熬夜播 CS2，全直播间都在劝她早点睡！' },
    { q: '扎啤哥凯文邀请了了去他直播间“上电视”时，了了的经典回复是？', options: ['好呀马上来！', '得加钱！', '这绝对不是好事，你一看就不像好人', '我要先问苏哥'], answer: 2, explain: '防备值瞬间拉满，把凯文直接整不会了哈哈！' },
    { q: '老板苏弟看完刚见了了时的切片后，放出的经典名言是？', options: ['赶紧放她提前下班', '我觉得了了有点好看了，我要把她合同卡死', '把她借给隔壁公会', '今天请大家喝扎啤'], answer: 1, explain: '苏哥直言像读书时暗恋的校花，还要把迟到敬礼开头循环一百遍！' },
    { q: '城南一看了了数据被震撼的那场经典直播，她的战绩大约是？', options: ['播 1 小时流水 100 块', '播 9.3 小时流水 9 万、5.1 万弹幕', '播 24 小时挂机睡觉', '只播了 10 分钟'], answer: 1, explain: '9.3 小时 9 万流水 + 5.1 万弹幕，实力与人气的双向奔赴！' },
    { q: '了了首播被直播间热情感动落泪时，水友们刷出的护短名句是？', options: ['了了落一滴泪，我屠一座牛棚', '快给我寄张纸巾', '老板再扣三天工资', '今天早点关播吧'], answer: 0, explain: '“了了落一滴泪，我屠一座牛棚”，i 了团魂拉满！' },
    { q: 'danking 深夜想加了了微信，结果发生了什么搞笑名场面？', options: ['手机没电关机了', '转个头回来一看人已经溜没了', '把苏哥微信发过去了', '二维码扫出个鸡蛋'], answer: 1, explain: '经典名场面：“想加了了微信，出来一看人没了！”' },
    { q: '了了所属的直播公会/传媒及粉丝牌名称分别是？', options: ['牛牛传媒 · 粉丝牌「i了」', '羊羊传媒 · 粉丝牌「冲了」', '兔兔传媒 · 粉丝牌「兔了」', '蛋蛋传媒 · 粉丝牌「圆了」'], answer: 0, explain: '牛牛传媒（水友戏称怪人协会）宝藏主播，粉丝牌「i了」。' },
    { q: '四季来信网站里，点击页面任意空白处弹出的可爱彩蛋小图标是？', options: ['小口水巾', '小足球', '小平底锅', '小闹钟'], answer: 0, explain: '呼应粉丝来信“祝你天天开心了，口水流流了，哈哈”，点哪都会蹦出一块小口水巾！' }
  ];

  // -------------------- 页面骨架渲染 --------------------
  // 五个座舱固定在轮缘上，流动灯光沿轨道行进，方便触摸和键盘选择。
  const rides = [
    ['beads', '拼豆工坊', '拼豆工坊 Pro', '#e29577', 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z'],
    ['fortune', '四季抽兔签', '四季抽兔签', '#dfa2af', 'M7 10C2 0 9-2 11 9h2c2-11 9-9 4 1 8 5 3 12-5 12S-1 15 7 10ZM9 14v1m6-1v1m-4 2 1 1 1-1'],
    ['sleep', '哄了了早睡', '哄了了早睡大作战', '#aa9dd9', 'M20 15A9 9 0 1 1 9 3a9 9 0 0 0 11 12ZM17 2v7m-3-3h6'],
    ['aim', '护肝靶场', 'CS2 护肝急停靶场', '#89c1c3', 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 1v6m0 10v6M1 12h6m10 0h6M10 12h4m-2-2v4'],
    ['quiz', '浓度测试', '老 i 了浓度测试', '#e7bc65', 'M1 9l11-6 11 6-11 6zM5 12v5q7 5 14 0v-5m3-2v7']
  ];

  function renderWheel() {
    const spokes = Array.from({length:20}, (_, i) => `
      <g transform="rotate(${18*i} 250 235)">
        <path d="M250 65V209M250 65l48 21-48-1-48 1Z" opacity=".6"/>
        <circle cx="250" cy="65" r="3" fill="currentColor"/>
      </g>`).join('');
    const cabins = rides.map(([id, name, title, tint, icon], i) => {
      const a = i * 2 * Math.PI / rides.length;
      return `<a class="park-cabin" href="#/games?play=${id}" aria-label="${title}"
          style="left:${50+34*Math.sin(a)}%;top:${47-34*Math.cos(a)}%;--car:${tint}">
        <svg viewBox="0 0 84 78" aria-hidden="true" stroke-linejoin="round" stroke-linecap="round">
          <path d="M42 4v10M36 8h12" fill="none" stroke="#ffdfa0" stroke-width="3"/>
          <path d="M11 28h62l-5 35q-1 8-26 8T16 63Z" fill="var(--car)" stroke="#ffe3ac" stroke-width="2"/>
          <path d="M16 29h52l-3 23q-23 6-46 0Z" fill="#fff1ce"/>
          <path d="M6 29Q42-6 78 29v4Q69 38 60 33Q51 38 42 33Q33 38 24 33Q15 38 6 33Z" fill="var(--car)" stroke="#ffe3ac" stroke-width="1.5"/>
          <path d="M42 12Q26 15 24 33Q33 38 42 33ZM42 12Q58 15 60 33Q69 38 78 33V29Q59 12 42 12Z" fill="#fff0cb" opacity=".84"/>
          <path d="M20 61q22 6 44 0" stroke="#fff3d4" stroke-width="1.6" fill="none"/>
          <path transform="translate(32 34) scale(.83)" d="${icon}" fill="none" stroke="#523c39" stroke-width="2.2"/>
        </svg><span>${name}</span></a>`;
    }).join('');
    return `<div class="park-wheel">
      <svg id="fair-rim" class="park-frame" viewBox="0 0 500 500" aria-hidden="true" stroke="currentColor" fill="none">
        <path d="M250 218 160 465h20l70-191 70 191h20Z" fill="#372a42" stroke-width="3"/>
        <path d="m169 462 81-224 81 224M213 379h74M202 410h96M181 451h138" stroke-width="2"/>
        <circle cx="250" cy="235" r="177" stroke-width="2"/><circle cx="250" cy="235" r="164" stroke-width="3"/>
        <circle cx="250" cy="235" r="150"/><circle cx="250" cy="235" r="130" opacity=".46"/>
        ${spokes}
        <circle class="park-lights" cx="250" cy="235" r="170" stroke="#ffefb9" stroke-width="4" stroke-dasharray=".5 12.85" stroke-linecap="round"/>
        <circle cx="250" cy="235" r="43" fill="var(--sky)" stroke-width="2"/>
        <circle cx="250" cy="235" r="37" stroke-dasharray="1 4" stroke-width="2"/>
        <path fill="#ffdd97" d="M250 206q2 27 28 29-26 2-28 29-2-27-28-29 26-2 28-29Z"/>
        <path d="m236 221 28 28m-28 0 28-28M143 467h214m-239 8h264" stroke-width="2"/>
      </svg>
      <svg class="fair-reflection" preserveAspectRatio="none" viewBox="0 0 500 500" aria-hidden="true"><use href="#fair-rim" width="500" height="500"/></svg>
      ${cabins}</div>`;
  }

  function renderPage() {
    return `
      <section class="lg-arcade" aria-label="了了互动游乐场">
        <div class="park-bar" hidden>
          <a href="#/games">← 返回摩天轮</a>
          <h2 tabindex="-1"></h2>
        </div>
        <button type="button" class="lg-sfx-btn" id="lgSfxToggle" aria-pressed="${sfxEnabled}">
          ${sfxEnabled ? '🔊 游戏音效开' : '🔇 游戏音效关'}
        </button>
        <div class="park-lobby" hidden>
          ${window.LiaoliaoPark.render()}
          <div class="park-intro">
            <span class="lg-kicker">✦　LIAOLIAO ARCADE　✦</span>
            <h2 tabindex="-1">知了游乐园</h2>
            <p>选一节座舱，开始游戏吧</p>
          </div>
          ${renderWheel()}
          <div class="lg-tabs" aria-label="游戏列表">
            ${rides.map(([id, , title]) => `<a class="lg-tab" href="#/games?play=${id}">${title}</a>`).join('')}
          </div>
          <div class="lg-badges-bar">
            <div class="lg-badges-title">我的勋章 <span id="lgMedalsCount">0 / ${MEDAL_DEFS.length}</span></div>
            <div class="lg-badges-list" id="lgMedalsList"></div>
            <button class="fair-replay" type="button" hidden>✦ 重看烟花秀</button>
          </div>
        </div>

        <!-- 1. 拼豆工坊 Pro -->
        <div class="lg-panel lg-pane" id="lg-pane-beads">
          <div class="lg-beads-grid">
            <div>
              <div class="lg-beads-head">
                <div>
                  <h3 id="lgBeadTitle">黑长直眼镜了了（16×16）</h3>
                  <p id="lgBeadDesc">黑长直呆毛 + 窄框眼镜 + 右眼下泪痣 + 松绿围巾</p>
                </div>
                <div class="lg-progress">
                  完成度 <strong id="lgBeadPct">0%</strong>
                  <div class="lg-progress-track"><div class="lg-progress-fill" id="lgBeadBar"></div></div>
                </div>
              </div>
              <div class="lg-canvas-box">
                <canvas class="lg-bead-canvas" id="lgBeadCanvas" width="480" height="480"></canvas>
                <div class="lg-iron-mask" id="lgIronMask" hidden>
                  <div class="lg-iron-badge">✨ 熨斗加热融豆定型中…</div>
                </div>
              </div>
              <div class="lg-btn-row">
                <button type="button" class="lg-mini-btn" id="lgBeadUndo" title="撤销 Ctrl+Z">↩ 撤销</button>
                <button type="button" class="lg-mini-btn" id="lgBeadRedo" title="重做 Ctrl+Y">↪ 重做</button>
                <button type="button" class="lg-mini-btn" id="lgBeadHint">💡 提示一颗</button>
                <button type="button" class="lg-mini-btn" id="lgBeadFill">⚡ 一键参考填满</button>
                <button type="button" class="lg-mini-btn primary" id="lgBeadIron">🔥 熨斗定型</button>
                <button type="button" class="lg-mini-btn" id="lgBeadExport">💾 导出成品 PNG</button>
                <button type="button" class="lg-mini-btn" id="lgBeadClear">🗑️ 清空</button>
              </div>
            </div>

            <aside>
              <div class="lg-side-sec">
                <h4>1. 选图纸 / 站内美照转拼豆</h4>
                <div class="lg-tpl-grid" id="lgTplList"></div>
                <div class="lg-photo-picks" id="lgSitePhotoPicks" hidden></div>
                <div class="lg-upload-row">
                  <label class="lg-upload-label">
                    <input type="file" id="lgBeadPhotoIn" accept="image/*" hidden>
                    📷 上传了了照片转图纸
                  </label>
                  <select class="lg-size-select" id="lgBeadGridSel" aria-label="照片转拼豆尺寸">
                    <option value="16">16×16 简约</option>
                    <option value="20" selected>20×20 标准</option>
                    <option value="24">24×24 精细</option>
                  </select>
                </div>
                <p class="lg-tip">点上方站内写真缩略图或传本地照片，自动量化为 16 色拼豆底图！</p>
              </div>

              <div class="lg-side-sec">
                <h4>2. 专业画笔与对照底图</h4>
                <div class="lg-tools-grid">
                  <button type="button" class="lg-tool-btn active" data-btool="paint">🖌️ 填豆</button>
                  <button type="button" class="lg-tool-btn" data-btool="bucket">🪣 填充</button>
                  <button type="button" class="lg-tool-btn" data-btool="erase">🧽 擦除</button>
                  <button type="button" class="lg-tool-btn" data-btool="pick">💧 取色</button>
                  <button type="button" class="lg-tool-btn" id="lgMirrorBtn">🪞 镜像关</button>
                  <button type="button" class="lg-tool-btn" id="lgGridLinesBtn">＃ 网格开</button>
                </div>
                <label class="lg-slider-row">
                  对照底图透明度：<strong id="lgGuideVal">35%</strong>
                  <input type="range" id="lgGuideSlider" min="0" max="85" value="35">
                </label>
              </div>

              <div class="lg-side-sec">
                <h4>3. 16色拼豆豆仓 <span id="lgCurBead" style="color:var(--accent)">B01 曜石黑</span></h4>
                <div class="lg-palette" id="lgPalette"></div>
                <div class="lg-usage" id="lgBeadUsage">点击画板开始放豆，这里实时统计每种色号用量~</div>
              </div>
            </aside>
          </div>
        </div>

        <!-- 2. 四季抽兔签 & 8 兔图鉴 -->
        <div class="lg-panel lg-pane" id="lg-pane-fortune">
          <div class="lg-fortune-layout">
            <div class="lg-cylinder" id="lgCylinder">
              <div class="lg-cyl-icon">🐇</div>
              <div class="lg-cyl-title">四季来信兔签筒</div>
              <p class="lg-tip" style="margin:0">共有 8 款不同手绘兔兔表情包，来集齐全部图鉴吧！</p>
              <button type="button" class="btn primary" id="lgDrawFortune" style="min-height:44px;font-size:15px;">摇一摇 · 抽今日兔签</button>
            </div>
            <div class="lg-fortune-card" id="lgFortuneResult">
              <span class="lg-kicker">DAILY RABBIT FORTUNE</span>
              <h3 style="margin:6px 0 8px;font-family:var(--serif)">点击左侧签筒，看看今天抽到哪只了了小兔~</h3>
              <p class="lg-tip">每支签都有专属可爱兔兔插画与宜忌文案，抽完可直接保存 PNG 发群里！</p>
            </div>
          </div>
          <div class="lg-dex">
            <div class="lg-dex-head">
              <strong>📚 萌兔签收集图鉴（<span id="lgDexCount">0 / 8</span>）</strong>
              <span class="lg-tip" style="margin:0">点击已解锁的小兔可随时重看与保存</span>
            </div>
            <div class="lg-dex-grid" id="lgDexGrid"></div>
          </div>
        </div>

        <!-- 3. 哄了了早睡大作战 -->
        <div class="lg-panel lg-pane" id="lg-pane-sleep">
          <div class="lg-sleep-top">
            <div>
              <h3 style="margin:0 0 4px;font-family:var(--serif)">🛏️ 哄了了早睡大作战（45秒护肝）</h3>
              <p class="lg-tip" style="margin:0">点击 🥛热牛奶 / 🌙拉窗帘 / 🎵晚安曲 / 🧸抱枕 攒满 100% 困意，随手关掉 💻熬夜弹窗，千万别点 ☕冰美式！</p>
            </div>
            <div class="lg-sleep-meter">
              <div style="display:flex;justify-content:space-between;font-size:13px;">
                <span>困意值 <strong id="lgSleepPct" style="color:var(--accent)">20%</strong></span>
                <span>剩余时间 <strong id="lgSleepTime">45s</strong></span>
              </div>
              <div class="lg-progress-track"><div class="lg-progress-fill" id="lgSleepBar" style="width:20%"></div></div>
            </div>
          </div>
          <div class="lg-sleep-arena" id="lgSleepArena">
            <div class="lg-sleep-character" id="lgSleepChar">
              <div class="lg-sleep-status-bubble" id="lgSleepBubble">还不想睡，再和 i 了聊五分钟~</div>
              <div id="lgSleepSvgHost">${buildRabbitSvg('moonlight', 102)}</div>
            </div>
            <div class="lg-overlay" id="lgSleepOverlay">
              <h4 id="lgSleepEndTitle">bb 我只求你好好睡觉！</h4>
              <p id="lgSleepEndDesc">帮熬夜开播的小兔了了凑满 100% 困意，成功哄睡即可解锁「护肝哄睡大师」勋章！</p>
              <button type="button" class="btn primary" id="lgSleepStartBtn" style="min-height:44px;font-size:15px;">🌙 开始哄睡挑战</button>
            </div>
          </div>
        </div>

        <!-- 4. CS2 护肝急停靶场 -->
        <div class="lg-panel lg-pane" id="lg-pane-aim">
          <div class="lg-aim-top">
            <div>
              <h3 style="margin:0 0 4px;font-family:var(--serif)">🎯 CS2 护肝急停靶场</h3>
              <p class="lg-tip" style="margin:0">点射 🥕胡萝卜(+10)、✉️来信(+15)、🥚0分蛋神(+20)、🥛热牛奶(+25)、🐮苏哥金靶(+30)，避开 ⏰熬夜(-20)！</p>
            </div>
            <div class="lg-hud">
              <div class="lg-stat"><span>倒计时</span><strong id="lgAimTime">30s</strong></div>
              <div class="lg-stat"><span>得分</span><strong id="lgAimScore">0</strong></div>
              <div class="lg-stat"><span>连击</span><strong id="lgAimCombo">x0</strong></div>
              <div class="lg-stat"><span>命中率</span><strong id="lgAimAcc">100%</strong></div>
            </div>
          </div>
          <div class="lg-btn-row" style="margin-bottom:12px" id="lgAimDiffs">
            <button type="button" class="lg-diff-btn" data-diff="easy">🌿 休闲养生 (35s)</button>
            <button type="button" class="lg-diff-btn active" data-diff="normal">🎯 标准排位 (30s)</button>
            <button type="button" class="lg-diff-btn" data-diff="hard">🔥 牛牛魔王 (25s)</button>
          </div>
          <div class="lg-aim-arena" id="lgAimArena">
            <div class="lg-overlay" id="lgAimOverlay">
              <h4 id="lgAimTitle">准备好测试你的 i 了急停枪法了吗？</h4>
              <p id="lgAimDesc">准星已就绪！单局拿到 300 分以上即可解锁「大地球枪男」勋章。</p>
              <button type="button" class="btn primary" id="lgAimStartBtn" style="min-height:44px;font-size:15px;">🎯 开始急停点射</button>
            </div>
          </div>
          <div class="lg-board" id="lgAimBoard"></div>
        </div>

        <!-- 5. 老 i 了浓度测试 -->
        <div class="lg-panel lg-pane" id="lg-pane-quiz">
          <div class="lg-quiz-wrap" id="lgQuizBox"></div>
        </div>
      </section>
    `;
  }

  // ==================== 模块 1：拼豆工坊 Pro 逻辑 ====================
  function setupBeadStudio(root, ctx) {
    const canvas = root.querySelector('#lgBeadCanvas');
    const c2d = canvas.getContext('2d');
    const ironMask = root.querySelector('#lgIronMask');
    ironMask.hidden = true;

    let size = 16;
    let refGrid = [];
    let userGrid = [];
    let undoStack = [];
    let redoStack = [];
    let colorIdx = 0;
    let tool = 'paint';
    let mirror = false;
    let showGridLines = true;
    let guideAlpha = 0.35;
    let ironed = false;
    let drawing = false;
    let strokeSaved = false;

    const empty = (n) => Array.from({ length: n }, () => Array(n).fill(-1));
    const clone = (g) => g.map((r) => r.slice());

    function pushUndo() {
      undoStack.push(clone(userGrid));
      if (undoStack.length > 40) undoStack.shift();
      redoStack = [];
    }

    function hexRgb(hex) {
      const v = parseInt(hex.slice(1), 16);
      return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
    }

    function nearestColor(r, g, b) {
      let best = 0, minD = Infinity;
      for (let i = 0; i < BEAD_PALETTE.length; i++) {
        const [pr, pg, pb] = hexRgb(BEAD_PALETTE[i].hex);
        const d = (r - pr) ** 2 * 0.3 + (g - pg) ** 2 * 0.59 + (b - pb) ** 2 * 0.11;
        if (d < minD) { minD = d; best = i; }
      }
      return best;
    }

    function drawBead(cx, cy, r, hex, melted) {
      c2d.save();
      if (melted) {
        const s = r * 2.02;
        c2d.beginPath();
        if (c2d.roundRect) c2d.roundRect(cx - s / 2, cy - s / 2, s, s, r * 0.42);
        else c2d.rect(cx - s / 2, cy - s / 2, s, s);
        c2d.fillStyle = hex;
        c2d.fill();
        c2d.fillStyle = 'rgba(255,255,255,0.22)';
        c2d.beginPath();
        c2d.arc(cx - r * 0.25, cy - r * 0.25, r * 0.26, 0, Math.PI * 2);
        c2d.fill();
      } else {
        c2d.beginPath();
        c2d.arc(cx, cy, r * 0.9, 0, Math.PI * 2);
        c2d.fillStyle = hex;
        c2d.fill();
        c2d.lineWidth = Math.max(1, r * 0.13);
        c2d.strokeStyle = 'rgba(0,0,0,0.16)';
        c2d.stroke();
        c2d.beginPath();
        c2d.arc(cx, cy, r * 0.66, -Math.PI * 0.85, -Math.PI * 0.25);
        c2d.strokeStyle = 'rgba(255,255,255,0.46)';
        c2d.lineWidth = Math.max(1.1, r * 0.15);
        c2d.lineCap = 'round';
        c2d.stroke();
        c2d.beginPath();
        c2d.arc(cx, cy, r * 0.27, 0, Math.PI * 2);
        c2d.fillStyle = 'rgba(248,244,238,0.88)';
        c2d.fill();
      }
      c2d.restore();
    }

    function renderBoard() {
      const W = canvas.width;
      const cell = W / size;
      c2d.clearRect(0, 0, W, W);
      c2d.fillStyle = ironed ? '#fffefa' : '#f2ede6';
      c2d.fillRect(0, 0, W, W);

      if (showGridLines && !ironed) {
        c2d.strokeStyle = 'rgba(88,58,43,0.1)';
        c2d.lineWidth = 1;
        for (let i = 1; i < size; i++) {
          const p = Math.round(i * cell) + 0.5;
          c2d.beginPath(); c2d.moveTo(p, 0); c2d.lineTo(p, W); c2d.stroke();
          c2d.beginPath(); c2d.moveTo(0, p); c2d.lineTo(W, p); c2d.stroke();
        }
      }

      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const cx = x * cell + cell / 2;
          const cy = y * cell + cell / 2;
          if (!ironed) {
            c2d.beginPath();
            c2d.arc(cx, cy, Math.max(1.3, cell * 0.09), 0, Math.PI * 2);
            c2d.fillStyle = 'rgba(88,58,43,0.18)';
            c2d.fill();
          }
          const rIdx = refGrid[y]?.[x] ?? -1;
          if (rIdx >= 0 && userGrid[y][x] < 0 && guideAlpha > 0 && !ironed) {
            c2d.save();
            c2d.globalAlpha = guideAlpha;
            c2d.beginPath();
            c2d.arc(cx, cy, cell * 0.4, 0, Math.PI * 2);
            c2d.fillStyle = BEAD_PALETTE[rIdx].hex;
            c2d.fill();
            c2d.restore();
          }
          const uIdx = userGrid[y][x];
          if (uIdx >= 0) drawBead(cx, cy, cell * 0.46, BEAD_PALETTE[uIdx].hex, ironed);
        }
      }
    }

    function updateProgress() {
      let totalRef = 0, matched = 0, placed = 0;
      const counts = {};
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const u = userGrid[y][x];
          if (u >= 0) { placed++; counts[u] = (counts[u] || 0) + 1; }
          if (refGrid[y][x] >= 0) { totalRef++; if (u === refGrid[y][x]) matched++; }
        }
      }
      const pct = totalRef > 0 ? Math.round((matched / totalRef) * 100) : Math.min(100, Math.round((placed / (size * size)) * 100));
      root.querySelector('#lgBeadPct').textContent = `${pct}%（${placed} 颗）`;
      root.querySelector('#lgBeadBar').style.width = `${pct}%`;
      const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
      root.querySelector('#lgBeadUsage').textContent = entries.length
        ? '已用豆色：' + entries.map(([i, n]) => `${BEAD_PALETTE[i].id}×${n}`).join(' · ')
        : '点击画板开始放豆，这里实时统计每种色号用量~';
    }

    function loadTpl(tpl) {
      size = tpl.grid.length;
      refGrid = tpl.grid.map((row) => row.split('').map((c) => (c === '.' ? -1 : HEX_KEYS.indexOf(c))));
      userGrid = empty(size);
      undoStack = [];
      redoStack = [];
      ironed = false;
      root.querySelector('#lgBeadTitle').textContent = `${tpl.name}（${size}×${size}）`;
      root.querySelector('#lgBeadDesc').textContent = tpl.desc;
      root.querySelectorAll('.lg-tpl-btn').forEach((b) => b.classList.toggle('active', b.dataset.tpl === tpl.id));
      renderBoard();
      updateProgress();
    }

    function loadImageAsBeads(src, title) {
      const targetSize = Number(root.querySelector('#lgBeadGridSel').value) || 20;
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        const off = document.createElement('canvas');
        off.width = targetSize;
        off.height = targetSize;
        const octx = off.getContext('2d');
        const s = Math.min(img.width, img.height);
        octx.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, targetSize, targetSize);
        let data;
        try { data = octx.getImageData(0, 0, targetSize, targetSize).data; }
        catch {
          ctx.toast('该图片因跨域策略无法采样，可点「上传了了照片转图纸」选择本地图片');
          return;
        }
        size = targetSize;
        refGrid = empty(size);
        userGrid = empty(size);
        undoStack = [];
        redoStack = [];
        for (let y = 0; y < size; y++) {
          for (let x = 0; x < size; x++) {
            const idx = (y * size + x) * 4;
            refGrid[y][x] = data[idx + 3] < 40 ? -1 : nearestColor(data[idx], data[idx + 1], data[idx + 2]);
          }
        }
        ironed = false;
        root.querySelector('#lgBeadTitle').textContent = `${title}（${size}×${size} 照片转制）`;
        root.querySelector('#lgBeadDesc').textContent = '已自动量化为 16 色拼豆底图，可照着填豆或点「一键参考填满」后二次创作！';
        root.querySelectorAll('.lg-tpl-btn').forEach((b) => b.classList.remove('active'));
        renderBoard();
        updateProgress();
        ctx.toast(`已生成 ${size}×${size} 拼豆图纸！`);
      };
      img.onerror = () => ctx.toast('照片加载失败，请重试或上传本地图片');
      img.src = src;
    }

    function floodFill(sx, sy, targetColor, newColor) {
      if (targetColor === newColor) return;
      const q = [[sx, sy]];
      const visited = new Set();
      while (q.length) {
        const [x, y] = q.shift();
        const k = y * size + x;
        if (x < 0 || y < 0 || x >= size || y >= size || visited.has(k)) continue;
        if (userGrid[y][x] !== targetColor) continue;
        visited.add(k);
        userGrid[y][x] = newColor;
        q.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
      }
    }

    function selectColor(i) {
      colorIdx = i;
      const c = BEAD_PALETTE[i];
      root.querySelector('#lgCurBead').textContent = `${c.id} ${c.name}`;
      root.querySelectorAll('.lg-swatch').forEach((el, idx) => el.classList.toggle('active', idx === i));
    }

    function setTool(t) {
      tool = t;
      root.querySelectorAll('[data-btool]').forEach((b) => b.classList.toggle('active', b.dataset.btool === t));
    }

    function applyAt(e) {
      const rect = canvas.getBoundingClientRect();
      const pt = e.touches ? e.touches[0] : e;
      const x = Math.floor(((pt.clientX - rect.left) / rect.width) * size);
      const y = Math.floor(((pt.clientY - rect.top) / rect.height) * size);
      if (x < 0 || y < 0 || x >= size || y >= size) return;

      if (tool === 'pick') {
        const picked = userGrid[y][x] >= 0 ? userGrid[y][x] : refGrid[y][x];
        if (picked >= 0) { selectColor(picked); setTool('paint'); }
        return;
      }

      ironed = false;
      if (tool === 'bucket') {
        pushUndo();
        floodFill(x, y, userGrid[y][x], colorIdx);
        SFX.pop(colorIdx);
        renderBoard();
        updateProgress();
        return;
      }

      const nextVal = tool === 'erase' ? -1 : colorIdx;
      const targets = [[x, y]];
      if (mirror) targets.push([size - 1 - x, y]);
      let changed = false;
      for (const [tx, ty] of targets) {
        if (userGrid[ty][tx] !== nextVal) {
          if (!strokeSaved) { pushUndo(); strokeSaved = true; }
          userGrid[ty][tx] = nextVal;
          changed = true;
        }
      }
      if (changed) {
        if (tool === 'erase') SFX.erase(); else SFX.pop(colorIdx);
        renderBoard();
        updateProgress();
      }
    }

    // 渲染图纸按钮 & 站内写真缩略图
    const tplWrap = root.querySelector('#lgTplList');
    tplWrap.innerHTML = BEAD_TEMPLATES.map((t) => `<button type="button" class="lg-tpl-btn" data-tpl="${t.id}">${esc(t.name)}</button>`).join('');
    tplWrap.addEventListener('click', (e) => {
      const b = e.target.closest('.lg-tpl-btn');
      if (!b) return;
      const tpl = BEAD_TEMPLATES.find((t) => t.id === b.dataset.tpl);
      if (tpl) loadTpl(tpl);
    });

    const wallpapers = window.collection98?.catalog.map(([id, title]) => ({
      title, image_url: '/stars/liaoliao/media/folio/' + id + '-s.webp'
    })) || ctx.data?.wallpapers || [];
    const pickWrap = root.querySelector('#lgSitePhotoPicks');
    if (wallpapers.length) {
      pickWrap.hidden = false;
      pickWrap.innerHTML = wallpapers.map((w) => `
        <button type="button" class="lg-photo-pick" data-src="${esc(w.image_url)}" data-title="${esc(w.title || '站内写真')}" title="点此将「${esc(w.title || '站内写真')}」转为拼豆图纸">
          <img src="${esc(w.image_url)}" alt="${esc(w.title || '')}" loading="lazy">
        </button>
      `).join('');
      pickWrap.addEventListener('click', (e) => {
        const b = e.target.closest('.lg-photo-pick');
        if (b) loadImageAsBeads(b.dataset.src, b.dataset.title);
      });
    }

    // 渲染色盘
    const palEl = root.querySelector('#lgPalette');
    palEl.innerHTML = BEAD_PALETTE.map((c, i) => `
      <button type="button" class="lg-swatch ${i === 0 ? 'active' : ''}" data-cidx="${i}" title="${c.id} ${c.name}">
        <span class="lg-bead-dot" style="background:${c.hex}"></span><span>${c.id}</span>
      </button>
    `).join('');
    palEl.addEventListener('click', (e) => {
      const sw = e.target.closest('.lg-swatch');
      if (!sw) return;
      selectColor(Number(sw.dataset.cidx));
      if (tool === 'erase') setTool('paint');
    });

    root.querySelectorAll('[data-btool]').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.btool)));

    const mirrorBtn = root.querySelector('#lgMirrorBtn');
    mirrorBtn.addEventListener('click', () => {
      mirror = !mirror;
      mirrorBtn.classList.toggle('active', mirror);
      mirrorBtn.textContent = mirror ? '🪞 镜像开' : '🪞 镜像关';
    });

    const gridBtn = root.querySelector('#lgGridLinesBtn');
    gridBtn.classList.add('active');
    gridBtn.addEventListener('click', () => {
      showGridLines = !showGridLines;
      gridBtn.classList.toggle('active', showGridLines);
      gridBtn.textContent = showGridLines ? '＃ 网格开' : '＃ 网格关';
      renderBoard();
    });

    const slider = root.querySelector('#lgGuideSlider');
    slider.addEventListener('input', () => {
      guideAlpha = Number(slider.value) / 100;
      root.querySelector('#lgGuideVal').textContent = `${slider.value}%`;
      renderBoard();
    });

    const onUp = () => { drawing = false; strokeSaved = false; };
    canvas.addEventListener('mousedown', (e) => { drawing = true; strokeSaved = false; applyAt(e); });
    canvas.addEventListener('mousemove', (e) => { if (drawing && tool !== 'bucket') applyAt(e); });
    canvas.addEventListener('touchstart', (e) => { e.preventDefault(); drawing = true; strokeSaved = false; applyAt(e); }, { passive: false });
    canvas.addEventListener('touchmove', (e) => { e.preventDefault(); if (drawing && tool !== 'bucket') applyAt(e); }, { passive: false });
    window.addEventListener('mouseup', onUp);
    window.addEventListener('touchend', onUp);

    function doUndo() {
      if (!undoStack.length) { ctx.toast('已经撤回到最初状态啦~'); return; }
      redoStack.push(clone(userGrid));
      userGrid = undoStack.pop();
      ironed = false;
      SFX.erase();
      renderBoard();
      updateProgress();
    }
    function doRedo() {
      if (!redoStack.length) { ctx.toast('没有可重做的步骤啦~'); return; }
      undoStack.push(clone(userGrid));
      userGrid = redoStack.pop();
      ironed = false;
      SFX.pop(2);
      renderBoard();
      updateProgress();
    }

    const onKey = (e) => {
      if (activeTab !== 'beads' || e.target.closest('input, textarea, [contenteditable], dialog')) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); doUndo(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); doRedo(); }
    };
    window.addEventListener('keydown', onKey);
    registerCleanup(() => {
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('touchend', onUp);
      window.removeEventListener('keydown', onKey);
    });

    root.querySelector('#lgBeadUndo').addEventListener('click', doUndo);
    root.querySelector('#lgBeadRedo').addEventListener('click', doRedo);

    root.querySelector('#lgBeadHint').addEventListener('click', () => {
      const miss = [];
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        if (refGrid[y][x] >= 0 && userGrid[y][x] !== refGrid[y][x]) miss.push([x, y, refGrid[y][x]]);
      }
      if (!miss.length) { ctx.toast('已经拼完啦，快点「熨斗定型」！'); return; }
      pushUndo();
      const [x, y, c] = miss[Math.floor(Math.random() * miss.length)];
      userGrid[y][x] = c;
      selectColor(c);
      SFX.pop(c);
      renderBoard();
      updateProgress();
    });

    root.querySelector('#lgBeadFill').addEventListener('click', () => {
      pushUndo();
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        if (refGrid[y][x] >= 0) userGrid[y][x] = refGrid[y][x];
      }
      ironed = false;
      SFX.win();
      renderBoard();
      updateProgress();
      ctx.toast('已按参考底图填满，可以继续自由改色或熨斗定型~');
    });

    root.querySelector('#lgBeadIron').addEventListener('click', () => {
      let placed = 0;
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (userGrid[y][x] >= 0) placed++;
      if (placed < 8) { ctx.toast('再多放几颗豆子再熨斗定型吧~'); return; }
      ironMask.hidden = false;
      SFX.win();
      const t = setTimeout(() => {
        ironed = true;
        ironMask.hidden = true;
        renderBoard();
        unlockMedal('beads');
        ctx.toast('✨ 熨斗定型完成！点击导出 PNG 保存你的专属拼豆挂件~');
      }, 650);
      registerCleanup(() => clearTimeout(t));
    });

    root.querySelector('#lgBeadExport').addEventListener('click', () => {
      const style = getComputedStyle(root);
      const accent = style.getPropertyValue('--accent').trim() || '#b7443f';
      const paper = style.getPropertyValue('--paper').trim() || '#fffaf2';
      const out = document.createElement('canvas');
      out.width = 560; out.height = 630;
      const octx = out.getContext('2d');
      octx.fillStyle = paper;
      octx.fillRect(0, 0, 560, 630);
      octx.strokeStyle = accent;
      octx.lineWidth = 5;
      octx.strokeRect(14, 14, 532, 602);
      octx.drawImage(canvas, 40, 40, 480, 480);
      octx.fillStyle = accent;
      octx.textAlign = 'center';
      octx.font = 'bold 22px serif';
      octx.fillText('了了 · 四季来信拼豆工坊', 280, 562);
      octx.fillStyle = '#775f57';
      octx.font = '14px sans-serif';
      octx.fillText('虎牙 31460383 · i 了应援站', 280, 590);
      const a = document.createElement('a');
      a.download = `liaoliao-beads-${Date.now()}.png`;
      a.href = out.toDataURL('image/png');
      a.click();
      ctx.toast('已导出拼豆作品 PNG！');
    });

    root.querySelector('#lgBeadClear').addEventListener('click', () => {
      pushUndo();
      userGrid = empty(size);
      ironed = false;
      renderBoard();
      updateProgress();
    });

    root.querySelector('#lgBeadPhotoIn').addEventListener('change', (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = () => loadImageAsBeads(r.result, f.name.replace(/\.[^.]+$/, '').slice(0, 18));
      r.readAsDataURL(f);
      e.target.value = '';
    });

    loadTpl(BEAD_TEMPLATES[0]);
  }

  // ==================== 模块 2：四季抽兔签 + 8 兔图鉴 ====================
  function setupFortune(root, ctx) {
    const cyl = root.querySelector('#lgCylinder');
    const res = root.querySelector('#lgFortuneResult');
    const dexGrid = root.querySelector('#lgDexGrid');
    const dexCount = root.querySelector('#lgDexCount');

    function exportCard(pick, svgStr) {
      const style = getComputedStyle(root);
      const accent = style.getPropertyValue('--accent').trim() || '#b7443f';
      const paper = style.getPropertyValue('--paper').trim() || '#fffaf2';
      const c = document.createElement('canvas');
      c.width = 560; c.height = 660;
      const g = c.getContext('2d');
      g.fillStyle = paper; g.fillRect(0, 0, 560, 660);
      g.fillStyle = '#fffefa'; g.fillRect(20, 20, 520, 620);
      g.strokeStyle = accent; g.lineWidth = 4; g.strokeRect(20, 20, 520, 620);
      const img = new Image();
      img.onload = () => {
        g.drawImage(img, 180, 52, 200, 200);
        g.textAlign = 'center';
        g.fillStyle = accent; g.font = 'bold 18px sans-serif'; g.fillText(pick.level, 280, 290);
        g.fillStyle = '#482e28'; g.font = 'bold 34px serif'; g.fillText(`「${pick.title}」`, 280, 344);
        g.fillStyle = accent; g.font = '18px sans-serif'; g.fillText(pick.cap, 280, 392);
        g.fillStyle = '#775f57'; g.font = '16px sans-serif';
        g.fillText(`宜：${pick.yi}`, 280, 456);
        g.fillText(`忌：${pick.ji}`, 280, 492);
        g.font = '14px sans-serif'; g.fillText('了了 · 四季来信｜虎牙 31460383 萌兔签', 280, 588);
        const a = document.createElement('a');
        a.download = `liaoliao-rabbit-${pick.id}.png`;
        a.href = c.toDataURL('image/png');
        a.click();
        ctx.toast('已保存兔兔签表情包 PNG！');
      };
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgStr);
    }

    function showPick(pick) {
      const svgStr = buildRabbitSvg(pick.id, 134);
      res.innerHTML = `
        <div class="lg-fortune-body">
          <div class="lg-rabbit-frame">${svgStr}<span class="lg-rabbit-cap">${esc(pick.cap)}</span></div>
          <div>
            <span class="lg-kicker">${esc(pick.level)}</span>
            <h3 style="margin:4px 0 8px;font:700 24px/1.3 var(--serif)">「${esc(pick.title)}」</h3>
            <p style="margin:0;color:var(--accent);font-size:15px;line-height:1.65">${esc(pick.quote)}</p>
            <div class="lg-yiji">
              <div><strong style="color:var(--accent)">🌿 今日宜</strong><div style="margin-top:4px">${esc(pick.yi)}</div></div>
              <div><strong style="color:#a3431a">🌙 今日忌</strong><div style="margin-top:4px">${esc(pick.ji)}</div></div>
            </div>
            <div class="lg-btn-row" style="margin-top:12px;justify-content:flex-end">
              <button type="button" class="lg-mini-btn" id="lgSaveFortune">💾 保存这张兔兔签 PNG</button>
            </div>
          </div>
        </div>
      `;
      res.querySelector('#lgSaveFortune').addEventListener('click', () => exportCard(pick, svgStr));
    }

    function renderDex() {
      const seen = new Set(readJson(STORE_DEX, []));
      dexCount.textContent = `${seen.size} / ${FORTUNES.length}`;
      dexGrid.innerHTML = FORTUNES.map((f) => {
        const ok = seen.has(f.id);
        return `
          <button type="button" class="lg-dex-slot ${ok ? 'unlocked' : 'locked'}" data-dex="${f.id}" ${ok ? '' : 'disabled'}>
            ${ok ? buildRabbitSvg(f.id, 52) : '<span style="font-size:26px;line-height:52px">❔</span>'}
            <span>${ok ? esc(f.title) : '未解锁'}</span>
          </button>
        `;
      }).join('');
    }

    dexGrid.addEventListener('click', (e) => {
      const b = e.target.closest('[data-dex]');
      if (!b || b.disabled) return;
      const pick = FORTUNES.find((f) => f.id === b.dataset.dex);
      if (pick) showPick(pick);
    });

    root.querySelector('#lgDrawFortune').addEventListener('click', () => {
      cyl.classList.remove('shaking');
      void cyl.offsetWidth;
      cyl.classList.add('shaking');
      SFX.draw();
      const pick = FORTUNES[Math.floor(Math.random() * FORTUNES.length)];
      const t = setTimeout(() => {
        const seen = new Set(readJson(STORE_DEX, []));
        seen.add(pick.id);
        writeJson(STORE_DEX, [...seen]);
        if (seen.size >= 4) unlockMedal('dex4');
        if (seen.size >= FORTUNES.length) unlockMedal('dex8');
        renderDex();
        showPick(pick);
      }, 320);
      registerCleanup(() => clearTimeout(t));
    });

    renderDex();
  }

  // ==================== 模块 3：哄了了早睡大作战（全新原创护肝游戏） ====================
  function setupSleepGame(root, ctx) {
    const arena = root.querySelector('#lgSleepArena');
    const overlay = root.querySelector('#lgSleepOverlay');
    const pctEl = root.querySelector('#lgSleepPct');
    const barEl = root.querySelector('#lgSleepBar');
    const timeEl = root.querySelector('#lgSleepTime');
    const bubbleEl = root.querySelector('#lgSleepBubble');
    const svgHost = root.querySelector('#lgSleepSvgHost');

    let running = false;
    let sleepVal = 20;
    let timeLeft = 45;
    let tickT = null;
    let spawnT = null;

    const SLEEP_ITEMS = [
      { icon: '🥛', label: '热牛奶 +12', kind: 'good', delta: 12, msg: '暖呼呼的牛奶好舒服~' },
      { icon: '🌙', label: '拉窗帘 +10', kind: 'good', delta: 10, msg: '房间暗下来有点困啦…' },
      { icon: '🎵', label: '水瓶座 +14', kind: 'good', delta: 14, msg: '哼着歌眼皮开始打架了~' },
      { icon: '🧸', label: '兔抱枕 +11', kind: 'good', delta: 11, msg: '抱着软软的枕头好安心！' },
      { icon: '🧻', label: '小口水巾 +9', kind: 'good', delta: 9, msg: '擦擦嘴角准备睡觉觉~' },
      { icon: '💻', label: '关CS2 +7', kind: 'disturb', delta: 7, msg: '好吧好吧，明天再打排位！' },
      { icon: '🐮', label: '婉拒查房 +8', kind: 'disturb', delta: 8, msg: '苏哥晚安，今晚准点下班啦~' },
      { icon: '☕', label: '冰美式 -15', kind: 'trap', delta: -15, msg: '糟了喝到咖啡，精神抖擞了！！' }
    ];

    let expression;
    function updateHud() {
      sleepVal = Math.max(0, Math.min(100, sleepVal));
      pctEl.textContent = `${sleepVal}%`;
      barEl.style.width = `${sleepVal}%`;
      timeEl.textContent = `${timeLeft}s`;
      const next = sleepVal >= 75 ? 'sleepy' : sleepVal >= 45 ? 'singer' : 'moonlight';
      if (next !== expression) {
        expression = next;
        svgHost.innerHTML = buildRabbitSvg(expression, 102);
      }
    }

    function stop(won) {
      running = false;
      clearInterval(tickT);
      clearInterval(spawnT);
      arena.querySelectorAll('.lg-sleep-item, .lg-pop-score').forEach((n) => n.remove());
      overlay.hidden = false;
      if (won) {
        SFX.win();
        unlockMedal('sleep');
        const grade = timeLeft >= 20 ? 'S 级哄睡大师 🏆' : timeLeft >= 10 ? 'A 级护肝守护神 ✨' : 'B 级贴心晚安使 🌙';
        root.querySelector('#lgSleepEndTitle').textContent = `哄睡成功！${grade}`;
        root.querySelector('#lgSleepEndDesc').textContent = `还剩 ${timeLeft} 秒就让小兔了了乖乖入睡，今晚全直播间护肝达标！`;
        bubbleEl.textContent = 'Zzz… 晚安 i 了们，梦里见 🌙';
      } else {
        SFX.bad();
        root.querySelector('#lgSleepEndTitle').textContent = `差一点点！（困意 ${sleepVal}%）`;
        root.querySelector('#lgSleepEndDesc').textContent = '冰美式太提神啦！再试一次，记得避开咖啡多递热牛奶和晚安曲~';
      }
      root.querySelector('#lgSleepStartBtn').textContent = '🌙 再哄一次';
    }

    function spawn() {
      if (!running) return;
      const spec = SLEEP_ITEMS[Math.floor(Math.random() * SLEEP_ITEMS.length)];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `lg-sleep-item ${spec.kind}`;
      btn.innerHTML = `<span>${spec.icon}</span><small>${spec.label}</small>`;
      const maxX = Math.max(20, arena.clientWidth - 108);
      const maxY = Math.max(20, arena.clientHeight - 185);
      btn.style.left = `${12 + Math.random() * maxX}px`;
      btn.style.top = `${14 + Math.random() * maxY}px`;

      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!running) return;
        sleepVal += spec.delta;
        bubbleEl.textContent = spec.msg;
        if (spec.kind === 'trap') SFX.bad(); else SFX.good();
        const pop = document.createElement('span');
        pop.className = 'lg-pop-score';
        pop.style.left = btn.style.left;
        pop.style.top = btn.style.top;
        pop.style.color = spec.kind === 'trap' ? '#ff9aa5' : '#9ff0c4';
        pop.textContent = spec.delta > 0 ? `+${spec.delta}% 困意` : `${spec.delta}% 清醒!`;
        arena.append(pop);
        setTimeout(() => pop.remove(), 650);
        btn.remove();
        updateHud();
        if (sleepVal >= 100) stop(true);
      });

      arena.append(btn);
      setTimeout(() => {
        if (btn.isConnected && running && playing('sleep') && spec.kind === 'disturb') {
          sleepVal = Math.max(0, sleepVal - 4);
          updateHud();
        }
        btn.remove();
      }, 2100);
    }

    root.querySelector('#lgSleepStartBtn').addEventListener('click', () => {
      arena.querySelectorAll('.lg-sleep-item, .lg-pop-score').forEach((n) => n.remove());
      overlay.hidden = true;
      running = true;
      sleepVal = 20;
      timeLeft = 45;
      bubbleEl.textContent = '还不想睡，再播十分钟嘛~';
      updateHud();
      spawn();
      spawnT = setInterval(() => { if (playing('sleep')) spawn(); }, 760);
      tickT = setInterval(() => {
        if (!playing('sleep')) return;
        timeLeft--;
        updateHud();
        if (timeLeft <= 0) stop(false);
      }, 1000);
    });

    registerCleanup(() => {
      running = false;
      clearInterval(tickT);
      clearInterval(spawnT);
    });
  }

  // ==================== 模块 4：CS2 护肝急停靶场（3难度 + 排行榜） ====================
  function setupAimGame(root) {
    const arena = root.querySelector('#lgAimArena');
    const overlay = root.querySelector('#lgAimOverlay');
    const boardEl = root.querySelector('#lgAimBoard');
    const DIFFS = {
      easy: { time: 35, spawnMs: 820, lifeMs: 1700, size: 70, label: '休闲' },
      normal: { time: 30, spawnMs: 630, lifeMs: 1420, size: 64, label: '标准' },
      hard: { time: 25, spawnMs: 470, lifeMs: 1120, size: 54, label: '魔王' }
    };
    const TARGETS = [
      { icon: '🥕', label: '+10', pts: 10, pop: '+10' },
      { icon: '✉️', label: '+15', pts: 15, pop: '+15' },
      { icon: '🥚', label: '0分+20', pts: 20, pop: '0分蛋神 +20' },
      { icon: '🥛', label: '+25', pts: 25, pop: '护肝 +25' },
      { icon: '🐮', label: '苏哥+30', pts: 30, gold: true, pop: '合同卡死 +30!' },
      { icon: '⏰', label: '熬夜-20', pts: -20, bad: true, pop: '-20 别熬夜!' }
    ];

    let diff = 'normal';
    let running = false;
    let score = 0, combo = 0, hits = 0, shots = 0, left = 30;
    let tickT = null, spawnT = null;

    function renderBoard() {
      const list = readJson(STORE_AIM_BOARD, []);
      boardEl.innerHTML = list.length
        ? '<span>🏆 本机 Top 5 战绩：</span>' + list.map((r, i) => `<span class="lg-board-pill">#${i + 1} ${esc(r.score)}分 (${esc(r.diff)} · ${esc(r.acc)}%)</span>`).join('')
        : '<span>🏆 暂无历史记录，打一局留个战绩吧~</span>';
    }

    function hud() {
      root.querySelector('#lgAimTime').textContent = `${left}s`;
      root.querySelector('#lgAimScore').textContent = score;
      root.querySelector('#lgAimCombo').textContent = `x${combo}`;
      const acc = shots ? Math.round((hits / shots) * 100) : 100;
      root.querySelector('#lgAimAcc').textContent = `${acc}%`;
    }

    function finish() {
      running = false;
      clearInterval(tickT);
      clearInterval(spawnT);
      arena.querySelectorAll('.lg-target').forEach((n) => n.remove());
      const acc = shots ? Math.round((hits / shots) * 100) : 100;
      if (score >= 300) unlockMedal('aim');
      const board = readJson(STORE_AIM_BOARD, []);
      board.push({ score, acc, diff: DIFFS[diff].label });
      board.sort((a, b) => b.score - a.score);
      writeJson(STORE_AIM_BOARD, board.slice(0, 5));
      renderBoard();

      let rank = '白银养生兔';
      if (score >= 460) rank = '大地球护肝神枪手 🏆';
      else if (score >= 300) rank = '老鹰急停大师 🎯';
      else if (score >= 160) rank = '黄金准星 i 了 ✨';
      root.querySelector('#lgAimTitle').textContent = `${score} 分 · ${rank}`;
      root.querySelector('#lgAimDesc').textContent = `难度：${DIFFS[diff].label} ｜ 命中率 ${acc}% ｜ 练完枪晚间记得去 31460383 看了了实战！`;
      root.querySelector('#lgAimStartBtn').textContent = '🎯 再来一局';
      overlay.hidden = false;
    }

    function spawn() {
      if (!running) return;
      const cfg = DIFFS[diff];
      const spec = TARGETS[Math.floor(Math.random() * TARGETS.length)];
      const el = document.createElement('button');
      el.type = 'button';
      el.className = `lg-target ${spec.bad ? 'bad' : ''} ${spec.gold ? 'gold' : ''}`;
      el.style.width = `${cfg.size}px`;
      el.style.height = `${cfg.size}px`;
      el.innerHTML = `<span>${spec.icon}</span><small>${spec.label}</small>`;
      const maxX = Math.max(16, arena.clientWidth - cfg.size - 16);
      const maxY = Math.max(16, arena.clientHeight - cfg.size - 16);
      el.style.left = `${8 + Math.random() * maxX}px`;
      el.style.top = `${8 + Math.random() * maxY}px`;

      el.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!running) return;
        shots++;
        if (spec.bad) {
          combo = 0;
          score = Math.max(0, score + spec.pts);
          SFX.bad();
        } else {
          hits++;
          combo++;
          score += spec.pts + Math.min(15, Math.floor(combo / 3) * 5);
          SFX.good();
        }
        const pop = document.createElement('span');
        pop.className = 'lg-pop-score';
        pop.style.left = el.style.left;
        pop.style.top = el.style.top;
        pop.style.color = spec.bad ? '#c84b61' : (spec.gold ? '#b57b14' : '#14734b');
        pop.textContent = spec.pop;
        arena.append(pop);
        setTimeout(() => pop.remove(), 650);
        el.remove();
        hud();
      });
      arena.append(el);
      setTimeout(() => el.remove(), cfg.lifeMs);
    }

    arena.addEventListener('click', () => {
      if (!running) return;
      shots++;
      combo = 0;
      hud();
    });

    root.querySelector('#lgAimDiffs').addEventListener('click', (e) => {
      const b = e.target.closest('[data-diff]');
      if (!b || running) return;
      diff = b.dataset.diff;
      root.querySelectorAll('[data-diff]').forEach((x) => x.classList.toggle('active', x === b));
      left = DIFFS[diff].time;
      hud();
    });

    root.querySelector('#lgAimStartBtn').addEventListener('click', () => {
      const cfg = DIFFS[diff];
      arena.querySelectorAll('.lg-target, .lg-pop-score').forEach((n) => n.remove());
      overlay.hidden = true;
      running = true;
      score = 0; combo = 0; hits = 0; shots = 0; left = cfg.time;
      hud();
      spawn();
      spawnT = setInterval(() => { if (playing('aim')) spawn(); }, cfg.spawnMs);
      tickT = setInterval(() => {
        if (!playing('aim')) return;
        left--;
        hud();
        if (left <= 0) finish();
      }, 1000);
    });

    registerCleanup(() => {
      running = false;
      clearInterval(tickT);
      clearInterval(spawnT);
    });

    renderBoard();
    hud();
  }

  // ==================== 模块 5：老 i 了浓度测试（12题 + 双模式 + 证书PNG） ====================
  function setupQuiz(root, ctx) {
    const box = root.querySelector('#lgQuizBox');
    let questions = [];
    let idx = 0, score = 0, answered = false, timed = false, timeLeft = 60, timer = null;

    function clearT() { clearInterval(timer); timer = null; }
    registerCleanup(clearT);

    function exportCert(pct, rank, sc, tot) {
      const style = getComputedStyle(root);
      const accent = style.getPropertyValue('--accent').trim() || '#b7443f';
      const paper = style.getPropertyValue('--paper').trim() || '#fffaf2';
      const c = document.createElement('canvas');
      c.width = 680; c.height = 420;
      const g = c.getContext('2d');
      g.fillStyle = paper; g.fillRect(0, 0, 680, 420);
      g.fillStyle = '#fffefa'; g.fillRect(24, 24, 632, 372);
      g.strokeStyle = accent; g.lineWidth = 4; g.strokeRect(24, 24, 632, 372);
      g.strokeRect(34, 34, 612, 352);
      g.textAlign = 'center';
      g.fillStyle = accent; g.font = 'bold 15px Georgia, serif'; g.fillText('LIAOLIAO · FOUR SEASONS LETTERS · ROOM 31460383', 340, 82);
      g.font = 'bold 34px serif'; g.fillText('老 i 了 浓 度 鉴 定 证 书', 340, 140);
      g.font = 'bold 54px sans-serif'; g.fillText(`${pct}%`, 340, 222);
      g.fillStyle = '#482e28'; g.font = 'bold 26px serif'; g.fillText(`认证称号：${rank}`, 340, 278);
      g.fillStyle = '#775f57'; g.font = '16px sans-serif';
      g.fillText(`成绩：答对 ${sc} / ${tot} 题 · 四季白兔邮差盖章认证 🐇`, 340, 326);
      g.fillText(`发证日期：${new Date().toLocaleDateString('zh-CN')}`, 340, 356);
      const a = document.createElement('a');
      a.download = `i-liao-cert-${pct}.png`;
      a.href = c.toDataURL('image/png');
      a.click();
      ctx.toast('已导出《老 i 了浓度鉴定证书》PNG！');
    }

    function renderStart() {
      clearT();
      box.innerHTML = `
        <div style="text-align:center;padding:12px 0">
          <span class="lg-kicker">i-LIAO QUIZ · 12 题真题库</span>
          <h3 style="margin:6px 0 10px;font:700 24px/1.35 var(--serif)">测测你的老 i 了浓度有多高？</h3>
          <p class="lg-tip" style="max-width:500px;margin:0 auto 20px">涵盖 31460383、蛋神 0 分、苏哥卡合同、唱歌切片与护肝名场面，答对 85% 以上解锁「十级老i了」勋章并可导出专属鉴定证书！</p>
          <div class="lg-btn-row" style="justify-content:center">
            <button type="button" class="btn primary" id="lgQuizNormal" style="min-height:44px;font-size:15px;">🎓 休闲抽题（8 题）</button>
            <button type="button" class="btn" id="lgQuizSpeed" style="min-height:44px;font-size:15px;">⚡ 极速全题（12 题 / 60s）</button>
          </div>
        </div>
      `;
      box.querySelector('#lgQuizNormal').addEventListener('click', () => start(false));
      box.querySelector('#lgQuizSpeed').addEventListener('click', () => start(true));
    }

    function start(isSpeed) {
      timed = isSpeed;
      const shuffled = [...QUIZ_BANK].sort(() => Math.random() - 0.5);
      questions = isSpeed ? shuffled : shuffled.slice(0, 8);
      idx = 0; score = 0; timeLeft = 60;
      clearT();
      if (timed) {
        timer = setInterval(() => {
          if (!playing('quiz')) return;
          timeLeft--;
          const tEl = box.querySelector('#lgQuizTimer');
          if (tEl) tEl.textContent = `⏱️ ${timeLeft}s`;
          if (timeLeft <= 0) { clearT(); renderResult(); }
        }, 1000);
      }
      renderQuestion();
    }

    function renderResult() {
      clearT();
      const pct = Math.round((score / questions.length) * 100);
      if (pct >= 85) unlockMedal('quiz');
      let rank = '萌新入坑小兔';
      let note = '欢迎加入 i 了大家庭！去名场面和认识了了逛一圈，下次稳拿满分~';
      if (pct >= 90) { rank = '十级至尊老 i 了'; note = '每个名场面都刻进 DNA 啦，你绝对是牛牛宇宙核心守护！'; }
      else if (pct >= 65) { rank = '四季高阶守护兔'; note = '对直播间非常熟悉，差一点点就能拿满级称号~'; }
      box.innerHTML = `
        <div class="lg-cert">
          <span class="lg-kicker">OFFICIAL i-LIAO CERTIFICATE</span>
          <h3 style="margin:6px 0;font:700 24px/1.3 var(--serif)">《老 i 了浓度鉴定证书》</h3>
          <div style="font-size:38px;font-weight:800;color:var(--accent);margin:8px 0">${pct}% · ${esc(rank)}</div>
          <p style="margin:0;color:var(--muted)">答对 ${score} / ${questions.length} 题 — ${esc(note)}</p>
        </div>
        <div class="lg-btn-row" style="justify-content:center">
          <button type="button" class="btn primary" id="lgQuizCert" style="min-height:44px;font-size:15px;">💾 导出鉴定证书 PNG</button>
          <button type="button" class="btn" id="lgQuizRetry" style="min-height:44px;font-size:15px;">↻ 再测一次</button>
        </div>
      `;
      box.querySelector('#lgQuizCert').addEventListener('click', () => exportCert(pct, rank, score, questions.length));
      box.querySelector('#lgQuizRetry').addEventListener('click', renderStart);
    }

    function renderQuestion() {
      if (idx >= questions.length) return renderResult();
      const item = questions[idx];
      answered = false;
      box.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px;flex-wrap:wrap">
          <span class="lg-kicker" style="margin:0">QUESTION ${idx + 1} / ${questions.length}</span>
          <span style="font-size:13px;color:var(--accent);font-weight:600">
            已答对 ${score} 题 ${timed ? `<span id="lgQuizTimer" style="margin-left:8px">⏱️ ${timeLeft}s</span>` : ''}
          </span>
        </div>
        <h3 style="margin:0 0 16px;font:700 19px/1.45 var(--serif)">${esc(item.q)}</h3>
        <div id="lgQuizOpts">
          ${item.options.map((o, i) => `<button type="button" class="lg-quiz-opt" data-opt="${i}">${String.fromCharCode(65 + i)}. ${esc(o)}</button>`).join('')}
        </div>
        <div id="lgQuizFb"></div>
      `;
      box.querySelectorAll('.lg-quiz-opt').forEach((b) => {
        b.addEventListener('click', () => {
          if (answered) return;
          answered = true;
          const pick = Number(b.dataset.opt);
          const ok = pick === item.answer;
          if (ok) { score++; b.classList.add('correct'); SFX.good(); }
          else {
            b.classList.add('wrong');
            box.querySelector(`[data-opt="${item.answer}"]`).classList.add('correct');
            SFX.bad();
          }
          box.querySelectorAll('.lg-quiz-opt').forEach((x) => { x.disabled = true; });
          box.querySelector('#lgQuizFb').innerHTML = `
            <div class="lg-quiz-explain">${ok ? '✅ 回答正确！' : '💡 差一点点！'} ${esc(item.explain)}</div>
            <button type="button" class="lg-mini-btn primary" id="lgQuizNext">${idx === questions.length - 1 ? '查看鉴定证书 →' : '下一题 →'}</button>
          `;
          box.querySelector('#lgQuizNext').addEventListener('click', () => { idx++; renderQuestion(); });
        });
      });
    }

    renderStart();
  }

  // -------------------- 生命周期挂载与清理 --------------------
  function destroy() {
    while (cleanups.length) {
      try { cleanups.pop()(); } catch {}
    }
    activeRoot = null;
    activeTab = null;
    activeCtx = null;
  }

  function navigate() {
    if (!activeRoot) return;
    const id = new URLSearchParams(location.hash.split('?')[1]).get('play');
    const ride = rides.find(([key]) => key === id);
    activeTab = ride?.[0] || null;
    const lobby = activeRoot.querySelector('.park-lobby');
    const bar = activeRoot.querySelector('.park-bar');
    lobby.hidden = !!ride;
    scenery?.activate();
    bar.hidden = !ride;
    if (ride) bar.querySelector('h2').textContent = ride[2];
    activeRoot.querySelectorAll('.lg-pane').forEach(p => {
      p.classList.toggle('active', p.id === 'lg-pane-' + activeTab);
    });
    (ride ? bar : lobby).querySelector('h2').focus({ preventScroll:true });
  }

  function mount(container, ctx) {
    destroy();
    activeRoot = container;
    activeCtx = ctx;
    scenery = window.LiaoliaoPark.setup(container.querySelector('.park-lobby'));
    registerCleanup(() => {
      scenery.destroy();
      scenery = null;
    });
    renderMedalsBar();

    const sfxBtn = container.querySelector('#lgSfxToggle');
    sfxBtn.addEventListener('click', () => {
      sfxEnabled = !sfxEnabled;
      try { localStorage.setItem(STORE_SFX, sfxEnabled ? '1' : '0'); } catch {}
      sfxBtn.setAttribute('aria-pressed', String(sfxEnabled));
      sfxBtn.textContent = sfxEnabled ? '🔊 游戏音效开' : '🔇 游戏音效关';
      if (sfxEnabled) SFX.pop(3);
    });

    setupBeadStudio(container, activeCtx);
    setupFortune(container, activeCtx);
    setupSleepGame(container, activeCtx);
    setupAimGame(container, activeCtx);
    setupQuiz(container, activeCtx);
    navigate();
  }

  const entry = document.querySelector('.park-entry');
  // 只加速轮圈和座舱，始终保留链接原生跳转、键盘激活及新标签页操作。
  function spinUp(e) {
    if (e.button || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey ||
        matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const wheels = entry.querySelector('svg').getAnimations?.({ subtree:true })
      .filter(a => a.animationName === 'park-turn');
    if (!wheels?.length) return;
    wheels.forEach(a => a.updatePlaybackRate?.(32));
    setTimeout(() => wheels.forEach(a => a.updatePlaybackRate?.(1)), 350);
  }
  entry.addEventListener('pointerdown', spinUp);
  entry.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.repeat) spinUp(e);
  });

  window.LiaoliaoGames = { renderPage, mount, navigate, destroy };
})();
