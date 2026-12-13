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
