// ============================================================
// event-bus.js — 轻量发布/订阅事件总线
// 职责：提供模块间解耦通信，零依赖
// 用法：
//   import bus from './event-bus.js';
//   bus.on('DATA_RECEIVED', (data) => { ... });
//   bus.emit('DATA_RECEIVED', payload);
//   bus.off('DATA_RECEIVED', callback);
// ============================================================

/** 支持的事件名称常量 */
export const Events = {
    DATA_RECEIVED:      'DATA_RECEIVED',
    CONNECTION_CHANGED: 'CONNECTION_CHANGED',
    RECORDING_CHANGED:  'RECORDING_CHANGED',
    STORAGE_UPDATED:    'STORAGE_UPDATED',
    CHANNELS_CHANGED:   'CHANNELS_CHANGED',
    DRAW_MODE_CHANGED:  'DRAW_MODE_CHANGED',
};

class EventBus {
    constructor() {
        /** @type {Map<string, Set<Function>>} */
        this._listeners = new Map();
    }

    /**
     * 订阅事件
     * @param {string} event - 事件名（推荐使用 Events 常量）
     * @param {Function} callback - 回调函数
     */
    on(event, callback) {
        if (!this._listeners.has(event)) {
            this._listeners.set(event, new Set());
        }
        this._listeners.get(event).add(callback);
    }

    /**
     * 取消订阅
     * @param {string} event
     * @param {Function} callback
     */
    off(event, callback) {
        const set = this._listeners.get(event);
        if (set) {
            set.delete(callback);
            if (set.size === 0) this._listeners.delete(event);
        }
    }

    /**
     * 发布事件（同步通知所有订阅者）
     * @param {string} event
     * @param {*} data - 可选载荷
     */
    emit(event, data = null) {
        const set = this._listeners.get(event);
        if (!set) return;
        for (const fn of set) {
            try {
                fn(data);
            } catch (err) {
                console.error(`[EventBus] "${event}" 回调异常:`, err);
            }
        }
    }
}

const bus = new EventBus();
export default bus;
