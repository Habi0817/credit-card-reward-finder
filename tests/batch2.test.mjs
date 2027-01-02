// 第 2 批國內通路與跨入口回歸，固定查詢日，不依執行日期推斷銀行活動是否續辦。
import test from 'node:test';
import assert from 'node:assert/strict';
import DATA from '../js/data.js';
import E from '../js/engine.js';
import { designatedSample } from './designated-sample.mjs';

const rich = 'taishin-richart', lineBank = 'ubot-line-bank', lineCard = 'ctbc-linepay';
const shopee = 'cathay-shopee', uni = 'esun-unicard', cube = 'cathay-cube', laidian = 'ubot-laidian';
const skm = 'taishin-skm', costco = 'fubon-costco', fun = 'dbs-funlife';
const local = { country:'TW', currency:'TWD', date:'2026-12-18', amount:1000, payment:'實體刷卡',
  keyword:'', category:'一般消費', channel:'store' };
const shop = { category:'網購', channel:'online' };
const restaurant = { category:'餐飲', keyword:'一般餐廳' };
function result(id, fields, data = DATA) {
  const r = E.rankCards(data, [id], { ...local, ...fields }).owned[0];
  assert.ok(r, id + ' 的持卡結果應可供查核');
  return r;
}
// 只從原本符合商家及交易條件的查詢取得 key，再重送到不符情境，防止過時的確認繞過限制。
function confirmed(id, fields, kind = 'activity', data = DATA) {
  const choices = result(id, fields, data).claimOptions.filter(o => o.kind === kind);
  assert.equal(choices.length, 1, id + ' 應有唯一的適用選項 ' + kind);
  assert.equal(choices[0].checked, null);
  return { ...fields, [kind + 'Claims']: { [choices[0].key]: true } };
}
function checkHint(r, rate) {
  assert.match(r.designatedHint, /指定/);
  assert.match(r.designatedHint, /未計入/);
  assert.ok(r.designatedHint.includes(rate + '%'), r.designatedHint);
}

const rail = { category:'交通', keyword:'高鐵' };
for (const keyword of ['', '未列名交通業者']) {
  test('T01 蝦皮聯名卡交通 ' + (keyword || '空白') + '，持有舊登錄確認仍僅一般回饋', () => {
    const prior = confirmed(shopee, rail);
    for (const q of [rail, prior]) {
      const r = result(shopee, { ...q, keyword });
      assert.equal(r.reward, 5);
      assert.equal(r.claimOptions.length, 0);
      checkHint(r, 7);
    }
  });
}
test('T01 高鐵在指定清單內，未確認與確認有名額分開', () => {
  assert.equal(result(shopee, rail).reward, 5);
  assert.equal(result(shopee, confirmed(shopee, rail)).reward, 70);
});

for (const [id, basic, eligible, rate] of [[rich, 3, 33, 3.3], [lineBank, 10, 40, 4]]) {
  for (const keyword of ['', '未列名網店']) {
    test('T02 ' + id + ' 網購 ' + (keyword || '空白') + ' 僅計基本並提示指定最高', () => {
      const r = result(id, { ...shop, keyword });
      assert.equal(r.reward, basic);
      checkHint(r, rate);
    });
  }
  for (const keyword of ['蝦皮', 'Shopee']) {
    test('T02 ' + id + ' 網購 ' + keyword + ' 保留清單加碼', () => {
      assert.equal(result(id, { ...shop, keyword }).reward, eligible);
    });
  }
}
test('T02 中信 LINE Pay 指定商店登錄不能用於空白或未列名電商', () => {
  const q = { ...shop, keyword:'蝦皮', payment:'LINE Pay' };
  const active = confirmed(lineCard, q);
  assert.equal(result(lineCard, q).reward, 10);
  assert.equal(result(lineCard, active).reward, 50);
  for (const keyword of ['', '未列名網店']) {
    const r = result(lineCard, { ...active, keyword });
    assert.equal(r.reward, 10);
    assert.equal(r.claimOptions.length, 0);
    checkHint(r, 5);
  }
});
test('T02 一般網購、一般餐飲與純支付優惠不受指定清單限制', () => {
  assert.equal(result('esun-ubear', { ...shop, amount:10000 }).reward, 250);
  assert.equal(result(cube, restaurant).reward, 33);
  assert.equal(result(rich, restaurant).reward, 33);
  assert.equal(result(rich, { payment:'LINE Pay' }).reward, 23);
});

for (const fields of [{ category:'交通' }, { ...shop, keyword:'未列名網店' }, { ...restaurant, keyword:'享鴨' }]) {
  test('T03 UniCard 非指定 ' + fields.category + ' 僅基本並保留帳單與自扣前提', () => {
    const r = result(uni, fields);
    assert.equal(r.reward, 10);
    assert.equal(r.conditionalEstimate, true);
    assert.equal(r.bestEligible, false);
    assert.match(r.prerequisite.failText, /自動扣繳|自扣/);
    checkHint(r, 3);
  });
}
test('T03 組合分析只持 UniCard 逐一覆核 15 類，無店名不得假設命中百大', () => {
  const data = { ...DATA, cards:DATA.cards.filter(c => c.id === uni) };
  const { coverage } = E.portfolioAnalysis(data, [uni], 1000, local.date);
  assert.equal(coverage.length, 15);
  for (const row of coverage) {
    if (row.best) assert.ok(!['UP選','任意選','簡單選'].includes(row.best.rule.plan), row.category);
  }
  const transport = coverage.find(row => row.category === '交通');
  assert.equal(transport.best.reward, 30);
  assert.equal(transport.gap, false);
});
test('T03 賴點指定店樣本有名額且偶數日才有 7%，正式資料不得沿用測試名單', () => {
  const keyword = '樣本餐館';
  const data = designatedSample(laidian, '偶數日指定通路', keyword);
  const q = { category:'餐飲', keyword, payment:'LINE Pay' };
  const active = confirmed(laidian, q, 'activity', data);
  assert.equal(result(laidian, q, data).reward, 20);
  assert.equal(result(laidian, active, data).reward, 70);
  assert.equal(result(laidian, { ...active, date:'2026-12-17' }, data).reward, 20);
  for (const name of ['', '未列名餐飲店']) {
    assert.equal(result(laidian, { ...active, keyword:name }, data).reward, 20);
  }
  assert.equal(result(laidian, active).reward, 20);
});

const meal = { ...restaurant, amount:5000 };
for (const [amount, coupon] of [[4999,0],[5000,150],[5001,150]]) {
  test('T04 未核百大指定名單不阻擋獨立餐飲券，單筆 ' + amount + ' 元', () => {
    const q = { ...meal, amount };
    const yes = confirmed(uni, q, 'coupon');
    const key = Object.keys(yes.couponClaims)[0];
    assert.equal(result(uni, q).couponReward, 0);
    assert.equal(result(uni, { ...q, couponClaims:{ [key]:false } }).couponReward, 0);
    const r = result(uni, yes);
    assert.equal(r.couponReward, coupon);
    assert.equal(r.reward, 50 + coupon);
    assert.ok(!r.otherOffers.some(o => o.name === '國內餐飲領券加碼'));
  });
}
for (const [label, overrides] of [
  ['第三方支付', { payment:'LINE Pay' }], ['日本', { keyword:'壽司', country:'JP', currency:'JPY' }],
  ['百貨', { keyword:'百貨內餐廳' }], ['飯店', { keyword:'飯店內餐廳' }],
  ['商場', { keyword:'商場內餐廳' }], ['外送', { keyword:'一般餐廳 foodpanda' }]
]) {
  test('T04 已確認持券不能繞過 ' + label + ' 排除', () => {
    const r = result(uni, { ...confirmed(uni, meal, 'coupon'), ...overrides });
    assert.equal(r.couponReward, 0);
    assert.equal(r.coupon, null);
    assert.equal(r.conditionalCoupon, null);
    assert.ok(!r.claimOptions.some(o => o.kind === 'coupon'));
  });
}
test('T04 同筆享鴨僅測試資料有指定樣本。正式資料只計一般及符合條件的券', () => {
  const q = { ...meal, keyword:'享鴨' };
  const data = designatedSample(uni, 'UP選', q.keyword);
  const yes = confirmed(uni, q, 'coupon', data);
  assert.equal(result(uni, yes, data).reward, 375);
  assert.equal(result(uni, yes).reward, 200);
  assert.equal(result(uni, { ...yes, payment:'LINE Pay' }).reward, 150);
});

for (const [keyword, category, payment, reward] of [
  ['全家','超商','FamiPay',20], ['中油直營','加油','FamiPay',3], ['LOPIA','超市量販','FamiPay',3],
  ['中油直營','加油','實體刷卡',20], ['LOPIA','超市量販','實體刷卡',20],
  ['大全聯','超市量販','全支付',20], ['大全聯','超市量販','PX Pay',0],
  ['全聯','超市量販','PX Pay',20], ['全聯','超市量販','實體刷卡',0]
]) {
  test('T05 CUBE 2027 ' + keyword + ' × ' + payment, () => {
    const r = result(cube, { date:'2027-01-02', keyword, category, payment });
    assert.equal(r.reward, reward);
    if (!reward) assert.equal(r.bestEligible, false);
  });
}
for (const brand of ['Costco','好市多']) {
  // 第 2 列與第 3 列同為 3%，仍須驗證方案與上限來源。
  for (const [suffix, category, channel, plan, reward] of [
    ['實體賣場','超市量販','','Costco實體賣場',20],
    ['線上購物','網購','','Costco線上購物',30],
    ['自助加油站','加油','','Costco自助加油站',30],
    ['','超市量販','store','Costco實體賣場',20],
    ['','超市量販','online','Costco線上購物',30]
  ]) {
    test('T06 ' + brand + ' ' + (suffix || channel) + ' 命中正確交易方案', () => {
      const r = result(costco, { keyword:brand + ' ' + suffix, category, channel });
      assert.equal(r.reward, reward);
      assert.equal(r.rule.plan, plan);
      if (plan === 'Costco自助加油站') assert.equal(r.rule.addonCap, 200);
    });
  }
}
test('T06 Costco 只給店名，Apple Pay 不能直接當成門市或網購', () => {
  for (const payment of ['Apple Pay','實體刷卡']) {
    const r = result(costco, { keyword:'Costco', category:'超市量販', channel:'', payment });
    assert.ok(r.reward < 20);
  }
});
test('T06 Costco 分期排除不能被交易型態解除', () => {
  for (const channel of ['store','online']) {
    const r = result(costco, { keyword:'好市多 分期付款', category:'超市量販', channel });
    assert.equal(r.reward, 0);
    assert.equal(r.bestEligible, false);
  }
});
const mall = { category:'百貨', keyword:'新光三越' };
for (const [day, reward] of [[17,3],[18,10],[19,10],[20,10],[21,3]]) {
  test('T07 新光三越 12/' + day + ' 百貨店內', () => {
    const q = { ...mall, date:'2026-12-' + day };
    assert.equal(result(skm, q).reward, reward);
  });
}
for (const suffix of ['SKM Park Outlets','新光影城','非新光三越發票櫃位']) {
  test('T07 新光三越週六排除 ' + suffix, () => {
    assert.equal(result(skm, { ...mall, date:'2026-12-19', keyword:'新光三越 ' + suffix }).reward, 3);
  });
}
test('T07 新光三越網路消費與店內不同，Richart 週五不套週末', () => {
  assert.equal(result(skm, { ...mall, date:'2026-12-19', channel:'online' }).reward, 3);
  assert.equal(result(rich, { date:'2026-12-18' }).reward, 3);
  assert.equal(result(rich, { date:'2026-12-19' }).reward, 20);
});

const cinema = { category:'餐飲', keyword:'威秀 一般廳' };
for (const day of [14,17]) {
  test('T08 威秀 12/' + day + ' 一般廳仍須有可用張數', () => {
    const q = { ...cinema, date:'2026-12-' + day };
    assert.notEqual(result(fun, q).rate, 40);
    const eligible = result(fun, confirmed(fun, q));
    assert.equal(eligible.rate, 40);
    assert.equal(eligible.reward, 400);
  });
}
for (const day of [18,20]) {
  test('T08 威秀 12/' + day + ' 不套平日六折或假定固定八三折', () => {
    const r = result(fun, { ...cinema, date:'2026-12-' + day });
    assert.notEqual(r.rate, 40);
    assert.notEqual(r.reward, 170);
    assert.equal(r.claimOptions.length, 0);
  });
}
test('T08 威秀未指定一般廳，不可套用先前的張數確認', () => {
  const q = confirmed(fun, { ...cinema, date:'2026-12-14' });
  for (const keyword of ['威秀','威秀 IMAX']) {
    assert.notEqual(result(fun, { ...q, keyword }).rate, 40);
  }
});
test('T08 王品平日單人套餐與一般用餐、假日或百貨商場分店分開', () => {
  const q = { ...restaurant, keyword:'王品 平日單人套餐', date:'2026-12-14' };
  assert.equal(result(fun, q).reward, 100);
  for (const keyword of ['王品', '王品 百貨分店 平日單人套餐', '王品 商場分店 平日單人套餐']) {
    assert.notEqual(result(fun, { ...q, keyword }).rate, 10);
  }
  assert.notEqual(result(fun, { ...q, date:'2026-12-19' }).rate, 10);
});

test('T18 Richart 海底撈 Chill 刷 7/8 才開始，百貨與外送平台仍須排除', () => {
  const q = { ...restaurant, keyword:'海底撈', date:'2026-07-08' };
  assert.equal(result(rich, q).reward, 100);
  assert.notEqual(result(rich, { ...q, date:'2026-07-07' }).rule.plan, 'Chill刷');
  for (const [category, keyword] of [['外送','海底撈 foodpanda'], ['餐飲','海底撈 Uber Eats'], ['百貨','海底撈']]) {
    assert.notEqual(result(rich, { ...q, category, keyword }).rule.plan, 'Chill刷');
  }
});
const family = { category:'超商', keyword:'全家', payment:'LINE Pay' };
test('T18 保費與超商行動支付排除，符合條件的一般 LINE Pay 仍可用券', () => {
  assert.equal(result('scb-cashback-signature', { category:'保費' }).reward, 0);
  for (const amount of [2999,3000,3001]) {
    assert.equal(result('kgi-more-buy', { ...family, amount }).reward, 0);
  }
  assert.equal(result('esun-ubear', family).reward, 0); // 玉山公告超商不回饋（2026-12-27巡檢）
  const q = { keyword:'一般商店', payment:'LINE Pay' };
  const yes = confirmed(rich, q, 'coupon');
  assert.equal(result(rich, q).reward, 23);
  assert.equal(result(rich, yes).reward, 38);
  assert.equal(result(rich, { ...yes, ...family }).reward, 0);
});
test('T18 foodpanda 未知綁定保留排名、暫存及逾期失效前提，不給最推薦', () => {
  const id = 'ctbc-foodpanda';
  const q = confirmed(id, { keyword:'foodpanda', category:'外送', channel:'online', date:'2027-01-01' });
  const first = E.rankCards(DATA, [id,'dbs-eco'], { ...local, ...q }).owned[0];
  assert.equal(first.card.id, id);
  assert.equal(first.reward, 50);
  assert.equal(first.conditionalEstimate, true);
  assert.equal(first.bestEligible, false);
  assert.match(first.prerequisite.failText, /一年/);
  assert.match(first.prerequisite.failText, /失效/);
});

for (const sort of ['reward','rate','cap','expiry','easy']) {
  test('T19 ' + sort + ' 排序不復活非指定加碼，不混入已持卡或非正淨回饋', () => {
    const ids = [shopee, uni, 'esun-ubear'];
    const prior = confirmed(shopee, rail);
    const q = { ...local, ...prior, keyword:'未列名交通業者' };
    for (const dir of ['asc','desc']) {
      const res = E.rankCards(DATA, ids, q, sort, dir);
      assert.equal(res.owned.find(x => x.card.id === shopee).reward, 5);
      assert.equal(res.owned.find(x => x.card.id === uni).reward, 10);
      assert.ok(res.recommended.length > 0 && res.recommended.length <= 7);
      assert.ok(res.recommended.every(r => !ids.includes(r.card.id) && !r.expired && r.netReward > 0));
      // 僅保留此卡，檢查同一筆在申辦榜的金額，避免因未排進前七而漏驗。
      const subset = { ...DATA, cards:DATA.cards.filter(c => c.id === shopee) };
      assert.equal(E.rankCards(subset, [], q, sort, dir).recommended[0].reward, 5);
    }
  });
}
test('T19 快查與完整查詢 Costco 實體、線上及加油一致', () => {
  for (const [keyword, category, channel, reward] of [
    ['Costco 實體賣場','超市量販','store',20],
    ['好市多 線上購物','網購','online',30],
    ['Costco 自助加油站','加油','store',30]
  ]) {
    const quick = E.quickQuery({ keyword, amount:1000 }, DATA, local.date);
    const fast = E.rankCards(DATA, [costco], quick).owned[0];
    const full = result(costco, { keyword, category, channel });
    assert.equal(fast.reward, reward);
    assert.equal(fast.rule.plan, full.rule.plan);
    assert.equal(fast.reward, full.reward);
  }
});
test('T19 到期與零回饋保留持卡原因，申辦不得補位', () => {
  const id = 'ctbc-foodpanda';
  const expired = { ...local, date:'2028-01-01', category:'外送', keyword:'foodpanda', channel:'online' };
  const r = result(id, expired);
  assert.equal(r.expired, true);
  assert.match(r.expiredNote, /待確認/);
  assert.equal(r.bestEligible, false);
  assert.ok(!E.rankCards(DATA, [], expired).recommended.some(x => x.card.id === id));
  assert.equal(result(rich, family).bestEligible, false);
});
test('T19 負淨額及費率暫估不授予確定首選，負淨額不得推薦申辦', () => {
  const id = 'dbs-eco';
  const jp = { ...local, country:'JP', category:'日本消費', currency:'TWD' };
  const negative = result(id, jp);
  assert.equal(negative.netReward, -5);
  assert.equal(negative.bestEligible, false);
  assert.ok(!E.rankCards(DATA, [], jp).recommended.some(x => x.card.id === id));
  const positive = result(id, { ...jp, currency:'JPY' });
  assert.equal(positive.netReward, 35);
  assert.equal(positive.bestEligible, false);
});
