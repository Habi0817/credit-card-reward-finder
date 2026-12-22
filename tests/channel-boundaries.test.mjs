import test from 'node:test';
import assert from 'node:assert/strict';
import data from '../js/data.js';
import engine from '../js/engine.js';

const base = { date:'2026-12-18', amount:1000, country:'TW', currency:'TWD', payment:'實體刷卡' };
function check(id, category, keyword, extra = {}) {
  const card = data.cards.find(c => c.id === id);
  return engine.bestForCard(card, { ...base, category, keyword, ...extra }, data);
}

test('T01 指定清單不容許短字、店名誤判，合法別名可用', () => {
  for (const keyword of ['高', '未列名', '高架鐵道']) {
    const r = check('cathay-shopee','交通',keyword);
    assert.equal(r.claimOptions.length, 0);
    assert.equal(r.reward, 5);
    assert.match(r.designatedHint, /7%.*未計入/);
  }
  assert.equal(check('cathay-shopee','交通','臺鐵').claimOptions.length, 1);
});
test('T02 品牌隨付款文字出現不可反過來算店名', () => {
  for (const keyword of ['聚餐','晚餐 王品瘋Pay','王品瘋Pay']) {
    const r = check('feib-happy-infinite','餐飲',keyword,{payment:'王品瘋Pay'});
    assert.equal(r?.claimOptions?.length ?? 0, 0);
  }
  for (const keyword of ['聚','王品','享鴨 王品瘋Pay']) {
    assert.equal(check('feib-happy-infinite','餐飲',keyword,{payment:'王品瘋Pay'}).claimOptions.length,1);
  }
});
test('T02 商家與支付皆可獨立成立時分開判斷', () => {
  const get = (kw,payment) => check('rakuten-panda-j','加油',kw,{ payment }).rate;
  assert.equal(get('中油','實體刷卡'), 3);
  assert.equal(get('未列名','LINE Pay'),3);
  assert.equal(get('未列名','實體刷卡'),0.5);
  assert.equal(get('全聯','LINE Pay'),0);
});
test('T02 未收錄清單不套指定百貨，其他廣泛通路仍在', () => {
  assert.equal(check('taishin-richart','百貨','未列名').rate,0.3);
  const get = category=>check('chb-my-love',category,'',{payment:'Google Pay'});
  assert.equal(get('百貨').rate,0.5);
  assert.equal(get('餐飲').rate,3);
  assert.equal(get('超市量販').rate,3);
});
test('T05 全家 FamiPay、OPEN 錢包及 PX Pay 各有店家限制', () => {
  const get = (keyword,payment)=>check('cathay-cube','超商',keyword,{payment});
  assert.equal(get('全家','FamiPay').reward,20);
  assert.equal(get('7-ELEVEN','OPEN錢包').reward,20);
  assert.equal(get('全聯','PX Pay').reward,20);
  assert.equal(get('中油','FamiPay').reward,3);
  assert.equal(get('全家','OPEN錢包').reward,3);
  assert.equal(get('7-ELEVEN','PX Pay').reward,3);
});
test('T05 台塑家網路與儲值不套用，店內感應有效', () => {
  const tx = (keyword,channel)=>check('cathay-cube','超商',keyword,{payment:'Garmin Pay',date:'2027-01-02',channel});
  assert.equal(tx('7-ELEVEN','store').rate,2);
  assert.equal(tx('7-ELEVEN','online').rate,0.3);
  assert.equal(tx('7-ELEVEN 儲值','store').rate,0.3);
});
test('T06 門市、線上輸入衝突時不猜最高費率，保留原查詢與提醒', () => {
  const q = { ...base, category:'超市量販',keyword:'Costco 線上購物',channel:'store' };
  const res = engine.rankCards(data,['fubon-costco'],q);
  assert.equal(res.query.channel,'store');
  assert.ok(res.owned[0].rate < 2);
  assert.match(res.owned[0].pendingNotes.join(' '),/不一致|衝突/);
  assert.equal(check('fubon-costco','超市量販','Costco',{channel:'online'}).reward,30);
  assert.equal(check('fubon-costco','超市量販','Costco',{channel:'store'}).reward,20);
});
test('T07 新光三越線上及例外櫃位排除，週六其他方案不受影響', () => {
  const get = (keyword,channel)=>check('taishin-skm','百貨',keyword,{date:'2026-12-19',channel});
  assert.equal(get('新光三越','store').reward,10);
  assert.equal(get('新光三越','online').reward,3);
  for (const kw of ['新光三越 SKM Park','新光三越 新光影城','新光三越 非新光三越發票櫃位']) assert.equal(get(kw,'store').reward,3);
});
test('T13 明示免收只在期間內適用，零回饋不代表免手續費', () => {
  const q = { ...base, category:'海外消費', country:'US',currency:'USD',channel:'store' };
  const card = { rules:[{categories:['*'],rate:3,fxFeeWaived:true,fxFeeWaivedFrom:'2026-12-19',fxFeeWaivedUntil:'2026-12-19'}] };
  for (const day of [18,19,20]) {
    const r = engine.bestForCard(card,{...q,date:'2026-12-'+day});
    assert.equal(r.fxFee,day===19?0:15);
    assert.equal(r.fxFeeEstimated,day!==19);
    assert.equal(r.bestEligible,day===19);
  }
  const excluded = engine.bestForCard({...card,zeroReward:{countries:['US'], note:'不列入回饋'}},q);
  assert.equal(excluded.reward,0);
  assert.equal(excluded.netReward,-15);
});

test('T02 網路優惠不可忽略明確的門市或矛盾交易型態，純支付優惠仍有效', () => {
  for (const [id, kw, rate] of [['esun-ubear','momo',3], ['taishin-richart','蝦皮',3.3],
    ['ubot-line-bank','Netflix',4], ['cathay-cube','蝦皮',3.3], ['mega-esec','momo',3]]) {
    assert.equal(check(id,'網購',kw,{channel:'online'}).rate,rate,id);
    const row = check(id,'網購',kw,{channel:'store'});
    assert.notEqual(row.rate,rate,id);
    assert.match(row.pendingNotes.join(' '),/不一致/);
  }
  assert.equal(check('taishin-richart','網購','蝦皮',{channel:'store',payment:'LINE Pay'}).reward,23);
});

test('T02 明載一次付清或排除分期時，支付符合也不套用該優惠', () => {
  for (const [id,category,keyword,rate] of [['fubon-momo','網購','momo',3],['taishin-richart','保費','保費',1.3]]) {
    assert.equal(check(id, category,keyword+' 一次付清').rate,rate);
    for (const suffix of ['分期付款','分期交易','分期']) {
      const row = check(id,category,keyword+' '+suffix);
      assert.notEqual(row.rate,rate);
      assert.equal(row.couponReward,0);
    }
  }
});

test('T05 2027 兩個方案明載限定付款清單，不能以第三方掃碼取代感應', () => {
  const q = {date:'2027-01-02',channel:'store'};
  for (const kw of ['全家','7-ELEVEN','LOPIA']) {
    const cat = kw === 'LOPIA' ? '超市量販' : '超商';
    for (const payment of ['台新Pay','王品瘋Pay','街口支付'])
      assert.equal(check('cathay-cube',cat,kw,{...q,payment}).reward, payment === '台新Pay' ? 0 : 3);
    assert.equal(check('cathay-cube',cat,kw,{...q,payment:'Garmin Pay'}).reward,20);
  }
  assert.match(check('cathay-cube','超商','',q).designatedHint,/2%.*未計入/);
  assert.notEqual(check('cathay-cube','超商','全家',{channel:'online',payment:'FamiPay'}).rate,2);
});

test('T06 Costco 短寫與指定加油類別不誤套賣場', () => {
  assert.equal(check('fubon-costco','超市量販','好市多 線上').reward,30);
  assert.equal(check('fubon-costco','超市量販','好市多 實體').reward,20);
  for (const kw of ['Costco','Costco 加油站']) {
    const r = check('fubon-costco','加油',kw,{channel:'store'});
    assert.equal(r.rule.plan,'Costco自助加油站');
  }
});

test('T07 新光三越未確認店內時只估一般，明確店內保留週五', () => {
  assert.equal(check('taishin-skm','百貨','新光三越').reward,3);
  assert.equal(check('taishin-skm','百貨','新光三越 店內').reward,10);
});
test('T08 否定票種與非套餐不因字串包含而命中', () => {
  const q = {date:'2026-12-14'};
  assert.equal(check('dbs-funlife','餐飲','威秀 非一般廳',q).claimOptions.length,0);
  assert.notEqual(check('dbs-funlife','餐飲','王品 非單人套餐',q).rate,10);
  assert.equal(check('dbs-funlife','餐飲','威秀 一般廳',q).claimOptions.length,1);
});
test('T01 站內餐廳不因車站名稱套用交通方案', () => {
  assert.equal(check('cathay-shopee','餐飲','高鐵站內餐廳').claimOptions.length,0);
  assert.equal(check('cathay-shopee','交通','台灣高鐵').claimOptions.length,1);
});
test('T12 彰銀國外加碼付款不符，保留條款明列的 1% 基本回饋', () => {
  const get = payment=>check('chb-my-love','海外消費','',{country:'US',currency:'USD',channel:'store',payment});
  for (const payment of ['實體刷卡','Apple Pay']) {
    const r = get(payment);
    assert.equal(r.reward,10);
    assert.equal(r.netReward,-5);
    assert.equal(r.conditionalEstimate,false);
  }
  assert.equal(get('Google Pay').reward,35);
  assert.equal(get('台灣Pay').conditionalEstimate,true);
});
test('T14 明確非 PayPay 店家不得套用日本免收，確認店家才保留', () => {
  const jp = {country:'JP',currency:'JPY',channel:'store',payment:'台新Pay'};
  assert.equal(check('taishin-richart','日本消費','非PayPay店家',jp).fxFee,15);
  assert.equal(check('taishin-richart','日本消費','PayPay店家',jp).fxFee,0);
});
