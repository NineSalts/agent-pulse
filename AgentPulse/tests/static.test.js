import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync, readdirSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = path => readFileSync(join(root, path), 'utf8');
const shellFiles = ['extension.js', 'lib/card.js', 'lib/cloud.js', 'lib/memo-store.js', 'lib/todo-card.js'];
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
        assert.doesNotMatch(read(file), /new\s+URL\s*\(/, file);
        assert.doesNotMatch(read(file), /St\.ScrollPolicy/, file);
    }
    assert.doesNotMatch(read('lib/card.js'), /St\.ScrollView|St\.Button/);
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

test('Kimi keeps monthly and five-hour dials without a weekly gauge or monthly bar', () => {
    const card = read('lib/card.js');
    assert.match(card, /\[monthlyWindow, \.\.\.\(fiveHourWindow \? \[fiveHourWindow\] : \[\]\)\]/);
    assert.match(card, /monthly && index === 0 \? monthly : null/);
    assert.match(card, /angle: segmentEndAngle, ratio: segmentRatio, color: segmentColor/);
    assert.match(card, /context\.showText\(text\)/);
    assert.match(card, /const canvasWidth = size \+ \(monthly \? 32 : 0\)/);
    assert.match(card, /const canvasHeight = size \+ 16/);
    assert.match(card, /context\.setLineCap\(monthly \? Cairo\.LINE_CAP_BUTT : Cairo\.LINE_CAP_ROUND\)/);
    assert.match(card, /const tip = radius - 7/);
    assert.match(card, /context\.fillPreserve\(\)/);
    assert.match(card, /context\.setSourceRGBA\(0\.035, 0\.045, 0\.065, 0\.82\)/);
    assert.match(card, /centerX \+ dirX \* \(radius - 3\)/);
    assert.match(card, /centerX \+ dirX \* \(radius \+ 4\)/);
    assert.match(card, /context\.setLineWidth\(5\)/);
    assert.match(card, /context\.strokePreserve\(\)/);
    assert.match(card, /const labelDistance = radius \+ 4 \+ clearance/);
    assert.doesNotMatch(card, /agent-pulse-kimi-monthly-composition/);
    assert.match(card, /monthlyTimeLeftRatio\(window\)/);
    assert.match(card, /const timeElapsed = timeLeft === null \? null : 1 - timeLeft/);
    assert.match(card, /const pointerRatio = timeElapsed \?\? ratio/);
    assert.match(card, /label\(monthly \? '月度已用' : '5H已用',/);
    assert.match(card, /const reset = formatReset\(window\.resetAt\)/);
    assert.match(card, /label\('时间余', 'agent-pulse-dial-caption-small'\)/);
    assert.doesNotMatch(card, /_addKimiMonthlyGauge|agent-pulse-kimi-monthly-track/);
    assert.doesNotMatch(card, /formatDialReset/);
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

test('local integration is limited to the shared Research Office Assistant memo', () => {
    assert.equal(existsSync(join(root, 'lib/local-data.js')), false);
    for (const file of runtimeFiles) {
        const source = read(file);
        assert.doesNotMatch(source, /wire\.jsonl|events\.jsonl/, file);
        assert.doesNotMatch(source, /local-state|local-kimi|local-jsonl|pricing-json/, file);
    }
    assert.doesNotMatch(read('lib/cloud.js'), /monitor_file|monitor_directory/);
    assert.match(read('lib/todo-card.js'), /invoice-register.*weekly-memos\.json/s);
    assert.match(read('lib/todo-card.js'), /changed::memo-file/);
    assert.match(read('lib/todo-card.js'), /_startMemoStore\(\)/);
    const schema = read('schemas/org.gnome.shell.extensions.agent-pulse.gschema.xml');
    assert.match(schema, /name="memo-file" type="s"/);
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

test('EGO package excludes compiled schemas and validates XML without writing artifacts', () => {
    const build = read('packaging/build.py');
    assert.match(build, /--dry-run/);
    assert.match(build, /def build\(source: Path, uuid: str \| None = None\)/);
    assert.doesNotMatch(build, /runtime_files.*gschemas\.compiled/);
    assert.equal(existsSync(join(root, 'schemas/gschemas.compiled')), false);
    const packageSource = read('packaging/package.py');
    assert.match(packageSource, /uuid="agent-pulse@ninesalts"/);
});

test('extension settings signals have an explicit disable-time disconnect path', () => {
    const extension = read('extension.js');
    assert.match(extension, /disable\(\)\s*\{\s*this\._disconnectSettings\(\)/);
    assert.match(extension, /_disconnectSettings\(\)\s*\{[\s\S]*?this\._settings\?\.disconnect\(id\)/);
    assert.match(extension, /this\._settingsSignals\s*=\s*\[\]/);
});

test('todo card has fixed single-line rows, shared sizing and memo interactions', () => {
    const todo = read('lib/todo-card.js');
    assert.match(todo, /TODO_ROW_HEIGHT\s*=\s*28/);
    assert.match(todo, /row\.height\s*=\s*TODO_ROW_HEIGHT/);
    assert.match(todo, /row\.clip_to_allocation\s*=\s*true/);
    assert.match(todo, /text\.clip_to_allocation\s*=\s*true/);
    assert.match(todo, /text\.clutter_text\.y_align\s*=\s*Clutter\.ActorAlign\.CENTER/);
    assert.match(todo, /_actionAt\(\[x, y\]\)/);
    assert.match(todo, /action\.type === 'add'/);
    assert.doesNotMatch(todo, /press\.mode === 'press'[\s\S]{0,120}set_boolean\('on-top'/);
    assert.match(todo, /Pango\.EllipsizeMode\.END/);
    assert.match(todo, /line_wrap\s*=\s*false/);
    assert.match(todo, /class TodoDialog/);
    assert.match(todo, /agent-pulse-todo-popover/);
    assert.match(todo, /get_input_panel_group\(\)/);
    assert.match(todo, /set_child_below_sibling/);
    assert.match(todo, /anchor\.get_transformed_position\(\)/);
    assert.match(todo, /Clutter\.KEY_Escape/);
    assert.match(todo, /this\._store\.add\(text\)/);
    assert.match(todo, /this\._store\.edit\(id, text\)/);
    assert.match(todo, /this\._store\.toggle\(id\)/);
    assert.match(todo, /items = sortMemoItems\(items\)/);
    assert.match(todo, /this\._store\.delete\(id\)/);
    assert.match(todo, /this\._store\.refresh\(\)/);
    assert.match(todo, /_toggleEditMode\(\)/);
    assert.match(todo, /type: 'edit-mode'/);
    assert.match(todo, /type: 'edit', id: item\.id, anchor: edit/);
    assert.match(todo, /type: 'sync'/);
    assert.doesNotMatch(todo, /agent-pulse-todo-input-row/);
    assert.match(todo, /label\('项', 'agent-pulse-todo-count-unit'\)/);
    assert.match(todo, /label\('待办', 'agent-pulse-todo-kind'\)/);
    assert.match(todo, /TODO_RIGHT_SHIFT\s*=\s*8/);
    assert.doesNotMatch(todo, /agent-pulse-todo-actions/);
    assert.match(todo, /actionRail\.add_child\(this\._openButton\)/);
    assert.match(todo, /main\.add_child\(actionRail\)/);
    assert.match(todo, /actionRail\.width\s*=\s*34/);
    assert.match(todo, /this\._list = new St\.BoxLayout\(\{[\s\S]*?orientation: Clutter\.Orientation\.VERTICAL/);
    assert.match(todo, /this\._list = new St\.BoxLayout\(\{[\s\S]*?y_expand: true/);
    assert.match(todo, /this\._list = new St\.BoxLayout\(\{[\s\S]*?y_align: Clutter\.ActorAlign\.START/);
    assert.doesNotMatch(todo, /agent-pulse-todo-empty/);
    assert.match(read('stylesheet.css'), /\.agent-pulse-todo-scroll\s*\{\s*background-color:/);
    assert.match(todo, /vscrollbar_policy:\s*St\.PolicyType\.AUTOMATIC/);
    assert.match(todo, /overlay_scrollbars:\s*true/);
    assert.match(todo, /_scroll\.vadjustment\.connect\('notify::value', \(\) => this\._revealScrollbar\(\)\)/);
    assert.match(todo, /GLib\.source_remove\(this\._scrollbarHideId\)/);
    assert.match(todo, /this\._scrollbar = this\._scroll\.get_children\(\)\.find\(/);
    assert.match(todo, /child instanceof St\.ScrollBar/);
    assert.match(todo, /child\.get_orientation\(\) === Clutter\.Orientation\.VERTICAL/);
    assert.doesNotMatch(todo, /get_vscroll_bar/);
    assert.match(todo, /this\._scrollbar\.opacity = 0/);
    assert.match(todo, /this\._scrollbar\.opacity = 255/);
    assert.doesNotMatch(read('stylesheet.css'), /agent-pulse-todo-scroll:hover StScrollBar/);
    assert.match(read('stylesheet.css'), /\.agent-pulse-todo-scroll StScrollBar > \.vhandle\s*\{[\s\S]*?border: 2px solid transparent;/);
    assert.match(todo, /syncWithUsageCard\(geometry\)/);
    assert.match(read('schemas/org.gnome.shell.extensions.agent-pulse.gschema.xml'),
        /name="todo-height"[\s\S]*?<default>150<\/default>/);
    assert.match(read('stylesheet.css'), /font-family: 'Maple Mono NF CN'/);
    assert.match(read('stylesheet.css'), /\.agent-pulse-todo-text\s*\{[\s\S]*?font-size: 14px/);
    const logo = read('assets/deepseek.svg');
    assert.match(logo, /shape-rendering="crispEdges"/);
    assert.match(logo, /<rect x="0" y="16"/);
});
