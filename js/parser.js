// ============================================================
// parser.js — 二进制数据流解析器
// 职责：接收 BLE 原始字节流，拼包 → 解析样本 → 写入 state
// 依赖：config.js, state.js
// ============================================================

import { SAMPLE_BYTE_SIZE, NUM_CHANNELS } from './config.js';
import { pushSample, notifyDataReceived } from './state.js';

/** 流缓冲池——解决 BLE 分包/粘包问题 */
let streamBuffer = new Uint8Array(0);

/**
 * 向解析器喂入新到达的原始字节。
 * 批量解析所有完整样本后统一通知 UI，避免每个样本都触发一次 DOM 更新。
 * @param {Uint8Array} incoming - BLE 通知中收到的原始字节
 */
export function feed(incoming) {
    // 1. 拼接到缓冲池
    const combined = new Uint8Array(streamBuffer.length + incoming.length);
    combined.set(streamBuffer, 0);
    combined.set(incoming, streamBuffer.length);
    streamBuffer = combined;

    // 2. 循环解析完整的 24 字节样本（静默写入，不逐条发事件）
    while (streamBuffer.length >= SAMPLE_BYTE_SIZE) {
        const sample = parseSample(streamBuffer.subarray(0, SAMPLE_BYTE_SIZE));
        streamBuffer = streamBuffer.subarray(SAMPLE_BYTE_SIZE);
        pushSample(sample);
    }

    // 3. 批量解析完成后，统一通知 UI 层刷新一次
    notifyDataReceived();
}

/**
 * 解析单个 24 字节样本
 * 格式: [0..3] uint32 时间戳 (μs, LE)
 *       [4..23] 10 × uint16 通道值 (LE)
 * @param {Uint8Array} raw24 - 恰好 24 字节的片段
 * @returns {{ time: number, channels: number[] }}
 */
function parseSample(raw24) {
    const dv = new DataView(raw24.buffer, raw24.byteOffset, SAMPLE_BYTE_SIZE);
    const timestampUs = dv.getUint32(0, true);

    const channels = new Array(NUM_CHANNELS);
    for (let ch = 0; ch < NUM_CHANNELS; ch++) {
        channels[ch] = dv.getUint16(4 + ch * 2, true);
    }

    return { time: timestampUs, channels };
}

/**
 * 清空流缓冲（切换设备或重置时使用）
 */
export function reset() {
    streamBuffer = new Uint8Array(0);
}
