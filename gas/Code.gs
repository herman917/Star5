/**
 * 晶X5 預約到點鍍膜（Star5）Google Apps Script 後端 API（v2 三角色 + 評價系統）
 * 綁定試算表：1Cs6A2KzhsqGpTkfCUYdCfA4o-4KHSmSOO9LQToKgIlM
 *
 * 角色說明：
 * - 使用者（會員）：預約、查看紀錄、傳訊、完工後評分評論（服務態度＋施工品質）
 * - 經營者（OPERATOR_LINE_IDS）：查看所有訂單、確認接單、更新施工進度與服務紀錄、回覆留言
 * - 管理者（ADMIN_LINE_IDS）：編輯選項與系統設定、唯讀監控訂單與經營者評價、回覆留言（不可接單）
 *
 * 更新部署方式（不更換既有 /exec 網址）：
 * 1. 於試算表上方選單「擴充功能 → Apps Script」覆蓋貼上此檔內容並存檔
 * 2. 點「部署 → 管理部署作業 → 編輯（鉛筆圖示）→ 版本選『建立新版本』→ 部署」
 */

const SPREADSHEET_ID = '1Cs6A2KzhsqGpTkfCUYdCfA4o-4KHSmSOO9LQToKgIlM'

const SHEETS = {
  MEMBERS: '會員資料',
  VEHICLES: '會員車輛',
  BOOKINGS: '預約及服務紀錄',
  MESSAGES: '會員傳訊',
  DISTRICTS: '選項-縣市區',
  PRICES: '選項-車型價目表',
  LOCATIONS: '選項-預約地點',
  SLOTS: '選項-預約時段',
  SETTINGS: '系統設定'
}

const OPTION_SCHEMAS = {
  [SHEETS.DISTRICTS]: { hasHeader: true, colCount: 2 },
  [SHEETS.LOCATIONS]: { hasHeader: false, colCount: 2 },
  [SHEETS.PRICES]: { hasHeader: true, colCount: 10 },
  [SHEETS.SLOTS]: { hasHeader: true, colCount: 2 },
  [SHEETS.SETTINGS]: { hasHeader: true, colCount: 3 }
}

const PLAN_LABELS = {
  A: '方案A｜精緻深層洗',
  B: '方案B｜溫和維護鍍膜',
  C: '方案C｜全套深層陶瓷鍍膜'
}

const ADDON_LABELS = {
  plastic: '全車塑料件深度還原養護',
  helmet: '安全帽外殼烤漆面清潔+鍍膜'
}

const OPERATOR_EDITABLE_STATUSES = ['已確認', '施作中', '已完成', '已取消']

function jsonOut(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON)
}

function getSS() {
  return SpreadsheetApp.openById(SPREADSHEET_ID)
}

function getSheet(name) {
  const sheet = getSS().getSheetByName(name)
  if (!sheet) {
    throw new Error('找不到工作表：' + name)
  }
  return sheet
}

function readRawRows(sheetName) {
  const sheet = getSheet(sheetName)
  const lastRow = sheet.getLastRow()
  const lastCol = sheet.getLastColumn()
  if (lastRow === 0 || lastCol === 0) return []
  return sheet.getRange(1, 1, lastRow, lastCol).getDisplayValues()
}

function readTableObjects(sheetName) {
  const rows = readRawRows(sheetName)
  if (rows.length <= 1) return []
  const headers = rows[0].map((h) => String(h).trim())
  const result = []
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i]
    if (row.every((cell) => String(cell).trim() === '')) continue
    const obj = { _rowIndex: i + 1 }
    headers.forEach((h, idx) => {
      if (h) obj[h] = row[idx] !== undefined ? String(row[idx]).trim() : ''
    })
    result.push(obj)
  }
  return result
}

function nowString() {
  return Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd HH:mm:ss')
}

function normalizeSlotKey(period, timeRange) {
  return (String(period || '').trim() + ' ' + String(timeRange || '').trim()).trim()
}

function toNumber(value) {
  const num = Number(String(value || '').replace(/[^\d.-]/g, ''))
  return Number.isFinite(num) ? num : 0
}

function preservePhoneText(phone) {
  const clean = String(phone || '').trim()
  if (clean && /^0/.test(clean)) return "'" + clean
  return clean
}

function maskCustomerName(name) {
  const clean = String(name || '').trim()
  if (!clean) return '匿名車主'
  return clean.charAt(0) + '**'
}

function getSettingsMap() {
  const rows = readTableObjects(SHEETS.SETTINGS)
  const map = {}
  rows.forEach((r) => {
    const key = r['設定鍵']
    if (key) map[key] = r['設定值'] || ''
  })
  return map
}

function getAdminIds(settings) {
  return String(settings.ADMIN_LINE_IDS || '')
    .split(/[,，]/)
    .map((s) => s.trim())
    .filter(Boolean)
}

function parseOperators(raw) {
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

function formatBooking(b) {
  return {
    id: b['預約單號'] || '',
    lineId: b['LINE_ID'] || '',
    name: b['姓名'] || '',
    phone: b['聯絡電話'] || '',
    date: b['預約日期'] || '',
    slot: b['預約時段'] || '',
    location: b['預約地點'] || '',
    plate: b['車牌'] || '',
    carType: b['車型'] || '',
    plan: b['主方案'] || '',
    addons: b['加購項目'] || '',
    amount: toNumber(b['預估金額']),
    status: b['狀態'] || '待確認',
    customerNote: b['客戶備註'] || '',
    serviceNote: b['服務紀錄'] || '',
    source: b['流量來源'] || '',
    createdAt: b['建立時間'] || '',
    operatorId: b['經營者LINE_ID'] || '',
    operatorName: b['經營者名稱'] || '',
    acceptedAt: b['接單時間'] || '',
    ratingAttitude: toNumber(b['服務態度評分']),
    ratingQuality: toNumber(b['施工品質評分']),
    reviewComment: b['客戶評論'] || '',
    reviewedAt: b['評論時間'] || ''
  }
}

function formatMessage(m) {
  return {
    id: m['訊息ID'] || '',
    lineId: m['LINE_ID'] || '',
    name: m['姓名'] || '',
    sender: m['發送者'] || '',
    content: m['內容'] || '',
    read: m['已讀'] || 'N',
    createdAt: m['時間'] || ''
  }
}

function round1(value) {
  return Math.round(value * 10) / 10
}

function buildOperatorStats(formattedBookings, settings) {
  const operatorList = parseOperators(settings.OPERATOR_LINE_IDS)
  const map = {}

  operatorList.forEach((op) => {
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
  })

  formattedBookings.forEach((b) => {
    if (!b.operatorId) return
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

    if (b.ratingAttitude >= 1 && b.ratingQuality >= 1) {
      stat.reviewCount++
      stat.sumAttitude += b.ratingAttitude
      stat.sumQuality += b.ratingQuality
      stat.recentReviews.push({
        customer: maskCustomerName(b.name),
        date: b.date,
        carType: b.carType,
        plan: b.plan,
        ratingAttitude: b.ratingAttitude,
        ratingQuality: b.ratingQuality,
        comment: b.reviewComment || '',
        reviewedAt: b.reviewedAt || ''
      })
    }
  })

  return Object.keys(map)
    .map((key) => {
      const s = map[key]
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

function getPublicBootstrap() {
  const districtRows = readRawRows(SHEETS.DISTRICTS).filter((r) => {
    const c = String(r[0] || '').trim()
    const d = String(r[1] || '').trim()
    return (c || d) && !(c === '縣市' && (d === '區' || d === '區域'))
  })
  const districts = districtRows.map((r) => ({
    city: String(r[0] || '').trim(),
    district: String(r[1] || '').trim(),
    label: (String(r[0] || '').trim() + String(r[1] || '').trim()).trim()
  }))

  const locationRows = readRawRows(SHEETS.LOCATIONS).filter((r) => r[0] || r[1])
  const locations = locationRows.map((r) => ({
    name: String(r[0] || '').trim(),
    address: String(r[1] || '').trim()
  }))

  const priceObjs = readTableObjects(SHEETS.PRICES)
  const priceTable = priceObjs.map((r) => ({
    carType: r['車型'] || '',
    category: r['類別'] || '',
    examples: r['常見代表車款'] || '',
    planA: toNumber(r['方案A_精緻深層洗']),
    planB: toNumber(r['方案B_溫和維護鍍膜']),
    planC: toNumber(r['方案C_全套深層陶瓷鍍膜']),
    addonPlastic: toNumber(r['加購_全車塑料件還原']),
    addonHelmet: toNumber(r['加購_安全帽清潔鍍膜']),
    duration: r['預估工時(A/B/C分)'] || '',
    note: r['備註'] || ''
  }))

  const slotObjs = readTableObjects(SHEETS.SLOTS)
  const slots = slotObjs
    .map((r) => {
      const period = r['上/下午'] || ''
      const timeRange = r['時段'] || ''
      const key = normalizeSlotKey(period, timeRange)
      return { period, timeRange, key }
    })
    .filter((s) => s.timeRange)

  const settings = getSettingsMap()
  const closedDates = String(settings.CLOSED_DATES || '')
    .split(/[,，]/)
    .map((s) => s.trim())
    .filter(Boolean)

  const formattedBookings = readTableObjects(SHEETS.BOOKINGS).map(formatBooking)
  const todayStr = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd')
  const bookedSlotKeys = []
  formattedBookings.forEach((b) => {
    if (!b.date || !b.slot || b.date < todayStr) return
    if (b.status !== '已取消') {
      bookedSlotKeys.push(b.date + '|' + b.slot)
    }
  })

  return {
    districts,
    locations,
    priceTable,
    slots,
    bookedSlotKeys: Array.from(new Set(bookedSlotKeys)),
    operatorStats: buildOperatorStats(formattedBookings, settings),
    publicSettings: {
      shopName: settings.SHOP_NAME || '晶X5 預約到點鍍膜',
      serviceArea: settings.SERVICE_AREA || '高雄楠梓／橋頭（免車馬費・已含投幣洗車費）',
      facebookUrl: settings.FACEBOOK_URL || 'https://www.facebook.com/',
      closedDates,
      metaPixelId: settings.META_PIXEL_ID || ''
    }
  }
}

function verifyLineToken(accessToken) {
  if (!accessToken) {
    throw new Error('缺少 LINE 授權憑證，請重新登入')
  }
  const resp = UrlFetchApp.fetch('https://api.line.me/v2/profile', {
    method: 'get',
    headers: { Authorization: 'Bearer ' + accessToken },
    muteHttpExceptions: true
  })
  if (resp.getResponseCode() !== 200) {
    throw new Error('LINE 登入已過期，請重新整理頁面')
  }
  const data = JSON.parse(resp.getContentText())
  if (!data.userId) {
    throw new Error('無法取得 LINE_ID')
  }
  return {
    userId: String(data.userId),
    displayName: String(data.displayName || ''),
    pictureUrl: String(data.pictureUrl || '')
  }
}

function getMemberByLineId(lineId) {
  const rows = readTableObjects(SHEETS.MEMBERS)
  return rows.find((r) => r['LINE_ID'] === lineId) || null
}

function getVehiclesByLineId(lineId) {
  return readTableObjects(SHEETS.VEHICLES)
    .filter((v) => v['LINE_ID'] === lineId)
    .map((v) => ({
      id: v['車輛ID'] || '',
      lineId: v['LINE_ID'] || '',
      plate: v['車牌'] || '',
      carType: v['車型'] || '',
      note: v['車輛備註'] || '',
      createdAt: v['建立時間'] || ''
    }))
}

function calculateBookingPrice(carType, planCode, addons) {
  const prices = readTableObjects(SHEETS.PRICES)
  const item = prices.find((r) => r['車型'] === carType)
  if (!item) {
    throw new Error('找不到對應車型的價目：' + carType)
  }
  const baseMap = {
    A: toNumber(item['方案A_精緻深層洗']),
    B: toNumber(item['方案B_溫和維護鍍膜']),
    C: toNumber(item['方案C_全套深層陶瓷鍍膜'])
  }
  if (!baseMap[planCode]) {
    throw new Error('無效的主方案代碼：' + planCode)
  }
  let total = baseMap[planCode]
  const addonList = Array.isArray(addons) ? addons : []
  const validAddonLabels = []
  const isMotorcycle = item['類別'] === '機車'

  if (addonList.indexOf('plastic') !== -1) {
    const p = toNumber(item['加購_全車塑料件還原'])
    if (p > 0) {
      total += p
      validAddonLabels.push(ADDON_LABELS.plastic)
    }
  }
  if (addonList.indexOf('helmet') !== -1 && isMotorcycle) {
    const h = toNumber(item['加購_安全帽清潔鍍膜'])
    if (h > 0) {
      total += h
      validAddonLabels.push(ADDON_LABELS.helmet)
    }
  }
  return {
    planLabel: PLAN_LABELS[planCode],
    addonText: validAddonLabels.join('、'),
    total
  }
}

function upsertMember(lineId, payload) {
  const sheet = getSheet(SHEETS.MEMBERS)
  const headers = ['LINE_ID', '姓名', '縣市區', '聯絡電話', '車牌', '車型', '備註', '建立時間', '更新時間']
  const existing = getMemberByLineId(lineId)
  const now = nowString()

  const phoneVal = payload.phone !== undefined ? preservePhoneText(payload.phone) : (existing ? preservePhoneText(existing['聯絡電話']) : '')

  if (existing) {
    const rowIdx = existing._rowIndex
    const rowValues = [
      lineId,
      payload.name !== undefined ? String(payload.name).trim() : (existing['姓名'] || ''),
      payload.district !== undefined ? String(payload.district).trim() : (existing['縣市區'] || ''),
      phoneVal,
      payload.plate !== undefined ? String(payload.plate).trim().toUpperCase() : (existing['車牌'] || ''),
      payload.carType !== undefined ? String(payload.carType).trim() : (existing['車型'] || ''),
      payload.note !== undefined ? String(payload.note).trim() : (existing['備註'] || ''),
      existing['建立時間'] || now,
      now
    ]
    sheet.getRange(rowIdx, 1, 1, headers.length).setValues([rowValues])
    return rowValues
  }

  const rowValues = [
    lineId,
    String(payload.name || '').trim(),
    String(payload.district || '').trim(),
    phoneVal,
    String(payload.plate || '').trim().toUpperCase(),
    String(payload.carType || '').trim(),
    String(payload.note || '').trim(),
    now,
    now
  ]
  sheet.appendRow(rowValues)
  return rowValues
}

function ensureVehicle(lineId, plate, carType, note) {
  const cleanPlate = String(plate || '').trim().toUpperCase()
  const cleanType = String(carType || '').trim()
  if (!cleanPlate || !cleanType) return null

  const existing = readTableObjects(SHEETS.VEHICLES).find(
    (v) => v['LINE_ID'] === lineId && String(v['車牌'] || '').trim().toUpperCase() === cleanPlate
  )
  if (existing) {
    return {
      id: existing['車輛ID'],
      plate: existing['車牌'],
      carType: existing['車型'],
      note: existing['車輛備註']
    }
  }
  const sheet = getSheet(SHEETS.VEHICLES)
  const id = 'V' + Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyyMMddHHmmss') + Math.floor(Math.random() * 90 + 10)
  const createdAt = nowString()
  sheet.appendRow([id, lineId, cleanPlate, cleanType, String(note || '').trim(), createdAt])
  return { id, lineId, plate: cleanPlate, carType: cleanType, note: String(note || '').trim(), createdAt }
}

function trySendNotifyEmail(subject, body) {
  try {
    const settings = getSettingsMap()
    const email = String(settings.NOTIFY_EMAIL || '').trim()
    if (!email) return
    MailApp.sendEmail({ to: email, subject, body })
  } catch (err) {
    console.warn('MailApp 通知失敗：', err)
  }
}

function doGet(e) {
  try {
    const action = (e && e.parameter && e.parameter.action) || 'bootstrap'
    if (action === 'bootstrap') {
      return jsonOut({ ok: true, data: getPublicBootstrap() })
    }
    return jsonOut({ ok: false, error: '不支援的 GET action：' + action })
  } catch (err) {
    return jsonOut({ ok: false, error: String(err.message || err) })
  }
}

function doPost(e) {
  try {
    const body = e && e.postData && e.postData.contents ? JSON.parse(e.postData.contents) : {}
    const action = body.action || ''

    if (action === 'bootstrap') {
      return jsonOut({ ok: true, data: getPublicBootstrap() })
    }

    const user = verifyLineToken(body.accessToken)
    const settings = getSettingsMap()
    const isAdmin = getAdminIds(settings).indexOf(user.userId) !== -1
    const operators = parseOperators(settings.OPERATOR_LINE_IDS)
    const matchedOp = operators.find((op) => op.lineId === user.userId) || null
    const isOperator = Boolean(matchedOp)
    const memberObj = getMemberByLineId(user.userId)
    const operatorName = matchedOp
      ? (matchedOp.alias || (memberObj && memberObj['姓名']) || user.displayName)
      : ''

    if (action === 'me') {
      const vehicles = getVehiclesByLineId(user.userId)
      const bookings = readTableObjects(SHEETS.BOOKINGS)
        .filter((b) => b['LINE_ID'] === user.userId)
        .map(formatBooking)
        .reverse()
      const messages = readTableObjects(SHEETS.MESSAGES)
        .filter((msg) => msg['LINE_ID'] === user.userId)
        .map(formatMessage)

      return jsonOut({
        ok: true,
        data: {
          user,
          isAdmin,
          isOperator,
          operatorName,
          profile: memberObj
            ? {
              lineId: memberObj['LINE_ID'],
              name: memberObj['姓名'] || user.displayName,
              district: memberObj['縣市區'] || '',
              phone: memberObj['聯絡電話'] || '',
              plate: memberObj['車牌'] || '',
              carType: memberObj['車型'] || '',
              note: memberObj['備註'] || '',
              createdAt: memberObj['建立時間'] || '',
              updatedAt: memberObj['更新時間'] || ''
            }
            : {
              lineId: user.userId,
              name: user.displayName,
              district: '',
              phone: '',
              plate: '',
              carType: '',
              note: ''
            },
          vehicles,
          bookings,
          messages
        }
      })
    }

    if (action === 'saveProfile') {
      const p = body.profile || {}
      const updated = upsertMember(user.userId, {
        name: p.name || user.displayName,
        district: p.district || '',
        phone: p.phone || '',
        plate: p.plate || '',
        carType: p.carType || '',
        note: p.note || ''
      })
      if (p.plate && p.carType) {
        ensureVehicle(user.userId, p.plate, p.carType, '')
      }
      return jsonOut({
        ok: true,
        data: {
          profile: {
            lineId: updated[0],
            name: updated[1],
            district: updated[2],
            phone: String(updated[3]).replace(/^'/, ''),
            plate: updated[4],
            carType: updated[5],
            note: updated[6],
            createdAt: updated[7],
            updatedAt: updated[8]
          },
          vehicles: getVehiclesByLineId(user.userId)
        }
      })
    }

    if (action === 'addVehicle') {
      const v = body.vehicle || {}
      const plate = String(v.plate || '').trim().toUpperCase()
      const carType = String(v.carType || '').trim()
      if (!plate || !carType) {
        return jsonOut({ ok: false, error: '請填寫車牌並選擇車型' })
      }
      const created = ensureVehicle(user.userId, plate, carType, v.note || '')
      return jsonOut({ ok: true, data: { vehicle: created, vehicles: getVehiclesByLineId(user.userId) } })
    }

    if (action === 'deleteVehicle') {
      const vehicleId = String(body.vehicleId || '').trim()
      const sheet = getSheet(SHEETS.VEHICLES)
      const rows = readTableObjects(SHEETS.VEHICLES)
      const target = rows.find((r) => r['車輛ID'] === vehicleId && r['LINE_ID'] === user.userId)
      if (!target) {
        return jsonOut({ ok: false, error: '找不到該車輛或無權刪除' })
      }
      sheet.deleteRow(target._rowIndex)
      return jsonOut({ ok: true, data: { vehicles: getVehiclesByLineId(user.userId) } })
    }

    if (action === 'createBooking') {
      const lock = LockService.getScriptLock()
      lock.waitLock(10000)
      try {
        const b = body.booking || {}
        const date = String(b.date || '').trim()
        const slot = String(b.slot || '').trim()
        const location = String(b.location || '').trim()
        const name = String(b.name || user.displayName || '').trim()
        const phone = String(b.phone || '').trim()
        const district = String(b.district || '').trim()
        const plate = String(b.plate || '').trim().toUpperCase()
        const carType = String(b.carType || '').trim()
        const planCode = String(b.planCode || '').trim()
        const addons = Array.isArray(b.addons) ? b.addons : []
        const customerNote = String(b.customerNote || '').trim()
        const source = String(b.source || 'line_liff').trim()

        if (!date || !slot || !location || !name || !phone || !plate || !carType || !planCode) {
          return jsonOut({ ok: false, error: '預約欄位未填寫完整，請確認後重試' })
        }

        const closedDates = String(settings.CLOSED_DATES || '')
          .split(/[,，]/)
          .map((s) => s.trim())
          .filter(Boolean)
        if (closedDates.indexOf(date) !== -1) {
          return jsonOut({ ok: false, error: '該日期為公休日，請選擇其他日期' })
        }

        const existingConflict = readTableObjects(SHEETS.BOOKINGS).find(
          (row) => row['預約日期'] === date && row['預約時段'] === slot && row['狀態'] !== '已取消'
        )
        if (existingConflict) {
          return jsonOut({ ok: false, error: '該時段剛剛已被預約，請選擇其他時段' })
        }

        const pricing = calculateBookingPrice(carType, planCode, addons)
        const orderId = 'S5-' + Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyyMMdd-HHmmss') + '-' + Math.floor(Math.random() * 90 + 10)
        const createdAt = nowString()

        const bookingRow = [
          orderId,
          user.userId,
          name,
          preservePhoneText(phone),
          date,
          slot,
          location,
          plate,
          carType,
          pricing.planLabel,
          pricing.addonText,
          pricing.total,
          '待確認',
          customerNote,
          '',
          source,
          createdAt,
          '',
          '',
          '',
          '',
          '',
          '',
          ''
        ]
        getSheet(SHEETS.BOOKINGS).appendRow(bookingRow)

        upsertMember(user.userId, { name, district, phone, plate, carType, note: customerNote })
        ensureVehicle(user.userId, plate, carType, '')

        trySendNotifyEmail(
          '【Star5 新預約】' + date + ' ' + slot + ' - ' + name,
          [
            '預約單號：' + orderId,
            '客戶姓名：' + name,
            '聯絡電話：' + phone,
            '預約時間：' + date + ' ' + slot,
            '預約地點：' + location,
            '車牌 / 車型：' + plate + ' / ' + carType,
            '主方案：' + pricing.planLabel,
            '加購項目：' + (pricing.addonText || '無'),
            '預估金額：$' + pricing.total,
            '客戶備註：' + (customerNote || '無'),
            '來源：' + source
          ].join('\n')
        )

        return jsonOut({
          ok: true,
          data: {
            booking: {
              id: orderId,
              lineId: user.userId,
              name,
              phone,
              date,
              slot,
              location,
              plate,
              carType,
              plan: pricing.planLabel,
              addons: pricing.addonText,
              amount: pricing.total,
              status: '待確認',
              customerNote,
              serviceNote: '',
              source,
              createdAt,
              operatorId: '',
              operatorName: '',
              acceptedAt: '',
              ratingAttitude: 0,
              ratingQuality: 0,
              reviewComment: '',
              reviewedAt: ''
            }
          }
        })
      } finally {
        lock.releaseLock()
      }
    }

    if (action === 'cancelMyBooking') {
      const orderId = String(body.bookingId || '').trim()
      const rows = readTableObjects(SHEETS.BOOKINGS)
      const target = rows.find((r) => r['預約單號'] === orderId && r['LINE_ID'] === user.userId)
      if (!target) {
        return jsonOut({ ok: false, error: '找不到該預約紀錄' })
      }
      if (target['狀態'] !== '待確認') {
        return jsonOut({ ok: false, error: '僅「待確認」狀態可自行取消，如需異動請留言給經營者' })
      }
      getSheet(SHEETS.BOOKINGS).getRange(target._rowIndex, 13).setValue('已取消')
      return jsonOut({ ok: true, data: { bookingId: orderId, status: '已取消' } })
    }

    if (action === 'submitReview') {
      const rev = body.review || {}
      const orderId = String(rev.bookingId || '').trim()
      const ratingAttitude = Number(rev.ratingAttitude)
      const ratingQuality = Number(rev.ratingQuality)
      const reviewComment = String(rev.reviewComment || '').trim()

      if (!orderId) return jsonOut({ ok: false, error: '缺少預約單號' })
      if (!Number.isInteger(ratingAttitude) || ratingAttitude < 1 || ratingAttitude > 5) {
        return jsonOut({ ok: false, error: '請為「服務態度」選擇 1 到 5 顆星' })
      }
      if (!Number.isInteger(ratingQuality) || ratingQuality < 1 || ratingQuality > 5) {
        return jsonOut({ ok: false, error: '請為「施工品質」選擇 1 到 5 顆星' })
      }

      const rows = readTableObjects(SHEETS.BOOKINGS)
      const target = rows.find((r) => r['預約單號'] === orderId && r['LINE_ID'] === user.userId)
      if (!target) {
        return jsonOut({ ok: false, error: '找不到該筆預約紀錄' })
      }
      if (target['狀態'] !== '已完成') {
        return jsonOut({ ok: false, error: '僅「已完成」的服務可以進行評論' })
      }
      if (target['評論時間']) {
        return jsonOut({ ok: false, error: '此筆服務已完成評論，感謝您的回饋！' })
      }

      const reviewedAt = nowString()
      getSheet(SHEETS.BOOKINGS)
        .getRange(target._rowIndex, 21, 1, 4)
        .setValues([[ratingAttitude, ratingQuality, reviewComment, reviewedAt]])

      trySendNotifyEmail(
        '【Star5 客戶新評價】' + (target['經營者名稱'] || '未指定') + ' - 態度' + ratingAttitude + '/品質' + ratingQuality,
        [
          '預約單號：' + orderId,
          '負責經營者：' + (target['經營者名稱'] || ''),
          '服務態度：' + ratingAttitude + ' 星',
          '施工品質：' + ratingQuality + ' 星',
          '評論內容：' + (reviewComment || '（未填寫文字）')
        ].join('\n')
      )

      return jsonOut({
        ok: true,
        data: {
          bookingId: orderId,
          ratingAttitude,
          ratingQuality,
          reviewComment,
          reviewedAt
        }
      })
    }

    if (action === 'sendMessage') {
      const content = String(body.content || '').trim()
      if (!content) {
        return jsonOut({ ok: false, error: '訊息內容不能為空' })
      }
      const name = (memberObj && memberObj['姓名']) || user.displayName || '會員'
      const msgId = 'M' + Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyyMMddHHmmss') + Math.floor(Math.random() * 90 + 10)
      const createdAt = nowString()
      getSheet(SHEETS.MESSAGES).appendRow([msgId, user.userId, name, '會員', content, 'N', createdAt])

      trySendNotifyEmail(
        '【Star5 會員留言】' + name,
        '會員：' + name + ' (' + user.userId + ')\n時間：' + createdAt + '\n\n' + content
      )

      return jsonOut({
        ok: true,
        data: {
          message: { id: msgId, lineId: user.userId, name, sender: '會員', content, read: 'N', createdAt }
        }
      })
    }

    // ============ 以下為經營者專用 API（管理者不可接單） ============
    if (action.indexOf('operator') === 0) {
      if (!isOperator) {
        return jsonOut({ ok: false, error: '權限不足：僅經營者可接單與操作施工進度，管理者不可接單' })
      }

      if (action === 'operatorGetAll') {
        const bookings = readTableObjects(SHEETS.BOOKINGS).map(formatBooking).reverse()
        const messages = readTableObjects(SHEETS.MESSAGES).map(formatMessage)
        return jsonOut({
          ok: true,
          data: {
            bookings,
            messages,
            operatorStats: buildOperatorStats(bookings, settings)
          }
        })
      }

      if (action === 'operatorAcceptBooking') {
        const lock = LockService.getScriptLock()
        lock.waitLock(10000)
        try {
          const orderId = String(body.bookingId || '').trim()
          const rows = readTableObjects(SHEETS.BOOKINGS)
          const target = rows.find((r) => r['預約單號'] === orderId)
          if (!target) {
            return jsonOut({ ok: false, error: '找不到預約單號：' + orderId })
          }
          if (target['狀態'] !== '待確認' || target['經營者LINE_ID']) {
            return jsonOut({ ok: false, error: '此訂單已被其他經營者接走或狀態已變更' })
          }
          const sheet = getSheet(SHEETS.BOOKINGS)
          const acceptedAt = nowString()
          sheet.getRange(target._rowIndex, 13).setValue('已確認')
          sheet.getRange(target._rowIndex, 18, 1, 3).setValues([[user.userId, operatorName, acceptedAt]])
          return jsonOut({
            ok: true,
            data: {
              id: orderId,
              status: '已確認',
              operatorId: user.userId,
              operatorName,
              acceptedAt
            }
          })
        } finally {
          lock.releaseLock()
        }
      }

      if (action === 'operatorUpdateBooking') {
        const payload = body.booking || {}
        const orderId = String(payload.id || '').trim()
        const rows = readTableObjects(SHEETS.BOOKINGS)
        const target = rows.find((r) => r['預約單號'] === orderId)
        if (!target) {
          return jsonOut({ ok: false, error: '找不到預約單號：' + orderId })
        }
        if (target['經營者LINE_ID'] !== user.userId) {
          return jsonOut({ ok: false, error: '僅接單本人可更新此筆訂單進度與服務紀錄' })
        }
        const sheet = getSheet(SHEETS.BOOKINGS)
        const r = target._rowIndex
        if (payload.date !== undefined) sheet.getRange(r, 5).setValue(String(payload.date).trim())
        if (payload.slot !== undefined) sheet.getRange(r, 6).setValue(String(payload.slot).trim())
        if (payload.location !== undefined) sheet.getRange(r, 7).setValue(String(payload.location).trim())
        if (payload.amount !== undefined) sheet.getRange(r, 12).setValue(toNumber(payload.amount))
        if (payload.status !== undefined) {
          const nextStatus = String(payload.status).trim()
          if (OPERATOR_EDITABLE_STATUSES.indexOf(nextStatus) === -1) {
            return jsonOut({ ok: false, error: '無效的訂單狀態：' + nextStatus })
          }
          sheet.getRange(r, 13).setValue(nextStatus)
        }
        if (payload.serviceNote !== undefined) sheet.getRange(r, 15).setValue(String(payload.serviceNote).trim())
        return jsonOut({ ok: true, data: { updated: true, id: orderId } })
      }

      if (action === 'operatorReplyMessage') {
        const targetLineId = String(body.targetLineId || '').trim()
        const content = String(body.content || '').trim()
        if (!targetLineId || !content) {
          return jsonOut({ ok: false, error: '缺少回覆對象或訊息內容' })
        }
        const member = getMemberByLineId(targetLineId)
        const name = (member && member['姓名']) || '會員'
        const msgSheet = getSheet(SHEETS.MESSAGES)
        readTableObjects(SHEETS.MESSAGES).forEach((m) => {
          if (m['LINE_ID'] === targetLineId && m['發送者'] === '會員' && m['已讀'] !== 'Y') {
            msgSheet.getRange(m._rowIndex, 6).setValue('Y')
          }
        })
        const msgId = 'OP' + Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyyMMddHHmmss') + Math.floor(Math.random() * 90 + 10)
        const createdAt = nowString()
        const senderLabel = '經營者（' + operatorName + '）'
        msgSheet.appendRow([msgId, targetLineId, name, senderLabel, content, 'Y', createdAt])
        return jsonOut({
          ok: true,
          data: {
            message: { id: msgId, lineId: targetLineId, name, sender: senderLabel, content, read: 'Y', createdAt }
          }
        })
      }

      return jsonOut({ ok: false, error: '不支援的經營者 action：' + action })
    }

    // ============ 以下為管理者專用 API（僅設定與監控，嚴格禁止接單） ============
    if (action === 'adminUpdateBooking') {
      return jsonOut({ ok: false, error: '權限限制：管理者僅負責後台選項設定與監控，不可接單或修改施工派工，請由經營者操作' })
    }

    if (!isAdmin) {
      return jsonOut({ ok: false, error: '權限不足：僅指定管理者 LINE_ID 可操作' })
    }

    if (action === 'adminGetAll') {
      const bookings = readTableObjects(SHEETS.BOOKINGS).map(formatBooking).reverse()
      const messages = readTableObjects(SHEETS.MESSAGES).map(formatMessage)
      const members = readTableObjects(SHEETS.MEMBERS).map((m) => ({
        lineId: m['LINE_ID'] || '',
        name: m['姓名'] || '',
        district: m['縣市區'] || '',
        phone: m['聯絡電話'] || '',
        plate: m['車牌'] || '',
        carType: m['車型'] || '',
        note: m['備註'] || '',
        createdAt: m['建立時間'] || ''
      }))
      const optionSheets = {}
      Object.keys(OPTION_SCHEMAS).forEach((name) => {
        optionSheets[name] = readRawRows(name)
      })
      return jsonOut({
        ok: true,
        data: {
          bookings,
          messages,
          members,
          optionSheets,
          operatorStats: buildOperatorStats(bookings, settings)
        }
      })
    }

    if (action === 'adminReplyMessage') {
      const targetLineId = String(body.targetLineId || '').trim()
      const content = String(body.content || '').trim()
      if (!targetLineId || !content) {
        return jsonOut({ ok: false, error: '缺少回覆對象或訊息內容' })
      }
      const member = getMemberByLineId(targetLineId)
      const name = (member && member['姓名']) || '會員'
      const msgSheet = getSheet(SHEETS.MESSAGES)
      readTableObjects(SHEETS.MESSAGES).forEach((m) => {
        if (m['LINE_ID'] === targetLineId && m['發送者'] === '會員' && m['已讀'] !== 'Y') {
          msgSheet.getRange(m._rowIndex, 6).setValue('Y')
        }
      })
      const msgId = 'R' + Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyyMMddHHmmss') + Math.floor(Math.random() * 90 + 10)
      const createdAt = nowString()
      msgSheet.appendRow([msgId, targetLineId, name, '管理員', content, 'Y', createdAt])
      return jsonOut({
        ok: true,
        data: {
          message: { id: msgId, lineId: targetLineId, name, sender: '管理員', content, read: 'Y', createdAt }
        }
      })
    }

    if (action === 'adminSaveOptionSheet') {
      const sheetName = String(body.sheetName || '').trim()
      const schema = OPTION_SCHEMAS[sheetName]
      if (!schema) {
        return jsonOut({ ok: false, error: '不允許編輯此工作表：' + sheetName })
      }
      const rows = body.rows
      if (!Array.isArray(rows)) {
        return jsonOut({ ok: false, error: 'rows 必須為二維陣列' })
      }
      const sheet = getSheet(sheetName)
      const normalized = rows
        .filter((row) => Array.isArray(row))
        .map((row) => {
          const padded = []
          for (let i = 0; i < schema.colCount; i++) {
            padded.push(row[i] !== undefined && row[i] !== null ? row[i] : '')
          }
          return padded
        })

      sheet.clearContents()
      if (normalized.length > 0) {
        sheet.getRange(1, 1, normalized.length, schema.colCount).setValues(normalized)
      }
      return jsonOut({ ok: true, data: { sheetName, rowCount: normalized.length, bootstrap: getPublicBootstrap() } })
    }

    return jsonOut({ ok: false, error: '不支援的 action：' + action })
  } catch (err) {
    return jsonOut({ ok: false, error: String(err.message || err) })
  }
}
