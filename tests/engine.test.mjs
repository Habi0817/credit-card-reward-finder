import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { designatedSample } from './designated-sample.mjs';
const require = createRequire(import.meta.url);
const DATA = require('../js/data.js');
const E = require('../js/engine.js');

// 從該卡當次查詢的選項取得識別碼。券或活動必須能單獨確認，不替其他資格作答。
function withClaim(id, kind, query, data = DATA) {
  const card = data.cards.find(c => c.id === id);
  const choices = E.bestForCard(card, query, data).claimOptions.filter(o => o.kind === kind);
  assert.equal(choices.length, 1, id + ' 應有唯一的 ' + kind + ' 選項');
  assert.equal(choices[0].checked, null);
  const field = kind === 'coupon' ? 'couponClaims' : 'activityClaims';
  return { ...query, [field]: { [choices[0].key]: true } };
}

// 金額與跨期測例共用。只有活動中的樣本確認該期名額，12 月另明示加碼入帳日。
function foodpandaPurchase(amount, date, keyword = 'foodpanda') {
  const q = { keyword, category: '外送', payment: '實體刷卡', amount, country: 'TW', currency: 'TWD', date };
  if (date === '2026-12-15' || date === '2026-12-16') {
    return withClaim('ctbc-foodpanda', 'activity', { ...q, postingDate: '2026-12-22' });
  }
  if (date === '2027-01-01') return withClaim('ctbc-foodpanda', 'activity', q);
  return q;
}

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

test('回饋上限封頂（上限只套加碼，基本不封頂）', () => {
  // U Bear 網路消費：基本1%＋加碼2%（加碼每期上限150）；NT$10,000 → 100＋150=250，不得總封頂150
  const res = E.rankCards(DATA, ['esun-ubear'],
    { keyword: '', category: '網購', amount: 10000, payment: '實體刷卡', country: 'TW', date: '2026-12-13' });
  assert.equal(res.owned[0].reward, 250);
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
  const sample = designatedSample('ubot-laidian', '偶數日指定通路', '樣本餐館');
  const q = withClaim('ubot-laidian', 'activity',
    { keyword: '樣本餐館', category: '餐飲', amount: 1000, payment: 'LINE Pay', country: 'TW', date: '2026-12-14' }, sample);
  const odd = E.rankCards(sample, ['ubot-laidian'], { ...q, date: '2026-12-13' });
  const even = E.rankCards(sample, ['ubot-laidian'], q);
  assert.ok(even.owned[0].rate > odd.owned[0].rate);
});

test('到期中心：90 天內', () => {
  // UniCard 百大延長至2027/6/30、Richart 主權益2027年底，90天內皆無主權益到期
  const list = E.expiringCards(DATA, ['esun-unicard', 'taishin-richart'], '2026-12-13', 90);
  assert.deepEqual(list.map((x) => x.card.id), []);
});

test('機場查詢只回傳已登錄卡', () => {
  const lounge = E.searchLounge(DATA, ['hsbc-traveler'], { country: 'JP', keyword: '' });
  assert.equal(lounge.length, 1);
  const none = E.searchLounge(DATA, ['taishin-richart'], { country: 'JP', keyword: '' });
  assert.equal(none.length, 0);
  const transfer = E.searchTransfer(DATA, ['hsbc-traveler'], { airport: '桃園國際機場 (TPE)', city: '台北市' });
  assert.equal(transfer.length, 1);
  const tainan = E.searchTransfer(DATA, ['hsbc-traveler'], { airport: '', city: '台南市' });
  assert.equal(tainan.length, 1); // 高雄機場涵蓋台南市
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
  assert.deepEqual(E.difficultyOf({ conditions: '需登錄，限量名額搶完為止' }), { label: '需登錄', level: 4 });
  assert.deepEqual(E.difficultyOf({ conditions: '刷滿門檻達標' }), { label: '需達標', level: 5 });
  assert.deepEqual(E.difficultyOf({ conditions: '資產達標或完成任務' }), { label: '需達標', level: 5 });
  assert.deepEqual(E.difficultyOf({ conditions: '新戶限定' }), { label: '限新戶', level: 6 });
  assert.deepEqual(E.difficultyOf({ conditions: '每月領取優惠券加碼' }), { label: '需領券', level: 3 });
  assert.deepEqual(E.difficultyOf({ coupon: { boost: 1.5 } }), { label: '需領券', level: 3 });
  // 最難者勝：限新戶 > 需達標 > 需登錄 > 需領券 > 需綁定 > 需切換
  assert.equal(E.difficultyOf({ plan: '切換方案', conditions: '新戶需登錄並刷滿' }).label, '限新戶');
  assert.equal(E.difficultyOf({ plan: '切換方案', conditions: '需登錄且刷滿' }).label, '需達標');
  assert.equal(E.difficultyOf({ plan: '切換方案', conditions: '需登錄' }).label, '需登錄');
  // 明確欄位覆寫推導；不合法欄位則回退推導
  assert.deepEqual(E.difficultyOf({ difficulty: '無腦刷', conditions: '新戶需登錄刷滿' }), { label: '無腦刷', level: 0 });
  assert.deepEqual(E.difficultyOf({ difficulty: '需登錄', conditions: '' }), { label: '需登錄', level: 4 });
  assert.deepEqual(E.difficultyOf({ difficulty: 'bogus', conditions: '需登錄' }), { label: '需登錄', level: 4 });
  // 資格前提至少需綁定：即使明寫需切換/無腦刷也不得掩蓋未滿足歸零/降級的後果
  const prereq = { id: 'x-binding', kind: 'zero', label: '須綁定', failText: '須綁定，否則 0 點', state: 'unknown' };
  assert.deepEqual(E.difficultyOf({ prerequisite: prereq }), { label: '需綁定', level: 2 });
  assert.deepEqual(E.difficultyOf({ difficulty: '需切換', prerequisite: prereq }), { label: '需綁定', level: 2 });
  assert.deepEqual(E.difficultyOf({ difficulty: '無腦刷', prerequisite: prereq }), { label: '需綁定', level: 2 });
  // 更難的條件仍勝出
  assert.equal(E.difficultyOf({ difficulty: '需達標', prerequisite: prereq }).label, '需達標');
});

test('rankCards 新欄位與 過期卡保留於持卡末位並標待確認，申辦榜排除', () => {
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
  assert.deepEqual(res.recommended.map((r) => r.card.id), ['fresh-rec']);
  const exp = res.owned[1];
  assert.equal(exp.expired, true);
  assert.match(exp.expiredNote, /待確認/);
  assert.equal(exp.bestEligible, false);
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
  const cinema = E.rankCards(DATA, [], withClaim('dbs-funlife', 'activity', {
    keyword: '威秀 一般廳', category: '餐飲', amount: 1000, country: 'TW', date: '2026-12-14', channel: 'store'
  }));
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
  const icash = E.rankCards(DATA, ['hsbc-liveplus'], withClaim('hsbc-liveplus', 'activity',
    { keyword: '7-ELEVEN', category: '超商', payment: 'icash Pay', amount: 200, country: 'TW', date: '2026-12-14' }));
  assert.equal(icash.owned[0].rate, 10);
  assert.equal(icash.owned[0].reward, 20);
  const open = E.rankCards(DATA, ['ubot-laidian'], withClaim('ubot-laidian', 'activity',
    { keyword: '7-11', category: '超商', payment: 'OPEN錢包', amount: 200, country: 'TW', date: '2026-12-14' }));
  assert.equal(open.owned[0].rate, 10);
  const ipass = E.rankCards(DATA, ['ubot-jiho'], withClaim('ubot-jiho', 'activity',
    { keyword: '', category: '餐飲', payment: 'iPASS MONEY', amount: 500, country: 'TW', date: '2026-12-14' }));
  assert.equal(ipass.owned[0].rate, 10);
  assert.equal(ipass.owned[0].reward, 50); // 每月上限 50 點封頂
});

test('通用行動支付標記與指定支付名單', () => {
  assert.equal(E.isMobilePayment('icash Pay'), true);
  assert.equal(E.isMobilePayment('實體刷卡'), false);
  assert.equal(E.paymentMatches({ payments: ['行動支付'] }, '橘子支付'), true);
  assert.equal(E.paymentMatches({ payments: ['行動支付'] }, '實體刷卡'), false);
  // 凱基魔Buy 名單含橘子支付/歐付寶/icash Pay，不含 Samsung Pay
  const registered = withClaim('kgi-more-buy', 'activity',
    { keyword: '', category: '餐飲', payment: '橘子支付', amount: 5000, country: 'TW', date: '2026-12-14' });
  const gama = E.rankCards(DATA, ['kgi-more-buy'], registered);
  assert.equal(gama.owned[0].rate, 4);
  const samsung = E.rankCards(DATA, ['kgi-more-buy'], { ...registered, payment: 'Samsung Pay' });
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
  const q = withClaim('coupon-card', 'coupon',
    { keyword: '', category: '一般消費', payment: 'LINE Pay', amount: 10000, country: 'TW', date: '2026-12-14' }, data);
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
  const scopedQuery = withClaim('scoped', 'coupon',
    { claimCardId: 'scoped', country: 'TW', category: '餐飲', amount: 10000, date: '2026-12-14' },
    fixtureData([fixtureCard('scoped', [scoped])]));
  assert.equal(E.estimate(scoped, 10000, scopedQuery).couponReward, 300);
  assert.equal(E.estimate(scoped, 10000, { ...scopedQuery, category: '網購' }).couponReward, 0);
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
  // 未達標預估改為非商城2%後蝦皮卡未必進推薦前7，以已登錄查詢驗證上限分列
  const res = E.rankCards(DATA, ['cathay-shopee', 'esun-unicard'], { keyword: '蝦皮', category: '網購', payment: '實體刷卡',
    amount: 1000, country: 'TW', date: '2026-12-14' }, 'reward', 'desc');
  const shopee = res.owned.find((r) => r.card.id === 'cathay-shopee');
  assert.ok(shopee, '蝦皮聯名卡應在已登錄結果中');
  assert.ok(!shopee.capRows.some((row) => row.text.includes('無上限')), '不得顯示無上限');
  assert.equal(shopee.capRows.find((row) => row.key === 'period').text, '未確認');
  assert.match(shopee.capRows.find((row) => row.key === 'yearly').text, /每年|20,000 蝦幣/);
  assert.equal(shopee.capRows.find((row) => row.key === 'yearly').label, '每年上限');

  const uni = res.owned.find((r) => r.card.id === 'esun-unicard');
  assert.ok(uni, 'UniCard 應在推薦中');
  assert.equal(uni.coupon, null);
  assert.notEqual(uni.difficulty, '需領券');
  assert.doesNotMatch(uni.conditionsText, /領券/);
  assert.doesNotMatch(uni.noteText, /領券/);
  assert.ok(uni.otherOffers.some((o) => o.name === '國內餐飲領券加碼'), '餐飲券應在其他優惠');
});

test('適用券不變：UniCard 餐飲領券、Richart LINE Pay 領券仍加碼', () => {
  const dining = E.rankCards(DATA, ['esun-unicard'], withClaim('esun-unicard', 'coupon', {
    keyword: '餐廳', category: '餐飲',
    payment: '實體刷卡', amount: 10000, country: 'TW', date: '2026-12-14' }), 'reward', 'desc');
  assert.ok(dining.owned[0].coupon, '餐飲查詢應適用餐飲券');
  assert.match(dining.owned[0].conditionsText, /領券/);
  assert.ok(!dining.owned[0].otherOffers.some((o) => o.name === '國內餐飲領券加碼'));
  assert.ok(dining.owned[0].capRows.some((row) => row.label === '每戶每月領券加碼上限' && row.text === '300 點（恰達上限）'));

  const richart = E.rankCards(DATA, ['taishin-richart'], withClaim('taishin-richart', 'coupon', {
    keyword: '', category: '一般消費',
    payment: 'LINE Pay', amount: 10000, country: 'TW', date: '2026-12-14' }), 'reward', 'desc');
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

test('資格判定：蝦皮卡排除 LINE Pay/街口、未達標不以最高趴預估', () => {
  const q = { keyword: '蝦皮', category: '網購', amount: 1000, country: 'TW', currency: 'TWD', date: '2026-12-14' };
  const line = E.rankCards(DATA, ['cathay-shopee'], { ...q, payment: 'LINE Pay' });
  assert.equal(line.owned[0].rate, 0); // 不列入蝦幣回饋計算，連一般0.5%也沒有
  assert.equal(line.owned[0].reward, 0);
  assert.equal(line.owned[0].zeroReward, true);
  assert.match(line.owned[0].conditionsText, /不列入蝦幣回饋計算/);
  assert.match(line.owned[0].noteText, /LINE Pay\/街口/);
  const jko = E.rankCards(DATA, ['cathay-shopee'], { ...q, payment: '街口支付' });
  assert.equal(jko.owned[0].reward, 0);
  assert.equal(jko.owned[0].zeroReward, true);
  // 直接刷卡、未達標：非商城2%預估，達標後3%只列條件式
  const direct = E.rankCards(DATA, ['cathay-shopee'], { ...q, payment: '實體刷卡' });
  assert.equal(direct.owned[0].rate, 2);
  assert.equal(direct.owned[0].reward, 20);
  assert.equal(direct.owned[0].potentialRate, 3);
  assert.equal(direct.owned[0].conditionalUpsideReward, 10);
  assert.equal(direct.owned[0].difficulty, '需達標');
  // 商城未達標3%、達標後4%條件式
  const mall = E.rankCards(DATA, ['cathay-shopee'], { ...q, keyword: '蝦皮商城', payment: '實體刷卡' });
  assert.equal(mall.owned[0].rate, 3);
  assert.equal(mall.owned[0].reward, 30);
  assert.equal(mall.owned[0].potentialRate, 4);
  // 單筆本身達3,000門檻：含本筆達標，計入達標趴數
  const big = E.rankCards(DATA, ['cathay-shopee'], { ...q, keyword: '蝦皮商城', payment: '實體刷卡', amount: 3000 });
  assert.equal(big.owned[0].rate, 4);
  assert.equal(big.owned[0].reward, 120);
  // 12月滿額登錄活動只在其他優惠，不進預估
  assert.ok(direct.owned[0].otherOffers.some((o) => /12月滿額登錄/.test(o.name) && /1,500/.test(o.claim)));
});

test('資格判定：UniCard 餐飲券付款認列與累積門檻條件式顯示', () => {
  const sample = designatedSample('esun-unicard', 'UP選', '享鴨');
  const base = withClaim('esun-unicard', 'coupon', {
    keyword: '享鴨', category: '餐飲', country: 'TW', currency: 'TWD', date: '2026-12-14',
    payment: '實體刷卡', amount: 5000
  }, sample);
  // LINE Pay 不認列：5,000 不得加券150點，券移其他優惠
  const line = E.rankCards(sample, ['esun-unicard'], { ...base, payment: 'LINE Pay', amount: 5000 });
  assert.equal(line.owned[0].coupon, null);
  assert.equal(line.owned[0].conditionalCoupon, null);
  assert.equal(line.owned[0].couponReward, 0);
  assert.equal(line.owned[0].reward, 225); // UP選4.5%基本回饋，不含券150
  assert.ok(line.owned[0].otherOffers.some((o) => o.name === '國內餐飲領券加碼'));
  // 直接刷1,000未達累積門檻：券30點不計入，只顯示達標後加30
  const small = E.rankCards(sample, ['esun-unicard'], { ...base, payment: '實體刷卡', amount: 1000 });
  assert.equal(small.owned[0].coupon, null);
  assert.ok(small.owned[0].conditionalCoupon);
  assert.equal(small.owned[0].conditionalCouponReward, 30);
  assert.equal(small.owned[0].reward, 45);
  assert.equal(small.owned[0].rate, 4.5);
  assert.equal(small.owned[0].potentialRate, 7.5);
  assert.equal(small.owned[0].difficulty, '需達標');
  assert.ok(!small.owned[0].otherOffers.some((o) => o.name === '國內餐飲領券加碼'));
  // 單筆5,000直接刷含本筆達標：計入券150點
  const big = E.rankCards(sample, ['esun-unicard'], { ...base, payment: '實體刷卡', amount: 5000 });
  assert.ok(big.owned[0].coupon);
  assert.equal(big.owned[0].couponReward, 150);
  assert.equal(big.owned[0].reward, 225 + 150);
});

test('資格判定：Richart LINE Pay券幣別、逐筆捨去、Chill刷排除街口', () => {
  const base = withClaim('taishin-richart', 'coupon', {
    keyword: '', category: '一般消費', payment: 'LINE Pay', country: 'TW', date: '2026-12-14',
    amount: 1000, currency: 'TWD'
  });
  const twd = E.rankCards(DATA, ['taishin-richart'], { ...base, amount: 1000, currency: 'TWD' });
  assert.equal(twd.owned[0].baseReward, 23);
  assert.equal(twd.owned[0].couponReward, 15);
  assert.equal(twd.owned[0].reward, 38);
  // USD 不加碼
  const usd = E.rankCards(DATA, ['taishin-richart'], { ...base, amount: 1000, currency: 'USD' });
  assert.equal(usd.owned[0].coupon, null);
  assert.equal(usd.owned[0].couponReward, 0);
  assert.equal(usd.owned[0].reward, 23);
  // NT$110 券加碼逐筆無條件捨去：1.65 -> 1點（非2點）；基本2.53 -> 2點
  const small = E.rankCards(DATA, ['taishin-richart'], { ...base, amount: 110, currency: 'TWD' });
  assert.equal(small.owned[0].couponReward, 1);
  assert.equal(small.owned[0].baseReward, 2);
  assert.equal(small.owned[0].reward, 3);
  // 券條件文字齊全
  const note = twd.owned[0].coupon.note + twd.owned[0].coupon.claim;
  for (const t of ['Richart Life', '自扣', 'LINE官方帳號', '250,000', '500']) assert.ok(note.includes(t), t);
  // 50嵐 + 街口不得套 Chill刷10%
  const chill = E.rankCards(DATA, ['taishin-richart'],
    { keyword: '50嵐', category: '餐飲', payment: '街口支付', amount: 1000, country: 'TW', currency: 'TWD', date: '2026-12-14' });
  assert.ok(chill.owned[0].rate < 10);
  const chillLine = E.rankCards(DATA, ['taishin-richart'],
    { keyword: '50嵐', category: '餐飲', payment: 'LINE Pay', amount: 1000, country: 'TW', currency: 'TWD', date: '2026-12-14' });
  assert.equal(chillLine.owned[0].rate, 10);
});

test('條件式加碼泛化：DAWAY滿額券單筆門檻、CUBE券、保費新戶券不預先計入', () => {
  // 11 月已持有可用券且單筆滿萬才現折，外送仍排除。
  const claimed = withClaim('sinopac-daway', 'coupon',
    { keyword: '', category: '一般消費', payment: 'LINE Pay', amount: 10000, country: 'TW', date: '2026-11-15' });
  const daway = E.rankCards(DATA, ['sinopac-daway'], claimed);
  assert.equal(daway.owned[0].couponReward, 300);
  const dawayFood = E.rankCards(DATA, ['sinopac-daway'], { ...claimed, keyword: 'foodpanda', category: '外送' });
  assert.equal(dawayFood.owned[0].couponReward, 0);
  // 保費新戶資格未知：+6%只條件式顯示，不進預估
  const premium = E.rankCards(DATA, ['taishin-richart'],
    { keyword: '保費', category: '保費', payment: '實體刷卡', amount: 20000, country: 'TW', currency: 'TWD', date: '2026-12-14' });
  assert.equal(premium.owned[0].coupon, null);
  assert.ok(premium.owned[0].conditionalCoupon);
  assert.equal(premium.owned[0].conditionalCouponReward, 500); // 上限500
  assert.equal(premium.owned[0].reward, 260); // 1.3%基本
});

test('搜尋別名與正規化：同品牌不同寫法命中同一規則', () => {
  assert.equal(E.guessCategory('Shopee', DATA), '網購');
  assert.equal(E.guessCategory('蝦皮', DATA), '網購');
  assert.equal(E.guessCategory('FamilyMart', DATA), '超商');
  assert.equal(E.guessCategory('全家', DATA), '超商');
  assert.equal(E.guessCategory('五十嵐', DATA), '餐飲');
  assert.equal(E.guessCategory('50嵐', DATA), '餐飲');
  assert.equal(E.guessCategory('ubereats', DATA), '外送');
  assert.equal(E.guessCategory('Uber Eats', DATA), '外送');
  assert.equal(E.guessCategory('uber', DATA), '交通');
  assert.equal(E.guessPayment('ＬＩＮＥ　Ｐａｙ', DATA), 'LINE Pay');
  assert.equal(E.guessPayment('linepay', DATA), 'LINE Pay');
  assert.equal(E.guessCategory('小七', DATA), '超商');
  assert.equal(E.guessCategory('PX Mart', DATA), '超市量販');
  assert.equal(E.guessCategory('熊貓', DATA), '外送');
  assert.equal(E.guessCategory('網飛', DATA), '影音訂閱');
  assert.equal(E.guessCategory('好市多', DATA), E.guessCategory('Costco', DATA));
  assert.equal(E.guessCategory('Starbucks', DATA), '餐飲');
  assert.equal(E.guessCategory('KFC', DATA), '餐飲');
  assert.equal(E.guessCategory('Watsons', DATA), '藥妝');
  assert.equal(E.guessCategory('Donki', DATA), '藥妝');
  // 商家比對同規則：Shopee 命中蝦皮卡、五十嵐命中 Chill刷、FamilyMart 命中超商規則
  const shopeeEn = E.rankCards(DATA, ['cathay-shopee'],
    { keyword: 'Shopee', amount: 1000, payment: '實體刷卡', country: 'TW', date: '2026-12-14' });
  const shopeeZh = E.rankCards(DATA, ['cathay-shopee'],
    { keyword: '蝦皮', amount: 1000, payment: '實體刷卡', country: 'TW', date: '2026-12-14' });
  assert.equal(shopeeEn.query.category, '網購');
  assert.equal(shopeeEn.owned[0].reward, shopeeZh.owned[0].reward);
  const tea = E.rankCards(DATA, ['taishin-richart'],
    { keyword: '五十嵐', amount: 1000, payment: '實體刷卡', country: 'TW', date: '2026-12-14' });
  assert.equal(tea.owned[0].rate, 10);
  const fm = E.rankCards(DATA, [], { keyword: 'FamilyMart', amount: 500, payment: '實體刷卡', country: 'TW', date: '2026-12-14' });
  assert.equal(fm.query.category, '超商');
  const fullWidth = E.rankCards(DATA, [], { keyword: 'ＬＩＮＥ　Ｐａｙ', amount: 1000, country: 'TW', date: '2026-12-14' });
  assert.equal(fullWidth.query.payment, 'LINE Pay');
});

test('全額排除：蝦皮站內第三方支付回饋為0，站外與直接刷卡不受影響', () => {
  const q = { keyword: '蝦皮', category: '網購', amount: 1000, country: 'TW', currency: 'TWD', date: '2026-12-15' };
  // 已登錄仍顯示（不隱藏），回饋0、排名落底
  const owned = E.rankCards(DATA, ['cathay-shopee', 'taishin-richart'], { ...q, payment: 'LINE Pay' });
  const shopee = owned.owned.find((r) => r.card.id === 'cathay-shopee');
  assert.ok(shopee, '蝦皮卡應仍出現在已登錄結果');
  assert.equal(shopee.reward, 0);
  assert.equal(shopee.netReward, 0);
  assert.equal(owned.owned[owned.owned.length - 1].card.id, 'cathay-shopee');
  // 其他第三方電子支付同樣歸零（非聯名卡直接付款）
  for (const pay of ['街口支付', '全支付', '悠遊付']) {
    const r = E.rankCards(DATA, ['cathay-shopee'], { ...q, payment: pay });
    assert.equal(r.owned[0].reward, 0, pay);
    assert.equal(r.owned[0].zeroReward, true, pay);
  }
  // 蝦皮商城 + LINE Pay 亦歸零
  const mall = E.rankCards(DATA, ['cathay-shopee'], { ...q, keyword: '蝦皮商城', payment: 'LINE Pay' });
  assert.equal(mall.owned[0].reward, 0);
  // 直接刷卡級距不變：非商城未達標2%
  const direct = E.rankCards(DATA, ['cathay-shopee'], { ...q, payment: '實體刷卡' });
  assert.equal(direct.owned[0].reward, 20);
  assert.ok(!direct.owned[0].zeroReward);
  // 站外一般消費（非蝦皮商家）以合格付款仍享0.5%
  const outside = E.rankCards(DATA, ['cathay-shopee'],
    { keyword: '', category: '一般消費', amount: 1000, payment: '實體刷卡', country: 'TW', date: '2026-12-15' });
  assert.equal(outside.owned[0].rate, 0.5);
  assert.equal(outside.owned[0].reward, 5);
  // 站外 LINE Pay 不在全額排除範圍（手冊排除範圍為蝦皮全站消費回饋計算）
  const outsideLine = E.rankCards(DATA, ['cathay-shopee'],
    { keyword: '星巴克', category: '餐飲', amount: 1000, payment: 'LINE Pay', country: 'TW', date: '2026-12-15' });
  assert.ok(!outsideLine.owned[0].zeroReward);
  assert.equal(outsideLine.owned[0].reward, 5);
});

test('DAWAY固定現折（券可領時）：9999/10000/20000分開顯示點數與現折，不標固定百分比', () => {
  // 11 月已領券，未滿萬仍不現折。12 月公告用完另驗。
  const base = withClaim('sinopac-daway', 'coupon', {
    keyword: '', category: '一般消費', payment: 'LINE Pay', country: 'TW', currency: 'TWD',
    amount: 10000, date: '2026-11-15'
  });
  // NT$9,999：未滿萬無現折，只條件式提示；點數 基本0.5%≈50＋加碼1.5%≈150＝200
  const under = E.rankCards(DATA, ['sinopac-daway'], { ...base, amount: 9999 });
  assert.equal(under.owned[0].coupon, null);
  assert.equal(under.owned[0].couponReward, 0);
  assert.ok(under.owned[0].conditionalCoupon);
  assert.equal(under.owned[0].conditionalCoupon.fixedReward, 300);
  assert.equal(under.owned[0].conditionalCouponReward, 300);
  assert.equal(under.owned[0].baseReward, 200);
  assert.equal(under.owned[0].reward, 200);
  assert.equal(under.owned[0].rate, 2); // 點數回饋率，不含現折換算
  assert.equal(under.owned[0].potentialRate, 2);
  // NT$10,000：點數200（50＋150）＋現折300＝500；rate仍為2%，約5%只作effectiveRate
  const at = E.rankCards(DATA, ['sinopac-daway'], { ...base, amount: 10000 });
  assert.ok(at.owned[0].coupon);
  assert.equal(at.owned[0].couponFixed, true);
  assert.equal(at.owned[0].baseReward, 200);
  assert.equal(at.owned[0].couponReward, 300);
  assert.equal(at.owned[0].reward, 500);
  assert.equal(at.owned[0].rate, 2);
  assert.equal(at.owned[0].effectiveRate, 5);
  // NT$20,000：基本0.5%無上限100＋加碼1.5%封頂300＝點數400，＋現折300＝700（非600、非5%）
  const over = E.rankCards(DATA, ['sinopac-daway'], { ...base, amount: 20000 });
  assert.equal(over.owned[0].baseReward, 400);
  assert.equal(over.owned[0].couponReward, 300);
  assert.equal(over.owned[0].reward, 700);
  assert.equal(over.owned[0].rate, 2);
  assert.equal(over.owned[0].effectiveRate, 3.5);
  assert.equal(over.owned[0].capped, false); // 加碼段恰好300，未超過上限
  // NT$30,000：基本150＋加碼封頂300＝450點＋現折300＝750，加碼段已達上限
  const big = E.rankCards(DATA, ['sinopac-daway'], { ...base, amount: 30000 });
  assert.equal(big.owned[0].baseReward, 450);
  assert.equal(big.owned[0].reward, 750);
  assert.equal(big.owned[0].capped, true);
  // 上限分列：加碼上限與基本無上限、領券現折固定金額分開標
  const rows = over.owned[0].capRows.map((r) => r.label + ':' + r.text).join(' ');
  assert.match(rows, /每帳單週期加碼上限:300 點/);
  assert.match(rows, /基本回饋:0\.5%（無上限/);
  assert.match(rows, /領券現折:NT\$300（單筆固定金額，非百分比）/);
  // 外送平台排除現折：券移其他優惠且以固定金額呈現，不帶百分比
  const food = E.rankCards(DATA, ['sinopac-daway'],
    { ...base, keyword: 'foodpanda', category: '外送', amount: 10000 });
  assert.equal(food.owned[0].couponReward, 0);
  const offer = food.owned[0].otherOffers.find((o) => o.name === 'LINE Pay滿萬折300券');
  assert.ok(offer);
  assert.equal(offer.fixedReward, 300);
  assert.equal(offer.boost, null);
});

test('券狀態：已用完不計入預估與排名，未確認條件式顯示', () => {
  const base = { keyword: '', category: '一般消費', payment: 'LINE Pay', country: 'TW', currency: 'TWD', date: '2026-12-15' };
  // DAWAY 12月券已用完（LINE Pay公告）：NT$20,000 主預估只剩點數400，現折300不計入
  const over = E.rankCards(DATA, ['sinopac-daway'], { ...base, amount: 20000 });
  assert.equal(over.owned[0].coupon, null);
  assert.equal(over.owned[0].couponReward, 0);
  assert.equal(over.owned[0].conditionalCoupon, null);
  assert.ok(over.owned[0].exhaustedCoupon);
  assert.equal(over.owned[0].exhaustedCoupon.status, 'exhausted');
  assert.match(over.owned[0].exhaustedCoupon.statusNote, /已全數使用完畢/);
  assert.equal(over.owned[0].exhaustedCouponReward, 300);
  assert.equal(over.owned[0].baseReward, 400);
  assert.equal(over.owned[0].reward, 400);
  assert.equal(over.owned[0].netReward, 400);
  assert.equal(over.owned[0].rate, 2);
  assert.equal(over.owned[0].potentialRate, 2); // 已用完不得呈現為潛在加碼
  assert.equal(over.owned[0].effectiveRate, 2);
  // 適用條件不再提領券，提醒保留額滿公告與主預估對齊；上限列不列領券現折
  assert.ok(!/領券/.test(over.owned[0].conditionsText));
  assert.match(over.owned[0].noteText, /12月券全數使用完畢/);
  assert.ok(!over.owned[0].capRows.some((r) => r.key === 'coupon'));
  // 不重複列入其他優惠（已在結果卡以已用完說明框呈現）
  assert.ok(!over.owned[0].otherOffers.some((o) => o.name === 'LINE Pay滿萬折300券'));
  // NT$10,000：主預估200點
  const at = E.rankCards(DATA, ['sinopac-daway'], { ...base, amount: 10000 });
  assert.equal(at.owned[0].reward, 200);
  assert.equal(at.owned[0].exhaustedCouponReward, 300);
  // 排名以400計：與一張回饋介於400~700的卡比較時不得靠已用完的券排前面
  const ranked = E.rankCards(DATA, ['sinopac-daway', 'taishin-richart'], { ...base, amount: 20000 });
  const dawayRank = ranked.owned.find((r) => r.card.id === 'sinopac-daway');
  assert.equal(dawayRank.reward, 400);
  for (const r of ranked.owned) {
    if (r.reward > 400) assert.ok(ranked.owned.indexOf(r) < ranked.owned.indexOf(dawayRank));
  }
  // 外送排除情境：券列其他優惠且標已用完，不呈現為可領
  const food = E.rankCards(DATA, ['sinopac-daway'],
    { keyword: 'foodpanda', category: '外送', payment: 'LINE Pay', amount: 20000, country: 'TW', date: '2026-12-15' });
  const offer = food.owned[0].otherOffers.find((o) => o.name === 'LINE Pay滿萬折300券');
  assert.ok(offer);
  assert.equal(offer.status, 'exhausted');
  assert.match(offer.statusNote, /已全數使用完畢/);
  // 11 月已領券，不受 12 月額滿影響。
  const nov = E.rankCards(DATA, ['sinopac-daway'], withClaim('sinopac-daway', 'coupon',
    { ...base, amount: 20000, date: '2026-11-15' }));
  assert.equal(nov.owned[0].reward, 700);
  assert.equal(nov.owned[0].exhaustedCoupon, null);

  // 未確認：條件式顯示「有可用券時」，不計入預估（合成規則驗證機制）
  const mkCard = (status) => ({ id: 'synthetic', bank: '測試銀行', name: '測試卡', rewardType: '點數',
    benefitExpiry: '2026-12-31', note: '', rules: [{ plan: '一般消費', rate: 1, cap: null, capUnlimited: true,
      categories: ['*'], payments: ['LINE Pay'], countries: ['TW'], conditions: '一般消費1%',
      coupon: { name: '測試現折券', fixedReward: 300, cap: 300, thresholdAmount: 10000,
        status, statusNote: '券量狀態未確認（測試）', statusCheckedAt: '2026-12-15',
        claim: 'App領取', validity: '2026/12/31前' } }] });
  const unconf = E.bestForCard(mkCard('unconfirmed'),
    { keyword: '', category: '一般消費', payment: 'LINE Pay', amount: 20000, country: 'TW', date: '2026-12-15' });
  assert.equal(unconf.coupon, null);
  assert.ok(unconf.conditionalCoupon);
  assert.equal(unconf.conditionalCoupon.status, 'unconfirmed');
  assert.equal(unconf.conditionalCouponReward, 300);
  assert.equal(unconf.reward, 200); // 1%基本，現折未計入
  assert.equal(unconf.exhaustedCoupon, null);
  // 百分比券已用完：potentialRate 不含加碼，難度不因領不到的券變需領券
  const pctCard = mkCard('exhausted');
  pctCard.rules[0].coupon = { name: '測試加碼券', boost: 3, cap: 300, status: 'exhausted',
    statusNote: '已用完（測試）', claim: 'App領取' };
  const pct = E.bestForCard(pctCard,
    { keyword: '', category: '一般消費', payment: 'LINE Pay', amount: 10000, country: 'TW', date: '2026-12-15' });
  assert.equal(pct.reward, 100);
  assert.equal(pct.rate, 1);
  assert.equal(pct.potentialRate, 1);
  assert.ok(pct.exhaustedCoupon);
  assert.equal(pct.exhaustedCouponReward, 300);
  assert.notEqual(pct.difficulty, '需領券');
});

test('foodpanda聯名卡：未滿288享2%、滿288享5%、加碼上限只套加碼', () => {
  // 中信官方條款：滿288最高5%、未滿288最高2%，皆含基本1%無上限；加碼4%/1%每戶每月合計上限200，
  // 全行總上限250萬；四捨五入至整數；前提已綁定有效pandapay、加碼額度未用完且活動未額滿。
  const owned = (amount, date = '2026-12-15', keyword) =>
    E.rankCards(DATA, ['ctbc-foodpanda'], foodpandaPurchase(amount, date, keyword)).owned[0];
  assert.equal(owned(287).reward, 6);   // 2%：287×2%=5.74→6（舊版只算一般1%→3）
  assert.equal(owned(287).rate, 2);
  assert.equal(owned(288, '2026-12-16').reward, 14); // 5%：14.4→14（分段各捨會變15）；12/17起加碼關閉見專測
  assert.equal(owned(288).rate, 5);
  assert.equal(owned(5000).reward, 250); // 基本1%50＋加碼封頂200（舊版總封頂200）
  assert.equal(owned(5001).capped, true); // 加碼段超過200上限
  assert.match(owned(288).conditionsText, /pandapay/);
  assert.match(owned(288).conditionsText, /加碼額度未用完/);
  // 熊貓外送別名命中同一規則
  assert.equal(owned(288, '2026-12-15', '熊貓外送').reward, 14);
  // capRows 分列：每月加碼上限200＋基本1%無上限
  const rows = owned(5000).capRows;
  assert.equal(rows.find((r) => r.key === 'period').label, '每月加碼上限');
  assert.match(rows.find((r) => r.key === 'base').text, /1%（無上限/);
});

test('跨年舊權益：到期加碼移出預估與排名，只留存續基本回饋', () => {
  const q = foodpandaPurchase;
  // 12/31 平台加碼已關閉（12/17~12/31），僅基本1%
  const before = E.rankCards(DATA, ['ctbc-foodpanda'], q(288, '2026-12-31')).owned[0];
  assert.equal(before.reward, 3);
  assert.equal(before.rate, 1);
  assert.equal(before.expired, false);
  // 2027/1/1 新活動（1/1~6/30）接續：滿288享5%，不歸零、不標到期
  const after = E.rankCards(DATA, ['ctbc-foodpanda'], q(288, '2027-01-01')).owned[0];
  assert.equal(after.expired, false);
  assert.equal(after.baseExpired, false);
  assert.equal(after.rate, 5);
  assert.equal(after.reward, 14);
  assert.equal(E.rankCards(DATA, ['ctbc-foodpanda'], q(5000, '2027-01-01')).owned[0].reward, 250);
  // 2027/7/1 平台加碼結束，基本1%延續至2027/12/31：平台288僅基本3
  const lapsed = E.rankCards(DATA, ['ctbc-foodpanda'], q(288, '2027-07-01')).owned[0];
  assert.equal(lapsed.expired, false);
  assert.equal(lapsed.baseExpired, false);
  assert.equal(lapsed.reward, 3);
  // UniCard 百大延長至2027/6/30：非百大餐飲2027/1/1仍一般1%、未過期，餐飲領券續至2027/2/28條件式提示不計入
  const uni = E.rankCards(DATA, ['esun-unicard'],
    { keyword: '享鴨', category: '餐飲', payment: '實體刷卡', amount: 1000, country: 'TW', date: '2027-01-01' }).owned[0];
  assert.equal(uni.expired, false);
  assert.equal(uni.rate, 1);
  assert.equal(uni.reward, 10);
  assert.equal(uni.coupon, null);
  assert.equal(uni.conditionalCoupon.name, '國內餐飲領券加碼');
  // 已公告續辦（benefitExpiry 在2027年）不受影響：聯邦LINE Bank聯名卡至2027/7/31
  const lineBank = E.rankCards(DATA, ['ubot-line-bank'],
    { keyword: 'Netflix', category: '影音訂閱', payment: '實體刷卡', amount: 1000, country: 'TW', date: '2027-01-01' }).owned[0];
  assert.equal(lineBank.expired, false);
  assert.equal(lineBank.rate, 4);
  // 無存續基本規則的合成卡：到期後估0並標待確認，不沿用舊趴數、不消失
  const onlyAddon = fixtureCard('only-addon',
    [rule({ plan: '指定通路', rate: 9, categories: ['餐飲'], merchants: ['享鴨'], merchantOnly: true })],
    { benefitExpiry: '2026-12-31' });
  const zero = E.bestForCard(onlyAddon,
    { keyword: '享鴨', category: '餐飲', payment: '實體刷卡', amount: 1000, country: 'TW', date: '2027-01-01' });
  assert.equal(zero.reward, 0);
  assert.equal(zero.rate, 0);
  assert.equal(zero.expired, true);
  assert.match(zero.expiredNote, /待確認/);
  // 規則自身 validUntil 晚於卡片到期日且仍在效期：視為已公告續辦，不移除加碼
  const continued = fixtureCard('continued',
    [rule({ plan: '指定通路', rate: 9, categories: ['餐飲'], merchants: ['享鴨'], merchantOnly: true, validUntil: '2027-06-30' }),
     rule({ plan: '一般消費', rate: 1 })],
    { benefitExpiry: '2026-12-31' });
  const cont = E.bestForCard(continued,
    { keyword: '享鴨', category: '餐飲', payment: '實體刷卡', amount: 1000, country: 'TW', date: '2027-01-01' });
  assert.equal(cont.rate, 9);
  assert.equal(cont.reward, 90);
});

test('預設日期用台灣日期：跨年00:15不沿用12/31', () => {
  // 台灣 2027-01-01 00:15 = UTC 2026-12-31 16:15；UTC 日期會誤回 2026-12-31
  assert.equal(E.todayISO('2026-12-31T16:15:00Z'), '2027-01-01');
  assert.equal(E.todayISO('2026-12-31T15:59:00Z'), '2026-12-31'); // 台灣 23:59
  assert.equal(E.todayISO(new Date('2026-06-30T16:00:00Z')), '2026-07-01'); // 台灣 7/1 00:00
  // 快速查詢未指定日期時用台灣今日（以注入 todayStr 驗證不被舊日期覆蓋）
  assert.equal(E.quickQuery({ keyword: '蝦皮', amount: 1000 }, DATA, '2027-01-01').date, '2027-01-01');
  assert.equal(E.quickQuery({ keyword: '蝦皮', amount: 1000 }, DATA).date, E.todayISO());
});

test('基本回饋亦到期：有條款證據的卡1/1起估0待確認，排名落於已確認卡之後', () => {
  const q = (keyword, category, amount, date) => ({ keyword, category, payment: '實體刷卡',
    amount, country: 'TW', currency: 'TWD', date });
  // foodpanda 12/31 加碼關閉僅基本1%（3）；2027/1/1新活動接續5%（14），不再估0
  assert.equal(E.rankCards(DATA, ['ctbc-foodpanda'], q('foodpanda', '外送', 288, '2026-12-31')).owned[0].reward, 3);
  const fp = E.rankCards(DATA, ['ctbc-foodpanda'], foodpandaPurchase(288, '2027-01-01')).owned[0];
  assert.equal(fp.reward, 14);
  assert.equal(fp.baseExpired, false);
  // 同批稽核有證據者：中信 Agoda（A金計畫至12/31）；國泰蝦皮2027上半年已續辦至6/30
  // 20270101c 裁決：中信 LINE Pay 已公告 2027 全年續辦，不再估0
  const lp = E.rankCards(DATA, ['ctbc-linepay'], q('星巴克', '餐飲', 1000, '2027-01-01')).owned[0];
  assert.equal(lp.baseExpired, false);
  assert.equal(lp.reward, 10);
  for (const [id, kw, cat] of [['ctbc-agoda', 'Agoda', '旅遊訂房']]) {
    const r = E.rankCards(DATA, [id], q(kw, cat, 1000, '2027-01-01')).owned[0];
    assert.equal(r.baseExpired, true, id);
    assert.equal(r.reward, 0, id);
    assert.match(r.expiredNote, /2027新權益待確認/, id);
    // Agoda A 金另需在截止日前入帳，本例明示 12/31 當日已入帳。
    const lastDay = q(kw, cat, 1000, '2026-12-31');
    if (id === 'ctbc-agoda') lastDay.postingDate = '2026-12-31';
    assert.ok(E.rankCards(DATA, [id], lastDay).owned[0].reward > 0, id);
  }
  // 無基本限期證據的卡保留存續基本回饋（UniCard 一般1%），不全面歸零
  const uni = E.rankCards(DATA, ['esun-unicard'], q('享鴨', '餐飲', 1000, '2027-01-01')).owned[0];
  assert.equal(uni.baseExpired, false);
  assert.equal(uni.reward, 10);
  // 已公告2027續辦卡不受影響
  const lineBank = E.rankCards(DATA, ['ubot-line-bank'], q('Netflix', '影音訂閱', 1000, '2027-01-01')).owned[0];
  assert.equal(lineBank.expired, false);
  assert.equal(lineBank.baseExpired, false);
  assert.equal(lineBank.rate, 4);
  // 排名：2028/1/1待確認（0）排在已確認基本回饋之後，且到期降權保留
  const ranked = E.rankCards(DATA, ['ctbc-foodpanda', 'esun-unicard'],
    q('foodpanda', '外送', 288, '2028-01-01')).owned;
  assert.equal(ranked[ranked.length - 1].card.id, 'ctbc-foodpanda');
  // 合成卡：baseValidUntil 到期後連基本規則都排除；規則自身續辦效期仍存續
  const baseExp = fixtureCard('base-expired',
    [rule({ plan: '一般消費', rate: 1 })],
    { benefitExpiry: '2026-12-31', baseValidUntil: '2026-12-31', baseExpiryNote: '基本回饋限2026/12/31前消費' });
  const z = E.bestForCard(baseExp, q('星巴克', '餐飲', 1000, '2027-01-01'));
  assert.equal(z.reward, 0);
  assert.equal(z.baseExpired, true);
  assert.equal(z.potentialRate, 1);
  const renewed = fixtureCard('base-expired-renewed',
    [rule({ plan: '指定通路', rate: 9, categories: ['餐飲'], merchants: ['享鴨'], merchantOnly: true, validUntil: '2027-06-30' }),
     rule({ plan: '一般消費', rate: 1 })],
    { benefitExpiry: '2026-12-31', baseValidUntil: '2026-12-31' });
  const rn = E.bestForCard(renewed, q('享鴨', '餐飲', 1000, '2027-01-01'));
  assert.equal(rn.rate, 9);
  assert.equal(rn.reward, 90);
});

test('資格前提 prerequisite：foodpanda 基本1%亦須綁定 pandapay，條件估算不靜默確認', () => {
  const q = (keyword, category, amount, date, payment) => ({
    keyword, category, amount, payment: payment || '實體刷卡', country: 'TW', date });
  // Uber Eats NT$1,000：基本1%估10胖達幣，但前提警示須隨金額呈現、標條件估算
  const ue = E.rankCards(DATA, ['ctbc-foodpanda'],
    q('Uber Eats', '外送', 1000, '2026-12-16')).owned[0];
  assert.equal(ue.reward, 10);
  assert.equal(ue.prerequisite.kind, 'zero');
  assert.equal(ue.prerequisite.id, 'pandapay-binding');
  assert.equal(ue.prerequisite.label, '須綁定有效 pandapay 才能入帳至錢包');
  assert.equal(ue.prerequisite.chipText, '須綁定有效 pandapay 才能入帳至錢包');
  assert.equal(ue.prerequisite.failText, '須綁定有效 pandapay 才能入帳至錢包；未綁定前回饋胖達幣先留存於中信 foodpanda 聯名卡帳戶，有效期限一年，一年內未完成綁定即失效且不補發；pandapay 錢包失效將無法累積胖達幣回饋');
  assert.doesNotMatch(ue.prerequisite.chipText, /否則 0 點/);
  assert.equal(ue.prerequisiteState, 'unknown');
  assert.equal(ue.conditionalEstimate, true);
  assert.equal(ue.difficulty, '需綁定');
  assert.ok(ue.conditionsText.startsWith('須綁定有效 pandapay 才能入帳至錢包；未綁定前回饋胖達幣先留存於中信 foodpanda 聯名卡帳戶，有效期限一年，一年內未完成綁定即失效且不補發；pandapay 錢包失效將無法累積胖達幣回饋'),
    '適用條件最前須寫前提，不得只藏在卡片備註：' + ue.conditionsText);
  // foodpanda NT$288：5%估14，難度需達標（更難者勝）但前提仍在
  const fp = E.rankCards(DATA, ['ctbc-foodpanda'],
    foodpandaPurchase(288, '2026-12-16')).owned[0];
  assert.equal(fp.reward, 14);
  assert.equal(fp.difficulty, '需達標');
  assert.equal(fp.prerequisite.chipText, '須綁定有效 pandapay 才能入帳至錢包');
  assert.equal(fp.prerequisite.failText, '須綁定有效 pandapay 才能入帳至錢包；未綁定前回饋胖達幣先留存於中信 foodpanda 聯名卡帳戶，有效期限一年，一年內未完成綁定即失效且不補發；pandapay 錢包失效將無法累積胖達幣回饋');
  assert.equal(fp.conditionalEstimate, true);
  assert.ok(fp.conditionsText.includes('須綁定有效 pandapay 才能入帳至錢包；未綁定前回饋胖達幣先留存於中信 foodpanda 聯名卡帳戶，有效期限一年，一年內未完成綁定即失效且不補發；pandapay 錢包失效將無法累積胖達幣回饋'));
  assert.doesNotMatch(fp.conditionsText, /否則 0 點/);
  // 2027-07-01 基本1%仍有效（至2027/12/31），前提 chip 照掛
  const exp = E.rankCards(DATA, ['ctbc-foodpanda'],
    q('Uber Eats', '外送', 1000, '2027-07-01')).owned[0];
  assert.equal(exp.reward, 10);
  assert.equal(exp.baseExpired, false);
  assert.ok(exp.prerequisite);
  assert.equal(exp.conditionalEstimate, true);
  // OPEN錢包 OPENPOINT 非胖達幣，不受 pandapay 前提影響
  const open = E.rankCards(DATA, ['ctbc-foodpanda'],
    withClaim('ctbc-foodpanda', 'activity', q('7-ELEVEN', '超商', 300, '2026-12-16', 'OPEN錢包'))).owned[0];
  assert.equal(open.reward, 30);
  assert.equal(open.prerequisite, null);
});

test('資格前提 sweep：降級型（自扣/等級）標條件估算與需綁定難度', () => {
  const q = (keyword, category, amount, payment) => ({
    keyword, category, amount, payment: payment || '實體刷卡', country: 'TW', date: '2026-12-16' });
  // Richart 好饗刷3.3%須台新自扣 LEVEL2，未設定最高約1.3%
  const richart = E.rankCards(DATA, ['taishin-richart'], q('享鴨', '餐飲', 1000)).owned[0];
  assert.equal(richart.prerequisite.kind, 'tier');
  assert.match(richart.prerequisite.failText, /台新帳戶自扣/);
  assert.equal(richart.conditionalEstimate, true);
  assert.equal(richart.difficulty, '需綁定');
  // CUBE 樂饗購3.3%須 Level 3，Level 2為3%、Level 1為2%
  const cube = E.rankCards(DATA, ['cathay-cube'], q('享鴨', '餐飲', 1000)).owned[0];
  assert.equal(cube.prerequisite.kind, 'tier');
  assert.match(cube.prerequisite.failText, /Level 3/);
  assert.equal(cube.difficulty, '需綁定');
  // DAWAY LINE Pay：未升等 DAWAY GO 僅基本0.5%
  const daway = E.rankCards(DATA, ['sinopac-daway'], q('', '一般消費', 1000, 'LINE Pay')).owned[0];
  assert.match(daway.prerequisite.failText, /DAWAY GO/);
  // 無前提的卡不標條件估算
  const plain = E.rankCards(DATA, ['scb-cashback-signature'], q('', '一般消費', 1000)).owned[0];
  assert.equal(plain.prerequisite, null);
  assert.equal(plain.conditionalEstimate, false);
  // 最省事排序：無腦刷在需綁定之前，即使條件估算回饋較高
  const data = fixtureData([
    fixtureCard('bind-rich', [rule({ rate: 5, prerequisite: { id: 'b', kind: 'zero', label: '須綁定', failText: '須綁定，否則 0 點', state: 'unknown' } })]),
    fixtureCard('plain-poor', [rule({ rate: 1 })])
  ]);
  const easy = E.rankCards(data, ['bind-rich', 'plain-poor'],
    { category: '一般消費', amount: 1000, country: 'TW', date: '2026-12-16' }, 'easy', 'desc');
  assert.deepEqual(easy.owned.map((r) => r.card.id), ['plain-poor', 'bind-rich']);
  assert.equal(easy.owned[1].difficulty, '需綁定');
  assert.equal(easy.owned[1].conditionalEstimate, true);
});

test('CUBE 2027上半年：通路歸屬依日期分段，跨年不標到期', () => {
  const q = (keyword, category, date, payment) => E.rankCards(DATA, ['cathay-cube'],
    { keyword, category, amount: 1000, payment: payment || '實體刷卡', country: 'TW', date }).owned[0];
  const cube = DATA.cards.find((c) => c.id === 'cathay-cube');
  assert.equal(cube.benefitExpiry, '2027-06-30');
  assert.equal(cube.verifiedAt, '2026-12-17');
  assert.doesNotMatch(cube.note, /尚未公告/);
  assert.match(cube.note, /2027\/3\/1起降為額度＋20萬元/);
  // 全聯：2026 集精選；2027 改全支付（限全支付/PX Pay綁卡），直接刷卡不再2%
  assert.equal(q('全聯', '超市量販', '2026-12-31').rule.plan, '集精選');
  assert.equal(q('全聯', '超市量販', '2026-12-31', 'PX Pay').rule.plan, '集精選');
  assert.equal(q('全聯', '超市量販', '2027-01-01', 'PX Pay').rule.plan, '全支付');
  assert.equal(q('全聯', '超市量販', '2027-01-01', '全支付').rate, 2);
  // 全聯排除一般消費：直接刷卡無0.3%基本回饋，估0並說明須全支付/PX Pay綁卡
  assert.equal(q('全聯', '超市量販', '2027-01-01').rate, 0);
  assert.equal(q('全聯', '超市量販', '2027-01-01').reward, 0);
  // 7-ELEVEN：2026 集精選；2027 台塑家；OPEN錢包10%活動2026年底結束
  assert.equal(q('7-ELEVEN', '超商', '2026-12-31').rule.plan, '集精選');
  assert.equal(q('7-ELEVEN', '超商', '2027-01-01').rule.plan, '台塑家');
  assert.equal(q('7-ELEVEN', '超商', '2027-01-01').rate, 2);
  assert.notEqual(q('7-ELEVEN', '超商', '2027-01-01', 'OPEN錢包').rate, 10);
  // 全家兩期皆2%（2027集精選仍含全家）
  assert.equal(q('全家', '超商', '2027-01-01').rate, 2);
  // 淘寶/天貓：2026玩數位3.3%，2027退出不得被網購類別誤命中
  assert.equal(q('淘寶', '網購', '2026-12-31').rate, 3.3);
  assert.equal(q('淘寶', '網購', '2027-01-01').rate, 0.3);
  assert.equal(q('天貓', '網購', '2027-01-01').rate, 0.3);
  assert.equal(q('蝦皮', '網購', '2027-01-01').rule.plan, '玩數位');
  // IKEA/萬家福：2026集精選2%（非樂饗購百貨3.3%），2027退出
  assert.equal(q('IKEA', '百貨', '2026-12-31').rule.plan, '集精選');
  assert.equal(q('IKEA', '百貨', '2026-12-31').rate, 2);
  assert.equal(q('IKEA', '百貨', '2027-01-01').rate, 0.3);
  assert.equal(q('萬家福', '超市量販', '2027-01-01').rate, 0.3);
  assert.equal(q('LOPIA', '超市量販', '2027-01-01').rule.plan, '集精選');
  // Booking.com 2027退出趣旅行，Agoda仍在
  assert.equal(q('Booking.com', '旅遊訂房', '2026-12-31').rate, 3.3);
  assert.equal(q('Booking.com', '旅遊訂房', '2027-01-01').rate, 0.3);
  assert.equal(q('Agoda', '旅遊訂房', '2027-01-01').rule.plan, '趣旅行');
  // 2027-01-01 不標到期/待確認，Level前提與費率不變，固定回饋延續
  const dining = q('享鴨', '餐飲', '2027-01-01');
  assert.equal(dining.expired, false);
  assert.equal(dining.rate, 3.3);
  assert.match(dining.prerequisite.failText, /Level 3/);
  assert.match(dining.conditionsText, /額度＋20萬元/);
  assert.equal(q('', '一般消費', '2027-01-01').rate, 1.2);
});

test('P1迴歸：機場接送機場×城市配對（滙豐旅人高雄機場涵蓋台南不含台北）', () => {
  const t = (airport, city) => E.searchTransfer(DATA, ['hsbc-traveler'], { airport, city }).length;
  assert.equal(t('高雄國際機場 (KHH)', '台北市'), 0);
  assert.equal(t('高雄國際機場 (KHH)', '台南市'), 1);
  assert.equal(t('高雄國際機場 (KHH)', '高雄市'), 1);
  assert.equal(t('桃園國際機場 (TPE)', '台北市'), 1);
  assert.equal(t('台中國際機場 (RMQ)', '台北市'), 0);
  assert.equal(t('台中國際機場 (RMQ)', '台中市'), 1);
  const hsbc = DATA.cards.find((c) => c.id === 'hsbc-traveler');
  assert.equal(hsbc.transfer.validUntil, '2027-06-30');
  assert.match(hsbc.transfer.threshold, /80%/);
  assert.match(hsbc.transfer.conditions, /預約/);
  // 其他接送卡亦改配對比對，不得任一機場×任一城市皆免費
  for (const c of DATA.cards.filter((x) => x.transfer)) {
    assert.ok(c.transfer.routes, c.id + ' 應有 routes');
    assert.equal(E.searchTransfer(DATA, [c.id], { airport: '高雄國際機場 (KHH)', city: '台北市' }).length, 0, c.id);
  }
});

test('P1迴歸：CUBE大全聯限全支付、全聯排除一般回饋（2027）', () => {
  const q = (keyword, payment, date) => E.rankCards(DATA, ['cathay-cube'],
    { keyword, category: '超市量販', amount: 1000, payment, country: 'TW', date: date || '2027-01-01' }).owned[0];
  // 大全聯：PX Pay 不適用且無0.3%基本回饋；全支付才2%
  const daPx = q('大全聯', 'PX Pay');
  assert.equal(daPx.reward, 0);
  assert.equal(daPx.rate, 0);
  assert.match(daPx.conditionsText, /大全聯限以全支付/);
  assert.equal(q('大全聯', '全支付').reward, 20);
  assert.equal(q('大全聯', '實體刷卡').reward, 0);
  // 全聯：PX Pay / 全支付皆2%；直接刷卡排除一般回饋估0（非NT$3）
  assert.equal(q('全聯', 'PX Pay').reward, 20);
  assert.equal(q('全聯', '全支付').reward, 20);
  const direct = q('全聯', '實體刷卡');
  assert.equal(direct.reward, 0);
  assert.match(direct.conditionsText, /排除一般消費回饋/);
  // 2026舊制不受影響：集精選2%（含大全聯PX Pay、全聯直接刷卡）
  assert.equal(q('大全聯', 'PX Pay', '2026-12-31').reward, 20);
  assert.equal(q('全聯', '實體刷卡', '2026-12-31').reward, 20);
  assert.equal(q('全聯', '全支付', '2026-12-31').rule.plan, '全支付');
});

test('P1迴歸：CUBE台塑家Garmin Pay適用2%、趣旅行排除機場接送/長租', () => {
  const q = (keyword, category, payment, amount, date) => E.rankCards(DATA, ['cathay-cube'],
    { keyword, category, amount: amount || 5000, payment, country: 'TW', date: date || '2027-01-01' }).owned[0];
  // 台塑石油 Garmin Pay 綁卡 = 實體卡/Apple Pay 同為台塑家2%
  const garmin = q('台塑石油', '加油', 'Garmin Pay');
  assert.equal(garmin.rule.plan, '台塑家');
  assert.equal(garmin.reward, 100);
  assert.equal(q('台塑石油', '加油', '實體刷卡').reward, 100);
  assert.equal(q('台塑石油', '加油', 'Apple Pay').reward, 100);
  assert.equal(q('台塑石油', '加油', 'Samsung Pay').reward, 100);
  // 第三方掃碼仍排除（LINE Pay/街口不適用台塑家2%）
  assert.notEqual(q('台塑石油', '加油', 'LINE Pay').reward, 100);
  assert.notEqual(q('台塑石油', '加油', '街口支付').reward, 100);
  assert.match(garmin.conditionsText, /Garmin Pay/);
  assert.match(garmin.conditionsText, /儲值/);
  // Garmin Pay 亦適用其他指定方案（官網注意事項第14點）
  assert.equal(q('享鴨', '餐飲', 'Garmin Pay', 1000).rate, 3.3);
  assert.equal(q('全家', '超商', 'Garmin Pay', 1000).rule.plan, '集精選');
  // 趣旅行：機場接送/長租排除在品牌比對前，一般Uber保留；
  // 租車（iRent/和運/格上）2027起全數退出趣旅行，2026短租仍適用
  const airport = q('Uber 機場接送', '交通', '實體刷卡');
  assert.notEqual(airport.reward, 165);
  assert.equal(airport.rate, 0.3);
  const longRent = q('iRent 長租', '交通', '實體刷卡');
  assert.notEqual(longRent.reward, 165);
  assert.equal(longRent.rate, 0.3);
  assert.equal(q('Uber', '交通', '實體刷卡').reward, 165);
  assert.equal(q('iRent', '交通', '實體刷卡').reward, 15);
  assert.equal(q('iRent', '交通', '實體刷卡', 5000, '2026-12-31').reward, 165);
  // 2026趣旅行同樣排除
  assert.equal(q('Uber 機場接送', '交通', '實體刷卡', 5000, '2026-12-31').rate, 0.3);
});

test('CUBE趣旅行指定通路：非指定旅行社不給加碼，類別查詢不假設指定', () => {
  const q = (keyword, category, date, amount) => E.rankCards(DATA, ['cathay-cube'],
    { keyword, category, amount: amount || 5000, payment: '實體刷卡', country: 'TW', date: date || '2027-01-01' }).owned[0];
  // 長汎2027退出指定旅行社：僅一般消費0.3%，指定通路最高3.3%條件式提示未計入
  const changfan = q('長汎旅行社', '旅遊訂房');
  assert.equal(changfan.rate, 0.3);
  assert.equal(changfan.reward, 15);
  assert.equal(changfan.potentialRate, 3.3);
  assert.equal(changfan.conditionalUpside.kind, 'designated');
  assert.match(changfan.conditionsText, /長汎/);
  // 山富直營為2027指定旅行社（正向測例）；雄獅亦在清單，燦星已退出
  assert.equal(q('山富直營', '旅遊訂房').reward, 165);
  assert.equal(q('山富旅遊', '旅遊訂房').rule.plan, '趣旅行');
  assert.equal(q('雄獅旅遊', '旅遊訂房').reward, 165);
  assert.equal(q('燦星旅遊', '旅遊訂房').reward, 15);
  // 2026長汎仍在指定清單
  assert.equal(q('長汎旅行社', '旅遊訂房', '2026-12-31').reward, 165);
  // 指定平台/交通保留，排除項目保留
  assert.equal(q('Agoda', '旅遊訂房').reward, 165);
  assert.equal(q('KKday', '旅遊訂房').reward, 165);
  assert.equal(q('Uber', '交通').reward, 165);
  assert.equal(q('Uber 機場接送', '交通').reward, 15);
  assert.equal(q('iRent 長租', '交通').reward, 15);
  // 無關鍵字的類別查詢：不假設指定通路，僅一般費率＋條件式提示
  const generic = q('', '旅遊訂房');
  assert.equal(generic.rate, 0.3);
  assert.equal(generic.potentialRate, 3.3);
  assert.equal(generic.conditionalUpside.kind, 'designated');
  assert.notEqual(generic.difficulty, '需達標');
  // 同類掃描：樂饗購百貨/藥妝/外送、玩數位網購皆限指定商家；餐飲類別通用
  assert.equal(q('大樹藥局', '藥妝', '2027-01-01', 1000).rate, 0.3);
  assert.equal(q('康是美', '藥妝', '2027-01-01', 1000).rate, 3.3);
  assert.equal(q('新光三越', '百貨', '2027-01-01', 1000).rate, 3.3);
  assert.equal(q('foodomo', '外送', '2027-01-01', 1000).rate, 0.3);
  assert.equal(q('Uber Eats', '外送', '2027-01-01', 1000).rate, 3.3);
  assert.equal(q('享鴨', '餐飲', '2027-01-01', 1000).rate, 3.3);
  assert.equal(q('東森購物', '網購', '2027-01-01', 1000).rate, 0.3);
  assert.equal(q('蝦皮', '網購', '2027-01-01', 1000).rate, 3.3);
  assert.equal(q('', '網購', '2027-01-01', 1000).potentialRate, 3.3);
});

test('foodpanda效期拆分：12/17~12/31加碼關閉僅1%，2027上半年新活動接續', () => {
  const owned = (amount, date) =>
    E.rankCards(DATA, ['ctbc-foodpanda'], foodpandaPurchase(amount, date)).owned[0];
  // 矩陣：12/16加碼中、12/17與12/31關閉僅基本1%、2027/1/1新活動
  const matrix = { '2026-12-16': [6, 14, 25, 250], '2026-12-17': [3, 3, 5, 50],
    '2026-12-31': [3, 3, 5, 50], '2027-01-01': [6, 14, 25, 250] };
  for (const [date, rewards] of Object.entries(matrix)) {
    [287, 288, 500, 5000].forEach((amount, i) =>
      assert.equal(owned(amount, date).reward, rewards[i], date + ' NT$' + amount));
  }
  assert.match(owned(500, '2026-12-17').conditionsText, /關閉foodpanda平台加碼/);
  assert.match(owned(500, '2026-12-16').conditionsText, /12\/23前入帳/);
  assert.match(owned(500, '2027-01-01').conditionsText, /2027\/1\/1~6\/30/);
  assert.equal(owned(500, '2027-01-01').prerequisite.chipText, '須綁定有效 pandapay 才能入帳至錢包');
  assert.equal(owned(500, '2027-01-01').expired, false);
});

test('Richart天天刷指定商家：LINEGO+LINE Pay例外、非指定停車不加碼', () => {
  const q = (keyword, payment, category) => ({ keyword, category: category || '交通',
    payment, amount: 1000, country: 'TW', currency: 'TWD', date: '2027-01-01' });
  const owned = (kw, pay, cat) => E.rankCards(DATA, ['taishin-richart'], q(kw, pay, cat)).owned[0];
  const linego = owned('LINEGO', 'LINE Pay');
  assert.equal(linego.rule.plan, '天天刷');
  assert.equal(linego.reward, 33);
  assert.equal(owned('LINE GO', 'LINE Pay').reward, 33);
  // 非指定停車場不因交通類別加碼
  const parking = owned('嘟嘟房停車場', '實體刷卡');
  assert.equal(parking.reward, 3);
  assert.equal(parking.rate, 0.3);
  assert.equal(parking.conditionalUpside.kind, 'designated');
  // 正向對照與排除
  assert.equal(owned('高鐵官方購票', '實體刷卡').reward, 33);
  assert.equal(owned('Uber', '實體刷卡').reward, 33);
  assert.equal(owned('Uber 機場接送', '實體刷卡').reward, 3);
  // LINE Pay例外不放寬其他通路：Uber+LINE Pay只剩Pay著刷2.3%
  const uberLine = owned('Uber', 'LINE Pay');
  assert.equal(uberLine.rule.plan, 'Pay著刷');
  assert.equal(uberLine.reward, 23);
  // 暫依站內「實體卡不予回饋」估 0。原測試期待 3 元，待官方條款釐清。
  const family = owned('全家', '實體刷卡', '超商');
  assert.equal(family.reward, 0);
  assert.equal(family.zeroReward, true);
  assert.match(family.zeroRewardNote, /實體卡/);
  assert.equal(family.bestEligible, false);
  assert.equal(owned('全家', '台新Pay', '超商').reward, 38);
  assert.equal(owned('中油直營', '實體刷卡', '加油').reward, 33);
  assert.equal(owned('寶雅', '實體刷卡', '藥妝').reward, 33);
});

test('已停止新申辦卡不進申辦推薦與組合推薦，既有持卡仍可查', () => {
  const q = { keyword: '', category: '一般消費', payment: '實體刷卡', amount: 1000, country: 'TW', currency: 'TWD', date: '2026-12-18' };
  const rec = E.rankCards(DATA, [], q).recommended;
  assert.ok(!rec.some((r) => r.card.id === 'ctbc-lol'));
  const owned = E.rankCards(DATA, ['ctbc-lol'], q).owned;
  assert.equal(owned.length, 1);
  assert.equal(owned[0].reward, 10);
  const pf = E.portfolioAnalysis(DATA, [], 1000, '2026-12-18');
  assert.ok(!pf.recommendations.some((r) => r.card.id === 'ctbc-lol'));
});

test('站名加停車不命中高鐵購票加碼', () => {
  const q = (keyword) => ({ keyword, category: '交通', payment: '實體刷卡', amount: 1000, country: 'TW', currency: 'TWD', date: '2027-01-04', channel: 'store' });
  const richart = (kw) => E.rankCards(DATA, ['taishin-richart'], q(kw)).owned[0];
  assert.equal(richart('嘟嘟房停車場').reward, 3);
  assert.equal(richart('高鐵桃園站嘟嘟房').reward, 3);
  assert.equal(richart('高鐵桃園站停車場').reward, 3);
  assert.equal(richart('高鐵官方購票').reward, 33);
  const cube = (kw) => E.rankCards(DATA, ['cathay-cube'], q(kw)).owned[0];
  assert.equal(cube('高鐵桃園站停車場').reward, 3);
  assert.equal(cube('高鐵官方購票').reward, 33);
});

test('受理判斷：好市多門市與官網只接受富邦 Costco 聯名卡', () => {
  const q = (o) => ({ keyword: '好市多', category: '超市量販', payment: '實體刷卡',
    amount: 10000, country: 'TW', currency: 'TWD', date: '2027-01-01', channel: 'store', ...o });
  const store = E.rankCards(DATA, ['ctbc-foodpanda', 'taishin-richart'], q({}));
  assert.ok(store.owned.every((r) => r.reward === 0 && r.acceptance.accepted === false));
  assert.match(store.acceptance.message, /已登錄的卡片無法在此刷卡/);
  assert.deepEqual(store.recommended.map((r) => r.card.id), ['fubon-costco']);
  assert.equal(E.rankCards(DATA, ['fubon-costco'], q({ keyword: 'ＣＯＳＴＣＯ' })).owned[0].reward, 200);
  const online = E.rankCards(DATA, ['ctbc-foodpanda'], q({ keyword: '好市多官網', category: '網購', channel: 'online' }));
  assert.equal(online.owned[0].acceptance.accepted, false);
  assert.deepEqual(online.recommended.map((r) => r.card.id), ['fubon-costco']);
  assert.equal(E.rankCards(DATA, ['fubon-costco'], q({ keyword: '好市多官網', category: '網購', channel: 'online' })).owned[0].reward, 300);
  // 加油站不套門市／官網過濾；家樂福線上不被一起過濾
  assert.equal(E.rankCards(DATA, ['ctbc-foodpanda'], q({ keyword: '好市多加油站', category: '加油' })).owned[0].acceptance.accepted, true);
  const carrefour = E.rankCards(DATA, ['ctbc-foodpanda'], q({ keyword: '家樂福線上', category: '網購', channel: 'online', amount: 1000 }));
  assert.equal(carrefour.owned[0].acceptance.accepted, true);
  assert.ok(carrefour.owned[0].reward > 0);
});

test('受理判斷：日本實體門市台灣 LINE Pay 不列排行，PayPay 與實體卡保留', () => {
  const q = (o) => ({ keyword: '日本 Blue Bottle 博多', category: '餐飲', payment: 'LINE Pay',
    amount: 1000, country: 'JP', currency: 'JPY', date: '2027-02-12', channel: 'store', ...o });
  const blocked = E.rankCards(DATA, ['taishin-richart'], q({}));
  assert.equal(blocked.owned[0].acceptance.kind, 'payment-region');
  assert.equal(blocked.owned[0].reward, 0);
  assert.equal(blocked.recommended.length, 0);
  assert.equal(blocked.acceptance.hideRanking, true);
  assert.match(blocked.acceptance.message, /改選/);
  // 未登錄任何卡時也要提示改選並隱藏排行，不能只剩空清單
  const noOwned = E.rankCards(DATA, [], q({}));
  assert.equal(noOwned.recommended.length, 0);
  assert.equal(noOwned.acceptance.hideRanking, true);
  assert.match(noOwned.acceptance.message, /改選實體刷卡、PayPay/);
  assert.ok(E.rankCards(DATA, ['taishin-richart'], q({ payment: 'PayPay' })).recommended.length > 0);
  assert.ok(E.rankCards(DATA, ['taishin-richart'], q({ payment: '實體刷卡' })).recommended.length > 0);
  // 台灣 LINEGO＋LINE Pay 不受影響
  const linego = E.rankCards(DATA, ['taishin-richart'], { keyword: 'LINEGO', category: '交通',
    payment: 'LINE Pay', amount: 1000, country: 'TW', currency: 'TWD', date: '2027-01-01' });
  assert.equal(linego.owned[0].reward, 33);
});

test('受理判斷：台新 Pay 限台新卡，台灣 Pay 不套此限制', () => {
  const q = (o) => ({ keyword: '7-ELEVEN', category: '超商', payment: '台新Pay',
    amount: 1000, country: 'TW', currency: 'TWD', date: '2027-01-04', channel: 'store', ...o });
  for (const keyword of ['7-ELEVEN', '全家']) {
    const r = E.rankCards(DATA, ['ctbc-foodpanda'], q({ keyword }));
    assert.equal(r.owned[0].acceptance.short, '不支援綁定台新 Pay');
    assert.equal(r.owned[0].reward, 0);
    assert.ok(!r.recommended.some((x) => x.card.bank !== '台新銀行'));
    assert.match(r.acceptance.message, /改選其他付款方式/);
  }
  assert.equal(E.rankCards(DATA, ['taishin-richart'], q({})).owned[0].reward, 38);
  assert.equal(E.rankCards(DATA, ['taishin-richart'], q({ payment: 'LINE Pay' })).owned[0].reward, 0);
  const twPay = E.rankCards(DATA, ['ctbc-foodpanda'], q({ payment: '台灣Pay' }));
  assert.equal(twPay.owned[0].acceptance.accepted, true);
  // 台灣Pay 本身可綁，但中信不回饋交易排除便利商店消費，回饋為 0
  assert.equal(twPay.owned[0].reward, 0);
});

test('iLEO 台灣Pay QR 掃碼：確認後計入、未確認僅基本，跨年不標到期', () => {
  const q = (o) => ({ keyword: '', category: '一般消費', payment: '台灣Pay',
    amount: 100, country: 'TW', currency: 'TWD', date: '2026-12-31', ...o });
  for (const date of ['2026-12-31', '2027-01-01']) {
    const unconfirmed = E.rankCards(DATA, ['first-ileo'], q({ date })).owned[0];
    assert.equal(unconfirmed.reward, 1);
    assert.ok(!unconfirmed.pendingNotes.some((n) => n.includes('已到期')));
    const option = unconfirmed.claimOptions.find((o) => o.kind === 'activity');
    assert.ok(option && option.checked === null);
    const confirmed = E.rankCards(DATA, ['first-ileo'],
      q({ date, activityClaims: { [option.key]: true } })).owned[0];
    assert.equal(confirmed.reward, 3); // 基本 NT$1＋掃碼 NT$2，分開捨去
  }
  const big = E.rankCards(DATA, ['first-ileo'], q({ amount: 1000 })).owned[0];
  assert.equal(big.reward, 15); // 未確認掃碼：基本＋指定支付 1.5%
  const key = big.claimOptions.find((o) => o.kind === 'activity').key;
  assert.equal(E.rankCards(DATA, ['first-ileo'],
    q({ amount: 1000, activityClaims: { [key]: true } })).owned[0].reward, 30);
});

test('iLEO 跨年滿千：2027上半年指定支付加碼續辦，掃碼確認後 3%', () => {
  const q = (o) => ({ keyword: '', category: '一般消費', payment: '台灣Pay',
    amount: 1000, country: 'TW', currency: 'TWD', date: '2027-01-01', channel: 'store', ...o });
  // 2027/1/1 未確認掃碼：基本0.5%＋滿千1%（官網2027上半年續辦）
  const unconfirmed = E.rankCards(DATA, ['first-ileo'], q({})).owned[0];
  assert.equal(unconfirmed.reward, 15);
  const key = unconfirmed.claimOptions.find((o) => o.kind === 'activity').key;
  // 確認 QR 掃碼：基本0.5%＋滿千1%＋掃碼1.5%＝3%，NT$30
  const confirmed = E.rankCards(DATA, ['first-ileo'],
    q({ activityClaims: { [key]: true } })).owned[0];
  assert.equal(confirmed.reward, 30);
  assert.equal(confirmed.rate, 3);
  // 2026 年內維持含滿千合計 3%
  const before = E.rankCards(DATA, ['first-ileo'], q({ date: '2026-12-31' })).owned[0];
  assert.equal(before.reward, 15);
  assert.equal(E.rankCards(DATA, ['first-ileo'],
    q({ date: '2026-12-31', activityClaims: { [key]: true } })).owned[0].reward, 30);
  // 指定支付其他付款工具2027上半年同享滿千加碼（LINE Pay另含指定通路加碼合計3%）
  for (const payment of ['LINE Pay', 'Apple Pay']) {
    assert.equal(E.rankCards(DATA, ['first-ileo'], q({ payment })).owned[0].reward,
      payment === 'LINE Pay' ? 30 : 15);
    assert.equal(E.rankCards(DATA, ['first-ileo'],
      q({ payment, date: '2026-12-31' })).owned[0].reward, 15);
  }
});

test('好市多未選交易型態：富邦條件式說明不計入，他行仍不受理', () => {
  const q = (o) => ({ keyword: 'Costco', category: '超市量販', payment: 'Apple Pay',
    amount: 1000, country: 'TW', currency: 'TWD', date: '2027-01-01', ...o });
  const r = E.rankCards(DATA, ['fubon-costco', 'ctbc-foodpanda'], q({}));
  const fubon = r.owned.find((x) => x.card.id === 'fubon-costco');
  assert.equal(fubon.reward, 0); // 不得直接估門市 2%（NT$20）
  assert.equal(fubon.channelUnknown, true);
  assert.equal(fubon.bestEligible, false);
  assert.match(fubon.pendingNotes.join(' '), /門市 2%.*官網 3%.*不計入預估與排名/);
  assert.ok(!r.recommended.some((x) => x.card.id === 'fubon-costco'));
  const other = r.owned.find((x) => x.card.id === 'ctbc-foodpanda');
  assert.equal(other.acceptance.accepted, false);
  assert.match(other.acceptance.message, /門市／官網/);
  // 未登錄時也不推薦富邦（無可計入預估）
  assert.equal(E.rankCards(DATA, [], q({})).recommended.length, 0);
  // 明示型態保留：channel 門市 2%、官網關鍵字 3%、門市關鍵字 2%
  assert.equal(E.rankCards(DATA, ['fubon-costco'], q({ channel: 'store' })).owned[0].reward, 20);
  assert.equal(E.rankCards(DATA, ['fubon-costco'], q({ keyword: '好市多官網' })).owned[0].reward, 30);
  assert.equal(E.rankCards(DATA, ['fubon-costco'], q({ keyword: '好市多門市' })).owned[0].reward, 20);
  // 加油站不過濾、家樂福正常
  assert.equal(E.rankCards(DATA, ['ctbc-foodpanda'],
    q({ keyword: '好市多加油站', category: '加油', amount: 10000 })).owned[0].acceptance.accepted, true);
  assert.ok(E.rankCards(DATA, ['ctbc-foodpanda'],
    q({ keyword: '家樂福線上', category: '網購', channel: 'online' })).owned[0].reward > 0);
});

test('日本 LINE Pay 通路留白不排名，明示網購不擴大禁用', () => {
  const q = (o) => ({ keyword: '日本 Blue Bottle 博多', category: '餐飲', payment: 'LINE Pay',
    amount: 1000, country: 'JP', currency: 'JPY', date: '2027-02-12', ...o });
  for (const o of [{}, { channel: 'store' }]) {
    const r = E.rankCards(DATA, [], q(o));
    assert.equal(r.recommended.length, 0);
    assert.equal(r.acceptance.hideRanking, true);
    assert.match(r.acceptance.message, /改選實體刷卡、PayPay/);
  }
  const owned = E.rankCards(DATA, ['hsbc-traveler'], q({}));
  assert.equal(owned.owned[0].acceptance.accepted, false);
  // 明示網路購物維持現行（可排名）；PayPay 與實體刷卡保留
  assert.ok(E.rankCards(DATA, [], q({ channel: 'online' })).recommended.length > 0);
  assert.ok(E.rankCards(DATA, [], q({ payment: 'PayPay' })).recommended.length > 0);
  assert.ok(E.rankCards(DATA, [], q({ payment: '實體刷卡' })).recommended.length > 0);
  // 台灣 LINEGO+LINE Pay Richart 33 保留
  const tw = E.rankCards(DATA, ['taishin-richart'], { keyword: 'LINEGO', category: '交通',
    payment: 'LINE Pay', amount: 1000, country: 'TW', currency: 'TWD', date: '2027-01-04', channel: 'online' });
  assert.equal(tw.owned[0].reward, 33);
});

test('UniCard 百大指定：Uber Eats/foodpanda/momo 簡單選 3%，2027上半年延長', () => {
  const q = (o) => ({ keyword: 'Uber Eats', category: '外送', payment: '實體刷卡',
    amount: 1000, country: 'TW', currency: 'TWD', date: '2026-12-31', channel: 'online', ...o });
  for (const o of [{}, { keyword: 'foodpanda' }, { keyword: 'momo', category: '網購' }]) {
    const r = E.rankCards(DATA, ['esun-unicard'], q(o)).owned[0];
    assert.equal(r.reward, 30);
    assert.equal(r.rate, 3);
    assert.equal(r.conditionalEstimate, true); // 帳單e化+自扣前提未確認，條件估算
    assert.equal(r.bestEligible, false);
    assert.doesNotMatch(r.designatedHint || '', /指定名單待確認/);
  }
  // 第三方支付不認列指定通路：LINE Pay 僅一般消費
  assert.equal(E.rankCards(DATA, ['esun-unicard'], q({ payment: 'LINE Pay' })).owned[0].reward, 10);
  // 2027上半年名單延長至6/30：簡單選維持3%；2027/7/1起僅基本1%
  const next = E.rankCards(DATA, ['esun-unicard'], q({ date: '2027-01-01' })).owned[0];
  assert.equal(next.reward, 30);
  assert.equal(E.rankCards(DATA, ['esun-unicard'], q({ date: '2027-06-30' })).owned[0].reward, 30);
  assert.equal(E.rankCards(DATA, ['esun-unicard'], q({ date: '2027-07-01' })).owned[0].reward, 10);
  // 加碼上限只套加碼：NT$100,000 簡單選 = 基本1,000 + 加碼上限1,000
  assert.equal(E.rankCards(DATA, ['esun-unicard'], q({ amount: 100000 })).owned[0].reward, 2000);
});

test('CUBE 固定回饋：海外實體2.5%限門市，網購與未選型態走一般1.2%', () => {
  const q = (o) => ({ keyword: '日本未列名書店官網', category: '網購', payment: '實體刷卡',
    amount: 1000, country: 'JP', currency: 'JPY', date: '2027-02-12', channel: 'online', ...o });
  const online = E.rankCards(DATA, ['cathay-cube'], q({})).owned[0];
  assert.equal(online.rule.plan, '固定回饋');
  assert.equal(online.rate, 1.2);
  assert.equal(online.reward, 12);
  assert.equal(online.netReward, -3);
  // 未選型態：不預設實體2.5%，只計一般1.2%並提示選型態
  const unknown = E.rankCards(DATA, ['cathay-cube'],
    q({ keyword: '日本未列名書店', category: '一般消費', channel: undefined })).owned[0];
  assert.equal(unknown.reward, 12);
  assert.match(unknown.pendingNotes.join(' '), /請選擇實體門市或網路購物/);
  // 海外實體門市保留2.5%
  const store = E.rankCards(DATA, ['cathay-cube'],
    q({ keyword: '日本書店', category: '一般消費', channel: 'store', payment: '街口支付' })).owned[0];
  assert.equal(store.rate, 2.5);
  assert.equal(store.reward, 25);
  // 2026 年內同規則
  assert.equal(E.rankCards(DATA, ['cathay-cube'], q({ date: '2026-12-31' })).owned[0].reward, 12);
});

test('UniCard 蝦皮指定通路與 LINE Pay 行動支付配對、超商排除', () => {
  const q = (o) => ({ keyword: '蝦皮購物', category: '網購', payment: '實體刷卡', amount: 1000,
    country: 'TW', currency: 'TWD', date: '2026-12-31', channel: 'online', ...o });
  const uni = (o) => E.rankCards(DATA, ['esun-unicard'], q(o)).owned[0];
  // 蝦皮購物／Shopee 非跨境：簡單選 30 點
  assert.equal(uni({}).reward, 30);
  assert.equal(uni({ keyword: 'Shopee' }).reward, 30);
  // 跨境不命中、第三方支付不認列；2027上半年延長維持3%
  assert.equal(uni({ keyword: '蝦皮跨境' }).reward, 10);
  assert.equal(uni({ payment: 'LINE Pay' }).reward, 10);
  assert.equal(uni({ date: '2027-01-01' }).reward, 30);
  // LINE Pay 行動支付類配對：一般餐廳 30 點（條件估算），實體刷卡不誤套
  const dining = uni({ keyword: '台灣一般餐廳', category: '餐飲', payment: 'LINE Pay', channel: 'store' });
  assert.equal(dining.reward, 30);
  assert.equal(dining.conditionalEstimate, true);
  assert.match(dining.conditionsText, /連加\*|LINEPAY\*/);
  assert.equal(uni({ keyword: '台灣一般餐廳', category: '餐飲', channel: 'store' }).reward, 10);
  // 已加指定商家以 LINE Pay 付款仍只計基本（商家指定限實體卡/感應支付）
  assert.equal(uni({ keyword: 'Uber Eats', category: '外送', payment: 'LINE Pay' }).reward, 10);
  // 超商排除含基本：LINE Pay 與實體刷卡皆 0
  assert.equal(uni({ keyword: '7-ELEVEN', category: '超商', payment: 'LINE Pay', channel: 'store' }).reward, 0);
  assert.equal(uni({ keyword: '全家', category: '超商', payment: 'LINE Pay', channel: 'store' }).reward, 0);
  assert.equal(uni({ keyword: '7-ELEVEN', category: '超商', channel: 'store' }).reward, 0);
  // OPEN錢包獨立活動：名額未確認時基本亦排除、估 0 並呈現確認選項
  const openUn = uni({ keyword: '7-ELEVEN', category: '超商', payment: 'OPEN錢包', amount: 300, channel: 'store' });
  assert.equal(openUn.reward, 0);
  assert.equal(openUn.claimOptions.length, 1);
});

test('UniCard 週三玉山日排除全聯線上購，線上購一般回饋歸零', () => {
  const q = (o) => ({ keyword: '全聯線上購', category: '網購', payment: '全支付', amount: 1000,
    country: 'TW', currency: 'TWD', date: '2026-12-23', channel: 'online', ...o });
  const uni = (o) => E.rankCards(DATA, ['esun-unicard'], q(o)).owned[0];
  // 線上購：週三領券加碼不適用、一般回饋亦排除，且不出現已領券確認選項
  const online = uni({});
  assert.equal(online.reward, 0);
  assert.equal(online.claimOptions.length, 0);
  assert.match(online.zeroRewardNote, /全聯線上購/);
  assert.equal(uni({ payment: 'PX Pay' }).reward, 0);
  assert.equal(uni({ channel: undefined, category: '超市量販' }).reward, 0);
  assert.equal(uni({ keyword: '大全聯線上購' }).reward, 0);
  // 門市正例：全聯一般回饋排除，未領券估 0（僅領券條件式 100）；已領券固定 100 點
  const storeQ = q({ keyword: '全聯', category: '超市量販', channel: 'store' });
  const unclaimed = E.rankCards(DATA, ['esun-unicard'], storeQ).owned[0];
  assert.equal(unclaimed.reward, 0);
  assert.equal(unclaimed.claimOptions.length, 1);
  const claimed = withClaim('esun-unicard', 'coupon', storeQ);
  assert.equal(E.rankCards(DATA, ['esun-unicard'], claimed).owned[0].reward, 100);
});

test('Uber One 會員費不套叫車指定通路，叫車與外送保留', () => {
  const q = (o) => ({ keyword: 'Uber One 會員費', category: '一般消費', payment: '實體刷卡',
    amount: 1990, country: 'TW', currency: 'TWD', date: '2027-01-04', channel: 'online', ...o });
  const cube = (o) => E.rankCards(DATA, ['cathay-cube'], q(o)).owned[0];
  // 會員費回到一般回饋（固定回饋 1.2%），不再是趣旅行 3.3% 的 66 點
  const fee = cube({});
  assert.equal(fee.rule.plan, '固定回饋');
  assert.equal(fee.reward, 24);
  assert.notEqual(cube({ category: '影音訂閱' }).rule.rate, 3.3);
  assert.equal(cube({ keyword: 'Uber 訂閱', category: '交通' }).reward, 6);
  // Richart 天天刷同類誤套一併排除
  assert.equal(E.rankCards(DATA, ['taishin-richart'], q({})).owned[0].reward, 5);
  // 正例：Uber 叫車仍 3.3%，Uber Eats 外送判斷不誤傷
  assert.equal(cube({ keyword: 'Uber', category: '交通', amount: 1000 }).reward, 33);
  assert.equal(cube({ keyword: 'Uber Eats', category: '外送', amount: 1000 }).reward, 33);
  assert.equal(E.rankCards(DATA, ['taishin-richart'],
    q({ keyword: 'Uber', category: '交通', amount: 1000 })).owned[0].reward, 33);
});

test('彈出選單焦點陷阱與關閉還焦點（靜態檢查）', async () => {
  const { readFileSync } = await import('node:fs');
  const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
  // 國家選單：開啟記住觸發按鈕、Tab 陷阱、關閉還焦點
  assert.match(app, /sheetReturnFocus = trigger \|\| document\.activeElement/);
  assert.match(app, /wrap\.addEventListener\('keydown', \(e\) => trapTab\(e, wrap\)\)/);
  assert.match(app, /sheetReturnFocus\.focus\(\)/);
  assert.match(app, /\}, e\.currentTarget\);/);
  // Esc 優先關選單、抽屜同樣陷阱與還焦點
  assert.match(app, /if \(document\.getElementById\('sheetWrap'\)\) closeSheet\(\);/);
  assert.match(app, /trapTab\(e, drawer\)/);
  assert.match(app, /drawer\.contains\(document\.activeElement\)\) menuBtn\.focus\(\)/);
});

test('UniCard 全聯全電商/PX GO 與非週三門市全支付一般回饋歸零', () => {
  const q = (o) => ({ keyword: '全聯全電商', category: '網購', payment: '全支付', amount: 1000,
    country: 'TW', currency: 'TWD', date: '2026-12-23', channel: 'online', ...o });
  const uni = (o) => E.rankCards(DATA, ['esun-unicard'], q(o)).owned[0];
  // 線上別名全歸零、不出現週三券選項
  for (const kw of ['全聯全電商', 'PX GO!', 'PXGo!', 'PX GO', '全電商', '大全聯全電商']) {
    const r = uni({ keyword: kw });
    assert.equal(r.reward, 0, kw);
    assert.equal(r.claimOptions.length, 0, kw);
  }
  assert.equal(uni({ keyword: 'PX GO!', payment: 'PX Pay' }).reward, 0);
  // 週四門市全支付/PX Pay：一般回饋排除歸零
  const thu = { keyword: '全聯', category: '超市量販', channel: 'store', date: '2026-12-24' };
  assert.equal(uni(thu).reward, 0);
  assert.equal(uni({ ...thu, payment: 'PX Pay' }).reward, 0);
  assert.equal(uni({ ...thu, keyword: '大全聯' }).reward, 0);
  // 週三門市：未領券 0＋領券選項；已領券 100，大額也不退回一般 1%
  const wed = { ...thu, date: '2026-12-23' };
  const wedUnclaimed = uni(wed);
  assert.equal(wedUnclaimed.reward, 0);
  assert.equal(wedUnclaimed.claimOptions.length, 1);
  const claimed = withClaim('esun-unicard', 'coupon', q(wed));
  assert.equal(E.rankCards(DATA, ['esun-unicard'], claimed).owned[0].reward, 100);
  const claimedBig = withClaim('esun-unicard', 'coupon', q({ ...wed, amount: 20000 }));
  assert.equal(E.rankCards(DATA, ['esun-unicard'], claimedBig).owned[0].reward, 100);
  // 大全聯週三已領券同 100；OPEN錢包超商活動不誤殺
  const daClaimed = withClaim('esun-unicard', 'coupon', q({ ...wed, keyword: '大全聯' }));
  assert.equal(E.rankCards(DATA, ['esun-unicard'], daClaimed).owned[0].reward, 100);
  assert.equal(uni({ keyword: '7-ELEVEN', category: '超商', payment: 'OPEN錢包', amount: 300, channel: 'store' }).reward, 0);
});

test('CUBE 玩數位票券儲值、樂饗購店中櫃排除與台塑購物網', () => {
  const q = (keyword, category, channel, payment = '實體刷卡') => E.rankCards(DATA, ['cathay-cube'],
    { keyword, category, payment, amount: 1000, country: 'TW', currency: 'TWD', date: '2027-01-04', channel }).owned[0];
  assert.equal(q('PChome 電子票券', '網購', 'online').reward, 3);
  assert.equal(q('PChome 儲值', '網購', 'online').reward, 3);
  assert.equal(q('蝦皮電子票券', '網購', 'online').reward, 3);
  assert.equal(q('momo儲值金', '網購', 'online').reward, 3);
  assert.equal(q('PChome', '網購', 'online').reward, 33);
  assert.equal(q('台北101 Apple Store', '百貨', 'store').reward, 3);
  assert.equal(q('統一時代台北店 DREAM PLAZA', '百貨', 'store').reward, 3);
  assert.equal(q('新光三越 UNIQLO', '百貨', 'store').reward, 3);
  assert.equal(q('台北101', '百貨', 'store').reward, 33);
  assert.equal(q('統一時代百貨', '百貨', 'store').reward, 33);
  assert.equal(q('台塑購物網', '網購', 'online').reward, 20);
  assert.equal(q('台塑購物網', '網購', 'online', 'LINE Pay').reward, 3);
  assert.equal(q('台塑購物網儲值', '網購', 'online').reward, 3);
  assert.equal(q('台塑石油', '加油', 'store').reward, 20);
});

test('路由切換關閉彈出選單與抽屜（靜態檢查）', async () => {
  const { readFileSync } = await import('node:fs');
  const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
  // route() 開頭先關國家選單（不還焦點）與抽屜，再渲染新頁
  const routeBody = app.slice(app.indexOf('function route()'));
  assert.match(routeBody, /closeSheet\(false\);\s*\n\s*if \(drawer\.classList\.contains\('open'\)\) setDrawer\(false, false\);/);
  assert.ok(routeBody.indexOf('closeSheet(false)') < routeBody.indexOf('handleImportHash'),
    '關彈出層須在路由渲染之前');
  // hashchange 綁 route，上一頁／前進／點連結切頁都涵蓋
  assert.match(app, /window\.addEventListener\('hashchange', route\)/);
  // 抽屜關閉可略過還焦點，既有 Esc／點按還焦點行為保留
  assert.match(app, /function setDrawer\(open, restoreFocus = true\)/);
  assert.match(app, /restoreFocus && drawer\.contains\(document\.activeElement\)\) menuBtn\.focus\(\)/);
});
