/* =========================================================
   Kpop 认脸 · app.js
   练习（间隔重复）+ 排位赛（20 题 / 8 秒）+ 战绩 + 分享图
   ========================================================= */
(function () {
  'use strict';

  // ---------- 常量 ----------
  const STORE_KEY = 'kpopface_v1';
  const RANK_TOTAL = 20;
  const RANK_TIME = 8000;          // 每题 8 秒
  const RANK_URL = 'https://deeereeek0505-a11y.github.io/kpop-face/';
  const LV = ['新', '学习中', '熟悉', '已掌握'];
  const LV_WEIGHT = [10, 5, 2, 0.5];

  // ---------- 数据 ----------
  const DATA = window.MEMBERS_DATA;
  const MEMBERS = DATA.members;
  const GROUPS = DATA.groups.slice();
  const BY_ID = Object.fromEntries(MEMBERS.map(m => [m.id, m]));
  const BY_GROUP = {};
  MEMBERS.forEach(m => (BY_GROUP[m.group] = BY_GROUP[m.group] || []).push(m));
  // 代际：GENS 来自 build_data.py 的代际表（[{gen, groups}]，顺序即页面顺序，团名按表内顺序）；
  // GEN_NAME 只管显示文案；BY_GEN 由成员的 gen 字段数出来，用于算每代人数与掌握度
  const GENS = DATA.gens;
  const GEN_NAME = ['', '一代', '二代', '三代', '四代', '五代', '六代'];
  const BY_GEN = {};
  MEMBERS.forEach(m => (BY_GEN[m.gen] = BY_GEN[m.gen] || []).push(m));

  // ---------- 状态 ----------
  let S = loadState();
  let currentView = 'home';
  let session = null;    // 练习会话
  let rank = null;       // 排位赛会话

  function loadState() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) { /* ignore */ }
    return { players: [], current: null, data: {} };
  }
  function save() { localStorage.setItem(STORE_KEY, JSON.stringify(S)); }
  function ensurePlayer() {
    if (!S.players.length) {
      const p = { id: 'p' + Date.now(), name: '我', created: Date.now() };
      S.players.push(p); S.current = p.id; S.data[p.id] = { progress: {}, hooks: {}, ranks: [] };
      save();
    }
    if (!S.data[S.current]) S.data[S.current] = { progress: {}, hooks: {}, ranks: [] };
  }
  ensurePlayer();
  const curPlayer = () => S.players.find(p => p.id === S.current) || S.players[0];
  const PD = () => S.data[S.current];
  const dayKey = () => new Date().toDateString();

  // ---------- 工具 ----------
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1));[a[i], a[j]] = [a[j], a[i]]; } return a; };
  const sample = (a, n) => shuffle(a).slice(0, n);
  const vibrate = ms => { if (navigator.vibrate) try { navigator.vibrate(ms); } catch (e) {} };
  const fmtDate = ts => { const d = new Date(ts); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const displayName = m => (m.stage && m.stage !== m.name) ? m.stage : m.name;
  const fullName = m => (m.stage && m.stage !== m.name) ? `${m.stage} · ${m.name}` : m.name;
  // 团名统一用全角括号跟在名字后面；凡是大字显示艺名的地方，小字一律是「中文名（团名）」
  const groupTag = m => esc(`（${m.group}）`);
  const subText = m => (m.stage !== m.name ? m.name : '') + `（${m.group}）`;
  // 4 个选项的统一画法（练习与排位共用）：艺名 + 中文名 + （团名）
  const optionsHtml = options => options.map(o =>
    `<button class="opt" data-id="${o.id}"><span>${esc(o.stage)}</span>${o.stage !== o.name ? `<span class="st">${esc(o.name)}</span>` : ''}<span class="grp">${groupTag(o)}</span></button>`
  ).join('');
  const lvOf = id => { const p = PD().progress[id]; return p ? p.l : 0; };

  function weightedPick(cands, weightFn) {
    const ws = cands.map(weightFn);
    const sum = ws.reduce((a, b) => a + b, 0);
    let r = Math.random() * sum;
    for (let i = 0; i < cands.length; i++) { r -= ws[i]; if (r <= 0) return cands[i]; }
    return cands[cands.length - 1];
  }

  // ---------- 图标 ----------
  const ICONS = {
    home: '<svg viewBox="0 0 24 24"><path d="M3 11.5 12 4l9 7.5"/><path d="M5 10v10h14V10"/><path d="M10 20v-5h4v5"/></svg>',
    pencil: '<svg viewBox="0 0 24 24"><path d="M4 20l4-1L19 8l-3-3L5 16l-1 4z"/><path d="M14 7l3 3"/></svg>',
    trophy: '<svg viewBox="0 0 24 24"><path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4"/><path d="M12 13v3M9 20h6M10 16h4v4h-4z"/></svg>',
    chart: '<svg viewBox="0 0 24 24"><path d="M5 20V12M12 20V6M19 20v-5"/></svg>',
    book: '<svg viewBox="0 0 24 24"><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19a2 2 0 0 1 2-2h13"/></svg>',
    note: '<svg viewBox="0 0 24 24"><path d="M9 18V5l10-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/></svg>',
  };
  const HEART_PATH = 'M12 21s-7.5-4.6-9.6-9.2C.8 8.2 2.6 4.5 6.2 4.5c2.1 0 3.6 1.1 4.4 2.6.2.3.9.3 1.1 0 .8-1.5 2.3-2.6 4.4-2.6 3.6 0 5.4 3.7 3.8 7.3C19.5 16.4 12 21 12 21z';

  // =========================================================
  //  背景音乐：默认关闭，顶栏右上角开关，贯穿整个应用
  // =========================================================
  //  · 浏览器规定「用户没点过屏幕就不许自动出声」，所以开关状态不记忆，每次打开都是关的。
  //  · 整个应用是单页、切页不刷新，一个循环播放的音频元素就能从头放到尾；音频只创建一次，不跟页面重画。
  //  · 答题页顶栏隐藏时音乐照常播放，只是暂时点不到开关（退出答题页即可关）。
  const BGM_SRC = 'audio/bgm.mp3';
  let bgm = null;            // 第一次点开才创建并加载，不拖慢首屏
  let musicOn = false;
  let musicReq = 0;          // 请求序号：快速连点时只认最后一次
  function setMusic(on) {
    const req = ++musicReq;
    if (!on) { if (bgm) bgm.pause(); musicOn = false; syncMusicBtn(); return; }
    if (!bgm) { bgm = new Audio(BGM_SRC); bgm.loop = true; }
    bgm.play()
      .then(() => { if (req !== musicReq) return; musicOn = true; syncMusicBtn(); })
      .catch(() => { if (req !== musicReq) return; musicOn = false; syncMusicBtn(); toast('没能播放，再点一次试试'); });
  }
  // 顶栏里的音符按钮；每次重画顶栏后由 syncMusicBtn 按当前状态上色
  const musicBtnHtml = () => `<button class="music-btn ${musicOn ? 'on' : ''}" id="musicBtn" aria-pressed="${musicOn}" aria-label="${musicOn ? '关闭背景音乐' : '打开背景音乐'}">${ICONS.note}</button>`;
  function bindMusicBtn() { const b = $('#musicBtn'); if (b) b.onclick = () => { hideMusicHint(); setMusic(!musicOn); }; }
  function syncMusicBtn() {
    const b = $('#musicBtn'); if (!b) return;
    b.classList.toggle('on', musicOn); b.setAttribute('aria-pressed', musicOn);
    b.setAttribute('aria-label', musicOn ? '关闭背景音乐' : '打开背景音乐');
  }
  // 首页一次性提示（每台设备只提醒一次）：在顶栏一行、音符按钮左侧停 3 秒；点气泡 = 直接开音乐
  let hintTimer = null;
  function scheduleMusicHint() {
    hideMusicHint();
    hintTimer = setTimeout(() => { hintTimer = null; showMusicHint(); }, 400);   // 等首页画面落定再冒出来
  }
  function showMusicHint() {
    if (S.musicHint || musicOn) return;
    S.musicHint = true; save();
    const h = document.createElement('button');
    h.className = 'music-hint'; h.id = 'musicHint';
    h.innerHTML = '<span class="arw"></span>♪ 开背景音乐';
    h.onclick = () => { hideMusicHint(); setMusic(true); };
    document.body.appendChild(h);
    // 贴着音符按钮左侧、与它垂直居中（玩家名长短不固定，位置必须现量，不能写死）
    const b = $('#musicBtn');
    if (b) {
      const rb = b.getBoundingClientRect(), rh = h.getBoundingClientRect();
      h.style.top = (rb.top + rb.height / 2 - rh.height / 2) + 'px';
      h.style.right = (window.innerWidth - rb.left + 8) + 'px';
    }
    hintTimer = setTimeout(hideMusicHint, 3000);
  }
  function hideMusicHint() {
    if (hintTimer) { clearTimeout(hintTimer); hintTimer = null; }
    $$('.music-hint').forEach(h => h.remove());
  }

  // ---------- 布局：顶栏 + 底部导航 ----------
  const TABS = [
    { id: 'home', name: '首页', icon: ICONS.home },
    { id: 'practice', name: '练习', icon: ICONS.pencil },
    { id: 'rank', name: '排位赛', icon: ICONS.trophy },
    { id: 'stats', name: '战绩', icon: ICONS.chart },
    { id: 'dex', name: '图鉴', icon: ICONS.book },
  ];

  function renderTopbar(view) {
    const tb = $('#topbar');
    if (view === 'quiz' || view === 'rankQuiz') { tb.innerHTML = ''; return; }
    const p = curPlayer();
    tb.innerHTML = `
      <div class="top-right">
        ${musicBtnHtml()}
        <button class="player-chip" id="playerChip"><span class="ava">${esc(p.name.slice(0, 1))}</span>${esc(p.name)}<span class="caret">▾</span></button>
      </div>`;
    bindMusicBtn();
    $('#playerChip').onclick = openPlayerModal;
  }

  function renderTabbar(view) {
    const tb = $('#tabbar');
    const hide = (view === 'quiz' || view === 'rankQuiz');
    tb.style.display = hide ? 'none' : '';
    tb.innerHTML = TABS.map(t => `<button class="tab ${view === t.id ? 'active' : ''} ${hide ? 'hidden' : ''}" data-tab="${t.id}">${t.icon}<span>${t.name}</span></button>`).join('');
    $$('[data-tab]', tb).forEach(b => b.onclick = () => {
      if (b.dataset.tab === 'practice') { go('practiceSetup'); } else { go(b.dataset.tab); }
    });
  }

  function go(view) {
    if (view !== 'quiz' && view !== 'rankQuiz') leaveQuiz();   // 离开答题页：停倒计时、取消还没执行的翻页
    hideMusicHint();                                            // 换页就收起音乐提示气泡（首页会在 bindHome 里重新安排）
    currentView = view;
    document.body.classList.toggle('home-view', view === 'home');                       // 首页有独立的视觉节奏，不影响其他视图
    document.body.classList.toggle('in-quiz', view === 'quiz' || view === 'rankQuiz');   // 答题页用一屏固定布局（见 styles.css）
    renderTopbar(view);
    renderTabbar(view === 'practiceSetup' ? 'practice' : view);
    const v = $('#view');
    v.scrollTop = 0;
    switch (view) {
      case 'home': v.innerHTML = viewHome(); bindHome(); break;
      case 'practiceSetup': v.innerHTML = viewPracticeSetup(); bindPracticeSetup(); break;
      case 'quiz':
        if (!session || !session.current) return go('home');    // 没有进行中的练习就不该停在这页
        v.innerHTML = viewQuiz(); bindQuiz(); break;
      case 'rank': v.innerHTML = viewRankStart(); bindRankStart(); break;
      case 'rankQuiz':
        if (!rank || !rank.current) return go('rank');
        v.innerHTML = viewRankQuiz(); bindRankQuiz(); break;
      case 'rankResult':
        if (!rank || !rank.result) return go('rank');
        v.innerHTML = viewRankResult(); bindRankResult(); break;
      case 'stats': v.innerHTML = viewStats(); bindStats(); break;
      case 'dex': v.innerHTML = viewDex(); bindDex(); break;
    }
  }
  // 答题页之外的地方一律视为「离开」：倒计时停掉、答对/答错后尚未执行的翻页取消
  function leaveQuiz() {
    if (session && session.nextTimer) { clearTimeout(session.nextTimer); session.nextTimer = null; }
    stopTimer();
    if (rank && rank.nextTimer) { clearTimeout(rank.nextTimer); rank.nextTimer = null; }
  }

  // =========================================================
  //  首页
  // =========================================================
  function viewHome() {
    const pd = PD();
    const total = MEMBERS.length;
    const mastered = Object.values(pd.progress).filter(p => p.l === 3).length;
    const best = pd.ranks.length ? Math.max(...pd.ranks.map(r => r.score)) : null;
    const today = pickToday();
    return `
      <section class="home-intro" aria-labelledby="homeGreeting">
        <div class="greet" id="homeGreeting"><span>ㅋㅋ</span>认到这种程度<br>真的不是天才吗</div>
        <div class="greet-sub">
          <span class="mastered-pill"><i aria-hidden="true"></i><span>已掌握 <b>${mastered}</b> / ${total} 位成员</span></span>
          ${best != null ? `<span class="best-pill">最高分 <b>${best}</b></span>` : ''}
        </div>
      </section>

      <div class="home-hero">
        <button class="today-card" id="todayCard" type="button" aria-label="${esc(fullName(today))}（${esc(today.group)}），开始练习">
          <span class="today-head"><span class="today-title">今日正缘</span><span class="today-star" aria-hidden="true">✦</span></span>
          <span class="today-photo"><img class="ph" src="${today.img}" alt="${esc(fullName(today))}（${esc(today.group)}）"></span>
          <span class="today-info">
            <span class="today-name">${esc(displayName(today))}</span>
            <span class="today-meta">${esc(subText(today))}</span>
          </span>
        </button>
      </div>

      <div class="home-actions">
        <button class="btn primary home-main" id="btnPractice"><span class="ico" aria-hidden="true">${ICONS.pencil}</span><span>练习认脸</span><span class="home-arrow" aria-hidden="true">↗</span></button>
        <div class="home-action-row">
          <button class="btn lav" id="btnRank"><span class="ico" aria-hidden="true">${ICONS.trophy}</span><span>排位赛 · 20 题</span></button>
          <button class="btn mint" id="btnStats"><span class="ico" aria-hidden="true">${ICONS.chart}</span><span>我的战绩</span></button>
        </div>
      </div>`;
  }
  function pickToday() {
    const pd = PD();
    const pool = MEMBERS.filter(m => lvOf(m.id) < 3);
    return (pool.length ? sample(pool, 1)[0] : sample(MEMBERS, 1)[0]);
  }
  function bindHome() {
    $('#todayCard').onclick = () => startPractice('all');
    $('#btnPractice').onclick = () => go('practiceSetup');
    $('#btnRank').onclick = () => go('rank');
    $('#btnStats').onclick = () => go('stats');
    scheduleMusicHint();
  }

  // =========================================================
  //  练习：选择范围（按代多选）
  // =========================================================
  //  范围 = 勾选的代际数组，'all' = 全部成员。两种都落成一个成员池（session.pool），
  //  出题和选项只认池子，不关心池子是怎么来的。上次勾的代际存在 S.gens（本机级，不随玩家切换）。
  function lastGens() {
    const g = Array.isArray(S.gens) ? S.gens.filter(n => BY_GEN[n]) : [];
    return g.length ? g : GENS.map(x => x.gen);        // 没存过（或存的代已不存在）→ 默认全选
  }
  // 范围 → 成员池
  function poolOf(scope) {
    return scope === 'all' ? MEMBERS : MEMBERS.filter(m => scope.includes(m.gen));
  }
  function viewPracticeSetup() {
    const sel = new Set(lastGens());
    return `
      <h2 class="title-lg">练哪几代？</h2>
      <p class="sub" style="margin-bottom:12px">点一下勾选一代，可以多选；不熟的成员会更常出现。</p>
      <div class="gen-toolbar"><span class="sub" id="genSummary"></span><button class="gen-toggle" id="genAll">全选</button></div>
      <div class="gen-list">
        ${GENS.map(({ gen, groups }) => {
          const ms = BY_GEN[gen] || [];
          const done = ms.filter(m => lvOf(m.id) === 3).length;
          const on = sel.has(gen);
          return `<button class="gen-card ${on ? 'on' : ''}" data-gen="${gen}" aria-pressed="${on}">
            <span class="gen-check">✓</span>
            <div class="gen-head"><span class="gen-name">${GEN_NAME[gen]}</span><span class="gen-count">${groups.length} 团 · ${ms.length} 人 · 已掌握 ${done}</span></div>
            <div class="gen-groups">${groups.map(esc).join('&nbsp;· ')}</div>
          </button>`;
        }).join('')}
      </div>
      <div class="gen-start"><button class="btn primary" id="btnStartPractice">开始练习</button></div>`;
  }
  function bindPracticeSetup() {
    const sel = new Set(lastGens());
    const btn = $('#btnStartPractice');
    const refresh = () => {
      $$('.gen-card').forEach(c => { const on = sel.has(+c.dataset.gen); c.classList.toggle('on', on); c.setAttribute('aria-pressed', on); });
      const all = sel.size === GENS.length;
      $('#genAll').textContent = all ? '清空' : '全选';
      $('#genSummary').textContent = all ? `全部 ${GENS.length} 代` : `已选 ${sel.size} / ${GENS.length} 代`;
      btn.disabled = !sel.size;
      const pool = poolOf([...sel]);
      btn.textContent = sel.size ? `开始练习 · ${new Set(pool.map(m => m.group)).size} 团 ${pool.length} 人` : '先勾选至少一代';
    };
    $$('.gen-card').forEach(c => c.onclick = () => { const g = +c.dataset.gen; if (sel.has(g)) sel.delete(g); else sel.add(g); vibrate(10); refresh(); });
    $('#genAll').onclick = () => {                       // 全选 ↔ 清空：已全选就清空，否则全选
      const all = sel.size === GENS.length;
      sel.clear();
      if (!all) GENS.forEach(x => sel.add(x.gen));
      refresh();
    };
    btn.onclick = () => {
      if (!sel.size) return;
      const gens = [...sel].sort((a, b) => a - b);
      S.gens = gens; save();                             // 记住这次的选择，下次进来自动恢复
      startPractice(gens);
    };
    refresh();
  }

  // ---------- 练习流程：出题 → 作答 → 翻页 ----------
  //  advancePractice：抽一道新题、解锁、画页面（「换题」只在这里发生）
  //  answerPractice ：判对错、加锁、给反馈，然后安排翻页
  //  视图函数 viewQuiz 只负责画页面，不出题、不跳转
  function startPractice(scope) {
    session = { pool: poolOf(scope), count: 0, correct: 0, recent: [], shown: {}, current: null, answered: false, nextTimer: null };
    advancePractice();
  }
  function advancePractice() {
    const m = pickPracticeMember();
    const options = pickOptions(m, session.pool, session.shown);
    options.forEach(o => { session.shown[o.id] = 1; });   // 记下本轮当过选项的人，后续干扰项优先避开
    session.current = { m, options };
    session.answered = false;
    go('quiz');
  }

  // ---------- 出题 ----------
  // 一道题 = 4 个来自 4 个不同团的成员。正确答案所在团只出现一次，所以「看团名排除法」永远不成立，必须真认脸。
  // 干扰项按三级优先级挑，前一级凑不齐才退到下一级（任何池子都一定能出题）：
  //   ① 4 个不同的团（硬性）→ ② 优先与正确答案同代 → ③ 优先本局还没当过选项的人（名字不刷屏）
  // used：本局「已当过选项」的成员 id 集合（由练习 / 排位各自维护）
  function pickOptions(member, pool, used) {
    const byGroup = {};
    pool.forEach(x => { if (x.group !== member.group) (byGroup[x.group] = byGroup[x.group] || []).push(x); });
    // 每个团先挑一个「最该出场」的候选：本局没出过的优先，同代的优先，剩下随机
    const rank = x => (used[x.id] ? 1 : 0) * 2 + (x.gen !== member.gen ? 1 : 0);
    const groupPick = Object.values(byGroup).map(ms => ms.slice().sort((a, b) => rank(a) - rank(b) || Math.random() - .5)[0]);
    // 团的出场顺序：同代且没出过的团优先，其余随机
    const chosen = groupPick.sort((a, b) => rank(a) - rank(b) || Math.random() - .5).slice(0, 3);
    // 极端小池子（池里只有 1～2 个团）：不同团凑不齐 3 个时，用本团其他成员补位
    const fill = shuffle(pool.filter(x => x.id !== member.id && !chosen.includes(x)));
    while (chosen.length < 3 && fill.length) chosen.push(fill.pop());
    return shuffle([member, ...chosen]);
  }

  // 练习出题：按掌握度加权（越不熟越常出）；已掌握的当天不再出；最近 12 题出过的人不再出（硬规则），
  // 池里人人都出过一遍后才解除限制（小池子兜底）
  function pickPracticeMember() {
    const pool = session.pool;
    const pd = PD();
    const today = dayKey();
    let cands = pool.filter(m => { const p = pd.progress[m.id]; return !(p && p.l === 3 && p.d === today); });
    if (!cands.length) cands = pool.slice();
    const recent = new Set(session.recent.slice(-12));
    const fresh = cands.filter(m => !recent.has(m.id));
    if (fresh.length) cands = fresh;
    const m = weightedPick(cands, x => LV_WEIGHT[lvOf(x.id)]);
    session.recent.push(m.id);
    return m;
  }

  function viewQuiz() {
    const { m, options } = session.current;
    return `
      <div class="quiz-top">
        <button class="back-btn" id="btnBack">‹</button>
        <div class="progress-txt">已练 <b>${session.count}</b> · 答对 <b>${session.correct}</b></div>
        <div style="width:40px"></div>
      </div>
      <div class="quiz-photo"><img src="${m.img}" alt=""></div>
      <div class="opts" id="opts">${optionsHtml(options)}</div>
      <div id="feedback"></div>`;
  }
  function bindQuiz() {
    $('#btnBack').onclick = () => go('home');
    $$('#opts .opt').forEach(b => b.onclick = () => answerPractice(b));
  }
  function answerPractice(btn) {
    if (!session || session.answered || currentView !== 'quiz') return;
    session.answered = true;
    const cur = session.current;
    const ok = btn.dataset.id === cur.m.id;
    session.count++;
    if (ok) session.correct++;
    $('.progress-txt').innerHTML = `已练 <b>${session.count}</b> · 答对 <b>${session.correct}</b>`;
    applyProgress(cur.m.id, ok);
    $$('#opts .opt').forEach(b => { b.classList.add('lock'); if (b.dataset.id === cur.m.id) b.classList.add('correct'); });
    if (ok) {
      vibrate(15);
      spawnHearts();
      later(session, advancePractice, 650);                       // 停留一下再换题
    } else {
      btn.classList.add('wrong');
      vibrate([40, 40, 40]);
      showCompare(comparePanel(cur.m, BY_ID[btn.dataset.id], true), cur.m, session, advancePractice);
    }
  }
  function applyProgress(id, ok) {
    const pd = PD();
    const p = pd.progress[id] || { l: 0, d: '' };
    p.l = ok ? Math.min(3, p.l + 1) : 0;
    p.d = dayKey();
    pd.progress[id] = p;
    save();
  }

  // 答错对比面板
  function comparePanel(correct, chosen, showHook) {
    const hook = PD().hooks[correct.id];
    return `
      <div class="compare">
        <div class="cw">
          <div class="pc bad"><img src="${chosen.img}"><div class="lb">你选的 ✗</div><div class="nm">${esc(chosen.stage)}<small>${esc(subText(chosen))}</small></div></div>
          <div class="pc good"><img src="${correct.img}"><div class="lb">正确 ✓</div><div class="nm">${esc(correct.stage)}<small>${esc(subText(correct))}</small></div></div>
        </div>
        ${showHook ? `<div class="hook">💡 <b>记忆提示</b>：${hook ? esc(hook) : '还没有，写一句帮她做个记号吧'}<span class="edit" data-hook="${correct.id}">${hook ? '修改' : '写一句'}</span></div>` : ''}
      </div>`;
  }
  // 在 #feedback 里显示答错对比面板：从底部弹出的卡片（.compare-sheet）+ 半透明遮罩（.sheet-bg），
  // 盖在答题内容之上，不会把页面撑长。
  //   onNext ：翻页动作
  //   autoMs：>0 表示到时自动翻页（点面板任意处可提前），不传则显示「继续」按钮
  //   owner ：当前会话对象，延时器记在 owner.nextTimer 上，离开答题页时统一取消
  //   防重复翻页只靠本地 done 标记 + 会话的 answered 标记，不在 DOM 上挂状态
  function showCompare(html, member, owner, onNext, autoMs) {
    const wrap = $('#feedback');
    wrap.innerHTML = `<div class="sheet-bg"></div><div class="compare-sheet">${html}</div>`;
    const sheet = $('.compare-sheet', wrap);
    const ed = $('[data-hook]', sheet);
    if (ed) ed.onclick = e => { e.stopPropagation(); openHookModal(member); };
    let done = false;
    const goNext = () => {
      if (done) return;
      done = true;
      if (owner.nextTimer) { clearTimeout(owner.nextTimer); owner.nextTimer = null; }
      onNext();
    };
    if (autoMs) {
      owner.nextTimer = setTimeout(goNext, autoMs);
      wrap.onclick = goNext;
    } else {
      const btn = document.createElement('button');
      btn.className = 'btn primary'; btn.textContent = '继续 →';
      sheet.appendChild(btn); btn.onclick = goNext;
    }
  }
  // 延时翻页（答对后停留一下再换题）。计时器挂在会话上，离开答题页时由 leaveQuiz 取消
  function later(owner, fn, ms) {
    owner.nextTimer = setTimeout(() => { owner.nextTimer = null; fn(); }, ms);
  }

  function spawnHearts() {
    const box = document.createElement('div');
    box.className = 'float-hearts';
    for (let i = 0; i < 7; i++) {
      const s = document.createElement('span');
      s.textContent = ['💗', '💕', '✨', '💗'][i % 4];
      s.style.setProperty('--dx', (Math.random() * 160 - 80) + 'px');
      s.style.left = (Math.random() * 60 - 30) + 'px';
      s.style.animationDelay = (Math.random() * 150) + 'ms';
      box.appendChild(s);
    }
    document.body.appendChild(box);
    setTimeout(() => box.remove(), 1100);
  }

  // =========================================================
  //  排位赛
  // =========================================================
  function viewRankStart() {
    const pd = PD();
    const best = pd.ranks.length ? Math.max(...pd.ranks.map(r => r.score)) : null;
    const avg = pd.ranks.length ? Math.round(pd.ranks.reduce((a, r) => a + r.correct, 0) / pd.ranks.length) : null;
    return `
      <div class="card center" style="padding:22px 18px">
        <h2 class="title-lg">排位赛</h2>
        <p class="sub">打完可以生成成绩图，发给朋友比分数</p>
        <ul class="rules" style="margin-top:14px">
          <li><span class="dot">1</span><div>一局 <b>${RANK_TOTAL} 题</b>，全部 ${MEMBERS.length} 位成员随机出，不能选团</div></li>
          <li><span class="dot">2</span><div>每题 <b>8 秒</b>，超时算错</div></li>
          <li><span class="dot">3</span><div>答对：100 + 剩余秒数×10 + 连击×10；答错连击清零</div></li>
        </ul>
        <div class="grid2">
          <div class="kpi"><b>${best != null ? best : '—'}</b><span>我的最高分</span></div>
          <div class="kpi"><b>${avg != null ? avg + ' / ' + RANK_TOTAL : '—'}</b><span>平均答对</span></div>
        </div>
        <button class="btn primary" id="btnStart" style="margin-top:14px"><span class="ico">🏆</span>开始</button>
      </div>`;
  }
  function bindRankStart() { $('#btnStart').onclick = startRank; }

  // ---------- 排位赛流程：出题 → 作答 → 翻页 ----------
  //  advanceRank：抽第 rank.i 题、解锁、画页面、启动倒计时
  //  answerRank ：判对错、加锁、算分、给反馈，然后安排翻页
  //  next       ：题数 +1；满 RANK_TOTAL 题结算，否则再出题
  function startRank() {
    rank = { i: 0, score: 0, correct: 0, streak: 0, maxStreak: 0, answers: [], used: {}, shown: {}, t0: Date.now(),
             current: null, answered: false, timer: null, nextTimer: null, result: null, prevBest: null };
    advanceRank();
  }
  function advanceRank() {
    const m = sample(MEMBERS.filter(x => !rank.used[x.id]), 1)[0];
    rank.used[m.id] = 1;
    const options = pickOptions(m, MEMBERS, rank.shown);   // 排位固定全部成员混出；4 个选项来自 4 个不同的团
    options.forEach(o => { rank.shown[o.id] = 1; });     // 记下本局当过选项的人，后续题目的干扰项优先避开
    rank.current = { m, options, start: performance.now() };
    rank.answered = false;
    go('rankQuiz');
    startTimer();
  }

  function heartsHtml() {
    let s = '';
    for (let k = 0; k < RANK_TOTAL; k++) {
      let cls = 'h';
      if (k < rank.answers.length) cls += rank.answers[k].ok ? ' ok' : ' bad';
      else if (k === rank.i) cls += ' cur';
      s += `<svg class="${cls}" viewBox="0 0 24 24"><path d="${HEART_PATH}"/></svg>`;
    }
    return s;
  }

  function viewRankQuiz() {
    const { m, options } = rank.current;
    return `
      <div class="quiz-top">
        <button class="back-btn" id="btnQuit">✕</button>
        <div class="hearts">${heartsHtml()}</div>
        <div class="timer" id="timer">
          <svg viewBox="0 0 62 62"><circle class="tr" cx="31" cy="31" r="26"/><circle class="tp" id="tp" cx="31" cy="31" r="26"/></svg>
          <div class="tn" id="tn">8</div>
        </div>
      </div>
      <div class="rank-hud">
        <div class="score-big"><small>分数</small><span id="score">${rank.score}</span></div>
        <div class="streak-tag ${rank.streak >= 3 ? 'hot' : ''}" id="streak">🔥 连击 ${rank.streak}</div>
      </div>
      <div class="quiz-photo"><img src="${m.img}" alt=""></div>
      <div class="opts" id="opts">${optionsHtml(options)}</div>
      <div id="feedback"></div>`;
  }
  function bindRankQuiz() {
    $('#btnQuit').onclick = () => { if (confirm('退出后本局作废，确定吗？')) go('rank'); };
    $$('#opts .opt').forEach(b => b.onclick = () => answerRank(b));
  }
  // 倒计时：每题从 current.start 起算；离开答题页或作答后由 stopTimer 停掉
  function startTimer() {
    stopTimer();
    const C = 2 * Math.PI * 26;
    const tp = $('#tp');
    tp.style.strokeDasharray = C;
    tp.style.strokeDashoffset = 0;
    const start = rank.current.start;
    const tick = () => {
      if (currentView !== 'rankQuiz') { stopTimer(); return; }
      const left = RANK_TIME - (performance.now() - start);
      const ratio = Math.max(0, left / RANK_TIME);
      tp.style.strokeDashoffset = String(C * (1 - ratio));
      $('#tn').textContent = Math.max(0, Math.ceil(left / 1000));
      $('#timer').classList.toggle('warn', left < 3000);
      if (left <= 0) { stopTimer(); answerRank(null); }
    };
    rank.timer = setInterval(tick, 60);
    tick();
  }
  function stopTimer() { if (rank && rank.timer) { clearInterval(rank.timer); rank.timer = null; } }

  function answerRank(btn) {
    if (!rank || rank.answered || currentView !== 'rankQuiz') return;
    rank.answered = true;
    stopTimer();
    const cur = rank.current;
    const ok = !!btn && btn.dataset.id === cur.m.id;
    const remain = ok ? Math.max(0, (RANK_TIME - (performance.now() - cur.start)) / 1000) : 0;
    if (ok) {
      rank.streak++;
      rank.maxStreak = Math.max(rank.maxStreak, rank.streak);
      rank.score += 100 + Math.floor(remain) * 10 + rank.streak * 10;
      rank.correct++;
      applyProgress(cur.m.id, true);
      vibrate(15);
      spawnHearts();
      btn.classList.add('correct');
    } else {
      rank.streak = 0;
      applyProgress(cur.m.id, false);
      vibrate([40, 40, 40]);
      if (btn) btn.classList.add('wrong');
      $$('#opts .opt').forEach(b => { if (b.dataset.id === cur.m.id) b.classList.add('correct'); });
    }
    $$('#opts .opt').forEach(b => b.classList.add('lock'));
    rank.answers.push({ id: cur.m.id, ok });
    $('#score').textContent = rank.score;
    $('#streak').textContent = `🔥 连击 ${rank.streak}`;
    $('#streak').classList.toggle('hot', rank.streak >= 3);

    const next = () => {
      rank.i++;
      if (rank.i >= RANK_TOTAL) finishRank();
      else advanceRank();
    };
    if (ok) later(rank, next, 600);
    else {
      const chosen = btn ? BY_ID[btn.dataset.id] : null;
      showCompare(chosen ? comparePanel(cur.m, chosen, false) : timeoutPanel(cur.m), cur.m, rank, next, 2200);
    }
  }
  function timeoutPanel(m) {
    return `<div class="compare"><div class="cw"><div class="pc good" style="grid-column:1/-1"><img src="${m.img}" style="aspect-ratio:16/9;width:100%"><div class="lb">⏰ 时间到 · 正确答案</div><div class="nm">${esc(fullName(m))}${groupTag(m)}</div></div></div></div>`;
  }

  function finishRank() {
    const rec = {
      score: rank.score, correct: rank.correct, total: RANK_TOTAL,
      time: Math.round((Date.now() - rank.t0) / 1000), streak: rank.maxStreak,
      answers: rank.answers, date: Date.now(),
    };
    const pd = PD();
    const prevBest = pd.ranks.length ? Math.max(...pd.ranks.map(r => r.score)) : null;
    pd.ranks.unshift(rec);
    if (pd.ranks.length > 60) pd.ranks.length = 60;
    save();
    rank.result = rec; rank.prevBest = prevBest;
    go('rankResult');
  }

  function viewRankResult() {
    const r = rank.result;
    const wrongs = r.answers.filter(a => !a.ok);
    const worstId = modeOf(wrongs.map(a => a.id));
    const worst = worstId ? BY_ID[worstId] : null;
    const isNew = rank.prevBest == null || r.score > rank.prevBest;
    const wrongCount = wrongs.length;
    return `
      <div class="card center" style="padding:22px 18px">
        <h2 class="title-md" style="margin-bottom:0">本局成绩</h2>
        <div class="result-score">${r.score}<small>分数 · ${esc(curPlayer().name)}</small></div>
        ${isNew ? '<div class="new-best">🎉 新纪录！</div>' : `<div class="sub" style="margin-top:6px">最高 ${rank.prevBest} 分</div>`}
        <div class="stat-row">
          <div class="stat-box"><b>${r.correct} / ${r.total}</b><span>答对</span></div>
          <div class="stat-box"><b>${r.time}s</b><span>用时</span></div>
          <div class="stat-box"><b>🔥 ${r.streak}</b><span>最长连击</span></div>
        </div>
        ${worst ? `<div class="worst" style="margin:6px 0 14px"><img src="${worst.img}"><div><div class="lb">最认不出的人（${wrongs.filter(a => a.id === worst.id).length} 次没认出）</div><div class="nm">${esc(fullName(worst))}</div><div class="sub" style="font-size:12px">${esc(worst.group)}</div></div></div>` : `<div class="hook" style="margin:6px 0 14px">💯 全对！一个都没认错</div>`}
        <div class="stack">
          <button class="btn primary" id="btnShare"><span class="ico">📸</span>分享成绩图</button>
          <div class="btn-row">
            <button class="btn lav sm" id="btnAgain">再来一局</button>
            <button class="btn ghost sm" id="btnHome">回首页</button>
          </div>
          ${wrongCount ? `<button class="btn mint sm" id="btnReview">看看认错的 ${wrongCount} 位</button>` : ''}
        </div>
      </div>`;
  }
  function modeOf(arr) {
    const c = {}; let best = null, n = 0;
    arr.forEach(x => { c[x] = (c[x] || 0) + 1; if (c[x] > n) { n = c[x]; best = x; } });
    return best;
  }
  function bindRankResult() {
    $('#btnAgain').onclick = startRank;
    $('#btnHome').onclick = () => go('home');
    $('#btnShare').onclick = () => shareResult(rank.result);
    const rv = $('#btnReview');
    if (rv) rv.onclick = () => openReviewModal(rank.result);
  }

  function openReviewModal(rec) {
    const wrongs = rec.answers.filter(a => !a.ok).map(a => BY_ID[a.id]).filter(Boolean);
    openModal(`
      <h3>这局认错的人</h3>
      <div class="group-body" style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px">
        ${wrongs.map(m => `<div class="mm" data-m="${m.id}"><img src="${m.img}"><div class="n">${esc(m.stage)}</div><div class="s">${esc(subText(m))}</div></div>`).join('')}
      </div>
      <p class="sub" style="margin:12px 0 0">点击可以查看大图、写记忆提示</p>`);
    $$('#modal-root [data-m]').forEach(el => el.onclick = () => openMemberModal(BY_ID[el.dataset.m]));
  }

  // =========================================================
  //  分享成绩图（Canvas 1080×1920）
  // =========================================================
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function heart(ctx, cx, cy, s, color) {
    const r = s / 2;
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(cx - r * 0.5, cy - r * 0.2, r * 0.62, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + r * 0.5, cy - r * 0.2, r * 0.62, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(cx - r * 1.1, cy - r * 0.05); ctx.lineTo(cx + r * 1.1, cy - r * 0.05); ctx.lineTo(cx, cy + r * 1.15); ctx.closePath(); ctx.fill();
  }
  function loadImage(src) { return new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; }); }

  async function renderShareCanvas(rec) {
    const W = 1080, H = 1920;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; cv.id = 'share-canvas';
    const ctx = cv.getContext('2d');
    // 背景
    const g = ctx.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#FFF1F4'); g.addColorStop(1, '#F3EFFF');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // 散落贴纸
    const rand = mulberry(20241130 + rec.score);
    for (let i = 0; i < 26; i++) {
      const x = rand() * W, y = rand() * H, s = 18 + rand() * 26;
      if (i % 3 === 0) heart(ctx, x, y, s, ['#FFC1D8', '#FFE9A8', '#DDD2F7', '#FFFFFF'][i % 4]);
      else if (i % 3 === 1) { ctx.fillStyle = ['#FFC1D8', '#FFE9A8', '#DDD2F7', '#FFFFFF'][i % 4]; ctx.beginPath(); ctx.arc(x, y, s * 0.45, 0, 7); ctx.fill(); }
      else { ctx.save(); ctx.fillStyle = ['#FFC1D8', '#FFE9A8', '#DDD2F7', '#FFFFFF'][i % 4]; ctx.translate(x, y); ctx.rotate(rand() * 3); star(ctx, s * 0.5); ctx.fill(); ctx.restore(); }
    }
    // 白卡
    ctx.shadowColor = 'rgba(240,106,155,.25)'; ctx.shadowBlur = 60; ctx.shadowOffsetY = 20;
    ctx.fillStyle = '#fff'; roundRect(ctx, 70, 120, W - 140, H - 240, 70); ctx.fill();
    ctx.shadowColor = 'transparent';
    // 标题
    ctx.fillStyle = '#8C7F95'; ctx.font = '700 40px ' + FONT; ctx.textAlign = 'center';
    ctx.fillText('Kpop 认脸 · 排位赛', W / 2, 230);
    ctx.fillStyle = '#4A3B52'; ctx.font = '800 46px ' + FONT;
    ctx.fillText(curPlayer().name, W / 2, 300);
    // 大分数
    ctx.fillStyle = '#F06A9B'; ctx.font = '800 230px ' + FONT;
    ctx.fillText(String(rec.score), W / 2, 560);
    ctx.fillStyle = '#8C7F95'; ctx.font = '700 34px ' + FONT; ctx.fillText('分', W / 2, 620);
    // 三格
    const boxes = [[`${rec.correct} / ${rec.total}`, '答对'], [`${rec.time}s`, '用时'], [`🔥 ${rec.streak}`, '最长连击']];
    boxes.forEach((b, i) => {
      const x = 130 + i * 280, y = 680;
      ctx.fillStyle = ['#FFE1EC', '#E3F7F0', '#FFF6D9'][i]; roundRect(ctx, x, y, 260, 150, 36); ctx.fill();
      ctx.fillStyle = '#4A3B52'; ctx.font = '800 60px ' + FONT; ctx.fillText(b[0], x + 130, y + 78);
      ctx.fillStyle = '#8C7F95'; ctx.font = '700 28px ' + FONT; ctx.fillText(b[1], x + 130, y + 122);
    });
    // 最认不出的人
    const wrongs = rec.answers.filter(a => !a.ok);
    const worstId = modeOf(wrongs.map(a => a.id));
    let y = 900;
    if (worstId) {
      const m = BY_ID[worstId];
      ctx.fillStyle = '#8C7F95'; ctx.font = '700 32px ' + FONT; ctx.fillText('这局最认不出的人', W / 2, y); y += 30;
      const im = await loadImage(m.img);
      const size = 560; const px = (W - size) / 2, py = y + 10;
      ctx.save(); roundRect(ctx, px - 14, py - 14, size + 28, size + 28, 40); ctx.fillStyle = '#fff'; ctx.fill(); ctx.shadowColor = 'rgba(74,59,82,.15)'; ctx.shadowBlur = 40; ctx.fill(); ctx.restore();
      if (im) {
        const s = Math.max(size / im.width, size / im.height);
        const sw = size / s, sh = size / s;
        const sx = (im.width - sw) / 2, sy = Math.max(0, (im.height - sh) * 0.15);
        ctx.save(); roundRect(ctx, px, py, size, size, 28); ctx.clip(); ctx.drawImage(im, sx, sy, sw, sh, px, py, size, size); ctx.restore();
      }
      y += size + 60;
      ctx.fillStyle = '#4A3B52'; ctx.font = '800 48px ' + FONT; ctx.fillText(fullName(m), W / 2, y); y += 44;
      ctx.fillStyle = '#8C7F95'; ctx.font = '700 30px ' + FONT; ctx.fillText(m.group, W / 2, y);
    } else {
      ctx.fillStyle = '#4A3B52'; ctx.font = '800 72px ' + FONT; ctx.fillText('💯 全对！', W / 2, y + 200);
    }
    // 底部
    ctx.fillStyle = '#FF8FB8'; heart(ctx, W / 2 - 150, H - 310, 44, '#FF8FB8');
    ctx.fillStyle = '#4A3B52'; ctx.font = '800 36px ' + FONT; ctx.textAlign = 'left'; ctx.fillText('来挑战我的分数 →', W / 2 - 110, H - 272);
    ctx.fillStyle = '#8C7F95'; ctx.font = '600 26px ' + FONT; ctx.textAlign = 'center'; ctx.fillText(RANK_URL, W / 2, H - 220);
    ctx.fillStyle = '#C9B6F2'; ctx.font = '800 34px ' + FONT; ctx.fillText('♡ 这很盒里 ♡', W / 2, H - 150);
    return cv;
  }

  async function shareResult(rec) {
    const cv = await renderShareCanvas(rec);
    try {
      const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
      const file = new File([blob], `认脸成绩_${rec.score}分.png`, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: `我打了 ${rec.score} 分，来比比？` });
        return;
      }
      throw 0;
    } catch (e) {
      if (e && e.name === 'AbortError') return;
      // 退路：新窗口打开图片，长按保存
      const a = document.createElement('a'); a.href = cv.toDataURL('image/png'); a.download = `认脸成绩_${rec.score}分.png`;
      document.body.appendChild(a); a.click(); a.remove();
      toast('已生成图片，请在下载中查看');
    }
  }
  const FONT = '"PingFang SC","Hiragino Sans GB","Noto Sans SC","Microsoft YaHei",sans-serif';
  function star(ctx, r) { ctx.beginPath(); for (let i = 0; i < 10; i++) { const rr = i % 2 ? r * 0.45 : r; const a = Math.PI / 5 * i - Math.PI / 2; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } ctx.closePath(); }
  function mulberry(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  // =========================================================
  //  战绩页
  // =========================================================
  function viewStats() {
    const pd = PD();
    const ranks = pd.ranks;
    const best = ranks.length ? Math.max(...ranks.map(r => r.score)) : null;
    const avgAcc = ranks.length ? Math.round(ranks.reduce((a, r) => a + r.correct / r.total, 0) / ranks.length * 100) : null;
    // 各团正确率
    const gstat = {};
    ranks.forEach(r => r.answers.forEach(a => { const g = BY_ID[a.id] && BY_ID[a.id].group; if (!g) return; gstat[g] = gstat[g] || [0, 0]; gstat[g][1]++; if (a.ok) gstat[g][0]++; }));
    const glist = Object.entries(gstat).map(([g, [ok, n]]) => ({ g, pct: Math.round(ok / n * 100), n })).sort((a, b) => a.pct - b.pct);
    // 本机排行
    const board = S.players.map(p => { const rr = (S.data[p.id] || {}).ranks || []; return { id: p.id, name: p.name, best: rr.length ? Math.max(...rr.map(x => x.score)) : null, n: rr.length }; })
      .filter(x => x.best != null).sort((a, b) => b.best - a.best);
    return `
      <h2 class="title-lg">我的战绩</h2>
      <p class="sub" style="margin-bottom:12px">${esc(curPlayer().name)} · 共 ${ranks.length} 局</p>
      <div class="grid2">
        <div class="kpi"><b>${best != null ? best : '—'}</b><span>历史最高分</span></div>
        <div class="kpi"><b>${avgAcc != null ? avgAcc + '%' : '—'}</b><span>平均正确率</span></div>
      </div>

      <div class="section">
        <div class="section-h"><h3>最近 10 局</h3></div>
        <div class="card" style="padding:12px">
          ${ranks.length ? `<div class="list">${ranks.slice(0, 10).map((r, i) => `<div class="row"><div><b>${r.score}</b> 分 <span class="d">${r.correct}/${r.total} 对 · 连击 ${r.streak}</span></div><span class="d">${fmtDate(r.date)}</span></div>`).join('')}</div>` : '<div class="sub" style="text-align:center;padding:14px">还没打过排位赛，去来一局吧～</div>'}
        </div>
      </div>

      <div class="section">
        <div class="section-h"><h3>各团正确率</h3><span class="sub" style="font-size:12px">弱的在前</span></div>
        <div class="card" style="padding:12px 14px">
          ${glist.length ? glist.map(x => `<div class="bar-wrap"><span class="g">${esc(x.g)}</span><span class="bar"><i style="width:${x.pct}%"></i></span><span class="p">${x.pct}%</span></div>`).join('') : '<div class="sub" style="text-align:center;padding:10px">打几局排位赛后这里会有数据</div>'}
        </div>
      </div>

      <div class="section">
        <div class="section-h"><h3>本机排行榜</h3><span class="more" id="addPlayer">+ 新玩家</span></div>
        <div class="list">
          ${board.length ? board.map((x, i) => `<div class="rank-me ${x.id === S.current ? 'me' : ''}"><span class="pos">${i + 1}</span><span class="n">${esc(x.name)} <span class="sub" style="font-size:12px">· ${x.n} 局</span></span><span class="s">${x.best}</span></div>`).join('') : '<div class="sub" style="padding:8px">暂无成绩</div>'}
        </div>
      </div>

      <div class="section">
        <div class="section-h"><h3>设置</h3></div>
        <div class="stack">
          <button class="btn ghost sm" id="btnSwitch">切换 / 管理玩家</button>
          <button class="btn danger sm" id="btnReset">清空「${esc(curPlayer().name)}」的进度与战绩</button>
          <div class="sub" style="text-align:center;font-size:12px">v0.3.8 · 数据保存在本机浏览器</div>
        </div>
      </div>`;
  }
  function bindStats() {
    $('#addPlayer').onclick = openPlayerModal;
    $('#btnSwitch').onclick = openPlayerModal;
    $('#btnReset').onclick = () => {
      if (confirm(`确定清空「${curPlayer().name}」的全部练习进度和战绩？不可恢复`)) { S.data[S.current] = { progress: {}, hooks: {}, ranks: [] }; save(); go('stats'); toast('已清空'); }
    };
  }

  // ---------- 玩家切换 ----------
  // 练习/排位会话属于切换前的玩家，所以切换、新建、删除玩家后一律回首页，不留在答题页
  function openPlayerModal() {
    openModal(`
      <h3>谁是现在在练？</h3>
      <div id="plList">
        ${S.players.map(p => `<div class="pl-item ${p.id === S.current ? 'cur' : ''}" data-p="${p.id}"><span class="nm">${esc(p.name)}${p.id === S.current ? ' <span class="sub" style="font-size:12px">（当前）</span>' : ''}</span>${S.players.length > 1 ? `<span class="del" data-del="${p.id}">删除</span>` : ''}</div>`).join('')}
      </div>
      <div class="btn-row" style="margin-top:10px">
        <input type="text" id="newName" placeholder="新玩家名" maxlength="8" style="min-height:50px">
        <button class="btn lav sm" id="btnNew">新建</button>
      </div>
      <p class="sub" style="margin:10px 0 0;font-size:12px">每个玩家有独立的练习进度和战绩</p>`);
    $$('#plList .pl-item').forEach(el => el.onclick = e => {
      if (e.target.dataset.del) return;
      S.current = el.dataset.p; save(); closeModal(); go('home');
    });
    $$('[data-del]').forEach(el => el.onclick = e => {
      e.stopPropagation();
      const id = el.dataset.del; const p = S.players.find(x => x.id === id);
      if (!confirm(`删除玩家「${p.name}」及其全部数据？`)) return;
      S.players = S.players.filter(x => x.id !== id); delete S.data[id];
      if (S.current === id) S.current = S.players[0].id;
      save(); closeModal(); go('home');
    });
    $('#btnNew').onclick = () => {
      const n = $('#newName').value.trim();
      if (!n) { toast('先输入名字'); return; }
      if (S.players.length >= 5) { toast('最多 5 个玩家'); return; }
      const p = { id: 'p' + Date.now(), name: n, created: Date.now() };
      S.players.push(p); S.current = p.id; S.data[p.id] = { progress: {}, hooks: {}, ranks: [] };
      save(); closeModal(); go('home');
    };
  }

  // =========================================================
  //  图鉴
  // =========================================================
  function viewDex() {
    return `
      <h2 class="title-lg">成员图鉴</h2>
      <p class="sub" style="margin-bottom:12px">${GROUPS.length} 个团 · ${MEMBERS.length} 人。点开看看，先混个眼熟。</p>
      ${GROUPS.map((g, i) => {
        const ms = BY_GROUP[g];
        const mastered = ms.filter(m => lvOf(m.id) === 3).length;
        return `<div class="card group-card ${i === 0 ? 'open' : ''}" data-g="${esc(g)}">
          <div class="group-head"><div><div class="gn">${esc(g)}</div><div class="gm">${ms.length} 人 · 已掌握 ${mastered}</div></div><span class="chev">▾</span></div>
          <div class="group-body">
            ${ms.map(m => `<div class="mm l${lvOf(m.id)}" data-m="${m.id}"><img src="${m.img}" loading="lazy"><div class="n">${esc(m.stage)}</div><div class="lvl-dots">${[0, 1, 2, 3].map(k => `<i class="${k < lvOf(m.id) ? 'on' : ''}"></i>`).join('')}</div></div>`).join('')}
          </div>
        </div>`;
      }).join('')}`;
  }
  function bindDex() {
    $$('.group-head').forEach(h => h.onclick = () => h.parentElement.classList.toggle('open'));
    $$('.mm[data-m]').forEach(el => el.onclick = () => openMemberModal(BY_ID[el.dataset.m]));
  }

  function openMemberModal(m) {
    const hook = PD().hooks[m.id] || '';
    openModal(`
      <img class="detail-photo" src="${m.img}">
      <div class="center">
        <div style="font-size:20px;font-weight:800">${esc(m.stage)}</div>
        ${m.stage !== m.name ? `<div class="sub" style="font-size:14px">${esc(m.name)}</div>` : ''}
        <div style="margin:6px 0 10px"><span class="lvl-badge l${lvOf(m.id)}">${LV[lvOf(m.id)]}</span> <span class="sub" style="font-size:13px">${esc(m.group)}</span></div>
      </div>
      <div class="stack">
        <textarea id="hookText" rows="2" placeholder="记忆提示，例如：虎牙、圆脸、高个子、笑起来有酒窝…">${esc(hook)}</textarea>
        <button class="btn primary sm" id="hookSave">保存提示</button>
      </div>`);
    $('#hookSave').onclick = () => { PD().hooks[m.id] = $('#hookText').value.trim(); save(); toast('已保存'); closeModal(); if (currentView === 'dex') go('dex'); };
  }
  function openHookModal(m) {
    openModal(`
      <h3>给「${esc(m.stage)}」写一句记忆提示</h3>
      <textarea id="hookText" rows="3" placeholder="例如：虎牙、圆脸、短头发…">${esc(PD().hooks[m.id] || '')}</textarea>
      <button class="btn primary sm" id="hookSave" style="margin-top:10px">保存</button>`);
    $('#hookSave').onclick = () => { PD().hooks[m.id] = $('#hookText').value.trim(); save(); toast('已保存'); closeModal(); };
  }

  // ---------- 模态框 / 提示 ----------
  function openModal(html) {
    const root = $('#modal-root');
    root.innerHTML = `<div class="modal-bg"><div class="modal"><div class="handle"></div>${html}</div></div>`;
    $('.modal-bg').onclick = e => { if (e.target === $('.modal-bg')) closeModal(); };
  }
  function closeModal() { $('#modal-root').innerHTML = ''; }
  let toastTimer = null;
  function toast(msg) {
    $$('.toast').forEach(t => t.remove());
    const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.appendChild(t);
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.remove(), 1800);
  }

  // ---------- 启动（支持 #practice / #rank / #stats / #dex 直达；#quiz / #rankquiz 供调试截图） ----------
  if (location.search.includes('debug')) {
    window.__app = { go, startPractice, startRank, renderShareCanvas, BY_ID, MEMBERS, setMusic,
      resetMusicHint: () => { S.musicHint = false; save(); },
      get session() { return session; }, get rank() { return rank; }, get musicOn() { return musicOn; }, get bgm() { return bgm; } };
  }
  const entry = { practice: 'practiceSetup', rank: 'rank', stats: 'stats', dex: 'dex', quiz: 'quiz', rankquiz: 'rankQuiz' }[location.hash.replace('#', '')] || 'home';
  if (entry === 'quiz') startPractice('all');          // startPractice / startRank 自己会出题并渲染
  else if (entry === 'rankQuiz') startRank();
  else go(entry);
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
