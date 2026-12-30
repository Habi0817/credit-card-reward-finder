import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const DATA = require('../js/data.js');
const E = require('../js/engine.js');

const q = (o) => ({ keyword: '一般商店', category: '一般消費', payment: '實體刷卡',
  amount: 1000, country: 'TW', currency: 'TWD', date: '2027-02-12', channel: 'store', ...o });
const owned = (id, o) => E.rankCards(DATA, [id], q(o)).owned[0];
function confirmed(id, o) {
  const opt = owned(id, o).claimOptions.find((x) => x.kind === 'activity');
  assert.ok(opt, '應有活動名額確認選項');
  return owned(id, { ...o, activityClaims: { [opt.key]: true } });
}

// 永豐幣倍（官網 2026-12-30 核對）：精選含國內旅行社、商場內不列入、新申辦行動支付+2%條件式。
test('幣倍國內旅行社精選加碼4%封頂800，商場內店家只基本2%', () => {
  const travel = owned('sinopac-dual', { keyword: '山富旅行社', category: '旅遊訂房', amount: 30000, channel: 'online' });
  assert.equal(travel.reward, 1100); // 基本300＋加碼封頂800
  assert.equal(travel.rate, 5);
  assert.equal(owned('sinopac-dual', { keyword: '雄獅旅遊', category: '旅遊訂房', amount: 10000 }).reward, 500);
  // 非旅遊國內一般只1%
  assert.equal(owned('sinopac-dual', { amount: 10000 }).reward, 100);
  // 日本商場內文具店：精選不列入，國外基本2%淨50；街邊店6%淨450
  const mall = owned('sinopac-dual', { keyword: '福岡 LaLaport 商場內文具店', category: '百貨', country: 'JP', currency: 'JPY', amount: 10000 });
  assert.equal(mall.reward, 200);
  assert.equal(mall.netReward, 50);
  const street = owned('sinopac-dual', { keyword: '日本街邊文具店', country: 'JP', currency: 'JPY', amount: 10000 });
  assert.equal(street.reward, 600);
  assert.equal(street.netReward, 450);
});

test('幣倍新申辦Apple/Google Pay+2%上限200僅條件式提示，不套所有人', () => {
  const base = { keyword: '日本街邊文具店', country: 'JP', currency: 'JPY', amount: 10000 };
  const apple = owned('sinopac-dual', { ...base, payment: 'Apple Pay' });
  assert.equal(apple.reward, 600); // 未計入預估
  assert.equal(apple.conditionalUpsideReward, 200);
  assert.equal(apple.potentialRate, 8);
  assert.match(apple.conditionalUpside.note, /新申辦/);
  assert.equal(owned('sinopac-dual', { ...base, payment: 'Google Pay', amount: 5000 }).conditionalUpsideReward, 100);
  // 實體刷卡/其他支付/期間外不顯示
  assert.equal(owned('sinopac-dual', base).conditionalUpside, null);
  assert.equal(owned('sinopac-dual', { ...base, payment: 'LINE Pay' }).conditionalUpside, null);
  assert.equal(owned('sinopac-dual', { ...base, payment: 'Apple Pay', date: '2026-12-31' }).conditionalUpside, null);
  assert.equal(owned('sinopac-dual', { ...base, payment: 'Apple Pay', date: '2027-07-01' }).conditionalUpside, null);
});

// 台新 Richart（官網 7+1大刷原文）：好饗購票通路、蝦皮/Uber Eats限台幣。
test('Richart KKTIX/拓元等購票通路好饗刷3.3%，快速查詢一般類別亦命中', () => {
  for (const keyword of ['KKTIX', '拓元售票', '拓元', '年代售票', '寬宏售票', 'OPENTIX', 'FunNow', '錢櫃', '好樂迪']) {
    assert.equal(owned('taishin-richart', { keyword, date: '2027-01-04' }).reward, 33, keyword);
  }
  // 非指定一般消費仍0.3%
  assert.equal(owned('taishin-richart', { date: '2027-01-04' }).reward, 3);
});

test('Richart 蝦皮數趣/Uber Eats好饗限台灣TWD，USD只一般0.3%', () => {
  for (const date of ['2026-12-30', '2027-04-01']) {
    assert.equal(owned('taishin-richart', { keyword: '蝦皮', category: '網購', channel: 'online', date }).reward, 33, date);
    assert.equal(owned('taishin-richart', { keyword: '蝦皮', category: '網購', currency: 'USD', channel: 'online', date }).reward, 3, date);
    assert.equal(owned('taishin-richart', { keyword: 'Uber Eats', category: '外送', channel: 'online', date }).reward, 33, date);
    assert.equal(owned('taishin-richart', { keyword: 'Uber Eats', category: '外送', currency: 'USD', channel: 'online', date }).reward, 3, date);
    assert.equal(owned('taishin-richart', { keyword: 'foodpanda', category: '外送', currency: 'USD', channel: 'online', date }).reward, 3, date);
  }
  // 數趣其他海外通路USD不受蝦皮限制影響
  assert.equal(owned('taishin-richart', { keyword: 'Amazon', category: '網購', country: 'US', currency: 'USD', channel: 'online', date: '2027-04-01' }).rate, 3.3);
});

// 聯邦賴點（官網 2027 活動頁/韓國頁）：LINE Pay加碼不限類別、韓國中文別名。
test('賴點屈臣氏藥妝LINE Pay加碼2%，各類別皆適用、保費除外', () => {
  assert.equal(owned('ubot-laidian', { keyword: '屈臣氏', category: '藥妝', payment: 'LINE Pay', date: '2027-01-05' }).reward, 20);
  assert.equal(owned('ubot-laidian', { keyword: '一般商店', payment: 'LINE Pay', date: '2027-01-05' }).reward, 20);
  for (const category of ['交通', '加油', '旅遊訂房', '外送', '影音訂閱']) {
    assert.equal(owned('ubot-laidian', { category, payment: 'LINE Pay', date: '2027-01-05' }).reward, 20, category);
  }
  assert.equal(owned('ubot-laidian', { keyword: '保費', category: '保費', payment: 'LINE Pay', date: '2027-01-05' }).reward, 10);
  // 2026版藥妝同樣加碼（上限200）
  assert.equal(owned('ubot-laidian', { keyword: '屈臣氏', category: '藥妝', payment: 'LINE Pay', date: '2026-12-30' }).reward, 20);
});

test('賴點韓國指定店家中文名可辨識，確認名額後25%', () => {
  for (const keyword of ['雪綠茶', '柳川冷麵', '七岩四季', 'OSULLOC', 'Yoochun Naengmyeon', 'Chilamsagye']) {
    const o = { keyword, category: '餐飲', payment: 'LINE Pay', country: 'KR', currency: 'KRW', date: '2027-02-02' };
    assert.equal(owned('ubot-laidian', o).reward, 30, keyword); // 未確認只國外3%
    assert.equal(confirmed('ubot-laidian', o).reward, 250, keyword);
  }
  for (const keyword of ['首爾轉轉卡', '釜山通行證', '大創']) {
    const o = { keyword, payment: 'LINE Pay', country: 'KR', currency: 'KRW', date: '2027-02-02' };
    assert.equal(confirmed('ubot-laidian', o).reward, 80, keyword);
  }
});
