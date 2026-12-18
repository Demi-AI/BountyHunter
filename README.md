# 獎金獵人 BountyHunter

獎金獵人是一個競賽與徵件管理工具，可集中整理競賽資料、報名截止日期、相關檔案和 AI 對話。你可以建立不同資料夾、追蹤競賽進度、管理待辦與筆記，並為對話建立限時唯讀分享連結。

## 功能

- 建立競賽資料夾，設定名稱、截止日期與顏色
- 以卡片或清單整理競賽，篩選近期截止項目並追蹤完成狀態
- 在資料夾中使用 AI 對話整理競賽資訊
- 上傳附件，並使用 OCR 與文件內容輔助整理
- 為對話建立唯讀分享連結；連結有效期限為 30 天
- 以電子郵件或 Google 帳號登入
- 登入後將競賽與對話資料同步至 MongoDB

## 本機需求

- Node.js 版本需支援 `--env-file-if-exists`（建議使用 Node.js 22 或更新版本）
- npm
- 若要使用 AI 對話，需有 OpenAI 相容的 Chat Completions API
- 若要使用雲端帳號與資料同步，需設定 MongoDB Atlas

## 安裝與啟動

```bash
npm ci
cp .env.example .env
```

依需求編輯 `.env`，再開兩個終端機啟動前端與 API：

```bash
npm run server
```

```bash
npm run dev
```

使用 Vite 顯示的本機網址開啟網站。開發伺服器預設使用 `127.0.0.1:3001` 作為 API 位址。

## 環境變數

| 變數 | 用途 |
| --- | --- |
| `LLM_URL` | OpenAI 相容 API 的 Chat Completions 網址，例如 `https://example.com/v1` |
| `LLM_MODEL` | 要使用的模型名稱 |
| `LLM_API_KEY` | API 金鑰；請勿提交至 Git 或公開分享 |
| `API_HOST` | API 綁定位址，本機預設 `127.0.0.1` |
| `API_PORT` | API 埠號，預設 `3001` |
| `MONGODB_URI` | 選填；設定後使用 MongoDB 儲存帳號、工作階段和應用資料 |
| `MONGODB_DB` | MongoDB 資料庫名稱，預設 `bountyhunter` |
| `COOKIE_SAME_SITE` | 登入 Cookie 的 SameSite 設定，預設 `Lax` |

不設定 `MONGODB_URI` 時，本機 API 會使用 `server/data/accounts.json` 保存帳號；應用資料會留在瀏覽器本機。正式環境必須設定 MongoDB，避免帳號資料寫入暫存檔案。

## 建置

```bash
npm run build
```

建置輸出會產生在 `dist/`。可用以下指令預覽建置結果：

```bash
npm run preview
```

## 部署

專案包含 Render Blueprint 與 Docker 設定。部署步驟、MongoDB Atlas 設定及 OAuth 注意事項請參考 [DEPLOY.md](DEPLOY.md)。

## 資料與隱私

設定 MongoDB 後，帳號、工作階段、競賽資料、對話、分享連結和附件會儲存在資料庫。分享連結持有者可以讀取該對話，連結建立 30 天後到期。MongoDB 管理權限可讀取資料庫中的使用者資料，請妥善管理資料庫憑證與存取權限。

雲端附件每個帳號上限為 100 MB，單一檔案上限為 18 MB。多裝置同時編輯時，請留意資料同步狀態。
