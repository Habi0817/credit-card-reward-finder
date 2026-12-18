// 只補單一規則的測試商家。正式 DATA 沒有這兩個方案的指定清單，樣本不能作為銀行條款依據。
import DATA from '../js/data.js';

export function designatedSample(cardId, plan, keyword) {
  const sample = structuredClone(DATA);
  const rule = sample.cards.find(c => c.id === cardId)?.rules.find(r => r.plan === plan);
  if (!rule) throw new Error('找不到樣本方案 ' + cardId + ' / ' + plan);
  rule.merchants = [keyword];
  return sample;
}
