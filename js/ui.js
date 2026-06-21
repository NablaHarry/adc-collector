// ============================================================
// ui.js — 界面层
// 职责：DOM 元素动态生成、交互绑定、Toast/Modal 通知
// 依赖：state.js, event-bus.js, config.js, storage.js, ble.js, export.js
// ============================================================

import bus, { Events } from './event-bus.js';
import { CHANNEL_COLORS, NUM_CHANNELS } from './config.js';
import {
    isConnected, getLatestSample, isRecording,
    setChannelActive, setAllChannelsActive, setDrawMode, getDrawMode,
    getRecordingPointCount, getRecordingElapsedSeconds,
    getRecordingDataCopy,
    startRecording, stopRecording,
    getBleDevice,
} from './state.js';
import { getAll, remove as removeFromDB, save } from './storage.js';
import { scanAndConnect, disconnect } from './ble.js';
import { exportAsCSV } from './export.js';

// ---- DOM 引用缓存 ----
let els = {};
let numericEls = [];          // 预缓存的 10 个数值卡片 DOM 元素
let dataUpdatePending = false; // rAF 节流标记

/**
 * 初始化所有 UI：生成动态内容、绑定事件、订阅数据更新
 */
export function init() {
    cacheElements();
    generateChannelSwitches();
    generateNumericCards();
    bindConnectionButtons();
    bindRecordingButtons();
    bindModeButtons();
    bindSelectAllButtons();
    bindModalButtons();
    subscribeEvents();
    refreshFileLibrary();
    lucide.createIcons();
}

// ---------- DOM 缓存 ----------

function cacheElements() {
    els = {
        connectionDot:      document.getElementById('connectionDot'),
        connectionText:     document.getElementById('connectionText'),
        btnConnect:         document.getElementById('btnConnect'),
        btnDisconnect:      document.getElementById('btnDisconnect'),
        btnStartRecord:     document.getElementById('btnStartRecord'),
        btnStopRecord:      document.getElementById('btnStopRecord'),
        btnModeStack:       document.getElementById('btnModeStack'),
        btnModeOverlay:     document.getElementById('btnModeOverlay'),
        btnSelectAll:       document.getElementById('btnSelectAll'),
        btnDeselectAll:     document.getElementById('btnDeselectAll'),
        channelSwitches:    document.getElementById('channelSwitches'),
        numericDisplay:     document.getElementById('numericDisplay'),
        recIndicator:       document.getElementById('recIndicator'),
        recordCount:        document.getElementById('recordCount'),
        recordDuration:     document.getElementById('recordDuration'),
        recordSize:         document.getElementById('recordSize'),
        txtFileName:        document.getElementById('txtFileName'),
        fileLibraryList:    document.getElementById('fileLibraryList'),
        modal:              document.getElementById('modalConfirm'),
        btnModalCancel:     document.getElementById('btnModalCancel'),
        btnModalConfirm:    document.getElementById('btnModalConfirm'),
        toastContainer:     document.getElementById('toast'),
        toastMsg:           document.getElementById('toastMsg'),
    };
}

// ---------- 通道开关 ----------

function generateChannelSwitches() {
    const container = els.channelSwitches;
    container.innerHTML = '';

    for (let i = 0; i < NUM_CHANNELS; i++) {
        const div = document.createElement('div');
        div.className = 'channel-switch';
        div.innerHTML = `
            <div class="channel-switch-left">
                <span class="channel-dot" style="background-color: ${CHANNEL_COLORS[i]}"></span>
                <span class="channel-label">CH ${i + 1}</span>
            </div>
            <input type="checkbox" id="chk-ch-${i}" checked class="toggle-input">
            <label for="chk-ch-${i}" class="toggle-label"></label>
        `;
        container.appendChild(div);

        document.getElementById(`chk-ch-${i}`).addEventListener('change', (e) => {
            setChannelActive(i, e.target.checked);
        });
    }
}

// ---------- 数值卡片 ----------

function generateNumericCards() {
    const container = els.numericDisplay;
    container.innerHTML = '';
    numericEls = [];  // 重建缓存

    for (let i = 0; i < NUM_CHANNELS; i++) {
        const div = document.createElement('div');
        div.className = 'numeric-card';
        div.innerHTML = `
            <div class="numeric-card-header">
                <span>CH ${i + 1}</span>
                <span class="numeric-card-dot" style="background-color: ${CHANNEL_COLORS[i]}"></span>
            </div>
            <div class="numeric-card-body">
                <span id="val-ch-${i}" class="numeric-value">0</span>
                <span class="numeric-unit">LSB</span>
            </div>
        `;
        container.appendChild(div);
        // 预缓存 value 元素引用，避免热路径上 getElementById
        numericEls[i] = div.querySelector('.numeric-value');
    }
}

// ---------- 连接按钮 ----------

function bindConnectionButtons() {
    els.btnConnect.addEventListener('click', async () => {
        showToast('正在寻找蓝牙信号...');
        try {
            await scanAndConnect();
            showToast('高精度采样信道已成功接入！');
        } catch (err) {
            showToast('连接失败: ' + err.message);
        }
    });

    els.btnDisconnect.addEventListener('click', () => {
        disconnect();
    });
}

// ---------- 录制按钮 ----------

function bindRecordingButtons() {
    let recordInterval = null;

    els.btnStartRecord.addEventListener('click', () => {
        startRecording();
        els.btnStartRecord.setAttribute('disabled', 'true');
        els.btnStopRecord.removeAttribute('disabled');
        els.recIndicator.classList.remove('hidden');
        els.txtFileName.setAttribute('disabled', 'true');
        showToast('🔴 本地高精度连续录制已开启！');

        recordInterval = setInterval(updateRecordingStats, 100);
    });

    els.btnStopRecord.addEventListener('click', async () => {
        clearInterval(recordInterval);
        const finalCount = getRecordingPointCount();
        const durationSec = getRecordingElapsedSeconds().toFixed(1);

        stopRecording();

        els.btnStartRecord.removeAttribute('disabled');
        els.btnStopRecord.setAttribute('disabled', 'true');
        els.recIndicator.classList.add('hidden');
        els.txtFileName.removeAttribute('disabled');

        if (finalCount > 0) {
            showToast('💾 正在将数据存储至本地持久库...');
            const name = els.txtFileName.value.trim() || 'ADC_采集数据';
            try {
                await save(name, durationSec, finalCount, getRecordingDataCopy());
                showToast(`✨ 文件 [${name}] 已安全写入本地沙盒文件库！`);
                refreshFileLibrary();
            } catch (e) {
                showToast('存储本地数据库失败: ' + e.message);
            }
        } else {
            showToast('未录制到有效采样点，已取消保存。');
        }

        updateRecordingStats();
    });
}

function updateRecordingStats() {
    const pts = getRecordingPointCount();
    const sec = getRecordingElapsedSeconds().toFixed(1);
    const kb = ((pts * 55) / 1024).toFixed(1);

    els.recordCount.textContent = `${pts} pts`;
    els.recordDuration.textContent = `${sec}s`;
    els.recordSize.textContent = `${kb} KB`;
}

// ---------- 显示模式 ----------

function bindModeButtons() {
    els.btnModeStack.addEventListener('click', () => {
        setDrawMode('stack');
        els.btnModeStack.className = 'mode-btn mode-btn--active';
        els.btnModeOverlay.className = 'mode-btn';
    });

    els.btnModeOverlay.addEventListener('click', () => {
        setDrawMode('overlay');
        els.btnModeOverlay.className = 'mode-btn mode-btn--active';
        els.btnModeStack.className = 'mode-btn';
    });
}

// ---------- 全选/全清 ----------

function bindSelectAllButtons() {
    els.btnSelectAll.addEventListener('click', () => {
        setAllChannelsActive(true);
        syncChannelToggles(true);
    });

    els.btnDeselectAll.addEventListener('click', () => {
        setAllChannelsActive(false);
        syncChannelToggles(false);
    });
}

function syncChannelToggles(checked) {
    for (let i = 0; i < NUM_CHANNELS; i++) {
        const el = document.getElementById(`chk-ch-${i}`);
        if (el) el.checked = checked;
    }
}

// ---------- 文件库 ----------

export async function refreshFileLibrary() {
    try {
        const records = await getAll();
        const tbody = els.fileLibraryList;
        tbody.innerHTML = '';

        if (records.length === 0) {
            tbody.innerHTML = `
                <tr id="noFileRow">
                    <td colspan="5" class="empty-state">
                        <i data-lucide="folder-open" class="icon-empty"></i>
                        <span>本地库空空如也，赶紧开启蓝牙连接录制第一份数据吧！</span>
                    </td>
                </tr>`;
            return;
        }

        records.forEach((rec) => {
            const bytes = 150 + rec.pointsCount * 55;
            const sizeText = bytes > 1024 * 1024
                ? (bytes / (1024 * 1024)).toFixed(2) + ' MB'
                : (bytes / 1024).toFixed(1) + ' KB';

            const tr = document.createElement('tr');
            tr.className = 'file-row';
            tr.innerHTML = `
                <td class="file-name" title="${rec.filename}">${rec.filename}</td>
                <td class="file-date">${rec.date}</td>
                <td class="file-meta">
                    <span class="file-duration">${rec.duration}s</span>
                    <span class="file-points">${rec.pointsCount} 点 (10CH)</span>
                </td>
                <td class="file-size">${sizeText}</td>
                <td class="file-actions">
                    <button class="btn-export" data-id="${rec.id}">
                        <i data-lucide="download"></i> 导出 CSV
                    </button>
                    <button class="btn-delete" data-id="${rec.id}">
                        <i data-lucide="trash-2"></i>
                    </button>
                </td>
            `;
            tbody.appendChild(tr);
        });

        // 事件委托
        tbody.querySelectorAll('.btn-export').forEach(btn => {
            btn.addEventListener('click', () => exportAsCSV(Number(btn.dataset.id)));
        });
        tbody.querySelectorAll('.btn-delete').forEach(btn => {
            btn.addEventListener('click', () => showDeleteModal(Number(btn.dataset.id)));
        });

        lucide.createIcons();
    } catch (err) {
        console.error('[UI] 刷新文件库失败:', err);
    }
}

// ---------- 确认弹窗 ----------

let pendingDeleteId = null;

function showDeleteModal(id) {
    pendingDeleteId = id;
    els.modal.classList.remove('hidden');
    els.modal.classList.add('flex');
}

function bindModalButtons() {
    els.btnModalCancel.addEventListener('click', hideModal);
    els.btnModalConfirm.addEventListener('click', async () => {
        if (pendingDeleteId !== null) {
            try {
                await removeFromDB(pendingDeleteId);
                showToast('文件已从本地沙盒数据库中被永久抹除。');
                refreshFileLibrary();
            } catch (e) {
                showToast('删除失败: ' + e.message);
            }
            hideModal();
        }
    });
}

function hideModal() {
    els.modal.classList.remove('flex');
    els.modal.classList.add('hidden');
    pendingDeleteId = null;
}

// ---------- Toast 通知 ----------

let toastTimer = null;

export function showToast(msg) {
    const container = els.toastContainer;
    els.toastMsg.textContent = msg;
    container.classList.add('toast--visible');

    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
        container.classList.remove('toast--visible');
    }, 3000);
}

// ---------- 事件订阅 ----------

function subscribeEvents() {
    // 连接状态变化
    bus.on(Events.CONNECTION_CHANGED, ({ connected }) => {
        updateConnectionUI(connected);
    });

    // 数据到达：更新数值卡片（通过 rAF 节流，不阻塞 BLE 回调）
    bus.on(Events.DATA_RECEIVED, () => {
        if (!dataUpdatePending) {
            dataUpdatePending = true;
            requestAnimationFrame(() => {
                dataUpdatePending = false;
                const sample = getLatestSample();
                if (!sample || numericEls.length === 0) return;
                for (let i = 0; i < NUM_CHANNELS; i++) {
                    if (numericEls[i]) {
                        numericEls[i].textContent = sample.channels[i];
                    }
                }
            });
        }
    });

    // 录制变化
    bus.on(Events.RECORDING_CHANGED, () => {
        // 状态变更的 UI 响应已由按钮回调直接处理
        // 此处仅做额外同步
    });

    // 存储变化 → 刷新文件库
    bus.on(Events.STORAGE_UPDATED, () => {
        // 避免在保存触发的更新事件中再次刷新（save 内部 emit 后由调用方负责）
    });
}

function updateConnectionUI(connected) {
    const dot = els.connectionDot;
    const text = els.connectionText;

    if (connected) {
        dot.className = 'status-dot status-dot--connected';
        text.textContent = '已接入采集器';
        els.btnConnect.classList.add('hidden');
        els.btnDisconnect.classList.remove('hidden');
        els.btnStartRecord.removeAttribute('disabled');
    } else {
        dot.className = 'status-dot status-dot--disconnected';
        text.textContent = '蓝牙未连接';
        els.btnConnect.classList.remove('hidden');
        els.btnDisconnect.classList.add('hidden');
        els.btnStartRecord.setAttribute('disabled', 'true');
        els.btnStopRecord.setAttribute('disabled', 'true');
    }
}
