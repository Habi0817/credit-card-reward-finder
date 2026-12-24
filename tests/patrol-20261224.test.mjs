import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const DATA = require('../js/data.js');
const E = require('../js/engine.js');

const q = (o) => ({ keyword: '一般商店', category: '一般消費', payment: '實體刷卡',
  amount: 10000, country: 'TW', currency: 'TWD', date: '2026-12-23', channel: 'store', ...o });
const owned = (id, o) => E.rankCards(DATA, [id], q(o)).owned[0];

// 2026-12-23 巡檢：Panda J 誤算 PX GO! 全聯線上購（別名未歸一，排除清單只有全聯/大全聯）。
test('Panda J PX GO! 全形半形別名歸一，全聯/大全聯線上線下排除歸零', () => {
  for (const kw of ['PX GO!', 'ＰＸ　ＧＯ！', 'PXGo!', '全聯全電商', '全電商', '大全聯全電商']) {
    assert.equal(owned('rakuten-panda-j', { keyword: kw, category: '網購', channel: 'online' }).reward, 0, kw);
  }
  assert.equal(owned('rakuten-panda-j', { keyword: '全聯' }).reward, 0);
  assert.equal(owned('rakuten-panda-j', { keyword: '大全聯' }).reward, 0);
  // 一般商店不誤殺
  assert.equal(owned('rakuten-panda-j', {}).reward, 50);
  // 掃其他卡：UniCard PX GO 維持 0；CUBE 全聯網購不得從玩數位 0.3% 備援漏出，
  // 門市集精選 2% 指定通路保留
  assert.equal(owned('esun-unicard', { keyword: 'PX GO!', category: '網購', channel: 'online', payment: 'PX Pay' }).reward, 0);
  assert.equal(E.rankCards(DATA, ['cathay-cube'], q({ keyword: 'PX GO!', category: '網購', channel: 'online' })).owned.length, 0);
  assert.equal(owned('cathay-cube', { keyword: '全聯', category: '超市量販' }).reward, 200);
});

// 2026-12-23 巡檢：Panda J 漏排除醫療費、電信費及稅款。
test('Panda J 排除醫療費/電信費/稅款，一般消費不誤殺', () => {
  for (const kw of ['臺大醫院醫療費', '中華電信電信費', '綜合所得稅', '診所掛號', '電信帳單', '房屋稅', '繳稅']) {
    assert.equal(owned('rakuten-panda-j', { keyword: kw }).reward, 0, kw);
  }
  assert.equal(owned('rakuten-panda-j', { keyword: '一般商店' }).reward, 50);
  assert.equal(owned('rakuten-panda-j', { keyword: '藥局' }).reward, 50);
});

// 2026-12-24 巡檢：Panda J 逐筆無條件捨去至元，網站卻四捨五入進位。
test('Panda J 逐筆無條件捨去：100/199→0、200→1、300→1', () => {
  for (const [amount, reward] of [[100, 0], [199, 0], [200, 1], [300, 1], [10000, 50]]) {
    assert.equal(owned('rakuten-panda-j', { amount }).reward, reward, String(amount));
  }
  // 指定通路與海外同樣捨去（合計捨去一次）
  assert.equal(owned('rakuten-panda-j', { keyword: '商店', payment: 'LINE Pay', category: '行動支付', amount: 333 }).reward, 9);
  assert.equal(owned('rakuten-panda-j', { keyword: '商店', country: 'JP', currency: 'JPY', amount: 333 }).reward, 13);
  // 站內載明捨入的其他卡：Richart 已 floor、foodpanda 四捨五入（預設）不退步
  const panda = DATA.cards.find((c) => c.id === 'ctbc-foodpanda');
  assert.ok(panda.rules.filter((r) => /四捨五入/.test(r.conditions)).every((r) => r.rounding !== 'floor'));
});

// 2026-12-24 巡檢：Richart 數趣刷誤算 PChome 電子票券/儲值為 3.3%。
test('Richart 數趣刷排除電子票券/儲值，混合訂單整筆不適用加碼', () => {
  const rich = (keyword) => owned('taishin-richart',
    { keyword, category: '網購', channel: 'online', date: '2026-12-24' }).reward;
  assert.equal(rich('PChome電子票券'), 30);
  assert.equal(rich('PChome儲值'), 30);
  assert.equal(rich('蝦皮電子票券'), 30);
  assert.equal(rich('momo儲值'), 30);
  assert.equal(rich('PChome耳機加電子票券'), 30);
  assert.equal(rich('PChome耳機'), 330);
  assert.equal(owned('taishin-richart', { keyword: 'Netflix', category: '影音訂閱', channel: 'online', date: '2026-12-24' }).reward, 330);
  // CUBE 玩數位同類排除不退步
  assert.equal(owned('cathay-cube', { keyword: 'PChome電子票券', category: '網購', channel: 'online' }).reward, 30);
  assert.equal(owned('cathay-cube', { keyword: 'PChome耳機', category: '網購', channel: 'online' }).reward, 330);
});

// 2026-12-24 巡檢：Richart 漏列 2027 Q1 LINE Pay 加碼券（每月領券+0.7%、
// 每戶每月上限300點，1月券2026/12/31 10:00開放），與2026舊1.5%券區分。
test('Richart 2027 Q1 LINE Pay 加碼券：未確認23、確認30、4/1無選項、300封頂', () => {
  const card = DATA.cards.find((c) => c.id === 'taishin-richart');
  const base = { keyword: '一般商店', category: '一般消費', payment: 'LINE Pay',
    amount: 1000, country: 'TW', currency: 'TWD', channel: 'store' };
  const at = (date, extra = {}) => E.bestForCard(card, { ...base, date, ...extra }, DATA);
  const claimed = (date, amount = 1000) => {
    const r = at(date, { amount });
    assert.equal(r.claimOptions.length, 1, date + ' 應有領券確認選項');
    return at(date, { amount, couponClaims: { [r.claimOptions[0].key]: true } });
  };
  // 舊券 12/31 維持 23／38
  assert.equal(at('2026-12-31').reward, 23);
  assert.equal(claimed('2026-12-31').reward, 38);
  for (const d of ['2027-01-01', '2027-01-31', '2027-02-01', '2027-03-31']) {
    assert.equal(at(d).reward, 23, d + ' 未確認不計入');
    assert.equal(claimed(d).reward, 30, d + ' 確認後 2.3+0.7=3%');
  }
  // 4/1 無新活動：23 且無領券選項
  assert.equal(at('2027-04-01').reward, 23);
  assert.equal(at('2027-04-01').claimOptions.length, 0);
  // 上限300點封頂：100,000 確認後 2,300+300
  assert.equal(claimed('2027-02-01', 100000).reward, 2600);
  // 條件文字寫清每月領券與領取時間
  const rule = card.rules.find((r) => r.plan === 'Pay著刷' && r.validFrom === '2027-01-01');
  assert.match(rule.conditions, /2027\/1\/1~3\/31每月/);
  assert.match(rule.coupon.claim, /1月券2026\/12\/31 10:00開放領取/);
  assert.equal(rule.coupon.cap, 300);
  // 到期提醒：舊券12/31與新券3/31都列（90天窗內）
  const dec = E.expiringOffers(DATA, ['taishin-richart'], '2026-12-24', 90);
  assert.ok(dec.some((o) => /LINE Pay加碼券（加碼 1\.5%）/.test(o.name) && o.expiry === '2026-12-31'));
  const jan = E.expiringOffers(DATA, ['taishin-richart'], '2027-01-15', 90);
  assert.ok(jan.some((o) => /LINE Pay加碼券（加碼 0\.7%）/.test(o.name) && o.expiry === '2027-03-31'));
});
