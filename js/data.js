/* 卡片資料庫（人工整理，2026-12-14 查核）
   說明：回饋率為公開資料整理之約略值，哩程卡以「1 哩約 NT$0.34」換算等值回饋率僅供排序。
   實際權益、通路認列與上限一律依各銀行官網公告為準。cap = 回饋上限（NT$，預設每月；capPeriod 可標每期/每季/每週/每波，capIsAddon 表示加碼部分上限），cap:null 且 capUnlimited:true = 已查證無上限，cap:null 無旗標 = 上限未確認（UI 顯示「未確認」，不得預設無上限）；capYearly/capPerTxn 為每年/單筆上限。
   rule.countries: ['TW'] 國內、['JP'] 日本、['OVERSEAS'] 國外、['*'] 不限。
   rule.validFrom/validUntil: 規則適用日期區間（權益改版時以日期分段舊/新通路歸屬，查詢日期決定適用哪一版）；
   rule.excludeMerchants: 關鍵字命中即不適用（已退出方案的通路不得被類別規則誤命中，如 CUBE 2027 淘寶退出玩數位）。
   指定通路方案（CUBE 趣旅行/玩數位、樂饗購百貨藥妝外送）以 merchantOnly 指定商家清單判定，不得只因類別相同給加碼
   （如長汎旅行社非2027指定旅行社僅一般消費0.3%）；非指定商家以一般費率規則＋conditionalUpside{kind:'designated'}
   條件式提示指定通路最高回饋，未計入預估與排名。
   rule.baseRate/addonRate/addonCap: 基本與加碼分段計算（rate=兩者合計），上限只套加碼部分，不得把總回饋封頂在加碼上限；
   baseUnlimited:true = 基本部分已查證無上限（未標示不宣稱無上限）；roundTotal:true = 合計金額四捨五入一次（未標示為分段捨入）。
   查詢日期晚於 card.benefitExpiry 時，已到期加碼移出預估與排名：分段規則只留基本部分、指定通路/方案加碼退回一般消費基本規則，
   無存續基本規則時估 0 並標示待確認；規則自身 validUntil 晚於到期日且仍在效期內視為已公告續辦。
   card.baseValidUntil/baseExpiryNote: 基本回饋本身亦限期（回饋計畫期間至該日，須有銀行條款證據才標示，不得臆測）；
   查詢日期晚於 baseValidUntil 且未確認續辦時，基本回饋一併標待確認、估 0、不計入預估與排名，舊趴數僅作參考顯示。
   coupon.fixedReward: 固定金額現折（非百分比，不得換算成加碼趴數）；coupon.thresholdAmount: 單筆/累積門檻，未達時條件式顯示不計入。
   coupon.status: 券量狀態（省略=available可領計入；unconfirmed=未確認，條件式顯示「有可用券時」不計入；exhausted=已用完，不計入預估與排名），
   搭配 statusNote/statusCheckedAt（依據與查證日）、statusFrom/statusUntil（狀態適用期間）。僅在有公告證據時才標 exhausted，不得臆測額滿。
   card.zeroReward: {payments, merchants(選填), note, validFrom/validUntil(選填)} 或多筆陣列，指定付款方式不列入回饋計算，回饋為0，不得退回一般基本回饋。
   card.transfer.routes: {機場:[接送城市]} 機場接送必須以「機場×城市」配對比對，不得用 airports/cities 扁平清單各自比對
   （如滙豐旅人高雄機場涵蓋台南市、高雄市，不含台北市）；transfer.validUntil 為接送權益效期（與卡片 benefitExpiry 不同時以此顯示）。
   rule.prerequisite（或 card.prerequisite）: {id, kind:'zero'|'tier', label, chipText(選填，金額旁短警示), failText, state:'unknown'} 資格前提。
   kind zero = 未滿足最終無法取得回饋（如 foodpanda 須綁定有效 pandapay 才能入帳至錢包，未綁定前點數留存一年、逾期未綁定失效，須有條款證據）；
   kind tier = 未滿足降為較低趴數（自扣/等級/電子帳單等，failText 須寫明降級後趴數或不適用範圍）。
   使用者資格狀態未知（state unknown）時預估標示為「條件估算」：金額照列並參與排名，但須在金額旁顯示 failText 警示，
   難度至少「需綁定」，不得靜默當成已確認資格。id/state 預留日後讓使用者填資格（已滿足計入、未滿足歸零/降級）時使用。 */
(function (root) {
  const DATA = {
    lastUpdated: '2026-12-18',
    verifiedAt: '2026-12-15',
    disclaimer: '本工具資料為人工整理，僅供參考；回饋、通路認列、上限與活動期限一律依各銀行官網最新公告為準。刷卡前請先確認方案切換、登錄與名額狀態。',
    categories: ['餐飲','網購','超商','超市量販','交通','加油','旅遊訂房','外送','行動支付','百貨','藥妝','影音訂閱','海外消費','日本消費','保費','一般消費'],
    payments: ['實體刷卡','LINE Pay','街口支付','全支付','icash Pay','iPASS MONEY','悠遊付','台灣Pay','Pi拍錢包','全盈+PAY','橘子支付','歐付寶','Apple Pay','Google Pay','Samsung Pay','Garmin Pay','台新Pay','玉山Wallet','王品瘋Pay','PX Pay','FamiPay','OPEN錢包','HiPay','中油Pay','PayPay','Alipay支付寶','WeChat Pay微信支付'],
    /* 付款方式分組（UI 下拉選單 optgroup 用；payments 仍為扁平清單供引擎比對） */
    paymentGroups: [
      {label:'常用', payments:['實體刷卡','LINE Pay','街口支付','全支付','icash Pay','iPASS MONEY','悠遊付','台灣Pay']},
      {label:'電子支付', payments:['Pi拍錢包','全盈+PAY','橘子支付','歐付寶']},
      {label:'手機感應支付', payments:['Apple Pay','Google Pay','Samsung Pay','Garmin Pay']},
      {label:'銀行／品牌 Pay', payments:['台新Pay','玉山Wallet','王品瘋Pay','PX Pay','FamiPay','OPEN錢包','HiPay','中油Pay']},
      {label:'海外支付', payments:['PayPay','Alipay支付寶','WeChat Pay微信支付']}
    ],
    /* 關鍵字 -> 付款方式辨識（快速查詢輸入店名＋支付工具時自動帶入） */
    paymentKeywords: [
      {payment:'icash Pay', keys:['icash pay','icashpay','icash','愛金卡']},
      {payment:'iPASS MONEY', keys:['ipass money','ipass','一卡通money','一卡通 money']},
      {payment:'悠遊付', keys:['悠遊付']},
      {payment:'台灣Pay', keys:['台灣pay','台灣 pay','twqr','台灣行動支付']},
      {payment:'Pi拍錢包', keys:['pi拍錢包','pi 拍錢包','拍錢包','pi錢包']},
      {payment:'全盈+PAY', keys:['全盈+pay','全盈pay','全盈 +pay','全盈支付']},
      {payment:'橘子支付', keys:['橘子支付','gama pay','gamapay']},
      {payment:'歐付寶', keys:["歐付寶","o'pay",'opay']},
      {payment:'全支付', keys:['px pay plus','pxpay plus','全支付px']},
      {payment:'PX Pay', keys:['px pay','pxpay']},
      {payment:'中油Pay', keys:['中油pay','中油 pay']},
      {payment:'FamiPay', keys:['famipay','fami pay','全家pay']},
      {payment:'OPEN錢包', keys:['open錢包','open 錢包','open wallet']},
      {payment:'HiPay', keys:['hipay','hi pay','萊爾富pay']},
      {payment:'LINE Pay', keys:['line pay','linepay']},
      {payment:'街口支付', keys:['街口支付','街口']},
      {payment:'全支付', keys:['全支付']},
      {payment:'Apple Pay', keys:['apple pay','applepay']},
      {payment:'Google Pay', keys:['google pay','googlepay','gpay']},
      {payment:'Samsung Pay', keys:['samsung pay','samsungpay','三星pay']},
      {payment:'Garmin Pay', keys:['garmin pay','garminpay']},
      {payment:'台新Pay', keys:['台新pay','台新 pay','richart pay']},
      {payment:'玉山Wallet', keys:['玉山wallet','玉山 wallet','玉山錢包']},
      {payment:'王品瘋Pay', keys:['王品瘋pay','瘋pay','瘋 pay']},
      {payment:'PayPay', keys:['paypay']},
      {payment:'Alipay支付寶', keys:['alipay','支付寶']},
      {payment:'WeChat Pay微信支付', keys:['wechat pay','微信支付','微信pay']}
    ],
    countries: [
      {code:'TW',name:'台灣',currency:'TWD',airports:['桃園國際機場 (TPE)','台北松山機場 (TSA)','台中國際機場 (RMQ)','高雄國際機場 (KHH)']},
      {code:'JP',name:'日本',currency:'JPY',airports:['東京成田 (NRT)','東京羽田 (HND)','大阪關西 (KIX)','名古屋中部 (NGO)','福岡 (FUK)','札幌新千歲 (CTS)','沖繩那霸 (OKA)']},
      {code:'KR',name:'韓國',currency:'KRW',airports:['首爾仁川 (ICN)','首爾金浦 (GMP)','釜山金海 (PUS)']},
      {code:'TH',name:'泰國',currency:'THB',airports:['曼谷蘇凡納布 (BKK)','曼谷廊曼 (DMK)','清邁 (CNX)']},
      {code:'SG',name:'新加坡',currency:'SGD',airports:['新加坡樟宜 (SIN)']},
      {code:'MY',name:'馬來西亞',currency:'MYR',airports:['吉隆坡 (KUL)']},
      {code:'VN',name:'越南',currency:'VND',airports:['胡志明市 (SGN)','河內 (HAN)','峴港 (DAD)']},
      {code:'HK',name:'香港',currency:'HKD',airports:['香港國際機場 (HKG)']},
      {code:'US',name:'美國',currency:'USD',airports:['洛杉磯 (LAX)','舊金山 (SFO)','紐約甘迺迪 (JFK)','西雅圖 (SEA)']},
      {code:'GB',name:'英國',currency:'GBP',airports:['倫敦希斯洛 (LHR)']},
      {code:'FR',name:'法國',currency:'EUR',airports:['巴黎戴高樂 (CDG)']},
      {code:'DE',name:'德國',currency:'EUR',airports:['法蘭克福 (FRA)']},
      {code:'AU',name:'澳洲',currency:'AUD',airports:['雪梨 (SYD)','布里斯本 (BNE)']},
      {code:'OTHER',name:'其他國家',currency:'USD',airports:['其他機場']}
    ],
    transferCities: ['台北市','新北市','桃園市','基隆市','新竹市','新竹縣','台中市','彰化縣','台南市','高雄市','其他縣市（可能加價）'],
    /* 關鍵字 -> 類別推測（快速查詢用） */
    keywordMap: [
      {keys:['保費','保險','壽險','產險'],category:'保費'},
      {keys:['詹記','萬客什鍋','海底撈','屋馬','茶六','碳佐麻里','雞湯大叔','貳樓','50嵐','五十嵐','得正','五桐號','龜記','叮哥','饗饗','nagomi'],category:'餐飲'},
      {keys:['小樹購'],category:'網購'},
      {keys:['u-power','upower'],category:'加油'},
      {keys:['享鴨','陶板屋','西堤','夏慕尼','石二鍋','青花驕','莆田','藝奇','阪前','oh my!原燒','原燒','王品集團','王品','麥當勞',"McDonald's",'肯德基','KFC','星巴克','Starbucks','路易莎','85度c','咖啡','手搖','餐廳','火鍋','燒肉','壽司','拉麵','聚'],category:'餐飲'},
      {keys:['uber eats','ubereats','foodpanda','外送','熊貓'],category:'外送'},
      {keys:['蝦皮','Shopee','momo','pchome','酷澎','coupang','淘寶','天貓','amazon','博客來','東森','網購'],category:'網購'},
      {keys:['7-eleven','7-11','711','小七','統一超商','全家','FamilyMart','萊爾富','ok超商','超商'],category:'超商'},
      {keys:['大全聯','全聯','PX Mart','家樂福','好市多','costco','大潤發','超市','量販'],category:'超市量販'},
      {keys:['屈臣氏','Watsons','康是美','COSMED','松本清','matsukiyo','大國藥妝','唐吉訶德','Donki','藥妝','藥局'],category:'藥妝'},
      {keys:['新光三越','sogo','微風','漢神','巨城','遠東百貨','百貨'],category:'百貨'},
      {keys:['威秀','秀泰','錢櫃','好樂迪','電影','ktv'],category:'餐飲'},
      {keys:['中油','台塑石油','加油','充電'],category:'加油'},
      {keys:['suica','pasmo','icoca','高鐵','台鐵','捷運','悠遊卡','一卡通','uber','55688','計程車','停車','etc','etag','交通卡'],category:'交通'},
      {keys:['agoda','booking.com','booking','klook','kkday','長榮','華航','星宇','訂房','飯店','機票','航空','旅行社'],category:'旅遊訂房'},
      {keys:['netflix','網飛','spotify','disney+','disney','youtube','chatgpt','kkbox','訂閱','影音'],category:'影音訂閱'},
      {keys:['icash pay','icash','愛金卡','ipass money','一卡通','悠遊付','台灣pay','twqr','pi拍錢包','拍錢包','全盈+pay','全盈pay','橘子支付','歐付寶','px pay','中油pay','famipay','open錢包','hipay','街口','全支付','line pay','apple pay','google pay','samsung pay','garmin pay','台新pay','玉山wallet','瘋pay','paypay','alipay','支付寶','微信支付','行動支付','電子支付'],category:'行動支付'},
      {keys:['ikea','宜家'],category:'百貨'},
      {keys:['world gym','健身房','健身'],category:'一般消費'},
      {keys:['日本','東京','大阪','京都','沖繩','日幣'],category:'日本消費'},
      {keys:['海外','國外','外幣'],category:'海外消費'}
    ],
    cards: [
      { id:'taishin-richart', bank:'台新銀行', name:'Richart卡', rewardType:'台新Point（1點=1元）', benefitExpiry:'2027-12-31', verifiedAt:'2026-12-15', annualFee:3000, annualFeeNote:'首年免年費；次年起使用電子或行動簡訊帳單且生效即免年費（御璽/鈦金/晶緻卡正卡，依卡等而異）',
        officialUrl:'https://www.taishinbank.com.tw/', note:'每天在 Richart Life App 切換方案（7+1刷）；最高回饋需設定台新帳戶自動扣繳（LEVEL 2），未設定最高約1.3%。每月領券加碼：Richart Life App→優惠→優惠券→Richart卡加碼，LINE Pay券每月限量25萬張、月底開放次月券，記得每月領券。',
        rules:[
          {rounding:'floor',plan:'Pay著刷',difficulty:'需切換',fxFeeWaived:true,rate:3.8,cap:null,categories:['一般消費','餐飲','超商','超市量販','百貨','藥妝','日本消費'],payments:['台新Pay'],countries:['TW','JP'],prerequisite:{id:'taishin-autodebit',kind:'tier',label:'須台新帳戶自扣（LEVEL 2）',failText:'須設定台新帳戶自扣（LEVEL 2），未設定最高約 1.3%',state:'unknown'},conditions:'需設定台新帳戶自動扣繳；日本 PayPay 店家以台新Pay+掃碼適用，免1.5%國外交易服務費（活動至2026/12/31）'},
          {rounding:'floor',plan:'Pay著刷',rate:2.3,cap:null,categories:['*'],payments:['LINE Pay'],countries:['TW'],prerequisite:{id:'taishin-autodebit',kind:'tier',label:'須台新帳戶自扣（LEVEL 2）',failText:'須設定台新帳戶自扣（LEVEL 2），未設定最高約 1.3%',state:'unknown'},conditions:'切換Pay著刷＋設定台新帳戶自動扣繳（LEVEL 2）；四大超商、繳費無回饋。每月於Richart Life App領LINE Pay加碼券再享+1.5%（合計最高3.8%）',
            coupon:{name:'LINE Pay加碼券',boost:1.5,cap:500,currencies:['TWD'],countries:['TW'],rounding:'floor',validFrom:'2026-10-01',validUntil:'2026-12-31',validity:'2026/10/1~12/31逐月領券，當月消費適用',claim:'Richart Life App→優惠→優惠券→Richart卡加碼→LINE Pay券；每月限量250,000張，於前月月底10:00開放次月券（12月券2026/11/30 10:00起），領完為止、逾期不補領',note:'須於Richart Life App領券、設定台新帳戶自扣、綁定台新LINE官方帳號個人化服務且回饋當下未封鎖；每月限量250,000張；限交易地台灣、交易幣別新臺幣；每戶每月加碼上限500點；逐筆無條件捨去'}},
          {rounding:'floor',plan:'Pay著刷',difficulty:'需切換',rate:2.3,cap:null,categories:['*'],payments:['全盈+PAY'],countries:['TW'],prerequisite:{id:'taishin-autodebit',kind:'tier',label:'須台新帳戶自扣（LEVEL 2）',failText:'須設定台新帳戶自扣（LEVEL 2），未設定最高約 1.3%',state:'unknown'},conditions:'切換Pay著刷＋設定台新帳戶自動扣繳（LEVEL 2）；全盈+Pay綁定支付2.3%（2026/7/8起）'},
          {rounding:'floor',plan:'Chill刷',difficulty:'需切換',merchantOnly:true,validUntil:'2026-12-31',excludePayments:['街口支付','全支付','icash Pay','iPASS MONEY','悠遊付','台灣Pay','Pi拍錢包','全盈+PAY','橘子支付','歐付寶','Garmin Pay','玉山Wallet','王品瘋Pay','PX Pay','FamiPay','OPEN錢包','HiPay','中油Pay','PayPay','Alipay支付寶','WeChat Pay微信支付'],rate:10,cap:null,categories:['餐飲'],merchants:['詹記麻辣火鍋','萬客什鍋','海底撈','屋馬燒肉','茶六燒肉堂','新村站著吃','燒肉政宗','碳佐麻里','雞湯大叔','gonna共樂遊','BRUN不然','CAFE ACME','貳樓','樂子','Fake Sober','Draft Land','臺虎精釀','ABV','50嵐','五十嵐','得正','五桐號','龜記','UG TEA','叮哥茶飲','CAFE!N','%Arabica','COMPOSE COFFEE'],countries:['TW'],prerequisite:{id:'taishin-autodebit',kind:'tier',label:'須台新帳戶自扣（LEVEL 2）',failText:'須設定台新帳戶自扣（LEVEL 2），未設定最高約 1.3%',state:'unknown'},conditions:'限時方案2026/7/8~12/31；指定火鍋/燒肉/餐酒館/手搖飲/咖啡獨立店10%，需切換Chill刷＋LEVEL 2（自扣）；百貨/外送平台內消費不加碼；限實體卡（含線上輸入卡號）/台新Pay/Apple Pay/Google Pay/Samsung Pay/LINE Pay，街口支付等其他支付工具不適用'},
          {rounding:'floor',plan:'Chill刷',difficulty:'需切換',merchantOnly:true,validUntil:'2026-12-31',excludePayments:['街口支付','全支付','icash Pay','iPASS MONEY','悠遊付','台灣Pay','Pi拍錢包','全盈+PAY','橘子支付','歐付寶','Garmin Pay','玉山Wallet','王品瘋Pay','PX Pay','FamiPay','OPEN錢包','HiPay','中油Pay','PayPay','Alipay支付寶','WeChat Pay微信支付'],rate:5,cap:null,categories:['餐飲'],merchants:['饗饗','INPARADISE','NAGOMI','WEVERSE','K-MONSTAR','微樂客','五大唱片','FANME'],countries:['TW'],prerequisite:{id:'taishin-autodebit',kind:'tier',label:'須台新帳戶自扣（LEVEL 2）',failText:'須設定台新帳戶自扣（LEVEL 2），未設定最高約 1.3%',state:'unknown'},conditions:'限時方案2026/7/8~12/31；約會犒賞（饗饗/NAGOMI）與應援追星指定通路5%，需切換Chill刷＋LEVEL 2（自扣）'},
          {rounding:'floor',plan:'保費',rate:1.3,cap:null,capUnlimited:true,categories:['保費'],countries:['TW'],conditions:'保費一次付清免切換1.3%無上限；保險新戶領券首筆保費再享+6%（合計最高8%，搭配假日刷2%）',
            coupon:{name:'保費新戶券',boost:6,cap:500,conditionalAlways:true,rounding:'floor',validFrom:'2026-11-01',validUntil:'2026-12-31',validity:'2026/11/1~12/31',claim:'Richart Life App→優惠→優惠券→Richart卡加碼→保費新戶券；2026/10/30 10:00起限量200,000張',note:'限保險新戶首筆保費一次付清（資格未知，未計入預估）；加碼上限500點；須設定台新帳戶自扣'}},
          {rounding:'floor',plan:'好饗刷',difficulty:'需切換',excludePayments:['LINE Pay','街口支付','全支付','icash Pay','iPASS MONEY','悠遊付','台灣Pay','Pi拍錢包','全盈+PAY','橘子支付','歐付寶','Garmin Pay','玉山Wallet','PX Pay','FamiPay','OPEN錢包','HiPay','中油Pay','PayPay','Alipay支付寶','WeChat Pay微信支付'],rate:3.3,cap:null,categories:['餐飲','外送'],merchants:['王品','享鴨','陶板屋','西堤','夏慕尼','Uber Eats','foodpanda'],countries:['TW'],prerequisite:{id:'taishin-autodebit',kind:'tier',label:'須台新帳戶自扣（LEVEL 2）',failText:'須設定台新帳戶自扣（LEVEL 2），未設定最高約 1.3%',state:'unknown'},conditions:'全臺餐飲（不含餐券）；需設定台新帳戶自動扣繳'},
          {rounding:'floor',plan:'數趣刷',difficulty:'需切換',excludePayments:['LINE Pay','街口支付','全支付','icash Pay','iPASS MONEY','悠遊付','台灣Pay','Pi拍錢包','全盈+PAY','橘子支付','歐付寶','Garmin Pay','玉山Wallet','PX Pay','FamiPay','OPEN錢包','HiPay','中油Pay','PayPay','Alipay支付寶','WeChat Pay微信支付'],rate:3.3,cap:null,categories:['網購','影音訂閱'],merchants:['蝦皮','momo','PChome','酷澎','淘寶','Amazon','Netflix','Spotify','ChatGPT'],countries:['TW','OVERSEAS'],prerequisite:{id:'taishin-autodebit',kind:'tier',label:'須台新帳戶自扣（LEVEL 2）',failText:'須設定台新帳戶自扣（LEVEL 2），未設定最高約 1.3%',state:'unknown'},conditions:'指定網購與訂閱通路；需設定台新帳戶自動扣繳'},
          {rounding:'floor',plan:'天天刷',difficulty:'需切換',merchantOnly:true,excludePayments:['LINE Pay','街口支付','全支付','icash Pay','iPASS MONEY','悠遊付','台灣Pay','Pi拍錢包','全盈+PAY','橘子支付','歐付寶','Garmin Pay','玉山Wallet','王品瘋Pay','PX Pay','FamiPay','OPEN錢包','HiPay','中油Pay','PayPay','Alipay支付寶','WeChat Pay微信支付'],excludeMerchants:['Uber Eats','機場接送','長租','代駕'],rate:3.3,cap:null,categories:['超商','超市量販','交通','加油','藥妝'],merchants:['萬家福','樂家康','大買家','唐吉訶德','唐吉軻德','LOPIA','智生活','臺鐵','台鐵','台灣高鐵','高鐵','台灣大車隊','55688','LINEGO','LINE GO','yoxi','Yoxi','Uber','台灣Bolt','Bolt','中油直營','台灣中油','中油','全國加油','全國特急電','源點EVOASIS','EVOASIS','華城電能EVALUE','EVALUE','USPACE','Autopass','車麻吉','寶雅','康是美','屈臣氏','杏一醫療','杏一','大樹藥局','丁丁藥局','佑全保健藥妝','佑全','健康人生藥局','健康人生'],countries:['TW'],prerequisite:{id:'taishin-autodebit',kind:'tier',label:'須台新帳戶自扣（LEVEL 2）',failText:'須設定台新帳戶自扣（LEVEL 2），未設定最高約 1.3%',state:'unknown'},conditions:'限指定通路（活動2026/7/1~2027/12/31）：日常採買全家/7-11（兩大超商限台新Pay）/萬家福/樂家康/大買家/唐吉訶德/LOPIA/智生活、通勤交通臺鐵/高鐵/台灣大車隊/LINEGO/Yoxi/Uber/台灣Bolt、加油充電中油直營/全國加油/全國特急電/源點EVOASIS/華城電能EVALUE/USPACE/Autopass車麻吉、藥妝藥局寶雅/康是美/屈臣氏/杏一醫療/大樹藥局/丁丁藥局/佑全保健藥妝/健康人生藥局；非指定商家（如嘟嘟房停車場）不加碼。限實體卡（含線上輸入卡號）/台新Pay/Apple Pay/Google Pay/Samsung Pay，LINE Pay僅LINEGO例外適用；需切換天天刷＋設定台新帳戶自動扣繳（LEVEL 2）'},
          {rounding:'floor',plan:'天天刷',difficulty:'需切換',merchantOnly:true,rate:3.3,cap:null,categories:['超商'],merchants:['全家','7-ELEVEN','7-11','統一超商'],payments:['台新Pay'],countries:['TW'],prerequisite:{id:'taishin-autodebit',kind:'tier',label:'須台新帳戶自扣（LEVEL 2）',failText:'須設定台新帳戶自扣（LEVEL 2），未設定最高約 1.3%',state:'unknown'},conditions:'天天刷日常採買：全家及7-11兩大超商限台新Pay綁定支付才享3.3%，實體卡/OPEN錢包/FamiPay等不予回饋；超商代收/售、禮物卡、儲值、菸品不予回饋'},
          {rounding:'floor',plan:'天天刷',difficulty:'需切換',merchantOnly:true,excludeMerchants:['機場接送','長租','代駕'],rate:3.3,cap:null,categories:['交通'],merchants:['LINEGO','LINE GO'],payments:['LINE Pay'],countries:['TW'],prerequisite:{id:'taishin-autodebit',kind:'tier',label:'須台新帳戶自扣（LEVEL 2）',failText:'須設定台新帳戶自扣（LEVEL 2），未設定最高約 1.3%',state:'unknown'},conditions:'LINEGO綁LINE Pay例外適用天天刷3.3%（台新LINE GO活動條款）；其他天天刷通路LINE Pay不適用。'+'限指定通路（活動2026/7/1~2027/12/31）：日常採買全家/7-11（兩大超商限台新Pay）/萬家福/樂家康/大買家/唐吉訶德/LOPIA/智生活、通勤交通臺鐵/高鐵/台灣大車隊/LINEGO/Yoxi/Uber/台灣Bolt、加油充電中油直營/全國加油/全國特急電/源點EVOASIS/華城電能EVALUE/USPACE/Autopass車麻吉、藥妝藥局寶雅/康是美/屈臣氏/杏一醫療/大樹藥局/丁丁藥局/佑全保健藥妝/健康人生藥局；非指定商家（如嘟嘟房停車場）不加碼。限實體卡（含線上輸入卡號）/台新Pay/Apple Pay/Google Pay/Samsung Pay，LINE Pay僅LINEGO例外適用；需切換天天刷＋設定台新帳戶自動扣繳（LEVEL 2）'},
          {rounding:'floor',plan:'天天刷',difficulty:'需切換',excludePayments:['LINE Pay','街口支付','全支付','icash Pay','iPASS MONEY','悠遊付','台灣Pay','Pi拍錢包','全盈+PAY','橘子支付','歐付寶','Garmin Pay','玉山Wallet','王品瘋Pay','PX Pay','FamiPay','OPEN錢包','HiPay','中油Pay','PayPay','Alipay支付寶','WeChat Pay微信支付'],rate:0.3,cap:null,categories:['超商','超市量販','交通','加油','藥妝'],countries:['TW'],prerequisite:{id:'taishin-autodebit',kind:'tier',label:'須台新帳戶自扣（LEVEL 2）',failText:'須設定台新帳戶自扣（LEVEL 2），未設定最高約 1.3%',state:'unknown'},conditions:'非指定商家僅一般消費0.3%；天天刷3.3%限指定通路（全家/7-11限台新Pay、萬家福/大買家/唐吉訶德/LOPIA、臺鐵/高鐵/台灣大車隊/LINEGO/Yoxi/Uber/台灣Bolt、中油直營/全國加油/USPACE/Autopass車麻吉、寶雅/康是美/屈臣氏/大樹藥局等藥妝藥局），嘟嘟房等非指定停車場不加碼',conditionalUpside:{kind:'designated',boost:3,label:'指定通路消費時',note:'天天刷3.3%限指定日常/交通/加油充電/藥妝通路，非指定商家僅一般消費0.3%，未計入預估'}},
          {rounding:'floor',plan:'大筆刷',difficulty:'需切換',excludePayments:['LINE Pay','街口支付','全支付','icash Pay','iPASS MONEY','悠遊付','台灣Pay','Pi拍錢包','全盈+PAY','橘子支付','歐付寶','Garmin Pay','玉山Wallet','PX Pay','FamiPay','OPEN錢包','HiPay','中油Pay','PayPay','Alipay支付寶','WeChat Pay微信支付'],rate:3.3,cap:null,categories:['百貨'],countries:['TW'],prerequisite:{id:'taishin-autodebit',kind:'tier',label:'須台新帳戶自扣（LEVEL 2）',failText:'須設定台新帳戶自扣（LEVEL 2），未設定最高約 1.3%',state:'unknown'},conditions:'指定百貨通路；需設定台新帳戶自動扣繳'},
          {rounding:'floor',plan:'玩旅刷',difficulty:'需切換',excludePayments:['LINE Pay','街口支付','全支付','icash Pay','iPASS MONEY','悠遊付','台灣Pay','Pi拍錢包','全盈+PAY','橘子支付','歐付寶','Garmin Pay','玉山Wallet','PX Pay','FamiPay','OPEN錢包','HiPay','中油Pay','PayPay','Alipay支付寶','WeChat Pay微信支付'],rate:3.3,cap:null,categories:['旅遊訂房','海外消費','日本消費'],countries:['OVERSEAS','JP'],prerequisite:{id:'taishin-autodebit',kind:'tier',label:'須台新帳戶自扣（LEVEL 2）',failText:'須設定台新帳戶自扣（LEVEL 2），未設定最高約 1.3%',state:'unknown'},conditions:'海外實體/線上、航空與訂房通路；需設定台新帳戶自動扣繳'},
          {rounding:'floor',plan:'假日刷',difficulty:'需切換',excludePayments:['街口支付','全支付','icash Pay','iPASS MONEY','悠遊付','台灣Pay','Pi拍錢包','橘子支付','歐付寶','Garmin Pay','玉山Wallet','王品瘋Pay','PX Pay','FamiPay','OPEN錢包','HiPay','中油Pay','PayPay','Alipay支付寶','WeChat Pay微信支付'],rate:2,cap:null,categories:['一般消費','餐飲','網購','百貨'],countries:['TW'],weekendOnly:true,prerequisite:{id:'taishin-autodebit',kind:'tier',label:'須台新帳戶自扣（LEVEL 2）',failText:'須設定台新帳戶自扣（LEVEL 2），未設定最高約 1.3%',state:'unknown'},conditions:'國內節假日不限通路；需設定台新帳戶自動扣繳'},
          {rounding:'floor',plan:'一般消費',rate:0.3,cap:null,categories:['*'],countries:['*'],conditions:'未切到對應方案時的基本回饋'}
        ], lounge:null, transfer:null },
      { id:'esun-unicard', bank:'玉山銀行', name:'UniCard', rewardType:'玉山e point（1點=1元）', benefitExpiry:'2026-12-31', verifiedAt:'2026-12-13', annualFee:3000, annualFeeNote:'首年免年費；每年有消費、使用玉山帳戶自動扣繳或帳單e化期間免年費',
        officialUrl:'https://www.esunbank.com/zh-tw/personal/credit-card/intro/bank-card/unicard', note:'百大指定消費方案於玉山Wallet切換，以每月最後一日最終方案計算。專屬領券優惠在玉山Wallet→我的→玉山Unicard-我的方案領取（餐飲加碼、週三全聯等，記得先領券再消費）。',
        rules:[
          {plan:'OPEN錢包綁卡回饋',merchantOnly:true,rate:10,cap:60,categories:['超商'],merchants:['7-ELEVEN','7-11','統一超商'],payments:['OPEN錢包'],countries:['TW'],minAmount:300,conditions:'2026/10/1~12/31 OPEN錢包綁本行信用卡於7-ELEVEN/統一集團指定通路單筆滿300元享10% OPENPOINT，每人每月上限60點，限量額滿為止'},
          {plan:'UP選',difficulty:'需達標',rate:4.5,cap:5000,capIsAddon:true,categories:['餐飲','網購','超商','超市量販','交通','加油','旅遊訂房','外送','行動支付','百貨','藥妝','影音訂閱','海外消費','日本消費'],countries:['TW','OVERSEAS','JP'],conditions:'百大指定消費；需完成任務（上月刷滿3萬+平均資產30萬）或以149點e point訂閱；加碼上限5,000點/月。玉山Wallet領券：國內餐飲當月累計滿5,000達標後加碼3%（上限300點/月，2026/11/1~12/31；未達標不計入預估，LINE Pay等第三方支付不認列）',coupon:{name:'國內餐飲領券加碼',boost:3,cap:300,categories:['餐飲'],payments:['實體刷卡','Apple Pay','Google Pay','Samsung Pay'],thresholdAmount:5000,validFrom:'2026-11-01',validUntil:'2026-12-31',validity:'2026/11/1~12/31',claim:'當月至玉山Wallet→我的→玉山Unicard-我的方案→領取專屬優惠（2026/10/31 12:00~12/31 23:59領取）',note:'當月國內餐飲累計滿NT$5,000達標後加碼3%（未達標不計入預估），每戶每月上限300點，活動至2026/12/31；限國內餐飲MCC 5811~5814直接刷卡（含Apple/Google/Samsung Pay），LINE Pay等第三方支付、外送平台、百貨/商場/飯店內餐廳不認列'}},
          {plan:'任意選',difficulty:'需切換',rate:3.5,cap:1000,capIsAddon:true,categories:['餐飲','網購','超商','超市量販','交通','加油','旅遊訂房','外送','行動支付','百貨','藥妝','影音訂閱','海外消費','日本消費'],countries:['TW','OVERSEAS','JP'],conditions:'需在玉山Wallet自選8家指定消費；加碼上限1,000點/月。玉山Wallet領券：國內餐飲當月累計滿5,000達標後加碼3%（上限300點/月，2026/11/1~12/31；未達標不計入預估，LINE Pay等第三方支付不認列）',coupon:{name:'國內餐飲領券加碼',boost:3,cap:300,categories:['餐飲'],payments:['實體刷卡','Apple Pay','Google Pay','Samsung Pay'],thresholdAmount:5000,validFrom:'2026-11-01',validUntil:'2026-12-31',validity:'2026/11/1~12/31',claim:'當月至玉山Wallet→我的→玉山Unicard-我的方案→領取專屬優惠（2026/10/31 12:00~12/31 23:59領取）',note:'當月國內餐飲累計滿NT$5,000達標後加碼3%（未達標不計入預估），每戶每月上限300點，活動至2026/12/31；限國內餐飲MCC 5811~5814直接刷卡（含Apple/Google/Samsung Pay），LINE Pay等第三方支付、外送平台、百貨/商場/飯店內餐廳不認列'}},
          {plan:'簡單選',difficulty:'需切換',rate:3,cap:1000,capIsAddon:true,categories:['餐飲','網購','超商','超市量販','交通','加油','旅遊訂房','外送','行動支付','百貨','藥妝','影音訂閱','海外消費','日本消費'],countries:['TW','OVERSEAS','JP'],conditions:'核卡預設方案，百大指定消費皆適用；加碼上限1,000點/月。玉山Wallet領券：國內餐飲當月累計滿5,000達標後加碼3%（上限300點/月，2026/11/1~12/31；未達標不計入預估，LINE Pay等第三方支付不認列）',coupon:{name:'國內餐飲領券加碼',boost:3,cap:300,categories:['餐飲'],payments:['實體刷卡','Apple Pay','Google Pay','Samsung Pay'],thresholdAmount:5000,validFrom:'2026-11-01',validUntil:'2026-12-31',validity:'2026/11/1~12/31',claim:'當月至玉山Wallet→我的→玉山Unicard-我的方案→領取專屬優惠（2026/10/31 12:00~12/31 23:59領取）',note:'當月國內餐飲累計滿NT$5,000達標後加碼3%（未達標不計入預估），每戶每月上限300點，活動至2026/12/31；限國內餐飲MCC 5811~5814直接刷卡（含Apple/Google/Samsung Pay），LINE Pay等第三方支付、外送平台、百貨/商場/飯店內餐廳不認列'}},
          {plan:'週三玉山日',difficulty:'需領券',merchantOnly:true,validUntil:'2026-12-31',weekdays:[3],rate:10,cap:100,capPeriod:'每週',categories:['超市量販'],merchants:['全聯','大全聯'],payments:['全支付','PX Pay'],countries:['TW'],minAmount:1000,conditions:'每週三先至玉山Wallet領取優惠，綁全支付/PX Pay於全聯/大全聯單筆滿1,000贈100點e point（約10%），每週三上限100點（2026/9/1~12/31）'},
          {plan:'一般消費',rate:1,cap:null,categories:['*'],countries:['*'],prerequisite:{id:'esun-ebill-autodebit',kind:'tier',label:'須帳單 e 化＋玉山帳戶自扣',failText:'須帳單 e 化＋玉山台幣帳戶自扣，僅 e 化為 0.3%',state:'unknown'},conditions:'需帳單e化＋玉山台幣帳戶自動扣繳；僅e化為0.3%'}
        ], lounge:null, transfer:null },
      { id:'cathay-cube', bank:'國泰世華銀行', name:'CUBE卡', rewardType:'小樹點（1點=1元）', benefitExpiry:'2027-06-30', verifiedAt:'2026-12-17', annualFee:1800, annualFeeNote:'首年免年費；次年申辦電子帳單、年消費滿NT$180,000或正卡年消費滿12次即免年費',
        officialUrl:'https://www.cathay-cube.com.tw/', note:'CUBE App 每日切換方案；玩數位/樂饗購/趣旅行 Level 2（App繳卡費/自扣）3%、Level 3（財管貴賓）3.3%、Level 1 為2%，集精選/全支付/台塑家不分等級2%，本工具以最高3.3%估算。綁第三方錢包多不適用指定回饋（全支付方案限全支付/PX Pay綁卡）。2027上半年權益（2027/1/1~6/30）回饋率不變、通路調整：全聯改歸全支付（限全支付或PX Pay綁CUBE卡）、7-ELEVEN改歸台塑家、淘寶/天貓退出玩數位、IKEA/萬家福退出集精選、Booking.com/Airbnb退出趣旅行、指定旅行社縮減為9家（燦星/長汎/理想退出）、租車（iRent/和運/格上）退出。每月指定消費優惠上限為消費日信用額度＋50萬元，2027/3/1起降為額度＋20萬元，超出部分一般消費0.3%。CUBE美食家（Level 2/3，月月美食家/大美食家）延續至2027/12/31。2027/1/1起小樹點換哩程比例調整（長榮380點、亞洲萬里通390點、華航1,000點換1,000哩）。全聯/大全聯排除一般消費回饋（無0.3%基本回饋），2027起須切換全支付方案並以全支付綁卡（全聯亦可PX Pay，大全聯限全支付）才有2%。',
        zeroReward:[
          {validFrom:'2027-01-01',payments:['PX Pay'],merchants:['大全聯'],note:'大全聯限以全支付綁CUBE卡並切換全支付方案才有2%，PX Pay不適用；且全聯/大全聯排除一般消費回饋，無0.3%基本回饋'},
          {validFrom:'2027-01-01',payments:['實體刷卡','LINE Pay','街口支付','icash Pay','iPASS MONEY','悠遊付','台灣Pay','Pi拍錢包','全盈+PAY','橘子支付','歐付寶','Apple Pay','Google Pay','Samsung Pay','Garmin Pay','台新Pay','玉山Wallet','王品瘋Pay','FamiPay','OPEN錢包','HiPay','中油Pay','PayPay','Alipay支付寶','WeChat Pay微信支付'],merchants:['全聯'],note:'全聯/大全聯排除一般消費回饋（無0.3%基本回饋）：2027起須切換全支付方案並以全支付綁CUBE卡（全聯亦可PX Pay、大全聯限全支付）才有2%'}
        ],
        rules:[
          {plan:'OPEN錢包綁卡回饋',merchantOnly:true,validUntil:'2026-12-31',rate:10,cap:80,categories:['超商'],merchants:['7-ELEVEN','7-11','統一超商'],payments:['OPEN錢包'],countries:['TW'],minAmount:300,conditions:'2026/10/1~12/31 OPEN錢包綁本行信用卡於7-ELEVEN/統一集團指定通路單筆滿300元享10% OPENPOINT，每人每月上限80點，限量額滿為止'},
          {plan:'玩數位',merchantOnly:true,validUntil:'2026-12-31',rate:3.3,cap:null,categories:['網購'],merchants:['小樹購'],countries:['TW'],prerequisite:{id:'cube-level3',kind:'tier',label:'須 CUBE Level 3',failText:'3.3% 須 CUBE Level 3（財管貴賓），Level 2 為 3%、Level 1 為 2%',state:'unknown'},conditions:'小樹購雙12限定：CUBE App領「雙12限時加碼7%」券後刷CUBE卡指定消費再加碼7%（合計最高10.3%），加碼上限700點，領券後消費才計入（2026/12/1~12/31）',coupon:{name:'雙12限時加碼7%券',boost:7,cap:700,excludeMerchants:['電子票券'],validFrom:'2026-12-01',validUntil:'2026-12-31',validity:'2026/12/1~12/31',claim:'CUBE App領取「雙12限時加碼7%」優惠券',note:'排除小樹購電子票券商品訂單；加碼上限700點'}},
          {plan:'樂饗購',difficulty:'需切換',excludePayments:['LINE Pay','街口支付','全支付','icash Pay','iPASS MONEY','悠遊付','台灣Pay','Pi拍錢包','全盈+PAY','橘子支付','歐付寶','玉山Wallet','PX Pay','FamiPay','OPEN錢包','HiPay','中油Pay','PayPay','Alipay支付寶','WeChat Pay微信支付'],excludeMerchants:['IKEA','宜家'],rate:3.3,cap:null,categories:['餐飲'],merchants:['王品','享鴨','麥當勞'],countries:['TW'],prerequisite:{id:'cube-level3',kind:'tier',label:'須 CUBE Level 3',failText:'3.3% 須 CUBE Level 3（財管貴賓），Level 2 為 3%、Level 1 為 2%',state:'unknown'},conditions:'國內餐飲（不含餐券）含麥當勞、小額支付餐廳；百貨/藥妝/外送限指定商家（另見指定商家規則），百貨店中櫃不列入。CUBE美食家（Level 2/3）：2027/1/1~12/31單月國內餐廳滿NT$10,000獲5%餐廳券，累積3次再享指定餐廳滿NT$5,000回饋1,000點。每月指定消費優惠上限為消費日信用額度＋50萬元，2027/3/1起降為額度＋20萬元，超出部分一般消費0.3%'},
          {plan:'樂饗購',difficulty:'需切換',merchantOnly:true,excludePayments:['LINE Pay','街口支付','全支付','icash Pay','iPASS MONEY','悠遊付','台灣Pay','Pi拍錢包','全盈+PAY','橘子支付','歐付寶','玉山Wallet','PX Pay','FamiPay','OPEN錢包','HiPay','中油Pay','PayPay','Alipay支付寶','WeChat Pay微信支付'],excludeMerchants:['IKEA','宜家'],rate:3.3,cap:null,categories:['百貨','藥妝','外送'],merchants:['遠東SOGO','SOGO','遠東Garden City','新光三越','SKM Park','遠東百貨','台北101','BELLAVITA','微風廣場','微風','統一時代','誠品生活','ATT 4 FUN','京站','美麗華','NOKE','忠泰樂生活','大葉高島屋','宏匯廣場','台茂','大江國際購物中心','大江購物中心','遠東巨城','巨城','中友百貨','廣三SOGO','南紡購物中心','南紡','耐斯廣場','夢時代','漢神百貨','漢神巨蛋','新月廣場','CITYLINK','秀泰生活','環球購物中心','太平洋百貨','華泰名品城','三井OUTLET','MITSUI OUTLET','LaLaport','康是美','屈臣氏','Uber Eats','foodpanda'],countries:['TW'],prerequisite:{id:'cube-level3',kind:'tier',label:'須 CUBE Level 3',failText:'3.3% 須 CUBE Level 3（財管貴賓），Level 2 為 3%、Level 1 為 2%',state:'unknown'},conditions:'限指定商家：國內指定百貨（全台30餘家，店中櫃不列入）、藥妝僅康是美/屈臣氏、外送僅Uber Eats/foodpanda；非指定百貨/藥妝/外送平台僅一般消費0.3%。每月指定消費優惠上限為消費日信用額度＋50萬元，2027/3/1起降為額度＋20萬元，超出部分一般消費0.3%'},
          {plan:'樂饗購',difficulty:'需切換',excludePayments:['LINE Pay','街口支付','全支付','icash Pay','iPASS MONEY','悠遊付','台灣Pay','Pi拍錢包','全盈+PAY','橘子支付','歐付寶','玉山Wallet','PX Pay','FamiPay','OPEN錢包','HiPay','中油Pay','PayPay','Alipay支付寶','WeChat Pay微信支付'],excludeMerchants:['IKEA','宜家'],rate:0.3,cap:null,categories:['百貨','藥妝','外送'],countries:['TW'],prerequisite:{id:'cube-level3',kind:'tier',label:'須 CUBE Level 3',failText:'3.3% 須 CUBE Level 3（財管貴賓），Level 2 為 3%、Level 1 為 2%',state:'unknown'},conditions:'非指定百貨/藥妝/外送商家僅一般消費0.3%；樂饗購3.3%限國內指定百貨、康是美/屈臣氏、Uber Eats/foodpanda，國內餐飲另依餐飲類別適用',conditionalUpside:{kind:'designated',boost:3,label:'指定通路消費時',note:'樂饗購3.3%限指定百貨/康是美/屈臣氏/Uber Eats/foodpanda，非指定商家僅一般消費0.3%，未計入預估'}},
          {plan:'玩數位',difficulty:'需切換',merchantOnly:true,validUntil:'2026-12-31',excludePayments:['LINE Pay','街口支付','全支付','icash Pay','iPASS MONEY','悠遊付','台灣Pay','Pi拍錢包','全盈+PAY','橘子支付','歐付寶','玉山Wallet','PX Pay','FamiPay','OPEN錢包','HiPay','中油Pay','PayPay','Alipay支付寶','WeChat Pay微信支付'],rate:3.3,cap:null,categories:['網購','影音訂閱'],merchants:['蝦皮','momo','PChome','酷澎','淘寶','天貓','小樹購','Netflix','Spotify','ChatGPT'],countries:['TW','OVERSEAS'],prerequisite:{id:'cube-level3',kind:'tier',label:'須 CUBE Level 3',failText:'3.3% 須 CUBE Level 3（財管貴賓），Level 2 為 3%、Level 1 為 2%',state:'unknown'},conditions:'限指定電商與訂閱（2026通路含淘寶/天貓）；非指定網購/訂閱僅一般消費0.3%。訂閱扣款當天須切在此方案。每月指定消費優惠上限為消費日信用額度＋50萬元，2027/3/1起降為額度＋20萬元，超出部分一般消費0.3%'},
          {plan:'玩數位',difficulty:'需切換',validUntil:'2026-12-31',excludePayments:['LINE Pay','街口支付','全支付','icash Pay','iPASS MONEY','悠遊付','台灣Pay','Pi拍錢包','全盈+PAY','橘子支付','歐付寶','玉山Wallet','PX Pay','FamiPay','OPEN錢包','HiPay','中油Pay','PayPay','Alipay支付寶','WeChat Pay微信支付'],rate:0.3,cap:null,categories:['網購','影音訂閱'],countries:['TW'],prerequisite:{id:'cube-level3',kind:'tier',label:'須 CUBE Level 3',failText:'3.3% 須 CUBE Level 3（財管貴賓），Level 2 為 3%、Level 1 為 2%',state:'unknown'},conditions:'非指定電商/訂閱僅一般消費0.3%；玩數位3.3%限指定通路（蝦皮/momo/PChome/酷澎/淘寶/天貓/小樹購/Netflix/Spotify/ChatGPT等）',conditionalUpside:{kind:'designated',boost:3,label:'指定通路消費時',note:'玩數位3.3%限指定電商與訂閱通路，非指定商家僅一般消費0.3%，未計入預估'}},
          {plan:'玩數位',difficulty:'需切換',merchantOnly:true,validFrom:'2027-01-01',excludePayments:['LINE Pay','街口支付','全支付','icash Pay','iPASS MONEY','悠遊付','台灣Pay','Pi拍錢包','全盈+PAY','橘子支付','歐付寶','玉山Wallet','PX Pay','FamiPay','OPEN錢包','HiPay','中油Pay','PayPay','Alipay支付寶','WeChat Pay微信支付'],excludeMerchants:['淘寶','天貓'],rate:3.3,cap:null,categories:['網購','影音訂閱'],merchants:['蝦皮','momo','PChome','酷澎','Coupang','小樹購','Apple媒體','Google Play','Disney+','Netflix','Spotify','YouTube Premium','HBO Max','ChatGPT','Canva','Claude','Cursor','Duolingo','Gamma','Gemini','Notion','Perplexity','Speak'],countries:['TW','OVERSEAS'],prerequisite:{id:'cube-level3',kind:'tier',label:'須 CUBE Level 3',failText:'3.3% 須 CUBE Level 3（財管貴賓），Level 2 為 3%、Level 1 為 2%',state:'unknown'},conditions:'2027上半年限指定電商與訂閱：蝦皮/momo/PChome/小樹購、酷澎（國際電商僅酷澎，淘寶/天貓2027起退出）、Apple媒體/Google Play/Disney+/Netflix/Spotify/YouTube Premium/HBO Max、AI工具（ChatGPT/Canva/Claude/Cursor/Duolingo/Gamma/Gemini/Notion/Perplexity/Speak）；非指定網購/訂閱僅一般消費0.3%。訂閱扣款當天須切在此方案。每月指定消費優惠上限為消費日信用額度＋50萬元，2027/3/1起降為額度＋20萬元，超出部分一般消費0.3%'},
          {plan:'玩數位',difficulty:'需切換',validFrom:'2027-01-01',excludePayments:['LINE Pay','街口支付','全支付','icash Pay','iPASS MONEY','悠遊付','台灣Pay','Pi拍錢包','全盈+PAY','橘子支付','歐付寶','玉山Wallet','PX Pay','FamiPay','OPEN錢包','HiPay','中油Pay','PayPay','Alipay支付寶','WeChat Pay微信支付'],excludeMerchants:['淘寶','天貓'],rate:0.3,cap:null,categories:['網購','影音訂閱'],countries:['TW'],prerequisite:{id:'cube-level3',kind:'tier',label:'須 CUBE Level 3',failText:'3.3% 須 CUBE Level 3（財管貴賓），Level 2 為 3%、Level 1 為 2%',state:'unknown'},conditions:'非指定電商/訂閱僅一般消費0.3%；玩數位3.3%限2027指定通路（蝦皮/momo/PChome/小樹購/酷澎/指定串流與AI工具，淘寶/天貓2027起退出）',conditionalUpside:{kind:'designated',boost:3,label:'指定通路消費時',note:'玩數位3.3%限指定電商與訂閱通路，非指定商家僅一般消費0.3%，未計入預估'}},
          {plan:'趣旅行',difficulty:'需切換',validUntil:'2026-12-31',excludePayments:['LINE Pay','街口支付','全支付','icash Pay','iPASS MONEY','悠遊付','台灣Pay','Pi拍錢包','全盈+PAY','橘子支付','歐付寶','玉山Wallet','PX Pay','FamiPay','OPEN錢包','HiPay','中油Pay','PayPay','Alipay支付寶','WeChat Pay微信支付'],rate:3.3,cap:null,categories:['海外消費','日本消費'],countries:['OVERSEAS','JP'],prerequisite:{id:'cube-level3',kind:'tier',label:'須 CUBE Level 3',failText:'3.3% 須 CUBE Level 3（財管貴賓），Level 2 為 3%、Level 1 為 2%',state:'unknown'},conditions:'指定海外實體消費（含國外餐飲、飯店到店付款）。每月指定消費優惠上限為消費日信用額度＋50萬元，2027/3/1起降為額度＋20萬元，超出部分一般消費0.3%'},
          {plan:'趣旅行',difficulty:'需切換',merchantOnly:true,validUntil:'2026-12-31',excludeMerchants:['機場接送','長租','代駕','訂閱租賃','中古車租賃','Uber Eats','foodpanda'],excludePayments:['LINE Pay','街口支付','全支付','icash Pay','iPASS MONEY','悠遊付','台灣Pay','Pi拍錢包','全盈+PAY','橘子支付','歐付寶','玉山Wallet','PX Pay','FamiPay','OPEN錢包','HiPay','中油Pay','PayPay','Alipay支付寶','WeChat Pay微信支付'],rate:3.3,cap:null,categories:['旅遊訂房','交通'],merchants:['雄獅旅遊','雄獅','可樂旅遊','東南旅遊','五福旅遊','山富旅遊','山富','鳳凰旅行社','鳳凰','Ezfly','易飛網','永利旅行社','三賀旅行社','燦星旅遊','燦星','長汎假期','長汎','理想旅遊','KKday','Klook','Agoda','Trip.com','ezTravel','易遊網','Airbnb','Booking.com','Booking','國泰飯店','萬豪','晶華','洲際酒店','洲際','寒舍','雲朗','煙波','長榮酒店','老爺酒店','老爺','虹夕諾雅','星野','東橫INN','東橫','迪士尼飯店','中華航空','華航','長榮航空','長榮','星宇航空','星宇','台灣虎航','虎航','國泰航空','樂桃航空','樂桃','阿聯酋航空','阿聯酋','酷航','捷星航空','捷星','日本航空','日航','ANA','全日空','亞洲航空','聯合航空','新加坡航空','越捷航空','越捷','大韓航空','達美航空','土耳其航空','卡達航空','法國航空','Uber','Grab','台灣高鐵','高鐵','yoxi','台灣大車隊','Suica','PASMO','ICOCA','iRent','和運租車','和運','格上租車','格上','東京迪士尼','迪士尼樂園','哈利波特影城','環球影城','USJ'],countries:['TW','OVERSEAS','JP'],prerequisite:{id:'cube-level3',kind:'tier',label:'須 CUBE Level 3',failText:'3.3% 須 CUBE Level 3（財管貴賓），Level 2 為 3%、Level 1 為 2%',state:'unknown'},conditions:'限指定通路：指定旅行社直營（雄獅/可樂/東南/五福/燦星/山富/長汎/鳳凰/Ezfly易飛網/理想/永利/三賀）、KKday/Klook/Agoda/Airbnb/Booking.com/Trip.com/ezTravel易遊網、指定飯店集團、指定航空官網/臨櫃、Uber/Grab/高鐵/yoxi/台灣大車隊/iRent/和運/格上、Suica/PASMO/ICOCA、日本指定遊樂園；非指定旅行社/平台/飯店僅一般消費0.3%。國內交通僅限短程叫車，機場接送、長租車、代駕、企業長租、訂閱租賃、中古車租賃不適用。每月指定消費優惠上限為消費日信用額度＋50萬元，2027/3/1起降為額度＋20萬元，超出部分一般消費0.3%'},
          {plan:'趣旅行',difficulty:'需切換',validUntil:'2026-12-31',excludeMerchants:['機場接送','長租','代駕','訂閱租賃','中古車租賃','Uber Eats','foodpanda'],excludePayments:['LINE Pay','街口支付','全支付','icash Pay','iPASS MONEY','悠遊付','台灣Pay','Pi拍錢包','全盈+PAY','橘子支付','歐付寶','玉山Wallet','PX Pay','FamiPay','OPEN錢包','HiPay','中油Pay','PayPay','Alipay支付寶','WeChat Pay微信支付'],rate:0.3,cap:null,categories:['旅遊訂房','交通'],countries:['TW'],prerequisite:{id:'cube-level3',kind:'tier',label:'須 CUBE Level 3',failText:'3.3% 須 CUBE Level 3（財管貴賓），Level 2 為 3%、Level 1 為 2%',state:'unknown'},conditions:'非指定旅行社/訂房平台/飯店/交通商家僅一般消費0.3%；趣旅行3.3%限指定通路（指定旅行社直營、KKday/Klook/Agoda/Airbnb/Booking.com/Trip.com/易遊網、指定飯店集團、指定航空、Uber/高鐵等）',conditionalUpside:{kind:'designated',boost:3,label:'指定通路消費時',note:'趣旅行3.3%限指定旅行社/平台/飯店/航空/交通通路，非指定商家僅一般消費0.3%，未計入預估'}},
          {plan:'趣旅行',difficulty:'需切換',validFrom:'2027-01-01',excludePayments:['LINE Pay','街口支付','全支付','icash Pay','iPASS MONEY','悠遊付','台灣Pay','Pi拍錢包','全盈+PAY','橘子支付','歐付寶','玉山Wallet','PX Pay','FamiPay','OPEN錢包','HiPay','中油Pay','PayPay','Alipay支付寶','WeChat Pay微信支付'],rate:3.3,cap:null,categories:['海外消費','日本消費'],countries:['OVERSEAS','JP'],prerequisite:{id:'cube-level3',kind:'tier',label:'須 CUBE Level 3',failText:'3.3% 須 CUBE Level 3（財管貴賓），Level 2 為 3%、Level 1 為 2%',state:'unknown'},conditions:'2027上半年指定海外實體消費（含國外餐飲、飯店到店付款）。每月指定消費優惠上限為消費日信用額度＋50萬元，2027/3/1起降為額度＋20萬元，超出部分一般消費0.3%'},
          {plan:'趣旅行',difficulty:'需切換',merchantOnly:true,validFrom:'2027-01-01',excludeMerchants:['Booking.com','Booking','Airbnb','機場接送','長租','代駕','訂閱租賃','中古車租賃','iRent','和運','格上','租車','Uber Eats','foodpanda'],excludePayments:['LINE Pay','街口支付','全支付','icash Pay','iPASS MONEY','悠遊付','台灣Pay','Pi拍錢包','全盈+PAY','橘子支付','歐付寶','玉山Wallet','PX Pay','FamiPay','OPEN錢包','HiPay','中油Pay','PayPay','Alipay支付寶','WeChat Pay微信支付'],rate:3.3,cap:null,categories:['旅遊訂房','交通'],merchants:['雄獅旅遊','雄獅','可樂旅遊','東南旅遊','五福旅遊','山富旅遊','山富','鳳凰旅行社','鳳凰','Ezfly','易飛網','永利旅行社','三賀旅行社','KKday','Klook','Agoda','Trip.com','ezTravel','易遊網','國泰飯店','萬豪','晶華','洲際酒店','洲際','寒舍','雲朗','煙波','長榮酒店','老爺酒店','老爺','虹夕諾雅','星野','東橫INN','東橫','迪士尼飯店','中華航空','華航','長榮航空','長榮','星宇航空','星宇','台灣虎航','虎航','國泰航空','樂桃航空','樂桃','阿聯酋航空','阿聯酋','酷航','捷星航空','捷星','日本航空','日航','ANA','全日空','亞洲航空','聯合航空','新加坡航空','越捷航空','越捷','大韓航空','達美航空','土耳其航空','卡達航空','法國航空','Uber','Grab','台灣高鐵','高鐵','yoxi','台灣大車隊','Suica','PASMO','ICOCA','東京迪士尼','迪士尼樂園','哈利波特影城','環球影城','USJ'],countries:['TW','OVERSEAS','JP'],prerequisite:{id:'cube-level3',kind:'tier',label:'須 CUBE Level 3',failText:'3.3% 須 CUBE Level 3（財管貴賓），Level 2 為 3%、Level 1 為 2%',state:'unknown'},conditions:'2027上半年限指定通路：指定旅行社直營僅9家（雄獅/可樂/東南/五福/山富/鳳凰/Ezfly易飛網/永利/三賀，燦星/長汎/理想2027起退出）、KKday/Klook/Agoda/Trip.com/ezTravel易遊網（Booking.com/Airbnb退出）、國內指定飯店集團（國泰飯店/萬豪/晶華/洲際/寒舍/雲朗/煙波/長榮酒店/老爺/虹夕諾雅谷關）與海外星野/迪士尼飯店/東橫INN、指定航空官網/臨櫃、Uber/Grab/高鐵/yoxi/台灣大車隊、Suica/PASMO/ICOCA、日本指定遊樂園；租車（iRent/和運/格上）2027起退出，非指定旅行社/平台/飯店僅一般消費0.3%。國內交通僅限短程叫車，機場接送、長租車、代駕、企業長租、訂閱租賃、中古車租賃不適用。每月指定消費優惠上限為消費日信用額度＋50萬元，2027/3/1起降為額度＋20萬元，超出部分一般消費0.3%'},
          {plan:'趣旅行',difficulty:'需切換',validFrom:'2027-01-01',excludeMerchants:['Booking.com','Booking','Airbnb','機場接送','長租','代駕','訂閱租賃','中古車租賃','iRent','和運','格上','租車','Uber Eats','foodpanda'],excludePayments:['LINE Pay','街口支付','全支付','icash Pay','iPASS MONEY','悠遊付','台灣Pay','Pi拍錢包','全盈+PAY','橘子支付','歐付寶','玉山Wallet','PX Pay','FamiPay','OPEN錢包','HiPay','中油Pay','PayPay','Alipay支付寶','WeChat Pay微信支付'],rate:0.3,cap:null,categories:['旅遊訂房','交通'],countries:['TW'],prerequisite:{id:'cube-level3',kind:'tier',label:'須 CUBE Level 3',failText:'3.3% 須 CUBE Level 3（財管貴賓），Level 2 為 3%、Level 1 為 2%',state:'unknown'},conditions:'非指定旅行社/訂房平台/飯店/交通商家僅一般消費0.3%；趣旅行3.3%限2027指定通路（指定旅行社直營9家：雄獅/可樂/東南/五福/山富/鳳凰/Ezfly易飛網/永利/三賀，長汎/燦星/理想已退出；KKday/Klook/Agoda/Trip.com/易遊網、指定飯店集團、指定航空、Uber/高鐵等，租車2027起退出）',conditionalUpside:{kind:'designated',boost:3,label:'指定通路消費時',note:'趣旅行3.3%限指定旅行社（直營9家）/平台/飯店/航空/交通通路，非指定商家僅一般消費0.3%，未計入預估'}},
          {plan:'集精選',difficulty:'需切換',validUntil:'2026-12-31',excludePayments:['全支付'],rate:2,cap:null,categories:['超商','超市量販'],merchants:['7-ELEVEN','7-11','統一超商','全家','全聯','大全聯','萬家福','LOPIA','IKEA','宜家','中油'],countries:['TW'],conditions:'2026指定超商/量販通路，各等級皆2%（含7-ELEVEN OPEN錢包、全家FamiPay、PX Pay店內消費；全支付須改切全支付方案）'},
          {plan:'集精選',difficulty:'需切換',merchantOnly:true,validFrom:'2027-01-01',excludePayments:['LINE Pay','街口支付','全支付','icash Pay','iPASS MONEY','悠遊付','台灣Pay','Pi拍錢包','全盈+PAY','橘子支付','歐付寶','玉山Wallet','PX Pay','OPEN錢包','HiPay','中油Pay','PayPay','Alipay支付寶','WeChat Pay微信支付'],rate:2,cap:null,categories:['超商','超市量販','加油'],merchants:['全家','LOPIA','中油','U-POWER','EVOASIS','EVALUE','iCharging','車麻吉','uTagGo'],countries:['TW'],conditions:'2027上半年集精選2%：全家實體門市、LOPIA台灣、台灣中油直營站、指定充電/停車；7-ELEVEN改歸台塑家、全聯改歸全支付、IKEA/萬家福2027起退出。限實體卡或Apple/Samsung/Google/Garmin Pay綁卡（全家FamiPay店內消費適用），第三方掃碼不適用。每月指定消費優惠上限為消費日信用額度＋50萬元，2027/3/1起降為額度＋20萬元，超出部分一般消費0.3%'},
          {plan:'台塑家',difficulty:'需切換',merchantOnly:true,validFrom:'2027-01-01',excludePayments:['LINE Pay','街口支付','全支付','icash Pay','iPASS MONEY','悠遊付','台灣Pay','Pi拍錢包','全盈+PAY','橘子支付','歐付寶','玉山Wallet','PX Pay','FamiPay','OPEN錢包','HiPay','中油Pay','PayPay','Alipay支付寶','WeChat Pay微信支付'],rate:2,cap:null,categories:['超商','加油'],merchants:['7-ELEVEN','7-11','統一超商','全家','萊爾富','台塑石油','台亞','福懋','統一速邁樂','台塑生醫','長庚生技','台塑蔬菜','台塑購物網'],countries:['TW'],conditions:'2027上半年台塑家2%：7-ELEVEN/全家/萊爾富實體門市、台塑/台亞/福懋/統一速邁樂加油站、台塑生醫/長庚生技/台塑蔬菜/台塑購物網；7-ELEVEN2027起改歸本方案。限實體卡或Apple/Samsung/Google/Garmin Pay綁卡（指定加油站含台塑石油Pay），排除網路交易、儲值卡/錢包儲值與第三方支付掃碼（LINE Pay/街口/icash Pay等）。每月指定消費優惠上限為消費日信用額度＋50萬元，2027/3/1起降為額度＋20萬元，超出部分一般消費0.3%'},
          {plan:'全支付',difficulty:'需切換',validUntil:'2026-12-31',rate:2,cap:null,categories:['一般消費','超商','超市量販','餐飲'],payments:['全支付'],countries:['TW'],conditions:'以全支付付款之指定通路'},
          {plan:'全支付',difficulty:'需切換',merchantOnly:true,validFrom:'2027-01-01',excludeMerchants:['大全聯'],rate:2,cap:null,categories:['超市量販'],merchants:['全聯'],payments:['全支付','PX Pay'],countries:['TW'],conditions:'2027上半年全支付2%：全聯福利中心限以全支付或PX Pay綁CUBE卡；全聯2027起改歸本方案，集精選不再適用，且全聯排除一般消費回饋。每月指定消費優惠上限為消費日信用額度＋50萬元，2027/3/1起降為額度＋20萬元，超出部分一般消費0.3%'},
          {plan:'全支付',difficulty:'需切換',merchantOnly:true,validFrom:'2027-01-01',rate:2,cap:null,categories:['超市量販'],merchants:['大全聯'],payments:['全支付'],countries:['TW'],conditions:'2027上半年全支付2%：大全聯限以全支付綁CUBE卡（PX Pay不適用）；大全聯排除一般消費回饋。每月指定消費優惠上限為消費日信用額度＋50萬元，2027/3/1起降為額度＋20萬元，超出部分一般消費0.3%'},
          {plan:'全支付',difficulty:'需切換',validFrom:'2027-01-01',excludeMerchants:['全聯','大全聯'],rate:2,cap:null,categories:['一般消費','超商','超市量販','餐飲'],payments:['全支付'],countries:['TW'],conditions:'2027上半年全支付2%：全支付國內合作通路（全聯限全支付或PX Pay綁卡、大全聯限全支付，見商家規則）；全聯2027起改歸本方案，集精選不再適用。每月指定消費優惠上限為消費日信用額度＋50萬元，2027/3/1起降為額度＋20萬元，超出部分一般消費0.3%'},
          {plan:'固定回饋',difficulty:'無腦刷',validUntil:'2026-12-31',rate:2.5,cap:null,categories:['海外消費','日本消費'],countries:['OVERSEAS','JP'],conditions:'切入後鎖定至2026/12/31，免切換'},
          {plan:'固定回饋',difficulty:'無腦刷',validUntil:'2026-12-31',excludeMerchants:['全聯','大全聯'],rate:1.2,cap:null,categories:['一般消費'],countries:['TW'],conditions:'切入後鎖定至2026/12/31；全聯/大全聯排除一般消費，不適用'},
          {plan:'固定回饋',difficulty:'無腦刷',validFrom:'2027-01-01',rate:2.5,cap:null,categories:['海外消費','日本消費'],countries:['OVERSEAS','JP'],conditions:'2027/1/1~6/30切入後鎖定至2027/6/30，免切換；期間僅一次切進/切出機會'},
          {plan:'固定回饋',difficulty:'無腦刷',validFrom:'2027-01-01',excludeMerchants:['全聯','大全聯'],rate:1.2,cap:null,categories:['一般消費'],countries:['TW'],conditions:'2027/1/1~6/30切入後鎖定至2027/6/30；一般消費不含保費，全聯/大全聯排除一般消費不適用；期間僅一次切進/切出機會'},
          {plan:'一般消費',excludeMerchants:['全聯','大全聯'],rate:0.3,cap:null,categories:['*'],countries:['*'],conditions:'未切到對應方案時的基本回饋（全聯/大全聯排除一般消費，不適用0.3%基本回饋）'}
        ], lounge:null, transfer:null },
      { id:'esun-ubear', bank:'玉山銀行', name:'U Bear卡', rewardType:'現金回饋（折抵帳單）', benefitExpiry:'2027-02-28', verifiedAt:'2026-12-13', annualFee:3000, annualFeeNote:'首年免年費；次年起帳單e化、玉山帳戶自動扣繳或任消費一筆，任一即免年費',
        officialUrl:'https://www.esunbank.com/zh-tw/personal/credit-card/intro/bank-card/u-bear', note:'網路消費與指定行動支付加碼上限每期150元。',
        rules:[
          {plan:'OPEN錢包綁卡回饋',merchantOnly:true,rate:10,cap:60,categories:['超商'],merchants:['7-ELEVEN','7-11','統一超商'],payments:['OPEN錢包'],countries:['TW'],minAmount:300,conditions:'2026/10/1~12/31 OPEN錢包綁本行信用卡於7-ELEVEN/統一集團指定通路單筆滿300元享10% OPENPOINT，每人每月上限60點，限量額滿為止'},
          {plan:'中油Pay加油加碼',merchantOnly:true,difficulty:'需登錄',rate:6,cap:250,capIsAddon:true,categories:['加油'],merchants:['中油','台灣中油'],payments:['中油Pay'],countries:['TW'],conditions:'綁中油Pay於中油直營站加油享網路消費最高3%（加碼上限150元/期）；當月直營站加油累積滿3,000元並登錄再加碼3% e point（上限100點/月、限量20,000名），合計最高6%（加碼活動至2026/12/31）'},
          {plan:'icash Pay綁卡7-ELEVEN回饋',merchantOnly:true,difficulty:'需登錄',rate:6,cap:200,categories:['超商'],merchants:['7-ELEVEN','7-11','統一超商'],payments:['icash Pay'],countries:['TW'],conditions:'2026/7/1~12/31 icash Pay綁U Bear於7-ELEVEN消費享6% OPENPOINT，每歸戶每月上限200點；每月15日10:00登錄、限6,000名/月'},
          {plan:'指定數位訂閱',merchantOnly:true,rate:10,cap:100,capPeriod:'每期',categories:['影音訂閱'],merchants:['Netflix','Spotify','Disney+','PlayStation'],countries:['TW','OVERSEAS'],conditions:'指定訂閱平台；每期回饋上限約100元'},
          {plan:'網路消費',rate:3,baseRate:1,addonRate:2,addonCap:150,roundTotal:true,cap:150,capPeriod:'每期',capIsAddon:true,categories:['網購','外送'],countries:['TW'],conditions:'含基本1%＋加碼2%，加碼每期上限150元；需帳單e化'},
          {plan:'指定行動支付',rate:3,baseRate:1,addonRate:2,addonCap:150,roundTotal:true,cap:150,capPeriod:'每期',capIsAddon:true,categories:['一般消費','餐飲','超商','超市量販'],payments:['LINE Pay','街口支付','悠遊付','icash Pay','iPASS MONEY','Pi拍錢包','橘子支付','歐付寶','全支付','OPEN錢包','中油Pay','玉山Wallet'],countries:['TW'],conditions:'指定行動支付/網路消費，含基本1%＋加碼2%，加碼每期上限150元；便利商店、繳費等特定通路排除（icash Pay於7-ELEVEN另有OPENPOINT活動）'},
          {plan:'一般消費',rate:1,cap:null,categories:['*'],countries:['*'],prerequisite:{id:'esun-ebill-autodebit',kind:'tier',label:'須帳單 e 化＋玉山帳戶自扣',failText:'須帳單 e 化＋玉山帳戶自扣，僅一項為 0.5%',state:'unknown'},conditions:'需帳單e化＋玉山帳戶自動扣繳；僅一項為0.5%'}
        ], lounge:null, transfer:null },
      { id:'ubot-laidian', bank:'聯邦銀行', name:'賴點卡', rewardType:'LINE POINTS（1點=1元）', benefitExpiry:'2026-12-31', verifiedAt:'2026-12-13', annualFee:2000, annualFeeNote:'首年免年費；使用電子化帳單且有效期間內免年費，或年消費達NT$60,000折抵次年年費（附卡NT$1,000）',
        officialUrl:'https://activity.ubot.com.tw/2026LaiDianCard/index.htm', note:'需申辦電子帳單並綁定LINE Pay。',
        rules:[
          {plan:'OPEN錢包綁卡回饋',merchantOnly:true,rate:10,cap:100,categories:['超商'],merchants:['7-ELEVEN','7-11','統一超商'],payments:['OPEN錢包'],countries:['TW'],minAmount:100,conditions:'2026/10/1~12/31 OPEN錢包綁本行信用卡於7-ELEVEN/統一集團指定通路單筆滿100元享10% OPENPOINT，每人每月上限100點，限量額滿為止'},
          {plan:'HiPay萊爾富現折',merchantOnly:true,rate:5,cap:null,capUnlimited:true,categories:['超商'],merchants:['萊爾富'],payments:['HiPay'],countries:['TW'],conditions:'2026年HiPay綁聯邦信用卡於萊爾富消費5%現折不限金額無上限（菸品、櫃台酒、E購卡、代收代售排除；不另給卡片原始回饋）'},
          {plan:'iPASS MONEY萊爾富現折',merchantOnly:true,rate:10,cap:null,capUnlimited:true,categories:['超商'],merchants:['萊爾富'],payments:['iPASS MONEY'],countries:['TW'],conditions:'2026/5/1~12/31 iPASS MONEY綁聯邦信用卡於萊爾富付款碼結帳不限金額10%現折無上限（菸品、代收代售、服務費、EC取貨付款排除）'},
          {plan:'iPASS MONEY綁卡回饋',rate:10,cap:50,categories:['行動支付'],payments:['iPASS MONEY'],countries:['TW'],minAmount:200,conditions:'2026/7/1~12/31 iPASS MONEY綁聯邦信用卡單筆滿200元享10%一卡通綠點，每人每月上限50點、每月總上限25萬點，經常月初額滿，消費前請查APP公告'},
          {plan:'偶數日指定通路',difficulty:'需達標',rate:7,cap:150,capIsAddon:true,categories:['餐飲','超商','超市量販','百貨','藥妝'],payments:['LINE Pay'],countries:['TW'],evenDayOnly:true,minAmount:100,conditions:'每月偶數日、LINE Pay指定通路單筆滿100元加碼5%（上限150點/月，總量有限常提前額滿）＋基本與LINE Pay加碼'},
          {plan:'LINE Pay加碼',rate:2,cap:200,capIsAddon:true,categories:['一般消費','餐飲','網購','超商','超市量販','百貨'],payments:['LINE Pay'],countries:['TW'],minAmount:100,conditions:'LINE Pay單筆滿100元加碼1%，上限200點/月'},
          {plan:'國外消費',rate:3,cap:null,categories:['海外消費','日本消費'],countries:['OVERSEAS','JP'],conditions:'外幣請款之國外一般消費'},
          {plan:'一般消費',rate:1,cap:null,capUnlimited:true,categories:['*'],countries:['*'],conditions:'國內一般消費無上限'}
        ], lounge:null, transfer:null },
      { id:'sinopac-daway', bank:'永豐銀行', name:'DAWAY卡', rewardType:'LINE POINTS（1點=1元）', benefitExpiry:'2026-12-31', verifiedAt:'2026-12-15', annualFee:3000, annualFeeNote:'首年免年費；申請電子或行動對帳單且取消實體帳單期間免年費，或年消費滿NT$150,000/12次免次年年費',
        officialUrl:'https://bank.sinopac.com/sinopacBT/personal/credit-card/introduction/bankcard/DAWAY.html', note:'需綁定LINE Pay並升等DAWAY GO（永豐/京城帳戶自扣＋電子或行動帳單＋網銀會員完成投資屬性問卷）。滿萬現折券每月限量750張先用先贏，LINE Pay已公告2026/12月券全數使用完畢，領券前請確認券仍可用。',
        rules:[
          {plan:'LINE Pay國內',difficulty:'需達標',rate:2,baseRate:0.5,addonRate:1.5,addonCap:300,baseUnlimited:true,cap:300,capIsAddon:true,categories:['*'],payments:['LINE Pay'],countries:['TW'],prerequisite:{id:'daway-go',kind:'tier',label:'須升等 DAWAY GO 並綁 LINE Pay',failText:'須升等 DAWAY GO 並於消費前綁定 LINE Pay，未升等僅基本 0.5%',state:'unknown'},conditions:'國內一般消費：基本0.5%無上限＋DAWAY GO綁LINE Pay加碼1.5%（每帳單週期上限300點）；需升等DAWAY GO並於消費前綁定LINE Pay，一般消費定義排除項目依永豐公告。另有LINE Pay領券單筆滿NT$10,000現折NT$300（固定現折，非百分比）',coupon:{name:'LINE Pay滿萬折300券',fixedReward:300,cap:300,thresholdAmount:10000,status:'exhausted',statusNote:'12月份優惠券已全數使用完畢（LINE Pay公告，2026-12-15查）',statusCheckedAt:'2026-12-15',statusFrom:'2026-12-01',statusUntil:'2026-12-31',excludeCategories:['外送'],excludeMerchants:['foodpanda','Uber Eats','Uber','Agoda','乘車碼'],validUntil:'2026-12-31',validity:'領取當月使用（活動至2026/12/31）',claim:'LINE Pay App領取DAWAY卡優惠券，每帳號每月限領1次、每月限量750張先用先贏',note:'合作店家單筆實付滿NT$10,000現折NT$300（固定現折，非每筆加3%）；須符合資格且券仍可用，LINE Pay已公告2026/12月券全數使用完畢；排除境外/foodpanda/Uber Eats/Uber/Agoda/乘車碼'}},
          {plan:'國外消費',rate:2.5,cap:null,capUnlimited:true,categories:['海外消費','日本消費'],countries:['OVERSEAS','JP'],prerequisite:{id:'daway-linepay-binding',kind:'tier',label:'須綁定 LINE Pay',failText:'須綁定 LINE Pay，未綁定不適用國外 2.5%',state:'unknown'},conditions:'國外一般消費無上限（需綁LINE Pay）'},
          {plan:'一般消費',rate:0.5,cap:null,categories:['*'],countries:['*'],conditions:'國內一般消費基本回饋'}
        ], lounge:null, transfer:null },
      { id:'sinopac-dual', bank:'永豐銀行', name:'幣倍卡', rewardType:'現金回饋（外幣消費回饋外幣）', benefitExpiry:'2026-12-31', verifiedAt:'2026-12-13', annualFee:3000, annualFeeNote:'首年免年費；申請電子/行動帳單並取消實體帳單期間免年費，或前12個月消費滿NT$36,000或12次免次年年費',
        officialUrl:'https://bank.sinopac.com/sinopacBT/personal/credit-card/introduction/bankcard/dual-currency-card.html', note:'雙幣卡（美元/日圓/歐元）；精選加碼需電子帳單＋台外幣帳戶自扣，資產達標上限較高。',
        rules:[
          {plan:'精選通路加碼',rate:6,baseRate:2,addonRate:4,addonCap:800,roundTotal:true,cap:800,capIsAddon:true,categories:['海外消費','日本消費','旅遊訂房','網購','交通'],merchants:['Suica','PASMO','ICOCA','Amazon','淘寶','Agoda','Klook','KKday','大國藥妝'],countries:['OVERSEAS','JP'],prerequisite:{id:'sinopac-ebill-autodebit',kind:'tier',label:'須電子帳單＋台外幣帳戶自扣',failText:'精選加碼須電子帳單＋台外幣帳戶自扣，未設定不適用精選加碼',state:'unknown'},conditions:'國外實體/旅遊/指定網購加碼4%（上限800元/帳單週期，資產未達標上限300元）＋國外基本2%'},
          {plan:'國外消費',rate:2,cap:null,capUnlimited:true,categories:['海外消費','日本消費'],countries:['OVERSEAS','JP'],conditions:'國外一般消費無上限'},
          {plan:'一般消費',rate:1,cap:null,categories:['*'],countries:['TW'],conditions:'國內一般消費'}
        ], lounge:null, transfer:null },
      { id:'hsbc-liveplus', bank:'滙豐銀行', name:'Live+現金回饋卡', rewardType:'現金積點（1點=1元）', benefitExpiry:'2026-12-31', verifiedAt:'2026-12-13', annualFee:0, annualFeeNote:'首年免年費；使用電子或行動帳單終身免年費（或前一年消費滿NT$80,000或12次免次年年費）',
        officialUrl:'https://www.hsbc.com.tw/credit-cards/', note:'餐飲/購物/娛樂加碼3%每期上限888點；自扣加碼1%上限200點。本工具以含自扣估算。',
        rules:[
          {plan:'icash Pay綁卡7-ELEVEN回饋',merchantOnly:true,rate:10,cap:100,categories:['超商'],merchants:['7-ELEVEN','7-11','統一超商'],payments:['icash Pay'],countries:['TW'],minAmount:150,conditions:'2026/7/1~12/31 icash Pay綁本行信用卡於7-ELEVEN實體門市單筆滿150元享10% OPENPOINT，每戶每月上限100點，銀行總額度限量額滿為止'},
          {plan:'精選國家餐飲',rate:5.88,cap:888,categories:['餐飲','日本消費'],countries:['JP','SG','MY','VN'],prerequisite:{id:'hsbc-autodebit',kind:'tier',label:'須滙豐帳戶自扣',failText:'須滙豐帳戶自動扣繳，未自扣不適用此加碼率',state:'unknown'},conditions:'日本等7國指定餐飲通路；需滙豐帳戶自動扣繳'},
          {plan:'餐飲/購物/娛樂',rate:4.88,cap:888,categories:['餐飲','百貨'],merchants:['王品','享鴨','星巴克','新光三越'],countries:['TW','OVERSEAS'],prerequisite:{id:'hsbc-autodebit',kind:'tier',label:'須滙豐帳戶自扣',failText:'須滙豐帳戶自動扣繳，未自扣不適用此加碼率',state:'unknown'},conditions:'指定餐飲、購物、娛樂通路；需自動扣繳；歐盟/英國實體排除'},
          {plan:'一般消費',rate:1.88,baseRate:0.88,addonRate:1,addonCap:200,baseUnlimited:true,roundTotal:true,cap:200,capIsAddon:true,categories:['*'],countries:['*'],prerequisite:{id:'hsbc-autodebit',kind:'tier',label:'須滙豐帳戶自扣',failText:'含自扣加碼 1%，未自扣僅基本 0.88%',state:'unknown'},conditions:'基本0.88%無上限＋自扣加碼1%（上限200點/期）'}
        ], lounge:null, transfer:null },
      { id:'dbs-funlife', bank:'星展銀行', name:'饗樂生活卡', rewardType:'餐飲折扣＋活利積分', benefitExpiry:'2026-12-31', verifiedAt:'2026-12-13', annualFee:2400, annualFeeNote:'首年免年費；當年度正卡交易12次、累計消費NT$30,000或全年度電子帳單，任一免次年年費',
        officialUrl:'https://www.dbs.com.tw/', note:'王品指定品牌平日套餐最優9折；威秀購票6折起。折扣以等值回饋率估算。',
        rules:[
          {plan:'威秀影城',merchantOnly:true,rate:40,cap:null,categories:['餐飲'],merchants:['威秀','MUVIE'],countries:['TW'],conditions:'週一至週四一般廳6折起（每日限張數）；週五至週日約83折'},
          {plan:'王品平日套餐',merchantOnly:true,rate:10,cap:null,categories:['餐飲'],merchants:['王品','享鴨','陶板屋','西堤','夏慕尼','聚','原燒'],countries:['TW'],conditions:'指定王品品牌平日單人套餐最優9折（百貨/商場分店不適用）'},
          {plan:'一般消費',rate:0.5,cap:null,categories:['*'],countries:['*'],conditions:'每滿30元累積1點活利積分，價值依兌換方式而定（約略估算）'}
        ], lounge:null, transfer:null },
      { id:'feib-happy-infinite', bank:'遠東商銀', name:'快樂無限卡', rewardType:'刷卡金／HAPPY GO點數', benefitExpiry:'2026-12-31', verifiedAt:'2026-12-13', annualFee:10000, annualFeeNote:'首年免年費；年消費滿NT$300,000免次年年費',
        officialUrl:'https://www.feib.com.tw/', note:'頂級卡，年費與星等門檻較高；王品瘋Pay加碼限量。',
        rules:[
          {plan:'王品瘋Pay',rate:13,cap:null,categories:['餐飲'],merchants:['王品','享鴨','陶板屋','西堤','夏慕尼','聚','原燒','石二鍋'],payments:['王品瘋Pay'],countries:['TW'],conditions:'瘋Pay綁定本卡於王品指定餐廳，含會員3%瘋點數，限量額滿為止（至2026/12/31）'},
          {plan:'外幣消費',rate:4,cap:1500,capIsAddon:true,categories:['海外消費','日本消費'],countries:['OVERSEAS','JP'],conditions:'6星等以上貴賓外幣消費，須消費前登錄，加碼上限1,500元/月'},
          {plan:'一般消費',rate:1.5,cap:null,categories:['*'],countries:['TW'],conditions:'國內一般消費約1.5%（依活動公告）'}
        ],
        lounge:{system:'Priority Pass／U.First（依卡等與星等）',timesPerYear:4,countries:['*'],airports:[],conditions:'需符合星等與消費門檻，次數依銀行公告',howTo:'出發前至遠銀官網/App確認資格並預約或申請電子卡'},
        transfer:{timesPerYear:4,airports:['桃園國際機場 (TPE)','台北松山機場 (TSA)','台中國際機場 (RMQ)','高雄國際機場 (KHH)'],cities:['台北市','新北市','桃園市','台中市','高雄市'],routes:{'桃園國際機場 (TPE)':['台北市','新北市','桃園市'],'台北松山機場 (TSA)':['台北市','新北市','桃園市'],'台中國際機場 (RMQ)':['台中市'],'高雄國際機場 (KHH)':['高雄市']},threshold:'年消費滿額（依銀行公告）',conditions:'限定區域免費單程接或送，超出區域加價',howTo:'至遠銀官網/App預約機場接送'} },
      { id:'first-ileo', bank:'第一銀行', name:'iLEO信用卡', rewardType:'現金回饋', benefitExpiry:'2026-12-31', verifiedAt:'2026-12-13', annualFee:1200, annualFeeNote:'首年免年費；次年起申請電子帳單成功或任消費1筆，即免次年年費',
        officialUrl:'https://card.firstbank.com.tw/', note:'指定網購加碼需每月登錄、限量。',
        rules:[
          {plan:'台灣Pay掃碼回饋',rate:3,cap:100,capIsAddon:true,categories:['行動支付'],payments:['台灣Pay'],countries:['TW'],minAmount:1000,conditions:'基本0.5%＋指定支付單筆滿1,000元加碼1%（上限200元/期）＋台灣Pay每筆1.5%刷卡金（每戶每月上限100元）；需一銀帳戶扣繳＋電子帳單，至2026/12/31'},
          {plan:'指定網購',merchantOnly:true,rate:3,cap:1000,categories:['網購'],merchants:['momo','蝦皮'],countries:['TW'],minAmount:1000,conditions:'單筆滿1,000元，需分別登錄且限量，上限1,000元/月'},
          {plan:'指定支付',rate:1.5,baseRate:0.5,addonRate:1,addonCap:200,roundTotal:true,cap:200,capIsAddon:true,categories:['一般消費','餐飲','超商','超市量販'],payments:['台灣Pay','LINE Pay','街口支付','Apple Pay','Google Pay','Samsung Pay'],countries:['TW'],minAmount:1000,conditions:'單筆滿1,000元加碼1%，上限200元/期；需一銀帳戶扣繳＋電子帳單'},
          {plan:'一般消費',rate:0.5,cap:null,capUnlimited:true,categories:['*'],countries:['*'],conditions:'基本回饋無上限'}
        ], lounge:null, transfer:null },
      { id:'mega-esec', bank:'兆豐銀行', name:'e秒刷鈦金卡', rewardType:'現金回饋', benefitExpiry:'2026-12-31', verifiedAt:'2026-12-13', annualFee:2400, annualFeeNote:'首三年免年費；第四年起申請電子帳單期間免年費，或前年度刷卡2次/累積消費滿NT$3,000免年費',
        officialUrl:'https://www.megabank.com.tw/personal/credit-card', note:'網購回饋為主。',
        rules:[
          {plan:'OPEN錢包綁卡回饋',merchantOnly:true,rate:10,cap:50,categories:['超商'],merchants:['7-ELEVEN','7-11','統一超商'],payments:['OPEN錢包'],countries:['TW'],minAmount:200,conditions:'2026/10/1~12/31 OPEN錢包綁本行信用卡於7-ELEVEN/統一集團指定通路單筆滿200元享10% OPENPOINT，每人每月上限50點，限量額滿為止'},
          {plan:'網購',rate:3,baseRate:0.5,addonRate:2.5,addonCap:200,baseUnlimited:true,roundTotal:true,cap:200,capIsAddon:true,categories:['網購','旅遊訂房','影音訂閱'],countries:['TW','OVERSEAS'],conditions:'國內外網購2.5%（上限200元/月）＋電子帳單與兆豐帳戶自扣加碼0.5%無上限'},
          {plan:'一般消費',rate:0.5,cap:null,categories:['*'],countries:['*'],conditions:'基本回饋約略估算，依銀行公告'}
        ], lounge:null, transfer:null },
      { id:'ctbc-linepay', bank:'中國信託', name:'LINE Pay卡', rewardType:'LINE POINTS（1點=1元）', benefitExpiry:'2026-12-31', baseValidUntil:'2026-12-31', baseExpiryNote:'LINE Pay卡回饋計劃（含國內外一般消費1%）適用期間至2026/12/31，2027新權益待確認', verifiedAt:'2026-12-15', annualFee:1800, annualFeeNote:'御璽/晶緻/商務御璽卡年費，首年免年費；年消費NT$60,000或12次或綁定任務（電子/行動帳單、自扣、綁定LINE Pay）任一免年費（無限/極緻卡NT$5,000）',
        officialUrl:'https://www.ctbcbank.com/', note:'指定商店加碼需官網登錄、限量。',
        rules:[
          {plan:'OPEN錢包綁卡回饋',merchantOnly:true,rate:10,cap:80,categories:['超商'],merchants:['7-ELEVEN','7-11','統一超商'],payments:['OPEN錢包'],countries:['TW'],minAmount:300,conditions:'2026/10/1~12/31 OPEN錢包綁本行信用卡於7-ELEVEN/統一集團指定通路單筆滿300元享10% OPENPOINT，每人每月上限80點，限量額滿為止'},
          {plan:'指定商店加碼',rate:5,cap:300,capIsAddon:true,categories:['餐飲','網購','超市量販','旅遊訂房'],merchants:['蝦皮','淘寶','家樂福','Uber Eats','星巴克','Trip.com'],payments:['LINE Pay'],countries:['TW'],conditions:'指定通路登錄加碼，實際%數與上限依活動公告（約略估算）'},
          {plan:'國外實體',rate:2.8,cap:null,capUnlimited:true,categories:['海外消費','日本消費'],countries:['OVERSEAS','JP'],conditions:'國外實體商店無上限'},
          {plan:'一般消費',rate:1,cap:null,capUnlimited:true,categories:['*'],countries:['*'],conditions:'國內外一般消費1%無上限（綁LINE Pay）；回饋計劃適用期間至2026/12/31'}
        ], lounge:null, transfer:null },
      { id:'fubon-j', bank:'台北富邦銀行', name:'J卡', rewardType:'LINE POINTS／現金回饋', benefitExpiry:'2026-12-31', verifiedAt:'2026-12-13', annualFee:1800, annualFeeNote:'首年免年費；次年正附卡合併年消費NT$60,000或12次免年費；2026/12/31前電子帳單、綁定LINE官方帳號或自扣任一亦免',
        officialUrl:'https://www.fubon.com/banking/', note:'日韓泰加碼需登錄、單筆滿1,000元。',
        rules:[
          {plan:'OPEN錢包綁卡回饋',merchantOnly:true,rate:10,cap:50,categories:['超商'],merchants:['7-ELEVEN','7-11','統一超商'],payments:['OPEN錢包'],countries:['TW'],minAmount:200,conditions:'2026/10/1~12/31 OPEN錢包綁本行信用卡於7-ELEVEN/統一集團指定通路單筆滿200元享10% OPENPOINT，每人每月上限50點，限量額滿為止'},
          {plan:'日本交通卡儲值',merchantOnly:true,rate:10,cap:200,capPeriod:'每季',capIsAddon:true,categories:['交通','日本消費'],merchants:['Suica','PASMO','ICOCA'],payments:['Apple Pay'],countries:['JP'],minAmount:2000,conditions:'Apple Pay儲值單筆滿2,000元，需登錄，每季加碼上限200元'},
          {plan:'日韓泰實體',rate:6,baseRate:3,addonRate:3,addonCap:1000,roundTotal:true,cap:1000,capPeriod:'每季',capIsAddon:true,categories:['海外消費','日本消費','餐飲','藥妝','百貨'],countries:['JP','KR','TH'],minAmount:1000,conditions:'基本3%＋加碼3%（單筆滿1,000元、需登錄，加碼每季上限1,000元）'},
          {plan:'一般消費',rate:0.5,cap:null,categories:['*'],countries:['TW'],conditions:'國內一般消費基本回饋'}
        ], lounge:null, transfer:null },
      { id:'cathay-eva', bank:'國泰世華銀行', name:'長榮航空聯名卡（極致無限卡）', rewardType:'長榮哩程（等值估算）', benefitExpiry:'2026-12-31', verifiedAt:'2026-12-13', annualFee:20000, annualFeeNote:'極致無限卡正卡年費，無免年費條件（首年免年費僅適用御璽卡）',
        officialUrl:'https://www.cathay-cube.com.tw/cathaybk/personal/product/credit-card/cards/eva', note:'哩程價值因兌換方式而異，本工具以1哩約NT$0.34換算排序。',
        rules:[
          {plan:'OPEN錢包綁卡回饋',merchantOnly:true,rate:10,cap:80,categories:['超商'],merchants:['7-ELEVEN','7-11','統一超商'],payments:['OPEN錢包'],countries:['TW'],minAmount:300,conditions:'2026/10/1~12/31 OPEN錢包綁本行信用卡於7-ELEVEN/統一集團指定通路單筆滿300元享10% OPENPOINT，每人每月上限80點，限量額滿為止'},
          {plan:'海外/長榮官網',rate:3.4,cap:null,categories:['海外消費','日本消費','旅遊訂房'],merchants:['長榮航空','EVA'],countries:['OVERSEAS','JP'],conditions:'最優10元=1哩（長榮官網購票、機上免稅、海外指定消費）'},
          {plan:'一般消費',rate:1.7,cap:null,categories:['*'],countries:['*'],conditions:'國內約20元=1哩'}
        ],
        lounge:{system:'U.First全球貴賓室＋長榮航空貴賓室',timesPerYear:null,timesLabel:'無限次（極致無限卡）',countries:['*'],airports:[],conditions:'需搭乘長榮航空等條件，依銀行公告',howTo:'出示U.First電子卡、登機證與護照入場'},
        transfer:{timesPerYear:6,airports:['桃園國際機場 (TPE)','台北松山機場 (TSA)','台中國際機場 (RMQ)','高雄國際機場 (KHH)'],cities:['台北市','新北市','桃園市','台中市','高雄市'],routes:{'桃園國際機場 (TPE)':['台北市','新北市','桃園市'],'台北松山機場 (TSA)':['台北市','新北市','桃園市'],'台中國際機場 (RMQ)':['台中市'],'高雄國際機場 (KHH)':['高雄市']},threshold:'依卡等與消費條件（見官網）',conditions:'限定區域免費單程接或送',howTo:'至國泰世華官網/App預約'} },
      { id:'ctbc-chinaairlines', bank:'中國信託', name:'中華航空聯名卡（鼎尊無限卡）', rewardType:'華航哩程（等值估算）', benefitExpiry:'2026-12-31', verifiedAt:'2026-12-13', annualFee:22000, annualFeeNote:'鼎尊無限卡年費，不可減免',
        officialUrl:'https://www.ctbcbank.com/', note:'哩程價值因兌換方式而異，本工具以1哩約NT$0.34換算排序。',
        rules:[
          {plan:'海外消費',rate:3.8,cap:null,categories:['海外消費','日本消費'],countries:['OVERSEAS','JP'],conditions:'海外最優約9元=1哩；生日月海外最優6元=1哩'},
          {plan:'一般消費',rate:1.9,cap:null,categories:['*'],countries:['*'],conditions:'國內約18元=1哩'}
        ],
        lounge:{system:'華航貴賓室＋環亞貴賓室',timesPerYear:null,timesLabel:'華航貴賓室不限次（鼎尊無限卡，依會籍）',countries:['*'],airports:[],conditions:'需符合華夏金卡會籍與消費門檻三擇一（近1月2萬/近3月10萬/近12月60萬）',howTo:'出示卡片/會籍與登機證入場'},
        transfer:{timesPerYear:6,airports:['桃園國際機場 (TPE)','台北松山機場 (TSA)','台中國際機場 (RMQ)','高雄國際機場 (KHH)'],cities:['台北市','新北市','桃園市','台中市','高雄市'],routes:{'桃園國際機場 (TPE)':['台北市','新北市','桃園市'],'台北松山機場 (TSA)':['台北市','新北市','桃園市'],'台中國際機場 (RMQ)':['台中市'],'高雄國際機場 (KHH)':['高雄市']},threshold:'近1個月消費2萬／近3個月10萬／近12個月60萬（三擇一）',conditions:'限定區域免費單程接或送',howTo:'至中信官網/App預約機場接送'} },
      { id:'esun-world', bank:'玉山銀行', name:'世界卡', rewardType:'現金回饋／玉山e point', benefitExpiry:'2026-12-31', verifiedAt:'2026-12-13', annualFee:10000, annualFeeNote:'首年免年費；次年起正卡年費NT$10,000，正附卡合併年消費滿NT$500,000免次年年費',
        officialUrl:'https://www.esunbank.com/zh-tw/personal/credit-card/intro', note:'邀請制頂級卡，權益依財管會員等級。',
        rules:[
          {plan:'全支付綁卡店外回饋',rate:3,cap:30,capPeriod:'每週',categories:['行動支付'],payments:['全支付'],countries:['TW'],conditions:'2026/6/29~2027/1/3 玉山信用卡綁全支付於全聯/大全聯以外通路消費最高3%全點，每會員每週上限30點、每週總限量80,000點'},
          {plan:'OPEN錢包綁卡回饋',merchantOnly:true,rate:10,cap:60,categories:['超商'],merchants:['7-ELEVEN','7-11','統一超商'],payments:['OPEN錢包'],countries:['TW'],minAmount:300,conditions:'2026/10/1~12/31 OPEN錢包綁本行信用卡於7-ELEVEN/統一集團指定通路單筆滿300元享10% OPENPOINT，每人每月上限60點，限量額滿為止'},
          {plan:'國外實體加碼',rate:3,cap:null,categories:['海外消費','日本消費'],countries:['OVERSEAS','JP'],conditions:'登錄後國外實體最高約3%（依會員等級）'},
          {plan:'國外消費',rate:1,cap:null,capUnlimited:true,categories:['海外消費','日本消費'],countries:['OVERSEAS','JP'],conditions:'國外一般消費1%現金回饋無上限'},
          {plan:'一般消費',rate:0.2,cap:null,capUnlimited:true,categories:['*'],countries:['TW'],conditions:'國內0.2% e point無上限'}
        ],
        lounge:{system:'U.First全球貴賓室',timesPerYear:8,countries:['*'],airports:[],conditions:'60天內機票/團費滿3萬，或180天消費20萬；次數依會員等級（約8~10次）',howTo:'申請U.First電子卡，出示QR Code、護照與登機證'},
        transfer:{timesPerYear:2,airports:['桃園國際機場 (TPE)','台北松山機場 (TSA)','台中國際機場 (RMQ)','高雄國際機場 (KHH)'],cities:['台北市','新北市','桃園市','台中市','高雄市'],routes:{'桃園國際機場 (TPE)':['台北市','新北市','桃園市'],'台北松山機場 (TSA)':['台北市','新北市','桃園市'],'台中國際機場 (RMQ)':['台中市'],'高雄國際機場 (KHH)':['高雄市']},threshold:'60天內機票/團費滿3萬，或180天消費20萬（理財會員再加2趟）',conditions:'限定區域免費單程接或送',howTo:'至玉山官網/App預約'} },
      { id:'hsbc-traveler', bank:'滙豐銀行', name:'旅人無限卡', rewardType:'旅遊積分（可換哩程，等值估算）', benefitExpiry:'2027-03-31', verifiedAt:'2026-12-17', annualFee:8000, annualFeeNote:'旅人無限卡正卡年費；尊尚貴賓理財客戶可減免',
        officialUrl:'https://www.hsbc.com.tw/credit-cards/', note:'積分可1:1換多家航空哩程或換刷卡金，本工具以等值約3%/1.7%估算。',
        rules:[
          {plan:'國外消費',rate:3,cap:null,capUnlimited:true,categories:['海外消費','日本消費','旅遊訂房'],countries:['OVERSEAS','JP'],conditions:'國外10元=1旅遊積分，無上限'},
          {plan:'一般消費',rate:1.7,cap:null,capUnlimited:true,categories:['*'],countries:['*'],conditions:'國內18元=1旅遊積分，無上限'}
        ],
        lounge:{system:'Priority Pass（新貴通LoungeKey）＋東方宇逸（桃機二航）',timesPerYear:8,countries:['*'],airports:[],conditions:'刷全額國際機票或團費80%以上',howTo:'依滙豐規定預約/申請LoungeKey，出示登機證入場'},
        transfer:{timesPerYear:4,airports:['桃園國際機場 (TPE)','台北松山機場 (TSA)','台中國際機場 (RMQ)','高雄國際機場 (KHH)'],cities:['台北市','新北市','桃園市','台中市','台南市','高雄市'],routes:{'桃園國際機場 (TPE)':['台北市','新北市','桃園市'],'台北松山機場 (TSA)':['台北市','新北市','桃園市'],'台中國際機場 (RMQ)':['台中市'],'高雄國際機場 (KHH)':['台南市','高雄市']},validUntil:'2027-06-30',threshold:'刷全額國際機票或團費80%以上',conditions:'限定區域免費單程接或送（高雄機場涵蓋台南市、高雄市，不含台北市）；須符合刷卡門檻並事先預約，超出限定區域加價',howTo:'至滙豐官網/App預約機場接送（須事先預約）'} },
      { id:'dbs-travelworld', bank:'星展銀行', name:'飛行世界之極卡（飛行世界卡系列）', rewardType:'飛行積金（可換哩程，等值估算）', benefitExpiry:'2026-12-31', verifiedAt:'2026-12-13', annualFee:24000, annualFeeNote:'飛行世界之極卡年費，首年即收；前一年正附卡合計消費達NT$10,000,000次年免年費',
        officialUrl:'https://www.dbs.com.tw/', note:'年費較高；哩程價值因兌換方式而異，本工具以1哩約NT$0.34換算。',
        rules:[
          {plan:'國外消費',rate:2.3,cap:null,capUnlimited:true,categories:['海外消費','日本消費'],countries:['OVERSEAS','JP'],conditions:'國外約15元=1哩，無上限'},
          {plan:'一般消費',rate:1.7,cap:null,capUnlimited:true,categories:['*'],countries:['*'],conditions:'國內約20元=1哩，無上限'}
        ],
        lounge:{system:'U.First全球貴賓室',timesPerYear:null,timesLabel:'無限次（可攜伴，依公告）',countries:['*'],airports:[],conditions:'需符合消費門檻，依銀行公告',howTo:'申請U.First電子卡，出示QR Code、護照與登機證'},
        transfer:{timesPerYear:4,airports:['桃園國際機場 (TPE)','台北松山機場 (TSA)','台中國際機場 (RMQ)','高雄國際機場 (KHH)'],cities:['台北市','新北市','桃園市','台中市','高雄市'],routes:{'桃園國際機場 (TPE)':['台北市','新北市','桃園市'],'台北松山機場 (TSA)':['台北市','新北市','桃園市'],'台中國際機場 (RMQ)':['台中市'],'高雄國際機場 (KHH)':['高雄市']},threshold:'依銀行公告之消費門檻',conditions:'限定區域免費單程接或送',howTo:'至星展官網/App預約'} },
      { id:'taishin-skm', bank:'台新銀行', name:'新光三越聯名卡', rewardType:'台新Point（1點=1元）', benefitExpiry:'2026-12-31', verifiedAt:'2026-12-14', annualFee:3000, annualFeeNote:'御璽/鈦金卡正卡年費；2026年持卡任刷一筆或綁定台新LINE個人化服務，該年度免年費（無限/世界卡NT$4,500）',
        officialUrl:'https://www.taishinbank.com.tw/TSB/personal/credit/intro/overview/cg014/card0001/', note:'回饋不高，價值在新光三越店內停車與週年慶加碼。',
        rules:[
          {plan:'週五至週日新光三越店內',merchantOnly:true,rate:1,baseRate:0.3,addonRate:0.7,addonCap:1000,roundTotal:true,cap:1000,capIsAddon:true,categories:['百貨'],merchants:['新光三越'],countries:['TW'],weekendOnly:true,conditions:'僅週五~週日於全臺新光三越店內（不含SKM Park Outlets、新光影城及非新光三越發票櫃位）；以御璽/鈦金卡計，加碼0.7%每月上限1,000點；無限/世界卡最高1.2%'},
          {plan:'一般消費',rate:0.3,cap:null,capUnlimited:true,categories:['*'],countries:['*'],conditions:'平日店內與店外皆0.3%無上限'}
        ], lounge:null, transfer:null },
      { id:'esun-pi', bank:'玉山銀行', name:'Pi拍錢包信用卡', rewardType:'P幣（1點=1元）', benefitExpiry:'2027-02-28', verifiedAt:'2026-12-14', annualFee:3000, annualFeeNote:'首年免年費；次年起帳單e化、玉山帳戶自動扣繳或任消費一筆即免年費',
        officialUrl:'https://www.esunbank.com/zh-tw/personal/credit-card/intro/co-branded-card/pi-card', note:'月刷滿3萬一般消費最高3%，P幣效期僅180天須留意。',
        rules:[
          {plan:'全支付綁卡店外回饋',rate:3,cap:30,capPeriod:'每週',categories:['行動支付'],payments:['全支付'],countries:['TW'],conditions:'2026/6/29~2027/1/3 玉山信用卡綁全支付於全聯/大全聯以外通路消費最高3%全點，每會員每週上限30點、每週總限量80,000點'},
          {plan:'OPEN錢包綁卡回饋',merchantOnly:true,rate:10,cap:60,categories:['超商'],merchants:['7-ELEVEN','7-11','統一超商'],payments:['OPEN錢包'],countries:['TW'],minAmount:300,conditions:'2026/10/1~12/31 OPEN錢包綁本行信用卡於7-ELEVEN/統一集團指定通路單筆滿300元享10% OPENPOINT，每人每月上限60點，限量額滿為止'},
          {plan:'Pi拍錢包通路加碼',rate:5,cap:300,categories:['行動支付'],payments:['Pi拍錢包'],countries:['TW'],minAmount:499,conditions:'須綁定Pi拍錢包App、登錄活動並申辦玉山台幣帳戶自動扣繳，單筆滿499元；每月每歸戶上限300 P幣'},
          {plan:'一般消費滿額加碼',rate:3,baseRate:1,addonRate:2,addonCap:3000,roundTotal:true,cap:3000,capIsAddon:true,categories:['一般消費','海外消費','日本消費'],countries:['*'],conditions:'須登錄（活動期間登錄1次）；每月國內外一般消費累積滿30,000元加碼2%至最高3%，加碼每月上限3,000 P幣；滿10,000~29,999元僅最高1.8%'},
          {plan:'一般消費',rate:1,cap:null,categories:['*'],countries:['*'],prerequisite:{id:'pi-binding-ebill',kind:'tier',label:'須綁定 Pi 拍錢包 App＋帳單 e 化',failText:'須綁定 Pi 拍錢包 App 並申請帳單 e 化，未申辦 e 化僅 0.3%',state:'unknown'},conditions:'須綁定Pi拍錢包App並申請帳單e化，未申辦帳單e化僅0.3%；P幣效期180天'}
        ], lounge:null, transfer:null },
      { id:'esun-starlux', bank:'玉山銀行', name:'星宇航空聯名卡', rewardType:'星宇航空COSMILE哩程（等值估算）', benefitExpiry:'2026-12-31', verifiedAt:'2026-12-14', annualFee:6000, annualFeeNote:'世界卡正卡年費，無免年費條件，須繳全額年費',
        officialUrl:'https://event.esunbank.com.tw/credit/starlux_card/index.html', note:'以世界卡計國外10元1哩；哩程以1哩約NT$0.34換算排序。',
        rules:[
          {plan:'全支付綁卡店外回饋',rate:3,cap:30,capPeriod:'每週',categories:['行動支付'],payments:['全支付'],countries:['TW'],conditions:'2026/6/29~2027/1/3 玉山信用卡綁全支付於全聯/大全聯以外通路消費最高3%全點，每會員每週上限30點、每週總限量80,000點'},
          {plan:'OPEN錢包綁卡回饋',merchantOnly:true,rate:10,cap:60,categories:['超商'],merchants:['7-ELEVEN','7-11','統一超商'],payments:['OPEN錢包'],countries:['TW'],minAmount:300,conditions:'2026/10/1~12/31 OPEN錢包綁本行信用卡於7-ELEVEN/統一集團指定通路單筆滿300元享10% OPENPOINT，每人每月上限60點，限量額滿為止'},
          {plan:'國外消費（世界卡）',rate:3.4,cap:null,categories:['海外消費','日本消費'],countries:['OVERSEAS','JP'],conditions:'世界卡國外10元=1哩（商務鈦金卡15元、鈦金卡20元）；須繳全額年費（世界卡年費NT$6,000）'},
          {plan:'星宇航空指定通路2倍哩程',merchantOnly:true,excludePayments:['LINE Pay','街口支付','全支付','icash Pay','iPASS MONEY','悠遊付','台灣Pay','Pi拍錢包','全盈+PAY','橘子支付','歐付寶','PX Pay','FamiPay','OPEN錢包','HiPay','中油Pay','PayPay','Alipay支付寶','WeChat Pay微信支付'],rate:3.4,cap:null,categories:['旅遊訂房'],merchants:['星宇航空'],countries:['*'],conditions:'星宇官網/App購票等指定通路哩程2倍（含基本哩程），世界卡國內購票約10元=1哩；第三方支付不適用'},
          {plan:'國內一般消費（世界卡）',rate:1.7,cap:null,categories:['*'],countries:['TW'],conditions:'世界卡國內20元=1哩（商務鈦金卡25元、鈦金卡28元）；須繳全額年費'}
        ], lounge:null, transfer:null },
      { id:'cathay-shopee', bank:'國泰世華銀行', name:'蝦皮購物聯名卡', rewardType:'蝦幣（1蝦幣=1元）', benefitExpiry:'2026-12-31', baseValidUntil:'2026-12-31', baseExpiryNote:'全站最高4%、站外0.5%蝦幣活動期間至2026/12/31，2027新權益待確認', verifiedAt:'2026-12-15', annualFee:1800, annualFeeNote:'首年免年費；次年起年消費滿NT$30,000或6筆，或申辦電子帳單並任刷一筆即免年費',
        officialUrl:'https://www.cathaybk.com.tw/cathaybk/Personal/Credit-Card/Cards/choose-card-s1/', note:'蝦皮結帳須選聯名卡直接付款；以LINE Pay/街口等第三方支付付款不列入蝦幣回饋計算（無回饋，連一般0.5%也沒有），跨境交易不適用站內回饋。帳單累積未滿NT$3,000：商城最高3%、非商城2%；達標後商城4%、非商城3%（預估以未達標計，達標加碼另列）。12月滿額活動為限量登錄，不計入平日預估。',
        zeroReward:{payments:['LINE Pay','街口支付','全支付','icash Pay','iPASS MONEY','悠遊付','台灣Pay','Pi拍錢包','全盈+PAY','橘子支付','歐付寶'],merchants:['蝦皮','蝦皮商城'],note:'蝦皮站內以LINE Pay/街口等第三方支付付款，非選擇聯名卡直接付款，不列入蝦幣回饋計算（無回饋，連一般消費0.5%也不適用）；結帳請改選蝦皮購物聯名卡直接付款'},
        otherOffers:[{name:'12月滿額登錄活動（非平日回饋）',text:'單筆滿NT$6,500贈650蝦幣（分期滿NT$15,000贈2,700蝦幣）',validity:'消費2026/12/1~12/31；登錄2026/12/18 16:00~23:59',claim:'國泰官網登錄專區或國泰優惠App登錄，限量1,500名',note:'限量登錄活動，不併入平日回饋預估與排名；LINE Pay/街口等第三方支付不適用'}],
        rules:[
          {plan:'OPEN錢包綁卡回饋',merchantOnly:true,rate:10,cap:80,categories:['超商'],merchants:['7-ELEVEN','7-11','統一超商'],payments:['OPEN錢包'],countries:['TW'],minAmount:300,conditions:'2026/10/1~12/31 OPEN錢包綁本行信用卡於7-ELEVEN/統一集團指定通路單筆滿300元享10% OPENPOINT，每人每月上限80點，限量額滿為止'},
          {plan:'指定交通外送旅遊通路',rate:7,baseRate:0.5,addonRate:6.5,addonCap:3000,roundTotal:true,cap:3000,capPeriod:'每波',capIsAddon:true,categories:['外送','交通','旅遊訂房'],merchants:['Uber Eats','foodpanda','高鐵','台鐵','KKday','Klook'],countries:['TW'],conditions:'須登錄，每波限量10,000名，加碼6.5%每波每戶上限3,000蝦幣（含原權益0.5%合計7%），分波登錄'},
          {plan:'蝦皮商城消費',merchantOnly:true,merchantMatch:'keywordContains',difficulty:'需達標',rate:3,cap:null,capYearly:20000,capYearlyUnit:'蝦幣',capYearlyNote:'國泰全站加碼',categories:['網購'],merchants:['蝦皮商城'],excludePayments:['LINE Pay','街口支付'],countries:['TW'],conditions:'蝦皮商城消費、選聯名卡直接付款：帳單累積未滿NT$3,000時最高3%（國泰1%含基本0.5%＋蝦皮商城2%）；累積滿NT$3,000達標後最高4%。國泰加碼每帳單年度上限20,000蝦幣；LINE Pay/街口/跨境交易不適用',conditionalUpside:{boost:1,thresholdAmount:3000,label:'當月帳單累積蝦皮消費滿NT$3,000後',note:'達標後商城合計最高4%（未達標以3%預估）'}},
          {plan:'蝦皮全站消費（非商城）',merchantOnly:true,difficulty:'需達標',rate:2,cap:null,capYearly:20000,capYearlyUnit:'蝦幣',capYearlyNote:'國泰全站加碼',categories:['網購'],merchants:['蝦皮'],excludePayments:['LINE Pay','街口支付'],countries:['TW'],conditions:'蝦皮非商城消費、選聯名卡直接付款：帳單累積未滿NT$3,000時2%（國泰1%含基本0.5%＋蝦皮1%）；累積滿NT$3,000達標後3%（商城則未達標3%、達標4%）。國泰加碼每帳單年度上限20,000蝦幣；LINE Pay/街口/跨境交易不適用',conditionalUpside:{boost:1,thresholdAmount:3000,label:'當月帳單累積蝦皮消費滿NT$3,000後',note:'達標後非商城合計3%（未達標以2%預估；商城未達標3%、達標4%）'}},
          {plan:'一般消費',fxFeeWaived:true,rate:0.5,cap:null,categories:['*'],countries:['*'],conditions:'站外及海外一般消費0.5%蝦幣，海外免手續費，活動期間至2026/12/31；蝦皮站內以LINE Pay/街口等第三方支付付款不列入蝦幣回饋計算（無回饋）'}
        ], lounge:null, transfer:null },
      { id:'cathay-asia-miles', bank:'國泰世華銀行', name:'亞洲萬里通聯名卡', rewardType:'亞洲萬里通里數（等值估算）', benefitExpiry:'2026-12-31', verifiedAt:'2026-12-14', annualFee:588, annualFeeNote:'白金卡正卡年費（首年免年費僅適用里享卡；世界卡NT$8,000、鈦金商務卡NT$1,800）',
        officialUrl:'https://www.cathaybk.com.tw/cathaybk/Personal/Credit-Card/Cards/choose-card-s1/', note:'以白金卡計：哩程加速器特店15元=1里、一般30元=1里；1里約NT$0.34換算。',
        rules:[
          {plan:'OPEN錢包綁卡回饋',merchantOnly:true,rate:10,cap:80,categories:['超商'],merchants:['7-ELEVEN','7-11','統一超商'],payments:['OPEN錢包'],countries:['TW'],minAmount:300,conditions:'2026/10/1~12/31 OPEN錢包綁本行信用卡於7-ELEVEN/統一集團指定通路單筆滿300元享10% OPENPOINT，每人每月上限80點，限量額滿為止'},
          {plan:'哩程加速器指定特店（白金卡）',rate:2.27,cap:1133,categories:['網購','旅遊訂房','海外消費','餐飲','藥妝'],merchants:['蝦皮','Klook','星巴克','屈臣氏'],countries:['*'],conditions:'白金卡15元=1里，每月帳單消費上限NT$50,000（約換算回饋上限NT$1,133），超額回一般速度；世界卡/鈦商卡10元=1里'},
          {plan:'一般消費（白金卡）',rate:1.13,cap:null,categories:['*'],countries:['*'],conditions:'白金卡/里享卡30元=1里，鈦商卡25元=1里，世界卡22元=1里'}
        ], lounge:null, transfer:null },
      { id:'ctbc-lol', bank:'中國信託', name:'英雄聯盟卡', rewardType:'現金回饋', benefitExpiry:'2026-12-31', verifiedAt:'2026-12-14', annualFee:1800, annualFeeNote:'首年免年費；年消費NT$60,000或12次或綁定任務（電子/行動帳單、自扣、綁定LINE官方帳號）任一免年費（附卡NT$900）',
        officialUrl:'https://www.ctbcbank.com/', note:'2025/10起停發新卡，既有持卡人僅剩國內1%／國外實體2.5%。',
        rules:[
          {plan:'OPEN錢包綁卡回饋',merchantOnly:true,rate:10,cap:80,categories:['超商'],merchants:['7-ELEVEN','7-11','統一超商'],payments:['OPEN錢包'],countries:['TW'],minAmount:300,conditions:'2026/10/1~12/31 OPEN錢包綁本行信用卡於7-ELEVEN/統一集團指定通路單筆滿300元享10% OPENPOINT，每人每月上限80點，限量額滿為止'},
          {plan:'國外實體消費',rate:2.5,cap:null,categories:['海外消費','日本消費'],countries:['OVERSEAS','JP'],conditions:'僅限國外實體商店面對面交易，跨境網購僅享國內1%；指定數位通路加碼已取消'},
          {plan:'國內一般消費',rate:1,cap:null,capUnlimited:true,categories:['*'],countries:['TW'],conditions:'無上限；2025年10月31日起停止新申辦，僅既有持卡人可續用'}
        ], lounge:null, transfer:null },
      { id:'ctbc-foodpanda', bank:'中國信託', name:'foodpanda聯名卡', rewardType:'胖達幣（1胖達幣=1元）', benefitExpiry:'2027-06-30', baseValidUntil:'2027-06-30', baseExpiryNote:'國內外一般消費1%延續至2027/6/30（2027上半年平台活動含基本1%無上限）；2027/6/30後新權益待確認', verifiedAt:'2026-12-18', annualFee:1800, annualFeeNote:'首年免年費；年消費NT$60,000或12次或綁定任務（電子/行動帳單、自扣等）任一免年費（附卡NT$900）',
        officialUrl:'https://www.ctbcbank.com/content/dam/cdn/long/creditcard/foodpanda/rewards.html', note:'foodpanda平台加碼：2026/12/17~12/31關閉加碼僅基本1%（12/1~12/16消費且12/23前入帳仍享加碼）；2027/1/1~6/30新活動單筆滿288元最高5%、未滿288元2%（皆含基本1%無上限，加碼每戶每月合計上限200元、全行每月總上限250萬元）；須綁定有效 pandapay 才能入帳至錢包（基本1%亦然）；未綁定前點數先留存於中信 foodpanda 聯名卡帳戶一年，一年內未完成綁定即失效且不補發，錢包失效將無法累積胖達幣回饋。',
        rules:[
          {plan:'OPEN錢包綁卡回饋',merchantOnly:true,rate:10,cap:80,categories:['超商'],merchants:['7-ELEVEN','7-11','統一超商'],payments:['OPEN錢包'],countries:['TW'],minAmount:300,conditions:'2026/10/1~12/31 OPEN錢包綁本行信用卡於7-ELEVEN/統一集團指定通路單筆滿300元享10% OPENPOINT，每人每月上限80點，限量額滿為止'},
          {plan:'foodpanda平台消費（單筆滿NT$288）',merchantOnly:true,difficulty:'需達標',validUntil:'2026-12-16',rate:5,baseRate:1,addonRate:4,addonCap:200,baseUnlimited:true,roundTotal:true,cap:200,capIsAddon:true,categories:['外送'],merchants:['foodpanda'],countries:['TW'],minAmount:288,prerequisite:{id:'pandapay-binding',kind:'zero',label:'須綁定有效 pandapay 才能入帳至錢包',chipText:'須綁定有效 pandapay 才能入帳至錢包',failText:'須綁定有效 pandapay 才能入帳至錢包；未綁定前回饋胖達幣先留存於中信 foodpanda 聯名卡帳戶，有效期限一年，一年內未完成綁定即失效且不補發；pandapay 錢包失效將無法累積胖達幣回饋',state:'unknown'},conditions:'台灣foodpanda平台單筆滿NT$288享5%（基本1%無上限＋加碼4%），四捨五入至整數；加碼每戶每月合計上限200胖達幣，全行每月總上限250萬元達上限即停；前提：綁定有效 pandapay 才能入帳至錢包、加碼額度未用完且活動未額滿；2026/12/17~12/31平台加碼關閉，12/1~12/16消費須於12/23前入帳才享加碼'},
          {plan:'foodpanda平台消費（單筆未滿NT$288）',merchantOnly:true,difficulty:'需達標',validUntil:'2026-12-16',rate:2,baseRate:1,addonRate:1,addonCap:200,baseUnlimited:true,roundTotal:true,cap:200,capIsAddon:true,categories:['外送'],merchants:['foodpanda'],countries:['TW'],prerequisite:{id:'pandapay-binding',kind:'zero',label:'須綁定有效 pandapay 才能入帳至錢包',chipText:'須綁定有效 pandapay 才能入帳至錢包',failText:'須綁定有效 pandapay 才能入帳至錢包；未綁定前回饋胖達幣先留存於中信 foodpanda 聯名卡帳戶，有效期限一年，一年內未完成綁定即失效且不補發；pandapay 錢包失效將無法累積胖達幣回饋',state:'unknown'},conditions:'台灣foodpanda平台單筆未滿NT$288享2%（基本1%無上限＋加碼1%），四捨五入至整數；加碼每戶每月合計上限200胖達幣，全行每月總上限250萬元達上限即停；前提：綁定有效 pandapay 才能入帳至錢包、加碼額度未用完且活動未額滿；2026/12/17~12/31平台加碼關閉，12/1~12/16消費須於12/23前入帳才享加碼'},
          {plan:'foodpanda平台消費（加碼關閉期間）',merchantOnly:true,validFrom:'2026-12-17',validUntil:'2026-12-31',rate:1,cap:null,capUnlimited:true,categories:['外送'],merchants:['foodpanda'],countries:['TW'],prerequisite:{id:'pandapay-binding',kind:'zero',label:'須綁定有效 pandapay 才能入帳至錢包',chipText:'須綁定有效 pandapay 才能入帳至錢包',failText:'須綁定有效 pandapay 才能入帳至錢包；未綁定前回饋胖達幣先留存於中信 foodpanda 聯名卡帳戶，有效期限一年，一年內未完成綁定即失效且不補發；pandapay 錢包失效將無法累積胖達幣回饋',state:'unknown'},conditions:'2026/12/17~12/31中信公告關閉foodpanda平台加碼，平台消費僅基本1%胖達幣無上限；12/1~12/16消費且12/23前入帳者仍享加碼4%或1%'},
          {plan:'foodpanda平台消費（單筆滿NT$288）',merchantOnly:true,difficulty:'需達標',validFrom:'2027-01-01',validUntil:'2027-06-30',rate:5,baseRate:1,addonRate:4,addonCap:200,baseUnlimited:true,roundTotal:true,cap:200,capIsAddon:true,categories:['外送'],merchants:['foodpanda'],countries:['TW'],minAmount:288,prerequisite:{id:'pandapay-binding',kind:'zero',label:'須綁定有效 pandapay 才能入帳至錢包',chipText:'須綁定有效 pandapay 才能入帳至錢包',failText:'須綁定有效 pandapay 才能入帳至錢包；未綁定前回饋胖達幣先留存於中信 foodpanda 聯名卡帳戶，有效期限一年，一年內未完成綁定即失效且不補發；pandapay 錢包失效將無法累積胖達幣回饋',state:'unknown'},conditions:'2027/1/1~6/30台灣foodpanda平台單筆滿NT$288享5%（含國內外一般消費基本1%無上限＋加碼4%），四捨五入至整數；加碼每戶每月合計上限200胖達幣，全行每月總上限250萬元達上限即停加碼；前提：綁定有效 pandapay 才能入帳至錢包、加碼額度未用完且活動未額滿'},
          {plan:'foodpanda平台消費（單筆未滿NT$288）',merchantOnly:true,difficulty:'需達標',validFrom:'2027-01-01',validUntil:'2027-06-30',rate:2,baseRate:1,addonRate:1,addonCap:200,baseUnlimited:true,roundTotal:true,cap:200,capIsAddon:true,categories:['外送'],merchants:['foodpanda'],countries:['TW'],prerequisite:{id:'pandapay-binding',kind:'zero',label:'須綁定有效 pandapay 才能入帳至錢包',chipText:'須綁定有效 pandapay 才能入帳至錢包',failText:'須綁定有效 pandapay 才能入帳至錢包；未綁定前回饋胖達幣先留存於中信 foodpanda 聯名卡帳戶，有效期限一年，一年內未完成綁定即失效且不補發；pandapay 錢包失效將無法累積胖達幣回饋',state:'unknown'},conditions:'2027/1/1~6/30台灣foodpanda平台單筆未滿NT$288享2%（含國內外一般消費基本1%無上限＋加碼1%），四捨五入至整數；加碼每戶每月合計上限200胖達幣，全行每月總上限250萬元達上限即停加碼；前提：綁定有效 pandapay 才能入帳至錢包、加碼額度未用完且活動未額滿'},
          {plan:'國外實體商店消費',validUntil:'2026-12-31',rate:2,cap:null,excludePayments:['LINE Pay','街口支付','全支付','icash Pay','iPASS MONEY','悠遊付','台灣Pay','Pi拍錢包','全盈+PAY','橘子支付','歐付寶','PX Pay','FamiPay','OPEN錢包','HiPay','中油Pay','PayPay','Alipay支付寶','WeChat Pay微信支付'],categories:['海外消費','日本消費'],countries:['OVERSEAS','JP'],prerequisite:{id:'pandapay-binding',kind:'zero',label:'須綁定有效 pandapay 才能入帳至錢包',chipText:'須綁定有效 pandapay 才能入帳至錢包',failText:'須綁定有效 pandapay 才能入帳至錢包；未綁定前回饋胖達幣先留存於中信 foodpanda 聯名卡帳戶，有效期限一年，一年內未完成綁定即失效且不補發；pandapay 錢包失效將無法累積胖達幣回饋',state:'unknown'},conditions:'須為實體卡或行動支付面對面交易，網路與第三方支付不算；含一般1%；限2026/12/31前消費且2027/1/15前入帳'},
          {plan:'一般消費',rate:1,cap:null,capUnlimited:true,categories:['*'],countries:['*'],prerequisite:{id:'pandapay-binding',kind:'zero',label:'須綁定有效 pandapay 才能入帳至錢包',chipText:'須綁定有效 pandapay 才能入帳至錢包',failText:'須綁定有效 pandapay 才能入帳至錢包；未綁定前回饋胖達幣先留存於中信 foodpanda 聯名卡帳戶，有效期限一年，一年內未完成綁定即失效且不補發；pandapay 錢包失效將無法累積胖達幣回饋',state:'unknown'},conditions:'國內外一般消費1%胖達幣無上限；2027/1/1~6/30平台活動含基本1%延續，2027/6/30後新權益待確認'}
        ], lounge:null, transfer:null },
      { id:'ctbc-agoda', bank:'中國信託', name:'Agoda聯名卡', rewardType:'A金（1 A金=1元）', benefitExpiry:'2026-12-31', baseValidUntil:'2026-12-31', baseExpiryNote:'A金回饋計畫（含一般消費1%）期間2026/1/1~12/31，交易請款入帳須於2026/12/31前，2027新權益待確認', verifiedAt:'2026-12-15', annualFee:1800, annualFeeNote:'首年免年費；次年起年消費達NT$60,000（正附卡合併）免次年年費',
        officialUrl:'https://www.ctbcbank.com/content/dam/minisite/long/creditcard/AgodaCard/index.html', note:'Agoda官網3%、國外2.5%、國內1% A金皆無上限；A金僅能折抵Agoda訂房。',
        rules:[
          {plan:'OPEN錢包綁卡回饋',merchantOnly:true,rate:10,cap:80,categories:['超商'],merchants:['7-ELEVEN','7-11','統一超商'],payments:['OPEN錢包'],countries:['TW'],minAmount:300,conditions:'2026/10/1~12/31 OPEN錢包綁本行信用卡於7-ELEVEN/統一集團指定通路單筆滿300元享10% OPENPOINT，每人每月上限80點，限量額滿為止'},
          {plan:'Agoda官網訂房',merchantOnly:true,rate:3,cap:null,categories:['旅遊訂房'],merchants:['Agoda'],countries:['*'],conditions:'生日當月Agoda官網最高6%（加碼3%上限150 A金）；A金效期2年，僅能折抵Agoda訂房、不可換現金，須完成Agoda會員升等綁定'},
          {plan:'國外消費',rate:2.5,cap:null,capUnlimited:true,categories:['海外消費','日本消費'],countries:['OVERSEAS','JP'],conditions:'含一般1%加國外加碼1.5%，不含Agoda官網消費，無上限'},
          {plan:'一般消費',rate:1,cap:null,capUnlimited:true,categories:['*'],countries:['TW'],conditions:'1% A金無上限；A金活動期間至2026/12/31，入帳須於2026/12/31前'}
        ], lounge:null, transfer:null },
      { id:'fubon-momo', bank:'台北富邦銀行', name:'momo卡', rewardType:'mo幣（1元=1元）／店外現金回饋', benefitExpiry:'2026-12-31', verifiedAt:'2026-12-14', annualFee:1800, annualFeeNote:'首年免年費；次年起正附卡合併消費達NT$60,000或12次免年費，2026/12/31前momo通路任刷一筆/電子帳單/綁定LINE官方帳號/富邦帳戶自動扣繳任一亦免年費',
        officialUrl:'https://www.fubon.com/banking/Personal/credit_card/all_card/momo/momo.htm', note:'momo通路3% mo幣，店外與海外一般消費1%現金回饋無上限。',
        rules:[
          {plan:'OPEN錢包綁卡回饋',merchantOnly:true,rate:10,cap:50,categories:['超商'],merchants:['7-ELEVEN','7-11','統一超商'],payments:['OPEN錢包'],countries:['TW'],minAmount:200,conditions:'2026/10/1~12/31 OPEN錢包綁本行信用卡於7-ELEVEN/統一集團指定通路單筆滿200元享10% OPENPOINT，每人每月上限50點，限量額滿為止'},
          {plan:'momo通路消費',merchantOnly:true,excludePayments:['LINE Pay','街口支付','全支付','icash Pay','iPASS MONEY','悠遊付','台灣Pay','Pi拍錢包','全盈+PAY','橘子支付','歐付寶','PX Pay','FamiPay','OPEN錢包','HiPay','中油Pay','PayPay','Alipay支付寶','WeChat Pay微信支付'],rate:3,cap:2000,capPeriod:'每期',categories:['網購'],merchants:['momo'],countries:['TW'],conditions:'免登錄；2026年10月至2027年1月結帳帳單每期上限2,000 mo幣，其餘期間每期上限1,000 mo幣；第三方支付及分期交易不適用3%'},
          {plan:'店外及海外一般消費',rate:1,cap:null,capUnlimited:true,categories:['*'],countries:['*'],conditions:'現金回饋無上限，限折抵次6期帳單中momo卡新增一般消費及保費，逾期未折抵歸零'}
        ], lounge:null, transfer:null },
      { id:'fubon-costco', bank:'台北富邦銀行', name:'Costco聯名卡', rewardType:'好多金（1元=1元）', benefitExpiry:'2027-12-31', verifiedAt:'2026-12-14', annualFee:1800, annualFeeNote:'鈦金卡正卡年費，首年免年費；具Costco有效會員資格、申請電子帳單、綁定LINE官方帳號或自動轉帳付款任一可減免次年年費（鈦金商務卡NT$3,000、世界卡NT$5,000）',
        officialUrl:'https://www.fubon.com/banking/Personal/credit_card/all_card/Costco/costco.htm', note:'2023年由國泰世華轉至富邦發行，Costco線上3%、店內2%好多金無上限。',
        rules:[
          {plan:'OPEN錢包綁卡回饋',merchantOnly:true,rate:10,cap:50,categories:['超商'],merchants:['7-ELEVEN','7-11','統一超商'],payments:['OPEN錢包'],countries:['TW'],minAmount:200,conditions:'2026/10/1~12/31 OPEN錢包綁本行信用卡於7-ELEVEN/統一集團指定通路單筆滿200元享10% OPENPOINT，每人每月上限50點，限量額滿為止'},
          {plan:'Costco線上購物',merchantOnly:true,rate:3,cap:null,categories:['網購','超市量販'],merchants:['Costco','好市多'],countries:['TW'],conditions:'須為台灣Costco會員申辦；好多金可折抵Costco會費或店內消費'},
          {plan:'Costco自助加油站',merchantOnly:true,rate:3,baseRate:2,addonRate:1,addonCap:200,baseUnlimited:true,roundTotal:true,cap:200,capPeriod:'每期',capIsAddon:true,categories:['加油'],merchants:['Costco','好市多'],countries:['TW'],conditions:'原權益2%無上限，加碼1%每期帳單上限200元好多金；僅限設有自助加油站的Costco門市'},
          {plan:'Costco實體賣場',merchantOnly:true,rate:2,cap:null,categories:['超市量販'],merchants:['Costco','好市多'],countries:['TW'],conditions:'含會員年費；未使用好多金於每年3月31日歸零'},
          {plan:'店外一般消費',rate:1,cap:null,capUnlimited:true,categories:['*'],countries:['*'],conditions:'好多金回饋無上限；分期付款交易不提供好多金回饋'}
        ], lounge:null, transfer:null },
      { id:'sinopac-sport', bank:'永豐銀行', name:'SPORT卡', rewardType:'豐點（1點=1元）', benefitExpiry:'2026-12-31', verifiedAt:'2026-12-14', annualFee:3000, annualFeeNote:'首年免年費；申請電子/行動帳單並取消實體帳單期間免年費，或前12個月消費滿NT$36,000或12次免次年年費（依卡等）',
        officialUrl:'https://bank.sinopac.com/sinopacBT/webevents/2008_SportCard2/index.html', note:'運動達標並綁指定行動支付最高5%，但加碼上限低且條件鏈長。',
        rules:[
          {plan:'指定行動支付／運動藥妝娛樂通路',rate:5,cap:350,capIsAddon:true,categories:['行動支付','藥妝','一般消費'],payments:['Apple Pay','Google Pay','Samsung Pay','Garmin Pay'],countries:['TW'],prerequisite:{id:'sport-goal-autodebit',kind:'tier',label:'須運動達標＋自扣＋電子帳單',failText:'須電子帳單、當月運動達標並以永豐/京城帳戶自扣，未達標不適用此加碼率',state:'unknown'},conditions:'須設電子帳單、當月運動達標（大咖APP消耗10,000大卡或Apple Watch圓滿畫圈10次），並以永豐/京城帳戶自動扣繳；5%僅約適用月刷5,000元內，加碼上限合計350豐點'},
          {plan:'運動達標一般消費',rate:2,baseRate:1,addonRate:1,addonCap:50,baseUnlimited:true,roundTotal:true,cap:50,capIsAddon:true,categories:['一般消費'],countries:['*'],prerequisite:{id:'sport-goal-autodebit',kind:'tier',label:'須運動達標＋自扣＋電子帳單',failText:'須電子帳單、當月運動達標並以永豐/京城帳戶自扣，未達標不適用此加碼率',state:'unknown'},conditions:'基本1%無上限，運動獎勵加碼1%月上限50豐點；須電子帳單、運動達標及自動扣繳'},
          {plan:'一般消費',rate:1,cap:null,categories:['*'],countries:['*'],prerequisite:{id:'sinopac-ebill',kind:'tier',label:'須電子/行動帳單',failText:'含電子帳單加碼 0.7%，未設電子/行動帳單僅 0.3%',state:'unknown'},conditions:'基本0.3%加電子帳單加碼0.7%，未設電子/行動帳單僅0.3%'}
        ], lounge:null, transfer:null },
      { id:'ubot-jiho', bank:'聯邦銀行', name:'吉鶴卡', rewardType:'現金回饋', benefitExpiry:'2026-12-31', verifiedAt:'2026-12-14', annualFee:1000, annualFeeNote:'首年免年費；次年起電子化帳單有效期間，或年消費NT$10,000或10次以上，任一免年費（附卡NT$1,000）',
        officialUrl:'https://CARD.UBOT.COM.TW/CardDetail/cardDetail202', note:'日幣消費2.5%無上限，日本行動支付與國內日系名店另有登錄加碼。',
        rules:[
          {plan:'OPEN錢包綁卡回饋',merchantOnly:true,rate:10,cap:100,categories:['超商'],merchants:['7-ELEVEN','7-11','統一超商'],payments:['OPEN錢包'],countries:['TW'],minAmount:100,conditions:'2026/10/1~12/31 OPEN錢包綁本行信用卡於7-ELEVEN/統一集團指定通路單筆滿100元享10% OPENPOINT，每人每月上限100點，限量額滿為止'},
          {plan:'HiPay萊爾富現折',merchantOnly:true,rate:5,cap:null,capUnlimited:true,categories:['超商'],merchants:['萊爾富'],payments:['HiPay'],countries:['TW'],conditions:'2026年HiPay綁聯邦信用卡於萊爾富消費5%現折不限金額無上限（菸品、櫃台酒、E購卡、代收代售排除；不另給卡片原始回饋）'},
          {plan:'iPASS MONEY萊爾富現折',merchantOnly:true,rate:10,cap:null,capUnlimited:true,categories:['超商'],merchants:['萊爾富'],payments:['iPASS MONEY'],countries:['TW'],conditions:'2026/5/1~12/31 iPASS MONEY綁聯邦信用卡於萊爾富付款碼結帳不限金額10%現折無上限（菸品、代收代售、服務費、EC取貨付款排除）'},
          {plan:'iPASS MONEY綁卡回饋',rate:10,cap:50,categories:['行動支付'],payments:['iPASS MONEY'],countries:['TW'],minAmount:200,conditions:'2026/7/1~12/31 iPASS MONEY綁聯邦信用卡單筆滿200元享10%一卡通綠點，每人每月上限50點、每月總上限25萬點，經常月初額滿，消費前請查APP公告'},
          {plan:'國內指定日系名店',merchantOnly:true,rate:5,baseRate:1,addonRate:4,addonCap:500,baseUnlimited:true,roundTotal:true,cap:500,capIsAddon:true,categories:['百貨','餐飲'],merchants:['日系名店','日系'],countries:['TW'],conditions:'指定日系名店加碼4%月上限500元，加國內一般消費1%無上限；部分百貨店中店不適用'},
          {plan:'日本實體行動支付',rate:4,baseRate:2.5,addonRate:1.5,addonCap:600,baseUnlimited:true,roundTotal:true,cap:600,capIsAddon:true,categories:['日本消費','行動支付'],payments:['Apple Pay','Google Pay'],countries:['JP'],minAmount:100,conditions:'日幣基本2.5%無上限，加登錄加碼1.5%月上限600元；單筆須滿等值NT$100，不含網購及交通類'},
          {plan:'日幣消費',rate:2.5,cap:null,capUnlimited:true,categories:['日本消費'],countries:['JP'],conditions:'以日幣請款的一般消費2.5%現金回饋無上限'},
          {plan:'國內及非日幣國外一般消費',rate:1,cap:null,capUnlimited:true,categories:['*'],countries:['*'],conditions:'國內1%、國外非日幣1%，皆無上限'}
        ], lounge:null, transfer:null },
      { id:'ubot-line-bank', bank:'聯邦銀行', name:'LINE Bank聯名卡', rewardType:'現金回饋', benefitExpiry:'2027-07-31', verifiedAt:'2026-12-14', annualFee:1000, annualFeeNote:'首年免年費；次年起電子化帳單有效期間，或年消費NT$60,000以上，任一免年費（附卡NT$1,000）',
        officialUrl:'https://activity.ubot.com.tw/LINEBankCard/index.htm', note:'指定網購、影音、遊戲與購票通路合計4%，國外2.5%無上限。',
        rules:[
          {plan:'OPEN錢包綁卡回饋',merchantOnly:true,rate:10,cap:100,categories:['超商'],merchants:['7-ELEVEN','7-11','統一超商'],payments:['OPEN錢包'],countries:['TW'],minAmount:100,conditions:'2026/10/1~12/31 OPEN錢包綁本行信用卡於7-ELEVEN/統一集團指定通路單筆滿100元享10% OPENPOINT，每人每月上限100點，限量額滿為止'},
          {plan:'HiPay萊爾富現折',merchantOnly:true,rate:5,cap:null,capUnlimited:true,categories:['超商'],merchants:['萊爾富'],payments:['HiPay'],countries:['TW'],conditions:'2026年HiPay綁聯邦信用卡於萊爾富消費5%現折不限金額無上限（菸品、櫃台酒、E購卡、代收代售排除；不另給卡片原始回饋）'},
          {plan:'iPASS MONEY萊爾富現折',merchantOnly:true,rate:10,cap:null,capUnlimited:true,categories:['超商'],merchants:['萊爾富'],payments:['iPASS MONEY'],countries:['TW'],conditions:'2026/5/1~12/31 iPASS MONEY綁聯邦信用卡於萊爾富付款碼結帳不限金額10%現折無上限（菸品、代收代售、服務費、EC取貨付款排除）'},
          {plan:'iPASS MONEY綁卡回饋',rate:10,cap:50,categories:['行動支付'],payments:['iPASS MONEY'],countries:['TW'],minAmount:200,conditions:'2026/7/1~12/31 iPASS MONEY綁聯邦信用卡單筆滿200元享10%一卡通綠點，每人每月上限50點、每月總上限25萬點，經常月初額滿，消費前請查APP公告'},
          {plan:'指定網購／影音／遊戲／購票通路',rate:4,baseRate:1,addonRate:3,addonCap:300,baseUnlimited:true,roundTotal:true,cap:300,capIsAddon:true,categories:['網購','影音訂閱'],merchants:['momo','PChome','蝦皮','酷澎','淘寶','Netflix','Disney+','Spotify','Steam','PlayStation','Nintendo'],countries:['*'],conditions:'國內基本1%無上限，加碼3%歸戶每月上限300元；須為LINE Bank存款客戶申辦'},
          {plan:'國外消費',rate:2.5,cap:null,capUnlimited:true,categories:['海外消費','日本消費'],countries:['OVERSEAS','JP'],conditions:'以外幣請款認定國外消費，現金回饋無上限；部分歐洲地區實體商店交易不列入回饋'},
          {plan:'國內及保險消費',rate:1,cap:null,capUnlimited:true,categories:['*'],countries:['TW'],conditions:'現金回饋無上限'}
        ], lounge:null, transfer:null },
      { id:'mega-bt21', bank:'兆豐銀行', name:'宇宙明星BT21信用卡', rewardType:'現金回饋', benefitExpiry:'2026-12-31', verifiedAt:'2026-12-14', annualFee:3000, annualFeeNote:'首年免年費；次年起僅申請電子帳單、前年度刷卡2次或累積消費滿NT$3,000，任一免年費',
        officialUrl:'https://www.megabank.com.tw/personal/credit-card/card/directions', note:'電子帳單加自動扣繳後，指定行動支付國內3%、國外4%。',
        rules:[
          {plan:'台灣Pay掃碼加碼',difficulty:'需登錄',rate:4.5,cap:100,capIsAddon:true,categories:['行動支付'],payments:['台灣Pay'],countries:['TW'],conditions:'指定支付國內3%＋台灣Pay掃碼登錄再加碼1.5%（上限100元/月）合計4.5%；需電子帳單＋自動扣繳，至2026/12/31'},
          {plan:'OPEN錢包綁卡回饋',merchantOnly:true,rate:10,cap:50,categories:['超商'],merchants:['7-ELEVEN','7-11','統一超商'],payments:['OPEN錢包'],countries:['TW'],minAmount:200,conditions:'2026/10/1~12/31 OPEN錢包綁本行信用卡於7-ELEVEN/統一集團指定通路單筆滿200元享10% OPENPOINT，每人每月上限50點，限量額滿為止'},
          {plan:'icash Pay綁卡7-ELEVEN回饋',merchantOnly:true,rate:10,cap:100,categories:['超商'],merchants:['7-ELEVEN','7-11','統一超商'],payments:['icash Pay'],countries:['TW'],minAmount:150,conditions:'2026/7/1~12/31 icash Pay綁本行信用卡於7-ELEVEN實體門市單筆滿150元享10% OPENPOINT，每戶每月上限100點，銀行總額度限量額滿為止'},
          {plan:'國外指定行動支付',rate:4,baseRate:2,addonRate:2,addonCap:200,baseUnlimited:true,roundTotal:true,cap:200,capPeriod:'每期',capIsAddon:true,categories:['海外消費','日本消費','行動支付'],payments:['Apple Pay','Google Pay','台灣Pay','LINE Pay','街口支付','Samsung Pay'],countries:['OVERSEAS','JP'],prerequisite:{id:'mega-ebill-autodebit',kind:'tier',label:'須電子帳單＋兆豐帳戶自扣',failText:'須申辦電子帳單並自動扣繳，未設定不適用指定支付加碼率',state:'unknown'},conditions:'須申辦電子帳單並自動扣繳；國外基本2%無上限，指定行動支付加碼2%每期上限200元；不含歐洲經濟區及英國消費'},
          {plan:'國內指定行動支付',rate:3,baseRate:1,addonRate:2,addonCap:200,baseUnlimited:true,roundTotal:true,cap:200,capPeriod:'每期',capIsAddon:true,categories:['行動支付','一般消費'],payments:['Apple Pay','Google Pay','台灣Pay','LINE Pay','街口支付','Samsung Pay'],countries:['TW'],prerequisite:{id:'mega-ebill-autodebit',kind:'tier',label:'須電子帳單＋兆豐帳戶自扣',failText:'須申辦電子帳單並自動扣繳，未設定不適用指定支付加碼率',state:'unknown'},conditions:'須申辦電子帳單並自動扣繳；國內基本1%無上限，指定行動支付加碼2%每期上限200元'},
          {plan:'國外一般消費',rate:2,cap:null,capUnlimited:true,categories:['海外消費','日本消費'],countries:['OVERSEAS','JP'],prerequisite:{id:'mega-ebill',kind:'tier',label:'須電子帳單',failText:'含電子帳單加碼 0.7%，未申辦僅 1.3%',state:'unknown'},conditions:'基本0.3%加電子帳單0.7%及國外加碼1%，無上限；不含歐洲經濟區及英國消費'},
          {plan:'國內一般消費',rate:1,cap:null,capUnlimited:true,categories:['*'],countries:['TW'],prerequisite:{id:'mega-ebill',kind:'tier',label:'須電子帳單',failText:'含電子帳單加碼 0.7%，未申辦僅 0.3%',state:'unknown'},conditions:'基本0.3%加電子帳單加碼0.7%，無上限；未申辦電子帳單僅0.3%'}
        ], lounge:null, transfer:null },
      { id:'feib-lehjia-plus', bank:'遠東商銀', name:'樂家+卡', rewardType:'現金回饋（遠東集團指定商店為HAPPY GO點數）', benefitExpiry:'2026-12-31', verifiedAt:'2026-12-14', annualFee:2000, annualFeeNote:'首年免年費；次年起年消費滿NT$60,000或任刷12筆，或電子/手機帳單＋遠銀帳戶自扣＋任刷3筆，任一免年費',
        officialUrl:'https://www.feib.com.tw/upload/creditcard/YACard/page2.html', note:'指定商店最高4%、海外2.5%無上限，寵物通路另有最高10%但月上限400元。',
        rules:[
          {plan:'指定商店生活消費',difficulty:'需達標',rate:4,baseRate:0.5,addonRate:3.5,addonCap:200,roundTotal:true,cap:200,capPeriod:'每期',capIsAddon:true,categories:['百貨','超市量販','加油','交通'],countries:['TW'],conditions:'須以遠銀存款帳戶自動扣繳成功，且次期一般消費滿NT$3,000；含原權益0.5%，加碼3.5%每期每組上限200元，指定商店分為兩組計算'},
          {plan:'海外消費',rate:2.5,cap:null,capUnlimited:true,categories:['海外消費','日本消費'],countries:['OVERSEAS','JP'],conditions:'含原一般消費0.5%及加碼2%，無上限；不含歐洲指定國家實體商店交易'},
          {plan:'一般消費',rate:0.5,cap:null,categories:['*'],countries:['TW'],conditions:'現金回饋0.5%無上限；寵物通路最高10%（加碼9.5%每月上限400元）未另列規則'}
        ], lounge:null, transfer:null },
      { id:'dbs-eco', bank:'星展銀行', name:'eco永續卡', rewardType:'現金積點（1點=1元）', benefitExpiry:'2026-12-31', verifiedAt:'2026-12-14', annualFee:3000, annualFeeNote:'首年免年費；次年起正卡年度交易12次、累計消費NT$30,000或全年度電子帳單，任一免次年年費',
        officialUrl:'https://www.dbs.com.tw/personal-zh/cards/dbs_eco/index.html', note:'國內外一般消費1%無上限，日韓泰新美歐實體消費最高5%。',
        rules:[
          {plan:'eco指定品牌',merchantOnly:true,rate:10,baseRate:1,addonRate:9,addonCap:500,baseUnlimited:true,roundTotal:true,cap:500,capPeriod:'每期',capIsAddon:true,categories:['交通','一般消費'],merchants:['Tesla','Gogoro'],countries:['TW'],conditions:'指定永續品牌（Tesla充電資費、Gogoro電池資費等）；1%無上限＋加碼9%，加碼每期上限500點'},
          {plan:'日韓泰新美歐實體消費',rate:5,baseRate:1,addonRate:4,addonCap:600,baseUnlimited:true,roundTotal:true,cap:600,capPeriod:'每期',capIsAddon:true,categories:['海外消費','日本消費'],payments:['實體刷卡','Apple Pay','Samsung Pay'],countries:['OVERSEAS','JP'],conditions:'日本/韓國/泰國/新加坡/美洲/歐洲實體門市面對面消費，須實體卡或Apple Pay且為非新台幣交易；1%無上限＋加碼4%，加碼每期上限600點'},
          {plan:'國內外一般消費',rate:1,cap:null,capUnlimited:true,categories:['*'],countries:['*'],conditions:'無上限、無門檻，含保費代扣繳；現金積點每300點折抵NT$300帳單，點數效期18個月'}
        ], lounge:null, transfer:null },
      { id:'hsbc-cashback-signature', bank:'滙豐銀行', name:'現金回饋御璽卡', rewardType:'現金積點（1點=1元）', benefitExpiry:'2027-03-31', verifiedAt:'2026-12-14', annualFee:0, annualFeeNote:'首年免年費；使用電子或行動帳單終身免年費（或前一年消費滿NT$80,000或12次免次年年費）',
        officialUrl:'https://www.hsbc.com.tw/en-tw/credit-cards/', note:'國內1.22%、海外2.22%皆無上限，權益已預告延至2027/03/31。',
        rules:[
          {plan:'icash Pay綁卡7-ELEVEN回饋',merchantOnly:true,rate:10,cap:100,categories:['超商'],merchants:['7-ELEVEN','7-11','統一超商'],payments:['icash Pay'],countries:['TW'],minAmount:150,conditions:'2026/7/1~12/31 icash Pay綁本行信用卡於7-ELEVEN實體門市單筆滿150元享10% OPENPOINT，每戶每月上限100點，銀行總額度限量額滿為止'},
          {plan:'海外一般消費',rate:2.22,cap:null,capUnlimited:true,categories:['海外消費','日本消費'],countries:['OVERSEAS','JP'],conditions:'無上限、免登錄，含海外網購；不含歐盟及英國實體通路消費'},
          {plan:'國內一般消費',rate:1.22,cap:null,capUnlimited:true,categories:['*'],countries:['TW'],conditions:'無上限、免登錄、不限通路，含保費1.22%無上限；申辦須年收入NT$70萬以上財力證明'}
        ], lounge:null, transfer:null },
      { id:'scb-cashback-signature', bank:'渣打銀行', name:'現金回饋御璽卡', rewardType:'現金回饋', benefitExpiry:'2027-06-30', verifiedAt:'2026-12-14', annualFee:3600, annualFeeNote:'首年免年費；正卡年消費24次或累積NT$24,000，享次年免年費（正附卡分開計算）',
        officialUrl:'https://www.sc.com/tw/credit-cards/signature-card/', note:'國內外一般消費1%現金回饋無上限、免登錄，官方已公告2027上半年續辦。',
        rules:[
          {plan:'國內外一般消費',rate:1,cap:null,capUnlimited:true,categories:['*'],countries:['*'],conditions:'免登錄、不限通路、無上限；不含保險費與學費；累積現金回饋每滿NT$200可申請折抵年費或消費款'}
        ], lounge:null, transfer:null },
      { id:'kgi-more-buy', bank:'凱基銀行', name:'魔Buy卡', rewardType:'現金點（1點=1元）', benefitExpiry:'2026-12-31', verifiedAt:'2026-12-14', annualFee:500, annualFeeNote:'魔BUY鈦金卡年費，享免年費優惠；魔BUY悠遊鈦金卡NT$3,000，首年免年費，年消費12次或NT$60,000或申辦電子帳單免次年年費',
        officialUrl:'https://www.kgibank.com.tw/zh-tw/personal/credit-card/list', note:'每月登錄＋指定行動支付國內消費滿NT$3,000最高4%，海外2%。',
        rules:[
          {plan:'指定行動支付國內消費',rate:4,baseRate:0.7,addonRate:3.3,addonCap:300,roundTotal:true,cap:300,capIsAddon:true,categories:['行動支付','一般消費'],payments:['Apple Pay','Google Pay','LINE Pay','街口支付','Pi拍錢包','悠遊付','OPEN錢包','橘子支付','icash Pay','歐付寶','全盈+PAY','全支付'],countries:['TW'],minAmount:3000,conditions:'須每月登錄，且當月指定行動支付國內一般消費累積滿NT$3,000；0.7%基本＋3.3%加碼，加碼每月上限300點；超商綁行動支付消費及繳費無回饋'},
          {plan:'海外消費',rate:2,cap:null,categories:['海外消費','日本消費'],countries:['OVERSEAS','JP'],conditions:'含海外網購，無行動支付加碼'},
          {plan:'國內一般消費',rate:0.7,cap:null,categories:['*'],countries:['TW'],conditions:'未登錄或未達行動支付門檻時之基本回饋'}
        ], lounge:null, transfer:null },
      { id:'yuanta-diamond', bank:'元大銀行', name:'鑽金卡', rewardType:'鑽金紅利（1點=1元）', benefitExpiry:'2026-12-31', verifiedAt:'2026-12-14', annualFee:1800, annualFeeNote:'鑽金智富卡菁英會員正卡年費（鈦金/翡翠/鑽石會員免年費）；申辦電子帳單或設定元大帳戶自動扣繳期間免年費',
        officialUrl:'https://www.yuantabank.com.tw/bank/creditCard/promotionActivity/list.do', note:'國內1.2%、海外2.2%回饋無上限，含歐盟地區，免登錄無門檻。',
        rules:[
          {plan:'icash Pay綁卡7-ELEVEN回饋',merchantOnly:true,rate:10,cap:100,categories:['超商'],merchants:['7-ELEVEN','7-11','統一超商'],payments:['icash Pay'],countries:['TW'],minAmount:150,conditions:'2026/7/1~12/31 icash Pay綁本行信用卡於7-ELEVEN實體門市單筆滿150元享10% OPENPOINT，每戶每月上限100點，銀行總額度限量額滿為止'},
          {plan:'海外一般消費',rate:2.2,cap:null,capUnlimited:true,categories:['海外消費','日本消費'],countries:['OVERSEAS','JP'],conditions:'無門檻、免登錄、回饋無上限，歐盟地區同樣適用；未扣除1.5%國外交易手續費'},
          {plan:'國內一般消費',rate:1.2,cap:null,capUnlimited:true,categories:['*'],countries:['TW'],conditions:'無門檻、免登錄、回饋無上限；鑽金紅利1點折抵NT$1帳單'}
        ], lounge:null, transfer:null },
      { id:'tcb-lohas', bank:'合作金庫', name:'樂活卡（商務御璽卡）', rewardType:'現金回饋', benefitExpiry:'2026-12-31', verifiedAt:'2026-12-14', annualFee:1800, annualFeeNote:'首年免年費；次年起正卡前一年度累積消費達NT$80,000或8筆（附卡NT$40,000或4筆）免當年度年費',
        officialUrl:'https://portal.tcb-bank.com.tw:8443/Campaign/Lohas/index.html', note:'有機餐飲、醫材藥局、台鐵高鐵指定通路加碼5%，含電子帳單合計最高6%。',
        rules:[
          {plan:'icash Pay綁卡7-ELEVEN回饋',merchantOnly:true,rate:10,cap:100,categories:['超商'],merchants:['7-ELEVEN','7-11','統一超商'],payments:['icash Pay'],countries:['TW'],minAmount:150,conditions:'2026/7/1~12/31 icash Pay綁本行信用卡於7-ELEVEN實體門市單筆滿150元享10% OPENPOINT，每戶每月上限100點，銀行總額度限量額滿為止'},
          {plan:'指定通路加碼',merchantOnly:true,rate:6,baseRate:1,addonRate:5,addonCap:100,roundTotal:true,cap:100,capIsAddon:true,categories:['餐飲','藥妝','交通'],merchants:['聖德科斯','棉花田','里仁','義美食品','杏一','維康','丁丁藥局','高鐵','台鐵'],countries:['TW'],conditions:'指定通路加碼5%每類每月上限NT$100、三類合計每月最高NT$300，另含國內基本0.5%＋電子帳單0.5%；須申請電子帳單才達6%'},
          {plan:'國外一般消費',rate:1.5,cap:null,capUnlimited:true,categories:['海外消費','一般消費'],countries:['OVERSEAS','JP'],conditions:'國外一般消費現金回饋無上限，未扣除國外交易手續費'},
          {plan:'國內一般消費',rate:1,cap:null,capUnlimited:true,categories:['*'],countries:['TW'],prerequisite:{id:'tcb-ebill',kind:'tier',label:'須電子帳單',failText:'含電子帳單加碼 0.5%，未申請僅 0.5%',state:'unknown'},conditions:'國內基本0.5%＋電子帳單0.5%合計1%無上限；未申請電子帳單僅0.5%'}
        ], lounge:null, transfer:null },
      { id:'hncb-i-shopping', bank:'華南銀行', name:'i網購生活卡', rewardType:'現金回饋（網購）／紅利點數（一般消費）', benefitExpiry:'2026-12-31', verifiedAt:'2026-12-14', annualFee:1200, annualFeeNote:'首年免年費；次年起每年不限金額消費3筆，或申請電子帳單後每年消費1筆，即免次年年費',
        officialUrl:'https://www.hncb.com.tw/wps/portal/HNCB/msg/co-management/pb-latest-news/c2/055-1151204-02', note:'網路消費單筆滿NT$300享2%現金回饋，每期上限NT$200；一般消費僅紅利點數。',
        rules:[
          {plan:'網路消費現金回饋',difficulty:'需達標',rate:2,cap:200,capPeriod:'每期',categories:['網購','行動支付'],excludePayments:['全支付','Apple Pay','Google Pay','Samsung Pay','Garmin Pay','台灣Pay'],countries:['TW'],minAmount:300,conditions:'須先申請電子帳單並綁定華南銀行LINE官方帳號個人化通知，單筆網路消費達NT$300以上享2%，每期帳單上限NT$200；掃碼支付（LINE Pay/街口/悠遊付/Pi/橘子/歐付寶等）認列網購，感應支付與全支付不適用'},
          {plan:'一般消費紅利2倍',rate:0.4,cap:150,categories:['*'],countries:['TW'],minAmount:1000,conditions:'非網購一般消費單筆達NT$1,000以上享紅利2倍（約當0.4%，每月上限約3,000點）；未達NT$1,000僅紅利1倍約0.2%；紅利價值依兌換方式而異'}
        ], lounge:null, transfer:null },
      { id:'hncb-super-diamond', bank:'華南銀行', name:'超鑽現金回饋卡', rewardType:'現金回饋', benefitExpiry:'2026-12-31', verifiedAt:'2026-12-14', annualFee:1200, annualFeeNote:'御璽/晶緻卡年費，首年免年費；每年消費3筆或電子帳單後消費1筆免次年年費（無限/極緻卡NT$12,000，依消費折抵）',
        officialUrl:'https://www.hncb.com.tw/wps/portal/HNCB/card/introduce/cash_feedback_card/card_diamond_cash_back', note:'2026年國內1%、國外2%現金回饋無上限，免登錄免解任務。',
        rules:[
          {plan:'國外一般消費',rate:2,cap:null,capUnlimited:true,categories:['海外消費','一般消費'],countries:['OVERSEAS','JP'],conditions:'免登錄、免任務，國外一般消費2%無上限；未扣除國外交易手續費'},
          {plan:'國內一般消費',rate:1,cap:null,capUnlimited:true,categories:['*'],countries:['TW'],conditions:'免登錄、免任務，國內一般消費1%無上限；分期付款非一般消費、無回饋'}
        ], lounge:null, transfer:null },
      { id:'chb-my-love', bank:'彰化銀行', name:'My樂現金回饋卡', rewardType:'現金回饋', benefitExpiry:'2026-12-31', verifiedAt:'2026-12-14', annualFee:2000, annualFeeNote:'首年免年費；次年起每卡年消費NT$60,000、年刷12次或申辦電子帳單，任一免次年年費（附卡NT$1,000，正附卡分開計算）',
        officialUrl:'https://mylove.bankchb.com/index.html', note:'完成三項任務後國外3.5%無上限、國內指定通路最高3%，但任務與支付限制多。',
        rules:[
          {plan:'國外消費任務加碼',rate:3.5,cap:null,capUnlimited:true,categories:['海外消費','一般消費'],payments:['台灣Pay','Google Pay'],countries:['OVERSEAS','JP'],conditions:'國外基本1%＋加碼2.5%無上限；加碼須同時完成：彰銀數位存款月平均餘額達NT$20,000、台灣Pay或Google Pay交易、電子帳單或彰銀帳戶自動扣繳；未完成任務僅1%'},
          {plan:'行動支付登錄加碼',rate:3.5,baseRate:0.5,addonRate:3,addonCap:200,roundTotal:true,cap:200,capIsAddon:true,categories:['行動支付','一般消費'],payments:['台灣Pay','Google Pay','LINE Pay','街口支付','Pi拍錢包','悠遊付'],countries:['TW'],conditions:'須每月1日成功登錄，當月以指定錢包消費享額外3%加碼，每歸戶每月加碼上限NT$200，合計約3.5%'},
          {plan:'國內指定通路任務加碼',rate:3,baseRate:0.5,addonRate:2.5,addonCap:500,roundTotal:true,cap:500,capIsAddon:true,categories:['超市量販','餐飲','百貨'],payments:['台灣Pay','Google Pay'],countries:['TW'],conditions:'超市、量販、餐廳、指定25家百貨最高3%（基本0.5%＋加碼2.5%），國內加碼每月上限NT$500；加碼條件同國外三項任務'},
          {plan:'國內一般消費',rate:0.5,cap:null,capUnlimited:true,categories:['*'],countries:['TW'],conditions:'未完成任務、非指定通路之國內一般消費基本回饋0.5%無上限'}
        ], lounge:null, transfer:null },
      { id:'scsb-minions', bank:'上海商銀', name:'小小兵回饋卡', rewardType:'現金回饋', benefitExpiry:'2026-12-31', verifiedAt:'2026-12-14', annualFee:1200, annualFeeNote:'線上申辦免年費三年；一般首年免年費，之後每卡年消費12次、自扣信用卡款或正附卡合計消費抵扣，免次年年費（附卡NT$600）',
        officialUrl:'https://www.scsb.com.tw/content/card/card18.html', note:'國內1.234%、國外2.234%，六大影城最高12%，但每期總回饋上限NT$1,000。',
        rules:[
          {plan:'六大國內指定影城',merchantOnly:true,rate:12,cap:200,capPeriod:'每期',categories:['一般消費'],merchants:['威秀','秀泰','新光影城','國賓影城'],countries:['TW'],conditions:'須已辦理上海商銀帳戶自動扣繳，於指定影城刷卡購票享12%（內含原回饋），每期每歸戶上限NT$200'},
          {plan:'全球環球影城樂園',merchantOnly:true,rate:10,cap:500,capPeriod:'每期',categories:['旅遊訂房','海外消費'],merchants:['UNIVERSAL STUDIO'],countries:['OVERSEAS','JP'],conditions:'交易商店名稱含「UNIVERSAL STUDIO」之一般消費享10%，每期帳單上限NT$500'},
          {plan:'國外一般消費',rate:2.234,cap:1000,capPeriod:'每期',categories:['海外消費','一般消費'],countries:['OVERSEAS','JP'],conditions:'國外一般消費2.234%，每期帳單總回饋上限NT$1,000，未扣除國外交易手續費'},
          {plan:'國內一般消費',rate:1.234,cap:1000,capPeriod:'每期',categories:['*'],countries:['TW'],conditions:'國內一般消費1.234%，每期帳單總回饋上限NT$1,000（與國外及指定通路合計）'}
        ], lounge:null, transfer:null },
      { id:'rakuten-panda-j', bank:'樂天信用卡', name:'樂天Panda J卡', rewardType:'現金回饋（刷卡金）', benefitExpiry:'2026-12-31', verifiedAt:'2026-12-14', annualFee:2000, annualFeeNote:'申辦電子帳單首年免年費；次年起前一年度刷滿12次且維持電子帳單，享當年度免年費',
        officialUrl:'https://www.card.rakuten.com.tw/corp/ads/04.xhtml', note:'國內指定通路最高3%、日韓泰當地實體消費最高4%，一般消費國內0.5%、海外1.5%無上限。',
        rules:[
          {plan:'日韓泰當地實體消費',rate:4,baseRate:1.5,addonRate:2.5,addonCap:300,roundTotal:true,cap:300,capPeriod:'每期',capIsAddon:true,categories:['日本消費','海外消費'],payments:['實體刷卡'],countries:['OVERSEAS','JP'],conditions:'日本、韓國、泰國當地實體商店以當地幣別消費，海外基本1.5%＋加碼2.5%合計4%；加碼每期上限NT$300，超過後僅1.5%'},
          {plan:'國內指定通路',rate:3,baseRate:0.5,addonRate:2.5,addonCap:250,roundTotal:true,cap:250,capPeriod:'每期',capIsAddon:true,categories:['行動支付','加油','旅遊訂房'],payments:['LINE Pay','街口支付'],merchants:['中油','全國加油站','中華航空','長榮航空','星宇航空'],countries:['TW'],conditions:'國內基本0.5%＋指定通路加碼2.5%合計3%，指定通路含LINE Pay、街口支付、指定航空、旅行社與加油站；加碼每期上限NT$250'},
          {plan:'海外一般消費',rate:1.5,cap:null,capUnlimited:true,categories:['海外消費','一般消費'],countries:['OVERSEAS','JP'],conditions:'海外一般消費1.5%無上限，未扣除國外交易手續費；歐洲經濟區實體商店等排除項目不適用'},
          {plan:'國內一般消費',rate:0.5,cap:null,capUnlimited:true,categories:['*'],countries:['TW'],conditions:'國內一般消費0.5%無上限；全聯/大全聯等排除項目不回饋'}
        ], lounge:null, transfer:null }

    ]
  };
  root.CARD_DATA = DATA;
  if (typeof module !== 'undefined' && module.exports) module.exports = DATA;
})(typeof window !== 'undefined' ? window : globalThis);
