import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const DATA = require('../js/data.js');
const E = require('../js/engine.js');

const q = (o) => ({ keyword: '一般商店', category: '一般消費', payment: '實體刷卡',
  amount: 1000, country: 'TW', currency: 'TWD', date: '2027-01-04', channel: 'store', ...o });
const owned = (id, o) => E.rankCards(DATA, [id], q(o)).owned[0];

// SPORT 指定通路限定（永豐官網 2026-12-28 核對）：
// Nuli女力APP限官網刷卡訂閱、喬山健康科技限街邊實體門市；
// 未寫明類型不預設給指定加碼，只算基本1%＋運動獎勵1%（NT$1,000 = 20）。
test('SPORT Nuli 單次/實體商品/未寫明不給指定加碼，官網訂閱才50', () => {
  assert.equal(owned('sinopac-sport', { keyword: 'Nuli實體商品' }).reward, 20);
  assert.equal(owned('sinopac-sport', { keyword: 'Nuli官網單次購買', channel: 'online' }).reward, 20);
  assert.equal(owned('sinopac-sport', { keyword: 'Nuli' }).reward, 20);
  assert.equal(owned('sinopac-sport', { keyword: 'Nuli非訂閱' }).reward, 20);
  assert.equal(owned('sinopac-sport', { keyword: 'Nuli單次訂閱', channel: 'online' }).reward, 20);
  assert.equal(owned('sinopac-sport', { keyword: 'Nuli官網定期訂閱', channel: 'online' }).reward, 50);
  assert.equal(owned('sinopac-sport', { keyword: 'Nuli訂閱', channel: 'online' }).reward, 50);
  assert.equal(owned('sinopac-sport', { keyword: '女力APP官網訂閱', channel: 'online' }).reward, 50);
  // 未符合限定要顯示原因，不只默默降為20
  for (const o of [{ keyword: 'Nuli實體商品' }, { keyword: 'Nuli' }]) {
    assert.match(owned('sinopac-sport', o).pendingNotes.join(' '), /Nuli女力APP限官網刷卡訂閱/);
  }
  // 指定加碼分段上限不變：訂閱 NT$20,000 = 基本200＋運動50＋指定300
  assert.equal(owned('sinopac-sport', { keyword: 'Nuli官網訂閱', channel: 'online', amount: 20000 }).reward, 550);
  // 指定支付是另一條路：實體商品綁 Apple Pay 仍享指定支付加碼（不重複計）
  assert.equal(owned('sinopac-sport', { keyword: 'Nuli實體商品', payment: 'Apple Pay', amount: 10000 }).reward, 450);
  assert.equal(owned('sinopac-sport', { keyword: 'Nuli官網訂閱', channel: 'online', payment: 'Apple Pay', amount: 10000 }).reward, 450);
});

test('SPORT 喬山健康科技限街邊實體門市，喬山生機與其他指定通路不受影響', () => {
  assert.equal(owned('sinopac-sport', { keyword: '喬山健康科技' }).reward, 20);
  assert.equal(owned('sinopac-sport', { keyword: '喬山健康科技官網', channel: 'online' }).reward, 20);
  assert.equal(owned('sinopac-sport', { keyword: '喬山健康科技街邊實體門市' }).reward, 50);
  assert.equal(owned('sinopac-sport', { keyword: '喬山健康科技實體門市' }).reward, 50);
  assert.match(owned('sinopac-sport', { keyword: '喬山健康科技' }).pendingNotes.join(' '),
    /喬山健康科技限街邊實體門市/);
  assert.equal(owned('sinopac-sport', { keyword: '喬山生機' }).reward, 50);
  assert.equal(owned('sinopac-sport', { keyword: 'World Gym' }).reward, 50);
  assert.equal(owned('sinopac-sport', { keyword: '屈臣氏', category: '藥妝' }).reward, 50);
});

test('SPORT 電競娛樂限定：App Store不含Apple Store、Google Play不含禮物卡', () => {
  assert.equal(owned('sinopac-sport', { keyword: 'App Store', channel: 'online' }).reward, 50);
  assert.equal(owned('sinopac-sport', { keyword: 'Apple Store', channel: 'online' }).reward, 20);
  assert.equal(owned('sinopac-sport', { keyword: 'Google Play', channel: 'online' }).reward, 50);
  assert.equal(owned('sinopac-sport', { keyword: 'Google Play禮物卡', channel: 'online' }).reward, 20);
});

test('SPORT Google Play 禮物卡別名全排除，一般 Google Play 維持50', () => {
  for (const keyword of ['Google Play禮物卡', 'Google Play Gift Card', 'Google Play禮品卡',
    'Google Play儲值卡', 'GOOGLE PLAY GIFTCARD', 'googleplay gift card', 'Ｇｏｏｇｌｅ　Ｐｌａｙ　禮物卡',
    'Google Play儲值', 'Google Play點數卡', 'Google Play音樂', 'Google Play影視']) {
    assert.equal(owned('sinopac-sport', { keyword, category: '影音訂閱', channel: 'online' }).reward, 20, keyword);
  }
  assert.equal(owned('sinopac-sport', { keyword: 'Google Play', category: '影音訂閱', channel: 'online' }).reward, 50);
  assert.equal(owned('sinopac-sport', { keyword: 'Google Play訂閱', category: '影音訂閱', channel: 'online' }).reward, 50);
});

test('Live+ 精選國家餐飲限餐飲證據，一般消費不套5.88%', () => {
  const jp = { country: 'JP', currency: 'JPY', amount: 10000 };
  // 巡檢原案例：日本一般商店文具/書店 = 基本0.88+自扣1 = 188，淨38
  for (const keyword of ['日本一般商店 文具', '日本書店', '日本文具店', '一般商店']) {
    const r = owned('hsbc-liveplus', { ...jp, keyword, category: '一般消費' });
    assert.equal(r.reward, 188, keyword);
    assert.equal(r.netReward, 38, keyword);
  }
  // 日本消費類別本身不是餐飲證據；餐廳關鍵字/餐飲類別才套
  assert.equal(owned('hsbc-liveplus', { ...jp, keyword: '日本一般商店', category: '日本消費' }).reward, 188);
  assert.equal(owned('hsbc-liveplus', { ...jp, keyword: '日本餐廳', category: '日本消費' }).reward, 588);
  assert.equal(owned('hsbc-liveplus', { ...jp, keyword: '日本餐廳', category: '一般消費' }).reward, 588);
  assert.equal(owned('hsbc-liveplus', { ...jp, keyword: '一般商店', category: '餐飲' }).reward, 588);
  assert.equal(owned('hsbc-liveplus', { ...jp, keyword: '一蘭拉麵', category: '日本消費' }).reward, 588);
  // 其他精選國家同判準；外送排除不變
  for (const [country, currency] of [['SG','SGD'],['MY','MYR'],['VN','VND'],['PH','PHP'],['IN','INR'],['LK','LKR']]) {
    assert.equal(owned('hsbc-liveplus', { country, currency, amount: 10000, keyword: '一般商店', category: '一般消費' }).reward, 188, country);
    assert.equal(owned('hsbc-liveplus', { country, currency, amount: 10000, keyword: '餐廳', category: '一般消費' }).reward, 588, country);
  }
  assert.ok(owned('hsbc-liveplus', { ...jp, keyword: 'Uber Eats', category: '外送', channel: 'online' }).reward < 588);
  // 三大通路 merchantOnly：類別本身不套指定加碼，指定商家才套
  assert.equal(owned('hsbc-liveplus', { keyword: '一般商店', category: '餐飲', amount: 10000 }).reward, 188);
  assert.equal(owned('hsbc-liveplus', { keyword: '一般商店', category: '百貨', amount: 10000 }).reward, 188);
  assert.equal(owned('hsbc-liveplus', { keyword: '王品', category: '一般消費', amount: 10000 }).reward, 488);
});
