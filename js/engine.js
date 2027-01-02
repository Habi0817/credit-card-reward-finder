/* 排名引擎：純函式，可在瀏覽器與 Node 測試中共用 */
(function (root) {
  // 搜尋/比對共用正規化：全形轉半形（NFKC）、小寫、去除空白與標點，再套品牌別名，
  // 讓 Shopee/FamilyMart/五十嵐/ubereats/全形ＬＩＮＥ　Ｐａｙ 等寫法命中同一條規則。
  const ALIASES = [
    ['ok便利商店', 'ok超商'], ['okmart', 'ok超商'], ['hilife', '萊爾富'],
    ['familymart', '全家'], ['shopee', '蝦皮'], ['五十嵐', '50嵐'],
    ['pxmart', '全聯'], ['pxgo', '全聯'], ['熊貓', 'foodpanda'], ['網飛', 'netflix'],
    ['好市多', 'costco'], ['宜家', 'ikea'], ['starbucks', '星巴克'],
    ['mcdonalds', '麥當勞'], ['kfc', '肯德基'], ['watsons', '屈臣氏'],
    ['cosmed', '康是美'], ['matsukiyo', '松本清'], ['donki', '唐吉訶德'],
    ['臺鐵', '台鐵'], ['小七', '7eleven'], ['711', '7eleven']
  ];
  function norm(s) {
    let t = String(s || '').normalize('NFKC').toLowerCase()
      .replace(/[\s\-_'’‘"“”.,，。:：;；!！?？/\\|()（）\[\]【】·・+＋&＆]/g, '');
    for (const [from, to] of ALIASES) t = t.split(from).join(to);
    return t;
  }
  // 關鍵字與商家/類別鍵比對：完整包含，或使用者少打最後一字（如「星巴」→「星巴克」）。
  // 避免 uber 誤命中 ubereats、蝦皮誤命中蝦皮商城等前綴誤判。
  function containsEither(text, key) {
    return !!text && !!key && (text.includes(key) || (key.includes(text) && key.length - text.length <= 1));
  }
  // 預設日期一律用台灣日期（Asia/Taipei）：toISOString 是 UTC，台灣跨年 00:15 仍會回傳前一年 12/31，
  // 會讓快查沿用舊權益日期。now 可注入 Date/時間戳/ISO 字串供測試模擬時鐘。
  function todayISO(now) {
    const d = now == null ? new Date() : new Date(now);
    try {
      return new Intl.DateTimeFormat('en-CA',
        { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
    } catch (e) {
      return d.toISOString().slice(0, 10);
    }
  }

  // 行動支付清單（實體刷卡以外皆屬之）：rule.payments 含 '行動支付' 表示任一行動支付皆適用。
  const MOBILE_PAYMENTS = ['LINE Pay','街口支付','全支付','icash Pay','iPASS MONEY','悠遊付','台灣Pay','Pi拍錢包','全盈+PAY','橘子支付','歐付寶','Apple Pay','Google Pay','Samsung Pay','Garmin Pay','台新Pay','台新Pay+','台塑石油PAY','玉山Wallet','王品瘋Pay','PX Pay','FamiPay','OPEN錢包','HiPay','中油Pay','PayPay','Alipay支付寶','WeChat Pay微信支付'];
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
      if (item.keys.some((key) => containsEither(k, norm(key)))) {
        // 同時命中店家類別與支付工具時，以店家類別為準（支付方式另由 guessPayment 辨識）
        if (item.category !== '行動支付') return item.category;
        if (!fallback) fallback = item.category;
      }
    }
    return fallback;
  }

  // 取得難度：無腦刷0 / 需切換1 / 需綁定2 / 需領券3 / 需登錄4 / 需達標5 / 限新戶6
  // rule.difficulty 為合法標籤（或整數）時以該欄位為準；否則由 plan + conditions 推導，
  // 多種條件並存時以最難者為準：限新戶 > 需達標 > 需登錄 > 需領券 > 需綁定 > 需切換 > 無腦刷。
  // rule.coupon（網銀/App領券加碼）存在時至少為「需領券」；
  // rule.prerequisite（資格前提：綁定錢包/自扣/等級等，未滿足歸零或降級）存在時至少為「需綁定」，
  // 即使 rule.difficulty 明寫較低標籤亦然——前提未滿足的後果不得被低難度徽章掩蓋。
  const DIFFICULTY_LABELS = ['無腦刷', '需切換', '需綁定', '需領券', '需登錄', '需達標', '限新戶'];
  const DIFF = Object.fromEntries(DIFFICULTY_LABELS.map((label, i) => [label, i]));
  // 資格前提：rule 層級優先，其次 card 層級。kind zero=未滿足全歸零、tier=未滿足降級；
  // state unknown=使用者資格未知，預估為條件估算（金額照列、金額旁警示，不靜默當已確認）。
  function prerequisiteOf(card, rule) {
    return (rule && rule.prerequisite) || (card && card.prerequisite) || null;
  }
  // query 提供時，難度只反映「本次查詢適用」的條件：不適用的領券加碼（類別/商家/效期不符）
  // 不得讓結果顯示「需領券」，該券改列入 otherOffers（見 bestForCard）。
  function difficultyOf(rule, query) {
    const r = rule || {};
    const couponState = query ? couponStateOf(r, query)
      : (!r.coupon ? 'inactive'
        : r.coupon.status === 'exhausted' ? 'exhausted'
        : r.coupon.status === 'unconfirmed' ? 'conditional' : 'active');
    // 已用完的券領不到，不應讓難度顯示「需領券」；只有計入或條件式加碼才影響難度
    const couponCounts = couponState === 'active' || couponState === 'conditional';
    // kind:'designated' 為指定通路提示（非指定商家僅一般費率、指定通路才有加碼），
    // 不是累積門檻，不應把難度抬到「需達標」。
    const conditionalBoost = (couponState === 'conditional' &&
      (r.coupon.conditionalAlways || (r.coupon.thresholdAmount && (query?.amount || 0) < r.coupon.thresholdAmount))) ||
      (query && r.conditionalUpside && r.conditionalUpside.kind !== 'designated' && upsideApplicable(r, query) && !upsideCounted(r, query));
    // 資格前提（綁定/自扣/等級）至少需綁定；條件式加碼至少需達標
    const floor = Math.max(r.prerequisite ? DIFF['需綁定'] : 0,
      r.claimRequired ? DIFF['需領券'] : 0,
      r.activity?.label?.includes('登錄') ? DIFF['需登錄'] : 0,
      conditionalBoost ? DIFF['需達標'] : 0);
    const withFloor = (level) => {
      const lv = Math.max(level, floor);
      return { label: DIFFICULTY_LABELS[lv], level: lv };
    };
    if (couponCounts && typeof r.difficulty === 'string' && DIFFICULTY_LABELS.includes(r.difficulty)) {
      return withFloor(DIFFICULTY_LABELS.indexOf(r.difficulty));
    }
    if (couponCounts && Number.isInteger(r.difficulty) && r.difficulty >= 0 && r.difficulty < DIFFICULTY_LABELS.length) {
      return withFloor(r.difficulty);
    }
    if (!couponCounts && typeof r.difficulty === 'string' && r.difficulty !== '需領券' && DIFFICULTY_LABELS.includes(r.difficulty)) {
      return withFloor(DIFFICULTY_LABELS.indexOf(r.difficulty));
    }
    let conditions = String(r.conditions || '');
    if (r.coupon && !couponCounts) conditions = stripCouponText(conditions);
    const text = [r.plan, conditions, couponCounts && r.coupon && r.coupon.claim]
      .filter(Boolean).join(' ').replace(/免登錄|無須登錄|無門檻|免任務|免解任務/g, '');
    let level = 0;
    if (/切換|方案/.test(text)) level = Math.max(level, DIFF['需切換']);
    if (r.prerequisite) level = Math.max(level, DIFF['需綁定']);
    if ((couponCounts && r.coupon) || /領券|優惠券|加碼券/.test(text)) level = Math.max(level, DIFF['需領券']);
    // 條件式加碼（累積門檻/資格未知，未計入預估）至少為需達標；查詢金額本身達門檻已計入者不在此列
    if (conditionalBoost) level = Math.max(level, DIFF['需達標']);
    if (/登錄|搶|名額/.test(text)) level = Math.max(level, DIFF['需登錄']);
    if (/刷滿|達標|門檻|資產|任務|訂閱/.test(text)) level = Math.max(level, DIFF['需達標']);
    if (/新戶/.test(text)) level = Math.max(level, DIFF['限新戶']);
    return withFloor(level);
  }

  // 付款工具不等於實際交易型態。只用明示的門市／網路線索補足空值。
  function channelOf(q) {
    const kw = q.keyword || '';
    const store = q.channel === 'store' || /實體(?:店|門市|賣場|$)|門市|店內|到店付款|自助加油|加油站/.test(kw);
    const online = q.channel === 'online' || q.category === '網購' || /線上(?:購物|交易|消費|訂購|$)|網購|網路購物/.test(kw);
    if (store && online) return 'conflict';
    return store ? 'store' : online ? 'online' : '';
  }

  // 票券收納夾/收納盒/票夾等實體配件不是票券本身，不觸發票券/禮券/儲值排除；
  // 訂單同時含真電子票券/儲值時，移除配件詞後仍命中排除。
  function stripTicketAccessories(kw) {
    return String(kw || '').replace(/(?:電子票券|票券|禮券|儲值)(?:收納夾|收納盒|收納包|票夾|卡夾|夾|盒|套)/g, '');
  }

  function hits(kw, names, positive = false) {
    return !!kw && !!names?.some(name => {
      const key = norm(name);
      if (['電子票券','票券','禮券','儲值'].includes(key)) kw = stripTicketAccessories(kw);
      if (key === '分期') return kw.replace(/(?:非|不|未)分期/g, '').includes('分期');
      if (key.length === 1) return kw === key;
      if (key === 'uber' && kw.includes('ubereats')) return false;
      if (positive && ['非','不是','不適用'].some(prefix => kw.includes(prefix + key))) return false;
      return !!key && kw.includes(key);
    });
  }

  // 每個分支內的條件須全符合。避免把「A 店＋X」與「B 店＋Y」交叉套用。
  function matchesAlternative(part, q, kw, channel) {
    return (!part.channels || part.channels.includes(channel)) &&
      (!part.categories || part.categories.includes(q.category)) &&
      (!part.merchants || hits(kw, part.merchants, true)) &&
      (!part.requireKeywords || hits(kw, part.requireKeywords, true)) &&
      (!part.currencies || part.currencies.includes(q.currency)) &&
      (!part.excludeCurrencies || (q.currency && !part.excludeCurrencies.includes(q.currency))) &&
      paymentMatches(part, q.payment);
  }

  function ruleMatches(rule, q, ignorePeriod = false, context = null) {
    const countries = rule.countries || ['*'];
    const overseas = !!q.country && q.country !== 'TW';
    if (!(countries.includes('*') || countries.includes(q.country) ||
          (overseas && countries.includes('OVERSEAS')))) return false;
    if (rule.excludeCategories?.includes(q.category) || rule.excludePayments?.includes(q.payment)) return false;
    if (rule.minAmount && (q.amount || 0) < rule.minAmount) return false;
    if (rule.maxAmount != null && (q.amount || 0) > rule.maxAmount) return false;
    const date = /^\d{4}-\d{2}-\d{2}/.test(q.date || '') ? q.date : todayISO();
    if (!ignorePeriod && ((rule.validFrom && date < rule.validFrom) || (rule.validUntil && date > rule.validUntil))) return false;

    const kw = q.merchantKey ?? norm(q.keyword).replace(/王品瘋pay/g, '');
    const channel = q.resolvedChannel ?? channelOf(q);
    const merchants = rule.merchants || [];
    const merchantHit = hits(kw, merchants, true);
    const cats = rule.categories || [];
    const payHit = paymentMatches(rule, q.payment);
    if (rule.merchantOrPayment) {
      if (!merchantHit && !payHit) return false;
    } else {
      if (!payHit) return false;
      const paymentRuleHit = (cats.includes('行動支付') && isMobilePayment(q.payment)) ||
        (rule.paymentCategory && q.category === '行動支付');
      if (!(cats.includes('*') || cats.includes(q.category) || merchantHit || paymentRuleHit)) return false;
    }
    if (hits(kw, rule.excludeMerchants) || (!overseas && hits(kw, rule.excludeDomesticMerchants))) return false;
    // 組合排除：關鍵字須同時含兩詞才排除（如蝦皮+跨境、PChome+威秀代售），
    // 單詞本身仍是指定通路（酷澎火箭跨境、威秀官方購票不誤殺）。
    if (rule.excludeKeywordCombos?.some(combo => combo.every(w => kw.includes(norm(w))))) {
      if (merchantHit && rule.restrictionNote) context?.notes.add(rule.restrictionNote);
      return false;
    }
    const paymentStores = rule.paymentMerchants?.[q.payment];
    if (paymentStores && !hits(kw, paymentStores, true)) return false;
    if (overseas && rule.foreignMerchants && !hits(kw, rule.foreignMerchants, true)) return false;

    if (rule.excludeDates?.includes(date)) {
      if (merchantHit && rule.restrictionNote) context?.notes.add(rule.restrictionNote);
      return false;
    }
    if (rule.weekendOnly || rule.weekdays?.length || rule.evenDayOnly) {
      const day = new Date(date + 'T12:00:00Z').getUTCDay();
      if ((rule.weekendOnly && day !== 0 && day !== 6) ||
          (rule.weekdays?.length && !rule.weekdays.includes(day)) ||
          (rule.evenDayOnly && Number(date.slice(8, 10)) % 2 !== 0)) {
        if (merchantHit && rule.restrictionNote) context?.notes.add(rule.restrictionNote);
        return false;
      }
    }

    if (q.country === 'OTHER' && (rule.excludeCountries?.length ||
        (channel !== 'online' && (rule.excludeStoreCountries?.length || rule.pendingStoreCountries?.length)))) {
      context?.notes.add(rule.plan + '有地區限制，交易國家待確認，未計入');
      return false;
    }
    if (rule.excludeCountries?.includes(q.country)) {
      context?.notes.add(rule.plan + '不適用此地區，未計入');
      return false;
    }
    if (channel !== 'online' && (rule.excludeStoreCountries?.includes(q.country) ||
        rule.pendingStoreCountries?.includes(q.country))) {
      context?.notes.add(rule.plan + (channel === 'store' && rule.excludeStoreCountries?.includes(q.country)
        ? '排除此地區的門市交易，未計入' : '的地區或交易型態待確認，未計入'));
      return false;
    }
    if (rule.currencies?.length && !rule.currencies.includes(q.currency)) return false;
    if (rule.excludeCurrencies?.length && (!q.currency || rule.excludeCurrencies.includes(q.currency))) return false;
    if (overseas && rule.excludeForeignCurrencies?.length &&
        (!q.currency || rule.excludeForeignCurrencies.includes(q.currency))) return false;
    if (rule.localCurrencies && (!q.currency || rule.localCurrencies[q.country] !== q.currency)) return false;

    const designatedCategory = rule.designatedCategories?.includes(q.category);
    if ((rule.merchantOnly || designatedCategory) && !merchantHit) {
      if (context && (rule.designated || designatedCategory) && rule.rate > (context.hint?.rate || 0)) {
        context.hint = rule;
      }
      return false;
    }
    if (rule.requireKeywords && !hits(kw, rule.requireKeywords, true)) {
      if (merchantHit && rule.restrictionNote) context?.notes.add(rule.restrictionNote);
      return false;
    }
    if (rule.channelAlternatives && !rule.channelAlternatives.some(part => matchesAlternative(part, q, kw, channel))) {
      if (merchantHit && rule.restrictionNote) context?.notes.add(rule.restrictionNote);
      return false;
    }
    const onlineFallback = channel === 'online' && rule.onlineRate != null;
    if ((rule.channels && !rule.channels.includes(channel) && !onlineFallback) ||
        (rule.excludeChannels && (channel === 'conflict' || rule.excludeChannels.includes(channel)))) {
      if (!channel) context?.notes.add('請選擇實體門市或網路購物，未確認的交易型態優惠未計入');
      return false;
    }
    return true;
  }

  // 網銀/App領券加碼：rule.coupon = {name, boost(加碼%), cap(加碼上限), claim(領取方式),
  // validity(效期說明), validFrom, validUntil, categories/merchants(適用範圍,選填), note}
  // 領券後回饋 = 方案回饋(依 rule.cap) + 加碼回饋(依 coupon.cap)，兩上限分開計算。
  // coupon.status（券量狀態，省略視為 'available'）：'available' 可領，仍須使用者確認持有 /
  // 'unconfirmed' 狀態未確認、條件式顯示「有可用券時」不計入 /
  // 'exhausted' 已用完、不計入預估與排名，只標示已用完（不得呈現為可領的潛在加碼）。
  // statusNote/statusCheckedAt 記錄依據；statusFrom/statusUntil 限定狀態適用期間
  // （如 DAWAY 12月券已用完只影響12月查詢，11月查詢仍依原規則）。
  // 券狀態：'active' 已計入預估 / 'conditional' 範圍適用但累積門檻、資格或券量未知、只顯示不計入 /
  // 'exhausted' 範圍適用但券已用完、不計入 / 'inactive' 本次不適用（類別/商家/付款/幣別/效期不符，列入其他優惠）。
  // 確認狀態只來自當次查詢。相同券跨方案共用，跨卡或跨活動不得互相確認。
  function claimChoice(rule, q, kind) {
    const coupon = kind === 'coupon';
    const offer = coupon ? rule.coupon : rule.activity;
    const label = offer?.name || offer?.label || rule.plan;
    const key = [q.claimCardId, offer?.id || label].join(':');
    const value = (coupon ? q.couponClaims : q.activityClaims)?.[key];
    return { key, kind, label, checked: typeof value === 'boolean' ? value : null };
  }

  // coupon.requires 的獨立確認選項（與領券分開勾選，存 activityClaims）。
  function requirementChoice(cp, req, q) {
    const key = [q.claimCardId, cp.id || cp.name, req.id || req.label].join(':');
    const value = q.activityClaims?.[key];
    return { key, kind: 'activity', label: req.label, checked: typeof value === 'boolean' ? value : null };
  }

  function couponAt(cp, date) {
    if (!cp || ((!cp.statusFrom || date >= cp.statusFrom) && (!cp.statusUntil || date <= cp.statusUntil))) return cp;
    return { ...cp, status: 'available', statusNote: '', statusCheckedAt: '' };
  }

  function couponStateOf(rule, q) {
    const cp = rule && rule.coupon;
    if (!cp || !(cp.boost > 0 || cp.fixedReward > 0)) return 'inactive';
    const query = q || {};
    const refDate = /^\d{4}-\d{2}-\d{2}/.test(query.date || '') ? query.date : todayISO();
    if (cp.validFrom && refDate < cp.validFrom) return 'inactive';
    if (cp.validUntil && refDate > cp.validUntil) return 'inactive';
    if (Array.isArray(cp.categories) && cp.categories.length &&
        !(query.category && cp.categories.includes(query.category))) return 'inactive';
    if (Array.isArray(cp.merchants) && cp.merchants.length) {
      const kw = norm(query.keyword);
      if (!kw || !cp.merchants.some((m) => containsEither(kw, norm(m)))) return 'inactive';
    }
    if (Array.isArray(cp.excludeCategories) && query.category && cp.excludeCategories.includes(query.category)) return 'inactive';
    if (Array.isArray(cp.excludeMerchants) && cp.excludeMerchants.length) {
      const kw = norm(query.keyword);
      if (kw && cp.excludeMerchants.some((m) => stripTicketAccessories(kw).includes(norm(m)))) return 'inactive';
    }
    if (Array.isArray(cp.excludeKeywordCombos) && cp.excludeKeywordCombos.length) {
      const kw = norm(query.keyword);
      if (kw && cp.excludeKeywordCombos.some((combo) => combo.every((w) => kw.includes(norm(w))))) return 'inactive';
    }
    // 付款方式範圍：payments 為認列清單（直接刷卡/感應支付），excludePayments 為排除清單
    if (!paymentMatches(cp, query.payment)) return 'inactive';
    if (Array.isArray(cp.excludePayments) && query.payment && cp.excludePayments.includes(query.payment)) return 'inactive';
    // 幣別/交易地範圍（如 Richart LINE Pay券限台灣新臺幣交易）
    if (Array.isArray(cp.currencies) && cp.currencies.length &&
        !cp.currencies.includes(query.currency)) return 'inactive';
    if (Array.isArray(cp.countries) && cp.countries.length &&
        !cp.countries.includes(query.country)) return 'inactive';
    // 券量狀態（限定 statusFrom~statusUntil 期間內才生效）：已用完不計入、未確認條件式顯示
    const status = couponAt(cp, refDate).status;
    if (status === 'exhausted' || status === 'used') return 'exhausted';
    if (status && status !== 'available') return 'conditional';
    // 累積門檻未知：單筆金額本身達門檻（含本筆達標）才計入，否則條件式顯示
    if (cp.thresholdAmount && (cp.cumulative ? accumulated(query, cp, cp.name) : query.amount || 0) < cp.thresholdAmount) return 'conditional';
    if (cp.conditionalAlways) return 'conditional';
    // coupon.requires：領券外另有獨立資格（如當月滿3筆），須逐項確認才計入；
    // 只確認領券仍為 conditional，未確認的條件不得預設達成。
    const requiresMet = (cp.requires || []).every((req) =>
      requirementChoice(cp, req, query).checked === true);
    return requiresMet && claimChoice(rule, query, 'coupon').checked === true ? 'active' : 'conditional';
  }
  function couponActive(rule, q) { return couponStateOf(rule, q) === 'active'; }
  function couponApplicable(rule, q) { return couponStateOf(rule, q) !== 'inactive'; }
  // 非券的條件式加碼（如蝦皮卡帳單累積達標後加1%）：同樣不計入預估，僅顯示潛在回饋。
  function upsideCounted(rule, q) {
    const up = rule && rule.conditionalUpside;
    return !!(up && up.thresholdAmount && accumulated(q || {}, up, up.label) >= up.thresholdAmount);
  }
  // 條件式加碼可限定付款方式/期間（如新申辦指定行動支付+2%）：不符時不顯示、不計潛在回饋。
  function upsideApplicable(rule, q) {
    const up = rule && rule.conditionalUpside;
    if (!up) return false;
    const query = q || {};
    const date = /^\d{4}-\d{2}-\d{2}/.test(query.date || '') ? query.date : todayISO();
    if (up.validFrom && date < up.validFrom) return false;
    if (up.validUntil && date > up.validUntil) return false;
    if (up.payments?.length && !up.payments.includes(query.payment)) return false;
    if (up.currencies?.length && !up.currencies.includes(query.currency)) return false;
    if (up.countries?.length && !up.countries.includes(query.country)) return false;
    return true;
  }

  // 上限分列：每月（或 capPeriod 每期/每季/每週/每波）／每年／單筆／領券加碼分開標示。
  // cap 為 null 時，只有 capUnlimited:true（已查證）才顯示「無上限」，否則顯示「未確認」，
  // 不得預設無上限（避免與 conditions 內的年度/加碼上限互相矛盾）。
  function fmtMoney(n) { return 'NT$' + Number(n || 0).toLocaleString('zh-Hant-TW'); }
  function capValue(n, unit) {
    return !unit || unit === '元' ? fmtMoney(n) : Number(n).toLocaleString('zh-TW') + ' ' + unit;
  }
  function capStatus(part) {
    if (!part) return '';
    const text = { below: '未達', at: '恰達上限', over: '超過上限', exhausted: '額度已用完' }[part.state];
    if (!text) return '';
    const balance = part.used != null ? '，本筆前可用 ' + capValue(part.remaining, part.unit) : '';
    return '（' + text + balance + '）';
  }
  function capInfo(rule, opts) {
    const r = rule || {}, o = opts || {}, rows = [];
    const parts = o.parts || [];
    const main = parts.find(p => p.kind !== 'base');
    const period = r.capPeriod || '每月';
    function add(key, label, limit, unit, part, prefix = '') {
      const fallback = !o.parts && !r.capIsAddon && o.rawReward > limit
        ? (key === 'yearly' ? '（本次金額已達每年上限）' : '（本次金額已達上限）') : '';
      rows.push({ key, label, state: 'capped', text: prefix + capValue(limit, unit) + (capStatus(part) || fallback) });
    }
    const label = period + (r.capIsAddon ? '加碼' : '') + '上限';
    const limit = r.addonCap ?? r.cap;
    if (r.spendCap != null) {
      add('period', period + '加速消費上限', r.spendCap, '元', o.spend);
    } else if (limit != null) {
      add('period', label, limit, r.capUnit, main);
    } else {
      rows.push({ key: 'period', label, state: r.capUnlimited ? 'unlimited' : 'unknown',
        text: r.capUnlimited ? '無上限' : '未確認' });
    }
    for (const x of [r.extraAddon, ...(r.extraAddons || [])].filter(Boolean)) {
      add('extra-' + (x.key || x.label), x.period + x.label + '上限', x.cap, x.unit, parts.find(p => p.label === x.label));
    }
    if (r.sharedCap) {
      const x = r.sharedCap;
      add('shared', x.period + x.label + '上限', x.cap, r.capUnit, main?.shared);
    }
    if (r.capYearly != null) {
      const prefix = [r.capYearlyNote, r.annualBaseRate != null ? '每帳單年度' : ''].filter(Boolean).join(' ');
      add('yearly', '每年上限', r.capYearly, r.capYearlyUnit || '元', parts.find(p => p.limit === r.capYearly),
        prefix ? prefix + ' ' : '');
    }
    if (r.capPerTxn != null) add('perTxn', '單筆上限', r.capPerTxn, r.capUnit, main?.txn);
    if (r.baseRate != null && r.addonRate != null) {
      rows.push({ key: 'base', label: '基本回饋', state: r.baseUnlimited ? 'unlimited' : 'unknown',
        text: r.baseRate + '%（' + (r.baseUnlimited ? '無上限' : '上限未確認') +
          '，' + (r.addonLabel || '加碼') + ' ' + r.addonRate + '% 另計）' });
    }
    const cp = o.coupon;
    if (cp?.fixedReward != null) {
      rows.push({ key: 'coupon', label: cp.fixedUnit ? '滿額贈點' : '領券現折', state: 'capped',
        text: (cp.fixedUnit ? cp.fixedReward + ' ' + cp.fixedUnit + '起（累計滿額級距，最高 ' + (cp.cap ?? cp.fixedReward) + ' ' + cp.fixedUnit + '，非百分比）'
          : fmtMoney(cp.fixedReward) + '（單筆固定金額，非百分比）') });
    } else if (cp) {
      const label = (cp.capPeriod || '') + '領券加碼上限';
      if (cp.cap != null) add('coupon', label, cp.cap, cp.capUnit, parts.find(p => p.kind === 'coupon'));
      else rows.push({ key: 'coupon', label, state: 'unknown', text: '未確認' });
    }
    return rows;
  }

  // 條件式券的潛在回饋（累計滿額級距取最高已達級距，未達最低級距以最低級距提示）。
  function couponPotential(cp, q) {
    let raw = cp.fixedReward ?? (q.amount || 0) * (cp.boost || 0) / 100;
    if (Array.isArray(cp.tiers) && cp.tiers.length) {
      const total = accumulated(q, cp, cp.name);
      const tier = [...cp.tiers].sort((x, y) => x.thresholdAmount - y.thresholdAmount)
        .filter(t => total >= t.thresholdAmount).pop();
      raw = tier ? tier.fixedReward : cp.tiers[0].fixedReward;
    }
    return roundReward(Math.min(raw, cp.cap ?? Infinity), cp.rounding);
  }

  // 卡片層級獨立條件式活動（card.conditionalOffers）：與最佳規則並列呈現，
  // 不因指定通路規則勝出而消失，也不計入預估與排名（如玉山旅遊滿額禮適用
  // 玉山個人信用卡，百大指定消費與滿額禮可同享）。
  function cardConditionalOffer(card, q) {
    for (const offer of (card && card.conditionalOffers) || []) {
      if (couponStateOf({ coupon: offer }, q) === 'conditional')
        return { offer, reward: couponPotential(offer, q) };
    }
    return null;
  }

  // 本次不適用的領券優惠（類別/商家/付款/效期不符）：列入「其他優惠」，不進適用條件與難度。
  // 已過期的券不再列出；同名券去重。
  function otherOffersOf(card, query) {
    const q = query || {};
    const refDate = /^\d{4}-\d{2}-\d{2}/.test(q.date || '') ? q.date : todayISO();
    const seen = new Set();
    const out = [];
    for (const rule of (card && card.rules) || []) {
      const cp = couponAt(rule.coupon, refDate);
      if (!cp || !(cp.boost > 0 || cp.fixedReward > 0)) continue;
      // 同一張券可跨方案成立，不能因其中一個指定方案未命中而重複列出。
      if (couponApplicable(rule, q) && card.rules.some(r => r.coupon === rule.coupon && ruleMatches(r, q))) continue;
      if ((cp.validFrom && refDate < cp.validFrom) || (cp.validUntil && refDate > cp.validUntil)) continue;
      const key = (cp.name || '') + '|' + (cp.fixedReward != null ? 'fixed' + cp.fixedReward : cp.boost);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ name: cp.name || 'App優惠券',
        boost: cp.fixedReward != null ? null : cp.boost,
        fixedReward: cp.fixedReward != null ? cp.fixedReward : null,
        cap: cp.cap ?? null, unit: cp.capUnit, period: cp.capPeriod,
        categories: cp.categories || null, claim: cp.claim || '', validity: cp.validity || '',
        note: cp.note || '', plan: rule.plan || '',
        status: cp.status === 'used' ? 'exhausted' : (cp.status || 'available'), statusNote: cp.statusNote || '',
        statusCheckedAt: cp.statusCheckedAt || '' });
    }
    for (const cp of (card && card.conditionalOffers) || []) {
      if (!(cp.boost > 0 || cp.fixedReward > 0)) continue;
      if (couponStateOf({ coupon: cp }, q) !== 'inactive') continue; // 適用時並列主結果，不重複列
      if ((cp.validFrom && refDate < cp.validFrom) || (cp.validUntil && refDate > cp.validUntil)) continue;
      const key = (cp.name || '') + '|' + (cp.fixedReward != null ? 'fixed' + cp.fixedReward : cp.boost);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ name: cp.name || 'App優惠券',
        boost: cp.fixedReward != null ? null : cp.boost,
        fixedReward: cp.fixedReward != null ? cp.fixedReward : null,
        cap: cp.cap ?? null, unit: cp.capUnit, period: cp.capPeriod,
        categories: cp.categories || null, claim: cp.claim || '', validity: cp.validity || '',
        note: cp.note || '', plan: '',
        status: cp.status || 'available', statusNote: cp.statusNote || '',
        statusCheckedAt: cp.statusCheckedAt || '' });
    }
    for (const o of (card && card.otherOffers) || []) {
      if ((o.validFrom && refDate < o.validFrom) || (o.validUntil && refDate > o.validUntil)) continue;
      out.push({ name: o.name || '其他活動', boost: o.boost != null ? o.boost : null,
        text: o.text || '', cap: o.cap != null ? o.cap : null,
        categories: o.categories || null, claim: o.claim || '', validity: o.validity || '',
        note: o.note || '', plan: o.plan || '',
        status: o.status || 'available', statusNote: o.statusNote || '',
        statusCheckedAt: o.statusCheckedAt || '' });
    }
    return out;
  }

  // 顯示用條件文字：券不適用時移除 conditions/note 中領券相關子句，避免誤以為結帳前要先領券。
  function stripCouponText(text) {
    return String(text || '')
      .replace(/[^。；]*領[^。；]*券[^。]*/g, '')
      .replace(/^[。；\s]+/, '').replace(/[。；]{2,}/g, '。').trim();
  }

  function roundReward(value, mode) {
    return mode === 'floor' ? Math.floor(value + 1e-9) : Math.round(value + 1e-9);
  }
  // 一次選案共用欄位定義，試算不寫回 usage，不會因比較候選方案而重複扣額。
  function usageField(q, kind, id, label, limit, period, unit, maxValid = limit) {
    const key = [q.claimCardId, kind, id, period, unit].join(':');
    const input = q.usage?.[key];
    const valid = Number.isSafeInteger(input) && input >= 0 && (kind === 'spent' || input <= maxValid);
    const field = { key, kind, label, limit, period, unit, value: valid ? input : null };
    q.fields?.set(key, field);
    return field;
  }

  function accumulated(q, offer, label) {
    const field = usageField(q, 'spent', offer.capKey || label, label, offer.thresholdAmount,
      offer.capPeriod || '每月', '元');
    return Number(q.amount || 0) + (field.value || 0);
  }

  // 每個限制與未捨入分項比較。remaining 是本筆前可用量，used 為 null 表示未填。
  function constrain(q, raw, spec) {
    const { cap: limit, period, unit, id, label, txn } = spec;
    const field = txn ? null : usageField(q, 'used', id, label, limit, period, unit, spec.maxValid);
    const used = field?.value ?? null;
    // 撤回較高帳單上限後，同一活動已取得的回饋可能比暫估上限高。
    const remaining = Math.max(0, limit - (used || 0));
    const state = remaining === 0 ? 'exhausted' :
      raw > remaining ? 'over' : raw === remaining ? 'at' : 'below';
    return { key: field?.key, label, limit, period, unit, used, remaining, state };
  }

  function rewardPart(q, kind, label, rate, raw, spec) {
    const unit = spec.unit || '元';
    const ceiling = spec.cap == null ? null : constrain(q, raw, { ...spec, label, unit });
    const txn = spec.perTxn == null ? null : constrain(q, raw,
      { cap: spec.perTxn, period: '單筆', txn: true, label, unit });
    const shared = spec.shared ? constrain(q, raw, { ...spec.shared, id: spec.shared.key, unit }) : null;
    const allowed = Math.min(raw, ceiling?.remaining ?? Infinity, txn?.remaining ?? Infinity, shared?.remaining ?? Infinity);
    // 固定贈點或折抵不能依剩餘額度拆成零頭。
    const credited = rate == null && allowed < raw ? 0 : allowed;
    return {
      kind, label, rate, raw, unit, amount: roundReward(credited, spec.rounding), credited,
      limit: null, period: '', used: null, remaining: null, state: spec.unlimited ? 'unlimited' : 'unknown',
      ...ceiling, txn, shared, capped: raw > allowed
    };
  }

  function estimate(rule, amount, q) {
    const query = { ...q, amount, date: q?.date || todayISO(), fields: new Map() };
    const context = { options: new Map(), notes: new Set() };
    const active = (!rule.validFrom || query.date >= rule.validFrom) && (!rule.validUntil || query.date <= rule.validUntil);
    const resolved = active && resolveOffer(rule, query, context);
    const est = calculateReward(resolved || { rate: 0 }, amount, query);
    return { ...est, pendingNotes: [...context.notes, ...est.pendingNotes], usageFields: [...query.fields.values()] };
  }

  function calculateReward(rule, amount, q) {
    const amt = amount || 0;
    // 站內費率最多三位小數。消除 3.3% 等的浮點尾差，不先捨入成整數。
    const pct = rate => Math.round(amt * (rate || 0) * 1000) / 100000;
    const raw = rule.fixedReward ?? pct(rule.rate);
    const parts = [], pendingNotes = [];
    const up = upsideApplicable(rule, q) ? rule.conditionalUpside : null;
    const attained = up && upsideCounted(rule, q);
    let upsideReward = 0, conditionalUpsideReward = 0, withheld = false;
    const { rounding, capUnit: unit, capPeriod: period = '每月' } = rule;
    const group = rule.capByCategory ? [rule.plan, q.category].join('/') : rule.capKey || rule.plan;
    const main = { id: group, period, unit, rounding, maxValid: rule.maxValid, perTxn: rule.capPerTxn, shared: rule.sharedCap };
    let spend = null;
    if (rule.spendCap != null) {
      // 限制的是加速消費額，不能把整筆哩程等值封在近似的回饋金額。
      const label = '加速器特店消費';
      const field = usageField(q, 'spent', group, label, rule.spendCap, period, '元');
      field.spendLimit = true;
      const remaining = Math.max(0, rule.spendCap - (field.value || 0));
      const qualified = Math.min(amt, remaining);
      spend = { remaining, used: field.value, unit: '元', state: remaining === 0 ? 'exhausted' :
        amt > remaining ? 'over' : amt === remaining ? 'at' : 'below' };
      if (qualified) parts.push(rewardPart(q, 'reward', '加速消費等值', rule.rate,
        Math.min(rule.cap, qualified * rule.rate / 100), { rounding }));
      if (amt > qualified) parts.push(rewardPart(q, 'reward', '一般消費等值', rule.overRate,
        (amt - qualified) * rule.overRate / 100, { rounding }));
    } else if (rule.annualBaseRate != null && rule.capYearly != null) {
      // 年限只約束銀行加碼。若達標後的歸屬影響本筆，保留已知基本、平台和原銀行段。
      const basic = rule.annualBaseRate, platform = rule.platformRate;
      const bank = rule.rate - basic - platform;
      const year = { id: group, unit: rule.capYearlyUnit, cap: rule.capYearly, period: '每帳單年度', rounding };
      const original = rewardPart(q, 'addon', rule.capYearlyNote, bank, pct(bank), year);
      const boosted = rule.yearlyAddonRate ?? (bank + (up?.boost || 0));
      withheld = attained && rule.yearlyAddonRate == null && pct(boosted) > original.remaining;
      if (withheld) pendingNotes.push('達標加碼的年上限歸屬待確認，額外 ' + up.boost + '% 未計入');
      const annual = attained && !withheld
        ? rewardPart(q, 'addon', rule.capYearlyNote, boosted, pct(boosted), year) : original;
      const base = rewardPart(q, 'base', '基本回饋', basic, pct(basic), { unit, rounding });
      const store = rewardPart(q, 'reward', '平台回饋', platform, pct(platform), { unit, rounding });
      // 保持原本按合計捨入，分項採累加差額，不因四捨五入多發一點。
      const independent = roundReward(base.raw + store.raw, rounding);
      store.amount = independent - base.amount;
      const bankTotal = part => roundReward(base.raw + store.raw + part.credited, rounding) - independent;
      annual.amount = bankTotal(annual);
      upsideReward = annual.amount - bankTotal(original);
      parts.push(base, store, annual);
    } else if (rule.baseRate != null && rule.addonRate != null) {
      const base = rewardPart(q, 'base', '基本回饋', rule.baseRate, pct(rule.baseRate),
        { unit: rule.baseUnit || unit, rounding, unlimited: rule.baseUnlimited });
      const label = rule.addonLabel || (rule.capByCategory ? q.category + '加碼' : rule.plan || '加碼');
      const addon = rewardPart(q, 'addon', label, rule.addonRate, pct(rule.addonRate),
        { ...main, cap: rule.addonCap ?? rule.cap });
      if (rule.roundTotal) addon.amount = roundReward(base.raw + addon.credited, rounding) - base.amount;
      parts.push(base, addon);
      for (const extra of [rule.extraAddon, ...(rule.extraAddons || [])].filter(Boolean)) {
        parts.push(rewardPart(q, 'addon', extra.label, extra.rate, pct(extra.rate),
          { ...extra, id: extra.key, rounding: extra.rounding || rounding }));
      }
    } else {
      const fixed = rule.fixedReward != null;
      const part = rewardPart(q, fixed ? 'fixed' : 'reward', rule.capLabel || rule.plan || '回饋',
        fixed ? null : rule.rate, raw, { ...main, cap: rule.cap, unlimited: rule.capUnlimited });
      if (rule.splitPending && part.capped) {
        pendingNotes.push(rule.plan + '的基本與加碼上限分配待確認，此方案未計入');
        withheld = true;
      } else {
        if (rule.splitPending) {
          pendingNotes.push(rule.plan + '基本與加碼拆分待確認，依原方案條件估算');
          part.state = 'unknown';
        }
        if (part.used > part.limit)
          pendingNotes.push('已取得回饋超過暫估上限，先按剩餘 0 試算，請確認結帳期');
        if (fixed && part.capped) pendingNotes.push('剩餘額度不足固定贈點，本次未計入');
        parts.push(part);
      }
    }
    if (up?.boost > 0 && rule.annualBaseRate == null && attained) {
      const bonus = rewardPart(q, 'upside', up.label, up.boost, pct(up.boost),
        { id: up.label, unit, cap: up.cap, period: up.capPeriod || period, rounding });
      parts.push(bonus);
      upsideReward = bonus.amount;
    }
    if (up && !attained) conditionalUpsideReward = roundReward(Math.min(pct(up.boost), up.cap ?? Infinity), rounding);
    const baseReward = parts.reduce((sum, p) => sum + p.amount, 0) - upsideReward;
    let couponReward = 0, couponCapped = false, conditionalCouponReward = 0, exhaustedCouponReward = 0;
    const state = couponStateOf(rule, q);
    if (state !== 'inactive') {
      const cp = rule.coupon;
      // 累計滿額固定贈點級距（coupon.tiers）：依累計金額取最高已達級距，未達最低級距時以最低級距為潛在提示。
      let cpRaw = cp.fixedReward ?? pct(cp.boost);
      if (Array.isArray(cp.tiers) && cp.tiers.length) {
        const total = accumulated(q, cp, cp.name);
        const tier = [...cp.tiers].sort((x, y) => x.thresholdAmount - y.thresholdAmount)
          .filter(t => total >= t.thresholdAmount).pop();
        cpRaw = tier ? tier.fixedReward : cp.tiers[0].fixedReward;
      }
      if (state === 'active') {
        const coupon = rewardPart(q, 'coupon', cp.name, cp.fixedReward != null ? null : cp.boost, cpRaw,
          { id: cp.id || cp.name, unit: cp.capUnit, cap: cp.fixedReward == null ? cp.cap : null, period: cp.capPeriod || '活動期間',
            perTxn: cp.fixedReward != null ? cp.cap : cp.capPerTxn, rounding: cp.rounding || rounding });
        parts.push(coupon);
        couponReward = coupon.amount;
        couponCapped = coupon.capped;
      } else {
        const potential = roundReward(Math.min(cpRaw, cp.cap ?? Infinity), cp.rounding || rounding);
        if (state === 'exhausted') exhaustedCouponReward = potential;
        else conditionalCouponReward = potential;
      }
    }
    return {
      raw: Math.round(raw), baseReward, parts, pendingNotes, withheld,
      spend, usageAssumed: !!(spend && spend.used == null) || parts.some(p => (p.limit != null && p.used == null) || (p.shared && p.shared.used == null)),
      couponReward, couponCapped, conditionalCouponReward, exhaustedCouponReward,
      upsideReward, conditionalUpsideReward, reward: baseReward + couponReward + upsideReward,
      capped: !!(spend && amt > spend.remaining) || parts.some(p => p.capped)
    };
  }

  // 舊資料只接受獨立而明確的免收敘述。「免登錄，未扣除手續費」仍要計費。
  const FX_WAIVED_RE = /^免(?:收)?(?:\d+(?:\.\d+)?%)?(?:國外交易服務費|海外交易手續費|國外交易手續費)[。！]?$/;
  function waivedAt(source, date) {
    return (!source.fxFeeWaivedFrom || source.fxFeeWaivedFrom <= date) &&
      (!source.fxFeeWaivedUntil || source.fxFeeWaivedUntil >= date) &&
      (source.fxFeeWaived === true || (source.fxFeeWaived == null &&
        FX_WAIVED_RE.test(String(source.conditions || '').replace(/\s/g, ''))));
  }

  function feeFor(card, rule, q) {
    // 國外交易服務費看交易地與請款幣別：台灣商家以非新臺幣請款同樣產生換匯費用。
    const overseas = (q.country && q.country !== 'TW') || (q.currency && q.currency !== 'TWD');
    const rate = rule.fxFee ?? card.fxFee;
    const waived = !overseas || waivedAt(rule, q.date) || waivedAt(card, q.date);
    const fxFeeEstimated = !waived && !(Number.isFinite(rate) && rate >= 0);
    const fxFeeRate = waived ? 0 : fxFeeEstimated ? 1.5 : rate;
    return { fxFeeRate, fxFeeEstimated, fxFee: Math.round((q.amount || 0) * fxFeeRate / 100) };
  }

  // 全額排除：card.zeroReward = {payments:[...], merchants:[...](選填), note, validFrom/validUntil(選填)}
  // 或多筆陣列 [{...}, {...}]（如 CUBE 全聯/大全聯商家×付款組合不同）。
  // 指定付款方式（且商家範圍與日期符合時）不列入回饋計算，回饋為 0，不得退回一般消費基本回饋
  // （如國泰蝦皮聯名卡於蝦皮站內以 LINE Pay/街口等非聯名卡直接付款，蝦幣回饋為 0；
  // CUBE 2027 全聯/大全聯排除一般消費，未以全支付（全聯亦可 PX Pay）綁卡為 0，不得估 0.3%）。
  // merchants 省略表示所有商家皆適用。回傳 note 文字，不適用時回傳 null。
  function zeroRewardOf(card, q) {
    const list = card && card.zeroReward
      ? (Array.isArray(card.zeroReward) ? card.zeroReward : [card.zeroReward]) : [];
    const query = q || {};
    const refDate = /^\d{4}-\d{2}-\d{2}/.test(query.date || '') ? query.date : todayISO();
    for (const z of list) {
      if (!z || !paymentMatches(z, query.payment)) continue;
      if (z.countries?.length && !z.countries.includes(query.country)) continue;
      // channels:['store'] 表示實體交易排除（如歐盟/英國商店實體交易）：線上不適用，
      // 未選交易型態比照 excludeStoreCountries 先排除、不假設線上可回饋。
      if (z.channels?.length) {
        const ch = query.resolvedChannel ?? channelOf(query);
        if (z.channels.includes('store') ? ch === 'online' : !z.channels.includes(ch)) continue;
      }
      if (z.validFrom && refDate < z.validFrom) continue;
      if (z.validUntil && refDate > z.validUntil) continue;
      const kw = norm(query.keyword);
      const hit = (names) => names?.some(m => kw.includes(norm(m)));
      if ((z.merchants?.length || z.categories?.length) &&
          !hit(z.merchants) && !z.categories?.includes(query.category)) continue;
      if (z.excludeMerchants?.length && hit(z.excludeMerchants)) continue;
      if (z.requireKeywords?.length && !hit(z.requireKeywords)) continue;
      return z.note || (query.payment + ' 不列入回饋計算');
    }
    return null;
  }

  // 一般消費基本規則：類別不限、無商家/付款方式/金額門檻限制。權益到期後加碼移出預估，
  // 只保留基本規則（或分段規則的基本部分）估算並標示待確認，不得沿用舊加碼趴數排名。
  function isBaseRule(rule) {
    const cats = (rule && rule.categories) || [];
    const localOrGeneral = !rule.countries || rule.countries.some(c => c === '*' || c === 'TW');
    return localOrGeneral && cats.includes('*') && !rule.merchantOnly && !rule.channels &&
      !(rule.merchants && rule.merchants.length) &&
      !(rule.payments && rule.payments.length) && !rule.minAmount && rule.maxAmount == null;
  }

  // 先審查活動資格，再比較方案。未取得的加碼不能靠難度、上限或潛在百分比贏得排序。
  // 選項屬於整張卡，否則低於首選的方案會永遠無法確認領券。
  function validDate(date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return false;
    const d = new Date(date + 'T00:00:00Z');
    return Number.isFinite(+d) && d.toISOString().slice(0, 10) === date;
  }

  function resolveOffer(rule, q, context) {
    const { options, notes } = context;
    if (q.resolvedChannel === 'online' && rule.onlineRate != null) {
      rule = { ...rule, rate:rule.onlineRate, plan:'跨境網購', conditions:'跨境網購適用 ' + rule.onlineRate + '%' };
    }
    if (q.country !== 'TW' && rule.foreignConditions) {
      rule = { ...rule, conditions:[rule.conditions, rule.foreignConditions].filter(Boolean).join('；') };
    }
    function choice(kind) {
      const option = claimChoice(rule, q, kind);
      options.set(option.key, option);
      return option.checked;
    }
    if (rule.claimRequired) {
      const held = choice('coupon');
      if (held !== true) {
        notes.add(rule.plan + '固定贈 ' + rule.fixedReward + ' 點，' +
          (held === false ? '未領券' : '尚未確認領券') + '，未計入');
        return null;
      }
    }
    const a = rule.activity;
    let eligible = true;
    if (a) {
      if (a.validUntil && q.date > a.validUntil) {
        notes.add(rule.plan + '已到期，續辦待確認，未計入');
        eligible = false;
      } else if (a.minAmount && (q.amount || 0) < a.minAmount) {
        notes.add('單筆未滿 ' + a.minAmount.toLocaleString('zh-TW') + ' 元，活動加碼未計入');
        eligible = false;
      } else {
        const confirmed = choice('activity');
        if (a.fallbackCap != null && confirmed !== true) {
          notes.add('結帳期未確認，先按每期 ' + capValue(a.fallbackCap, rule.capUnit) + ' 上限估算，較高額度未計入');
          rule = { ...rule, maxValid: rule.cap, cap: a.fallbackCap };
        } else if (confirmed !== true) {
          notes.add(a.label + '（未確認），加碼未計入');
          eligible = false;
        }
        const total = a.thresholdAmount && accumulated(q, a, rule.plan);
        if (a.thresholdAmount && total < a.thresholdAmount) {
          if (eligible && a.lowerTier && total >= a.lowerTier.thresholdAmount) {
            notes.add('已達較低級距，依 ' + a.lowerTier.rate + '% 條件估算，此級距上限未確認');
            return { ...rule, rate: a.lowerTier.rate, addonRate: a.lowerTier.addonRate,
              cap: null, addonCap: null, conditions: '已登錄且當月累積消費滿 10,000 元、未滿 30,000 元，最高 1.8%，加碼上限未確認' };
          }
          notes.add('累積滿 ' + a.thresholdAmount.toLocaleString('zh-TW') + ' 元尚待確認，加碼未計入');
          eligible = false;
        }
      }
    }
    if (rule.postingUntil && (!rule.postingFrom || q.date >= rule.postingFrom)) {
      context.postingUntil = rule.postingUntil;
      if (!q.postingDate && rule.optionalPosting) {
        context.postingConditional = true;
        notes.add('入帳日待確認，須於 ' + rule.postingUntil + '（含）前入帳，暫按符合期限估算');
      } else if (!validDate(q.postingDate) || q.postingDate < q.date || q.postingDate > rule.postingUntil) {
        notes.add((q.postingDate ? '入帳日不在有效期間' : '入帳日待確認') + '，須於 ' + rule.postingUntil + ' 前入帳，相關回饋未計入');
        eligible = false;
      }
    }
    if (!eligible) {
      if (!a?.fallback && a?.fallbackRate == null) return null;
      return { plan: rule.plan + '基本回饋', rate: a.fallbackRate, cap: null,
        conditions: '僅計入基本回饋', prerequisite: rule.prerequisite, ...a.fallback };
    }
    if (rule.pendingBonus) notes.add(rule.pendingBonus);
    if (rule.fxFeeWaivedUntil && q.country !== 'TW' && q.date > rule.fxFeeWaivedUntil)
      notes.add('免海外手續費已到期，續辦待確認，已扣除手續費');
    if (rule.coupon) {
      const cp = couponAt(rule.coupon, q.date);
      if (cp !== rule.coupon) rule = { ...rule, coupon: cp };
      if (cp.validUntil && q.date > cp.validUntil) {
        if (couponApplicable({ ...rule, coupon: { ...cp, validUntil: null } }, q))
          notes.add(cp.name + '已到期，續辦待確認，未計入');
      } else if (couponApplicable(rule, q) && !cp.conditionalAlways &&
                 (!cp.status || cp.status === 'available')) {
        const held = choice('coupon');
        for (const req of cp.requires || []) {
          const option = requirementChoice(cp, req, q);
          options.set(option.key, option);
        }
        if (held && cp.cumulative && cp.cap != null)
          usageField(q, 'used', cp.id || cp.name, cp.name, cp.cap, cp.capPeriod, cp.capUnit);
      }
    }
    return rule;
  }

  // 受理判斷層：先判斷這張卡在此商家／付款工具／地區能不能刷，再算回饋。
  // 不受理者不給回饋預估、不參與排名（申辦推薦一律排除），已登錄清單仍顯示原因。
  // 三種情形：商家只收特定卡（台灣好市多門市／官網）、付款工具地區不可用
  // （台灣 LINE Pay 於日本實體門市）、卡片無法綁定支付工具（台新 Pay 限台新卡）。
  function acceptanceOf(card, q) {
    const kw = norm(q.keyword);
    const channel = q.resolvedChannel ?? channelOf(q);
    if (q.country === 'JP' && q.payment === 'LINE Pay' && channel !== 'online') {
      return { accepted: false, kind: 'payment-region', hideRanking: true,
        short: '此付款方式不可用',
        message: '台灣 LINE Pay 無法在日本實體門市使用（日本 LINE Pay 合作門市不支援海外用戶付款），請改選實體刷卡、PayPay 等可用付款方式；本次不列選卡排行。若為網路購物，請將消費通路改選「網路購物」。' };
    }
    if ((q.payment === '台新Pay' || q.payment === '台新Pay+') && card.bank !== '台新銀行') {
      return { accepted: false, kind: 'payment-binding', short: '不支援綁定台新 Pay',
        message: '不支援綁定台新 Pay：台新 Pay／台新Pay+ 僅能綁定本人名下的台新支付工具，此卡無法以此付款。' };
    }
    const costco = (!q.country || q.country === 'TW') && kw.includes('costco') &&
      !kw.includes('加油') && q.category !== '加油';
    if (costco && card.id !== 'fubon-costco') {
      const online = channel === 'online' || /官網|線上/.test(q.keyword || '');
      const where = online ? '官網' : channel === 'store' ? '門市' : '門市／官網';
      return { accepted: false, kind: 'merchant', short: '無法在此刷卡',
        message: '台灣好市多' + where +
          '只接受富邦 Costco 聯名卡，此卡無法在此刷卡。' };
    }
    return { accepted: true };
  }
  // 查詢層級受理摘要：已登錄卡全數不可用時，給已登錄區一句總提示。
  // 付款工具地區不可用是查詢本身的問題，與有沒有登錄卡無關：
  // 未登錄任何卡時也要提示改選付款方式並隱藏排行，不能只剩空清單。
  function acceptanceSummary(q, ownedResults) {
    if (q.country === 'JP' && q.payment === 'LINE Pay' && channelOf(q) !== 'online') {
      return { kind: 'payment-region', hideRanking: true,
        message: '台灣 LINE Pay 無法在日本實體門市使用（日本 LINE Pay 合作門市不支援海外用戶付款），請改選實體刷卡、PayPay 等可用付款方式；本次不列選卡排行。若為網路購物，請將消費通路改選「網路購物」。' };
    }
    const blocked = (ownedResults || []).filter(r => r.acceptance && !r.acceptance.accepted);
    if (!blocked.length || blocked.length < (ownedResults || []).length) return null;
    const kind = blocked[0].acceptance.kind;
    const message = kind === 'payment-region' ? blocked[0].acceptance.message
      : kind === 'payment-binding'
        ? '已登錄的卡片無法綁定台新 Pay，請改選其他付款方式，或使用台新銀行卡片。'
        : '已登錄的卡片無法在此刷卡：' + blocked[0].acceptance.message;
    return { kind, message, hideRanking: kind === 'payment-region' };
  }

  // 為一張卡挑出此情境最佳規則（以扣除海外手續費後的 netReward 為準，國內等同 reward）。
  // data 為選填（提供 verifiedAt / lastUpdated 後備值），舊呼叫 bestForCard(card, q) 仍可用。
  function bestForCard(card, q, data) {
    const refDate = /^\d{4}-\d{2}-\d{2}$/.test(q?.date || '') ? q.date : todayISO();
    const query = { ...q, date: refDate, claimCardId: card.id, fields: new Map() };
    if (!query.currency && query.country === 'TW') query.currency = 'TWD';
    query.resolvedChannel = channelOf(query);
    // 好市多交易型態：關鍵字含官網／線上視為官網；未明示門市／官網且未選型態時
    // 不得假設門市直接估 2%（與「無法判斷時限定優惠不計入」一致），富邦卡改條件式
    // 說明門市 2%／官網 3%、不計入預估與排名（加油站另行判斷，不套此規則）。
    const costcoKw = (!query.country || query.country === 'TW') &&
      norm(query.keyword).includes('costco') && !norm(query.keyword).includes('加油') &&
      query.category !== '加油';
    if (!query.resolvedChannel && costcoKw && /官網|線上/.test(query.keyword || ''))
      query.resolvedChannel = 'online';
    const costcoChannelUnknown = costcoKw && !query.resolvedChannel && card.id === 'fubon-costco';
    query.merchantKey = norm(query.keyword).replace(/王品瘋pay/g, '');
    const context = { options: new Map(), notes: new Set(), postingUntil: null, hint: null };
    if (query.resolvedChannel === 'conflict')
      context.notes.add('交易型態與店名或類別不一致，請核對門市或網路消費。相關優惠未計入');
    const offerInfo = () => ({ claimOptions: [...context.options.values()], pendingNotes: [...context.notes],
      postingUntil: context.postingUntil, postingConditional: !!context.postingConditional,
      usageFields: [...query.fields.values()] });
    // 基本回饋本身亦限期（card.baseValidUntil，須有條款證據）：到期且未確認續辦時
    // 基本回饋一併待確認、估 0、不計入預估與排名，不得沿用舊基本趴數（如 foodpanda 基本1%
    // 限2026/12/31前消費，2027/1/15僅為入帳期限）。
    const baseExpired = !!card.baseValidUntil && refDate > card.baseValidUntil;
    const expired = baseExpired || !!(card.benefitExpiry && refDate > card.benefitExpiry);
    const expiredNote = !expired ? null
      : baseExpired
        ? '權益已到期（' + card.baseValidUntil + '），' + refDate.slice(0, 4) + '新權益待確認，未計入預估'
        : '權益已到期（' + card.benefitExpiry + '），新權益待確認，加碼未計入預估';
    const verifiedAt = card.verifiedAt || (data && (data.verifiedAt || data.lastUpdated)) || null;
    const acceptance = acceptanceOf(card, query);
    if (!acceptance.accepted) {
      return {
        card, rule: { plan: '無法使用', rate: 0, cap: null, conditions: acceptance.message },
        rate: 0, baseRate: 0, potentialRate: 0, effectiveRate: 0,
        coupon: null, couponReward: 0, couponFixed: false, baseReward: 0, couponState: 'inactive',
        conditionalCoupon: null, conditionalCouponReward: 0,
        exhaustedCoupon: null, exhaustedCouponReward: 0,
        conditionalUpside: null, conditionalUpsideReward: 0,
        cap: null, capUnlimited: false, capYearly: null,
        capRows: [{ key: 'acceptance', label: '受理', state: 'capped', text: acceptance.short }],
        conditionsText: acceptance.message, noteText: stripCouponText(card.note),
        otherOffers: [], claimOptions: [], pendingNotes: [], postingUntil: null,
        parts: [], usageFields: [], usageAssumed: false, reward: 0, rawReward: 0, capped: false, expiry: card.benefitExpiry,
        expired, expiredNote, baseExpired,
        difficulty: '無腦刷', difficultyLevel: 0, verifiedAt,
        fxFeeRate: 0, fxFeeEstimated: false, fxFee: 0, netReward: 0,
        payment: query.payment || '', zeroReward: true, zeroRewardNote: acceptance.message,
        bestEligible: false, acceptance,
        prerequisite: null, prerequisiteState: null, conditionalEstimate: false
      };
    }
    const matches = [];
    for (const source of card.rules || []) {
      // 只有明列未搭配指定付款時仍可得到的費率，才產生基本方案。
      const rule = source.paymentFallbackRate != null && !paymentMatches(source, query.payment)
        ? { ...source, plan:'國外基本回饋', rate:source.paymentFallbackRate, payments:null,
            prerequisite:null, conditions:'付款方式不符加碼條件，僅計入國外基本回饋 ' + source.paymentFallbackRate + '%' }
        : source;
      if (ruleMatches(rule, query, false, expired ? null : context)) matches.push(rule);
    }
    const noRewardFees = () => {
      const fee = feeFor(card, {}, query);
      return { ...fee, netReward: fee.fxFee ? -fee.fxFee : 0 };
    };
    // 特定回饋計畫排除時，仍先保留其他可獨立成立的活動。
    let zeroNote = zeroRewardOf(card, query) ||
      (!matches.length && zeroRewardOf({ zeroReward: card.excludedFallback }, query));
    // 全額排除的是一般/指定回饋；獨立領券活動（如週三玉山日全聯固定贈點）另依其條款：
    // 未確認領券時仍呈現確認選項、估 0；已領券時只計該活動，不得退回被排除的一般回饋。
    let zeroExceptClaim = false;
    // 獨立活動例外：領券活動，或明定商家/付款方式的活動（如 OPEN錢包綁卡 7-ELEVEN、
    // icash Pay 綁卡、全支付店外）另依其條款；未確認/到期時估 0 並呈現確認選項，
    // 已確認時只計該活動。一般消費型活動（滿額加碼等）不屬例外，排除商家不得復活。
    const independentRule = r => r.claimRequired || r.activity?.independent === true;
    if (zeroNote && !expired) {
      const claimRules = matches.filter(independentRule);
      if (claimRules.length) {
        if (claimRules.some(r => resolveOffer(r, query, context))) {
          zeroNote = null;
          zeroExceptClaim = true;
        }
      }
    }
    if (zeroNote) {
      // 仍回傳結果（已登錄清單要看得到並說明原因），回饋 0、排名自然落底，不隱藏。
      return {
        card, rule: { plan: '無回饋', rate: 0, cap: null, conditions: zeroNote },
        rate: 0, baseRate: 0, potentialRate: 0, effectiveRate: 0,
        coupon: null, couponReward: 0, couponFixed: false, baseReward: 0, couponState: 'inactive',
        conditionalCoupon: null, conditionalCouponReward: 0,
        exhaustedCoupon: null, exhaustedCouponReward: 0,
        conditionalUpside: null, conditionalUpsideReward: 0,
        cap: null, capUnlimited: false, capYearly: null,
        capRows: [{ key: 'zero', label: '回饋', state: 'capped', text: '無回饋（不列入回饋計算）' }],
        conditionsText: zeroNote, noteText: stripCouponText(card.note),
        otherOffers: otherOffersOf(card, query),
        parts: [], usageFields: [], usageAssumed: false, reward: 0, rawReward: 0, capped: false, expiry: card.benefitExpiry,
        expired, expiredNote, baseExpired,
        difficulty: '無腦刷', difficultyLevel: 0, verifiedAt,
        ...noRewardFees(), payment: query.payment || '',
        zeroReward: true, zeroRewardNote: zeroNote, bestEligible: false, acceptance, ...offerInfo(),
        prerequisite: null, prerequisiteState: null, conditionalEstimate: false
      };
    }
    for (const r of card.rules || []) {
      if (!expired && r.validUntil && refDate > r.validUntil && ruleMatches(r, query, true) &&
          !matches.some(active => active.plan === r.plan || (r.periodGroup && active.periodGroup === r.periodGroup))) {
        context.notes.add(r.plan + '已到期，續辦待確認，未計入');
      }
    }
    if (!matches.length && !context.notes.size && (!query.country || query.country === 'TW')) {
      if (!expired || !(card.rules || []).some(r => r.validUntil < refDate && ruleMatches(r, query, true))) return null;
    }
    // 查詢日期晚於 benefitExpiry 且新權益未確認續辦：已到期加碼移出預估與排名。
    // 分段規則只留基本部分；指定通路/方案加碼規則整條排除、退回一般消費基本規則；
    // 規則自身 validUntil 晚於卡片到期日且仍在效期內者視為已公告續辦，不受影響。
    // 基本回饋本身亦到期（baseExpired）時連基本部分/基本規則一併排除，估 0 標待確認，
    // 舊趴數僅以 potentialRate 作參考顯示、不進排名。無存續規則時卡片仍顯示。
    const candidates = [];
    for (const rule of matches) {
      if (zeroExceptClaim && !independentRule(rule)) continue;
      if (!expired || (rule.validUntil && refDate <= rule.validUntil)) {
        const resolved = resolveOffer(rule, query, context);
        if (resolved) candidates.push({ rule: resolved, addonRemoved: false, current: true });
      } else if (baseExpired) {
        continue;
      } else if (rule.baseRate != null && rule.addonRate != null) {
        const surviving = Object.assign({}, rule, {
          rate: rule.baseRate, cap: null, capIsAddon: false,
          capUnlimited: !!rule.baseUnlimited, coupon: null, conditionalUpside: null
        });
        delete surviving.baseRate; delete surviving.addonRate; delete surviving.addonCap;
        delete surviving.capYearly; delete surviving.capPerTxn;
        delete surviving.extraAddon; delete surviving.extraAddons; delete surviving.sharedCap;
        candidates.push({ rule: surviving, addonRemoved: true });
      } else if (isBaseRule(rule)) {
        candidates.push({ rule: { ...rule, coupon: null, conditionalUpside: null }, addonRemoved: false });
      }
    }
    if (!candidates.length) {
      const channelNote = '請先選交易型態：好市多實體門市 2%、官網 3%，未選交易型態前不計入預估與排名';
      const channelUnknown = costcoChannelUnknown && !expired;
      const reason = channelUnknown ? channelNote
        : expiredNote || [...context.notes][0] || '本次無已確認可計入的回饋';
      return {
        card, rule: { plan: channelUnknown ? '需選交易型態' : '權益待確認', rate: 0, cap: null, conditions: reason },
        rate: 0, baseRate: 0,
        // 舊趴數僅作條件式參考（續辦確認後才可能適用），不計入預估與排名；
        // 好市多未選型態以官網 3% 為條件式上限參考，同樣不計入
        potentialRate: channelUnknown ? 3 : Math.max(0, ...matches.map((r) => r.rate || 0)), effectiveRate: 0,
        channelUnknown,
        coupon: null, couponReward: 0, couponFixed: false, baseReward: 0, couponState: 'inactive',
        conditionalCoupon: null, conditionalCouponReward: 0,
        exhaustedCoupon: null, exhaustedCouponReward: 0,
        conditionalUpside: null, conditionalUpsideReward: 0,
        cap: null, capUnlimited: false, capYearly: null,
        capRows: [{ key: 'expired', label: '回饋', state: 'unknown', text: channelUnknown ? '待選交易型態（門市 2%／官網 3% 未計入）' : expired ? '待確認（權益已到期）' : '回饋待確認' }],
        conditionsText: reason + (baseExpired && card.baseExpiryNote ? '；' + card.baseExpiryNote : ''),
        noteText: stripCouponText(card.note),
        otherOffers: otherOffersOf(card, query),
        parts: [], usageFields: [], usageAssumed: false, reward: 0, rawReward: 0, capped: false, expiry: card.benefitExpiry,
        expired, expiredNote, baseExpired, bestEligible: false, ...offerInfo(),
        ...(channelUnknown ? { pendingNotes: [channelNote] } : {}),
        difficulty: '無腦刷', difficultyLevel: 0, verifiedAt,
        prerequisite: null, prerequisiteState: null, conditionalEstimate: false,
        ...noRewardFees(), payment: query.payment || ''
      };
    }
    let best = null;
    for (const { rule, addonRemoved, current } of candidates) {
      const est = calculateReward(rule, query.amount, query);
      for (const note of est.pendingNotes) context.notes.add(note);
      const postingConditional = !!(rule.optionalPosting && !query.postingDate);
      const cpState = couponStateOf(rule, query);
      const cpOn = cpState === 'active';
      // 計入或條件式（有機會拿到）才算潛在加碼；已用完不得呈現為可領的潛在回饋
      const cpPotential = cpState === 'active' || cpState === 'conditional';
      const up = upsideApplicable(rule, query) ? rule.conditionalUpside : null;
      const upCounted = !est.withheld && upsideCounted(rule, query);
      const nominal = est.spend?.remaining === 0 ? rule.overRate : rule.rate;
      const fee = feeFor(card, rule, query);
      // 資格前提（綁定/自扣/等級）：資格未知時金額照列參與排名，但標示條件估算，
      // failText 須顯示在金額旁並寫入適用條件，不得只藏在卡片備註（如 foodpanda 基本1%
      // 亦須綁定有效 pandapay 才能入帳至錢包）。日後使用者填資格時以 prerequisite.id/state 判定。
      let prereq = prerequisiteOf(card, rule);
      if (cpOn && rule.coupon.prerequisiteText) {
        prereq = { ...prereq, failText: [prereq?.failText, rule.coupon.prerequisiteText].filter(Boolean).join('。') };
      }
      const diff = difficultyOf(prereq && !rule.prerequisite
        ? Object.assign({}, rule, { prerequisite: prereq }) : rule, query);
      const baseConditions = (cpPotential ? (rule.conditions || '') : stripCouponText(rule.conditions)) +
        (addonRemoved ? '（權益已到期，加碼未計入預估，僅以基本回饋 ' + rule.rate + '% 估算）' : '');
      const conditionsText = prereq && prereq.failText && !baseConditions.includes(prereq.failText)
        ? prereq.failText + '；' + baseConditions : baseConditions;
      // 固定金額現折券（fixedReward）不是百分比：不得把現折換算成加碼趴數併入 rate，
      // rate 只反映點數/現金回饋率；含現折的實際比例另以 effectiveRate（約）呈現。
      const cpFixed = !!(rule.coupon && rule.coupon.fixedReward != null);
      const cpBoost = cpFixed ? 0 : ((rule.coupon && rule.coupon.boost) || 0);
      const cand = {
        card, rule, rate: (est.withheld && !est.reward ? 0 : nominal) + (cpOn ? cpBoost : 0) + (upCounted ? up.boost : 0), baseRate: rule.rate,
        potentialRate: rule.rate + (cpPotential ? cpBoost : 0) + (up ? up.boost : 0),
        effectiveRate: (query.amount || 0) > 0
          ? Math.round(est.reward / query.amount * 10000) / 100 : 0,
        coupon: cpOn ? rule.coupon : null, couponReward: est.couponReward,
        couponFixed: cpOn && cpFixed, baseReward: est.baseReward, couponState: cpState,
        conditionalCoupon: cpState === 'conditional' ? rule.coupon : null,
        conditionalCouponReward: est.conditionalCouponReward,
        exhaustedCoupon: cpState === 'exhausted' ? rule.coupon : null,
        exhaustedCouponReward: est.exhaustedCouponReward,
        conditionalUpside: (up && !upCounted) ? up : null,
        conditionalUpsideReward: est.conditionalUpsideReward,
        cap: rule.cap, capUnlimited: !!rule.capUnlimited, capYearly: rule.capYearly != null ? rule.capYearly : null,
        parts: est.parts, usageAssumed: est.usageAssumed,
        capRows: capInfo(rule, { parts: est.parts, spend: est.spend, coupon: cpPotential ? rule.coupon : null }),
        // 已用完：適用條件不再提領券（避免誤以為可領），但保留卡片提醒中的額滿公告與預估對齊
        // 權益到期且加碼已移除：條件文字後註明僅以基本回饋估算，避免舊加碼條款誤導
        // 資格前提 failText 置於適用條件最前（上方 conditionsText 已處理）
        conditionsText: [conditionsText, ...est.pendingNotes].filter(Boolean).join('。'),
        prerequisite: prereq,
        prerequisiteState: prereq ? (prereq.state || 'unknown') : null,
        conditionalEstimate: !!prereq || postingConditional || !!rule.splitPending || est.withheld,
        bestEligible: !!current && !prereq && !postingConditional && !rule.splitPending && !est.withheld && !fee.fxFeeEstimated && est.reward > fee.fxFee,
        fixedReward: rule.fixedReward ?? null,
        noteText: cpState === 'inactive' ? stripCouponText(card.note) : (card.note || ''),
        otherOffers: otherOffersOf(card, query),
        reward: est.reward, rawReward: est.raw,
        capped: est.capped, expiry: rule.validUntil || card.benefitExpiry,
        expired: !current, expiredNote: current ? null : expiredNote, baseExpired: !current && baseExpired,
        difficulty: diff.label, difficultyLevel: diff.level, verifiedAt,
        ...fee, netReward: est.reward - fee.fxFee, payment: query.payment || ''
      };
      if (!best || cand.netReward > best.netReward ||
          (cand.netReward === best.netReward && cand.reward > best.reward) ||
          (cand.netReward === best.netReward && cand.reward === best.reward && cand.rate > best.rate)) best = cand;
    }
    // 卡片層級條件式活動與最佳規則並列（最佳規則本身已有條件式券時不覆蓋）。
    const cardOffer = !best.conditionalCouponReward && !best.couponReward
      ? cardConditionalOffer(card, query) : null;
    if (cardOffer) {
      best = { ...best, conditionalCoupon: cardOffer.offer,
        conditionalCouponReward: cardOffer.reward,
        capRows: [...best.capRows,
          ...capInfo({}, { coupon: cardOffer.offer }).filter(r => r.key === 'coupon')] };
      const offerDiff = difficultyOf({ coupon: cardOffer.offer }, query);
      if (offerDiff.level > best.difficultyLevel)
        best = { ...best, difficulty: offerDiff.label, difficultyLevel: offerDiff.level };
    }
    const hint = context.hint;
    const designatedHint = hint && hint.rate > best.rate && best.conditionalUpside?.kind !== 'designated'
      ? (hint.plan.includes('指定') ? hint.plan + '，最高 ' : hint.plan + '指定通路最高 ') + hint.rate + '%，' +
        (hint.merchants?.length ? '未命中指定商家' : '指定名單待確認') + '，未計入預估'
      : '';
    return { ...best, ...offerInfo(), designatedHint, acceptance };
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
    function capGroup(x) {
      const r = x.rule || x;
      if (x.capUnlimited || r.capUnlimited) return '0';
      if (r.spendCap || r.splitPending || r.extraAddon || r.extraAddons?.length || r.sharedCap || x.capYearly != null || r.capPerTxn || x.coupon?.cap != null) return '2';
      if (x.cap == null) return '3';
      return ['1', r.capPeriod || '每月', r.capUnit || '元'].join('/');
    }
    const val = (x) => {
      if (sortKey === 'rate') return rate(x);
      if (sortKey === 'expiry') return x.expiry ? new Date(x.expiry).getTime() : 0;
      return net(x); // 'reward' 與預設
    };
    return [...list].sort((a, b) => {
      const expDiff = (a.expired ? 1 : 0) - (b.expired ? 1 : 0);
      if (expDiff !== 0) return expDiff;
      const unavailable = Number(net(a) <= 0) - Number(net(b) <= 0);
      if (unavailable) return unavailable;
      if (sortKey === 'easy') {
        return diffLevel(a) - diffLevel(b) || net(b) - net(a) || rate(b) - rate(a);
      }
      if (sortKey === 'cap') {
        const left = capGroup(a), right = capGroup(b);
        if (left !== right) return left < right ? -1 : 1;
        if (left.startsWith('1/') && a.cap !== b.cap) return (a.cap - b.cap) * mul;
        return net(b) - net(a);
      }
      const d = (val(a) - val(b)) * mul;
      if (d !== 0) return d;
      return net(b) - net(a) || rew(b) - rew(a) || rate(b) - rate(a);
    });
  }

  // 主查詢：回傳 { owned: [...], recommended: [...] }（推薦最多 7 筆）
  // 停發判定：discontinued:true 立即停列；discontinuedFrom:'YYYY-MM-DD' 自該日起停列
  // （如 SPORT 2027/1/1 起停新申辦，2026/12/31 前查詢仍可申辦推薦）。
  function isDiscontinued(card, date) {
    if (!card) return false;
    if (card.discontinued) return true;
    if (!card.discontinuedFrom) return false;
    const ref = /^\d{4}-\d{2}-\d{2}/.test(date || '') ? date : todayISO();
    return ref >= card.discontinuedFrom;
  }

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
    const ownedSorted = sortResults(owned, sortKey || 'reward', sortDir || 'desc');
    return {
      query: q,
      owned: ownedSorted,
      acceptance: acceptanceSummary(q, ownedSorted),
      recommended: sortResults(others.filter(r => !r.expired && !isDiscontinued(r.card, q.date) &&
        !(r.acceptance && !r.acceptance.accepted) && r.netReward > 0), sortKey || 'reward', sortDir || 'desc').slice(0, 7)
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

  // 規則層級的限時加碼／領券活動到期：卡片主權益還沒到期，活動先結束也要提醒
  // （如 Richart 主權益至 2027/12/31，但 LINE Pay 領券加碼 1.5% 只到 2026/12/31）。
  // 與主權益同日到期者已由 expiringCards 呈現，不重複列；同方案已有下一期規則
  // （validFrom 晚於本期 validUntil，如 CUBE 玩數位 2026→2027 版）視為已續辦，不列。
  // 已過期只保留 30 天，避免結束已久的活動長期佔版面。
  function expiringOffers(data, ownedIds, todayStr, withinDays) {
    const ownedSet = new Set(ownedIds || []);
    const within = withinDays == null ? 90 : withinDays;
    const seen = new Set(), out = [];
    for (const card of data.cards || []) {
      if (!ownedSet.has(card.id)) continue;
      const rules = card.rules || [];
      const renewed = (rule) => rules.some((r) => r !== rule && r.plan === rule.plan &&
        r.validFrom && rule.validUntil && r.validFrom > rule.validUntil);
      const add = (kind, name, expiry) => {
        if (!expiry || (card.benefitExpiry && expiry >= card.benefitExpiry)) return;
        const days = daysUntil(expiry, todayStr);
        if (days > within || days < -30) return;
        const key = card.id + '|' + kind + '|' + name + '|' + expiry;
        if (seen.has(key)) return;
        seen.add(key);
        out.push({ card, kind, name, expiry, days });
      };
      for (const cp of card.conditionalOffers || []) {
        if (cp.validUntil) {
          const benefit = cp.fixedReward != null ? '贈 ' + cp.fixedReward + ' ' + (cp.fixedUnit || '點') + '起'
            : cp.boost != null ? '加碼 ' + cp.boost + '%' : '';
          add('coupon', cp.name + (benefit ? '（' + benefit + '）' : ''), cp.validUntil);
        }
      }
      for (const rule of rules) {
        if (rule.coupon && rule.coupon.validUntil) {
          const cp = rule.coupon;
          const benefit = cp.fixedReward != null ? '現折 NT$' + cp.fixedReward
            : cp.boost != null ? '加碼 ' + cp.boost + '%' : '';
          add('coupon', cp.name + (benefit ? '（' + benefit + '）' : ''), cp.validUntil);
        }
        if (rule.validUntil && !renewed(rule) && !/加碼關閉/.test(rule.plan || '')) add('rule', rule.plan, rule.validUntil);
      }
    }
    return out.sort((a, b) => a.days - b.days || String(a.card.id).localeCompare(String(b.card.id)));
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

  // 國內機場接送查詢（僅已登錄卡）：必須以「機場 × 城市」配對比對（transfer.routes），
  // 不得把機場清單與城市清單各自獨立比對，否則高雄機場×台北市會誤判免費、
  // 高雄機場×台南市反而漏掉。無 routes 的舊資料才退回扁平清單比對。
  // 「其他縣市（可能加價）」維持顯示（超出限定區域可能加價，條件欄須註明）。
  function searchTransfer(data, ownedIds, filters) {
    const f = filters || {};
    const ownedSet = new Set(ownedIds || []);
    return data.cards.filter((c) => ownedSet.has(c.id) && c.transfer).filter((c) => {
      const t = c.transfer;
      const otherCity = !!(f.city && f.city.startsWith('其他'));
      if (t.routes && typeof t.routes === 'object') {
        if (f.airport && f.city && !otherCity) return (t.routes[f.airport] || []).includes(f.city);
        if (f.airport) return Object.prototype.hasOwnProperty.call(t.routes, f.airport);
        if (f.city && !otherCity) return Object.values(t.routes).some((cs) => cs.includes(f.city));
        return true;
      }
      if (f.airport && !(t.airports || []).includes(f.airport)) return false;
      if (f.city && !(t.cities || []).includes(f.city) && !otherCity) return false;
      return true;
    });
  }

  // 卡片組合分析：逐類別看已登錄卡最佳回饋（逐一試所有付款方式，取 netReward 最高者），
  // 標出缺口（無可用卡或最佳 rate < 2%），並推薦最能補強組合的未登錄卡（最多 3 張）。
  const PORTFOLIO_CATEGORIES = ['餐飲', '網購', '超商', '超市量販', '交通', '加油', '旅遊訂房', '外送', '行動支付', '百貨', '藥妝', '影音訂閱', '海外消費', '日本消費', '一般消費'];
  function portfolioAnalysis(data, ownedIds, amount, date) {
    const amt = amount == null ? 1000 : amount;
    const today = date || todayISO();
    const ownedSet = new Set(ownedIds || []);
    const payments = ['', ...((data && data.payments) || [])];
    const isExpiredCard = (c) => !!(c.benefitExpiry && c.benefitExpiry < today &&
      !c.rules.some(r => r.validUntil >= today));
    const countryOf = (category) => category === '海外消費' ? 'US' : (category === '日本消費' ? 'JP' : 'TW');

    // 單卡在某類別、試遍付款方式後的最佳結果（best.payment 為所用付款方式，'' 表示不限）
    function bestAcrossPayments(card, category) {
      let best = null;
      for (const payment of payments) {
        const country = countryOf(category);
        const r = bestForCard(card, { keyword: '', category, payment, amount: amt, country, date: today,
          currency: country === 'TW' ? 'TWD' : country === 'JP' ? 'JPY' : 'USD' }, data);
        if (!r || r.expired || r.reward <= 0) continue;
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
      if (ownedSet.has(card.id) || isDiscontinued(card, today) || isExpiredCard(card)) continue;
      let score = 0;
      const improves = [];
      for (const cov of coverage) {
        const cand = bestAcrossPayments(card, cov.category);
        const candRate = cand && cand.netReward > 0 ? cand.rate : 0;
        const curRate = cov.best ? cov.best.rate : 0;
        const gain = Math.max(0, candRate - curRate);
        if (gain > 0) score += gain * (cov.gap ? 2 : 1);
        if (candRate - curRate >= 0.5) improves.push({ category: cov.category, fromRate: curRate, toRate: candRate,
          ...(cand.prerequisite && { prerequisite: cand.prerequisite }) });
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

  const api = { guessCategory, guessPayment, isMobilePayment, paymentMatches, MOBILE_PAYMENTS, ruleMatches, estimate, bestForCard, sortResults, rankCards, daysUntil, expiringCards, expiringOffers, searchLounge, searchTransfer, difficultyOf, couponActive, couponApplicable, couponStateOf, norm, capInfo, otherOffersOf, stripCouponText, quickQuery, DIFFICULTY_LABELS, portfolioAnalysis, encodeOwned, decodeOwned, zeroRewardOf, acceptanceOf, isDiscontinued, todayISO, isBaseRule, prerequisiteOf };
  root.RewardEngine = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
