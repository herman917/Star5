import './styles.css'
import { isLiveMode, isLiffConfigured, APP_META } from './config.js'
import { INITIAL_MOCK_DATA } from './mockData.js'
import {
  PLANS,
  ADDONS,
  BOOKING_STATUSES,
  OPERATOR_EDITABLE_STATUSES,
  OPTION_SHEET_SCHEMAS,
  calculatePrice,
  formatSlotDisplay,
  isDateClosed,
  isSlotBooked,
  validateBookingInput,
  validateReviewInput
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
  apiSubmitReview,
  apiSendMessage,
  apiOperatorGetAll,
  apiOperatorAcceptBooking,
  apiOperatorUpdateBooking,
  apiOperatorReplyMessage,
  apiAdminGetAll,
  apiAdminReplyMessage,
  apiAdminSaveOptionSheet
} from './api.js'

const state = {
  loading: true,
  loadingText: '正在載入「晶X5 預約到點鍍膜」資料…',
  fatalError: '',
  activeTab: 'book', // 'book' | 'history' | 'ratings' | 'profile' | 'messages' | 'operator' | 'admin'
  operatorSubTab: 'pool', // 'pool' | 'mine' | 'messages'
  operatorReplyTarget: '',
  operatorReplyInput: '',
  adminSubTab: 'options', // 'options' | 'monitor' | 'messages'
  adminStatusFilter: '全部',
  adminSelectedSheet: '系統設定',
  adminSheetDraftRows: [],
  adminReplyTarget: '',
  accessToken: '',
  bootstrap: null,
  me: null,
  operatorData: null,
  adminData: null,
  trafficSource: 'direct',
  toast: null,
  busyText: '',
  submitting: false,
  pixelLoaded: false,
  districtFilter: '全部',
  reviewDrafts: {}, // { [bookingId]: { ratingAttitude, ratingQuality, reviewComment } }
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

async function runAction(subLabel, task) {
  if (state.busyText) return
  state.busyText = subLabel || '正在與伺服器同步…'
  render()
  try {
    await task()
  } catch (err) {
    showToast(err.message || '操作失敗，請再試一次', true)
  } finally {
    state.busyText = ''
    render()
  }
}

function renderBusyOverlay() {
  return `
    <div class="busy-overlay" role="status" aria-live="polite" aria-busy="true">
      <div class="busy-card">
        <div class="spinner"></div>
        <div class="busy-title">系統處理中，請稍候…</div>
        <div class="busy-sub">${esc(state.busyText)}</div>
      </div>
    </div>
  `
}

function tomorrowString() {
  const d = new Date()
  d.setDate(d.getDate() + 1)
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function renderStars(count) {
  const n = Math.max(0, Math.min(5, Math.round(Number(count) || 0)))
  return '★'.repeat(n) + '☆'.repeat(5 - n)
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

function syncAdminOptionDraft() {
  if (!state.adminData || !state.adminData.optionSheets) return
  const rows = state.adminData.optionSheets[state.adminSelectedSheet] || []
  state.adminSheetDraftRows = rows.map((r) => [...r])
}

async function loadRoleData() {
  if (isLiveMode() && !state.accessToken) {
    state.me = null
    state.operatorData = null
    state.adminData = null
    return
  }
  state.me = await apiGetMe(state.accessToken)
  if (!state.me) {
    state.operatorData = null
    state.adminData = null
    if (state.activeTab === 'operator' || state.activeTab === 'admin') {
      state.activeTab = 'book'
    }
    return
  }

  const tasks = []
  if (state.me.isOperator) {
    tasks.push(
      apiOperatorGetAll(state.accessToken).then((d) => {
        state.operatorData = d
      })
    )
  } else {
    state.operatorData = null
    if (state.activeTab === 'operator') state.activeTab = 'book'
  }

  if (state.me.isAdmin) {
    tasks.push(
      apiAdminGetAll(state.accessToken).then((d) => {
        state.adminData = d
        syncAdminOptionDraft()
      })
    )
  } else {
    state.adminData = null
    if (state.activeTab === 'admin') state.activeTab = 'book'
  }

  await Promise.all(tasks)
}

async function refreshAllData() {
  state.bootstrap = await apiBootstrap()
  initMetaPixel(state.bootstrap.publicSettings.metaPixelId)
  await loadRoleData()
  hydrateBookingDefaults()
}

async function loadMemberInBackground() {
  if (isLiveMode() && !state.accessToken) {
    state.me = null
    state.operatorData = null
    state.adminData = null
    return
  }
  try {
    await loadRoleData()
    hydrateBookingDefaults()
    render()
  } catch (err) {
    console.warn('會員資料載入失敗：', err)
    state.accessToken = ''
    state.me = null
    state.operatorData = null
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
          <option value="member" ${role === 'member' ? 'selected' : ''}>使用者視角（王小明）</option>
          <option value="operator" ${role === 'operator' ? 'selected' : ''}>經營者視角（蕭B師傅・可接單）</option>
          <option value="admin" ${role === 'admin' ? 'selected' : ''}>管理者視角（設定選項・不可接單）</option>
          <option value="guest" ${role === 'guest' ? 'selected' : ''}>陌生訪客（廣告落地）</option>
        </select>
        <button id="demoResetBtn" type="button">重置</button>
      </div>
    </div>
  `
}

function getIdentityBadges() {
  if (!state.me) return '訪客預覽中'
  const tags = []
  if (state.me.isAdmin) tags.push('👑 管理者')
  if (state.me.isOperator) tags.push('🛠️ 經營者')
  if (tags.length === 0) tags.push('👤 會員')
  return `${tags.join(' / ')}｜${esc(state.me.operatorName || state.me.user.displayName)}`
}

function renderHero() {
  const settings = state.bootstrap.publicSettings
  const fbUrl = settings.facebookUrl || 'https://www.facebook.com/'
  return `
    <header class="hero">
      <div class="hero-brand">STAR5 • DETAILING</div>
      <h1>${esc(settings.shopName)}</h1>
      <div class="hero-sub">${esc(settings.serviceArea)}</div>
      <div class="hero-actions">
        <a class="pill-fb" href="${esc(fbUrl)}" target="_blank" rel="noopener noreferrer">📘 看 Facebook 施工實績</a>
        <span class="pill-user">${getIdentityBadges()}</span>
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
        : `<p class="helper-text">請在上方「預覽模式」切換身份查看功能。</p>`}
    </section>
  `
}

function renderReviewArea(b) {
  if (b.status !== '已完成') return ''
  if (b.reviewedAt && b.ratingAttitude >= 1) {
    return `
      <div class="review-box">
        <div style="font-weight:700;color:var(--gold-light);font-size:13px;margin-bottom:4px;">✅ 您已完成本次服務評價</div>
        <div style="font-size:13px;">服務態度：<span style="color:#fbbf24;">${renderStars(b.ratingAttitude)}</span>（${b.ratingAttitude}）</div>
        <div style="font-size:13px;">施工品質：<span style="color:#fbbf24;">${renderStars(b.ratingQuality)}</span>（${b.ratingQuality}）</div>
        ${b.reviewComment ? `<div class="helper-text" style="margin-top:4px;color:var(--text);">「${esc(b.reviewComment)}」</div>` : ''}
      </div>
    `
  }

  const draft = state.reviewDrafts[b.id] || { ratingAttitude: 5, ratingQuality: 5, reviewComment: '' }
  const starButtons = (field, value) =>
    [1, 2, 3, 4, 5]
      .map(
        (n) =>
          `<button type="button" class="star-btn ${n <= value ? 'active' : ''}" data-star-booking="${esc(b.id)}" data-star-field="${field}" data-star-val="${n}" aria-label="${n} 顆星">★</button>`
      )
      .join('')

  return `
    <div class="review-box">
      <div style="font-weight:700;color:var(--gold-light);font-size:13px;margin-bottom:8px;">⭐ 為本次洗車服務評分（經營者：${esc(b.operatorName || '晶X5 團隊')}）</div>
      <div class="star-group">
        <span>服務態度</span>
        <div class="star-row">${starButtons('ratingAttitude', draft.ratingAttitude)}</div>
      </div>
      <div class="star-group">
        <span>施工品質</span>
        <div class="star-row">${starButtons('ratingQuality', draft.ratingQuality)}</div>
      </div>
      <div class="field" style="margin-top:8px;">
        <textarea class="review-comment-input" data-review-comment="${esc(b.id)}" placeholder="歡迎分享本次洗車感受（選填）…">${esc(draft.reviewComment)}</textarea>
      </div>
      <button type="button" class="btn btn-primary btn-sm btn-block" style="margin-top:8px;" data-submit-review="${esc(b.id)}">送出評價</button>
    </div>
  `
}

function renderHistoryTab() {
  if (!state.me) {
    return renderNeedLoginCard('登入後即可查看您所有的預約狀態、負責經營者、歷史服務紀錄並進行評價。')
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
                ${b.operatorName
                  ? `<div class="operator-pill">🛠️ 負責經營者：${esc(b.operatorName)}${b.acceptedAt ? `（${esc(b.acceptedAt.slice(5, 16))} 接單）` : ''}</div>`
                  : b.status !== '已取消'
                    ? `<div class="operator-pending">⏳ 等待經營者接單確認中</div>`
                    : ''}
                ${b.serviceNote ? `<div class="service-note-box"><strong>經營者服務紀錄：</strong>${esc(b.serviceNote)}</div>` : ''}
                ${renderReviewArea(b)}
                ${b.status === '待確認' ? `<div style="margin-top:10px;text-align:right;"><button type="button" class="btn btn-danger btn-sm" data-cancel-booking="${esc(b.id)}">取消預約</button></div>` : ''}
              </div>
            `
            )
            .join('')}
    </section>
  `
}

function renderOperatorStatsCards(stats = []) {
  if (!stats || stats.length === 0) {
    return `<div class="empty-state">尚未設定經營者或尚無評價資料。管理者可於「系統設定 → OPERATOR_LINE_IDS」新增經營者。</div>`
  }
  return stats
    .map(
      (s, idx) => `
      <div class="list-item">
        <div class="list-item-head">
          <strong>${idx === 0 && s.reviewCount > 0 ? '🏆 ' : '🛠️ '}${esc(s.operatorName)}</strong>
          <span class="badge">${s.reviewCount > 0 ? `${renderStars(s.avgOverall)} ${s.avgOverall}` : '尚無評分'}</span>
        </div>
        <div class="stat-grid">
          <div class="stat-box">
            <div class="stat-num">${s.reviewCount > 0 ? s.avgOverall : '-'}</div>
            <div class="stat-label">綜合均分</div>
          </div>
          <div class="stat-box">
            <div class="stat-num">${s.reviewCount > 0 ? s.avgAttitude : '-'}</div>
            <div class="stat-label">服務態度</div>
          </div>
          <div class="stat-box">
            <div class="stat-num">${s.reviewCount > 0 ? s.avgQuality : '-'}</div>
            <div class="stat-label">施工品質</div>
          </div>
          <div class="stat-box">
            <div class="stat-num">${s.completedCount}</div>
            <div class="stat-label">完工筆數（${s.reviewCount} 評）</div>
          </div>
        </div>
        ${s.recentReviews && s.recentReviews.length > 0
          ? `<div style="margin-top:8px;">
              <div class="helper-text" style="margin-bottom:4px;">近期車主評論：</div>
              ${s.recentReviews
                .slice(0, 5)
                .map(
                  (r) => `
                  <div class="review-item">
                    <div style="display:flex;justify-content:space-between;gap:8px;font-size:12px;color:var(--text-muted);">
                      <span>${esc(r.customer)} ｜ ${esc(r.date)}</span>
                      <span style="color:#fbbf24;">態度 ${r.ratingAttitude}★ / 品質 ${r.ratingQuality}★</span>
                    </div>
                    ${r.comment ? `<div style="margin-top:4px;">${esc(r.comment)}</div>` : ''}
                  </div>
                `
                )
                .join('')}
            </div>`
          : ''}
      </div>
    `
    )
    .join('')
}

function renderRatingsTab() {
  const stats = (state.bootstrap && state.bootstrap.operatorStats) || []
  return `
    <section class="card">
      <div class="card-title"><span>⭐ 經營者評價統計排行</span></div>
      <div class="helper-text" style="margin-bottom:12px;">彙整所有已完工訂單之「服務態度」與「施工品質」評分，所有評論皆匿名保護車主隱私。</div>
      ${renderOperatorStatsCards(stats)}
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
        <label>我的 LINE_ID（設定管理者／經營者時請複製填入「系統設定」）</label>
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
    return renderNeedLoginCard('登入後即可直接傳訊詢問車況、改期或報價，並隨時查閱回覆紀錄。')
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
                <div class="bubble ${m.sender === '會員' ? 'bubble-member' : 'bubble-admin'}">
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
          <textarea id="msgContent" placeholder="輸入想詢問的訊息（例如雨天改期、車況評估）…" required>${esc(state.messageInput)}</textarea>
        </div>
        <button type="submit" class="btn btn-primary btn-block" style="margin-top:10px;">傳送訊息</button>
      </form>
    </section>
  `
}

function renderMessagesInbox(messages, targetKey, inputKey, formId, inputId, roleBtnAttr) {
  const byMember = {}
  messages.forEach((m) => {
    if (!byMember[m.lineId]) byMember[m.lineId] = { name: m.name, lineId: m.lineId, items: [], unread: 0 }
    byMember[m.lineId].items.push(m)
    if (m.sender === '會員' && m.read !== 'Y') byMember[m.lineId].unread++
  })
  const groups = Object.values(byMember)
  if (groups.length === 0) return `<div class="empty-state">目前沒有任何會員留言。</div>`

  if (!state[targetKey] && groups.length > 0) {
    state[targetKey] = groups[0].lineId
  }
  const activeGroup = byMember[state[targetKey]] || groups[0]

  return `
    <div class="chip-row" style="margin-bottom:12px;">
      ${groups
        .map(
          (g) =>
            `<button type="button" class="chip-btn ${activeGroup.lineId === g.lineId ? 'active' : ''}" ${roleBtnAttr}="${esc(g.lineId)}">
              ${esc(g.name)}${g.unread ? `（未讀 ${g.unread}）` : ''}
            </button>`
        )
        .join('')}
    </div>
    <div class="chat-box">
      ${activeGroup.items
        .map(
          (m) => `
          <div class="bubble ${m.sender === '會員' ? 'bubble-admin' : 'bubble-member'}">
            <div style="font-size:11px;font-weight:700;color:var(--gold-light);margin-bottom:2px;">${esc(m.sender)}</div>
            <div>${esc(m.content).replace(/\n/g, '<br>')}</div>
            <div class="bubble-time">${esc(m.createdAt)}</div>
          </div>
        `
        )
        .join('')}
    </div>
    <form id="${formId}">
      <div class="field">
        <textarea id="${inputId}" placeholder="回覆 ${esc(activeGroup.name)}…" required>${esc(state[inputKey])}</textarea>
      </div>
      <button type="submit" class="btn btn-primary btn-block" style="margin-top:10px;">送出回覆</button>
    </form>
  `
}

function renderOperatorTab() {
  if (!state.me || !state.me.isOperator) {
    return `<section class="card"><div class="empty-state">僅指定經營者可進入接單工作台。</div></section>`
  }
  const allBookings = (state.operatorData && state.operatorData.bookings) || []
  const pool = allBookings.filter((b) => b.status === '待確認' && !b.operatorId)
  const mine = allBookings.filter((b) => b.operatorId === state.me.user.userId)
  const messages = (state.operatorData && state.operatorData.messages) || []
  const unreadCount = messages.filter((m) => m.sender === '會員' && m.read !== 'Y').length

  let bodyHtml = ''
  if (state.operatorSubTab === 'pool') {
    bodyHtml =
      pool.length === 0
        ? `<div class="empty-state">目前沒有待接單的預約。</div>`
        : pool
            .map(
              (b) => `
              <div class="list-item">
                <div class="list-item-head">
                  <strong>${esc(b.date)} ｜ ${esc(b.slot)}</strong>
                  <span class="badge badge-status-待確認">待接單</span>
                </div>
                <div class="list-meta" style="margin-bottom:10px;">
                  <div>單號：${esc(b.id)} ｜ 客戶：${esc(b.name)}（${esc(b.phone)}）</div>
                  <div>地點：${esc(b.location)}</div>
                  <div>車輛：${esc(b.plate)}（${esc(b.carType)}）</div>
                  <div>方案：${esc(b.plan)}${b.addons ? ` ＋ ${esc(b.addons)}` : ''}</div>
                  <div>金額：<strong style="color:var(--gold-light);">$${Number(b.amount || 0).toLocaleString()}</strong></div>
                  ${b.customerNote ? `<div>客戶備註：${esc(b.customerNote)}</div>` : ''}
                </div>
                <button type="button" class="btn btn-primary btn-sm btn-block" data-accept-booking="${esc(b.id)}">✅ 確認接單（由 ${esc(state.me.operatorName)} 負責）</button>
              </div>
            `
            )
            .join('')
  } else if (state.operatorSubTab === 'mine') {
    bodyHtml =
      mine.length === 0
        ? `<div class="empty-state">您尚未接下任何訂單，請到「待接單池」接單。</div>`
        : mine
            .map(
              (b) => `
              <div class="list-item" data-op-booking="${esc(b.id)}">
                <div class="list-item-head">
                  <strong>${esc(b.name)}｜${esc(b.phone)}</strong>
                  <span class="badge badge-status-${esc(b.status)}">${esc(b.status)}</span>
                </div>
                <div class="list-meta" style="margin-bottom:8px;">
                  <div>單號：${esc(b.id)} ｜ 接單：${esc(b.acceptedAt || '-')}</div>
                  <div>車輛：${esc(b.plate)}（${esc(b.carType)}）</div>
                  <div>方案：${esc(b.plan)}${b.addons ? ` ＋ ${esc(b.addons)}` : ''}</div>
                  ${b.customerNote ? `<div>客戶備註：${esc(b.customerNote)}</div>` : ''}
                </div>
                <div class="form-grid cols-2">
                  <div class="field">
                    <label>狀態</label>
                    <select class="op-status">
                      ${OPERATOR_EDITABLE_STATUSES.map((st) => `<option value="${st}" ${b.status === st ? 'selected' : ''}>${st}</option>`).join('')}
                    </select>
                  </div>
                  <div class="field">
                    <label>金額</label>
                    <input type="number" class="op-amount" value="${esc(b.amount)}" />
                  </div>
                  <div class="field">
                    <label>日期</label>
                    <input type="date" class="op-date" value="${esc(b.date)}" />
                  </div>
                  <div class="field">
                    <label>時段</label>
                    <input type="text" class="op-slot" value="${esc(b.slot)}" />
                  </div>
                  <div class="field" style="grid-column:1 / -1;">
                    <label>地點</label>
                    <input type="text" class="op-location" value="${esc(b.location)}" />
                  </div>
                  <div class="field" style="grid-column:1 / -1;">
                    <label>服務紀錄（會員端可見）</label>
                    <textarea class="op-service-note" placeholder="填入施工狀況、下次維護建議…">${esc(b.serviceNote)}</textarea>
                  </div>
                </div>
                ${b.reviewedAt ? `<div class="service-note-box"><strong>客戶評價：</strong>態度 ${b.ratingAttitude}★ / 品質 ${b.ratingQuality}★ ${b.reviewComment ? `｜「${esc(b.reviewComment)}」` : ''}</div>` : ''}
                <button type="button" class="btn btn-primary btn-sm btn-block" style="margin-top:8px;" data-save-op-booking="${esc(b.id)}">儲存施工進度與服務紀錄</button>
              </div>
            `
            )
            .join('')
  } else {
    bodyHtml = renderMessagesInbox(messages, 'operatorReplyTarget', 'operatorReplyInput', 'opReplyForm', 'opReplyContent', 'data-op-msg-target')
  }

  return `
    <section class="card">
      <div class="card-title">
        <span>🛠️ 經營者接單工作台（${esc(state.me.operatorName)}）</span>
        <span class="helper-text">待接單 ${pool.length} ｜ 我的訂單 ${mine.length}</span>
      </div>
      <div class="sub-tabs">
        <button type="button" class="chip-btn ${state.operatorSubTab === 'pool' ? 'active' : ''}" data-op-subtab="pool">待接單池 (${pool.length})</button>
        <button type="button" class="chip-btn ${state.operatorSubTab === 'mine' ? 'active' : ''}" data-op-subtab="mine">我的接單 (${mine.length})</button>
        <button type="button" class="chip-btn ${state.operatorSubTab === 'messages' ? 'active' : ''}" data-op-subtab="messages">會員留言${unreadCount ? ` (${unreadCount})` : ''}</button>
      </div>
      ${bodyHtml}
    </section>
  `
}

function renderAdminMonitorSubTab() {
  const bookings = (state.adminData && state.adminData.bookings) || []
  const stats = (state.adminData && state.adminData.operatorStats) || []
  const filtered =
    state.adminStatusFilter === '全部'
      ? bookings
      : bookings.filter((b) => b.status === state.adminStatusFilter)

  return `
    <div class="readonly-notice">ℹ️ 權限說明：管理者僅負責後台選項設定與訂單／評價監控，<strong>不可接單或更改施工派工</strong>。如需接單請由指定經營者（<code>OPERATOR_LINE_IDS</code>）登入操作。</div>
    <h4 style="color:var(--gold-light);margin-bottom:8px;">經營者評價摘要</h4>
    ${renderOperatorStatsCards(stats)}
    <h4 style="color:var(--gold-light);margin:14px 0 8px;">所有預約監控（唯讀）</h4>
    <div class="chip-row" style="margin-bottom:10px;">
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
            <div class="list-item">
              <div class="list-item-head">
                <strong>${esc(b.date)} ｜ ${esc(b.slot)}</strong>
                <span class="badge badge-status-${esc(b.status)}">${esc(b.status)}</span>
              </div>
              <div class="list-meta">
                <div>單號：${esc(b.id)} ｜ 客戶：${esc(b.name)}（${esc(b.phone)}）</div>
                <div>來源：${esc(b.source || 'direct')} ｜ 地點：${esc(b.location)}</div>
                <div>車輛：${esc(b.plate)}（${esc(b.carType)}）</div>
                <div>方案：${esc(b.plan)}${b.addons ? ` ＋ ${esc(b.addons)}` : ''} ｜ <strong>$${Number(b.amount || 0).toLocaleString()}</strong></div>
                <div>負責經營者：<strong>${esc(b.operatorName || '尚未接單')}</strong>${b.acceptedAt ? `（${esc(b.acceptedAt)}）` : ''}</div>
                ${b.serviceNote ? `<div>服務紀錄：${esc(b.serviceNote)}</div>` : ''}
                ${b.reviewedAt ? `<div>客戶評價：<span style="color:#fbbf24;">態度 ${b.ratingAttitude}★ / 品質 ${b.ratingQuality}★</span> ${esc(b.reviewComment)}</div>` : ''}
              </div>
            </div>
          `
          )
          .join('')}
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

function renderAdminAboutSubTab() {
  const roles = [
    {
      title: '👀 訪客（未登入）',
      desc: '免登入瀏覽車型價目表與即時試算、查看可預約洗車場與空檔、檢視經營者評價統計及 Facebook 施工實績；送出預約時會引導以 LINE 登入並保留已選內容。'
    },
    {
      title: '👤 註冊 LINE 的使用者（會員）',
      desc: '線上預約洗車（送出即自動建立會員與車輛紀錄）、維護個人縣市區與洗車偏好、管理多台愛車、查看預約狀態與負責經營者、取消待確認訂單、完工後評分評論（服務態度／施工品質）及傳訊留言。'
    },
    {
      title: '🛠️ 經營者（OPERATOR_LINE_IDS）',
      desc: '除具備會員功能外，解鎖「接單」工作台：查看所有待接單預約並確認接單（唯一可接單角色）、更新自己接下訂單的施工狀態（已確認→施作中→已完成／已取消）與服務紀錄，並回覆會員留言。'
    },
    {
      title: '👑 管理者（ADMIN_LINE_IDS）',
      desc: '解鎖「管理」後台：編輯 5 張選項與系統設定工作表（含指派管理者與經營者）、唯讀監控全部訂單進度與經營者評價排行、回覆會員留言及查看本系統說明（嚴格不可接單）。'
    }
  ]

  return `
    <div class="list-item" style="border-color:rgba(212,175,55,0.45);">
      <div class="list-item-head" style="margin-bottom:4px;">
        <strong>系統版本資訊</strong>
        <span class="badge">v${esc(APP_META.version)}</span>
      </div>
      <div class="list-meta">
        <div>版本編號：<strong>v${esc(APP_META.version)}</strong></div>
        <div>最後更新時間：<strong>${esc(APP_META.updatedAt)}（台灣時間 UTC+8）</strong></div>
      </div>
    </div>

    <h4 style="color:var(--gold-light);margin:14px 0 8px;">四種角色功能說明</h4>
    ${roles
      .map(
        (r) => `
        <div class="list-item">
          <div style="font-weight:700;color:#fff;margin-bottom:4px;">${esc(r.title)}</div>
          <div class="helper-text" style="color:var(--text-muted);line-height:1.55;">${esc(r.desc)}</div>
        </div>
      `
      )
      .join('')}
  `
}

function renderAdminTab() {
  if (!state.me || !state.me.isAdmin) {
    return `<section class="card"><div class="empty-state">您目前不是指定管理者。</div></section>`
  }
  const bookings = (state.adminData && state.adminData.bookings) || []
  const messages = (state.adminData && state.adminData.messages) || []
  const unreadCount = messages.filter((m) => m.sender === '會員' && m.read !== 'Y').length

  return `
    <section class="card">
      <div class="card-title">
        <span>👑 管理者設定後台</span>
        <span class="helper-text">總預約 ${bookings.length} ｜ 未讀留言 ${unreadCount}</span>
      </div>
      <div class="sub-tabs">
        <button type="button" class="chip-btn ${state.adminSubTab === 'options' ? 'active' : ''}" data-admin-subtab="options">編輯選項工作表</button>
        <button type="button" class="chip-btn ${state.adminSubTab === 'monitor' ? 'active' : ''}" data-admin-subtab="monitor">訂單與評價監控</button>
        <button type="button" class="chip-btn ${state.adminSubTab === 'messages' ? 'active' : ''}" data-admin-subtab="messages">會員留言${unreadCount ? ` (${unreadCount})` : ''}</button>
        <button type="button" class="chip-btn ${state.adminSubTab === 'about' ? 'active' : ''}" data-admin-subtab="about">系統說明</button>
      </div>
      ${state.adminSubTab === 'options'
        ? renderAdminOptionsSubTab()
        : state.adminSubTab === 'monitor'
          ? renderAdminMonitorSubTab()
          : state.adminSubTab === 'about'
            ? renderAdminAboutSubTab()
            : renderMessagesInbox(messages, 'adminReplyTarget', 'adminReplyInput', 'adminReplyForm', 'adminReplyContent', 'data-admin-msg-target')}
    </section>
  `
}

function renderBottomNav() {
  const isOperator = state.me && state.me.isOperator
  const isAdmin = state.me && state.me.isAdmin
  const items = [
    { id: 'book', icon: '✨', label: '預約' },
    { id: 'history', icon: '📋', label: '紀錄' },
    { id: 'ratings', icon: '⭐', label: '評價' },
    { id: 'profile', icon: '🚗', label: '愛車' },
    { id: 'messages', icon: '💬', label: '留言' }
  ]
  if (isOperator) {
    items.push({ id: 'operator', icon: '🛠️', label: '接單' })
  }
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
  if (state.activeTab === 'ratings') content = renderRatingsTab()
  if (state.activeTab === 'profile') content = renderProfileTab()
  if (state.activeTab === 'messages') content = renderMessagesTab()
  if (state.activeTab === 'operator') content = renderOperatorTab()
  if (state.activeTab === 'admin') content = renderAdminTab()

  app.innerHTML = `
    <main class="app-shell">
      ${renderDemoBanner()}
      ${renderHero()}
      ${content}
    </main>
    ${renderBottomNav()}
    ${state.busyText ? renderBusyOverlay() : ''}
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
      state.busyText = '正在前往 LINE 登入…'
      render()
      if (!triggerLineLogin()) {
        state.busyText = ''
        showToast('尚未設定 LINE LIFF_ID，請先建立 LIFF 並貼上 LIFF ID', true)
      }
    })
  }
  const loginCardBtn = document.getElementById('loginCardBtn')
  if (loginCardBtn) {
    loginCardBtn.addEventListener('click', () => {
      state.busyText = '正在前往 LINE 登入…'
      render()
      if (!triggerLineLogin()) {
        state.busyText = ''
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
      try {
        await runAction('正在建立預約與同步會員資料…', async () => {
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
          showToast('預約成功！等待經營者接單確認')
        })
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
      await runAction('正在取消預約…', async () => {
        await apiCancelMyBooking(state.accessToken, btn.dataset.cancelBooking)
        await refreshAllData()
        showToast('已取消預約')
      })
    })
  })

  // Customer reviews
  document.querySelectorAll('[data-star-booking]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.starBooking
      const field = btn.dataset.starField
      const val = Number(btn.dataset.starVal)
      if (!state.reviewDrafts[id]) {
        state.reviewDrafts[id] = { ratingAttitude: 5, ratingQuality: 5, reviewComment: '' }
      }
      state.reviewDrafts[id][field] = val
      render()
    })
  })
  document.querySelectorAll('[data-review-comment]').forEach((el) => {
    el.addEventListener('input', (e) => {
      const id = e.target.dataset.reviewComment
      if (!state.reviewDrafts[id]) {
        state.reviewDrafts[id] = { ratingAttitude: 5, ratingQuality: 5, reviewComment: '' }
      }
      state.reviewDrafts[id].reviewComment = e.target.value
    })
  })
  document.querySelectorAll('[data-submit-review]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.submitReview
      const draft = state.reviewDrafts[id] || { ratingAttitude: 5, ratingQuality: 5, reviewComment: '' }
      const errs = validateReviewInput(draft)
      if (errs.length > 0) {
        showToast(errs[0], true)
        return
      }
      await runAction('正在送出服務評價…', async () => {
        await apiSubmitReview(state.accessToken, {
          bookingId: id,
          ratingAttitude: draft.ratingAttitude,
          ratingQuality: draft.ratingQuality,
          reviewComment: draft.reviewComment
        })
        delete state.reviewDrafts[id]
        await refreshAllData()
        showToast('感謝您的評價！統計已即時更新')
      })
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
      const payload = {
        name: document.getElementById('pfName').value,
        phone: document.getElementById('pfPhone').value,
        district: document.getElementById('pfDistrict').value,
        note: document.getElementById('pfNote').value
      }
      await runAction('正在儲存會員資料…', async () => {
        await apiSaveProfile(state.accessToken, payload)
        await refreshAllData()
        showToast('會員資料已儲存')
      })
    })
  }
  const addVehicleForm = document.getElementById('addVehicleForm')
  if (addVehicleForm) {
    addVehicleForm.addEventListener('submit', async (e) => {
      e.preventDefault()
      const payload = {
        plate: document.getElementById('vfPlate').value,
        carType: document.getElementById('vfCarType').value,
        note: document.getElementById('vfNote').value
      }
      await runAction('正在新增愛車資料…', async () => {
        await apiAddVehicle(state.accessToken, payload)
        state.vehicleForm = { plate: '', carType: '', note: '' }
        await refreshAllData()
        showToast('已新增愛車')
      })
    })
  }
  document.querySelectorAll('[data-delete-vehicle]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.deleteVehicle
      await runAction('正在刪除愛車資料…', async () => {
        await apiDeleteVehicle(state.accessToken, id)
        await refreshAllData()
        showToast('已刪除車輛')
      })
    })
  })

  // Messages
  const msgInput = document.getElementById('msgContent')
  if (msgInput) msgInput.addEventListener('input', (e) => (state.messageInput = e.target.value))
  const messageForm = document.getElementById('messageForm')
  if (messageForm) {
    messageForm.addEventListener('submit', async (e) => {
      e.preventDefault()
      const content = state.messageInput
      await runAction('正在傳送訊息…', async () => {
        await apiSendMessage(state.accessToken, content)
        state.messageInput = ''
        await refreshAllData()
        showToast('訊息已送出，將由經營者或管理員回覆')
      })
    })
  }

  // Operator bindings
  document.querySelectorAll('[data-op-subtab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.operatorSubTab = btn.dataset.opSubtab
      render()
    })
  })
  document.querySelectorAll('[data-accept-booking]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.acceptBooking
      await runAction('正在確認接單…', async () => {
        await apiOperatorAcceptBooking(state.accessToken, id)
        await refreshAllData()
        state.operatorSubTab = 'mine'
        showToast('接單成功！已移至「我的接單」並通知客戶顯示您的名字')
      })
    })
  })
  document.querySelectorAll('[data-save-op-booking]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.saveOpBooking
      const card = btn.closest('[data-op-booking]')
      const payload = {
        id,
        status: card.querySelector('.op-status').value,
        amount: card.querySelector('.op-amount').value,
        date: card.querySelector('.op-date').value,
        slot: card.querySelector('.op-slot').value,
        location: card.querySelector('.op-location').value,
        serviceNote: card.querySelector('.op-service-note').value
      }
      await runAction('正在儲存施工進度與服務紀錄…', async () => {
        await apiOperatorUpdateBooking(state.accessToken, payload)
        await refreshAllData()
        showToast('已更新施工進度與服務紀錄')
      })
    })
  })
  document.querySelectorAll('[data-op-msg-target]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.operatorReplyTarget = btn.dataset.opMsgTarget
      render()
    })
  })
  const opReplyInput = document.getElementById('opReplyContent')
  if (opReplyInput) opReplyInput.addEventListener('input', (e) => (state.operatorReplyInput = e.target.value))
  const opReplyForm = document.getElementById('opReplyForm')
  if (opReplyForm) {
    opReplyForm.addEventListener('submit', async (e) => {
      e.preventDefault()
      const target = state.operatorReplyTarget
      const content = state.operatorReplyInput
      await runAction('正在送出回覆…', async () => {
        await apiOperatorReplyMessage(state.accessToken, target, content)
        state.operatorReplyInput = ''
        await refreshAllData()
        showToast('已回覆會員')
      })
    })
  }

  // Admin bindings (no accept/edit booking!)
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
      const target = state.adminReplyTarget
      const content = state.adminReplyInput
      await runAction('正在送出回覆…', async () => {
        await apiAdminReplyMessage(state.accessToken, target, content)
        state.adminReplyInput = ''
        await refreshAllData()
        showToast('已回覆會員')
      })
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
      const sheetName = state.adminSelectedSheet
      const rows = state.adminSheetDraftRows
      await runAction(`正在寫回「${sheetName}」…`, async () => {
        const res = await apiAdminSaveOptionSheet(state.accessToken, sheetName, rows)
        if (res.bootstrap) state.bootstrap = res.bootstrap
        await refreshAllData()
        showToast(`已儲存「${sheetName}」至試算表`)
      })
    })
  }
}

boot()
