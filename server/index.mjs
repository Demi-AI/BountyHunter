import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createReadStream } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { createHash, createPublicKey, randomBytes, scrypt as scryptCallback, timingSafeEqual, verify as verifySignature } from 'node:crypto';
import { GridFSBucket } from 'mongodb';
import { tmpdir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import OpenCC from 'opencc-js';
import { MongoClient } from 'mongodb';

const runFile = promisify(execFile);
const scrypt = promisify(scryptCallback);
const ocrScript = fileURLToPath(new URL('./ocr.swift', import.meta.url));
const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const authFile = resolve(process.env.ACCOUNT_FILE || fileURLToPath(new URL('./data/accounts.json', import.meta.url)));
const staticRoot = join(projectRoot, 'dist');
const mongoClient = process.env.MONGODB_URI ? new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10_000 }) : null;
const googleClientId = '997833592060-rucgjao05ie75qovd9k5f9ciev5nbs8d.apps.googleusercontent.com';
const toTraditionalChinese = OpenCC.Converter({ from: 'cn', to: 'twp' });
const sessions = new Map();
let accounts = [];
let accountCollection;
let sessionCollection;
let appDataCollection;
let sharedChatCollection;
let fileMetadataCollection;
let fileBucket;
let googleSigningKeys = [];
let googleSigningKeysExpiresAt = 0;
if (process.env.NODE_ENV === 'production' && !mongoClient) {
  throw new Error('正式環境需要設定 MONGODB_URI，避免帳號寫入會消失的本機檔案。');
}
if (mongoClient) {
  await mongoClient.connect();
  const database = mongoClient.db(process.env.MONGODB_DB || 'bountyhunter');
  accountCollection = database.collection('accounts');
  sessionCollection = database.collection('sessions');
  appDataCollection = database.collection('appData');
  sharedChatCollection = database.collection('sharedChats');
  fileMetadataCollection = database.collection('files.files');
  fileBucket = new GridFSBucket(database, { bucketName: 'files' });
  await accountCollection.createIndex({ id: 1 }, { unique: true });
  await accountCollection.createIndex({ email: 1 }, { unique: true });
  await accountCollection.createIndex({ googleSub: 1 }, { unique: true, sparse: true });
  await sessionCollection.createIndex({ tokenHash: 1 }, { unique: true });
  await sessionCollection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  await appDataCollection.createIndex({ accountId: 1 }, { unique: true });
  await sharedChatCollection.createIndex({ token: 1 }, { unique: true });
  await sharedChatCollection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  await sharedChatCollection.createIndex(
    { accountId: 1, folderId: 1, chatId: 1 },
    { unique: true, partialFilterExpression: { folderId: { $type: 'number' }, chatId: { $type: 'number' } } },
  );
} else {
  try {
    accounts = JSON.parse(await readFile(authFile, 'utf8'));
    if (!Array.isArray(accounts)) throw new Error('帳號資料格式錯誤');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

async function saveLocalAccounts() {
  await mkdir(dirname(authFile), { recursive: true });
  const temporaryFile = `${authFile}.${process.pid}.tmp`;
  await writeFile(temporaryFile, JSON.stringify(accounts, null, 2), { mode: 0o600 });
  await rename(temporaryFile, authFile);
}
async function findAccount(filter) {
  if (accountCollection) return accountCollection.findOne(filter);
  return accounts.find(account => Object.entries(filter).every(([key, value]) => account[key] === value));
}
async function saveAccount(account) {
  if (accountCollection) {
    const { _id, ...storedAccount } = account;
    await accountCollection.updateOne({ id: account.id }, { $set: storedAccount });
    return;
  }
  const index = accounts.findIndex(item => item.id === account.id);
  if (index < 0) accounts.push(account);
  else accounts[index] = account;
  await saveLocalAccounts();
}
async function createAccount(account) {
  if (accountCollection) await accountCollection.insertOne(account);
  else {
    accounts.push(account);
    await saveLocalAccounts();
  }
}
function cookieValue(req, name) {
  return (req.headers.cookie || '').split(';').map(part => part.trim()).find(part => part.startsWith(`${name}=`))?.slice(name.length + 1);
}
function sessionHash(token) { return createHash('sha256').update(token).digest('hex'); }
async function currentUser(req) {
  const token = cookieValue(req, 'bh_session');
  const session = sessionCollection
    ? token ? await sessionCollection.findOne({ tokenHash: sessionHash(token), expiresAt: { $gt: new Date() } }) : undefined
    : sessions.get(token);
  if (session && new Date(session.expiresAt).getTime() <= Date.now()) {
    sessions.delete(token);
    return undefined;
  }
  return session ? findAccount({ id: session.userId }) : undefined;
}
function publicUser(account) { return { id: account.id, email: account.email, name: account.name }; }
async function getGoogleSigningKey(kid) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (attempt || Date.now() >= googleSigningKeysExpiresAt || !googleSigningKeys.length) {
      const response = await fetch('https://www.googleapis.com/oauth2/v3/certs');
      if (!response.ok) throw Object.assign(new Error('目前無法驗證 Google 身分，請稍後再試'), { status: 503 });
      const body = await response.json();
      googleSigningKeys = Array.isArray(body.keys) ? body.keys : [];
      const maxAge = Number(response.headers.get('cache-control')?.match(/max-age=(\d+)/)?.[1] || 300);
      googleSigningKeysExpiresAt = Date.now() + maxAge * 1000;
    }
    const key = googleSigningKeys.find(item => item.kid === kid && item.kty === 'RSA');
    if (key) return key;
    googleSigningKeysExpiresAt = 0;
  }
  throw Object.assign(new Error('Google 登入憑證已過期或無效，請重新登入'), { status: 401 });
}
async function verifyGoogleCredential(token) {
  if (typeof token !== 'string' || token.length > 16000) throw Object.assign(new Error('Google 登入憑證無效，請重新登入'), { status: 401 });
  const [encodedHeader, encodedPayload, encodedSignature, ...extra] = token.split('.');
  if (!encodedHeader || !encodedPayload || !encodedSignature || extra.length) throw Object.assign(new Error('Google 登入憑證格式錯誤'), { status: 401 });
  let header;
  let claims;
  try {
    header = JSON.parse(Buffer.from(encodedHeader, 'base64url').toString('utf8'));
    claims = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
  } catch {
    throw Object.assign(new Error('Google 登入憑證格式錯誤'), { status: 401 });
  }
  if (header.alg !== 'RS256' || typeof header.kid !== 'string') throw Object.assign(new Error('Google 登入憑證簽章不正確'), { status: 401 });
  const key = await getGoogleSigningKey(header.kid);
  const validSignature = verifySignature('RSA-SHA256', Buffer.from(`${encodedHeader}.${encodedPayload}`), createPublicKey({ key, format: 'jwk' }), Buffer.from(encodedSignature, 'base64url'));
  const now = Math.floor(Date.now() / 1000);
  const issuerValid = claims.iss === 'https://accounts.google.com' || claims.iss === 'accounts.google.com';
  const audienceValid = claims.aud === googleClientId;
  if (!validSignature || !issuerValid || !audienceValid || !Number.isFinite(claims.exp) || claims.exp <= now || !Number.isFinite(claims.iat) || claims.iat > now + 60 || typeof claims.sub !== 'string' || !claims.sub || typeof claims.email !== 'string' || !claims.email || claims.email_verified !== true) {
    throw Object.assign(new Error('Google 身分驗證失敗，請確認登入帳號後再試'), { status: 401 });
  }
  return { sub: String(claims.sub), email: String(claims.email).trim().toLowerCase(), name: String(claims.name || claims.email.split('@')[0]).trim().slice(0, 40) };
}
async function setSession(res, account) {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + 30 * 86400000);
  if (sessionCollection) await sessionCollection.insertOne({ tokenHash: sessionHash(token), userId: account.id, expiresAt });
  else sessions.set(token, { userId: account.id, expiresAt: expiresAt.getTime() });
  const sameSite = process.env.COOKIE_SAME_SITE || 'Lax';
  const secure = process.env.NODE_ENV === 'production' || sameSite.toLowerCase() === 'none' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `bh_session=${token}; HttpOnly; SameSite=${sameSite}; Path=/; Max-Age=2592000${secure}`);
}

async function readJson(req, maxBytes) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (Buffer.byteLength(raw) > maxBytes) throw Object.assign(new Error('內容過大'), { status: 413 });
  }
  try {
    return JSON.parse(raw);
  } catch {
    throw Object.assign(new Error('請求資料格式錯誤'), { status: 400 });
  }
}

async function readBuffer(req, maxBytes) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) throw Object.assign(new Error('內容過大'), { status: 413 });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, total);
}

async function recognizeText(filePath, extension, tempDir) {
  if (process.platform === 'darwin') {
    const { stdout } = await runFile('swift', [ocrScript, filePath], {
      timeout: 180_000,
      maxBuffer: 8 * 1024 * 1024,
      env: { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR, DEVELOPER_DIR: process.env.DEVELOPER_DIR },
    });
    return stdout.trim();
  }

  let imagePaths;
  if (extension === '.pdf') {
    const prefix = join(tempDir, 'page');
    await runFile('pdftoppm', ['-f', '1', '-l', '20', '-r', '180', '-png', filePath, prefix], { timeout: 180_000, maxBuffer: 2 * 1024 * 1024 });
    imagePaths = (await readdir(tempDir)).filter(name => /^page-\d+\.png$/.test(name)).sort().map(name => join(tempDir, name));
  } else {
    let imagePath = filePath;
    if (extension === '.heic') {
      imagePath = join(tempDir, 'converted.png');
      await runFile('heif-convert', [filePath, imagePath], { timeout: 60_000, maxBuffer: 2 * 1024 * 1024 });
    }
    imagePaths = [imagePath];
  }

  const texts = [];
  for (const imagePath of imagePaths) {
    const { stdout } = await runFile('tesseract', [imagePath, 'stdout', '-l', 'chi_tra+eng', '--psm', '3'], { timeout: 60_000, maxBuffer: 4 * 1024 * 1024 });
    texts.push(stdout.trim());
  }
  return texts.filter(Boolean).join('\n\n');
}

const server = createServer(async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  const allowedOrigins = (process.env.CORS_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173').split(',').map(origin => origin.trim());
  const origin = req.headers.origin;
  res.setHeader('Vary', 'Origin');
  if (origin && allowedOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  }
  if (req.method === 'OPTIONS') return res.writeHead(origin && !allowedOrigins.includes(origin) ? 403 : 204).end();

  if (req.url === '/healthz' && req.method === 'GET') {
    return res.writeHead(200).end(JSON.stringify({ status: 'ok', aiConfigured: Boolean(process.env.LLM_URL && process.env.LLM_MODEL) }));
  }

  if (req.url === '/api/health') {
    return res.writeHead(200).end(JSON.stringify({ ready: Boolean(process.env.LLM_URL && process.env.LLM_MODEL) }));
  }

  if (req.url === '/api/auth/me' && req.method === 'GET') {
    const account = await currentUser(req);
    return res.writeHead(account ? 200 : 401).end(JSON.stringify(account ? { user: publicUser(account) } : { error: '尚未登入' }));
  }

  const requestUrl = new URL(req.url || '/', 'http://localhost');
  if (requestUrl.pathname === '/api/files' && ['GET', 'PUT', 'DELETE'].includes(req.method || '')) {
    try {
      const account = await currentUser(req);
      if (!account) return res.writeHead(401).end(JSON.stringify({ error: '登入狀態已失效，請重新登入' }));
      if (!fileBucket || !fileMetadataCollection) return res.writeHead(503).end(JSON.stringify({ error: '雲端檔案儲存目前無法使用' }));
      if (req.method === 'GET' && !requestUrl.searchParams.has('name')) {
        const files = await fileMetadataCollection.find({ 'metadata.accountId': account.id }, { projection: { filename: 1, length: 1, 'metadata.folderId': 1 } }).toArray();
        return res.writeHead(200).end(JSON.stringify({ files: files.map(file => ({ name: file.filename, folderId: file.metadata.folderId, size: file.length })) }));
      }
      const name = requestUrl.searchParams.get('name') || req.headers['x-file-name']?.toString() || '';
      if (req.method === 'DELETE' && !name) {
        const folderParam = requestUrl.searchParams.get('folderId');
        if (folderParam === null) return res.writeHead(400).end(JSON.stringify({ error: '請指定要刪除附件的競賽資料夾' }));
        const deleteFilter = { 'metadata.accountId': account.id };
        const deleteFolderId = Number(folderParam);
        if (!Number.isSafeInteger(deleteFolderId) || deleteFolderId < 0) return res.writeHead(400).end(JSON.stringify({ error: '競賽資料夾無效' }));
        deleteFilter['metadata.folderId'] = deleteFolderId;
        const files = await fileMetadataCollection.find(deleteFilter, { projection: { _id: 1 } }).toArray();
        for (const file of files) await fileBucket.delete(file._id);
        return res.writeHead(200).end(JSON.stringify({ ok: true }));
      }
      const folderId = Number(requestUrl.searchParams.get('folderId') || req.headers['x-folder-id']);
      if (!name || name.length > 240 || !Number.isSafeInteger(folderId) || folderId < 0) return res.writeHead(400).end(JSON.stringify({ error: '檔案名稱或競賽資料夾無效' }));
      const filter = { filename: name, 'metadata.accountId': account.id, 'metadata.folderId': folderId };
      const previous = await fileMetadataCollection.findOne(filter);
      if (req.method === 'GET') {
        if (!previous) return res.writeHead(404).end(JSON.stringify({ error: '找不到雲端原始檔案' }));
        res.setHeader('Content-Type', 'application/octet-stream');
        res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name)}`);
        const stream = fileBucket.openDownloadStream(previous._id);
        stream.on('error', error => { if (!res.headersSent) res.writeHead(404).end(JSON.stringify({ error: '找不到雲端原始檔案' })); else res.destroy(error); });
        return stream.pipe(res);
      }
      if (req.method === 'DELETE') {
        if (previous) await fileBucket.delete(previous._id);
        return res.writeHead(200).end(JSON.stringify({ ok: true }));
      }
      const content = await readBuffer(req, 18 * 1024 * 1024);
      if (!content.length) return res.writeHead(400).end(JSON.stringify({ error: '檔案不可空白' }));
      const accountSize = await fileMetadataCollection.aggregate([
        { $match: { 'metadata.accountId': account.id } },
        { $group: { _id: null, total: { $sum: '$length' } } },
      ]).toArray();
      const total = Number(accountSize[0]?.total || 0) - Number(previous?.length || 0) + content.length;
      if (total > 100 * 1024 * 1024) return res.writeHead(413).end(JSON.stringify({ error: '雲端附件已達每帳號 100 MB 上限，請先移除不需要的檔案。' }));
      const upload = fileBucket.openUploadStream(name, { metadata: { accountId: account.id, folderId, contentType: req.headers['content-type'] || 'application/octet-stream' } });
      await new Promise((resolve, reject) => { upload.once('finish', resolve); upload.once('error', reject); upload.end(content); });
      if (previous) await fileBucket.delete(previous._id);
      return res.writeHead(200).end(JSON.stringify({ ok: true, size: content.length }));
    } catch (error) {
      const status = error.status || 500;
      return res.writeHead(status).end(JSON.stringify({ error: status === 413 ? '單一附件不可超過 18 MB' : '雲端附件處理失敗' }));
    }
  }

  if (req.url === '/api/data' && (req.method === 'GET' || req.method === 'PUT')) {
    try {
      const account = await currentUser(req);
      if (!account) return res.writeHead(401).end(JSON.stringify({ error: '登入狀態已失效，請重新登入' }));
      if (req.method === 'GET') {
        const saved = await appDataCollection?.findOne({ accountId: account.id });
        return res.writeHead(200).end(JSON.stringify({ state: saved?.state || null, updatedAt: saved?.updatedAt || null }));
      }
      if (!appDataCollection) return res.writeHead(503).end(JSON.stringify({ error: '雲端資料庫目前無法使用' }));
      const data = await readJson(req, 8 * 1024 * 1024);
      const state = data?.state;
      if (!state || typeof state !== 'object' || !Array.isArray(state.folders) || !state.chats || typeof state.chats !== 'object' || Array.isArray(state.chats)) {
        return res.writeHead(400).end(JSON.stringify({ error: '競賽資料格式無效' }));
      }
      const updatedAt = new Date();
      const expectedUpdatedAt = data?.expectedUpdatedAt ? new Date(data.expectedUpdatedAt) : null;
      if (expectedUpdatedAt && Number.isNaN(expectedUpdatedAt.getTime())) return res.writeHead(400).end(JSON.stringify({ error: '資料版本格式無效' }));
      const filter = { accountId: account.id, ...(expectedUpdatedAt ? { updatedAt: expectedUpdatedAt } : { updatedAt: { $exists: false } }) };
      const saved = await appDataCollection.findOneAndUpdate(filter, { $set: { state, updatedAt }, $setOnInsert: { accountId: account.id } }, { upsert: !expectedUpdatedAt, returnDocument: 'after' });
      if (!saved) return res.writeHead(409).end(JSON.stringify({ error: '資料已在其他裝置更新，請重新載入最新版本後再編輯。' }));
      return res.writeHead(200).end(JSON.stringify({ ok: true, updatedAt }));
    } catch (error) {
      const status = error.status || 500;
      if (error.code === 11000) return res.writeHead(409).end(JSON.stringify({ error: '資料已在其他裝置更新，請重新載入最新版本後再編輯。' }));
      return res.writeHead(status).end(JSON.stringify({ error: status === 413 ? '資料量超過雲端保存上限' : '雲端資料保存失敗，資料仍保留在目前裝置' }));
    }
  }

  if (requestUrl.pathname === '/api/shares' && req.method === 'POST') {
    try {
      const account = await currentUser(req);
      if (!account) return res.writeHead(401).end(JSON.stringify({ error: '請先登入再建立分享連結' }));
      if (!sharedChatCollection) return res.writeHead(503).end(JSON.stringify({ error: '分享服務目前無法使用' }));
      const input = await readJson(req, 1024 * 1024);
      const folderName = typeof input.folderName === 'string' ? input.folderName.trim() : '';
      const chatTitle = typeof input.chatTitle === 'string' ? input.chatTitle.trim() : '';
      const folderId = Number.isSafeInteger(input.folderId) && input.folderId > 0 ? input.folderId : null;
      const chatId = Number.isSafeInteger(input.chatId) && input.chatId > 0 ? input.chatId : null;
      if (!folderName || folderName.length > 160 || !chatTitle || chatTitle.length > 160 || folderId === null || chatId === null || !Array.isArray(input.messages) || input.messages.length > 100) {
        return res.writeHead(400).end(JSON.stringify({ error: '分享內容格式無效' }));
      }
      let messageBytes = 0;
      const messages = input.messages.map(message => {
        if (!message || !['user', 'ai'].includes(message.role) || typeof message.text !== 'string' || message.text.length > 30000) {
          throw Object.assign(new Error('分享訊息格式無效'), { status: 400 });
        }
        messageBytes += Buffer.byteLength(message.text);
        if (messageBytes > 900 * 1024) throw Object.assign(new Error('分享內容過大'), { status: 413 });
        return { role: message.role, text: message.text };
      });
      const now = new Date();
      const expiresAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
      const shareFilter = { accountId: account.id, folderId, chatId };
      const shareFields = { folderName, chatTitle, messages, updatedAt: now, expiresAt };

      // Adopt an older title-matched link so the first share after this update
      // does not create a second link for a conversation that already has one.
      const legacyShare = await sharedChatCollection.findOne(
        { accountId: account.id, folderName, chatTitle, folderId: { $exists: false }, chatId: { $exists: false }, expiresAt: { $gt: now } },
        { sort: { createdAt: -1 } },
      );
      if (legacyShare) {
        await sharedChatCollection.updateOne({ _id: legacyShare._id }, { $set: { ...shareFields, folderId, chatId } });
        await sharedChatCollection.deleteMany({ accountId: account.id, folderName, chatTitle, folderId: { $exists: false }, chatId: { $exists: false }, _id: { $ne: legacyShare._id } });
        return res.writeHead(200).end(JSON.stringify({ token: legacyShare.token, expiresAt, reused: true }));
      }

      const token = randomBytes(24).toString('base64url');
      let upserted = false;
      try {
        const result = await sharedChatCollection.updateOne(
          shareFilter,
          { $set: shareFields, $setOnInsert: { token, accountId: account.id, folderId, chatId, createdAt: now } },
          { upsert: true },
        );
        upserted = result.upsertedCount === 1;
      } catch (error) {
        if (error.code !== 11000) throw error;
        await sharedChatCollection.updateOne(shareFilter, { $set: shareFields });
      }
      const share = await sharedChatCollection.findOne(shareFilter, { projection: { _id: 0, token: 1, expiresAt: 1 } });
      return res.writeHead(upserted ? 201 : 200).end(JSON.stringify({ token: share.token, expiresAt: share.expiresAt, reused: !upserted }));
    } catch (error) {
      return res.writeHead(error.status || 500).end(JSON.stringify({ error: '建立分享連結失敗' }));
    }
  }
  if (requestUrl.pathname === '/api/shares' && req.method === 'GET') {
    try {
      const account = await currentUser(req);
      if (!account) return res.writeHead(401).end(JSON.stringify({ error: '請先登入' }));
      if (!sharedChatCollection) return res.writeHead(503).end(JSON.stringify({ error: '分享服務目前無法使用' }));
      const shares = await sharedChatCollection.find({ accountId: account.id, expiresAt: { $gt: new Date() } }, { projection: { _id: 0, token: 1, folderName: 1, chatTitle: 1, createdAt: 1, expiresAt: 1 } }).sort({ createdAt: -1 }).limit(100).toArray();
      return res.writeHead(200).end(JSON.stringify({ shares }));
    } catch { return res.writeHead(500).end(JSON.stringify({ error: '無法讀取分享連結' })); }
  }
  const shareManageMatch = requestUrl.pathname.match(/^\/api\/shares\/([A-Za-z0-9_-]{20,80})$/);
  if (shareManageMatch && req.method === 'DELETE') {
    try {
      const account = await currentUser(req);
      if (!account) return res.writeHead(401).end(JSON.stringify({ error: '請先登入' }));
      if (!sharedChatCollection) return res.writeHead(503).end(JSON.stringify({ error: '分享服務目前無法使用' }));
      await sharedChatCollection.deleteOne({ accountId: account.id, token: shareManageMatch[1] });
      return res.writeHead(200).end(JSON.stringify({ ok: true }));
    } catch { return res.writeHead(500).end(JSON.stringify({ error: '撤銷分享連結失敗' })); }
  }
  const sharedChatMatch = requestUrl.pathname.match(/^\/api\/shares\/([A-Za-z0-9_-]{20,80})$/);
  if (sharedChatMatch && req.method === 'GET') {
    try {
      if (!sharedChatCollection) return res.writeHead(503).end(JSON.stringify({ error: '分享服務目前無法使用' }));
      const share = await sharedChatCollection.findOne({ token: sharedChatMatch[1], expiresAt: { $gt: new Date() } }, { projection: { _id: 0, token: 0, expiresAt: 0 } });
      if (!share) return res.writeHead(404).end(JSON.stringify({ error: '分享連結不存在或已過期' }));
      res.setHeader('Cache-Control', 'no-store');
      return res.writeHead(200).end(JSON.stringify(share));
    } catch {
      return res.writeHead(500).end(JSON.stringify({ error: '讀取分享內容失敗' }));
    }
  }

  if (req.url === '/api/auth/profile' && req.method === 'PATCH') {
    try {
      const account = await currentUser(req);
      if (!account) return res.writeHead(401).end(JSON.stringify({ error: '登入狀態已失效，請重新登入' }));
      const data = await readJson(req, 4 * 1024);
      const name = String(data.name || '').trim();
      if (!name) return res.writeHead(400).end(JSON.stringify({ error: '顯示名稱不能空白' }));
      if ([...name].length > 40) return res.writeHead(400).end(JSON.stringify({ error: '顯示名稱最多 40 個字' }));
      account.name = name;
      await saveAccount(account);
      return res.writeHead(200).end(JSON.stringify({ user: publicUser(account) }));
    } catch (error) {
      return res.writeHead(error.status || 500).end(JSON.stringify({ error: error.message || '帳號資料更新失敗' }));
    }
  }

  if (req.url === '/api/auth/google' && req.method === 'POST') {
    try {
      const data = await readJson(req, 20 * 1024);
      const identity = await verifyGoogleCredential(data.credential);
      let account = await findAccount({ googleSub: identity.sub });
      if (!account) {
        account = await findAccount({ email: identity.email });
        if (account) {
          return res.writeHead(409).end(JSON.stringify({ error: '這個電子郵件已有帳號，請先使用原本的登入方式。' }));
        }
        account = { id: randomBytes(16).toString('hex'), email: identity.email, name: identity.name, googleSub: identity.sub, provider: 'google', createdAt: new Date().toISOString() };
        await createAccount(account);
      }
      await setSession(res, account);
      return res.writeHead(200).end(JSON.stringify({ user: publicUser(account) }));
    } catch (error) {
      const status = error.status || (error.code === 11000 ? 409 : 500);
      const message = error.code === 11000 ? '這個電子郵件已有帳號，請先使用原本的登入方式。' : error.message || 'Google 登入失敗';
      return res.writeHead(status).end(JSON.stringify({ error: message }));
    }
  }

  if (req.url === '/api/auth/register' && req.method === 'POST') {
    try {
      const data = await readJson(req, 16 * 1024);
      const email = String(data.email || '').trim().toLowerCase();
      const password = String(data.password || '');
      const name = String(data.name || '').trim().slice(0, 40) || email.split('@')[0];
      if (!/^\S+@\S+\.\S+$/.test(email)) return res.writeHead(400).end(JSON.stringify({ error: '請輸入有效的電子郵件地址' }));
      if (password.length < 8) return res.writeHead(400).end(JSON.stringify({ error: '密碼至少需要 8 個字元' }));
      if (await findAccount({ email })) return res.writeHead(409).end(JSON.stringify({ error: '這個電子郵件已經註冊' }));
      const salt = randomBytes(16).toString('hex');
      const passwordHash = (await scrypt(password, salt, 64)).toString('hex');
      const account = { id: randomBytes(16).toString('hex'), email, name, salt, passwordHash, createdAt: new Date().toISOString() };
      await createAccount(account);
      await setSession(res, account);
      return res.writeHead(201).end(JSON.stringify({ user: publicUser(account) }));
    } catch (error) {
      const status = error.status || (error.code === 11000 ? 409 : 500);
      const message = error.code === 11000 ? '這個電子郵件已經註冊' : error.message || '建立帳號失敗';
      return res.writeHead(status).end(JSON.stringify({ error: message }));
    }
  }

  if (req.url === '/api/auth/login' && req.method === 'POST') {
    try {
      const data = await readJson(req, 16 * 1024);
      const email = String(data.email || '').trim().toLowerCase();
      const password = String(data.password || '');
      const account = await findAccount({ email });
      if (!account) return res.writeHead(401).end(JSON.stringify({ error: '電子郵件或密碼不正確' }));
      if (typeof account.salt !== 'string' || typeof account.passwordHash !== 'string') {
        const message = account.googleSub || account.provider === 'google'
          ? '此帳號使用 Google 登入，請點選上方的 Google 登入按鈕。'
          : '此帳號尚未設定電子郵件密碼登入，請使用原本的登入方式。';
        return res.writeHead(401).end(JSON.stringify({ error: message }));
      }
      const candidate = Buffer.from(await scrypt(password, account.salt, 64));
      const expected = Buffer.from(account.passwordHash, 'hex');
      if (candidate.length !== expected.length || !timingSafeEqual(candidate, expected)) return res.writeHead(401).end(JSON.stringify({ error: '電子郵件或密碼不正確' }));
      await setSession(res, account);
      return res.writeHead(200).end(JSON.stringify({ user: publicUser(account) }));
    } catch (error) {
      console.error('Email/password login failed:', error);
      return res.writeHead(error.status || 500).end(JSON.stringify({ error: error.status ? error.message : '登入服務暫時無法使用，請稍後再試。' }));
    }
  }

  if (req.url === '/api/auth/logout' && req.method === 'POST') {
    const token = cookieValue(req, 'bh_session');
    if (token) sessions.delete(token);
    if (token && sessionCollection) await sessionCollection.deleteOne({ tokenHash: sessionHash(token) });
    res.setHeader('Set-Cookie', 'bh_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');
    return res.writeHead(200).end(JSON.stringify({ ok: true }));
  }

  if (req.url === '/api/ocr' && req.method === 'POST') {
    if (!await currentUser(req)) return res.writeHead(401).end(JSON.stringify({ error: '登入狀態已失效，請重新登入' }));
    let tempDir;
    try {
      const data = await readJson(req, 26 * 1024 * 1024);
      const encodedFile = data.file || data.pdf;
      if (typeof encodedFile !== 'string' || !encodedFile) throw Object.assign(new Error('沒有收到檔案'), { status: 400 });
      const fileBytes = Buffer.from(encodedFile, 'base64');
      if (!fileBytes.length || fileBytes.length > 18 * 1024 * 1024) {
        throw Object.assign(new Error('檔案不可空白或超過 18 MB'), { status: 413 });
      }
      const extension = extname(String(data.name || 'upload.pdf')).toLowerCase();
      if (!['.pdf', '.png', '.jpg', '.jpeg', '.tif', '.tiff', '.heic'].includes(extension)) {
        throw Object.assign(new Error('OCR 僅支援 PDF、PNG、JPG、TIFF 與 HEIC'), { status: 415 });
      }
      tempDir = await mkdtemp(join(tmpdir(), 'bounty-hunter-ocr-'));
      const filePath = join(tempDir, `upload${extension}`);
      await writeFile(filePath, fileBytes);
      const text = await recognizeText(filePath, extension, tempDir);
      if (!text) throw Object.assign(new Error('OCR 沒有辨識到文字，請確認 PDF 頁面清晰且方向正確。'), { status: 422 });
      return res.writeHead(200).end(JSON.stringify({ text }));
    } catch (error) {
      const detail = error.stderr?.trim() || error.message || 'OCR 處理失敗';
      const message = error.code === 'ENOENT'
        ? `此伺服器缺少 OCR 執行工具（${process.platform === 'darwin' ? 'Swift' : 'Tesseract、Poppler 或 HEIC 解碼器'}）。`
        : String(detail).slice(0, 500);
      return res.writeHead(error.status || 422).end(JSON.stringify({ error: message }));
    } finally {
      if (tempDir) await rm(tempDir, { recursive: true, force: true }).catch(() => {});
    }
  }

  if (req.url === '/api/chat' && req.method === 'POST') {
    try {
      if (!await currentUser(req)) return res.writeHead(401).end(JSON.stringify({ error: '登入狀態已失效，請重新登入' }));
      const data = await readJson(req, 1024 * 1024);
      if (!process.env.LLM_URL || !process.env.LLM_MODEL) {
        return res.writeHead(503).end(JSON.stringify({ error: '請設定 LLM_URL、LLM_MODEL 與 LLM_API_KEY' }));
      }
      const configuredUrl = process.env.LLM_URL.replace(/\/+$/, '');
      const chatUrl = /\/chat\/completions$/i.test(configuredUrl) ? configuredUrl : `${configuredUrl}/chat/completions`;
      const upstream = await fetch(chatUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(process.env.LLM_API_KEY ? { Authorization: `Bearer ${process.env.LLM_API_KEY}` } : {}),
        },
        body: JSON.stringify({
          model: process.env.LLM_MODEL,
          stream: false,
          messages: [
            { role: 'system', content: '你是參賽簡章規劃小幫手。根據提供的競賽文件回答；文件沒有明確說明時，請指出需要確認，不要猜測。過去對話中的日期或規定若未由本次提供的文件證實，不可當作事實。多欄資料或時程請以 Markdown 表格呈現，並使用清楚標題與條列。' },
            ...(data.files || []).map(file => ({ role: 'system', content: `文件 ${file.name}: ${file.text}` })),
            { role: 'system', content: '最高優先級語言規則：所有回覆一律使用臺灣繁體中文與臺灣常用詞彙，絕不可輸出簡體中文。即使使用者、對話或上傳文件含有簡體中文，也要先轉換成繁體中文再回答；引用內容亦請轉為繁體中文。回覆完成後，輸出前逐字自我檢查：找出所有簡體字並改成繁體，確認全文沒有簡體中文後才能送出。' },
            ...(data.messages || []),
          ],
        }),
      });
      let result;
      try { result = await upstream.json(); } catch { result = {}; }
      if (!upstream.ok) {
        const detail = result.error?.message || result.message || result.error || '模型服務拒絕請求';
        return res.writeHead(502).end(JSON.stringify({ error: `模型服務回應 ${upstream.status}：${String(detail).slice(0, 500)}` }));
      }
      const rawReply = result.choices?.[0]?.message?.content || result.message?.content || '模型沒有回傳內容';
      const reply = typeof rawReply === 'string' ? toTraditionalChinese(rawReply) : rawReply;
      return res.writeHead(200).end(JSON.stringify({ reply }));
    } catch (error) {
      const status = error.status || 502;
      const detail = error.status ? error.message : `無法連線到模型服務：${String(error.message || '請檢查 LLM_URL 與網路連線').slice(0, 300)}`;
      return res.writeHead(status).end(JSON.stringify({ error: detail }));
    }
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(404).end(JSON.stringify({ error: 'Not found' }));
  if (req.url?.startsWith('/api/')) return res.writeHead(404).end(JSON.stringify({ error: 'Not found' }));

  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url || '/', 'http://localhost').pathname); }
  catch { return res.writeHead(400).end(JSON.stringify({ error: 'Invalid path' })); }
  const requestedFile = resolve(staticRoot, `.${pathname}`);
  let filePath = requestedFile.startsWith(`${staticRoot}/`) || requestedFile === staticRoot ? requestedFile : '';
  try {
    if (!filePath || !(await stat(filePath)).isFile()) throw new Error('not found');
  } catch {
    if (extname(pathname)) return res.writeHead(404).end(JSON.stringify({ error: 'Not found' }));
    filePath = join(staticRoot, 'index.html');
  }
  const contentTypes = { '.css': 'text/css; charset=utf-8', '.html': 'text/html; charset=utf-8', '.ico': 'image/x-icon', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.pdf': 'application/pdf', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2' };
  res.setHeader('Content-Type', contentTypes[extname(filePath)] || 'application/octet-stream');
  res.setHeader('Cache-Control', pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
  if (req.method === 'HEAD') return res.writeHead(200).end();
  res.writeHead(200);
  return createReadStream(filePath).pipe(res);
});

const apiHost = process.env.API_HOST || '127.0.0.1';
const apiPort = Number(process.env.PORT || process.env.API_PORT || 3001);
server.listen(apiPort, apiHost, () => console.log(`BountyHunter API listening on ${apiHost}:${apiPort}`));
