import test from 'node:test';
import assert from 'node:assert/strict';
import E from '../js/engine.js';
import DATA from '../js/data.js';

const query = { country: 'TW', currency: 'TWD', category: '一般消費', payment: 'LINE Pay', amount: 1000, date: '2026-12-18' };
const base = { plan: '一般消費', categories: ['*'], rate: 1 };
const coupon = { name: '當月券', boost: 3, validUntil: '2026-12-31' };
const activity = { label: '已確認名額', thresholdAmount: 3000 };
const card = (id, rules) => ({ id, benefitExpiry: '2027-06-30', rules });
const withCoupon = card('one', [{ ...base, coupon }]);

test('已領券不能替其他卡片的同名券確認，重新查詢回到未確認', () => {
  const data = { cards: [withCoupon, card('two', withCoupon.rules)] };
  const rank = q => E.rankCards(data, ['one','two'], q).owned;
  const first = rank(query);
  assert.deepEqual(first.map(r => r.reward), [10,10]);
  const key = first[0].claimOptions[0].key;
  const second = rank({ ...query, couponClaims: { [key]: true } });
  assert.deepEqual(second.map(r => r.reward), [40,10]);
  assert.deepEqual(rank(query).map(r => r.reward), [10,10]);
});

test('未確認的優惠可由低於首選的另一方案切換，取消後不殘留上限或排序率', () => {
  const c = card('x', [{ ...base, coupon }, { ...base, plan: '直接刷', rate: 2 }]);
  const initial = E.bestForCard(c, query);
  assert.equal(initial.reward, 20);
  const key = initial.claimOptions[0].key;
  for (const [checked, expected] of [[true,4], [false,2]]) {
    const r = E.bestForCard(c, { ...query, couponClaims: { [key]: checked } });
    assert.equal(r.rate, expected);
    assert.equal(r.claimOptions[0].checked, checked);
    assert.equal(r.capRows.some(row => row.key === 'coupon'), checked);
  }
});

test('同筆超過門檻仍須確認活動，單有登錄不足以證明累積達標', () => {
  const c = card('promo', [base, { ...base, plan: '指定活動', rate: 6, activity }]);
  const r = E.bestForCard(c, { ...query, amount: 3000 });
  assert.equal(r.reward, 30);
  const activityClaims = { [r.claimOptions[0].key]: true };
  assert.equal(E.bestForCard(c, { ...query, activityClaims }).reward, 10);
  assert.equal(E.bestForCard(c, { ...query, amount: 3000, activityClaims }).reward, 180);
});

test('已到期獨立基本期間不可被整卡較晚截止日掩蓋', () => {
  const c = { ...withCoupon, baseValidUntil: '2026-12-17' };
  assert.equal(E.bestForCard(c, query).reward, 0);
  assert.equal(E.bestForCard(c, query).bestEligible, false);
});

test('有明載續辦日期的獨立活動可延續，不一併啟用舊基本回饋', () => {
  const c = { ...card('renew', [base, { ...base, plan: '獨立活動', rate: 2, validUntil: '2027-01-03' }]),
    benefitExpiry: '2026-12-31', baseValidUntil: '2026-12-31' };
  const r = E.rankCards({ cards:[c] }, [], { ...query, date:'2027-01-02' }).recommended;
  assert.deepEqual(r.map(x=>[x.expired,x.reward]), [[false,20]]);
  assert.deepEqual(E.rankCards({ cards:[c] }, [], { ...query, date:'2027-01-04' }).recommended, []);
});

test('已用完或券量未知時不受任意已領券值覆蓋，過期後不可再領取', () => {
  const r = E.bestForCard(withCoupon, query);
  assert.equal(r.couponReward, 0);
  const couponClaims = { [r.claimOptions[0].key]: true };
  for (const status of ['exhausted', 'unconfirmed']) {
    const c = card('one', [{ ...base, coupon: { ...coupon, status } }]);
    const result = E.bestForCard(c, { ...query, couponClaims });
    assert.equal(result.couponReward, 0);
    assert.equal(result.claimOptions.length, 0);
  }
  const expired = E.bestForCard(withCoupon, { ...query, date:'2027-01-01', couponClaims });
  assert.equal(expired.reward, 10);
  assert.deepEqual(expired.claimOptions, []);
  assert.match(expired.pendingNotes.join(''), /待確認/);
});


test('組合分析保留海外正回饋但負淨額的持卡，不拿它當申辦建議', () => {
  const data = { cards: [card('cash', [base])] };
  const row = E.portfolioAnalysis(data, ['cash'], 1000, query.date).coverage.find(x => x.category === '海外消費');
  assert.equal(row.best.reward, 10);
  assert.equal(row.best.netReward, -5);
  assert.equal(row.gap, true);
  assert.equal(row.best.bestEligible, false);
  const candidates = E.portfolioAnalysis(data, [], 1000, query.date).recommendations;
  assert.equal(candidates.some(c => c.improves.some(x => x.category === '海外消費')), false);
});

test('已確認獨立期限的續辦活動，卡片組合與一般查詢結果相同', () => {
  const c = { ...card('season', [{ ...base, validUntil:'2027-01-03', rate:3 }]), benefitExpiry:'2026-12-31' };
  const analyze = date => E.portfolioAnalysis({ cards:[c] }, ['season'], 1000, date).coverage[0];
  assert.equal(analyze('2027-01-01').best.reward, 30);
  assert.equal(analyze('2027-01-04').best, null);
});

test('固定點數和需登錄活動即使直接呼叫估值，也不能跳過確認', () => {
  const fixed = { ...base, rate:0, claimRequired:true, fixedReward:100 };
  const promo = { ...base, activity, rate:6 };
  for (const rule of [fixed,promo]) {
    const q = { ...query, amount:3000, claimCardId:'promo' };
    const option = E.bestForCard(card('promo', [rule]), q).claimOptions[0];
    assert.equal(E.estimate(rule, q.amount, q).reward, 0);
    const field = rule.claimRequired ? 'couponClaims' : 'activityClaims';
    assert.equal(E.estimate(rule, q.amount, { ...q, [field]: { [option.key]: true } }).reward, rule.fixedReward || 180);
  }
});

test('已使用的券、有名額但未領券皆不會加碼，明示有券亦不能恢復已使用狀態', () => {
  const key = E.bestForCard(withCoupon, query).claimOptions[0].key;
  const c = card('one', [{ ...base, coupon: { ...coupon, status:'used' } }]);
  const r = E.bestForCard(c, { ...query, couponClaims: { [key]: true } });
  assert.equal(r.claimOptions.length, 0);
  assert.equal(r.couponReward, 0);
  assert.equal(r.exhaustedCoupon.name, coupon.name);
  const available = card('one', [{ ...base, coupon: { ...coupon, status:'available' } }]);
  assert.equal(E.bestForCard(available, query).couponReward, 0);
  assert.equal(E.bestForCard(available, { ...query, couponClaims:{ [key]:true } }).couponReward, 30);
});

test('foodpanda 關閉期與新期不殘留舊方案到期訊息', () => {
  const food = DATA.cards.find(c => c.id === 'ctbc-foodpanda');
  for (const date of ['2026-12-18','2027-01-01']) {
    const r = E.bestForCard(food, { ...query, date, keyword:'foodpanda', category:'外送' });
    assert.doesNotMatch(r.pendingNotes.join(''), /已到期/);
    assert.equal(r.reward, 10);
  }
});

test('Costco 分期排除仍有零元原因，獨立的 OPENPOINT 活動可另判斷', () => {
  const c = DATA.cards.find(c => c.id === 'fubon-costco');
  const z = E.bestForCard(c, { ...query, keyword:'Costco 分期付款' });
  assert.equal(z.reward, 0);
  assert.match(z.zeroRewardNote, /分期/);
  assert.equal(E.bestForCard(c, { ...query, keyword:'一般商店' }).reward, 10);
  const open = E.bestForCard(c, { ...query, keyword:'7-ELEVEN', payment:'OPEN錢包' });
  assert.equal(open.claimOptions[0].kind, 'activity');
});

test('不適用或已過期的 LINE Pay 券，條件與提醒不會叫人領券', () => {
  const c = DATA.cards.find(c => c.id === 'taishin-richart');
  for (const q of [{ ...query, currency:'USD' }, { ...query, date:'2027-04-01' }]) {
    const r = E.bestForCard(c, q);
    assert.equal(r.difficulty, '需綁定');
    assert.doesNotMatch(r.conditionsText, /領.*券|3\.8%/);
    assert.equal(r.claimOptions.length, 0);
  }
});

test('超商完整別名、跨類別和繳費都不能繞過排除，Booking 仍可正常消費', () => {
  const ids = ['taishin-richart','esun-ubear','kgi-more-buy'];
  const find = keyword => Object.fromEntries(E.rankCards(DATA, ids, { ...query, keyword, category:'網購', amount:3000 }).owned.map(r => [r.card.id, r.reward]));
  for (const keyword of ['OK便利商店','ＯＫ便利商店','全家','全家 繳費','7-ELEVEN','Hi-Life']) {
    assert.deepEqual(find(keyword), { 'taishin-richart':0, 'esun-ubear':0, 'kgi-more-buy':0 }, keyword); // U Bear 超商依玉山公告歸零
  }
  assert.deepEqual(find('Booking'), { 'taishin-richart':69, 'esun-ubear':90, 'kgi-more-buy':21 });
});

test('不適用餐飲券時不可殘留括號內的半句', () => {
  const r = E.bestForCard(DATA.cards.find(c => c.id === 'esun-unicard'), { ...query, category:'網購' });
  assert.doesNotMatch(r.conditionsText, /未達標不計入預估|第三方支付不認列/);
});

test('吉鶴日幣實體行動支付未確認登錄，只拿有依據的日幣基本回饋', () => {
  const c = DATA.cards.find(c => c.id === 'ubot-jiho');
  const q = { ...query, keyword:'日本餐廳', country:'JP', currency:'JPY', category:'餐飲', payment:'Apple Pay', channel:'store' };
  const r = E.bestForCard(c, q);
  assert.equal(r.reward, 25);
  assert.equal(r.netReward, 10);
  const activityClaims = { [r.claimOptions[0].key]:true };
  assert.equal(E.bestForCard(c, { ...q, activityClaims }).reward, 40);
  assert.equal(E.bestForCard(c, { ...q, currency:'USD', activityClaims }).reward, 10);
});

test('富邦 J 日韓泰單筆門檻只擋加碼，不刪基本 3%', () => {
  const c = DATA.cards.find(c => c.id === 'fubon-j');
  const q = { ...query, country:'JP', currency:'JPY', category:'餐飲', payment:'實體刷卡', channel:'store' };
  const key = E.bestForCard(c, q).claimOptions[0].key;
  for (const amount of [999, 1000, 1001]) {
    const unknown = E.bestForCard(c, { ...q, amount });
    assert.equal(unknown.reward, 30);
    const yes = E.bestForCard(c, { ...q, amount, activityClaims:{ [key]:true } });
    assert.equal(yes.reward, amount < 1000 ? 30 : 60);
  }
});

test('零回饋排除時不催促領券，活動未確認也不能寫成資格不符', () => {
  const rich = DATA.cards.find(c => c.id === 'taishin-richart');
  const r = E.bestForCard(rich, { ...query, keyword:'全家', date:'2027-01-03' });
  assert.doesNotMatch(r.noteText, /記得每月領券/);
  const c = card('promo', [base, { ...base, plan:'測試', rate:6, activity }]);
  const key = E.bestForCard(c, query).claimOptions[0].key;
  const no = E.bestForCard(c, { ...query, activityClaims:{ [key]:false } });
  assert.doesNotMatch(no.pendingNotes.join(''), /未符合/);
});

test('組合分析補強建議保留每一類別影響入帳的前提', () => {
  const prerequisite = { id:'test', failText:'須設定自扣' };
  const c = card('tier', [{ ...base, prerequisite, rate:3 }]);
  const r = E.portfolioAnalysis({ cards:[c] }, [], 1000, query.date);
  assert.equal(r.recommendations[0].improves[0].prerequisite.failText, '須設定自扣');
});

test('OK Mart 全名排除不誤判 Booking，網購類別不能覆蓋', () => {
  const c = DATA.cards.find(c => c.id === 'taishin-richart');
  for (const keyword of ['OK Mart','ＯＫＭＡＲＴ','OK超商']) {
    const r = E.bestForCard(c, { ...query, keyword, category:'網購' });
    assert.equal(r.reward, 0);
    assert.equal(r.claimOptions.length, 0);
  }
  assert.equal(E.bestForCard(c, { ...query, keyword:'Booking' }).reward, 23);
});

test('吉鶴 99／100／101 元活動前後都保留日幣基本費率，非日幣不套用', () => {
  const c = DATA.cards.find(c => c.id === 'ubot-jiho');
  const q = { ...query, country:'JP', currency:'JPY', category:'餐飲', payment:'Apple Pay', channel:'store' };
  const key = E.bestForCard(c, q).claimOptions[0].key;
  for (const amount of [99,100,101]) {
    const r = E.bestForCard(c, { ...q, amount, activityClaims:{ [key]:true } });
    assert.equal(r.rate, amount < 100 ? 2.5 : 4);
    assert.equal(E.bestForCard(c, { ...q, amount, category:'日本消費', currency:'USD' }).rate, 1);
  }
});

test('明列排除餐券不影響一般餐飲', () => {
  const q = { ...query, payment:'實體刷卡', category:'餐飲' };
  for (const id of ['taishin-richart', 'cathay-cube']) {
    const c = DATA.cards.find(c => c.id === id);
    assert.equal(E.bestForCard(c, { ...q, keyword:'王品' }).reward, 33);
    assert.equal(E.bestForCard(c, { ...q, keyword:'王品餐券' }).reward, 3);
  }
});

test('Chill 刷的獨立店與明示百貨、外送分開認列', () => {
  const q = { ...query, keyword:'詹記麻辣火鍋', payment:'實體刷卡', category:'餐飲' };
  const c = DATA.cards.find(c => c.id === 'taishin-richart');
  assert.equal(E.bestForCard(c, q).reward, 100);
  for (const x of ['百貨','外送']) {
    assert.notEqual(E.bestForCard(c, { ...q, keyword:q.keyword+' '+x }).rule.plan, 'Chill刷');
    assert.notEqual(E.bestForCard(c, { ...q, category:x }).rule.plan, 'Chill刷');
  }
});

test('明示中油加盟或非直營，不給直營加碼；直營正例保留', () => {
  for (const [id, payment, direct] of [['taishin-richart','實體刷卡',33],['cathay-cube','實體刷卡',20],['esun-ubear','中油Pay',30]]) {
    const c = DATA.cards.find(c => c.id === id);
    // CUBE 只在 2027 上半年這期明寫直營，2026 舊期間待核。
    const q = { ...query, payment, category:'加油', date:'2027-01-02' };
    const yes = E.bestForCard(c, { ...q, keyword:'中油直營站' });
    assert.equal(yes.reward, direct);
    for (const keyword of ['中油加盟站','中油非直營站']) {
      const no = E.bestForCard(c, { ...q, keyword });
      assert.ok(no.reward < direct);
      assert.equal(no.claimOptions.length, 0);
    }
  }
});

test('玉山週三固定贈點仍需領券，不顯示無腦刷或固定百分比', () => {
  const c = DATA.cards.find(c => c.id === 'esun-unicard');
  const q = { ...query, date:'2026-12-23', category:'超市量販', keyword:'全聯', payment:'全支付', amount:2000 };
  const r = E.bestForCard(c, q);
  assert.notEqual(r.rule.plan, '週三玉山日');
  const key = r.claimOptions[0].key;
  const yes = E.bestForCard(c, { ...q, couponClaims:{ [key]:true } });
  assert.equal(yes.reward, 100);
  assert.equal(yes.rate, 0);
  assert.equal(yes.difficulty, '需領券');
});

test('免登錄與無門檻不能成為高難度理由，需登錄仍照實標示', () => {
  assert.equal(E.difficultyOf({ conditions:'免登錄，無門檻' }).label, '無腦刷');
  assert.equal(E.difficultyOf({ conditions:'免登錄，活動需達標' }).label, '需達標');
  assert.equal(E.difficultyOf({ conditions:'基本免登錄，加碼需登錄' }).label, '需登錄');
  assert.equal(E.difficultyOf({ activity:{ label:'已登錄加碼' } }).label, '需登錄');
});
