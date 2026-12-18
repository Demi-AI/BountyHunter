type StoredOriginal = { key: string; file: File };

const databaseName = 'bounty-hunter-original-files';
let databasePromise: Promise<IDBDatabase> | undefined;

function database(): Promise<IDBDatabase> {
  if (!databasePromise) {
    databasePromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(databaseName, 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains('originals')) {
          request.result.createObjectStore('originals', { keyPath: 'key' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('無法開啟本機檔案儲存區'));
    });
  }
  return databasePromise;
}

function storageKey(accountId: string, folderId: number, fileName: string): string {
  return `${accountId}:${folderId}:${fileName}`;
}

export async function saveOriginalFile(accountId: string, folderId: number, file: File): Promise<void> {
  const db = await database();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction('originals', 'readwrite');
    transaction.objectStore('originals').put({ key: storageKey(accountId, folderId, file.name), file } satisfies StoredOriginal);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error('無法保存原始檔案'));
    transaction.onabort = () => reject(transaction.error || new Error('原始檔案保存已取消'));
  });
}

export async function getOriginalFile(accountId: string, folderId: number, fileName: string): Promise<File | undefined> {
  const db = await database();
  const localFile = await new Promise<File | undefined>((resolve, reject) => {
    const request = db.transaction('originals', 'readonly').objectStore('originals').get(storageKey(accountId, folderId, fileName));
    request.onsuccess = () => resolve((request.result as StoredOriginal | undefined)?.file);
    request.onerror = () => reject(request.error || new Error('無法讀取原始檔案'));
  });
  if (localFile) return localFile;
  const query = new URLSearchParams({ folderId: String(folderId), name: fileName });
  const response = await fetch(`/api/files?${query}`, { credentials: 'include' });
  if (!response.ok) return undefined;
  const blob = await response.blob();
  return new File([blob], fileName, { type: blob.type || 'application/octet-stream' });
}

export async function deleteOriginalFile(accountId: string, folderId: number, fileName: string): Promise<void> {
  const db = await database();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction('originals', 'readwrite');
    transaction.objectStore('originals').delete(storageKey(accountId, folderId, fileName));
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error('無法刪除原始檔案'));
  });
  const query = new URLSearchParams({ folderId: String(folderId), name: fileName });
  const response = await fetch(`/api/files?${query}`, { method: 'DELETE', credentials: 'include' });
  if (!response.ok && response.status !== 404) throw new Error('雲端原始檔案刪除失敗');
}

export async function uploadOriginalFileToCloud(folderId: number, file: File): Promise<void> {
  const query = new URLSearchParams({ folderId: String(folderId), name: file.name });
  const response = await fetch(`/api/files?${query}`, {
    method: 'PUT',
    credentials: 'include',
    headers: { 'Content-Type': file.type || 'application/octet-stream' },
    body: file,
  });
  if (!response.ok) {
    const result = await response.json().catch(() => ({})) as { error?: string };
    throw new Error(result.error || '雲端附件上傳失敗');
  }
}

export async function syncOriginalFilesToCloud(accountId: string): Promise<number> {
  const db = await database();
  const originals = await new Promise<StoredOriginal[]>((resolve, reject) => {
    const request = db.transaction('originals', 'readonly').objectStore('originals').getAll();
    request.onsuccess = () => resolve((request.result as StoredOriginal[]).filter(item => item.key.startsWith(`${accountId}:`)));
    request.onerror = () => reject(request.error || new Error('無法讀取本機附件'));
  });
  if (!originals.length) return 0;
  const response = await fetch('/api/files', { credentials: 'include' });
  if (!response.ok) throw new Error('無法讀取雲端附件清單');
  const result = await response.json() as { files: { name: string; folderId: number }[] };
  const cloudKeys = new Set(result.files.map(item => storageKey(accountId, item.folderId, item.name)));
  let uploadedCount = 0;
  for (const item of originals) {
    if (cloudKeys.has(item.key)) continue;
    const [, folderId, ...nameParts] = item.key.split(':');
    if (item.file && folderId && nameParts.length) {
      await uploadOriginalFileToCloud(Number(folderId), item.file);
      cloudKeys.add(item.key);
      uploadedCount++;
    }
  }
  return uploadedCount;
}

export async function clearOriginalFiles(accountId: string): Promise<void> {
  const response = await fetch('/api/files', { method: 'DELETE', credentials: 'include' });
  if (!response.ok) throw new Error('無法清除舊雲端附件');
  const db = await database();
  const originals = await new Promise<StoredOriginal[]>((resolve, reject) => {
    const request = db.transaction('originals', 'readonly').objectStore('originals').getAll();
    request.onsuccess = () => resolve((request.result as StoredOriginal[]).filter(item => item.key.startsWith(`${accountId}:`)));
    request.onerror = () => reject(request.error || new Error('無法讀取本機附件'));
  });
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction('originals', 'readwrite');
    for (const item of originals) transaction.objectStore('originals').delete(item.key);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error('無法清除舊附件'));
  });
}

export async function deleteOriginalFilesForFolder(accountId: string, folderId: number): Promise<void> {
  const query = new URLSearchParams({ folderId: String(folderId) });
  const response = await fetch(`/api/files?${query}`, { method: 'DELETE', credentials: 'include' });
  if (!response.ok) throw new Error('無法刪除舊示範附件');
  const db = await database();
  const originals = await new Promise<StoredOriginal[]>((resolve, reject) => {
    const request = db.transaction('originals', 'readonly').objectStore('originals').getAll();
    request.onsuccess = () => resolve((request.result as StoredOriginal[]).filter(item => item.key.startsWith(`${accountId}:${folderId}:`)));
    request.onerror = () => reject(request.error || new Error('無法讀取本機附件'));
  });
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction('originals', 'readwrite');
    for (const item of originals) transaction.objectStore('originals').delete(item.key);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error('無法刪除本機附件'));
  });
}
