# Agent Pulse：Fedora 45 / GNOME 51 安装与使用说明

Agent Pulse 是原生 GNOME Shell 51 桌面卡片扩展，用于低频查看 **Kimi Code、DeepSeek 和 GLM 的远程套餐额度、使用比例或账户余额**。

本版只使用远程数据：**不扫描本地会话，不读取项目文件，不监听 JSONL，不读取 Kimi OAuth 凭据文件，也不在本地累计 Token 或推算费用**。界面显示的是服务商接口返回的快照，并标注实际获取时间；缓存或过期数据不会冒充实时余额。

## 一、安装

### 环境要求

- Fedora 45。
- GNOME Shell 51；扩展只声明支持 51，不声称兼容其他版本。
- GJS、GLib、GTK4、Libadwaita、Soup 3、libsecret，以及可用的系统 Secret Service。
- 安装器使用 Fedora 的 `dnf`；其他发行版需自行核对包名和 GNOME 版本。

### 推荐：安装依赖并部署

解压 `AgentPulse-Fedora45安装包.zip` 后，在解压目录执行：

```bash
cd AgentPulse
./install.sh --install-deps
```

只有显式添加 `--install-deps`，安装器才会请求 sudo 权限并执行：

```bash
sudo dnf install gjs glib2 gtk4 libadwaita libsecret libsoup3 gnome-shell python3
```

如果依赖已经齐全，可直接运行：

```bash
./install.sh
```

普通模式不会调用 `sudo` 或 `dnf`。安装器会分别检测 Soup 3 和 Secret 的 GObject introspection 模块；若缺失，会指出具体模块、对应 Fedora 包名和原始 GJS 错误，不再只显示合并的模糊提示。

也可以先手动安装依赖，再运行普通安装：

```bash
sudo dnf install gjs glib2 gtk4 libadwaita libsecret libsoup3 gnome-shell python3
./install.sh
```

### 启用扩展

安装完成后，**Wayland 下必须注销当前 GNOME 会话并重新登录**，不要使用 Alt+F2 → r 重启 Shell。随后执行：

```bash
gnome-extensions enable agent-pulse@local
gnome-extensions prefs agent-pulse@local
```

首次启用时，卡片会显示远程账号配置引导。顶栏指示器也可用于打开偏好设置、显示／隐藏卡片和手动刷新。

### 使用独立扩展 ZIP

```bash
gnome-extensions install --force AgentPulse-EGO提交包.zip
# 注销并重新登录后：
gnome-extensions enable agent-pulse@local
gnome-extensions prefs agent-pulse@local
```

## 二、配置远程服务商

打开偏好设置的“服务商”页，按需启用服务商并保存自己的密钥。已保存的密钥不会回显。

### Kimi Code

- 使用 Kimi Code 自己的 Key 或访问令牌。
- 实现中的固定请求地址为 `https://api.kimi.com/coding/v1/usages`，使用 Bearer 认证。
- 不要用 Kimi 开放平台钱包 Key 代替 Kimi Code 凭据。
- 卡片按接口实际返回内容显示 5 小时、7 天或月度套餐窗口及剩余比例。
- 扩展不读取、不刷新本地 Kimi OAuth 凭据，避免意外轮换令牌或影响客户端登录。

### DeepSeek

- 保存 DeepSeek API Key。
- 固定请求地址为 `https://api.deepseek.com/user/balance`，使用 Bearer 认证。
- 每个币种单独显示，CNY 与 USD 不会相加。
- 此接口提供账户余额，不等同于 Coding 套餐的 Token 使用窗口；接口未返回的数据不会被推算出来。

### GLM

- 先选择“中国站”或“国际站”，再保存对应账号的密钥。
- 中国站固定请求 `https://open.bigmodel.cn/api/monitor/usage/quota/limit`；国际站固定请求 `https://api.z.ai/api/monitor/usage/quota/limit`。
- 认证头使用 GLM 官方 Coding 插件采用的原始 Key 形式。
- 支持接口返回的 Token、时间和点数额度；不同窗口分别展示，不合并为虚构的总余额。
- 切换区域时会清除 GLM 旧区域快照，避免两个站点的数据混用。
- 这些监控端点并非承诺长期稳定的公开 OpenAPI。首版面向 Coding Plan 个人版，团队版不保证兼容；响应结构变化时会显示“暂不支持”。

## 三、刷新、缓存与状态口径

- 云端默认每 30 分钟刷新，可在 15–60 分钟之间调整。
- 手动刷新每 60 秒最多触发一次；同一服务商的并发请求会去重。
- 失败后使用指数退避和少量随机抖动；HTTP 429 会处理有效的数字型 `Retry-After`。
- 网络不可用、会话锁定或扩展禁用时不发起新请求。
- 密钥读取、套餐请求和缓存更新相互分离；缓存只保存规范化用量和实际获取时间，不保存密钥或响应正文。
- 服务商未启用或无密钥时显示“未接入”。
- 新请求成功时显示“已更新”；启动后恢复的成功缓存标为“本地缓存”。
- 缓存超过时效、请求失败、断网或锁屏时标为“数据过期”，同时保留最后一次实际云端获取时间。
- 无法识别响应结构时显示“暂不支持”，不会把空值当成零余额。

因此，本扩展提供的是**低频远程快照监控**，不是秒级实时余量。卡片中的时间才是该快照的实际获取时间。

## 四、卡片外观与操作

- 拖动标题区域调整位置。
- 拖动右下角手柄调整大小。
- 支持深色、浅色、跟随系统和背景不透明度。
- 位置与尺寸会持久化；显示器或工作区变化后会约束到可见区域。
- 总览中自动隐藏；可通过顶栏菜单恢复显示。
- 小尺寸下内容可滚动。

视觉采用半透明材质、细高光边缘、柔和阴影和蓝绿色点缀。**GNOME Shell 原生 CSS 没有浏览器式 `backdrop-filter`，本版不依赖其他扩展，也不虚称实现真实背景折射。**

## 五、安全与隐私

- 密钥通过 libsecret 存入系统 Secret Service，偏好设置不回显已保存值。
- 密钥不进入 GSettings、云端缓存、日志、界面或错误文本。
- 只允许代码中固定的四个官方 HTTPS 端点，没有可接收凭据的自定义转发地址。
- 请求为只读 GET，禁止自动重定向，不执行交易或修改远端数据。
- 单个响应在解析前检查 1 MiB 大小上限，请求超时为 20 秒。
- 不读取本地会话、项目代码、提示词或 JSONL 文件。
- 无遥测、广告、第三方分析 SDK、远程脚本或任意 Shell 命令执行。
- 禁用扩展时同步清理定时器、信号、网络会话、卡片和指示器。
- 安装器仅在显式 `--install-deps` 时调用 `sudo dnf`。

## 六、故障排查

### 提示 GJS 缺少 Soup 3 或 libsecret

优先运行：

```bash
./install.sh --install-deps
```

或执行上方完整 `dnf install` 命令。若仍失败，请保留安装器输出的“Soup 检测详情”或“Secret 检测详情”，它能区分具体缺失模块。不要把密钥贴进日志或问题报告。

### 卡片不显示

```bash
gnome-extensions info agent-pulse@local
gnome-extensions enable agent-pulse@local
```

确认已经注销并重新登录，且顶栏菜单中的“显示桌面卡片”已开启。

### 一直显示“未接入”

确认对应服务商已启用、密钥已保存，并且系统 Secret Service 已解锁。保存后密钥不会回显，这是预期行为。

### 显示“认证失败”或“请求受限”

检查密钥类型、账号权限和 GLM 区域。401／403 不会自动改投其他接口；429 会退避，请等待，不要连续手动刷新。

### 显示“数据过期”或“本地缓存”

这些状态表示当前展示的是最后一次成功快照，不是实时余量。检查网络、锁定状态和实际获取时间；恢复后会按更新策略刷新。

### 显示“暂不支持”

服务商可能改变了响应结构，或当前账号类型不受支持。扩展会保留其他服务商的可用缓存，不会因单个服务商异常而清空全部数据。

## 七、卸载

```bash
./uninstall.sh
```

卸载后注销并重新登录。卸载不会擅自删除 Secret Service 中的密钥；如需删除，请先在偏好设置中逐个使用“删除密钥”。

## 八、extensions.gnome.org 提交说明

独立 EGO ZIP 只包含运行时必要文件，不含安装脚本、依赖探针、测试、文档或开发配置。但**能打包不等于已经通过审核**。

正式提交前必须：

1. 将 `metadata.json` 中的 `agent-pulse@local` 换成提交者自己的 namespace，并添加真实源码仓库 `url`；不要使用虚构地址或 `gnome.org` namespace。
2. 人工逐行理解、审查、测试并维护代码，能够向审核者解释实现。
3. 在真实 Fedora 45 / GNOME 51 上完成 `docs/真机验证清单.md`。
4. 核对商标与素材；项目未附带 Kimi、DeepSeek、GLM 官方 Logo，不要未经许可添加。
5. 确认服务商条款允许低频只读访问，并在提交当天重新核实端点、权限和响应结构。

## 九、验证边界与参考资料

项目提供 Node.js 逻辑与静态测试、JavaScript 语法检查、GSettings Schema 严格检查、ZIP 内容检查和模拟部署验证。**当前交付环境没有 Fedora 45／GNOME 51，因此不声称已完成真机运行验证，也未使用真实账号调用三个服务商。**

参考入口：

- GNOME 51 迁移：<https://gjs.guide/extensions/upgrading/gnome-shell-51.html>
- GNOME 扩展审核：<https://gjs.guide/extensions/review-guidelines/review-guidelines.html>
- Fedora 软件包：<https://packages.fedoraproject.org/>
- Kimi Code 帮助：<https://www.kimi.com/help/kimi-code/cli-getting-started>
- DeepSeek API 文档：<https://api-docs.deepseek.com/>
- GLM 官方 Coding Plugins：<https://github.com/zai-org/zai-coding-plugins>

许可：GPL-3.0-or-later。
