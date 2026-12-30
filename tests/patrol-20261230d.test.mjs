import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const DATA = require('../js/data.js');
const E = require('../js/engine.js');
const q = (o) => ({ keyword:'一般商店', category:'一般消費', payment:'實體刷卡', amount:10000,
  country:'TW', currency:'TWD', date:'2027-02-12', channel:'store', ...o });
const owned = (o) => E.rankCards(DATA, ['sinopac-dual'], q(o)).owned[0];

// 永豐官網2027精選：百貨/商場內商店不列入；旅遊通路含訂房平台（2026-12-30核對）
test('幣倍商場店名辨識：商場名+店名/日文/店中店只基本2%，街邊6%', () => {
  for (const keyword of ['LaLaport 福岡 LOFT','ららぽーと福岡 ロフト','福岡 LaLaport LOFT（店中店）',
    'イオンモール福岡 無印良品','阪急百貨 梅田店 化妝品專櫃','LUMINE新宿 LOFT','신세계백화점','新世界百貨 明洞店']) {
    const r = owned({ keyword, category:'百貨', country:'JP', currency:'JPY' });
    assert.equal(r.reward, 200, keyword); assert.equal(r.netReward, 50, keyword);
  }
  for (const keyword of ['LOFT 福岡天神店','日本街邊文具店']) {
    const r = owned({ keyword, country:'JP', currency:'JPY' });
    assert.equal(r.reward, 600, keyword); assert.equal(r.netReward, 450, keyword);
  }
});
test('幣倍旅遊平台國內TWD精選5%，封頂與海外幣別照條款', () => {
  for (const keyword of ['Klook','KKday','Booking.com','Agoda','Hotels.com','Expedia','Trip.com','Airbnb','Trivago','AsiaYo']) {
    assert.equal(owned({ keyword, category:'旅遊訂房', channel:'online' }).reward, 500, keyword);
  }
  assert.equal(owned({ keyword:'Klook', category:'旅遊訂房', channel:'online', amount:30000 }).reward, 1100); // 加碼封頂800
  // 非指定平台國內只基本1%
  assert.equal(owned({ keyword:'不知名訂房網', category:'旅遊訂房', channel:'online' }).reward, 100);
});
