# 0.9.10 测试报告

- 版本：`dsh-scroll-response@0.9.10`（`lib/client.js` BUILD `0.9.10`）
- 平台：macOS，DSH 桌面版 Web 界面 `http://127.0.0.1:51066`
- 测试配置：`{"enabled":true,"mode":"pin","target":"answer","smooth":true,"smoothMs":180}`
- 自动化：`scripts/selfcheck.mjs`（Electron 内置 Node 运行）+ `node --check lib/client.js`

## 1. 本轮问题（0.9.9 的副作用）

用户反馈：0.9.9 之后结构行插入时不再「二次滑行 / 抖动」了，但变成了生硬跳变——问题行直接闪到上方，没有过渡，也没有给下方新出现的分析/过程行留出视觉上平滑的让位空间；希望像原生 DSH 那样顺滑，问题是移动要有过渡。

根因：0.9.9 用静默窗（`STREAM_STRUCT_QUIET_MS = 280`）让结构插入的那一次 DSH `scrollTop` 跳变**完全不缓冲**（`followEligible()` 在窗口内 false → `stopVisual()` 直接归零）。于是结构插入的 `+45 / +41 / +84px` 与正文增量一样是硬跳，只是不再叠加一段二次滑行。

## 2. 修复（0.9.10）

`lib/client.js` → `createStreamEngine`：

- 新增 `STREAM_STRUCT_BOOST_MS = 320`、`structuralBoostUntil`：结构节点插入后短暂抬高 cushion 上限（不是关闭）。
- 新 helper `structuralCap()`：`Math.min(360, Math.round(bound.clientHeight * 0.5))`（测试视口 `clientHeight = 703` → 352）。
- `maxLag()`：`if (t < structuralBoostUntil) return Math.max(baseCap, structuralCap());`（原 0.9.9 boost 上限 320 改为 `structuralCap()`）。
- `consume()`：delta 允许上限在 boost 窗内为 `max(clientHeight * 0.35, structuralCap())`（超过则照旧 `stopVisual()` 交还 DSH），窗口内整段结构跳变用 `translateY` 缓冲平滑吸收；窗口外的大 delta 保持原样。
- 0.9.9 的 `structuralUntil` 静默窗被移除：0.9.10 不再让 `followEligible()` 在结构插入后返回 false（`grep structuralUntil` = 0），只保留 `structuralBoostUntil` 做上限放宽；`onStructuralMutations` 命中插入/移除 `[data-chat-flow-kind]` 或 `[data-chat-running]` 时置 `structuralBoostUntil = now() + 320`。
- 不动 `scrollTop`、不加 padding、不改布局、不加 trap；衰减仍走既有两段指数（`smoothMs` 控制），结束后 transform 归零；不写 scrollTop。

## 3. 自动化（selfcheck 全部通过）

新增两项行为测试：

- `big structural jump is cushioned within the boosted ceiling`：结构插入后 280px 跳变在 boost 窗内 `flow` transform > 1 且 ≤ 360，且无插件 scrollTop 写入；
- `plain large jump outside a structural window stays native (no cushion)`：窗口外同样的 280px 跳变 `flow` transform = 0（交还 DSH 原生）。
- 既有 0.9.9 测试 2b（结构窗内不缓冲）替换为 0.9.10 的「结构插入被平滑缓冲」断言；实测新增/替换结果：`structural insert jump is cushioned smoothly (boosted ceiling), not snapped`、`after structural glide settles, text growth cushions within the normal band`、`big structural jump is cushioned within the boosted ceiling`、`plain large jump outside a structural window stays native (no cushion)`；其余 10 余项行为测试（侧栏、折叠、回开头、失败落底、qianwen、窄化）全部继续通过。

## 4. 真实页面验证（0.9.10，51066）

重载页面（确认 host 提供 `BUILD = "0.9.10"` 且 bundle 含 `structuralCap`），记录器每 rAF 采样 `scrollTop` / `floor` / `flow` 计算 transform / running / marker，发送「请用约1200字说明极光与地磁暴的关系，分6个小节。直接输出。」：

- 采样 554 帧；`maxTy = 84px`。
- 发送问题后：`+45px` → `ty = 45`（平滑衰减）；`+41px` → `ty = 41`；之后 `+84px` → `ty = 84`（均为 0.9.9 下 ty=0 的硬跳）。
- 后续正文 `+25px` 增量：`ty = 8px`（baseCap，由最后一行到 running 条的空隙决定）持续缓冲；无反向 scroll。
- 结束 `run = false`、`marker = false`、`ty = 0`，落点 `top = 7720`（短答 clamp 到自然底部，无跳变）。
- 全程无插件写 `scrollTop`（`ownScrolls = 0`），无 trap、无 padding 修改。

## 5. 已知边界 / 未覆盖

- `+875px` 级别的超大结构跳变仍交还 DSH 原生（超过 `structuralCap` 352px），本轮未观察到用户抱怨的那类小步结构行以外的场景异常。
- 长答结束的回开头滑行未在本轮（短答）现场重测；0.9.7 实测过 `top=194`、答案行距顶 8px。
- 侧边栏开合 / 思考折叠点击 / 会话切换在本轮未重新点测，沿用 0.9.8/0.9.9 的自检与实测结论。

## 6. 恢复测试环境

- 测试后清理 51066 的 `localStorage['dsh-scroll-response.config']` 与 `dsh-scroll-response.diag`，重载页面恢复 DSH 默认。
- 测试期间在会话中发送的几轮试聊（极光等）未删除。
