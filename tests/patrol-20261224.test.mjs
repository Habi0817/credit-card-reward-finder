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
  assert.match(rule.coupon.claim, /1月券開放日待確認（2026\/12\/31 10:00與2027\/1\/5 10:00兩說法，建議12\/31先查看）、2月券2027\/1\/29、3月券2027\/2\/26上午10:00開放/);
  assert.match(rule.coupon.claim, /每月限量250,000張/);
  assert.match(rule.coupon.claim, /入帳期限1月2027\/2\/15、2月2027\/3\/15、3月2027\/4\/15/);
  assert.equal(rule.coupon.cap, 300);
  // 到期提醒：舊券12/31與新券3/31都列（90天窗內）
  const dec = E.expiringOffers(DATA, ['taishin-richart'], '2026-12-24', 90);
  assert.ok(dec.some((o) => /LINE Pay加碼券（加碼 1\.5%）/.test(o.name) && o.expiry === '2026-12-31'));
  const jan = E.expiringOffers(DATA, ['taishin-richart'], '2027-01-15', 90);
  assert.ok(jan.some((o) => /LINE Pay加碼券（加碼 0\.7%）/.test(o.name) && o.expiry === '2027-03-31'));
});

// 2026-12-24 巡檢：票券收納夾等實體配件被「票券」排除誤傷（Richart 數趣刷、CUBE 玩數位同類）。
test('Richart/CUBE 票券收納配件不排除，真電子票券/儲值仍排除', () => {
  const shop = (id, kw, o = {}) => owned(id, { keyword: kw, category: '網購', channel: 'online', date: '2026-12-24', ...o });
  for (const id of ['taishin-richart', 'cathay-cube']) {
    assert.equal(shop(id, 'PChome票券收納夾').reward, 330, id);
    assert.equal(shop(id, 'PChome文件收納夾').reward, 330, id);
    assert.equal(shop(id, 'PChome禮券收納盒').reward, 330, id);
    assert.equal(shop(id, 'PChome票夾').reward, 330, id);
    assert.equal(shop(id, 'PChome票券收納夾＋電子票券').reward, 30, id);
    assert.equal(shop(id, 'PChome電子票券').reward, 30, id);
    assert.equal(shop(id, 'PChome儲值').reward, 30, id);
    assert.equal(shop(id, 'PChome耳機').reward, 330, id);
  }
});

// UniCard 精選商家（含拓元）＋2027上半年延長（玉山官網 2026-12-24 核對）。
test('UniCard 精選商家拓元簡單選3%、任意選條件式3.5%，2027名單增刪邊界', () => {
  const uni = (o) => owned('esun-unicard', { keyword: '拓元售票', category: '一般消費', channel: 'online',
    amount: 8180, date: '2026-12-26', ...o });
  const r = uni({});
  assert.equal(r.reward, 245);
  assert.equal(r.rate, 3);
  assert.equal(r.conditionalEstimate, true); // 帳單e化＋自扣前提未確認
  assert.equal(r.bestEligible, false);
  // 任意選選入8家才有3.5%：條件式加碼顯示、未計入預估（245+41=286；16360→491+82=573）
  assert.equal(r.conditionalUpsideReward, 41);
  assert.match(r.conditionalUpside.note, /任意選將此通路選入8家/);
  const r2 = uni({ amount: 16360 });
  assert.deepEqual([r2.reward, r2.conditionalUpsideReward], [491, 82]);
  // 第三方支付不認列精選商家
  assert.equal(uni({ payment: 'LINE Pay', amount: 1000 }).reward, 10);
  // 邊界：2026/12/31、2027/1/1、6/30 簡單選3%；7/1 僅基本1%
  for (const d of ['2026-12-31', '2027-01-01', '2027-06-30'])
    assert.equal(uni({ amount: 1000, date: d }).reward, 30, d);
  assert.equal(uni({ amount: 1000, date: '2027-07-01' }).reward, 10);
  // 2027新增：美廉社/秀泰影城/好樂迪KTV（2026僅基本）；刪除：屈臣氏/昇恆昌（2027僅基本）
  const at = (kw, date, o = {}) => owned('esun-unicard',
    { keyword: kw, category: '一般消費', channel: 'store', amount: 1000, date, ...o }).reward;
  for (const kw of ['美廉社', '秀泰影城', '好樂迪KTV']) {
    assert.equal(at(kw, '2026-12-31'), 10, kw);
    assert.equal(at(kw, '2027-01-01'), 30, kw);
  }
  for (const kw of ['屈臣氏', '昇恆昌']) {
    assert.equal(at(kw, '2026-12-31'), 30, kw);
    assert.equal(at(kw, '2027-01-01'), 10, kw);
  }
  // 街口支付2026百大行動支付3%、2027移除僅基本；LINE Pay延長至2027/6/30
  assert.equal(at('一般商店', '2026-12-31', { payment: '街口支付' }), 30);
  assert.equal(at('一般商店', '2027-01-01', { payment: '街口支付' }), 10);
  assert.equal(at('一般商店', '2027-06-30', { payment: 'LINE Pay' }), 30);
  assert.equal(at('一般商店', '2027-07-01', { payment: 'LINE Pay' }), 10);
});

// 聯邦 LINE Bank 指定通路含拓元/KKTIX/MyCard（聯邦活動官網 2026-12-24 核對，2026/8/1~2027/7/31）。
test('LINE Bank 購票通路拓元加碼3%月上限300，完整指定名單與邊界', () => {
  const lb = (o) => owned('ubot-line-bank', { keyword: '拓元售票', category: '一般消費',
    channel: 'online', amount: 8180, date: '2026-12-26', ...o });
  assert.equal(lb({}).reward, 327);
  assert.equal(lb({ amount: 16360 }).reward, 464); // 基本164＋加碼封頂300
  for (const kw of ['tixCraft拓元', 'KKTIX', 'MyCard', 'LINE TV', 'KKTV', 'CatchPlay', 'KKBOX',
    '愛爾達ELTA TV', 'Blizzard', 'Garena'])
    assert.equal(lb({ keyword: kw, amount: 1000 }).reward, 40, kw);
  assert.equal(lb({ amount: 1000, date: '2027-07-31' }).reward, 40);
  assert.equal(lb({ amount: 1000, date: '2027-08-01' }).reward, 10);
});
