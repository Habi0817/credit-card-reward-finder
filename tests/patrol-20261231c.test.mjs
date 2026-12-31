// 玉山官網 UniCard 專屬優惠：週三玉山日續至 2027/1/1~6/30 每週三，
// 先至玉山Wallet領券（2026/12/31 12:00~2027/6/30 23:59），綁全支付(PXPay Plus)/PX Pay
// 於全聯/大全聯實體門市單筆滿1,000贈100點，每歸戶每週三上限100點；
// PX GO線上購、箱購、小時達、全電商、分批取、外送不適用。
import test from 'node:test';
import assert from 'node:assert/strict';
import { result, claim } from './batch3-helpers.mjs';

const uni = 'esun-unicard';
const wed27 = { keyword: '全聯福利中心', category: '超市量販', payment: '全支付', date: '2027-01-06', amount: 1000 };

test('UniCard週三玉山日2027續期：未領券0+選項，已領券100', () => {
  const unclaimed = result(uni, wed27);
  assert.equal(unclaimed.reward, 0);
  assert.ok(unclaimed.claimOptions.some(o => o.kind === 'coupon'), '應提供已領券確認選項');
  const yes = claim(uni, wed27, 'coupon');
  assert.equal(result(uni, yes).reward, 100);
  assert.equal(result(uni, { ...yes, payment: 'PX Pay' }).reward, 100);
  assert.equal(result(uni, { ...yes, keyword: '大全聯' }).reward, 100);
  assert.equal(result(uni, { ...yes, amount: 20000 }).reward, 100); // 每週三上限100，固定贈點非費率
});

test('UniCard週三玉山日2027邊界：999/週四/線上/小時達皆0，2026舊版與2027/7/1後', () => {
  const yes = claim(uni, wed27, 'coupon');
  assert.equal(result(uni, { ...yes, amount: 999 }).reward, 0);
  assert.equal(result(uni, { ...yes, date: '2027-01-07' }).reward, 0); // 週四
  assert.equal(result(uni, { ...yes, channel: 'online', category: '網購' }).reward, 0);
  assert.equal(result(uni, { ...yes, keyword: '全聯小時達' }).reward, 0);
  assert.equal(result(uni, { ...yes, keyword: '全聯線上購', channel: 'online', category: '網購' }).reward, 0);
  // 2026舊活動最後一個週三仍適用；2027/6/30週三適用、7/7週三活動結束
  const wed26 = { ...wed27, date: '2026-12-30' };
  assert.equal(result(uni, claim(uni, wed26, 'coupon')).reward, 100);
  const last = { ...wed27, date: '2027-06-30' };
  assert.equal(result(uni, claim(uni, last, 'coupon')).reward, 100);
  assert.equal(result(uni, { ...wed27, date: '2027-07-07' }).reward, 0);
});
