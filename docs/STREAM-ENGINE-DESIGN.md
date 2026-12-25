# 流式平滑跟尾与回开头 — 设计（0.9.7 → 0.9.8）

> 实现：`lib/client.js` 0.9.8。`createStreamEngine`（:3943）、`createController`（:4494）、`pinTargetFor`（:3777）、`computeHoldAnchor`（:3904）、`isFoldMotionActive`（:3920）。

## 0. 失败版本留下的三条教训

1. **0.9.4 删功能删过头**：删「切换定位」时把流式平滑跟尾、结束回开头一起删掉了，`smooth` 开关变成空壳。
2. **0.9.6 自己写 `scrollTop` 与 DSH 抢方向盘**：用 `scrollTop` setter 拦截 + 底部 padding + 每帧追 floor，仓库里出现两套滚动状态机，于是侧栏开合、思考折叠、会话切换时被插件抢写，出现向上跳/回弹。
3. **同一瞬间既画 transform 又写 `scrollTop`**：两个位置互相追，DSH 的 `ScrollFollow`（`followTail` / `toBottom`）和插件都在写，就会抖。

结论：**流式阶段 DSH 仍然拥有 `scrollTop` 与排版；插件只在 DSH 自己的跟尾写入之上叠一层"视觉缓冲"，不抢写、不拦截、不改布局。**

## 1. 职责边界

| 职责 | 归属 |
| --- | --- |
| 滚动位置 `scrollTop`、是否贴底、跟尾意图、分页 | **DSH** |
| DOM 排版 / 行高 / 文本重排 | **DSH** |
| 侧边栏开合（宽度变化） | **DSH** |
| 思考过程 / 工具折叠（`data-input-fold`、`data-chat-motion`） | **DSH** |
| 会话切换（`data-conversation-session`） | **DSH** |
| 流式跟尾时的"视觉缓冲"（已到达的文字看起来在缓慢上滑） | 插件（仅当开关打开） |
| 回合结束：`回开头` 模式回到选定开头 / 失败回合落到自然底部 | 插件（仅当开关打开且未被用户打断） |
| `固定开头` 模式：流式时把锚点钉在顶部 | 插件（仅此模式） |
| `DSH默认` 模式 | 插件完全不碰滚动 |

插件**不**：劫持/改写 `scrollTop` 属性或原型、添加底部 padding、修改任何元素高度、修改 DSH 的 `data-*` 状态、在流式阶段主动写 `scrollTop`。

## 2. 三种模式

| `mode` | 流式期间 | 回合结束 | 用户主动滚动/点击箭头/大纲 |
| --- | --- | --- | --- |
| `pin` 回开头 | DSH 原生跟尾；若 `smooth` 开着，叠加视觉缓冲 | 未被打断 → 缓动回 `target`（答案开头 / 本轮问题）；失败回合 → 落到自然底部（输入框上方） | 立刻清理缓冲并交还 DSH；本轮不再拉回 |
| `qianwen` 固定开头 | 把选定锚点保持在视口顶部（纯 `scrollTop` 缓动） | 留在原位 | 同上，松开不再拽回 |
| `off` DSH默认 | 零写入、零 transform | 不动作 | 完全 DSH 原生 |

`smooth` 开关只影响流式阶段的缓冲（`pin` 的视觉缓冲、`qianwen` 的缓动）；**不影响 `pin` 结束时是否回到开头**——那是 `mode` 决定的。

## 3. 平滑跟尾：WAAPI 视觉缓冲（不写 `scrollTop`）

平时 DSH 的 `ScrollFollow` 在内容长高后把 `scrollTop` 写到新底部（一帧跳若干 px）。插件的做法：

1. 每当 DSH 的一次写入让 `scrollTop` 前进 `delta`（`scroll` 事件、`delta > 0`）：给 `[data-chat-flow]` 启动一个 WAAPI 动画 `translateY(offset) → 0`，`offset += delta` 并被上限截住。
2. 同时给 `[data-chat-running]`（底部"正在思考/工具调用"状态条）加一个**完全相反**的 `translateY` 动画，使状态条看起来像素级固定不动。
3. 视觉上：流式文本的底边比 `scrollTop` 的真实底部低 `offset` px，于是"已输出的内容"看起来是缓慢上滑的，而不是一跳一跳；而真正的 `scrollTop`、`scrollHeight`、DSH 的跟尾逻辑都没被改。

- 动画：指数衰减 `exp(-3t/smoothMs)`，`smoothMs` 40–600ms（默认 180）。
- 上限 `maxLag()`：量出「最后一行的底边」到「`[data-chat-running]` 顶边」之间的空隙，`cap = min(28, max(10, clientHeight*4%))`，再与 `floor(gap × 0.7)` 取小（空隙 < 8 时 cap=4），**保证最后一行永远在状态条 / 输入框上方**，与 DSH 默认的底边位置一致，不会钻到输入框后面。每 250ms 重测一次。
- 回落：`scroll` 事件 `delta < 0` 或 `delta > clientHeight × 0.35`（DSH 大跳 / 翻页）→ 立即停止缓冲并释放 transform。
- 环境：`prefers-reduced-motion` → 不做动画；不支持 WAAPI 的浏览器退回到 rAF 驱动 `pending` 的指数衰减（仍然只改 transform）。

## 4. 什么情况下立刻让位

| 事件 | 处理 |
| --- | --- |
| 用户滚轮 / 触摸 / 方向键 / PageUp/Down 等（`isTrusted`） | `quietUntil = now+600ms`，停止缓冲/滑行/守卫，`markDetached("gesture")`，本轮不再自动拉回 |
| 聊天区内任意指针按下 | `quietUntil = now+800ms`，停止缓冲/滑行/守卫（不算打断，可继续） |
| 宽度变化（侧边栏开合，`ResizeObserver` 看到 `clientWidth` 变） | `quietUntil = now+600ms`，立刻清 transform（不残留），**完全由 DSH 原生负责重排与贴底** |
| 折叠/展开（`[data-input-fold]`，或 flow 内非空的 `[data-chat-motion]`） | 立刻停止缓冲、清 transform，交给 DSH |
| 切换会话（`data-conversation-session` 变 / scroller 变） | 清 transform、解除绑定；给 1200ms 的 `sessionSwitchUntil` 静默期 |
| 点大纲 / 箭头跳转 | `handoffStart()` → 停止引擎并 `markDetached`，由 DSH/原有 `animateScroll` 接管 |
| 非用户合成事件（`isTrusted === false`） | 一律忽略（避免旧脚本的合成滚轮误触发让位） |

## 5. 结束回开头（`pin`）

- `controller` 看到 `data-chat-running` 由有到无（`runEnd`）→ `engine.onTurnEnd()`。
- 若 `mode === "pin"`、未 detach、转场中未被打断：
  - `target = pinTargetFor(scroller, cfg).top`（「答案开头」= 本轮最后一个可见 assistant 的 `response` 行顶 - `PIN_GAP(8)`；「本轮问题」= 问题行顶；长问题 > 45% 视口时让答案开头落在 40% 高度处）。失败回合（`turnFailed`）→ 落到自然底部。
  - 缓动 `quinticEase(t) = 6t^5 - 15t^4 + 10t^3`（起止速度都为 0，没有 easeOut 的"第一帧暴冲"）。
  - 时长 `clamp(260, 560, 240 + dist*0.08)` ms（距离越远越久，但有上下限）。
  - 落点后 `STREAM_PIN_GUARD_MS = 650` 的"向下反弹守卫"：只修正 DSH 又把位置拉向底部（`dev < -3`）的情况，每 70ms 最多 5 次；不阻止用户。
- `target === "question"` 时以问题行顶对齐 `PIN_GAP`。

## 6. 固定开头（`qianwen`）

流式期间 `holdTick` 用 `computeHoldAnchor` 把锚点维持在视口顶部（每秒跟一次小步缓动），用户滚动超过 `STREAM_DETACH_PX = 48` 就 `markDetached` 停手并保持原位；回合结束**不**回到开头。

## 7. 与旧版的接口兼容

- 保留 `__internal` 的 `createStreamEngine` / `createController`，旧导出 (`pinToAnswerStart`, `atTail`) 仍在。
- 删除了 `createSmoother`（旧平滑器）以及 `rememberLeaving` / `armRestore` / `restoreStep` / `restoreTwoStage` 等会话恢复链（由 DSH 负责）。`scripts/selfcheck.mjs` 的 `deadSymbols` 会拦截这些名字复活。
- `dropCompensation`、`handoffStart`、`noteOurScrollWrite` 等外部调用点保留语义。

## 8. 参数一览

| 常量 | 值 | 含义 |
| --- | --- | --- |
| `STREAM_PIN_GUARD_MS` | 650 ms | 回开头落点后的向下反弹守卫时长 |
| `STREAM_DETACH_PX` | 48 px | 用户/外部滚动超过该值视为离开并拆离 |
| `SMOOTH_MIN_MS` / `SMOOTH_MAX_MS` | 40 / 600 ms | `smoothMs` 可调范围 |
| `SMOOTH_REST` | 0.3 px | 指数衰减小到该值即视为归零 |
| `maxLag baseCap` | min(28, max(10, clientHeight × 4%)) px | 视觉缓冲上限 |
| `PIN_GAP` | 8 px | 回开头落点行顶距视口顶 |
| `PIN_ANIM_MS` | 360 ms | 箭头/大纲用旧动画时长（与回开头缓动无关） |

## 0.9.9 补丁：结构插入静默窗

- `createStreamEngine` 的 scroller 级 `MutationObserver` 监听 `childList`（subtree），插入/移除 `[data-chat-flow-kind]` 或 `[data-chat-running]` 元素时置 `structuralUntil = now() + STREAM_STRUCT_QUIET_MS(280)`；`followEligible()` 在窗口内返回 false，所以 DSH 的原生结构跳变不会被叠上 `translateY` 缓冲（不出现第二次滑行）。窗口后正文增长照常缓冲。

## 0.9.10 补丁：结构插入的短暂 boost 缓冲

- 0.9.9 的静默窗让结构插入生硬；0.9.10 新增 `STREAM_STRUCT_BOOST_MS = 320` 与 `structuralBoostUntil`，`structuralCap() = Math.min(360, Math.round(bound.clientHeight * 0.5))`。
- boost 窗内 `maxLag()` 取 `max(baseCap, structuralCap())`；`consume()` 的允许 delta 上限在窗内为 `max(clientHeight * 0.35, structuralCap())`，让 DSH 插入结构行（running 条、新的 flow 行）产生的那一次原生 scrollTop 跳变（实测 +45 / +41 / +84 px）也由 translateY 缓冲吸收并平滑衰减；超过上限的大跳变仍交还 DSH。
- 仍然不写 scrollTop、不加 padding、不改布局、不装 trap；正文增量的 baseCap 不变（min(28, max(10, clientHeight * 4%))）。
