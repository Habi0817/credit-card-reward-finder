import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const DATA = require('../js/data.js');
const E = require('../js/engine.js');

const q = (o) => ({ keyword: '一般商店', category: '一般消費', payment: '實體刷卡',
  amount: 10000, country: 'TW', currency: 'TWD', date: '2027-01-04', channel: 'store', ...o });
const owned = (id, o) => E.rankCards(DATA, [id], q(o)).owned[0];

// 1. Richart 2027Q1 券領取時間精確化
test('Richart 券領取日期/限量/入帳期限文字', () => {
  const card = DATA.cards.find((c) => c.id === 'taishin-richart');
  const rule = card.rules.find((r) => r.plan === 'Pay著刷' && r.validFrom === '2027-01-01');
  assert.match(rule.coupon.claim, /2月券2027\/1\/29、3月券2027\/2\/26上午10:00/);
  assert.match(rule.coupon.claim, /250,000張/);
  assert.match(rule.coupon.claim, /2\/15.*3\/15.*4\/15/);
  assert.doesNotMatch(rule.coupon.claim, /前月月底/);
});

// 2+7+10+15. UniCard 百大補齊、代售排除、國外實體
test('UniCard 酷澎跨境/Uber/高鐵簡單選3%，蝦皮跨境與代售票券僅基本', () => {
  const at = (keyword, category) => owned('esun-unicard',
    { keyword, category, channel: 'online', amount: 1000 }).reward;
  assert.equal(at('酷澎火箭跨境', '網購'), 30);
  assert.equal(at('Uber 一般乘車', '交通'), 30);
  assert.equal(at('高鐵車票', '交通'), 30);
  assert.equal(at('蝦皮購物', '網購'), 30);
  assert.equal(at('蝦皮跨境', '網購'), 10);
  assert.equal(at('威秀影城官方App電影票', '網購'), 30);
  assert.equal(at('PChome 24h購物 威秀影城電影票', '網購'), 10);
  // 百大其他類別同批建入
  assert.equal(at('新光三越', '百貨'), 30);
  assert.equal(at('康是美', '藥妝'), 30);
  assert.equal(at('Agoda', '旅遊訂房'), 30);
  assert.equal(at('淘寶', '網購'), 30);
});

test('UniCard 國外實體簡單選：日美3%、英法德義僅加碼2%、網購與台幣請款不加碼', () => {
  assert.equal(owned('esun-unicard', { category: '日本消費', country: 'JP', currency: 'JPY' }).reward, 300);
  assert.equal(owned('esun-unicard', { category: '海外消費', country: 'US', currency: 'USD' }).reward, 300);
  assert.equal(owned('esun-unicard', { category: '日本消費', country: 'JP', currency: 'JPY' }).netReward, 150);
  // 玉山FAQ：英/法/德/義僅百大加碼2%，無基本1%
  assert.equal(owned('esun-unicard', { category: '海外消費', country: 'DE', currency: 'EUR' }).reward, 200);
  assert.equal(owned('esun-unicard', { category: '海外消費', country: 'GB', currency: 'GBP' }).reward, 200);
  assert.equal(owned('esun-unicard', { category: '網購', country: 'JP', currency: 'JPY', channel: 'online' }).reward, 100);
  assert.equal(owned('esun-unicard', { category: '日本消費', country: 'JP', currency: 'TWD' }).reward, 100);
  // 加碼月上限1,000點：NT$100,000 日幣實體 = 基本1,000+加碼封頂1,000
  assert.equal(owned('esun-unicard', { category: '日本消費', country: 'JP', currency: 'JPY', amount: 100000 }).reward, 2000);
});

// 3+4+8. LINE Bank
test('LINE Bank 排除醫療/電信/稅款/全聯，Blizzard海外指定5.5%，國外台幣請款1%', () => {
  for (const kw of ['臺大醫院醫療費', '中華電信電信費', '綜合所得稅']) {
    assert.equal(owned('ubot-line-bank', { keyword: kw }).reward, 0, kw);
  }
  assert.equal(owned('ubot-line-bank', { keyword: '全聯', category: '超市量販' }).reward, 0);
  assert.equal(owned('ubot-line-bank', {}).reward, 100);
  const bliz = owned('ubot-line-bank',
    { keyword: 'Blizzard', category: '網購', channel: 'online', country: 'US', currency: 'USD' });
  assert.equal(bliz.reward, 550);
  assert.equal(owned('ubot-line-bank', { category: '日本消費', country: 'JP', currency: 'TWD' }).reward, 100);
  assert.equal(owned('ubot-line-bank', { category: '日本消費', country: 'JP', currency: 'TWD' }).netReward, -50);
  assert.equal(owned('ubot-line-bank', { category: '日本消費', country: 'JP', currency: 'JPY' }).reward, 250);
  assert.equal(owned('ubot-line-bank', { category: '海外消費', country: 'DE', currency: 'EUR' }).netReward, -150);
});

// 5. 聯邦 TikTok 跨年排除
test('聯邦三卡 TikTok/抖音 2027/1/1起歸零，2026維持', () => {
  for (const id of ['ubot-laidian', 'ubot-jiho', 'ubot-line-bank']) {
    assert.equal(owned(id, { keyword: 'TikTok', category: '網購', channel: 'online', date: '2027-01-01' }).reward, 0, id);
    assert.equal(owned(id, { keyword: '抖音', category: '網購', channel: 'online', date: '2027-01-01' }).reward, 0, id);
  }
  assert.equal(owned('ubot-line-bank',
    { keyword: 'TikTok', category: '網購', channel: 'online', country: 'US', currency: 'USD', date: '2027-01-01' }).reward, 0);
  assert.equal(owned('ubot-line-bank',
    { keyword: 'TikTok', category: '網購', channel: 'online', date: '2026-12-31' }).reward, 100);
});

// 6+15. 玉山三卡排除與歐洲實體
test('玉山三卡醫療費/查定稅款/政府規費歸零；Pi歐洲實體排除、U Bear例外', () => {
  for (const id of ['esun-unicard', 'esun-ubear', 'esun-pi']) {
    for (const kw of ['臺大醫院醫療費', '綜合所得稅查定稅款', '政府規費']) {
      assert.equal(owned(id, { keyword: kw }).reward, 0, id + kw);
    }
  }
  assert.equal(owned('esun-pi', { category: '海外消費', country: 'GB', currency: 'GBP' }).netReward, -150);
  assert.equal(owned('esun-pi', { category: '海外消費', country: 'DE', currency: 'EUR' }).reward, 0);
  assert.equal(owned('esun-pi', { category: '網購', country: 'GB', currency: 'GBP', channel: 'online' }).reward, 100);
  assert.equal(owned('esun-ubear', { category: '海外消費', country: 'GB', currency: 'GBP' }).reward, 100);
});

// 9+13. 吉鶴歐洲排除與2027日本/國內
test('吉鶴歐洲實體歸零、網購保留、賴點歐洲3%不排除；2027日本與國內自扣加碼', () => {
  assert.equal(owned('ubot-jiho', { category: '海外消費', country: 'DE', currency: 'EUR', date: '2026-12-26' }).netReward, -150);
  assert.equal(owned('ubot-jiho', { category: '海外消費', country: 'GB', currency: 'GBP', date: '2026-12-26' }).reward, 0);
  assert.equal(owned('ubot-jiho', { category: '網購', country: 'DE', currency: 'EUR', channel: 'online', date: '2026-12-26' }).reward, 100);
  assert.equal(owned('ubot-laidian', { category: '海外消費', country: 'DE', currency: 'EUR', date: '2026-12-26' }).reward, 300);
  const jp = owned('ubot-jiho', { category: '日本消費', country: 'JP', currency: 'JPY' });
  assert.equal(jp.reward, 350); // 2.5%基本＋自扣登錄1%條件估算
  assert.equal(jp.netReward, 200);
  assert.equal(jp.conditionalEstimate, true);
  assert.equal(jp.bestEligible, false);
  assert.equal(owned('ubot-jiho', { category: '網購', country: 'JP', currency: 'JPY', channel: 'online' }).reward, 250);
  assert.equal(owned('ubot-jiho', {}).reward, 200); // 國內1%＋自扣1%條件估算
});

// 11. foodpanda 不回饋 2026/2027
test('foodpanda 醫療/稅/電信/超商/全聯/歐洲實體歸零，普通商店1%維持', () => {
  for (const date of ['2026-12-26', '2027-01-04']) {
    assert.equal(owned('ctbc-foodpanda', { keyword: '臺大醫院醫療費', date }).reward, 0, date);
    assert.equal(owned('ctbc-foodpanda', { keyword: '綜合所得稅', date }).reward, 0, date);
    assert.equal(owned('ctbc-foodpanda', { keyword: '中華電信電信費', date }).reward, 0, date);
    assert.equal(owned('ctbc-foodpanda', { keyword: '7-ELEVEN', category: '超商', date }).reward, 0, date);
    assert.equal(owned('ctbc-foodpanda', { keyword: '全聯', category: '超市量販', date }).reward, 0, date);
    assert.equal(owned('ctbc-foodpanda',
      { category: '海外消費', country: 'DE', currency: 'EUR', date }).netReward, -150, date);
    assert.equal(owned('ctbc-foodpanda', { date }).reward, 100, date);
  }
});

// 12+14. Richart 繳稅、滙豐醫療/稅
test('Richart 查定稅款歸零，滙豐醫療費/所得稅歸零且不給最推薦', () => {
  assert.equal(owned('taishin-richart', { keyword: '綜合所得稅查定稅款', date: '2026-12-26' }).reward, 0);
  assert.equal(owned('taishin-richart', { keyword: '全聯', category: '超市量販' }).reward, 0);
  assert.ok(owned('taishin-richart', { date: '2026-12-26' }).reward > 0);
  for (const kw of ['臺大醫院醫療費', '綜合所得稅查定稅款']) {
    const r = owned('hsbc-cashback-signature', { keyword: kw });
    assert.equal(r.reward, 0, kw);
    assert.equal(r.bestEligible, false, kw);
  }
  assert.equal(owned('hsbc-cashback-signature', {}).reward, 122);
});

// DAWAY 2027 上半年延續（永豐官網 2026-12-27 核）
test('DAWAY 2027/1/1~6/30 LINE Pay國內2%、國外LINE Pay4%，7/1加碼待確認', () => {
  const card = DATA.cards.find((c) => c.id === 'sinopac-daway');
  assert.equal(card.benefitExpiry, '2027-06-30');
  for (const date of ['2026-12-31', '2027-01-01', '2027-06-30']) {
    assert.equal(owned('sinopac-daway', { payment: 'LINE Pay', date }).reward, 200, date);
  }
  assert.equal(owned('sinopac-daway', { payment: 'LINE Pay', date: '2027-07-01' }).reward, 50);
  assert.equal(owned('sinopac-daway', { payment: 'LINE Pay', country: 'US', currency: 'USD', category: '海外消費', channel: 'online' }).reward, 400);
  assert.equal(owned('sinopac-daway', { country: 'JP', currency: 'JPY', category: '日本消費' }).reward, 250);
  assert.equal(owned('sinopac-daway', {}).reward, 50);
});

// SPORT 2027/1/1 起停新申辦（永豐官網公告），既有權益至 2027/6/30
test('SPORT 停發日期感知：2026/12/31可推薦、2027/1/1申辦與組合停列、老持卡人照查', () => {
  const card = DATA.cards.find((c) => c.id === 'sinopac-sport');
  assert.equal(card.discontinuedFrom, '2027-01-01');
  assert.equal(card.benefitExpiry, '2027-06-30');
  assert.equal(E.isDiscontinued(card, '2026-12-31'), false);
  assert.equal(E.isDiscontinued(card, '2027-01-01'), true);
  const rec = (date) => E.rankCards(DATA, [], q({ payment: 'Apple Pay', amount: 5000, date }))
    .recommended.some((x) => x.card.id === 'sinopac-sport');
  assert.equal(rec('2026-12-31'), true);
  assert.equal(rec('2027-01-01'), false);
  const port = (date) => E.portfolioAnalysis(DATA, [], 1000, date)
    .recommendations.some((x) => x.card.id === 'sinopac-sport');
  assert.equal(port('2026-12-31'), true);
  assert.equal(port('2027-01-01'), false);
  // 老持卡人登錄查詢照常
  assert.equal(owned('sinopac-sport', { payment: 'Apple Pay', amount: 5000 }).reward, 250);
  assert.equal(owned('sinopac-sport', { payment: 'Apple Pay', amount: 5000, date: '2027-06-30' }).reward, 250);
});

// Chill刷2.0 2027/1/1~3/31 新名單（台新官網核）
test('Chill刷2.0 新增壽司郎/路易莎10%，饗饗/CAFE ACME移除，3/31邊界', () => {
  const at = (keyword, date) => owned('taishin-richart', { keyword, category: '餐飲', amount: 1000, date }).reward;
  assert.equal(at('壽司郎', '2026-12-31'), 33);
  assert.equal(at('壽司郎', '2027-01-01'), 100);
  assert.equal(at('壽司郎', '2027-03-31'), 100);
  assert.equal(at('壽司郎', '2027-04-01'), 33);
  assert.equal(at('路易莎咖啡', '2027-01-01'), 100);
  assert.equal(at('海底撈', '2027-01-01'), 100);
  assert.equal(at('饗饗', '2026-12-31'), 50);
  assert.equal(at('饗饗', '2027-01-01'), 33);
  assert.equal(at('CAFE ACME', '2026-12-31'), 100);
  assert.equal(at('CAFE ACME', '2027-01-01'), 33);
});

// 聯邦吉鶴/賴點繳稅等排除（聯邦一般消費定義）
test('吉鶴/賴點 稅款/醫療/電信/全聯/超商歸零，獨立活動保留', () => {
  for (const id of ['ubot-jiho', 'ubot-laidian']) {
    for (const date of ['2026-12-27', '2027-01-04']) {
      assert.equal(owned(id, { keyword: '綜合所得稅查定稅款', date }).reward, 0, id + date);
      assert.equal(owned(id, { keyword: '臺大醫院醫療費', date }).reward, 0, id + date);
      assert.equal(owned(id, { keyword: '中華電信電信費', date }).reward, 0, id + date);
      assert.equal(owned(id, { keyword: '全聯', category: '超市量販', date }).reward, 0, id + date);
      assert.equal(owned(id, { keyword: '7-ELEVEN', category: '超商', amount: 1000, date }).reward, 0, id + date);
    }
    // HiPay 萊爾富現折獨立活動不被超商排除誤殺
    assert.equal(owned(id, { keyword: '萊爾富', category: '超商', payment: 'HiPay', amount: 1000, date: '2026-12-27' }).reward, 50, id);
  }
  assert.equal(owned('ubot-jiho', { date: '2026-12-27' }).reward, 100);
  assert.equal(owned('ubot-laidian', {}).reward, 100);
});

// 玉山 U Bear/Pi 全聯與超商歸零（玉山公告），UniCard 同類掃描
test('U Bear/Pi/UniCard 全聯/超商/電信歸零，獨立活動保留', () => {
  for (const id of ['esun-ubear', 'esun-pi', 'esun-unicard']) {
    assert.equal(owned(id, { keyword: '全聯', category: '超市量販' }).reward, 0, id);
    assert.equal(owned(id, { keyword: '7-ELEVEN', category: '超商', amount: 1000 }).reward, 0, id);
    assert.equal(owned(id, { keyword: '全家', category: '超商', amount: 1000 }).reward, 0, id);
    assert.equal(owned(id, { keyword: '中華電信電信費' }).reward, 0, id);
    assert.equal(owned(id, {}).reward, 100, id);
  }
  // Pi 全支付全聯歸零；超商店外獨立活動未確認時基本亦排除、估0（確認後只計活動）
  assert.equal(owned('esun-pi', { keyword: '全聯', category: '超市量販', payment: '全支付', amount: 1000, date: '2026-12-27' }).reward, 0);
  assert.equal(owned('esun-pi', { keyword: '7-ELEVEN', category: '超商', payment: '全支付', amount: 1000, date: '2026-12-27' }).reward, 0);
});

// 16. 玉山超商行動支付基本排除：獨立活動未確認/到期估0，確認後只計活動
test('U Bear/Pi/UniCard 超商 OPEN錢包未確認0、確認60、到期0', () => {
  for (const id of ['esun-ubear', 'esun-pi', 'esun-unicard']) {
    const base = { keyword: '7-ELEVEN', category: '超商', payment: 'OPEN錢包', amount: 600 };
    assert.equal(owned(id, base).reward, 0, id + ' 2027到期');
    const un = owned(id, { ...base, date: '2026-12-27' });
    assert.equal(un.reward, 0, id + ' 未確認');
    assert.equal(un.claimOptions.length, 1, id + ' 確認選項');
    const yes = owned(id, { ...base, date: '2026-12-27',
      activityClaims: { [un.claimOptions[0].key]: true } });
    assert.equal(yes.reward, 60, id + ' 確認活動');
    assert.equal(owned(id, { keyword: '全家', category: '超商', payment: 'FamiPay', amount: 600 }).reward, 0, id);
    assert.equal(owned(id, { keyword: '全家', category: '超商', payment: 'LINE Pay', amount: 600 }).reward, 0, id);
    assert.equal(owned(id, { amount: 1000 }).reward, 10, id + ' 一般商店不誤殺');
  }
  const icash = { keyword: '7-ELEVEN', category: '超商', payment: 'icash Pay', amount: 600, date: '2026-12-27' };
  const un = owned('esun-ubear', icash);
  assert.equal(un.reward, 0);
  assert.equal(owned('esun-ubear', { ...icash,
    activityClaims: { [un.claimOptions[0].key]: true } }).reward, 36);
});

// 17. 永豐 DAWAY/SPORT 一般消費定義排除；DAWAY 英國/歐盟實體排除
test('DAWAY/SPORT 繳稅全聯醫療電信超商歸零，DAWAY 德英實體淨-150', () => {
  for (const id of ['sinopac-daway', 'sinopac-sport']) {
    assert.equal(owned(id, { keyword: '綜合所得稅查定稅款' }).reward, 0, id);
    assert.equal(owned(id, { keyword: '綜合所得稅查定稅款', date: '2026-12-27' }).reward, 0, id);
    assert.equal(owned(id, { keyword: '全聯', category: '超市量販', payment: 'Apple Pay', amount: 1000 }).reward, 0, id);
    assert.equal(owned(id, { keyword: '臺大醫院醫療費' }).reward, 0, id);
    assert.equal(owned(id, { keyword: '中華電信電信費' }).reward, 0, id);
    assert.equal(owned(id, { keyword: '7-ELEVEN', category: '超商', amount: 1000 }).reward, 0, id);
  }
  assert.equal(owned('sinopac-daway', { amount: 1000 }).reward, 5);
  assert.equal(owned('sinopac-daway', { category: '海外消費', country: 'DE', currency: 'EUR' }).netReward, -150);
  assert.equal(owned('sinopac-daway', { category: '海外消費', country: 'GB', currency: 'GBP' }).netReward, -150);
  assert.equal(owned('sinopac-daway', { category: '網購', country: 'DE', currency: 'EUR', channel: 'online' }).reward, 250);
  assert.equal(owned('sinopac-daway', { category: '日本消費', country: 'JP', currency: 'JPY' }).reward, 250);
});

// 18. SPORT 分段：基本1%無上限＋運動1%上限50＋指定3%上限300
test('SPORT World Gym實體刷卡50、Apple Pay一萬450', () => {
  assert.equal(owned('sinopac-sport', { keyword: 'World Gym', amount: 1000 }).reward, 50);
  assert.equal(owned('sinopac-sport', { keyword: '健身工廠', amount: 1000 }).reward, 50);
  assert.equal(owned('sinopac-sport', { payment: 'Apple Pay' }).reward, 450);
  assert.equal(owned('sinopac-sport', { keyword: 'World Gym', payment: 'Apple Pay' }).reward, 450);
  assert.equal(owned('sinopac-sport', { payment: 'Apple Pay', amount: 5000 }).reward, 250);
  assert.equal(owned('sinopac-sport', { payment: 'Apple Pay', amount: 20000 }).reward, 550);
  assert.equal(owned('sinopac-sport', { amount: 1000 }).reward, 20);
});

// 19. SPORT 海外加碼與指定通路（醫藥保健/電競娛樂）
test('SPORT 海外實體刷卡20淨5、Apple Pay50淨35，指定通路實體刷卡50', () => {
  const us = { category: '海外消費', country: 'US', currency: 'USD', amount: 1000 };
  assert.equal(owned('sinopac-sport', us).reward, 20);
  assert.equal(owned('sinopac-sport', us).netReward, 5);
  assert.equal(owned('sinopac-sport', { ...us, payment: 'Apple Pay' }).reward, 50);
  assert.equal(owned('sinopac-sport', { ...us, payment: 'Apple Pay' }).netReward, 35);
  const jp = { category: '日本消費', country: 'JP', currency: 'JPY', amount: 1000 };
  assert.equal(owned('sinopac-sport', jp).reward, 20);
  assert.equal(owned('sinopac-sport', { ...jp, payment: 'Apple Pay' }).reward, 50);
  for (const k of ['屈臣氏', '康是美', '寶雅', '好心肝健檢中心', '杏一藥局', '大樹藥局', '丁丁藥局', '新高橋藥局'])
    assert.equal(owned('sinopac-sport', { keyword: k, category: '藥妝', amount: 1000 }).reward, 50, k);
  for (const k of ['Steam', 'Nintendo', 'PlayStation', 'App Store', 'Google Play'])
    assert.equal(owned('sinopac-sport', { keyword: k, category: '影音訂閱', channel: 'online', amount: 1000 }).reward, 50, k);
  // Apple Store（實體店）不在指定通路，僅運動達標2%
  assert.equal(owned('sinopac-sport', { keyword: 'Apple Store', category: '網購', channel: 'online', amount: 1000 }).reward, 20);
  // 指定通路＋指定支付不重複計加碼
  assert.equal(owned('sinopac-sport', { keyword: '屈臣氏', category: '藥妝', payment: 'Apple Pay' }).reward, 450);
});

// 20. DAWAY 基本回饋綁定前提
test('DAWAY 國內基本0.5%為條件估算＋須綁定標籤、不給最推薦', () => {
  const d = owned('sinopac-daway', {});
  assert.equal(d.reward, 50);
  assert.equal(d.difficulty, '需綁定');
  assert.equal(d.bestEligible, false);
  assert.equal(d.conditionalEstimate, true);
  assert.match(d.prerequisite.label, /須綁定 LINE Pay/);
  assert.match(d.prerequisite.failText, /未綁定無法享有/);
  const overseas = owned('sinopac-daway', { category: '日本消費', country: 'JP', currency: 'JPY' });
  assert.equal(overseas.reward, 250);
  assert.equal(overseas.bestEligible, false);
});

// 21. 無效備份碼不得清空原清單
test('備份碼0有效卡拒絕匯入（取代/合併皆同），部分有效正常匯入', async () => {
  const ids = DATA.cards.map((c) => c.id);
  assert.deepEqual(E.decodeOwned('CC1.WyJxYS1ub24tZXhpc3RlbnQtY2FyZCJd', ids),
    { ids: [], invalid: ['qa-non-existent-card'] });
  const mixed = E.encodeOwned(['sinopac-daway', 'qa-non-existent-card']);
  assert.deepEqual(E.decodeOwned(mixed, ids), { ids: ['sinopac-daway'], invalid: ['qa-non-existent-card'] });
  const { readFileSync } = await import('node:fs');
  const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
  const guard = app.indexOf('備份碼裡沒有可辨識的卡片，已取消匯入');
  assert.ok(guard > app.indexOf('function doImport'), 'doImport 須有0有效卡守衛');
  assert.ok(guard < app.indexOf('setOwned(next)'), '守衛須在寫入清單之前');
});
