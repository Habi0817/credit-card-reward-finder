// 第 3 批，累積消費與個人已取得回饋分測，合成樣本不寫入信用卡資料。
import test from 'node:test';
import assert from 'node:assert/strict';
import data from '../js/data.js';
import engine from '../js/engine.js';
import { local, line, fuel, result, claim, part, field } from './batch3-helpers.mjs';

const ubear = 'esun-ubear', shopee = 'cathay-shopee', kgi = 'kgi-more-buy', pi = 'esun-pi';
const uni = 'esun-unicard', cube = 'cathay-cube', daway = 'sinopac-daway';
const eShop = { category: '網購', channel: 'online' };
const dualCap = {
  rate: 3, baseRate: 1, addonRate: 2, cap: 100, addonCap: 100, capIsAddon: true, capPerTxn: 60
};

for (const [used, expected] of [[0, 100], [70, 70], [100, 40]]) {
  test('T04 合成加碼單筆限 60 與每期限 100 同時生效，已用 ' + used, () => {
    const q = { ...local, claimCardId: 'sample' };
    const initial = engine.estimate(dualCap, 4000, q);
    const key = field(initial, 'used', 100).key;
    const r = engine.estimate(dualCap, 4000, { ...q, usage: { [key]: used } });
    assert.equal(r.reward, expected);
    assert.equal(part(r, 'base').amount, 40);
    assert.equal(part(r, 'addon', 100).amount, expected - 40);
    assert.ok(!r.usageFields.some(f => f.limit === 60), '單筆上限無跨筆已用量');
  });
}

test('T04 四捨五入與無條件捨去，分段和合計各自依明載規則', () => {
  const rule = { rate: 2, baseRate: 1, addonRate: 1 };
  const calc = (roundTotal, rounding, amount) =>
    engine.estimate({ ...rule, roundTotal, rounding }, amount, local).reward;
  assert.equal(calc(false, undefined, 50), 2);
  assert.equal(calc(true, undefined, 50), 1);
  assert.equal(calc(false, 'floor', 99), 0);
  assert.equal(calc(true, 'floor', 99), 1);
  for (const [amount, expected] of [[49, 0], [50, 1], [51, 1]]) {
    assert.equal(engine.estimate({ rate: 1 }, amount, local).reward, expected);
  }
});

for (const [spent, expected] of [[null, 30], [0, 30], [1999, 30], [2000, 60], [2001, 60]]) {
  test('T14 中油當月本筆前合格消費 ' + (spent ?? '未填') + '，本筆只算 1,000', () => {
    const yes = claim(ubear, fuel);
    const key = field(result(ubear, yes), 'spent').key;
    const usage = spent == null ? {} : { [key]: spent };
    assert.equal(result(ubear, { ...yes, usage }).reward, expected);
    assert.equal(result(ubear, { ...fuel, usage }).reward, 30);
    assert.equal(result(ubear, { ...claim(ubear, fuel, 'activity', data, false), usage }).reward, 30);
  });
}

for (const [keyword, rewards, platform] of [['蝦皮', [60, 90, 90], 1], ['蝦皮商城', [90, 120, 120], 2]]) {
  const q = { ...eShop, keyword };
  test('T15 ' + keyword + ' 直接付款含本筆門檻與第三方支付排除', () => {
    assert.deepEqual([2999, 3000, 3001].map(amount => result(shopee, { ...q, amount }).reward), rewards);
    const spent = field(result(shopee, q), 'spent');
    const usage = { [spent.key]: 2000 };
    assert.equal(result(shopee, { ...q, usage }).reward, 10 * (platform + 2));
    for (const payment of ['LINE Pay', '街口支付']) {
      assert.equal(result(shopee, { ...q, payment, usage, amount: 3001 }).reward, 0);
    }
  });

  test('T16 ' + keyword + ' 帳單年 20,000 限制只計入合成樣本明示的國泰加碼', () => {
    const sample = structuredClone(data);
    const scoped = catalog => catalog.cards.find(c => c.id === shopee).rules.filter(r => r.capYearly);
    assert.equal(scoped(sample).length, 2);
    for (const rule of scoped(sample)) rule.yearlyAddonRate = 1.5;
    const high = { ...q, amount: 2000000 };
    const independent = 20000 * (0.5 + platform);
    const r = result(shopee, high, sample);
    assert.equal(r.reward, independent + 20000);
    const yearly = field(r, 'used', 20000);
    assert.match(yearly.period, /年/);
    const other = result(shopee, { ...high, keyword: '蝦皮商城' }, sample);
    assert.equal(field(other, 'used', 20000).key, yearly.key);
    for (const used of [0, 15000, 20000]) {
      const usage = { [yearly.key]: used };
      assert.equal(result(shopee, { ...high, usage }, sample).reward, independent + 20000 - used);
    }
    assert.ok(scoped(data).every(rule => rule.yearlyAddonRate == null), '正式資料不得填入測試歸屬');
    const actual = result(shopee, high);
    assert.ok(actual.reward >= independent, '不能封頂基本或蝦皮端回饋');
    assert.ok(actual.reward < 20000 * (2 + platform), '正式版不得略過年上限');
    assert.match(JSON.stringify([actual.conditionsText, actual.capRows, actual.pendingNotes]), /待核|待確認|未計入/);
  });
}

for (const [amount, expected] of [[2999, 21], [3000, 120], [3001, 120]]) {
  test('T17 凱基魔 Buy 登錄與累積須同時滿足，超商仍排除 ' + amount, () => {
    const q = { ...line, amount };
    const yes = claim(kgi, q);
    assert.equal(result(kgi, q).reward, 21);
    assert.equal(result(kgi, yes).reward, expected);
    const usage = { [field(result(kgi, yes), 'spent').key]: 1 };
    assert.equal(result(kgi, { ...yes, usage }).reward, 120);
    assert.equal(result(kgi, { ...q, usage }).reward, 21);
    assert.equal(result(kgi, { ...yes, usage, keyword: '全家', category: '超商' }).reward, 0);
  });
}

for (const [amount, expected, rate] of [[9999, 100, 1], [10000, 180, 1.8], [29999, 540, 1.8], [30000, 900, 3], [30001, 900, 3]]) {
  test('T17 玉山 Pi 登錄後 1.8% 與 3% 分級，低級距不借用高級距上限 ' + amount, () => {
    const yes = claim(pi, { amount });
    const r = result(pi, yes);
    assert.equal(r.reward, expected);
    assert.equal(r.rate, rate);
    assert.equal(r.bestEligible, false);
    if (rate === 1.8) {
      assert.ok(!r.parts.some(p => p.limit === 3000));
      assert.ok(r.capRows.some(row => /未確認/.test(row.text)));
    }
    const usage = { [field(r, 'spent').key]: 30000 - Math.min(amount, 30000) };
    assert.equal(result(pi, { ...yes, usage }).reward, Math.round(amount / 100) + Math.round(amount * 2 / 100));
    assert.equal(result(pi, { amount, usage }).reward, Math.round(amount / 100));
  });
}

test('T18 中油每月 100 點與網購每期 150 元分扣，排序及重算不重扣', () => {
  const yes = claim(ubear, { ...fuel, amount: 20000 });
  const r = result(ubear, yes);
  const month = field(r, 'used', 100), bill = field(r, 'used', 150);
  assert.notEqual(month.key, bill.key);
  assert.equal(month.value, null);
  assert.equal(bill.value, null);
  for (const [usedMonth, usedBill, expected] of [[0, 0, 450], [50, 20, 380], [100, 20, 330], [100, 150, 200]]) {
    const usage = Object.freeze({ [month.key]: usedMonth, [bill.key]: usedBill });
    const q = { ...local, ...yes, usage };
    const updated = result(ubear, q);
    assert.equal(updated.reward, expected);
    assert.equal(field(updated, 'used', 100).value, usedMonth);
    for (const key of ['reward', 'rate', 'cap', 'expiry', 'easy']) {
      assert.equal(engine.rankCards(data, [ubear], q, key, 'asc').owned[0].reward, expected);
    }
    assert.equal(result(ubear, { ...q, activityClaims: {} }).reward, 350 - usedBill);
    assert.equal(result(ubear, { ...q, usage: {} }).reward, 450);
  }
});

test('T18 額度空白、負數、小數、超填不取代有效數字 0，無效欄位不沿用舊值', () => {
  const yes = claim(ubear, { ...fuel, amount: 20000 });
  const key = field(result(ubear, yes), 'used', 100).key;
  for (const value of [50, '', 0, -1, 0.5, 101, '1e1', NaN]) {
    const r = result(ubear, { ...yes, usage: { [key]: value } });
    assert.equal(field(r, 'used', 100).value, value === 50 || value === 0 ? value : null);
    assert.equal(r.reward, value === 50 ? 400 : 450);
  }
});

test('T18 foodpanda 同戶同月加碼共用額度，切換金額不會重新得到一份額度', () => {
  const id = 'ctbc-foodpanda';
  const q = { keyword: 'foodpanda', category: '外送', date: '2026-12-15', postingDate: '2026-12-22' };
  const small = claim(id, { ...q, amount: 287 });
  const large = claim(id, { ...q, amount: 288 });
  const key = field(result(id, small), 'used', 200).key;
  assert.equal(field(result(id, large), 'used', 200).key, key);
  const usage = { [key]: 200 };
  assert.equal(result(id, { ...small, usage }).reward, 3);
  assert.equal(result(id, { ...large, usage }).reward, 3);
});

const wed = { keyword: '全聯門市', category: '超市量販', payment: '全支付', date: '2026-12-23' };
for (const amount of [999, 1000, 1001, 2000, 20000]) {
  test('T19 週三玉山日領券單筆滿千每週三固定 100 點，不是固定費率 ' + amount, () => {
    const q = { ...wed, amount };
    const yes = claim(uni, wed, 'coupon');
    assert.equal(result(uni, q).reward, 0);
    const r = result(uni, { ...yes, amount });
    assert.equal(r.reward, amount >= 1000 ? 100 : 0);
    assert.equal(r.rate, 0);
    if (amount >= 1000) {
      const fixed = part(r, 'fixed');
      assert.equal(fixed.amount, 100);
      assert.match(fixed.unit, /點/);
      assert.match(fixed.period, /週三/);
      assert.doesNotMatch(r.capRows.map(row => row.text).join(' '), /NT\$100|10%/);
    }
  });
}

test('T19 大全聯及 PX Pay 同券適用，改日期、線上購及全電商仍排除', () => {
  const yes = claim(uni, wed, 'coupon');
  for (const keyword of ['大全聯', '全聯']) {
    for (const payment of ['PX Pay', '全支付']) {
      assert.equal(result(uni, { ...yes, payment, keyword }).reward, 100);
      assert.equal(result(uni, { ...yes, payment, keyword, date: '2026-12-24' }).reward, 0);
    }
  }
  for (const keyword of ['全聯線上購', '全電商', 'PX GO']) {
    assert.equal(result(uni, { ...yes, ...eShop, keyword }).reward, 0);
  }
  const open = claim(uni, { ...wed, keyword: '7-ELEVEN', category: '超商', payment: 'OPEN錢包', amount: 300 });
  assert.equal(result(uni, open).reward, 30);
});

for (const [amount, total] of [[9999, 200], [10000, 500], [10001, 500], [18000, 660], [20000, 700], [30000, 750]]) {
  test('T20 DAWAY 點數與單筆現折分列，費率只含點數 ' + amount, () => {
    const yes = claim(daway, { ...line, amount: 10000, date: '2026-11-15' }, 'coupon');
    const r = result(daway, { ...yes, amount });
    assert.equal(r.reward, total);
    assert.equal(r.rate, 2);
    assert.equal(r.couponReward, amount < 10000 ? 0 : 300);
    const bonus = part(r, 'addon', 300);
    assert.match(bonus.unit, /點/);
    assert.match(bonus.period, /帳單週期/);
    if (amount === 18000) assert.deepEqual([bonus.amount, bonus.state], [270, 'below']);
    if (amount === 20000) {
      assert.equal(r.baseReward, 400);
      assert.equal(r.couponFixed, true);
      assert.equal(bonus.state, 'at');
      const exhausted = result(daway, { ...yes, amount, date: '2026-12-17' });
      assert.equal(exhausted.reward, 400);
      assert.equal(exhausted.couponReward, 0);
    }
  });
}

const meal = { keyword: '享鴨', category: '餐飲', amount: 5000 };
for (const [amount, total] of [[4999, 50], [5000, 200], [5001, 200]]) {
  test('T21 國內餐飲券累積及每戶每月額度只扣一次 ' + amount, () => {
    const q = { ...meal, amount };
    const yes = claim(uni, q, 'coupon');
    const r = result(uni, yes);
    assert.equal(r.reward, total);
    const usage = { [field(r, 'spent').key]: 1, [field(r, 'used', 300).key]: 250 };
    const withUsage = result(uni, { ...yes, usage });
    assert.equal(withUsage.reward, 100);
    assert.equal(part(withUsage, 'coupon', 300).amount, 50);
    assert.match(part(withUsage, 'coupon', 300).period, /每戶每月/);
    assert.equal(result(uni, { ...q, usage }).reward, 50);
    assert.equal(result(uni, { ...yes, usage, keyword: '飯店內享鴨' }).reward, 50);
    const mobile = result(uni, { ...yes, usage, ...line });
    assert.equal(mobile.couponReward, 0);
    assert.equal(mobile.reward, 150);
  });
}

test('T22 Live+ 王品基本 0.88% 與每期自扣 200、指定通路 888 點獨立', () => {
  const id = 'hsbc-liveplus', q = { ...meal, keyword: '王品', amount: 30000 };
  const r = result(id, q);
  assert.equal(r.reward, 1352);
  assert.equal(part(r, 'base').amount, 264);
  assert.equal(r.bestEligible, false);
  for (const limit of [200, 888]) {
    const bonus = part(r, 'addon', limit);
    assert.equal(bonus.amount, limit);
    assert.match(bonus.period, /每期/);
    assert.match(bonus.unit, /點/);
    const usage = { [field(r, 'used', limit).key]: limit };
    assert.equal(result(id, { ...q, usage }).reward, 1352 - limit);
  }
});

for (const [id, q, small, high] of [
  ['feib-happy-infinite', { country: 'JP', currency: 'JPY' }, 80, 0],
  ['ctbc-linepay', { ...line, keyword: '星巴克', category: '餐飲' }, 100, 500],
  ['fubon-j', { keyword: 'Suica', country: 'JP', currency: 'JPY', channel: 'online', payment: 'Apple Pay', category: '交通' }, 200, 0],
  ['sinopac-sport', { payment: 'Garmin Pay' }, 100, 550]
]) {
  test('T22 ' + id + ' 缺證拆分會影響高額試算時僅計獨立方案，保留原有小額試算', () => {
    const fields = { ...q, amount: 2000 };
    const yes = id === 'sinopac-sport' ? fields : claim(id, fields);
    assert.equal(result(id, yes).reward, small);
    const r = result(id, { ...yes, amount: 50000 });
    assert.equal(r.reward, high);
    assert.match(r.pendingNotes.join(' '), /待確認.*未計入/);
    if (id === 'sinopac-sport') assert.equal(result(id, { ...yes, amount: 5001 }).rate, 5);
  });
}

test('T22 CUBE 信用額度不填成固定回饋上限或已用回饋', () => {
  for (const keyword of ['蝦皮', 'momo', '台塑購物網']) {
    const r = result(cube, { ...eShop, keyword, date: '2027-01-04' });
    assert.ok(!r.usageFields.some(f => /信用額度/.test(f.label)));
    assert.equal(r.cap, null);
    assert.notEqual(r.capUnlimited, true);
  }
});

test('T23 額度耗盡會重排，快查、完整表單及申辦結果同源', () => {
  const ids = ['ubot-laidian', 'hsbc-liveplus'];
  const quick = engine.quickQuery({ keyword: '一般商店 LINE Pay', amount: 20000 }, data, local.date);
  const full = { ...local, ...line, keyword: quick.keyword, amount: 20000 };
  assert.equal(quick.payment, 'LINE Pay');
  const rank = (q, owned = ids) => engine.rankCards(data, owned, q);
  const first = rank(full);
  assert.deepEqual(rank(quick).owned.map(r => r.reward), first.owned.map(r => r.reward));
  assert.equal(first.owned[0].card.id, ids[0]);
  const key = field(first.owned.find(r => r.card.id === ids[0]), 'used', 200).key;
  const usage = { [key]: 200 };
  const exhausted = rank({ ...quick, usage }).owned.find(r => r.card.id === ids[0]);
  assert.equal(exhausted.reward, 200);
  assert.equal(exhausted.bestEligible, false);
  assert.equal(rank({ ...quick, usage }).owned[0].card.id, ids[1]);
  assert.equal(rank(quick).owned.find(r => r.card.id === ids[0]).reward, 400);
  const suggestions = rank(full, []).recommended;
  assert.ok(suggestions.length > 0);
  for (const r of suggestions) assert.equal(r.reward, result(r.card.id, first.query).reward);
});

test('T23 賴點快查不因辨識出行動支付而失去滿百 LINE Pay，其他支付不誤加', () => {
  for (const [amount, reward] of [[99, 1], [100, 2], [20000, 400]]) {
    const quick = engine.quickQuery({ keyword: 'LINE Pay', amount }, data, local.date);
    const r = engine.rankCards(data, ['ubot-laidian'], quick);
    assert.equal(r.owned[0].reward, reward);
    assert.equal(result('ubot-laidian', { ...r.query, payment: 'Apple Pay' }).reward, Math.round(amount / 100));
  }
});

test('T23 上限未知不當 0 或無限，無從比較時依淨額排序', () => {
  const a = { reward: 2, netReward: 2, cap: null, capUnlimited: false };
  const b = { reward: 1, netReward: 1, cap: null, capUnlimited: false };
  const monthly = { reward: 3, netReward: 3, cap: 100, capPeriod: '每月', capUnit: '點' };
  for (const dir of ['asc', 'desc']) {
    assert.deepEqual(engine.sortResults([b, monthly, a], 'cap', dir), [monthly, a, b]);
    const other = { ...monthly, cap: 200 };
    const annual = { reward: 4, netReward: 4, cap: null, capYearly: 20000, capUnit: '蝦幣' };
    const comparable = dir === 'asc' ? [monthly, other] : [other, monthly];
    assert.deepEqual(engine.sortResults([annual, other, monthly, a], 'cap', dir), [...comparable, annual, a]);
  }
});

const japan = { country: 'JP', currency: 'JPY', keyword: '東京一般餐廳', category: '餐飲' };
test('T24 日本 LINE Pay 受理先判，吉鶴 JPY 及 TWD 淨額均不能確定推薦', () => {
  for (const channel of ['store', '']) {
    const q = { ...local, ...japan, ...line, channel, usage: { stale: 1 } };
    const ranking = engine.rankCards(data, ['ubot-jiho'], q);
    assert.equal(ranking.owned[0].reward, 0);
    assert.equal(ranking.owned[0].acceptance.accepted, false);
    assert.equal(ranking.recommended.length, 0);
  }
  for (const [currency, expected] of [['JPY', 10], ['TWD', -5]]) {
    const r = result('ubot-jiho', { ...japan, currency });
    assert.equal(r.netReward, expected);
    assert.equal(r.bestEligible, false);
  }
});

test('T24 Richart 一般 LINE Pay 23／38 與全家 0，已領券亦不得越過排除', () => {
  const id = 'taishin-richart';
  const yes = claim(id, line, 'coupon');
  assert.equal(result(id, line).reward, 23);
  assert.equal(result(id, yes).reward, 38);
  assert.equal(result(id, { ...yes, keyword: '全家', category: '超商' }).reward, 0);
});

test('T24 停發卡保留持卡計算，組合與申辦推薦均排除，CUBE 摘要保留資格狀態', () => {
  const id = 'ctbc-lol';
  assert.equal(result(id, line).reward, 10);
  assert.ok(!engine.rankCards(data, [], { ...local, ...line }).recommended.some(r => r.card.id === id));
  const portfolio = engine.portfolioAnalysis(data, [cube], 1000, '2026-12-18');
  assert.equal(portfolio.coverage.length, 15);
  assert.equal(portfolio.coverage.filter(row => row.gap).length, 14);
  assert.equal(portfolio.coverage.filter(row => !row.gap && row.best.conditionalEstimate).length, 1);
  assert.ok(!portfolio.recommendations.some(r => r.card.id === id));
});

test('T24 保留 UniCard 部分名單及 CUBE 指定交易排除，舊確認與額度不可跨交易解鎖', () => {
  const yes = claim(uni, meal, 'coupon');
  for (const [keyword, category] of [['蝦皮', '網購'], ['Shopee', '網購'], ['momo', '網購'], ['Uber Eats', '外送'], ['foodpanda', '外送']]) {
    const q = { ...yes, keyword, category, channel: 'online', amount: 1000, date: '2026-12-31' };
    assert.equal(result(uni, q).reward, 30);
    assert.equal(result(uni, { ...q, ...line }).reward, 10);
    assert.equal(result(uni, { ...q, date: '2027-01-01' }).reward, 10);
  }
  const shop = { ...eShop, date: '2027-01-04', keyword: '台塑購物網' };
  assert.equal(result(cube, shop).reward, 20);
  assert.equal(result(cube, { ...shop, ...line }).reward, 3);
  assert.equal(result(cube, { ...shop, keyword: '台塑購物網儲值' }).reward, 3);
  assert.equal(result(cube, { ...shop, payment: '台新Pay' }).reward, 0);
});
