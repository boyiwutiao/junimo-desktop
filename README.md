# 祝尼魔桌宠 · Junimo Desktop

一个运行在 Windows 桌面上的像素伙伴。打字时冒出省略号，Codex 生成时在水滴和省略号之间切换，完成时弹出爱心，失败时抖一抖。也可以关闭联动，当作独立桌宠使用。

**Windows x64** · Electron · 9 种气泡 · 11 个状态 · 12 种配色和五彩轮换

<img src="preview/colors.png" alt="祝尼魔的十二种配色" width="660">

## 快速开始

**免安装版**　打开 [GitHub Releases](https://github.com/boyiwutiao/junimo-desktop/releases)，下载 Windows x64 压缩包。完整解压后双击 `祝尼魔桌宠.exe`。保留同目录的 DLL、语言包和 `resources` 文件夹。程序未签名。

**从源码运行**　使用 Windows x64 和 Node.js 24。在 PowerShell 执行以下命令，首次运行需要联网获取依赖和 Electron。

```powershell
git clone https://github.com/boyiwutiao/junimo-desktop.git
cd junimo-desktop
npm ci
npm start
```

`npm start` 会按需使用 .NET Framework 编译输入检测组件。正常使用无需提供原图、API 密钥或安装 Codex。默认开启本地 [Codex 联动](#codex-自动联动)，可以从右键菜单关闭。

## 打开与操作

**移动桌宠**　按住身体或气泡拖动，松开后自动保存位置。如果鼠标直接点到了桌宠背后的窗口，请右键系统托盘里的祝尼魔，取消勾选「点击穿透」。

首次启动时，蓝色祝尼魔会在主屏右下角睡觉。窗口无边框、透明、置顶，尺寸为 **93 × 173 个逻辑像素**，约为 140 × 259 的三分之二。屏幕缩放会影响物理像素数。重复启动会显示已有的桌宠。

| 操作 | 效果 |
| --- | --- |
| 移入角色或气泡 | 笑脸。移出后回到休眠。静止约 22 秒也会休眠 |
| 单击 / 双击 | 问号 / 音符。双击间隔为 285 毫秒，音符是无声提示 |
| 按住左键移动 | 拖动桌宠，松开后记住位置。移动不足 4 像素时视为点击 |
| 右键 → 切换颜色 | 12 种固定色和「五彩碎片」轮换。退出后记住选择 |
| 右键 → 桌宠大小 | 迷你、小巧、中号、大号、原始像素。小巧为默认，中号是先前的 140 × 259 |
| 右键 → Codex 联动 | 可查看任务和输入连接状态、单独关闭输入检测、关闭整个联动或重新连接 |
| 右键 → 互动演示 | 输入文字，再选择成功爱心、成功微笑或请求失败，单击「开始演示」。演示约 3 秒，可随时停止 |
| 右键 → 更换状态 | 手动预览所有状态。选择思考或加载后会持续循环，选休眠即可结束 |
| 右键 → 暂停动画 | 停止浮动、眨眼、气泡动效和自动换色，状态事件与计时仍有效 |
| 右键 → 点击穿透 | 整个桌宠都不拦截鼠标。默认只穿透透明区域 |
| 左键单击系统托盘中的祝尼魔 | 隐藏或重新显示桌宠 |
| 右键单击托盘中的祝尼魔 | 可关闭穿透、移回主屏幕、切换置顶或开机启动、退出 |

**找不到桌宠时**，先展开任务栏右侧的隐藏图标，找到像素祝尼魔，右键选择「显示桌宠」或「移回主屏幕」。启用了点击穿透时也可以从这里关闭。窗口退出前会保存偏好到 `%APPDATA%\BlueJunimoDesktop\pet.json`。开机启动需手动勾选。若移动免安装目录，请先关闭开机启动，在新位置启动后再勾选。

## Codex 自动联动

首次启用默认打开。启动桌宠后，在本机的 Windows 版 Codex 聊天窗口正常输入和发送消息即可。无需启动额外脚本、设置 API 密钥或更改 Codex 配置。

| 发生的事情 | 气泡反馈 |
| --- | --- |
| 编辑前台聊天输入框 | 省略号。停笔约 1.6 秒后恢复 |
| Codex 开始处理 | 水滴和省略号每 850 毫秒交替 |
| 生成时编辑下一条消息 | 暂时显示省略号，停笔 900 毫秒后继续思考 |
| 生成完成 | 爱心弹跳，短暂停留后回到悬停或休眠 |
| 本次生成最终失败 | 感叹号并抖动，约 1.8 秒后休眠 |
| 手动停止 | 直接休眠，另有任务时接续其进度 |

桌宠会跟随本机未归档的 Codex 桌面用户对话。多个对话并行时优先跟随最近开始的任务，其他任务仍在运行时不会提前庆祝。子任务和审批流程被排除。单条命令失败、网络重试或回答里提到错误，都不等同于本轮生成失败。

**输入检测**由 `src/native/CodexInput.exe` 负责。它通过 Windows 辅助功能接收当前 Codex 聊天编辑框的文字变化通知，只在该框有焦点时报告输入。不读取文字、剪贴板或按键。可在「Codex 联动」里取消「跟随聊天输入」，保留任务反馈。关闭联动或退出桌宠时辅助程序会一并退出。

**任务检测**由 `src/codex-turns.cjs` 每 700 毫秒检查本机任务状态。它在 `CODEX_HOME` 或当前用户的 `.codex` 目录中只读访问 `thread_history_*.sqlite` 和 `state_*.sqlite` 的任务标识、时间、状态与来源等必要元数据。不查询聊天正文、报错原文、账户凭据或模型推理内容，不写入 Codex，不把对话发到网络。状态机只接收本地随机任务编号。已完成的任务不会在启动时重播。开始时间超过 12 小时的任务按失联处理。

**排查方法**：右键查看「Codex 联动」里的状态。若显示「等待聊天窗口」，先打开 Codex 并点击消息编辑框。确认两个程序在同一 Windows 用户下运行，再点「重新连接」。本功能按这台电脑当前的 Codex 桌面版本适配。若以后它变更数据库格式、程序路径或编辑框类型，可能要更新适配器。浏览器网页、命令行和其他应用默认不参与。

## 图像和颜色

<img src="preview/gallery.png" alt="爱心、水滴、问号、笑脸、省略号、音符、困惑、感叹号和睡眠" width="560">

- [九张气泡](preview/gallery.png) · [十二种配色](preview/colors.png)
- 九个源文件扩展名均为 PNG，内部实际是 JPEG。脚本在每个原始 16 × 16 像素格中采样，取中心区域的中位色，按四邻域从外侧清除背景，裁掉单独的右下角水印，统一气泡外框和身体颜色。原文件保留。
- 正式资源在 `assets/junimo/`，每张为 512 × 512 RGBA，Alpha 只有 0 和 255。主体上方的白色气泡保留。每格放大到 14 × 14 像素，气泡左上角 (144, 24)，身体左上角 (158, 276)，脚底基线 y = 486。窗口会裁掉左右空白并留出动作范围。
- 蓝色与确认样张一致。其他颜色参考[游戏中的祝尼魔目录](https://stardewvalleywiki.com/Junimo_Catalogue)、[祝尼魔屋](https://zh.stardewvalleywiki.com/祝尼魔屋)和[玩家整理的颜色表](https://www.reddit.com/r/StardewValley/comments/1jylidn/the_colors_of_stardew_in_hex_rgb/)，按原图层次配色，未提取游戏贴图。只替换身体主色、阴影和高光。深蓝轮廓、眼睛、腮红和气泡保持原色。「五彩碎片」每 1.6 秒切换一次彩色系。
- 配色见 `assets/palettes.json`。换色在渲染时完成，与状态互相独立。PNG 仍为蓝色基础图。
- 缺少独立闭眼帧。清醒时每隔 3–5 秒用相邻身体色盖住眼睛上部 150 毫秒，留下像素短线。睡眠时保留原图。角色上下各浮动 2 像素，周期 3 秒。爱心单独弹跳 660 毫秒。错误抖动 420 毫秒。图片预加载后直接切换，不做淡化。

## 原文件与状态

配置文件 `assets/junimo/manifest.json` 统一定义画布、坐标、原文件、状态和动效。图片路径相对于该文件。免安装版的程序文件位于 `resources/app/`，与源项目中的同名文件对应。

| 原图 | 正式 PNG | 状态 | 用途 |
| --- | --- | --- | --- |
| 8.png | 01_heart.png | SUCCESS_HEART | 成功，停留 1450 毫秒 |
| 6.png | 02_drop.png | THINKING、LOADING | 请求已开始 |
| 1.png | 03_question.png | QUESTION | 提问，1200 毫秒 |
| 2.png | 04_smile.png | HOVER、SUCCESS_SMILE | 悬停或微笑反馈 |
| 4.png | 05_dots.png | INPUT | 输入或生成中 |
| 5.png | 06_music.png | NOTIFICATION | 音符通知 |
| 7.png | 07_confused.png | SPECIAL | 困惑，保留原图乱线 |
| 3.png | 08_exclaim.png | ERROR | 感叹号，1800 毫秒后休眠 |
| 9.png | 09_sleep.png | SLEEP | 启动和待机 |

普通输入停顿 1.6 秒后恢复。请求中每 850 毫秒在水滴与省略号之间切换，鼠标移入、离开、点击和超时均不会打断。成功反馈后，按指针位置回到悬停或休眠。手动选择状态会覆盖当前任务的显示。

## 接入自己的请求

Codex 已经自动接入。互动演示仍在本机模拟。其他程序如需联动，可以从发起请求的应用调用下面的接口。

### Node.js 或 Electron 主进程

从本项目引用 `client.cjs`，或把它和 `src/signals.cjs` 按相同相对位置放入你的项目。只使用 Node.js 内置模块。先启动桌宠。

```js
const { signal, track } = require('./client.cjs');

// 在自己的输入回调中发送状态，无需传递输入内容。
function onInput() {
  void signal('input');
}

// 将你的异步函数传给 track。异常仍会抛给原调用方。
async function generate(runRequest) {
  return track(async progress => {
    const result = await runRequest(() => { void progress(); });
    return result;
  }, { loading: false, smile: false });
}
```

`loading: true` 使用 LOADING 作为水滴状态，`smile: true` 成功时显示笑脸。只要任务尚未结束，桌宠会自行循环，不用定时调用进度接口。桌宠未运行时，`signal` 返回 false，`track` 仍执行原任务。使用 fetch 时，如果 HTTP 失败需要显示错误，请在包装函数中检查响应状态并抛出异常。

也可以在项目目录逐行运行以下命令。手动接入时，同一次请求始终使用相同的唯一编号。带编号的旧请求完成时会被忽略。

```powershell
node client.cjs input
node client.cjs request-start demo1
node client.cjs request-progress demo1
node client.cjs request-success demo1 --smile
node client.cjs request-start demo2 --loading
node client.cjs request-error demo2
```

可用事件还有 `notification`、`special`、`reset`。发送的状态字段仅限 `id`、`loading`、`smile`。编号采用 1–64 位字母、数字、点、短横线、下划线或冒号，也可以使用安全整数。Windows 使用本地命名管道，无需开放 TCP 端口。会话标记保存于用户目录 `%LOCALAPPDATA%\BlueJunimoDesktop\channel-v1`。能读取该文件的同用户程序可发送允许的状态事件。

### 在渲染器中复用

`src/machine.js` 管理状态和计时器，`src/painter.js` 负责最近邻绘制、换色、动画与像素命中，`src/renderer.js` 连接鼠标和配置。用 `window.junimo.setState('SPECIAL')` 手动切换，业务逻辑用 `window.junimo.dispatch('request-start', { id: 'a1' })`。也可向桌宠窗口发送同名 CustomEvent。状态机独立于 Electron，支持通过 `new PetMachine({states, onChange})` 嵌入其他组件。

## 源码、测试与重新构建

安装依赖后，可在项目根目录运行下列命令。Windows 本地构建使用 Node.js 24 和 .NET Framework 4.x。请先退出正在运行的桌宠再重新打包。

```powershell
npm test
npm run build:input
npm run test:input
npm run smoke
npm run portable
```

`npm run build:input` 使用 Windows 自带的 .NET Framework 4.x 编译器从 `src/native/CodexInput.cs` 生成辅助程序。`npm run test:input` 用独立的 Electron 测试输入框验证事件，不操作实际聊天窗口。`npm run smoke` 使用临时配置和测试数据库检查真实渲染、菜单、鼠标、配色、事件通信、Codex 任务流和互动演示，完成后自行退出。`npm run portable` 会重新编译辅助程序并将资源和源码复制到 `dist/祝尼魔桌宠`，为生成的程序写入专用像素图标。程序是本地构建的未签名版本。

构建产物在 `dist/祝尼魔桌宠`。本项目是非官方同人桌宠。仓库包含处理后的像素素材，未附带原始参考图或本地会话数据。

下面的 PowerShell 7 维护脚本仅供重新制作素材时使用。前两个命令需要项目上级目录中未随仓库发布的 1.png 至 9.png 原始参考图，后面三个命令可直接使用仓库里的 PNG。执行后会更新相应文件。

```powershell
pwsh -File tools/sprites.ps1 -All
pwsh -File tools/compare.ps1
pwsh -File tools/gallery.ps1
pwsh -File tools/icon.ps1
pwsh -File tools/colors.ps1
```

单独运行 `pwsh -File tools/sprites.ps1` 只生成爱心样张。
