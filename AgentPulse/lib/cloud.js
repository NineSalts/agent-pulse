import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';

import {lookupProviderKey} from './secrets.js';
import {parseCloudCache, parseCloudResponse, PROVIDER_IDS, UsageParseError} from './usage.js';

const ENDPOINTS = Object.freeze({
    kimi: 'https://api.kimi.com/coding/v1/usages',
    deepseek: 'https://api.deepseek.com/user/balance',
    glmCn: 'https://open.bigmodel.cn/api/monitor/usage/quota/limit',
    glmInternational: 'https://api.z.ai/api/monitor/usage/quota/limit',
});
const MAX_RESPONSE_BYTES = 1024 * 1024;
const MANUAL_THROTTLE_MS = 60 * 1000;

class HttpError extends Error {
    constructor(status, retryAfterSeconds = null) {
        super(`HTTP ${status}`);
        this.status = status;
        this.retryAfterSeconds = retryAfterSeconds;
    }
}

function errorMessage(error) {
    if (error instanceof UsageParseError)
        return '响应结构暂不支持';
    if (error instanceof HttpError) {
        if (error.status === 401 || error.status === 403)
            return '认证失败，请检查密钥';
        if (error.status === 429)
            return '请求受限，将自动退避';
        if (error.status === 404 || error.status === 410)
            return '接口暂不可用';
        return `服务返回 HTTP ${error.status}`;
    }
    return '网络或服务暂不可用';
}

export class CloudUsageClient {
    constructor(settings, {onUpdate, onNotice, isLocked}) {
        this._settings = settings;
        this._onUpdate = onUpdate;
        this._onNotice = onNotice;
        this._isLocked = isLocked;
        this._cancellable = new Gio.Cancellable();
        this._session = new Soup.Session({timeout: 20});
        this._network = Gio.NetworkMonitor.get_default();
        this._snapshots = new Map();
        this._cache = this._loadCache();
        this._inflight = new Set();
        this._failures = new Map();
        this._nextAllowed = new Map();
        this._timer = 0;
        this._startupTimer = 0;
        this._lastManual = 0;
        this._destroyed = false;
        for (const provider of PROVIDER_IDS)
            this._restoreSnapshot(provider);
    }

    get snapshots() {
        return this._snapshots;
    }

    start() {
        this._startupTimer = GLib.timeout_add_seconds(GLib.PRIORITY_LOW, 3, () => {
            this._startupTimer = 0;
            this.refreshAll(false);
            return GLib.SOURCE_REMOVE;
        });
        this._scheduleTimer();
    }

    refreshIntervalChanged() {
        if (this._destroyed)
            return;
        this._scheduleTimer();
        this.refreshAll(false);
    }

    _scheduleTimer() {
        if (this._timer)
            GLib.Source.remove(this._timer);
        const interval = this._settings.get_int('refresh-seconds');
        this._timer = GLib.timeout_add_seconds(GLib.PRIORITY_LOW, interval, () => {
            this.refreshAll(false);
            return GLib.SOURCE_CONTINUE;
        });
    }

    destroy() {
        this._destroyed = true;
        this._cancellable.cancel();
        if (this._timer)
            GLib.Source.remove(this._timer);
        if (this._startupTimer)
            GLib.Source.remove(this._startupTimer);
        this._timer = 0;
        this._startupTimer = 0;
        this._session.abort();
        this._inflight.clear();
        this._snapshots.clear();
        this._cache = {};
    }

    configurationChanged() {
        this._cache = this._loadCache();
        for (const provider of PROVIDER_IDS) {
            this._restoreSnapshot(provider);
            this._onUpdate(provider, this._snapshots.get(provider));
        }
        this._nextAllowed.clear();
        this._failures.clear();
        this.refreshAll(false);
    }

    providerConfigurationChanged(provider) {
        delete this._cache[provider];
        this._saveCache();
        this._setSnapshot(provider, {
            provider, status: 'unconfigured', message: '账号区域已更改，等待重新获取',
            data: null, fetchedAt: null,
        });
        this._nextAllowed.delete(provider);
        this._failures.delete(provider);
        this.refreshAll(false);
    }

    refreshAll(manual = false) {
        if (this._destroyed)
            return false;
        const now = Date.now();
        if (manual && now - this._lastManual < MANUAL_THROTTLE_MS) {
            this._onNotice('手动刷新每分钟最多一次');
            return false;
        }
        if (manual)
            this._lastManual = now;
        if (this._isLocked() || !this._network.network_available) {
            this._markCachedSnapshotsStale('离线或会话已锁定');
            return false;
        }
        for (const provider of PROVIDER_IDS) {
            if (!this._settings.get_boolean(`${provider}-enabled`))
                continue;
            const nextAllowed = this._nextAllowed.get(provider) ?? 0;
            if (!manual && now < nextAllowed)
                continue;
            if (manual && nextAllowed > now && this._failures.get(provider))
                continue;
            this._refreshProvider(provider);
        }
        return true;
    }

    _loadCache() {
        try {
            const parsed = JSON.parse(this._settings.get_string('cloud-cache'));
            if (!parsed || parsed.version !== 1 || typeof parsed.providers !== 'object')
                return {};
            const result = {};
            for (const provider of PROVIDER_IDS) {
                const entry = parsed.providers[provider];
                if (!entry || !Number.isFinite(entry.fetchedAt) || entry.fetchedAt <= 0)
                    continue;
                try {
                    result[provider] = {
                        fetchedAt: entry.fetchedAt,
                        data: parseCloudCache(provider, entry.data),
                    };
                } catch {
                    // One changed provider schema must not invalidate other caches.
                }
            }
            return result;
        } catch {
            return {};
        }
    }

    _restoreSnapshot(provider) {
        const cached = this._cache[provider];
        if (cached) {
            const maxAge = Math.max(90, this._settings.get_int('refresh-seconds') * 2) * 1000;
            this._snapshots.set(provider, {
                provider,
                status: Date.now() - cached.fetchedAt > maxAge ? 'stale' : 'cached',
                message: Date.now() - cached.fetchedAt > maxAge ? '数据过期' : '本地缓存',
                data: cached.data,
                fetchedAt: cached.fetchedAt,
            });
        } else {
            this._snapshots.set(provider, {
                provider, status: 'unconfigured', message: '等待接入', data: null, fetchedAt: null,
            });
        }
    }

    _saveCache() {
        this._settings.set_string('cloud-cache', JSON.stringify({version: 1, providers: this._cache}));
    }

    _markCachedSnapshotsStale(reason) {
        for (const provider of PROVIDER_IDS) {
            const cached = this._cache[provider];
            if (!cached)
                continue;
            const snapshot = {
                provider, status: 'stale', message: `数据过期 · ${reason}`,
                data: cached.data, fetchedAt: cached.fetchedAt,
            };
            const previous = this._snapshots.get(provider);
            if (previous?.status === snapshot.status && previous?.message === snapshot.message &&
                previous?.fetchedAt === snapshot.fetchedAt && previous?.data === snapshot.data)
                continue;
            this._setSnapshot(provider, snapshot);
        }
    }

    _endpoint(provider) {
        if (provider === 'glm') {
            return this._settings.get_string('glm-region') === 'international'
                ? ENDPOINTS.glmInternational
                : ENDPOINTS.glmCn;
        }
        return ENDPOINTS[provider];
    }

    async _refreshProvider(provider) {
        if (this._inflight.has(provider) || this._destroyed)
            return;
        this._inflight.add(provider);
        try {
            const key = await lookupProviderKey(provider, this._cancellable);
            if (this._destroyed)
                return;
            if (!key) {
                this._nextAllowed.set(provider, Date.now() + 5 * 60 * 1000);
                this._setSnapshot(provider, {
                    provider, status: 'unconfigured', message: '未接入 · 请在设置中保存密钥',
                    data: null, fetchedAt: null,
                });
                return;
            }

            const message = Soup.Message.new('GET', this._endpoint(provider));
            message.set_flags(Soup.MessageFlags.NO_REDIRECT | Soup.MessageFlags.DO_NOT_USE_AUTH_CACHE);
            const headers = message.get_request_headers();
            headers.append('Accept', 'application/json');
            headers.append('User-Agent', 'AgentPulse/1');
            headers.append('Authorization', provider === 'glm' ? key : `Bearer ${key}`);
            if (provider === 'glm')
                headers.append('Accept-Language', 'zh-CN,zh');

            const bytes = await this._session.send_and_read_async(
                message, GLib.PRIORITY_DEFAULT, this._cancellable);
            if (this._destroyed)
                return;
            const responseHeaders = message.get_response_headers();
            if (bytes.get_size() > MAX_RESPONSE_BYTES ||
                responseHeaders.get_content_length() > MAX_RESPONSE_BYTES)
                throw new UsageParseError('响应超过大小限制');
            if (message.get_status() !== Soup.Status.OK) {
                const retryAfterValue = responseHeaders.get_one('Retry-After');
                const retryAfter = retryAfterValue === null ? NaN : Number(retryAfterValue);
                throw new HttpError(message.get_status(),
                    Number.isFinite(retryAfter) ? retryAfter : null);
            }
            const payload = JSON.parse(new TextDecoder().decode(bytes.get_data()));
            const data = parseCloudResponse(provider, payload);
            if (provider === 'deepseek' && data.kind === 'balance')
                this._applyDailySpend(data);
            const fetchedAt = Date.now();
            this._cache[provider] = {fetchedAt, data};
            this._failures.set(provider, 0);
            this._nextAllowed.set(provider,
                fetchedAt + this._settings.get_int('refresh-seconds') * 1000);
            this._saveCache();
            this._setSnapshot(provider, {
                provider, status: 'ok', message: '已更新', data, fetchedAt,
            });
        } catch (error) {
            if (this._destroyed || this._cancellable.is_cancelled())
                return;
            const failures = (this._failures.get(provider) ?? 0) + 1;
            this._failures.set(provider, failures);
            const baseDelay = this._settings.get_int('refresh-seconds') * 1000;
            const exponential = Math.min(baseDelay * 2 ** Math.min(failures - 1, 4), 6 * 60 * 60 * 1000);
            const retryAfter = error instanceof HttpError && error.retryAfterSeconds !== null
                ? Math.min(Math.max(error.retryAfterSeconds, 60), 24 * 60 * 60) * 1000
                : 0;
            this._nextAllowed.set(provider,
                Date.now() + Math.max(exponential, retryAfter) + Math.floor(Math.random() * 30000));
            const reason = errorMessage(error);
            const cached = this._cache[provider];
            this._setSnapshot(provider, {
                provider,
                status: cached ? 'stale' : (error instanceof UsageParseError ? 'unsupported' : 'unavailable'),
                message: cached ? `数据过期 · ${reason}` : reason,
                data: cached?.data ?? null,
                fetchedAt: cached?.fetchedAt ?? null,
            });
        } finally {
            this._inflight.delete(provider);
        }
    }

    // DeepSeek 不提供当日消费接口：以每日首次成功获取的各币种余额为锚点，
    // 用余额下降量估算“今日使用”。充值会使估算偏低，跨天自动重置锚点。
    _applyDailySpend(data) {
        try {
            const now = new Date();
            const dayStamp = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
            const anchor = JSON.parse(this._settings.get_string('day-anchor'));
            let totals = anchor && anchor.date === dayStamp &&
                anchor.totals && typeof anchor.totals === 'object' ? anchor.totals : null;
            let dirty = totals === null;
            if (!totals)
                totals = {};
            for (const balance of data.balances) {
                if (totals[balance.currency] === undefined) {
                    totals[balance.currency] = balance.total;
                    balance.spentToday = 0;
                    dirty = true;
                } else {
                    balance.spentToday = Math.max(0, totals[balance.currency] - balance.total);
                }
            }
            if (dirty)
                this._settings.set_string('day-anchor', JSON.stringify({date: dayStamp, totals}));
        } catch {
            // 锚点损坏时跳过估算，不伪造数据。
        }
    }

    _setSnapshot(provider, snapshot) {
        this._snapshots.set(provider, snapshot);
        this._onUpdate(provider, snapshot);
    }
}
