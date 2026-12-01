import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync, readdirSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = path => readFileSync(join(root, path), 'utf8');
const shellFiles = ['extension.js', 'lib/card.js', 'lib/cloud.js'];
const runtimeFiles = [
    'extension.js', 'prefs.js', ...readdirSync(join(root, 'lib')).map(name => `lib/${name}`),
];

test('metadata targets GNOME Shell 51 with a safe schema namespace', () => {
    const metadata = JSON.parse(read('metadata.json'));
    assert.deepEqual(metadata['shell-version'], ['51']);
    assert.match(metadata.uuid, /^[A-Za-z0-9._-]+@[A-Za-z0-9._-]+$/);
    assert.doesNotMatch(metadata.uuid, /@gnome\.org$/);
    assert.equal(metadata['settings-schema'], 'org.gnome.shell.extensions.agent-pulse');
    const schema = read('schemas/org.gnome.shell.extensions.agent-pulse.gschema.xml');
    assert.match(schema, /id="org\.gnome\.shell\.extensions\.agent-pulse"/);
    assert.match(schema, /path="\/org\/gnome\/shell\/extensions\/agent-pulse\/"/);
});

test('GNOME 51 lifecycle and widget constraints are respected statically', () => {
    const extension = read('extension.js');
    assert.doesNotMatch(extension, /async\s+disable\s*\(/);
    for (const file of shellFiles) {
        assert.doesNotMatch(read(file), /\bvertical\s*:/, file);
        assert.doesNotMatch(read(file), /\b(?:ByteArray|Mainloop)\b/, file);
    }
    assert.doesNotMatch(read('lib/card.js'), /St\.ScrollView|St\.Button|St\.Icon/);
    const card = read('lib/card.js');
    assert.match(card, /Clutter\.Orientation\.VERTICAL/);
    assert.match(card, /layout_manager\.homogeneous = true/);
    assert.match(card, /layoutManager\._backgroundGroup\.add_child/);
    assert.match(card, /layoutManager\.uiGroup\.add_child/);
    assert.match(card, /stage\.connect\('captured-event'/);
    assert.match(card, /Clutter\.EVENT_STOP/);
    assert.doesNotMatch(extension, /uiGroup\.add_child|_backgroundGroup\.add_child|addToStatusArea|PanelMenu/);
    const cloud = read('lib/cloud.js');
    assert.match(cloud, /get_int\('refresh-seconds'\)/);
    assert.doesNotMatch(cloud, /timeout_add_seconds\(GLib\.PRIORITY_LOW, 60,/);
});

test('card dragging requires Alt and snaps to the desktop grid', () => {
    const card = read('lib/card.js');
    assert.match(card, /Clutter\.ModifierType\.MOD1_MASK/);
    assert.match(card, /POSITION_GRID\s*=\s*40/);
    assert.match(card, /_snapPosition\(/);
});

test('Shell and preferences processes do not import conflicting UI libraries', () => {
    for (const file of shellFiles)
        assert.doesNotMatch(read(file), /from 'gi:\/\/(?:Gtk|Adw|Gdk)/, file);
    const prefs = read('prefs.js');
    assert.doesNotMatch(prefs, /from 'gi:\/\/(?:Clutter|Meta|St|Shell)/);
    assert.doesNotMatch(prefs, /resource:\/\/\/org\/gnome\/shell\/ui\//);
});

test('remote-only build contains no local monitors, local state or pricing', () => {
    assert.equal(existsSync(join(root, 'lib/local-data.js')), false);
    for (const file of runtimeFiles) {
        const source = read(file);
        assert.doesNotMatch(source, /wire\.jsonl|events\.jsonl|monitor_file|monitor_directory/, file);
        assert.doesNotMatch(source, /local-state|local-kimi|local-jsonl|pricing-json/, file);
    }
    const schema = read('schemas/org.gnome.shell.extensions.agent-pulse.gschema.xml');
    assert.doesNotMatch(schema, /local-state|local-kimi|local-jsonl|pricing-json/);
});

test('no dynamic code execution, telemetry, or synchronous file reads', () => {
    for (const file of runtimeFiles) {
        const source = read(file);
        assert.doesNotMatch(source, /\beval\s*\(|new\s+Function\s*\(/, file);
        assert.doesNotMatch(source, /GLib\.file_get_contents|\.load_contents\s*\(/, file);
        assert.doesNotMatch(source, /telemetry|analytics|sentry|mixpanel/i, file);
    }
});

test('cloud requests use fixed HTTPS endpoints and never persist credentials', () => {
    const cloud = read('lib/cloud.js');
    for (const endpoint of [
        'https://api.kimi.com/coding/v1/usages',
        'https://api.deepseek.com/user/balance',
        'https://open.bigmodel.cn/api/monitor/usage/quota/limit',
        'https://api.z.ai/api/monitor/usage/quota/limit',
    ])
        assert.ok(cloud.includes(endpoint));
    assert.doesNotMatch(cloud, /http:\/\/(?!localhost)/);
    assert.doesNotMatch(cloud, /baseUrl|base_url/);
    assert.doesNotMatch(cloud, /set_string\([^\n]*key/i);
    assert.match(cloud, /send_and_read_async/);
    assert.match(cloud, /MAX_RESPONSE_BYTES/);
    assert.match(cloud, /Soup\.MessageFlags\.NO_REDIRECT/);
});
