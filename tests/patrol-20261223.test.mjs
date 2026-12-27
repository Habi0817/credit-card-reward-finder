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

// 2026-12-23 巡檢：樂天 Panda J 基本及加碼至 2026/12/31，2027 未公告續辦，
// 跨年後不得再以海外 1.5%／國內 0.5% 計入預估與排名。
test('Panda J 跨年基本回饋待確認：2026/12/31 日本 4% 正常，2027 起估 0 不排名', () => {
  const panda = DATA.cards.find((c) => c.id === 'rakuten-panda-j');
  assert.equal(panda.baseValidUntil, '2026-12-31');
  const jp = (date) => E.bestForCard(panda, {
    keyword: 'Blue Bottle 博多', category: '餐飲', payment: '實體刷卡', amount: 1000,
    country: 'JP', currency: 'JPY', channel: 'store', date,
  }, DATA);
  const before = jp('2026-12-31');
  assert.equal(before.rate, 4);
  assert.equal(before.reward, 40);
  for (const date of ['2027-01-01', '2027-02-12']) {
    const r = jp(date);
    assert.equal(r.reward, 0, date + ' 海外基本 1.5% 不得計入');
    assert.equal(r.baseExpired, true);
    assert.match(r.expiredNote, /待確認/);
    assert.equal(r.bestEligible, false);
  }
  const domestic = E.bestForCard(panda, {
    keyword: '', category: '一般消費', payment: '實體刷卡', amount: 1000,
    country: 'TW', currency: 'TWD', date: '2027-01-01',
  }, DATA);
  assert.equal(domestic.reward, 0, '國內基本 0.5% 不得計入');
  assert.equal(domestic.baseExpired, true);
  // 排名面：2027 日本查詢 Panda 不得進推薦、已登錄清單估 0
  const ranked = E.rankCards(DATA, ['rakuten-panda-j'], {
    keyword: 'Blue Bottle 博多', category: '餐飲', payment: '實體刷卡', amount: 1000,
    country: 'JP', currency: 'JPY', channel: 'store', date: '2027-02-12',
  });
  assert.equal(ranked.owned.find((r) => r.card.id === 'rakuten-panda-j').reward, 0);
  assert.ok(!ranked.recommended.some((r) => r.card.id === 'rakuten-panda-j'));
});
