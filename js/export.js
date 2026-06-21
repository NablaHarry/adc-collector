// ============================================================
// export.js — CSV 导出模块
// 职责：从 IndexedDB 读取记录并拼装为 CSV 文件触发下载
// 依赖：config.js, storage.js
// ============================================================

import { NUM_CHANNELS } from './config.js';
import { getById } from './storage.js';

/**
 * 根据记录 ID 从数据库读取数据并导出为 CSV 文件
 * @param {number} recordId
 */
export async function exportAsCSV(recordId) {
    try {
        const record = await getById(recordId);
        if (!record) {
            console.warn('[Export] 未找到记录:', recordId);
            return;
        }

        const lines = buildCsv(record);
        triggerDownload(record.filename, lines);
    } catch (err) {
        console.error('[Export] CSV 导出失败:', err);
    }
}

/**
 * 拼装 CSV 内容
 * 使用数组压栈法避免长字符串 += 导致的内存问题
 * @param {{ filename: string, data: Array<{time: number, channels: number[]}> }} record
 * @returns {string}
 */
function buildCsv(record) {
    const lines = [];

    // 头部
    let header = 'Hardware_Timestamp_Microseconds';
    for (let i = 1; i <= NUM_CHANNELS; i++) {
        header += `,CH_${i}_ADC_LSB`;
    }
    lines.push(header);

    // 数据行
    for (const point of record.data) {
        lines.push(`${point.time},${point.channels.join(',')}`);
    }

    return lines.join('\n');
}

/**
 * 触发浏览器下载
 * @param {string} filename
 * @param {string} csvContent
 */
function triggerDownload(filename, csvContent) {
    const cleaned = filename.replace(/[\\/:*?"<>|]/g, '_');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);

    const link = document.createElement('a');
    link.href = url;
    link.download = `${cleaned}.csv`;
    link.style.display = 'none';

    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    // 释放 Blob URL
    setTimeout(() => URL.revokeObjectURL(url), 100);
}
