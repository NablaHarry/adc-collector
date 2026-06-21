// ============================================================
// config.js — 全局常量与配置
// 职责：定义所有硬编码常量，零依赖，纯数据导出
// ============================================================

/** BLE 服务与特征 UUID */
export const BLE_SERVICE_UUID      = '4fafc201-1fb5-459e-8fcc-c5c9c331914b';
export const BLE_CHARACTERISTIC_UUID = 'beb5483e-36e1-4688-b7f5-ea07361b26a8';

/** 设备名称过滤 */
export const DEVICE_NAME_FILTER = 'ADC-DataLogger';

/** 数据协议常量 */
export const SAMPLE_BYTE_SIZE = 24;   // 单个样本 = 4 字节时间戳 + 10 × 2 字节通道值
export const NUM_CHANNELS     = 10;
export const PLOT_WINDOW_SIZE = 500;  // 波形窗口容纳的样本点数
export const ADC_MAX_VALUE    = 4095; // ESP32 12-bit ADC 最大值

/** IndexedDB 数据库名与存储名 */
export const DB_NAME   = 'ADC_DataLogger_Database';
export const STORE_NAME = 'RecordingsStore';

/** 10 通道波形颜色（在浅色背景上做了饱和度调整以保证可读性） */
export const CHANNEL_COLORS = [
    '#059669', // emerald-600
    '#0284c7', // sky-600
    '#d97706', // amber-600
    '#e11d48', // rose-600
    '#9333ea', // purple-600
    '#0891b2', // cyan-600
    '#db2777', // pink-600
    '#ea580c', // orange-600
    '#4f46e5', // indigo-600
    '#65a30d', // lime-600
];

/** Canvas 刷新配置 */
export const FPS_UPDATE_INTERVAL_MS = 1000;
