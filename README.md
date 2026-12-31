<div align="center">

# Agent Pulse

**把 Kimi Code、DeepSeek、GLM 的额度与余额，安静地放在 GNOME 桌面上。**

原生 GNOME Shell 51 用量与待办卡片 · 科研助手备忘录联动 · 密钥进系统钥匙串 · 无遥测

[![GNOME Shell 51](https://img.shields.io/badge/GNOME%20Shell-51-4A86CF?logo=gnome&logoColor=white)](https://www.gnome.org/)
[![Fedora 45](https://img.shields.io/badge/Fedora-45-51A2DA?logo=fedora&logoColor=white)](https://fedoraproject.org/)
[![License](https://img.shields.io/badge/license-GPL--3.0--or--later-blue)](LICENSE)
[![Status](https://img.shields.io/badge/status-early%20preview-orange)](#%E5%B0%9D%E9%B2%9C%E9%A1%BB%E7%9F%A5)
[![GitHub stars](https://img.shields.io/github/stars/NineSalts/agent-pulse?style=flat&label=stars)](https://github.com/NineSalts/agent-pulse)

<img src="AgentPulse/docs/preview-animation.gif" alt="Agent Pulse 桌面卡片动图预览" width="100%">

</div>

> [!WARNING]
> **这是早期尝鲜版。** 目前只声明支持 **Fedora 45 + GNOME Shell 51**，尚未上架 extensions.gnome.org；三家服务商的真实账号联调与更多真机场景仍在验证中。请把它当作桌面提醒，而不是唯一账务依据。

## 为什么值得一试

- **三家用量，一张卡片。** Kimi Code 的套餐窗口、DeepSeek 的分币种余额、GLM 的 Coding Plan 额度，横向排在同一张桌面卡片里，不用反复切网页或终端。
- **不是普通小组件。** Kimi 左侧仪表显示月度总量及 Coding／Agent 构成，右侧仪表显示 5H 已用额度和时间进度；GLM 用主仪表加窗口进度条；DeepSeek 用官方轮廓像素鲸和复古绿光数码字展示余额。
- **待办就在仪表下方。** 与科研助手共享备忘录，左侧显示未完成数量，右侧可添加、勾选和滚动查看；固定单行省略，宽度跟随用量卡，高度独立可调。
- **真的能留在桌面上。** 按住 Alt 拖动、40 像素网格吸附、右下角缩放、单击切换“置顶 / 桌面层”，位置和尺寸都会持久化。
- **按你的节奏刷新。** 默认 60 秒一次，可在 30–3600 秒之间调整；没有刷新按钮，也不会在断网、锁屏或扩展禁用时偷偷请求。
- **密钥默认不露面。** 密钥存进系统 Secret Service，输入框默认遮罩；只有你点击“查看”时才读取显示，关闭窗口立即清空。
- **没有“看起来实时”的假象。** 每张卡片都标注实际获取时间，缓存、过期和无法解析的数据会明确写出来，不会把空值伪装成零余额。

![Agent Pulse 桌面卡片预览](AgentPulse/docs/preview.png)

*预览使用示例数据；实际数字来自你配置的服务商接口。*

## 适合谁

| 适合你，如果…… | 暂时不适合，如果…… |
| --- | --- |
| 同时使用 Kimi Code、DeepSeek 或 GLM | 需要秒级实时的计费数据 |
| 长期开着 GNOME 桌面，想一眼看到余量 | 使用 GLM 团队版，或依赖未公开的团队接口 |
| 愿意手动安装、反馈问题、接受早期版本的小毛病 | 使用非 GNOME 51 的桌面环境 |
| 在意隐私，不希望扩展扫描本地会话或项目文件 | 不能接受手动安装，只从扩展商店安装 |

## 快速开始

### 环境要求

- Fedora 45
- GNOME Shell 51（Wayland 下更新扩展后必须注销并重新登录）
- GJS、GLib、GTK4、Libadwaita、Soup 3、libsecret，以及可用的系统 Secret Service
- 至少一个服务商账号和对应密钥

### 安装

```bash
git clone https://github.com/NineSalts/agent-pulse.git
cd agent-pulse/AgentPulse

# 首次安装：自动通过 sudo dnf 补齐依赖，然后部署扩展
./install.sh --install-deps
```

如果依赖已经齐全，或者你不想让脚本调用 `sudo`：

```bash
sudo dnf install gjs glib2 gtk4 libadwaita libsecret libsoup3 gnome-shell python3
./install.sh
```

安装完成后，**注销当前 GNOME 会话并重新登录**。Wayland 下不要使用 `Alt+F2` → `r` 重启 Shell。

```bash
gnome-extensions enable agent-pulse@local
gnome-extensions prefs agent-pulse@local
```

卡片默认出现在主显示器右上角。扩展不会在顶栏添加图标；用量卡没有按钮，下方待办卡提供弹窗添加、勾选和必要的列表滚动。

如果卡片没有出现，先确认已经注销重登，再用 `gnome-extensions info agent-pulse@local` 检查状态；更多排查步骤见[安装与使用说明](AgentPulse/安装与使用说明.md)。

<details>
<summary>不想用安装脚本？用运行时 ZIP</summary>

仓库根目录的 `AgentPulse-EGO提交包.zip` 是 EGO 提交形态，只包含运行时必要文件，UUID 为 `agent-pulse@ninesalts`。在仓库根目录执行：

```bash
gnome-extensions install --force AgentPulse-EGO提交包.zip
# 注销并重新登录后：
gnome-extensions enable agent-pulse@ninesalts
gnome-extensions prefs agent-pulse@ninesalts
```

该包可用于 extensions.gnome.org 提交与手动安装，但“能打包”不代表已经通过人工审核。

</details>

## 配置服务商

打开偏好设置的“服务商”页，按需启用服务商并保存自己的密钥。密钥默认遮罩；点击“查看”才会从系统 Secret Service 读取并显示，点击“隐藏”或关闭窗口会立即清空输入框。

| 服务商 | 卡片上看到什么 | 需要的凭据 |
| --- | --- | --- |
| **Kimi Code** | 月度与 5 小时套餐窗口、剩余比例与重置时间；左仪表显示月度总量及 Coding／Agent 构成，右仪表显示 5H 已用额度与时间进度 | Kimi Code 自己的 Key 或访问令牌。**不要**使用 Kimi 开放平台钱包 Key |
| **DeepSeek** | 各币种的充值余额、赠送余额，以及按当日余额下降估算的“今日使用” | DeepSeek API Key |
| **GLM** | Coding Plan 个人版的 Token / 时间 / 点数额度窗口 | 对应中国站或国际站的 Key；切换区域会自动清除旧区域快照 |

所有请求都指向代码中写死的固定 HTTPS 端点，没有可填写自定义转发地址的入口：

- `api.kimi.com/coding/v1/usages`
- `api.deepseek.com/user/balance`
- `open.bigmodel.cn/api/monitor/usage/quota/limit`
- `api.z.ai/api/monitor/usage/quota/limit`

> GLM 的监控端点并非承诺长期稳定的公开 OpenAPI。首版面向 Coding Plan 个人版，团队版不保证兼容；响应结构变化时会显示“暂不支持”。

## 桌面上的彩蛋

Kimi 卡片上有一只密集网格绘制的像素团子，会大幅左右扫视、斜上方看并周期性眨眼；DeepSeek 使用由官方轮廓转换的像素鲸鱼，保留下蹲、腾空、落地动画。动画只在卡片可见时运行，进入总览或隐藏卡片就停下。

<img src="AgentPulse/docs/logos-animation.gif" alt="Kimi 像素团子与 DeepSeek 鲸鱼动图" width="85%">

## 状态怎么读

| 状态 | 含义 |
| --- | --- |
| **已更新** | 刚刚成功从云端取得的新快照 |
| **本地缓存** | 启动后恢复的最近一次成功快照 |
| **数据过期** | 缓存超时、断网、锁屏或请求失败；仍保留最后一次实际获取时间 |
| **未接入** | 服务商未启用，或还没有保存密钥 |
| **暂不支持** | 响应结构变化，或当前账号类型不受支持；不会把空值当成零余额 |

卡片提供的是**按设定间隔的远程快照监控**，不是秒级实时余量。卡片上的时间才是该快照的实际获取时间。

## 交互小抄

| 操作 | 效果 |
| --- | --- |
| 按住 `Alt` 拖动卡片 | 移动卡片，位置吸附到 40 像素桌面网格 |
| 单击用量卡空白处 | 在“置顶”（浮于所有窗口之上，边框高亮）与“桌面层”之间切换，状态持久化；待办区不切换置顶 |
| 拖动卡片右下角 | 调整用量卡大小或待办卡高度 |
| 点击待办卡右侧按钮栏 `+` | 打开弹窗新增科研助手备忘录待办 |
| 点击 `✎` 切换编辑模式 | 点击待办正文编辑并保存；点击左侧 `×` 删除对应条目 |
| 点击 `↻` | 立即重新读取科研助手共享备忘录 |
| 待办左侧方框 | 完成或恢复对应事项，自动写回共享 JSON |
| 偏好设置 | 1 像素微调位置、调整栏宽与高度、主题、背景不透明度、刷新间隔 |
| 打开总览 | 卡片自动隐藏；可在偏好设置中恢复显示 |
| 多显示器 / 工作区变化 | 卡片自动约束到可见区域 |

支持深色、浅色、跟随系统和背景不透明度。视觉是中性半透明液态玻璃材质；GNOME Shell 原生 CSS 没有浏览器式 `backdrop-filter`，所以这里没有声称实现真实背景折射。

## 隐私与安全

- 密钥通过 libsecret 存入系统 Secret Service，不进入 GSettings、缓存、日志、界面或错误文本。
- 只允许代码中固定的四个 HTTPS 端点，没有可接收凭据的自定义转发地址。
- 请求为只读 `GET`，禁止自动重定向，不执行交易或修改远端数据。
- 单个响应在解析前检查 1 MiB 大小上限，请求超时为 20 秒。
- **不扫描本地会话、项目文件、提示词或 JSONL，也不读取 Kimi OAuth 凭据文件。** 本地仅读写科研助手共享的 `weekly-memos.json`，并监听其所在目录以同步修改。
- 无遥测、广告、第三方分析 SDK、远程脚本或任意 Shell 命令执行。
- 失败后使用指数退避和少量随机抖动；HTTP 429 会处理有效的数字型 `Retry-After`。
- 网络不可用、会话锁定或扩展禁用时不发起新请求；禁用扩展会同步清理定时器、信号、网络会话、卡片和指示器。

## 尝鲜须知

- **早期预览。** 只在 GNOME Shell 51 上声明支持，已在 51.1 环境验证 GJS 绘制模块和本机非敏感缓存恢复；三家服务商的真实账号联调仍在进行。
- **仅 Fedora 45。** 安装器使用 `dnf`；其他发行版需要自行核对包名和 GNOME 版本。
- **Wayland 必须注销重登。** 更新安装后不要用 `Alt+F2` → `r`。
- **GLM 有边界。** 监控端点可能变化，个人版优先，团队版不保证兼容。
- **不是实时计费。** 默认 60 秒一次快照，缓存过期会明确标注。
- **DeepSeek 今日使用是估算。** 以当日首次成功获取的余额为锚点，按余额下降量估算；中途充值会使估算偏低。
- **没有真实背景折射。** 液态玻璃是半透明材质与高光边缘的组合，不是浏览器式模糊背景。

## 开发与测试

```bash
cd AgentPulse

npm test        # Node 逻辑与静态测试
npm run check   # 所有 JavaScript 语法检查

python3 packaging/build.py --source .   # 只构建运行时 ZIP
python3 packaging/package.py             # 生成 EGO 包与 Fedora 安装包
```

项目结构：

```text
AgentPulse/
├── extension.js        # 扩展入口：卡片、云端客户端、生命周期
├── prefs.js            # GNOME 偏好设置
├── lib/
│   ├── card.js         # 用量卡片、仪表与品牌徽标
│   ├── todo-card.js    # 待办卡片与交互
│   ├── memo-store.js   # 共享备忘录异步读写与监听
│   ├── memo.js         # 备忘录数据解析与更新
│   ├── cloud.js        # 固定端点请求、退避、缓存
│   ├── secrets.js      # libsecret 密钥存取
│   └── usage.js        # 响应解析与快照规范化
├── schemas/            # GSettings Schema
├── packaging/          # 构建、打包与依赖探针
├── tests/              # Node 测试
└── docs/               # 预览图、动图、真机验证清单
```

## 参与尝鲜

最需要的反馈不是“好用”，而是具体场景：

- 在 Fedora 45 / GNOME Shell 51 上完成[真机验证清单](AgentPulse/docs/真机验证清单.md)中的项目。
- 深色 / 浅色、多显示器、Wayland、Desktop Cube 等组合下的遮挡、拖动与缩放问题。
- 三家服务商真实账号的响应结构变化（请先脱敏）。
- 文档、翻译、安装脚本和打包改进。

提交 Issue 或 PR 前请注意：

1. **不要在 Issue、截图或日志中粘贴密钥、完整响应正文或账号信息。**
2. 改动后先运行 `npm test` 和 `npm run check`。
3. 涉及界面或交互的改动，请说明验证过的 GNOME 版本和显示协议。
4. 这是个人维护的早期项目，Review 可能不快，但每条可复现的反馈都会被认真看。

## English

Agent Pulse is a native GNOME Shell 51 dashboard for remote **Kimi Code, DeepSeek and GLM** quotas and balances, with two-way Research Office Assistant memo sync. It uses fixed official read-only HTTPS endpoints, stores keys in the system Secret Service, and ships no telemetry. Its only local file integration is the shared `weekly-memos.json`. Early preview for Fedora 45 / GNOME Shell 51.

## 许可

[GPL-3.0-or-later](LICENSE)。

<div align="center">

如果这张卡片帮你少开了几次网页，点个 Star 就是最好的鼓励。

</div>
