/* 介面邏輯：hash 路由、localStorage 不記名登錄、查詢/機場/國外/到期頁
   UI 改版：SVG 圖示、銀行色信用卡磚、排名徽章、Toast 提示 */
(function () {
  const DATA = window.CARD_DATA, E = window.RewardEngine;
  if (!DATA || !E) {
    document.getElementById('app').innerHTML = '<div style="padding:32px 20px;text-align:center"><h2>頁面載入不完整</h2><p>可能是瀏覽器快取了舊版檔案。請按 Ctrl+Shift+R 強制重新整理；若仍出現，請清除此網站的快取後再試。</p><button onclick="location.reload(true)" style="padding:12px 28px;font-size:17px;border-radius:12px">重新載入</button></div>';
    return;
  }
  const LS_OWNED = 'ccFinder.owned.v1', LS_QUERY = 'ccFinder.query.v1';
  const app = document.getElementById('app');
  const today = () => new Date().toISOString().slice(0, 10);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money = (n) => 'NT$' + Number(n || 0).toLocaleString('zh-Hant-TW');
  const ic = (name, cls) => `<svg class="ic ${cls || ''}" aria-hidden="true"><use href="#i-${name}"/></svg>`;

  /* 各銀行品牌漸層（CSS 信用卡磚用） */
  const BANK_GRADIENT = {
    '台新銀行': ['#c8102e', '#ff5a3c'],
    '玉山銀行': ['#007a6e', '#00b39b'],
    '國泰世華銀行': ['#007a3d', '#57b93c'],
    '中國信託': ['#0a3d7c', '#0098a8'],
    '聯邦銀行': ['#e8590c', '#f59e0b'],
    '永豐銀行': ['#8c1d2f', '#d63347'],
    '滙豐銀行': ['#b3001b', '#e63329'],
    '星展銀行': ['#1a1a2e', '#c8102e'],
    '遠東商銀': ['#123a7a', '#2f7fd0'],
    '第一銀行': ['#00573f', '#149a6b'],
    '兆豐銀行': ['#0b3b8f', '#3b82c4'],
    '台北富邦銀行': ['#003a70', '#0090b5']
  };
  const bankStyle = (bank) => {
    const g = BANK_GRADIENT[bank] || ['#1e293b', '#4f46e5'];
    return `--cc-a:${g[0]};--cc-b:${g[1]}`;
  };

  function getOwned() { try { return JSON.parse(localStorage.getItem(LS_OWNED) || '[]'); } catch { return []; } }
  function setOwned(ids) { localStorage.setItem(LS_OWNED, JSON.stringify(ids)); updateOwnedCount(); }
  function updateOwnedCount() {
    const el = document.getElementById('ownedCountText');
    if (el) el.textContent = `（${getOwned().length}）`;
  }
  function getQuery() {
    try { return Object.assign(defaultQuery(), JSON.parse(localStorage.getItem(LS_QUERY) || '{}')); } catch { return defaultQuery(); }
  }
  function defaultQuery() { return { keyword:'', category:'一般消費', payment:'實體刷卡', amount:1000, country:'TW', currency:'TWD', date:today() }; }
  function saveQuery(q) { localStorage.setItem(LS_QUERY, JSON.stringify(q)); }

  /* Toast 小提示 */
  let toastTimer = null;
  function toast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.innerHTML = ic('check') + '<span>' + esc(msg) + '</span>';
    el.hidden = false;
    requestAnimationFrame(() => el.classList.add('show'));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.remove('show');
      setTimeout(() => { el.hidden = true; }, 320);
    }, 2400);
  }

  /* ---------- 選單抽屜 ---------- */
  const drawer = document.getElementById('drawer'), overlay = document.getElementById('drawerOverlay'), menuBtn = document.getElementById('menuBtn');
  const desktopMq = window.matchMedia('(min-width:1180px)');
  function syncScrollLock() {
    document.body.classList.toggle('no-scroll',
      (drawer.classList.contains('open') && !desktopMq.matches) || !!document.getElementById('sheetWrap'));
  }
  function setDrawer(open) {
    drawer.classList.toggle('open', open);
    drawer.setAttribute('aria-hidden', String(!open && !desktopMq.matches));
    menuBtn.setAttribute('aria-expanded', String(open));
    overlay.hidden = !open;
    syncScrollLock();
  }
  if (desktopMq.addEventListener) desktopMq.addEventListener('change', () => setDrawer(false));
  else if (desktopMq.addListener) desktopMq.addListener(() => setDrawer(false));
  menuBtn.addEventListener('click', () => setDrawer(!drawer.classList.contains('open')));
  document.getElementById('drawerClose').addEventListener('click', () => setDrawer(false));
  overlay.addEventListener('click', () => setDrawer(false));
  drawer.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => setDrawer(false)));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { setDrawer(false); closeSheet(); } });

  document.getElementById('dataMeta').textContent = `資料更新日期：${DATA.lastUpdated}。${DATA.disclaimer}`;

  /* ---------- 共用元件 ---------- */
  function options(list, selected) {
    return list.map((x) => {
      const v = typeof x === 'string' ? x : x.code, t = typeof x === 'string' ? x : x.name;
      return `<option value="${esc(v)}" ${v === selected ? 'selected' : ''}>${esc(t)}</option>`;
    }).join('');
  }
  function emptyState(icon, title, text, ctaHref, ctaText) {
    return `<div class="empty"><div class="e-ic">${ic(icon)}</div>
      <strong>${esc(title)}</strong><p>${esc(text)}</p>
      ${ctaHref ? `<a class="btn" href="${esc(ctaHref)}">${esc(ctaText)}${ic('arrow')}</a>` : ''}</div>`;
  }
  function queryForm(q, idPrefix, opts) {
    opts = opts || {};
    return `<form id="${idPrefix}Form" class="panel" aria-label="查詢條件">
      <h2><span class="h-ic">${ic(opts.icon || 'search')}</span>${esc(opts.title || '查詢條件')}</h2>
      ${opts.sub ? `<p class="section-sub">${esc(opts.sub)}</p>` : ''}
      <label for="${idPrefix}Keyword">店家／平台／餐廳／商品關鍵字</label>
      <div class="field">${ic('search', 'f-ic')}
        <input id="${idPrefix}Keyword" name="keyword" type="search" placeholder="例如：享鴨、蝦皮、Netflix、全聯" value="${esc(q.keyword)}" autocomplete="off"></div>
      <div class="grid cols2">
        <div><label for="${idPrefix}Category">消費類別</label>
          <select id="${idPrefix}Category" name="category">${options(DATA.categories, q.category)}</select></div>
        <div><label for="${idPrefix}Payment">付款方式</label>
          <select id="${idPrefix}Payment" name="payment">${options(DATA.payments, q.payment)}</select></div>
        <div><label for="${idPrefix}Amount">消費金額（新台幣）</label>
          <input id="${idPrefix}Amount" name="amount" type="number" min="1" step="1" inputmode="numeric" value="${esc(q.amount)}" required></div>
        <div><label for="${idPrefix}Date">消費日期</label>
          <input id="${idPrefix}Date" name="date" type="date" value="${esc(q.date || today())}"></div>
        <div><label for="${idPrefix}Country">消費地點</label>
          <select id="${idPrefix}Country" name="country">${options(DATA.countries, q.country)}</select></div>
        <div><label for="${idPrefix}Currency">幣別</label>
          <select id="${idPrefix}Currency" name="currency">${options(['TWD','JPY','KRW','THB','SGD','MYR','VND','HKD','USD','EUR','GBP','AUD'], q.currency || 'TWD')}</select></div>
      </div>
      ${opts.note ? `<p class="meta" style="margin-top:14px">${esc(opts.note)}</p>` : ''}
      <button class="btn wide" type="submit">${ic('spark')}幫我選最划算的卡</button>
    </form>`;
  }
  function readForm(form) {
    const fd = new FormData(form);
    return { keyword: String(fd.get('keyword') || '').trim(), category: String(fd.get('category') || '一般消費'),
      payment: String(fd.get('payment') || '實體刷卡'), amount: Math.max(1, Number(fd.get('amount') || 1000)),
      date: String(fd.get('date') || today()), country: String(fd.get('country') || 'TW'), currency: String(fd.get('currency') || 'TWD') };
  }
  function bindQueryForm(idPrefix, after) {
    const form = document.getElementById(idPrefix + 'Form');
    if (!form) return;
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const q = readForm(form); saveQuery(q);
      if (after) after(q); else location.hash = '#results';
    });
    const countrySel = form.querySelector('[name=country]'), curSel = form.querySelector('[name=currency]');
    countrySel.addEventListener('change', () => {
      const c = DATA.countries.find((x) => x.code === countrySel.value);
      if (c) curSel.value = c.currency;
    });
  }

  let sortState = { key: 'reward', dir: 'desc' };
  function sortBar(id) {
    return `<div class="sortbar" role="group" aria-label="排序方式">
      <span class="sort-label">${ic('sort')}排序</span>
      <label class="sr-only" for="${id}Sort">排序方式</label>
      <select id="${id}Sort" aria-label="排序方式">
        <option value="reward" ${sortState.key==='reward'?'selected':''}>預估回饋金額</option>
        <option value="rate" ${sortState.key==='rate'?'selected':''}>回饋率</option>
        <option value="cap" ${sortState.key==='cap'?'selected':''}>回饋上限</option>
        <option value="expiry" ${sortState.key==='expiry'?'selected':''}>權益到期日</option>
      </select>
      <button type="button" class="dir-btn" id="${id}Dir" aria-label="切換排序方向">${sortState.dir === 'desc' ? '由高到低' : '由低到高'}${ic('sort')}</button>
    </div>`;
  }
  function bindSort(id, rerender) {
    const sel = document.getElementById(id + 'Sort'), btn = document.getElementById(id + 'Dir');
    if (sel) sel.addEventListener('change', () => { sortState.key = sel.value; rerender(); });
    if (btn) btn.addEventListener('click', () => { sortState.dir = sortState.dir === 'desc' ? 'asc' : 'desc'; rerender(); });
  }

  function expiryTag(card) {
    const days = E.daysUntil(card.benefitExpiry, today());
    if (days < 0) return ' <span class="tag bad">已過期，請查新權益</span>';
    if (days <= 90) return ` <span class="tag warn">剩 ${days} 天</span>`;
    return '';
  }

  function resultCard(r, idx, isBest) {
    const c = r.card, rule = r.rule;
    const needSwitch = rule.plan && !['一般消費'].includes(rule.plan);
    return `<article class="card-item ${isBest ? 'best' : ''}" style="animation-delay:${Math.min(idx * 60, 360)}ms">
      ${isBest ? `<span class="best-ribbon">${ic('trophy')}最推薦</span>` : ''}
      <div class="result-head">
        <span class="rank-badge ${idx < 3 ? 'rank-' + (idx + 1) : ''}" aria-label="第 ${idx + 1} 名">${idx + 1}</span>
        <div class="result-title">
          <div class="card-title">${esc(c.bank)} ${esc(c.name)}</div>
          <div class="bank-line"><span>${esc(c.rewardType)}</span>
            ${c.lounge ? '<span class="tag good">貴賓室</span>' : ''}${c.transfer ? '<span class="tag good">機場接送</span>' : ''}</div>
        </div>
        <div class="reward-box">
          <div class="reward-label">預估回饋</div>
          <div class="reward-big">${money(r.reward)}</div>
          <span class="rate-pill">回饋率 ${r.rate}%</span>
        </div>
      </div>
      ${needSwitch ? `<div class="switch-note">${ic('swap')}<span>刷之前要先切換至「${esc(rule.plan)}」方案（或符合該方案條件）</span></div>` : ''}
      <dl class="cond">
        <div class="cond-row"><dt>適用條件</dt><dd>${esc(rule.conditions || '依銀行公告')}</dd></div>
        <div class="cond-row"><dt>每月上限</dt><dd>${r.cap == null ? '無上限（或以信用額度為限）' : money(r.cap) + (r.capped ? '（本次金額已達上限）' : '')}</dd></div>
        <div class="cond-row"><dt>權益到期</dt><dd>${esc(c.benefitExpiry)}${expiryTag(c)}</dd></div>
        ${c.note ? `<div class="cond-row"><dt>提醒</dt><dd>${esc(c.note)}</dd></div>` : ''}
      </dl>
      <div class="card-actions">
        <a class="btn secondary small" href="${esc(c.officialUrl)}" target="_blank" rel="noopener">銀行官方說明${ic('ext')}</a>
      </div>
    </article>`;
  }

  function renderResultsInto(containerId, q) {
    const owned = getOwned();
    const res = E.rankCards(DATA, owned, q, sortState.key, sortState.dir);
    const el = document.getElementById(containerId);
    const countryName = (DATA.countries.find((c) => c.code === res.query.country) || {}).name || res.query.country;
    let html = `<section class="panel"><h2><span class="h-ic">${ic('trophy')}</span>查詢結果</h2>
      <div class="scenario-bar" aria-label="本次查詢情境">
        <span class="s-item">${ic('search')}${esc(res.query.keyword || res.query.category)}</span>
        <span class="s-item">${esc(res.query.category)}</span>
        <span class="s-item">${ic('wallet')}${esc(res.query.payment)}</span>
        <span class="s-item">${money(res.query.amount)}</span>
        <span class="s-item">${ic('globe')}${esc(countryName)}（${esc(res.query.currency)}）</span>
        <span class="s-item">${ic('clock')}${esc(res.query.date)}</span>
      </div>
      ${sortBar(containerId)}
      <h3>${ic('card')}您已登錄的卡片（由最划算排起）</h3>`;
    if (!owned.length) {
      html += emptyState('card', '您目前尚未登錄卡片',
        '先登錄您有的卡，之後查詢就會直接幫您挑最划算的一張。登錄不記名、不需要卡號。',
        '#cards', '去登錄我的卡片');
    } else if (!res.owned.length) {
      html += emptyState('search', '沒有符合的回饋規則',
        '您登錄的卡片在此情境沒有符合的回饋，換個關鍵字或類別再試試。', null, null);
    } else {
      html += `<div class="result-list">${res.owned.map((r, i) => resultCard(r, i, i === 0 && sortState.key === 'reward' && sortState.dir === 'desc')).join('')}</div>`;
    }
    html += `<div class="recommend-head">
        <h3>${ic('spark')}推薦您申辦</h3>
        <p>您尚未登錄、但在此情境回饋很好的卡，最多顯示 7 張。申辦前請評估年費與使用習慣。</p>
      </div>`;
    html += res.recommended.length
      ? `<div class="result-list recommend-list">${res.recommended.map((r, i) => resultCard(r, i, false)).join('')}</div>`
      : `<div style="margin-top:14px">${emptyState('check', '目前沒有其他推薦卡片', '您登錄的卡已經涵蓋這個情境的好選擇。', null, null)}</div>`;
    html += `<p class="meta" style="margin-top:18px">${esc(DATA.disclaimer)}</p></section>`;
    el.innerHTML = html;
    bindSort(containerId, () => renderResultsInto(containerId, q));
  }

  /* ---------- 首頁 ---------- */
  function viewHome() {
    const q = getQuery();
    const owned = getOwned();
    const expiringSoon = E.expiringCards(DATA, owned, today(), 90).length;
    app.innerHTML = `<div class="view">
      <section class="hero">
        <span class="eyebrow">${ic('spark')}信用卡回饋判斷工具</span>
        <h1>這筆消費，<span class="hl">刷哪張最划算？</span></h1>
        <p>輸入店家或平台名稱，我們從您登錄的卡片中挑出回饋最高的一張，並告訴您要切換什麼方案、回饋上限是多少。</p>
        <div class="hero-stats">
          <div class="hero-stat"><b>${DATA.cards.length} 張</b><span>台灣熱門卡片資料</span></div>
          <div class="hero-stat"><b>不記名</b><span>不需姓名與卡號</span></div>
          <div class="hero-stat"><b>${esc(DATA.lastUpdated)}</b><span>資料更新日期</span></div>
        </div>
      </section>

      <form id="quickForm" class="panel" aria-label="快速查詢">
        <h2><span class="h-ic">${ic('search')}</span>快速查詢</h2>
        <p class="section-sub">只要輸入店家和金額，立刻知道刷哪張。</p>
        <div class="quick-row">
          <div>
            <label for="quickKeyword">店家／平台／餐廳／商品</label>
            <div class="field">${ic('search', 'f-ic')}
              <input id="quickKeyword" name="keyword" type="search" placeholder="例如：享鴨、蝦皮、全聯、Netflix" value="${esc(q.keyword)}" autocomplete="off"></div>
          </div>
          <div>
            <label for="quickAmount">大約多少錢（新台幣）</label>
            <input id="quickAmount" name="amount" type="number" min="1" inputmode="numeric" value="${esc(q.amount)}">
          </div>
        </div>
        <div class="chips-label">熱門情境，點了直接查</div>
        <div class="chips" aria-label="熱門查詢">
          ${['享鴨','蝦皮','全聯','Netflix','Uber Eats','新光三越','日本藥妝','加油'].map((k) => `<button type="button" class="chip" data-kw="${esc(k)}">${esc(k)}</button>`).join('')}
        </div>
        <button class="btn wide" type="submit">${ic('spark')}立刻查詢</button>
        <p class="meta" style="margin-top:14px">還沒登錄卡片？也可以先查，結果下方會推薦適合申辦的卡。</p>
      </form>

      <a class="owned-strip" href="#cards">
        <span class="o-ic">${ic('wallet')}</span>
        <span><b>${owned.length ? `已登錄 ${owned.length} 張卡` : '尚未登錄卡片'}</b>
        <span>${owned.length ? '查詢時會從這些卡裡挑最划算的一張' : '登錄後，查詢直接幫您挑卡；不記名、不需卡號'}</span></span>
        <span class="go">${ic('arrow')}</span>
      </a>

      <div class="feature-grid" aria-label="功能入口">
        <a class="feature-card" href="#airport">
          <span class="f-ic fc-airport">${ic('plane')}</span>
          <b>機場權益</b><span>貴賓室與國內機場接送查詢</span></a>
        <a class="feature-card" href="#overseas">
          <span class="f-ic fc-japan">${ic('yen')}</span>
          <b>日本專區</b><span>日圓、PayPay 與藥妝回饋</span></a>
        <a class="feature-card" href="#overseas">
          <span class="f-ic fc-overseas">${ic('globe')}</span>
          <b>國外專區</b><span>各國刷卡回饋與手續費</span></a>
        <a class="feature-card" href="#expiry">
          <span class="f-ic fc-expiry">${ic('bell')}</span>
          <b>權益到期</b><span>${expiringSoon ? `有 ${expiringSoon} 張卡 90 天內到期` : '查看卡片權益到期日'}</span></a>
      </div>

      ${queryForm(q, 'full', { title: '完整查詢', sub: '可設定付款方式、日期與消費地點，結果更準確。', icon: 'sort' })}
    </div>`;
    document.getElementById('quickForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const kw = String(fd.get('keyword') || '').trim();
      const nq = Object.assign(getQuery(), { keyword: kw, amount: Math.max(1, Number(fd.get('amount') || 1000)), date: today() });
      if (kw.includes('日本')) { nq.country = 'JP'; nq.currency = 'JPY'; nq.category = '日本消費'; }
      saveQuery(nq); location.hash = '#results';
    });
    app.querySelectorAll('[data-kw]').forEach((b) => b.addEventListener('click', () => {
      document.getElementById('quickKeyword').value = b.dataset.kw;
      document.getElementById('quickForm').requestSubmit();
    }));
    bindQueryForm('full');
  }

  /* ---------- 我的卡片 ---------- */
  function ccTile(c) {
    return `<div class="cc-tile" style="${bankStyle(c.bank)}" aria-hidden="true">
      <div class="cc-top"><span class="cc-bank">${esc(c.bank)}</span>
        <svg class="ic cc-wave" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 8.5a5 5 0 0 1 0 7M9.5 6a9 9 0 0 1 0 12M13 3.5a13 13 0 0 1 0 17"/></svg></div>
      <div class="cc-chip"></div>
      <div class="cc-name">${esc(c.name)}</div>
      <div class="cc-sub">${esc(c.rewardType)}</div>
    </div>`;
  }

  /* 橫向捲動列（銀行篩選）：桌機拖曳、滾輪轉橫向、鍵盤焦點捲入 */
  function enhanceHScroll(el) {
    if (!el || el.dataset.hscroll) return;
    el.dataset.hscroll = '1';
    el.addEventListener('wheel', (e) => {
      if (el.scrollWidth <= el.clientWidth) return;
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      const atStart = el.scrollLeft <= 0 && e.deltaY < 0;
      const atEnd = el.scrollLeft >= el.scrollWidth - el.clientWidth - 1 && e.deltaY > 0;
      if (atStart || atEnd) return;
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    }, { passive: false });
    let drag = null, suppressClick = false;
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      drag = { x: e.clientX, left: el.scrollLeft, moved: false };
    });
    el.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x;
      if (!drag.moved && Math.abs(dx) > 5) { drag.moved = true; el.classList.add('dragging'); }
      if (drag.moved) el.scrollLeft = drag.left - dx;
    });
    const endDrag = () => {
      if (drag && drag.moved) { suppressClick = true; setTimeout(() => { suppressClick = false; }, 0); }
      drag = null; el.classList.remove('dragging');
    };
    el.addEventListener('pointerup', endDrag);
    el.addEventListener('pointercancel', endDrag);
    el.addEventListener('pointerleave', endDrag);
    el.addEventListener('click', (e) => {
      if (suppressClick) { e.preventDefault(); e.stopPropagation(); suppressClick = false; }
    }, true);
    el.addEventListener('focusin', (e) => {
      if (e.target.scrollIntoView) e.target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
  }

  let bankFilterState = '';
  function viewCards() {
    const owned = getOwned();
    const banks = [...new Set(DATA.cards.map((c) => c.bank))];
    app.innerHTML = `<div class="view"><section class="panel">
      <h2><span class="h-ic">${ic('card')}</span>我的卡片（不記名登錄）</h2>
      <div class="notice info" style="margin-top:14px">${ic('shield')}
        <span>只記錄「您有哪幾張卡」在本機瀏覽器，<strong>不需要姓名、身分證或卡號</strong>，也不會上傳到任何伺服器。</span></div>
      <h3>${ic('wallet')}已登錄（${owned.length} 張）</h3>
      <div id="ownedList">${owned.length ? owned.map((id) => {
        const c = DATA.cards.find((x) => x.id === id); if (!c) return '';
        return `<div class="owned-row">
          <span class="owned-dot" style="${bankStyle(c.bank)}" aria-hidden="true"></span>
          <div class="info"><b>${esc(c.bank)} ${esc(c.name)}</b>
            <span>${esc(c.rewardType)}｜權益到期 ${esc(c.benefitExpiry)}</span></div>
          <button class="btn danger small" data-remove="${esc(c.id)}" aria-label="移除 ${esc(c.bank)} ${esc(c.name)}">移除</button></div>`;
      }).join('') : emptyState('card', '您目前尚未登錄卡片', '從下方清單加入您有的卡，查詢時就會自動幫您挑最划算的一張。', null, null)}</div>

      <h3>${ic('plus')}加入卡片</h3>
      <label for="cardSearch">搜尋卡名或銀行</label>
      <div class="field">${ic('search', 'f-ic')}
        <input id="cardSearch" type="search" placeholder="例如：Richart、玉山、CUBE" autocomplete="off"></div>
      <div class="chips-label">依銀行篩選</div>
      <div class="bank-chips" role="group" aria-label="依銀行篩選">
        <button type="button" class="bank-chip" data-bank="" aria-pressed="${bankFilterState === ''}">全部銀行</button>
        ${banks.map((b) => `<button type="button" class="bank-chip" data-bank="${esc(b)}" aria-pressed="${bankFilterState === b}">${esc(b)}</button>`).join('')}
      </div>
      <div id="catalog" class="catalog-grid" style="margin-top:8px"></div>
    </section></div>`;
    enhanceHScroll(app.querySelector('.bank-chips'));
    const renderCatalog = () => {
      const kw = document.getElementById('cardSearch').value.trim().toLowerCase();
      const ownedNow = getOwned();
      const list = DATA.cards.filter((c) => (!bankFilterState || c.bank === bankFilterState) &&
        (!kw || (c.bank + c.name).toLowerCase().includes(kw)));
      document.getElementById('catalog').innerHTML = list.length ? list.map((c) => {
        const has = ownedNow.includes(c.id);
        const best = Math.max(...c.rules.map((r) => r.rate));
        return `<article class="catalog-card ${has ? 'owned' : ''}">
          ${ccTile(c)}
          <div class="catalog-meta">
            <span class="tag good">最高約 ${best}%</span>
            <span class="tag">到期 ${esc(c.benefitExpiry)}</span>
            ${c.lounge ? '<span class="tag">貴賓室</span>' : ''}${c.transfer ? '<span class="tag">機場接送</span>' : ''}
          </div>
          <div class="catalog-actions">
            ${has
              ? `<button class="btn small added" disabled aria-disabled="true">${ic('check')}已登錄</button>`
              : `<button class="btn small" data-add="${esc(c.id)}" aria-label="加入 ${esc(c.bank)} ${esc(c.name)}">${ic('plus')}加入我的卡</button>`}
            <a class="official-link" href="${esc(c.officialUrl)}" target="_blank" rel="noopener">官方說明${ic('ext')}</a>
          </div>
        </article>`;
      }).join('') : emptyState('search', '找不到符合的卡片', '換個關鍵字或銀行再試試。', null, null);
      document.querySelectorAll('[data-add]').forEach((b) => b.addEventListener('click', () => {
        const card = DATA.cards.find((x) => x.id === b.dataset.add);
        setOwned([...new Set([...getOwned(), b.dataset.add])]);
        toast(`已加入 ${card ? card.bank + ' ' + card.name : '卡片'}`);
        viewCards();
      }));
    };
    document.getElementById('cardSearch').addEventListener('input', renderCatalog);
    app.querySelectorAll('[data-bank]').forEach((b) => b.addEventListener('click', () => {
      bankFilterState = b.dataset.bank;
      app.querySelectorAll('[data-bank]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.bank === bankFilterState)));
      renderCatalog();
    }));
    document.querySelectorAll('[data-remove]').forEach((b) => b.addEventListener('click', () => {
      const card = DATA.cards.find((x) => x.id === b.dataset.remove);
      setOwned(getOwned().filter((id) => id !== b.dataset.remove));
      toast(`已移除 ${card ? card.bank + ' ' + card.name : '卡片'}`);
      viewCards();
    }));
    renderCatalog();
  }

  /* ---------- 結果頁 ---------- */
  function viewResults() {
    const q = getQuery();
    app.innerHTML = `<div class="view">${queryForm(q, 'res', { title: '調整查詢條件', icon: 'search' })}<div id="resultsBox"></div></div>`;
    bindQueryForm('res', (nq) => renderResultsInto('resultsBox', nq));
    renderResultsInto('resultsBox', q);
  }

  /* ---------- 機場頁 ---------- */
  let airportTab = 'lounge';
  function viewAirport() {
    const owned = getOwned();
    app.innerHTML = `<div class="view">
      <section class="hero" style="margin-bottom:16px">
        <span class="eyebrow">${ic('plane')}機場權益</span>
        <h1>貴賓室與<span class="hl">機場接送</span></h1>
        <p>只顯示您已登錄卡片的權益、門檻與使用方式，出發前先確認預約規定。</p>
      </section>
      <section class="panel">
        <div class="tabs" role="tablist" aria-label="機場權益種類">
          <button class="tab" role="tab" id="tabLounge" aria-selected="${airportTab === 'lounge'}">${ic('sofa')}機場貴賓室</button>
          <button class="tab" role="tab" id="tabTransfer" aria-selected="${airportTab === 'transfer'}">${ic('car')}國內機場接送</button>
        </div>
        <div id="airportBody"></div>
      </section></div>`;
    document.getElementById('tabLounge').addEventListener('click', () => { airportTab = 'lounge'; viewAirport(); });
    document.getElementById('tabTransfer').addEventListener('click', () => { airportTab = 'transfer'; viewAirport(); });
    if (!owned.length) {
      document.getElementById('airportBody').innerHTML = emptyState('card', '您目前尚未登錄卡片',
        '登錄後，這裡會顯示您的卡可用的貴賓室與機場接送。', '#cards', '去登錄我的卡片');
      return;
    }
    if (airportTab === 'lounge') renderLounge(); else renderTransfer();
  }

  function benefitCard(c, rows) {
    return `<article class="card-item">
      <div class="result-head">
        <span class="owned-dot" style="${bankStyle(c.bank)}" aria-hidden="true"></span>
        <div class="result-title"><div class="card-title">${esc(c.bank)} ${esc(c.name)}</div>
        <div class="bank-line"><span>權益到期 ${esc(c.benefitExpiry)}</span>${expiryTag(c)}</div></div>
      </div>
      <dl class="cond">${rows.map(([k, v]) => `<div class="cond-row"><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
      <div class="card-actions">
        <a class="btn secondary small" href="${esc(c.officialUrl)}" target="_blank" rel="noopener">銀行官方說明${ic('ext')}</a>
      </div>
    </article>`;
  }

  function renderLounge() {
    const body = document.getElementById('airportBody');
    let selectedCountry = '';
    body.innerHTML = `
      <label>國家（點選開啟清單，可搜尋）</label>
      <button type="button" class="btn secondary wide" id="countryPick" style="margin-top:0">${ic('globe')}<span id="countryPickText">選擇國家（目前：全部）</span></button>
      <label for="loungeAirport">機場</label>
      <select id="loungeAirport"><option value="">全部機場</option></select>
      <label for="loungeKeyword">關鍵字（例如：U.First、Priority Pass、長榮）</label>
      <div class="field">${ic('search', 'f-ic')}
        <input id="loungeKeyword" type="search" placeholder="輸入關鍵字" autocomplete="off"></div>
      <button class="btn wide" id="loungeSearch">${ic('search')}查詢我的貴賓室權益</button>
      <div id="loungeResults" style="margin-top:20px"></div>`;
    const airportSel = document.getElementById('loungeAirport');
    const fillAirports = () => {
      const c = DATA.countries.find((x) => x.code === selectedCountry);
      const list = c ? c.airports : DATA.countries.flatMap((x) => x.airports);
      airportSel.innerHTML = '<option value="">全部機場</option>' + options(list, '');
    };
    fillAirports();
    document.getElementById('countryPick').addEventListener('click', () => {
      openCountrySheet((code, name) => {
        selectedCountry = code;
        document.getElementById('countryPickText').textContent = `選擇國家（目前：${name}）`;
        fillAirports();
      });
    });
    const doSearch = () => {
      const list = E.searchLounge(DATA, getOwned(), {
        country: selectedCountry, airport: airportSel.value,
        keyword: document.getElementById('loungeKeyword').value.trim()
      });
      document.getElementById('loungeResults').innerHTML = list.length
        ? `<div class="result-list">${list.map((c) => {
            const l = c.lounge;
            return benefitCard(c, [
              ['貴賓室系統', l.system],
              ['免費次數', l.timesLabel || (l.timesPerYear + ' 次／年')],
              ['適用範圍', l.countries.includes('*') ? '全球合作貴賓室（依系統據點）' : l.countries.join('、')],
              ['使用條件', l.conditions],
              ['使用方式', l.howTo]
            ]);
          }).join('')}</div>`
        : emptyState('sofa', '目前信用卡無可使用優惠',
            '您登錄的卡片在此條件下沒有貴賓室權益，可調整國家或關鍵字再查。', null, null);
    };
    document.getElementById('loungeSearch').addEventListener('click', doSearch);
    doSearch();
  }

  function renderTransfer() {
    const body = document.getElementById('airportBody');
    const twAirports = DATA.countries.find((c) => c.code === 'TW').airports;
    body.innerHTML = `
      <div class="grid cols2">
        <div><label for="transferAirport">機場</label>
          <select id="transferAirport"><option value="">全部機場</option>${options(twAirports, '')}</select></div>
        <div><label for="transferCity">接送市區（出發／抵達城市）</label>
          <select id="transferCity"><option value="">全部城市</option>${options(DATA.transferCities, '')}</select></div>
      </div>
      <button class="btn wide" id="transferSearch">${ic('search')}查詢我的機場接送權益</button>
      <div id="transferResults" style="margin-top:20px"></div>`;
    const doSearch = () => {
      const list = E.searchTransfer(DATA, getOwned(), {
        airport: document.getElementById('transferAirport').value,
        city: document.getElementById('transferCity').value
      });
      document.getElementById('transferResults').innerHTML = list.length
        ? `<div class="result-list">${list.map((c) => {
            const t = c.transfer;
            return benefitCard(c, [
              ['免費次數', t.timesPerYear + ' 次／年（單程接或送）'],
              ['適用機場', t.airports.join('、')],
              ['接送區域', t.cities.join('、') + '（限定區域，超出加價）'],
              ['消費門檻', t.threshold],
              ['條件', t.conditions],
              ['使用方式', t.howTo + '（建議出發前數日預約，連假更早）']
            ]);
          }).join('')}</div>`
        : emptyState('car', '目前信用卡無可使用優惠',
            '您登錄的卡片在此機場／城市沒有免費接送權益。', null, null);
    };
    document.getElementById('transferSearch').addEventListener('click', doSearch);
    doSearch();
  }

  /* 國家選擇：手機底部燈箱（bottom sheet），桌機亦可使用 */
  function openCountrySheet(onPick) {
    closeSheet();
    const wrap = document.createElement('div');
    wrap.id = 'sheetWrap';
    wrap.innerHTML = `<div class="overlay" id="sheetOverlay"></div>
      <div class="sheet" role="dialog" aria-modal="true" aria-label="選擇國家">
        <div class="sheet-grip" aria-hidden="true"></div>
        <h2>選擇國家</h2>
        <label for="sheetSearch">搜尋國家</label>
        <div class="field">${ic('search', 'f-ic')}
          <input id="sheetSearch" type="search" placeholder="例如：日本、韓國、美國" autocomplete="off"></div>
        <div class="sheet-list" id="sheetList"></div>
        <button class="btn secondary wide" id="sheetClose" style="margin-top:14px">取消</button>
      </div>`;
    document.body.appendChild(wrap);
    syncScrollLock();
    const render = (kw) => {
      const items = [{ code: '', name: '全部國家' }, ...DATA.countries]
        .filter((c) => !kw || c.name.includes(kw));
      document.getElementById('sheetList').innerHTML = items.map((c) =>
        `<button type="button" data-code="${esc(c.code)}" data-name="${esc(c.name)}">${ic('globe')}${esc(c.name)}${c.currency ? `<span class="cur">${esc(c.currency)}</span>` : ''}</button>`).join('')
        || '<p class="meta" style="padding:14px 4px">找不到這個國家。</p>';
      wrap.querySelectorAll('[data-code]').forEach((b) => b.addEventListener('click', () => {
        closeSheet(); onPick(b.dataset.code, b.dataset.name);
      }));
    };
    render('');
    document.getElementById('sheetSearch').addEventListener('input', (e) => render(e.target.value.trim()));
    document.getElementById('sheetClose').addEventListener('click', closeSheet);
    document.getElementById('sheetOverlay').addEventListener('click', closeSheet);
    document.getElementById('sheetSearch').focus();
  }
  function closeSheet() { const w = document.getElementById('sheetWrap'); if (w) w.remove(); syncScrollLock(); }

  /* ---------- 國外專區 ---------- */
  function viewOverseas() {
    const q = getQuery();
    const jpQ = Object.assign({}, q, { country: 'JP', currency: 'JPY', category: q.category === '一般消費' ? '日本消費' : q.category });
    const otherQ = Object.assign({}, q, { country: q.country === 'TW' || q.country === 'JP' ? 'KR' : q.country, category: '海外消費' });
    app.innerHTML = `<div class="view">
      <section class="hero jp-hero">
        <span class="jp-sun" aria-hidden="true"></span>
        <span class="eyebrow">${ic('yen')}日本專區</span>
        <h1>去日本，<span class="hl">刷哪張最划算？</span></h1>
        <p>日圓消費、PayPay 店家、藥妝與 Suica 儲值，日本的回饋規則和其他國家不一樣，這裡分開幫您算。</p>
      </section>
      <div class="paypay-card">
        <span class="paypay-badge">PayPay</span>
        <p><strong>PayPay 提醒：</strong>PayPay App 本身通常不能綁台灣發行的信用卡；在日本 PayPay 店家，多是透過台灣電子支付（如台新Pay+、玉山Wallet、全支付）掃碼付款，回饋與手續費依各支付公告。能刷卡的店，優先比較實體刷卡回饋。結帳選日圓（JPY）通常比選台幣划算，避免動態貨幣轉換（DCC）。</p>
      </div>
      <section class="panel">
        <h2><span class="h-ic">${ic('spark')}</span>日本熱門情境</h2>
        <p class="section-sub">點一個情境，立刻用您的卡片排名。</p>
        <div class="chips">
          ${[['日本藥妝','藥妝','實體刷卡'],['唐吉訶德','藥妝','實體刷卡'],['Suica儲值','交通','Apple Pay'],['PayPay店家','日本消費','PayPay'],['日本餐廳','餐飲','實體刷卡']].map(([k,c,p]) =>
            `<button type="button" class="chip" data-jp="${esc(k)}" data-cat="${esc(c)}" data-pay="${esc(p)}">${esc(k)}</button>`).join('')}
        </div>
      </section>
      ${queryForm(jpQ, 'jp', { title: '日本消費查詢', icon: 'yen', note: '金額請換算成新台幣約略值，方便比較回饋。海外消費通常另收約 1.5% 國外交易手續費，請把回饋與手續費一起比較。' })}
      <div id="jpResults"></div>

      <section class="hero" style="margin-top:26px">
        <span class="eyebrow">${ic('globe')}其他國家</span>
        <h1>海外刷卡，<span class="hl">回饋別被手續費吃掉</span></h1>
        <p>選擇國家與幣別後查詢；歐盟／英國實體消費部分卡片不回饋，請看卡片條件。</p>
      </section>
      ${queryForm(otherQ, 'ov', { title: '其他國家消費查詢', icon: 'globe' })}
      <div id="ovResults"></div>
    </div>`;
    bindQueryForm('jp', (nq) => { nq.country = 'JP'; nq.currency = 'JPY'; renderResultsInto('jpResults', nq); });
    bindQueryForm('ov', (nq) => renderResultsInto('ovResults', nq));
    app.querySelectorAll('[data-jp]').forEach((b) => b.addEventListener('click', () => {
      const nq = Object.assign(getQuery(), { keyword: b.dataset.jp, category: b.dataset.cat, payment: b.dataset.pay, country: 'JP', currency: 'JPY', date: today() });
      saveQuery(nq); renderResultsInto('jpResults', nq);
      document.getElementById('jpResults').scrollIntoView({ behavior: 'smooth' });
    }));
    renderResultsInto('jpResults', jpQ);
    renderResultsInto('ovResults', otherQ);
  }

  /* ---------- 權益到期中心 ---------- */
  function expiryItem(c, days) {
    const level = days < 0 || days < 30 ? 'urgent' : days <= 90 ? 'soon' : 'ok';
    const pct = days < 0 ? 100 : Math.max(4, Math.min(100, Math.round((1 - days / 365) * 100)));
    const dayLabel = days < 0 ? '已過期' : '剩餘天數';
    const dayNum = days < 0 ? Math.abs(days) : days;
    return `<article class="expiry-item ${level}">
      <div class="expiry-top">
        <span class="owned-dot" style="${bankStyle(c.bank)}" aria-hidden="true"></span>
        <div>
          <div class="card-title">${esc(c.bank)} ${esc(c.name)}</div>
          <div class="bank-line"><span>權益到期日 ${esc(c.benefitExpiry)}</span>
            ${days < 0 ? '<span class="tag bad">已過期，請查新權益</span>' : days < 30 ? '<span class="tag bad">即將到期</span>' : days <= 90 ? '<span class="tag warn">90 天內到期</span>' : '<span class="tag good">權益有效中</span>'}
          </div>
        </div>
        <div class="expiry-days"><b>${dayNum}</b><span>${dayLabel}（天）</span></div>
      </div>
      <div class="progress" aria-hidden="true"><i style="width:${pct}%"></i></div>
      ${c.note ? `<p class="meta" style="margin:8px 0 0">${esc(c.note)}</p>` : ''}
      <div class="card-actions">
        <a class="btn secondary small" href="${esc(c.officialUrl)}" target="_blank" rel="noopener">查看銀行最新權益${ic('ext')}</a>
      </div>
    </article>`;
  }
  function viewExpiry() {
    const owned = getOwned();
    const expiring = E.expiringCards(DATA, owned, today(), 90);
    const allOwned = DATA.cards.filter((c) => owned.includes(c.id))
      .sort((a, b) => a.benefitExpiry.localeCompare(b.benefitExpiry));
    app.innerHTML = `<div class="view">
      <section class="hero">
        <span class="eyebrow">${ic('bell')}權益到期中心</span>
        <h1>別讓回饋<span class="hl">悄悄過期</span></h1>
        <p>信用卡權益多為半年或一年一期。這裡依到期日排序您的卡片，紅色 30 天內、黃色 90 天內到期。</p>
        <div class="hero-stats">
          <div class="hero-stat"><b>${owned.length} 張</b><span>已登錄卡片</span></div>
          <div class="hero-stat"><b>${expiring.length} 張</b><span>90 天內到期／已過期</span></div>
          <div class="hero-stat"><b>${esc(DATA.lastUpdated)}</b><span>資料更新日期</span></div>
        </div>
      </section>
      <section class="panel">
      ${!owned.length
        ? emptyState('card', '您目前尚未登錄卡片', '登錄後，這裡會提醒您每張卡的權益到期日。', '#cards', '去登錄我的卡片')
        : `
      <h2><span class="h-ic">${ic('alert')}</span>90 天內到期／已過期（${expiring.length} 張）</h2>
      <div style="margin-top:16px">
      ${expiring.length
        ? expiring.map(({ card: c, days }) => expiryItem(c, days)).join('')
        : emptyState('check', '太好了，近期不會到期', '您登錄的卡片權益 90 天內都不會到期。', null, null)}
      </div>
      <h3>${ic('clock')}我所有卡片的到期日</h3>
      ${allOwned.map((c) => expiryItem(c, E.daysUntil(c.benefitExpiry, today()))).join('')}`}
      <div class="notice info" style="margin-top:20px">${ic('shield')}
        <span><strong>關於自動更新：</strong>銀行網站多有登入、驗證與版面變動，無法可靠地自動抓取最新權益。本工具以人工整理資料檔維護，並透過 GitHub Actions 每週自動檢查資料格式、即將到期權益與官方連結是否失效，發現問題會開 Issue 提醒維護者更新。</span></div>
      </section></div>`;
  }

  /* ---------- 路由 ---------- */
  const routes = { home: viewHome, cards: viewCards, results: viewResults, airport: viewAirport, overseas: viewOverseas, expiry: viewExpiry };
  function route() {
    const name = (location.hash || '#home').slice(1).split('?')[0];
    (routes[name] || viewHome)();
    document.querySelectorAll('.bottom-nav a').forEach((a) => a.classList.toggle('active', a.dataset.nav === name));
    document.querySelectorAll('.drawer a').forEach((a) => a.classList.toggle('active', a.getAttribute('href') === '#' + name));
    window.scrollTo({ top: 0 });
  }
  window.addEventListener('hashchange', route);
  setDrawer(false);
  updateOwnedCount();
  route();
})();
