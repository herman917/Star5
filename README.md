# Star5｜晶X5 預約到點鍍膜 線上預約與會員系統

免費版 **LINE LIFF + Google Apps Script (GAS) + Google Sheets + GitHub Pages** 全端架構，月費 $0，支援陌生廣告導流免登入預覽、一鍵 LINE 預約自動註冊會員、一人多車管理、留言紀錄與管理員後台。

- **GitHub Repository**：https://github.com/herman917/Star5
- **自動部署網址（GitHub Pages）**：https://herman917.github.io/Star5/
- **綁定 Google 試算表**：`1Cs6A2KzhsqGpTkfCUYdCfA4o-4KHSmSOO9LQToKgIlM`

## 核心功能

### 會員／陌生客端
- 免登入預覽價目、楠梓／橋頭洗車場地點與即時可預約空檔（適合 FB／IG 廣告導流）
- 車型 × 方案 A/B/C × 加購項目即時試算（機車專屬安全帽加購自動過濾）
- 上午／下午時段（每時段 2 小時）防衝突預約（`0900-1100`、`1300-1500`、`1500-1700`）
- 預約送出即自動建立會員資料與愛車紀錄（隱形註冊）
- 個人會員資料維護（含 `選項-縣市區` 下拉選單、洗車期待備註）
- 一人多車管理（車牌＋車型＋車輛備註）
- 查看個人預約與技師服務紀錄、取消待確認預約
- 傳訊給管理者並查閱回覆紀錄
- 導流連結直達 Facebook 粉專／相簿瀏覽施工實績

### 三角色權限設計
- **使用者（會員）**：預約洗車、一人多車管理、查看負責經營者與服務紀錄、完工後對「服務態度／施工品質」評分與留言、查看各經營者評價統計
- **經營者（依 `系統設定!B9` 的 `OPERATOR_LINE_IDS` 解鎖）**：查看所有預約訂單、確認接單、更新自己訂單的施工進度（`已確認 → 施作中 → 已完成`）與服務紀錄、回覆會員留言
- **管理者（依 `系統設定!B2` 的 `ADMIN_LINE_IDS` 解鎖）**：編輯 5 張選項與設定工作表、唯讀監控訂單與經營者評價統計、回覆會員留言（**前後端皆嚴格禁止管理者接單**）

## 更新 GAS 後端版本（維持原 `/exec` 網址不變）
1. 開啟試算表 → `擴充功能 → Apps Script`
2. 以 [`gas/Code.gs`](./gas/Code.gs) 內容覆蓋貼上並存檔（`Ctrl+S`）
3. 右上角 `部署 → 管理部署作業 → 編輯（鉛筆圖示）→ 版本選「建立新版本」→ 部署`
4. 在試算表 `系統設定!B9`（`OPERATOR_LINE_IDS`）填入經營者 LINE_ID（例如 `Uxxxx:蕭B師傅`，多位用英文逗號分隔）

## 3 分鐘正式接線步驟

1. **部署 Google Apps Script 後端**
   - 開啟綁定的 Google 試算表 → `擴充功能 → Apps Script`
   - 將 [`gas/Code.gs`](./gas/Code.gs) 內容完整貼入 `Code.gs` 並儲存
   - 右上角 `部署 → 新增部署作業 → 類型選「網頁應用程式」`
     - 執行身分：`我`
     - 誰可以存取：`所有人`
   - 複製產生的 Web App URL（結尾 `/exec`）

2. **建立 LINE LIFF**
   - 前往 [LINE Developers Console](https://developers.line.biz/) → 建立 Provider 與 LINE Login Channel
   - 在 `LIFF` 分頁新增 LIFF App：
     - Size：`Full`
     - Endpoint URL：`https://herman917.github.io/Star5/`
     - Scopes：`profile`、`openid`、`chat_message.write`
     - Add friend option：`On (aggressive)`（讓廣告陌生客點一次同時加官方帳號好友）
   - 複製產生的 `LIFF ID`

3. **填入設定並 push（自動部署）**
   - 編輯 [`src/config.js`](./src/config.js)，填入 `GAS_API_URL` 與 `LIFF_ID`
   - 執行 `git add src/config.js && git commit -m "chore: connect GAS and LIFF" && git push`
   - GitHub Actions 會自動測試、建置並部署至 GitHub Pages

4. **設定管理員與粉專連結**
   - 先用手機透過 LINE 開啟系統，到「會員/愛車」分頁複製自己的 `LINE_ID`
   - 貼進 Google 試算表 `系統設定` 工作表的 `B2`（`ADMIN_LINE_IDS`），多位管理員請用英文逗號分隔
   - 在 `B3`（`FACEBOOK_URL`）填入你的 Facebook 施工實績粉專網址

## 本地開發

```bash
npm install
npm run dev     # 啟動本地預覽（預設 Demo 模式，可切換訪客／會員／管理員）
npm test        # 執行單元測試
npm run build   # 建置 dist/
```
