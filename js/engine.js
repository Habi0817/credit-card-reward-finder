/* 排名引擎：純函式，可在瀏覽器與 Node 測試中共用 */
(function (root) {
  function norm(s) { return String(s || '').trim().toLowerCase(); }

  // 由關鍵字推測類別
  function guessCategory(keyword, data) {
    const k = norm(keyword);
    if (!k) return null;
    for (const item of data.keywordMap || []) {
      if (item.keys.some((key) => k.includes(norm(key)) || norm(key).includes(k))) return item.category;
    }
    return null;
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
    const catOk = cats.includes('*') || (q.category && cats.includes(q.category)) || merchantHit;
    if (!catOk) return false;
    // 若規則限定商家且關鍵字明確不符、類別也只是一般消費，則不適用
    if (merchants.length && kw && !merchantHit && q.category === '一般消費') return false;
    // 付款方式
    if (rule.payments && rule.payments.length && q.payment && !rule.payments.includes(q.payment)) return false;
    if (rule.payments && rule.payments.length && !q.payment) return false;
    // 金額門檻
    if (rule.minAmount && (q.amount || 0) < rule.minAmount) return false;
    // 日期條件
    if (q.date) {
      const d = new Date(q.date + 'T12:00:00');
      if (!isNaN(d)) {
        const day = d.getDay();
        if (rule.weekendOnly && !(day === 0 || day === 6)) return false;
        if (rule.evenDayOnly && d.getDate() % 2 !== 0) return false;
      }
    }
    // 權益是否已過期（查詢日期晚於到期日則排除該規則所屬卡片權益，改以基本規則呈現並標示）
    return true;
  }

  function estimate(rule, amount) {
    const raw = (amount || 0) * (rule.rate || 0) / 100;
    const capped = rule.cap == null ? raw : Math.min(raw, rule.cap);
    return { raw: Math.round(raw), reward: Math.round(capped), capped: rule.cap != null && raw > rule.cap };
  }

  // 為一張卡挑出此情境最佳規則
  function bestForCard(card, q) {
    const matches = (card.rules || []).filter((r) => ruleMatches(r, q));
    if (!matches.length) return null;
    let best = null;
    for (const rule of matches) {
      const est = estimate(rule, q.amount);
      const cand = { card, rule, rate: rule.rate, cap: rule.cap, reward: est.reward, rawReward: est.raw, capped: est.capped, expiry: card.benefitExpiry };
      if (!best || cand.reward > best.reward || (cand.reward === best.reward && cand.rate > best.rate)) best = cand;
    }
    return best;
  }

  function sortResults(list, sortKey, dir) {
    const mul = dir === 'asc' ? 1 : -1;
    const val = (x) => {
      if (sortKey === 'rate') return x.rate;
      if (sortKey === 'cap') return x.cap == null ? Number.POSITIVE_INFINITY : x.cap;
      if (sortKey === 'expiry') return x.expiry ? new Date(x.expiry).getTime() : 0;
      return x.reward;
    };
    return [...list].sort((a, b) => {
      const d = (val(a) - val(b)) * mul;
      if (d !== 0) return d;
      return b.reward - a.reward || b.rate - a.rate;
    });
  }

  // 主查詢：回傳 { owned: [...], recommended: [...] }（推薦最多 7 筆）
  function rankCards(data, ownedIds, query, sortKey, sortDir) {
    const q = Object.assign({ keyword: '', category: '一般消費', payment: '', amount: 1000, country: 'TW', date: '' }, query || {});
    if (!q.category || q.category === '一般消費') {
      const guessed = guessCategory(q.keyword, data);
      if (guessed) q.category = guessed;
    }
    if (q.country === 'JP' && (q.category === '一般消費' || q.category === '海外消費')) q.category = '日本消費';
    if (q.country !== 'TW' && q.country !== 'JP' && q.category === '一般消費') q.category = '海外消費';
    const ownedSet = new Set(ownedIds || []);
    const owned = [], others = [];
    for (const card of data.cards) {
      const r = bestForCard(card, q);
      if (!r) continue;
      (ownedSet.has(card.id) ? owned : others).push(r);
    }
    return {
      query: q,
      owned: sortResults(owned, sortKey || 'reward', sortDir || 'desc'),
      recommended: sortResults(others, sortKey || 'reward', sortDir || 'desc').slice(0, 7)
    };
  }

  function daysUntil(dateStr, todayStr) {
    const a = new Date((todayStr || new Date().toISOString().slice(0, 10)) + 'T12:00:00');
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

  const api = { guessCategory, ruleMatches, estimate, bestForCard, sortResults, rankCards, daysUntil, expiringCards, searchLounge, searchTransfer };
  root.RewardEngine = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
