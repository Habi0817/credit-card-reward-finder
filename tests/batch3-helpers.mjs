// 本批測試固定交易日，確認狀態及額度鍵一律由當次卡片結果取得。
import assert from 'node:assert/strict';
import data from '../js/data.js';
import engine from '../js/engine.js';

export const local = {
  country: 'TW', currency: 'TWD', date: '2026-12-17', amount: 1000, channel: 'store',
  keyword: '一般商店', category: '一般消費', payment: '實體刷卡'
};
export const line = { payment: 'LINE Pay' };
export const fuel = { keyword: '中油直營', category: '加油', payment: '中油Pay' };
export const qr = { keyword: '台灣Pay掃碼', category: '行動支付', payment: '台灣Pay' };

export function result(id, fields, catalog = data) {
  const card = catalog.cards.find(c => c.id === id);
  const r = engine.bestForCard(card, { ...local, ...fields }, catalog);
  assert.ok(r, id + ' 已持卡應有結果');
  return r;
}

export function claim(id, fields, kind = 'activity', catalog = data, checked = true) {
  const options = result(id, fields, catalog).claimOptions.filter(o => o.kind === kind);
  assert.equal(options.length, 1, id + ' 應提供唯一適用的確認選項');
  return { ...fields, [kind + 'Claims']: { [options[0].key]: checked } };
}

export function part(row, kind, limit) {
  assert.ok(Array.isArray(row.parts), '應提供分項試算');
  const matches = row.parts.filter(p => p.kind === kind && (limit === undefined || p.limit === limit));
  assert.equal(matches.length, 1, kind + ' 應有一項符合上限 ' + limit);
  return matches[0];
}

export function field(row, kind, limit) {
  assert.ok(Array.isArray(row.usageFields), '應可選填累積或已用值');
  const matches = row.usageFields.filter(p => p.kind === kind && (limit === undefined || p.limit === limit));
  assert.equal(matches.length, 1, kind + ' 應有一個欄位符合上限 ' + limit);
  assert.ok(matches[0].key);
  return matches[0];
}
