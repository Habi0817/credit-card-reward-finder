// 玉山官網 UniCard 專屬優惠（2027/1/1查）：
// 1. 國內餐飲加碼續 2027/1/1~2/28，領券且當月餐飲累計滿5,000加碼3%、每月上限300點。
// 2. 綠色交通 2027/1/1~6/30 指定通路（U-POWER/EVOASIS/AmpGO/特爾電力/GoShare/Wemo）
//    領券且當月滿3筆加碼3%、每月上限300點。
// 3. 旅遊滿額禮 2027/1/1~3/31 指定通路累計滿3萬/5萬/9萬贈500/1,000/2,000點、
//    滿20萬另加碼2,500點，限量登錄非保證，未計入預估。
import test from 'node:test';
import assert from 'node:assert/strict';
import { result, claim } from './batch3-helpers.mjs';

const uni = 'esun-unicard';
const dining = { keyword: '街邊獨立餐廳', category: '餐飲', date: '2027-01-04', amount: 5000 };

test('UniCard國內餐飲加碼2027續期：未領券50+選項，領券200，2/28同、3/1結束', () => {
  const unclaimed = result(uni, dining);
  assert.equal(unclaimed.reward, 50);
  assert.equal(unclaimed.conditionalCouponReward, 150);
  assert.ok(unclaimed.claimOptions.some(o => o.kind === 'coupon'), '應提供已領券確認選項');
  const yes = claim(uni, dining, 'coupon');
  assert.equal(result(uni, yes).reward, 200);
  assert.equal(result(uni, { ...yes, date: '2027-02-28' }).reward, 200);
  assert.equal(result(uni, { ...yes, date: '2026-12-31' }).reward, 200); // 2026舊期最後一天
  const after = result(uni, { ...dining, date: '2027-03-01' });
  assert.equal(after.reward, 50);
  assert.equal(after.conditionalCouponReward, 0);
  // 上限300：累計達標後單筆20,000加碼封頂300
  assert.equal(result(uni, { ...yes, amount: 20000 }).reward, 500);
  // 第三方支付與小額支付平台餐廳不認列
  assert.equal(result(uni, { ...dining, payment: 'LINE Pay' }).conditionalCouponReward, 0);
  assert.equal(result(uni, { ...dining, keyword: '麥當勞' }).conditionalCouponReward, 0);
});

test('UniCard綠色交通加碼：六通路未確認10+條件30，確認領券滿3筆40', () => {
  for (const keyword of ['GoShare', 'Wemo', 'U-POWER', 'EVOASIS', 'AmpGO', '特爾電力']) {
    const q = { keyword, category: '交通', date: '2027-01-04', amount: 1000 };
    const unclaimed = result(uni, q);
    assert.equal(unclaimed.reward, 10, keyword);
    assert.equal(unclaimed.conditionalCouponReward, 30, keyword);
    // 領券與當月滿3筆須獨立確認（20270101b）：只領券維持10，兩者確認才40
    const couponOnly = claim(uni, q, 'coupon');
    assert.equal(result(uni, couponOnly).reward, 10, keyword);
    const activity = result(uni, q).claimOptions.find(o => o.kind === 'activity');
    assert.equal(result(uni, { ...couponOnly, activityClaims: { [activity.key]: true } }).reward, 40, keyword);
  }
  const q = { keyword: 'GoShare', category: '交通', amount: 1000 };
  assert.equal(result(uni, { ...q, date: '2026-12-31' }).conditionalCouponReward, 0);
  assert.equal(result(uni, { ...q, date: '2027-06-30' }).conditionalCouponReward, 30);
  assert.equal(result(uni, { ...q, date: '2027-07-01' }).conditionalCouponReward, 0);
  // 上限300：確認後單筆20,000加碼封頂300
  const big = { ...q, date: '2027-01-04', amount: 20000 };
  const bigCoupon = claim(uni, big, 'coupon');
  const bigActivity = result(uni, big).claimOptions.find(o => o.kind === 'activity');
  assert.equal(result(uni, { ...bigCoupon, activityClaims: { [bigActivity.key]: true } }).reward, 500);
});

test('UniCard旅遊滿額禮：基本300+條件500未計入，級距與期間邊界', () => {
  const q = { keyword: '山富旅行社', category: '旅遊訂房', channel: 'online', date: '2027-02-09', amount: 30000 };
  const r = result(uni, q);
  assert.equal(r.reward, 300);
  assert.equal(r.conditionalCouponReward, 500);
  assert.equal(r.conditionalCoupon.name, '旅遊滿額禮（限量登錄）');
  assert.equal(result(uni, { ...q, amount: 50000 }).conditionalCouponReward, 1000);
  assert.equal(result(uni, { ...q, amount: 90000 }).conditionalCouponReward, 2000);
  assert.equal(result(uni, { ...q, amount: 200000 }).conditionalCouponReward, 4500);
  assert.equal(result(uni, { ...q, date: '2027-03-31' }).conditionalCouponReward, 500);
  assert.equal(result(uni, { ...q, date: '2027-04-01' }).conditionalCouponReward, 0);
  assert.equal(result(uni, { ...q, date: '2026-12-31' }).conditionalCouponReward, 0);
  // 非指定通路不提示滿額禮
  assert.equal(result(uni, { ...q, keyword: '不知名旅行社' }).conditionalCouponReward, 0);
});
