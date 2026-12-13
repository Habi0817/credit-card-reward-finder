/* 卡片資料庫（人工整理，2026-12-13 查核）
   說明：回饋率為公開資料整理之約略值，哩程卡以「1 哩約 NT$0.34」換算等值回饋率僅供排序。
   實際權益、通路認列與上限一律依各銀行官網公告為準。cap = 每月回饋上限（NT$），null = 無上限（或以信用額度為限）。
   rule.countries: ['TW'] 國內、['JP'] 日本、['OVERSEAS'] 國外、['*'] 不限。 */
(function (root) {
  const DATA = {
    lastUpdated: '2026-12-13',
    disclaimer: '本工具資料為人工整理，僅供參考；回饋、通路認列、上限與活動期限一律依各銀行官網最新公告為準。刷卡前請先確認方案切換、登錄與名額狀態。',
    categories: ['餐飲','網購','超商','超市量販','交通','加油','旅遊訂房','外送','行動支付','百貨','藥妝','影音訂閱','海外消費','日本消費','一般消費'],
    payments: ['實體刷卡','LINE Pay','街口支付','全支付','PayPay','Apple Pay','Google Pay','台新Pay','玉山Wallet','王品瘋Pay','悠遊付'],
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
      {keys:['享鴨','王品','陶板屋','西堤','夏慕尼','聚','原燒','石二鍋','青花驕','莆田','餐廳','火鍋','燒肉','壽司','拉麵','麥當勞','星巴克','咖啡','手搖'],category:'餐飲'},
      {keys:['蝦皮','momo','pchome','酷澎','coupang','淘寶','amazon','博客來','網購','東森'],category:'網購'},
      {keys:['7-11','711','統一超商','全家','萊爾富','ok超商','超商'],category:'超商'},
      {keys:['全聯','大全聯','家樂福','好市多','costco','大潤發','超市','量販'],category:'超市量販'},
      {keys:['uber eats','foodpanda','外送','熊貓'],category:'外送'},
      {keys:['netflix','spotify','disney','youtube','chatgpt','訂閱','影音','kkbox'],category:'影音訂閱'},
      {keys:['屈臣氏','康是美','藥妝','松本清','大國藥妝','唐吉訶德','donki'],category:'藥妝'},
      {keys:['新光三越','sogo','遠東百貨','百貨','微風','漢神','巨城'],category:'百貨'},
      {keys:['加油','中油','台塑石油','充電'],category:'加油'},
      {keys:['高鐵','台鐵','捷運','悠遊卡','一卡通','uber','計程車','suica','pasmo','icoca','交通卡'],category:'交通'},
      {keys:['agoda','booking','kkday','klook','訂房','飯店','機票','航空','長榮','華航','星宇','旅行社'],category:'旅遊訂房'},
      {keys:['威秀','電影','ktv','錢櫃','好樂迪'],category:'餐飲'}
    ],
    cards: [
      { id:'taishin-richart', bank:'台新銀行', name:'Richart卡', rewardType:'台新Point（1點=1元）', benefitExpiry:'2027-12-31',
        officialUrl:'https://www.taishinbank.com.tw/', note:'每天在 Richart Life App 切換方案；最高回饋需設定台新帳戶自動扣繳（LEVEL 2），未設定最高約1.3%。',
        rules:[
          {plan:'Pay著刷',rate:3.8,cap:null,categories:['一般消費','餐飲','超商','超市量販','百貨','藥妝','日本消費'],payments:['台新Pay'],countries:['TW','JP'],conditions:'需設定台新帳戶自動扣繳；日本 PayPay 店家以台新Pay+掃碼適用，免1.5%國外交易服務費（活動至2026/12/31）'},
          {plan:'Pay著刷',rate:2.3,cap:null,categories:['一般消費','餐飲','網購'],payments:['LINE Pay'],countries:['TW'],conditions:'需設定台新帳戶自動扣繳'},
          {plan:'好饗刷',rate:3.3,cap:null,categories:['餐飲','外送'],merchants:['王品','享鴨','陶板屋','西堤','夏慕尼','Uber Eats','foodpanda'],countries:['TW'],conditions:'全臺餐飲（不含餐券）；需設定台新帳戶自動扣繳'},
          {plan:'數趣刷',rate:3.3,cap:null,categories:['網購','影音訂閱'],merchants:['蝦皮','momo','PChome','酷澎','淘寶','Amazon','Netflix','Spotify','ChatGPT'],countries:['TW','OVERSEAS'],conditions:'指定網購與訂閱通路；需設定台新帳戶自動扣繳'},
          {plan:'天天刷',rate:3.3,cap:null,categories:['超商','超市量販','交通','加油','藥妝'],countries:['TW'],conditions:'指定日常通路；需設定台新帳戶自動扣繳'},
          {plan:'大筆刷',rate:3.3,cap:null,categories:['百貨'],countries:['TW'],conditions:'指定百貨通路；需設定台新帳戶自動扣繳'},
          {plan:'玩旅刷',rate:3.3,cap:null,categories:['旅遊訂房','海外消費','日本消費'],countries:['OVERSEAS','JP'],conditions:'海外實體/線上、航空與訂房通路；需設定台新帳戶自動扣繳'},
          {plan:'假日刷',rate:2,cap:null,categories:['一般消費','餐飲','網購','百貨'],countries:['TW'],weekendOnly:true,conditions:'國內節假日不限通路；需設定台新帳戶自動扣繳'},
          {plan:'一般消費',rate:0.3,cap:null,categories:['*'],countries:['*'],conditions:'未切到對應方案時的基本回饋'}
        ], lounge:null, transfer:null },
      { id:'esun-unicard', bank:'玉山銀行', name:'UniCard', rewardType:'玉山e point（1點=1元）', benefitExpiry:'2026-12-31',
        officialUrl:'https://www.esunbank.com/zh-tw/personal/credit-card/intro/bank-card/unicard', note:'百大指定消費方案於玉山Wallet切換，以每月最後一日最終方案計算。',
        rules:[
          {plan:'UP選',rate:4.5,cap:5000,categories:['餐飲','網購','超商','超市量販','交通','加油','旅遊訂房','外送','行動支付','百貨','藥妝','影音訂閱','海外消費','日本消費'],countries:['TW','OVERSEAS','JP'],conditions:'百大指定消費；需完成任務（上月刷滿3萬+平均資產30萬）或以149點e point訂閱；加碼上限5,000點/月'},
          {plan:'任意選',rate:3.5,cap:1000,categories:['餐飲','網購','超商','超市量販','交通','加油','旅遊訂房','外送','行動支付','百貨','藥妝','影音訂閱','海外消費','日本消費'],countries:['TW','OVERSEAS','JP'],conditions:'需在玉山Wallet自選8家指定消費；加碼上限1,000點/月'},
          {plan:'簡單選',rate:3,cap:1000,categories:['餐飲','網購','超商','超市量販','交通','加油','旅遊訂房','外送','行動支付','百貨','藥妝','影音訂閱','海外消費','日本消費'],countries:['TW','OVERSEAS','JP'],conditions:'核卡預設方案，百大指定消費皆適用；加碼上限1,000點/月'},
          {plan:'一般消費',rate:1,cap:null,categories:['*'],countries:['*'],conditions:'需帳單e化＋玉山台幣帳戶自動扣繳；僅e化為0.3%'}
        ], lounge:null, transfer:null },
      { id:'cathay-cube', bank:'國泰世華銀行', name:'CUBE卡', rewardType:'小樹點（1點=1元）', benefitExpiry:'2026-12-31',
        officialUrl:'https://www.cathay-cube.com.tw/', note:'CUBE App 每日切換方案；Level 2（自扣/本行繳卡費）3%、Level 3（財管貴賓）3.3%、Level 1 為2%，本工具以最高3.3%估算。綁第三方錢包多不適用指定回饋。',
        rules:[
          {plan:'樂饗購',rate:3.3,cap:null,categories:['餐飲','外送','百貨','藥妝'],merchants:['王品','享鴨','麥當勞','Uber Eats','foodpanda','屈臣氏','康是美'],countries:['TW'],conditions:'指定百貨、餐飲、外送、藥妝；百貨店中櫃不列入'},
          {plan:'玩數位',rate:3.3,cap:null,categories:['網購','影音訂閱'],merchants:['蝦皮','momo','PChome','酷澎','淘寶','Netflix','Spotify','ChatGPT'],countries:['TW','OVERSEAS'],conditions:'指定電商與訂閱；訂閱扣款當天須切在此方案'},
          {plan:'趣旅行',rate:3.3,cap:null,categories:['旅遊訂房','交通','海外消費','日本消費'],countries:['TW','OVERSEAS','JP'],conditions:'海外實體、航空官網、訂房平台、高鐵/Uber等指定通路'},
          {plan:'集精選',rate:2,cap:null,categories:['超商','超市量販'],countries:['TW'],conditions:'指定超商/量販通路，各等級皆2%'},
          {plan:'全支付',rate:2,cap:null,categories:['一般消費','超商','超市量販','餐飲'],payments:['全支付'],countries:['TW'],conditions:'以全支付付款之指定通路'},
          {plan:'固定回饋',rate:2.5,cap:null,categories:['海外消費','日本消費'],countries:['OVERSEAS','JP'],conditions:'切入後鎖定至2026/12/31，免切換'},
          {plan:'固定回饋',rate:1.2,cap:null,categories:['一般消費'],countries:['TW'],conditions:'切入後鎖定至2026/12/31；超商、全聯等不適用'},
          {plan:'一般消費',rate:0.3,cap:null,categories:['*'],countries:['*'],conditions:'未切到對應方案時的基本回饋'}
        ], lounge:null, transfer:null },
      { id:'esun-ubear', bank:'玉山銀行', name:'U Bear卡', rewardType:'現金回饋（折抵帳單）', benefitExpiry:'2027-02-28',
        officialUrl:'https://www.esunbank.com/zh-tw/personal/credit-card/intro/bank-card/u-bear', note:'網路消費與指定行動支付加碼上限每期150元。',
        rules:[
          {plan:'指定數位訂閱',rate:10,cap:100,categories:['影音訂閱'],merchants:['Netflix','Spotify','Disney+','PlayStation'],countries:['TW','OVERSEAS'],conditions:'指定訂閱平台；每期回饋上限約100元'},
          {plan:'網路消費',rate:3,cap:150,categories:['網購','外送'],countries:['TW'],conditions:'含基本1%＋加碼2%，加碼每期上限150元；需帳單e化'},
          {plan:'指定行動支付',rate:3,cap:150,categories:['一般消費','餐飲','超商','超市量販'],payments:['LINE Pay','街口支付','悠遊付'],countries:['TW'],conditions:'指定行動支付消費，含基本1%＋加碼2%，加碼每期上限150元'},
          {plan:'一般消費',rate:1,cap:null,categories:['*'],countries:['*'],conditions:'需帳單e化＋玉山帳戶自動扣繳；僅一項為0.5%'}
        ], lounge:null, transfer:null },
      { id:'ubot-laidian', bank:'聯邦銀行', name:'賴點卡', rewardType:'LINE POINTS（1點=1元）', benefitExpiry:'2026-12-31',
        officialUrl:'https://activity.ubot.com.tw/2026LaiDianCard/index.htm', note:'需申辦電子帳單並綁定LINE Pay。',
        rules:[
          {plan:'偶數日指定通路',rate:7,cap:150,categories:['餐飲','超商','超市量販','百貨','藥妝'],payments:['LINE Pay'],countries:['TW'],evenDayOnly:true,minAmount:100,conditions:'每月偶數日、LINE Pay指定通路單筆滿100元加碼5%（上限150點/月，總量有限常提前額滿）＋基本與LINE Pay加碼'},
          {plan:'LINE Pay加碼',rate:2,cap:200,categories:['一般消費','餐飲','網購','超商','超市量販','百貨'],payments:['LINE Pay'],countries:['TW'],minAmount:100,conditions:'LINE Pay單筆滿100元加碼1%，上限200點/月'},
          {plan:'國外消費',rate:3,cap:null,categories:['海外消費','日本消費'],countries:['OVERSEAS','JP'],conditions:'外幣請款之國外一般消費'},
          {plan:'一般消費',rate:1,cap:null,categories:['*'],countries:['*'],conditions:'國內一般消費無上限'}
        ], lounge:null, transfer:null },
      { id:'sinopac-daway', bank:'永豐銀行', name:'DAWAY卡', rewardType:'LINE POINTS（1點=1元）', benefitExpiry:'2026-12-31',
        officialUrl:'https://bank.sinopac.com/', note:'需綁定LINE Pay並升等DAWAY GO（自扣＋電子帳單＋網銀會員等任務）。',
        rules:[
          {plan:'LINE Pay國內',rate:2,cap:300,categories:['一般消費','餐飲','網購','超商','超市量販','百貨','藥妝'],payments:['LINE Pay'],countries:['TW'],conditions:'基本0.5%＋綁LINE Pay加碼1.5%（上限300點/月）；新戶另有加碼活動'},
          {plan:'國外消費',rate:2.5,cap:null,categories:['海外消費','日本消費'],countries:['OVERSEAS','JP'],conditions:'國外一般消費無上限（需綁LINE Pay）'},
          {plan:'一般消費',rate:0.5,cap:null,categories:['*'],countries:['*'],conditions:'國內一般消費基本回饋'}
        ], lounge:null, transfer:null },
      { id:'sinopac-dual', bank:'永豐銀行', name:'幣倍卡', rewardType:'現金回饋（外幣消費回饋外幣）', benefitExpiry:'2026-12-31',
        officialUrl:'https://bank.sinopac.com/sinopacBT/personal/credit-card/introduction/bankcard/dual-currency-card.html', note:'雙幣卡（美元/日圓/歐元）；精選加碼需電子帳單＋台外幣帳戶自扣，資產達標上限較高。',
        rules:[
          {plan:'精選通路加碼',rate:6,cap:800,categories:['海外消費','日本消費','旅遊訂房','網購','交通'],merchants:['Suica','PASMO','ICOCA','Amazon','淘寶','Agoda','Klook','KKday','大國藥妝'],countries:['OVERSEAS','JP'],conditions:'國外實體/旅遊/指定網購加碼4%（上限800元/帳單週期，資產未達標上限300元）＋國外基本2%'},
          {plan:'國外消費',rate:2,cap:null,categories:['海外消費','日本消費'],countries:['OVERSEAS','JP'],conditions:'國外一般消費無上限'},
          {plan:'一般消費',rate:1,cap:null,categories:['*'],countries:['TW'],conditions:'國內一般消費'}
        ], lounge:null, transfer:null },
      { id:'hsbc-liveplus', bank:'滙豐銀行', name:'Live+現金回饋卡', rewardType:'現金積點（1點=1元）', benefitExpiry:'2026-12-31',
        officialUrl:'https://www.hsbc.com.tw/credit-cards/', note:'餐飲/購物/娛樂加碼3%每期上限888點；自扣加碼1%上限200點。本工具以含自扣估算。',
        rules:[
          {plan:'精選國家餐飲',rate:5.88,cap:888,categories:['餐飲','日本消費'],countries:['JP','SG','MY','VN'],conditions:'日本等7國指定餐飲通路；需滙豐帳戶自動扣繳'},
          {plan:'餐飲/購物/娛樂',rate:4.88,cap:888,categories:['餐飲','百貨'],merchants:['王品','享鴨','星巴克','新光三越'],countries:['TW','OVERSEAS'],conditions:'指定餐飲、購物、娛樂通路；需自動扣繳；歐盟/英國實體排除'},
          {plan:'一般消費',rate:1.88,cap:200,categories:['*'],countries:['*'],conditions:'基本0.88%無上限＋自扣加碼1%（上限200點/期）'}
        ], lounge:null, transfer:null },
      { id:'dbs-funlife', bank:'星展銀行', name:'饗樂生活卡', rewardType:'餐飲折扣＋活利積分', benefitExpiry:'2026-12-31',
        officialUrl:'https://www.dbs.com.tw/', note:'王品指定品牌平日套餐最優9折；威秀購票6折起。折扣以等值回饋率估算。',
        rules:[
          {plan:'威秀影城',rate:40,cap:null,categories:['餐飲'],merchants:['威秀','MUVIE'],countries:['TW'],conditions:'週一至週四一般廳6折起（每日限張數）；週五至週日約83折'},
          {plan:'王品平日套餐',rate:10,cap:null,categories:['餐飲'],merchants:['王品','享鴨','陶板屋','西堤','夏慕尼','聚','原燒'],countries:['TW'],conditions:'指定王品品牌平日單人套餐最優9折（百貨/商場分店不適用）'},
          {plan:'一般消費',rate:0.5,cap:null,categories:['*'],countries:['*'],conditions:'每滿30元累積1點活利積分，價值依兌換方式而定（約略估算）'}
        ], lounge:null, transfer:null },
      { id:'feib-happy-infinite', bank:'遠東商銀', name:'快樂無限卡', rewardType:'刷卡金／HAPPY GO點數', benefitExpiry:'2026-12-31',
        officialUrl:'https://www.feib.com.tw/', note:'頂級卡，年費與星等門檻較高；王品瘋Pay加碼限量。',
        rules:[
          {plan:'王品瘋Pay',rate:13,cap:null,categories:['餐飲'],merchants:['王品','享鴨','陶板屋','西堤','夏慕尼','聚','原燒','石二鍋'],payments:['王品瘋Pay'],countries:['TW'],conditions:'瘋Pay綁定本卡於王品指定餐廳，含會員3%瘋點數，限量額滿為止（至2026/12/31）'},
          {plan:'外幣消費',rate:4,cap:1500,categories:['海外消費','日本消費'],countries:['OVERSEAS','JP'],conditions:'6星等以上貴賓外幣消費，須消費前登錄，加碼上限1,500元/月'},
          {plan:'一般消費',rate:1.5,cap:null,categories:['*'],countries:['TW'],conditions:'國內一般消費約1.5%（依活動公告）'}
        ],
        lounge:{system:'Priority Pass／U.First（依卡等與星等）',timesPerYear:4,countries:['*'],airports:[],conditions:'需符合星等與消費門檻，次數依銀行公告',howTo:'出發前至遠銀官網/App確認資格並預約或申請電子卡'},
        transfer:{timesPerYear:4,airports:['桃園國際機場 (TPE)','台北松山機場 (TSA)','台中國際機場 (RMQ)','高雄國際機場 (KHH)'],cities:['台北市','新北市','桃園市','台中市','高雄市'],threshold:'年消費滿額（依銀行公告）',conditions:'限定區域免費單程接或送，超出區域加價',howTo:'至遠銀官網/App預約機場接送'} },
      { id:'first-ileo', bank:'第一銀行', name:'iLEO信用卡', rewardType:'現金回饋', benefitExpiry:'2026-12-31',
        officialUrl:'https://card.firstbank.com.tw/', note:'指定網購加碼需每月登錄、限量。',
        rules:[
          {plan:'指定網購',rate:3,cap:1000,categories:['網購'],merchants:['momo','蝦皮'],countries:['TW'],minAmount:1000,conditions:'單筆滿1,000元，需分別登錄且限量，上限1,000元/月'},
          {plan:'指定支付',rate:1.5,cap:200,categories:['一般消費','餐飲','超商','超市量販'],payments:['LINE Pay','街口支付','Apple Pay','Google Pay'],countries:['TW'],minAmount:1000,conditions:'單筆滿1,000元加碼1%，上限200元/期；需一銀帳戶扣繳＋電子帳單'},
          {plan:'一般消費',rate:0.5,cap:null,categories:['*'],countries:['*'],conditions:'基本回饋無上限'}
        ], lounge:null, transfer:null },
      { id:'mega-esec', bank:'兆豐銀行', name:'e秒刷鈦金卡', rewardType:'現金回饋', benefitExpiry:'2026-12-31',
        officialUrl:'https://www.megabank.com.tw/personal/credit-card', note:'網購回饋為主。',
        rules:[
          {plan:'網購',rate:3,cap:200,categories:['網購','旅遊訂房','影音訂閱'],countries:['TW','OVERSEAS'],conditions:'國內外網購2.5%（上限200元/月）＋電子帳單與兆豐帳戶自扣加碼0.5%無上限'},
          {plan:'一般消費',rate:0.5,cap:null,categories:['*'],countries:['*'],conditions:'基本回饋約略估算，依銀行公告'}
        ], lounge:null, transfer:null },
      { id:'ctbc-linepay', bank:'中國信託', name:'LINE Pay卡', rewardType:'LINE POINTS（1點=1元）', benefitExpiry:'2026-12-31',
        officialUrl:'https://www.ctbcbank.com/', note:'指定商店加碼需官網登錄、限量。',
        rules:[
          {plan:'指定商店加碼',rate:5,cap:300,categories:['餐飲','網購','超市量販','旅遊訂房'],merchants:['蝦皮','淘寶','家樂福','Uber Eats','星巴克','Trip.com'],payments:['LINE Pay'],countries:['TW'],conditions:'指定通路登錄加碼，實際%數與上限依活動公告（約略估算）'},
          {plan:'國外實體',rate:2.8,cap:null,categories:['海外消費','日本消費'],countries:['OVERSEAS','JP'],conditions:'國外實體商店無上限'},
          {plan:'一般消費',rate:1,cap:null,categories:['*'],countries:['*'],conditions:'國內外一般消費1%無上限（綁LINE Pay）'}
        ], lounge:null, transfer:null },
      { id:'fubon-j', bank:'台北富邦銀行', name:'J卡', rewardType:'LINE POINTS／現金回饋', benefitExpiry:'2026-12-31',
        officialUrl:'https://www.fubon.com/banking/', note:'日韓泰加碼需登錄、單筆滿1,000元。',
        rules:[
          {plan:'日本交通卡儲值',rate:10,cap:200,categories:['交通','日本消費'],merchants:['Suica','PASMO','ICOCA'],payments:['Apple Pay'],countries:['JP'],minAmount:2000,conditions:'Apple Pay儲值單筆滿2,000元，需登錄，每季加碼上限200元'},
          {plan:'日韓泰實體',rate:6,cap:1000,categories:['海外消費','日本消費','餐飲','藥妝','百貨'],countries:['JP','KR','TH'],minAmount:1000,conditions:'基本3%＋加碼3%（單筆滿1,000元、需登錄，加碼每季上限1,000元）'},
          {plan:'一般消費',rate:0.5,cap:null,categories:['*'],countries:['TW'],conditions:'國內一般消費基本回饋'}
        ], lounge:null, transfer:null },
      { id:'cathay-eva', bank:'國泰世華銀行', name:'長榮航空聯名卡（極致無限卡）', rewardType:'長榮哩程（等值估算）', benefitExpiry:'2026-12-31',
        officialUrl:'https://www.cathay-cube.com.tw/cathaybk/personal/product/credit-card/cards/eva', note:'哩程價值因兌換方式而異，本工具以1哩約NT$0.34換算排序。',
        rules:[
          {plan:'海外/長榮官網',rate:3.4,cap:null,categories:['海外消費','日本消費','旅遊訂房'],merchants:['長榮航空','EVA'],countries:['OVERSEAS','JP'],conditions:'最優10元=1哩（長榮官網購票、機上免稅、海外指定消費）'},
          {plan:'一般消費',rate:1.7,cap:null,categories:['*'],countries:['*'],conditions:'國內約20元=1哩'}
        ],
        lounge:{system:'U.First全球貴賓室＋長榮航空貴賓室',timesPerYear:null,timesLabel:'無限次（極致無限卡）',countries:['*'],airports:[],conditions:'需搭乘長榮航空等條件，依銀行公告',howTo:'出示U.First電子卡、登機證與護照入場'},
        transfer:{timesPerYear:6,airports:['桃園國際機場 (TPE)','台北松山機場 (TSA)','台中國際機場 (RMQ)','高雄國際機場 (KHH)'],cities:['台北市','新北市','桃園市','台中市','高雄市'],threshold:'依卡等與消費條件（見官網）',conditions:'限定區域免費單程接或送',howTo:'至國泰世華官網/App預約'} },
      { id:'ctbc-chinaairlines', bank:'中國信託', name:'中華航空聯名卡（鼎尊無限卡）', rewardType:'華航哩程（等值估算）', benefitExpiry:'2026-12-31',
        officialUrl:'https://www.ctbcbank.com/', note:'哩程價值因兌換方式而異，本工具以1哩約NT$0.34換算排序。',
        rules:[
          {plan:'海外消費',rate:3.8,cap:null,categories:['海外消費','日本消費'],countries:['OVERSEAS','JP'],conditions:'海外最優約9元=1哩；生日月海外最優6元=1哩'},
          {plan:'一般消費',rate:1.9,cap:null,categories:['*'],countries:['*'],conditions:'國內約18元=1哩'}
        ],
        lounge:{system:'華航貴賓室＋環亞貴賓室',timesPerYear:null,timesLabel:'華航貴賓室不限次（鼎尊無限卡，依會籍）',countries:['*'],airports:[],conditions:'需符合華夏金卡會籍與消費門檻三擇一（近1月2萬/近3月10萬/近12月60萬）',howTo:'出示卡片/會籍與登機證入場'},
        transfer:{timesPerYear:6,airports:['桃園國際機場 (TPE)','台北松山機場 (TSA)','台中國際機場 (RMQ)','高雄國際機場 (KHH)'],cities:['台北市','新北市','桃園市','台中市','高雄市'],threshold:'近1個月消費2萬／近3個月10萬／近12個月60萬（三擇一）',conditions:'限定區域免費單程接或送',howTo:'至中信官網/App預約機場接送'} },
      { id:'esun-world', bank:'玉山銀行', name:'世界卡', rewardType:'現金回饋／玉山e point', benefitExpiry:'2026-12-31',
        officialUrl:'https://www.esunbank.com/zh-tw/personal/credit-card/intro', note:'邀請制頂級卡，權益依財管會員等級。',
        rules:[
          {plan:'國外實體加碼',rate:3,cap:null,categories:['海外消費','日本消費'],countries:['OVERSEAS','JP'],conditions:'登錄後國外實體最高約3%（依會員等級）'},
          {plan:'國外消費',rate:1,cap:null,categories:['海外消費','日本消費'],countries:['OVERSEAS','JP'],conditions:'國外一般消費1%現金回饋無上限'},
          {plan:'一般消費',rate:0.2,cap:null,categories:['*'],countries:['TW'],conditions:'國內0.2% e point無上限'}
        ],
        lounge:{system:'U.First全球貴賓室',timesPerYear:8,countries:['*'],airports:[],conditions:'60天內機票/團費滿3萬，或180天消費20萬；次數依會員等級（約8~10次）',howTo:'申請U.First電子卡，出示QR Code、護照與登機證'},
        transfer:{timesPerYear:2,airports:['桃園國際機場 (TPE)','台北松山機場 (TSA)','台中國際機場 (RMQ)','高雄國際機場 (KHH)'],cities:['台北市','新北市','桃園市','台中市','高雄市'],threshold:'60天內機票/團費滿3萬，或180天消費20萬（理財會員再加2趟）',conditions:'限定區域免費單程接或送',howTo:'至玉山官網/App預約'} },
      { id:'hsbc-traveler', bank:'滙豐銀行', name:'旅人無限卡', rewardType:'旅遊積分（可換哩程，等值估算）', benefitExpiry:'2027-03-31',
        officialUrl:'https://www.hsbc.com.tw/credit-cards/', note:'積分可1:1換多家航空哩程或換刷卡金，本工具以等值約3%/1.7%估算。',
        rules:[
          {plan:'國外消費',rate:3,cap:null,categories:['海外消費','日本消費','旅遊訂房'],countries:['OVERSEAS','JP'],conditions:'國外10元=1旅遊積分，無上限'},
          {plan:'一般消費',rate:1.7,cap:null,categories:['*'],countries:['*'],conditions:'國內18元=1旅遊積分，無上限'}
        ],
        lounge:{system:'Priority Pass（新貴通LoungeKey）＋東方宇逸（桃機二航）',timesPerYear:8,countries:['*'],airports:[],conditions:'刷全額國際機票或團費80%以上',howTo:'依滙豐規定預約/申請LoungeKey，出示登機證入場'},
        transfer:{timesPerYear:4,airports:['桃園國際機場 (TPE)','台北松山機場 (TSA)','台中國際機場 (RMQ)','高雄國際機場 (KHH)'],cities:['台北市','新北市','桃園市','台中市','高雄市'],threshold:'刷全額國際機票或團費80%以上',conditions:'限定區域免費單程接或送',howTo:'至滙豐官網/App預約'} },
      { id:'dbs-travelworld', bank:'星展銀行', name:'飛行世界之極卡（飛行世界卡系列）', rewardType:'飛行積金（可換哩程，等值估算）', benefitExpiry:'2026-12-31',
        officialUrl:'https://www.dbs.com.tw/', note:'年費較高；哩程價值因兌換方式而異，本工具以1哩約NT$0.34換算。',
        rules:[
          {plan:'國外消費',rate:2.3,cap:null,categories:['海外消費','日本消費'],countries:['OVERSEAS','JP'],conditions:'國外約15元=1哩，無上限'},
          {plan:'一般消費',rate:1.7,cap:null,categories:['*'],countries:['*'],conditions:'國內約20元=1哩，無上限'}
        ],
        lounge:{system:'U.First全球貴賓室',timesPerYear:null,timesLabel:'無限次（可攜伴，依公告）',countries:['*'],airports:[],conditions:'需符合消費門檻，依銀行公告',howTo:'申請U.First電子卡，出示QR Code、護照與登機證'},
        transfer:{timesPerYear:4,airports:['桃園國際機場 (TPE)','台北松山機場 (TSA)','台中國際機場 (RMQ)','高雄國際機場 (KHH)'],cities:['台北市','新北市','桃園市','台中市','高雄市'],threshold:'依銀行公告之消費門檻',conditions:'限定區域免費單程接或送',howTo:'至星展官網/App預約'} }
    ]
  };
  root.CARD_DATA = DATA;
  if (typeof module !== 'undefined' && module.exports) module.exports = DATA;
})(typeof window !== 'undefined' ? window : globalThis);
