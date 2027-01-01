// 2027/1/1巡檢（v20270101e）：CUBE影城誤判擴大——商場名稱讓獨立影城購票
// 誤套樂饗購3.3%，拓元售票也被算成餐飲。國泰官網樂饗購：國內指定百貨
// 以簽單特店名稱認定、不包含店中櫃；國內餐飲限餐廳。影城購票與售票平台
// 非指定百貨/餐飲，僅一般消費0.3%（固定回饋方案另計）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { result } from './batch3-helpers.mjs';

const base = { amount: 360, channel: 'store', date: '2027-01-04', payment: '實體刷卡' };

test('CUBE 商場內影城購票不套樂饗購百貨3.3%，僅一般0.3%', () => {
  for (const keyword of [
    '台北京站威秀影城 2D一般廳全票',
    '美麗華大直影城 IMAX全票',
    '秀泰生活影城',
    '環球購物中心國賓影城',
  ]) {
    const r = result('cathay-cube', { ...base, keyword, category: '百貨' });
    assert.equal(r.reward, 1, keyword);
    assert.equal(r.rate, 0.3, keyword);
  }
  // 餐飲分類同樣不套
  const dining = result('cathay-cube', { ...base, keyword: '威秀影城', category: '餐飲' });
  assert.equal(dining.reward, 1);
  assert.equal(dining.rate, 0.3);
});

test('CUBE 拓元等售票平台不算餐飲，僅一般0.3%', () => {
  for (const keyword of ['拓元售票', '拓元', 'tixCraft', 'KKTIX', '年代售票', '寬宏售票', 'OPENTIX']) {
    const r = result('cathay-cube', { ...base, keyword, category: '餐飲', amount: 1000, channel: 'online' });
    assert.equal(r.reward, 3, keyword);
    assert.equal(r.rate, 0.3, keyword);
  }
});

test('對照保留：京站百貨、享鴨餐飲、秀泰生活、Richart拓元指定通路', () => {
  assert.equal(result('cathay-cube', { ...base, keyword: '京站', category: '百貨', amount: 1000 }).reward, 33);
  assert.equal(result('cathay-cube', { ...base, keyword: '享鴨', category: '餐飲', amount: 1000 }).reward, 33);
  assert.equal(result('cathay-cube', { ...base, keyword: '秀泰生活', category: '百貨', amount: 1000 }).reward, 33);
  assert.equal(result('taishin-richart', { ...base, keyword: '拓元售票', category: '餐飲', amount: 1000, channel: 'online' }).reward, 33);
});
