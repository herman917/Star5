import { CONFIG, isLiveMode, isLiffConfigured } from './config.js'
import { INITIAL_MOCK_DATA, INITIAL_DEMO_STATE } from './mockData.js'
import {
  calculatePrice,
  computeOperatorStats,
  extractTrafficSource,
  parseOperatorsConfig,
  validateReviewInput
} from './pricing.js'

const DEMO_STORAGE_KEY = 'star5_demo_state_v3'
const DRAFT_STORAGE_KEY = 'star5_booking_draft_v1'
const SOURCE_STORAGE_KEY = 'star5_traffic_source_v1'

function clone(obj) {
  return JSON.parse(JSON.stringify(obj))
}

function nowString() {
  const d = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

function getDemoIdentity(state) {
  if (state.role === 'guest') return null
  if (state.role === 'admin') {
    return {
      user: { userId: 'U_DEMO_ADMIN_01', displayName: '晶X5（管理者預覽）', pictureUrl: '' },
      isAdmin: true,
      isOperator: false,
      operatorName: ''
    }
  }
  if (state.role === 'operator') {
    return {
      user: { userId: 'U_DEMO_OPERATOR_01', displayName: '蕭B師傅', pictureUrl: '' },
      isAdmin: false,
      isOperator: true,
      operatorName: '蕭B師傅'
    }
  }
  return {
    user: { userId: 'U_DEMO_MEMBER_01', displayName: '王小明', pictureUrl: '' },
    isAdmin: false,
    isOperator: false,
    operatorName: ''
  }
}

function loadDemoState() {
  try {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY)
    if (raw) return JSON.parse(raw)
  } catch {
    // ignore corrupted storage
  }
  const fresh = clone(INITIAL_DEMO_STATE)
  localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(fresh))
  return fresh
}

function saveDemoState(state) {
  localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(state))
}

export function resetDemoState() {
  const fresh = clone(INITIAL_DEMO_STATE)
  saveDemoState(fresh)
  return fresh
}

export function saveBookingDraft(draft) {
  try {
    localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft))
  } catch {
    // ignore
  }
}

export function loadBookingDraft() {
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

export function clearBookingDraft() {
  localStorage.removeItem(DRAFT_STORAGE_KEY)
}

export function captureTrafficSource() {
  const detected = extractTrafficSource(window.location.search)
  if (detected) {
    localStorage.setItem(SOURCE_STORAGE_KEY, detected)
    return detected
  }
  return localStorage.getItem(SOURCE_STORAGE_KEY) || (isLiffConfigured() ? 'line_liff' : 'direct')
}

function getDemoSettingsMap(state) {
  const settingsRows = state.optionSheets['系統設定'] || []
  const map = {}
  settingsRows.slice(1).forEach((r) => {
    if (r[0]) map[r[0]] = r[1] || ''
  })
  return map
}

function buildBootstrapFromDemo(state) {
  const districtsRows = state.optionSheets['選項-縣市區'] || []
  const locationsRows = state.optionSheets['選項-預約地點'] || []
  const pricesRows = state.optionSheets['選項-車型價目表'] || []
  const slotsRows = state.optionSheets['選項-預約時段'] || []
  const settingsMap = getDemoSettingsMap(state)

  const districts = districtsRows
    .filter((r) => (r[0] || r[1]) && !(r[0] === '縣市' && (r[1] === '區' || r[1] === '區域')))
    .map((r) => ({ city: r[0] || '', district: r[1] || '', label: `${r[0] || ''}${r[1] || ''}` }))

  const locations = locationsRows
    .filter((r) => r[0] || r[1])
    .map((r) => ({ name: r[0] || '', address: r[1] || '' }))

  const priceTable = pricesRows.slice(1).filter((r) => r[0]).map((r) => ({
    carType: r[0] || '',
    category: r[1] || '',
    examples: r[2] || '',
    planA: Number(r[3]) || 0,
    planB: Number(r[4]) || 0,
    planC: Number(r[5]) || 0,
    addonPlastic: Number(r[6]) || 0,
    addonHelmet: Number(r[7]) || 0,
    duration: r[8] || '',
    note: r[9] || ''
  }))

  const slots = slotsRows.slice(1).filter((r) => r[1]).map((r) => ({
    period: r[0] || '',
    timeRange: r[1] || '',
    key: `${r[0] || ''} ${r[1] || ''}`.trim()
  }))

  const closedDates = String(settingsMap.CLOSED_DATES || '')
    .split(/[,，]/)
    .map((s) => s.trim())
    .filter(Boolean)

  const bookedSlotKeys = Array.from(
    new Set(
      state.bookings
        .filter((b) => b.status !== '已取消')
        .map((b) => `${b.date}|${b.slot}`)
    )
  )

  const operatorList = parseOperatorsConfig(settingsMap.OPERATOR_LINE_IDS || '')
  const operatorStats = computeOperatorStats(state.bookings, operatorList)

  return {
    districts,
    locations,
    priceTable,
    slots,
    bookedSlotKeys,
    operatorStats,
    publicSettings: {
      shopName: settingsMap.SHOP_NAME || INITIAL_MOCK_DATA.publicSettings.shopName,
      serviceArea: settingsMap.SERVICE_AREA || INITIAL_MOCK_DATA.publicSettings.serviceArea,
      facebookUrl: settingsMap.FACEBOOK_URL || CONFIG.DEFAULT_FACEBOOK_URL,
      closedDates,
      metaPixelId: settingsMap.META_PIXEL_ID || ''
    }
  }
}

function withTimeout(promise, ms, label) {
  let timer = null
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label}逾時（超過 ${Math.round(ms / 1000)} 秒）`)), ms)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

async function fetchJsonWithTimeout(url, options = {}, ms = 15000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), ms)
  try {
    const res = await fetch(url, { ...options, signal: controller.signal })
    const text = await res.text()
    let json = null
    try {
      json = JSON.parse(text)
    } catch {
      throw new Error(`伺服器回應格式異常（HTTP ${res.status}）`)
    }
    if (!res.ok) {
      throw new Error(json.error || `連線失敗（HTTP ${res.status}）`)
    }
    return json
  } catch (err) {
    if (err && err.name === 'AbortError') {
      throw new Error(`連線逾時（超過 ${Math.round(ms / 1000)} 秒），請再試一次`)
    }
    throw err
  } finally {
    clearTimeout(timer)
  }
}

async function callGasPost(payload) {
  const json = await fetchJsonWithTimeout(
    CONFIG.GAS_API_URL,
    {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    },
    15000
  )
  if (!json.ok) {
    throw new Error(json.error || '伺服器處理失敗')
  }
  return json.data
}

export async function initLiffIfConfigured() {
  if (!isLiffConfigured() || !window.liff) {
    return { ready: false, loggedIn: false, accessToken: '', inClient: false }
  }
  await withTimeout(window.liff.init({ liffId: CONFIG.LIFF_ID }), 6000, 'LINE 初始化')
  const loggedIn = window.liff.isLoggedIn()
  return {
    ready: true,
    loggedIn,
    inClient: window.liff.isInClient(),
    accessToken: loggedIn ? (window.liff.getAccessToken() || '') : ''
  }
}

export function triggerLineLogin() {
  if (isLiffConfigured() && window.liff) {
    const liffUrl = `https://liff.line.me/${CONFIG.LIFF_ID}`
    if (!window.liff.isLoggedIn()) {
      window.liff.login()
    } else {
      window.location.href = liffUrl
    }
    return true
  }
  return false
}

export async function sendLineChatSummary(text) {
  try {
    if (isLiffConfigured() && window.liff && window.liff.isInClient() && window.liff.isLoggedIn()) {
      await window.liff.sendMessages([{ type: 'text', text }])
      return true
    }
  } catch {
    // non-fatal when permission not granted
  }
  return false
}

export function setDemoRole(role) {
  const state = loadDemoState()
  state.role = role
  saveDemoState(state)
  return role
}

export function getDemoRole() {
  return loadDemoState().role || 'member'
}

export async function apiBootstrap() {
  if (!isLiveMode()) {
    return buildBootstrapFromDemo(loadDemoState())
  }
  const json = await fetchJsonWithTimeout(`${CONFIG.GAS_API_URL}?action=bootstrap`, { method: 'GET' }, 15000)
  if (!json.ok) throw new Error(json.error || '無法載入價目與地點資料')
  if (Array.isArray(json.data.districts)) {
    json.data.districts = json.data.districts.filter(
      (d) => !(d.city === '縣市' && (d.district === '區' || d.district === '區域'))
    )
  }
  if (!Array.isArray(json.data.operatorStats)) {
    json.data.operatorStats = []
  }
  return json.data
}

export async function apiGetMe(accessToken) {
  if (!isLiveMode()) {
    const state = loadDemoState()
    const id = getDemoIdentity(state)
    if (!id) return null
    const member = state.members.find((m) => m.lineId === id.user.userId)
    return {
      user: id.user,
      isAdmin: id.isAdmin,
      isOperator: id.isOperator,
      operatorName: id.operatorName,
      profile: member || {
        lineId: id.user.userId,
        name: id.user.displayName,
        district: '高雄市楠梓區',
        phone: '',
        plate: '',
        carType: '',
        note: ''
      },
      vehicles: state.vehicles.filter((v) => v.lineId === id.user.userId),
      bookings: state.bookings.filter((b) => b.lineId === id.user.userId).slice().reverse(),
      messages: state.messages.filter((m) => m.lineId === id.user.userId)
    }
  }
  return callGasPost({ action: 'me', accessToken })
}

export async function apiSaveProfile(accessToken, profile) {
  if (!isLiveMode()) {
    const state = loadDemoState()
    const id = getDemoIdentity(state)
    if (!id) throw new Error('請先登入')
    const userId = id.user.userId
    const idx = state.members.findIndex((m) => m.lineId === userId)
    const updated = {
      lineId: userId,
      name: String(profile.name || '').trim(),
      district: String(profile.district || '').trim(),
      phone: String(profile.phone || '').trim(),
      plate: String(profile.plate || '').trim().toUpperCase(),
      carType: String(profile.carType || '').trim(),
      note: String(profile.note || '').trim(),
      updatedAt: nowString()
    }
    if (idx >= 0) {
      state.members[idx] = { ...state.members[idx], ...updated }
    } else {
      state.members.push({ ...updated, createdAt: nowString() })
    }
    saveDemoState(state)
    return { profile: updated, vehicles: state.vehicles.filter((v) => v.lineId === userId) }
  }
  return callGasPost({ action: 'saveProfile', accessToken, profile })
}

export async function apiAddVehicle(accessToken, vehicle) {
  if (!isLiveMode()) {
    const state = loadDemoState()
    const id = getDemoIdentity(state)
    if (!id) throw new Error('請先登入')
    const userId = id.user.userId
    const plate = String(vehicle.plate || '').trim().toUpperCase()
    const carType = String(vehicle.carType || '').trim()
    if (!plate || !carType) throw new Error('請填寫車牌並選擇車型')
    const exists = state.vehicles.find((v) => v.lineId === userId && v.plate === plate)
    if (exists) throw new Error('此車牌已存在')
    const created = {
      id: `V_DEMO_${Date.now()}`,
      lineId: userId,
      plate,
      carType,
      note: String(vehicle.note || '').trim(),
      createdAt: nowString()
    }
    state.vehicles.push(created)
    saveDemoState(state)
    return { vehicle: created, vehicles: state.vehicles.filter((v) => v.lineId === userId) }
  }
  return callGasPost({ action: 'addVehicle', accessToken, vehicle })
}

export async function apiDeleteVehicle(accessToken, vehicleId) {
  if (!isLiveMode()) {
    const state = loadDemoState()
    const id = getDemoIdentity(state)
    if (!id) throw new Error('請先登入')
    const userId = id.user.userId
    state.vehicles = state.vehicles.filter((v) => !(v.id === vehicleId && v.lineId === userId))
    saveDemoState(state)
    return { vehicles: state.vehicles.filter((v) => v.lineId === userId) }
  }
  return callGasPost({ action: 'deleteVehicle', accessToken, vehicleId })
}

export async function apiCreateBooking(accessToken, booking) {
  if (!isLiveMode()) {
    const state = loadDemoState()
    const id = getDemoIdentity(state)
    if (!id) throw new Error('請先登入')
    const bootstrap = buildBootstrapFromDemo(state)
    const userId = id.user.userId
    const conflict = state.bookings.find(
      (b) => b.date === booking.date && b.slot === booking.slot && b.status !== '已取消'
    )
    if (conflict) throw new Error('該時段已被預約，請選擇其他時段')
    const priceItem = bootstrap.priceTable.find((p) => p.carType === booking.carType)
    const priced = calculatePrice(priceItem, booking.planCode, booking.addons)
    const planMap = {
      A: '方案A｜精緻深層洗',
      B: '方案B｜溫和維護鍍膜',
      C: '方案C｜全套深層陶瓷鍍膜'
    }
    const created = {
      id: `S5-${Date.now().toString().slice(-6)}`,
      lineId: userId,
      name: booking.name,
      phone: booking.phone,
      date: booking.date,
      slot: booking.slot,
      location: booking.location,
      plate: String(booking.plate || '').toUpperCase(),
      carType: booking.carType,
      plan: planMap[booking.planCode] || booking.planCode,
      addons: priced.validAddons.map((a) => a.name).join('、'),
      amount: priced.total,
      status: '待確認',
      customerNote: booking.customerNote || '',
      serviceNote: '',
      source: booking.source || 'demo',
      createdAt: nowString(),
      operatorId: '',
      operatorName: '',
      acceptedAt: '',
      ratingAttitude: 0,
      ratingQuality: 0,
      reviewComment: '',
      reviewedAt: ''
    }
    state.bookings.push(created)
    if (!state.vehicles.some((v) => v.lineId === userId && v.plate === created.plate)) {
      state.vehicles.push({
        id: `V_DEMO_${Date.now()}`,
        lineId: userId,
        plate: created.plate,
        carType: created.carType,
        note: '',
        createdAt: nowString()
      })
    }
    saveDemoState(state)
    return { booking: created }
  }
  return callGasPost({ action: 'createBooking', accessToken, booking })
}

export async function apiCancelMyBooking(accessToken, bookingId) {
  if (!isLiveMode()) {
    const state = loadDemoState()
    const target = state.bookings.find((b) => b.id === bookingId)
    if (!target) throw new Error('找不到該預約')
    target.status = '已取消'
    saveDemoState(state)
    return { bookingId, status: '已取消' }
  }
  return callGasPost({ action: 'cancelMyBooking', accessToken, bookingId })
}

export async function apiSubmitReview(accessToken, review) {
  if (!isLiveMode()) {
    const state = loadDemoState()
    const id = getDemoIdentity(state)
    if (!id) throw new Error('請先登入')
    const errs = validateReviewInput(review)
    if (errs.length > 0) throw new Error(errs[0])
    const target = state.bookings.find((b) => b.id === review.bookingId && b.lineId === id.user.userId)
    if (!target) throw new Error('找不到該筆預約紀錄')
    if (target.status !== '已完成') throw new Error('僅「已完成」的服務可以評論')
    if (target.reviewedAt) throw new Error('此筆服務已評論過')
    const reviewedAt = nowString()
    target.ratingAttitude = Number(review.ratingAttitude)
    target.ratingQuality = Number(review.ratingQuality)
    target.reviewComment = String(review.reviewComment || '').trim()
    target.reviewedAt = reviewedAt
    saveDemoState(state)
    return {
      bookingId: target.id,
      ratingAttitude: target.ratingAttitude,
      ratingQuality: target.ratingQuality,
      reviewComment: target.reviewComment,
      reviewedAt
    }
  }
  return callGasPost({ action: 'submitReview', accessToken, review })
}

export async function apiSendMessage(accessToken, content) {
  if (!isLiveMode()) {
    const state = loadDemoState()
    const id = getDemoIdentity(state)
    if (!id) throw new Error('請先登入')
    const userId = id.user.userId
    const member = state.members.find((m) => m.lineId === userId)
    const msg = {
      id: `M_DEMO_${Date.now()}`,
      lineId: userId,
      name: (member && member.name) || id.user.displayName || 'Demo 會員',
      sender: '會員',
      content: String(content || '').trim(),
      read: 'N',
      createdAt: nowString()
    }
    state.messages.push(msg)
    saveDemoState(state)
    return { message: msg }
  }
  return callGasPost({ action: 'sendMessage', accessToken, content })
}

// ============ 經營者專用 API ============
export async function apiOperatorGetAll(accessToken) {
  if (!isLiveMode()) {
    const state = loadDemoState()
    const id = getDemoIdentity(state)
    if (!id || !id.isOperator) throw new Error('權限不足：僅經營者可接單')
    const settingsMap = getDemoSettingsMap(state)
    const operatorList = parseOperatorsConfig(settingsMap.OPERATOR_LINE_IDS || '')
    return {
      bookings: state.bookings.slice().reverse(),
      messages: state.messages.slice(),
      operatorStats: computeOperatorStats(state.bookings, operatorList)
    }
  }
  return callGasPost({ action: 'operatorGetAll', accessToken })
}

export async function apiOperatorAcceptBooking(accessToken, bookingId) {
  if (!isLiveMode()) {
    const state = loadDemoState()
    const id = getDemoIdentity(state)
    if (!id || !id.isOperator) {
      throw new Error('權限不足：僅經營者可接單，管理者不可接單')
    }
    const target = state.bookings.find((b) => b.id === bookingId)
    if (!target) throw new Error('找不到該筆訂單')
    if (target.status !== '待確認' || target.operatorId) {
      throw new Error('此訂單已被其他經營者接走或狀態已變更')
    }
    target.status = '已確認'
    target.operatorId = id.user.userId
    target.operatorName = id.operatorName
    target.acceptedAt = nowString()
    saveDemoState(state)
    return {
      id: target.id,
      status: target.status,
      operatorId: target.operatorId,
      operatorName: target.operatorName,
      acceptedAt: target.acceptedAt
    }
  }
  return callGasPost({ action: 'operatorAcceptBooking', accessToken, bookingId })
}

export async function apiOperatorUpdateBooking(accessToken, booking) {
  if (!isLiveMode()) {
    const state = loadDemoState()
    const id = getDemoIdentity(state)
    if (!id || !id.isOperator) {
      throw new Error('權限不足：僅經營者可操作施工進度')
    }
    const target = state.bookings.find((b) => b.id === booking.id)
    if (!target) throw new Error('找不到該預約')
    if (target.operatorId !== id.user.userId) {
      throw new Error('僅接單本人可修改此筆訂單')
    }
    Object.assign(target, {
      status: booking.status,
      amount: Number(booking.amount) || 0,
      date: booking.date,
      slot: booking.slot,
      location: booking.location,
      serviceNote: booking.serviceNote
    })
    saveDemoState(state)
    return { updated: true, id: booking.id }
  }
  return callGasPost({ action: 'operatorUpdateBooking', accessToken, booking })
}

export async function apiOperatorReplyMessage(accessToken, targetLineId, content) {
  if (!isLiveMode()) {
    const state = loadDemoState()
    const id = getDemoIdentity(state)
    if (!id || !id.isOperator) throw new Error('權限不足：僅經營者可操作')
    state.messages.forEach((m) => {
      if (m.lineId === targetLineId && m.sender === '會員') m.read = 'Y'
    })
    const member = state.members.find((m) => m.lineId === targetLineId)
    const msg = {
      id: `OP_DEMO_${Date.now()}`,
      lineId: targetLineId,
      name: (member && member.name) || '會員',
      sender: `經營者（${id.operatorName}）`,
      content: String(content || '').trim(),
      read: 'Y',
      createdAt: nowString()
    }
    state.messages.push(msg)
    saveDemoState(state)
    return { message: msg }
  }
  return callGasPost({ action: 'operatorReplyMessage', accessToken, targetLineId, content })
}

// ============ 管理者專用 API（不可接單） ============
export async function apiAdminGetAll(accessToken) {
  if (!isLiveMode()) {
    const state = loadDemoState()
    const settingsMap = getDemoSettingsMap(state)
    const operatorList = parseOperatorsConfig(settingsMap.OPERATOR_LINE_IDS || '')
    return {
      bookings: state.bookings.slice().reverse(),
      messages: state.messages.slice(),
      members: state.members.slice(),
      optionSheets: clone(state.optionSheets),
      operatorStats: computeOperatorStats(state.bookings, operatorList)
    }
  }
  return callGasPost({ action: 'adminGetAll', accessToken })
}

export async function apiAdminReplyMessage(accessToken, targetLineId, content) {
  if (!isLiveMode()) {
    const state = loadDemoState()
    state.messages.forEach((m) => {
      if (m.lineId === targetLineId && m.sender === '會員') m.read = 'Y'
    })
    const member = state.members.find((m) => m.lineId === targetLineId)
    const msg = {
      id: `R_DEMO_${Date.now()}`,
      lineId: targetLineId,
      name: (member && member.name) || '會員',
      sender: '管理員',
      content: String(content || '').trim(),
      read: 'Y',
      createdAt: nowString()
    }
    state.messages.push(msg)
    saveDemoState(state)
    return { message: msg }
  }
  return callGasPost({ action: 'adminReplyMessage', accessToken, targetLineId, content })
}

export async function apiAdminSaveOptionSheet(accessToken, sheetName, rows) {
  if (!isLiveMode()) {
    const state = loadDemoState()
    state.optionSheets[sheetName] = clone(rows)
    saveDemoState(state)
    return { sheetName, rowCount: rows.length, bootstrap: buildBootstrapFromDemo(state) }
  }
  return callGasPost({ action: 'adminSaveOptionSheet', accessToken, sheetName, rows })
}
