# OctopBot 自用版

基于 [jubaoliang/OctopBot](https://github.com/jubaoliang/OctopBot)（Octop 官方移动端，MIT）的个人二开版本，针对**专家多、任务多**的用户优化左侧任务栏与新建对话流程。

> 非官方 fork，与 Octop 官方及上游作者无关。自用版的问题请在本仓库提 Issue，不要去上游反馈。
> English summary: [README.en.md](README.en.md)

![效果图：跨专家平铺任务抽屉与拼音搜专家](docs/effect-drawer-picker.png)

## 下载

- **国内镜像**：[Gitee](https://gitee.com/LDS_8852/octopbot) 同步代码，APK 请到 GitHub Release 下载。
- **Android**：[最新 Release](https://github.com/LDS8852/OctopBot/releases/latest) 下载 APK 直接安装。包名 `io.github.lds8852.octopbot`，可与官方版共存、互不覆盖；后续自用版可覆盖升级（同一签名）。
- **iOS**：作者没有 iPhone，无法测试，暂不提供 iOS 构建。如有需要请在 [iOS 需求收集 issue](https://github.com/LDS8852/OctopBot/issues/1) 留言，需求多时可提供未签名 IPA 供自行重签（需自备 Apple ID 用 AltStore/SideStore 等工具签名，免费证书约 7 天过期，未经真机测试，问题请在 issue 反馈）。

## 与官方版的差异

| 功能 | 官方版 | 自用版 |
|---|---|---|
| 抽屉任务列表 | 按专家分组、逐个展开找任务 | **跨专家平铺、按时间降序**，置顶/今天/昨天/7 天内/更早分区 |
| 任务行信息 | 只有标题 | 标题 + 相对时间 + 未读数，第二行小字标**专家名称** |
| 执行状态 | 分组内才看得到 | 行内直接显示**执行中**（脉冲点 + 动画）/ **待你回复**，另有状态筛选 chips |
| 新建对话 | 沿用上次选中的专家 | **先选专家**：名称模糊搜索 + 拼音全拼/首字母（如 `dm` 命中「代码」），最近使用快捷入口 |
| 任务搜索 | 按标题/专家名 | 标题与专家名均支持拼音全拼/首字母/模糊匹配 |
| 次级导航 | 自动化/知识库/连接应用/用量各占一行 | 压缩为一行紧凑入口，给任务列表留空间 |
| 抽屉召唤 | 点左上角菜单 | 左边缘右滑也可召唤，抽屉常驻挂载打开更快 |

其余功能（流式对话、专家名册、自动化、深浅色与强调色、双语界面）与官方版一致。

## 安装与使用

1. 先有可访问的 Octop 服务端（自建，见 [Octop 官方仓库](https://github.com/TencentCloud/Octop)）。
2. 安装 APK，打开后填服务端地址、用户名、密码登录。局域网 HTTP 地址可填（会有一次性提醒）；证书校验不会被绕过。
3. 升级：直接下载新版 APK 覆盖安装，登录态与数据保留。卸载重装会清数据。

校验下载包：Release 附 `SHA256SUMS`；签名证书 SHA-256 指纹
`6A:92:9C:38:B4:96:8F:13:06:D2:2C:46:99:4E:6D:B6:55:1E:AC:9E:58:BC:22:EB:B9:BD:8C:0D:31:52:83:EF`。

## 配套项目：Octop Lite 主题（Web 端）

专家多时，Web 端同样难找会话。作者的另一项目
[**Octop Lite Full 主题**](https://github.com/LDS8852/octop-theme)：
跨专家最近会话、Ctrl/Cmd+K 拼音标题搜索、运行状态中心，官方全部页面原样保留。
Web 端用 Lite 主题、手机上用本自用版，是一套组合。

## 定制与配置服务

两个项目都免费开源。也接付费定制（主题/移动端小定制、功能定制、Octop 落地配置、模型路由调优），
完整菜单与价格见[主题仓库「定制与配置服务」](https://github.com/LDS8852/octop-theme#定制与配置服务)，
有需要通过 GitHub Issues 留言。付费服务为作者个人服务，与 Octop 官方无关。

## 支持作者

如果跨专家平铺帮你省了找任务的时间，点个 **Star** 让更多专家多的用户看到，就是很大的支持。

也欢迎请作者喝杯咖啡，捐赠完全自愿、不影响任何功能。收款码只认本仓库与主题仓库内这一张，私聊发来的二维码不要扫。

<img src="docs/donate-wechat.png" alt="微信收款码" width="260">

## 自行构建

```bash
git clone https://github.com/LDS8852/OctopBot.git
cd OctopBot
git switch custom
pnpm install
pnpm run android   # 或 pnpm run ios
```

分支说明：`main`/`develop` 为上游镜像；`custom` 为自用版（应用标识、签名、README）；
可回馈上游的功能在 `feature/*` 分支开发并提 PR 到上游 `develop`。

## 致谢与许可证

感谢上游 [jubaoliang/OctopBot](https://github.com/jubaoliang/OctopBot) 与
[TencentCloud/Octop](https://github.com/TencentCloud/Octop)。本仓库遵循 MIT 许可证，见 [LICENSE](LICENSE)。
