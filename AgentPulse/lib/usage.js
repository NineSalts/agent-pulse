/* Pure cloud-response parsers; no GI imports so tests can run with Node. */

export const PROVIDER_IDS = Object.freeze(['kimi', 'deepseek', 'glm']);

export const PROVIDER_NAMES = Object.freeze({
    kimi: 'Kimi Code',
    deepseek: 'DeepSeek',
    glm: 'GLM',
});

export class UsageParseError extends Error {
    constructor(message) {
        super(message);
        this.name = 'UsageParseError';
    }
}

function finiteNumber(value) {
    if (typeof value === 'number')
        return Number.isFinite(value) ? value : null;
    if (typeof value === 'string' && value.trim() !== '') {
        const parsed = Number(value);
        return Number.isFinite(parsed) ? parsed : null;
    }
    return null;
}

function nonNegativeNumber(value) {
    const parsed = finiteNumber(value);
    return parsed !== null && parsed >= 0 ? parsed : null;
}

function integerNumber(value) {
    const parsed = nonNegativeNumber(value);
    return parsed !== null && parsed <= 1e15 ? Math.round(parsed) : null;
}

function firstNumber(object, keys, converter = finiteNumber) {
    for (const key of keys) {
        const value = converter(object?.[key]);
        if (value !== null)
            return value;
    }
    return null;
}

function firstValue(object, keys) {
    for (const key of keys) {
        if (object?.[key] !== undefined && object?.[key] !== null)
            return object[key];
    }
    return null;
}

export function timestampToMs(value) {
    if (value === undefined || value === null)
        return Date.now();
    const numeric = finiteNumber(value);
    if (numeric !== null) {
        if (numeric > 1e11)
            return Math.round(numeric);
        if (numeric > 1e9)
            return Math.round(numeric * 1000);
    }
    if (typeof value === 'string') {
        const parsed = Date.parse(value);
        if (Number.isFinite(parsed))
            return parsed;
    }
    return Date.now();
}

function normalizeRatio(value) {
    const ratio = finiteNumber(value);
    if (ratio === null || ratio < 0)
        return null;
    if (ratio <= 1)
        return ratio;
    if (ratio <= 100)
        return ratio / 100;
    return null;
}

export function quotaRatio(window) {
    let ratio = window.usedRatio;
    if (ratio === null && window.limit > 0 && window.used !== null)
        ratio = window.used / window.limit;
    if (ratio === null && window.limit > 0 && window.remaining !== null)
        ratio = 1 - window.remaining / window.limit;
    return ratio === null ? null : Math.max(0, Math.min(1, ratio));
}

export function kimiMonthlyComposition(windows) {
    const totalWindow = windows.find(window => window.id === 'limit_month_total');
    if (!totalWindow)
        return null;
    const totalRatio = quotaRatio(totalWindow);
    if (totalRatio === null)
        return null;
    const codingWindow = windows.find(window => window.id === 'limit_month_code');
    const codingRatio = Math.min(totalRatio, codingWindow ? quotaRatio(codingWindow) ?? 0 : 0);
    return {
        totalRatio,
        codingRatio,
        agentRatio: totalRatio - codingRatio,
        resetAt: totalWindow.resetAt,
    };
}

function normalizeWindow(id, label, source) {
    if (!source || typeof source !== 'object')
        return null;
    const detail = source.detail && typeof source.detail === 'object' ? source.detail : source;
    const limit = firstNumber(detail, ['limit', 'total', 'quota'], nonNegativeNumber);
    const used = firstNumber(detail, ['used', 'currentValue', 'current_value', 'usage'], nonNegativeNumber);
    const remaining = firstNumber(detail, ['remaining', 'remain', 'left'], nonNegativeNumber);
    const usedRatio = normalizeRatio(firstValue(detail,
        ['used_ratio', 'usedRatio', 'percentage', 'percent']));
    const resetValue = firstValue(detail,
        ['resetTime', 'reset_time', 'resetAt', 'reset_at', 'nextResetTime', 'next_reset_time']);
    const resetAt = resetValue === null ? null : timestampToMs(resetValue);
    if (limit === null && used === null && remaining === null && usedRatio === null)
        return null;
    return {id, label, limit, used, remaining, usedRatio, resetAt};
}

const KIMI_WINDOW_LABELS = Object.freeze({
    limit_5h: '5 小时额度',
    limit_7d: '7 天额度',
    limit_month_total: '月度总额度',
    limit_month_code: '月度 Coding 组成',
});

function appendKimiWindow(windows, window) {
    const sameWeek = (left, right) =>
        [left.id, right.id].every(id => ['usage', 'limit_7d'].includes(id)) &&
        left.resetAt !== null && right.resetAt !== null &&
        Math.abs(left.resetAt - right.resetAt) <= 2000;
    const index = windows.findIndex(item => item.id === window.id || sameWeek(item, window));
    if (index < 0) {
        windows.push(window);
        return;
    }

    const current = windows[index];
    const preferred = window.usedRatio !== null ? window : current;
    const fallback = preferred === window ? current : window;
    const weekly = current.id === 'limit_7d' || window.id === 'limit_7d';
    windows[index] = {
        ...fallback,
        ...preferred,
        id: weekly ? 'limit_7d' : preferred.id,
        label: weekly && sameWeek(current, window) ? '7 天额度' : preferred.label,
        limit: preferred.limit ?? fallback.limit,
        used: preferred.used ?? fallback.used,
        remaining: preferred.remaining ?? fallback.remaining,
        usedRatio: preferred.usedRatio ?? fallback.usedRatio,
        resetAt: preferred.resetAt ?? fallback.resetAt,
    };
}

export function parseKimiCloud(payload) {
    if (!payload || typeof payload !== 'object')
        throw new UsageParseError('Kimi 响应不是对象');
    const windows = [];
    if (payload.usage && typeof payload.usage === 'object') {
        const current = normalizeWindow('usage', '当前周期', payload.usage);
        if (current)
            appendKimiWindow(windows, current);
    }
    if (Array.isArray(payload.limits)) {
        for (const [index, item] of payload.limits.entries()) {
            const duration = integerNumber(item?.window?.duration);
            const durationId = duration === 300 ? 'limit_5h' : duration === 10080 ? 'limit_7d' : null;
            const id = String(firstValue(item, ['id', 'type']) ?? durationId ?? `limit_${index}`).slice(0, 64);
            const durationLabel = duration === 300 ? '5 小时请求额度'
                : duration === 10080 ? '7 天请求额度' : null;
            const label = String(firstValue(item, ['label', 'title', 'name']) ??
                firstValue(item?.detail, ['label', 'title', 'name']) ?? durationLabel ?? id);
            const window = normalizeWindow(id, label, item);
            if (window)
                appendKimiWindow(windows, window);
        }
    }
    if (payload.usages && typeof payload.usages === 'object') {
        for (const [id, label] of Object.entries(KIMI_WINDOW_LABELS)) {
            if (!Object.hasOwn(payload.usages, id))
                continue;
            const window = normalizeWindow(id, label, payload.usages[id]);
            if (window)
                appendKimiWindow(windows, window);
        }
    }
    if (windows.length === 0)
        throw new UsageParseError('Kimi 响应中没有可识别的套餐窗口');
    return {provider: 'kimi', kind: 'quota', windows};
}

export function parseDeepSeekCloud(payload) {
    if (!payload || typeof payload !== 'object' || !Array.isArray(payload.balance_infos))
        throw new UsageParseError('DeepSeek 响应中没有 balance_infos');
    const balances = [];
    for (const item of payload.balance_infos) {
        const currency = String(item?.currency ?? '').trim().toUpperCase();
        const total = nonNegativeNumber(item?.total_balance);
        const granted = nonNegativeNumber(item?.granted_balance);
        const toppedUp = nonNegativeNumber(item?.topped_up_balance);
        if (!/^[A-Z]{3}$/.test(currency) || total === null)
            continue;
        balances.push({currency, total, granted, toppedUp});
    }
    if (balances.length === 0)
        throw new UsageParseError('DeepSeek 响应中没有有效余额');
    return {provider: 'deepseek', kind: 'balance', balances};
}

function glmLimitLabel(item, type) {
    if (type === 'TIME_LIMIT')
        return '月度 MCP 时间';
    const unit = integerNumber(item?.unit);
    const number = integerNumber(item?.number);
    const subject = type === 'CREDIT_LIMIT' ? '点数' : ' Token';
    if (unit === 3)
        return `${number || 5} 小时${subject}`;
    if (unit === 6)
        return `7 天${subject}`;
    return type;
}

export function parseGlmCloud(payload) {
    const root = payload?.data && typeof payload.data === 'object' ? payload.data : payload;
    if (!root || typeof root !== 'object' || !Array.isArray(root.limits))
        throw new UsageParseError('GLM 响应中没有 limits');
    const limits = [];
    for (const [index, item] of root.limits.entries()) {
        const type = String(item?.type ?? `limit_${index}`);
        if (!['TOKENS_LIMIT', 'TIME_LIMIT', 'CREDIT_LIMIT'].includes(type))
            continue;
        const percentage = finiteNumber(item?.percentage);
        const source = {
            ...item,
            limit: item.usage,
            used: item.currentValue,
            used_ratio: percentage !== null && percentage >= 0 && percentage <= 100
                ? percentage / 100
                : undefined,
            percentage: undefined,
        };
        const id = `${type}_${integerNumber(item.unit) ?? 'unknown'}_${index}`;
        const window = normalizeWindow(id, glmLimitLabel(item, type), source);
        if (window)
            limits.push({...window, type});
    }
    if (limits.length === 0)
        throw new UsageParseError('GLM 响应中没有支持的额度类型');
    return {provider: 'glm', kind: 'quota', windows: limits};
}

export function parseCloudCache(provider, payload) {
    if (!PROVIDER_IDS.includes(provider) || payload?.provider !== provider)
        throw new UsageParseError('缓存服务商不匹配');
    if (provider !== 'deepseek' && payload.kind === 'quota' && Array.isArray(payload.windows)) {
        const windows = [];
        for (const [index, item] of payload.windows.entries()) {
            const id = String(item?.id ?? `window_${index}`).slice(0, 64);
            const label = String(item?.label ?? id);
            const window = normalizeWindow(id, label, item);
            if (window) {
                if (typeof item.type === 'string')
                    window.type = item.type;
                if (provider === 'kimi')
                    appendKimiWindow(windows, window);
                else
                    windows.push(window);
            }
        }
        if (windows.length > 0)
            return {provider, kind: 'quota', windows};
    }
    if (provider === 'deepseek' && payload.kind === 'balance' && Array.isArray(payload.balances)) {
        return parseDeepSeekCloud({balance_infos: payload.balances.map(item => ({
            currency: item?.currency,
            total_balance: item?.total,
            granted_balance: item?.granted,
            topped_up_balance: item?.toppedUp,
        }))});
    }
    throw new UsageParseError('缓存用量结构无效');
}

export function parseCloudResponse(provider, payload) {
    if (provider === 'kimi')
        return parseKimiCloud(payload);
    if (provider === 'deepseek')
        return parseDeepSeekCloud(payload);
    if (provider === 'glm')
        return parseGlmCloud(payload);
    throw new UsageParseError('未知服务商');
}
