// 2027/1/2複查（v20270102c）：Richart 2027年1月 LINE Pay券開放日定版。
// 台新官網「Richart卡領券加碼最高8%」活動頁注意事項原文：一月
// 2027/1/5(二) 10:00起、二月 2027/1/29(五) 10:00起、三月
// 2027/2/26(五) 10:00起，每月限量250,000張。原「2026/12/31與
// 2027/1/5兩說法待確認」移除，三處文案只留單一日期；計算不變。
import test from 'node:test';
import assert from 'node:assert/strict';
import data from '../js/data.js';
import { result, claim } from './batch3-helpers.mjs';

test('Richart 1月LINE Pay券開放日定版2027/1/5，三處文案一致無待確認', () => {
  const card = data.cards.find((c) => c.id === 'taishin-richart');
  const rule = card.rules.find((r) => r.plan === 'Pay著刷' && r.validFrom === '2027-01-01');
  for (const text of [card.note, rule.conditions, rule.coupon.claim]) {
    assert.match(text, /1月券2027\/1\/5、2月券2027\/1\/29、3月券2027\/2\/26上午10:00開放/);
    assert.doesNotMatch(text, /開放日待確認|兩說法|建議12\/31先查看|待複查定版/);
  }
  assert.match(rule.coupon.claim, /每月限量250,000張/);
  assert.equal(card.verifiedAt, '2027-01-02');
});

test('Richart LINE Pay券計算不變：未確認23、確認後30、4/1無券回23', () => {
  const base = { payment: 'LINE Pay', date: '2027-01-15' };
  assert.equal(result('taishin-richart', base).reward, 23);
  const claimed = claim('taishin-richart', base, 'coupon');
  assert.equal(result('taishin-richart', claimed).reward, 30);
  const apr = result('taishin-richart', { payment: 'LINE Pay', date: '2027-04-01' });
  assert.equal(apr.reward, 23);
  assert.equal(apr.claimOptions.length, 0);
});
