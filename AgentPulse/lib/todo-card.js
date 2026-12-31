import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {MemoStore} from './memo-store.js';
import {pendingMemoCount, sortMemoItems} from './memo.js';
import {PROVIDER_IDS} from './usage.js';

const TODO_GAP = 8;
const TODO_ROW_HEIGHT = 28;
const TODO_RIGHT_SHIFT = 8;
const TODO_DIALOG_WIDTH = 360;
const TODO_DIALOG_HEIGHT = 150;
const MIN_TODO_HEIGHT = 112;
const MAX_TODO_HEIGHT = 360;
const POSITION_GRID = 40;
const RESIZE_CORNER = 24;
const SCROLLBAR_HIDE_DELAY = 900;

function verticalBox(styleClass = '', spacing = 0) {
    return new St.Widget({
        style_class: styleClass,
        layout_manager: new Clutter.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            spacing,
        }),
        x_expand: true,
    });
}

function horizontalBox(styleClass = '', spacing = 0) {
    return new St.Widget({
        style_class: styleClass,
        layout_manager: new Clutter.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            spacing,
        }),
        x_expand: true,
    });
}

function label(text, styleClass = '', expand = false) {
    return new St.Label({
        text,
        style_class: styleClass,
        x_expand: expand,
        x_align: expand ? Clutter.ActorAlign.START : Clutter.ActorAlign.CENTER,
        y_align: Clutter.ActorAlign.CENTER,
    });
}

class TodoDialog {
    constructor({onSubmit}) {
        this._onSubmit = onSubmit;
        this._editingId = null;
        this._destroyed = false;
        this.actor = new St.Widget({
            style_class: 'agent-pulse-todo-popover',
            reactive: true,
            visible: false,
            track_hover: true,
            width: TODO_DIALOG_WIDTH,
            height: TODO_DIALOG_HEIGHT,
        });
        this._panel = new St.Widget({
            style_class: 'agent-pulse-card agent-pulse-todo-dialog',
            reactive: true,
            width: TODO_DIALOG_WIDTH,
            height: TODO_DIALOG_HEIGHT,
        });
        const layout = new Clutter.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            spacing: 12,
        });
        this._panel.layout_manager = layout;
        this._panel.add_style_class_name('agent-pulse-dialog-panel');
        this.actor.add_child(this._panel);

        this._title = label('添加待办', 'agent-pulse-dialog-title');
        this._panel.add_child(this._title);
        this._entry = new St.Entry({
            style_class: 'agent-pulse-todo-input agent-pulse-dialog-input',
            hint_text: '输入待办内容',
            can_focus: true,
            reactive: true,
            track_hover: true,
            x_expand: true,
            height: 34,
        });
        this._entry.clutter_text.single_line_mode = true;
        this._entry.clutter_text.max_length = 500;
        this._entry.clutter_text.connect('activate', () => this._submit());
        this._entry.clutter_text.connect('key-press-event', (_text, event) => {
            if (event.get_key_symbol() === Clutter.KEY_Escape) {
                this.close();
                return Clutter.EVENT_STOP;
            }
            return Clutter.EVENT_PROPAGATE;
        });
        this._panel.add_child(this._entry);

        const actions = new St.Widget({
            layout_manager: new Clutter.BoxLayout({
                orientation: Clutter.Orientation.HORIZONTAL,
                spacing: 8,
            }),
            x_expand: true,
        });
        this._cancelButton = new St.Button({
            label: '取消',
            style_class: 'agent-pulse-dialog-button agent-pulse-dialog-cancel',
            reactive: true,
            can_focus: true,
            x_expand: true,
            accessible_name: '取消添加待办',
        });
        this._cancelButton.connect('clicked', () => this.close());
        this._submitButton = new St.Button({
            label: '添加',
            style_class: 'agent-pulse-dialog-button agent-pulse-dialog-submit',
            reactive: true,
            can_focus: true,
            x_expand: true,
            accessible_name: '确认添加待办',
        });
        this._submitButton.connect('clicked', () => this._submit());
        actions.add_child(this._cancelButton);
        actions.add_child(this._submitButton);
        this._panel.add_child(actions);

        this._pressSignal = this.actor.connect('button-press-event', () => Clutter.EVENT_STOP);
        this._panelSignal = this._panel.connect('button-press-event', () => Clutter.EVENT_STOP);
        this._stageSignal = global.stage.connect('captured-event', (_stage, event) => {
            if (!this.actor.visible || event.type() !== Clutter.EventType.BUTTON_PRESS)
                return Clutter.EVENT_PROPAGATE;
            const [x, y] = event.get_coords();
            const [actorX, actorY] = this.actor.get_transformed_position();
            if (x >= actorX && x <= actorX + TODO_DIALOG_WIDTH &&
                y >= actorY && y <= actorY + TODO_DIALOG_HEIGHT)
                return Clutter.EVENT_PROPAGATE;
            this.close();
            return Clutter.EVENT_PROPAGATE;
        });
    }

    get visible() {
        return this.actor.visible;
    }

    open(anchor, item = null) {
        if (this._destroyed)
            return;
        this._editingId = item?.id ?? null;
        this._title.text = item ? '编辑待办' : '添加待办';
        this._entry.text = item?.text ?? '';
        this._entry.hint_text = item ? '修改待办内容' : '输入待办内容';
        this._cancelButton.accessible_name = item ? '取消编辑待办' : '取消添加待办';
        this._submitButton.label = item ? '保存' : '添加';
        this._submitButton.accessible_name = item ? '保存待办修改' : '确认添加待办';
        this._entry.sensitive = true;
        this._submitButton.sensitive = true;
        this.actor.set_size(TODO_DIALOG_WIDTH, TODO_DIALOG_HEIGHT);
        this._panel.set_position(0, 0);
        const centerX = anchor.x + anchor.width / 2;
        const centerY = anchor.y + anchor.height / 2;
        const monitor = Main.layoutManager.monitors.find(item =>
            centerX >= item.x && centerX < item.x + item.width &&
            centerY >= item.y && centerY < item.y + item.height) ?? Main.layoutManager.primaryMonitor;
        const area = Main.layoutManager.getWorkAreaForMonitor(monitor.index);
        const maxX = area.x + area.width - TODO_DIALOG_WIDTH;
        let x = Math.max(area.x, Math.min(maxX,
            anchor.x + anchor.width - TODO_DIALOG_WIDTH));
        let y = anchor.y + anchor.height + 8;
        if (y + TODO_DIALOG_HEIGHT > area.y + area.height)
            y = anchor.y - TODO_DIALOG_HEIGHT - 8;
        y = Math.max(area.y, Math.min(area.y + area.height - TODO_DIALOG_HEIGHT, y));
        this.actor.set_position(Math.round(x), Math.round(y));
        this.actor.visible = true;
        this._entry.clutter_text.grab_key_focus();
    }

    close() {
        if (this._destroyed)
            return;
        this.actor.visible = false;
        const focus = global.stage.get_key_focus();
        if (focus && this._panel.contains(focus))
            global.stage.set_key_focus(null);
    }

    setTheme(dark, opacity) {
        if (this._destroyed)
            return;
        this._panel.remove_style_class_name('agent-pulse-dark');
        this._panel.remove_style_class_name('agent-pulse-light');
        this._panel.add_style_class_name(dark ? 'agent-pulse-dark' : 'agent-pulse-light');
        const background = dark
            ? `rgba(24, 25, 28, ${Math.min(1, opacity + 0.08)})`
            : `rgba(252, 252, 253, ${Math.min(1, opacity + 0.08)})`;
        this._panel.set_style(`background-color: ${background};`);
    }

    destroy() {
        if (this._destroyed)
            return;
        this._destroyed = true;
        if (this._stageSignal)
            global.stage.disconnect(this._stageSignal);
        this._stageSignal = 0;
        this._pressSignal = 0;
        this._panelSignal = 0;
        this.actor.destroy();
        this.actor = null;
        this._panel = null;
        this._title = null;
        this._entry = null;
        this._cancelButton = null;
        this._submitButton = null;
    }

    async _submit() {
        const text = this._entry.text.trim();
        if (!text || !this._submitButton.sensitive)
            return;
        const editingId = this._editingId;
        this._submitButton.sensitive = false;
        this._entry.sensitive = false;
        try {
            if (await this._onSubmit(text, editingId))
                this.close();
        } finally {
            if (!this._destroyed) {
                this._submitButton.sensitive = true;
                this._entry.sensitive = true;
            }
        }
    }
}

export class TodoCard {
    constructor(settings, path = null) {
        this._settings = settings;
        this._explicitMemoPath = path;
        this._store = null;
        this._overviewVisible = false;
        this._onTop = settings.get_boolean('on-top');
        this._usageGeometry = null;
        this._press = null;
        this._destroyed = false;
        this._settingsSignals = [];
        this._itemButtons = new Map();
        this._items = [];
        this._editMode = false;
        this._scrollbarHideId = 0;
        this._interfaceSettings = new Gio.Settings({schema: 'org.gnome.desktop.interface'});
        this._interfaceSignal = this._interfaceSettings.connect('changed::color-scheme',
            () => this._applyTheme());

        this.actor = new St.Widget({
            style_class: 'agent-pulse-card agent-pulse-todo-card',
            reactive: true,
            clip_to_allocation: true,
            layout_manager: new Clutter.BinLayout(),
            x_align: Clutter.ActorAlign.START,
            y_align: Clutter.ActorAlign.START,
        });
        this._buildBody();
        this._buildResizeHandle();
        this._dialog = new TodoDialog({
            onSubmit: (text, id) => id === null ? this._add(text) : this._edit(id, text),
        });
        Main.layoutManager.uiGroup.add_child(this._dialog.actor);
        Main.layoutManager.uiGroup.set_child_below_sibling(
            this._dialog.actor, global.compositor.get_input_panel_group());
        this._bubbleSignals = [
            this.actor.connect('button-press-event', () => Clutter.EVENT_STOP),
            this.actor.connect('button-release-event', () => Clutter.EVENT_STOP),
            this.actor.connect('scroll-event', () => Clutter.EVENT_STOP),
        ];
        this._stageSignal = global.stage.connect('captured-event',
            (_stage, event) => this._handleCapturedEvent(event));
        this._connectSettings();
        this._startMemoStore();
        this._applyLayer();
        this._applyTheme();
        this._applyGeometry();
        this._updateVisibility();
    }

    destroy() {
        if (this._destroyed)
            return;
        this._destroyed = true;
        this._press = null;
        this._clearScrollbarHide();
        if (this._stageSignal)
            global.stage.disconnect(this._stageSignal);
        this._stageSignal = 0;
        for (const id of this._bubbleSignals)
            this.actor.disconnect(id);
        this._bubbleSignals = [];
        for (const id of this._settingsSignals)
            this._settings.disconnect(id);
        this._settingsSignals = [];
        this._interfaceSettings.disconnect(this._interfaceSignal);
        this._store?.destroy();
        this._store = null;
        this._itemButtons.clear();
        this._dialog.destroy();
        this._dialog = null;
        this.actor.destroy();
        this.actor = null;
        this._scrollbar = null;
    }

    setOverviewVisible(visible) {
        this._overviewVisible = visible;
        if (visible)
            this._dialog?.close();
        this._updateVisibility();
    }

    syncWithUsageCard(geometry) {
        this._usageGeometry = geometry;
        this._applyGeometry();
    }

    _buildBody() {
        const content = horizontalBox('agent-pulse-todo-content', 12);
        content.y_expand = true;
        content.y_align = Clutter.ActorAlign.FILL;
        this.actor.add_child(content);

        const countBox = verticalBox('agent-pulse-todo-count', 7);
        countBox.x_expand = false;
        countBox.y_expand = true;
        countBox.y_align = Clutter.ActorAlign.FILL;
        countBox.width = 72;
        const countLine = horizontalBox('agent-pulse-todo-count-line', 2);
        countLine.x_align = Clutter.ActorAlign.CENTER;
        countLine.y_expand = true;
        countLine.y_align = Clutter.ActorAlign.CENTER;
        this._count = label('0', 'agent-pulse-todo-count-number');
        this._count.x_align = Clutter.ActorAlign.END;
        const countUnit = label('项', 'agent-pulse-todo-count-unit');
        countUnit.y_align = Clutter.ActorAlign.END;
        countUnit.translation_y = -4;
        countLine.add_child(this._count);
        countLine.add_child(countUnit);
        countBox.add_child(countLine);
        countBox.add_child(label('待办', 'agent-pulse-todo-kind'));
        content.add_child(countBox);
        content.add_child(new St.Widget({width: TODO_RIGHT_SHIFT}));

        const main = horizontalBox('agent-pulse-todo-main', 8);
        main.y_expand = true;
        main.y_align = Clutter.ActorAlign.FILL;
        content.add_child(main);
        this._list = new St.BoxLayout({
            style_class: 'agent-pulse-todo-list',
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
            y_expand: true,
            y_align: Clutter.ActorAlign.START,
        });
        this._scroll = new St.ScrollView({
            style_class: 'agent-pulse-todo-scroll',
            hscrollbar_policy: St.PolicyType.NEVER,
            vscrollbar_policy: St.PolicyType.AUTOMATIC,
            overlay_scrollbars: true,
            x_expand: true,
            y_expand: true,
            y_align: Clutter.ActorAlign.FILL,
        });
        this._scroll.connect('scroll-event', () => {
            this._revealScrollbar();
            return Clutter.EVENT_PROPAGATE;
        });
        this._scroll.vadjustment.connect('notify::value', () => this._revealScrollbar());
        this._scroll.set_child(this._list);
        this._scrollbar = this._scroll.get_children().find(child =>
            child instanceof St.ScrollBar &&
            child.get_orientation() === Clutter.Orientation.VERTICAL);
        if (this._scrollbar)
            this._scrollbar.opacity = 0;
        main.add_child(this._scroll);
        const actionRail = verticalBox('agent-pulse-todo-rail', 6);
        actionRail.x_expand = false;
        actionRail.y_expand = true;
        actionRail.width = 34;
        this._openButton = new St.Button({
            label: '+',
            style_class: 'agent-pulse-todo-add',
            reactive: true,
            can_focus: true,
            width: 26,
            height: 26,
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.START,
            accessible_name: '打开添加待办弹窗',
        });
        this._openButton.connect('clicked', () => this._openDialog());
        actionRail.add_child(this._openButton);
        this._editModeButton = new St.Button({
            label: '✎',
            style_class: 'agent-pulse-todo-add agent-pulse-todo-edit-mode',
            reactive: true,
            can_focus: true,
            width: 26,
            height: 26,
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.START,
            accessible_name: '切换编辑模式',
        });
        this._editModeButton.connect('clicked', () => this._toggleEditMode());
        actionRail.add_child(this._editModeButton);
        this._syncButton = new St.Button({
            label: '↻',
            style_class: 'agent-pulse-todo-add agent-pulse-todo-sync',
            reactive: true,
            can_focus: true,
            width: 26,
            height: 26,
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.START,
            accessible_name: '手动同步科研助手备忘录',
        });
        this._syncButton.connect('clicked', () => this._sync());
        actionRail.add_child(this._syncButton);
        main.add_child(actionRail);
    }

    _revealScrollbar() {
        if (this._destroyed || !this._scrollbar)
            return;
        this._clearScrollbarHide();
        this._scrollbar.opacity = 255;
        this._scrollbarHideId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT, SCROLLBAR_HIDE_DELAY, () => {
                this._scrollbarHideId = 0;
                if (!this._destroyed && this._scrollbar)
                    this._scrollbar.opacity = 0;
                return GLib.SOURCE_REMOVE;
            });
    }

    _clearScrollbarHide() {
        if (!this._scrollbarHideId)
            return;
        GLib.source_remove(this._scrollbarHideId);
        this._scrollbarHideId = 0;
    }

    _buildResizeHandle() {
        this.actor.add_child(new St.Widget({
            style_class: 'agent-pulse-resize-handle agent-pulse-todo-resize-handle',
            track_hover: true,
            width: RESIZE_CORNER,
            height: RESIZE_CORNER,
            x_align: Clutter.ActorAlign.END,
            y_align: Clutter.ActorAlign.END,
            accessible_name: '拖动右下角调整待办卡片高度',
        }));
    }

    _render(items) {
        if (this._destroyed)
            return;
        items = sortMemoItems(items);
        this._count.text = String(pendingMemoCount(items));
        this._items = items;
        this._itemButtons.clear();
        this._list.destroy_all_children();
        if (items.length === 0)
            return;
        for (const item of items) {
            const row = horizontalBox('agent-pulse-todo-row', 8);
            row.x_expand = true;
            row.height = TODO_ROW_HEIGHT;
            row.clip_to_allocation = true;
            const action = this._editMode ? 'delete' : 'toggle';
            const check = new St.Button({
                label: this._editMode ? '×' : item.completed ? '✓' : '',
                style_class: this._editMode
                    ? 'agent-pulse-todo-check agent-pulse-todo-delete'
                    : item.completed
                        ? 'agent-pulse-todo-check agent-pulse-todo-checked'
                        : 'agent-pulse-todo-check',
                reactive: true,
                can_focus: true,
                width: 18,
                height: 18,
                y_align: Clutter.ActorAlign.CENTER,
                accessible_name: this._editMode
                    ? `删除待办：${item.text}`
                    : item.completed ? `恢复待办：${item.text}` : `完成待办：${item.text}`,
            });
            check.connect('clicked', () => action === 'delete'
                ? this._delete(item.id) : this._toggle(item.id));
            this._itemButtons.set(check, {type: action, id: item.id});
            row.add_child(check);
            const text = label(item.text, item.completed
                ? 'agent-pulse-todo-text agent-pulse-todo-completed'
                : 'agent-pulse-todo-text', true);
            text.height = TODO_ROW_HEIGHT;
            text.clip_to_allocation = true;
            text.y_align = Clutter.ActorAlign.CENTER;
            text.clutter_text.y_align = Clutter.ActorAlign.CENTER;
            text.clutter_text.single_line_mode = true;
            text.clutter_text.line_wrap = false;
            text.clutter_text.ellipsize = Pango.EllipsizeMode.END;
            if (this._editMode) {
                const edit = new St.Button({
                    style_class: 'agent-pulse-todo-edit',
                    reactive: true,
                    can_focus: true,
                    x_expand: true,
                    height: TODO_ROW_HEIGHT,
                    y_align: Clutter.ActorAlign.CENTER,
                    accessible_name: `编辑待办：${item.text}`,
                });
                edit.set_child(text);
                edit.connect('clicked', () => this._openDialog(item, edit));
                this._itemButtons.set(edit, {type: 'edit', id: item.id, anchor: edit});
                row.add_child(edit);
            } else {
                row.add_child(text);
            }
            this._list.add_child(row);
        }
    }

    async _add(text) {
        try {
            await this._store.add(text);
            return true;
        } catch {
            return false;
        }
    }

    _openDialog(item = null, anchor = this._openButton) {
        if (this._destroyed)
            return;
        const [x, y] = anchor.get_transformed_position();
        const [width, height] = anchor.get_transformed_size();
        this._dialog.open({x, y, width, height}, item);
    }

    async _edit(id, text) {
        try {
            await this._store.edit(id, text);
            return true;
        } catch {
            return false;
        }
    }

    async _toggle(id) {
        try {
            await this._store.toggle(id);
        } catch {
        }
    }

    async _delete(id) {
        try {
            await this._store.delete(id);
        } catch {
        }
    }

    _toggleEditMode() {
        this._dialog.close();
        this._editMode = !this._editMode;
        if (this._editMode)
            this._editModeButton.add_style_class_name('agent-pulse-edit-mode-active');
        else
            this._editModeButton.remove_style_class_name('agent-pulse-edit-mode-active');
        this._render(this._items);
    }

    async _sync() {
        if (!this._syncButton.sensitive)
            return;
        this._syncButton.sensitive = false;
        try {
            await this._store.refresh();
        } catch {
        } finally {
            if (!this._destroyed)
                this._syncButton.sensitive = true;
        }
    }

    _memoFilePath() {
        return this._explicitMemoPath || this._settings.get_string('memo-file') ||
            GLib.build_filenamev([
                GLib.get_user_data_dir(), 'invoice-register', 'weekly-memos.json',
            ]);
    }

    _startMemoStore() {
        this._store?.destroy();
        this._store = new MemoStore(this._memoFilePath(), {
            onUpdate: items => this._render(items),
            onError: () => Main.notify('Agent Pulse', '备忘录同步失败'),
        });
        this._store.start();
    }

    _connectSettings() {
        this._settingsSignals.push(this._settings.connect('changed::memo-file', () => {
            if (!this._explicitMemoPath)
                this._startMemoStore();
        }));
        for (const key of ['card-visible', 'on-top', 'theme', 'opacity', 'todo-height']) {
            this._settingsSignals.push(this._settings.connect(`changed::${key}`, () => {
                if (key === 'card-visible')
                    this._updateVisibility();
                else if (key === 'on-top') {
                    this._onTop = this._settings.get_boolean('on-top');
                    this._applyLayer();
                    this._applyTheme();
                } else if (key === 'theme' || key === 'opacity')
                    this._applyTheme();
                else if (!this._press)
                    this._applyGeometry();
            }));
        }
    }

    _applyLayer() {
        if (!this.actor)
            return;
        const parent = this.actor.get_parent();
        if (parent)
            parent.remove_child(this.actor);
        if (this._onTop) {
            Main.layoutManager.uiGroup.add_child(this.actor);
            this.actor.add_style_class_name('agent-pulse-on-top');
        } else {
            Main.layoutManager._backgroundGroup.add_child(this.actor);
            this.actor.remove_style_class_name('agent-pulse-on-top');
        }
    }

    _applyTheme() {
        if (!this.actor)
            return;
        const theme = this._settings.get_string('theme');
        const systemDark = this._interfaceSettings.get_string('color-scheme') === 'prefer-dark';
        const dark = theme === 'dark' || (theme === 'system' && systemDark);
        this.actor.remove_style_class_name('agent-pulse-dark');
        this.actor.remove_style_class_name('agent-pulse-light');
        this.actor.add_style_class_name(dark ? 'agent-pulse-dark' : 'agent-pulse-light');
        const opacity = this._settings.get_double('opacity');
        const boost = this._onTop ? 0.88 : 0.78;
        const background = dark
            ? `rgba(20, 21, 23, ${opacity * boost})`
            : `rgba(244, 244, 245, ${opacity * boost})`;
        this.actor.set_style(`background-color: ${background};`);
        this._dialog?.setTheme(dark, opacity);
    }

    _applyGeometry() {
        if (!this.actor || this._press)
            return;
        const geometry = this._usageGeometry ?? this._fallbackGeometry();
        const width = geometry.width;
        const height = Math.max(MIN_TODO_HEIGHT, Math.min(MAX_TODO_HEIGHT,
            this._settings.get_int('todo-height')));
        this.actor.set_size(width, height);
        const area = this._workArea(geometry.x, geometry.y + geometry.height + TODO_GAP, width, height);
        const x = Math.max(area.x, Math.min(area.x + area.width - width, geometry.x));
        const desiredY = geometry.y + geometry.height + TODO_GAP;
        const y = Math.max(area.y, Math.min(area.y + area.height - height, desiredY));
        this.actor.set_position(Math.round(x), Math.round(y));
    }

    _fallbackGeometry() {
        const count = Math.max(1, PROVIDER_IDS.filter(provider =>
            this._settings.get_boolean(`${provider}-enabled`)).length);
        const width = count * this._settings.get_int('card-width') + Math.max(0, count - 1) * 8 + 10;
        const area = Main.layoutManager.getWorkAreaForMonitor(Main.layoutManager.primaryMonitor.index);
        return {
            x: this._settings.get_int('position-x') >= 0
                ? this._settings.get_int('position-x') : area.x + area.width - width - 16,
            y: this._settings.get_int('position-y') >= 0
                ? this._settings.get_int('position-y') : area.y + 16,
            width,
            height: this._settings.get_int('card-height'),
        };
    }

    _workArea(x, y, width = this.actor.width, height = this.actor.height) {
        const centerX = x + width / 2;
        const centerY = y + height / 2;
        const monitor = Main.layoutManager.monitors.find(item =>
            centerX >= item.x && centerX < item.x + item.width &&
            centerY >= item.y && centerY < item.y + item.height) ?? Main.layoutManager.primaryMonitor;
        return Main.layoutManager.getWorkAreaForMonitor(monitor.index);
    }

    _updateVisibility() {
        if (this.actor)
            this.actor.visible = this._settings.get_boolean('card-visible') && !this._overviewVisible;
    }

    _handleCapturedEvent(event) {
        if (this._destroyed || !this.actor)
            return Clutter.EVENT_PROPAGATE;
        if (this._dialog?.visible)
            return Clutter.EVENT_PROPAGATE;
        if (!this.actor.visible || Main.sessionMode.isLocked || Main.modalCount > 0) {
            this._press = null;
            return Clutter.EVENT_PROPAGATE;
        }
        const type = event.type();
        if (type === Clutter.EventType.BUTTON_PRESS) {
            if (this._press || event.get_button() !== Clutter.BUTTON_PRIMARY ||
                !this._pointInCard(event.get_coords()))
                return Clutter.EVENT_PROPAGATE;
            const [x, y] = event.get_coords();
            const resize = x >= this.actor.x + this.actor.width - RESIZE_CORNER &&
                y >= this.actor.y + this.actor.height - RESIZE_CORNER;
            const alt = Boolean(event.get_state() & Clutter.ModifierType.MOD1_MASK);
            const action = this._actionAt([x, y]);
            if (!resize && !alt && action) {
                this._beginPress(x, y, 'action');
                this._press.action = action;
                return Clutter.EVENT_STOP;
            }
            if (!resize && !alt && this._isInteractive(event.get_source()))
                return Clutter.EVENT_PROPAGATE;
            this._beginPress(x, y, resize ? 'resize' : alt ? 'move' : 'press');
            return Clutter.EVENT_STOP;
        }
        if (!this._press)
            return Clutter.EVENT_PROPAGATE;
        if (type === Clutter.EventType.BUTTON_RELEASE) {
            this._finishPress();
            return Clutter.EVENT_STOP;
        }
        if (type === Clutter.EventType.MOTION) {
            this._updatePress(event);
            return Clutter.EVENT_STOP;
        }
        if (type === Clutter.EventType.BUTTON_PRESS || type === Clutter.EventType.SCROLL)
            return Clutter.EVENT_STOP;
        return Clutter.EVENT_PROPAGATE;
    }

    _beginPress(x, y, mode) {
        this._press = {
            startX: x,
            startY: y,
            baseHeight: this.actor.height,
            baseUsageX: this._usageGeometry?.x ?? this.actor.x,
            baseUsageY: this._usageGeometry?.y ?? this.actor.y,
            mode,
            moved: false,
        };
    }

    _updatePress(event) {
        const press = this._press;
        const [x, y] = event.get_coords();
        const deltaX = x - press.startX;
        const deltaY = y - press.startY;
        if (!press.moved) {
            const threshold = St.Settings.get().drag_threshold;
            if (Math.abs(deltaX) <= threshold && Math.abs(deltaY) <= threshold)
                return;
            press.moved = true;
        }
        if (press.mode === 'action')
            return;
        if (press.mode === 'resize') {
            const height = Math.round(Math.max(MIN_TODO_HEIGHT,
                Math.min(MAX_TODO_HEIGHT, press.baseHeight + deltaY)));
            this.actor.height = height;
        } else if (press.mode === 'move') {
            const geometry = this._usageGeometry;
            if (!geometry)
                return;
            const area = this._workArea(press.baseUsageX, press.baseUsageY,
                geometry.width, geometry.height + TODO_GAP + this.actor.height);
            const lastX = area.x + Math.floor(Math.max(0, area.width - geometry.width) /
                POSITION_GRID) * POSITION_GRID;
            const lastY = area.y + Math.floor(Math.max(0,
                area.height - geometry.height - TODO_GAP - this.actor.height) / POSITION_GRID) * POSITION_GRID;
            const nextX = area.x + Math.round((press.baseUsageX + deltaX - area.x) /
                POSITION_GRID) * POSITION_GRID;
            const nextY = area.y + Math.round((press.baseUsageY + deltaY - area.y) /
                POSITION_GRID) * POSITION_GRID;
            this._settings.set_int('position-x', Math.round(Math.max(area.x, Math.min(lastX, nextX))));
            this._settings.set_int('position-y', Math.round(Math.max(area.y, Math.min(lastY, nextY))));
        }
    }

    _finishPress() {
        const press = this._press;
        this._press = null;
        if (press.mode === 'action') {
            if (!press.moved) {
                const action = press.action;
                if (action.type === 'add')
                    this._openDialog();
                else if (action.type === 'toggle')
                    this._toggle(action.id);
                else if (action.type === 'delete')
                    this._delete(action.id);
                else if (action.type === 'edit') {
                    const item = this._items.find(item => item.id === action.id);
                    if (item)
                        this._openDialog(item, action.anchor);
                } else if (action.type === 'edit-mode')
                    this._toggleEditMode();
                else if (action.type === 'sync')
                    this._sync();
            }
            return;
        }
        if (press.mode === 'press')
            return;
        if (press.mode === 'resize')
            this._settings.set_int('todo-height', Math.round(this.actor.height));
        this._applyGeometry();
    }

    _actionAt([x, y]) {
        const candidates = [
            [this._openButton, {type: 'add'}],
            [this._editModeButton, {type: 'edit-mode'}],
            [this._syncButton, {type: 'sync'}],
        ];
        for (const [button, action] of this._itemButtons)
            candidates.push([button, action]);
        for (const [actor, action] of candidates) {
            if (!actor.visible)
                continue;
            const [actorX, actorY] = actor.get_transformed_position();
            const [width, height] = actor.get_transformed_size();
            if (x >= actorX && x <= actorX + width && y >= actorY && y <= actorY + height)
                return action;
        }
        return null;
    }

    _pointInCard([x, y]) {
        return x >= this.actor.x && x <= this.actor.x + this.actor.width &&
            y >= this.actor.y && y <= this.actor.y + this.actor.height;
    }

    _isInteractive(source) {
        for (let actor = source; actor && actor !== this.actor; actor = actor.get_parent()) {
            if (actor === this._scroll || actor instanceof St.Button)
                return true;
        }
        return false;
    }
}
