# 0.9.8 测试报告

- 版本：`dsh-scroll-response@0.9.8`（`lib/client.js` BUILD `0.9.8`）
- 测试环境：macOS，DSH 桌面版 Web 界面 `http://127.0.0.1:58236`，模型 `Kimi-K3.2-Flash`（推理等级 High）
- 测试配置：`{"enabled":true,"mode":"pin","target":"answer","smooth":true,"smoothMs":160}`
- 自动化：`scripts/selfcheck.mjs`（Electron 内置 Node 运行）+ `node --check lib/client.js`

## 1. 总览

| 检查 | 结果 |
| --- | --- |
| `scripts/selfcheck.mjs` | **48 项 ok，0 失败**（静态不变量 38 + 行为测试 10） |
| `node --check lib/client.js` | 通过 |
| 真实流式（长答，0.9.7 同引擎） | 结束后 `top=194`，答案首行距视口顶 8px = `PIN_GAP` ✔ |
| 真实流式（短答，0.9.8） | 4086 帧采样，流式中 2303 帧 `running`，其中 176 帧有视觉缓冲，`maxTy=28px` ✔ |
| 真实流式中开合侧边栏（0.9.8） | 点击「收起侧边栏」后 80/80 帧 `ty=0` 且 `top==max`，位置只由 DSH 跟随，无插件写入 ✔ |
| 真实失败回合（429 限流，0.9.8） | 结束后停在自然底部 `top==max==14013`（输入框上方），没有被拉回开头 ✔ |
| 真实折叠点击（0.9.8） | `已注入上下文` 折叠展开：`top/max` 13980→14013 由 DSH 跟随，`ty=0`，无插件写入 ✔ |

## 2. 针对出现过的问题逐项回归

| # | 曾经的问题 | 根因（旧版） | 现在怎么做 | 验证 | 结果 |
| --- | --- | --- | --- | --- | --- |
| 1 | 平滑输出没了（0.9.4） | 删「切换定位」时把平滑跟尾、回开头一起删了 | 新的 `createStreamEngine` 重新实现缓冲 + 回开头；`smooth:true` 默认 | 真实流式采样：0.9.8 极光短答 `tyNZ=176/2303`、`maxTy=28`；0.9.8 第 2、3 轮也各自采到 `tyNZ=16/19`、`maxTy=8` | 通过 |
| 2 | 回开头不在/卡顿（0.9.4） | 旧 `easeOut` 首帧速度 3 倍、距离大时单帧跳 800–1000px | `quinticEase` 起止速度 0；时长 `clamp(260,560,240+dist*0.08)` ms | 0.9.7 真实长答结束 `top=194`、答案行距顶 8px；selfcheck `pin end-of-turn glides to answer start…` | 通过 |
| 3 | 打开侧边栏时文本区自下往上滚（0.9.6） | 插件用 `scrollTop` setter/底部 padding/每帧追 floor，与 DSH 重排抢写 | 侧栏宽度变化触发 `ResizeObserver`：`quietUntil=now+600ms`，立刻清 `ty`，完全交给 DSH；不写 `scrollTop` | 真实流式中点「收起侧边栏」：`sidebarSeg n=80, tyNZ=0, topEqMax=80`（`top` 13883→13462→12663 与 `max` 逐帧相等）；selfcheck 同名行为测试 | 通过 |
| 4 | 展开思考过程时位置不在尾部/向上滚（0.9.6） | `isFoldMotionActive` 只认 `data-input-fold`，漏了 flow 上的 `data-chat-motion` | `isFoldMotionActive` 同时检查 `data-input-fold` 与非空 `data-chat-motion`；命中即停缓冲、清 transform、不改滚动 | selfcheck `fold click inside chat yields immediately with zero auto-scroll writes`；真实折叠点击后 `ty=0`、`top==max` 跟随 DSH | 通过（模拟 + 真实） |
| 5 | 失败回合最后一行跑到输入框后面（0.9.5/0.9.6） | 加底部 padding 后 `floor` 包含 padding，最后一行的落点被垫到 composer 之后 | 不加 padding；失败回合结束 `pinTargetFor` 返回 null → `startEndGlide` 落到自然底部 `floor`（输入框上方）；视觉缓冲 `maxLag` 被 `gap×0.7` 限制，最后一行始终在 `[data-chat-running]` 之上 | 真实 429 失败：`top=max=14013`（输入框上方）；selfcheck `failed turn settles to natural tail above composer` | 通过 |
| 6 | 流式时运行状态条也跟着文字往下跑 | 只对 flow 加了 transform | flow `translateY` 与 `[data-chat-running]` 等量反向 `translateY`，状态条像素级不动 | selfcheck `pin smooth follow … cushions visually with fixed running bar` | 通过 |
| 7 | `DSH默认` 模式仍然被插件碰滚动 | 旧 `smooth` 在 off 下也生效 | `mode==="off"` → `followEligible` false、`onTurnEnd` 直接 return，不写 `scrollTop`、不加 transform | selfcheck `mode=off … writes nothing and applies no transforms` | 通过 |
| 8 | 手滚后又被拽回 / 滚回底部不恢复跟尾 | 旧状态机握手复杂 | 滚轮/触摸/键盘：`quietUntil+600`、停缓冲/滑行、`markDetached`；滚回底部（`atTail` + DSH following）自动重新进入跟尾 | selfcheck `pin streaming heavy growth zero writes; scroll-up detaches; return-to-tail re-engages` | 通过 |
| 9 | `smooth=false` 时不回开头 | 旧逻辑误把 `smooth` 当开关 | `onTurnEnd` / `startEndGlide` 只依赖 `mode==="pin"` 与 `!detached`，与 `smooth` 无关 | selfcheck `pin return works with smooth=false (lands on question start)` | 通过 |
| 10 | `固定开头` 模式被 pin 逻辑抢 | 旧两模式共用一个状态机 | `holdTick` + `computeHoldAnchor`；用户离开即停并保持；回合结束不回开头 | selfcheck `qianwen holds anchor during stream, stays on end, yields to user scroll without re-yank` | 通过 |
| 11 | 切会话/读历史时旧引擎写新 scroller | 旧实例未销毁 | `window.__DSH_STREAM_ENGINE_GEN__` / `__DSH_CTRL_GEN__` 世代守卫；`attach(null)` 安全；旧世代静默退出 | selfcheck `attach(null) is safe and stale engine from older generation writes nothing` | 通过 |
| 12 | 空闲打开会话时被莫名回开头 | 旧 `pass` 无运行态判断 | 只在 `runStart/onTurnEnd` 动作；attach 不发 pin | selfcheck `idle session attach performs no unsolicited endPin` | 通过 |
| 13 | 滚动卡（`scrollHeight` 读引发的 layout thrash） | 0.9.5–0.9.6 每帧读/写 `scrollTop` 追 floor | 流式阶段**不再写 `scrollTop`**、不再读 `scrollTop`（由 DSH 负责）；`maxLag` 250ms 缓存，只做少量 `getBoundingClientRect` | selfcheck 静态断言「不拦截 `scrollTop`、不加 padding、使用视觉缓冲」；真实流式 `maxTopStep=45`、无回退样本（0.9.7/0.9.8 两轮） | 通过 |
| 14 | 切换定位 / 会话恢复错位 | 旧 `rememberLeaving`/`armRestore` 链 | 整条删除，交还 DSH；`selfcheck` 的 `deadSymbols` 防止复活 | selfcheck `no legacy session-restore chain in bundle` | 通过 |

## 3. 自动化行为测试清单（`scripts/selfcheck.mjs`，10 项）

1. `mode=off (DSH default) writes nothing and applies no transforms`
2. `pin smooth follow leaves scrollTop to DSH and cushions visually with fixed running bar`
3. `sidebar width change clears transform immediately and leaves reflow to DSH`
4. `fold click inside chat yields immediately with zero auto-scroll writes`
5. `pin end-of-turn glides to answer start, cleans transform, and guards against bounce`
6. `pin return works with smooth=false (lands on question start)`
7. `failed turn settles to natural tail above composer`
8. `idle session attach performs no unsolicited endPin`
9. `qianwen holds anchor during stream, stays on end, yields to user scroll without re-yank`
10. `attach(null) is safe and stale engine from older generation writes nothing`

静态不变量（节选）：`package.json` 版本 === `BUILD`；禁用 `rememberLeaving/armRestore/restoreStep/restoreTwoStage/sampleSeen` 等旧符号；不拦截 `scrollTop`、不加底部 padding；视觉缓冲带 running-bar 反补偿；quintic 缓动；交互事件过滤 `isTrusted === false`；世代守卫；`createController` 无未声明赋值。

## 4. 实时验证细节

### 4.1 0.9.7 长答（海洋洋流 12 节，约 3821 字）
- 流式期间 DSH 原生跟尾；结束后用 `quinticEase` 回到 `top=194`，`answerRelTop = 8px`（= `PIN_GAP`）。

### 4.2 0.9.8 短答（极光成因，约 250 字）
- 采样：`n=4086 / running=2303 / tyNZ=176 / maxTy=28px / maxTopStep=45px`。
- 说明视觉缓冲在真实流式中生效且上限 28px 生效；`scrollTop` 一直等于 `max`（由 DSH 写）。
- 结束后答案较短，`pinTargetFor` 目标被 clamp 到 `floor`，所以没有可见回跳（预期）。

### 4.3 0.9.8 流式中操作侧边栏（第 3 轮，后被 429 打断）
- `t=438485` 点「收起侧边栏」：之前 74 帧 running，`tyNZ=19, maxTy=8`；之后 80 帧 `ty=0` 且 `top===max` 80/80（13883→13462→12663 与 `max` 同帧变化），`quietUntil` 让插件不写。
- 之后该轮上游 429 失败；`run=false` 后自然落到 `max`（14013，输入框上方），`ty=0`，没有错误地 pin 回开头。

### 4.4 0.9.8 折叠点击
- 点 `已注入上下文` 折叠：`top/max` 从 13980 到 14013，逐帧相等；`ty=0`，无插件写入。

## 5. 已知边界 / 未在真实环境覆盖

- 0.9.8 的「流式中点思考折叠按钮」未抢到真实窗口：第 3 轮在流式开始约 1.5 秒后被上游 429 限流，之后无法再发起新的流式（配额恢复时间见错误信息）；该场景由 selfcheck 的行为测试 #4 覆盖。
- 「流式中用滚轮向上离开 / 再滚回底部恢复跟尾」「`固定开头` 模式真实数据」只有 selfcheck 行为测试，未在本轮真实流式中重复测。
- 0.9.8 未重新量 `pin` 长答的 glide 逐帧曲线：只有 0.9.7 同引擎真实测量（`top=194`、行距 8px）+ 0.9.8 selfcheck 的 quintic 断言。
- `smoothMs` 调大（如 360）时真实流式的最大 `ty` 仍被 `gap×0.7` 限制（设计如此），未单独采样。

## 6. 恢复测试环境

- 移除 `localStorage['dsh-scroll-response.diag']`；清除探针全局变量（`__t98` / `__ap_stats` / `__ap_probe`）。
- 模型切回 `Kimi-K3.2-Flash · x0.00`（测试中曾临时切到 GLM-4.7-flash）。
- 保留配置 `{"enabled":true,"mode":"pin","target":"answer","smooth":true,"smoothMs":160}`。
