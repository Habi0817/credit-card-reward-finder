import test from 'node:test';
import assert from 'node:assert/strict';
import engine from '../js/engine.js';
import data from '../js/data.js';
import { result, claim, field, line, fuel, qr } from './batch3-helpers.mjs';
import { designatedSample } from './designated-sample.mjs';

test('T18 小小兵整卡每期額度含指定影城，改用一般消費不能重領', () => {
  const id = 'scsb-minions', q = { keyword: '威秀', amount: 10000 };
  const r = result(id, q);
  const total = field(r, 'used', 1000), cinema = field(r, 'used', 200);
  assert.equal(r.reward, 200);
  assert.equal(result(id, { ...q, usage: { [total.key]: 950 } }).reward, 50);
  assert.equal(result(id, { ...q, usage: { [total.key]: 1000 } }).reward, 0);
  const alternative = result(id, { ...q, usage: { [total.key]: 500, [cinema.key]: 200 } });
  assert.equal(alternative.reward, 123);
  assert.equal(field(alternative, 'used', 200).value, 200);
});

test('T18 樂活每類與三類合計只取更小餘額，基本 1% 不受影響', () => {
  const id = 'tcb-lohas', q = { keyword: '高鐵', category: '交通', amount: 3000 };
  const r = result(id, q);
  const shared = field(r, 'used', 300), transport = field(r, 'used', 100);
  const other = result(id, { keyword: '杏一', category: '藥妝' });
  assert.equal(field(other, 'used', 300).key, shared.key);
  assert.notEqual(field(other, 'used', 100).key, transport.key);
  for (const [all, single, reward] of [[0, 0, 130], [250, 50, 80], [299, 99, 31], [300, 100, 30]]) {
    const usage = { [shared.key]: all, [transport.key]: single };
    assert.equal(result(id, { ...q, usage }).reward, reward);
  }
});

test('T19 週三定額不能部分贈點，T20 單筆現折沒有跨筆已用欄位', () => {
  const id = 'esun-unicard';
  const yes = claim(id, { date: '2026-12-23', keyword: '全聯', category: '超市量販', payment: '全支付' }, 'coupon');
  const key = field(result(id, yes), 'used', 100).key;
  for (const used of [1, 50, 100]) assert.equal(result(id, { ...yes, usage: { [key]: used } }).reward, 0);
  const d = 'sinopac-daway';
  const r = result(d, claim(d, { ...line, date: '2026-11-15', amount: 20000 }, 'coupon'));
  assert.deepEqual(r.usageFields.map(x => x.unit), ['點']);
  assert.equal(r.couponReward, 300);
});

test('T22 資料 271 條，數值上限必須有期間或明示期間待確認', () => {
  const rules = data.cards.flatMap(c => c.rules);
  assert.equal(rules.length, 276); // +1（20270102e：凱基魔BUY非新臺幣請款國外消費拆分）+1（20270102b：foodpanda國外實體2027續期） // +2（20270101e：台新威秀七折Richart/新光三越各一條）+1（20270101d：UniCard玉山Wallet指定付款路徑拆分）+7（20270101c：玉山世界休旅1、國泰長榮海外實體/國外一般2、星展饗樂雙倍積分與一般分段3、BT21掃碼2027/4起1） 旅遊滿額禮改卡片層級conditionalOffers不計規則（20270101b）；+UniCard綠色交通/旅遊滿額禮兩條（20270101a） +賴點卡2027四條（2026-12-30）+幣倍/好饗/數趣拆分三條（20261230c）+U Bear Google Play/特店分期兩條（20261231a）+U Bear icash三條/Panda J 2027兩條（20261231b）+UniCard週三玉山日2027一條（20261231c）
  assert.deepEqual(rules.filter(r => r.cap != null && !r.capPeriod).map(r => r.plan), []);
  assert.deepEqual(rules.filter(r => r.capIsAddon && r.addonRate == null && !r.splitPending), []);
});

test('T22 加碼未拆不能把總額等於上限當成加碼恰達', () => {
  const id = 'fubon-j', q = { keyword: 'Suica', category: '交通', amount: 2000,
    country: 'JP', currency: 'JPY', payment: 'Apple Pay', channel: 'online' };
  const r = result(id, claim(id, q));
  assert.equal(r.reward, 200);
  assert.doesNotMatch(JSON.stringify(r.capRows), /恰達/);
  assert.match(r.pendingNotes.join(' '), /拆分待確認/);
  assert.equal(r.bestEligible, false);
});

test('T22 哩程加速器按帳單消費 50,000 元，超額改一般速度', () => {
  const id = 'cathay-asia-miles', q = { keyword: '星巴克', category: '餐飲', amount: 60000 };
  const r = result(id, q);
  const spend = field(r, 'spent', 50000);
  assert.equal(r.reward, 1133 + 113);
  assert.equal(r.usageFields.length, 1);
  assert.equal(result(id, { ...q, usage: { [spend.key]: 50000 } }).reward, 678);
  assert.equal(result(id, { ...q, amount: 2000, usage: { [spend.key]: 49000 } }).reward, 34);
});

test('T22 momo 以結帳期確認較高上限，不能以消費月份代替', () => {
  const id = 'fubon-momo', q = { keyword: 'momo', category: '網購', channel: 'online', amount: 80000 };
  assert.equal(result(id, q).reward, 1000);
  const yes = claim(id, q);
  assert.equal(result(id, yes).reward, 2000);
  assert.equal(result(id, { ...q, amount: 1000 }).reward, 30);
  assert.equal(result(id, { ...yes, payment: 'LINE Pay' }).reward, 0);
});

test('T23 上限分組在同一期間與單位內雙向排序，跨組固定順序', () => {
  const row = (cap, capPeriod, capUnit) => ({ cap, capPeriod, capUnit, netReward: 1 });
  const rows = [row(150, '每月', '點'), row(300, '每月', '點'), row(200, '每期', '點'), row(175, '每月', '元')];
  const asc = engine.sortResults(rows, 'cap', 'asc');
  const desc = engine.sortResults(rows, 'cap', 'desc');
  assert.equal(asc.indexOf(rows[1]), asc.indexOf(rows[0]) + 1);
  assert.equal(desc.indexOf(rows[0]), desc.indexOf(rows[1]) + 1);
  for (const i of [2, 3]) assert.equal(asc.indexOf(rows[i]), desc.indexOf(rows[i]));
});

const even = { ...line, date: '2026-12-18', category: '餐飲', keyword: '樣本餐廳' };
for (const [id, fields, catalog = data] of [
  ['ubot-laidian', even, designatedSample('ubot-laidian', '偶數日指定通路', even.keyword)],
  ['esun-ubear', fuel], ['mega-bt21', qr], ['first-ileo', qr]
]) {
  test('T23 確認有效可疊加優惠後回饋不得減少，逐額及半用、用完對照 ' + id, () => {
    const yes = claim(id, { ...fields, amount: 5000 }, 'activity', catalog);
    const limits = result(id, yes, catalog).usageFields.filter(f => f.kind === 'used');
    assert.equal(limits.length, 2);
    for (const a of [0, 0.5, 1]) for (const b of [0, 0.5, 1]) {
      const usage = Object.fromEntries(limits.map((f, i) => [f.key, Math.floor(f.limit * [a, b][i])]));
      for (const amount of [100, 999, 1000, 2999, 3000, 3333, 4000, 5000, 7500, 10000, 20000, 30000]) {
        const before = result(id, { ...fields, amount, usage }, catalog);
        const after = result(id, { ...yes, amount, usage }, catalog);
        assert.ok(after.reward >= before.reward, JSON.stringify({ id, amount, usage }));
        assert.equal(after.reward, after.parts.reduce((n, p) => n + p.amount, 0));
        assert.ok(after.parts.every(p => p.raw >= 0 && p.amount >= 0));
      }
    }
  });
}

test('T18 結帳資格改回未確認不能把先前已得 1,500 重設成零', () => {
  const id = 'fubon-momo', q = { keyword: 'momo', category: '網購', channel: 'online', amount: 80000 };
  const yes = claim(id, q);
  const key = field(result(id, yes), 'used', 2000).key;
  const usage = Object.freeze({ [key]: 1500 });
  assert.equal(result(id, { ...yes, usage }).reward, 500);
  const unknown = result(id, { ...q, usage });
  assert.equal(unknown.reward, 0);
  assert.match(unknown.pendingNotes.join(' '), /已用|已取得/);
  assert.equal(result(id, { ...yes, usage }).reward, 500);
});

test('T22 交通卡儲值即使輸入實體門市也不能回退日本門市 3%', () => {
  const id = 'fubon-j', q = { country: 'JP', currency: 'JPY', channel: 'store', category: '交通', payment: 'Apple Pay', amount: 2400 };
  for (const name of ['Suica', 'PASMO', 'ICOCA']) {
    const x = { ...q, keyword: name + '儲值' };
    assert.equal(result(id, x).reward, 0);
    assert.equal(result(id, claim(id, x)).reward, 0);
  }
  assert.equal(result(id, { ...q, category: '餐飲', keyword: '一般餐廳' }).reward, 72);
});

test('T11 不存在的入帳日不可充當空白或有效日期', () => {
  const q = { keyword: '好市多門市', category: '超市量販', amount: 30000, date: '2027-02-01' };
  assert.equal(result('fubon-costco', { ...q, postingDate: '2027-02-29' }).reward, 0);
  assert.equal(result('fubon-costco', { ...q, postingDate: '2027-02-28' }).reward, 600);
});

test('T13 只寫分期仍排除，非分期和一次付清照常試算', () => {
  for (const [keyword, category, channel, reward] of [
    ['Costco 官網', '網購', 'online', 300], ['好市多門市', '超市量販', 'store', 200],
    ['Costco 自助加油站', '加油', 'store', 300], ['一般商店', '一般消費', 'store', 100]
  ]) {
    const run = suffix => result('fubon-costco', { keyword: keyword + suffix, category, channel, amount: 10000,
      postingDate: '2026-12-19' }).reward;
    for (const suffix of ['分期', '分期交易', '分期付款']) assert.equal(run(suffix), 0);
    for (const suffix of ['非分期', '一次付清']) assert.equal(run(suffix), reward);
  }
});

test('T21 點數本體與券同單位，卡片預設不可蓋掉獨立活動單位', () => {
  const id = 'esun-unicard', meal = { keyword: '享鴨', category: '餐飲', amount: 5000 };
  const dinner = result(id, claim(id, meal, 'coupon'));
  assert.deepEqual(dinner.parts.map(p => [p.amount, p.unit]), [[50, '點'], [150, '點']]);
  const open = { keyword: '7-ELEVEN', category: '超商', payment: 'OPEN錢包', amount: 300 };
  assert.equal(result(id, claim(id, open)).parts[0].unit, 'OPENPOINT');
  const r = 'taishin-richart';
  assert.deepEqual(result(r, claim(r, line, 'coupon')).parts.map(p => p.unit), ['點', '點']);
  assert.equal(result('ctbc-foodpanda', { keyword: 'foodpanda', category: '外送' }).parts[0].unit, '胖達幣');
});
