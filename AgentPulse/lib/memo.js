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
        const item = {id, text, completed: Boolean(entry.completed)};
        if (item.completed && Number.isFinite(entry.completedAt))
            item.completedAt = entry.completedAt;
        items.push(item);
    }
    return items;
}

export function serializeMemoItems(items) {
    return `${JSON.stringify(items.map(({id, text, completed, completedAt}) => ({
        id, text, completed,
        ...(completed && Number.isFinite(completedAt) ? {completedAt} : {}),
    })), null, 2)}\n`;
}

export function addMemoItem(items, text, id = createMemoId()) {
    const normalized = text.trim().slice(0, MAX_MEMO_LENGTH);
    if (!normalized)
        return items;
    return [{id, text: normalized, completed: false}, ...items];
}

export function editMemoItem(items, id, text) {
    const normalized = text.trim().slice(0, MAX_MEMO_LENGTH);
    if (!normalized)
        return items;
    return items.map(item => item.id === id ? {...item, text: normalized} : item);
}

export function toggleMemoItem(items, id, now = Date.now()) {
    return items.map(item => {
        if (item.id !== id)
            return item;
        const updated = {...item, completed: !item.completed};
        if (updated.completed)
            updated.completedAt = now;
        else
            delete updated.completedAt;
        return updated;
    });
}

export function sortMemoItems(items) {
    return [...items].sort((left, right) => {
        const statusOrder = Number(left.completed) - Number(right.completed);
        if (statusOrder || !left.completed)
            return statusOrder;
        return (right.completedAt ?? 0) - (left.completedAt ?? 0);
    });
}

export function deleteMemoItem(items, id) {
    return items.filter(item => item.id !== id);
}

export function pendingMemoCount(items) {
    return items.reduce((count, item) => count + (item.completed ? 0 : 1), 0);
}
