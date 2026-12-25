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

export const BOOKING_STATUSES = ['待確認', '已確認', '施作中', '已完成', '已取消']

export const OPERATOR_EDITABLE_STATUSES = ['已確認', '施作中', '已完成', '已取消']

export const OPTION_SHEET_SCHEMAS = {
  '選項-縣市區': {
    label: '縣市區',
    hasHeader: true,
    columns: ['縣市', '區'],
    hint: '含標題列，供會員所在縣市區下拉選單使用'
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
    hint: 'ADMIN_LINE_IDS 設管理者（不可接單）；OPERATOR_LINE_IDS 設經營者（格式：LINE_ID:顯示名稱，多位用逗號分隔）'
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

export function parseOperatorsConfig(raw = '') {
  return String(raw || '')
    .split(/[,，]/)
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const idx = entry.indexOf(':')
      if (idx === -1) return { lineId: entry, alias: '' }
      return {
        lineId: entry.slice(0, idx).trim(),
        alias: entry.slice(idx + 1).trim()
      }
    })
    .filter((item) => item.lineId)
}

export function maskCustomerName(name) {
  const clean = String(name || '').trim()
  if (!clean) return '匿名車主'
  return `${clean.charAt(0)}**`
}

export function validateReviewInput(input = {}) {
  const errors = []
  const att = Number(input.ratingAttitude)
  const qual = Number(input.ratingQuality)
  if (!Number.isInteger(att) || att < 1 || att > 5) {
    errors.push('請為「服務態度」選擇 1 到 5 顆星')
  }
  if (!Number.isInteger(qual) || qual < 1 || qual > 5) {
    errors.push('請為「施工品質」選擇 1 到 5 顆星')
  }
  return errors
}

function round1(val) {
  return Math.round(val * 10) / 10
}

export function computeOperatorStats(bookings = [], operatorList = []) {
  const map = {}

  for (const op of operatorList) {
    if (!op.lineId) continue
    map[op.lineId] = {
      operatorId: op.lineId,
      operatorName: op.alias || op.lineId.slice(0, 8),
      acceptedCount: 0,
      completedCount: 0,
      reviewCount: 0,
      sumAttitude: 0,
      sumQuality: 0,
      recentReviews: []
    }
  }

  for (const b of bookings) {
    if (!b.operatorId) continue
    if (!map[b.operatorId]) {
      map[b.operatorId] = {
        operatorId: b.operatorId,
        operatorName: b.operatorName || b.operatorId.slice(0, 8),
        acceptedCount: 0,
        completedCount: 0,
        reviewCount: 0,
        sumAttitude: 0,
        sumQuality: 0,
        recentReviews: []
      }
    }
    const stat = map[b.operatorId]
    if (b.operatorName) stat.operatorName = b.operatorName
    if (b.status !== '已取消') stat.acceptedCount++
    if (b.status === '已完成') stat.completedCount++

    const att = Number(b.ratingAttitude)
    const qual = Number(b.ratingQuality)
    if (att >= 1 && qual >= 1) {
      stat.reviewCount++
      stat.sumAttitude += att
      stat.sumQuality += qual
      stat.recentReviews.push({
        customer: maskCustomerName(b.name),
        date: b.date || '',
        carType: b.carType || '',
        plan: b.plan || '',
        ratingAttitude: att,
        ratingQuality: qual,
        comment: b.reviewComment || '',
        reviewedAt: b.reviewedAt || ''
      })
    }
  }

  return Object.values(map)
    .map((s) => {
      const avgAttitude = s.reviewCount > 0 ? round1(s.sumAttitude / s.reviewCount) : 0
      const avgQuality = s.reviewCount > 0 ? round1(s.sumQuality / s.reviewCount) : 0
      const avgOverall = s.reviewCount > 0 ? round1((avgAttitude + avgQuality) / 2) : 0
      s.recentReviews.sort((a, b) => String(b.reviewedAt).localeCompare(String(a.reviewedAt)))
      return {
        operatorId: s.operatorId,
        operatorName: s.operatorName,
        acceptedCount: s.acceptedCount,
        completedCount: s.completedCount,
        reviewCount: s.reviewCount,
        avgAttitude,
        avgQuality,
        avgOverall,
        recentReviews: s.recentReviews.slice(0, 10)
      }
    })
    .sort((a, b) => {
      if (b.avgOverall !== a.avgOverall) return b.avgOverall - a.avgOverall
      return b.completedCount - a.completedCount
    })
}
