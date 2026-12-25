export const INITIAL_MOCK_DATA = {
  districts: [
    { city: '高雄市', district: '楠梓區', label: '高雄市楠梓區' },
    { city: '高雄市', district: '橋頭區', label: '高雄市橋頭區' }
  ],
  locations: [
    { name: '威帥KC自助洗車中心', address: '高雄市楠梓區大學十街123-19號' },
    { name: '洗樂園自助洗車（旗艦店）', address: '高雄市楠梓區大學二十街88號' },
    { name: '清新投幣式自助洗車', address: '高雄市楠梓區大學東路56號' },
    { name: '創新自助洗車', address: '高雄市楠梓區創新路638-644號' },
    { name: '佳盈投幣式洗車', address: '高雄市楠梓區創新路792號' },
    { name: '輛晶晶自助洗車', address: '高雄市楠梓區楠梓新路122號' },
    { name: '德育匠洗自助洗車', address: '高雄市楠梓區學專路550-18號' },
    { name: '佳洋投幣式洗車', address: '高雄市楠梓區藍田路411號' },
    { name: '金峰自助洗車楠梓店', address: '高雄市楠梓區藍田路段（藍田東段0180地號）' },
    { name: '車吧Bar 自助洗車', address: '高雄市橋頭區公園路19號' },
    { name: 'CEO自助洗車', address: '高雄市橋頭區甲樹路151號' },
    { name: '洗樂園自助洗車（橋頭店）', address: '高雄市橋頭區甲樹路945號旁' },
    { name: '老婆大人自助洗車（橋新站）', address: '高雄市橋頭區橋新六路與橋新七路交叉口附近' },
    { name: '洗洋洋自助洗車', address: '高雄市橋頭區橋新六路與橋新十路交叉口' }
  ],
  priceTable: [
    { carType: '輕型／白牌速克達（含電動機車）', category: '機車', examples: 'Gogoro、勁戰、JET、DRG、迪爵、Many', planA: 550, planB: 790, planC: 990, addonPlastic: 150, addonHelmet: 100, duration: '40-45 / 50-55 / 80', note: '圖表原價（白牌速克達）' },
    { carType: '白牌檔車', category: '機車', examples: 'R15、CB150R、MSX、野狼、小阿魯', planA: 650, planB: 890, planC: 1090, addonPlastic: 150, addonHelmet: 100, duration: '45-55 / 55-65 / 90', note: '延伸規劃（引擎/細節較多）' },
    { carType: '黃牌重機', category: '機車', examples: 'XMAX、FORZA 350、R3、CB350、忍400', planA: 790, planB: 1090, planC: 1390, addonPlastic: 200, addonHelmet: 100, duration: '55-65 / 65-75 / 100', note: '延伸規劃（251-550cc）' },
    { carType: '紅牌重機', category: '機車', examples: 'TMAX、CB650R、Z900、哈雷、Gold Wing', planA: 890, planB: 1290, planC: 1690, addonPlastic: 250, addonHelmet: 100, duration: '60-75 / 75-90 / 110', note: '延伸規劃（551cc以上）' },
    { carType: '微型車／迷你掀背車', category: '汽車', examples: 'Smart、MINI Cooper、Picanto、Ignis', planA: 990, planB: 1490, planC: 1990, addonPlastic: 300, addonHelmet: 0, duration: '70-80 / 85-95 / 120-135', note: '同圖表轎車底價（含到點與洗車費）' },
    { carType: '小型轎車／五門掀背車', category: '汽車', examples: 'Yaris、Vios、Fit、Swift、Mazda 2、March', planA: 990, planB: 1490, planC: 1990, addonPlastic: 300, addonHelmet: 0, duration: '70-90 / 90-100 / 120-150', note: '圖表原價（轎車）' },
    { carType: '中型轎車／四門房車', category: '汽車', examples: 'Altis、Civic、Mazda 3、Focus、Model 3、C-Class、GR86', planA: 990, planB: 1490, planC: 1990, addonPlastic: 300, addonHelmet: 0, duration: '70-90 / 90-100 / 120-150', note: '圖表原價（轎車）' },
    { carType: '大型轎車／旅行車', category: '汽車', examples: 'Camry、E/S-Class、BMW 5/7系列、Octavia Combi、Mazda 6 Wagon', planA: 1090, planB: 1590, planC: 2190, addonPlastic: 300, addonHelmet: 0, duration: '80-95 / 95-110 / 130-150', note: '延伸規劃（長車身/五門尾門）' },
    { carType: '小型休旅車（CUV）', category: '汽車', examples: 'Corolla Cross、HR-V、Kicks、Yaris Cross、CX-30、Jimny', planA: 1190, planB: 1690, planC: 2190, addonPlastic: 300, addonHelmet: 0, duration: '80-95 / 95-110 / 130-150', note: '延伸規劃（介於轎車與休旅車）' },
    { carType: '中型休旅車（5人座 SUV）', category: '汽車', examples: 'RAV4、CR-V、Model Y、CX-5、Tucson L、NX、GLC', planA: 1290, planB: 1790, planC: 2390, addonPlastic: 300, addonHelmet: 0, duration: '70-90 / 90-100 / 120-150', note: '圖表原價（休旅車）' },
    { carType: '大型休旅車（7人座 SUV）', category: '汽車', examples: 'Santa Fe、CX-90、X5/X7、GLE/GLS、Cayenne、Model X', planA: 1490, planB: 1990, planC: 2690, addonPlastic: 350, addonHelmet: 0, duration: '90-110 / 110-125 / 150-170', note: '延伸規劃（7人座高車身）' },
    { carType: '大型商務車／MPV／廂型車', category: '汽車', examples: 'Alphard、Sienna、Carnival、Odyssey、VW T6/T7', planA: 1690, planB: 2290, planC: 2990, addonPlastic: 400, addonHelmet: 0, duration: '100-120 / 120-140 / 160-180', note: '延伸規劃（保母車/高頂廂型車）' },
    { carType: '皮卡／商用貨車', category: '汽車', examples: 'Ford Ranger、Hilux、Town Ace、得利卡、菱利', planA: 1790, planB: 2390, planC: 3190, addonPlastic: 450, addonHelmet: 0, duration: '100-120 / 120-140 / 160-180', note: '延伸規劃（貨斗/大面積防刮塑料）' }
  ],
  slots: [
    { period: '上午', timeRange: '0900-1100', key: '上午 0900-1100' },
    { period: '下午', timeRange: '1300-1500', key: '下午 1300-1500' },
    { period: '下午', timeRange: '1500-1700', key: '下午 1500-1700' }
  ],
  publicSettings: {
    shopName: '晶X5 預約到點鍍膜',
    serviceArea: '高雄楠梓／橋頭（免車馬費・已含投幣洗車費）',
    facebookUrl: 'https://www.facebook.com/',
    closedDates: [],
    metaPixelId: ''
  },
  operatorStats: []
}

export const INITIAL_DEMO_STATE = {
  role: 'member', // 'guest' | 'member' | 'operator' | 'admin'
  members: [
    {
      lineId: 'U_DEMO_MEMBER_01',
      name: '王小明',
      district: '高雄市楠梓區',
      phone: '0912-345-678',
      plate: 'ABC-1234',
      carType: '中型轎車／四門房車',
      note: '希望輪框跟前保桿蚊蟲特別加強，謝謝！',
      createdAt: '2026-12-20 10:15:00'
    }
  ],
  vehicles: [
    { id: 'V_DEMO_1', lineId: 'U_DEMO_MEMBER_01', plate: 'ABC-1234', carType: '中型轎車／四門房車', note: '白色車漆', createdAt: '2026-12-20 10:15:00' },
    { id: 'V_DEMO_2', lineId: 'U_DEMO_MEMBER_01', plate: 'MKA-8899', carType: '輕型／白牌速克達（含電動機車）', note: '有裝手機架', createdAt: '2026-12-21 15:20:00' }
  ],
  bookings: [
    {
      id: 'S5-DEMO-003',
      lineId: 'U_DEMO_MEMBER_01',
      name: '王小明',
      phone: '0912-345-678',
      date: '2026-12-30',
      slot: '下午 1500-1700',
      location: '佳洋投幣式洗車',
      plate: 'ABC-1234',
      carType: '中型轎車／四門房車',
      plan: '方案A｜精緻深層洗',
      addons: '',
      amount: 990,
      status: '待確認',
      customerNote: '前保桿蚊蟲較多，麻煩加強',
      serviceNote: '',
      source: 'fb_ad',
      createdAt: '2026-12-25 09:30:00',
      operatorId: '',
      operatorName: '',
      acceptedAt: '',
      ratingAttitude: 0,
      ratingQuality: 0,
      reviewComment: '',
      reviewedAt: ''
    },
    {
      id: 'S5-DEMO-001',
      lineId: 'U_DEMO_MEMBER_01',
      name: '王小明',
      phone: '0912-345-678',
      date: '2026-12-28',
      slot: '上午 0900-1100',
      location: '威帥KC自助洗車中心',
      plate: 'ABC-1234',
      carType: '中型轎車／四門房車',
      plan: '方案C｜全套深層陶瓷鍍膜',
      addons: '',
      amount: 1990,
      status: '已確認',
      customerNote: '希望輪框特別刷洗',
      serviceNote: '已確認接單，現場見！',
      source: 'fb_ad',
      createdAt: '2026-12-24 20:00:00',
      operatorId: 'U_DEMO_OPERATOR_01',
      operatorName: '蕭B師傅',
      acceptedAt: '2026-12-24 20:10:00',
      ratingAttitude: 0,
      ratingQuality: 0,
      reviewComment: '',
      reviewedAt: ''
    },
    {
      id: 'S5-DEMO-004',
      lineId: 'U_DEMO_MEMBER_01',
      name: '王小明',
      phone: '0912-345-678',
      date: '2026-12-18',
      slot: '下午 1300-1500',
      location: '洗樂園自助洗車（旗艦店）',
      plate: 'ABC-1234',
      carType: '中型轎車／四門房車',
      plan: '方案B｜溫和維護鍍膜',
      addons: '全車塑料件深度還原養護',
      amount: 1790,
      status: '已完成',
      customerNote: '',
      serviceNote: '已完成中性清潔與 SONAX CSC 維護鍍膜。',
      source: 'line_menu',
      createdAt: '2026-12-15 11:00:00',
      operatorId: 'U_DEMO_OPERATOR_02',
      operatorName: '阿明師傅',
      acceptedAt: '2026-12-15 11:30:00',
      ratingAttitude: 0,
      ratingQuality: 0,
      reviewComment: '',
      reviewedAt: ''
    },
    {
      id: 'S5-DEMO-002',
      lineId: 'U_DEMO_MEMBER_01',
      name: '王小明',
      phone: '0912-345-678',
      date: '2026-12-10',
      slot: '下午 1300-1500',
      location: 'CEO自助洗車',
      plate: 'MKA-8899',
      carType: '輕型／白牌速克達（含電動機車）',
      plan: '方案B｜溫和維護鍍膜',
      addons: '安全帽外殼烤漆面清潔+鍍膜',
      amount: 890,
      status: '已完成',
      customerNote: '排氣管防燙蓋有點白化',
      serviceNote: '已完成中性清洗與 SONAX CSC 維護，建議下次加購塑料件還原。',
      source: 'line_menu',
      createdAt: '2026-12-08 09:30:00',
      operatorId: 'U_DEMO_OPERATOR_01',
      operatorName: '蕭B師傅',
      acceptedAt: '2026-12-08 10:00:00',
      ratingAttitude: 5,
      ratingQuality: 5,
      reviewComment: '洗得非常細心，安全帽鍍完像新的一樣，準時又親切！',
      reviewedAt: '2026-12-10 18:20:00'
    }
  ],
  messages: [
    {
      id: 'M_DEMO_1',
      lineId: 'U_DEMO_MEMBER_01',
      name: '王小明',
      sender: '會員',
      content: '請問週末下雨的話，可以免費改期嗎？',
      read: 'Y',
      createdAt: '2026-12-24 20:05:00'
    },
    {
      id: 'R_DEMO_1',
      lineId: 'U_DEMO_MEMBER_01',
      name: '王小明',
      sender: '管理員',
      content: '可以的！如遇雨天我們會提前兩小時通知並協助免費改期。',
      read: 'Y',
      createdAt: '2026-12-24 20:12:00'
    }
  ],
  optionSheets: {
    '選項-縣市區': [
      ['縣市', '區'],
      ...INITIAL_MOCK_DATA.districts.map((d) => [d.city, d.district])
    ],
    '選項-預約地點': INITIAL_MOCK_DATA.locations.map((l) => [l.name, l.address]),
    '選項-車型價目表': [
      ['車型', '類別', '常見代表車款', '方案A_精緻深層洗', '方案B_溫和維護鍍膜', '方案C_全套深層陶瓷鍍膜', '加購_全車塑料件還原', '加購_安全帽清潔鍍膜', '預估工時(A/B/C分)', '備註'],
      ...INITIAL_MOCK_DATA.priceTable.map((p) => [
        p.carType,
        p.category,
        p.examples,
        p.planA,
        p.planB,
        p.planC,
        p.addonPlastic,
        p.addonHelmet || '',
        p.duration,
        p.note
      ])
    ],
    '選項-預約時段': [
      ['上/下午', '時段'],
      ...INITIAL_MOCK_DATA.slots.map((s) => [s.period, s.timeRange])
    ],
    '系統設定': [
      ['設定鍵', '設定值', '說明'],
      ['ADMIN_LINE_IDS', 'U_DEMO_ADMIN_01', '管理員 LINE_ID 清單（多位用英文逗號分隔）'],
      ['FACEBOOK_URL', 'https://www.facebook.com/', '施工實績 Facebook 粉專或相簿網址'],
      ['SHOP_NAME', '晶X5 預約到點鍍膜', '品牌名稱'],
      ['SERVICE_AREA', '高雄楠梓／橋頭（免車馬費・已含投幣洗車費）', '服務範圍說明'],
      ['CLOSED_DATES', '', '公休日（YYYY-MM-DD，多日用英文逗號分隔）'],
      ['NOTIFY_EMAIL', '', '新預約與新留言通知 Email（不消耗 LINE 額度）'],
      ['META_PIXEL_ID', '', 'Meta Pixel ID（FB/IG 廣告轉換追蹤用）'],
      ['OPERATOR_LINE_IDS', 'U_DEMO_OPERATOR_01:蕭B師傅,U_DEMO_OPERATOR_02:阿明師傅', '經營者 LINE_ID 清單（格式：LINE_ID 或 LINE_ID:顯示名稱，多位用英文逗號分隔，僅經營者可接單）']
    ]
  }
}
