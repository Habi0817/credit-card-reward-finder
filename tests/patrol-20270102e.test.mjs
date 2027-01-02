// 2027/1/2巡檢（v20270102d）：凱基魔BUY將台灣商家美元交易誤判國內消費。
// 凱基官網定義：國外消費係指交易地點於國外(含國外網站)或交易幣別為非新臺幣之一般消費。
import test from 'node:test';
import assert from 'node:assert/strict';
import { result, claim } from './batch3-helpers.mjs';

test('凱基魔BUY台灣商家美元請款屬國外消費2%，不套國內0.7%與行動支付加碼', () => {
  const base = { keyword: '一般商店', category: '網購', channel: 'online', country: 'TW', currency: 'USD', amount: 3000, date: '2027-02-02' };
  const card = result('kgi-more-buy', { ...base, payment: '實體刷卡' });
  assert.equal(card.reward, 60); // 國外2%，未扣手續費
  assert.equal(card.rate, 2);
  assert.equal(card.fxFee, 45); // 非新臺幣請款扣1.5%國外交易服務費估算
  assert.equal(card.netReward, 15);
  // Google Pay已登錄也不得套國內行動支付4%（120）
  const mobile = { ...base, payment: 'Google Pay' };
  const r = result('kgi-more-buy', mobile);
  assert.equal(r.reward, 60);
  assert.equal(r.claimOptions.length, 0, '美元請款不提供國內行動支付登錄確認');
  // 其他外幣同判
  assert.equal(result('kgi-more-buy', { ...base, currency: 'JPY', payment: '實體刷卡' }).reward, 60);
  assert.equal(result('kgi-more-buy', { ...base, currency: 'EUR', payment: 'LINE Pay' }).reward, 60);
});

test('凱基魔BUY對照：台灣TWD國內、國外地點台幣請款仍國外2%', () => {
  const base = { keyword: '一般商店', category: '網購', channel: 'online', amount: 3000, date: '2027-02-02' };
  // 台灣TWD刷卡0.7%=21、行動支付登錄確認4%=120不變
  assert.equal(result('kgi-more-buy', { ...base, country: 'TW', currency: 'TWD', payment: '實體刷卡' }).reward, 21);
  const mobile = { ...base, country: 'TW', currency: 'TWD', payment: 'Google Pay' };
  assert.equal(result('kgi-more-buy', claim('kgi-more-buy', mobile)).reward, 120);
  // 交易地點於國外、台幣請款：依定義仍國外2%
  assert.equal(result('kgi-more-buy', { ...base, country: 'JP', currency: 'TWD', payment: '實體刷卡' }).reward, 60);
  assert.equal(result('kgi-more-buy', { ...base, country: 'US', currency: 'USD', payment: '實體刷卡' }).reward, 60);
  // 排除交易美元請款仍0
  const excluded = result('kgi-more-buy', { ...base, keyword: '全聯福利中心', category: '超市量販', country: 'TW', currency: 'USD', payment: '實體刷卡' });
  assert.equal(excluded.reward, 0);
  assert.equal(excluded.zeroReward, true);
});
