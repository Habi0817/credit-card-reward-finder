import test from 'node:test';
import assert from 'node:assert/strict';
import E from '../js/engine.js';
import DATA from '../js/data.js';

// 金額一律為新台幣等值，currency 是請款幣別。1.5% 是本工具的預估費率。
const jp = {
  keyword: '', category: '日本消費', amount: 1000, date: '2026-12-18',
  payment: '實體刷卡', country: 'JP', currency: 'JPY', channel: 'store'
};
const us = { ...jp, country: 'US', currency: 'USD', category: '海外消費' };
const cards = new Map(DATA.cards.map(card => [card.id, card]));

function lookup(id, query) {
  const row = E.bestForCard(cards.get(id), query, DATA);
  assert.ok(row, id + ' 應保留本筆持卡結果');
  return row;
}

function confirmActivity(id, query) {
  const option = lookup(id, query).claimOptions.find(o => o.kind === 'activity');
  assert.ok(option, id + ' 本次交易可確認登錄');
  return { ...query, activityClaims: { [option.key]: true } };
}

const amounts = r => [r.reward, r.fxFee, r.netReward];

for (const [label, patch, gross] of [
  ['日圓實體卡', {}, 50],
  ['日圓 Apple Pay 門市', { payment: 'Apple Pay' }, 50],
  ['日本美元仍屬外幣', { currency: 'USD' }, 50],
  ['日本藥妝門市', { category: '藥妝' }, 50],
  ['美國門市', us, 50],
  ['英國門市', { ...us, country: 'GB', currency: 'GBP' }, 50],
  ['日本台幣', { currency: 'TWD' }, 10],
  ['請款幣別不明', { currency: '' }, 10],
  ['Samsung Pay', { payment: 'Samsung Pay' }, 10],
  ['線上交易', { channel: 'online' }, 10],
  ['Apple Pay 未說明交易型態', { payment: 'Apple Pay', channel: '' }, 10],
  ['未指定交易型態', { channel: '' }, 10],
  ['澳洲澳幣', { ...us, country: 'AU', currency: 'AUD' }, 10],
  ['地點僅填其他', { ...us, country: 'OTHER' }, 10]
]) {
  test('T09 星展 eco ' + label, () => {
    const r = lookup('dbs-eco', { ...jp, ...patch });
    assert.deepEqual(amounts(r), [gross, 15, gross - 15]);
    assert.equal(r.fxFeeEstimated, true);
    assert.equal(r.bestEligible, false);
  });
}

const localCurrencies = { JP: 'JPY', KR: 'KRW', TH: 'THB' };
for (const [country, local] of Object.entries(localCurrencies)) {
  for (const currency of [...Object.values(localCurrencies), 'USD']) {
    test('T10 樂天 Panda J 門市 ' + country + '／' + currency, () => {
      const q = { ...(country === 'JP' ? jp : us), country, currency };
      const gross = local === currency ? 40 : 15;
      assert.deepEqual(amounts(lookup('rakuten-panda-j', q)), [gross, 15, gross - 15]);
    });
  }
}

test('T10 樂天 Panda J 網購、型態不明、美國、幣別空白保留海外一般 1.5%', () => {
  for (const q of [us, { ...jp, channel: 'online', category: '網購' }, { ...jp, channel: '' }, { ...jp, currency: '' }]) {
    assert.deepEqual(amounts(lookup('rakuten-panda-j', q)), [15, 15, 0]);
  }
});

for (const country of ['GB', 'FR', 'DE']) {
  const store = { ...us, country, currency: country === 'GB' ? 'GBP' : 'EUR' };
  const online = { ...store, channel: 'online', category: '網購' };
  test('T11 BT21 ' + country + ' 一般及指定行動支付、門市及網購均不適用海外方案', () => {
    for (const q of [store, online]) {
      for (const payment of ['實體刷卡', 'Apple Pay']) {
        const row = lookup('mega-bt21', { ...q, payment });
        assert.deepEqual(amounts(row), [0, 15, -15]);
        assert.equal(row.bestEligible, false);
      }
    }
  });
  test('T11 滙豐現金回饋御璽 ' + country + ' 實體排除、明確網購保留', () => {
    const id = 'hsbc-cashback-signature';
    assert.deepEqual(amounts(lookup(id, store)), [0, 15, -15]);
    assert.deepEqual(amounts(lookup(id, { ...store, channel: '' })), [0, 15, -15]);
    assert.deepEqual(amounts(lookup(id, online)), [22, 15, 7]);
  });
  test('T11 樂天 Panda J ' + country + ' 區分歐洲經濟區與英國', () => {
    const id = 'rakuten-panda-j';
    assert.equal(lookup(id, store).reward, country === 'GB' ? 15 : 0);
    assert.equal(lookup(id, online).reward, 15);
  });
}

test('T11 美國保留 BT21 國外一般與行動支付、滙豐海外網購', () => {
  assert.equal(lookup('mega-bt21', us).reward, 20);
  assert.equal(lookup('mega-bt21', { ...us, payment: 'Apple Pay' }).reward, 40);
  assert.equal(lookup('hsbc-cashback-signature', { ...us, category: '網購', channel: 'online' }).reward, 22);
});

test('T11 明文排除不因改類別或排序而回到申辦榜', () => {
  const ids = ['mega-bt21', 'hsbc-cashback-signature'];
  const data = { cards: ids.map(id => cards.get(id)) };
  for (const key of ['reward', 'rate', 'cap', 'expiry', 'easy']) {
    const q = { ...us, country: 'GB', currency: 'GBP', category: '餐飲', payment: 'Apple Pay' };
    assert.deepEqual(E.rankCards(data, [], q, key).recommended, []);
    const listed = E.rankCards(data, ids, q, key).owned;
    assert.equal(listed.length, 2);
    assert.ok(listed.every(r => !r.bestEligible && r.reward === 0 && r.netReward === -15));
  }
});

test('T11 OTHER 不足以排除英國或歐洲經濟區，BT21 門市及網購皆待確認', () => {
  for (const channel of ['store', 'online']) {
    for (const payment of ['Apple Pay', '實體刷卡']) {
      const row = lookup('mega-bt21', { ...us, country: 'OTHER', channel, payment });
      assert.deepEqual(amounts(row), [0, 15, -15]);
      assert.match([row.conditionsText, ...row.pendingNotes].join(' '), /待核|待確認|未確認/);
    }
  }
});

test('T11 OTHER 僅限制部分國家門市的方案，型態未明不放行，明確網購保留', () => {
  const q = { ...us, country: 'OTHER', currency: 'EUR' };
  for (const [id, onlineRate] of [
    ['hsbc-cashback-signature', 2.22], ['rakuten-panda-j', 1.5],
    ['feib-lehjia-plus', 2.5], ['ubot-line-bank', 2.5]
  ]) {
    for (const channel of ['store', '']) {
      const row = lookup(id, { ...q, channel });
      assert.notEqual(row.rate, onlineRate, id);
      assert.match([row.conditionsText, ...row.pendingNotes].join(' '), /待核|待確認|未確認/);
    }
    assert.equal(lookup(id, { ...q, channel: 'online' }).rate, onlineRate);
  }
});

test('T11 feib-lehjia-plus 歐洲指定31國實體排除，網購不套實體限制', () => {
  const q = { ...us, country: 'FR', currency: 'EUR' };
  const uncertain = lookup('feib-lehjia-plus', q);
  assert.equal(uncertain.reward, 0);
  assert.match([uncertain.conditionsText, ...uncertain.pendingNotes].join(' '), /排除/);
  assert.equal(lookup('feib-lehjia-plus', { ...q, channel: 'online' }).rate, 2.5);
  assert.equal(lookup('feib-lehjia-plus', us).rate, 2.5);
});

test('T11 ubot-line-bank 歐洲指定31國實體排除，網購不套實體限制', () => {
  const q = { ...us, country: 'FR', currency: 'EUR' };
  assert.equal(lookup('ubot-line-bank', q).reward, 0);
  assert.equal(lookup('ubot-line-bank', { ...q, channel: 'online' }).rate, 2.5);
  assert.equal(lookup('ubot-line-bank', us).rate, 2.5);
});

test('T11 ubot-laidian 外幣請款與台幣請款分開，不誤套國內費率', () => {
  assert.equal(lookup('ubot-laidian', us).rate, 3);
  const twd = E.bestForCard(cards.get('ubot-laidian'), { ...us, currency: 'TWD' }, DATA);
  assert.equal(twd?.rate ?? 0, 0);
  assert.equal(lookup('ubot-laidian', { ...us, country: 'TW', currency: 'TWD', category: '一般消費' }).rate, 1);
});

test('T11 ubot-line-bank 國外台幣請款依國內1%認列，外幣2.5%', () => {
  assert.equal(lookup('ubot-line-bank', us).rate, 2.5);
  assert.equal(lookup('ubot-line-bank', { ...us, currency: 'TWD' }).rate, 1);
  assert.equal(lookup('ubot-line-bank', { ...us, country: 'TW', currency: 'TWD', category: '一般消費' }).rate, 1);
});

test('T12 吉鶴日本一般消費只看請款幣別，門市或線上均保留基本費率', () => {
  for (const channel of ['store', 'online', '']) {
    for (const currency of ['JPY', 'TWD', 'USD']) {
      const gross = currency === 'JPY' ? 25 : 10;
      const row = lookup('ubot-jiho', { ...jp, channel, currency });
      assert.deepEqual(amounts(row), [gross, 15, gross - 15]);
    }
  }
});

test('T12 吉鶴非日幣規則不得補上境外日幣、幣別未知及到期日後的日幣交易', () => {
  const id = 'ubot-jiho';
  const last = { ...jp, date: '2026-12-31' };
  assert.equal(lookup(id, last).reward, 25);
  assert.equal(lookup(id, us).reward, 10);
  assert.equal(lookup(id, { ...jp, country: 'TW', category: '一般消費', currency: 'TWD' }).reward, 10);
  for (const query of [{ ...us, currency: 'JPY' }, { ...jp, currency: '' }]) {
    assert.equal(lookup(id, query).reward, 0);
  }
  // 2027 上半年權益已公告：日本實體日幣 2.5%＋自扣登錄加碼1%（條件估算）
  const renewed = lookup(id, { ...jp, date: '2027-01-01' });
  assert.equal(renewed.reward, 35);
  assert.equal(renewed.expired, false);
  assert.equal(renewed.bestEligible, false);
});

test('T12 吉鶴已登錄仍須是日幣實體行動支付，排除交通、網購與型態不明', () => {
  const id = 'ubot-jiho';
  const q = { ...jp, payment: 'Apple Pay' };
  assert.equal(lookup(id, q).rate, 2.5);
  const yes = confirmActivity(id, q);
  for (const amount of [99, 100, 101]) {
    assert.equal(lookup(id, { ...yes, amount }).rate, amount < 100 ? 2.5 : 4);
  }
  for (const patch of [{ category: '交通' }, { category: '網購' }, { channel: 'online' }, { channel: '' }]) {
    const row = lookup(id, { ...yes, ...patch });
    assert.equal(row.rate, 2.5);
    assert.equal(row.claimOptions.length, 0);
  }
  assert.equal(lookup(id, { ...yes, currency: 'USD' }).rate, 1);
});

test('T12 富邦 J 滿千門檻、登錄與實體限制逐一成立', () => {
  const id = 'fubon-j';
  const yes = confirmActivity(id, jp);
  for (const amount of [999, 1000, 1001]) {
    assert.equal(lookup(id, { ...jp, amount }).reward, 30);
    assert.equal(lookup(id, { ...yes, amount }).reward, amount < 1000 ? 30 : 60);
  }
  for (const channel of ['', 'online']) {
    const r = E.bestForCard(cards.get(id), { ...yes, channel }, DATA);
    assert.notEqual(r?.rate, 6);
    assert.ok(!r?.claimOptions.length);
  }
});

test('T12 永豐雙幣海外實體、旅遊、指定網購各自成立，一般網購不行', () => {
  const id = 'sinopac-dual';
  const web = { ...us, category: '網購', channel: 'online' };
  assert.equal(lookup(id, us).rate, 6);
  assert.equal(lookup(id, { ...web, keyword: 'Agoda', category: '旅遊訂房' }).rate, 6);
  assert.equal(lookup(id, { ...web, category: '旅遊訂房' }).rate, 2); // 未列名旅遊通路不預設精選
  assert.equal(lookup(id, { ...web, keyword: 'Amazon' }).rate, 6);
  for (const keyword of ['', '未列名的電商']) {
    assert.equal(lookup(id, { ...web, keyword }).rate, 2);
  }
});

test('T12 CUBE 趣旅行海外門市與網路消費分判，不誤傷獨立的指定旅遊平台', () => {
  const id = 'cathay-cube';
  for (const date of ['2026-12-31', '2027-01-01']) {
    const q = { ...jp, date, category: '餐飲' };
    assert.equal(lookup(id, q).rate, 3.3);
    assert.equal(lookup(id, { ...q, channel: 'online' }).rate, 1.2);
    assert.equal(lookup(id, { ...q, channel: '', payment: 'Apple Pay' }).rate, 1.2);
    assert.equal(lookup(id, { ...q, channel: 'online', keyword: 'Agoda', category: '旅遊訂房' }).rate, 3.3);
  }
});

test('T12 玉山世界海外加碼須實體交易，已登錄改網路只留 1%', () => {
  const id = 'esun-world';
  const yes = confirmActivity(id, us);
  assert.equal(lookup(id, us).rate, 1);
  assert.equal(lookup(id, yes).rate, 3);
  assert.equal(lookup(id, { ...yes, channel: 'online' }).rate, 1);
});

for (const [id, storeRate, onlineRate] of [
  ['ctbc-linepay', 2.8, 1], ['ctbc-lol', 2.5, 1], ['ctbc-foodpanda', 2, 1]
]) {
  test('T12 ' + id + ' 海外實體方案不延伸至網購，基本回饋另判', () => {
    const q = { ...us, postingDate: '2026-12-19' };
    assert.equal(lookup(id, q).rate, storeRate);
    assert.equal(lookup(id, { ...q, channel: 'online' }).rate, onlineRate);
    assert.equal(lookup(id, { ...q, channel: 'online', category: '網購' }).rate, onlineRate);
  });
}

test('T13 美國三卡依扣費後淨額排序，免登錄不等於免手續費', () => {
  const ids = ['yuanta-diamond', 'hncb-super-diamond', 'hsbc-cashback-signature'];
  const { owned } = E.rankCards(DATA, ids, us);
  const rows = new Map(owned.map(r => [r.card.id, r]));
  assert.deepEqual(ids.map(id => amounts(rows.get(id))), [[22, 15, 7], [20, 15, 5], [22, 15, 7]]);
  assert.equal(owned.at(-1).card.id, 'hncb-super-diamond');
  assert.ok(owned.every(row => !row.bestEligible));
});

function feeSample(rule, card = {}, query = us) {
  return E.bestForCard({
    id: 'fee-sample', ...card,
    rules: [{ plan: '測試海外回饋', categories: ['*'], countries: ['OVERSEAS'], rate: 3, ...rule }]
  }, query);
}

for (const [conditions, waived] of [
  ['免登錄、未扣除國外交易手續費', false],
  ['免任務，手續費另計', false],
  ['未扣除1.5%國外交易手續費', false],
  ['免1.5%國外交易服務費', true]
]) {
  test('T13 手續費文字「' + conditions + '」', () => {
    const r = feeSample({ conditions });
    assert.equal(r.fxFee, waived ? 0 : 15);
    assert.equal(r.fxFeeEstimated, !waived);
    assert.equal(r.bestEligible, waived);
  });
}

test('T13 明確費率優先於預估，規則費率優先於卡別', () => {
  const card = { fxFee: 1 };
  assert.deepEqual(amounts(feeSample({}, card)), [30, 10, 20]);
  const row = feeSample({ fxFee: 0.5 }, card);
  assert.deepEqual(amounts(row), [30, 5, 25]);
  assert.equal(row.fxFeeEstimated, false);
  assert.equal(row.bestEligible, true);
  assert.equal(feeSample({ fxFeeWaived: true }).fxFee, 0);
});

test('T13 33／34 元費用捨入到 0／1，費率仍標為預估且不授予最推薦', () => {
  for (const amount of [33, 34]) {
    const r = feeSample({}, {}, { ...us, amount });
    assert.equal(r.fxFee, amount === 33 ? 0 : 1);
    assert.equal(r.fxFeeRate, 1.5);
    assert.equal(r.fxFeeEstimated, true);
    assert.equal(r.bestEligible, false);
  }
});

const rich = 'taishin-richart';
const paypay = { ...jp, keyword: 'PayPay店家', payment: '台新Pay' };
for (const [date, fee] of [['2026-12-30', 0], ['2026-12-31', 0], ['2027-01-01', 0]]) {
  test('T14 Richart 日本 PayPay 店家使用台新 Pay ' + date, () => {
    const r = lookup(rich, { ...paypay, date });
    assert.deepEqual(amounts(r), [38, fee, 38 - fee]);
    assert.equal(r.fxFeeEstimated, fee !== 0);
    if (fee) assert.match(r.pendingNotes.join(' '), /免.*手續費.*已到期/);
  });
}

test('T14 日本非 PayPay 店家或不同付款工具不可套 Pay 著刷免收', () => {
  assert.equal(lookup(rich, { ...paypay, keyword: '一般商家' }).fxFee, 15);
  assert.equal(lookup(rich, { ...paypay, payment: '實體刷卡' }).fxFee, 15);
});

test('T14 國內全家台新 Pay 不帶日本免收文案，實體刷卡仍暫估零', () => {
  const q = { ...paypay, country: 'TW', currency: 'TWD', category: '超商', keyword: '全家', date: '2027-01-01' };
  const row = lookup(rich, q);
  assert.deepEqual(amounts(row), [38, 0, 38]);
  assert.doesNotMatch(row.conditionsText, /PayPay|免.*國外交易/);
  assert.equal(lookup(rich, { ...q, payment: '實體刷卡' }).reward, 0);
});

test('T14 海外一般類別與餐飲類別都不得沿用到期方案', () => {
  for (const category of ['海外消費', '餐飲']) {
    const q = { ...us, date: '2026-12-31', category };
    assert.equal(lookup('hncb-super-diamond', q).reward, 20);
    // 20270101c 裁決：華南超鑽已公告 116 上半年（至2027-06-30），2027/1/1 續用 2%；到期後海外不沿用
    assert.equal(lookup('hncb-super-diamond', { ...q, date: '2027-01-01' }).reward, 20);
    const after = E.bestForCard(cards.get('hncb-super-diamond'), { ...q, date: '2027-07-01' }, DATA);
    assert.equal(after?.reward ?? 0, 0);
  }
});
