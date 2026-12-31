// 第 3 批，商家與金額均為離線測試輸入，缺證名單只注入複製的資料。
import test from 'node:test';
import assert from 'node:assert/strict';
import data from '../js/data.js';
import engine from '../js/engine.js';
import { designatedSample } from './designated-sample.mjs';
import { local, line, fuel, qr, result, claim, part, field } from './batch3-helpers.mjs';

const laidian = 'ubot-laidian', ubear = 'esun-ubear', bt21 = 'mega-bt21', ileo = 'first-ileo';
const even = { ...line, keyword: '樣本餐廳', category: '餐飲', date: '2026-12-18', amount: 4000 };
const fixture = designatedSample(laidian, '偶數日指定通路', even.keyword);

for (const [amount, expected] of [[99, 1], [100, 2], [101, 2], [15000, 300], [20000, 400], [30000, 500]]) {
  test('T05 賴點 LINE Pay 單筆滿百僅額外 1% 月限 200 點 ' + amount, () => {
    const r = result(laidian, { ...line, amount });
    assert.equal(r.reward, expected);
    assert.equal(r.conditionalEstimate, true);
    assert.equal(r.bestEligible, false);
    if (amount >= 15000) {
      assert.equal(part(r, 'base').amount, amount / 100);
      assert.equal(part(r, 'addon', 200).amount, expected - amount / 100);
    }
  });
}

test('T06 賴點偶數日樣本同時適用兩段加碼，換店、奇數日、無名額各撤回指定加碼', () => {
  const yes = claim(laidian, even, 'activity', fixture);
  const r = result(laidian, yes, fixture);
  assert.equal(r.reward, 230);
  assert.equal(part(r, 'addon', 150).amount, 150);
  assert.equal(part(r, 'addon', 200).amount, 40);
  assert.equal(result(laidian, even, fixture).reward, 80);
  assert.equal(result(laidian, { ...yes, date: '2026-12-17' }, fixture).reward, 80);
  assert.equal(result(laidian, { ...yes, keyword: '未列名餐廳' }, fixture).reward, 80);
  assert.equal(result(laidian, yes).reward, 80);
});

for (const [amount, expected] of [[2999, 88], [3000, 180], [3001, 180]]) {
  test('T07 U Bear 累積未知時須確認名額並由本筆證明達標 ' + amount, () => {
    const q = { ...fuel, amount };
    const yes = claim(ubear, q);
    assert.equal(result(ubear, q).reward, Math.floor(amount*0.01)+Math.floor(amount*0.02));
    assert.equal(result(ubear, yes).reward, expected);
    assert.equal(result(ubear, { ...yes, date: '2027-01-01' }).reward, Math.floor(amount*0.01)+Math.floor(amount*0.02));
    assert.ok(result(ubear, { ...yes, keyword: '中油加盟' }).reward < 180);
  });
}

for (const [amount, expected, network] of [[4000, 220, 80], [5000, 250, 100], [7500, 325, 150], [10000, 350, 150], [20000, 450, 150]]) {
  test('T08 中油 Pay 每期 150 元與每月 100 點單獨封頂 ' + amount, () => {
    const q = { ...fuel, amount };
    assert.equal(result(ubear, q).reward, amount / 100 + network);
    const r = result(ubear, claim(ubear, q));
    assert.equal(r.reward, expected);
    const web = part(r, 'addon', 150), gas = part(r, 'addon', 100);
    assert.equal(part(r, 'base').amount, amount / 100);
    assert.equal(web.amount, network);
    assert.equal(gas.amount, 100);
    assert.match(web.period, /期/);
    assert.match(gas.period, /月/);
    assert.match(gas.unit, /點/);
  });
}

for (const [amount, before, after] of [[5000, 150, 225], [10000, 300, 400], [15000, 350, 450]]) {
  test('T10 BT21 國內指定支付與台灣 Pay 掃碼登錄額外加碼 ' + amount, () => {
    const q = { ...qr, amount };
    const yes = claim(bt21, q);
    assert.equal(result(bt21, q).reward, before);
    const r = result(bt21, yes);
    assert.equal(r.reward, after);
    assert.equal(part(r, 'base').amount, amount / 100);
    assert.equal(part(r, 'addon', 200).amount, before - amount / 100);
    assert.equal(part(r, 'addon', 100).amount, after - before);
    assert.equal(r.bestEligible, false);
    assert.equal(result(bt21, { ...yes, keyword: '台灣Pay非掃碼' }).reward, before);
  });
}

for (const [id, query, catalog] of [
  [laidian, even, fixture], [ubear, { ...fuel, amount: 20000 }, data], [bt21, { ...qr, amount: 5000 }, data]
]) {
  test('T23 ' + id + ' 確認有效可疊加優惠後回饋不得減少，重複、取消及跨排序一致', () => {
    const yes = claim(id, query, 'activity', catalog);
    const no = claim(id, query, 'activity', catalog, false);
    const before = result(id, query, catalog);
    const after = result(id, yes, catalog);
    assert.ok(after.reward >= before.reward);
    assert.ok(after.netReward >= before.netReward);
    assert.equal(result(id, no, catalog).reward, before.reward);
    assert.equal(result(id, yes, catalog).reward, after.reward);
    for (const key of ['reward', 'rate', 'cap', 'expiry', 'easy']) {
      for (const order of ['asc', 'desc']) {
        const r = engine.rankCards(catalog, [id], { ...local, ...yes }, key, order);
        assert.equal(r.owned[0].reward, after.reward);
        assert.equal(r.owned[0].bestEligible, false);
        assert.ok(r.recommended.every(x => x.card.id !== id && x.netReward > 0 && !x.expired && !x.card.discontinued));
        assert.ok(r.recommended.length <= 7);
      }
    }
  });
}

const web = { category: '網購', keyword: '蝦皮', channel: 'online' };
for (const [amount, expected, status] of [
  [6000, 180, 'below'], [7499, 223, 'below'], [7500, 225, 'at'], [7501, 225, 'over'], [10000, 250, 'over']
]) {
  const tag = amount === 6000 || amount === 10000 ? 'T01' : 'T02';
  test(tag + ' U Bear 網購按受限原值比較，非依含基本的整數總額 ' + amount, () => {
    const r = result(ubear, { ...web, amount });
    assert.equal(r.reward, expected);
    assert.equal(r.capped, status === 'over');
    const segment = part(r, 'addon', 150);
    assert.equal(segment.state, status);
    assert.equal(segment.raw, amount * 2 / 100);
    const row = r.capRows.find(x => x.key === 'period');
    if (status === 'below') assert.doesNotMatch(row.text, /已達|恰達|超過/);
    if (status === 'at') assert.match(row.text, /恰達/);
    if (status === 'over') assert.match(row.text, /超過/);
  });
}

const panda = 'ctbc-foodpanda';
const delivery = { category: '外送', keyword: 'foodpanda', date: '2026-12-15', postingDate: '2026-12-22' };
for (const [amount, total] of [[287, 6], [288, 14], [289, 14], [290, 15], [5000, 250], [5001, 250]]) {
  test('T03 foodpanda 合計捨入並限制每戶加碼額度 ' + amount, () => {
    const r = result(panda, claim(panda, { ...delivery, amount }));
    assert.equal(r.reward, total);
    assert.equal(r.capped, amount > 5000);
    assert.equal(r.conditionalEstimate, true);
    assert.equal(r.bestEligible, false);
    assert.match(r.prerequisite.failText, /留存.*一年.*失效/);
    assert.equal(r.parts.reduce((n, p) => n + p.amount, 0), r.reward);
  });
}
test('T03 確認可用額度不能代替入帳、名額和活動期限', () => {
  const yes = claim(panda, delivery);
  assert.equal(result(panda, delivery).reward, 10);
  for (const postingDate of ['', '2026-12-24']) {
    assert.equal(result(panda, { ...yes, postingDate }).reward, 10);
  }
  assert.equal(result(panda, { ...yes, date: '2026-12-17' }).reward, 10);
});

for (const [date, entries] of [
  ['2026-12-31', [[100, 1, 3], [999, 5, 20], [1000, 15, 30], [1001, 15, 30], [5000, 75, 150], [20000, 300, 400], [30000, 350, 450]]],
  ['2027-01-01', [[100, 1, 3], [999, 5, 20], [1000, 15, 30], [1001, 15, 30], [5000, 75, 150], [30000, 350, 450]]], // 2027上半年滿千加碼續辦
  ['2027-12-31', [[1000, 5, 20], [30000, 150, 250]]]
]) {
  for (const [amount, basic, withQR] of entries) {
    test('T09 iLEO 滿千 1% 與 QR 每月上限、到期日各自判斷 ' + date + ' ' + amount, () => {
      const q = { date, amount, payment: '台灣Pay', keyword: '' };
      assert.equal(result(ileo, q).reward, basic);
      const yes = claim(ileo, q);
      const r = result(ileo, yes);
      assert.equal(r.reward, withQR);
      assert.equal(r.expired, false);
      if (amount === 30000) {
        assert.equal(part(r, 'addon', 100).amount, 100);
        if (date === '2027-12-31') assert.ok(!r.parts.some(p => p.limit === 200));
        else assert.equal(part(r, 'addon', 200).amount, 200);
      }
    });
  }
}
test('T09 iLEO 逾 QR 期限即使帶舊確認也不再計入掃碼優惠', () => {
  const yes = claim(ileo, { ...qr, date: '2027-12-31' });
  const r = result(ileo, { ...yes, date: '2028-01-01' });
  assert.equal(r.reward, 5);
  assert.ok(!r.claimOptions.some(o => o.kind === 'activity'));
});

const costco = 'fubon-costco';
const store = { category: '超市量販', keyword: '好市多 實體賣場', channel: 'store' };
const online = { category: '網購', keyword: 'Costco 官網', channel: 'online' };
const gas = { category: '加油', keyword: 'Costco 自助加油站', channel: 'store' };
for (const [q, rate] of [[store, 2], [online, 3]]) {
  test('T11 ' + q.keyword + ' 消費日及入帳日均須有效，兩個截止日皆含當日', () => {
    for (const amount of [1000, 30000]) {
      for (const postingDate of ['2028-01-09', '2028-01-10']) {
        const r = result(costco, { ...q, amount, date: '2027-12-31', postingDate });
        assert.equal(r.reward, amount * rate / 100);
        assert.equal(r.capUnlimited, true);
        assert.ok(r.capRows.some(row => row.state === 'unlimited'));
        assert.ok(!r.capRows.some(row => /200/.test(row.text)));
      }
    }
    for (const [date, postingDate] of [
      ['2027-12-31', '2028-01-11'], ['2027-12-31', '2027-12-30'], ['2028-01-01', '2028-01-10']
    ]) {
      const r = result(costco, { ...q, date, postingDate });
      assert.equal(r.reward, 0);
      assert.equal(r.bestEligible, false);
      assert.ok(!engine.rankCards(data, [], { ...local, ...q, date, postingDate }).recommended.some(x => x.card.id === costco));
    }
  });
  test('T11 ' + q.keyword + ' 未提供入帳日時保留估值並揭露期限，不宣稱已入帳', () => {
    const r = result(costco, { ...q, date: '2027-12-31' });
    assert.equal(r.reward, rate * 10);
    assert.equal(r.postingUntil, '2028-01-10');
    assert.equal(r.conditionalEstimate, true);
    assert.equal(r.bestEligible, false);
  });
}
test('T11 店外商店保留 1% 無上限及自身期限', () => {
  for (const amount of [1000, 30000]) {
    const r = result(costco, { amount });
    assert.equal(r.reward, amount / 100);
    assert.equal(r.capUnlimited, true);
    assert.equal(r.postingUntil, null);
  }
});
for (const [amount, expected, status] of [
  [10000, 300, 'below'], [19999, 600, 'below'], [20000, 600, 'at'], [20001, 600, 'over'], [30000, 800, 'over']
]) {
  test('T12 好市多加油只限 1% 加碼，捨入前區分恰達與超限 ' + amount, () => {
    const r = result(costco, { ...gas, amount });
    assert.equal(r.reward, expected);
    assert.equal(r.capped, status === 'over');
    assert.equal(part(r, 'addon', 200).state, status);
    assert.match(part(r, 'addon', 200).period, /期/);
    assert.equal(r.postingUntil, null);
    assert.equal(part(r, 'base').state, 'unlimited');
  });
}
test('T13 好市多受理、型態、分期、其他商家與加油分判', () => {
  const unknown = { ...store, keyword: '好市多', channel: '' };
  assert.equal(result(costco, unknown).channelUnknown, true);
  assert.equal(engine.rankCards(data, [], { ...local, ...unknown }).recommended.length, 0);
  assert.equal(result(costco, { ...online, channel: 'store', keyword: 'Costco 線上購物' }).reward, 0);
  for (const q of [store, online]) {
    assert.equal(result(ubear, q).acceptance.accepted, false);
    assert.equal(result(costco, { ...q, keyword: q.keyword + ' 分期付款' }).reward, 0);
  }
  assert.equal(result(ubear, gas).acceptance.accepted, true);
  assert.equal(result(ubear, { ...online, keyword: '家樂福線上' }).acceptance.accepted, true);
});
test('T13 好市多加油額度不與網購或賣場共扣', () => {
  const q = { ...gas, amount: 10000 };
  const used = field(result(costco, q), 'used', 200);
  for (const [value, expected] of [[0, 300], [150, 250], [200, 200]]) {
    const usage = { [used.key]: value };
    assert.equal(result(costco, { ...q, usage }).reward, expected);
    assert.equal(result(costco, { ...store, amount: 10000, usage }).reward, 200);
    assert.equal(result(costco, { ...online, amount: 10000, usage }).reward, 300);
  }
});
test('T13 富邦 Costco 的 OPEN 活動獨立受理、名額及期間', () => {
  const q = { keyword: '7-ELEVEN', category: '超商', payment: 'OPEN錢包', amount: 300 };
  const yes = claim(costco, q);
  assert.equal(result(costco, yes).reward, 30);
  assert.notEqual(result(costco, q).reward, 30);
  assert.notEqual(result(costco, { ...yes, date: '2027-01-01' }).reward, 30);
});
