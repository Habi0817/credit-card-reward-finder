# 刷哪張？信用卡回饋判斷工具

台灣信用卡回饋查詢網站：登錄自己擁有的卡片（不記名），依消費情境找出回饋最高的一張，並推薦尚未持有、適合申辦的卡。

目前版本：`20270101d`（資料更新日期 2027-01-01）

### 20270101d（2027-01-01）UniCard 玉山Wallet 加碼範圍修正

- 玉山官網 FAQ：玉山Wallet電子支付綁定 UniCard 的百大加碼，僅限國內 TWQR／台灣Pay 通路消費，以及於 Trip.com 透過玉山Wallet 付款；其他付款路徑僅一般消費 1%。山富旅行社 30,000 玉山Wallet 由 900 更正為 300（旅遊滿額禮條件式 500 不變），Trip.com 玉山Wallet 維持 900，TWQR／台灣Pay 合作商店維持 3%。
- 順掃同類：U Bear 玉山Wallet 官網寫綁卡付款筆筆最高 3%，不套用 UniCard 限制。

### 20270101c（2027-01-01）2027 權益整批掃描

查了 21 張核心回饋停在 2026/12/31 的卡（只認銀行官網原文）：

- **已公告更新 16 張**：中信 LINE Pay、玉山世界、玉山星宇、國泰長榮極致無限、國泰亞洲萬里通、星展饗樂、星展 eco、兆豐 BT21、兆豐 e秒刷、凱基魔Buy、上海小小兵、元大鑽金、合庫樂活、華南 i網購、華南超鑽、彰銀 My樂。無 2027 證據的舊加碼（中信指定商店、玉山世界國外實體加碼、星展饗樂折扣等值、上海六大影城 12%、彰銀行動支付登錄加碼）一律到 2026/12/31 為止、2027 待確認未計入；登錄／累積門檻型加碼（玉山世界指定休旅）未確認不計入預估。
- **未公告維持待確認 5 張**：富邦 J、富邦 momo（上限 2,000 延至 2027 年 1 月結帳帳單非費率延長）、中信 Agoda、中信華航（回饋計劃仍 115 年版）、遠東快樂無限（官網共用快樂卡頁未見無限卡專屬條款，不套用）。2027 查詢估 0 並標待確認。
- **Richart 1 月 LINE Pay 券開放日未定版**：台新活動頁 2027/1/1~1/2 06:00 系統暫停無法核對，維持 2026/12/31 10:00 與 2027/1/5 10:00 兩說法待確認，待複查。

## 功能

- **不記名登錄**：從卡片目錄加入自己有的卡，只存在瀏覽器 `localStorage`，不需姓名、卡號，不上傳任何資料。
- **首頁快速查詢**：輸入店家／平台／餐廳關鍵字與金額，立刻看結果；也可完整設定類別、付款方式（LINE Pay、街口、全支付、PayPay、Apple Pay 等）、日期、金額、國內／國外與幣別。
- **結果排名**：已登錄卡依預估回饋金額排序（回饋率 × 金額，並套用每月上限），需切換方案時會顯示「切換至 X 方案」與條件；下方「推薦您申辦」顯示未登錄卡，最多 7 張。排序可切換：預估回饋金額／回饋率／回饋上限／權益到期日，各可升冪／降冪。
- **未登錄情境**：顯示「您目前尚未登錄卡片」，並一樣顯示推薦申辦卡（最多 7 張）。
- **機場專區**（手機由側邊選單或底部導覽進入）：
  - 機場貴賓室：國家選擇（可搜尋清單，手機為底部燈箱）、機場、關鍵字查詢。
  - 國內機場接送：選擇機場（桃園／松山／台中／高雄）與接送城市。
  - 只顯示已登錄卡的權益、條件、門檻、次數、使用方式與銀行官方連結；無符合時顯示「目前信用卡無可使用優惠」。
- **國外專區**：日本獨立專區（日圓 JPY、PayPay 說明、藥妝／交通卡儲值等情境）與其他國家分開查詢，共用同一排名引擎。
- **權益到期中心**：已登錄卡權益 90 天內到期或已過期提醒，附銀行最新權益連結。
- **難度與到期標示**：每張結果卡標示取得回饋的難度（無腦刷／需切換／需登錄／需達標／限新戶），排序可選「最省事優先」；權益已到期的卡標示「權益已到期／待確認」、淡化顯示並排到最後。每張卡顯示查證日期，目錄與推薦卡顯示年費（或免年費）與年費說明。
- **海外淨回饋**：國外／日本查詢的結果卡同時列出回饋、國外手續費（%）與淨回饋，大字金額為扣手續費後的淨回饋。
- **我的組合分析**（`#/portfolio`，側邊選單或「我的卡片」頁進入）：逐一檢查每個消費類別已登錄卡的最強回饋、所需付款方式與難度，標出缺口類別，並推薦前 3 張能補齊缺口的卡與改善幅度，可直接加入。
- **備份／換手機**：「我的卡片」頁可匯出備份碼（`CC1.` 開頭，只含卡片代碼）並複製；匯入可選合併或取代。也支援匯入連結 `#import=備份碼`，開啟後確認即合併匯入。
- **分享查詢**：結果頁「分享這次查詢」複製含條件的連結（`#/results?k=…&c=…&p=…&a=…&country=…&d=…`），開啟即還原表單與結果。
- **資料回報**：每張結果／目錄卡都有「資料有誤？」連結，預填卡名、銀行、查證日期與頁面，連到 GitHub Issues。
- **PWA**：可加入主畫面（Android 會出現安裝提示；iPhone 用 Safari 分享 → 加入主畫面），Service Worker 快取主要資產，離線也能開啟查詢。
- **RWD 與易用性**：手機優先、平板與桌機版面、大字體、大按鈕、高對比，18～99 歲都好上手；具備 aria 標籤與鍵盤焦點樣式。

## 資料說明（重要）

- 卡片資料在 `js/data.js`，為人工整理（資料更新日期見網站頁尾），回饋率為公開資料約略值；哩程卡以「1 哩約 NT$0.34」換算等值回饋率僅供排序。
- **銀行網站多有登入、驗證與版面變動，無法可靠地自動抓取最新權益**，因此採「人工維護資料檔 ＋ 自動化檢查」：
  - `.github/workflows/data-check.yml` 每週一自動執行 `scripts/check-data.mjs`，驗證資料格式、列出 90 天內到期／已過期權益、檢查官方連結是否可達；有問題時自動開（或更新）GitHub Issue 提醒維護者。
- 實際回饋、通路認列、上限、登錄與名額，一律依各銀行官網最新公告為準。

## 本機執行

不需要建置步驟，任一靜態伺服器即可：

```bash
cd credit-card-reward-finder
python3 -m http.server 8000
# 開啟 http://localhost:8000
```

或用 Node：`npx serve .`

## 測試與資料檢查

```bash
node --test tests/*.test.mjs                 # 排名引擎測試
node scripts/check-data.mjs                  # 資料格式＋到期＋官方連結檢查（需網路，與 CI 行為一致）
node scripts/check-data.mjs --network        # 明確要求網路檢查
node scripts/check-data.mjs --no-network     # 只查資料：已過期／90 天內到期、缺 verifiedAt、缺 annualFee、重複 id、缺 officialUrl
```

`check-data.mjs` 結束碼：`0` 正常、`1` 有問題（格式錯誤、重複 id、連結失效）、`2` 只有提醒（到期或資料品質缺漏）。

## 部署到 GitHub Pages

1. 將此資料夾推上 GitHub repo（分支 `main`）。
2. Repo → Settings → Pages → Build and deployment → Source 選 **Deploy from a branch**，Branch 選 `main`、資料夾選 `/ (root)`，按 Save。
3. 之後每次 push 到 `main`，GitHub Pages 會自動更新網站（約 1～2 分鐘）。
4. 選用：`.github/workflows/data-check.yml` 是每週資料檢查（到期提醒＋官方連結檢查＋自動開 Issue）。若透過自動化工具 push 時 GitHub 擋下 workflow 檔案，可在 GitHub 網頁上用 Add file → Create new file 手動建立該路徑並貼上內容。

## 專案結構

```
index.html                  首頁（SPA 外殼、SEO/OG/JSON-LD）
css/styles.css              樣式（RWD、無障礙、深色模式）
js/data.js                  卡片資料庫（回饋規則、貴賓室、接送、到期日、查證日期、年費、官方連結）
js/engine.js                排名引擎（純函式，可測試；含難度、淨回饋、組合分析、備份碼）
js/app.js                   介面邏輯（路由、登錄、查詢、組合分析、備份匯入、機場、國外、到期、PWA）
manifest.webmanifest        PWA 資訊（名稱、圖示、主題色）
sw.js                       Service Worker（離線快取，版本化 cache 名稱）
icons/                      PWA 圖示（icon-192.png、icon-512.png、icon.svg 來源）
scripts/check-data.mjs      資料檢查腳本
tests/engine.test.mjs       Node 測試
.github/workflows/          Pages 部署 + 每週資料檢查
```

## 更新卡片資料

編輯 `js/data.js` 中對應卡片的 `rules`（方案、回饋率、上限、類別、商家、付款方式、國家、條件）、`benefitExpiry`、`officialUrl`，並更新 `lastUpdated`。推上 GitHub 後網站即更新；每週檢查會提醒即將到期的權益。

## 維護流程（2027 權益更新）

多數卡權益到 2026-12-31，銀行通常在年底前後公告隔年權益。建議流程：

1. **先跑檢查找目標**：`node scripts/check-data.mjs --no-network`，看「已過期／90 天內到期」清單，逐張到銀行官網查 2027 年新權益（回饋率、上限、通路、方案切換／登錄條件、貴賓室與接送次數）。
2. **更新 `js/data.js`**：改對應卡的 `rules`、`benefitExpiry`（新到期日）、`officialUrl`，並補上該卡的 `verifiedAt`（本次查證日期）、`annualFee`（`0` = 免年費）與 `annualFeeNote`（免年費條件）。查不到新權益的卡不要猜：保留舊資料，網站會自動標「權益已到期／待確認」並降權排序。
3. **更新全站日期**：把 `DATA.lastUpdated` 與 `DATA.verifiedAt` 改為本次更新日期（首頁、頁尾、到期頁與每張卡的查證日期都由此顯示）。
4. **跑測試與檢查**：
   ```bash
   node --test tests/*.test.mjs
   node scripts/check-data.mjs --no-network   # 確認已過期清單縮小、缺漏數量下降
   node scripts/check-data.mjs                # 含官方連結可達性檢查（需網路）
   ```
5. **Bump 資產版本**（避免使用者吃到舊快取，這步不能省）：把 `index.html` 裡所有 `?v=YYYYMMDDx` 改成新版本（CSS、`js/data.js`、`js/engine.js`、`js/app.js` 共 4 處），並同步改 `sw.js` 的 `CACHE` 名稱（`ccrf-vYYYYMMDDx`）與 `ASSETS` 裡的 `?v=` 查詢字串，兩邊版本必須一致。Service Worker 啟用時會刪除舊 cache。
6. **本機 smoke test**：`python3 -m http.server 8000` 開啟後檢查首頁查詢、我的卡片、組合分析、國外專區與到期頁，並確認頁尾資料更新日期已更新。
7. **Push 到 GitHub**：需要 push 的檔案通常是 `js/data.js`、`index.html`、`sw.js`（若有改介面再加 `js/app.js`、`css/styles.css`、`js/engine.js`、`manifest.webmanifest`、`icons/*`、`README.md`、`scripts/check-data.mjs`）。push 到 `main` 後 GitHub Pages 約 1～2 分鐘自動更新。
8. **Workflow 檔案限制**：GitHub App／自動化工具沒有 `.github/workflows/*` 的寫入權限，助理無法 push workflow 檔案；Pages 已改用 Deploy from a branch（見上方部署步驟），不需要 workflow 也能部署。若要新增或修改每週資料檢查等 workflow，請由 repo 擁有者在 GitHub 網頁上用 Add file → Create new file 手動建立／編輯該路徑並貼上內容。

## 免責聲明

本工具與各銀行無合作關係，內容僅供參考，不構成申辦建議。信用卡申辦資格、年費與權益依各銀行公告與審核結果為準；謹慎理財，信用至上。
