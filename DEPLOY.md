# 上線部署

本專案以 Render Docker Web Service 部署前端與 API。同一個服務提供 `/api`、靜態網頁和 `/healthz`；帳號資料寫到掛載磁碟 `/var/data/accounts.json`。單一掛載磁碟限制服務維持單一 instance，符合目前 JSON 帳號儲存方式。

## 部署前準備

1. 將專案推送到你自己的 GitHub repository。不要提交 `.env`、`server/data/accounts.json` 或任何 API key。
2. 在 Render 選 **New → Blueprint**，連接 repository，確認 `render.yaml` 中的 `LLM_URL`、`LLM_MODEL`、`LLM_API_KEY` 是由 Render 要求安全輸入的值。
3. 使用新的模型服務 API key。專案本機 `.env` 裡的舊 key 不應搬到雲端，建議先在模型服務撤銷並重發。
4. 建立 Blueprint 時會建立付費 Docker Web Service 與 1 GB persistent disk；帳號資料會存於該磁碟。Render 的磁碟不可供多個 instance 共用。
5. 部署成功後，從 Render 顯示的 `onrender.com` 網址開啟網站，確認 `/healthz` 回應狀態為 `ok`、登入、AI 對話、檔案文字辨識與重新啟動後帳號仍存在。

## Google 登入

目前使用既有 Google OAuth Web client ID。部署後需在 Google Cloud Console 的 OAuth 用戶端，將 Render 網址加入 **Authorized JavaScript origins**。使用自訂網域時也要加入該網域。網站不使用 Google redirect URI，登入按鈕以 Google Identity Services 在前端取得憑證，再由 API 驗簽。

## 自訂網域

在 Render 服務設定新增網域，依 Render 顯示的 DNS 記錄設定網域商。HTTPS 憑證就緒後，再把網域加入 Google OAuth 的 Authorized JavaScript origins。

## 資料與安全

- 本機帳號檔與瀏覽器內的競賽資料不會自動搬到雲端。部署後需建立帳號；IndexedDB 原始附件也只留在目前使用者的瀏覽器。
- 目前帳號資料採單機 JSON 檔，Render persistent disk 必須保留，且服務需維持單 instance。若未來要水平擴充或多人正式營運，應遷移到託管資料庫與伺服器端檔案儲存。
- `.env` 僅供本機使用。正式密鑰請放在 Render Environment，並使用新發的 API key。
