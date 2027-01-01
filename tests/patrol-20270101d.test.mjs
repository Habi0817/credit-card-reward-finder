// 2027/1/1巡檢（v20270101c）：UniCard玉山Wallet電子支付百大加碼範圍過廣。
// 玉山官網FAQ：綁定UniCard付款僅限國內TWQR、台灣Pay通路消費，以及於
// Trip.com透過玉山Wallet付款列入回饋計算；繳稅費、學費、費用代扣繳、
// PayPay通路與其他非一般消費不列入。旅遊滿額禮500為另一活動不受影響。
import test from 'node:test';
import assert from 'node:assert/strict';
import { result } from './batch3-helpers.mjs';

const uni = 'esun-unicard';
const travel = { category: '旅遊訂房', channel: 'online', date: '2027-02-09', amount: 30000 };

test('山富玉山Wallet非指定路徑300+條件500；Trip.com玉山Wallet900', () => {
  const shanfu = result(uni, { ...travel, keyword: '山富旅行社', payment: '玉山Wallet' });
  assert.equal(shanfu.reward, 300);
  assert.equal(shanfu.conditionalCouponReward, 500);
  assert.match(shanfu.conditionsText, /TWQR/);
  const trip = result(uni, { ...travel, keyword: 'Trip.com', payment: '玉山Wallet' });
  assert.equal(trip.reward, 900);
  assert.equal(trip.conditionalCouponReward, 500);
  // 直接刷卡山富維持300+500，雄獅百大900+500不被誤殺
  assert.equal(result(uni, { ...travel, keyword: '山富旅行社' }).reward, 300);
  assert.equal(result(uni, { ...travel, keyword: '雄獅旅遊' }).reward, 900);
  assert.equal(result(uni, { ...travel, keyword: '雄獅旅遊', payment: '玉山Wallet' }).reward, 300);
});

test('玉山Wallet僅TWQR/台灣Pay通路加碼，未指定路徑只一般消費', () => {
  const base = { category: '一般消費', channel: 'store', date: '2027-01-04', amount: 1000 };
  assert.equal(result(uni, { ...base, keyword: '一般商店', payment: '玉山Wallet' }).reward, 10);
  assert.equal(result(uni, { ...base, keyword: 'TWQR合作商店', payment: '玉山Wallet' }).reward, 30);
  assert.equal(result(uni, { ...base, keyword: '台灣Pay合作商店', payment: '玉山Wallet' }).reward, 30);
  assert.equal(result(uni, { ...base, keyword: '台灣Pay掃碼', category: '行動支付', payment: '台灣Pay' }).reward, 30);
  assert.equal(result(uni, { ...base, keyword: '一般商店', payment: '台灣Pay' }).reward, 10);
  // 其他行動支付一般商店加碼不變
  assert.equal(result(uni, { ...base, keyword: '一般商店', payment: 'LINE Pay' }).reward, 30);
  // 超商/繳費/PayPay不列入
  assert.equal(result(uni, { ...base, keyword: '7-ELEVEN TWQR', category: '超商', payment: '玉山Wallet' }).reward, 0);
  assert.equal(result(uni, { ...base, keyword: '所得稅 TWQR', payment: '玉山Wallet' }).reward, 0);
  // 加碼上限1,000：TWQR 100,000 = 基本1,000+加碼封頂1,000
  assert.equal(result(uni, { ...base, keyword: 'TWQR合作商店', payment: '玉山Wallet', amount: 100000 }).reward, 2000);
});
