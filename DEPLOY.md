# 免費上線

此專案以 Render Free Docker Web Service 提供網站、API 與 Linux 中文 OCR，使用 MongoDB Atlas Free cluster 保存帳號、登入工作階段、競賽資料與附件原始檔。Render 本機檔案系統是暫存的；永久資料只寫入 MongoDB。部署 Blueprint 不會建立付費服務、磁碟或資料庫。

## 設定 MongoDB Atlas

1. 建立 MongoDB Atlas Free cluster（M0），建立一個只對 `bountyhunter` 資料庫有 `readWrite` 權限的 database user。
2. 在 Atlas 的 Network Access 加入 Render 服務的 outbound IP CIDR。服務建立後，在 Render 服務頁面選 **Connect → Outbound** 查看 IP 範圍；不要為了方便把 Atlas 開放到 `0.0.0.0/0`。
3. 複製 Atlas 的 `mongodb+srv://` 連線字串，將密碼中的特殊字元依 URL 編碼。

Atlas Free cluster 提供 512 MB 儲存；若 30 天都沒有連線，Atlas 會暫停叢集，之後可在 Atlas 恢復。Render 免費服務閒置 15 分鐘後會休眠，喚醒可能需要約一分鐘。登入工作階段存在 MongoDB，因此休眠或重新部署不會清除登入資料。

## 部署到 Render

1. 將程式推送到 GitHub repository，然後在 Render 選 **New → Blueprint** 並連接此 repository。
2. 在 Blueprint 建立過程中，將 `MONGODB_URI` 填入 Atlas 連線字串。這是密鑰，只輸入 Render 的 Secret 欄位，不要提交到 Git 或貼在聊天裡。
3. 建立服務後，複製 Render 顯示的 outbound IP CIDR 到 Atlas Network Access，等 Render 部署完成。
4. 在 Google Cloud Console 的 OAuth 用戶端，將 Render 網址加入 **Authorized JavaScript origins**，再測試註冊、登入、AI 對話與 OCR。

帳號、工作階段、競賽資料、聊天與原始附件使用 MongoDB。既有瀏覽器資料會在第一次登入時匯入雲端；原始附件會從該裝置的 IndexedDB 補上傳，請首次登入後保持頁面開啟直到同步完成。每個帳號的雲端附件上限為 100 MB，單一檔案上限為 18 MB；Atlas Free cluster 整體容量為 512 MB，請定期下載備份並刪除不需要的檔案。

在帳號選單選 **下載資料備份** 可下載包含競賽資料、聊天、筆記與原始附件的 JSON 檔；選 **還原資料備份** 可將備份匯入目前帳號並取代現有競賽資料。請將備份檔保存在安全位置，因為其中可能含有私人的競賽文件與對話內容。雲端同步採用最新保存版本；若同一帳號同時在多個裝置編輯，較晚同步的整份資料可能覆蓋較早版本，重要修改前建議先下載備份。

## 本機開發

不設定 `MONGODB_URI` 時，API 會沿用 `server/data/accounts.json` 作為本機開發儲存。正式環境若未設定 MongoDB，伺服器會停止啟動，避免把帳號寫進重啟會清空的暫存檔案。
