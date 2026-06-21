// ============================================================
// storage.js — IndexedDB 持久化层
// 职责：封装 IndexedDB 的初始化与 CRUD 操作
// 依赖：config.js, event-bus.js
// ============================================================

import { DB_NAME, STORE_NAME } from './config.js';
import bus, { Events } from './event-bus.js';

let db = null;

/**
 * 初始化 IndexedDB，创建/升级 object store。
 * 成功后自动触发一次 STORAGE_UPDATED 事件。
 * @returns {Promise<IDBDatabase>}
 */
export function init() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, 1);

        request.onupgradeneeded = (event) => {
            const database = event.target.result;
            if (!database.objectStoreNames.contains(STORE_NAME)) {
                database.createObjectStore(STORE_NAME, {
                    keyPath: 'id',
                    autoIncrement: true,
                });
            }
        };

        request.onsuccess = (event) => {
            db = event.target.result;
            bus.emit(Events.STORAGE_UPDATED);
            resolve(db);
        };

        request.onerror = (event) => {
            console.error('[Storage] IndexedDB 打开失败:', event.target.error);
            reject(event.target.error);
        };
    });
}

// ---------- CRUD ----------

/**
 * 保存一条录制记录
 * @param {string} filename
 * @param {number} durationSec
 * @param {number} pointsCount
 * @param {Array} rawData - 样本数组的浅拷贝
 * @returns {Promise<void>}
 */
export function save(filename, durationSec, pointsCount, rawData) {
    return new Promise((resolve, reject) => {
        if (!db) return reject(new Error('数据库未就绪'));

        const tx = db.transaction([STORE_NAME], 'readwrite');
        const store = tx.objectStore(STORE_NAME);

        const record = {
            filename: filename || '未命名记录',
            date: new Date().toLocaleString(),
            duration: durationSec,
            pointsCount: pointsCount,
            data: rawData,
        };

        const request = store.add(record);
        request.onsuccess = () => {
            bus.emit(Events.STORAGE_UPDATED);
            resolve();
        };
        request.onerror = () => reject(request.error);
    });
}

/**
 * 删除一条录制记录
 * @param {number} id
 * @returns {Promise<void>}
 */
export function remove(id) {
    return new Promise((resolve, reject) => {
        if (!db) return reject(new Error('数据库未就绪'));

        const tx = db.transaction([STORE_NAME], 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const request = store.delete(id);
        request.onsuccess = () => {
            bus.emit(Events.STORAGE_UPDATED);
            resolve();
        };
        request.onerror = () => reject(request.error);
    });
}

/**
 * 获取全部录制记录（按 id 降序，最新的在前）
 * @returns {Promise<Array>}
 */
export function getAll() {
    return new Promise((resolve, reject) => {
        if (!db) return reject(new Error('数据库未就绪'));

        const tx = db.transaction([STORE_NAME], 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const request = store.getAll();

        request.onsuccess = (event) => {
            const records = event.target.result || [];
            // 最新在前
            records.sort((a, b) => b.id - a.id);
            resolve(records);
        };
        request.onerror = () => reject(request.error);
    });
}

/**
 * 根据 ID 获取单条记录
 * @param {number} id
 * @returns {Promise<object|null>}
 */
export function getById(id) {
    return new Promise((resolve, reject) => {
        if (!db) return reject(new Error('数据库未就绪'));

        const tx = db.transaction([STORE_NAME], 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const request = store.get(id);

        request.onsuccess = (event) => {
            resolve(event.target.result || null);
        };
        request.onerror = () => reject(request.error);
    });
}
