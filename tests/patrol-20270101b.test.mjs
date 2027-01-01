// 2027/1/1巡檢（v20270101a）：
// 1. 綠色交通須領券＋當月滿3筆獨立確認，只領券不計入。
// 2. 旅遊滿額禮與百大並列（雄獅/Klook/KKday 900+條件500）。
// 3. 旅遊滿額禮適用玉山個人信用卡（U Bear/Pi/世界/星宇），官網僅排除
//    簽帳金融卡、公司卡、採購卡。
// 4. 玉山Wallet付款山富（20270101d更正：非指定付款路徑僅300+條件500）；LINE Pay/外幣排除。
import test from 'node:test';
import assert from 'node:assert/strict';
import { result } from './batch3-helpers.mjs';

const uni = 'esun-unicard';
const travel = { category: '旅遊訂房', channel: 'online', date: '2027-02-09', amount: 30000 };

test('綠色交通：領券與滿3筆獨立確認，兩者皆確認才40', () => {
  const q = { keyword: 'GoShare', category: '交通', channel: 'online', date: '2027-01-04', amount: 1000 };
  const r = result(uni, q);
  assert.equal(r.reward, 10);
  assert.equal(r.conditionalCouponReward, 30);
  const coupon = r.claimOptions.filter(o => o.kind === 'coupon');
  const activity = r.claimOptions.filter(o => o.kind === 'activity');
  assert.equal(coupon.length, 1);
  assert.equal(activity.length, 1);
  assert.match(activity[0].label, /滿3筆/);
  const onlyCoupon = { ...q, couponClaims: { [coupon[0].key]: true } };
  assert.equal(result(uni, onlyCoupon).reward, 10); // 當月僅1筆維持10
  assert.equal(result(uni, onlyCoupon).conditionalCouponReward, 30);
  const onlyActivity = { ...q, activityClaims: { [activity[0].key]: true } };
  assert.equal(result(uni, onlyActivity).reward, 10);
  const both = { ...onlyCoupon, activityClaims: { [activity[0].key]: true } };
  assert.equal(result(uni, both).reward, 40);
  const declined = { ...both, couponClaims: { [coupon[0].key]: false } };
  assert.equal(result(uni, declined).reward, 10);
});

test('旅遊滿額禮與百大並列：雄獅/Klook/KKday 900+條件500，山富300+500', () => {
  for (const keyword of ['雄獅旅遊', 'Klook', 'KKday']) {
    const r = result(uni, { ...travel, keyword });
    assert.equal(r.reward, 900, keyword);
    assert.equal(r.conditionalCouponReward, 500, keyword);
    assert.equal(r.conditionalCoupon.name, '旅遊滿額禮（限量登錄）');
    assert.ok(!r.otherOffers.some(o => o.name === '旅遊滿額禮（限量登錄）'), keyword + '不重複列其他優惠');
  }
  const shanfu = result(uni, { ...travel, keyword: '山富旅行社' });
  assert.equal(shanfu.reward, 300);
  assert.equal(shanfu.conditionalCouponReward, 500);
});

test('旅遊滿額禮適用玉山個人信用卡：U Bear/Pi/世界/星宇皆提示條件500', () => {
  for (const id of ['esun-ubear', 'esun-pi', 'esun-world', 'esun-starlux']) {
    for (const keyword of ['山富旅行社', '雄獅旅遊']) {
      const r = result(id, { ...travel, keyword });
      assert.equal(r.conditionalCouponReward, 500, id + ' ' + keyword);
      assert.equal(r.conditionalCoupon.name, '旅遊滿額禮（限量登錄）');
    }
  }
  // 非玉山卡不提示
  assert.equal(result('cathay-cube', { ...travel, keyword: '雄獅旅遊' }).conditionalCouponReward, 0);
});

test('玉山Wallet山富300+條件500；LINE Pay/外幣/非指定/分期排除', () => {
  const wallet = result(uni, { ...travel, keyword: '山富旅行社', payment: '玉山Wallet' });
  assert.equal(wallet.reward, 300); // 非TWQR/台灣Pay/Trip.com指定付款路徑，不享百大加碼
  assert.equal(wallet.conditionalCouponReward, 500);
  assert.equal(result(uni, { ...travel, keyword: '山富旅行社', payment: 'LINE Pay' }).conditionalCouponReward, 0);
  assert.equal(result(uni, { ...travel, keyword: '山富旅行社', country: 'OVERSEAS', currency: 'USD' }).conditionalCouponReward, 0);
  assert.equal(result(uni, { ...travel, keyword: '不知名旅行社' }).conditionalCouponReward, 0);
  assert.equal(result(uni, { ...travel, keyword: '找到了旅行社分期' }).conditionalCouponReward, 0);
  // 級距與期間邊界（卡片層級活動）
  assert.equal(result(uni, { ...travel, keyword: '雄獅旅遊', amount: 50000 }).conditionalCouponReward, 1000);
  assert.equal(result(uni, { ...travel, keyword: '雄獅旅遊', amount: 200000 }).conditionalCouponReward, 4500);
  assert.equal(result(uni, { ...travel, keyword: '雄獅旅遊', date: '2027-03-31' }).conditionalCouponReward, 500);
  assert.equal(result(uni, { ...travel, keyword: '雄獅旅遊', date: '2027-04-01' }).conditionalCouponReward, 0);
});
