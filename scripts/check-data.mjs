#!/usr/bin/env node
/* 每週資料檢查：驗證資料格式、列出即將到期權益、檢查官方連結可達性。
   用法：node scripts/check-data.mjs [--no-network]
   結束碼 0 = 正常；1 = 有問題（CI 會據此開 Issue）。 */
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const DATA = require('../js/data.js');

const noNetwork = process.argv.includes('--no-network');
const problems = [];
const warnings = [];
const today = new Date();

if (!DATA.lastUpdated) problems.push('缺少 lastUpdated');
const ids = new Set();
for (const c of DATA.cards) {
  if (ids.has(c.id)) problems.push(`卡片 id 重複：${c.id}`);
  ids.add(c.id);
  if (!c.bank || !c.name) problems.push(`${c.id} 缺少銀行或卡名`);
  if (!/^https:\/\//.test(c.officialUrl || '')) problems.push(`${c.id} 官方連結不正確：${c.officialUrl}`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(c.benefitExpiry || '')) problems.push(`${c.id} 到期日格式錯誤`);
  if (!Array.isArray(c.rules) || !c.rules.length) problems.push(`${c.id} 沒有回饋規則`);
  for (const r of c.rules || []) {
    if (typeof r.rate !== 'number' || r.rate < 0 || r.rate > 100) problems.push(`${c.id}/${r.plan} 回饋率異常：${r.rate}`);
    if (r.cap !== null && (typeof r.cap !== 'number' || r.cap < 0)) problems.push(`${c.id}/${r.plan} 上限異常：${r.cap}`);
  }
  const days = Math.round((new Date(c.benefitExpiry + 'T12:00:00') - today) / 86400000);
  if (days < 0) warnings.push(`已過期 ${Math.abs(days)} 天：${c.bank} ${c.name}（${c.benefitExpiry}）請查新權益`);
  else if (days <= 90) warnings.push(`90 天內到期（剩 ${days} 天）：${c.bank} ${c.name}（${c.benefitExpiry}）`);
}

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
  const urls = [...new Set(DATA.cards.map((c) => c.officialUrl))];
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
}

console.log(`\n資料更新日期：${DATA.lastUpdated}，共 ${DATA.cards.length} 張卡`);
if (warnings.length) { console.log('\n⚠️ 到期提醒：'); warnings.forEach((w) => console.log(' - ' + w)); }
if (problems.length) {
  console.log('\n❌ 發現問題：'); problems.forEach((p) => console.log(' - ' + p));
  process.exit(1);
}
console.log('\n✅ 資料檢查通過');
if (warnings.length) process.exit(2); // 有到期提醒時以 2 表示，CI 可開提醒 Issue
