import test from 'node:test';
import assert from 'node:assert/strict';

import {
    kimiMonthlyComposition,
    parseCloudCache,
    parseCloudResponse,
    timestampToMs,
    UsageParseError,
} from '../lib/usage.js';

const NOW = Date.parse('2026-12-01T08:00:00Z');

test('parses legacy Kimi absolute quotas and window durations', () => {
    const data = parseCloudResponse('kimi', {
        usage: {limit: 100, used: 25, remaining: 75, resetTime: NOW},
        limits: [{window: {duration: 300}, detail: {limit: 1000, used: 200, remaining: 800}}],
    });
    assert.equal(data.windows.length, 2);
    assert.equal(data.windows[0].remaining, 75);
    assert.equal(data.windows[1].label, '5 小时请求额度');
    assert.equal(data.windows[1].used, 200);
});

test('parses current Kimi ratio windows without adding month sub-pools', () => {
    const data = parseCloudResponse('kimi', {
        usages: {
            limit_5h: {used_ratio: 0.25, resetTime: NOW},
            limit_7d: {used_ratio: 50},
            limit_month_total: {used_ratio: 0.1},
            limit_month_code: {used_ratio: 0.2},
        },
    });
    assert.equal(data.windows.length, 4);
    assert.equal(data.windows[0].usedRatio, 0.25);
    assert.equal(data.windows[1].usedRatio, 0.5);
    assert.equal(data.windows.some(item => item.id === 'limit_month_code'), true);
});

test('derives Kimi monthly Coding and Agent gauge segments from total usage', () => {
    const data = parseCloudResponse('kimi', {usages: {
        limit_month_total: {used_ratio: 0.42, resetTime: NOW},
        limit_month_code: {used_ratio: 0.17},
    }});
    const monthly = kimiMonthlyComposition(data.windows);
    assert.equal(monthly.totalRatio, 0.42);
    assert.equal(monthly.codingRatio, 0.17);
    assert.ok(Math.abs(monthly.agentRatio - 0.25) < 1e-12);
    assert.equal(monthly.resetAt, NOW);

    data.windows.find(item => item.id === 'limit_month_code').usedRatio = 0.75;
    assert.equal(kimiMonthlyComposition(data.windows).agentRatio, 0);
    assert.equal(kimiMonthlyComposition([]), null);
});

test('merges duplicate Kimi legacy and ratio windows without losing absolute quotas', () => {
    const data = parseCloudResponse('kimi', {
        usage: {limit: 100, used: 46, remaining: 54, resetTime: NOW + 355},
        limits: [{window: {duration: 300}, detail: {
            limit: 100, used: 26, remaining: 74, resetTime: NOW + 355,
        }}],
        usages: {
            limit_5h: {used_ratio: 0.2555, reset_time: NOW},
            limit_7d: {used_ratio: 0.4591, reset_time: NOW},
        },
    });
    assert.equal(data.windows.length, 2);
    const fiveHour = data.windows.find(item => item.id === 'limit_5h');
    const weekly = data.windows.find(item => item.id === 'limit_7d');
    assert.equal(fiveHour.limit, 100);
    assert.equal(fiveHour.usedRatio, 0.2555);
    assert.equal(weekly.remaining, 54);
    assert.equal(weekly.usedRatio, 0.4591);
});

test('rejects unknown Kimi response structures', () => {
    assert.throws(() => parseCloudResponse('kimi', {usages: {future: {used_ratio: 1}}}), UsageParseError);
});

test('keeps DeepSeek balances separated by currency', () => {
    const data = parseCloudResponse('deepseek', {is_available: true, balance_infos: [
        {currency: 'CNY', total_balance: '10.50', granted_balance: '0.50', topped_up_balance: '10.00'},
        {currency: 'USD', total_balance: 2, granted_balance: 0, topped_up_balance: 2},
    ]});
    assert.equal(data.balances.length, 2);
    assert.equal(data.balances[0].total, 10.5);
    assert.equal(data.balances[1].currency, 'USD');
});

test('rejects empty or malformed DeepSeek balances', () => {
    assert.throws(() => parseCloudResponse('deepseek', {balance_infos: []}), UsageParseError);
    assert.throws(() => parseCloudResponse('deepseek', {balance_infos: [{currency: 'CNY', total_balance: -1}]}), UsageParseError);
});

test('parses GLM token, time and credit percentages using their proper units', () => {
    const data = parseCloudResponse('glm', {code: 200, data: {limits: [
        {type: 'TOKENS_LIMIT', unit: 3, number: 5, percentage: 42},
        {type: 'TIME_LIMIT', unit: 5, percentage: 10, currentValue: 60, usage: 600},
        {type: 'CREDIT_LIMIT', unit: 6, number: 1, percentage: 0.2},
    ]}});
    assert.equal(data.windows.length, 3);
    assert.equal(data.windows[0].usedRatio, 0.42);
    assert.equal(data.windows[1].used, 60);
    assert.equal(data.windows[1].limit, 600);
    assert.equal(data.windows[2].usedRatio, 0.002);
    assert.equal(data.windows[0].label, '5 小时 Token');
    assert.equal(data.windows[2].label, '7 天点数');
});

test('distinguishes GLM credit windows and their absolute amounts', () => {
    const data = parseCloudResponse('glm', {data: {limits: [
        {type: 'CREDIT_LIMIT', unit: 3, number: 5, usage: 2000, currentValue: 2005, remaining: 0, percentage: 100},
        {type: 'CREDIT_LIMIT', unit: 6, number: 1, usage: 10000, currentValue: 2005, remaining: 7994, percentage: 20},
    ]}});
    assert.deepEqual(data.windows.map(item => item.label), ['5 小时点数', '7 天点数']);
    assert.equal(data.windows[0].limit, 2000);
    assert.equal(data.windows[0].used, 2005);
    assert.equal(data.windows[1].remaining, 7994);
    assert.equal(data.windows[1].usedRatio, 0.2);
});

test('round-trips normalized cloud caches without re-parsing them as raw responses', () => {
    const fixtures = {
        kimi: {usages: {limit_5h: {used_ratio: 0.25, resetTime: NOW}}},
        deepseek: {balance_infos: [{
            currency: 'CNY', total_balance: '10.50', granted_balance: '0.50', topped_up_balance: '10',
        }]},
        glm: {data: {limits: [{type: 'TOKENS_LIMIT', unit: 3, number: 5, percentage: 42}]}},
    };
    for (const [provider, payload] of Object.entries(fixtures)) {
        const parsed = parseCloudResponse(provider, payload);
        const serialized = JSON.parse(JSON.stringify(parsed));
        assert.deepEqual(parseCloudCache(provider, serialized), parsed);
    }
    assert.throws(() => parseCloudCache('kimi', {provider: 'kimi', kind: 'quota', windows: []}),
        UsageParseError);
});

test('normalizes seconds, milliseconds and ISO timestamps', () => {
    assert.equal(timestampToMs(NOW), NOW);
    assert.equal(timestampToMs(NOW / 1000), NOW);
    assert.equal(timestampToMs('2026-12-01T08:00:00Z'), NOW);
});

test('fails closed for malformed cloud payloads and unknown providers', () => {
    for (const provider of ['kimi', 'deepseek', 'glm'])
        assert.throws(() => parseCloudResponse(provider, null), UsageParseError);
    assert.throws(() => parseCloudResponse('other', {}), UsageParseError);
});
