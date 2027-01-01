// 2027/1/1 整批掃描（v20270101c）：查 21 張核心回饋停 2026/12/31 的卡，
// 16 張已公告 2027 權益（官網原文）整批更新，5 張未公告維持待確認估 0。
// Richart 1 月 LINE Pay 券開放日因台新活動頁系統暫停未定版，維持兩說法。
import test from 'node:test';
import assert from 'node:assert/strict';
import data from '../js/data.js';
import engine from '../js/engine.js';
import { result } from './batch3-helpers.mjs';

const D = '2027-01-15';
const card = id => data.cards.find(c => c.id === id);

function confirm(id, fields, labelPart) {
  const opts = result(id, fields).claimOptions.filter(o => o.kind === 'activity' && o.label.includes(labelPart));
  assert.equal(opts.length, 1, id + ' 應有確認選項：' + labelPart);
  return { ...fields, activityClaims: { [opts[0].key]: true } };
}

test('16 張已公告卡 2027-01-15 基本情境與到期日', () => {
  const cases = [
    // [id, 查詢, 預期回饋, benefitExpiry]
    ['ctbc-linepay', {}, 10, '2027-12-31'],
    ['esun-world', {}, 2, '2027-12-31'],
    ['esun-starlux', {}, 17, '2027-12-31'],
    ['cathay-eva', {}, 17, '2027-12-31'],
    ['cathay-asia-miles', {}, 11, '2027-12-31'],
    ['dbs-funlife', {}, 5, '2027-07-31'],
    ['dbs-eco', {}, 10, '2027-12-31'],
    ['mega-bt21', {}, 10, '2027-03-31'],
    ['mega-esec', {}, 5, '2027-06-30'],
    ['kgi-more-buy', {}, 7, '2027-12-31'],
    ['scsb-minions', {}, 12, '2027-12-31'],
    ['yuanta-diamond', {}, 12, '2027-12-31'],
    ['tcb-lohas', {}, 10, '2027-06-30'],
    ['hncb-i-shopping', { keyword: '蝦皮', category: '網購', channel: 'online', amount: 1000 }, 20, '2027-06-30'],
    ['hncb-super-diamond', {}, 10, '2027-06-30'],
    ['chb-my-love', {}, 5, '2027-06-30'],
  ];
  for (const [id, q, reward, expiry] of cases) {
    assert.equal(card(id).benefitExpiry, expiry, id + ' benefitExpiry');
    assert.equal(card(id).verifiedAt, '2027-01-01', id + ' verifiedAt');
    assert.equal(result(id, { date: D, ...q }).reward, reward, id + ' 2027-01-15 基本估值');
  }
});

test('到期日次日標待確認（expired），加碼不再沿用', () => {
  const after = [
    ['mega-bt21', '2027-04-01', { payment: '悠遊付', category: '行動支付' }, 10], // 指定支付加碼結束，只剩基本 1%
    ['hncb-super-diamond', '2027-07-01', {}, 10], // 基本保留但標待確認
    ['dbs-funlife', '2027-08-01', {}, 0],
    ['chb-my-love', '2027-07-01', { keyword: '家樂福', category: '超市量販', payment: '台灣Pay' }, 5],
  ];
  for (const [id, date, q, reward] of after) {
    const r = result(id, { date, ...q });
    assert.equal(r.expired, true, id + ' 到期後應標待確認');
    assert.equal(r.reward, reward, id + ' 到期後估值');
  }
});

test('未公告 5 張 2027 估 0 待確認', () => {
  for (const id of ['fubon-j', 'fubon-momo', 'ctbc-agoda', 'ctbc-chinaairlines', 'feib-happy-infinite']) {
    assert.equal(card(id).benefitExpiry, '2026-12-31', id);
    assert.equal(card(id).verifiedAt, '2027-01-01', id);
    const r = result(id, { date: D });
    assert.equal(r.reward, 0, id + ' 2027 應估 0');
    assert.equal(r.expired, true, id);
    assert.match(r.conditionsText, /待確認/, id);
  }
  // momo 上限 2,000 延至 1 月帳單不是費率延長：2027/1 通路查詢仍估 0
  assert.equal(result('fubon-momo', { date: D, keyword: 'momo購物網', category: '網購', channel: 'online', amount: 10000 }).reward, 0);
});

test('中信 LINE Pay：指定商店加碼 2027 未計入，國外實體 2.8%', () => {
  assert.equal(result('ctbc-linepay', { date: D, keyword: '蝦皮', category: '網購', channel: 'online', payment: 'LINE Pay' }).reward, 10);
  assert.equal(result('ctbc-linepay', { date: D, country: 'OVERSEAS', currency: 'USD' }).reward, 28);
  assert.equal(card('ctbc-linepay').baseValidUntil, undefined);
});

test('玉山世界休旅加碼：未確認不計入，確認滿 5 萬合計 3.2%', () => {
  const q = { date: D, keyword: '雄獅旅遊', category: '旅遊訂房', channel: 'online', amount: 50000 };
  assert.equal(result('esun-world', q).reward, 100); // 只基本 0.2%
  assert.equal(result('esun-world', confirm('esun-world', q, '指定休旅累積滿5萬')).reward, 1600);
  // 2027/7/1 休旅加碼結束
  const july = { ...q, date: '2027-07-01' };
  assert.equal(result('esun-world', july).reward, 100);
  // 國外實體加碼舊規則 2027 未計入，只基本 1%
  assert.equal(result('esun-world', { date: D, country: 'OVERSEAS', currency: 'USD' }).reward, 10);
});

test('國泰長榮：海外實體 10 元 1 哩、海外線上一般 15 元 1 哩', () => {
  assert.equal(result('cathay-eva', { date: D, country: 'OVERSEAS', currency: 'USD' }).reward, 34);
  assert.equal(result('cathay-eva', { date: D, country: 'OVERSEAS', currency: 'USD', channel: 'online', category: '海外消費' }).reward, 23);
  assert.equal(result('cathay-eva', { date: D, keyword: '長榮航空官網', category: '旅遊訂房', channel: 'online' }).reward, 34);
});

test('星展饗樂 2027 只計積分：王品/威秀雙倍，折扣等值結束，歐洲實體排除', () => {
  assert.equal(result('dbs-funlife', { date: D, keyword: '王品', category: '餐飲' }).reward, 10);
  assert.equal(result('dbs-funlife', { date: D, keyword: '王品百貨', category: '餐飲' }).reward, 5); // 百貨分店只基本
  assert.equal(result('dbs-funlife', { date: D, keyword: '威秀影城一般廳', category: '餐飲' }).reward, 10); // 非 6 折等值 400
  assert.equal(result('dbs-funlife', { date: D, country: 'FR', currency: 'EUR' }).reward, 0);
});

test('星展 eco：指定品牌補名單、指定地區擴充、AU 不在清單', () => {
  assert.equal(result('dbs-eco', { date: D, keyword: '鮮乳坊' }).reward, 100);
  assert.equal(result('dbs-eco', { date: D, keyword: 'Tesla', category: '交通' }).reward, 10); // 非充電資費不加碼
  assert.equal(result('dbs-eco', { date: D, keyword: 'Tesla充電資費', category: '交通' }).reward, 100);
  assert.equal(result('dbs-eco', { date: D, country: 'IT', currency: 'EUR' }).reward, 50);
  assert.equal(result('dbs-eco', { date: D, country: 'AU', currency: 'AUD' }).reward, 10);
});

test('兆豐 BT21：2027/4 指定支付不再加碼，台灣Pay 掃碼合計 2.5%', () => {
  const scan = { keyword: '台灣Pay掃碼', category: '行動支付', payment: '台灣Pay' };
  assert.equal(result('mega-bt21', { date: D, ...scan }).reward, 30); // 未確認登錄：指定支付 3%
  assert.equal(result('mega-bt21', confirm('mega-bt21', { date: D, ...scan }, '台灣Pay')).reward, 45);
  const apr = { date: '2027-04-15', ...scan };
  assert.equal(result('mega-bt21', apr).reward, 10); // 未確認：只基本 1%，不估 4.5%
  assert.equal(result('mega-bt21', confirm('mega-bt21', apr, '台灣Pay')).reward, 25); // 1%+1.5%
  assert.equal(result('mega-bt21', { date: '2027-04-15', payment: '悠遊付', category: '行動支付' }).reward, 10);
  assert.equal(result('mega-bt21', { date: D, payment: 'icash Pay', category: '行動支付' }).reward, 30); // 支付清單擴充
});

test('兆豐 e秒刷：網購上限 200/期，第三方支付不列網購', () => {
  const web = { date: D, keyword: 'momo購物網', category: '網購', channel: 'online' };
  assert.equal(result('mega-esec', { ...web, amount: 10000 }).reward, 250); // 加碼封頂 200 + 基本 50
  assert.equal(result('mega-esec', { ...web, payment: 'LINE Pay' }).reward, 5);
  assert.equal(card('mega-esec').rules.find(r => r.plan === '網購').capPeriod, '每期');
});

test('凱基魔Buy：滿 3 千門檻上下與 iPASS MONEY', () => {
  const q = { date: D, payment: 'iPASS MONEY', category: '行動支付' };
  assert.equal(result('kgi-more-buy', { ...q, amount: 3000 }).reward, 21); // 未確認登錄只基本
  assert.equal(result('kgi-more-buy', confirm('kgi-more-buy', { ...q, amount: 3000 }, '登錄')).reward, 120);
  assert.equal(result('kgi-more-buy', confirm('kgi-more-buy', { ...q, amount: 2999 }, '登錄')).reward, 21); // 未滿門檻
});

test('上海小小兵：2027 影城只基本，2026 影城 12%', () => {
  assert.equal(result('scsb-minions', { date: D, keyword: '威秀影城' }).reward, 12);
  assert.equal(result('scsb-minions', { date: '2026-12-15', keyword: '威秀影城' }).reward, 120);
});

test('合庫樂活通路補齊；華南 i網購上限 200 與門檻；彰銀全聯排除、登錄加碼結束', () => {
  assert.equal(result('tcb-lohas', { date: D, keyword: '安永鮮物', category: '餐飲' }).reward, 60);
  assert.equal(result('tcb-lohas', { date: D, keyword: '悠遊卡自動加值', category: '交通' }).reward, 60);
  const web = { date: D, keyword: '蝦皮', category: '網購', channel: 'online' };
  assert.equal(result('hncb-i-shopping', { ...web, amount: 10000 }).reward, 200);
  assert.equal(result('hncb-i-shopping', { ...web, amount: 300 }).reward, 6);
  const below = engine.bestForCard(card('hncb-i-shopping'),
    { country: 'TW', currency: 'TWD', channel: 'store', keyword: '蝦皮', category: '網購', payment: '實體刷卡', ...web, amount: 299 }, data);
  assert.ok(!below || below.reward === 0, '未滿 300 不給網購 2%');
  assert.equal(result('chb-my-love', { date: D, keyword: '全聯', category: '超市量販', payment: '台灣Pay' }).reward, 5);
  assert.equal(result('chb-my-love', { date: D, keyword: '家樂福', category: '超市量販', payment: '台灣Pay' }).reward, 30);
  assert.equal(result('chb-my-love', { date: D, payment: 'LINE Pay', category: '行動支付' }).reward, 5); // 登錄加碼 2027 未載
  const pre = result('chb-my-love', { date: D, keyword: '家樂福', category: '超市量販', payment: '台灣Pay' }).prerequisite;
  assert.match(pre.label + pre.failText, /LINE個人化服務/);
});
