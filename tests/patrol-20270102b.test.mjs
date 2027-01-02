// 2027/1/2巡檢（v20270102a）：foodpanda聯名卡2027年度回饋未更新。
// 中信官方注意事項：國內外一般消費1%、國外實體商店2%（含一般1%）
// 無上限延續至2027/12/31（須符合入帳及綁定條件）；foodpanda平台
// 加碼是另一活動至2027/6/30，兩者分開判定。
import test from 'node:test';
import assert from 'node:assert/strict';
import { result } from './batch3-helpers.mjs';

test('foodpanda 日本實體2027享2%，淨回饋+50', () => {
  for (const payment of ['實體刷卡', 'Apple Pay']) {
    const r = result('ctbc-foodpanda', { keyword: '日本一般商店', category: '一般消費', country: 'JP', currency: 'JPY', channel: 'store', payment, amount: 10000, date: '2027-02-12' });
    assert.equal(r.reward, 200, payment);
    assert.equal(r.netReward, 50, payment);
    assert.equal(r.expired, false, payment);
    assert.ok(r.prerequisite, payment); // 綁定前提仍在金額旁
  }
  // 網路交易不算國外實體，僅一般1%
  const online = result('ctbc-foodpanda', { keyword: '日本一般商店', category: '一般消費', country: 'JP', currency: 'JPY', channel: 'online', payment: '實體刷卡', amount: 10000, date: '2027-02-12' });
  assert.equal(online.reward, 100);
});

test('foodpanda 2027/7/1一般消費1%仍有效，平台加碼已結束', () => {
  const tw = result('ctbc-foodpanda', { keyword: '台灣一般商店', category: '一般消費', country: 'TW', currency: 'TWD', channel: 'store', payment: '實體刷卡', amount: 1000, date: '2027-07-01' });
  assert.equal(tw.reward, 10);
  assert.equal(tw.expired, false);
  assert.equal(tw.baseExpired, false);
  // 平台加碼至6/30：6/30滿288仍5%（未確認額度不計入加碼，僅基本），7/1僅基本1%
  const platform = result('ctbc-foodpanda', { keyword: 'foodpanda', category: '外送', country: 'TW', currency: 'TWD', channel: 'online', payment: '實體刷卡', amount: 1000, date: '2027-07-01' });
  assert.equal(platform.reward, 10);
  assert.equal(platform.rate, 1);
  // 2027/12/31仍有效，2028/1/1到期估0待確認
  assert.equal(result('ctbc-foodpanda', { keyword: '台灣一般商店', category: '一般消費', country: 'TW', currency: 'TWD', channel: 'store', payment: '實體刷卡', amount: 1000, date: '2027-12-31' }).reward, 10);
  const after = result('ctbc-foodpanda', { keyword: '台灣一般商店', category: '一般消費', country: 'TW', currency: 'TWD', channel: 'store', payment: '實體刷卡', amount: 1000, date: '2028-01-01' });
  assert.equal(after.reward, 0);
  assert.equal(after.baseExpired, true);
});
