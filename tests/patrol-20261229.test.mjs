import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const DATA = require('../js/data.js');
const E = require('../js/engine.js');

const q = (o) => ({ keyword: '一般商店', category: '一般消費', payment: '實體刷卡',
  amount: 1000, country: 'TW', currency: 'TWD', date: '2027-01-04', channel: 'store', ...o });
const owned = (id, o) => E.rankCards(DATA, [id], q(o)).owned[0];

// 1. Live+ 精選國家（滙豐官網：日/星/馬/越/菲/印/斯里蘭卡餐飲加碼1%上限200）
//    補菲律賓/印度/斯里蘭卡及 UniCard 國外實體18國缺的國家/幣別選項。
test('Live+ 菲律賓/印度/斯里蘭卡餐飲10000=588，國家幣別選項齊', () => {
  for (const [country, currency] of [['PH', 'PHP'], ['IN', 'INR'], ['LK', 'LKR'], ['JP', 'JPY']]) {
    const r = owned('hsbc-liveplus', { keyword: '餐廳', category: '餐飲', amount: 10000, country, currency });
    assert.equal(r.reward, 588, country);
    assert.equal(r.netReward, 438, country);
  }
  const codes = Object.fromEntries(DATA.countries.map(c => [c.code, c.currency]));
  for (const [code, cur] of [['PH', 'PHP'], ['IN', 'INR'], ['LK', 'LKR'], ['CN', 'CNY'],
    ['MO', 'MOP'], ['CA', 'CAD'], ['IT', 'EUR'], ['NZ', 'NZD']]) assert.equal(codes[code], cur, code);
  // UniCard 國外實體18國皆可選（菲律賓實體簡單選3%）
  assert.equal(owned('esun-unicard', { country: 'PH', currency: 'PHP' }).reward, 30);
  assert.equal(owned('esun-unicard', { country: 'CA', currency: 'CAD' }).reward, 30);
  assert.equal(owned('esun-unicard', { country: 'NZ', currency: 'NZD' }).reward, 30);
});

// 2. UniCard 百大行動支付（玉山官網2027名單）：玉山Wallet/LINE Pay/全支付/悠遊付/
//    全盈+PAY/iPASS MONEY/icash Pay/支付寶，街口2027移除。
test('UniCard 指定行動支付一般商店1000=30，街口10，全聯超商0', () => {
  for (const payment of ['全支付', '悠遊付', 'icash Pay', '全盈+PAY', 'iPASS MONEY',
    'Alipay支付寶', 'LINE Pay']) {
    assert.equal(owned('esun-unicard', { payment }).reward, 30, payment);
  }
  assert.equal(owned('esun-unicard', { payment: '街口支付' }).reward, 10);
  // 玉山Wallet僅國內TWQR/台灣Pay及Trip.com指定付款才加碼（20270101d）
  assert.equal(owned('esun-unicard', { payment: '玉山Wallet' }).reward, 10);
  assert.equal(owned('esun-unicard', { keyword: 'TWQR合作商店', payment: '玉山Wallet' }).reward, 30);
  assert.equal(owned('esun-unicard', { keyword: '全聯', category: '超市量販', payment: '全支付' }).reward, 0);
  assert.equal(owned('esun-unicard', { keyword: '7-ELEVEN', category: '超商', payment: '悠遊付' }).reward, 0);
});

// 3. CUBE 固定回饋：2027上半年新切入後至6/30不得切回（國泰說明），金額12不變。
test('CUBE 固定回饋說明不得切回，不寫僅一次切進/切出', () => {
  const r = owned('cathay-cube', { keyword: '一般文具店' });
  assert.equal(r.reward, 12);
  assert.match(r.conditionsText, /不得再切回其他方案/);
  assert.doesNotMatch(JSON.stringify(DATA.cards.find(c => c.id === 'cathay-cube')), /僅一次切進\/切出/);
});

// 4. CUBE 台塑家2026/6/1~12/31（國泰官網）與2027上半年皆2%。
test('CUBE 2026台塑家三通路1000=20，2027維持', () => {
  for (const date of ['2026-12-30', '2026-12-31', '2027-01-01']) {
    assert.equal(owned('cathay-cube', { keyword: '台塑購物網', category: '網購', channel: 'online', date }).reward, 20, date);
    assert.equal(owned('cathay-cube', { keyword: '台塑石油', category: '加油', date }).reward, 20, date);
    assert.equal(owned('cathay-cube', { keyword: '台塑生醫 實體門市', date }).reward, 20, date);
  }
});

// 5. UniCard 王品瘋Pay：綁卡支付餐費才加碼，條件估算30。
test('UniCard 王品瘋Pay享鴨1000條件估算30', () => {
  const r = owned('esun-unicard', { keyword: '享鴨', category: '餐飲', payment: '王品瘋Pay' });
  assert.equal(r.reward, 30);
  assert.equal(r.conditionalEstimate, true);
  assert.equal(r.bestEligible, false);
  assert.match(JSON.stringify(r.prerequisite || '') + r.conditionsText, /瘋Pay綁/);
});

// 6. UniCard Uber限國內新臺幣、實體卡/感應支付。
test('UniCard Uber TWD刷卡30，USD/街口10', () => {
  const base = { keyword: 'Uber Taxi', category: '交通', channel: 'online' };
  assert.equal(owned('esun-unicard', base).reward, 30);
  assert.equal(owned('esun-unicard', { ...base, currency: 'USD' }).reward, 10);
  assert.equal(owned('esun-unicard', { ...base, payment: '街口支付' }).reward, 10);
});

// 7. UniCard 台塑石油限台塑石油PAY綁卡指定站；中油直營刷卡30對照。
test('UniCard 台塑石油直接刷卡10、台塑石油PAY30、中油直營30', () => {
  assert.equal(owned('esun-unicard', { keyword: '台塑石油', category: '加油' }).reward, 10);
  assert.equal(owned('esun-unicard', { keyword: '台塑石油', category: '加油', payment: '台塑石油PAY' }).reward, 30);
  assert.equal(owned('esun-unicard', { keyword: '中油直營', category: '加油' }).reward, 30);
  assert.ok(DATA.payments.includes('台塑石油PAY'));
});

// 8. Richart 台新Pay+日韓合作場域3.8%＋免1.5%手續費（7大刷至2027/12/31）。
test('Richart BicCamera日本10000淨380，台新Pay/台新Pay+皆可', () => {
  const base = { category: '日本消費', country: 'JP', currency: 'JPY', amount: 10000, date: '2027-02-12' };
  for (const o of [{ keyword: 'BicCamera PayPay', payment: '台新Pay' },
    { keyword: 'BicCamera 台新Pay+', payment: '台新Pay+' },
    { keyword: 'BicCamera', payment: '台新Pay+' }]) {
    const r = owned('taishin-richart', { ...base, ...o });
    assert.equal(r.reward, 380, o.keyword);
    assert.equal(r.netReward, 380, o.keyword);
    assert.equal(r.fxFee, 0, o.keyword);
  }
  assert.ok(DATA.payments.includes('台新Pay+'));
  // 非台新卡不能綁台新Pay+
  const other = owned('esun-unicard', { ...base, keyword: 'BicCamera', payment: '台新Pay+' });
  assert.equal(other.acceptance.accepted, false);
  assert.equal(other.reward, 0);
});

// 9. Richart 天天刷限台灣新臺幣交易。
test('Richart 台灣Bolt TWD=33，USD不計天天刷', () => {
  const base = { keyword: '台灣Bolt', category: '交通', channel: 'online', date: '2027-02-12' };
  assert.equal(owned('taishin-richart', base).reward, 33);
  assert.notEqual(owned('taishin-richart', { ...base, currency: 'USD' }).reward, 33);
  assert.equal(owned('taishin-richart', { ...base, currency: 'USD' }).reward, 3);
});

// 10. Richart 2027Q1 LINE Pay券：1月券開放日待確認（2026/12/31 10:00與2027/1/5 10:00
//     兩說法、官網原文未核到），2/3月與消費期間不變，計算不變（確認領券才計+0.7%）。
test('Richart 1月LINE Pay券開放日待確認兩說法並列', () => {
  const r = owned('taishin-richart', { payment: 'LINE Pay' });
  assert.equal(r.reward, 23);
  const text = JSON.stringify(DATA.cards.find(c => c.id === 'taishin-richart'));
  assert.match(text, /1月券開放日待確認（2026\/12\/31 10:00與2027\/1\/5 10:00兩說法，建議12\/31先查看）、2月券2027\/1\/29、3月券2027\/2\/26上午10:00開放/);
  assert.match(text, /每月限量250,000張/);
  assert.doesNotMatch(text, /1月券2027\/1\/5、/);
});
