# 刷哪張？信用卡回饋判斷工具

台灣信用卡回饋查詢網站：登錄自己擁有的卡片（不記名），依消費情境找出回饋最高的一張，並推薦尚未持有、適合申辦的卡。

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
node scripts/check-data.mjs        # 資料格式＋到期＋官方連結檢查（需網路）
node scripts/check-data.mjs --no-network
```

## 部署到 GitHub Pages

1. 將此資料夾推上 GitHub repo（分支 `main`）。
2. Repo → Settings → Pages → Build and deployment → Source 選 **Deploy from a branch**，Branch 選 `main`、資料夾選 `/ (root)`，按 Save。
3. 之後每次 push 到 `main`，GitHub Pages 會自動更新網站（約 1～2 分鐘）。
4. 選用：`.github/workflows/data-check.yml` 是每週資料檢查（到期提醒＋官方連結檢查＋自動開 Issue）。若透過自動化工具 push 時 GitHub 擋下 workflow 檔案，可在 GitHub 網頁上用 Add file → Create new file 手動建立該路徑並貼上內容。

## 專案結構

```
index.html                  首頁（SPA 外殼）
css/styles.css              樣式（RWD、無障礙）
js/data.js                  卡片資料庫（回饋規則、貴賓室、接送、到期日、官方連結）
js/engine.js                排名引擎（純函式，可測試）
js/app.js                   介面邏輯（路由、登錄、查詢、機場、國外、到期）
scripts/check-data.mjs      資料檢查腳本
tests/engine.test.mjs       Node 測試
.github/workflows/          Pages 部署 + 每週資料檢查
```

## 更新卡片資料

編輯 `js/data.js` 中對應卡片的 `rules`（方案、回饋率、上限、類別、商家、付款方式、國家、條件）、`benefitExpiry`、`officialUrl`，並更新 `lastUpdated`。推上 GitHub 後網站即更新；每週檢查會提醒即將到期的權益。

## 免責聲明

本工具與各銀行無合作關係，內容僅供參考，不構成申辦建議。信用卡申辦資格、年費與權益依各銀行公告與審核結果為準；謹慎理財，信用至上。
