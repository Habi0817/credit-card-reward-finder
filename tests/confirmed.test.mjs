// 補足 engine.test.mjs 的隱含條件。行號指向 1c1d3f9，不覆寫原測試。
// 這些正例檢查「條件已具備」才可套用的舊數值，不能據此推論銀行已確認指定商家或名額。
import test from 'node:test';
import assert from 'node:assert/strict';
import DATA from '../js/data.js';
import E from '../js/engine.js';
import { designatedSample } from './designated-sample.mjs';

const local = { country: 'TW', keyword: '', category: '一般消費', date: '2026-12-14', payment: '實體刷卡' };
const line = { ...local, payment: 'LINE Pay' };
const nov = { ...line, currency: 'TWD', date: '2026-11-15' };
const rich = 'taishin-richart', uni = 'esun-unicard', daway = 'sinopac-daway', panda = 'ctbc-foodpanda';

function lookup(card, query, data = DATA) {
  return E.rankCards(data, [card], query).owned[0];
}
function confirm(card, query, kind, data = DATA) {
  const initial = lookup(card, query, data);
  const options = initial.claimOptions.filter(o => o.kind === kind);
  assert.equal(options.length, 1, card + ' 應只有一個適用的 ' + kind);
  const { key, checked } = options[0];
  assert.equal(checked, null);
  return { ...query, [kind + 'Claims']: { [key]: true } };
}
function confirmed(card, query, kind = 'coupon') {
  return lookup(card, confirm(card, query, kind));
}

test('L59–64 賴點偶數日活動確認後才高於奇數日', () => {
  const id = 'ubot-laidian';
  const sample = designatedSample(id, '偶數日指定通路', '樣本餐館');
  const lookup = (card, query) => E.rankCards(sample, [card], query).owned[0];
  const q = { ...line, keyword: '樣本餐館', category: '餐飲', amount: 1000 };
  const even = confirm(id, q, 'activity', sample);
  const odd = { ...even, date: '2026-12-13' };
  assert.ok(lookup(id, even).rate > lookup(id, odd).rate);
});

for (const [id, keyword, category, payment, amount, reward] of [
  ['hsbc-liveplus', '7-ELEVEN', '超商', 'icash Pay', 200, 20],
  ['ubot-laidian', '7-11', '超商', 'OPEN錢包', 200, 20],
  ['ubot-jiho', '', '餐飲', 'iPASS MONEY', 500, 50]
]) {
  test('L315–323 ' + payment + ' 活動名額已確認', () => {
    const r = confirmed(id, { ...local, keyword, category, payment, amount }, 'activity');
    assert.equal(r.rate, 10);
    assert.equal(r.reward, reward);
  });
}
test('L326–343 魔Buy 登錄且 5,000 達標，非指定支付仍排除', () => {
  const id = 'kgi-more-buy';
  const q = confirm(id, { ...local, category: '餐飲', payment: '橘子支付', amount: 5000 }, 'activity');
  assert.equal(lookup(id, q).rate, 4);
  assert.equal(lookup(id, { ...q, payment: 'Samsung Pay' }).rate, 0.7);
  const base = { ...local, category: '餐飲', amount: 1000 };
  assert.equal(lookup('sinopac-sport', { ...base, payment: 'Garmin Pay' }).rate, 5);
  assert.ok(lookup('hncb-i-shopping', { ...base, category: '行動支付', payment: '全支付' }).rate < 2);
  assert.equal(lookup('hncb-i-shopping', { ...base, payment: '歐付寶' }).rate, 2);
});

test('L347–376 合成券已領後的排序、雙上限、效期', () => {
  const coupon = { name: 'LINE Pay加碼券', boost: 1.5, cap: 500,
    validFrom: '2026-10-01', validUntil: '2026-12-31', claim: 'App領券' };
  const data = { cards: [
    { id: 'coupon-card', rules: [{ plan: 'Pay著刷', categories: ['*'], payments: ['LINE Pay'],
      conditions: '切換方案，每月領券加碼', rate: 2.3, coupon }] },
    { id: 'plain-card', rules: [{ plan: '基本', categories: ['*'], rate: 3 }] }
  ] };
  const q = confirm('coupon-card', { ...line, amount: 10000 }, 'coupon', data);
  const order = key => E.rankCards(data, ['coupon-card', 'plain-card'], q, key, 'desc').owned;
  const first = order('reward')[0];
  assert.equal(first.card.id, 'coupon-card');
  assert.deepEqual([first.baseRate, first.rate, first.baseReward, first.couponReward, first.reward],
    [2.3, 3.8, 230, 150, 380]);
  assert.equal(first.difficulty, '需領券');
  assert.deepEqual(order('easy').map(r => r.card.id), ['plain-card', 'coupon-card']);
  const big = lookup('coupon-card', { ...q, amount: 100000 }, data);
  assert.deepEqual([big.couponReward, big.reward], [500, 2800]);
  const after = lookup('coupon-card', { ...q, date: '2027-01-15' }, data);
  assert.deepEqual([after.coupon, after.rate, after.reward], [null, 2.3, 230]);
});
test('L377–381 合成餐飲券已領仍檢查類別', () => {
  const rule = { plan: '基本', rate: 4.5, categories: ['餐飲', '網購'],
    coupon: { boost: 3, cap: 300, categories: ['餐飲'], validUntil: '2026-12-31' } };
  const id = 'scoped';
  const data = { cards: [{ id, rules: [rule] }] };
  const q = confirm(id, { ...local, amount: 10000, category: '餐飲' }, 'coupon', data);
  // 直接呼叫 estimate 時也須傳入該卡識別，避免共用不同卡的確認結果。
  assert.equal(E.estimate(rule, 10000, { ...q, claimCardId: id }).couponReward, 300);
  assert.equal(E.estimate(rule, 10000, { ...q, claimCardId: id, category: '網購' }).couponReward, 0);
});

test('L439–450 UniCard 與 Richart 已領券後仍顯示適用條件', () => {
  const dining = confirmed(uni, { ...local, keyword: '餐廳', category: '餐飲', amount: 10000 });
  assert.ok(dining.coupon);
  assert.match(dining.conditionsText, /領券/);
  assert.ok(!dining.otherOffers.some(o => o.name === '國內餐飲領券加碼'));
  assert.ok(dining.capRows.some(row => row.label === '每戶每月領券加碼上限' && row.text === '300 點（恰達上限）'));
  const r = confirmed(rich, { ...line, amount: 10000 });
  assert.equal(r.rate, 3.8);
  assert.equal(r.difficulty, '需領券');
});
test('L505–528 UniCard 餐飲已領券，5,000 達標才加 150，排除 LINE Pay', () => {
  const sample = designatedSample(uni, 'UP選', '享鴨');
  const q = confirm(uni, { ...local, keyword: '享鴨', category: '餐飲', amount: 5000, currency: 'TWD' }, 'coupon', sample);
  const big = lookup(uni, q, sample);
  assert.ok(big.coupon);
  assert.deepEqual([big.couponReward, big.reward], [150, 375]);
  const small = lookup(uni, { ...q, amount: 1000 }, sample);
  assert.deepEqual([small.couponReward, small.conditionalCouponReward, small.reward, small.rate, small.potentialRate],
    [0, 30, 45, 4.5, 7.5]);
  const excluded = lookup(uni, { ...q, payment: 'LINE Pay' }, sample);
  assert.deepEqual([excluded.couponReward, excluded.reward], [0, 225]);
});
test('L531–556 Richart 已領券仍逐筆捨去、限台幣，Chill 刷支付排除不變', () => {
  const q = confirm(rich, { ...line, amount: 1000, currency: 'TWD' }, 'coupon');
  const r = lookup(rich, q);
  assert.deepEqual([r.baseReward, r.couponReward, r.reward], [23, 15, 38]);
  const small = lookup(rich, { ...q, amount: 110 });
  assert.deepEqual([small.baseReward, small.couponReward, small.reward], [2, 1, 3]);
  const usd = lookup(rich, { ...q, currency: 'USD' });
  assert.deepEqual([usd.coupon, usd.couponReward, usd.reward], [null, 0, 23]);
  const note = r.coupon.note + r.coupon.claim;
  for (const t of ['Richart Life', '自扣', 'LINE官方帳號', '250,000', '500']) assert.ok(note.includes(t), t);
  const tea = { ...q, keyword: '50嵐', category: '餐飲' };
  assert.equal(lookup(rich, tea).rate, 10);
  assert.ok(lookup(rich, { ...tea, payment: '街口支付' }).rate < 10);
});
test('L559–573 DAWAY 已領券仍排除外送，保費新戶資格未知不計', () => {
  const q = confirm(daway, { ...line, date: nov.date, amount: 10000 }, 'coupon');
  assert.equal(lookup(daway, q).couponReward, 300);
  const delivery = lookup(daway, { ...q, keyword: 'foodpanda', category: '外送' });
  assert.equal(delivery.couponReward, 0);
  const premium = lookup(rich, { ...local, keyword: '保費', category: '保費', amount: 20000, currency: 'TWD' });
  assert.deepEqual([premium.coupon, premium.conditionalCouponReward, premium.reward], [null, 500, 260]);
});

for (const [amount, base, total, effective, capped] of [
  [9999, 200, 200, 2, false], [10000, 200, 500, 5, false],
  [20000, 400, 700, 3.5, false], [30000, 450, 750, 2.5, true]
]) {
  test('L647–687 DAWAY 11 月已領券，點數與固定現折分算 ' + amount, () => {
    const q = confirm(daway, { ...nov, amount: 10000 }, 'coupon');
    const r = lookup(daway, { ...q, amount });
    assert.deepEqual([r.baseReward, r.couponReward, r.reward], [base, total - base, total]);
    assert.deepEqual([r.rate, r.effectiveRate, r.capped], [2, effective, capped]);
    if (amount === 9999) assert.equal(r.conditionalCouponReward, 300);
    else assert.equal(r.couponFixed, true);
    if (amount === 20000) {
      assert.ok(r.capRows.some(row => row.label === '每帳單週期加碼上限' && row.text.startsWith('300 點')));
      assert.ok(r.capRows.some(row => row.label === '基本回饋' && row.text.startsWith('0.5%（無上限')));
      assert.ok(r.capRows.some(row => row.label === '領券現折' && row.text === 'NT$300（單筆固定金額，非百分比）'));
    }
  });
}
test('L698–742 DAWAY 11 月已領可用 700，12 月耗盡 400', () => {
  const q = confirm(daway, { ...nov, amount: 20000 }, 'coupon');
  const yes = lookup(daway, q);
  assert.deepEqual([yes.reward, yes.exhaustedCoupon], [700, null]);
  const no = lookup(daway, { ...q, date: '2026-12-15' });
  assert.deepEqual([no.reward, no.exhaustedCouponReward], [400, 300]);
});

function platform(amount, date, keyword = 'foodpanda') {
  const q = { ...local, amount, date, keyword, category: '外送', currency: 'TWD' };
  if (date === '2026-12-17' || date === '2026-12-31' || date === '2027-07-01') return lookup(panda, q);
  if (date.startsWith('2026-12-')) q.postingDate = '2026-12-22';
  return confirmed(panda, q, 'activity');
}
test('L773–794 foodpanda 已確認額度及入帳，四捨五入與封頂', () => {
  const day = '2026-12-15';
  const under = platform(287, day);
  assert.deepEqual([under.reward, under.rate], [6, 2]);
  assert.equal(platform(288, '2026-12-16').reward, 14);
  assert.equal(platform(288, day).rate, 5);
  assert.equal(platform(288, day, '熊貓外送').reward, 14);
  const at = platform(5000, day);
  assert.equal(at.reward, 250);
  assert.equal(platform(5001, day).capped, true);
  assert.match(at.conditionsText, /pandapay/);
  assert.match(at.conditionsText, /加碼額度未用完/);
  assert.equal(at.capRows.find(r => r.key === 'period').label, '每月加碼上限');
  assert.match(at.capRows.find(r => r.key === 'base').text, /1%（無上限/);
});
test('L796–815 foodpanda 跨年兩期 1% 到 5%，平台加碼到期後基本1%續至2027年底', () => {
  const closed = platform(288, '2026-12-31');
  assert.deepEqual([closed.reward, closed.rate, closed.expired], [3, 1, false]);
  const after = platform(288, '2027-01-01');
  assert.deepEqual([after.expired, after.baseExpired, after.rate, after.reward], [false, false, 5, 14]);
  assert.equal(platform(5000, '2027-01-01').reward, 250);
  // 20270102b：平台加碼至2027/6/30，基本1%延續至2027/12/31，7/1平台消費僅基本1%
  const lapsed = platform(288, '2027-07-01');
  assert.deepEqual([lapsed.expired, lapsed.baseExpired, lapsed.reward], [false, false, 3]);
});
test('L860–886 foodpanda 續期與期間限定基本回饋到期各自判定（蝦皮2027上半年已續辦）', () => {
  const active = platform(288, '2027-01-01');
  assert.deepEqual([active.reward, active.baseExpired], [14, false]);
  // 20270101c 裁決：中信 LINE Pay 已公告 2027 全年續辦（一般1%），移出到期估0清單另行斷言
  const linepay = lookup('ctbc-linepay', { ...local, keyword: '星巴克', category: '餐飲', amount: 1000, currency: 'TWD', date: '2027-01-01' });
  assert.deepEqual([linepay.baseExpired, linepay.reward], [false, 10]);
  for (const [id, keyword, category] of [
    ['ctbc-agoda', 'Agoda', '旅遊訂房']
  ]) {
    const q = { ...local, keyword, category, amount: 1000, currency: 'TWD' };
    const expired = lookup(id, { ...q, date: '2027-01-01' });
    assert.deepEqual([expired.baseExpired, expired.reward], [true, 0]);
    assert.match(expired.expiredNote, /2027新權益待確認/);
    // L876 舊例預期消費期內有回饋。Agoda A 金亦有入帳期限，此例明示 12/31 當日已入帳。
    const posted = id === 'ctbc-agoda' ? { postingDate: '2026-12-31' } : {};
    assert.ok(lookup(id, { ...q, ...posted, date: '2026-12-31' }).reward > 0);
  }
  const shopee = lookup('cathay-shopee', { ...local, keyword: '蝦皮', category: '網購', amount: 1000, currency: 'TWD', date: '2027-01-01' });
  assert.deepEqual([shopee.baseExpired, shopee.reward], [false, 20]);
  const q = { ...local, amount: 1000, date: '2027-01-01' };
  assert.equal(lookup(uni, { ...q, keyword: '享鴨', category: '餐飲' }).reward, 10);
  assert.equal(lookup('ubot-line-bank', { ...q, keyword: 'Netflix', category: '影音訂閱' }).rate, 4);
});
test('L908–947 foodpanda 兩種已確認活動不共用入帳前提', () => {
  const r = platform(288, '2026-12-16');
  assert.equal(r.reward, 14);
  assert.equal(r.difficulty, '需達標');
  assert.equal(r.conditionalEstimate, true);
  assert.match(r.prerequisite.failText, /一年/);
  const open = confirmed(panda, { ...local, keyword: '7-ELEVEN', category: '超商', payment: 'OPEN錢包',
    amount: 300, date: '2026-12-16' }, 'activity');
  assert.equal(open.reward, 30);
  assert.equal(open.prerequisite, null);
});
for (const [date, expected] of [
  ['2026-12-16', [6, 14, 25, 250]], ['2026-12-17', [3, 3, 5, 50]],
  ['2026-12-31', [3, 3, 5, 50]], ['2027-01-01', [6, 14, 25, 250]]
]) {
  test('L1145–1160 foodpanda 各期原金額矩陣 ' + date, () => {
    const results = [287, 288, 500, 5000].map(amount => platform(amount, date));
    assert.deepEqual(results.map(r => r.reward), expected);
    if (date === '2026-12-17') assert.match(results[2].conditionsText, /關閉foodpanda平台加碼/);
    if (date === '2026-12-16') assert.match(results[2].conditionsText, /12\/23前入帳/);
    if (date === '2027-01-01') assert.match(results[2].conditionsText, /2027\/1\/1~6\/30/);
  });
}
