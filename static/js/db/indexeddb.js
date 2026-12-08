/* =========================================================
   INDEXEDDB — wrapper genérico do banco
   ========================================================= */
import { DB_NAME, DB_VERSION } from '../config.js';

let dbPromise = null;

export function getDB() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = e => {
        const db = e.target.result;
if (!db.objectStoreNames.contains('vendas')) {
  const s = db.createObjectStore('vendas', { keyPath: 'id' });  // sem autoIncrement
  s.createIndex('data', 'data');
}
        if (!db.objectStoreNames.contains('estoque')) {
          db.createObjectStore('estoque', { keyPath: 'chave' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

export async function dbAdd(store, data) {
  const db = await getDB();
  return new Promise((res, rej) => {
    const tx = db.transaction(store, 'readwrite');
    const r = tx.objectStore(store).add(data);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

export async function dbPut(store, data) {
  const db = await getDB();
  return new Promise((res, rej) => {
    const tx = db.transaction(store, 'readwrite');
    const r = tx.objectStore(store).put(data);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

export async function dbGet(store, key) {
  const db = await getDB();
  return new Promise((res, rej) => {
    const tx = db.transaction(store, 'readonly');
    const r = tx.objectStore(store).get(key);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

export async function dbGetAll(store) {
  const db = await getDB();
  return new Promise((res, rej) => {
    const tx = db.transaction(store, 'readonly');
    const r = tx.objectStore(store).getAll();
    r.onsuccess = () => res(r.result || []);
    r.onerror = () => rej(r.error);
  });
}

export async function dbDelete(store, key) {
  const db = await getDB();
  return new Promise((res, rej) => {
    const tx = db.transaction(store, 'readwrite');
    const r = tx.objectStore(store).delete(key);
    r.onsuccess = () => res();
    r.onerror = () => rej(r.error);
  });
}
export async function substituirDados(vendas, estoque) {
  const db = await getDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['vendas', 'estoque'], 'readwrite');
    const sv = tx.objectStore('vendas'); const se = tx.objectStore('estoque');
    sv.clear(); se.clear();
    vendas.forEach(v => sv.put(v)); estoque.forEach(e => se.put(e));
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transação abortada.'));
  });
}
export function limparDados() { return substituirDados([], []); }
