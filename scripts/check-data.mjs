#!/usr/bin/env node
/* 每週資料檢查：驗證資料格式、列出已過期／即將到期權益、資料品質缺漏、檢查官方連結可達性。
   用法：
     node scripts/check-data.mjs              # 含官方連結網路檢查（與既有 CI 行為相容）
     node scripts/check-data.mjs --network    # 明確要求網路檢查
     node scripts/check-data.mjs --no-network # 只查資料，不連網（離線／快速檢查）
   結束碼 0 = 正常；1 = 有問題（CI 會據此開 Issue）；2 = 只有提醒（到期／資料品質）。 */
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const DATA = require('../js/data.js');

const args = process.argv.slice(2);
const noNetwork = args.includes('--no-network');
const problems = [];
const warnings = [];
const today = new Date();
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || '');

if (!DATA.lastUpdated) problems.push('缺少 lastUpdated（資料更新日期）');
else if (!isDate(DATA.lastUpdated)) problems.push(`lastUpdated 格式錯誤：${DATA.lastUpdated}`);
if (DATA.verifiedAt && !isDate(DATA.verifiedAt)) problems.push(`DATA.verifiedAt 格式錯誤：${DATA.verifiedAt}`);

const ids = new Set();
const duplicateIds = [];
const expired = [];
const expiringSoon = [];
const missingVerifiedAt = [];
const missingAnnualFee = [];
const missingOfficialUrl = [];

for (const c of DATA.cards) {
  if (ids.has(c.id)) { duplicateIds.push(c.id); problems.push(`卡片 id 重複：${c.id}`); }
  ids.add(c.id);
  if (!c.bank || !c.name) problems.push(`${c.id} 缺少銀行或卡名`);
  if (!c.officialUrl) { missingOfficialUrl.push(c.id); problems.push(`${c.id} 缺少 officialUrl（官方連結）`); }
  else if (!/^https:\/\//.test(c.officialUrl)) problems.push(`${c.id} 官方連結不正確：${c.officialUrl}`);
  if (!isDate(c.benefitExpiry)) problems.push(`${c.id} 到期日格式錯誤：${c.benefitExpiry}`);
  if (!c.verifiedAt && !DATA.verifiedAt) missingVerifiedAt.push(`${c.bank} ${c.name}（${c.id}）`);
  else if (c.verifiedAt && !isDate(c.verifiedAt)) problems.push(`${c.id} verifiedAt 格式錯誤：${c.verifiedAt}`);
  if (c.annualFee == null) missingAnnualFee.push(`${c.bank} ${c.name}（${c.id}）`);
  else if (typeof c.annualFee !== 'number' || c.annualFee < 0) problems.push(`${c.id} annualFee 異常：${c.annualFee}`);
  if (!Array.isArray(c.rules) || !c.rules.length) problems.push(`${c.id} 沒有回饋規則`);
  for (const r of c.rules || []) {
    if (typeof r.rate !== 'number' || r.rate < 0 || r.rate > 100) problems.push(`${c.id}/${r.plan} 回饋率異常：${r.rate}`);
    if (r.cap !== null && (typeof r.cap !== 'number' || r.cap < 0)) problems.push(`${c.id}/${r.plan} 上限異常：${r.cap}`);
  }
  if (isDate(c.benefitExpiry)) {
    const days = Math.round((new Date(c.benefitExpiry + 'T12:00:00') - today) / 86400000);
    if (days < 0) expired.push(`已過期 ${Math.abs(days)} 天：${c.bank} ${c.name}（${c.benefitExpiry}）請查新權益`);
    else if (days <= 90) expiringSoon.push(`90 天內到期（剩 ${days} 天）：${c.bank} ${c.name}（${c.benefitExpiry}）`);
  }
}
warnings.push(...expired, ...expiringSoon);
if (missingVerifiedAt.length) warnings.push(`缺少查證日期 verifiedAt：${missingVerifiedAt.length} 張`);
if (missingAnnualFee.length) warnings.push(`缺少年費 annualFee：${missingAnnualFee.length} 張`);

async function checkUrl(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  try {
    let res = await fetch(url, { method: 'HEAD', redirect: 'follow', signal: ctrl.signal, headers: { 'user-agent': 'credit-card-reward-finder data check' } });
    if (res.status === 405 || res.status === 403) {
      res = await fetch(url, { method: 'GET', redirect: 'follow', signal: ctrl.signal, headers: { 'user-agent': 'credit-card-reward-finder data check' } });
    }
    return res.status;
  } finally { clearTimeout(timer); }
}

if (!noNetwork) {
  const urls = [...new Set(DATA.cards.map((c) => c.officialUrl).filter(Boolean))];
  for (const url of urls) {
    try {
      const status = await checkUrl(url);
      if (status === 403) warnings.push(`官方連結回應 403（銀行可能擋自動檢查，請人工確認）：${url}`);
      else if (status >= 400) problems.push(`官方連結回應 ${status}：${url}`);
      else console.log(`OK ${status} ${url}`);
    } catch (e) {
      problems.push(`官方連結無法連線：${url}（${e.message}）`);
    }
  }
} else {
  console.log('（--no-network：略過官方連結網路檢查）');
}

console.log(`\n資料更新日期：${DATA.lastUpdated}${DATA.verifiedAt ? `，查證日期：${DATA.verifiedAt}` : ''}，共 ${DATA.cards.length} 張卡、${new Set(DATA.cards.map((c) => c.bank)).size} 家銀行`);
console.log('\n— 資料品質摘要 —');
console.log(`已過期權益：${expired.length} 張`);
expired.forEach((w) => console.log(' - ' + w));
console.log(`90 天內到期：${expiringSoon.length} 張`);
expiringSoon.forEach((w) => console.log(' - ' + w));
console.log(`缺少查證日期 verifiedAt：${missingVerifiedAt.length} 張${missingVerifiedAt.length ? '（' + missingVerifiedAt.join('、') + '）' : ''}`);
console.log(`缺少年費 annualFee：${missingAnnualFee.length} 張${missingAnnualFee.length ? '（' + missingAnnualFee.join('、') + '）' : ''}`);
console.log(`重複 id：${duplicateIds.length} 個${duplicateIds.length ? '（' + duplicateIds.join('、') + '）' : ''}`);
console.log(`缺少官方連結 officialUrl：${missingOfficialUrl.length} 張${missingOfficialUrl.length ? '（' + missingOfficialUrl.join('、') + '）' : ''}`);

if (warnings.length) { console.log('\n⚠️ 提醒：'); warnings.forEach((w) => console.log(' - ' + w)); }
if (problems.length) {
  console.log('\n❌ 發現問題：'); problems.forEach((p) => console.log(' - ' + p));
  process.exit(1);
}
console.log('\n✅ 資料檢查通過');
if (warnings.length) process.exit(2); // 有到期／品質提醒時以 2 表示，CI 可開提醒 Issue
