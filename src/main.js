import './styles.css'
import { isLiveMode, isLiffConfigured } from './config.js'
import { INITIAL_MOCK_DATA } from './mockData.js'
import {
  PLANS,
  ADDONS,
  BOOKING_STATUSES,
  OPTION_SHEET_SCHEMAS,
  calculatePrice,
  formatSlotDisplay,
  isDateClosed,
  isSlotBooked,
  validateBookingInput
} from './pricing.js'
import {
  initLiffIfConfigured,
  triggerLineLogin,
  sendLineChatSummary,
  captureTrafficSource,
  saveBookingDraft,
  loadBookingDraft,
  clearBookingDraft,
  setDemoRole,
  getDemoRole,
  resetDemoState,
  apiBootstrap,
  apiGetMe,
  apiSaveProfile,
  apiAddVehicle,
  apiDeleteVehicle,
  apiCreateBooking,
  apiCancelMyBooking,
  apiSendMessage,
  apiAdminGetAll,
  apiAdminUpdateBooking,
  apiAdminReplyMessage,
  apiAdminSaveOptionSheet
} from './api.js'

const state = {
  loading: true,
  loadingText: '正在載入「晶X5 預約到點鍍膜」資料…',
  fatalError: '',
  activeTab: 'book', // 'book' | 'history' | 'profile' | 'messages' | 'admin'
  adminSubTab: 'bookings', // 'bookings' | 'messages' | 'options'
  adminStatusFilter: '全部',
  adminSelectedSheet: '選項-預約地點',
  adminSheetDraftRows: [],
  adminReplyTarget: '',
  accessToken: '',
  bootstrap: null,
  me: null,
  adminData: null,
  trafficSource: 'direct',
  toast: null,
  submitting: false,
  pixelLoaded: false,
  districtFilter: '全部',
  bookingForm: {
    carType: '',
    planCode: 'C',
    addons: [],
    date: '',
    slot: '',
    location: '',
    name: '',
    phone: '',
    district: '',
    plate: '',
    customerNote: ''
  },
  vehicleForm: { plate: '', carType: '', note: '' },
  messageInput: '',
  adminReplyInput: ''
}

let toastTimer = null

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function showToast(text, isError = false) {
  state.toast = { text, isError }
  render()
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    state.toast = null
    render()
  }, 3200)
}

function tomorrowString() {
  const d = new Date()
  d.setDate(d.getDate() + 1)
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function initMetaPixel(pixelId) {
  if (!pixelId || state.pixelLoaded || window.fbq) return
  state.pixelLoaded = true
  ;(function (f, b, e, v, n, t, s) {
    if (f.fbq) return
    n = f.fbq = function () {
      n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments)
    }
    if (!f._fbq) f._fbq = n
    n.push = n
    n.loaded = true
    n.version = '2.0'
    n.queue = []
    t = b.createElement(e)
    t.async = true
    t.src = v
    s = b.getElementsByTagName(e)[0]
    s.parentNode.insertBefore(t, s)
  })(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js')
  window.fbq('init', pixelId)
  window.fbq('track', 'PageView')
}

function trackPixelSchedule(amount) {
  if (typeof window.fbq === 'function') {
    window.fbq('track', 'Schedule', { currency: 'TWD', value: amount })
  }
}

function hydrateBookingDefaults() {
  const { priceTable, locations, districts, slots } = state.bootstrap
  const draft = loadBookingDraft()
  if (draft) {
    Object.assign(state.bookingForm, draft)
  }
  if (!state.bookingForm.carType && priceTable.length > 0) {
    state.bookingForm.carType = priceTable[0].carType
  }
  if (!state.bookingForm.date) {
    state.bookingForm.date = tomorrowString()
  }
  if (!state.bookingForm.location && locations.length > 0) {
    state.bookingForm.location = locations[0].name
  }
  if (!state.bookingForm.district && districts.length > 0) {
    state.bookingForm.district = districts[0].label
  }
  if (state.me && state.me.profile) {
    const p = state.me.profile
    if (!state.bookingForm.name && p.name) state.bookingForm.name = p.name
    if (!state.bookingForm.phone && p.phone) state.bookingForm.phone = p.phone
    if (p.district) state.bookingForm.district = p.district
    if (!state.bookingForm.plate && p.plate) state.bookingForm.plate = p.plate
    if (!draft && p.carType) state.bookingForm.carType = p.carType
    if (!state.bookingForm.customerNote && p.note) state.bookingForm.customerNote = p.note
  }
  if (!state.bookingForm.slot && slots.length > 0) {
    const free = slots.find((s) => !isSlotBooked(state.bookingForm.date, s.key, state.bootstrap.bookedSlotKeys))
    state.bookingForm.slot = free ? free.key : ''
  }
}

async function refreshAllData() {
  state.bootstrap = await apiBootstrap()
  initMetaPixel(state.bootstrap.publicSettings.metaPixelId)

  if (!isLiveMode() || state.accessToken) {
    state.me = await apiGetMe(state.accessToken)
    if (state.me && state.me.isAdmin) {
      state.adminData = await apiAdminGetAll(state.accessToken)
      syncAdminOptionDraft()
    } else {
      state.adminData = null
      if (state.activeTab === 'admin') state.activeTab = 'book'
    }
  } else {
    state.me = null
    state.adminData = null
  }
  hydrateBookingDefaults()
}

function syncAdminOptionDraft() {
  if (!state.adminData || !state.adminData.optionSheets) return
  const rows = state.adminData.optionSheets[state.adminSelectedSheet] || []
  state.adminSheetDraftRows = rows.map((r) => [...r])
}

async function loadMemberInBackground() {
  if (isLiveMode() && !state.accessToken) {
    state.me = null
    state.adminData = null
    return
  }
  try {
    state.me = await apiGetMe(state.accessToken)
    if (state.me && state.me.isAdmin) {
      state.adminData = await apiAdminGetAll(state.accessToken)
      syncAdminOptionDraft()
    } else {
      state.adminData = null
      if (state.activeTab === 'admin') state.activeTab = 'book'
    }
    hydrateBookingDefaults()
    render()
  } catch (err) {
    console.warn('會員資料載入失敗：', err)
    state.accessToken = ''
    state.me = null
    state.adminData = null
    showToast(`會員登入驗證失敗：${err.message || err}`, true)
  }
}

async function boot() {
  state.loading = true
  state.fatalError = ''
  state.loadingText = '正在載入「晶X5 預約到點鍍膜」資料…'
  render()
  try {
    state.trafficSource = captureTrafficSource()
    const [liffSettled, bootSettled] = await Promise.allSettled([
      initLiffIfConfigured(),
      apiBootstrap()
    ])

    if (bootSettled.status === 'fulfilled' && bootSettled.value) {
      state.bootstrap = bootSettled.value
    } else {
      console.warn('Bootstrap 失敗，暫用預設價目：', bootSettled.reason)
      state.bootstrap = JSON.parse(JSON.stringify(INITIAL_MOCK_DATA))
      state.toast = {
        text: `試算表連線較慢，暫顯示預設資料（${(bootSettled.reason && bootSettled.reason.message) || '連線失敗'}）`,
        isError: true
      }
    }

    initMetaPixel(state.bootstrap.publicSettings.metaPixelId)

    if (liffSettled.status === 'fulfilled') {
      state.accessToken = liffSettled.value.accessToken || ''
    } else {
      console.warn('LIFF 初始化失敗：', liffSettled.reason)
      state.accessToken = ''
      state.toast = {
        text: `LINE 登入初始化失敗：${(liffSettled.reason && liffSettled.reason.message) || '請改由 LINE 開啟'}`,
        isError: true
      }
    }

    hydrateBookingDefaults()
    state.loading = false
    render()

    if (!isLiveMode() || state.accessToken) {
      loadMemberInBackground()
    }
  } catch (err) {
    state.fatalError = err.message || '初始化失敗'
    state.loading = false
    render()
  }
}

function renderDemoBanner() {
  if (isLiveMode()) {
    if (!isLiffConfigured()) {
      return `
        <div class="demo-banner">
          <span>✅ 已連線 Google 試算表即時資料；待填入 LINE <code>LIFF_ID</code> 後即可啟用 LINE 會員登入與送出預約</span>
        </div>
      `
    }
    return ''
  }
  const role = getDemoRole()
  return `
    <div class="demo-banner">
      <span>🧪 <strong>預覽模式</strong>（尚未填入 GAS_API_URL，資料暫存瀏覽器）</span>
      <div style="display:flex;gap:6px;align-items:center;">
        <select id="demoRoleSelect" aria-label="切換預覽身份">
          <option value="member" ${role === 'member' ? 'selected' : ''}>會員視角（王小明）</option>
          <option value="admin" ${role === 'admin' ? 'selected' : ''}>管理員視角（晶X5）</option>
          <option value="guest" ${role === 'guest' ? 'selected' : ''}>陌生訪客（廣告落地）</option>
        </select>
        <button id="demoResetBtn" type="button">重置</button>
      </div>
    </div>
  `
}

function renderHero() {
  const settings = state.bootstrap.publicSettings
  const fbUrl = settings.facebookUrl || 'https://www.facebook.com/'
  const userLabel = state.me
    ? `${state.me.isAdmin ? '👑 管理員' : '👤 會員'}｜${esc(state.me.user.displayName)}`
    : '訪客預覽中'
  return `
    <header class="hero">
      <div class="hero-brand">STAR5 • DETAILING</div>
      <h1>${esc(settings.shopName)}</h1>
      <div class="hero-sub">${esc(settings.serviceArea)}</div>
      <div class="hero-actions">
        <a class="pill-fb" href="${esc(fbUrl)}" target="_blank" rel="noopener noreferrer">📘 看 Facebook 施工實績</a>
        <span class="pill-user">${userLabel}</span>
      </div>
    </header>
  `
}

function renderBookingTab() {
  const { priceTable, locations, districts, slots, bookedSlotKeys, publicSettings } = state.bootstrap
  const f = state.bookingForm
  const currentPriceItem = priceTable.find((p) => p.carType === f.carType) || priceTable[0]
  const calc = calculatePrice(currentPriceItem, f.planCode, f.addons)
  const closed = isDateClosed(f.date, publicSettings.closedDates)
  const vehicles = state.me && state.me.vehicles ? state.me.vehicles : []

  const filteredLocations =
    state.districtFilter === '全部'
      ? locations
      : locations.filter((l) => l.address.includes(state.districtFilter.replace('高雄市', '')))

  const slotGroups = slots.reduce((acc, s) => {
    const g = s.period || '其他'
    if (!acc[g]) acc[g] = []
    acc[g].push(s)
    return acc
  }, {})

  const carOptions = priceTable
    .map(
      (p) =>
        `<option value="${esc(p.carType)}" ${p.carType === f.carType ? 'selected' : ''}>[${esc(p.category)}] ${esc(p.carType)}</option>`
    )
    .join('')

  const plansHtml = PLANS.map((plan) => {
    const price = currentPriceItem ? Number(currentPriceItem[plan.key]) || 0 : 0
    return `
      <div class="plan-card ${f.planCode === plan.code ? 'active' : ''}" data-plan="${plan.code}">
        <div>
          <div class="plan-name">${esc(plan.name)} <span class="badge">${esc(plan.badge)}</span></div>
          <div class="plan-desc">${esc(plan.desc)}</div>
        </div>
        <div class="plan-price">$${price.toLocaleString()}</div>
      </div>
    `
  }).join('')

  const addonsHtml = ADDONS.filter((a) => !a.motorcycleOnly || (currentPriceItem && currentPriceItem.category === '機車'))
    .map((addon) => {
      const price = currentPriceItem ? Number(currentPriceItem[addon.key]) || 0 : 0
      const checked = f.addons.includes(addon.code)
      return `
        <label class="addon-row">
          <div style="display:flex;gap:10px;align-items:flex-start;">
            <input type="checkbox" class="addon-check" value="${addon.code}" ${checked ? 'checked' : ''} />
            <div>
              <div style="font-weight:700;font-size:14px;">${esc(addon.name)}</div>
              <div class="helper-text">${esc(addon.desc)}</div>
            </div>
          </div>
          <div style="font-weight:700;color:var(--gold-light);white-space:nowrap;">+$${price}</div>
        </label>
      `
    })
    .join('')

  const vehicleChips = vehicles.length
    ? `
      <div style="margin-bottom:10px;">
        <div class="helper-text" style="margin-bottom:6px;">快速帶入我的愛車：</div>
        <div class="chip-row">
          ${vehicles
            .map(
              (v) =>
                `<button type="button" class="chip-btn ${f.plate === v.plate ? 'active' : ''}" data-pick-vehicle="${esc(v.id)}">
                  ${esc(v.plate)}｜${esc(v.carType.slice(0, 8))}
                </button>`
            )
            .join('')}
        </div>
      </div>
    `
    : ''

  const submitButton = !state.me && isLiveMode()
    ? `<button type="button" id="loginToBookBtn" class="btn btn-line btn-block">💬 以 LINE 一鍵登入並送出預約</button>
       <div class="helper-text" style="text-align:center;margin-top:6px;">系統會自動保留您剛剛選好的車型、方案與時段，登入後直接完成預約</div>`
    : `<button type="submit" class="btn btn-primary btn-block" ${state.submitting ? 'disabled' : ''}>
         ${state.submitting ? '送出預約中…' : `確認預約（預估 $${calc.total.toLocaleString()}）`}
       </button>`

  return `
    <form id="bookingForm">
      <section class="card">
        <div class="card-title"><span><span class="section-step">1</span>選擇車型與方案（即時試算）</span></div>
        ${vehicleChips}
        <div class="field" style="margin-bottom:12px;">
          <label for="bfCarType">車型級距</label>
          <select id="bfCarType">${carOptions}</select>
          ${currentPriceItem ? `<div class="helper-text">代表車款：${esc(currentPriceItem.examples)} ｜ 預估工時：${esc(currentPriceItem.duration)} 分</div>` : ''}
        </div>
        <div class="plan-list" style="margin-bottom:12px;">${plansHtml}</div>
        <div style="display:grid;gap:8px;">${addonsHtml}</div>
      </section>

      <section class="card">
        <div class="card-title"><span><span class="section-step">2</span>選擇日期、時段與洗車場</span></div>
        <div class="form-grid cols-2" style="margin-bottom:12px;">
          <div class="field">
            <label for="bfDate">預約日期</label>
            <input type="date" id="bfDate" value="${esc(f.date)}" min="${tomorrowString()}" required />
            ${closed ? `<div class="helper-text" style="color:var(--danger);">⚠ 此日期為公休日，請改選其他日期</div>` : ''}
          </div>
          <div class="field">
            <label for="bfDistrictFilter">篩選洗車場區域</label>
            <select id="bfDistrictFilter">
              <option value="全部" ${state.districtFilter === '全部' ? 'selected' : ''}>全部區域</option>
              ${districts.map((d) => `<option value="${esc(d.label)}" ${state.districtFilter === d.label ? 'selected' : ''}>${esc(d.label)}</option>`).join('')}
            </select>
          </div>
        </div>

        <div class="field" style="margin-bottom:12px;">
          <label>預約時段（每時段 2 小時）</label>
          ${closed
            ? `<div class="empty-state" style="padding:10px;">公休日不開放預約</div>`
            : Object.entries(slotGroups)
                .map(
                  ([period, list]) => `
                    <div class="slot-group-title">${esc(period)}時段</div>
                    <div class="slot-grid">
                      ${list
                        .map((s) => {
                          const booked = isSlotBooked(f.date, s.key, bookedSlotKeys)
                          return `<button type="button" class="slot-btn ${f.slot === s.key ? 'active' : ''}" data-slot="${esc(s.key)}" ${booked ? 'disabled' : ''}>
                            ${esc(formatSlotDisplay(s.timeRange))}${booked ? '（已約滿）' : ''}
                          </button>`
                        })
                        .join('')}
                    </div>
                  `
                )
                .join('')}
        </div>

        <div class="field">
          <label for="bfLocation">預約洗車場地點</label>
          <select id="bfLocation">
            ${filteredLocations
              .map(
                (l) =>
                  `<option value="${esc(l.name)}" ${f.location === l.name ? 'selected' : ''}>${esc(l.name)}（${esc(l.address)}）</option>`
              )
              .join('')}
          </select>
        </div>
      </section>

      <section class="card">
        <div class="card-title"><span><span class="section-step">3</span>填寫聯絡與愛車資訊</span></div>
        <div class="form-grid cols-2">
          <div class="field">
            <label for="bfName">聯絡姓名 *</label>
            <input id="bfName" type="text" placeholder="例如：陳先生" value="${esc(f.name)}" required />
          </div>
          <div class="field">
            <label for="bfPhone">聯絡電話 *</label>
            <input id="bfPhone" type="tel" placeholder="例如：0912-345-678" value="${esc(f.phone)}" required />
          </div>
          <div class="field">
            <label for="bfDistrict">所在縣市區</label>
            <select id="bfDistrict">
              <option value="">請選擇縣市區</option>
              ${districts.map((d) => `<option value="${esc(d.label)}" ${f.district === d.label ? 'selected' : ''}>${esc(d.label)}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="bfPlate">車牌號碼 *</label>
            <input id="bfPlate" type="text" placeholder="例如：ABC-1234" value="${esc(f.plate)}" required />
          </div>
        </div>
        <div class="field" style="margin-top:12px;">
          <label for="bfNote">對洗車的期待 / 備註</label>
          <textarea id="bfNote" placeholder="例如：蚊蟲較多、有鍍膜／包膜、輪框加強等">${esc(f.customerNote)}</textarea>
        </div>

        <div class="price-summary">
          <div>
            <div class="total-label">預估總金額（已含投幣洗車費・免車馬費）</div>
            <div class="helper-text">${esc(f.carType)}｜方案 ${esc(f.planCode)}${calc.validAddons.length ? `＋${calc.validAddons.length} 項加購` : ''}</div>
          </div>
          <div class="total-amount">$${calc.total.toLocaleString()}</div>
        </div>

        ${submitButton}
      </section>
    </form>
  `
}

function renderNeedLoginCard(desc) {
  return `
    <section class="card" style="text-align:center;padding:28px 16px;">
      <div style="font-size:36px;margin-bottom:8px;">💬</div>
      <h3 style="margin-bottom:8px;">請先透過 LINE 登入</h3>
      <p class="helper-text" style="margin-bottom:16px;">${esc(desc)}</p>
      ${isLiveMode()
        ? `<button type="button" id="loginCardBtn" class="btn btn-line">以 LINE 一鍵登入</button>`
        : `<p class="helper-text">請在上方「預覽模式」切換為會員或管理員視角查看功能。</p>`}
    </section>
  `
}

function renderHistoryTab() {
  if (!state.me) {
    return renderNeedLoginCard('登入後即可查看您所有的預約狀態與歷史服務紀錄。')
  }
  const bookings = state.me.bookings || []
  return `
    <section class="card">
      <div class="card-title"><span>我的預約與洗車紀錄（${bookings.length} 筆）</span></div>
      ${bookings.length === 0
        ? `<div class="empty-state">目前還沒有預約紀錄，快去預約第一次到點鍍膜吧！</div>`
        : bookings
            .map(
              (b) => `
              <div class="list-item">
                <div class="list-item-head">
                  <strong>${esc(b.date)} ｜ ${esc(b.slot)}</strong>
                  <span class="badge badge-status-${esc(b.status)}">${esc(b.status)}</span>
                </div>
                <div class="list-meta">
                  <div>單號：${esc(b.id)}</div>
                  <div>地點：${esc(b.location)}</div>
                  <div>車輛：${esc(b.plate)}（${esc(b.carType)}）</div>
                  <div>方案：${esc(b.plan)}${b.addons ? ` ＋ ${esc(b.addons)}` : ''}</div>
                  <div>金額：<strong style="color:var(--gold-light);">$${Number(b.amount || 0).toLocaleString()}</strong></div>
                  ${b.customerNote ? `<div>我的備註：${esc(b.customerNote)}</div>` : ''}
                </div>
                ${b.serviceNote ? `<div class="service-note-box"><strong>技師服務紀錄：</strong>${esc(b.serviceNote)}</div>` : ''}
                ${b.status === '待確認' ? `<div style="margin-top:10px;text-align:right;"><button type="button" class="btn btn-danger btn-sm" data-cancel-booking="${esc(b.id)}">取消預約</button></div>` : ''}
              </div>
            `
            )
            .join('')}
    </section>
  `
}

function renderProfileTab() {
  if (!state.me) {
    return renderNeedLoginCard('登入後即可維護會員資料、設定所在地並登記多台愛車車牌與車型。')
  }
  const p = state.me.profile || {}
  const { districts, priceTable } = state.bootstrap
  const vehicles = state.me.vehicles || []

  return `
    <section class="card">
      <div class="card-title"><span>會員資料</span></div>
      <div class="field" style="margin-bottom:12px;">
        <label>我的 LINE_ID（設定管理員時請複製貼到「系統設定!B2」）</label>
        <div style="display:flex;gap:8px;">
          <input type="text" value="${esc(state.me.user.userId)}" readonly />
          <button type="button" id="copyLineIdBtn" class="btn btn-secondary btn-sm" style="white-space:nowrap;">複製</button>
        </div>
      </div>
      <form id="profileForm">
        <div class="form-grid cols-2">
          <div class="field">
            <label for="pfName">姓名</label>
            <input id="pfName" type="text" value="${esc(p.name)}" required />
          </div>
          <div class="field">
            <label for="pfPhone">聯絡電話</label>
            <input id="pfPhone" type="tel" value="${esc(p.phone)}" placeholder="0912-345-678" />
          </div>
          <div class="field" style="grid-column:1 / -1;">
            <label for="pfDistrict">所在縣市區</label>
            <select id="pfDistrict">
              <option value="">請選擇縣市區</option>
              ${districts.map((d) => `<option value="${esc(d.label)}" ${p.district === d.label ? 'selected' : ''}>${esc(d.label)}</option>`).join('')}
            </select>
          </div>
          <div class="field" style="grid-column:1 / -1;">
            <label for="pfNote">對洗車的期待／偏好備註</label>
            <textarea id="pfNote" placeholder="例如：偏好下午時段、有包膜需溫和藥劑">${esc(p.note)}</textarea>
          </div>
        </div>
        <button type="submit" class="btn btn-primary btn-block" style="margin-top:12px;">儲存會員資料</button>
      </form>
    </section>

    <section class="card">
      <div class="card-title"><span>我的愛車（${vehicles.length} 台）</span></div>
      ${vehicles.length === 0
        ? `<div class="empty-state">尚未登記車輛，可在下方新增（支援一人多車）。</div>`
        : vehicles
            .map(
              (v) => `
              <div class="list-item" style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
                <div>
                  <div style="font-weight:700;color:#fff;">${esc(v.plate)}</div>
                  <div class="helper-text">${esc(v.carType)}${v.note ? ` ｜ ${esc(v.note)}` : ''}</div>
                </div>
                <button type="button" class="btn btn-danger btn-sm" data-delete-vehicle="${esc(v.id)}">刪除</button>
              </div>
            `
            )
            .join('')}

      <form id="addVehicleForm" style="margin-top:14px;padding-top:14px;border-top:1px solid var(--border);">
        <div class="form-grid cols-2">
          <div class="field">
            <label for="vfPlate">新增車牌 *</label>
            <input id="vfPlate" type="text" placeholder="例如：XYZ-5678" value="${esc(state.vehicleForm.plate)}" required />
          </div>
          <div class="field">
            <label for="vfCarType">車型 *</label>
            <select id="vfCarType" required>
              <option value="">請選擇車型</option>
              ${priceTable.map((pt) => `<option value="${esc(pt.carType)}" ${state.vehicleForm.carType === pt.carType ? 'selected' : ''}>[${esc(pt.category)}] ${esc(pt.carType)}</option>`).join('')}
            </select>
          </div>
          <div class="field" style="grid-column:1 / -1;">
            <label for="vfNote">車輛備註（選填）</label>
            <input id="vfNote" type="text" placeholder="例如：消光黑／有裝手機架／車漆較軟" value="${esc(state.vehicleForm.note)}" />
          </div>
        </div>
        <button type="submit" class="btn btn-secondary btn-block" style="margin-top:10px;">＋ 新增愛車</button>
      </form>
    </section>
  `
}

function renderMessagesTab() {
  if (!state.me) {
    return renderNeedLoginCard('登入後即可直接傳訊給管理者詢問車況、改期或報價，並隨時查閱回覆紀錄。')
  }
  const messages = state.me.messages || []
  return `
    <section class="card">
      <div class="card-title"><span>訊息留言紀錄</span></div>
      <div class="chat-box">
        ${messages.length === 0
          ? `<div class="empty-state">尚無留言紀錄，有問題歡迎隨時傳訊給我們！</div>`
          : messages
              .map(
                (m) => `
                <div class="bubble ${m.sender === '管理員' ? 'bubble-admin' : 'bubble-member'}">
                  <div style="font-size:11px;font-weight:700;color:var(--gold-light);margin-bottom:2px;">${esc(m.sender)}</div>
                  <div>${esc(m.content).replace(/\n/g, '<br>')}</div>
                  <div class="bubble-time">${esc(m.createdAt)}</div>
                </div>
              `
              )
              .join('')}
      </div>
      <form id="messageForm">
        <div class="field">
          <textarea id="msgContent" placeholder="輸入想給管理者的訊息（例如詢問雨天改期、車況評估）…" required>${esc(state.messageInput)}</textarea>
        </div>
        <button type="submit" class="btn btn-primary btn-block" style="margin-top:10px;">傳送訊息</button>
      </form>
    </section>
  `
}

function renderAdminBookingsSubTab() {
  const bookings = (state.adminData && state.adminData.bookings) || []
  const filtered =
    state.adminStatusFilter === '全部'
      ? bookings
      : bookings.filter((b) => b.status === state.adminStatusFilter)

  return `
    <div class="chip-row" style="margin-bottom:12px;">
      ${['全部', ...BOOKING_STATUSES]
        .map(
          (st) =>
            `<button type="button" class="chip-btn ${state.adminStatusFilter === st ? 'active' : ''}" data-admin-filter="${st}">${st}</button>`
        )
        .join('')}
    </div>
    ${filtered.length === 0
      ? `<div class="empty-state">此狀態目前無預約紀錄。</div>`
      : filtered
          .map(
            (b) => `
            <div class="list-item" data-admin-booking="${esc(b.id)}">
              <div class="list-item-head">
                <strong>${esc(b.name)}｜${esc(b.phone)}</strong>
                <span class="badge badge-status-${esc(b.status)}">${esc(b.status)}</span>
              </div>
              <div class="list-meta" style="margin-bottom:8px;">
                <div>單號：${esc(b.id)} ｜ 來源：${esc(b.source || 'direct')}</div>
                <div>車輛：${esc(b.plate)}（${esc(b.carType)}）</div>
                <div>方案：${esc(b.plan)}${b.addons ? ` ＋ ${esc(b.addons)}` : ''}</div>
                ${b.customerNote ? `<div>客戶備註：${esc(b.customerNote)}</div>` : ''}
              </div>
              <div class="form-grid cols-2">
                <div class="field">
                  <label>狀態</label>
                  <select class="ab-status">
                    ${BOOKING_STATUSES.map((st) => `<option value="${st}" ${b.status === st ? 'selected' : ''}>${st}</option>`).join('')}
                  </select>
                </div>
                <div class="field">
                  <label>金額</label>
                  <input type="number" class="ab-amount" value="${esc(b.amount)}" />
                </div>
                <div class="field">
                  <label>日期</label>
                  <input type="date" class="ab-date" value="${esc(b.date)}" />
                </div>
                <div class="field">
                  <label>時段</label>
                  <input type="text" class="ab-slot" value="${esc(b.slot)}" />
                </div>
                <div class="field" style="grid-column:1 / -1;">
                  <label>地點</label>
                  <input type="text" class="ab-location" value="${esc(b.location)}" />
                </div>
                <div class="field" style="grid-column:1 / -1;">
                  <label>服務紀錄（會員端可見）</label>
                  <textarea class="ab-service-note" placeholder="填入施工狀況、下次維護建議…">${esc(b.serviceNote)}</textarea>
                </div>
              </div>
              <button type="button" class="btn btn-primary btn-sm btn-block" style="margin-top:8px;" data-save-admin-booking="${esc(b.id)}">儲存此筆預約與服務紀錄</button>
            </div>
          `
          )
          .join('')}
  `
}

function renderAdminMessagesSubTab() {
  const messages = (state.adminData && state.adminData.messages) || []
  const byMember = {}
  messages.forEach((m) => {
    if (!byMember[m.lineId]) byMember[m.lineId] = { name: m.name, lineId: m.lineId, items: [], unread: 0 }
    byMember[m.lineId].items.push(m)
    if (m.sender === '會員' && m.read !== 'Y') byMember[m.lineId].unread++
  })
  const groups = Object.values(byMember)
  if (groups.length === 0) return `<div class="empty-state">目前沒有任何會員留言。</div>`

  if (!state.adminReplyTarget && groups.length > 0) {
    state.adminReplyTarget = groups[0].lineId
  }
  const activeGroup = byMember[state.adminReplyTarget] || groups[0]

  return `
    <div class="chip-row" style="margin-bottom:12px;">
      ${groups
        .map(
          (g) =>
            `<button type="button" class="chip-btn ${activeGroup.lineId === g.lineId ? 'active' : ''}" data-admin-msg-target="${esc(g.lineId)}">
              ${esc(g.name)}${g.unread ? `（未讀 ${g.unread}）` : ''}
            </button>`
        )
        .join('')}
    </div>
    <div class="chat-box">
      ${activeGroup.items
        .map(
          (m) => `
          <div class="bubble ${m.sender === '管理員' ? 'bubble-member' : 'bubble-admin'}">
            <div style="font-size:11px;font-weight:700;color:var(--gold-light);margin-bottom:2px;">${esc(m.sender)}</div>
            <div>${esc(m.content).replace(/\n/g, '<br>')}</div>
            <div class="bubble-time">${esc(m.createdAt)}</div>
          </div>
        `
        )
        .join('')}
    </div>
    <form id="adminReplyForm">
      <div class="field">
        <textarea id="adminReplyContent" placeholder="回覆 ${esc(activeGroup.name)}…" required>${esc(state.adminReplyInput)}</textarea>
      </div>
      <button type="submit" class="btn btn-primary btn-block" style="margin-top:10px;">送出管理員回覆</button>
    </form>
  `
}

function renderAdminOptionsSubTab() {
  const sheetNames = Object.keys(OPTION_SHEET_SCHEMAS)
  const schema = OPTION_SHEET_SCHEMAS[state.adminSelectedSheet]
  const rows = state.adminSheetDraftRows || []
  const dataStart = schema.hasHeader ? 1 : 0

  return `
    <div class="sub-tabs">
      ${sheetNames
        .map(
          (name) =>
            `<button type="button" class="chip-btn ${state.adminSelectedSheet === name ? 'active' : ''}" data-select-sheet="${esc(name)}">${esc(OPTION_SHEET_SCHEMAS[name].label)}</button>`
        )
        .join('')}
    </div>
    <div class="helper-text" style="margin-bottom:8px;">工作表：<strong>${esc(state.adminSelectedSheet)}</strong> — ${esc(schema.hint)}</div>
    <div class="table-scroll">
      <table class="opt-table">
        <thead>
          <tr>
            ${schema.columns.map((c) => `<th>${esc(c)}</th>`).join('')}
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          ${rows
            .slice(dataStart)
            .map((row, offset) => {
              const rIdx = offset + dataStart
              return `
                <tr>
                  ${schema.columns
                    .map(
                      (_, cIdx) => `
                      <td><input type="text" data-opt-row="${rIdx}" data-opt-col="${cIdx}" value="${esc(row[cIdx] ?? '')}" /></td>
                    `
                    )
                    .join('')}
                  <td><button type="button" class="btn btn-danger btn-sm" data-del-opt-row="${rIdx}">刪</button></td>
                </tr>
              `
            })
            .join('')}
        </tbody>
      </table>
    </div>
    <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap;">
      <button type="button" id="addOptRowBtn" class="btn btn-secondary btn-sm">＋ 新增一列</button>
      <button type="button" id="saveOptSheetBtn" class="btn btn-primary btn-sm">儲存並寫回 Google 試算表</button>
    </div>
  `
}

function renderAdminTab() {
  if (!state.me || !state.me.isAdmin) {
    return `<section class="card"><div class="empty-state">您目前不是指定管理員。</div></section>`
  }
  const bookings = (state.adminData && state.adminData.bookings) || []
  const unreadCount = ((state.adminData && state.adminData.messages) || []).filter(
    (m) => m.sender === '會員' && m.read !== 'Y'
  ).length

  return `
    <section class="card">
      <div class="card-title">
        <span>👑 管理員後台</span>
        <span class="helper-text">總預約 ${bookings.length} ｜ 未讀留言 ${unreadCount}</span>
      </div>
      <div class="sub-tabs">
        <button type="button" class="chip-btn ${state.adminSubTab === 'bookings' ? 'active' : ''}" data-admin-subtab="bookings">預約／服務紀錄</button>
        <button type="button" class="chip-btn ${state.adminSubTab === 'messages' ? 'active' : ''}" data-admin-subtab="messages">會員留言${unreadCount ? ` (${unreadCount})` : ''}</button>
        <button type="button" class="chip-btn ${state.adminSubTab === 'options' ? 'active' : ''}" data-admin-subtab="options">編輯選項工作表</button>
      </div>
      ${state.adminSubTab === 'bookings'
        ? renderAdminBookingsSubTab()
        : state.adminSubTab === 'messages'
          ? renderAdminMessagesSubTab()
          : renderAdminOptionsSubTab()}
    </section>
  `
}

function renderBottomNav() {
  const isAdmin = state.me && state.me.isAdmin
  const items = [
    { id: 'book', icon: '✨', label: '預約' },
    { id: 'history', icon: '📋', label: '紀錄' },
    { id: 'profile', icon: '🚗', label: '會員/愛車' },
    { id: 'messages', icon: '💬', label: '留言' }
  ]
  if (isAdmin) {
    items.push({ id: 'admin', icon: '👑', label: '管理' })
  }
  return `
    <nav class="bottom-nav">
      <div class="bottom-nav-inner">
        ${items
          .map(
            (it) =>
              `<button type="button" class="nav-btn ${state.activeTab === it.id ? 'active' : ''}" data-tab="${it.id}">
                <span class="nav-icon">${it.icon}</span>
                <span>${it.label}</span>
              </button>`
          )
          .join('')}
      </div>
    </nav>
  `
}

function render() {
  const app = document.getElementById('app')
  if (state.loading) {
    app.innerHTML = `<div class="loading-box">${esc(state.loadingText)}</div>`
    return
  }

  if (!state.bootstrap) {
    app.innerHTML = `
      <main class="app-shell">
        <section class="card" style="text-align:center;padding:28px 16px;">
          <h3 style="margin-bottom:8px;color:var(--danger);">資料載入失敗</h3>
          <p class="helper-text" style="margin-bottom:16px;">${esc(state.fatalError || '請檢查網路連線後重試')}</p>
          <button type="button" class="btn btn-primary" onclick="location.reload()">重新載入</button>
        </section>
      </main>
    `
    return
  }

  let content = ''
  if (state.activeTab === 'book') content = renderBookingTab()
  if (state.activeTab === 'history') content = renderHistoryTab()
  if (state.activeTab === 'profile') content = renderProfileTab()
  if (state.activeTab === 'messages') content = renderMessagesTab()
  if (state.activeTab === 'admin') content = renderAdminTab()

  app.innerHTML = `
    <main class="app-shell">
      ${renderDemoBanner()}
      ${renderHero()}
      ${content}
    </main>
    ${renderBottomNav()}
    ${state.toast ? `<div class="toast ${state.toast.isError ? 'error' : ''}">${esc(state.toast.text)}</div>` : ''}
  `
  bindEvents()
}

function bindEvents() {
  const roleSel = document.getElementById('demoRoleSelect')
  if (roleSel) {
    roleSel.addEventListener('change', async (e) => {
      setDemoRole(e.target.value)
      await refreshAllData()
      render()
    })
  }
  const resetBtn = document.getElementById('demoResetBtn')
  if (resetBtn) {
    resetBtn.addEventListener('click', async () => {
      resetDemoState()
      await refreshAllData()
      showToast('已重置預覽資料')
    })
  }

  document.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeTab = btn.dataset.tab
      render()
      window.scrollTo({ top: 0, behavior: 'smooth' })
    })
  })

  const loginBtn = document.getElementById('loginToBookBtn')
  if (loginBtn) {
    loginBtn.addEventListener('click', () => {
      saveBookingDraft(state.bookingForm)
      if (!triggerLineLogin()) {
        showToast('尚未設定 LINE LIFF_ID，請先建立 LIFF 並貼上 LIFF ID', true)
      }
    })
  }
  const loginCardBtn = document.getElementById('loginCardBtn')
  if (loginCardBtn) {
    loginCardBtn.addEventListener('click', () => {
      if (!triggerLineLogin()) {
        showToast('尚未設定 LINE LIFF_ID，請先建立 LIFF 並貼上 LIFF ID', true)
      }
    })
  }

  // Booking form bindings
  const bfCarType = document.getElementById('bfCarType')
  if (bfCarType) {
    bfCarType.addEventListener('change', (e) => {
      state.bookingForm.carType = e.target.value
      const item = state.bootstrap.priceTable.find((p) => p.carType === e.target.value)
      if (item && item.category !== '機車') {
        state.bookingForm.addons = state.bookingForm.addons.filter((a) => a !== 'helmet')
      }
      render()
    })
  }
  document.querySelectorAll('[data-plan]').forEach((el) => {
    el.addEventListener('click', () => {
      state.bookingForm.planCode = el.dataset.plan
      render()
    })
  })
  document.querySelectorAll('.addon-check').forEach((el) => {
    el.addEventListener('change', (e) => {
      const code = e.target.value
      if (e.target.checked) {
        if (!state.bookingForm.addons.includes(code)) state.bookingForm.addons.push(code)
      } else {
        state.bookingForm.addons = state.bookingForm.addons.filter((a) => a !== code)
      }
      render()
    })
  })
  document.querySelectorAll('[data-pick-vehicle]').forEach((el) => {
    el.addEventListener('click', () => {
      const v = (state.me.vehicles || []).find((it) => it.id === el.dataset.pickVehicle)
      if (v) {
        state.bookingForm.plate = v.plate
        state.bookingForm.carType = v.carType
        render()
      }
    })
  })
  const bfDate = document.getElementById('bfDate')
  if (bfDate) {
    bfDate.addEventListener('change', (e) => {
      state.bookingForm.date = e.target.value
      if (isSlotBooked(e.target.value, state.bookingForm.slot, state.bootstrap.bookedSlotKeys)) {
        state.bookingForm.slot = ''
      }
      render()
    })
  }
  const bfDistrictFilter = document.getElementById('bfDistrictFilter')
  if (bfDistrictFilter) {
    bfDistrictFilter.addEventListener('change', (e) => {
      state.districtFilter = e.target.value
      render()
    })
  }
  document.querySelectorAll('[data-slot]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.bookingForm.slot = btn.dataset.slot
      render()
    })
  })
  const bindInput = (id, key) => {
    const el = document.getElementById(id)
    if (el) el.addEventListener('input', (e) => (state.bookingForm[key] = e.target.value))
  }
  bindInput('bfLocation', 'location')
  bindInput('bfName', 'name')
  bindInput('bfPhone', 'phone')
  bindInput('bfDistrict', 'district')
  bindInput('bfPlate', 'plate')
  bindInput('bfNote', 'customerNote')

  const bookingForm = document.getElementById('bookingForm')
  if (bookingForm) {
    bookingForm.addEventListener('submit', async (e) => {
      e.preventDefault()
      const errs = validateBookingInput(state.bookingForm)
      if (errs.length > 0) {
        showToast(errs[0], true)
        return
      }
      if (isDateClosed(state.bookingForm.date, state.bootstrap.publicSettings.closedDates)) {
        showToast('該日期為公休日，請改選其他日期', true)
        return
      }
      state.submitting = true
      render()
      try {
        const res = await apiCreateBooking(state.accessToken, {
          ...state.bookingForm,
          source: state.trafficSource
        })
        clearBookingDraft()
        trackPixelSchedule(res.booking.amount)
        await sendLineChatSummary(
          `✅ 我已完成預約\n單號：${res.booking.id}\n時間：${res.booking.date} ${res.booking.slot}\n地點：${res.booking.location}\n車輛：${res.booking.plate}（${res.booking.carType}）\n方案：${res.booking.plan}\n預估金額：$${res.booking.amount}`
        )
        await refreshAllData()
        state.activeTab = 'history'
        showToast('預約成功！已同步登記會員與愛車資料')
      } catch (err) {
        showToast(err.message || '預約失敗', true)
      } finally {
        state.submitting = false
        render()
      }
    })
  }

  // Cancel booking
  document.querySelectorAll('[data-cancel-booking]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('確定要取消這筆預約嗎？')) return
      try {
        await apiCancelMyBooking(state.accessToken, btn.dataset.cancelBooking)
        await refreshAllData()
        showToast('已取消預約')
      } catch (err) {
        showToast(err.message || '取消失敗', true)
      }
    })
  })

  // Profile & vehicles
  const copyBtn = document.getElementById('copyLineIdBtn')
  if (copyBtn) {
    copyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(state.me.user.userId)
        showToast('已複製 LINE_ID')
      } catch {
        showToast('請手動選取複製', true)
      }
    })
  }
  const profileForm = document.getElementById('profileForm')
  if (profileForm) {
    profileForm.addEventListener('submit', async (e) => {
      e.preventDefault()
      try {
        await apiSaveProfile(state.accessToken, {
          name: document.getElementById('pfName').value,
          phone: document.getElementById('pfPhone').value,
          district: document.getElementById('pfDistrict').value,
          note: document.getElementById('pfNote').value
        })
        await refreshAllData()
        showToast('會員資料已儲存')
      } catch (err) {
        showToast(err.message || '儲存失敗', true)
      }
    })
  }
  const addVehicleForm = document.getElementById('addVehicleForm')
  if (addVehicleForm) {
    addVehicleForm.addEventListener('submit', async (e) => {
      e.preventDefault()
      try {
        await apiAddVehicle(state.accessToken, {
          plate: document.getElementById('vfPlate').value,
          carType: document.getElementById('vfCarType').value,
          note: document.getElementById('vfNote').value
        })
        state.vehicleForm = { plate: '', carType: '', note: '' }
        await refreshAllData()
        showToast('已新增愛車')
      } catch (err) {
        showToast(err.message || '新增失敗', true)
      }
    })
  }
  document.querySelectorAll('[data-delete-vehicle]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await apiDeleteVehicle(state.accessToken, btn.dataset.deleteVehicle)
        await refreshAllData()
        showToast('已刪除車輛')
      } catch (err) {
        showToast(err.message || '刪除失敗', true)
      }
    })
  })

  // Messages
  const msgInput = document.getElementById('msgContent')
  if (msgInput) msgInput.addEventListener('input', (e) => (state.messageInput = e.target.value))
  const messageForm = document.getElementById('messageForm')
  if (messageForm) {
    messageForm.addEventListener('submit', async (e) => {
      e.preventDefault()
      try {
        await apiSendMessage(state.accessToken, state.messageInput)
        state.messageInput = ''
        await refreshAllData()
        showToast('訊息已送出，管理員將儘快回覆')
      } catch (err) {
        showToast(err.message || '傳送失敗', true)
      }
    })
  }

  // Admin bindings
  document.querySelectorAll('[data-admin-subtab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.adminSubTab = btn.dataset.adminSubtab
      if (state.adminSubTab === 'options') syncAdminOptionDraft()
      render()
    })
  })
  document.querySelectorAll('[data-admin-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.adminStatusFilter = btn.dataset.adminFilter
      render()
    })
  })
  document.querySelectorAll('[data-save-admin-booking]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.saveAdminBooking
      const card = btn.closest('[data-admin-booking]')
      try {
        await apiAdminUpdateBooking(state.accessToken, {
          id,
          status: card.querySelector('.ab-status').value,
          amount: card.querySelector('.ab-amount').value,
          date: card.querySelector('.ab-date').value,
          slot: card.querySelector('.ab-slot').value,
          location: card.querySelector('.ab-location').value,
          serviceNote: card.querySelector('.ab-service-note').value
        })
        await refreshAllData()
        showToast('已更新預約與服務紀錄')
      } catch (err) {
        showToast(err.message || '更新失敗', true)
      }
    })
  })
  document.querySelectorAll('[data-admin-msg-target]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.adminReplyTarget = btn.dataset.adminMsgTarget
      render()
    })
  })
  const adminReplyInput = document.getElementById('adminReplyContent')
  if (adminReplyInput) adminReplyInput.addEventListener('input', (e) => (state.adminReplyInput = e.target.value))
  const adminReplyForm = document.getElementById('adminReplyForm')
  if (adminReplyForm) {
    adminReplyForm.addEventListener('submit', async (e) => {
      e.preventDefault()
      try {
        await apiAdminReplyMessage(state.accessToken, state.adminReplyTarget, state.adminReplyInput)
        state.adminReplyInput = ''
        await refreshAllData()
        showToast('已回覆會員')
      } catch (err) {
        showToast(err.message || '回覆失敗', true)
      }
    })
  }

  document.querySelectorAll('[data-select-sheet]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.adminSelectedSheet = btn.dataset.selectSheet
      syncAdminOptionDraft()
      render()
    })
  })
  document.querySelectorAll('[data-opt-row]').forEach((inp) => {
    inp.addEventListener('input', (e) => {
      const r = Number(e.target.dataset.optRow)
      const c = Number(e.target.dataset.optCol)
      if (!state.adminSheetDraftRows[r]) state.adminSheetDraftRows[r] = []
      state.adminSheetDraftRows[r][c] = e.target.value
    })
  })
  document.querySelectorAll('[data-del-opt-row]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const r = Number(btn.dataset.delOptRow)
      state.adminSheetDraftRows.splice(r, 1)
      render()
    })
  })
  const addOptRowBtn = document.getElementById('addOptRowBtn')
  if (addOptRowBtn) {
    addOptRowBtn.addEventListener('click', () => {
      const schema = OPTION_SHEET_SCHEMAS[state.adminSelectedSheet]
      state.adminSheetDraftRows.push(schema.columns.map(() => ''))
      render()
    })
  }
  const saveOptSheetBtn = document.getElementById('saveOptSheetBtn')
  if (saveOptSheetBtn) {
    saveOptSheetBtn.addEventListener('click', async () => {
      try {
        const res = await apiAdminSaveOptionSheet(
          state.accessToken,
          state.adminSelectedSheet,
          state.adminSheetDraftRows
        )
        if (res.bootstrap) state.bootstrap = res.bootstrap
        await refreshAllData()
        showToast(`已儲存「${state.adminSelectedSheet}」至試算表`)
      } catch (err) {
        showToast(err.message || '儲存失敗', true)
      }
    })
  }
}

boot()
