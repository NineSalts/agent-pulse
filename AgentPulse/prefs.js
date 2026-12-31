import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk?version=4.0';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {clearProviderKey, lookupProviderKey, storeProviderKey} from './lib/secrets.js';
import {PROVIDER_IDS, PROVIDER_NAMES} from './lib/usage.js';

const PROVIDER_HELP = Object.freeze({
    kimi: '读取 Kimi Code 远程套餐窗口。请使用 Kimi Code 自己的 Key 或访问令牌，不要填写 Kimi 开放平台钱包 Key。扩展不会读取或刷新 OAuth 凭据文件。',
    deepseek: '读取 DeepSeek 官方 API 账户余额。不同币种分行显示，绝不合并成虚假总额。',
    glm: '读取 GLM Coding Plan 个人版套餐监控端点。团队版或未来响应结构可能不受支持，此时会明确显示“暂不支持”。',
});

function bindSwitch(group, settings, key, title, subtitle = '') {
    const row = new Adw.SwitchRow({title, subtitle});
    settings.bind(key, row, 'active', Gio.SettingsBindFlags.DEFAULT);
    group.add(row);
    return row;
}

function textRow(group, title, subtitle) {
    const row = new Adw.ActionRow({title, subtitle});
    row.subtitle_lines = 0;
    group.add(row);
    return row;
}

function comboRow(group, settings, key, title, choices, values) {
    const row = new Adw.ComboRow({title, model: Gtk.StringList.new(choices)});
    row.selected = Math.max(0, values.indexOf(settings.get_string(key)));
    row.connect('notify::selected', () => {
        if (row.selected >= 0 && row.selected < values.length)
            settings.set_string(key, values[row.selected]);
    });
    group.add(row);
    return row;
}

function spinRow(group, settings, key, title, lower, upper, step, digits = 0) {
    const row = new Adw.ActionRow({title});
    const adjustment = new Gtk.Adjustment({
        value: digits > 0 ? settings.get_double(key) : settings.get_int(key), lower, upper,
        step_increment: step, page_increment: step * 5,
    });
    const spin = new Gtk.SpinButton({adjustment, digits, valign: Gtk.Align.CENTER});
    settings.bind(key, spin, 'value', Gio.SettingsBindFlags.DEFAULT);
    row.add_suffix(spin);
    group.add(row);
    return row;
}

export default class AgentPulsePreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        const cancellable = new Gio.Cancellable();
        window.connect('close-request', () => {
            cancellable.cancel();
            return false;
        });
        window.default_width = 720;
        window.default_height = 800;
        window.title = 'Agent Pulse 偏好设置';

        this._buildGeneralPage(window, settings);
        this._buildProvidersPage(window, settings, cancellable);
        this._buildGuidePage(window, settings);
    }

    _buildGeneralPage(window, settings) {
        const page = new Adw.PreferencesPage({
            title: '外观与更新',
            icon_name: 'preferences-desktop-appearance-symbolic',
        });
        const appearance = new Adw.PreferencesGroup({
            title: '桌面卡片',
            description: '用量卡与待办卡同宽并纵向排列。按住 Alt 拖动，位置吸附到 40 像素桌面网格；点击用量卡空白处在置顶与桌面层之间切换，待办区不切换置顶；拖动各自右下角调整尺寸。',
        });
        bindSwitch(appearance, settings, 'card-visible', '显示桌面卡片');
        bindSwitch(appearance, settings, 'on-top', '卡片置顶显示',
            '置顶时浮于所有窗口之上，再次点击用量卡空白处返回桌面层');
        comboRow(appearance, settings, 'theme', '配色模式', ['跟随系统', '深色', '浅色'],
            ['system', 'dark', 'light']);
        spinRow(appearance, settings, 'opacity', '背景不透明度', 0.55, 1, 0.01, 2);
        spinRow(appearance, settings, 'card-width', '每个服务商栏宽度', 210, 480, 10);
        spinRow(appearance, settings, 'card-height', '用量卡高度', 210, 520, 10);
        spinRow(appearance, settings, 'todo-height', '待办卡高度', 112, 360, 2);
        spinRow(appearance, settings, 'position-x', '水平位置（-1 为右上自动定位）', -1, 10000, 1);
        spinRow(appearance, settings, 'position-y', '垂直位置（-1 为右上自动定位）', -1, 10000, 1);
        page.add(appearance);

        const kimiDial = new Adw.PreferencesGroup({
            title: 'Kimi 仪表',
            description: '调整双仪表的直径、间距和字号，修改后立即生效，无需重新登录。',
        });
        spinRow(kimiDial, settings, 'kimi-dial-size', '仪表直径', 48, 120, 2);
        spinRow(kimiDial, settings, 'kimi-dial-gap', '两个仪表间距', 0, 30, 1);
        spinRow(kimiDial, settings, 'kimi-dial-font', '字号（%）', 70, 160, 5);
        page.add(kimiDial);

        const deepseekValues = new Adw.PreferencesGroup({
            title: 'DeepSeek 数字',
            description: '调整右侧余额数字的字号和数字框宽度，修改后立即生效。',
        });
        spinRow(deepseekValues, settings, 'deepseek-value-font', '数字字号', 10, 30, 1);
        spinRow(deepseekValues, settings, 'deepseek-value-width', '数字框宽度', 50, 140, 2);
        page.add(deepseekValues);

        const updates = new Adw.PreferencesGroup({
            title: '远程更新策略',
            description: '只读取远程套餐与余额，不扫描本地文件。卡片不包含刷新按钮，仅按此间隔自动更新。',
        });
        spinRow(updates, settings, 'refresh-seconds', '云端刷新间隔（秒）', 30, 3600, 30);
        page.add(updates);

        const integration = new Adw.PreferencesGroup({
            title: '科研助手待办联动',
            description: '与科研办公助手选择同一个 weekly-memos.json 文件。路径修改后立即切换监听，无需重启扩展。',
        });
        const memoRow = new Adw.ActionRow({
            title: '共享备忘录文件',
            subtitle: '留空使用系统默认路径；也可在下方选择科研助手 roa_data 中的 JSON 文件。',
        });
        const memoEntry = new Gtk.Entry({
            text: settings.get_string('memo-file'),
            hexpand: true,
            valign: Gtk.Align.CENTER,
            width_chars: 32,
        });
        const memoChoose = new Gtk.Button({label: '选择', valign: Gtk.Align.CENTER});
        const memoSave = new Gtk.Button({label: '应用', valign: Gtk.Align.CENTER});
        memoSave.add_css_class('suggested-action');
        const applyMemoPath = () => {
            settings.set_string('memo-file', memoEntry.text.trim());
            memoRow.subtitle = '共享路径已应用，桌面待办会立即同步。';
        };
        memoEntry.connect('activate', applyMemoPath);
        memoSave.connect('clicked', applyMemoPath);
        memoChoose.connect('clicked', async () => {
            const dialog = new Gtk.FileDialog({title: '选择共享备忘录 JSON 文件'});
            dialog.initial_name = 'weekly-memos.json';
            try {
                const file = await dialog.save(window, cancellable);
                const path = file?.get_path();
                if (path) {
                    memoEntry.text = path;
                    applyMemoPath();
                }
            } catch {
                if (!cancellable.is_cancelled())
                    memoRow.subtitle = '未更改共享文件路径。';
            }
        });
        memoRow.add_suffix(memoEntry);
        memoRow.add_suffix(memoChoose);
        memoRow.add_suffix(memoSave);
        integration.add(memoRow);
        page.add(integration);
        window.add(page);
    }

    _buildProvidersPage(window, settings, cancellable) {
        const page = new Adw.PreferencesPage({
            title: '服务商',
            icon_name: 'network-server-symbolic',
        });
        const security = new Adw.PreferencesGroup({
            title: '凭据安全',
            description: '密钥通过 libsecret 写入系统 Secret Service，不进入 GSettings、缓存或日志。默认遮罩，只有点击“查看”才读取并显示，关闭窗口立即清空输入框。',
        });
        textRow(security, '固定请求地址',
            'api.kimi.com · api.deepseek.com · open.bigmodel.cn / api.z.ai');
        page.add(security);

        for (const provider of PROVIDER_IDS) {
            const group = new Adw.PreferencesGroup({title: PROVIDER_NAMES[provider]});
            bindSwitch(group, settings, `${provider}-enabled`, `显示 ${PROVIDER_NAMES[provider]}`);
            const help = new Adw.ActionRow({title: '接入说明', subtitle: PROVIDER_HELP[provider]});
            help.subtitle_lines = 0;
            group.add(help);
            if (provider === 'glm') {
                comboRow(group, settings, 'glm-region', '账号区域', ['中国站', '国际站'],
                    ['cn', 'international']);
            }

            const keyRow = new Adw.ActionRow({title: 'API Key / 访问令牌'});
            const keyEntry = new Gtk.Entry({
                visibility: false,
                input_purpose: Gtk.InputPurpose.PASSWORD,
                width_chars: 20,
                valign: Gtk.Align.CENTER,
            });
            const view = new Gtk.Button({label: '查看', valign: Gtk.Align.CENTER});
            const save = new Gtk.Button({label: '保存', valign: Gtk.Align.CENTER});
            save.add_css_class('suggested-action');
            const clear = new Gtk.Button({
                icon_name: 'user-trash-symbolic',
                tooltip_text: '从 Secret Service 删除此服务商密钥',
                valign: Gtk.Align.CENTER,
            });
            keyRow.add_suffix(keyEntry);
            keyRow.add_suffix(view);
            keyRow.add_suffix(clear);
            keyRow.add_suffix(save);
            group.add(keyRow);
            const status = new Adw.ActionRow({
                title: '凭据由系统 Secret Service 保管',
                subtitle: '输入时默认遮罩。点击“查看”读取已保存密钥并显示，点击“隐藏”或关闭窗口会清空输入框。',
            });
            status.subtitle_lines = 0;
            group.add(status);

            let viewing = false;
            const conceal = () => {
                viewing = false;
                keyEntry.text = '';
                keyEntry.visibility = false;
                view.label = '查看';
            };
            const setBusy = busy => {
                keyEntry.sensitive = !busy;
                view.sensitive = !busy;
                save.sensitive = !busy;
                clear.sensitive = !busy;
            };
            window.connect('close-request', () => {
                conceal();
                return false;
            });
            const markChanged = () => {
                const current = settings.get_int('config-revision');
                settings.set_int('config-revision', current >= 2147483647 ? 0 : current + 1);
            };
            view.connect('clicked', async () => {
                if (viewing) {
                    conceal();
                    status.title = '密钥已隐藏，输入框已清空';
                    return;
                }
                setBusy(true);
                try {
                    const key = await lookupProviderKey(provider, cancellable);
                    if (!key) {
                        status.title = '此服务商尚未保存密钥';
                        return;
                    }
                    keyEntry.text = key;
                    keyEntry.visibility = true;
                    viewing = true;
                    view.label = '隐藏';
                    status.title = '密钥已显示；离开前请点击“隐藏”';
                } catch {
                    if (!cancellable.is_cancelled())
                        status.title = '读取失败，请确认系统密钥服务已解锁';
                } finally {
                    if (!cancellable.is_cancelled())
                        setBusy(false);
                }
            });
            const saveKey = async () => {
                const key = keyEntry.text.trim();
                if (!key) {
                    status.title = '请先输入密钥';
                    return;
                }
                setBusy(true);
                try {
                    await storeProviderKey(provider, key, cancellable);
                    conceal();
                    status.title = '密钥已保存到 Secret Service';
                    markChanged();
                } catch {
                    if (!cancellable.is_cancelled())
                        status.title = '保存失败，请确认密钥服务已解锁';
                } finally {
                    if (!cancellable.is_cancelled())
                        setBusy(false);
                }
            };
            save.connect('clicked', saveKey);
            keyEntry.connect('activate', saveKey);
            clear.connect('clicked', async () => {
                conceal();
                setBusy(true);
                try {
                    await clearProviderKey(provider, cancellable);
                    status.title = '已删除此服务商的已保存密钥';
                    markChanged();
                } catch {
                    if (!cancellable.is_cancelled())
                        status.title = '删除失败，请确认密钥服务已解锁';
                } finally {
                    if (!cancellable.is_cancelled())
                        setBusy(false);
                }
            });
            page.add(group);
        }

        const maintenance = new Adw.PreferencesGroup({title: '缓存'});
        const clearCacheRow = new Adw.ActionRow({
            title: '清除云端用量缓存',
            subtitle: '不删除密钥。下次刷新会重新获取。',
        });
        const clearCache = new Gtk.Button({label: '清除', valign: Gtk.Align.CENTER});
        clearCache.connect('clicked', () => {
            settings.set_string('cloud-cache', '{}');
            const current = settings.get_int('config-revision');
            settings.set_int('config-revision', current >= 2147483647 ? 0 : current + 1);
        });
        clearCacheRow.add_suffix(clearCache);
        maintenance.add(clearCacheRow);
        page.add(maintenance);
        window.add(page);
    }

    _buildGuidePage(window, settings) {
        const page = new Adw.PreferencesPage({
            title: '引导与状态',
            icon_name: 'help-browser-symbolic',
        });
        const start = new Adw.PreferencesGroup({title: '首次使用'});
        textRow(start, '1. 启用服务商',
            '在“服务商”页选择 Kimi Code、DeepSeek 或 GLM。所有数据均来自各自远程接口。');
        textRow(start, '2. 保存密钥',
            '保存你自己的 Key 或访问令牌。密钥只用于只读 GET 请求，云端默认每 60 秒刷新，可在“外观与更新”页调整。');
        textRow(start, '3. 查看卡片',
            '卡片显示额度、余额、重置时间和实际获取时间。远程快照不是秒级实时数据。');
        page.add(start);

        const states = new Adw.PreferencesGroup({title: '状态含义'});
        textRow(states, '未接入', '尚未保存密钥，或服务商尚未完成首次查询。');
        textRow(states, '暂不可用／暂不支持', '网络、认证、限流或响应结构存在问题；不会显示伪造的额度。');
        textRow(states, '数据过期', '界面展示的是最后一次成功的云端缓存，并保留其实际获取时间。');
        page.add(states);

        const interaction = new Adw.PreferencesGroup({title: '桌面交互'});
        textRow(interaction, '移动与缩放',
            '按住 Alt 拖动卡片移动，位置吸附到 40 像素桌面网格；拖动右下角区域缩放。待办卡与用量卡同宽，高度可单独调整。像素级微调请到“外观与更新”页设置。');
        textRow(interaction, '待办联动',
            '待办卡与科研助手共用可在“外观与更新”页配置的 weekly-memos.json。右侧按钮栏：+ 在按钮旁展开添加面板，面板位于输入法候选框下方；✎ 切换编辑模式，编辑模式下点击正文修改并保存、点击左侧 × 删除；↻ 立即同步科研助手。正常模式下点击方框完成或恢复，未完成事项在前，已完成事项按完成时间倒序排列；每行固定高度，超长文字省略显示。');
        textRow(interaction, '点击切换置顶',
            '单击用量卡空白处在“置顶”（浮于所有窗口之上，边框高亮）与“桌面层”（位于壁纸之上、窗口之下）之间切换，状态会持久化；待办区不切换置顶。');
        textRow(interaction, '仪表读法',
            'Kimi 面板顶部左侧是像素小团子形象；双仪表外圈使用圆头弧线，下方分别以“月度已用”和“5H已用”标识；左侧琥珀指针指向月度已用时间扇形终点，蓝色和白色外环分别表示 Coding 和 Agent 用量，并在用量终点以同色圆头刻线和环外百分比标注；橙色内环表示月度已用时间。右侧蓝色外环表示 5H 用量，青绿色内环和指针表示已用时间。两侧下方分别显示蓝色“月度已用xx%”和“5H已用xx%”，紧接着是指针色的“时间余xx%”，最后显示统一格式的重置时间。DeepSeek 以官方轮廓转换的像素鲸鱼徽标、加大中文标签（同色指示点 + 等宽数字框）和复古绿光数码字展示充值余额、赠送余额与当日估算消费，金额统一两位小数。');
        page.add(interaction);
        window.add(page);
    }
}
