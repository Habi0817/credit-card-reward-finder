/* 介面邏輯：hash 路由、localStorage 不記名登錄、查詢/機場/國外/到期頁 */
(function () {
  const DATA = window.CARD_DATA, E = window.RewardEngine;
  const LS_OWNED = 'ccFinder.owned.v1', LS_QUERY = 'ccFinder.query.v1';
  const app = document.getElementById('app');
  const today = () => new Date().toISOString().slice(0, 10);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money = (n) => 'NT$' + Number(n || 0).toLocaleString('zh-Hant-TW');

  function getOwned() { try { return JSON.parse(localStorage.getItem(LS_OWNED) || '[]'); } catch { return []; } }
  function setOwned(ids) { localStorage.setItem(LS_OWNED, JSON.stringify(ids)); updateOwnedCount(); }
  function updateOwnedCount() { document.getElementById('ownedCountLink').textContent = `我的卡片（${getOwned().length}）`; }
  function getQuery() {
    try { return Object.assign(defaultQuery(), JSON.parse(localStorage.getItem(LS_QUERY) || '{}')); } catch { return defaultQuery(); }
  }
  function defaultQuery() { return { keyword:'', category:'一般消費', payment:'實體刷卡', amount:1000, country:'TW', currency:'TWD', date:today() }; }
  function saveQuery(q) { localStorage.setItem(LS_QUERY, JSON.stringify(q)); }

  /* ---------- 選單抽屜 ---------- */
  const drawer = document.getElementById('drawer'), overlay = document.getElementById('drawerOverlay'), menuBtn = document.getElementById('menuBtn');
  function setDrawer(open) {
    drawer.classList.toggle('open', open);
    drawer.setAttribute('aria-hidden', String(!open));
    menuBtn.setAttribute('aria-expanded', String(open));
    overlay.hidden = !open;
  }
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
  function queryForm(q, idPrefix, opts) {
    opts = opts || {};
    return `<form id="${idPrefix}Form" class="panel" aria-label="查詢條件">
      <h2>${esc(opts.title || '查詢條件')}</h2>
      <label for="${idPrefix}Keyword">店家／平台／餐廳／商品關鍵字</label>
      <input id="${idPrefix}Keyword" name="keyword" type="search" placeholder="例如：享鴨、蝦皮、Netflix、全聯" value="${esc(q.keyword)}" autocomplete="off">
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
      ${opts.note ? `<p class="meta">${esc(opts.note)}</p>` : ''}
      <button class="btn" type="submit">🔎 幫我選最划算的卡</button>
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
      <div><label for="${id}Sort">排序方式</label>
      <select id="${id}Sort">
        <option value="reward" ${sortState.key==='reward'?'selected':''}>預估回饋金額</option>
        <option value="rate" ${sortState.key==='rate'?'selected':''}>回饋率</option>
        <option value="cap" ${sortState.key==='cap'?'selected':''}>回饋上限</option>
        <option value="expiry" ${sortState.key==='expiry'?'selected':''}>權益到期日</option>
      </select></div>
      <button type="button" class="btn secondary small" id="${id}Dir" aria-label="切換排序方向">${sortState.dir === 'desc' ? '由高到低 ↓' : '由低到高 ↑'}</button>
    </div>`;
  }
  function bindSort(id, rerender) {
    const sel = document.getElementById(id + 'Sort'), btn = document.getElementById(id + 'Dir');
    if (sel) sel.addEventListener('change', () => { sortState.key = sel.value; rerender(); });
    if (btn) btn.addEventListener('click', () => { sortState.dir = sortState.dir === 'desc' ? 'asc' : 'desc'; rerender(); });
  }

  function resultCard(r, idx, isBest) {
    const c = r.card, rule = r.rule;
    const needSwitch = rule.plan && !['一般消費'].includes(rule.plan);
    const days = E.daysUntil(c.benefitExpiry, today());
    return `<article class="card-item ${isBest ? 'best' : ''}">
      <span class="rank-badge ${isBest ? 'best-badge' : ''}">第 ${idx + 1} 名${isBest ? '・最推薦' : ''}</span>
      <div class="card-title">${esc(c.bank)} ${esc(c.name)}</div>
      <div class="bank">回饋形式：${esc(c.rewardType)}</div>
      <div class="reward-big">預估回饋 ${money(r.reward)} <span style="font-size:1.05rem">（${r.rate}%）</span></div>
      ${needSwitch ? `<div class="switch-note">👉 需要切換至「${esc(rule.plan)}」方案（或符合該方案條件）</div>` : ''}
      <div class="cond">
        <div><strong>適用條件：</strong>${esc(rule.conditions || '依銀行公告')}</div>
        <div><strong>每月回饋上限：</strong>${r.cap == null ? '無上限（或以信用額度為限）' : money(r.cap) + (r.capped ? '（本次金額已達上限）' : '')}</div>
        <div><strong>權益到期日：</strong>${esc(c.benefitExpiry)}${days < 0 ? ' <span class="tag bad">已過期，請查新權益</span>' : days <= 90 ? ` <span class="tag warn">剩 ${days} 天</span>` : ''}</div>
        ${c.note ? `<div><strong>提醒：</strong>${esc(c.note)}</div>` : ''}
      </div>
      <a class="btn secondary small" href="${esc(c.officialUrl)}" target="_blank" rel="noopener">查看銀行官方說明 ↗</a>
    </article>`;
  }

  function renderResultsInto(containerId, q) {
    const owned = getOwned();
    const res = E.rankCards(DATA, owned, q, sortState.key, sortState.dir);
    const el = document.getElementById(containerId);
    const countryName = (DATA.countries.find((c) => c.code === res.query.country) || {}).name || res.query.country;
    let html = `<section class="panel"><h2>查詢結果</h2>
      <p class="meta">情境：${esc(res.query.keyword || res.query.category)}｜類別：${esc(res.query.category)}｜付款：${esc(res.query.payment)}｜金額：${money(res.query.amount)}｜地點：${esc(countryName)}（${esc(res.query.currency)}）｜日期：${esc(res.query.date)}</p>
      ${sortBar(containerId)}
      <h3>🪪 您已登錄的卡片（由最划算排起）</h3>`;
    if (!owned.length) {
      html += `<div class="empty"><p><strong>您目前尚未登錄卡片</strong></p><p>先登錄您有的卡，之後查詢就會直接幫您挑最划算的一張。</p>
        <a class="btn" href="#cards">去登錄我的卡片</a></div>`;
    } else if (!res.owned.length) {
      html += `<div class="empty">您登錄的卡片在此情境沒有符合的回饋規則，請換個關鍵字或類別再試。</div>`;
    } else {
      html += res.owned.map((r, i) => resultCard(r, i, i === 0)).join('');
    }
    html += `<h3 style="margin-top:26px">🌟 推薦您申辦（您尚未登錄的卡，最多 7 張）</h3>`;
    html += res.recommended.length
      ? res.recommended.map((r, i) => resultCard(r, i, false)).join('')
      : '<div class="empty">目前沒有其他推薦卡片。</div>';
    html += `<p class="meta">${esc(DATA.disclaimer)}</p></section>`;
    el.innerHTML = html;
    bindSort(containerId, () => renderResultsInto(containerId, q));
  }

  /* ---------- 首頁 ---------- */
  function viewHome() {
    const q = getQuery();
    app.innerHTML = `
      <section class="hero"><h1>這筆消費，刷哪張最划算？</h1>
      <p>輸入店家或平台名稱，我們從您登錄的卡片中，挑出回饋最高的一張，並告訴您要切換什麼方案。</p></section>
      <form id="quickForm" class="panel" aria-label="快速查詢">
        <h2>⚡ 快速查詢</h2>
        <label for="quickKeyword">店家／平台／餐廳／商品</label>
        <input id="quickKeyword" name="keyword" type="search" placeholder="例如：享鴨、蝦皮、全聯、Netflix" value="${esc(q.keyword)}" autocomplete="off">
        <label for="quickAmount">大約多少錢（新台幣）</label>
        <input id="quickAmount" name="amount" type="number" min="1" inputmode="numeric" value="${esc(q.amount)}">
        <div class="chips" aria-label="熱門查詢">
          ${['享鴨','蝦皮','全聯','Netflix','Uber Eats','新光三越','日本藥妝'].map((k) => `<button type="button" class="chip" data-kw="${esc(k)}">${esc(k)}</button>`).join('')}
        </div>
        <button class="btn" type="submit">🔎 立刻查詢</button>
        <p class="meta">還沒登錄卡片？也可以先查，下方會推薦適合申辦的卡。登錄不記名、不需要卡號。</p>
        <a class="btn secondary" href="#cards">🪪 登錄我的卡片</a>
      </form>
      ${queryForm(q, 'full', { title: '完整查詢（可設定付款方式、日期、地點）' })}`;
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
  function viewCards() {
    const owned = getOwned();
    const banks = [...new Set(DATA.cards.map((c) => c.bank))];
    app.innerHTML = `<section class="panel"><h2>🪪 我的卡片（不記名登錄）</h2>
      <p>只記錄「您有哪幾張卡」在本機瀏覽器，<strong>不需要姓名、身分證或卡號</strong>，也不會上傳。</p>
      <h3>已登錄（${owned.length} 張）</h3>
      <div id="ownedList">${owned.length ? owned.map((id) => {
        const c = DATA.cards.find((x) => x.id === id); if (!c) return '';
        return `<div class="catalog-item"><div class="info"><strong>${esc(c.bank)} ${esc(c.name)}</strong><br>
          <span class="meta">${esc(c.rewardType)}｜權益到期 ${esc(c.benefitExpiry)}</span></div>
          <button class="btn danger small" data-remove="${esc(c.id)}">移除</button></div>`;
      }).join('') : '<div class="empty">您目前尚未登錄卡片，從下方清單加入您有的卡。</div>'}</div>
      <h3 style="margin-top:24px">加入卡片</h3>
      <label for="cardSearch">搜尋卡名或銀行</label>
      <input id="cardSearch" type="search" placeholder="例如：Richart、玉山、CUBE" autocomplete="off">
      <label for="bankFilter">依銀行篩選</label>
      <select id="bankFilter"><option value="">全部銀行</option>${options(banks, '')}</select>
      <div id="catalog" style="margin-top:16px"></div></section>`;
    const renderCatalog = () => {
      const kw = document.getElementById('cardSearch').value.trim().toLowerCase();
      const bank = document.getElementById('bankFilter').value;
      const ownedNow = getOwned();
      const list = DATA.cards.filter((c) => (!bank || c.bank === bank) &&
        (!kw || (c.bank + c.name).toLowerCase().includes(kw)));
      document.getElementById('catalog').innerHTML = list.length ? list.map((c) => {
        const has = ownedNow.includes(c.id);
        const best = Math.max(...c.rules.map((r) => r.rate));
        return `<div class="catalog-item"><div class="info"><strong>${esc(c.bank)} ${esc(c.name)}</strong><br>
          <span class="tag">最高約 ${best}%</span><span class="tag">到期 ${esc(c.benefitExpiry)}</span>
          ${c.lounge ? '<span class="tag good">貴賓室</span>' : ''}${c.transfer ? '<span class="tag good">機場接送</span>' : ''}
          <br><a href="${esc(c.officialUrl)}" target="_blank" rel="noopener">銀行官方說明 ↗</a></div>
          ${has ? '<span class="tag good">已登錄</span>' : `<button class="btn small" data-add="${esc(c.id)}">＋ 加入</button>`}</div>`;
      }).join('') : '<div class="empty">找不到符合的卡片。</div>';
      document.querySelectorAll('[data-add]').forEach((b) => b.addEventListener('click', () => {
        setOwned([...new Set([...getOwned(), b.dataset.add])]); viewCards();
      }));
    };
    document.getElementById('cardSearch').addEventListener('input', renderCatalog);
    document.getElementById('bankFilter').addEventListener('change', renderCatalog);
    document.querySelectorAll('[data-remove]').forEach((b) => b.addEventListener('click', () => {
      setOwned(getOwned().filter((id) => id !== b.dataset.remove)); viewCards();
    }));
    renderCatalog();
  }

  /* ---------- 結果頁 ---------- */
  function viewResults() {
    const q = getQuery();
    app.innerHTML = `${queryForm(q, 'res', { title: '調整查詢條件' })}<div id="resultsBox"></div>`;
    bindQueryForm('res', (nq) => renderResultsInto('resultsBox', nq));
    renderResultsInto('resultsBox', q);
  }

  /* ---------- 機場頁 ---------- */
  let airportTab = 'lounge';
  function viewAirport() {
    const owned = getOwned();
    app.innerHTML = `<section class="panel"><h2>✈️ 機場貴賓室／國內機場接送</h2>
      <p class="meta">只顯示您已登錄卡片的權益。使用前請確認消費門檻與預約規定。</p>
      <div class="tabs" role="tablist" aria-label="機場權益種類">
        <button class="tab" role="tab" id="tabLounge" aria-selected="${airportTab === 'lounge'}">🛋️ 機場貴賓室</button>
        <button class="tab" role="tab" id="tabTransfer" aria-selected="${airportTab === 'transfer'}">🚐 國內機場接送</button>
      </div>
      <div id="airportBody"></div></section>`;
    document.getElementById('tabLounge').addEventListener('click', () => { airportTab = 'lounge'; viewAirport(); });
    document.getElementById('tabTransfer').addEventListener('click', () => { airportTab = 'transfer'; viewAirport(); });
    if (!owned.length) {
      document.getElementById('airportBody').innerHTML = `<div class="empty"><p><strong>您目前尚未登錄卡片</strong></p>
        <p>登錄後，這裡會顯示您的卡可用的貴賓室與機場接送。</p><a class="btn" href="#cards">去登錄我的卡片</a></div>`;
      return;
    }
    if (airportTab === 'lounge') renderLounge(); else renderTransfer();
  }

  function renderLounge() {
    const body = document.getElementById('airportBody');
    let selectedCountry = '';
    body.innerHTML = `
      <label>國家（點選開啟清單，可搜尋）</label>
      <button type="button" class="btn secondary" id="countryPick" style="margin-top:0">🌍 選擇國家（目前：全部）</button>
      <label for="loungeAirport">機場</label>
      <select id="loungeAirport"><option value="">全部機場</option></select>
      <label for="loungeKeyword">關鍵字（例如：U.First、Priority Pass、長榮）</label>
      <input id="loungeKeyword" type="search" placeholder="輸入關鍵字" autocomplete="off">
      <button class="btn" id="loungeSearch">🔎 查詢我的貴賓室權益</button>
      <div id="loungeResults" style="margin-top:18px"></div>`;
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
        document.getElementById('countryPick').textContent = `🌍 選擇國家（目前：${name}）`;
        fillAirports();
      });
    });
    const doSearch = () => {
      const list = E.searchLounge(DATA, getOwned(), {
        country: selectedCountry, airport: airportSel.value,
        keyword: document.getElementById('loungeKeyword').value.trim()
      });
      document.getElementById('loungeResults').innerHTML = list.length ? list.map((c) => {
        const l = c.lounge;
        return `<article class="card-item"><div class="card-title">${esc(c.bank)} ${esc(c.name)}</div>
          <div class="cond"><div><strong>貴賓室系統：</strong>${esc(l.system)}</div>
          <div><strong>免費次數：</strong>${esc(l.timesLabel || (l.timesPerYear + ' 次／年'))}</div>
          <div><strong>適用範圍：</strong>${l.countries.includes('*') ? '全球合作貴賓室（依系統據點）' : esc(l.countries.join('、'))}</div>
          <div><strong>使用條件／門檻：</strong>${esc(l.conditions)}</div>
          <div><strong>使用方式：</strong>${esc(l.howTo)}</div></div>
          <a class="btn secondary small" href="${esc(c.officialUrl)}" target="_blank" rel="noopener">查看銀行官方說明 ↗</a></article>`;
      }).join('') : '<div class="empty"><strong>目前信用卡無可使用優惠</strong><br>您登錄的卡片在此條件下沒有貴賓室權益，可調整國家或關鍵字再查。</div>';
    };
    document.getElementById('loungeSearch').addEventListener('click', doSearch);
    doSearch();
  }

  function renderTransfer() {
    const body = document.getElementById('airportBody');
    const twAirports = DATA.countries.find((c) => c.code === 'TW').airports;
    body.innerHTML = `
      <label for="transferAirport">機場</label>
      <select id="transferAirport"><option value="">全部機場</option>${options(twAirports, '')}</select>
      <label for="transferCity">接送市區（出發／抵達城市）</label>
      <select id="transferCity"><option value="">全部城市</option>${options(DATA.transferCities, '')}</select>
      <button class="btn" id="transferSearch">🔎 查詢我的機場接送權益</button>
      <div id="transferResults" style="margin-top:18px"></div>`;
    const doSearch = () => {
      const list = E.searchTransfer(DATA, getOwned(), {
        airport: document.getElementById('transferAirport').value,
        city: document.getElementById('transferCity').value
      });
      document.getElementById('transferResults').innerHTML = list.length ? list.map((c) => {
        const t = c.transfer;
        return `<article class="card-item"><div class="card-title">${esc(c.bank)} ${esc(c.name)}</div>
          <div class="cond"><div><strong>免費次數：</strong>${t.timesPerYear} 次／年（單程接或送）</div>
          <div><strong>適用機場：</strong>${esc(t.airports.join('、'))}</div>
          <div><strong>接送區域：</strong>${esc(t.cities.join('、'))}（限定區域，超出加價）</div>
          <div><strong>消費門檻：</strong>${esc(t.threshold)}</div>
          <div><strong>條件：</strong>${esc(t.conditions)}</div>
          <div><strong>使用方式：</strong>${esc(t.howTo)}（建議出發前數日預約，連假更早）</div></div>
          <a class="btn secondary small" href="${esc(c.officialUrl)}" target="_blank" rel="noopener">查看銀行官方說明 ↗</a></article>`;
      }).join('') : '<div class="empty"><strong>目前信用卡無可使用優惠</strong><br>您登錄的卡片在此機場／城市沒有免費接送權益。</div>';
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
        <h2 style="margin:0">選擇國家</h2>
        <label for="sheetSearch">搜尋國家</label>
        <input id="sheetSearch" type="search" placeholder="例如：日本、韓國、美國" autocomplete="off">
        <div class="sheet-list" id="sheetList"></div>
        <button class="btn secondary" id="sheetClose">取消</button>
      </div>`;
    document.body.appendChild(wrap);
    const render = (kw) => {
      const items = [{ code: '', name: '全部國家' }, ...DATA.countries]
        .filter((c) => !kw || c.name.includes(kw));
      document.getElementById('sheetList').innerHTML = items.map((c) =>
        `<button type="button" data-code="${esc(c.code)}" data-name="${esc(c.name)}">${esc(c.name)}${c.currency ? `（${esc(c.currency)}）` : ''}</button>`).join('')
        || '<p class="meta">找不到這個國家。</p>';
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
  function closeSheet() { const w = document.getElementById('sheetWrap'); if (w) w.remove(); }

  /* ---------- 國外專區 ---------- */
  function viewOverseas() {
    const q = getQuery();
    const jpQ = Object.assign({}, q, { country: 'JP', currency: 'JPY', category: q.category === '一般消費' ? '日本消費' : q.category });
    const otherQ = Object.assign({}, q, { country: q.country === 'TW' || q.country === 'JP' ? 'KR' : q.country, category: '海外消費' });
    app.innerHTML = `
      <section class="hero"><h1>🌏 國外刷卡專區</h1><p>日本與其他國家分開查詢。海外消費通常另收約1.5%國外交易手續費，請把回饋與手續費一起比較。</p></section>
      <section class="panel"><h2>🇯🇵 日本專區（日圓 JPY／PayPay）</h2>
        <div class="notice"><strong>PayPay 提醒：</strong>PayPay App 本身通常不能綁台灣發行的信用卡；在日本 PayPay 店家，多是透過台灣電子支付（如台新Pay+、玉山Wallet、全支付）掃碼付款，回饋與手續費依各支付公告。能刷卡的店，優先比較實體刷卡回饋。結帳選日圓（JPY）通常比選台幣划算，避免動態貨幣轉換（DCC）。</div>
        <div class="chips">
          ${[['日本藥妝','藥妝','實體刷卡'],['唐吉訶德','藥妝','實體刷卡'],['Suica儲值','交通','Apple Pay'],['PayPay店家','日本消費','PayPay'],['日本餐廳','餐飲','實體刷卡']].map(([k,c,p]) =>
            `<button type="button" class="chip" data-jp="${esc(k)}" data-cat="${esc(c)}" data-pay="${esc(p)}">${esc(k)}</button>`).join('')}
        </div>
      </section>
      ${queryForm(jpQ, 'jp', { title: '日本消費查詢', note: '金額請換算成新台幣約略值，方便比較回饋。' })}
      <div id="jpResults"></div>
      <section class="panel"><h2>🌐 其他國家</h2><p class="meta">選擇國家與幣別後查詢；歐盟/英國實體消費部分卡片不回饋，請看卡片條件。</p></section>
      ${queryForm(otherQ, 'ov', { title: '其他國家消費查詢' })}
      <div id="ovResults"></div>`;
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
  function viewExpiry() {
    const owned = getOwned();
    const expiring = E.expiringCards(DATA, owned, today(), 90);
    const allOwned = DATA.cards.filter((c) => owned.includes(c.id))
      .sort((a, b) => a.benefitExpiry.localeCompare(b.benefitExpiry));
    app.innerHTML = `<section class="panel"><h2>⏰ 權益到期提醒</h2>
      <p class="meta">資料更新日期：${esc(DATA.lastUpdated)}。信用卡權益多為半年或一年一期，到期前請點官方連結確認最新權益。</p>
      ${!owned.length ? `<div class="empty"><p><strong>您目前尚未登錄卡片</strong></p><a class="btn" href="#cards">去登錄我的卡片</a></div>` : `
      <h3>90 天內到期／已過期（${expiring.length} 張）</h3>
      ${expiring.length ? expiring.map(({ card: c, days }) => `
        <article class="card-item"><div class="card-title">${esc(c.bank)} ${esc(c.name)}</div>
        <p>${days < 0 ? `<span class="tag bad">已過期 ${Math.abs(days)} 天</span>` : `<span class="tag warn">剩 ${days} 天到期</span>`}
        權益到期日：<strong>${esc(c.benefitExpiry)}</strong></p>
        <p class="meta">${esc(c.note || '')}</p>
        <a class="btn secondary small" href="${esc(c.officialUrl)}" target="_blank" rel="noopener">查看銀行最新權益 ↗</a></article>`).join('')
        : '<div class="empty">太好了，您登錄的卡片權益 90 天內都不會到期。</div>'}
      <h3 style="margin-top:24px">我所有卡片的到期日</h3>
      ${allOwned.map((c) => {
        const days = E.daysUntil(c.benefitExpiry, today());
        return `<div class="catalog-item"><div class="info"><strong>${esc(c.bank)} ${esc(c.name)}</strong><br>
          <span class="meta">到期 ${esc(c.benefitExpiry)}（${days < 0 ? '已過期' : '剩 ' + days + ' 天'}）</span></div>
          <a class="btn secondary small" href="${esc(c.officialUrl)}" target="_blank" rel="noopener">官方權益 ↗</a></div>`;
      }).join('')}`}
      <div class="notice" style="margin-top:18px"><strong>關於自動更新：</strong>銀行網站多有登入、驗證與版面變動，無法可靠地自動抓取最新權益。本工具以人工整理資料檔維護，並透過 GitHub Actions 每週自動檢查資料格式、即將到期權益與官方連結是否失效，發現問題會開 Issue 提醒維護者更新。</div>
      </section>`;
  }

  /* ---------- 路由 ---------- */
  const routes = { home: viewHome, cards: viewCards, results: viewResults, airport: viewAirport, overseas: viewOverseas, expiry: viewExpiry };
  function route() {
    const name = (location.hash || '#home').slice(1).split('?')[0];
    (routes[name] || viewHome)();
    document.querySelectorAll('.bottom-nav a').forEach((a) => a.classList.toggle('active', a.dataset.nav === name));
    window.scrollTo({ top: 0 });
  }
  window.addEventListener('hashchange', route);
  updateOwnedCount();
  route();
})();
