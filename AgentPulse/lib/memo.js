const MAX_MEMO_LENGTH = 500;

export function createMemoId() {
    const random = Math.floor(Math.random() * 0xffffffff).toString(16).padStart(8, '0');
    return `${Date.now().toString(16)}${random}`;
}

export function parseMemoItems(source) {
    if (!source.trim())
        return [];
    const data = JSON.parse(source);
    if (!Array.isArray(data))
        throw new Error('Memo data must be an array');
    const ids = new Set();
    const items = [];
    for (const entry of data) {
        if (!entry || typeof entry !== 'object' || typeof entry.text !== 'string')
            continue;
        const text = entry.text.trim();
        if (!text)
            continue;
        let id = typeof entry.id === 'string' && entry.id ? entry.id : `legacy-${items.length}`;
        while (ids.has(id))
            id = `${id}-copy`;
        ids.add(id);
        items.push({id, text, completed: Boolean(entry.completed)});
    }
    return items;
}

export function serializeMemoItems(items) {
    return `${JSON.stringify(items.map(({id, text, completed}) => ({
        id, text, completed,
    })), null, 2)}\n`;
}

export function addMemoItem(items, text, id = createMemoId()) {
    const normalized = text.trim().slice(0, MAX_MEMO_LENGTH);
    if (!normalized)
        return items;
    return [...items, {id, text: normalized, completed: false}];
}

export function toggleMemoItem(items, id) {
    return items.map(item => item.id === id ? {...item, completed: !item.completed} : item);
}

export function deleteMemoItem(items, id) {
    return items.filter(item => item.id !== id);
}

export function pendingMemoCount(items) {
    return items.reduce((count, item) => count + (item.completed ? 0 : 1), 0);
}
