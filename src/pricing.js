export const PLANS = [
  {
    code: 'A',
    key: 'planA',
    name: '方案 A｜精緻深層洗',
    badge: '徹底洗淨',
    desc: '泡沫預洗 + 柏油/鐵粉深層拔除 + 細節刷洗 + 中性洗車精清潔'
  },
  {
    code: 'B',
    key: 'planB',
    name: '方案 B｜溫和維護鍍膜',
    badge: 'CP值首選',
    desc: '全程避開強效溶劑，中性洗淨 + 德國 SONAX CSC 陶瓷鍍膜維護（適合已鍍膜/包膜車）'
  },
  {
    code: 'C',
    key: 'planC',
    name: '方案 C｜全套深層陶瓷鍍膜',
    badge: '最多人選',
    desc: '泡沫預洗 + 柏油/鐵粉拔除 + 全車脫脂 + 德國 SONAX CSC 陶瓷鍍膜（官方防護達 4 個月）'
  }
]

export const ADDONS = [
  {
    code: 'plastic',
    key: 'addonPlastic',
    name: '全車塑料件深度還原養護',
    desc: '適用防刮輪弧、腳踏板、內裝、排氣管防燙蓋日曬白化還原',
    motorcycleOnly: false
  },
  {
    code: 'helmet',
    key: 'addonHelmet',
    name: '安全帽「外殼烤漆面」清潔＋鍍膜',
    desc: '避開鏡片保護原廠塗層，提升抗污亮度（機車專屬加購）',
    motorcycleOnly: true
  }
]

export const BOOKING_STATUSES = ['待確認', '已確認', '已完成', '已取消']

export const OPTION_SHEET_SCHEMAS = {
  '選項-縣市區': {
    label: '縣市區',
    hasHeader: false,
    columns: ['縣市', '區域'],
    hint: '無標題列，第 1 列即為資料，供會員下拉選單使用'
  },
  '選項-預約地點': {
    label: '預約地點',
    hasHeader: false,
    columns: ['店名', '地址'],
    hint: '無標題列，第 1 列即為資料，供預約洗車場選單使用'
  },
  '選項-車型價目表': {
    label: '車型價目表',
    hasHeader: true,
    columns: ['車型', '類別', '常見代表車款', '方案A_精緻深層洗', '方案B_溫和維護鍍膜', '方案C_全套深層陶瓷鍍膜', '加購_全車塑料件還原', '加購_安全帽清潔鍍膜', '預估工時(A/B/C分)', '備註'],
    hint: '含標題列，修改價格後前端會即時套用新報價'
  },
  '選項-預約時段': {
    label: '預約時段',
    hasHeader: true,
    columns: ['上/下午', '時段'],
    hint: '含標題列，格式如「上午 / 0900-1100」、「下午 / 1300-1500」'
  },
  '系統設定': {
    label: '系統設定',
    hasHeader: true,
    columns: ['設定鍵', '設定值', '說明'],
    hint: 'ADMIN_LINE_IDS 可填多組 LINE_ID（英文逗號分隔）；CLOSED_DATES 填 YYYY-MM-DD'
  }
}

export function formatSlotDisplay(timeRange) {
  const raw = String(timeRange || '').trim()
  const match = raw.match(/^(\d{2})(\d{2})-(\d{2})(\d{2})$/)
  if (!match) return raw
  return `${match[1]}:${match[2]}-${match[3]}:${match[4]}`
}

export function calculatePrice(priceItem, planCode, selectedAddons = []) {
  if (!priceItem) {
    return { basePrice: 0, addonPrice: 0, total: 0, validAddons: [] }
  }
  const plan = PLANS.find((p) => p.code === planCode)
  if (!plan) {
    return { basePrice: 0, addonPrice: 0, total: 0, validAddons: [] }
  }
  const basePrice = Number(priceItem[plan.key]) || 0
  const isMotorcycle = priceItem.category === '機車'
  let addonPrice = 0
  const validAddons = []

  for (const addon of ADDONS) {
    if (!selectedAddons.includes(addon.code)) continue
    if (addon.motorcycleOnly && !isMotorcycle) continue
    const amount = Number(priceItem[addon.key]) || 0
    if (amount > 0) {
      addonPrice += amount
      validAddons.push({ ...addon, price: amount })
    }
  }

  return {
    basePrice,
    addonPrice,
    total: basePrice + addonPrice,
    validAddons
  }
}

export function isDateClosed(dateStr, closedDates = []) {
  if (!dateStr) return false
  return closedDates.includes(String(dateStr).trim())
}

export function isSlotBooked(dateStr, slotKey, bookedSlotKeys = []) {
  if (!dateStr || !slotKey) return false
  return bookedSlotKeys.includes(`${dateStr}|${slotKey}`)
}

export function extractTrafficSource(searchString = '') {
  const params = new URLSearchParams(searchString)
  const utmSource = params.get('utm_source')
  const utmCampaign = params.get('utm_campaign')
  if (utmSource && utmCampaign) return `${utmSource}/${utmCampaign}`
  if (utmSource) return utmSource
  const ref = params.get('ref')
  if (ref) return ref
  return ''
}

export function validateBookingInput(input) {
  const errors = []
  if (!input.carType) errors.push('請選擇車型')
  if (!input.planCode) errors.push('請選擇服務方案')
  if (!input.date) errors.push('請選擇預約日期')
  if (!input.slot) errors.push('請選擇預約時段')
  if (!input.location) errors.push('請選擇預約洗車場地點')
  if (!String(input.name || '').trim()) errors.push('請填寫聯絡姓名')
  if (!String(input.phone || '').trim()) errors.push('請填寫聯絡電話')
  if (!String(input.plate || '').trim()) errors.push('請填寫車牌號碼')
  return errors
}
