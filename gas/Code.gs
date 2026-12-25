/**
 * 晶X5 預約到點鍍膜（Star5）Google Apps Script 後端 API
 * 綁定試算表：1Cs6A2KzhsqGpTkfCUYdCfA4o-4KHSmSOO9LQToKgIlM
 *
 * 部署方式：
 * 1. 於試算表上方選單「擴充功能 → Apps Script」貼上此檔內容
 * 2. 點選「部署 → 新增部署作業 → 網頁應用程式」
 *    - 執行身分：我
 *    - 誰可以存取：所有人
 * 3. 將產生的 Web App URL（.../exec）填入前端 src/config.js 的 GAS_API_URL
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

const ACTIVE_BOOKING_STATUSES = ['待確認', '已確認', '已完成']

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
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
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
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)

  // 只回傳未來 60 天已被佔用的「日期|時段」鍵值，絕不暴露個人個資
  const bookings = readTableObjects(SHEETS.BOOKINGS)
  const todayStr = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd')
  const bookedSlotKeys = []
  bookings.forEach((b) => {
    const status = b['狀態'] || '待確認'
    const date = b['預約日期'] || ''
    const slot = b['預約時段'] || ''
    if (!date || !slot || date < todayStr) return
    if (status !== '已取消') {
      bookedSlotKeys.push(date + '|' + slot)
    }
  })

  return {
    districts,
    locations,
    priceTable,
    slots,
    bookedSlotKeys: Array.from(new Set(bookedSlotKeys)),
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
    createdAt: b['建立時間'] || ''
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

  if (existing) {
    const rowIdx = existing._rowIndex
    const rowValues = [
      lineId,
      payload.name !== undefined ? String(payload.name).trim() : (existing['姓名'] || ''),
      payload.district !== undefined ? String(payload.district).trim() : (existing['縣市區'] || ''),
      payload.phone !== undefined ? String(payload.phone).trim() : (existing['聯絡電話'] || ''),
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
    String(payload.phone || '').trim(),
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

    if (action === 'me') {
      const m = getMemberByLineId(user.userId)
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
          profile: m
            ? {
              lineId: m['LINE_ID'],
              name: m['姓名'] || user.displayName,
              district: m['縣市區'] || '',
              phone: m['聯絡電話'] || '',
              plate: m['車牌'] || '',
              carType: m['車型'] || '',
              note: m['備註'] || '',
              createdAt: m['建立時間'] || '',
              updatedAt: m['更新時間'] || ''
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
            phone: updated[3],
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
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
        if (closedDates.indexOf(date) !== -1) {
          return jsonOut({ ok: false, error: '該日期為公休日，請選擇其他日期' })
        }

        // 檢查時段衝突（排除已取消）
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
          phone,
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
          createdAt
        ]
        getSheet(SHEETS.BOOKINGS).appendRow(bookingRow)

        // 隱形註冊：同步建立或更新會員資料與車輛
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
              createdAt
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
        return jsonOut({ ok: false, error: '僅「待確認」狀態可自行取消，如需異動請留言給管理者' })
      }
      getSheet(SHEETS.BOOKINGS).getRange(target._rowIndex, 13).setValue('已取消')
      return jsonOut({ ok: true, data: { bookingId: orderId, status: '已取消' } })
    }

    if (action === 'sendMessage') {
      const content = String(body.content || '').trim()
      if (!content) {
        return jsonOut({ ok: false, error: '訊息內容不能為空' })
      }
      const m = getMemberByLineId(user.userId)
      const name = (m && m['姓名']) || user.displayName || '會員'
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

    // ============ 以下為管理員專用 API ============
    if (!isAdmin) {
      return jsonOut({ ok: false, error: '權限不足：僅指定管理員 LINE_ID 可操作' })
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
        data: { bookings, messages, members, optionSheets }
      })
    }

    if (action === 'adminUpdateBooking') {
      const payload = body.booking || {}
      const orderId = String(payload.id || '').trim()
      const rows = readTableObjects(SHEETS.BOOKINGS)
      const target = rows.find((r) => r['預約單號'] === orderId)
      if (!target) {
        return jsonOut({ ok: false, error: '找不到預約單號：' + orderId })
      }
      const sheet = getSheet(SHEETS.BOOKINGS)
      const r = target._rowIndex
      if (payload.date !== undefined) sheet.getRange(r, 5).setValue(String(payload.date).trim())
      if (payload.slot !== undefined) sheet.getRange(r, 6).setValue(String(payload.slot).trim())
      if (payload.location !== undefined) sheet.getRange(r, 7).setValue(String(payload.location).trim())
      if (payload.amount !== undefined) sheet.getRange(r, 12).setValue(toNumber(payload.amount))
      if (payload.status !== undefined) sheet.getRange(r, 13).setValue(String(payload.status).trim())
      if (payload.serviceNote !== undefined) sheet.getRange(r, 15).setValue(String(payload.serviceNote).trim())
      return jsonOut({ ok: true, data: { updated: true, id: orderId } })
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
      const allMsgs = readTableObjects(SHEETS.MESSAGES)
      allMsgs.forEach((m) => {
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
