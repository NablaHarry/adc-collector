// ============================================================
// renderer.js — Canvas 波形渲染引擎（高性能优化版）
// 职责：高性能 requestAnimationFrame 渲染循环，支持
//       分屏堆叠 (stack) 和同屏合并 (overlay) 两种模式
// 依赖：config.js, state.js
// ============================================================

import { CHANNEL_COLORS, PLOT_WINDOW_SIZE, NUM_CHANNELS, ADC_MAX_VALUE, FPS_UPDATE_INTERVAL_MS } from './config.js';
import { getDisplayQueue, getDrawMode, getChannelActive } from './state.js';

let canvas = null;
let ctx = null;

// 离屏 canvas —— 缓存静态网格背景，避免每帧重绘
let gridCache = null;
let gridCacheCtx = null;
let cachedGridW = 0;
let cachedGridH = 0;

// FPS 计数器
let frameCount = 0;
let lastFpsUpdate = 0;

/**
 * 初始化渲染器
 */
export function init(canvasEl, fpsEl) {
    canvas = canvasEl;
    ctx = canvas.getContext('2d');

    resize();
    window.addEventListener('resize', resize);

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

    // 网格尺寸变了 → 重建离屏缓存
    rebuildGridCache(w, h, dpr);
}

// ---------- 网格离屏缓存 ----------

function rebuildGridCache(w, h, dpr) {
    if (w === cachedGridW && h === cachedGridH) return;

    gridCache = document.createElement('canvas');
    gridCache.width = w * dpr;
    gridCache.height = h * dpr;
    gridCacheCtx = gridCache.getContext('2d');
    gridCacheCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 白底
    gridCacheCtx.fillStyle = '#ffffff';
    gridCacheCtx.fillRect(0, 0, w, h);

    // 水平网格线
    gridCacheCtx.strokeStyle = '#f1f5f9';
    gridCacheCtx.lineWidth = 0.5;
    const rows = 8;
    const rowH = h / rows;
    for (let i = 1; i < rows; i++) {
        const y = rowH * i;
        gridCacheCtx.beginPath();
        gridCacheCtx.moveTo(0, y);
        gridCacheCtx.lineTo(w, y);
        gridCacheCtx.stroke();
    }

    cachedGridW = w;
    cachedGridH = h;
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
        if (fpsEl) {
            fpsEl.textContent = `渲染帧率: ${frameCount} FPS`;
        }
        frameCount = 0;
        lastFpsUpdate = now;
    }
}

// ---------- 绘制入口 ----------

function draw() {
    const w = canvas.width / window.devicePixelRatio;
    const h = canvas.height / window.devicePixelRatio;

    // 1. 从离屏缓存贴入预渲染好的网格背景（1 次 drawImage 替代 8 次 stroke）
    if (gridCache) {
        ctx.drawImage(gridCache, 0, 0);
    } else {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
    }

    const queue = getDisplayQueue();
    const mode = getDrawMode();
    const active = getChannelActive();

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

// ---------- 分屏堆叠模式 ----------

function drawStack(w, h, queue, active) {
    // 预计算活跃数（手动计数，避免 filter().length 创建临时数组）
    let activeCount = 0;
    for (let i = 0; i < NUM_CHANNELS; i++) {
        if (active[i]) activeCount++;
    }
    if (activeCount === 0) return;

    const laneH = h / activeCount;
    const bufLen = queue.length;
    const xScale = w / PLOT_WINDOW_SIZE;

    let lane = 0;

    for (let ch = 0; ch < NUM_CHANNELS; ch++) {
        if (!active[ch]) continue;

        const top = laneH * lane;
        const yRange = laneH - 20;
        const yOffset = top + 12;

        // 通道标签
        ctx.fillStyle = CHANNEL_COLORS[ch];
        ctx.font = '600 10px "SF Mono", "JetBrains Mono", "Consolas", monospace';
        ctx.fillText(`CH ${ch + 1}`, 10, top + 16);

        // 波形 —— 用单一路径绘制
        ctx.strokeStyle = CHANNEL_COLORS[ch];
        ctx.lineWidth = 1.5;
        ctx.beginPath();

        for (let p = 0; p < bufLen; p++) {
            const x = xScale * p;
            const normY = 1.0 - (queue[p].channels[ch] / ADC_MAX_VALUE);
            const y = yOffset + normY * yRange;
            if (p === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        }
        ctx.stroke();

        // 通道分隔线（非最后一条）
        if (lane < activeCount - 1) {
            const bottom = top + laneH;
            ctx.strokeStyle = '#e2e8f0';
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
    const bufLen = queue.length;
    const xScale = w / PLOT_WINDOW_SIZE;

    for (let ch = 0; ch < NUM_CHANNELS; ch++) {
        if (!active[ch]) continue;

        ctx.strokeStyle = CHANNEL_COLORS[ch];
        ctx.lineWidth = 1.5;
        ctx.beginPath();

        for (let p = 0; p < bufLen; p++) {
            const x = xScale * p;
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
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '13px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('等待连接蓝牙设备以订阅并渲染通道信号...', w / 2, h / 2 - 12);
    ctx.textAlign = 'start';
}
