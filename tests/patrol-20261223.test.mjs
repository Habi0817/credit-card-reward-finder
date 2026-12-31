import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const DATA = require('../js/data.js');
const E = require('../js/engine.js');
const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');

// 2026-12-22 巡檢：排序控制項鍵盤操作後焦點跳 body。
// 重渲染換掉控制項，同步 focus 會被 Chrome 在事件收尾打回 body，須下一幀還焦點。
test('排序方向鈕與排序方式 select 重渲染後下一幀還焦點給同一控制項', () => {
  assert.match(app, /function refocusById\(id\) \{\s*requestAnimationFrame\(\(\) => document\.getElementById\(id\)\?\.focus\(\{ preventScroll: true \}\)\);/);
  assert.match(app, /sel\.addEventListener\('change', \(\) => \{ sortState\.key = sel\.value; rerender\(\); refocusById\(sel\.id\); \}\)/);
  assert.match(app, /btn\.addEventListener\('click', \(\) => \{ sortState\.dir = sortState\.dir === 'desc' \? 'asc' : 'desc'; rerender\(\); refocusById\(btn\.id\); \}\)/);
  // 不得再有同步 focus 的舊寫法
  assert.doesNotMatch(app, /rerender\(\); document\.getElementById\((sel|btn)\.id\)\.focus/);
});

test('領券確認／已用額度／入帳日重算後同樣下一幀還焦點，機場分頁亦然', () => {
  assert.match(app, /requestAnimationFrame\(\(\) => \{ if \(next\.isConnected\) next\.focus\(\{ preventScroll: true \}\); \}\)/);
  assert.match(app, /airportTab = 'lounge'; viewAirport\(\); refocusById\('tabLounge'\)/);
  assert.match(app, /airportTab = 'transfer'; viewAirport\(\); refocusById\('tabTransfer'\)/);
});

// 2026-12-23 巡檢：到期提醒漏限時加碼（Richart LINE Pay 領券加碼 12/31 到期，
// 主權益 2027/12/31，到期頁卻說 90 天內不會到期）。
test('到期提醒納入規則層級限時加碼與領券活動：Richart LINE Pay 加碼列入', () => {
  const offers = E.expiringOffers(DATA, ['taishin-richart'], '2026-12-23', 90);
  const linePay = offers.find((o) => o.kind === 'coupon' && /LINE Pay加碼券/.test(o.name));
  assert.ok(linePay, 'Richart LINE Pay 加碼券應列入到期提醒');
  assert.equal(linePay.expiry, '2026-12-31');
  assert.equal(linePay.days, 8);
  assert.match(linePay.name, /1\.5%/);
  // 主權益本身不到期，expiringCards 仍為空，兩者互補不重複
  assert.equal(E.expiringCards(DATA, ['taishin-richart'], '2026-12-23', 90).length, 0);
  // Chill刷2.0 已接棒至 2027/3/31（90天窗外），舊期不誤列到期
  assert.equal(offers.filter((o) => o.name === 'Chill刷').length, 0);
});

test('到期提醒掃其他卡同類限時加碼，已續辦方案不誤列', () => {
  const owned = ['cathay-cube', 'ctbc-foodpanda', 'esun-ubear', 'fubon-costco', 'ubot-line-bank'];
  const offers = E.expiringOffers(DATA, owned, '2026-12-23', 90);
  const names = offers.map((o) => o.card.id + ' ' + o.name);
  // OPEN錢包綁卡等真限時活動列入
  assert.ok(names.some((n) => n.startsWith('cathay-cube OPEN錢包')));
  assert.ok(names.some((n) => n.startsWith('esun-ubear icash Pay')));
  assert.ok(names.some((n) => n.startsWith('fubon-costco OPEN錢包')));
  // CUBE 玩數位／趣旅行 2026 版已有 2027 版續辦，不得列為到期活動
  assert.ok(!names.some((n) => /玩數位|趣旅行/.test(n)));
  // foodpanda 平台加碼已有 2027 上半年版續辦；加碼關閉期間不是活動
  assert.ok(!names.some((n) => /foodpanda平台消費|加碼關閉/.test(n)));
  // UniCard 主權益延長至2027/6/30後，2026/12/31到期的限時活動（餐飲券/週三玉山日/街口支付）列入提醒
  const uni = E.expiringOffers(DATA, ['esun-unicard'], '2026-12-23', 90);
  assert.ok(uni.some((o) => o.name.includes('國內餐飲領券加碼')));
  assert.ok(uni.some((o) => o.name.includes('街口支付')));
  // 超過 90 天不列；已過期逾 30 天不列
  assert.equal(E.expiringOffers(DATA, ['taishin-richart'], '2026-09-01', 90).length, 0);
  assert.equal(E.expiringOffers(DATA, ['taishin-richart'], '2027-05-15', 90).length, 0);
});

test('到期頁顯示限時加碼區塊且不再誤稱 90 天內都不會到期', () => {
  assert.match(app, /限時加碼／領券活動到期（\$\{offers\.length\} 項）/);
  assert.match(app, /卡片主權益 90 天內不會到期，但下方有限時加碼／領券活動即將結束/);
  assert.match(app, /expiringOffers\(DATA, owned, today\(\), 90\)/);
});

// 2026-12-23 巡檢原為 Panda J 2027 未公告估 0；2026-12-31 樂天官網已公告
// 2027/1/1~6/30 權益（國內0.5%+指定2.5%上限200、海外1.5%+日韓泰2.5%上限250），改驗新版。
test('Panda J 2027公告後跨年正常計入，2027/7/1後待確認', () => {
  const panda = DATA.cards.find((c) => c.id === 'rakuten-panda-j');
  assert.equal(panda.baseValidUntil, '2027-06-30');
  const jp = (date) => E.bestForCard(panda, {
    keyword: 'Blue Bottle 博多', category: '餐飲', payment: '實體刷卡', amount: 1000,
    country: 'JP', currency: 'JPY', channel: 'store', date,
  }, DATA);
  assert.equal(jp('2026-12-31').reward, 40);
  for (const date of ['2027-01-01', '2027-02-12']) assert.equal(jp(date).reward, 40, date);
  const after = jp('2027-07-01');
  assert.equal(after.reward, 0); assert.equal(after.baseExpired, true);
  assert.match(after.expiredNote, /待確認/); assert.equal(after.bestEligible, false);
});
