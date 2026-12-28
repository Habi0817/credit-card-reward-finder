import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const DATA = require('../js/data.js');
const E = require('../js/engine.js');

const q = (o) => ({ keyword: '一般商店', category: '一般消費', payment: '實體刷卡',
  amount: 10000, country: 'TW', currency: 'TWD', date: '2027-01-01', channel: 'store', ...o });
const owned = (id, o) => E.rankCards(DATA, [id], q(o)).owned[0];

// 2027 已公告六張＋iLEO（官網 2026-12-28 核對）：邊界 12/31、1/1、到期日、到期後。

test('Live+ 2027/1/1~3/31 維持不變，4/1 起只剩基本0.88%', () => {
  for (const date of ['2026-12-31', '2027-01-01', '2027-03-31']) {
    assert.equal(owned('hsbc-liveplus', { date }).reward, 188, date);
  }
  const after = owned('hsbc-liveplus', { date: '2027-04-01' });
  assert.equal(after.reward, 88);
  assert.equal(after.bestEligible, false);
  // 精選國家餐飲分段上限：基本264＋指定888＋精選200＋自扣200
  const jp = { keyword: '日本餐廳', category: '日本消費', country: 'JP', currency: 'JPY', amount: 30000 };
  assert.equal(owned('hsbc-liveplus', jp).reward, 1552);
  assert.equal(owned('hsbc-liveplus', { ...jp, amount: 10000 }).reward, 588);
  // 菲律賓等新增精選國家同享；外送不適用餐飲加碼
  assert.equal(owned('hsbc-liveplus', { ...jp, country: 'PH', currency: 'PHP', amount: 10000 }).reward, 588);
  assert.ok(owned('hsbc-liveplus', { keyword: 'Uber Eats', category: '外送', channel: 'online' }).reward < 488);
});

test('Live+ 排除：稅費/超商自有支付/歐洲實體歸零，歐洲網站維持', () => {
  assert.equal(owned('hsbc-liveplus', { keyword: '綜合所得稅' }).reward, 0);
  assert.equal(owned('hsbc-liveplus', { keyword: '7-ELEVEN', category: '超商', payment: 'OPEN錢包', amount: 600 }).reward, 0);
  assert.equal(owned('hsbc-liveplus', { country: 'DE', currency: 'EUR' }).reward, 0);
  assert.ok(owned('hsbc-liveplus', { country: 'DE', currency: 'EUR', channel: 'online', payment: '線上刷卡' }).reward > 0);
});
test('幣倍 2027上半年國內1%國外2%精選+4%，超商/全聯/稅費歸零', () => {
  for (const date of ['2026-12-31', '2027-01-01', '2027-06-30']) {
    assert.equal(owned('sinopac-dual', { date }).reward, 100, date);
  }
  const after = owned('sinopac-dual', { date: '2027-07-01' });
  assert.equal(after.reward, 100);
  assert.equal(after.bestEligible, false);
  // 精選通路完整名單：Amazon/Rakuten/Agoda 6% 條件估算；未列名網購只2%
  const web = { category: '網購', channel: 'online', country: 'US', currency: 'USD' };
  for (const keyword of ['Amazon', 'Rakuten', 'Agoda', 'Olive Young']) {
    const r = owned('sinopac-dual', { ...web, keyword });
    assert.equal(r.reward, 600, keyword);
    assert.equal(r.bestEligible, false, keyword);
  }
  assert.equal(owned('sinopac-dual', { ...web, keyword: '未列名電商' }).reward, 200);
  // 國外實體非新臺幣才精選；台幣請款只基本2%
  assert.equal(owned('sinopac-dual', { country: 'JP', currency: 'JPY' }).reward, 600);
  assert.equal(owned('sinopac-dual', { country: 'JP', currency: 'TWD' }).reward, 200);
  // 超商 OPEN錢包基本回饋不漏出；全聯/繳稅歸零；保費1.2%
  assert.equal(owned('sinopac-dual', { keyword: '7-ELEVEN', category: '超商', payment: 'OPEN錢包', amount: 600 }).reward, 0);
  assert.equal(owned('sinopac-dual', { keyword: '全聯', category: '超市量販' }).reward, 0);
  assert.equal(owned('sinopac-dual', { keyword: '綜合所得稅' }).reward, 0);
  assert.equal(owned('sinopac-dual', { keyword: '保費', category: '保費' }).reward, 120);
});

test('蝦皮 2027上半年站內2-4%站外0.5%續辦，7%指定通路未續辦', () => {
  const shopee = { keyword: '蝦皮', category: '網購', channel: 'online' };
  for (const date of ['2026-12-31', '2027-01-01', '2027-06-30']) {
    assert.equal(owned('cathay-shopee', { ...shopee, date }).reward, 300, date);
  }
  assert.equal(owned('cathay-shopee', { ...shopee, keyword: '蝦皮商城' }).reward, 400); // 單筆滿3,000達標商城4%
  assert.equal(owned('cathay-shopee', { ...shopee, date: '2027-07-01' }).reward, 0);
  assert.equal(owned('cathay-shopee', {}).reward, 50); // 站外0.5%
  // 指定外送7%官方至2026/12/31：2027只剩站外0.5%，不假設續辦
  assert.equal(owned('cathay-shopee', { keyword: 'Uber Eats', category: '外送', channel: 'online' }).reward, 50);
  // 站內第三方支付仍歸零
  assert.equal(owned('cathay-shopee', { ...shopee, payment: 'LINE Pay' }).reward, 0);
});

test('樂家+ 2027上半年一般0.5%海外2.5%寵物10%上限400生活兩組各200', () => {
  for (const date of ['2026-12-31', '2027-01-01', '2027-06-30']) {
    assert.equal(owned('feib-lehjia-plus', { date }).reward, 50, date);
  }
  assert.equal(owned('feib-lehjia-plus', { date: '2027-07-01' }).bestEligible, false);
  // 寵物指定通路：1,000元100、10,000元基本50+加碼上限400；行動支付不納入
  assert.equal(owned('feib-lehjia-plus', { keyword: '東森寵物', amount: 1000 }).reward, 100);
  assert.equal(owned('feib-lehjia-plus', { keyword: '東森寵物' }).reward, 450);
  assert.equal(owned('feib-lehjia-plus', { keyword: '肉球世界', amount: 1000 }).reward, 100);
  assert.equal(owned('feib-lehjia-plus', { keyword: '東森寵物', payment: 'LINE Pay', amount: 1000 }).reward, 5);
  // 生活通路需次期滿3,000確認才計4%，未確認只基本並給確認選項
  const life = owned('feib-lehjia-plus', { keyword: 'IKEA', category: '百貨', amount: 1000 });
  assert.equal(life.reward, 5);
  assert.ok(life.claimOptions.length >= 1);
  const key = life.claimOptions[0].key;
  const confirmed = E.rankCards(DATA, ['feib-lehjia-plus'],
    q({ keyword: 'IKEA', category: '百貨', amount: 1000, activityClaims: { [key]: true } })).owned[0];
  assert.equal(confirmed.reward, 40);
  // 海外2.5%無上限；歐洲31國實體排除、網站維持
  assert.equal(owned('feib-lehjia-plus', { country: 'JP', currency: 'JPY' }).reward, 250);
  assert.equal(owned('feib-lehjia-plus', { country: 'DE', currency: 'EUR' }).reward, 0);
  assert.equal(owned('feib-lehjia-plus', { country: 'DE', currency: 'EUR', channel: 'online' }).reward, 250);
  // 超商/稅費歸零
  assert.equal(owned('feib-lehjia-plus', { keyword: '7-ELEVEN', category: '超商', payment: 'OPEN錢包', amount: 600 }).reward, 0);
  assert.equal(owned('feib-lehjia-plus', { keyword: '綜合所得稅' }).reward, 0);
});

test('新光三越 2027/1/1~7/31結帳帳單店內週五至日1%店外0.3%', () => {
  const store = { keyword: '新光三越 店內', category: '百貨' };
  assert.equal(owned('taishin-skm', { ...store, date: '2027-01-01' }).reward, 100); // 週五
  assert.equal(owned('taishin-skm', { ...store, date: '2027-07-30' }).reward, 100); // 週五
  assert.equal(owned('taishin-skm', { ...store, date: '2027-07-31' }).reward, 100); // 週六到期日
  const after = owned('taishin-skm', { ...store, date: '2027-08-06' }); // 週五到期後
  assert.equal(after.reward, 30);
  assert.equal(after.bestEligible, false);
  assert.equal(owned('taishin-skm', { ...store, date: '2027-01-04' }).reward, 30); // 週一
  assert.equal(owned('taishin-skm', {}).reward, 30); // 店外
  // 加碼每期帳單上限1,000點：200,000元=基本600+加碼1,000
  assert.equal(owned('taishin-skm', { ...store, amount: 200000 }).reward, 1600);
  assert.equal(owned('taishin-skm', { keyword: '7-ELEVEN', category: '超商', payment: 'OPEN錢包', amount: 600 }).reward, 0);
});

test('星展飛行積金展延至2027/6/30，累積率延用推定標註', () => {
  for (const date of ['2027-01-01', '2027-06-30']) {
    assert.equal(owned('dbs-travelworld', { date }).reward, 190, date); // 國內18元1點等值
  }
  assert.equal(owned('dbs-travelworld', { country: 'JP', currency: 'JPY' }).reward, 230); // 海外15元1點
  const after = owned('dbs-travelworld', { date: '2027-07-01' });
  assert.equal(after.bestEligible, false);
  const card = DATA.cards.find(c => c.id === 'dbs-travelworld');
  assert.match(card.note, /延用推定/);
  assert.match(card.rules[0].conditions, /延用推定/);
});

test('iLEO 2027上半年官網驗證：LINE Pay/街口2%滿千合計3%基本0.5%', () => {
  assert.equal(owned('first-ileo', {}).reward, 50);
  assert.equal(owned('first-ileo', { payment: 'LINE Pay' }).reward, 300);
  assert.equal(owned('first-ileo', { payment: '街口支付' }).reward, 300);
  assert.equal(owned('first-ileo', { payment: 'LINE Pay', amount: 500 }).reward, 10);
  assert.equal(owned('first-ileo', { payment: 'Apple Pay' }).reward, 150);
  assert.equal(owned('first-ileo', { payment: '悠遊付' }).reward, 150);
  for (const date of ['2027-01-01', '2027-06-30']) {
    assert.equal(owned('first-ileo', { payment: 'LINE Pay', date }).reward, 300, date);
  }
  const after = owned('first-ileo', { payment: 'LINE Pay', date: '2027-07-01' });
  assert.equal(after.reward, 50);
  assert.equal(after.bestEligible, false);
  // 指定網購登錄加碼2027未公告：momo網購不給3%
  assert.ok(owned('first-ileo', { keyword: 'momo', category: '網購', channel: 'online' }).reward < 300);
  // 海外外幣2%（加碼1.5%每期上限500）＋實體商店加碼1%（上限200/期，須自扣+電子帳單）最高3%
  assert.equal(owned('first-ileo', { country: 'JP', currency: 'JPY' }).reward, 300);
  assert.equal(owned('first-ileo', { country: 'US', currency: 'USD', channel: 'online', payment: '線上刷卡' }).reward, 200);
  assert.equal(owned('first-ileo', { country: 'JP', currency: 'TWD' }).reward, 50);
  assert.equal(owned('first-ileo', { country: 'JP', currency: 'JPY', amount: 100000 }).reward, 1200); // 基本500+外幣加碼上限500+實體加碼上限200
  for (const date of ['2027-01-01', '2027-06-30']) {
    assert.equal(owned('first-ileo', { country: 'JP', currency: 'JPY', date }).reward, 300, date);
  }
  assert.equal(owned('first-ileo', { country: 'JP', currency: 'JPY', date: '2027-07-01' }).reward, 50);
  // 一般消費排除：超商/全聯/稅費歸零；歐洲實體排除、網站維持2%
  assert.equal(owned('first-ileo', { keyword: '7-ELEVEN', category: '超商', payment: 'OPEN錢包', amount: 600 }).reward, 0);
  assert.equal(owned('first-ileo', { keyword: '全聯', category: '超市量販' }).reward, 0);
  assert.equal(owned('first-ileo', { keyword: '綜合所得稅' }).reward, 0);
  assert.equal(owned('first-ileo', { country: 'DE', currency: 'EUR' }).reward, 0);
  assert.equal(owned('first-ileo', { country: 'DE', currency: 'EUR', channel: 'online', payment: '線上刷卡' }).reward, 200);
});
