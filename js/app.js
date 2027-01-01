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
  // 預設日期用台灣日期（Asia/Taipei），不用 UTC：台灣跨年 00:15 時 UTC 仍是前一年 12/31，
  // 會讓快查/表單沿用舊權益日期。引擎 todayISO 已處理，舊引擎時本機 fallback。
  const today = () => (E.todayISO ? E.todayISO()
    : new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money = (n) => 'NT$' + Number(n || 0).toLocaleString('zh-Hant-TW');
  const ic = (name, cls) => `<svg class="ic ${cls || ''}" aria-hidden="true"><use href="#i-${name}"/></svg>`;

  /* ---------- 資料日期／難度／到期／年費（新引擎欄位，缺欄位時 fallback） ---------- */
  const dataDate = () => DATA.verifiedAt || DATA.lastUpdated || '';
  const cardVerifiedAt = (c, r) => (r && r.verifiedAt) || (c && c.verifiedAt) || DATA.verifiedAt || DATA.lastUpdated || '';
  const DIFF_CLASS = { '無腦刷': 'diff-easy', '需切換': 'diff-switch', '需綁定': 'diff-bind', '需領券': 'diff-coupon', '需登錄': 'diff-amber', '需達標': 'diff-amber', '限新戶': 'diff-new' };
  function difficultyOf(r) {
    if (r && r.difficulty) return r.difficulty;
    const rule = (r && r.rule) || {};
    const couponOn = !!(r && r.coupon);
    const strip = (t) => couponOn ? t : String(t || '').replace(/[^。；]*領券[^。；]*/g, '');
    const text = [strip(rule.conditions), rule.plan, strip(r && r.card && r.card.note)].filter(Boolean).join(' ');
    if (/新戶/.test(text)) return '限新戶';
    if (/達標|任務|門檻|刷滿|消費滿|資產/.test(text)) return '需達標';
    if (/登錄/.test(text)) return '需登錄';
    if (couponOn || /領券|優惠券|加碼券/.test(text)) return '需領券';
    if ((r && r.prerequisite) || rule.prerequisite) return '需綁定';
    if (rule.plan && rule.plan !== '一般消費') return '需切換';
    return '無腦刷';
  }
  function isExpired(r, q) {
    if (r && typeof r.expired === 'boolean') return r.expired;
    const c = r && r.card ? r.card : r;
    if (!c || !c.benefitExpiry) return false;
    return c.benefitExpiry < ((q && q.date) || today());
  }
  function annualFeeText(c) {
    if (!c || c.annualFee == null || c.annualFee === '') return '';
    const fee = Number(c.annualFee);
    if (isNaN(fee)) return '';
    const base = fee === 0 ? '免年費' : '年費 ' + money(fee);
    return c.annualFeeNote ? `${base}（${c.annualFeeNote}）` : base;
  }
  function feedbackUrl(c, page) {
    const title = `資料回報：${c.bank} ${c.name}`;
    const body = ['請說明哪項資料有誤，並附上銀行官網連結，謝謝！', '',
      `卡片：${c.bank} ${c.name}`, `查證日期：${cardVerifiedAt(c) || '未標示'}`,
      `回報頁面：${page || location.hash || '#home'}`, `目前官方連結：${c.officialUrl || ''}`].join('\n');
    return 'https://github.com/Habi0817/credit-card-reward-finder/issues/new?title=' +
      encodeURIComponent(title) + '&body=' + encodeURIComponent(body);
  }
  const feedbackLink = (c, page) =>
    `<a class="feedback-link" href="${esc(feedbackUrl(c, page))}" target="_blank" rel="noopener">${ic('flag')}資料有誤？</a>`;

  /* ---------- 備份碼（優先用引擎，缺 API 時本機 fallback） ---------- */
  function encodeOwned(ids) {
    if (typeof E.encodeOwned === 'function') return E.encodeOwned(ids);
    const json = JSON.stringify(ids || []);
    return 'CC1.' + btoa(unescape(encodeURIComponent(json))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function decodeOwned(code) {
    const validIds = DATA.cards.map((c) => c.id);
    if (typeof E.decodeOwned === 'function') return E.decodeOwned(code, validIds);
    try {
      const raw = String(code || '').trim();
      if (!raw.startsWith('CC1.')) return null;
      const b64 = raw.slice(4).replace(/-/g, '+').replace(/_/g, '/');
      const ids = JSON.parse(decodeURIComponent(escape(atob(b64))));
      if (!Array.isArray(ids)) return null;
      const valid = new Set(validIds);
      return { ids: ids.filter((id) => valid.has(id)), invalid: ids.filter((id) => !valid.has(id)) };
    } catch { return null; }
  }
  async function copyText(text, fallbackEl) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(text); return true; }
      throw new Error('no clipboard');
    } catch {
      if (fallbackEl) { fallbackEl.focus(); fallbackEl.select(); try { return document.execCommand('copy'); } catch { return false; } }
      return false;
    }
  }
  /* ---------- 查詢條件與分享連結 ---------- */
  const CHANNELS = [
    { code: '', name: '未指定' }, { code: 'store', name: '實體門市' }, { code: 'online', name: '網路購物' }
  ];
  const channelOf = code => CHANNELS.find(x => x.code === code) || CHANNELS[0];
  const currencies = [...new Set(DATA.countries.map(c => c.currency).filter(Boolean))];
  function shareUrlFor(q) {
    const params = new URLSearchParams({
      k: q.keyword || '', c: q.category || '', p: q.payment || '',
      a: String(q.amount || 1000), country: q.country || 'TW', d: q.date || today(), cur: q.currency || 'TWD'
    });
    if (channelOf(q.channel).code) params.set('channel', q.channel);
    return location.origin + location.pathname + '#/results?' + params.toString();
  }
  function queryFromParams(params) {
    const q = defaultQuery();
    if (params.has('k')) q.keyword = params.get('k') || '';
    if (params.has('c') && DATA.categories.includes(params.get('c'))) q.category = params.get('c');
    if (params.has('p') && DATA.payments.includes(params.get('p'))) q.payment = params.get('p');
    if (params.has('a')) q.amount = Math.max(1, Number(params.get('a')) || 1000);
    if (params.has('country') && DATA.countries.some((x) => x.code === params.get('country'))) q.country = params.get('country');
    if (params.has('d') && /^\d{4}-\d{2}-\d{2}$/.test(params.get('d'))) q.date = params.get('d');
    if (currencies.includes(params.get('cur'))) q.currency = params.get('cur');
    // 舊分享連結沒有交易型態，不能靠付款工具把它補成實體門市。
    q.channel = channelOf(params.get('channel')).code;
    return q;
  }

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
    '台北富邦銀行': ['#003a70', '#0090b5'],
    '渣打銀行': ['#00573f', '#0072bc'],
    '凱基銀行': ['#0b3b8f', '#00a0af'],
    '元大銀行': ['#003da5', '#0090d4'],
    '合作金庫': ['#00693c', '#8dc63f'],
    '華南銀行': ['#8c1d40', '#d6336c'],
    '彰化銀行': ['#7a1f2b', '#c0392b'],
    '上海商銀': ['#5b2a86', '#9b59b6'],
    '樂天信用卡': ['#bf0000', '#ff4d6d']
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
  // 已儲存查詢還原：關鍵字/類別/付款/國家等欄位保留，但日期只在「儲存當天」還原
  // （使用者當天在完整表單明確選的日期不被洗掉）；跨日（或舊版無 _savedOn）一律回到台灣今日，
  // 避免跨年後沿用 12/31 舊權益日期。分享連結日期走 queryFromParams，不受此影響。
  function getQuery() {
    try {
      const saved = JSON.parse(localStorage.getItem(LS_QUERY) || '{}');
      const q = Object.assign(defaultQuery(), saved);
      q.channel = channelOf(q.channel).code;
      if (saved._savedOn !== today()) q.date = today();
      delete q._savedOn;
      return q;
    } catch { return defaultQuery(); }
  }
  function defaultQuery() { return { keyword:'', category:'一般消費', payment:'實體刷卡', channel:'', amount:1000, country:'TW', currency:'TWD', date:today() }; }
  function saveQuery(q) { localStorage.setItem(LS_QUERY, JSON.stringify(Object.assign({}, q, { _savedOn: today() }))); }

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

  /* ---------- 焦點陷阱（彈出選單／抽屜共用） ----------
     選單開啟時 Tab／Shift+Tab 只在選單內循環，不跳到背景連結；
     關閉後焦點還給觸發按鈕，鍵盤使用者不必重新找位置。 */
  function focusablesIn(root) {
    return [...root.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')]
      .filter((el) => !el.hidden && el.getClientRects().length);
  }
  function trapTab(e, root) {
    if (e.key !== 'Tab') return;
    const f = focusablesIn(root);
    if (!f.length) { e.preventDefault(); return; }
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && (document.activeElement === first || !root.contains(document.activeElement))) {
      e.preventDefault(); last.focus();
    } else if (!e.shiftKey && (document.activeElement === last || !root.contains(document.activeElement))) {
      e.preventDefault(); first.focus();
    }
  }

  /* ---------- 選單抽屜 ---------- */
  const drawer = document.getElementById('drawer'), overlay = document.getElementById('drawerOverlay'), menuBtn = document.getElementById('menuBtn');
  const desktopMq = window.matchMedia ? window.matchMedia('(min-width:1180px)') : { matches: false };
  function syncScrollLock() {
    document.body.classList.toggle('no-scroll',
      (drawer.classList.contains('open') && !desktopMq.matches) || !!document.getElementById('sheetWrap'));
  }
  function setDrawer(open, restoreFocus = true) {
    const wasOpen = drawer.classList.contains('open');
    drawer.classList.toggle('open', open);
    drawer.setAttribute('aria-hidden', String(!open && !desktopMq.matches));
    menuBtn.setAttribute('aria-expanded', String(open));
    overlay.hidden = !open;
    syncScrollLock();
    if (desktopMq.matches) return; // 桌機抽屜為常駐側欄，不搬動焦點
    if (open && !wasOpen) { const f = focusablesIn(drawer); if (f.length) f[0].focus(); }
    else if (!open && wasOpen && restoreFocus && drawer.contains(document.activeElement)) menuBtn.focus();
  }
  if (desktopMq.addEventListener) desktopMq.addEventListener('change', () => setDrawer(false));
  else if (desktopMq.addListener) desktopMq.addListener(() => setDrawer(false));
  menuBtn.addEventListener('click', () => setDrawer(!drawer.classList.contains('open')));
  document.getElementById('drawerClose').addEventListener('click', () => setDrawer(false));
  overlay.addEventListener('click', () => setDrawer(false));
  drawer.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => setDrawer(false)));
  drawer.addEventListener('keydown', (e) => {
    if (drawer.classList.contains('open') && !desktopMq.matches) trapTab(e, drawer);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (document.getElementById('sheetWrap')) closeSheet();
    else if (drawer.classList.contains('open')) setDrawer(false);
  });

  document.getElementById('dataMeta').textContent =
    `資料更新日期：${DATA.lastUpdated || dataDate()}${DATA.verifiedAt && DATA.verifiedAt !== DATA.lastUpdated ? `（查證日期：${DATA.verifiedAt}）` : ''}。${DATA.disclaimer}`;

  /* ---------- 共用元件 ---------- */
  function options(list, selected) {
    return list.map((x) => {
      const v = typeof x === 'string' ? x : x.code, t = typeof x === 'string' ? x : x.name;
      return `<option value="${esc(v)}" ${v === selected ? 'selected' : ''}>${esc(t)}</option>`;
    }).join('');
  }
  function paymentOptions(selected) {
    const groups = DATA.paymentGroups;
    if (!groups || !groups.length) return options(DATA.payments, selected);
    return groups.map((g) =>
      `<optgroup label="${esc(g.label)}">${options(g.payments, selected)}</optgroup>`).join('');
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
          <select id="${idPrefix}Payment" name="payment">${paymentOptions(q.payment)}</select></div>
        <div><label for="${idPrefix}Amount">消費金額（新台幣）</label>
          <input id="${idPrefix}Amount" name="amount" type="number" min="1" step="1" inputmode="numeric" value="${esc(q.amount)}" required></div>
        <div><label for="${idPrefix}Date">消費日期</label>
          <input id="${idPrefix}Date" name="date" type="date" value="${esc(q.date || today())}"></div>
        <div><label for="${idPrefix}Country">消費地點</label>
          <select id="${idPrefix}Country" name="country">${options(DATA.countries, q.country)}</select></div>
        <div><label for="${idPrefix}Currency">請款幣別</label>
          <select id="${idPrefix}Currency" name="currency">${options(currencies, q.currency || 'TWD')}</select></div>
        <div><label for="${idPrefix}Channel">在哪裡消費？（選填）</label>
          <select id="${idPrefix}Channel" name="channel" aria-describedby="${idPrefix}ChannelHelp">${options(CHANNELS, q.channel)}</select></div>
        <p class="meta channel-help" id="${idPrefix}ChannelHelp">有些優惠限門市或網路。無法判斷時，這類優惠不計入預估。</p>
      </div>
      ${opts.note ? `<p class="meta" style="margin-top:14px">${esc(opts.note)}</p>` : ''}
      <button class="btn wide" type="submit">${ic('spark')}幫我選最划算的卡</button>
    </form>`;
  }
  function readForm(form) {
    const fd = new FormData(form);
    return { keyword: String(fd.get('keyword') || '').trim(), category: String(fd.get('category') || '一般消費'),
      payment: String(fd.get('payment') || '實體刷卡'), channel: channelOf(fd.get('channel')).code,
      amount: Math.max(1, Number(fd.get('amount') || 1000)),
      date: String(fd.get('date') || today()), country: String(fd.get('country') || 'TW'), currency: String(fd.get('currency') || 'TWD') };
  }
  function bindQueryForm(idPrefix, resultsId, rememberInitial = false) {
    const form = document.getElementById(idPrefix + 'Form');
    if (!form) return;
    function runQuery(save) {
      const q = readForm(form);
      form.elements.date.value = q.date;
      if (resultsId) {
        // 引擎可由關鍵字補上消費類別。只回填交易條件，不保存這次的領券、登錄或入帳日。
        q.category = renderResultsInto(resultsId, q).category;
        form.elements.category.value = q.category;
      }
      if (save) saveQuery(q);
    }
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      runQuery(true);
      if (!resultsId) location.hash = '#results';
    });
    const countrySel = form.querySelector('[name=country]'), curSel = form.querySelector('[name=currency]');
    countrySel.addEventListener('change', () => {
      const c = DATA.countries.find((x) => x.code === countrySel.value);
      if (c) curSel.value = c.currency;
      const category = form.elements.category;
      if (category.value === '日本消費' && countrySel.value !== 'JP') category.value = '海外消費';
      if (category.value === '海外消費' && countrySel.value === 'TW') category.value = '一般消費';
    });
    if (resultsId) runQuery(rememberInitial);
  }

  // 日本與其他國家的結果同時存在。各自保留排序，重算資格時也只更新本區。
  const sortStates = new Map();
  function sortBar(id, sortState) {
    return `<div class="sortbar" role="group" aria-label="排序方式">
      <span class="sort-label">${ic('sort')}排序</span>
      <label class="sr-only" for="${id}Sort">排序方式</label>
      <select id="${id}Sort" aria-label="排序方式">
        <option value="reward" ${sortState.key==='reward'?'selected':''}>預估回饋金額</option>
        <option value="rate" ${sortState.key==='rate'?'selected':''}>回饋率</option>
        <option value="cap" ${sortState.key==='cap'?'selected':''}>回饋上限</option>
        <option value="expiry" ${sortState.key==='expiry'?'selected':''}>權益到期日</option>
        <option value="easy" ${sortState.key==='easy'?'selected':''}>最省事優先</option>
      </select>
      <button type="button" class="dir-btn" id="${id}Dir" aria-label="切換排序方向">${sortState.dir === 'desc' ? '由高到低' : '由低到高'}${ic('sort')}</button>
    </div>`;
  }
  // 重渲染會換掉正在操作的控制項；焦點須等鍵盤事件結束後（下一幀）再還給同 id 的新控制項，
  // 同步 focus 會被 Chrome 在事件收尾時打回 body，Space 第二次就失效、Tab 也接不回來。
  function refocusById(id) {
    requestAnimationFrame(() => document.getElementById(id)?.focus({ preventScroll: true }));
  }
  function bindSort(id, sortState, rerender) {
    const sel = document.getElementById(id + 'Sort'), btn = document.getElementById(id + 'Dir');
    if (sel) sel.addEventListener('change', () => { sortState.key = sel.value; rerender(); refocusById(sel.id); });
    if (btn) btn.addEventListener('click', () => { sortState.dir = sortState.dir === 'desc' ? 'asc' : 'desc'; rerender(); refocusById(btn.id); });
  }

  function expiryTag(card, expiry = card.benefitExpiry) {
    const days = E.daysUntil(expiry, today());
    if (days < 0) return ' <span class="tag bad">已過期，請查新權益</span>';
    if (days <= 90) return ` <span class="tag warn">剩 ${days} 天</span>`;
    return '';
  }


  // 上限分列（每月/每年/單筆/領券加碼）；未知顯示「未確認」，不預設無上限。
  function capRowsHtml(r) {
    const rows = (r.capRows && r.capRows.length) ? r.capRows
      : (E.capInfo ? E.capInfo(r.rule || {}, { rawReward: r.rawReward, coupon: r.coupon || null }) : []);
    if (!rows.length) return `<div class="cond-row"><dt>每月上限</dt><dd class="cap-unknown">未確認</dd></div>`;
    return rows.map((row) =>
      `<div class="cond-row"><dt>${esc(row.label)}</dt><dd${row.state === 'unknown' ? ' class="cap-unknown"' : ''}>${esc(row.text)}</dd></div>`).join('');
  }
  // 本次不適用的領券優惠：收合在「其他優惠」，不進適用條件、也不影響難度徽章。
  function otherOffersHtml(r) {
    const offers = r.otherOffers || [];
    if (!offers.length) return '';
    return `<details class="other-offers"><summary>其他優惠（本次消費不適用，${offers.length} 項）</summary>
      <ul>${offers.map((o) => `<li><strong>${esc(o.name)}${o.fixedReward != null ? ` 現折 ${money(o.fixedReward)}` : (o.boost != null ? ` +${esc(o.boost)}%` : '')}${o.status === 'exhausted' ? '（已用完）' : (o.status === 'unconfirmed' ? '（券狀態未確認）' : '')}</strong>${o.text ? `：${esc(o.text)}` : ''}${o.categories && o.categories.length ? `（限${esc(o.categories.join('、'))}）` : ''}${o.fixedReward == null && o.cap != null ? `，${esc(o.period)}加碼上限 ${unitAmount(o.cap, o.unit)}` : ''}${o.validity ? `，效期 ${esc(o.validity)}` : ''}${o.statusNote ? `<br>${esc(o.statusNote)}` : ''}${o.note ? `<br>${esc(o.note)}` : ''}${o.claim && o.status !== 'exhausted' ? `<br>領取：${esc(o.claim)}` : ''}</li>`).join('')}</ul>
    </details>`;
  }

  // 金額旁完整交代未綁定時的留存、失效或降級條件。結果與組合分析共用。
  const prerequisiteText = prereq => prereq?.failText || prereq?.chipText || prereq?.label;
  function prerequisiteChip(prereq) {
    const text = prerequisiteText(prereq);
    return text ? `<span class="prereq-chip${prereq.kind === 'zero' ? ' zero' : ''}" role="note">${ic('alert')}<span>${esc(text)}</span></span>` : '';
  }

  // 只呈現引擎提供的選項。已用完、不適用或門檻等狀態由引擎判斷。
  function claimChoices(r) {
    return (r.claimOptions || []).map(({ key, kind, label, checked }) => {
      const coupon = kind === 'coupon';
      const title = label || (coupon ? '優惠券' : '活動資格');
      const button = (value, text) => `<button type="button" data-claim-value="${value}" aria-pressed="${checked === value}">${text}</button>`;
      return `<div class="claim-choice" role="group" aria-label="${esc(r.card.name + ' ' + title)}（選填）"
          data-claim-key="${esc(key)}" data-claim-kind="${esc(kind)}">
        <div class="claim-title">${esc(title)}<span>選填${checked == null ? '・未確認' : ''}</span>
          ${coupon ? '<small>已領券表示已在期限內領取，這筆消費可以使用。</small>' : ''}</div>
        <div class="claim-actions">
          ${button(true, coupon ? '已領券' : '已確認符合')}
          ${button(false, coupon ? '未領券' : '未確認')}
        </div>
      </div>`;
    }).join('');
  }

  function postingField(r, q) {
    if (!r.postingUntil) return '';
    const early = q.postingDate && q.postingDate < q.date;
    return `<label class="posting-choice">
      <span class="claim-title">銀行入帳日<span>選填・本筆共用</span>
        <small>入帳期限 ${esc(r.postingUntil)}</small></span>
      <input class="claim-posting-date" type="date" min="${esc(q.date)}" value="${esc(q.postingDate || '')}"${early ? ' aria-invalid="true"' : ''}>
      ${early ? '<span class="usage-error" role="alert">入帳日不能早於消費日。請更正日期，相關回饋未計入。</span>' : ''}
    </label>`;
  }

  // 金額比較沿用站內等值。分項仍以實際給付單位列出，固定優惠不換算成回饋率。
  function unitAmount(amount, unit) {
    if (unit === '元') return money(amount);
    return Number(amount).toLocaleString('zh-Hant-TW') + (unit ? ' ' + esc(unit) : '（單位待確認）');
  }
  function rewardBreakdown(r) {
    const parts = r.parts || [];
    const detail = parts.length > 1 || parts.some(p => p.kind !== 'fixed' && p.unit && p.unit !== '元');
    const rows = detail ? parts.map(p =>
      `<div><dt>${esc(p.label)}${p.rate > 0 ? ' ' + esc(p.rate) + '%' : ''}</dt><dd>${unitAmount(p.amount, p.unit)}</dd></div>`).join('') : '';
    return (rows ? `<dl class="reward-breakdown" aria-label="本筆回饋明細">${rows}</dl>` : '') +
      (r.usageAssumed ? '<p class="usage-note">本筆試算假設剩餘額度足夠。</p>' : '');
  }

  function usageEditor(r) {
    const fields = r.usageFields || [];
    if (!fields.length) return '';
    const count = fields.filter(f => f.value != null).length;
    return `<details class="usage-editor">
      <summary>補充本期用量<span>${count ? '已填 ' + count + ' 項' : '選填'}</span></summary>
      <form autocomplete="off" aria-label="${esc(r.card.name)} 本次試算">
        <p>填這筆消費前的用量，再按「重新試算」。空白代表不知道，確定沒用過請填 0。只限這次查詢。</p>
        ${fields.map(f => {
          const spent = f.kind === 'spent';
          const max = spent || f.limit == null ? '' : `data-max="${esc(f.limit)}"`;
          const hint = f.limit == null ? '' : '（' + (spent && !f.spendLimit ? '門檻 ' : '上限 ') + unitAmount(f.limit, f.unit) + '）';
          return `<label>
            <span>${esc(f.period)}${spent ? '已累積合格消費' : '已取得回饋'}<small>${esc(f.label)}${hint}</small></span>
            <span class="usage-input"><input type="text" inputmode="numeric" autocomplete="off" placeholder="未知"
              data-usage-key="${esc(f.key)}" ${max} value="${esc(f.value)}">${esc(f.unit)}</span>
            <span class="usage-error" role="alert"></span>
          </label>`;
        }).join('')}
        <div class="usage-actions">
          <button type="button" class="btn secondary small usage-clear">清空</button>
          <button type="submit" class="btn small usage-apply">重新試算</button>
        </div>
        <output></output>
      </form>
    </details>`;
  }
  function usageChange(form, previous, clear) {
    const usage = { ...previous };
    const errors = [];
    for (const input of form.querySelectorAll('input')) {
      const { usageKey: key, max } = input.dataset;
      const raw = clear ? '' : input.value.trim();
      delete usage[key];  // 空白或無效時回到未知，不能默用上一次的額度。
      if (!raw) continue;
      const value = Number(raw);
      if (!/^\d+$/.test(raw) || !Number.isSafeInteger(value)) {
        errors.push({ key, raw, text: '請填 0 或正整數，這欄暫按未知試算。' });
      } else if (max != null && value > Number(max)) {
        errors.push({ key, raw, text: '超過上限，這欄暫按未知試算。' });
      } else {
        usage[key] = value;
      }
    }
    return { usage, errors };
  }

  function couponDetails(r) {
    const cp = r.exhaustedCoupon || r.conditionalCoupon || r.coupon;
    if (!cp) return '';
    const fixed = cp.fixedReward != null;
    const benefit = fixed ? (cp.fixedUnit ? `贈 ${r.conditionalCoupon ? r.conditionalCouponReward : cp.fixedReward} ${cp.fixedUnit}` : `現折 ${money(cp.fixedReward)}`) : `+${cp.boost}%`;
    const title = esc(cp.name || 'App 優惠券');
    let state = '', detail;
    if (r.exhaustedCoupon) {
      state = ' exhausted-note';
      detail = `<strong>${title} 已用完</strong>（${benefit} 未計入預估與排名）`;
    } else if (r.conditionalCoupon) {
      state = ' conditional-note';
      const choice = (r.claimOptions || []).find(o => o.kind === 'coupon');
      const reason = choice?.checked === true ? '已領券，其他條件待確認'
        : choice?.checked === false ? '未領券'
        : choice ? '尚未確認領券' : '券或適用條件待確認';
      detail = `<strong>${reason}，${benefit} 未計入預估與排名</strong>（${title}）`;
    } else {
      detail = fixed
        ? `<strong>${title} 現折 ${money(r.couponReward)}</strong>（點數回饋另計 ${unitAmount(r.baseReward, r.parts?.find(p => p.kind === 'base')?.unit)}）`
        : `<strong>${title} ${benefit}</strong>（本次加碼 ${unitAmount(r.couponReward, r.parts?.find(p => p.kind === 'coupon')?.unit)}）`;
    }
    const lines = [(r.exhaustedCoupon || cp.status !== 'exhausted') && cp.statusNote, !r.exhaustedCoupon && cp.claim && '領取方式：' + cp.claim,
      cp.validity && '效期：' + cp.validity, cp.note].filter(Boolean);
    return `<div class="coupon-note${state}">${ic('ticket')}<span>${detail}${lines.map(text => '<br>' + esc(text)).join('')}</span></div>`;
  }

  const canRank = r => !r.zeroReward && r.reward > 0;
  function resultCard(r, idx, isBest, q, opts) {
    opts = opts || {};
    const c = r.card, rule = r.rule || {};
    // 指定通路提示（非指定商家僅一般費率）不顯示切換提示，避免誤以為切方案就能拿到加碼
    const ranked = canRank(r);
    const showPlan = ranked && !isExpired(r, q) && rule.plan && !['一般消費'].includes(rule.plan) &&
      !(r.conditionalUpside && r.conditionalUpside.kind === 'designated');
    // 商品、通路及幣別名稱也會出現在 plan，只有明示需切換的權益才提示操作。
    const switchable = rule.difficulty === '需切換' || /(?:^|[，；、])(?:需|須)?切換/.test(rule.conditions || '');
    const expired = isExpired(r, q);
    const diff = difficultyOf(r);
    const overseas = !!(q && q.country && q.country !== 'TW');
    const { fxFee, fxFeeRate, fxFeeEstimated, netReward } = r;
    const showFx = overseas || fxFee > 0;
    const headline = overseas ? netReward : r.reward;
    const feeDetail = fxFeeRate === 0 ? '免手續費（0%）'
      : `${fxFee > 0 ? '−' : ''}${money(fxFee)}（${fxFeeEstimated ? '暫估 ' : ''}${fxFeeRate}%）${fxFeeEstimated ? '，實際依銀行收取' : ''}`;
    const feeText = opts.recommended ? annualFeeText(c) : '';
    const verified = cardVerifiedAt(c, r);
    // 固定贈點與現折不換算為百分比。未確認的券不加到本筆回饋率。
    const blocked = r.acceptance && !r.acceptance.accepted;
    const limited = !r.fixedReward && (r.capped || r.parts?.some(p => p.state === 'exhausted'));
    const ratePill = blocked ? r.acceptance.short
      : r.channelUnknown ? '需選交易型態（門市 2%／官網 3%，未計入）'
      : r.zeroReward ? '回饋率 0%（無回饋）'
      : rule.discountEquivalent ? `折扣等值最高 ${r.rate}%`
      : r.fixedReward > 0 ? (r.reward ? '固定贈點' : '額度不足，固定贈點未計入')
      : r.coupon?.fixedReward != null ? `點數回饋 ${r.baseRate}%＋領券現折 ${money(r.couponReward)}`
      : r.coupon ? `領券後 ${r.rate}%（原 ${r.baseRate}%＋${r.coupon.boost}%）`
      : r.exhaustedCoupon ? `回饋率 ${r.rate}%（券已用完，未計入）`
      : r.conditionalCoupon ? `回饋率 ${r.rate}%（券未計入）`
      : (r.conditionalUpside && r.conditionalUpside.kind === 'designated') ? `回饋率 ${r.rate}%（指定通路最高 ${r.potentialRate}%）`
      : r.conditionalUpside ? `回饋率 ${r.rate}%（達標後最高 ${r.potentialRate}%）`
      : r.baseExpired ? `回饋率 待確認（原 ${r.potentialRate}% 已到期，未計入）`
      : expired ? `回饋率 ${r.rate}%（加碼已到期，未計入）`
      : `回饋率 ${r.rate}%`;
    // 權益到期：加碼已移出預估與排名，只以存續基本回饋估算；基本回饋亦到期者估0待確認
    const expiredNoteHtml = expired
      ? `<div class="coupon-note exhausted-note">${ic('clock')}<span><strong>${esc(r.expiredNote || '權益已到期，新權益待確認，加碼未計入預估')}</strong>；${r.baseExpired ? '基本回饋亦已到期，預估與排名均未計入' : '預估僅計存續基本回饋，排名亦同'}，請查銀行新權益公告。</span></div>`
      : '';
    const prereq = r.prerequisite || (!expired && !r.zeroReward && (rule.prerequisite || c.prerequisite));
    const asValue = !r.fixedReward && r.parts?.some(p => p.unit !== '元');
    const rewardLabel = blocked ? '無法使用'
      : r.channelUnknown ? '未計入預估'
      : rule.discountEquivalent && ranked ? '預估折扣等值'
      : asValue && !overseas ? (r.conditionalEstimate || prereq ? '條件估算等值' : '預估等值')
      : r.conditionalEstimate || prereq
      ? (overseas ? '條件估算淨回饋（扣手續費）' : '條件估算回饋')
      : (overseas ? '預估淨回饋（扣手續費）' : '預估回饋');
    return `<article data-card-id="${esc(c.id)}" class="card-item ${isBest ? 'best' : ''} ${expired ? 'expired' : ''}" style="animation-delay:${Math.min(idx * 60, 360)}ms">
      ${isBest ? `<span class="best-ribbon">${ic('trophy')}最推薦</span>` : ''}
      <div class="result-head">
        ${ranked ? `<span class="rank-badge ${idx < 3 ? 'rank-' + (idx + 1) : ''}" aria-label="第 ${idx + 1} 名">${idx + 1}</span>`
          : '<span class="rank-badge" aria-label="未列入排名">—</span>'}
        <div class="result-title">
          <div class="card-title">${esc(c.bank)} ${esc(c.name)}</div>
          <div class="bank-line">${esc(c.rewardType)}</div>
          <div class="badge-row">
            ${ranked ? `<span class="tag diff ${DIFF_CLASS[diff] || ''}">${esc(diff)}</span>` : ''}
            ${blocked ? `<span class="tag bad">${esc(r.acceptance.short)}</span>` : r.channelUnknown ? '<span class="tag bad">需選交易型態</span>' : r.zeroReward ? '<span class="tag bad">此筆無回饋</span>' : ''}
            ${expired ? '<span class="tag bad">權益已到期／待確認</span>' : ''}
            ${c.lounge ? '<span class="tag good">貴賓室</span>' : ''}${c.transfer ? '<span class="tag good">機場接送</span>' : ''}
          </div>
        </div>
        <div class="reward-box">
          <div class="reward-label">${rewardLabel}</div>
          <div class="reward-big">${blocked ? '—' : r.fixedReward > 0 && !overseas ? unitAmount(headline, '點') : money(headline)}</div>
          ${fxFeeEstimated ? `<span class="fx-estimate">手續費暫估 ${fxFeeRate}%</span>` : ''}
          <span class="rate-pill${ranked ? '' : ' inactive'}">${esc(limited ? '方案最高 ' + ratePill.replace(/^回饋率 /, '') : ratePill)}</span>
          ${prerequisiteChip(prereq)}
          ${r.postingConditional ? prerequisiteChip({ label: '須於 ' + r.postingUntil + '（含）前入帳，日期待確認' }) : ''}
        </div>
      </div>
      ${rewardBreakdown(r)}
      ${rule.discountEquivalent && ranked ? `<div class="coupon-note"><span><strong>票價折扣現折 ${money(r.reward)}，折後 ${money(Math.max(0, (q.amount || 0) - r.reward))}</strong>（未含訂票手續費；折扣非點數回饋，未與點數相加）</span></div>` : ''}
      ${claimChoices(r)}
      ${postingField(r, q)}
      ${opts.recommended ? '' : usageEditor(r)}
      ${r.designatedHint ? `<div class="coupon-note conditional-note designated-note">${ic('alert')}<span>${esc(r.designatedHint)}</span></div>` : ''}
      ${(r.pendingNotes || []).map(text => `<div class="coupon-note conditional-note claim-pending">${ic('alert')}<span>${esc(text)}</span></div>`).join('')}
      ${showPlan ? (switchable
        ? `<div class="switch-note">${ic('swap')}<span>刷卡前請確認已切換至「${esc(rule.plan)}」方案</span></div>`
        : `<div class="plan-name">${ic('card')}<span>適用方案：${esc(rule.plan)}</span></div>`) : ''}
      ${expiredNoteHtml}
      ${couponDetails(r)}
      ${r.conditionalUpside ? `<div class="coupon-note conditional-note">${ic('ticket')}<span><strong>${r.conditionalUpside.kind === 'designated' ? '指定通路加碼' : '達標後加碼'} +${r.conditionalUpside.boost}%</strong>（${esc(r.conditionalUpside.label || '達標後')}加 ${money(r.conditionalUpsideReward)}，未計入預估）${r.conditionalUpside.note ? `<br>${esc(r.conditionalUpside.note)}` : ''}</span></div>` : ''}
      <dl class="cond">
        ${showFx ? `<div class="cond-row"><dt>回饋</dt><dd>${money(r.reward)}</dd></div>
        <div class="cond-row"><dt>國外手續費</dt><dd>${feeDetail}</dd></div>
        <div class="cond-row net-row"><dt>淨回饋</dt><dd>${money(netReward)}</dd></div>` : ''}
        <div class="cond-row"><dt>適用條件</dt><dd>${esc(r.conditionsText != null ? r.conditionsText : (rule.conditions || '依銀行公告'))}</dd></div>
        ${capRowsHtml(r)}
        <div class="cond-row"><dt>權益到期</dt><dd>${esc(r.expiry || c.benefitExpiry)}${expiryTag(c, r.expiry || c.benefitExpiry)}</dd></div>
        ${feeText ? `<div class="cond-row"><dt>年費</dt><dd>${esc(feeText)}</dd></div>` : ''}
        ${(r.noteText != null ? r.noteText : c.note) ? `<div class="cond-row"><dt>提醒</dt><dd>${esc(r.noteText != null ? r.noteText : c.note)}</dd></div>` : ''}
      </dl>
      ${otherOffersHtml(r)}
      <div class="card-foot">
        <a class="btn secondary small" href="${esc(c.officialUrl)}" target="_blank" rel="noopener">銀行官方說明${ic('ext')}</a>
        <span class="foot-meta">${verified ? `<span class="verified-line">查證 ${esc(verified)}</span>` : ''}${feedbackLink(c, opts.page)}</span>
      </div>
    </article>`;
  }

  function renderResultsInto(containerId, q, claims, submittedForm) {
    const el = document.getElementById(containerId);
    // 重新排序、切換資格都保留還在編輯的欄位，草稿不加入試算。
    const expanded = new Set(), drafts = new Map();
    if (claims) el.querySelectorAll('.usage-editor').forEach(editor => {
      if (editor.open) expanded.add(editor.closest('[data-card-id]').dataset.cardId);
      for (const input of editor.querySelectorAll('input')) {
        if (input.form !== submittedForm && input.value !== input.defaultValue) {
          drafts.set(input.dataset.usageKey, {
            value: input.value, error: input.closest('label').querySelector('.usage-error').textContent
          });
        }
      }
    });
    if (!claims) claims = { couponClaims: {}, activityClaims: {}, postingDate: '', usage: {} };
    const owned = getOwned();
    if (!sortStates.has(containerId)) sortStates.set(containerId, { key: 'reward', dir: 'desc' });
    const sortState = sortStates.get(containerId);
    // 選填狀態只跟隨本次結果與排序，不從儲存空間還原，也不寫入分享連結。
    const res = E.rankCards(DATA, owned, { ...q, ...claims }, sortState.key, sortState.dir);
    // 各排序與推薦名次均沿用引擎，避免前端再排一次改變優先序。
    const countryName = (DATA.countries.find((c) => c.code === res.query.country) || {}).name || res.query.country;
    let html = `<section class="panel"><h2><span class="h-ic">${ic('trophy')}</span>查詢結果</h2>
      <span class="sr-only claim-status" role="status"></span>
      <div class="scenario-bar" aria-label="本次查詢情境">
        ${res.query.keyword ? `<span class="s-item">${ic('search')}${esc(res.query.keyword)}</span>` : ''}
        <span class="s-item">${esc(res.query.category)}</span>
        <span class="s-item">${ic('wallet')}${esc(res.query.payment)}</span>
        <span class="s-item">交易型態：${channelOf(res.query.channel).name}</span>
        <span class="s-item">${money(res.query.amount)}</span>
        <span class="s-item">${ic('globe')}${esc(countryName)}（${esc(res.query.currency)}）</span>
        <span class="s-item">${ic('clock')}${esc(res.query.date)}</span>
      </div>
      <div class="results-toolbar">
        ${sortBar(containerId, sortState)}
        <button type="button" class="btn secondary small share-btn" id="${containerId}Share" aria-label="分享這次查詢，複製連結">${ic('share')}分享</button>
      </div>
      ${sortState.key === 'cap' ? '<p class="meta">只比較相同期間、單位的上限。無法比較或上限未確認時，依淨回饋排列。</p>' : ''}
      <div class="section-head"><h3>${ic('card')}您已登錄的卡片</h3>
        <span class="section-count">${owned.length ? `共 ${res.owned.length} 張` : '尚未登錄'}</span></div>`;
    if (res.acceptance) {
      html += `<div class="coupon-note exhausted-note" role="alert">${ic('alert')}<span><strong>${esc(res.acceptance.message)}</strong></span></div>`;
    }
    if (!owned.length && !res.acceptance?.hideRanking) {
      html += emptyState('card', '您目前尚未登錄卡片',
        '先登錄您有的卡，之後查詢就會直接幫您挑最划算的一張。登錄不記名、不需要卡號。',
        '#cards', '去登錄我的卡片');
    } else if (!res.owned.length) {
      html += emptyState('search', '沒有符合的回饋規則',
        '您登錄的卡片在此情境沒有符合的回饋，換個關鍵字或類別再試試。', null, null);
    } else {
      let rank = 0;
      html += `<div class="result-list">${res.owned.map((r, i) => {
        const best = i === 0 && sortState.key === 'reward' && sortState.dir === 'desc' && r.bestEligible === true && !r.fxFeeEstimated;
        const row = resultCard(r, rank, best, res.query, { page: location.hash });
        if (canRank(r)) rank++;
        return row;
      }).join('')}</div>`;
    }
    if (!res.acceptance?.hideRanking) {
    html += `<div class="recommend-head">
        <div><h3>${ic('spark')}推薦您申辦</h3>
        <p>您尚未登錄、但在此情境回饋很好的卡。申辦前請評估年費與使用習慣。</p></div>
        <span class="recommend-count">${res.recommended.length} 張</span>
      </div>`;
    html += res.recommended.length
      ? `<div class="result-list recommend-list">${res.recommended.map((r, i) => resultCard(r, i, false, res.query, { recommended: true, page: location.hash })).join('')}</div>`
      : `<div style="margin-top:14px">${emptyState('check', '目前沒有其他推薦卡片', '這次沒有其他可確認正回饋的申辦建議。', null, null)}</div>`;
    }
    html += `<p class="meta" style="margin-top:18px">${esc(DATA.disclaimer)}</p></section>`;
    el.innerHTML = html;
    el.querySelectorAll('.usage-editor').forEach(editor => {
      editor.open = expanded.has(editor.closest('[data-card-id]').dataset.cardId);
      for (const input of editor.querySelectorAll('input')) {
        const draft = drafts.get(input.dataset.usageKey);
        if (!draft) continue;
        input.value = draft.value;
        if (draft.error) {
          input.setAttribute('aria-invalid', 'true');
          input.closest('label').querySelector('.usage-error').textContent = draft.error;
        }
      }
    });
    bindSort(containerId, sortState, () => renderResultsInto(containerId, q, claims));
    // 重排時跟著原卡片移動，鍵盤使用者可以繼續切換，不必從頁首重新尋找。
    function recalculate(control, change, findControl) {
      const cardId = control.closest('[data-card-id]').dataset.cardId;
      const y = control.getBoundingClientRect().top;
      renderResultsInto(containerId, q, { ...claims, ...change }, control.form);
      el.querySelector('.panel').classList.add('claim-updated');
      const card = Array.from(el.querySelectorAll('[data-card-id]')).find(item => item.dataset.cardId === cardId);
      const next = card && findControl(card);
      if (next) {
        next.focus({ preventScroll: true });
        // 避免在橫向手機上，試算金額剛好躲到頂欄底下。
        const rect = next.getBoundingClientRect();
        const above = rect.top - card.querySelector('.reward-label').getBoundingClientRect().top;
        const start = document.querySelector('.topbar').offsetHeight + 8;
        // 錯誤訊息與重算後的小計也要留在底部導覽列上方。
        const feedback = next.closest('label')?.querySelector('.usage-error') || next.closest('form')?.querySelector('output');
        const below = feedback ? feedback.getBoundingClientRect().bottom - rect.bottom : 0;
        const end = window.innerHeight - document.querySelector('.bottom-nav').offsetHeight - rect.height - below - 8;
        const targetY = Math.min(end, Math.max(y, above + start));
        if (above + start > end) {
          const hint = next.closest('.claim-choice, .posting-choice')?.querySelector('.claim-title span');
          if (hint) hint.textContent = '本次估算 ' + card.querySelector('.reward-big').textContent;
        }
        window.scrollBy({ top: next.getBoundingClientRect().top - targetY, behavior: 'instant' });
        // 同排序鈕：鍵盤觸發時同步 focus 會被打回 body，下一幀再還焦點給同一控制項。
        requestAnimationFrame(() => { if (next.isConnected) next.focus({ preventScroll: true }); });
      }
      const status = el.querySelector('.claim-status');
      requestAnimationFrame(() => {
        status.textContent = card
          ? ['.card-title', '.reward-label', '.reward-big'].map(s => card.querySelector(s).textContent).join('，')
          : '已重新計算，這張卡已不在推薦清單內';
      });
    }
    el.querySelectorAll('.claim-choice button').forEach(button => button.addEventListener('click', () => {
      if (button.getAttribute('aria-pressed') === 'true') return;
      const { claimKind, claimKey } = button.closest('.claim-choice').dataset;
      const { claimValue } = button.dataset;
      const field = claimKind === 'coupon' ? 'couponClaims' : 'activityClaims';
      const change = { [field]: { ...claims[field], [claimKey]: claimValue === 'true' } };
      recalculate(button, change, card => {
        const target = Array.from(card.querySelectorAll('.claim-choice')).find(group =>
          group.dataset.claimKey === claimKey && group.dataset.claimKind === claimKind);
        return target?.querySelector(`[data-claim-value="${claimValue}"]`);
      });
    }));
    el.querySelectorAll('.claim-posting-date').forEach(input => input.addEventListener('change', () => {
      // 已知入帳日不符需排除，只有使用者主動留白才回到日期未知。
      recalculate(input, { postingDate: input.value }, card => card.querySelector('.claim-posting-date'));
    }));
    el.querySelectorAll('.usage-editor form').forEach(form => {
      function apply(clear) {
        const { usage, errors } = usageChange(form, claims.usage, clear);
        const button = clear ? '.usage-clear' : '.usage-apply';
        recalculate(form.querySelector(button), { usage }, card => {
          const editor = card.querySelector('.usage-editor');
          if (!editor) return null;
          const inputs = [...editor.querySelectorAll('input')];
          let invalid;
          for (const { key, raw, text } of errors) {
            const input = inputs.find(el => el.dataset.usageKey === key);
            if (!input) continue;
            input.value = raw;
            input.setAttribute('aria-invalid', 'true');
            input.closest('label').querySelector('.usage-error').textContent = text;
            if (!invalid) invalid = input;
          }
          editor.querySelector('output').textContent = card.querySelector('.reward-label').textContent +
            ' ' + card.querySelector('.reward-big').textContent;
          return invalid || editor.querySelector(button);
        });
      }
      form.addEventListener('submit', e => { e.preventDefault(); apply(false); });
      form.querySelector('.usage-clear').addEventListener('click', () => apply(true));
    });
    const shareBtn = document.getElementById(containerId + 'Share');
    if (shareBtn) shareBtn.addEventListener('click', async () => {
      const url = shareUrlFor(res.query);
      if (navigator.share) {
        try { await navigator.share({ title: '刷哪張？信用卡回饋查詢', url }); return; } catch { /* 使用者取消或不支援，改複製 */ }
      }
      toast(await copyText(url) ? '分享連結已複製' : '複製失敗，請複製網址列連結');
    });
    return res.query;
  }

  /* ---------- 首頁 ---------- */
  function viewHome() {
    const q = getQuery();
    const owned = getOwned();
    const expiringSoon = new Set([...E.expiringCards(DATA, owned, today(), 90).map((x) => x.card.id),
      ...E.expiringOffers(DATA, owned, today(), 90).map((x) => x.card.id)]).size;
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
              <input id="quickKeyword" name="keyword" type="search" placeholder="例如：享鴨、蝦皮、全聯、icash Pay 全家" value="${esc(q.keyword)}" autocomplete="off"></div>
          </div>
          <div>
            <label for="quickAmount">大約多少錢（新台幣）</label>
            <input id="quickAmount" name="amount" type="number" min="1" inputmode="numeric" value="${esc(q.amount)}">
          </div>
        </div>
        <div class="chips-label">熱門情境，點了直接查</div>
        <div class="chips" aria-label="熱門查詢">
          ${['享鴨','蝦皮','全聯','Netflix','Uber Eats','icash Pay','LINE Pay'].map((k) => `<button type="button" class="chip" data-kw="${esc(k)}">${esc(k)}</button>`).join('')}
          <button type="button" class="chip" data-kw="日本藥妝" data-country="JP" data-currency="JPY" data-cat="藥妝" data-pay="實體刷卡">日本藥妝</button>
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
    // 快速查詢與完整表單狀態分離：快速查詢一律從台灣/TWD 開始，不繼承上次查詢的國家/幣別/類別/付款方式
    // （避免點過「日本藥妝」後，手動查「蝦皮」仍被當日本消費）。只有明確的海外情境
    // （點日本情境標籤，或關鍵字含「日本」）才在該次查詢切換為 JP/JPY。
    const submitQuick = (kw, amount, explicit) => {
      const nq = E.quickQuery
        ? E.quickQuery({ keyword: kw, amount, explicit }, DATA, today())
        : Object.assign(defaultQuery(), { keyword: kw, amount: Math.max(1, Number(amount || 1000)), date: today() });
      saveQuery(nq); location.hash = '#results';
    };
    document.getElementById('quickForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      submitQuick(String(fd.get('keyword') || '').trim(), fd.get('amount'), null);
    });
    app.querySelectorAll('[data-kw]').forEach((b) => b.addEventListener('click', () => {
      document.getElementById('quickKeyword').value = b.dataset.kw;
      const amount = document.getElementById('quickAmount').value;
      submitQuick(b.dataset.kw, amount, b.dataset.country
        ? { country: b.dataset.country, currency: b.dataset.currency, category: b.dataset.cat, payment: b.dataset.pay }
        : null);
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

      <a class="owned-strip portfolio-entry" href="#/portfolio">
        <span class="o-ic">${ic('chart')}</span>
        <span><b>我的組合分析</b>
        <span>看每個消費類別您哪張卡最強、哪裡有缺口，還缺哪張卡補齊</span></span>
        <span class="go">${ic('arrow')}</span>
      </a>

      <h3>${ic('share')}備份／換手機匯入</h3>
      <p class="section-sub">把已登錄卡片變成一串備份碼，換手機或換瀏覽器時貼上即可還原。備份碼只包含卡片名稱代碼，不含姓名或卡號。</p>
      <div class="backup-grid">
        <div class="backup-box">
          <label for="exportCode">匯出備份碼</label>
          <textarea id="exportCode" rows="3" readonly placeholder="按下方按鈕產生備份碼"></textarea>
          <div class="backup-actions">
            <button type="button" class="btn small" id="exportBtn">${ic('download')}匯出備份碼</button>
            <button type="button" class="btn secondary small" id="copyCodeBtn">${ic('copy')}複製備份碼</button>
          </div>
        </div>
        <div class="backup-box">
          <label for="importCode">匯入備份碼</label>
          <textarea id="importCode" rows="3" placeholder="貼上備份碼（CC1. 開頭）"></textarea>
          <div class="backup-actions">
            <button type="button" class="btn small" id="importMergeBtn">${ic('upload')}合併匯入</button>
            <button type="button" class="btn secondary small" id="importReplaceBtn">取代匯入</button>
          </div>
          <p class="meta">合併：保留目前卡片再加上備份碼的卡。取代：清掉目前卡片，只用備份碼的卡。</p>
        </div>
      </div>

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
      const date = today();
      const list = DATA.cards.filter((c) => (!bankFilterState || c.bank === bankFilterState) &&
        (!kw || (c.bank + c.name).toLowerCase().includes(kw)));
      document.getElementById('catalog').innerHTML = list.length ? list.map((c) => {
        const has = ownedNow.includes(c.id);
        // 卡庫僅列效期內的條件上限，固定贈點和現折不加進百分比。
        const active = c.rules.filter(r => (!r.validFrom || r.validFrom <= date) &&
          (r.validUntil || c.benefitExpiry) >= date);
        const best = Math.max(0, ...active.filter(r => !r.fixedReward).map(r => r.rate || 0));
        const fixed = active.filter(r => r.fixedReward).map(r => esc(r.plan) + ' 固定贈 ' + unitAmount(r.fixedReward, '點'));
        for (const offer of E.otherOffersOf(c, { date }).filter(o => o.fixedReward)) {
          fixed.push('領券現折 ' + money(offer.fixedReward) + (offer.status === 'exhausted' ? '（已用完）' : '（須確認持券及門檻）'));
        }
        const expired = isExpired(c);
        const feeText = annualFeeText(c);
        return `<article class="catalog-card ${has ? 'owned' : ''} ${expired ? 'expired' : ''}">
          ${ccTile(c)}
          <div class="catalog-facts">
            <div class="fact"><span>符合條件最高</span><b class="fact-rate">${best ? '約 ' + best + '%' : '待確認'}</b></div>
            <div class="fact"><span>權益到期</span><b>${esc(c.benefitExpiry)}</b></div>
            ${fixed.length ? `<div class="fact fact-wide"><span>固定優惠（另有條件）</span><b>${fixed.join('<br>')}</b></div>` : ''}
            ${feeText ? `<div class="fact fact-wide"><span>年費</span><b>${esc(feeText)}</b></div>` : ''}
          </div>
          ${(expired || c.lounge || c.transfer) ? `<div class="badge-row">
            ${expired ? '<span class="tag bad">權益已到期／待確認</span>' : ''}
            ${c.lounge ? '<span class="tag good">貴賓室</span>' : ''}${c.transfer ? '<span class="tag good">機場接送</span>' : ''}
          </div>` : ''}
          <div class="catalog-actions">
            ${has
              ? `<button class="btn small added" disabled aria-disabled="true">${ic('check')}已登錄</button>`
              : (E.isDiscontinued ? E.isDiscontinued(c, today()) : c.discontinued)
                ? `<span class="tag bad">已停止新申辦</span><button class="btn small" data-add="${esc(c.id)}" aria-label="我已持有，加入 ${esc(c.bank)} ${esc(c.name)}">${ic('plus')}我已持有，加入我的卡</button>`
                : `<button class="btn small" data-add="${esc(c.id)}" aria-label="加入 ${esc(c.bank)} ${esc(c.name)}">${ic('plus')}加入我的卡</button>`}
            <a class="official-link" href="${esc(c.officialUrl)}" target="_blank" rel="noopener">官方說明${ic('ext')}</a>
          </div>
          <div class="catalog-foot">
            ${cardVerifiedAt(c) ? `<span class="verified-line">查證 ${esc(cardVerifiedAt(c))}</span>` : '<span></span>'}
            ${feedbackLink(c, '#cards')}</div>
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
    bindBackup();
  }

  function doImport(code, mode) {
    const decoded = decodeOwned(code);
    if (!decoded || !Array.isArray(decoded.ids)) {
      toast('備份碼格式不正確，請確認有完整複製（CC1. 開頭）');
      return false;
    }
    const invalidCount = Array.isArray(decoded.invalid) ? decoded.invalid.length : Number(decoded.invalid || 0);
    if (!decoded.ids.length) {
      toast('備份碼裡沒有可辨識的卡片，已取消匯入，目前已登錄的卡片保留不變');
      return false;
    }
    const before = getOwned();
    const next = mode === 'replace' ? [...new Set(decoded.ids)] : [...new Set([...before, ...decoded.ids])];
    setOwned(next);
    const added = next.filter((id) => !before.includes(id)).length;
    toast(`匯入完成：共 ${next.length} 張卡${mode === 'merge' ? `（新增 ${added} 張）` : ''}${invalidCount ? `，略過 ${invalidCount} 張無法辨識的卡` : ''}`);
    return true;
  }
  function bindBackup() {
    const exportBtn = document.getElementById('exportBtn');
    if (!exportBtn) return;
    const exportBox = document.getElementById('exportCode');
    exportBtn.addEventListener('click', () => {
      if (!getOwned().length) { toast('尚未登錄卡片，先加入卡片再匯出'); return; }
      exportBox.value = encodeOwned(getOwned());
      exportBox.focus(); exportBox.select();
      toast('備份碼已產生，請複製保存');
    });
    document.getElementById('copyCodeBtn').addEventListener('click', async () => {
      if (!exportBox.value) exportBox.value = getOwned().length ? encodeOwned(getOwned()) : '';
      if (!exportBox.value) { toast('尚未登錄卡片，先加入卡片再匯出'); return; }
      toast(await copyText(exportBox.value, exportBox) ? '備份碼已複製' : '已選取備份碼，請長按複製');
    });
    const importBox = document.getElementById('importCode');
    document.getElementById('importMergeBtn').addEventListener('click', () => {
      if (!importBox.value.trim()) { toast('請先貼上備份碼'); return; }
      if (!confirm('確定要合併匯入？目前已登錄的卡片會保留。')) return;
      if (doImport(importBox.value, 'merge')) viewCards();
    });
    document.getElementById('importReplaceBtn').addEventListener('click', () => {
      if (!importBox.value.trim()) { toast('請先貼上備份碼'); return; }
      if (!confirm('確定要取代匯入？目前已登錄的卡片會被清掉，只保留備份碼裡的卡。')) return;
      if (doImport(importBox.value, 'replace')) viewCards();
    });
  }

  /* ---------- 我的組合分析 ---------- */
  function improvementSummary(improvements) {
    if (!improvements?.length) return '整體回饋提升';
    // 同一張推薦卡的多個類別可能共用同一自扣前提，同組只顯示一次。
    const groups = new Map();
    for (const im of improvements) {
      const key = prerequisiteText(im.prerequisite);
      if (!groups.has(key)) groups.set(key, { prerequisite: im.prerequisite, rates: [] });
      groups.get(key).rates.push(`${im.category} ${im.fromRate ? im.fromRate + '%' : '無'} → ${im.toRate}%`);
    }
    return Array.from(groups.values(), ({ prerequisite, rates }) =>
      `<div class="improvement">${prerequisite ? '條件估算　' : ''}${esc(rates.join('、'))}${prerequisiteChip(prerequisite)}</div>`
    ).join('');
  }

  function cardObj(x) {
    if (!x) return null;
    return typeof x === 'object' ? x : DATA.cards.find((c) => c.id === x) || null;
  }
  function portfolioFallback(owned) {
    // 引擎尚無 portfolioAnalysis 時的本機計算（每類別以 NT$1,000 比較）
    const amount = 1000;
    const bestFor = (card, category) => {
      let best = null;
      for (const payment of DATA.payments) {
        const q = { keyword: '', category, payment, amount, country: category === '日本消費' ? 'JP' : category === '海外消費' ? 'KR' : 'TW', date: today() };
        const r = typeof E.bestForCard === 'function' ? E.bestForCard(card, q) : null;
        if (r && (!best || r.reward > best.reward)) best = Object.assign({}, r, { payment });
      }
      return best;
    };
    const ownedCards = DATA.cards.filter((c) => owned.includes(c.id));
    const coverage = DATA.categories.map((category) => {
      let best = null;
      for (const c of ownedCards) { const r = bestFor(c, category); if (r && (!best || r.reward > best.reward)) best = r; }
      return { category, best, gap: !best || best.rate < 1 };
    });
    const recommendations = DATA.cards.filter((c) => !owned.includes(c.id)).map((c) => {
      const improves = [];
      let score = 0;
      for (const cov of coverage) {
        const r = bestFor(c, cov.category);
        const fromRate = cov.best ? cov.best.rate : 0;
        if (r && r.rate > fromRate + 0.5) { improves.push({ category: cov.category, fromRate, toRate: r.rate }); score += (r.rate - fromRate) + (cov.gap ? 2 : 0); }
      }
      return { card: c, score: Math.round(score * 10) / 10, improves };
    }).filter((x) => x.improves.length).sort((a, b) => b.score - a.score).slice(0, 3);
    return { amount, coverage, recommendations };
  }
  function viewPortfolio() {
    const owned = getOwned();
    let body = '';
    if (!owned.length) {
      body = emptyState('chart', '先登錄您的卡片，才能分析組合',
        '登錄後，這裡會逐一檢查餐飲、網購、超商等每個消費類別，看您哪張卡最強、哪裡是缺口。',
        '#cards', '去登錄我的卡片');
    } else {
      const analysis = (typeof E.portfolioAnalysis === 'function')
        ? E.portfolioAnalysis(DATA, owned, 1000) : portfolioFallback(owned);
      const coverage = (analysis && analysis.coverage) || [];
      const recs = ((analysis && analysis.recommendations) || []).slice(0, 3);
      const amount = (analysis && analysis.amount) || 1000;
      const gapCount = coverage.filter((x) => x.gap).length;
      const conditionalCount = coverage.filter((x) => !x.gap && x.best && x.best.conditionalEstimate).length;
      const coveredCount = coverage.length - gapCount - conditionalCount;
      const summaryText = gapCount
        ? `有 ${gapCount} 個類別是缺口${conditionalCount ? `，${conditionalCount} 類資格待確認` : ''}`
        : conditionalCount === coverage.length && coverage.length
          ? `${coverage.length} 類有候選卡，資格待確認`
          : conditionalCount
            ? `${coveredCount} 類已涵蓋，${conditionalCount} 類資格待確認`
            : '各類別都有不錯的卡';
      body = `
        <div class="scenario-bar" aria-label="分析摘要">
          <span class="s-item">${ic('wallet')}已登錄 ${owned.length} 張卡</span>
          <span class="s-item">${ic('chart')}以每類消費 ${money(amount)} 比較</span>
          <span class="s-item">${summaryText}</span>
        </div>
        <h3>${ic('chart')}各類別最強的卡</h3>
        <div class="coverage-grid">
        ${coverage.map((cov) => {
          const best = cov.best;
          const c = best ? cardObj(best.card) : null;
          const diff = best ? difficultyOf(best) : '';
          const net = best && typeof best.netReward === 'number' ? best.netReward : (best ? best.reward : null);
          return `<article class="coverage-card ${cov.gap ? 'gap' : ''}">
            <div class="coverage-head"><b>${esc(cov.category)}</b>
              ${cov.gap ? '<span class="tag warn">缺口</span>' : best?.conditionalEstimate
                ? '<span class="tag warn">資格待確認</span>' : '<span class="tag good">已涵蓋</span>'}</div>
            ${best && c ? `
              <div class="coverage-card-name">${esc(c.bank)} ${esc(c.name)}</div>
              <div class="coverage-rate"><b>${best.fixedReward ? unitAmount(best.fixedReward, '點') : best.rate + '%'}</b><span>${best.conditionalEstimate ? '條件估算' : best.fixedReward ? '固定贈點' : '回饋率'}${net != null ? `・約 ${money(net)}` : ''}</span></div>
              ${rewardBreakdown(best)}
              ${best.fxFeeEstimated ? `<span class="fx-estimate">手續費暫估 ${best.fxFeeRate}%</span>` : ''}
              ${prerequisiteChip(best.prerequisite)}
              ${best.designatedHint ? `<p class="meta">${esc(best.designatedHint)}</p>` : ''}
              <div class="coverage-bar" aria-hidden="true"><i style="width:${Math.max(4, Math.min(100, Math.round(best.rate / 6 * 100)))}%"></i></div>
              <div class="badge-row">
                ${best.payment && best.payment !== '實體刷卡' ? `<span class="tag">需用 ${esc(best.payment)}</span>` : ''}
                ${diff ? `<span class="tag diff ${DIFF_CLASS[diff] || ''}">${esc(diff)}</span>` : ''}
                ${isExpired(best) ? '<span class="tag bad">權益已到期／待確認</span>' : ''}
              </div>`
            : '<p class="meta">您登錄的卡在這個類別沒有明顯回饋，消費時可能只能拿基本回饋。</p>'}
          </article>`;
        }).join('')}
        </div>
        <div class="recommend-head">
          <h3>${ic('spark')}補齊缺口的推薦卡（前 3 名）</h3>
          <p>依能改善的類別與回饋差距排序。申辦前請評估年費與使用習慣。</p>
        </div>
        ${recs.length ? `<div class="result-list recommend-list">${recs.map((rec) => {
          const c = cardObj(rec.card);
          if (!c) return '';
          const feeText = annualFeeText(c);
          return `<article class="card-item">
            <div class="result-head">
              <span class="owned-dot" style="${bankStyle(c.bank)}" aria-hidden="true"></span>
              <div class="result-title">
                <div class="card-title">${esc(c.bank)} ${esc(c.name)}</div>
                <div class="bank-line">${esc(c.rewardType)}</div>
                ${(feeText || isExpired(c)) ? `<div class="badge-row">
                  ${feeText ? `<span class="tag">${esc(feeText)}</span>` : ''}
                  ${isExpired(c) ? '<span class="tag bad">權益已到期／待確認</span>' : ''}</div>` : ''}
                ${cardVerifiedAt(c) ? `<div class="verified-line">查證 ${esc(cardVerifiedAt(c))}</div>` : ''}
              </div>
            </div>
            <dl class="cond">
              <div class="cond-row"><dt>能改善</dt><dd>${improvementSummary(rec.improves)}</dd></div>
              <div class="cond-row"><dt>權益到期</dt><dd>${esc(c.benefitExpiry)}${expiryTag(c)}</dd></div>
            </dl>
            <div class="card-foot">
              <span class="foot-actions">
                <button type="button" class="btn small" data-portfolio-add="${esc(c.id)}">${ic('plus')}加入我的卡</button>
                <a class="btn secondary small" href="${esc(c.officialUrl)}" target="_blank" rel="noopener">銀行官方說明${ic('ext')}</a>
              </span>
              <span class="foot-meta">${feedbackLink(c, '#/portfolio')}</span>
            </div>
          </article>`;
        }).join('')}</div>`
        : `<div style="margin-top:14px">${emptyState('check', '您的組合已經很完整', '目前沒有明顯能補強缺口的推薦卡。', null, null)}</div>`}`;
    }
    app.innerHTML = `<div class="view">
      <section class="hero">
        <span class="eyebrow">${ic('chart')}我的組合分析</span>
        <h1>您的卡，<span class="hl">有沒有缺口？</span></h1>
        <p>逐一檢查每個消費類別：您最強的卡是哪張、回饋多少、要不要切換方案，以及還缺哪張卡補齊。</p>
        <div class="hero-stats">
          <div class="hero-stat"><b>${owned.length} 張</b><span>已登錄卡片</span></div>
          <div class="hero-stat"><b>${esc(dataDate())}</b><span>資料更新日期</span></div>
        </div>
      </section>
      <section class="panel">${body}
        <p class="meta" style="margin-top:18px">${esc(DATA.disclaimer)}</p>
      </section></div>`;
    app.querySelectorAll('[data-portfolio-add]').forEach((b) => b.addEventListener('click', () => {
      const card = DATA.cards.find((x) => x.id === b.dataset.portfolioAdd);
      setOwned([...new Set([...getOwned(), b.dataset.portfolioAdd])]);
      toast(`已加入 ${card ? card.bank + ' ' + card.name : '卡片'}`);
      viewPortfolio();
    }));
  }

  /* ---------- 結果頁 ---------- */
  function viewResults(params) {
    const q = params && [...params.keys()].length ? queryFromParams(params) : getQuery();
    app.innerHTML = `<div class="view">${queryForm(q, 'res', { title: '調整查詢條件', icon: 'search' })}<div id="resultsBox"></div></div>`;
    bindQueryForm('res', 'resultsBox', true);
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
    document.getElementById('tabLounge').addEventListener('click', () => { airportTab = 'lounge'; viewAirport(); refocusById('tabLounge'); });
    document.getElementById('tabTransfer').addEventListener('click', () => { airportTab = 'transfer'; viewAirport(); refocusById('tabTransfer'); });
    if (!owned.length) {
      document.getElementById('airportBody').innerHTML = emptyState('card', '您目前尚未登錄卡片',
        '登錄後，這裡會顯示您的卡可用的貴賓室與機場接送。', '#cards', '去登錄我的卡片');
      return;
    }
    if (airportTab === 'lounge') renderLounge(); else renderTransfer();
  }

  function benefitCard(c, rows, expiryOverride) {
    const expiry = expiryOverride || c.benefitExpiry;
    return `<article class="card-item">
      <div class="result-head">
        <span class="owned-dot" style="${bankStyle(c.bank)}" aria-hidden="true"></span>
        <div class="result-title"><div class="card-title">${esc(c.bank)} ${esc(c.name)}</div>
        <div class="bank-line"><span>權益到期 ${esc(expiry)}</span>${expiryOverride ? '' : expiryTag(c)}</div></div>
      </div>
      <dl class="cond">${rows.map(([k, v]) => `<div class="cond-row"><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
      <div class="card-foot">
        <a class="btn secondary small" href="${esc(c.officialUrl)}" target="_blank" rel="noopener">銀行官方說明${ic('ext')}</a>
        <span class="foot-meta">${cardVerifiedAt(c) ? `<span class="verified-line">查證 ${esc(cardVerifiedAt(c))}</span>` : ''}${feedbackLink(c, '#airport')}</span>
      </div>
    </article>`;
  }

  function renderLounge() {
    const body = document.getElementById('airportBody');
    let selectedCountry = '';
    body.innerHTML = `
      <label>國家（點選開啟清單，可搜尋）</label>
      <button type="button" class="btn secondary wide" id="countryPick" aria-haspopup="dialog" style="margin-top:0">${ic('globe')}<span id="countryPickText">選擇國家（目前：全部）</span></button>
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
    document.getElementById('countryPick').addEventListener('click', (e) => {
      openCountrySheet((code, name) => {
        selectedCountry = code;
        document.getElementById('countryPickText').textContent = `選擇國家（目前：${name}）`;
        fillAirports();
      }, e.currentTarget);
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
            // 接送區域以「機場 × 城市」配對呈現，避免誤以為任一機場皆可接送任一城市
            const routeText = t.routes
              ? Object.entries(t.routes).map(([a, cs]) => a + '：' + cs.join('、')).join('；')
              : t.cities.join('、');
            return benefitCard(c, [
              ['免費次數', t.timesPerYear + ' 次／年（單程接或送）'],
              ['適用機場', t.airports.join('、')],
              ['接送區域', routeText + '（限定區域，超出加價）'],
              ...(t.validUntil ? [['接送效期', '至 ' + t.validUntil]] : []),
              ['消費門檻', t.threshold],
              ['條件', t.conditions],
              ['使用方式', t.howTo + '（建議出發前數日預約，連假更早）']
            ], t.validUntil);
          }).join('')}</div>`
        : emptyState('car', '目前信用卡無可使用優惠',
            '您登錄的卡片在此機場／城市沒有免費接送權益。', null, null);
    };
    document.getElementById('transferSearch').addEventListener('click', doSearch);
    doSearch();
  }

  /* 國家選擇：手機底部燈箱（bottom sheet），桌機亦可使用 */
  let sheetReturnFocus = null;
  function openCountrySheet(onPick, trigger) {
    closeSheet(false);
    sheetReturnFocus = trigger || document.activeElement;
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
    wrap.addEventListener('keydown', (e) => trapTab(e, wrap));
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
  function closeSheet(restoreFocus = true) {
    const w = document.getElementById('sheetWrap');
    if (!w) return;
    w.remove(); syncScrollLock();
    if (restoreFocus && sheetReturnFocus && document.contains(sheetReturnFocus)) sheetReturnFocus.focus();
    sheetReturnFocus = null;
  }

  /* ---------- 國外專區 ---------- */
  function viewOverseas() {
    const q = getQuery();
    // 只還原與上次查詢同區的欄位。另一區獨立預填，避免帶入錯誤的幣別或店家。
    const jpQ = q.country === 'JP' ? q
      : { ...defaultQuery(), country: 'JP', currency: 'JPY', category: '日本消費' };
    const otherQ = q.country !== 'TW' && q.country !== 'JP' ? q
      : { ...defaultQuery(), country: 'KR', currency: 'KRW', category: '海外消費' };
    app.innerHTML = `<div class="view">
      <section class="hero jp-hero">
        <span class="jp-sun" aria-hidden="true"></span>
        <span class="eyebrow">${ic('yen')}日本專區</span>
        <h1>去日本，<span class="hl">刷哪張最划算？</span></h1>
        <p>日圓消費、PayPay 店家、藥妝與 Suica 儲值，日本的回饋規則和其他國家不一樣，這裡分開幫您算。</p>
      </section>
      <div class="paypay-card">
        <span class="paypay-badge">PayPay</span>
        <p><strong>PayPay 提醒：</strong>PayPay App 本身通常不能綁台灣發行的信用卡；在日本 PayPay 店家，多是透過台灣電子支付（如台新Pay+、玉山Wallet、全支付）掃碼付款，回饋與手續費依各支付公告。支付寶／微信支付綁台灣卡單筆超過人民幣200元另收3%平台費，且多不適用海外實體加碼。能刷卡的店，優先比較實體刷卡回饋。結帳選日圓（JPY）通常比選台幣划算，避免動態貨幣轉換（DCC）。</p>
      </div>
      <section class="panel">
        <h2><span class="h-ic">${ic('spark')}</span>日本熱門情境</h2>
        <p class="section-sub">點選後會帶入日本店家、類別及付款方式，沿用下方的金額、日期、請款幣別與交易型態。</p>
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
    bindQueryForm('jp', 'jpResults');
    bindQueryForm('ov', 'ovResults');
    const jpForm = document.getElementById('jpForm');
    app.querySelectorAll('[data-jp]').forEach((b) => b.addEventListener('click', () => {
      if (!jpForm.reportValidity()) return;
      jpForm.elements.country.value = 'JP';
      jpForm.elements.keyword.value = b.dataset.jp;
      jpForm.elements.category.value = b.dataset.cat;
      jpForm.elements.payment.value = b.dataset.pay;
      jpForm.requestSubmit();
      document.getElementById('jpResults').scrollIntoView({ behavior: 'smooth' });
    }));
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
      ${c.note ? `<p class="meta expiry-note">${esc(c.note)}</p>` : ''}
      <div class="card-foot">
        <a class="btn secondary small" href="${esc(c.officialUrl)}" target="_blank" rel="noopener">查看銀行最新權益${ic('ext')}</a>
        <span class="foot-meta">${cardVerifiedAt(c) ? `<span class="verified-line">查證 ${esc(cardVerifiedAt(c))}</span>` : ''}${feedbackLink(c, '#expiry')}</span>
      </div>
    </article>`;
  }
  function offerExpiryItem(o) {
    const c = o.card, days = o.days;
    const level = days < 0 || days < 30 ? 'urgent' : 'soon';
    return `<article class="expiry-item ${level}">
      <div class="expiry-top">
        <span class="owned-dot" style="${bankStyle(c.bank)}" aria-hidden="true"></span>
        <div>
          <div class="card-title">${esc(c.bank)} ${esc(c.name)}</div>
          <div class="bank-line"><span>${o.kind === 'coupon' ? '領券活動' : '限時加碼'}：${esc(o.name)}｜到期日 ${esc(o.expiry)}</span>
            ${days < 0 ? '<span class="tag bad">已到期，續辦待確認</span>' : days < 30 ? '<span class="tag bad">即將到期</span>' : '<span class="tag warn">90 天內到期</span>'}
          </div>
          <div class="bank-line"><span>卡片主權益到期日 ${esc(c.benefitExpiry)}（活動先結束，不代表整張卡到期）</span></div>
        </div>
        <div class="expiry-days"><b>${Math.abs(days)}</b><span>${days < 0 ? '已過期' : '剩餘天數'}（天）</span></div>
      </div>
      <div class="card-foot">
        <a class="btn secondary small" href="${esc(c.officialUrl)}" target="_blank" rel="noopener">查看銀行最新權益${ic('ext')}</a>
        <span class="foot-meta">${feedbackLink(c, '#expiry')}</span>
      </div>
    </article>`;
  }
  function viewExpiry() {
    const owned = getOwned();
    const expiring = E.expiringCards(DATA, owned, today(), 90);
    const offers = E.expiringOffers(DATA, owned, today(), 90);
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
          <div class="hero-stat"><b>${offers.length} 項</b><span>限時加碼／領券活動 90 天內到期</span></div>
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
        : offers.length
          ? '<p class="meta">卡片主權益 90 天內不會到期，但下方有限時加碼／領券活動即將結束。</p>'
          : emptyState('check', '太好了，近期不會到期', '您登錄的卡片權益與限時活動 90 天內都不會到期。', null, null)}
      </div>
      ${offers.length ? `<h2><span class="h-ic">${ic('ticket')}</span>限時加碼／領券活動到期（${offers.length} 項）</h2>
      <div style="margin-top:16px">${offers.map(offerExpiryItem).join('')}</div>` : ''}
      <h3>${ic('clock')}我所有卡片的到期日</h3>
      ${allOwned.map((c) => expiryItem(c, E.daysUntil(c.benefitExpiry, today()))).join('')}`}
      <div class="notice info" style="margin-top:20px">${ic('shield')}
        <span><strong>關於自動更新：</strong>銀行網站多有登入、驗證與版面變動，無法可靠地自動抓取最新權益。本工具以人工整理資料檔維護，並透過 GitHub Actions 每週自動檢查資料格式、即將到期權益與官方連結是否失效，發現問題會開 Issue 提醒維護者更新。</span></div>
      </section></div>`;
  }

  /* ---------- 路由（支援 #home 與 #/portfolio、#/results?k=… 兩種寫法） ---------- */
  const routes = { home: viewHome, cards: viewCards, results: viewResults, airport: viewAirport, overseas: viewOverseas, expiry: viewExpiry, portfolio: viewPortfolio };
  let importHandledFor = '';
  function handleImportHash(raw) {
    const m = raw.match(/^\/?import=(.+)$/);
    if (!m) return false;
    const code = decodeURIComponent(m[1]);
    if (importHandledFor === code) return true;
    importHandledFor = code;
    const decoded = decodeOwned(code);
    const clean = () => { history.replaceState(null, '', location.pathname + location.search + '#cards'); };
    if (!decoded || !Array.isArray(decoded.ids) || !decoded.ids.length) {
      clean(); route();
      toast('這個匯入連結的備份碼無法辨識，請確認連結完整');
      return true;
    }
    if (confirm(`要匯入備份碼裡的 ${decoded.ids.length} 張卡嗎？會與目前已登錄的卡合併。`)) {
      doImport(code, 'merge');
    }
    clean(); route();
    return true;
  }
  function route() {
    // 路由切換（上一頁／前進／點連結）先關所有彈出層，避免選單殘留在新頁面上；
    // 觸發按鈕可能已隨舊頁消失，不還焦點。closeSheet 為函式宣告、已提升可用。
    closeSheet(false);
    if (drawer.classList.contains('open')) setDrawer(false, false);
    const raw = (location.hash || '#home').slice(1);
    if (handleImportHash(raw)) return;
    const [pathPart, queryPart] = raw.split('?');
    const name = pathPart.replace(/^\//, '') || 'home';
    const params = new URLSearchParams(queryPart || '');
    (routes[name] || viewHome)(params);
    document.querySelectorAll('.bottom-nav a').forEach((a) => a.classList.toggle('active', a.dataset.nav === name));
    document.querySelectorAll('.drawer a').forEach((a) => {
      const href = (a.getAttribute('href') || '').replace(/^#\/?/, '');
      a.classList.toggle('active', href === name);
    });
    window.scrollTo({ top: 0 });
  }
  window.addEventListener('hashchange', route);

  /* ---------- PWA：Service Worker + 安裝提示 ---------- */
  const LS_INSTALL = 'ccFinder.installDismissed.v1';
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    navigator.serviceWorker.register('sw.js').catch(() => { /* 離線功能失敗不影響使用 */ });
  }
  function showInstallBanner(html, onInstall) {
    if (document.getElementById('installBanner')) return;
    const bar = document.createElement('div');
    bar.id = 'installBanner';
    bar.className = 'install-banner';
    bar.innerHTML = html;
    const main = document.getElementById('app');
    main.parentNode.insertBefore(bar, main);
    const dismiss = () => { localStorage.setItem(LS_INSTALL, '1'); bar.remove(); };
    const installBtn = bar.querySelector('[data-install]');
    if (installBtn && onInstall) installBtn.addEventListener('click', async () => { await onInstall(); dismiss(); });
    const closeBtn = bar.querySelector('[data-dismiss]');
    if (closeBtn) closeBtn.addEventListener('click', dismiss);
  }
  let deferredInstall = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstall = e;
    if (localStorage.getItem(LS_INSTALL)) return;
    showInstallBanner(
      `<span class="install-text">${ic('download')}<span><b>加入主畫面</b>結帳前一點就開，也能離線查詢。</span></span>
       <span class="install-actions">
         <button type="button" class="btn small" data-install>加入主畫面</button>
         <button type="button" class="btn secondary small" data-dismiss>不用了</button>
       </span>`,
      async () => { if (deferredInstall) { deferredInstall.prompt(); await deferredInstall.userChoice; deferredInstall = null; } });
  });
  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent || '');
  const isStandalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone;
  if (isIos && !isStandalone && !localStorage.getItem(LS_INSTALL)) {
    showInstallBanner(
      `<span class="install-text">${ic('share')}<span><b>加入主畫面</b>點 Safari 下方的「分享」，再選「加入主畫面」。</span></span>
       <span class="install-actions"><button type="button" class="btn secondary small" data-dismiss>知道了</button></span>`, null);
  }

  /* 供自動化 smoke test 使用 */
  window.__ccrf = { encodeOwned, decodeOwned, shareUrlFor, queryFromParams, difficultyOf, isExpired, getOwned, setOwned };

  setDrawer(false);
  updateOwnedCount();
  route();
})();
