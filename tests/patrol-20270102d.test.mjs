// 2027/1/2巡檢（v20270102c）：
// 1) foodpanda年底入帳截止未提示：2027/12/31日本實體顯示200，
//    須金額旁提示2028/1/15（含）前入帳，入帳日待確認不假設。
//    中信官網模式：消費須於12/31前且次年1/15（含）前入帳。
// 2) 凱基魔BUY漏判不回饋：全聯/停車費/稅款應0（基本與加碼皆不計）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { result, claim } from './batch3-helpers.mjs';

test('foodpanda 2027/12/31日本實體200旁提示入帳截止，逾期入帳不計', () => {
  const base = { keyword: '日本一般商店', category: '一般消費', country: 'JP', currency: 'JPY', channel: 'store', payment: '實體刷卡', amount: 10000, date: '2027-12-31' };
  const r = result('ctbc-foodpanda', base);
  assert.equal(r.reward, 200);
  assert.equal(r.postingUntil, '2028-01-15');
  assert.equal(r.postingConditional, true); // 金額旁chip＋入帳日欄位，待確認不假設
  assert.ok(r.pendingNotes?.some(t => t.includes('2028-01-15')), '須提示入帳截止');
  // 入帳日在期限內維持200，逾期不計本年度回饋
  assert.equal(result('ctbc-foodpanda', { ...base, postingDate: '2028-01-15' }).reward, 200);
  assert.equal(result('ctbc-foodpanda', { ...base, postingDate: '2028-01-16' }).reward, 0);
  // 年中消費不掛年底入帳提示
  const mid = result('ctbc-foodpanda', { ...base, date: '2027-02-12' });
  assert.equal(mid.reward, 200);
  assert.equal(mid.postingConditional, false);
  // 國內一般消費年底同樣提示
  const tw = result('ctbc-foodpanda', { keyword: '台灣一般商店', category: '一般消費', country: 'TW', currency: 'TWD', channel: 'store', payment: '實體刷卡', amount: 1000, date: '2027-12-31' });
  assert.equal(tw.reward, 10);
  assert.equal(tw.postingUntil, '2028-01-15');
  assert.equal(tw.postingConditional, true);
});

test('凱基魔BUY全聯/停車費/稅款皆0，一般消費不誤殺', () => {
  const base = { country: 'TW', currency: 'TWD', date: '2027-02-02', amount: 3000, channel: 'store', category: '一般消費' };
  const cases = [
    { keyword: '全聯福利中心', category: '超市量販', payment: '全支付', confirm: true },
    { keyword: '全聯福利中心', category: '超市量販', payment: '實體刷卡' },
    { keyword: '大全聯', category: '超市量販', payment: 'PX Pay' },
    { keyword: '停車費', category: '交通', payment: 'Pi拍錢包', confirm: true },
    { keyword: '綜合所得稅', payment: '實體刷卡' },
    { keyword: '房屋稅', payment: 'LINE Pay', confirm: true },
  ];
  for (const c of cases) {
    const { confirm, ...fields } = c;
    // 排除交易直接0，連登錄確認選項都不提供，確認無法解鎖
    const r = result('kgi-more-buy', { ...base, ...fields });
    if (confirm) assert.equal(r.claimOptions.length, 0, JSON.stringify(c));
    assert.equal(r.reward, 0, JSON.stringify(c));
    assert.equal(r.zeroReward, true, JSON.stringify(c));
    assert.equal(r.bestEligible, false, JSON.stringify(c));
  }
  // 對照：一般商店刷卡0.7%=21，行動支付登錄確認4%=120
  assert.equal(result('kgi-more-buy', { ...base, keyword: '一般商店', payment: '實體刷卡' }).reward, 21);
  const mobile = { ...base, keyword: '一般商店', payment: '全支付' };
  assert.equal(result('kgi-more-buy', claim('kgi-more-buy', mobile)).reward, 120);
});
