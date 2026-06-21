// ============================================================
// renderer.js — Canvas 波形渲染引擎
// 职责：高性能 requestAnimationFrame 渲染循环，支持
//       分屏堆叠 (stack) 和同屏合并 (overlay) 两种模式
// 依赖：config.js, state.js
// ============================================================

import { CHANNEL_COLORS, PLOT_WINDOW_SIZE, NUM_CHANNELS, ADC_MAX_VALUE, FPS_UPDATE_INTERVAL_MS } from './config.js';
import { getDisplayQueue, getDrawMode, getChannelActiveCopy } from './state.js';

let canvas = null;
let ctx = null;

// FPS 计数器
let frameCount = 0;
let lastFpsUpdate = 0;
let fps = 0;

// 缓存上一次的有效配置，避免每帧都重新分配数组
let cachedChannelActive = null;
let cachedDrawMode = null;

/**
 * 初始化渲染器
 * @param {HTMLCanvasElement} canvasEl
 * @param {HTMLElement} fpsEl - 显示 FPS 的 DOM 元素
 */
export function init(canvasEl, fpsEl) {
    canvas = canvasEl;
    ctx = canvas.getContext('2d');

    // 响应式处理
    resize();
    window.addEventListener('resize', resize);

    // 启动渲染循环
    requestAnimationFrame(() => loop(fpsEl));
}

// ---------- Canvas 尺寸适配 ----------

function resize() {
    if (!canvas) return;
    const parent = canvas.parentNode;
    const w = parent.clientWidth;
    const h = parent.clientHeight;
    const dpr = window.devicePixelRatio || 1;

    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

// ---------- 主渲染循环 ----------

function loop(fpsEl) {
    draw();
    updateFps(fpsEl);
    requestAnimationFrame(() => loop(fpsEl));
}

function updateFps(fpsEl) {
    const now = performance.now();
    frameCount++;
    if (now - lastFpsUpdate >= FPS_UPDATE_INTERVAL_MS) {
        fps = frameCount;
        frameCount = 0;
        lastFpsUpdate = now;
        if (fpsEl) {
            fpsEl.textContent = `渲染帧率: ${fps} FPS`;
        }
    }
}

// ---------- 绘制入口 ----------

function draw() {
    const w = canvas.width / window.devicePixelRatio;
    const h = canvas.height / window.devicePixelRatio;

    // 背景
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);

    // 网格
    drawGrid(w, h);

    const queue = getDisplayQueue();
    const mode = getDrawMode();
    const active = getChannelActiveCopy();

    if (queue.length > 1) {
        if (mode === 'stack') {
            drawStack(w, h, queue, active);
        } else {
            drawOverlay(w, h, queue, active);
        }
    } else {
        drawIdle(w, h);
    }
}

// ---------- 网格 ----------

function drawGrid(w, h) {
    ctx.strokeStyle = '#f1f5f9'; // slate-100
    ctx.lineWidth = 0.5;

    const rows = 8;
    const cols = 10;
    const rowH = h / rows;
    const colW = w / cols;

    // 横线
    for (let i = 1; i < rows; i++) {
        const y = rowH * i;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
    }

    // 竖线
    for (let i = 1; i < cols; i++) {
        const x = colW * i;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
    }
}

// ---------- 分屏堆叠模式 ----------

function drawStack(w, h, queue, active) {
    const activeCount = active.filter(Boolean).length;
    if (activeCount === 0) return;

    const laneH = h / activeCount;
    let lane = 0;

    for (let ch = 0; ch < NUM_CHANNELS; ch++) {
        if (!active[ch]) continue;

        const top = laneH * lane;
        const bottom = top + laneH;
        const yRange = laneH - 20; // 留边距
        const yOffset = top + 12;

        // 通道标签
        ctx.fillStyle = CHANNEL_COLORS[ch];
        ctx.font = '600 10px "SF Mono", "JetBrains Mono", "Consolas", monospace';
        ctx.fillText(`CH ${ch + 1}`, 10, top + 16);

        // 波形
        ctx.strokeStyle = CHANNEL_COLORS[ch];
        ctx.lineWidth = 1.5;
        ctx.beginPath();

        for (let p = 0; p < queue.length; p++) {
            const x = (w / PLOT_WINDOW_SIZE) * p;
            const normY = 1.0 - (queue[p].channels[ch] / ADC_MAX_VALUE);
            const y = yOffset + normY * yRange;

            if (p === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        }
        ctx.stroke();

        // 通道分隔线
        if (lane < activeCount - 1) {
            ctx.strokeStyle = '#e2e8f0'; // slate-200
            ctx.lineWidth = 1;
            ctx.setLineDash([4, 4]);
            ctx.beginPath();
            ctx.moveTo(0, bottom);
            ctx.lineTo(w, bottom);
            ctx.stroke();
            ctx.setLineDash([]);
        }

        lane++;
    }
}

// ---------- 同屏合并模式 ----------

function drawOverlay(w, h, queue, active) {
    const yRange = h - 24;
    const yOffset = 12;

    for (let ch = 0; ch < NUM_CHANNELS; ch++) {
        if (!active[ch]) continue;

        ctx.strokeStyle = CHANNEL_COLORS[ch];
        ctx.lineWidth = 1.5;
        ctx.beginPath();

        for (let p = 0; p < queue.length; p++) {
            const x = (w / PLOT_WINDOW_SIZE) * p;
            const normY = 1.0 - (queue[p].channels[ch] / ADC_MAX_VALUE);
            const y = yOffset + normY * yRange;

            if (p === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        }
        ctx.stroke();
    }
}

// ---------- 空闲提示 ----------

function drawIdle(w, h) {
    // 中心线
    ctx.strokeStyle = '#cbd5e1'; // slate-300
    ctx.lineWidth = 1;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // 提示文字
    ctx.fillStyle = '#94a3b8'; // slate-400
    ctx.font = '13px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('等待连接蓝牙设备以订阅并渲染通道信号...', w / 2, h / 2 - 12);
    ctx.textAlign = 'start';
}
