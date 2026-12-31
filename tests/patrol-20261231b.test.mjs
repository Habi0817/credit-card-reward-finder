import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const DATA = require('../js/data.js');
const E = require('../js/engine.js');
const r = (id,o) => E.bestForCard(DATA.cards.find(c=>c.id===id),
  {keyword:'',category:'網購',payment:'實體刷卡',amount:1000,country:'TW',currency:'TWD',
   date:'2027-01-04',channel:'online',...o}, DATA);
const ub = o => r('esun-ubear',o);
const confirmed = o => { const u=ub(o);
  const key=u.claimOptions.find(x=>x.kind==='activity')?.key;
  assert.ok(key,'activity option'); return ub({...o,activityClaims:{[key]:true}}); };

// 玉山官網：網路消費含國內外線上消費（淘寶明列），基本1%+加碼2%每期上限150
test('U Bear海外網購2%加碼', () => {
  const t=ub({keyword:'淘寶',country:'CN',currency:'CNY'});
  assert.equal(t.reward,30); assert.equal(t.netReward,15);
  assert.equal(ub({keyword:'海外網站',category:'海外消費',country:'US',currency:'USD'}).reward,30);
  assert.equal(ub({keyword:'Amazon',country:'US',currency:'USD'}).reward,10); // 排除清單只基本
});
// 官網範例：基本與加碼逐筆分開無條件捨去（133元：基本1+加碼2=3）
test('U Bear基本/加碼分開捨去', () => {
  for (const [a,e] of [[49,0],[99,1],[133,3],[100,3],[6666,199]])
    assert.equal(ub({keyword:'momo',amount:a}).reward,e,'amt='+a);
});
// icash Pay 2027/1/1~6/30：7-ELEVEN登錄6%上限200/月限7000名；指定網購3C滿2500享10%上限250；假期生活滿2000享10%上限300
test('U Bear 2027 icash Pay活動條件式', () => {
  const seven={keyword:'7-ELEVEN',category:'超商',amount:600,channel:'store',payment:'icash Pay',date:'2027-01-16'};
  assert.equal(ub(seven).reward,0);
  assert.equal(confirmed(seven).reward,36);
  const east={keyword:'東森購物網',amount:2500,payment:'icash Pay',date:'2027-01-16'};
  assert.equal(ub(east).reward,25); // 未確認只一般1%
  assert.equal(confirmed(east).reward,250);
  assert.equal(ub({...east,amount:2499}).claimOptions.some(x=>x.kind==='activity'),false);
  const wuma={keyword:'屋馬燒肉',category:'餐飲',amount:2000,channel:'store',payment:'icash Pay',date:'2027-01-16'};
  assert.equal(confirmed(wuma).reward,200);
  assert.equal(ub({...seven,date:'2027-07-01'}).reward,0); // 活動結束
});
// 樂天官網2027/1/1~6/30：國內0.5%+指定2.5%上限200/期；海外1.5%+日韓泰實體2.5%上限250/期
test('Panda J 2027權益', () => {
  const jp=r('rakuten-panda-j',{keyword:'日本街邊文具店',category:'一般消費',amount:20000,
    country:'JP',currency:'JPY',channel:'store',date:'2027-02-12'});
  assert.equal(jp.reward,550); assert.equal(jp.netReward,250);
  assert.equal(r('rakuten-panda-j',{keyword:'山富旅行社',category:'旅遊訂房',amount:10000,date:'2027-02-12'}).reward,250);
  assert.equal(r('rakuten-panda-j',{keyword:'一般商店',category:'一般消費',date:'2027-02-12'}).reward,5);
  assert.equal(r('rakuten-panda-j',{keyword:'海外網站',category:'海外消費',country:'US',currency:'USD',date:'2027-02-12'}).reward,15);
  // 2026舊上限保留
  assert.equal(r('rakuten-panda-j',{keyword:'文具店',category:'一般消費',amount:20000,
    country:'JP',currency:'JPY',channel:'store',date:'2026-12-31'}).reward,600);
  // 2027/7/1後待確認不計入
  assert.equal(r('rakuten-panda-j',{keyword:'山富旅行社',category:'旅遊訂房',amount:10000,date:'2027-07-01'}).reward,0);
});
