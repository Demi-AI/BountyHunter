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
  return new Promise((resolve, reject) => {
    const request = db.transaction('originals', 'readonly').objectStore('originals').get(storageKey(accountId, folderId, fileName));
    request.onsuccess = () => resolve((request.result as StoredOriginal | undefined)?.file);
    request.onerror = () => reject(request.error || new Error('無法讀取原始檔案'));
  });
}

export async function deleteOriginalFile(accountId: string, folderId: number, fileName: string): Promise<void> {
  const db = await database();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction('originals', 'readwrite');
    transaction.objectStore('originals').delete(storageKey(accountId, folderId, fileName));
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error('無法刪除原始檔案'));
  });
}
