/* 排名引擎：純函式，可在瀏覽器與 Node 測試中共用 */
(function (root) {
  function norm(s) { return String(s || '').trim().toLowerCase(); }
  function todayISO() { return new Date().toISOString().slice(0, 10); }

  // 行動支付清單（實體刷卡以外皆屬之）：rule.payments 含 '行動支付' 表示任一行動支付皆適用。
  const MOBILE_PAYMENTS = ['LINE Pay','街口支付','全支付','icash Pay','iPASS MONEY','悠遊付','台灣Pay','Pi拍錢包','全盈+PAY','橘子支付','歐付寶','Apple Pay','Google Pay','Samsung Pay','Garmin Pay','台新Pay','玉山Wallet','王品瘋Pay','PX Pay','FamiPay','OPEN錢包','HiPay','中油Pay','PayPay','Alipay支付寶','WeChat Pay微信支付'];
  function isMobilePayment(payment) { return MOBILE_PAYMENTS.includes(payment); }
  // 規則付款方式是否符合查詢：無限制→符合；含 '行動支付'→查詢為任一行動支付即符合；其餘須完全相同。
  function paymentMatches(rule, payment) {
    const pays = rule.payments;
    if (!pays || !pays.length) return true;
    if (!payment) return false;
    if (pays.includes(payment)) return true;
    if (pays.includes('行動支付') && isMobilePayment(payment)) return true;
    return false;
  }

  // 由關鍵字辨識付款方式（data.paymentKeywords: [{payment, keys}]，取最長命中關鍵字）
  function guessPayment(keyword, data) {
    const k = norm(keyword);
    if (!k) return null;
    let best = null, bestLen = 0;
    for (const item of (data && data.paymentKeywords) || []) {
      for (const key of item.keys || []) {
        const nk = norm(key);
        if (nk && k.includes(nk) && nk.length > bestLen) { best = item.payment; bestLen = nk.length; }
      }
    }
    return best;
  }

  // 由關鍵字推測類別
  function guessCategory(keyword, data) {
    const k = norm(keyword);
    if (!k) return null;
    let fallback = null;
    for (const item of data.keywordMap || []) {
      if (item.keys.some((key) => k.includes(norm(key)) || norm(key).includes(k))) {
        // 同時命中店家類別與支付工具時，以店家類別為準（支付方式另由 guessPayment 辨識）
        if (item.category !== '行動支付') return item.category;
        if (!fallback) fallback = item.category;
      }
    }
    return fallback;
  }

  // 取得難度：無腦刷0 / 需切換1 / 需領券2 / 需登錄3 / 需達標4 / 限新戶5
  // rule.difficulty 為合法標籤（或整數）時以該欄位為準；否則由 plan + conditions 推導，
  // 多種條件並存時以最難者為準：限新戶 > 需達標 > 需登錄 > 需領券 > 需切換 > 無腦刷。
  // rule.coupon（網銀/App領券加碼）存在時至少為「需領券」。
  const DIFFICULTY_LABELS = ['無腦刷', '需切換', '需領券', '需登錄', '需達標', '限新戶'];
  // query 提供時，難度只反映「本次查詢適用」的條件：不適用的領券加碼（類別/商家/效期不符）
  // 不得讓結果顯示「需領券」，該券改列入 otherOffers（見 bestForCard）。
  function difficultyOf(rule, query) {
    const r = rule || {};
    const couponCounts = !query || couponActive(r, query);
    if (couponCounts && typeof r.difficulty === 'string' && DIFFICULTY_LABELS.includes(r.difficulty)) {
      return { label: r.difficulty, level: DIFFICULTY_LABELS.indexOf(r.difficulty) };
    }
    if (couponCounts && Number.isInteger(r.difficulty) && r.difficulty >= 0 && r.difficulty < DIFFICULTY_LABELS.length) {
      return { label: DIFFICULTY_LABELS[r.difficulty], level: r.difficulty };
    }
    if (!couponCounts && typeof r.difficulty === 'string' && r.difficulty !== '需領券' && DIFFICULTY_LABELS.includes(r.difficulty)) {
      return { label: r.difficulty, level: DIFFICULTY_LABELS.indexOf(r.difficulty) };
    }
    let conditions = String(r.conditions || '');
    if (!couponCounts) conditions = conditions.replace(/[^。；]*領券[^。；]*/g, '');
    const text = [r.plan, conditions, couponCounts && r.coupon && r.coupon.claim].filter(Boolean).join(' ');
    let level = 0;
    if (/切換|方案/.test(text)) level = Math.max(level, 1);
    if ((couponCounts && r.coupon) || /領券|優惠券|加碼券/.test(text)) level = Math.max(level, 2);
    if (/登錄|搶|名額/.test(text)) level = Math.max(level, 3);
    if (/刷滿|達標|門檻|資產|任務|訂閱/.test(text)) level = Math.max(level, 4);
    if (/新戶/.test(text)) level = Math.max(level, 5);
    return { label: DIFFICULTY_LABELS[level], level };
  }

  function ruleMatches(rule, q) {
    // 國家：TW 國內 / JP 日本 / OVERSEAS 國外 / * 不限
    const countries = rule.countries || ['*'];
    const countryOk = countries.includes('*') ||
      countries.includes(q.country) ||
      (q.country !== 'TW' && countries.includes('OVERSEAS'));
    if (!countryOk) return false;
    // 類別或商家關鍵字
    const cats = rule.categories || [];
    const merchants = rule.merchants || [];
    const kw = norm(q.keyword);
    const merchantHit = kw && merchants.some((m) => kw.includes(norm(m)) || norm(m).includes(kw));
    // 付款方式型規則（類別含「行動支付」且限定支付工具）：使用者選了該支付工具即適用，
    // 不受消費類別限制（例如選 icash Pay 查餐飲，綁定加碼規則仍應命中）。
    const paymentRuleHit = cats.includes('行動支付') && isMobilePayment(q.payment) &&
      paymentMatches(rule, q.payment) &&
      !(rule.excludePayments && rule.excludePayments.includes(q.payment));
    const catOk = cats.includes('*') || (q.category && cats.includes(q.category)) || merchantHit || paymentRuleHit;
    if (!catOk) return false;
    // 商家限定規則（如威秀6折、foodpanda平台）必須命中商家關鍵字，僅類別相同不適用
    if (rule.merchantOnly && !merchantHit) return false;
    // 若規則限定商家且關鍵字明確不符、類別也只是一般消費，則不適用
    if (merchants.length && kw && !merchantHit && q.category === '一般消費') return false;
    // 付款方式（'行動支付' 為任一行動支付之通用標記）
    if (!paymentMatches(rule, q.payment)) return false;
    if (rule.excludePayments && q.payment && rule.excludePayments.includes(q.payment)) return false;
    // 金額門檻
    if (rule.minAmount && (q.amount || 0) < rule.minAmount) return false;
    // 日期條件
    const refDate = /^\d{4}-\d{2}-\d{2}/.test(q.date || '') ? q.date : todayISO();
    if (rule.validFrom && refDate < rule.validFrom) return false;
    if (rule.validUntil && refDate > rule.validUntil) return false;
    if (q.date) {
      const d = new Date(q.date + 'T12:00:00');
      if (!isNaN(d)) {
        const day = d.getDay();
        if (rule.weekendOnly && !(day === 0 || day === 6)) return false;
        if (rule.evenDayOnly && d.getDate() % 2 !== 0) return false;
        if (Array.isArray(rule.weekdays) && rule.weekdays.length && !rule.weekdays.includes(day)) return false;
      }
    }
    // 權益是否已過期（查詢日期晚於到期日則排除該規則所屬卡片權益，改以基本規則呈現並標示）
    return true;
  }

  // 網銀/App領券加碼：rule.coupon = {name, boost(加碼%), cap(加碼上限), claim(領取方式),
  // validity(效期說明), validFrom, validUntil, categories/merchants(適用範圍,選填), note}
  // 領券後回饋 = 方案回饋(依 rule.cap) + 加碼回饋(依 coupon.cap)，兩上限分開計算。
  function couponActive(rule, q) {
    const cp = rule && rule.coupon;
    if (!cp || !(cp.boost > 0)) return false;
    const query = q || {};
    const refDate = /^\d{4}-\d{2}-\d{2}/.test(query.date || '') ? query.date : todayISO();
    if (cp.validFrom && refDate < cp.validFrom) return false;
    if (cp.validUntil && refDate > cp.validUntil) return false;
    if (Array.isArray(cp.categories) && cp.categories.length &&
        !(query.category && cp.categories.includes(query.category))) return false;
    if (Array.isArray(cp.merchants) && cp.merchants.length) {
      const kw = norm(query.keyword);
      if (!kw || !cp.merchants.some((m) => kw.includes(norm(m)) || norm(m).includes(kw))) return false;
    }
    return true;
  }

  // 上限分列：每月（或 capPeriod 每期/每季/每週/每波）／每年／單筆／領券加碼分開標示。
  // cap 為 null 時，只有 capUnlimited:true（已查證）才顯示「無上限」，否則顯示「未確認」，
  // 不得預設無上限（避免與 conditions 內的年度/加碼上限互相矛盾）。
  function fmtMoney(n) { return 'NT$' + Number(n || 0).toLocaleString('zh-Hant-TW'); }
  function capInfo(rule, opts) {
    const r = rule || {};
    const o = opts || {};
    const rows = [];
    const period = r.capPeriod || '每月';
    const label = period + (r.capIsAddon ? '加碼' : '') + '上限';
    if (r.cap != null) {
      rows.push({ key: 'period', label, state: 'capped',
        text: fmtMoney(r.cap) + (o.rawReward != null && o.rawReward > r.cap ? '（本次金額已達上限）' : '') });
    } else if (r.capUnlimited) {
      rows.push({ key: 'period', label, state: 'unlimited', text: '無上限' });
    } else {
      rows.push({ key: 'period', label, state: 'unknown', text: '未確認' });
    }
    if (r.capYearly != null) {
      const unit = r.capYearlyUnit || '元';
      rows.push({ key: 'yearly', label: '每年上限', state: 'capped',
        text: (r.capYearlyNote ? r.capYearlyNote + ' ' : '') +
          Number(r.capYearly).toLocaleString('zh-Hant-TW') + ' ' + unit +
          (o.rawReward != null && o.rawReward > r.capYearly ? '（本次金額已達每年上限）' : '') });
    }
    if (r.capPerTxn != null) {
      rows.push({ key: 'perTxn', label: '單筆上限', state: 'capped',
        text: fmtMoney(r.capPerTxn) + (o.rawReward != null && o.rawReward > r.capPerTxn ? '（本次金額已達上限）' : '') });
    }
    if (o.coupon) {
      rows.push({ key: 'coupon', label: '領券加碼上限', state: o.coupon.cap != null ? 'capped' : 'unknown',
        text: o.coupon.cap != null ? fmtMoney(o.coupon.cap) : '未確認' });
    }
    return rows;
  }

  // 本次不適用的領券優惠（類別/商家/付款/效期不符）：列入「其他優惠」，不進適用條件與難度。
  // 已過期的券不再列出；同名券去重。
  function otherOffersOf(card, query) {
    const q = query || {};
    const refDate = /^\d{4}-\d{2}-\d{2}/.test(q.date || '') ? q.date : todayISO();
    const seen = new Set();
    const out = [];
    for (const rule of (card && card.rules) || []) {
      const cp = rule.coupon;
      if (!cp || !(cp.boost > 0)) continue;
      if (couponActive(rule, q) && ruleMatches(rule, q)) continue;
      if (cp.validUntil && refDate > cp.validUntil) continue;
      const key = (cp.name || '') + '|' + cp.boost;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ name: cp.name || 'App優惠券', boost: cp.boost, cap: cp.cap != null ? cp.cap : null,
        categories: cp.categories || null, claim: cp.claim || '', validity: cp.validity || '',
        note: cp.note || '', plan: rule.plan || '' });
    }
    return out;
  }

  // 顯示用條件文字：券不適用時移除 conditions/note 中領券相關子句，避免誤以為結帳前要先領券。
  function stripCouponText(text) {
    return String(text || '')
      .replace(/[^。；]*領券[^。；]*/g, '')
      .replace(/^[。；\s]+/, '').replace(/[。；]{2,}/g, '。').trim();
  }

  function estimate(rule, amount, q) {
    const raw = (amount || 0) * (rule.rate || 0) / 100;
    const capped = rule.cap == null ? raw : Math.min(raw, rule.cap);
    let couponReward = 0, couponCapped = false;
    if (couponActive(rule, q)) {
      const cpRaw = (amount || 0) * rule.coupon.boost / 100;
      couponReward = rule.coupon.cap == null ? cpRaw : Math.min(cpRaw, rule.coupon.cap);
      couponCapped = rule.coupon.cap != null && cpRaw > rule.coupon.cap;
    }
    return {
      raw: Math.round(raw), baseReward: Math.round(capped),
      couponReward: Math.round(couponReward), couponCapped,
      reward: Math.round(capped) + Math.round(couponReward),
      capped: rule.cap != null && raw > rule.cap
    };
  }

  // 海外交易手續費率（%）：國外消費預設 1.5%，可由 rule.fxFee / card.fxFee 覆寫，
  // fxFeeWaived 旗標或 conditions 寫明免手續費時為 0；國內消費一律 0。
  const FX_WAIVED_RE = /免.*(國外交易服務費|海外交易手續費|手續費)/;
  function fxFeeRateOf(card, rule, q) {
    if (!q.country || q.country === 'TW') return 0;
    if (rule.fxFeeWaived || card.fxFeeWaived) return 0;
    if (FX_WAIVED_RE.test(String(rule.conditions || ''))) return 0;
    const rate = rule.fxFee != null ? rule.fxFee : (card.fxFee != null ? card.fxFee : 1.5);
    return Number(rate) || 0;
  }

  // 為一張卡挑出此情境最佳規則（以扣除海外手續費後的 netReward 為準，國內等同 reward）。
  // data 為選填（提供 verifiedAt / lastUpdated 後備值），舊呼叫 bestForCard(card, q) 仍可用。
  function bestForCard(card, q, data) {
    const query = q || {};
    const matches = (card.rules || []).filter((r) => ruleMatches(r, query));
    if (!matches.length) return null;
    const refDate = /^\d{4}-\d{2}-\d{2}/.test(query.date || '') ? query.date : todayISO();
    const expired = card.benefitExpiry ? refDate > card.benefitExpiry : false;
    const verifiedAt = card.verifiedAt || (data && (data.verifiedAt || data.lastUpdated)) || null;
    let best = null;
    for (const rule of matches) {
      const est = estimate(rule, query.amount, query);
      const cpOn = couponActive(rule, query);
      const fxFeeRate = fxFeeRateOf(card, rule, query);
      const fxFee = Math.round((query.amount || 0) * fxFeeRate / 100);
      const diff = difficultyOf(rule, query);
      const cand = {
        card, rule, rate: rule.rate + (cpOn ? rule.coupon.boost : 0), baseRate: rule.rate,
        coupon: cpOn ? rule.coupon : null, couponReward: est.couponReward, baseReward: est.baseReward,
        cap: rule.cap, capUnlimited: !!rule.capUnlimited, capYearly: rule.capYearly != null ? rule.capYearly : null,
        capRows: capInfo(rule, { rawReward: est.raw, coupon: cpOn ? rule.coupon : null }),
        conditionsText: cpOn ? (rule.conditions || '') : stripCouponText(rule.conditions),
        noteText: cpOn ? (card.note || '') : stripCouponText(card.note),
        otherOffers: otherOffersOf(card, query),
        reward: est.reward, rawReward: est.raw,
        capped: est.capped, expiry: card.benefitExpiry,
        expired, difficulty: diff.label, difficultyLevel: diff.level, verifiedAt,
        fxFee, fxFeeRate, netReward: est.reward - fxFee, payment: query.payment || ''
      };
      if (!best || cand.netReward > best.netReward ||
          (cand.netReward === best.netReward && cand.reward > best.reward) ||
          (cand.netReward === best.netReward && cand.reward === best.reward && cand.rate > best.rate)) best = cand;
    }
    return best;
  }

  // 排序：已過期（expired）一律排在未過期之後，不受 sortKey / dir 影響。
  // sortKey: 'reward'（以 netReward 計）/ 'rate' / 'cap' / 'expiry' / 'easy'
  // 'easy'：難度低優先，其次 netReward 高、rate 高；忽略 dir（永遠最容易優先）。
  // 項目缺少新欄位時以預設值處理（expired=false、difficultyLevel 由 rule 推導或 0、netReward=reward）。
  function sortResults(list, sortKey, dir) {
    const mul = dir === 'asc' ? 1 : -1;
    const net = (x) => (x.netReward != null ? x.netReward : (x.reward || 0));
    const rew = (x) => (x.reward != null ? x.reward : net(x));
    const rate = (x) => x.rate || 0;
    const diffLevel = (x) => {
      if (x.difficultyLevel != null) return x.difficultyLevel;
      if (x.difficulty && DIFFICULTY_LABELS.includes(x.difficulty)) return DIFFICULTY_LABELS.indexOf(x.difficulty);
      if (x.rule) return difficultyOf(x.rule).level;
      return 0;
    };
    const val = (x) => {
      if (sortKey === 'rate') return rate(x);
      if (sortKey === 'cap') return x.cap != null ? x.cap : (x.capUnlimited || (x.rule && x.rule.capUnlimited) ? Number.POSITIVE_INFINITY : 0); // 未確認不當無上限
      if (sortKey === 'expiry') return x.expiry ? new Date(x.expiry).getTime() : 0;
      return net(x); // 'reward' 與預設
    };
    return [...list].sort((a, b) => {
      const expDiff = (a.expired ? 1 : 0) - (b.expired ? 1 : 0);
      if (expDiff !== 0) return expDiff;
      if (sortKey === 'easy') {
        return diffLevel(a) - diffLevel(b) || net(b) - net(a) || rate(b) - rate(a);
      }
      const d = (val(a) - val(b)) * mul;
      if (d !== 0) return d;
      return net(b) - net(a) || rew(b) - rew(a) || rate(b) - rate(a);
    });
  }

  // 主查詢：回傳 { owned: [...], recommended: [...] }（推薦最多 7 筆）
  function rankCards(data, ownedIds, query, sortKey, sortDir) {
    const q = Object.assign({ keyword: '', category: '一般消費', payment: '', amount: 1000, country: 'TW', date: '' }, query || {});
    if (!q.payment) {
      const guessedPay = guessPayment(q.keyword, data);
      if (guessedPay) q.payment = guessedPay;
    }
    if (!q.category || q.category === '一般消費') {
      const guessed = guessCategory(q.keyword, data);
      if (guessed) q.category = guessed;
    }
    if (q.country === 'JP' && (q.category === '一般消費' || q.category === '海外消費')) q.category = '日本消費';
    if (q.country !== 'TW' && q.country !== 'JP' && q.category === '一般消費') q.category = '海外消費';
    const ownedSet = new Set(ownedIds || []);
    const owned = [], others = [];
    for (const card of data.cards) {
      const r = bestForCard(card, q, data);
      if (!r) continue;
      (ownedSet.has(card.id) ? owned : others).push(r);
    }
    return {
      query: q,
      owned: sortResults(owned, sortKey || 'reward', sortDir || 'desc'),
      recommended: sortResults(others, sortKey || 'reward', sortDir || 'desc').slice(0, 7)
    };
  }

  // 首頁快速查詢狀態：與完整表單/上次查詢分離，一律從台灣/TWD/實體刷卡/一般消費開始，
  // 不繼承已儲存查詢的國家/幣別/類別/付款方式。只有明確海外情境（explicit，如點「日本藥妝」
  // 標籤）或關鍵字含「日本」時，該次查詢才切換國家。完整表單則保留使用者選的國家（不在此處理）。
  function quickQuery(input, data, todayStr) {
    const inp = input || {};
    const kw = String(inp.keyword || '').trim();
    const q = {
      keyword: kw, category: '一般消費', payment: '實體刷卡',
      amount: Math.max(1, Number(inp.amount || 1000)),
      country: 'TW', currency: 'TWD', date: todayStr || todayISO()
    };
    const guessedPay = guessPayment(kw, data);
    if (guessedPay) q.payment = guessedPay;
    const ex = inp.explicit || null;
    if (ex && ex.country) {
      q.country = ex.country;
      if (ex.currency) q.currency = ex.currency;
      if (ex.category) q.category = ex.category;
      if (ex.payment) q.payment = ex.payment;
    } else if (kw.includes('日本')) {
      q.country = 'JP'; q.currency = 'JPY';
    }
    return q;
  }

  function daysUntil(dateStr, todayStr) {
    const a = new Date((todayStr || todayISO()) + 'T12:00:00');
    const b = new Date(dateStr + 'T12:00:00');
    return Math.round((b - a) / 86400000);
  }

  // 權益到期中心：90 天內到期或已過期的已登錄卡
  function expiringCards(data, ownedIds, todayStr, withinDays) {
    const ownedSet = new Set(ownedIds || []);
    return data.cards
      .filter((c) => ownedSet.has(c.id) && c.benefitExpiry)
      .map((c) => ({ card: c, days: daysUntil(c.benefitExpiry, todayStr) }))
      .filter((x) => x.days <= (withinDays == null ? 90 : withinDays))
      .sort((a, b) => a.days - b.days);
  }

  // 機場貴賓室查詢（僅已登錄卡）
  function searchLounge(data, ownedIds, filters) {
    const f = filters || {};
    const ownedSet = new Set(ownedIds || []);
    const kw = norm(f.keyword);
    return data.cards.filter((c) => ownedSet.has(c.id) && c.lounge).filter((c) => {
      const l = c.lounge;
      if (f.country && !(l.countries.includes('*') || l.countries.includes(f.country))) return false;
      if (f.airport && l.airports.length && !l.airports.includes(f.airport)) return false;
      if (kw) {
        const hay = norm([c.bank, c.name, l.system, l.conditions].join(' '));
        if (!hay.includes(kw)) return false;
      }
      return true;
    });
  }

  // 國內機場接送查詢（僅已登錄卡）
  function searchTransfer(data, ownedIds, filters) {
    const f = filters || {};
    const ownedSet = new Set(ownedIds || []);
    return data.cards.filter((c) => ownedSet.has(c.id) && c.transfer).filter((c) => {
      const t = c.transfer;
      if (f.airport && !t.airports.includes(f.airport)) return false;
      if (f.city && !t.cities.includes(f.city) && !f.city.startsWith('其他')) return false;
      return true;
    });
  }

  // 卡片組合分析：逐類別看已登錄卡最佳回饋（逐一試所有付款方式，取 netReward 最高者），
  // 標出缺口（無可用卡或最佳 rate < 2%），並推薦最能補強組合的未登錄卡（最多 3 張）。
  const PORTFOLIO_CATEGORIES = ['餐飲', '網購', '超商', '超市量販', '交通', '加油', '旅遊訂房', '外送', '行動支付', '百貨', '藥妝', '影音訂閱', '海外消費', '日本消費', '一般消費'];
  function portfolioAnalysis(data, ownedIds, amount) {
    const amt = amount == null ? 1000 : amount;
    const today = todayISO();
    const ownedSet = new Set(ownedIds || []);
    const payments = ['', ...((data && data.payments) || [])];
    const isExpiredCard = (c) => !!(c.benefitExpiry && c.benefitExpiry < today);
    const countryOf = (category) => category === '海外消費' ? 'US' : (category === '日本消費' ? 'JP' : 'TW');

    // 單卡在某類別、試遍付款方式後的最佳結果（best.payment 為所用付款方式，'' 表示不限）
    function bestAcrossPayments(card, category) {
      let best = null;
      for (const payment of payments) {
        const r = bestForCard(card, { keyword: '', category, payment, amount: amt, country: countryOf(category), date: '' }, data);
        if (!r) continue;
        if (!best || r.netReward > best.netReward ||
            (r.netReward === best.netReward && r.rate > best.rate)) best = r;
      }
      return best;
    }

    const ownedCards = (data.cards || []).filter((c) => ownedSet.has(c.id) && !isExpiredCard(c));
    const coverage = PORTFOLIO_CATEGORIES.map((category) => {
      let best = null;
      for (const card of ownedCards) {
        const r = bestAcrossPayments(card, category);
        if (!r) continue;
        if (!best || r.netReward > best.netReward ||
            (r.netReward === best.netReward && r.rate > best.rate)) best = r;
      }
      return { category, best, gap: !best || best.rate < 2 };
    });

    const recommendations = [];
    for (const card of data.cards || []) {
      if (ownedSet.has(card.id) || isExpiredCard(card)) continue;
      let score = 0;
      const improves = [];
      for (const cov of coverage) {
        const cand = bestAcrossPayments(card, cov.category);
        const candRate = cand ? cand.rate : 0;
        const curRate = cov.best ? cov.best.rate : 0;
        const gain = Math.max(0, candRate - curRate);
        if (gain > 0) score += gain * (cov.gap ? 2 : 1);
        if (candRate - curRate >= 0.5) improves.push({ category: cov.category, fromRate: curRate, toRate: candRate });
      }
      if (score > 0) recommendations.push({ card, score: Math.round(score * 100) / 100, improves });
    }
    recommendations.sort((a, b) => b.score - a.score || b.improves.length - a.improves.length ||
      String(a.card.id).localeCompare(String(b.card.id)));

    return { amount: amt, coverage, recommendations: recommendations.slice(0, 3) };
  }

  // 已登錄卡備份碼：'CC1.' + base64url(JSON 陣列 of id)，瀏覽器與 Node 皆可。
  function utf8ToBase64Url(str) {
    let b64;
    if (typeof Buffer !== 'undefined') {
      b64 = Buffer.from(str, 'utf8').toString('base64');
    } else if (typeof TextEncoder !== 'undefined') {
      const bytes = new TextEncoder().encode(str);
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) {
        bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      }
      b64 = btoa(bin);
    } else {
      b64 = btoa(unescape(encodeURIComponent(str)));
    }
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function base64UrlToUtf8(payload) {
    const b64 = payload.replace(/-/g, '+').replace(/_/g, '/') +
      '='.repeat((4 - payload.length % 4) % 4);
    if (typeof Buffer !== 'undefined') return Buffer.from(b64, 'base64').toString('utf8');
    const bin = atob(b64);
    if (typeof TextDecoder !== 'undefined') {
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new TextDecoder().decode(bytes);
    }
    return decodeURIComponent(escape(bin));
  }

  function encodeOwned(ids) {
    const list = (Array.isArray(ids) ? ids : []).map((id) => String(id));
    return 'CC1.' + utf8ToBase64Url(JSON.stringify(list));
  }

  // 回傳 { ids: [有效 id], invalid: [未知 id] }（皆去重、保留順序）；格式錯誤回傳 null。
  // 前綴 'CC1.' 為正式格式，但無前綴時仍嘗試解碼；validIds 省略時全部視為有效。
  function decodeOwned(code, validIds) {
    if (typeof code !== 'string') return null;
    let payload = code.replace(/\s+/g, '');
    if (payload.startsWith('CC1.')) payload = payload.slice(4);
    if (!payload || !/^[A-Za-z0-9_-]+$/.test(payload) || payload.length % 4 === 1) return null;
    let parsed;
    try {
      parsed = JSON.parse(base64UrlToUtf8(payload));
    } catch (e) {
      return null;
    }
    if (!Array.isArray(parsed) || !parsed.every((id) => typeof id === 'string')) return null;
    const validSet = validIds == null ? null : new Set(validIds);
    const ids = [], invalid = [];
    for (const id of parsed) {
      const bucket = (!validSet || validSet.has(id)) ? ids : invalid;
      if (!bucket.includes(id)) bucket.push(id);
    }
    return { ids, invalid };
  }

  const api = { guessCategory, guessPayment, isMobilePayment, paymentMatches, MOBILE_PAYMENTS, ruleMatches, estimate, bestForCard, sortResults, rankCards, daysUntil, expiringCards, searchLounge, searchTransfer, difficultyOf, couponActive, capInfo, otherOffersOf, stripCouponText, quickQuery, DIFFICULTY_LABELS, portfolioAnalysis, encodeOwned, decodeOwned };
  root.RewardEngine = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
