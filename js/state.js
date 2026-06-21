// ============================================================
// state.js — 全局状态管理中心
// 职责：封装所有可变状态，通过 getter/setter 访问，
//        setter 自动通过 event-bus 发出变更通知
// 依赖：event-bus.js, config.js
// ============================================================

import bus, { Events } from './event-bus.js';
import { PLOT_WINDOW_SIZE, NUM_CHANNELS } from './config.js';

// ---- 私有状态（模块闭包内，外部不可直接访问） ----

let _bleDevice        = null;
let _bleCharacteristic = null;
let _isConnected      = false;
let _isRecording      = false;
let _recordingStartTime = 0;
let _displayQueue     = [];            // 最近 PLOT_WINDOW_SIZE 个样本
let _recordingData    = [];            // 当前录制累积的所有样本
let _drawMode         = 'stack';       // 'stack' | 'overlay'
let _channelActive    = Array(NUM_CHANNELS).fill(true);

// ---- 连接状态 ----

export function getBleDevice() {
    return _bleDevice;
}

export function setBleDevice(device) {
    _bleDevice = device;
}

export function getBleCharacteristic() {
    return _bleCharacteristic;
}

export function setBleCharacteristic(ch) {
    _bleCharacteristic = ch;
}

export function isConnected() {
    return _isConnected;
}

export function setConnected(connected) {
    if (_isConnected === connected) return;
    _isConnected = connected;
    bus.emit(Events.CONNECTION_CHANGED, { connected });
}

// ---- 录制状态 ----

export function isRecording() {
    return _isRecording;
}

export function startRecording() {
    _recordingData.length = 0;
    _isRecording = true;
    _recordingStartTime = performance.now();
    bus.emit(Events.RECORDING_CHANGED, { recording: true });
}

export function stopRecording() {
    _isRecording = false;
    bus.emit(Events.RECORDING_CHANGED, { recording: false });
}

export function getRecordingStartTime() {
    return _recordingStartTime;
}

export function getRecordingData() {
    return _recordingData;
}

export function getRecordingDataCopy() {
    return [..._recordingData];
}

// ---- 数据队列 ----

export function getDisplayQueue() {
    return _displayQueue;
}

export function getLatestSample() {
    return _displayQueue.length > 0
        ? _displayQueue[_displayQueue.length - 1]
        : null;
}

/**
 * 向波形队列追加一个样本，同时如果有录制则追加到录制缓冲区。
 * 队列长度受 PLOT_WINDOW_SIZE 限制。
 * **不触发事件**——由调用方（parser）在批量解析完成后统一通知。
 * @param {{ time: number, channels: number[] }} sample
 */
export function pushSample(sample) {
    _displayQueue.push(sample);
    if (_displayQueue.length > PLOT_WINDOW_SIZE) {
        _displayQueue.shift();
    }
    if (_isRecording) {
        _recordingData.push(sample);
    }
}

/**
 * 通知外部有新数据到达（由 parser 在批量解析后调用一次）
 */
export function notifyDataReceived() {
    bus.emit(Events.DATA_RECEIVED);
}

// ---- 显示模式 ----

export function getDrawMode() {
    return _drawMode;
}

export function setDrawMode(mode) {
    if (_drawMode === mode) return;
    _drawMode = mode;
    bus.emit(Events.DRAW_MODE_CHANGED, { mode });
}

// ---- 通道开关 ----

export function getChannelActive() {
    return _channelActive;
}

export function getChannelActiveCopy() {
    return [..._channelActive];
}

export function isChannelActive(index) {
    return _channelActive[index];
}

export function setChannelActive(index, active) {
    _channelActive[index] = active;
    bus.emit(Events.CHANNELS_CHANGED, { index, active, all: [..._channelActive] });
}

export function setAllChannelsActive(active) {
    for (let i = 0; i < NUM_CHANNELS; i++) {
        _channelActive[i] = active;
    }
    bus.emit(Events.CHANNELS_CHANGED, { all: [..._channelActive] });
}

// ---- 录制时刻的实时指标（由外部定时器采样，非状态驱动） ----

export function getRecordingElapsedSeconds() {
    if (!_isRecording) return 0;
    return (performance.now() - _recordingStartTime) / 1000;
}

export function getRecordingPointCount() {
    return _recordingData.length;
}
