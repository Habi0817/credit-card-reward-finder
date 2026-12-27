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
