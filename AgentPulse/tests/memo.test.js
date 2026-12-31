import test from 'node:test';
import assert from 'node:assert/strict';

import {
    addMemoItem,
    deleteMemoItem,
    editMemoItem,
    parseMemoItems,
    pendingMemoCount,
    serializeMemoItems,
    sortMemoItems,
    toggleMemoItem,
} from '../lib/memo.js';

test('parses Research Office Assistant memo items and ignores invalid entries', () => {
    const items = parseMemoItems(JSON.stringify([
        {id: 'one', text: '  联系项目组  ', completed: false},
        {id: 'two', text: '整理实验记录', completed: true, completedAt: 1200},
        {id: 'ignored', text: '   ', completed: false},
        null,
        {id: 'invalid', completed: false},
    ]));
    assert.deepEqual(items, [
        {id: 'one', text: '联系项目组', completed: false},
        {id: 'two', text: '整理实验记录', completed: true, completedAt: 1200},
    ]);
    assert.equal(pendingMemoCount(items), 1);
});

test('accepts an empty file and rejects a non-array memo document', () => {
    assert.deepEqual(parseMemoItems(''), []);
    assert.deepEqual(parseMemoItems('  \n'), []);
    assert.throws(() => parseMemoItems('{"items":[]}'), /array/);
});

test('supplies stable unique ids for legacy entries', () => {
    const items = parseMemoItems(JSON.stringify([
        {text: '第一条'}, {text: '第二条'}, {id: 'legacy-1', text: '第三条'},
    ]));
    assert.deepEqual(items.map(item => item.id), ['legacy-0', 'legacy-1', 'legacy-1-copy']);
    assert.deepEqual(parseMemoItems(serializeMemoItems(items)), items);
});

test('adds trimmed tasks without mutating the loaded list', () => {
    const original = [{id: 'one', text: '原待办', completed: false}];
    const updated = addMemoItem(original, '  新待办  ', 'fixed-id');
    assert.deepEqual(updated, [
        {id: 'fixed-id', text: '新待办', completed: false},
        ...original,
    ]);
    assert.equal(original.length, 1);
    assert.strictEqual(addMemoItem(original, '   '), original);
    assert.equal(addMemoItem([], 'x'.repeat(600), 'long')[0].text.length, 500);
});

test('edits only the selected memo and preserves its completion state', () => {
    const original = [
        {id: 'one', text: '原文', completed: true, completedAt: 1200},
        {id: 'two', text: '不变', completed: false},
    ];
    const updated = editMemoItem(original, 'one', '  修改后  ');
    assert.deepEqual(updated, [
        {id: 'one', text: '修改后', completed: true, completedAt: 1200},
        original[1],
    ]);
    assert.equal(original[0].text, '原文');
    assert.strictEqual(editMemoItem(original, 'one', '   '), original);
    assert.equal(editMemoItem(original, 'one', 'x'.repeat(600))[0].text.length, 500);
    assert.deepEqual(editMemoItem(original, 'missing', '修改'), original);
});

test('records completion time when toggling and removes it when restoring', () => {
    const original = parseMemoItems('[{"id":"one","text":"待办","completed":false}]');
    const completed = toggleMemoItem(original, 'one', 1700000000000);
    assert.equal(completed[0].completed, true);
    assert.equal(completed[0].completedAt, 1700000000000);
    assert.equal(original[0].completed, false);
    assert.equal(pendingMemoCount(completed), 0);
    assert.deepEqual(toggleMemoItem(completed, 'one'), original);
    assert.equal(serializeMemoItems(completed),
        '[\n  {\n    "id": "one",\n    "text": "待办",\n    "completed": true,\n    "completedAt": 1700000000000\n  }\n]\n');
});

test('sorts pending tasks first and completed tasks by most recent completion', () => {
    const original = [
        {id: 'pending-one', text: '未完成一', completed: false},
        {id: 'done-old', text: '较早完成', completed: true, completedAt: 100},
        {id: 'pending-two', text: '未完成二', completed: false},
        {id: 'done-new', text: '最近完成', completed: true, completedAt: 300},
        {id: 'done-middle', text: '中间完成', completed: true, completedAt: 200},
        {id: 'done-legacy', text: '历史完成', completed: true},
    ];
    const sorted = sortMemoItems(original);
    assert.deepEqual(sorted.map(item => item.id), [
        'pending-one', 'pending-two', 'done-new', 'done-middle', 'done-old', 'done-legacy',
    ]);
    assert.deepEqual(original.map(item => item.id), [
        'pending-one', 'done-old', 'pending-two', 'done-new', 'done-middle', 'done-legacy',
    ]);
});

test('deletes only the selected memo without mutating the source list', () => {
    const original = [
        {id: 'one', text: '保留', completed: false},
        {id: 'two', text: '删除', completed: true},
    ];
    assert.deepEqual(deleteMemoItem(original, 'two'), [original[0]]);
    assert.deepEqual(deleteMemoItem(original, 'missing'), original);
    assert.equal(original.length, 2);
});
