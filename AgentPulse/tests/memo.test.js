import test from 'node:test';
import assert from 'node:assert/strict';

import {
    addMemoItem,
    deleteMemoItem,
    parseMemoItems,
    pendingMemoCount,
    serializeMemoItems,
    toggleMemoItem,
} from '../lib/memo.js';

test('parses Research Office Assistant memo items and ignores invalid entries', () => {
    const items = parseMemoItems(JSON.stringify([
        {id: 'one', text: '  联系项目组  ', completed: false},
        {id: 'two', text: '整理实验记录', completed: true},
        {id: 'ignored', text: '   ', completed: false},
        null,
        {id: 'invalid', completed: false},
    ]));
    assert.deepEqual(items, [
        {id: 'one', text: '联系项目组', completed: false},
        {id: 'two', text: '整理实验记录', completed: true},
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
        ...original,
        {id: 'fixed-id', text: '新待办', completed: false},
    ]);
    assert.equal(original.length, 1);
    assert.strictEqual(addMemoItem(original, '   '), original);
    assert.equal(addMemoItem([], 'x'.repeat(600), 'long')[0].text.length, 500);
});

test('toggles only the matching task and preserves serialized compatibility', () => {
    const original = parseMemoItems('[{"id":"one","text":"待办","completed":false}]');
    const completed = toggleMemoItem(original, 'one');
    assert.equal(completed[0].completed, true);
    assert.equal(original[0].completed, false);
    assert.equal(pendingMemoCount(completed), 0);
    assert.deepEqual(toggleMemoItem(completed, 'one'), original);
    assert.equal(serializeMemoItems(completed),
        '[\n  {\n    "id": "one",\n    "text": "待办",\n    "completed": true\n  }\n]\n');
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
