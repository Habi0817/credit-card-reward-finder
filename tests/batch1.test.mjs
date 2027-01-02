// 第一批回歸。依站內各期條件及已決定的資格政策判斷，不以「已領」取代活動效期或範圍。
import test from 'node:test';
import assert from 'node:assert/strict';
import DATA from '../js/data.js';
import E from '../js/engine.js';

const rich = 'taishin-richart', ubear = 'esun-ubear', uni = 'esun-unicard';
const panda = 'ctbc-foodpanda', daway = 'sinopac-daway', cube = 'cathay-cube';
const defaults = {
  keyword: '', category: '一般消費', payment: '實體刷卡', amount: 1000,
  date: '2026-12-18', country: 'TW', currency: 'TWD'
};
function rank(ids, q) {
  return E.rankCards(DATA, ids, { ...defaults, ...q });
}
function result(id, q) {
  const r = rank([id], q).owned[0];
  assert.ok(r, '已登錄卡片應保留可解釋的查詢結果 ' + id);
  return r;
}
// 由同一張卡的真實查詢取得 key。正例一定斷言該活動可選，避免誤把找不到按鈕當作確認。
function claim(id, q, kind, checked = true, match = /./) {
  const r = result(id, q);
  const option = r.claimOptions?.find(o => o.kind === kind && match.test(o.label));
  assert.ok(option?.key, id + ' 應提供 ' + kind + ' 選項 ' + match);
  assert.equal(option.checked, null);
  const field = kind === 'coupon' ? 'couponClaims' : 'activityClaims';
  return { ...q, [field]: { ...q[field], [option.key]: checked } };
}
const line = { keyword: '一般商店', payment: 'LINE Pay' };
const food = { keyword: 'foodpanda', category: '外送', date: '2027-01-01' };
const open = { keyword: '7-ELEVEN', category: '超商', payment: 'OPEN錢包', amount: 300 };
const family = { keyword: '全家', category: '超商', payment: 'LINE Pay' };
const kgi = 'kgi-more-buy';

for (const keyword of ['全家', 'FamilyMart', '7-ELEVEN', '萊爾富', 'OK超商']) {
  test('T01 Richart 四大超商排除 ' + keyword, () => {
    const r = result(rich, { ...family, keyword });
    assert.equal(r.reward, 0);
    assert.equal(r.couponReward, 0);
    assert.equal(r.bestEligible, false);
  });
}
for (const checked of [null, false, true]) {
  test('T01 Richart 非排除店家 LINE Pay，領券 ' + checked, () => {
    const q = checked == null ? line : claim(rich, line, 'coupon', checked);
    const r = result(rich, q);
    assert.equal(r.couponReward, checked ? 15 : 0);
    assert.equal(r.reward, checked ? 38 : 23);
    assert.equal(r.rate, checked ? 3.8 : 2.3);
    assert.equal(r.conditionalEstimate, true);
    assert.equal(r.bestEligible, false);
    assert.equal(r.claimOptions.find(o => o.kind === 'coupon').checked, checked);
  });
}
for (const [amount, bonus] of [[66, 0], [67, 1], [999, 14], [33334, 500], [40000, 500]]) {
  test('T01 Richart 已領券逐筆捨去與封頂 ' + amount, () => {
    const r = result(rich, claim(rich, { ...line, amount }, 'coupon'));
    assert.equal(r.couponReward, bonus);
    assert.equal(r.reward, Math.floor(amount * 23 / 1000) + bonus);
  });
}
for (const extra of [{ currency: 'USD' }, { date: '2027-04-01' }, family]) {
  test('T01 原本有效券不可覆蓋排除 ' + JSON.stringify(extra), () => {
    const r = result(rich, { ...claim(rich, line, 'coupon'), ...extra });
    assert.equal(r.couponReward, 0);
    if (extra.keyword) assert.equal(r.reward, 0);
  });
}
for (const amount of [1000, 3000]) {
  test('T02 U Bear 全家 LINE Pay 不得列指定行動支付 ' + amount, () => {
    const r = result(ubear, { ...family, amount });
    assert.notEqual(r.rule.plan, '指定行動支付');
    assert.ok(r.reward <= amount / 100);
  });
}
for (const [amount, reward] of [[1000, 30], [7500, 225], [10000, 250]]) {
  test('T02 U Bear 網購加碼上限不封頂基本 ' + amount, () => {
    const r = result(ubear, { keyword: '蝦皮', category: '網購', amount });
    assert.equal(r.reward, reward);
  });
}
for (const amount of [2999, 3000, 3001]) {
  test('T03 魔Buy 超商行動支付全額排除 ' + amount, () => {
    assert.equal(result(kgi, { ...family, amount }).reward, 0);
  });
  test('T03 魔Buy 登錄未知只能估基本 ' + amount, () => {
    assert.equal(result(kgi, { ...line, amount }).reward, 21);
  });
  test('T03 魔Buy 已登錄仍應檢查累積門檻 ' + amount, () => {
    const q = claim(kgi, { ...line, amount: 3000 }, 'activity');
    assert.equal(result(kgi, { ...q, amount }).reward, amount < 3000 ? 21 : 120);
  });
}
test('T03 登錄不能跳過超商排除', () => {
  const q = claim(kgi, { ...line, amount: 3000 }, 'activity');
  assert.equal(result(kgi, { ...q, ...family }).reward, 0);
});

const outside = { keyword: '星巴克', category: '餐飲', payment: '全支付' };
for (const id of ['esun-world', 'esun-pi', 'esun-starlux']) {
  for (const keyword of ['全聯', '大全聯', 'PX Mart']) {
    test('T04 ' + id + ' 全支付排除 ' + keyword, () => {
      const r = result(id, { ...outside, category: '超市量販', keyword });
      assert.notEqual(r.rule.plan, '全支付綁卡店外回饋');
    });
  }
  test('T04 ' + id + ' 店外名額未知不加', () => {
    assert.notEqual(result(id, outside).rule.plan, '全支付綁卡店外回饋');
  });
  test('T04 ' + id + ' 店外有名額才給 3%', () => {
    const q = claim(id, outside, 'activity');
    assert.equal(result(id, q).reward, 30);
    assert.notEqual(result(id, { ...q, keyword: '大全聯', category: '超市量販' }).rule.plan, '全支付綁卡店外回饋');
  });
}
for (const [date, allowed] of [['2026-06-28', false], ['2026-06-29', true], ['2027-01-03', true], ['2027-01-04', false]]) {
  test('T04 Pi 店外活動邊界 ' + date, () => {
    const id = 'esun-pi';
    const q = allowed ? claim(id, { ...outside, date }, 'activity') : { ...outside, date };
    assert.equal(result(id, q).rule.plan === '全支付綁卡店外回饋', allowed);
  });
}

// 獨立列出原版活動卡，避免刪掉規則反而轉綠。
const openCards = [uni, cube, ubear, 'ubot-laidian', 'mega-esec', 'ctbc-linepay',
  'fubon-j', 'cathay-eva', 'esun-world', 'esun-pi', 'esun-starlux', 'cathay-shopee',
  'cathay-asia-miles', 'ctbc-lol', panda, 'ctbc-agoda', 'fubon-momo', 'fubon-costco',
  'ubot-jiho', 'ubot-line-bank', 'mega-bt21'];
const icashCards = [ubear, 'hsbc-liveplus', 'mega-bt21', 'hsbc-cashback-signature', 'yuanta-diamond', 'tcb-lohas'];
for (const [id, payment, cards, name, before, first] of [
  ['T05', 'OPEN錢包', openCards, 'OPEN錢包綁卡回饋', '2026-09-30', '2026-10-01'],
  ['T06', 'icash Pay', icashCards, 'icash Pay綁卡7-ELEVEN回饋', '2026-06-30', '2026-07-01']
]) {
  const q = { ...open, payment };
  for (const date of [before, '2027-01-01']) {
    test(id + ' ' + payment + ' 期間外不可入持卡或申辦榜 ' + date, () => {
      const active = r => r.rule.plan === name;
      const params = { ...q, date };
      assert.deepEqual(rank(cards, params).owned.filter(active).map(r => r.card.id), []);
      assert.deepEqual(rank([], params).recommended.filter(active).map(r => r.card.id), []);
    });
  }
  for (const card of cards) {
    test(id + ' ' + card + ' 未確認不計，已確認可計', () => {
      const unknown = result(card, q);
      assert.notEqual(unknown.rule.plan, name);
      const yes = claim(card, q, 'activity', true, payment === 'OPEN錢包' ? /OPEN/i : /icash/i);
      const r = result(card, yes);
      assert.equal(r.reward, payment === 'icash Pay' && card === ubear ? 18 : 30);
      assert.equal(r.rule.plan, name);
      for (const date of [before, '2027-01-01']) {
        assert.notEqual(result(card, { ...yes, date }).rule.plan, name);
      }
    });
  }
  for (const date of [first, '2026-12-30', '2026-12-31']) {
    test(id + ' U Bear 活動首末日確認名額 ' + date, () => {
      const confirmed = claim(ubear, { ...q, date }, 'activity');
      assert.equal(result(ubear, confirmed).rule.plan, name);
    });
  }
}
for (const amount of [299, 300, 301]) {
  test('T05 OPEN 單筆門檻 ' + amount, () => {
    const q = claim(ubear, open, 'activity');
    assert.equal(result(ubear, { ...q, amount }).rule.plan === 'OPEN錢包綁卡回饋', amount >= 300);
  });
}
for (const amount of [149, 150, 151]) {
  test('T06 滙豐 icash Pay 單筆門檻 ' + amount, () => {
    const id = 'hsbc-cashback-signature';
    const q = claim(id, { ...open, payment: 'icash Pay' }, 'activity');
    assert.equal(result(id, { ...q, amount }).rule.plan === 'icash Pay綁卡7-ELEVEN回饋', amount >= 150);
  });
}

const nov = { ...line, amount: 10000, date: '2026-11-15' };
test('T07 DAWAY 12 月已用完不得提供可領選項', () => {
  const r = result(daway, { ...line, amount: 10000 });
  assert.equal(r.couponReward, 0);
  assert.equal(r.reward, 200);
  assert.equal(r.couponState, 'exhausted');
  assert.equal(r.claimOptions.some(o => o.kind === 'coupon'), false);
});
for (const [amount, points, discount] of [[9999, 200, 0], [10000, 200, 300], [10001, 200, 300], [20000, 400, 300]]) {
  test('T07 DAWAY 11 月已領券固定現折 ' + amount, () => {
    const q = claim(daway, nov, 'coupon');
    const r = result(daway, { ...q, amount });
    assert.equal(r.reward, points + discount);
    assert.equal(r.couponReward, discount);
    assert.equal(r.rate, 2);
  });
}
test('T07 已領狀態不能恢復十二月耗盡券', () => {
  const q = claim(daway, nov, 'coupon');
  const r = result(daway, { ...q, date: '2026-12-18' });
  assert.equal(r.couponReward, 0);
  assert.equal(r.couponState, 'exhausted');
});
test('T07 DAWAY 11 月未知與未領不加', () => {
  assert.equal(result(daway, nov).reward, 200);
  assert.equal(result(daway, claim(daway, nov, 'coupon', false)).reward, 200);
});

test('T08 未確認 pandapay 可排名，但非最推薦', () => {
  const q = claim(panda, food, 'activity');
  const rows = rank([panda, 'dbs-eco'], q).owned;
  assert.equal(rows.length, 2);
  const r = rows[0];
  assert.equal(r.card.id, panda);
  assert.equal(r.reward, 50);
  assert.equal(r.conditionalEstimate, true);
  assert.equal(r.bestEligible, false);
  assert.match(r.prerequisite.failText, /一年/);
  assert.match(r.prerequisite.failText, /留存|暫存/);
  assert.match(r.prerequisite.failText, /失效/);
});
test('T08 未確認活動名額保留基本 1% 及綁定提示', () => {
  const r = result(panda, food);
  assert.equal(r.reward, 10);
  assert.equal(r.conditionalEstimate, true);
  assert.equal(r.bestEligible, false);
  assert.ok(r.claimOptions.some(o => o.kind === 'activity' && o.checked === null));
  assert.match(r.prerequisite.failText, /pandapay/);
});
test('T08 其他外送平台只估基本，未確定入帳資格仍提示', () => {
  const r = result(panda, { ...food, keyword: 'Uber Eats' });
  assert.equal(r.reward, 10);
  assert.equal(r.conditionalEstimate, true);
  assert.equal(r.bestEligible, false);
});
test('T08 OPENPOINT 不套用 pandapay 前提', () => {
  const r = result(panda, claim(panda, open, 'activity'));
  assert.equal(r.reward, 30);
  assert.notEqual(r.prerequisite?.id, 'pandapay-binding');
});

const dec16 = { ...food, date: '2026-12-16', postingDate: '2026-12-22' };
for (const postingDate of ['', '2026-12-22', '2026-12-24']) {
  test('T09 12/16 消費確認名額後仍查入帳日 ' + (postingDate || '未知'), () => {
    const q = claim(panda, dec16, 'activity');
    assert.equal(result(panda, { ...q, postingDate }).reward, postingDate === '2026-12-22' ? 50 : 10);
  });
}
test('T09 12/16 已及時入帳，未確認名額不算加碼', () => {
  assert.equal(result(panda, dec16).reward, 10);
});
for (const date of ['2026-12-17', '2026-12-24', '2026-12-31']) {
  test('T09 加碼關閉期間 ' + date, () => {
    const r = result(panda, { ...food, date });
    assert.equal(r.reward, 10);
    assert.equal(r.rate, 1);
  });
}
for (const [amount, reward] of [[287, 6], [288, 14], [289, 14], [290, 15], [5000, 250], [10000, 300]]) {
  test('T09 2027/1/1 新活動確認名額，門檻及合計捨入 ' + amount, () => {
    const q = claim(panda, { ...food, amount }, 'activity');
    assert.equal(result(panda, q).reward, reward);
  });
}
for (const date of ['2027-06-29', '2027-06-30']) {
  test('T09 上半年活動末日 ' + date, () => {
    const q = claim(panda, { ...food, date }, 'activity');
    assert.equal(result(panda, q).reward, 50);
  });
}
test('T09 7/1 平台加碼結束、基本1%續至2027年底', () => {
  const r = result(panda, { ...food, date: '2027-07-01' });
  assert.equal(r.reward, 10); // food 預設金額1000，僅基本1%
  assert.equal(r.expired, false);
  const after = result(panda, { ...food, date: '2028-01-01' });
  assert.equal(after.reward, 0);
  assert.equal(after.bestEligible, false);
  assert.match(after.expiredNote, /待確認/);
});

for (const keyword of ['蝦皮', '蝦皮商城', 'Shopee']) {
  for (const payment of ['LINE Pay', '實體刷卡']) {
    test('T10 ' + keyword + ' × ' + payment, () => {
      const r = result('cathay-shopee', { keyword, category: '網購', payment });
      assert.equal(r.reward, payment === 'LINE Pay' ? 0 : keyword === '蝦皮商城' ? 30 : 20);
      if (payment === 'LINE Pay') {
        assert.equal(r.bestEligible, false);
        assert.equal(r.zeroReward, true);
      }
    });
  }
}

const fuel = { keyword: '中油直營', category: '加油', payment: '中油Pay', amount: 3000 };
for (const amount of [1000, 2999, 3000, 3001]) {
  test('T11 中油Pay 登錄及名額不明只估原 3% ' + amount, () => {
    const r = result(ubear, { ...fuel, amount });
    assert.equal(r.reward, Math.floor(amount*0.01)+Math.floor(amount*0.02)); // 基本/加碼分開捨去
    assert.equal(r.conditionalEstimate, true);
    assert.equal(r.bestEligible, false);
  });
  test('T11 中油Pay 登錄有名額，仍查累積門檻 ' + amount, () => {
    const q = claim(ubear, fuel, 'activity');
    const r = result(ubear, { ...q, amount });
    assert.equal(r.reward, Math.floor(amount*0.01)+Math.floor(amount*0.02)+(amount>=3000?Math.min(100,Math.floor(amount*0.03)):0));
  });
}
test('T11 中油加碼跨年停止，仍保留原 3%', () => {
  const q = claim(ubear, fuel, 'activity');
  const r = result(ubear, { ...q, date: '2027-01-01' });
  assert.equal(r.reward, 90);
  assert.equal(r.rate, 3);
});

const excluded = [kgi, rich, ubear];
for (const key of ['reward', 'rate', 'cap', 'easy', 'expiry']) {
  test('T12 不同排序皆不得讓超商排除回榜 ' + key, () => {
    const q = { ...defaults, ...family, amount: 3000 };
    const ranked = E.rankCards(DATA, excluded, q, key, 'desc');
    assert.equal(ranked.owned.length, excluded.length);
    for (const r of ranked.owned) {
      assert.ok(r.reward <= (r.card.id === ubear ? 30 : 0));
      if (r.reward === 0) assert.equal(r.bestEligible, false);
    }
    assert.ok(ranked.recommended.length <= 7);
    assert.ok(ranked.recommended.every(r => !excluded.includes(r.card.id) && r.reward > 0 && !r.expired));
  });
}
test('T12 快查與完整查詢同商家／支付排除一致', () => {
  const q = E.quickQuery({ keyword: '全家 LINE Pay', amount: 3000 }, DATA, defaults.date);
  const pair = r => [r.card.id, r.reward];
  const quick = rank(excluded, q);
  assert.deepEqual(quick.owned.map(pair), rank(excluded, { ...family, amount: 3000 }).owned.map(pair));
  assert.equal(quick.owned.find(r => r.card.id === rich).reward, 0);
});
test('T12 空持卡不可推薦全額排除卡', () => {
  const r = rank([], { ...family, amount: 3000 });
  assert.equal(r.owned.length, 0);
  assert.ok(r.recommended.length > 0 && r.recommended.length <= 7);
  assert.ok(r.recommended.every(x => x.card.id !== rich && x.card.id !== kgi && x.reward > 0));
});
test('T12 全到期不強湊七張申辦卡', () => {
  const r = rank([], { date: '2028-01-01', keyword: '蝦皮', category: '網購' });
  assert.equal(r.recommended.length, 0);
});

// 與正式資料共用單卡規則，只縮小試算範圍。查詢日固定，避免 CI 隔年自行改變結果。
function coverage(id, amount, date, category) {
  const data = { cards: DATA.cards.filter(c => c.id === id), payments: ['LINE Pay'] };
  const summary = E.portfolioAnalysis(data, [id], amount, date);
  assert.equal(summary.coverage.length, 15);
  return summary.coverage.find(row => row.category === category);
}
test('T12 組合分析 Richart 只算未領券費率，綁定資格仍是條件估算', () => {
  const { best } = coverage(rich, 1000, '2026-12-18', '一般消費');
  assert.equal(best.reward, 23);
  assert.equal(best.couponReward, 0);
  assert.equal(best.conditionalEstimate, true);
  assert.equal(best.bestEligible, false);
});
test('T12 組合分析 魔Buy 滿額但未確認登錄不得算 4%', () => {
  const row = coverage(kgi, 3000, '2026-12-18', '行動支付');
  assert.equal(row.best.reward, 21);
  assert.equal(row.gap, true);
});
test('T12 組合分析 蝦皮2027上半年續辦、2027/7/1後到期', () => {
  const row = coverage('cathay-shopee', 1000, '2027-01-01', '網購');
  assert.equal(row.best.reward, 5); // 續辦後站外0.5%仍計入（低於覆蓋門檻故gap）
  assert.equal(row.gap, true);
  const lapsed = coverage('cathay-shopee', 1000, '2027-07-01', '網購');
  assert.equal(lapsed.gap, true);
  assert.ok(!lapsed.best || lapsed.best.reward === 0);
});
test('T12 組合分析 不得將 DAWAY 11 月可能領券當作已領', () => {
  const row = coverage(daway, 10000, '2026-11-15', '一般消費');
  assert.equal(row.best.reward, 200);
  assert.equal(row.best.couponReward, 0);
});
test('T12 已登錄與申辦榜皆不可把未領券的 23 高估成 38', () => {
  const data = { cards: DATA.cards.filter(c => c.id === rich) };
  for (const ids of [[], [rich]]) {
    const { owned, recommended } = E.rankCards(data, ids, { ...defaults, ...line });
    const rows = [...owned, ...recommended];
    assert.equal(rows.length, 1);
    assert.equal(rows[0].reward, 23);
    assert.equal(rows[0].bestEligible, false);
  }
});
test('T12 單張無條件且有效的基本回饋可獲推薦', () => {
  const r = result('dbs-eco', { ...defaults });
  assert.equal(r.reward, 10);
  assert.equal(r.bestEligible, true);
});
test('T12 只有排除卡時應保留零元及原因，申辦榜不重複持卡', () => {
  const { owned, recommended } = rank([rich], family);
  assert.equal(owned.length, 1);
  assert.equal(owned[0].reward, 0);
  assert.ok(owned[0].zeroRewardNote);
  assert.equal(owned[0].bestEligible, false);
  assert.ok(recommended.every(r => r.card.id !== rich));
});
