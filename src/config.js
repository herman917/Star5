// 晶X5 預約到點鍍膜（Star5）前端設定
// 部署 GAS Web App 與建立 LINE LIFF 後，填入以下兩個欄位再 push 到 main 即會自動部署正式版
// GAS_API_URL 留空時會自動進入「Demo 預覽模式」（含可切換訪客／會員／管理員模擬資料）

export const CONFIG = {
  GAS_API_URL: 'https://script.google.com/macros/s/AKfycbxmPgvj3720yiU4EETAwx43lKbpKGX0m8OOTxColUjRmtq0szHP4FUbb8e85JuRDI_a/exec',
  LIFF_ID: '2013420761-SQKqlm1l',
  SPREADSHEET_ID: '1Cs6A2KzhsqGpTkfCUYdCfA4o-4KHSmSOO9LQToKgIlM',
  DEFAULT_FACEBOOK_URL: 'https://www.facebook.com/'
}

export const isLiveMode = () => Boolean(CONFIG.GAS_API_URL && CONFIG.GAS_API_URL.trim())
export const isLiffConfigured = () => Boolean(CONFIG.LIFF_ID && CONFIG.LIFF_ID.trim())
