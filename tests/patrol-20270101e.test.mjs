// 2027/1/1巡檢（v20270101d）：台新 Richart 威秀電影票七折缺漏，且影城購票
// 誤套好饗刷餐飲3.3%。威秀官網合作夥伴頁：2027/1/1~12/31台新信用卡（含簽帳
// 金融卡）週一至週四一般廳2D全票7折，現場及網路訂票皆可，限刷實體卡；
// 週五至日、國定/連續假日、3D/IMAX/GOLD CLASS/4DX/A+廳/MUCROWN/特殊映演
// 不適用，每卡每日一次、同場次最多4張。折扣非點數，不與點數相加。
import test from 'node:test';
import assert from 'node:assert/strict';
import { result } from './batch3-helpers.mjs';

const base = { keyword: '威秀影城 2D一般廳全票', category: '餐飲', amount: 360,
  channel: 'store', date: '2027-01-04' }; // 2027/1/4 週一

test('Richart 週一威秀一般廳全票七折：現折108、折後252，不套好饗刷3.3%', () => {
  const r = result('taishin-richart', base);
  assert.equal(r.reward, 108);
  assert.equal(r.rate, 30);
  assert.equal(r.rule.plan, '威秀影城平日七折');
  assert.equal(r.rule.discountEquivalent, true);
  assert.match(r.conditionsText, /非點數回饋/);
  assert.match(r.conditionsText, /影城購票非餐廳消費不適用好饗刷|票價折扣非點數/);
  // 官網直刷（網路購物）同享；兩張票720現折216
  assert.equal(result('taishin-richart', { ...base, channel: 'online' }).reward, 108);
  assert.equal(result('taishin-richart', { ...base, amount: 720 }).reward, 216);
  // 台新全卡適用：新光三越聯名卡同享（順掃同類）
  assert.equal(result('taishin-skm', base).reward, 108);
});

test('週五、國定假日、IMAX、Apple Pay、未指定一般廳皆不套七折', () => {
  for (const q of [
    { ...base, date: '2027-01-08' },              // 週五
    { ...base, date: '2027-03-01' },              // 週一但和平紀念日補假
    { ...base, date: '2027-02-08' },              // 週一春節連假
    { ...base, keyword: '威秀影城 IMAX一般廳全票' },
    { ...base, keyword: '威秀影城 3D一般廳全票' },
    { ...base, payment: 'Apple Pay' },
    { ...base, keyword: '威秀影城' },             // 未指定一般廳不預設
    { ...base, date: '2028-01-03' },              // 活動結束後（週一）
  ]) {
    const r = result('taishin-richart', q);
    assert.notEqual(r.reward, 108, JSON.stringify(q));
    assert.notEqual(r.rate, 3.3, JSON.stringify(q)); // 影城購票不套好饗刷
    assert.equal(r.reward, 1, JSON.stringify(q));     // 一般消費0.3%捨去
  }
});
