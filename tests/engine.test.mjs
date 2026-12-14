import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const DATA = require('../js/data.js');
const E = require('../js/engine.js');

test('資料完整：至少 19 張卡且每張有官方連結與到期日', () => {
  assert.ok(DATA.cards.length >= 19);
  for (const c of DATA.cards) {
    assert.match(c.officialUrl, /^https:\/\//, c.id);
    assert.match(c.benefitExpiry, /^\d{4}-\d{2}-\d{2}$/, c.id);
    assert.ok(c.rules.length >= 1, c.id);
  }
});

test('快速關鍵字推測類別', () => {
  assert.equal(E.guessCategory('享鴨', DATA), '餐飲');
  assert.equal(E.guessCategory('蝦皮', DATA), '網購');
  assert.equal(E.guessCategory('Netflix', DATA), '影音訂閱');
});

test('已登錄卡排名與推薦上限 7 筆', () => {
  const res = E.rankCards(DATA, ['taishin-richart', 'cathay-cube'],
    { keyword: '享鴨', amount: 2000, payment: '實體刷卡', country: 'TW', date: '2026-12-13' });
  assert.equal(res.query.category, '餐飲');
  assert.equal(res.owned.length, 2);
  assert.ok(res.owned[0].reward >= res.owned[1].reward);
  assert.ok(res.recommended.length <= 7);
  assert.ok(!res.recommended.some((r) => r.card.id === 'taishin-richart'));
});

test('未登錄時 owned 為空、仍有推薦', () => {
  const res = E.rankCards(DATA, [], { keyword: '蝦皮', amount: 3000, payment: '實體刷卡', country: 'TW', date: '2026-12-13' });
  assert.equal(res.owned.length, 0);
  assert.ok(res.recommended.length > 0 && res.recommended.length <= 7);
});

test('回饋上限封頂', () => {
  const res = E.rankCards(DATA, ['esun-ubear'],
    { keyword: '', category: '網購', amount: 10000, payment: '實體刷卡', country: 'TW', date: '2026-12-13' });
  assert.equal(res.owned[0].reward, 150);
  assert.equal(res.owned[0].capped, true);
});

test('排序切換：回饋率與上限', () => {
  const res = E.rankCards(DATA, [], { keyword: '享鴨', amount: 1000, payment: '王品瘋Pay', country: 'TW', date: '2026-12-13' }, 'rate', 'asc');
  const rates = res.recommended.map((r) => r.rate);
  assert.deepEqual(rates, [...rates].sort((a, b) => a - b));
});

test('日本情境與 PayPay 付款方式', () => {
  const res = E.rankCards(DATA, ['taishin-richart'],
    { keyword: 'PayPay店家', category: '日本消費', amount: 2000, payment: '台新Pay', country: 'JP', date: '2026-12-13' });
  assert.equal(res.owned[0].rate, 3.8);
});

test('偶數日規則只在偶數日適用', () => {
  const odd = E.rankCards(DATA, ['ubot-laidian'],
    { keyword: '', category: '餐飲', amount: 1000, payment: 'LINE Pay', country: 'TW', date: '2026-12-13' });
  const even = E.rankCards(DATA, ['ubot-laidian'],
    { keyword: '', category: '餐飲', amount: 1000, payment: 'LINE Pay', country: 'TW', date: '2026-12-14' });
  assert.ok(even.owned[0].rate > odd.owned[0].rate);
});

test('到期中心：90 天內', () => {
  const list = E.expiringCards(DATA, ['esun-unicard', 'taishin-richart'], '2026-12-13', 90);
  assert.deepEqual(list.map((x) => x.card.id), ['esun-unicard']);
  assert.equal(list[0].days, 18);
});

test('機場查詢只回傳已登錄卡', () => {
  const lounge = E.searchLounge(DATA, ['hsbc-traveler'], { country: 'JP', keyword: '' });
  assert.equal(lounge.length, 1);
  const none = E.searchLounge(DATA, ['taishin-richart'], { country: 'JP', keyword: '' });
  assert.equal(none.length, 0);
  const transfer = E.searchTransfer(DATA, ['hsbc-traveler'], { airport: '桃園國際機場 (TPE)', city: '台北市' });
  assert.equal(transfer.length, 1);
  const noCity = E.searchTransfer(DATA, ['hsbc-traveler'], { airport: '', city: '台南市' });
  assert.equal(noCity.length, 0);
});

// ---- 以下為新功能測試（inline fixture，不依賴真實 data.js） ----

function fixtureCard(id, rules, extra) {
  return Object.assign({
    id, bank: '測試銀行', name: id, benefitExpiry: '2099-12-31',
    officialUrl: 'https://example.com/', rules
  }, extra || {});
}
function fixtureData(cards, extra) {
  return Object.assign({
    lastUpdated: '2026-01-01', payments: ['LINE Pay', '實體刷卡'],
    categories: [], keywordMap: [], cards
  }, extra || {});
}
const rule = (r) => Object.assign({ plan: '基本', rate: 1, cap: null, categories: ['*'], countries: ['*'], conditions: '' }, r);

test('difficultyOf：推導、優先序與明確欄位覆寫', () => {
  assert.deepEqual(E.difficultyOf({}), { label: '無腦刷', level: 0 });
  assert.deepEqual(E.difficultyOf(null), { label: '無腦刷', level: 0 });
  assert.deepEqual(E.difficultyOf({ plan: '需切換方案' }), { label: '需切換', level: 1 });
  assert.deepEqual(E.difficultyOf({ conditions: '需登錄，限量名額搶完為止' }), { label: '需登錄', level: 3 });
  assert.deepEqual(E.difficultyOf({ conditions: '刷滿門檻達標' }), { label: '需達標', level: 4 });
  assert.deepEqual(E.difficultyOf({ conditions: '資產達標或完成任務' }), { label: '需達標', level: 4 });
  assert.deepEqual(E.difficultyOf({ conditions: '新戶限定' }), { label: '限新戶', level: 5 });
  assert.deepEqual(E.difficultyOf({ conditions: '每月領取優惠券加碼' }), { label: '需領券', level: 2 });
  assert.deepEqual(E.difficultyOf({ coupon: { boost: 1.5 } }), { label: '需領券', level: 2 });
  // 最難者勝：限新戶 > 需達標 > 需登錄 > 需領券 > 需切換
  assert.equal(E.difficultyOf({ plan: '切換方案', conditions: '新戶需登錄並刷滿' }).label, '限新戶');
  assert.equal(E.difficultyOf({ plan: '切換方案', conditions: '需登錄且刷滿' }).label, '需達標');
  assert.equal(E.difficultyOf({ plan: '切換方案', conditions: '需登錄' }).label, '需登錄');
  // 明確欄位覆寫推導；不合法欄位則回退推導
  assert.deepEqual(E.difficultyOf({ difficulty: '無腦刷', conditions: '新戶需登錄刷滿' }), { label: '無腦刷', level: 0 });
  assert.deepEqual(E.difficultyOf({ difficulty: '需登錄', conditions: '' }), { label: '需登錄', level: 3 });
  assert.deepEqual(E.difficultyOf({ difficulty: 'bogus', conditions: '需登錄' }), { label: '需登錄', level: 3 });
});

test('rankCards 新欄位與 expired 降級排序（owned 與 recommended）', () => {
  const data = fixtureData([
    fixtureCard('expired-high', [rule({ rate: 10 })], { benefitExpiry: '2020-01-01', verifiedAt: '2025-06-01' }),
    fixtureCard('fresh-low', [rule({ rate: 1 })]),
    fixtureCard('expired-rec', [rule({ rate: 9 })], { benefitExpiry: '2020-01-01' }),
    fixtureCard('fresh-rec', [rule({ rate: 2 })])
  ]);
  const res = E.rankCards(data, ['expired-high', 'fresh-low'],
    { keyword: '', category: '一般消費', amount: 1000, country: 'TW', date: '2026-12-14' }, 'rate', 'desc');
  // 已過期即使回饋率最高也排在未過期之後
  assert.deepEqual(res.owned.map((r) => r.card.id), ['fresh-low', 'expired-high']);
  assert.deepEqual(res.recommended.map((r) => r.card.id), ['fresh-rec', 'expired-rec']);
  const exp = res.owned[1];
  assert.equal(exp.expired, true);
  assert.equal(res.owned[0].expired, false);
  assert.equal(exp.difficulty, '無腦刷');
  assert.equal(exp.difficultyLevel, 0);
  assert.equal(exp.verifiedAt, '2025-06-01'); // card.verifiedAt 優先
  assert.equal(res.owned[0].verifiedAt, '2026-01-01'); // 後備 data.lastUpdated
  assert.equal(exp.fxFee, 0);
  assert.equal(exp.fxFeeRate, 0);
  assert.equal(exp.netReward, exp.reward);
  // 查詢日期在到期日之前（或當天）不算過期
  const before = E.rankCards(data, ['expired-high'],
    { keyword: '', category: '一般消費', amount: 1000, country: 'TW', date: '2020-01-01' });
  assert.equal(before.owned[0].expired, false);
  // data.verifiedAt 優先於 data.lastUpdated
  const data2 = fixtureData([fixtureCard('a', [rule({})])], { verifiedAt: '2026-02-02' });
  const r2 = E.rankCards(data2, ['a'], { category: '一般消費', amount: 100, country: 'TW', date: '2026-12-14' });
  assert.equal(r2.owned[0].verifiedAt, '2026-02-02');
});

test('easy 排序：難度優先，其次 netReward；缺欄位項目不爆', () => {
  const data = fixtureData([
    fixtureCard('hard-rich', [rule({ rate: 10, conditions: '新戶限定' })]),
    fixtureCard('easy-poor', [rule({ rate: 1 })]),
    fixtureCard('easy-rich', [rule({ rate: 3 })]),
    fixtureCard('switch-mid', [rule({ rate: 5, plan: '切換方案' })])
  ]);
  const res = E.rankCards(data, ['hard-rich', 'easy-poor', 'easy-rich', 'switch-mid'],
    { category: '一般消費', amount: 1000, country: 'TW', date: '2026-12-14' }, 'easy', 'desc');
  assert.deepEqual(res.owned.map((r) => r.card.id), ['easy-rich', 'easy-poor', 'switch-mid', 'hard-rich']);
  assert.deepEqual(res.owned.map((r) => r.difficulty), ['無腦刷', '無腦刷', '需切換', '限新戶']);
  // sortResults 對缺少新欄位的舊式項目給預設值
  const legacy = E.sortResults([{ reward: 10, rate: 1 }, { reward: 50, rate: 5 }], 'easy', 'desc');
  assert.deepEqual(legacy.map((x) => x.reward), [50, 10]);
  const legacyReward = E.sortResults([{ reward: 10, rate: 1 }, { reward: 50, rate: 5 }], 'reward', 'desc');
  assert.deepEqual(legacyReward.map((x) => x.reward), [50, 10]);
});

test('海外手續費與 netReward：預設 1.5%、覆寫與免手續費', () => {
  const overseas = (r) => rule(Object.assign({ rate: 3, categories: ['海外消費'], countries: ['OVERSEAS'] }, r));
  const data = fixtureData([
    fixtureCard('fx-default', [overseas({})]),
    fixtureCard('fx-waived-text', [overseas({ conditions: '免1.5%國外交易服務費' })]),
    fixtureCard('fx-waived-flag', [overseas({ fxFeeWaived: true })]),
    fixtureCard('fx-card-rate', [overseas({})], { fxFee: 1 }),
    fixtureCard('fx-rule-rate', [overseas({ fxFee: 0.5 })], { fxFee: 1 })
  ]);
  const res = E.rankCards(data, ['fx-default', 'fx-waived-text', 'fx-waived-flag', 'fx-card-rate', 'fx-rule-rate'],
    { category: '海外消費', amount: 10000, country: 'US', date: '2026-12-14' }, 'reward', 'desc');
  const byId = Object.fromEntries(res.owned.map((r) => [r.card.id, r]));
  assert.equal(byId['fx-default'].reward, 300);
  assert.equal(byId['fx-default'].fxFeeRate, 1.5);
  assert.equal(byId['fx-default'].fxFee, 150);
  assert.equal(byId['fx-default'].netReward, 150);
  assert.equal(byId['fx-waived-text'].fxFee, 0);
  assert.equal(byId['fx-waived-text'].netReward, 300);
  assert.equal(byId['fx-waived-flag'].fxFeeRate, 0);
  assert.equal(byId['fx-card-rate'].fxFee, 100);
  assert.equal(byId['fx-rule-rate'].fxFee, 50); // rule.fxFee 優先於 card.fxFee
  // reward 排序以 netReward 為準：免手續費者排在預設手續費者之前
  const ids = res.owned.map((r) => r.card.id);
  assert.ok(ids.indexOf('fx-waived-text') < ids.indexOf('fx-default'));
  // 國內消費無手續費
  const domestic = E.bestForCard(fixtureCard('d', [rule({ rate: 3 })]),
    { category: '一般消費', amount: 10000, country: 'TW', date: '2026-12-14' });
  assert.equal(domestic.fxFee, 0);
  assert.equal(domestic.netReward, domestic.reward);
  // bestForCard 舊呼叫（無 data）仍可用
  assert.equal(domestic.verifiedAt, null);
});

test('portfolioAnalysis：覆蓋、缺口、付款方式與推薦', () => {
  const data = fixtureData([
    // 已登錄：餐飲 LINE Pay 2.5%、其餘一般 1%
    fixtureCard('owned', [
      rule({ rate: 2.5, categories: ['餐飲'], payments: ['LINE Pay'] }),
      rule({ rate: 1, categories: ['*'] })
    ]),
    // 已登錄但已過期：不應計入覆蓋
    fixtureCard('owned-expired', [rule({ rate: 9, categories: ['*'] })], { benefitExpiry: '2020-01-01' }),
    // 未登錄候選：網購 5%（補缺口）、餐飲 3%（小幅改善）
    fixtureCard('cand-shop', [
      rule({ rate: 5, categories: ['網購'] }),
      rule({ rate: 3, categories: ['餐飲'] })
    ]),
    // 未登錄候選：超商 4%
    fixtureCard('cand-store', [rule({ rate: 4, categories: ['超商'] })]),
    // 未登錄但已過期：不應被推薦
    fixtureCard('cand-expired', [rule({ rate: 9, categories: ['*'] })], { benefitExpiry: '2020-01-01' })
  ]);
  const res = E.portfolioAnalysis(data, ['owned', 'owned-expired'], 1000);
  assert.equal(res.amount, 1000);
  assert.equal(res.coverage.length, 15);
  const cov = Object.fromEntries(res.coverage.map((c) => [c.category, c]));
  assert.equal(cov['餐飲'].best.rate, 2.5);
  assert.equal(cov['餐飲'].best.payment, 'LINE Pay'); // 試遍付款方式後記錄所用者
  assert.equal(cov['餐飲'].gap, false);
  assert.equal(cov['網購'].best.rate, 1); // 過期卡的 9% 未計入
  assert.equal(cov['網購'].gap, true); // rate < 2
  assert.ok(cov['海外消費'].best); // 海外以 US 情境計算，'*' 規則適用
  assert.ok(cov['日本消費'].best);
  // 推薦：cand-shop 補網購缺口（權重 x2）分數最高；過期卡不入列；最多 3 張
  assert.ok(res.recommendations.length >= 1 && res.recommendations.length <= 3);
  assert.equal(res.recommendations[0].card.id, 'cand-shop');
  assert.ok(res.recommendations[0].score > 0);
  assert.ok(!res.recommendations.some((r) => r.card.id === 'cand-expired'));
  const shopImprove = res.recommendations[0].improves.find((i) => i.category === '網購');
  assert.deepEqual(shopImprove, { category: '網購', fromRate: 1, toRate: 5 });
  const diningImprove = res.recommendations[0].improves.find((i) => i.category === '餐飲');
  assert.deepEqual(diningImprove, { category: '餐飲', fromRate: 2.5, toRate: 3 });
  // 無已登錄卡：全部缺口、best 為 null
  const empty = E.portfolioAnalysis(data, []);
  assert.equal(empty.amount, 1000); // 預設金額
  assert.ok(empty.coverage.every((c) => c.best === null && c.gap === true));
  assert.ok(empty.recommendations.length > 0);
});

test('encodeOwned / decodeOwned：往返、無效 id 與格式錯誤', () => {
  const ids = ['taishin-richart', 'cathay-cube', 'esun-ubear'];
  const code = E.encodeOwned(ids);
  assert.match(code, /^CC1\.[A-Za-z0-9_-]+$/);
  assert.deepEqual(E.decodeOwned(code, ids), { ids, invalid: [] });
  // 未知 id 分到 invalid、去重、保留順序
  const mixed = E.encodeOwned(['a-card', 'unknown-1', 'b-card', 'a-card', 'unknown-1']);
  assert.deepEqual(E.decodeOwned(mixed, ['a-card', 'b-card']),
    { ids: ['a-card', 'b-card'], invalid: ['unknown-1'] });
  // 空清單往返
  assert.deepEqual(E.decodeOwned(E.encodeOwned([]), []), { ids: [], invalid: [] });
  // 無前綴與前後空白皆可解
  assert.deepEqual(E.decodeOwned('  ' + code.slice(4) + '\n', ids), { ids, invalid: [] });
  assert.deepEqual(E.decodeOwned(' ' + code + ' ', ids), { ids, invalid: [] });
  // validIds 省略時全部有效
  assert.deepEqual(E.decodeOwned(code), { ids, invalid: [] });
  // 格式錯誤回傳 null
  assert.equal(E.decodeOwned('CC1.!!!', ids), null);
  assert.equal(E.decodeOwned('CC1.', ids), null);
  assert.equal(E.decodeOwned('', ids), null);
  assert.equal(E.decodeOwned(null, ids), null);
  assert.equal(E.decodeOwned(123, ids), null);
  // 合法 base64url 但內容不是字串陣列
  const notArray = 'CC1.' + Buffer.from('{"a":1}', 'utf8').toString('base64url');
  assert.equal(E.decodeOwned(notArray, ids), null);
  const notStrings = 'CC1.' + Buffer.from('[1,2]', 'utf8').toString('base64url');
  assert.equal(E.decodeOwned(notStrings, ids), null);
});

test('merchantOnly：商家限定規則僅類別相同不適用，命中關鍵字才適用', () => {
  const dining = E.rankCards(DATA, [], { keyword: '', category: '餐飲', amount: 1000, country: 'TW', date: '2026-12-14' });
  assert.ok(!dining.recommended.some((x) => x.card.id === 'dbs-funlife' && x.rate === 40));
  const cinema = E.rankCards(DATA, [], { keyword: '威秀', category: '餐飲', amount: 1000, country: 'TW', date: '2026-12-14' });
  assert.equal(cinema.recommended[0].card.id, 'dbs-funlife');
  assert.equal(cinema.recommended[0].rate, 40);
  const overseas = E.rankCards(DATA, [], { keyword: '', category: '海外消費', amount: 1000, country: 'OTHER', date: '2026-12-14' });
  assert.ok(!overseas.recommended.some((x) => x.card.id === 'scsb-minions' && x.rate === 10));
});

test('付款方式盤點：分組完整且含 icash Pay 等常用支付', () => {
  for (const p of ['icash Pay','iPASS MONEY','台灣Pay','Pi拍錢包','全盈+PAY','橘子支付','歐付寶','Samsung Pay','Garmin Pay','PX Pay','FamiPay','OPEN錢包','HiPay','中油Pay','Alipay支付寶','WeChat Pay微信支付']) {
    assert.ok(DATA.payments.includes(p), p);
  }
  const grouped = DATA.paymentGroups.flatMap((g) => g.payments);
  assert.deepEqual([...grouped].sort(), [...DATA.payments].sort());
  assert.equal(new Set(DATA.payments).size, DATA.payments.length);
});

test('關鍵字辨識付款方式：icash Pay 全家、PX Pay Plus 與 PX Pay 區分', () => {
  assert.equal(E.guessPayment('icash Pay 全家', DATA), 'icash Pay');
  assert.equal(E.guessCategory('icash Pay 全家', DATA), '超商');
  assert.equal(E.guessPayment('PX Pay Plus 全聯', DATA), '全支付');
  assert.equal(E.guessPayment('PX Pay 全聯', DATA), 'PX Pay');
  assert.equal(E.guessPayment('中油Pay加油', DATA), '中油Pay');
  const res = E.rankCards(DATA, [], { keyword: 'icash Pay 7-ELEVEN', amount: 200, country: 'TW', date: '2026-12-14' });
  assert.equal(res.query.payment, 'icash Pay');
  assert.equal(res.query.category, '超商');
});

test('icash Pay / OPEN錢包 / iPASS MONEY 綁卡規則命中', () => {
  const icash = E.rankCards(DATA, ['hsbc-liveplus'], { keyword: '7-ELEVEN', category: '超商', payment: 'icash Pay', amount: 200, country: 'TW', date: '2026-12-14' });
  assert.equal(icash.owned[0].rate, 10);
  assert.equal(icash.owned[0].reward, 20);
  const open = E.rankCards(DATA, ['ubot-laidian'], { keyword: '7-11', category: '超商', payment: 'OPEN錢包', amount: 200, country: 'TW', date: '2026-12-14' });
  assert.equal(open.owned[0].rate, 10);
  const ipass = E.rankCards(DATA, ['ubot-jiho'], { keyword: '', category: '餐飲', payment: 'iPASS MONEY', amount: 500, country: 'TW', date: '2026-12-14' });
  assert.equal(ipass.owned[0].rate, 10);
  assert.equal(ipass.owned[0].reward, 50); // 每月上限 50 點封頂
});

test('通用行動支付標記與指定支付名單', () => {
  assert.equal(E.isMobilePayment('icash Pay'), true);
  assert.equal(E.isMobilePayment('實體刷卡'), false);
  assert.equal(E.paymentMatches({ payments: ['行動支付'] }, '橘子支付'), true);
  assert.equal(E.paymentMatches({ payments: ['行動支付'] }, '實體刷卡'), false);
  // 凱基魔Buy 名單含橘子支付/歐付寶/icash Pay，不含 Samsung Pay
  const gama = E.rankCards(DATA, ['kgi-more-buy'], { keyword: '', category: '餐飲', payment: '橘子支付', amount: 5000, country: 'TW', date: '2026-12-14' });
  assert.equal(gama.owned[0].rate, 4);
  const samsung = E.rankCards(DATA, ['kgi-more-buy'], { keyword: '', category: '餐飲', payment: 'Samsung Pay', amount: 5000, country: 'TW', date: '2026-12-14' });
  assert.equal(samsung.owned[0].rate, 0.7);
  // SPORT 指定支付含 Garmin Pay
  const garmin = E.rankCards(DATA, ['sinopac-sport'], { keyword: '', category: '餐飲', payment: 'Garmin Pay', amount: 1000, country: 'TW', date: '2026-12-14' });
  assert.equal(garmin.owned[0].rate, 5);
  // 華南 i 網購：全支付排除、歐付寶認列
  const px = E.rankCards(DATA, ['hncb-i-shopping'], { keyword: '', category: '行動支付', payment: '全支付', amount: 1000, country: 'TW', date: '2026-12-14' });
  assert.ok(px.owned[0].rate < 2);
  const opay = E.rankCards(DATA, ['hncb-i-shopping'], { keyword: '', category: '餐飲', payment: '歐付寶', amount: 1000, country: 'TW', date: '2026-12-14' });
  assert.equal(opay.owned[0].rate, 2);
});


test('領券加碼 coupon：疊加計算、雙上限、效期與範圍、難度與排序', () => {
  const couponRule = rule({ plan: 'Pay著刷', rate: 2.3, categories: ['*'], payments: ['LINE Pay'],
    conditions: '切換方案，每月領券加碼',
    coupon: { name: 'LINE Pay加碼券', boost: 1.5, cap: 500, validFrom: '2026-10-01', validUntil: '2026-12-31', claim: 'App領券' } });
  const data = fixtureData([
    fixtureCard('coupon-card', [couponRule]),
    fixtureCard('plain-card', [rule({ rate: 3, categories: ['*'] })])
  ]);
  const q = { keyword: '', category: '一般消費', payment: 'LINE Pay', amount: 10000, country: 'TW', date: '2026-12-14' };
  const res = E.rankCards(data, ['coupon-card', 'plain-card'], q, 'reward', 'desc');
  const cp = res.owned.find((r) => r.card.id === 'coupon-card');
  assert.equal(cp.baseRate, 2.3);
  assert.equal(cp.rate, 3.8); // 領券後合計
  assert.equal(cp.baseReward, 230);
  assert.equal(cp.couponReward, 150);
  assert.equal(cp.reward, 380);
  assert.equal(cp.difficulty, '需領券');
  assert.equal(res.owned[0].card.id, 'coupon-card'); // 最高回饋排序以領券後計
  // 加碼上限：刷 10 萬，加碼封頂 500
  const big = E.rankCards(data, ['coupon-card'], { ...q, amount: 100000 }, 'reward', 'desc');
  assert.equal(big.owned[0].couponReward, 500);
  assert.equal(big.owned[0].reward, 2300 + 500);
  // 效期外不加碼
  const after = E.rankCards(data, ['coupon-card'], { ...q, date: '2027-01-15' }, 'reward', 'desc');
  assert.equal(after.owned[0].coupon, null);
  assert.equal(after.owned[0].rate, 2.3);
  assert.equal(after.owned[0].reward, 230);
  // 最省事排序：無腦刷在需領券之前，即使領券後回饋較高
  const easy = E.rankCards(data, ['coupon-card', 'plain-card'], q, 'easy', 'desc');
  assert.deepEqual(easy.owned.map((r) => r.card.id), ['plain-card', 'coupon-card']);
  // coupon 範圍限定類別
  const scoped = rule({ rate: 4.5, categories: ['餐飲', '網購'],
    coupon: { boost: 3, cap: 300, categories: ['餐飲'], validUntil: '2026-12-31' } });
  assert.equal(E.estimate(scoped, 10000, { category: '餐飲', date: '2026-12-14' }).couponReward, 300);
  assert.equal(E.estimate(scoped, 10000, { category: '網購', date: '2026-12-14' }).couponReward, 0);
  // rule validUntil / weekdays
  const wed = rule({ rate: 10, weekdays: [3], validUntil: '2026-12-31' });
  assert.equal(E.ruleMatches(wed, { category: '一般消費', country: 'TW', date: '2026-12-16' }), true); // 週三
  assert.equal(E.ruleMatches(wed, { category: '一般消費', country: 'TW', date: '2026-12-17' }), false);
  assert.equal(E.ruleMatches(wed, { category: '一般消費', country: 'TW', date: '2027-01-06' }), false); // 過效期
});

test('上限分列：每月/每年/加碼分開標，未知顯示未確認、不預設無上限', () => {
  // 未知上限（cap:null 且未查證無上限）
  assert.deepEqual(E.capInfo({ cap: null }, {}),
    [{ key: 'period', label: '每月上限', state: 'unknown', text: '未確認' }]);
  // 已查證無上限才顯示無上限
  assert.equal(E.capInfo({ cap: null, capUnlimited: true }, {})[0].text, '無上限');
  // 每月加碼上限與期間標籤
  assert.equal(E.capInfo({ cap: 5000, capIsAddon: true }, {})[0].label, '每月加碼上限');
  assert.equal(E.capInfo({ cap: 200, capPeriod: '每季', capIsAddon: true }, {})[0].label, '每季加碼上限');
  // 每年上限獨立一列，且本次金額達上限時註明
  const yearly = E.capInfo({ cap: null, capYearly: 20000, capYearlyUnit: '蝦幣', capYearlyNote: '國泰全站加碼' },
    { rawReward: 40 });
  assert.equal(yearly[0].text, '未確認');
  assert.equal(yearly[1].label, '每年上限');
  assert.match(yearly[1].text, /20,000 蝦幣/);
  assert.doesNotMatch(yearly[1].text, /已達/);
  const bind = E.capInfo({ cap: null, capYearly: 20000, capYearlyUnit: '蝦幣' }, { rawReward: 25000 });
  assert.match(bind[1].text, /已達每年上限/);
  // 領券加碼上限獨立一列
  const withCoupon = E.capInfo({ cap: 5000 }, { coupon: { cap: 300 } });
  assert.equal(withCoupon[1].label, '領券加碼上限');
  assert.equal(withCoupon[1].text, 'NT$300');
  // 資料稽核：cap:null 的規則不得在 conditions 宣稱無上限卻缺 capUnlimited 旗標（樂家+寵物加碼除外需人工確認）
  for (const c of DATA.cards) for (const r of c.rules) {
    if (r.cap == null && /無上限/.test(r.conditions || '') && !/上限\s*[\d,]/.test(r.conditions || '')) {
      assert.equal(r.capUnlimited, true, `${c.id}/${r.plan} 應標 capUnlimited`);
    }
  }
});

test('重現查詢：蝦皮聯名卡每年上限、UniCard 餐飲券移至其他優惠', () => {
  const res = E.rankCards(DATA, [], { keyword: '蝦皮', category: '網購', payment: '實體刷卡',
    amount: 1000, country: 'TW', date: '2026-12-14' }, 'reward', 'desc');
  const shopee = res.recommended.find((r) => r.card.id === 'cathay-shopee');
  assert.ok(shopee, '蝦皮聯名卡應在推薦中');
  assert.ok(!shopee.capRows.some((row) => row.text.includes('無上限')), '不得顯示無上限');
  assert.equal(shopee.capRows.find((row) => row.key === 'period').text, '未確認');
  assert.match(shopee.capRows.find((row) => row.key === 'yearly').text, /每年|20,000 蝦幣/);
  assert.equal(shopee.capRows.find((row) => row.key === 'yearly').label, '每年上限');

  const uni = res.recommended.find((r) => r.card.id === 'esun-unicard');
  assert.ok(uni, 'UniCard 應在推薦中');
  assert.equal(uni.coupon, null);
  assert.notEqual(uni.difficulty, '需領券');
  assert.doesNotMatch(uni.conditionsText, /領券/);
  assert.doesNotMatch(uni.noteText, /領券/);
  assert.ok(uni.otherOffers.some((o) => o.name === '國內餐飲領券加碼'), '餐飲券應在其他優惠');
});

test('適用券不變：UniCard 餐飲領券、Richart LINE Pay 領券仍加碼', () => {
  const dining = E.rankCards(DATA, ['esun-unicard'], { keyword: '餐廳', category: '餐飲',
    payment: '實體刷卡', amount: 10000, country: 'TW', date: '2026-12-14' }, 'reward', 'desc');
  assert.ok(dining.owned[0].coupon, '餐飲查詢應適用餐飲券');
  assert.match(dining.owned[0].conditionsText, /領券/);
  assert.ok(!dining.owned[0].otherOffers.some((o) => o.name === '國內餐飲領券加碼'));
  assert.ok(dining.owned[0].capRows.some((row) => row.label === '領券加碼上限' && row.text === 'NT$300'));

  const richart = E.rankCards(DATA, ['taishin-richart'], { keyword: '', category: '一般消費',
    payment: 'LINE Pay', amount: 10000, country: 'TW', date: '2026-12-14' }, 'reward', 'desc');
  assert.equal(richart.owned[0].rate, 3.8);
  assert.equal(richart.owned[0].difficulty, '需領券');
});

test('快速查詢國家不外漏：日本藥妝 → 蝦皮 → 日本藥妝 = JP → TW → JP', () => {
  const today = '2026-12-14';
  const jpChip = { country: 'JP', currency: 'JPY', category: '藥妝', payment: '實體刷卡' };
  const q1 = E.quickQuery({ keyword: '日本藥妝', amount: 1000, explicit: jpChip }, DATA, today);
  assert.equal(q1.country, 'JP'); assert.equal(q1.currency, 'JPY'); assert.equal(q1.category, '藥妝');
  // 回首頁手動輸入蝦皮：不繼承 q1 的國家/幣別/類別/付款方式
  const q2 = E.quickQuery({ keyword: '蝦皮', amount: 1000 }, DATA, today);
  assert.equal(q2.country, 'TW'); assert.equal(q2.currency, 'TWD');
  assert.equal(q2.category, '一般消費'); assert.equal(q2.payment, '實體刷卡');
  const res2 = E.rankCards(DATA, [], q2, 'reward', 'desc');
  assert.equal(res2.query.country, 'TW');
  assert.equal(res2.query.category, '網購');
  const q3 = E.quickQuery({ keyword: '日本藥妝', amount: 1000, explicit: jpChip }, DATA, today);
  assert.equal(q3.country, 'JP'); assert.equal(q3.currency, 'JPY');
  // 手動輸入含「日本」關鍵字仍視為明確海外情境；一般台灣關鍵字不切換
  assert.equal(E.quickQuery({ keyword: '日本藥妝', amount: 1000 }, DATA, today).country, 'JP');
  assert.equal(E.quickQuery({ keyword: '全聯', amount: 500 }, DATA, today).country, 'TW');
  // 支付關鍵字辨識不受國家重置影響
  assert.equal(E.quickQuery({ keyword: 'icash Pay 全家', amount: 200 }, DATA, today).payment, 'icash Pay');
});
