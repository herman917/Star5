import { describe, it, expect } from 'vitest'
import {
  OPTION_SHEET_SCHEMAS,
  calculatePrice,
  formatSlotDisplay,
  isDateClosed,
  isSlotBooked,
  extractTrafficSource,
  validateBookingInput,
  parseOperatorsConfig,
  maskCustomerName,
  validateReviewInput,
  computeOperatorStats
} from '../src/pricing.js'
import { INITIAL_MOCK_DATA } from '../src/mockData.js'

describe('報價計算 calculatePrice', () => {
  const scooter = INITIAL_MOCK_DATA.priceTable.find((p) => p.carType.includes('白牌速克達'))
  const sedan = INITIAL_MOCK_DATA.priceTable.find((p) => p.carType.includes('中型轎車'))
  const suv = INITIAL_MOCK_DATA.priceTable.find((p) => p.carType.includes('中型休旅車'))

  it('白牌速克達方案 C + 塑料件 + 安全帽加購正確計算', () => {
    const res = calculatePrice(scooter, 'C', ['plastic', 'helmet'])
    expect(res.basePrice).toBe(990)
    expect(res.addonPrice).toBe(250)
    expect(res.total).toBe(1240)
    expect(res.validAddons.map((a) => a.code)).toEqual(['plastic', 'helmet'])
  })

  it('汽車不應計入機車專屬安全帽加購', () => {
    const res = calculatePrice(sedan, 'B', ['plastic', 'helmet'])
    expect(res.basePrice).toBe(1490)
    expect(res.addonPrice).toBe(300)
    expect(res.total).toBe(1790)
    expect(res.validAddons.map((a) => a.code)).toEqual(['plastic'])
  })

  it('中型休旅車方案 A 原價與無加購計算正確', () => {
    const res = calculatePrice(suv, 'A', [])
    expect(res.total).toBe(1290)
    expect(res.validAddons).toEqual([])
  })
})

describe('時段與公休日判定', () => {
  it('正確轉換時段顯示格式', () => {
    expect(formatSlotDisplay('0900-1100')).toBe('09:00-11:00')
    expect(formatSlotDisplay('1300-1500')).toBe('13:00-15:00')
    expect(formatSlotDisplay('1500-1700')).toBe('15:00-17:00')
  })

  it('正確判定公休日與已預約時段衝突', () => {
    expect(isDateClosed('2026-12-31', ['2026-12-31'])).toBe(true)
    expect(isDateClosed('2026-12-30', ['2026-12-31'])).toBe(false)
    expect(isSlotBooked('2026-12-28', '上午 0900-1100', ['2026-12-28|上午 0900-1100'])).toBe(true)
    expect(isSlotBooked('2026-12-28', '下午 1300-1500', ['2026-12-28|上午 0900-1100'])).toBe(false)
  })
})

describe('選項工作表 Schema 與 UTM 來源', () => {
  it('預約地點為無標題列，其餘選項表含標題列', () => {
    expect(OPTION_SHEET_SCHEMAS['選項-縣市區'].hasHeader).toBe(true)
    expect(OPTION_SHEET_SCHEMAS['選項-預約地點'].hasHeader).toBe(false)
    expect(OPTION_SHEET_SCHEMAS['選項-車型價目表'].hasHeader).toBe(true)
    expect(OPTION_SHEET_SCHEMAS['選項-預約時段'].hasHeader).toBe(true)
    expect(OPTION_SHEET_SCHEMAS['系統設定'].hasHeader).toBe(true)
  })

  it('正確擷取 UTM 來源參數', () => {
    expect(extractTrafficSource('?utm_source=fb_ad&utm_campaign=nanzi')).toBe('fb_ad/nanzi')
    expect(extractTrafficSource('?utm_source=ig_ad')).toBe('ig_ad')
    expect(extractTrafficSource('?ref=friend')).toBe('friend')
    expect(extractTrafficSource('')).toBe('')
  })

  it('驗證預約必填欄位', () => {
    expect(validateBookingInput({})).toContain('請選擇車型')
    expect(
      validateBookingInput({
        carType: '中型轎車／四門房車',
        planCode: 'A',
        date: '2026-12-29',
        slot: '上午 0900-1100',
        location: '威帥KC自助洗車中心',
        name: '王小明',
        phone: '0912345678',
        plate: 'ABC-1234'
      })
    ).toEqual([])
  })
})

describe('三角色經營者設定與評價統計', () => {
  it('正確解析經營者清單（含別名與全形逗號）', () => {
    expect(parseOperatorsConfig('U111:蕭B師傅，U222:阿明師傅,U333')).toEqual([
      { lineId: 'U111', alias: '蕭B師傅' },
      { lineId: 'U222', alias: '阿明師傅' },
      { lineId: 'U333', alias: '' }
    ])
  })

  it('正確匿名化客戶姓名', () => {
    expect(maskCustomerName('王小明')).toBe('王**')
    expect(maskCustomerName('')).toBe('匿名車主')
  })

  it('驗證評論星等必須為 1-5 整數', () => {
    expect(validateReviewInput({ ratingAttitude: 5, ratingQuality: 4 })).toEqual([])
    expect(validateReviewInput({ ratingAttitude: 0, ratingQuality: 6 }).length).toBe(2)
  })

  it('正確統計與排序各經營者的態度、品質與綜合均分', () => {
    const bookings = [
      {
        operatorId: 'U1',
        operatorName: '師傅A',
        name: '王小明',
        date: '2026-12-10',
        status: '已完成',
        ratingAttitude: 5,
        ratingQuality: 4,
        reviewComment: '很好',
        reviewedAt: '2026-12-10 18:00:00'
      },
      {
        operatorId: 'U1',
        operatorName: '師傅A',
        name: '李大華',
        date: '2026-12-12',
        status: '已完成',
        ratingAttitude: 4,
        ratingQuality: 4,
        reviewComment: '穩定',
        reviewedAt: '2026-12-12 18:00:00'
      },
      {
        operatorId: 'U2',
        operatorName: '師傅B',
        name: '陳小姐',
        date: '2026-12-13',
        status: '已完成',
        ratingAttitude: 5,
        ratingQuality: 5,
        reviewComment: '超亮',
        reviewedAt: '2026-12-13 18:00:00'
      },
      {
        operatorId: 'U1',
        operatorName: '師傅A',
        name: '張先生',
        date: '2026-12-15',
        status: '已取消',
        ratingAttitude: 0,
        ratingQuality: 0
      }
    ]
    const stats = computeOperatorStats(bookings, [
      { lineId: 'U1', alias: '師傅A' },
      { lineId: 'U2', alias: '師傅B' }
    ])
    expect(stats[0].operatorName).toBe('師傅B')
    expect(stats[0].avgOverall).toBe(5)
    expect(stats[1].operatorName).toBe('師傅A')
    expect(stats[1].acceptedCount).toBe(2)
    expect(stats[1].completedCount).toBe(2)
    expect(stats[1].avgAttitude).toBe(4.5)
    expect(stats[1].avgQuality).toBe(4)
    expect(stats[1].avgOverall).toBe(4.3)
    expect(stats[1].recentReviews[0].customer).toBe('李**')
  })
})
