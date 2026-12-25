# 0.9.9 测试报告

- 版本：`dsh-scroll-response@0.9.9`（`lib/client.js` BUILD `0.9.9`）
- 平台：macOS，DSH 桌面版 Web 界面 `http://127.0.0.1:51066`
- 测试配置：`{"mode":"pin","smooth":true,"smoothMs":180}`（其余默认）
- 自动化：`scripts/selfcheck.mjs`（Electron 内置 Node 运行）+ `node --check lib/client.js`

## 1. 本轮问题与根因

用户反馈（m13699）：发送问题后问题行出现时有过渡动画（正常），但随后模型的分析/过程行出现在下方时，画面会**再次从下到上滑动**、发生抖动；原生 DSH 在这两处都只做一次自然的跳变，不会抖。

真实流式取证（同一页面、同一配置，记录每个 `scroll` / `scrollTop` / 计算后的 `flow` transform / MutationObserver）：

| t (ms) | 事件 | scrollTop | flow transform |
| --- | --- | --- | --- |
| 819 | 插入 `runningEl`（`tnXGgG_running`） | — | 0 |
| 880 | scroll +45 | 14854 | **28**（旧：被加了缓冲） |
| 1313–1364 | 插入 flowItem: context / user | — | — |
| 1366 | scroll +41 | 14895 | **8**（旧：被加了缓冲） |
| 3094 / 3491 | 插入 flowItem: assistant-step | — | — |
| 3518 | scroll +41 | 14936 | **8**（旧：被加了缓冲） |
| 3785 / 3972 | 正文流式增长 scroll | 14949 / 14988 | 8（正常缓冲） |
| 4232 | 插入 turn-tail，running 结束 | 15009 | 0 |

根因：`createStreamEngine` 把**结构插入**（新的 `[data-chat-flow-kind]` 行、`[data-chat-running]` 状态条）引发的 DSH 原生 `scrollTop` 跳变也当成正文流式增量来加 `translateY` 缓冲，于是 DSH 的一次原生跳变之后又叠了一段 270ms 左右的视觉滑行，看起来像「第二次从下往上滑」。正文逐字增长产生的 scroll 才是需要缓冲的。

## 2. 修复（0.9.9）

`lib/client.js` → `createStreamEngine`：

- 新增常量 `STREAM_STRUCT_QUIET_MS = 280`，helper `isStructuralNode(node)`：元素匹配 `[data-chat-flow-kind]` / `[data-chat-running]`，或其后代包含二者之一。
- 新增 `structuralUntil` 与 engine 自己的 `MutationObserver`（`attach` 时 `observe(s, { childList: true, subtree: true })`，`detach` 时断开）。观测到结构节点插入/移除时 `structuralUntil = now() + 280`。
- `followEligible()` 增加 `if (now() < structuralUntil) return false;`。窗口内的 scroll 不产生新缓冲（`consume` → 非 eligible → 清残留）；窗口过后的正文增量照常缓冲。
- 不影响：回合结束 `onTurnEnd` → `quinticEase` 回开头（不看 `followEligible`/`structuralUntil`）、qianwen 固定、侧边栏/折叠让位、失败回合落底。

## 3. 自动化

`scripts/selfcheck.mjs`：**全部通过**（静态不变量 + 11 项行为测试，本轮新增第 2b 项）。

- 新增 mock：`MutationObserver` 类记录 `cb` 并支持手动触发；`disconnect()` 清掉 cb。
- 新增行为测试 `structural insertions are left to DSH (no cushion) while later text growth is cushioned`：
  - 触发 `childList` 加入 `data-chat-flow-kind` 节点 → 280ms 窗口内写入 scrollTop → `flow` transform 仍为 `0`；
  - `step(400)` 后再写入正文增量 → transform `> 0.5`；
  - 全程 `sObj.writes` 无插件 `scrollTop` 写。

## 4. 真实页面验证（0.9.9，51066）

脚本重载页面后注入记录器（rAF 逐帧记录 `scrollTop`、`max`、`flow` 计算 transform、running 数，MutationObserver 记录结构变化），发送「请写一篇约400字的极光成因科普短文，分3个小节」。

- 采样帧数 1108，`maxTrans = 8px`。
- 结构插入后的 scroll：`909`（runningEl 后）、`1703`（context/user 后）、`4051`（assistant-step 后）→ **transform 均为 0**（不再叠加滑行）。
- 正文增长 scroll：`4357` 起（+25px/次）→ **transform 8px**，说明平滑缓冲继续生效。
- 全过程无反向 scroll（`top` 单调增加到 `max`）。
- 回合结束：本次答案较短（307px 高），`pinTargetFor` 目标被 clamp 到自然底部（`top = max`，无可见回跳，符合既有设计）；短答/max 场景的 pin 为 no-op，长答 glide 由 selfcheck 的 quintic / end-of-turn 用例覆盖。
- 诊断：`ownScrolls = 0`（流式过程中插件不写 `scrollTop`）。

## 5. 已知边界 / 未覆盖

- 本轮真实测试中答案高度不足以把答案顶到视口顶（`pinTargetFor` clamp 到 floor），所以没有现场观察到「长答结束回开头」的 glide；0.9.7 实测过（`top=194`，答案行距顶 8px），本轮未重测。
- 结构节点插入后 280ms 的窗口是经验值（实测 DSH 结构插入→其跟随 scroll 的延迟在 2–60ms 内，正文开始通常 >300ms 后）；若正文在 280ms 内就开始增长，首帧不缓冲、后续恢复缓冲（不会卡住）。
- 侧边栏 / 折叠点击在 0.9.8 已实测，本轮未重复。

## 6. 恢复测试环境

- 已移除测试用 `localStorage['dsh-scroll-response.config']` 与 `dsh-scroll-response.diag`（51066）；测试期间在会话中追加的几轮试聊（黑洞/月亮/极光）未删除。
