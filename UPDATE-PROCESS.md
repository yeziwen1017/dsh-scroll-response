# dsh-scroll-response 更新发布流程

> 面向维护者：每次改完代码要发新版本时按本文走。
> 核心前提：**npm 发布和插件市场收录是两条独立的线**，缺一不可，别混为一谈。

## 关键认知（先看这个）

| 目标 | 走哪条路 | npm 有没有用 |
|---|---|---|
| 发 npm 包 | `npm stage publish` → 网页 Approve | 这就是 npm 线本身 |
| 插件市场收录 / 更新 | GitHub 源码仓库 + awesome 精选列表 PR | **没用**，市场不读 npm |

- 市场（dshmarket）的列表来自社区精选列表 `awesome-dsh-plugin`，**不来自 npm**。
- 插件升级：把源码 push 到 GitHub → 市场里点「更新」即可，**不用发 npm**。
- npm 包只是备用（给无法从源码安装的场景做 GitHub Release 附件），正常收录不需要它。
- 所以一次完整发版 = ①发 npm 包 + ②更新 GitHub 源码（市场线）。两条线都要动。

## 设置页版本戳（BUILD）与真实版本保持同步

- 设置页显示的版本号来自 `lib/client.js` 里的 `const BUILD = "..."` 字面量，**不是**
  `package.json.version`。原因：`client.js` 跑在 DSH 浏览器的自定义 module loader 里，
  运行时读不到 `package.json`，只能显示硬编码常量。
- 历史遗留：作者发 0.6.5/0.6.6/0.6.7 时都忘了改这个常量，导致设置页一直显示 `0.6.4`。
- 已修复为自动同步：`scripts/sync-version.mjs` 会把 BUILD 字面量从
  `package.json.version` 重写。触发方式两种：
  1. `npm pack` 时由 `prepack` 钩子自动运行（npm 线）——不用手动做。
  2. GitHub 线不走 npm pack，push 前**手动跑一次** `npm run sync-version`（或
     `node scripts/sync-version.mjs`），确认 `lib/client.js` 的 BUILD 已是新版本。
- 同步脚本本身要一起提交到 GitHub（`scripts/sync-version.mjs`），否则别人 clone 后
  `npm pack` 会因 `prepack` 找不到脚本而失败。脚本不在 `files` 字段里，不会进 tgz，属正常。
- 校验：改完版本跑一次脚本后，`grep 'const BUILD' lib/client.js` 应等于 `package.json.version`。

## 环境准备（本机踩过的坑）

- npm 本机是 **10.9.3，不支持 `npm stage`**（要 v11+）。用 `npx npm@11` 绕过：
  ```
  export PATH="/Users/yeziwen/.qwenworkcn/bin/node/bin:$PATH"
  npx --yes --cache /tmp/dsh-npm-cache-066 npm@11 <命令>
  ```
- `~/.npmrc` / `~/.npm` 有 root 遗留文件，直接 `npm pack` / `npm publish` 会报 EPERM。
  一律用隔离路径：
  ```
  --userconfig /tmp/dsh-npmrc-066 --cache /tmp/dsh-npm-cache-066
  ```
- npm 登录用 web 方式（本地无凭证）：
  `npm login --auth-type web --registry=https://registry.npmjs.org/ --userconfig /tmp/dsh-npmrc-066 --cache /tmp/dsh-npm-cache-066`
  → 会给出授权 URL，**必须在主人自己的浏览器完成**（agent 的托管窗口用不了 Touch ID / 安全密钥）。

## 线路 A：发 npm 包

1. 升版本：改 `package.json` 的 `version`（先备份 `package.json.bak-pre-066` 这种习惯保留）。
   `prepack` 会在打包时自动把 `lib/client.js` 的 BUILD 同步成这个版本，无需手动改 BUILD。
2. 打包：
   ```
   npm pack --cache /tmp/dsh-npm-cache-066 --pack-destination dist/
   ```
   校验：`dist/dsh-scroll-response-<版本>.tgz` 的版本、文件数、关键代码（如 `navHeld`）、shasum。
3. **提交到暂存区**（不是直接 publish）：
   ```
   npx --yes --cache /tmp/dsh-npm-cache-066 npm@11 stage publish ./dist/dsh-scroll-response-<版本>.tgz \
     --userconfig /tmp/dsh-npmrc-066 --cache /tmp/dsh-npm-cache-066
   ```
   返回 `staged with id <stageId>` 即成功，**这一步不需要 2FA**。
4. 等自动审核完成：
   ```
   npx --yes --cache /tmp/dsh-npm-cache-066 npm@11 stage view <stageId> --userconfig /tmp/dsh-npmrc-066 --cache /tmp/dsh-npm-cache-066
   ```
   状态从 `validating` 变为可批准（网页 Approve 按钮亮起）。
5. **主人在自己的浏览器**打开 https://www.npmjs.com/settings/yeziwen1017/staged-packages
   → 找到对应版本 → 点 **Approve** → 完成 2FA（Touch ID / 安全密钥）。
6. 核实上线：
   ```
   curl -s https://registry.npmjs.org/dsh-scroll-response | node -e '...'   # 看 dist-tags.latest 与新 shasum
   ```
   确认 `dist-tags.latest` = 新版本、shasum 与本地包一致、`stage list` 已清空。

> ⚠️ 反模式：**不要用 `npm publish` 直接发**。这个包开着 staged publishing，
> 直接 publish 会触发 EOTP（要一次性验证码），且暂存区不会有东西，网页 Approve 页面是空的。
> 2026-12-11 就是踩了这个坑，主人一句"感觉不对吧"才发现。

## 线路 B：更新 GitHub 源码（市场线）

1. 本地源码改好、版本号与 npm 线一致。**手动跑 `npm run sync-version`**，确认
   `lib/client.js` 的 BUILD 已等于新版本（GitHub 线不经过 npm pack，不会自动触发 prepack）。
2. 把 `scripts/sync-version.mjs` 一并提交（prepack 依赖它）。
3. 用 Git Data API 或 git push 更新仓库 `yeziwen1017/dsh-scroll-response` 的 `main`
   （本机无 gh / SSH key，历史做法是读 `.gh_token` 走 GitHub REST API 原子提交）。
   需同步的关键文件：`package.json`、`README.md`、`README.en.md`、`lib/client.js`、
   `scripts/sync-version.mjs`、`docs/DETAIL.md`、`docs/DETAIL.zh.md`、`docs/preview.jpg`（README 引用了 jpg，别漏）。
   
   ⚠️ **双重 base64 陷阱（0.7.4 踩过，务必按此做）**：Git Data API 的正确姿势是
   ① 每个文件先 `POST /repos/{owner}/{repo}/git/blobs`，body 传
   `{"content": "<base64>", "encoding": "base64"}`（这里编码一次是对的），拿到返回的 `sha`；
   ② 再 `POST /git/trees`，tree entry **只放 `{"path","mode":"100644","type":"blob","sha"}`**，
   **不要放 `content`/`encoding` 字段**。
   **错误写法**：在 tree entry 里直接塞 `{"content": b64, "encoding": "base64"}` —— 
   Create-a-tree API 的 entry 没有 `encoding` 字段，`content` 被当作原文存进去，
   结果是文件内容变成 base64 文本（双重编码），clone 下来全是乱码。
   现成可用脚本：`日常/push_github_safe.py`（已按正确姿势实现，带网络重试）。
   推完必须复核：远端 blob 解码一次后**不能**再被 base64 解码，且本地 19 文件与
   远端 `git hash-object` 逐字节一致。
4. 核实远端：`version` 已更新、`lib/client.js` 的 BUILD 与修复代码完整、`preview.jpg` 存在。
5. 市场收录：靠精选列表 PR，见下节。

## 精选列表 PR（首次收录 / 保持收录）

- 市场列表来自 `awesome-dsh-plugin/awesome-dsh-plugin`。
- 收录文件：`data/plugins/yeziwen__dsh-scroll-response.yml`（模板在本项目
  `dist/market-submission/yeziwen__dsh-scroll-response.yml`）。
- 提 PR 到该仓库 `main`，等 CI（`Submission gate`、`check`）通过 + 维护者人工合并，
  一般一天内市场自动收录。
- 仓库需带 topic `dsh-plugin`，且创建满 1 天才能被收录。

## 版本历史速查

| 版本 | npm | GitHub 源码 | 说明 |
|---|---|---|---|
| 0.6.5 | ✅ latest 前的版本 | ✅ | 回弹问题版本 |
| 0.6.6 | ✅ 已上线（stage publish → Approve） | ✅ commit `5c5672e1bba0` | 修复大纲跳转回弹（navHeld 跨轮接管锁） |
| 0.6.7 | ✅ 已上线（stage publish → Approve，shasum `dfcf5eb3`） | ✅ commit `93e751fcb58b` | hover 悬停静默预加载历史 turn 完整大纲（借 DSH `loadThrough`）+ 回弹解锁条件改用「真实流式开始」判定 |
| 0.7.0 | ✅ 已上线（stage publish → Approve） | ✅ commit `6f78bdce0586` | 目录/包名统一为 `dsh-scroll-response`；版本号自动同步（`scripts/sync-version.mjs`，BUILD 取自 package.json） |
| 0.7.1 | ✅ 已上线（stage publish → Approve，shasum `87abc92c`） | ✅ commit `3ac53793fff1` | 删除设置页第一个总开关；「千问模式」改名「固定开头」；新增「关闭」模式（不接管滚动）；「流式平滑跟尾」可在关闭模式启用 |
| 0.7.2 | ✅ 已上线（stage publish → Approve，shasum `3b7c3fd9`） | ✅ commit `def87322b6cc`（文档跟进 `37b65ef54073`） |
| 0.7.3 | ✅ 已上线（stage publish → Approve，shasum `2e9a87fd`） | ✅ commit `10c38328ba1c` | 英文 README 措辞收尾：0.7.1 改名时漏掉的 `Qianwen mode` 全部改为 Pin to start / Back to start，与市场描述一致；功能代码与 0.7.2 相同 | 切会话回来时只重新落位「插件自己驱动过」的会话（回答已结束并落位 / 离开时仍在流式）；读者自己滚过的位置、插件没管过的会话交还 DSH 默认恢复；切回后任意滚轮手势立即放手。会话键取自 `[data-conversation-session]`（与 `[data-conversation-scroll]` 同节点） |
| 0.7.4 | ✅ 已上线（stage publish → Approve，shasum `eb496cb6`） | ✅ commit `94fff393`（修复了 `907bfbc7`/`12614ff` 源码双重 base64 编码；以 `94fff393` 为准） | 新增设置「首次悬停等待」（默认 400ms，0–1500ms，中英提示齐全）；时间线首次悬停需停留满设定时长才弹大纲卡片，避免从会话列表滑过误触；卡片弹出后在标记间移动仍即时弹出；离开 600ms 后重新布防；中英 README / DETAIL / 市场描述 / package description 均已同步 |
| 0.7.7 | ✅ 已上线（stage publish → Approve，shasum `95901109`，2026-12-17T05:03:39Z） | ✅ commit `1df9147c11ab` | 0.7.5–0.7.7 开发迭代合并发布：切会话位置还原重做（锚点+虚拟化分页加载+手势放手）；时间线大纲悬停静默预加载与斜向 180ms 防误触；设置页 GitHub Star 按钮与诊断日志开关/导出；README/DETAIL/市场描述/locale 同步；打包前把 `lib/*.bak*` 移出发布目录 |
| 0.7.8 | ⏳ 本地已打包（`dist/dsh-scroll-response-0.7.8.tgz`，shasum `e2e00a85`），待 stage publish / Approve（npm 登录态失效，需重新 web login） | ✅ commit `9653bdc99b16` | 箭头按钮上的大纲：悬停跳转箭头向左展开成胶囊 + 三横线按钮，点开钉在箭头上方的大纲浮层（当前轮问题 + 回答标题，scroll-spy 随视口顶部切换，Esc/点外面/再点关闭）；滚到底部时展开的胶囊先从左向右收拢回圆形箭头再淡出（退出 ghost 动画）；README/DETAIL 中英同步 |
| 0.7.9 | ⏳ 本地已打包（`dist/dsh-scroll-response-0.7.9.tgz`，shasum `a0af63a2`），待 stage publish / Approve | ✅ commit `cb6857442982` | 箭头胶囊大纲的可调项（合并 0.7.8 的胶囊大纲）：胶囊出现方式（悬停展开 / 自动展开，大纲加载好自动展开）、移开后恢复延迟滑块（0–1500ms）、大纲消失方式（默认 / 离开后自动消失）与离开后消失延迟滑块（200–3000ms）；设置页按选择只显示对应滑块（位移淡入/原地渐隐、悬停展开/自动展开、默认/离开后自动消失）；README/DETAIL 中英同步 |
| 0.7.10 | ⏳ 本地已打包（`dist/dsh-scroll-response-0.7.10.tgz`，shasum `b8826484`），待 stage publish / Approve | ✅ commit `3ccab4f497d1` | 修复胶囊退出动画：滚到底部时，展开的胶囊先按展开曲线反向收缩回圆形箭头（右边缘钉住、三横线反向收回），落地后按出现动画的设置消失；修复悬停展开时退出 ghost 用旧尺寸导致整条胶囊直接向右横移淡出的问题 |
| 0.7.11 | ⏳ 本地已打包（`dist/dsh-scroll-response-0.7.11.tgz`，shasum `88a64ad1`），待 stage publish / Approve | ✅ commit `60404cadf465` | 优化大纲入场动效：卡片从锚点（时间线标记 / 箭头中心）弹簧缩放+淡入、条目 14ms 错峰上浮；时间线标记切换改为 0.18s 轻量过渡不再重播入场；scroll-spy 换轮不动画 |
| 0.7.12 | ⏳ 本地已打包（`dist/dsh-scroll-response-0.7.12.tgz`，shasum `fe655fad`），待 stage publish / Approve | ✅ commit `e1d0fd86dbcc` | 大纲出入场改为「从锚点弹出、缩回锚点」的形变：卡片从箭头按钮中心 / 时间线标记中心以圆点弹出（scale 0.05 → 0.32，圆角 50% 的圆形）再过渡回 14px 圆角并回弹到原尺寸；关闭反向收缩、靠近锚点时收成圆形继续缩进按钮/标记淡出；时间线标记切换仍 0.18s 轻量过渡，scroll-spy 换轮与减少动态效果不动画 |
| 0.7.13 | ⏳ 本地已打包（`dist/dsh-scroll-response-0.7.13.tgz`，shasum `181f9c66`），待 stage publish / Approve | ✅ commit `f61a43f8e28f` | 修复大纲出入场动画「卡顿」：多关键帧动画的 `cubic-bezier` 逐段生效导致每段都是「急起→急停」的停顿感，改为整段一条连续缓动曲线——把 scale/border-radius 按 4% 步长采样成 27 个线性关键帧（scale 0.05→0.32→1.012→1，圆角 50%→14px 平滑过渡），`animation-timing-function: linear` 播放；关闭动画同样处理；视觉轨迹与时长（0.42s / 0.4s）不变 |
| 0.7.14 | ✅ 已上线（stage publish → Approve，shasum `5e6ab6a4`，2026-12-19T00:18:19Z） | ✅ commit `090f17173b02` | 回到 0.7.11 的入场动效（撤掉 0.7.12 的锚点形变与 0.7.13 的线性采样），新增大纲退场动效：关闭卡片时把入场动画倒着播（0.2s 淡出 + 0.32s 缩回 0.92、下移 6px），播完再移除卡片；时间线标记切换 / scroll-spy 换轮快速替换不播退场；文档中英同步 |
| 0.7.15 | ⏳ 本地已打包（`dist/dsh-scroll-response-0.7.15.tgz`，shasum `b778e841`），待 stage publish / Approve | ✅ commit `9225dfe8dd7b` | 箭头 / 胶囊三横线按钮悬停反馈重做：不再整颗按钮弹性放大，改为上移 2px、阴影加深、底色加深 8%，过渡 150ms ease-out、鼠标手形，移出平滑恢复（玻璃 / 毛玻璃 / 普通三样式）；悬停状态用属性镜像并只在指针离开未抬起的原始区域时清除，修掉光标停在按钮底部 2px 时 :hover 来回抖动；文档中英同步 |
| 0.7.16 | ⏳ 本地已打包（`dist/dsh-scroll-response-0.7.16.tgz`，shasum `d3ae2c4e`），待 stage publish / Approve | ✅ commit `28b9301d12c3` | 大纲选中胶囊：悬停/点选的条目改用一颗半透明玻璃胶囊做底（0.5px 细高光边、背景模糊），切换条目时弹簧滑向新位置（刚度 520、阻尼 25），移动中沿移动方向以 1.26 倍上限拉长、到位弹性回弹；点击钉住选中行、指针离开列表回到选中行；减少动态效果时直接落位；去掉原来的整行悬停色块；文档中英同步 |
| 0.7.17 | ⏳ 本地已打包（`dist/dsh-scroll-response-0.7.17.tgz`，shasum `13dc6f20`），待 stage publish / Approve | ✅ commit `29e89a39768a` | 箭头 / 胶囊图标悬停反馈：取消悬停时从左往右扫过的高光；指针所在的那颗图标（箭头 / 三横线）垫上一颗 34px 圆形半透明底（深色白 16%、浅色墨 8%，0.5px 细边）；`data-ap-lens` 随悬停镜像属性写入（2px 上移让底部边缘掉 `:hover` 时圆斑仍留在正确图标上），胶囊宽度过渡结束后 transitionend 按指针位置重读图标（展开中三横线会滑过静止指针）；退出 ghost 清掉属性；文档中英同步 |
| 0.7.18 | ⏳ 本地已打包（`dist/dsh-scroll-response-0.7.18.tgz`，shasum `b2d8a936`），待 stage publish / Approve | ✅ commit `b5783e9e70bc` | 图标悬停胶囊重构：去掉 0.7.17 的 34px 图标圆斑（svg padding 撑大），改成共用一颗 24px 半透明玻璃圆形胶囊（0.5px 细高光边、内发光，34px 按钮内四周留 5px）；`corner-shape:round` 抵消 DSH 全局 squircle 圆角；指针在箭头↔三横线间切换时弹簧滑向新图标中心（刚度 520、阻尼 25），移动中沿方向拉长（上限 26%）、到位回弹；宽度过渡期间不追指针、transitionend 重读图标，focus-visible / 大纲打开时胶囊留在对应图标，退出 ghost 清掉胶囊；文档中英同步 |
| 0.7.19 | ⏳ 本地已打包（`dist/dsh-scroll-response-0.7.19.tgz`，shasum `4859f4b8`），待 stage publish / Approve | ✅ commit `94d211493620` | 图标悬停胶囊收紧：展开宽度 76→64px，两颗图标中心距 42→30px，两颗 24px 胶囊之间只留 6px 空隙；相关注释与 DETAIL 中英同步 |
| 0.7.20 | ✅ 已上线（stage publish → Approve，shasum `94d4195b`，2026-12-19T11:26:31Z） | ✅ commit `aa2310c64766` | 胶囊弹簧阻尼 25→31（ζ 0.55→0.68）：大纲选中胶囊与图标胶囊的回弹过冲幅度从行程的约 13% 收到约 5%，仍保留轻微弹性；DETAIL 中英同步 |
| 0.7.21 | ✅ 已上线（stage publish → Approve，shasum `fb858de8`，2026-12-19T12:54:38Z） | ✅ commit `3082a550` | 新默认效果：大纲卡片与按钮默认液态玻璃（`outlineStyle` 默认 glass），箭头/大纲透明度滑块默认 30（`arrowAlpha` 52→30、`outlineAlpha` 22→30），大纲默认开启（`outline` false→true）；首次安装用新默认，已改过设置的用户更新后原样保留（loadConfig 逐字段合并、启动零写入）；README 中英默认值表同步；首图 `preview.jpg` 换真实玻璃胶囊按钮 |
| 0.7.22 | ⏳ 未发布（本地开发） | — | 侧边栏胶囊：会话行套用大纲同款弹簧玻璃胶囊（`createSidebarCapsule`；`makeOutlineCapsule` 提到模块级并支持自定义行选择器） |
| 0.7.23 | ⏳ 未发布（本地开发） | — | 侧边栏胶囊扩到工作区文件夹行；新增总开关「DSH 默认界面胶囊」（`uiCapsule`）与全局 DSH 默认界面按钮皮肤 |
| 0.7.24 | ⏳ 未发布（本地开发） | — | 多区域胶囊系统实验：按区域分组的「游动胶囊」 |
| 0.7.25 | ⏳ 未发布（本地开发） | — | 多区域胶囊修复（host 定位、排除项） |
| 0.7.26 | ⏳ 未发布（本地开发） | — | 回退 0.7.24/0.7.25 回 0.7.23 基线；只保留「更多会话视图」按钮玻璃底 + 弹出菜单 / 列表条目的弹簧胶囊（`createMenuCapsules`） |
| 0.7.27 | ⏳ 未发布（本地开发） | — | 菜单胶囊滚动偏移修正（列表滚动时仍对准条目）；滚轮落在菜单上不再误触发对话滚动诊断 |
| 0.7.28 | ⏳ 未发布（本地开发） | — | 输入框弹窗（加号指令列表、模型、权限）不再加胶囊；悬停侧边栏其他行时恢复 DSH 原生选中阴影（`data-ap-capaway`） |
| 0.7.29 | ⏳ 未发布（本地开发） | — | 侧边栏滚动时胶囊钉在屏幕原位，滚动停下后按指针下的行决定去向 |
| 0.7.30 | ⏳ 未发布（本地开发） | — | 侧边栏胶囊离开 / 回来动效：淡出缩小，再弹回选中的会话行 |
| 0.7.31 | ✅ 已上线（stage publish → Approve，shasum `f914be4c`，2026-12-20T02:11:43Z） | ✅ commit `9323c00ab763`（文档 `85df6cae6712`） | 设置项改名「DSH工作区液态玻璃效果」并改写描述；README/DETAIL 中英同步，补记侧边栏 & 工作区液态玻璃章节与设置表 |
| 0.7.32 | ⏳ 未发布（本地开发） | — | 设置弹窗左侧导航胶囊：`createSettingsCapsule`，`data-ap-setnav`，与侧边栏同款弹簧 / away / 离开回弹；`aria-current="true"` 为激活条目 |
| 0.7.33 | ⏳ 未发布（本地开发） | — | 重新进入时胶囊直接落在鼠标所在行：`makeOutlineCapsule` 新增 `snapTo(el)`，侧边栏 / 设置导航 / 面板的 pointerover 在 outside 时先 snapTo 再动画 |
| 0.7.34 | ⏳ 未发布（本地开发） | — | 侧边栏全局面板胶囊（`[data-sidebar-scrollport] > nav`，`data-ap-panelcapsule`）并与工作区胶囊联动：进入面板工作区胶囊淡出 + `data-ap-capaway` 恢复选中阴影，进入工作区面板胶囊淡出 + `data-ap-panelaway`，面板条目 `button[aria-current]` 为激活条目，`snapTo` 直落；面板滚动 `freeze()` + 140ms 后 `elementFromPoint` 跟随；排除悬停出现的 unpin 按钮 |
| 0.7.35 | ⏳ 未发布（本地开发） | — | 胶囊 hover-intent：`makeOutlineCapsule` 加 `opts.settle`（`CAPSULE_SETTLE_MS` 100ms）与 `opts.onMove`，`hoverTo()` 停留判定 + `pointermove` 记录 `lastMoveAt`（70ms 内继续移动则顺延 50ms 复查），侧边栏 / 面板 / 设置导航 / 大纲卡四处接入；`markAwayFor` 改由 `onMove` 触发；掠过行不再误触发胶囊移动 |
| 0.7.36 | ⏳ 未发布（本地开发） | — | hover-intent 提速：`CAPSULE_SETTLE_MS` 100→30ms，静止判定 70→20ms、复查间隔 50→15ms；指针停住后约 30ms 内提交（实测 pointerover→胶囊开始移动 44–106ms，之前 156–187ms）；防误触发仍有效（连续 pointermove 时不提交，停下才移动） |
| 0.8.0 | ✅ 已上线（stage publish → Approve，shasum `11cf0e18`，2026-12-20T05:40:32Z） | ✅ commit `190eab226aba`（文档 `6dd7faf784d7`） | 扫行时胶囊立即跟随：`pointerover` 用 `lastX` / `lastY`（`pointermove` 记录）判断方向，`|dy| > |dx|` 视为沿列表上下扫行，跳过 dwell 直接 `moveTo`；扫行期间换用更硬的弹簧 `K_SWEEP` 3000 / `C_SWEEP` 75（约 350ms），其余仍走 30ms 停留判定；斜向离开不误触仍有效 |
| 0.8.1 | ⏳ 未发布（本地开发） | — | 所有胶囊动画统一成账户弹窗那套弹簧：删掉 0.8.0 的 `K_SWEEP` 3000 / `C_SWEEP` 75，侧边栏 / 面板 / 设置导航 / 大纲卡片改用 K 520 / C 31（ζ≈0.68），扫行仍跳过停留判定但不再弹射；菜单胶囊残影修复：`[data-ap-menuhost] [data-ap-menuitem]:hover / :focus-visible / [class*="optionActive"]` 强制 `background-color:transparent!important`，去掉宿主自身悬停底色（模型选择卡片、账户弹窗等），移动的玻璃胶囊成为唯一高亮 |
| 0.8.2 | ⏳ 未发布（本地开发） | — | 选中胶囊换液态玻璃材质：低 alpha 底色 + backdrop blur 8→2.5px + `::before` 1px 色散玻璃边环（mask-composite）+ `::after` 斜向镜面高光带随 `--ap-sheen` 滑动 + 横向 squash（`scale(squash, 1+stretch)`），弹簧仍 520/31 |
| 0.8.3 | ⏳ 未发布（本地开发） | — | 去掉 0.8.2 的斜向镜面高光带：删除 `.ap-outlineCapsule::after`（暗/亮两套）与 `--ap-sheen` 变量及 JS 里 5 处 setProperty，只保留清透底色 + 玻璃边环 + 内棱高光 |
| 0.8.4 | ⏳ 未发布（本地开发） | — | 胶囊点击反馈：0–80ms 按下压扁 scale(.96,.94) + 按下点淡径向高光核 + 边缘高光变亮；80–220ms 从按下点扩散玻璃涟漪环（径向遮罩环带 + 冷/暖 conic 色散 + backdrop blur，扩到胶囊对角线，alpha .35→0）；220–380ms WAAPI 关键帧把 `--ap-press-x/y` 弹回 1（约 4% 过冲，300ms 峰值 1.043/1.037），`::before` 高光沿按下方向滑 2px 归位；`makeCapsulePress` 接 pointerdown（纯视觉），reduced-motion 跳过 |
| 0.8.5 | ✅ 已上线（shasum `2cc67e8a`，2026-12-20T10:24:55Z） | ✅ commit `13c8c9546775` | 点击反馈回弹改为逐帧弹簧（按下 K 3200 / ζ .85，松开 K 1600 / ζ .42，过冲 ~1%），高光核 opacity 跟着弹簧量走、不再靠 transition；大纲滚动区左右各留 4px（margin 0 -4px / padding 0 4px）避免胶囊过冲被裁；侧边栏 / 面板胶囊在指针进入带胶囊的弹出菜单（`data-ap-menuhost`）时让位淡出、离开或菜单关闭 180ms 后回弹（`enterMenu` / `leaveMenu` / `onDocOver` / `sync` 的 `elementFromPoint`） |
| 0.8.6 | ⏳ 已 stage 待 Approve（stage `306b28b4-5545-4c9e-8b89-2a0660e51725`，shasum `e563f11d`，2026-12-20T12:54:21Z） | ✅ commit `e4d6b1960c7c` | 菜单胶囊响应修复：`composerOwned()` 不再 `querySelectorAll("body *")` 全页扫描（只在 `.JZLxKW_card` 内查 `anchor-name`，75 元素 ~1ms，并修掉输入框有焦点时误判 composer 菜单永久 skip 的 bug）；`schedule()` 默认 80→16ms；`pointermove` / `pointerover` 记录指针坐标，`scan()` 新建胶囊时 `pointerItem(z)` 量条目矩形，指针已在条目上直接 `moveTo()`（不用再动鼠标）；实测菜单 69ms / 胶囊 91ms、146ms 不透明度到 1 |
| 0.8.7 | ⏳ 未发布（本地开发） | — | 设置弹窗导航胶囊裁剪层：`createSettingsCapsule` 把胶囊包进 `.ap-setClip`（`position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:0`）→ 弹簧缩放不再把 `overflow-y:auto` 的导航列表撑出滚动溢出 → 消除悬停最后一项时的右侧竖滚动条与离开回弹时的底部横滚动条（实测 scrollHeight 656 / scrollWidth 188 全程不变） |
| 0.8.8 | ⏳ 未发布（本地开发） | — | 设置弹窗导航胶囊不再被裁剪层切边：`[data-ap-setnav] .ap-sideCapsule{left:3px;width:calc(100% - 6px)}`（与侧边栏一致），删掉 JS 里写死的 `capsule.style.width`（attach / sync）→ 出现动画 0.7→1 过冲（k 峰值 ≈1.029，宽 187.34 < 188）不再被裁，圆角完整；scrollWidth 188、scrollHeight 656 不变 |
| 0.8.9 | ⏳ 未发布（本地开发） | — | 左下角账号菜单按钮玻璃胶囊 `createAccountCapsule`：悬停显示同款 `ap-outlineCapsule`（`data-ap-acglass`，260×44/12px 圆角，宿主 hover 底透明化），点击复用 `makeCapsulePress` 按压反馈；指针滑进账号菜单后自动移除（恢复 DSH 默认），菜单玻璃不变；`uiCapsule` 开关联动 |
| 0.8.10 | ⏳ 未发布（本地开发） | — | 「新会话」按钮玻璃胶囊：`createAccountCapsule` 选择器扩为 `button[aria-label="账号菜单"], button.kB3qhq_newSession`，悬停 256×38/12px 玻璃、`makeCapsulePress` 按压反馈、移走消失；`[data-ap-acglass]{overflow:visible}` 解除回弹裁剪，胶囊 `left:-1px` 盖住 1px 边框 |
| 0.8.11 | ⏳ 未发布（本地开发） | — | 侧边栏「收起侧边栏」按钮玻璃胶囊：`createAccountCapsule` 选择器加 `button[data-sidebar-toggle="true"]`（展开 28×28/8px、收起后 36×36/12px），悬停玻璃 + `makeCapsulePress` + 移走淡出，圆角 `border-radius:inherit` 跟随按钮 |
| 0.8.12 | ⏳ 未发布（本地开发） | — | 输入框与标题栏按钮玻璃胶囊：`createAccountCapsule` 的 BTN 选择器加入 `button.JZLxKW_add`（加号）、`button.SJRB_q_trigger`（权限）、`button.htuFrW_trigger`（模型）、`button.pn0E2q_trigger`（语音）、`button.JZLxKW_primary`（发送）、`button.kiGsTW_viewsMore`（更多会话视图）、`button[data-session-panel-toggle]`（显示会话面板）、`button[data-dsh-bottom-toggle]`（展开底部面板）、`button[data-context-menu-trigger][aria-label="更多操作"]`；这些按钮 `position:relative;isolation:isolate`，胶囊 `z-index:-1`、`border-radius:inherit`、`background-color:transparent!important`（acglass）；删掉「更多会话视图」旧静态 hover 玻璃规则 |
| 0.8.13 | ⏳ 未发布（本地开发） | — | 按钮胶囊补全：视图选项 / 添加工作区 / 打开右侧边栏（`data-sidebar-right-expand`）/ 语音录音态圆形按钮（`pn0E2q_roundButton`）/ 搜索会话（`Kjh-qa_searchButton`）/ 清除搜索（`Kjh-qa_clearButton`）；胶囊 `border-radius:inherit;corner-shape:inherit`（发送按钮正圆与 DSH 默认一致）；折叠按钮裸 svg `z-index:1` 不再被胶囊盖住；`createMenuCapsules` 放行 composer 内 `role="menu"`（模型 / 权限菜单都有玻璃胶囊，listbox 仍跳过） |
| 0.8.14 | ⏳ 未发布（本地开发） | — | 「+」指令列表胶囊：删掉 `createMenuCapsules` 的 `composerOwned()` 跳过逻辑，`role="listbox"` 也走 `ap-menuCapsule`（悬停弹簧 + 按压反馈 + 滚动 refresh）；高亮透明化补 `[aria-selected="true"]` / `[class*="_active"]`（`z8WDjq_active`）；复核折叠后的「打开侧边栏」「新建会话」按钮胶囊与按压正常 |
| 0.8.15 | ⏳ 未发布（本地开发） | — | 桌面端标题栏胶囊：`createAccountCapsule` 的 `BTN` 和账号胶囊 CSS 选择器补上 `button[data-sidebar-opener]` / `button.xoYuoq_iconButton`——macOS 桌面端折叠侧边栏后、红绿灯右侧的两个 28×28「打开侧边栏」「新建会话」按钮（`HeaderLeadingControls`，`shell.leading`）；同组再补右侧标题栏的 `button[data-dockkit-add-tab]`（新标签页）/ `button[data-dockkit-split-button]`（分栏）/ `button[data-sidebar-right-mode="fullscreen"]`（全屏）/ `button[data-sidebar-right-toggle="true"]`（收起右侧边栏）。`border-radius:inherit`（8px）+ 悬停玻璃 + 按压反馈 |
| 0.8.16 | ⏳ 未发布（本地开发） | — | 0.8.15 修复：右侧标题栏四个按钮（新标签页/分栏/全屏/收起右侧边栏）的 `> svg` z-index 规则只作用到最后一个选择器（前三个图标被玻璃板盖住）、opacity 规则漏了 `[data-ap-acglass]`（鼠标离开后胶囊仍 opacity:1）。给每个选择器补齐 `> svg` 与 `[data-ap-acglass]` |
| 0.8.17 | ⏳ 未发布（本地开发） | — | 右侧边栏「开始」页引导卡片胶囊：新增 `createGuideCapsules` + CSS（`.FlLRca_grid{position:relative;isolation:isolate}` / `.ap-guideCapsule` / `[data-ap-guidehost] .FlLRca_card > *{position:relative;z-index:2}`），每个 grid 一颗独立弹簧胶囊（悬停滑动、`makeCapsulePress` 按压、focus 显示、离开淡出）；分栏每 pane 各自一份互不干扰；`__internal.createGuideCapsules` |
| 0.8.18 | ⏳ 未发布（本地开发） | — | 修复引导卡片滑动时横向滚动条 / 页面上下抖（`.FlLRca_root:has([data-ap-guidehost]){overflow-x:hidden}`）；`uiCapsule` 打开时左侧边栏 `.PIRFFq_sidebarCol`（含 `[data-platform=darwin]` 高优先级规则）与输入框 `.JZLxKW_card` 改用胶囊同款液态玻璃底（渐变 + `backdrop-filter` + inset 高光，亮色主题单独一套）；更新 `uiCapsuleDesc` |
| 0.8.19 | ⏳ 未发布（本地开发） | — | 侧栏玻璃更透（深色 `.10`→`.055`、`.055/.012/.035`→`.030/.006/.018`、brightness 1.06→1.02；浅色 `.55/.48/.26/.34`→`.34/.28/.12/.19`、1.03→1.01，内高光减弱）；`uiCapsule` 下 `--dsw-alias-bg-base` 深色 `#151517`→`#1b1f27`、浅色 `#fff`→`#f3f6fa`，与液态玻璃更搭 |
| 0.8.20 | ⏳ 未发布（本地开发） | — | 画布配色改中性：深色 `--dsw-alias-bg-base` `#1b1f27`→`#1c1c1e`（去掉蓝色调），浅色 `#f3f6fa`→`#f5f5f7` |
| 0.8.21 | ⏳ 未发布（本地开发） | — | 输入框 `.JZLxKW_card` 的玻璃与侧边栏统一（同一套径向高光 + 三段渐变 + `blur(22px) saturate(180%) brightness(1.02)` + 四边 inset 高光 + 24px 内发光），白层比侧边栏再低一档（深 `.045/.024/.004/.014`，浅 `.28/.24/.10/.16`），保留 `0 1px 2px` 投影 |
| 0.8.22 | ⏳ 未发布（本地开发） | — | 深色 `--dsw-alias-bg-base` 改为 `rgb(32,33,35)` = `#202123`（用户指定）；浅色不变 |
| 0.8.23 | ⏳ 未发布（本地开发） | — | 深色 `--dsw-alias-bg-base` 再浅一档：`rgb(32,33,35)` → `rgb(38,39,42)`（`#26272a`） |
| 0.8.24 | ✅ 已上线（stage `36822e61-14fd-4fed-afcf-747ebcb2c69d`，shasum `e53b5377`，2026-12-20T16:52:29Z） | `8875c8dd`（记录 `92f11b48`） | 问题和回答下方操作条液态玻璃胶囊（`createActionCapsules`，每个 `.ZITbJG_actions` 独立一颗；按钮 z-index:1 不遮图标文字；host hover 底色中和）；回退弹窗选项 `.dsh-rewind-popover-option`、「提交反馈」分类标签 `.GSsNcq_chip` 同样有移动 + 按压 + 回弹胶囊 |

| 0.8.25 | ✅ 已上线（stage `3fa5421c-e849-4fe4-bf32-ba1a4a064357`，shasum `345b7cac`，2026-12-20T17:08:15Z） | `08dea282` | 输入框 `.JZLxKW_card` 玻璃分层重建：左上镜面径向高光 + 冷蓝反光 + 三段竖向渐变；box-shadow 十余层（顶亮线 / 内描边 / 底缘 / 内光 / 顶部内折射 / 触地影 / 厚度影）；新增 `::before` 1px 渐变边框（mask-composite:exclude，pointer-events:none，z-index:3）；`@property` 数字变量 `--ap-card-hi/focus/press/err` 驱动 hover / focus-within / active / aria-invalid / disabled 状态（focus 1.5px 蓝环+4px 光晕+26px 柔光；error 红环红边；disabled 降 blur + 边框淡出）；亮暗两套；prefers-reduced-transparency / reduced-motion / coarse & ≤700px & update:slow 降级。胶囊 `.ap-outlineCapsule` 加顶部径向反光、底部内折射影与 6px 14px -8px 外阴影 |
| 0.8.33 | ⏳ 已 stage 待 Approve（stage `901cbe2f-d31a-4978-bfd6-cfd308e79c7d`，shasum `ae2dc41c`，2026-12-21T04:48:13Z） | `79728b19c771` | 时间线刻度点击拦截 → glideTo（已加载直接滑；未加载 preloadTurn 后 120ms 轮询再滑；无 loader 回退原生 click）；别轮大纲卡顿两处：createActionCapsules scan 只对 :hover host 建 zone、paintArrow 箭头矩形按签名 / 250ms 节流 |
| 0.8.34 | ⏳ 已 stage 待 Approve（stage `1d716be3-cdbd-4ded-9815-3223ebc57f01`，shasum `7ba0e9cd`，2026-12-21T05:43:41Z） | `b9845e6b8e1d` | 大纲 glide 流畅性：两条 `:has()` 全文档样式重算改 JS 标记（`data-ap-panelon` / `data-ap-rail`），冷 A/B 大重算 9→4；新增落位守卫（90ms 静默后合成 wheel 停 DSH preserve，逐帧校回 PIN_GAP=8，2.6s 超时） |
| 0.8.35 | ⏳ 已 stage 待 Approve（stage `51ee0925-9ab1-4fa7-a2ab-a0efd60f0e6c`，shasum `28cc408f`，2026-12-21T05:50:57Z） | `c6d4f0dea0c1` | 模型菜单分组 sticky 标题被条目盖住：`[data-ap-menuitem]` 的 z-index:1 与 DSH heading 的 z-index:1 打平 → 补 `[data-ap-menuhost] [data-menu-group-heading]{z-index:2}` 恢复默认 |
| 0.8.32 | ⏳ 已 stage 待 Approve（stage `0c910389-a1bf-4e67-9805-ed031294f3fb`，shasum `2c52c902`，2026-12-21T04:12:46Z） | `ab3d4528273c` | 发送按钮液态玻璃：idle 圆形玻璃箭头 / 回答中云朵箭头 + conic 流光带 + 盘内光斑漂移（纯 CSS 辨状态：data-sending 或 > svg > rect）；亮色主题深色图标；reduced-motion / reduced-transparency 降级 |
| 0.8.31 | ⏳ 未发布（本地开发） | — | 胶囊跟手卡顿收尾：makeOutlineCapsule.moveTo 的行矩形测量推迟到 rAF（measureFrame），pointerover 不再强制同步样式重算；无缓存失效风险 |
| 0.8.30 | ⏳ 未发布（本地开发） | — | 左侧边栏玻璃更透（白层减薄）+ 更厚（24px blur / 1.5px 顶缘 / 底部回光 / 内外阴影） |
| 0.8.29 | ⏳ 未发布（本地开发） | — | 输入框玻璃撤暗底改更透；厚度靠 24px blur / 1.5px 顶缘亮线 / 底部回光 / 更深外阴影与内折射 |
| 0.8.28 | ⏳ 未发布（本地开发） | — | 侧栏液态玻璃更透（白层减薄、去 brightness）；输入框玻璃面加深；新增「输入框蓝色焦点环」开关（focusRing，data-ap-noring） |
| 0.8.27 | ⏳ 未发布（本地开发） | — | 胶囊移动卡顿：答案箭头 pointermove 的全文档 querySelectorAll 改为 hoverArrows Set 遍历；删掉 place()/rest() 每帧两次无用的 list.getBoundingClientRect() |
| 0.8.26 | ⏳ 未发布（本地开发） | — | 滚动性能：侧栏胶囊 sync 的 elementFromPoint 仅在存在 [data-ap-menuhost] 时执行；设置导航胶囊 sync、消息操作栏 / 引导卡胶囊 scan 合并为 120ms 节流；操作栏已有 zone 先比较元素身份，不变则跳过 getBoundingClientRect |

## 当前待办

- [x] PR #22412（Add yeziwen1017/dsh-scroll-response）已于 2026-12-11T16:26:13Z
      由维护者合并。收录文件实际路径为
      `data/plugins/yeziwen1017__dsh-scroll-response.yml`（注意是 `yeziwen1017__`，
      不是早期模板里的 `yeziwen__`），category ui，中英描述齐全。市场一般在合并后
      一天内自动收录，可在 DSH 插件市场搜索 `dsh-scroll-response` 验证。
      ⚠️ 若安装走 npm 解析，0.6.7 发布未满 24 小时可能解析不到，测试可写死
      `dsh-scroll-response@0.6.7`；市场走 GitHub 源码则不受此限。
| 0.8.36 | ⏳ 已 stage 待 Approve（stage `fbb9c6f6-4245-4890-bac6-627910b80f69`，shasum `f8dbdd59`，2026-12-21T05:57:52Z） | `40b177590a28` | 问题气泡（用户消息）改液态玻璃：沿用输入框卡片同套分层玻璃（radial+linear 底、blur(24px) saturate(190%)、内斜面/外厚度阴影、::before 1px 渐变描边），深浅主题两套，reduced-transparency 回退纯色 |
| 0.8.37 | ⏳ 已 stage 待 Approve（stage `d56bab9a-ed2c-4eab-ae3d-fe067df6184a`，shasum `5585788c`，2026-12-21T06:16:24Z） | `54017ecad4b1` | 输入框 `/` `@` 弹窗背景透明：`.JZLxKW_card` 的 backdrop-filter 成 backdrop root，卡片内 listbox 的 `.Osz1Ea_material` blur 失效 → 去掉卡片 backdrop-filter（深/浅/disabled/coarse 四处），弹窗 blur(40px) 恢复默认 |
| 0.8.38 | ✅ 随 0.8.39 一并上线（玻璃底衬修复并入 0.8.39 包） | ✅ 含于 commit `128ed59bafac` | 输入框液态玻璃上边缘过透：滚动时背后问答文字透进卡片与输入文字重叠 → `.JZLxKW_card` 背景最底层加近不透明玻璃底色（深 rgba(43,44,48,.94)→(37,38,42,.96) / 浅 rgba(250,250,252,.94)→(244,245,248,.96)），高光/冷色 radial/白层渐变/1px 描边/内斜面仍叠在上层保留玻璃感。A/B 像素验证背后文字对比 19.47→1.68（约 12× 抑制），自身文字可读性不变 |
| 0.8.39 | ⏳ 已 stage 待 Approve（stage `7490ee7b-2560-4d87-bd9b-64a78ad67e9e`，shasum `35b183f1`，2026-12-21T07:23:36Z） | ✅ commit `128ed59bafac` | 按 REVIEW-0.8.37.md 修生命周期漏洞（前提不影响功能）：严重×4（apply 守卫卡死 / 卸载完整 teardown / 会话切换清 pendingPin / shrinkAway 空指针+onDocOver 守卫）+ 中等（guide focused 守卫、menu·guide·action document 监听 dispose 解绑、makeOutlineCapsule·makeZoneCapsule 内部监听 dispose 接入 detach/drop、menu scan 补 capsule.isConnected）。CDP 验证：菜单/侧栏胶囊正常、6 轮开关无累积、移除 tree 后 hover 无异常、全程无报错 |
| 0.8.40 | ✅ 随 0.8.46 一并上线（并入 0.8.46 包） | ✅ 含于 commit `a56695f37063` | 发送按钮点击白光收敛：makeCapsulePress 加 intensity 增益（只缩放白光核+扩散环，弹簧不变），createAccountCapsule 对 .JZLxKW_primary 单独传 0.3，其余按钮保持 1（CDP：发送键光核峰值 0.3 / 加号键 1.0）。问题气泡玻璃底衬：气泡 background 最底层加近不透明底衬（深 rgba(48,49,53,.90)→(41,42,46,.93) / 浅 rgba(252,252,254,.90)→(245,246,249,.93)），不再单靠 backdrop-filter，blur 不合成的 webview 也读作可见玻璃面板；reduced-transparency 仍回退纯色。问题气泡「先灰后玻璃」修复：选择器由 [data-chat-flow-kind="user"] [data-message-bubble] 改为直接 html[data-ap-uiskin] [data-message-bubble]，覆盖 DSH 发送时先挂的乐观 pending 气泡（尚无 user flow-kind 祖先），玻璃首帧即在（CDP：pending 气泡首帧 glass=true、底色透明） |
| 0.8.41 | ✅ 随 0.8.46 一并上线（并入 0.8.46 包） | ✅ 含于 commit `a56695f37063` | 界面背景色可在设置自定义、即时生效：新增「深色/浅色主题背景色」两个 ColorField（色板+hex 输入+重置，设置→滚动响应→界面液态玻璃卡内）；动态 `<style id="ap-bg-tone">` 按主题重写画布底色变量 `--dsw-alias-bg-base`，store 变更即生效无需刷新，深浅规则并存切主题自动套用；默认深 #26272a / 浅 #f5f5f7，仅 uiCapsule 开启时生效。CDP：深色改 #3a2050 即时变色+写 localStorage、重置回 #26272a，浅色 #f5f5f7 正常 |
| 0.8.42 | ✅ 随 0.8.46 一并上线（并入 0.8.46 包） | ✅ 含于 commit `a56695f37063` | 设置页排版重构（纯呈现，配置项/键名/条件显隐/取值全不变）：5 张无标题卡按职责重组为 5 张带标题卡，顺序①滚动行为（模式/停靠/流式平滑跟尾+时长，合并原孤立小卡）②回到底部箭头（样式/透明度/出现动画/位移渐隐时长/箭头滚动时长）③时间线大纲（整组不变）④界面液态玻璃（总开关/焦点环/深浅背景色）⑤诊断。新增 Card 组件 + .ap-cardHead/.ap-cardTitle/.ap-cardDesc 标题带（13px 半粗标题+12px 说明+分隔线+略浅底），卡间距统一 .ap-card+.ap-card{margin-top:16px}（去内联 marginTop）。CDP：5 卡 5 标题带、各行归组无遗漏、标题带样式与 16px 间距正常 |
| 0.8.43 | ✅ 随 0.8.46 一并上线（并入 0.8.46 包） | ✅ 含于 commit `a56695f37063` | 默认背景色对齐 DSH 原生：bgDark/bgLight 默认改为空串「跟随 DSH」，setBgTone 与静态 CSS 兜底直通 DSH 原生变量 var(--dsw-static-neutral-bluish-950/00)（深 #151517 / 浅 #ffffff），定义级一致且跨 web/desktop 自适应；ColorField 加 nativeHex（探针解析原生变量供色板/hex 显示），重置回跟随；loadConfig 把旧默认 #26272a/#f5f5f7 迁移为跟随，自定义色保留。CDP：深 rgb(21,21,23)/浅 rgb(255,255,255) 与 DSH 原生逐像素一致，色板显示 #151517/#ffffff、默认态重置禁用 |
| 0.8.44 | ✅ 随 0.8.46 一并上线（并入 0.8.46 包） | ✅ 含于 commit `a56695f37063` | 输入框液态玻璃恢复「透得过去」：0.8.38 的近不透明底衬（.94/.96）把背后内容挡死成实心板，改回半透明底衬（深 rgba(43,44,48,.50)→(37,38,42,.58) / 浅 rgba(250,250,252,.48)→(244,245,248,.56)）+ 输入框本体加 backdrop-filter blur(24px) saturate(180%)，背后聊天文字模糊成柔和 wash（看得见但不与输入文字抢可读性），输入文字上层保持清晰。关键：backdrop-filter 必须在本体（::after 伪元素层实测不取样页面）；本体成 backdrop root 不影响子级菜单（玻璃来自 ap-menuCapsule 滑动胶囊，面板透明）。reduced-transparency 仍回退纯色。CDP：背后原始文字亮度方差~55→玻璃后~3，证明模糊生效 |
| 0.8.45 | ✅ 随 0.8.46 一并上线（并入 0.8.46 包） | ✅ 含于 commit `a56695f37063` | 输入框背后文本终于能透出来：根因是 DSH 的 .kiGsTW_composerSeat 一条不透明渐隐（transparent 0 → var(--dsw-alias-bg-base) 36px）盖在玻璃卡片下面，backdrop-filter 只采样到平色。给 [data-composer-seat] 覆盖同款渐变但透明段拉长到卡片区（calc(100% - 30px)），只在最底 ~30px（dock+padding）保留遮盖。CDP：覆盖前玻璃面板方差 0.2–0.9（平），覆盖后 3.6–5.4（可见 blur 文本 wash），条纹探针 17.6–36.8 证明采样正常 |
| 0.8.46 | ⏳ 已 stage 待 Approve（stage `2f72b79d-017c-4a08-8b82-dca4a3e2f993`，shasum `a56ea5aa`） | ✅ commit `a56695f37063` | 输入框再透一档 + 问题气泡对齐：输入框底衬深 .50/.58→.34/.42、浅 .48/.56→.34/.42；问题气泡底衬 .90/.93→.34/.42、高光层与 backdrop-filter 统一为 blur(24px) saturate(180%)。验证：两者 computed background 底层同为 linear-gradient(rgba(43,44,48,.34), rgba(37,38,42,.42))、backdrop 同为 blur(24px) saturate(1.8) |
| 0.8.47 | ✅ 随 0.8.54 一并上线（含于 0.8.54 包） | ✅ 含于 commit `6ebfe4a82ef0` | 头部图标行 + 输入框按钮行加滑动玻璃胶囊（复用 makeZoneCapsule K520/C31 弹簧）：createActionCapsules 新增两个 zone（.kiGsTW_titleRow 的 headerUtilities/headerCorner 按钮、.JZLxKW_row 除主发送外的所有 button），插件新加按钮靠 MutationObserver 自动覆盖；主发送键继续走 account 胶囊、行胶囊遇非 item 让位；行内 hover 背景透明。CDP：composer 与头部 5 按钮 rect 逐一跟随、opacity 1、旧 acg 0；注入按钮 64x28 自动跟随；滑动采样 437→486→534→564→580→587→585→582→581→580 有过冲 |
| 0.8.48 | ✅ 随 0.8.54 一并上线（含于 0.8.54 包） | ✅ 含于 commit `6ebfe4a82ef0` | 修行胶囊真实鼠标滑动无弹性 + 加号不圆：根因 point() 在按钮间裸空隙（e.target 为行容器、hit 空）也淡出胶囊，下一按钮 moveTo 当首次出现 rest() 瞬移不跑弹簧。改为仅当落在非目标按钮（t.closest("button") 非空，如发送键）才淡出，裸空隙保持点亮 → 扫过空隙不淡出、落下一按钮走 K520/C31 弹簧；头部行 item 由 :is(headerUtilities,headerCorner) button 放宽为 button 覆盖整行。CDP 真实鼠标逐像素采样：composer opacity 全程 1、x 8→48→106→255→309 拉伸 1.16 过冲回稳（108.56→106）；头部 4 按钮 250→287→323→349 同样过冲；加号落定 999px/32×32/scale1 正圆 |
| 0.8.49 | ✅ 随 0.8.54 一并上线（含于 0.8.54 包） | ✅ 含于 commit `6ebfe4a82ef0` | 输入框按钮回归按图标形状的玻璃 + 弹窗保持 DSH 默认：行胶囊在圆形「+」与圆角矩形键间滑动会把圆拉成圆角矩形、鼠标移开边缘出现 backdrop-filter 暗弯月，违背「形状跟 DSH 图标一致」。把 .JZLxKW_row 从 createActionCapsules SPECS 移除、closestBtn 排除改为仅 .kiGsTW_titleRow → 输入框各键用自己的 account 胶囊（inset0/radius inherit，「+」永远正圆、无拉伸无暗边、移开 opacity0 干净淡出）；头部行保留滑动。createMenuCapsules 加 composerOwned（「+」列表在 .JZLxKW_card 内、模型/权限菜单 anchor 落在卡片触发键）→ composer 弹窗不加玻璃胶囊恢复 DSH 默认（撤回 0.8.14）。CDP：「+」account rect 与按钮逐像素一致 999px/opacity1、rowCaps0；移开 acg 移除 opacity0；「+」弹窗 menuhost null/caps0；头部行 rowHost1/opacity1 |
| 0.8.50 | ✅ 随 0.8.54 一并上线（含于 0.8.54 包） | ✅ 含于 commit `6ebfe4a82ef0` | 输入框行恢复滑动胶囊（撤销 0.8.49 的逐按钮回退）：.JZLxKW_row 重回 createActionCapsules SPECS、closestBtn 再排除 .JZLxKW_row/.kiGsTW_titleRow；makeZoneCapsule 加 targetOf()+round 模型——圆角 ≥ 短边 45% 的目标（32×32「+」）按 min(w,h) 正圆居中（w=h=直径）、离开宽胶囊先同心收圆再单直径弹簧、paint() 各向同性拉伸（sqrt(vx²+vy²)）、refresh 走 targetOf → 滑动全程正圆；胶囊所在键挂 data-ap-capon，CSS 保持 background-color:transparent!important → 指针在空隙时不再露出「+」的 rgb(53,54,56) 圆底（黑块）。弹窗：删 composerOwned 跳过（「+」列表/模型/权限菜单恢复悬停滑动胶囊）；`.JZLxKW_card:has([role="listbox"]){backdrop-filter:none}` 临时撤卡片 blur 让 listbox 的 blur(40px) 重新采样页面、关弹窗自动恢复。CDP：滑到 + 时 w==h（32.5→35.6→33.5→32.3→32）、sx==sy、999px、落定 32×32；空隙 add bg transparent、capon 1、胶囊 opacity1；弹窗 card BF none / material blur(40px) saturate(1.5) / 菜单胶囊 [300,347,371,34] r12；Esc 后 card blur 恢复 |
| 0.8.51 | ✅ 随 0.8.54 一并上线（含于 0.8.54 包） | ✅ 含于 commit `6ebfe4a82ef0` | 修 0.8.50 三处反馈：targetOf 圆判定加「近似正方形」条件（`r >= side*0.45 && Math.max(W,H) <= side*1.2`）——81×24 半径 999px 的「记忆·智能」不再被误判成圆而缩成 24×24（玻璃恢复 81×24）；读取并设置 `corner-shape`（`capsule.style.setProperty('corner-shape', t.cs)`，圆目标强制 round）——之前继承 superellipse(1.5) 使 32×32 + 999px 渲染为 squircle，现在与「+」按钮一致（computed superellipse(1)=round）为正圆；删掉 moveTo 里的硬 collapse（min(w,h) 瞬跳）→ 宽高弹簧自然过渡，记忆智能→识图 w 84.8→71.6→60.4→60 无 w≈h 帧（不再中途变圆），恢复原有弹性。CDP：mem cap 81×24 op1、+ cap 32×32 corner 同按钮、bg transparent、截图对比正圆；sweep 无 w<=h+2 帧 |
| 0.8.52 | ✅ 随 0.8.54 一并上线（含于 0.8.54 包） | ✅ 含于 commit `6ebfe4a82ef0` | 「记忆·智能」悬停无液态玻璃：根因 dsh-mem 给 .dsh-mem-flow 自带不透明 background-image（linear-gradient 深底 + 旋转 conic-gradient 流光）与蓝色 box-shadow，按钮 z-index:1 盖住 z-index:0 的胶囊；旧规则只清 background-color。加 `[data-ap-rowhost] button[data-ap-capon]{background-image:none!important}`。CDP：悬停后 data-ap-capon=1、backgroundImage none、bg rgba(0,0,0,0)、胶囊 81×24 opacity 1；截图对比出现边缘提亮/玻璃底 |
| 0.8.53 | ✅ 随 0.8.54 一并上线（含于 0.8.54 包） | ✅ 含于 commit `6ebfe4a82ef0` | 输入框行大空隙改「淡出→淡入」：SPECS .JZLxKW_row 加 `far:true`，createActionCapsules 加 `FAR_GAP=24`；point() 在空隙里量指针到当前按钮 rect 的距离 >24 → z.cap.fade()（opacity .14s 过渡淡出），进入下一按钮 moveTo 的 !on 分支直接落位 opacity1（淡入），不再滑动；12px 窄空隙不会触发、弹性滑动保留。CDP 实测：记忆→识图 opacity 1→0→1 且 x 只有 617/923 两值（无中间帧）；识图→模型 opacity 全程1、x 20 个中间值 923→998；反向 模型→识图→记忆 先滑到识图、518ms 淡出、1494ms 在 x=617 淡入 |
| 0.8.54 | ⏳ 已 stage 待 Approve（stage `ddef7bda-8246-4850-b46c-a82fa5451dc7`，shasum `ea99d044`，2026-12-22T00:19:30Z） | ✅ commit `6ebfe4a82ef0` | 代码审查全部修复：S1 箭头/滚动容器监听器改用 AbortController 统一卸载（disarmArrowHooks/disarmScrollerHooks，dispose 时 abort + disconnect ResizeObserver）；M1 modeChanged 加 cancelRestore()、两阶段 tick 守卫改 mode !== "pin"；M2 DIAG_TAG = BUILD（原硬编码 0.7.7）；M3 makeZoneCapsule.refresh 补 br/cs 比较；M4 cleanup 逐项 safe() try/catch + finally 复位 __DSH_ANSWER_PIN__；L1 makeCapsulePress 加 dispose() 三处调用；L2 diag 全局句柄 install/clear；L3 Seg role=radiogroup/radio aria-checked；L4 scripts/selfcheck.mjs。node --check + selfcheck 20 项全绿 |
