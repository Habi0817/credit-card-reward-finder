import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const DATA = require('../js/data.js');
const E = require('../js/engine.js');

const q = (o) => ({ keyword: '一般商店', category: '一般消費', payment: 'LINE Pay',
  amount: 100000, country: 'TW', currency: 'TWD', date: '2027-01-02', channel: 'store', ...o });
const owned = (o) => E.rankCards(DATA, ['ubot-laidian'], q(o)).owned[0];
function confirmed(o) {
  const initial = owned(o);
  const opt = initial.claimOptions.find((x) => x.kind === 'activity');
  assert.ok(opt, '應有活動名額確認選項');
  return owned({ ...o, activityClaims: { [opt.key]: true } });
}

// 聯邦賴點卡 2027（官網 2026-12-30 核對）：邊界 12/31、1/1、6/30、7/1。
test('賴點卡 LINE Pay加碼上限 2026年200點、2027上半年600點，7/1到期後只基本1%', () => {
  assert.equal(owned({ date: '2026-12-31' }).reward, 1200); // 基本1000＋加碼上限200
  assert.equal(owned({ date: '2027-01-01' }).reward, 1600); // 基本1000＋加碼上限600
  assert.equal(owned({ date: '2027-06-30' }).reward, 1600);
  const after = owned({ date: '2027-07-01' });
  assert.equal(after.reward, 1000);
  assert.equal(after.bestEligible, false);
  // 單筆門檻：99元不加碼、100元加碼
  assert.equal(owned({ amount: 99 }).reward, 1);
  assert.equal(owned({ amount: 100 }).reward, 2);
  // 新戶6%只列 conditionalUpside、不計入 reward
  const r = owned({ date: '2027-01-01' });
  assert.equal(r.reward, 1600);
  assert.equal(r.conditionalUpsideReward, 600);
});

test('賴點卡偶數日指定通路（2027）確認名額後分段封頂，奇數日/未列名/實體不加碼', () => {
  for (const keyword of ['麥當勞', 'IKEA', '唐吉訶德', '王品集團', '享鴨', '輕井澤', '鞋全家福', '咕咕G']) {
    const r = confirmed({ keyword, category: '餐飲' });
    assert.equal(r.reward, 1700, keyword); // 基本1000＋LINE Pay加碼600＋偶數日100
    assert.equal(r.rate, 7, keyword);
    assert.equal(r.conditionalUpsideReward, 600, keyword);
  }
  // 未確認名額不計偶數日5%，只剩2%
  assert.equal(owned({ keyword: '麥當勞', category: '餐飲' }).reward, 1600);
  // 奇數日只2%、未列名商家偶數日只2%、實體刷卡偶數日只1%
  assert.equal(owned({ keyword: '麥當勞', category: '餐飲', date: '2027-01-03', amount: 10000 }).reward, 200);
  assert.equal(owned({ keyword: '未列名餐廳', category: '餐飲', amount: 10000 }).reward, 200);
  assert.equal(owned({ keyword: '麥當勞', category: '餐飲', payment: '實體刷卡', amount: 10000 }).reward, 100);
  // 鞋全家福含「全家」字串但非便利超商，不得被超商排除誤殺；全家超商仍歸零
  assert.equal(owned({ keyword: '全家', category: '超商', amount: 10000 }).reward, 0);
});

test('賴點卡韓國2027Q1吃喝25%/旅遊購物8%分段封頂，未確認或4/1後只國外3%', () => {
  const eat = { keyword: 'CU', category: '超商', country: 'KR', currency: 'KRW', date: '2027-02-02' };
  assert.equal(confirmed(eat).reward, 3440); // 基本3000＋100＋200＋140
  assert.equal(confirmed({ ...eat, amount: 10000 }).reward, 740); // 300＋100＋200＋140
  assert.equal(owned({ ...eat, amount: 10000 }).reward, 300); // 未確認名額只3%
  assert.equal(owned({ ...eat, date: '2027-04-01', amount: 10000 }).reward, 300); // 活動結束
  const shop = { keyword: '樂天百貨', category: '百貨', country: 'KR', currency: 'KRW', date: '2027-02-02' };
  assert.equal(confirmed(shop).reward, 3250); // 基本3000＋VISA150＋賴點卡100
  assert.equal(owned({ ...shop, amount: 10000 }).reward, 300);
});

test('賴點卡歐洲實體3%、TikTok 2027歸零、保費 LINE Pay 不加碼', () => {
  assert.equal(owned({ country: 'DE', currency: 'EUR', payment: '實體刷卡', amount: 10000 }).reward, 300);
  assert.equal(owned({ keyword: 'TikTok', category: '影音訂閱', channel: 'online', amount: 10000 }).reward, 0);
  assert.equal(owned({ keyword: '保費', category: '保費', amount: 10000 }).reward, 100); // 只基本1%
});
