import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const DATA = require('../js/data.js');
const E = require('../js/engine.js');
const card = DATA.cards.find(c => c.id === 'esun-ubear');
const q = (o) => ({ keyword:'Netflix', category:'網購', payment:'實體刷卡', amount:1000,
  country:'TW', currency:'TWD', date:'2027-01-04', channel:'online', ...o });
const r = (o) => E.bestForCard(card, q(o), DATA);

// 玉山官網2026/9/1~2027/2/28：指定數位訂閱 Netflix/ChatGPT/Gemini/Steam/Nintendo/PlayStation
// 原平台直刷10%每期上限100，達上限不再享其他回饋，第三方代扣不回饋（2026-12-31核對）
test('U Bear指定數位名單：新名單10%，Spotify/Disney+只網購3%', () => {
  for (const keyword of ['ChatGPT','Gemini','Google One','Google Services','Steam','Nintendo','Netflix','PlayStation'])
    assert.equal(r({ keyword }).reward, 100, keyword);
  for (const keyword of ['Spotify','Disney+'])
    assert.equal(r({ keyword }).reward, 30, keyword);
});
test('U Bear第三方代扣不回饋，Google Play歸網購3%', () => {
  for (const keyword of ['Netflix PayPal','PlayStation Google 代扣','ChatGPT Apple代扣','Steam 第三方代扣'])
    assert.equal(r({ keyword }).reward, 0, keyword);
  assert.equal(r({ keyword:'Gemini Google Play' }).reward, 30);
  assert.equal(r({ keyword:'Google Play' }).reward, 30);
});
test('U Bear訂閱上限後不套一般/網購回饋', () => {
  assert.equal(r({ amount:4000 }).reward, 100);
  const base = r({ amount:300 });
  const f = base.usageFields.find(x => x.limit === 100);
  assert.ok(f);
  for (const [used, expected] of [[0,30],[80,20],[99,1],[100,0]])
    assert.equal(r({ amount:300, usage:{ [f.key]:used } }).reward, expected, 'used=' + used);
  const b = r({ amount:300, category:'影音訂閱' });
  const f2 = b.usageFields.find(x => x.limit === 100);
  assert.equal(r({ amount:300, category:'影音訂閱', usage:{ [f2.key]:100 } }).reward, 0);
});
test('U Bear網購排除與特店分期', () => {
  assert.equal(r({ keyword:'Apple 官網分期付款' }).reward, 0);
  assert.equal(r({ keyword:'Apple官網一次付清' }).reward, 30);
  for (const keyword of ['東森購物','森森購物','Amazon','日本露天'])
    assert.equal(r({ keyword }).reward, 10, keyword); // 只一般1%
  assert.equal(r({ keyword:'東森寵物' }).reward, 30);
  assert.equal(r({ keyword:'露天拍賣' }).reward, 30);
  assert.equal(r({ keyword:'momo 分期付款' }).reward, 20); // 加碼2%，無基本
  assert.equal(r({ keyword:'PChome 分期' }).reward, 20);
  assert.equal(r({ keyword:'momo' }).reward, 30);
  assert.equal(r({ keyword:'東森購物分期' }).reward, 0);
});
