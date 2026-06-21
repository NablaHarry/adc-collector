// ============================================================
// ble.js — 蓝牙低功耗 (BLE) 通信层
// 职责：设备扫描、连接/断开、通知订阅
// 依赖：config.js, state.js, parser.js
// ============================================================

import { BLE_SERVICE_UUID, BLE_CHARACTERISTIC_UUID, DEVICE_NAME_FILTER } from './config.js';
import {
    getBleDevice, setBleDevice, setBleCharacteristic,
    setConnected, isRecording, stopRecording,
} from './state.js';
import { feed } from './parser.js';

/**
 * 扫描并连接 BLE 设备
 * 成功后将通知订阅转发给 binary-parser 处理
 * @returns {Promise<void>}
 */
export async function scanAndConnect() {
    try {
        // 1. 请求用户选择设备
        const device = await navigator.bluetooth.requestDevice({
            filters: [{ name: DEVICE_NAME_FILTER }],
            optionalServices: [BLE_SERVICE_UUID],
        });

        setBleDevice(device);

        // 2. 连接 GATT 服务器
        const server = await device.gatt.connect();
        const service = await server.getPrimaryService(BLE_SERVICE_UUID);
        const characteristic = await service.getCharacteristic(BLE_CHARACTERISTIC_UUID);

        setBleCharacteristic(characteristic);

        // 3. 订阅通知 — 原始字节直接送 parser
        await characteristic.startNotifications();
        characteristic.addEventListener('characteristicvaluechanged', onDataReceived);

        // 4. 监听意外断开
        device.addEventListener('gattserverdisconnected', onDisconnected);

        setConnected(true);
        return { success: true };

    } catch (err) {
        console.error('[BLE] 连接失败:', err);
        setConnected(false);
        throw err;
    }
}

/**
 * 主动断开当前连接的设备
 */
export function disconnect() {
    const device = getBleDevice();
    if (device && device.gatt.connected) {
        device.gatt.disconnect();
    }
}

// ---------- 内部回调 ----------

function onDataReceived(event) {
    const view = event.target.value;
    const raw = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
    feed(raw);
}

function onDisconnected() {
    setConnected(false);

    // 断开时自动停止录制
    if (isRecording()) {
        stopRecording();
    }
}
