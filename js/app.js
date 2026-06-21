// ============================================================
// app.js — 应用入口，装配所有模块
// 职责：按依赖顺序初始化各模块，绑定生命周期
// ============================================================

import { init as initStorage } from './storage.js';
import { init as initRenderer } from './renderer.js';
import { init as initUI, showToast } from './ui.js';

/**
 * 应用启动入口
 */
async function bootstrap() {
    try {
        // 1. 初始化持久化层（IndexedDB）
        await initStorage();

        // 2. 初始化 Canvas 渲染引擎
        const canvas = document.getElementById('waveformCanvas');
        const fpsEl = document.getElementById('fpsCounter');
        initRenderer(canvas, fpsEl);

        // 3. 初始化 UI 层（动态生成 DOM + 事件绑定）
        initUI();

        console.log('[App] 数据采集控制台初始化完成');
    } catch (err) {
        console.error('[App] 初始化失败:', err);
        // 即使存储失败也要初始化 UI（文件库功能不可用但其他功能正常）
        const canvas = document.getElementById('waveformCanvas');
        const fpsEl = document.getElementById('fpsCounter');
        initRenderer(canvas, fpsEl);
        initUI();
        showToast('浏览器存储异常，请在隐私设置中允许存储功能');
    }
}

// 等待 DOM 就绪后启动
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap);
} else {
    bootstrap();
}
