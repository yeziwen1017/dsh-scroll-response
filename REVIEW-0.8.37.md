# dsh-scroll-response 0.8.37 代码审查报告

审查对象：`lib/client.js`（7881 行）+ `lib/index.js`（10 行，空 apply）+ `package.json`。
方法：全文件分段精读（lead 自审 A/S/C/O/L/P 段）+ 3 只读子代理（D=1–500 诊断/配置、CT=3506–4290 控制器、Z=5039–6295 胶囊创建器）。所有行号以当前 `lib/client.js` 为准。
置信度标注：**确定** = 代码路径可直接验证；**需确认/需核对** = 依赖宿主 DSH 行为或需 profile，未编造 DSH API。

---

## 一、功能与数据流总结

插件是单文件浏览器端注入（`dsh.client.inject=[locale,settings-general,chat]`，`immediately:true`，`engines.dsh>=0.2.0-rc.2`），不改 chat 包，全部通过 DOM 观察 + capture 事件接管实现。核心子系统：

1. **配置/存储**（1–329）：`loadConfig` 白名单逐字段校验 + 损坏回退 `DEFAULTS`；`makeStore` 单例（`useSyncExternalStore` 安全），`subscribe` 返回退订函数；`enabled` 恒 true（有意，272）。
2. **诊断**（30–116）：`diagBuf` 经 `window` 跨 factory 复用，`diag()` 节流采样，`diagDump` 导出剪贴板 + blob 下载。
3. **CSS 注入 + 液态玻璃 lens**（1224–2336）：`injectCss` 注 `<style id=dsh-scroll-response-css>`；lens 用 canvas 生成 rounded-rect SDF → Snell 位移图（R/G）+ Fresnel（B），`feDisplacementMap` 折射，`CSS.supports` 能力检测 + 优雅降级，尺寸键缓存（上限 16）。
4. **箭头/汉堡 pill**（2338–2963）：`findArrow` 哈希类匹配 sticky slot；capture click hook 抑制 stock `returnToBottom`，`animateScroll` 平滑滚到底；退出 ghost 克隆淡出；icon 弹簧胶囊（K520/C31）。
5. **平滑滚动/pin/smoother**（2969–3493）：`animateScroll` 模块单例 rAF/WAAPI 双路径；`pinToAnswerStart` 定位答案起点；smoother 用 `translateY` 补偿 DSH flush，`dispose` 完整。
6. **控制器**（3506–4290）：`createController` 管会话切换、两阶段 restore（`restoreTops`/`managed`/`lastSeen`，24 上限）、`schedulePin` 重试链、qianwen `holdStep` 跟随尾、`pageHistory` 翻页加载锚点。
7. **rail 助手 + 胶囊核心**（4292–5030）：React fiber 读 DSH 私有 props 取 turn；`makeCapsulePress` 按压反馈；`makeOutlineCapsule` 弹簧选区胶囊（6 监听 + dwell + measureRaf）。
8. **6 胶囊创建器**（5039–6295）：sidebar/settings/menu/guide/action/account，body 级 MutationObserver（rAF/16ms/120ms 节流）扫描宿主，插 `aria-hidden`+`pointer-events:none` 玻璃胶囊，document capture pointer 驱动弹簧；sidebar 用 `data-ap-menuhost`+`elementFromPoint` 做让位协调。
9. **大纲 createOutline**（6296–7277）：pill 卡片渲染、`onMarkClick` 导航、`startLandGuard` 落地守卫、preload/seek 链、`dispose` 彻底。
10. **Star/设置页/apply**（7360–7881）：React 设置页（Slider/开关），`apply` 守卫 `window.__DSH_ANSWER_PIN__`，`ctx.effect` 卸载链 8 个 dispose。

数据流：`store` 配置 → `apply` 武装各子系统 → MutationObserver/rAF 观察宿主 DOM → capture 事件接管交互 → 弹簧/滚动动画写回 DOM。卸载经 `ctx.effect` cleanup。

**总体印象**：动画数学（弹簧 substep 1/240、Snell/Fresnel、色散三通道重组）正确；防御性编程扎实（大量 `isConnected`/`disposed`/`isTrusted` 守卫、零尺寸守卫、reduced-motion 降级、全 `textContent`/`createElementNS` 无 innerHTML/XSS）；observer 无死循环。**最集中的技术债是生命周期清理不完整与内部监听器无 dispose API**，其次是几处未节流的全文档热路径。

---

## 二、严重问题（4 条，均确定）

### 严重-1 apply 守卫永久卡死（=D1/A1）
- **位置**：`lib/client.js:7768–7770`（`apply` 守卫），`7843`（dispose）。
- **问题**：`window.__DSH_ANSWER_PIN__=true` 置位在 `!document.body` 早退**之前**，且全文件无清除点；dispose 不复位。
- **原因**：卸载/热重载/禁用再启用后，标志仍为 true → `apply` 永久早退；body 未就绪首挂同样置位后早退 → 插件死到整页刷新。
- **最小修复**：标志移到初始化成功之后；`ctx.effect` cleanup 与早退路径 `delete window.__DSH_ANSWER_PIN__`。
- **测试**：`apply→dispose→apply` 验证重新生效；body 未就绪时 apply 后补 body 再 apply。
- **置信度**：确定。

### 严重-2 卸载清理不完整（=D2/A2/A3/A4）
- **位置**：`lib/client.js:7776`（document scroll capture）、`7798`（visibilitychange）、`7833`（subscribe）、`7843`（dispose 链）；残留物 `1930`（style）、`228`（`--ap-move-ms/--ap-fade-ms`）、`7822`（`data-ap-noring`）、`#__diagExportBtn`、`window.__dumpScrollDiag/__dshScrollDiag/__DSH_SCROLL_DIAG__`、lens svg/filters/`html[data-ap-lens]`/`--ap-lens-arrow`（2114–2334，见 L4）、document pointermove watcher（2852，见 P2）。
- **问题**：① scroll/visibilitychange 匿名 capture 监听永不移除；② `store().subscribe(...)` 丢弃退订函数（`makeStore:317` 确认返回退订）→ dispose 后配置变更仍驱动已销毁对象，patch 会 update 已 dispose 的 controller/outline/capsules（可能重武装 timer/observer 或抛错）；③ style/CSS 变量/`data-ap-noring`/diag 按钮/window 全局/lens DOM 均无卸载清理。
- **原因**：dispose 链只调子系统 dispose，未覆盖 document 级监听、订阅退订、注入 DOM/变量/全局。
- **最小修复**：匿名监听提具名 + dispose `removeEventListener`（capture 一致）；保存 subscribe 退订并在 dispose 调用；dispose 清 style/变量/`data-ap-noring`/diag 按钮/window 全局/lens svg+filters+html 属性+`--ap-lens-arrow`。
- **测试**：apply→dispose 后断言 document 监听数、`window.__DSH_ANSWER_PIN__`、注入 style/变量、lens svg 全部归零；dispose 后改配置断言无回调/无抛错。
- **置信度**：确定。

### 严重-3 会话切换不清 pendingPin → 跨会话拽回（CT1）
- **位置**：`lib/client.js:4116–4138`（schedulePin 重试链 40ms+8×80ms≈680ms）、`4144–4159`/`4165–4178`（pass swap/keyChange 分支）、`3565–3574`（cancelRestore）。
- **问题**：重试链只在 `handoffStart(4112)`/`update(4232/4238)`/`dispose(4252)` 清；切换分支与 cancelRestore 都不清 `pendingPin`，且切换重置 `navHeld=false`。
- **原因**：A 会话排队的 pin 在切到 B 后 40–680ms 仍对活体 scroller 执行 `pinToAnswerStart`，把 B 拽回 B lastTurn 答案起点，与 B 的 `armRestore` 打架。
- **最小修复**：两切换分支清 `pendingPin`，或 attempt 回调比对 sessionKey 不一致即放弃。
- **测试**：A 触发 pin 后 40–680ms 内切 B，断言 B 不被拽回、B restore 正常落地。
- **置信度**：确定。

### 严重-4 shrinkAway 空指针 + onDocOver 无守卫（Z1）
- **位置**：`lib/client.js:5112–5116`（shrinkAway）、`5263–5278`（onDocOver）、`5419`（detach 置 cap=null）、`5475`（监听仅 dispose 解绑）。
- **问题**：`shrinkAway` 的 `cap.hide()` 无 null 守卫（对照 `shrinkPanelAway:5165–5168` 有 `if(pcap)`）；`onDocOver` 无 `enabled/disposed` 检查。
- **原因**：`setEnabled(false)`→detach 置 `cap=null`，但 document pointerover 仍绑 → 关开关后指针入任何 `data-ap-menuhost` 菜单 → `enterMenu(5251)`→`shrinkAway`→`cap.hide()` 抛 `Cannot read properties of null (reading 'hide')`。tree 未附着（侧栏收起 findTree null）时 `onDocOver`/`sync(5456)`/`onPanelEnter(5174)` 同触发。
- **最小修复**：`shrinkAway` 改 `if(cap) cap.hide()`；`onDocOver` 开头加 `if(!enabled||disposed) return`。
- **测试**：关 uiCapsule 后打开模型/权限菜单移入指针，断言无控制台异常；删除 `[role=tree]` 后重复。
- **置信度**：确定。

> **条件性严重（Z6）**：CSS `1786–1792`/`1827–1828` 抹掉菜单项/rewind option 的 `:focus-visible` 背景，而 menu/action 胶囊纯 pointer 无 focusin/focusout → 键盘导航焦点项可能完全无高亮。**若宿主焦点指示仅靠背景（无独立 outline）则升级为严重（WCAG 焦点可见性）**。需在 agent 浏览器纯键盘导航实测一次定级。

---

## 三、中等问题（按子系统 grouping）

**生命周期/监听器泄漏（最集中技术债）**
- **C1/Z4** `makeOutlineCapsule(4722/4927–4978)` 返回无 dispose，list 上 6 匿名监听+dwell+measureRaf 无法解绑；`makeZoneCapsule(5803–5806)` 匿名 pointerdown 同。detach 只解绑创建器层 3 个（5410/5355/5632）。`setEnabled(false→true)` 在仍 connected 的 tree/panel/settings-list 上再叠 6 监听，旧代 leave 逻辑重复 + N 倍 closest 热路径；action 持久宿主反复 drop/makeZone 叠旧 pointerdown（无界）。**修**：两 make* 返回 dispose()，detach/drop 调用。**确定**。
- **Z3** menu(5918–5920)/guide(6039–6055)/action(6186–6190) document 级监听 dispose 从不解绑（含匿名 scroll/focusout 事后无法解绑），反复加载叠加（对照 createAccountCapsule 6288–6290 正确）。**修**：匿名提具名 + dispose removeEventListener。**确定**。
- **Z2** `createGuideCapsules.focused(6026–6038)` 无 enabled/disposed 守卫（对照 point 6004 有）→ 禁用/dispose 后 focusin 仍 makeZone 重插胶囊+跑 RAF。**修**：加守卫。**确定**。
- **P2** document pointermove watcher(2852–2879) hoverWatchBound 只绑一次，dispose 从不解绑、hoverArrows 不清。**修**：dispose 解绑+复位。**确定**。
- **L4** lens svg/filters/html 属性/CSS 变量 dispose 不清（强化严重-2）。**确定**。

**控制器状态/竞态**
- **CT2** `restoreTops/managed` 在 arm 时即 delete(3749–3750) 而非落地时；快速 A→B→A→B 往返 cancelRestore 只停 job 不回写 → 回 A 落 DSH 默认；lastSeen 首次离开已删(3721)，rememberLeaving 读 detach 节点 scrollTop=0(3542–3547) 存退化快照 → 回来落顶部。**修**：落地/timeout/gesture 才 delete，切换 finish 回写。**确定**。
- **CT3** `update modeChanged(4233–4242)` 不 cancelRestore；两阶段 tick(3838) 不查 mode（对照 restoreStep 3975 查）→ pin→qianwen 流式中 holdStep 与在飞 restore（最长 30s）双 rAF 写者抖动。**修**：modeChanged cancelRestore 或 tick 捕获 armedMode 比对。**确定**。
- **CT4** mode off 不清 managed/restoreTops；清库分支因 enabled 恒 true 成死代码(4221–4232)；qianwen 分支(3955–3958) 只 delete managed 留 restoreTops。**修**：off 清库+cancelRestore；qianwen 同 delete restoreTops。**确定**。
- **CT5** 手势仅 wheel/touchstart/pointerdown(2588–2590)，键盘 PageDown/Space/方向键不更新 readerGestureAt → 两阶段慢 guard 最长 30s(TOTAL_MS 3776=30000) 拽回键盘读者。**修**：scroller 加 keydown 更新 readerGestureAt。**确定（键盘）/需确认（滚动条）**。

**性能热路径（历史 85–250ms 长任务修后最可能残留源）**
- **Z5** menu schedule 默认 16ms(5893–5897)+全文档 querySelectorAll(MENUS)(5863)+itemsOf 每项 gBCR；sidebar rAF 每帧 sync(5460–5467)+全文档 querySelector menuhost(5444)+refresh 双 gBCR。settings/guide/action 已节流 120ms，menu/sidebar 是漏网两处；多回调写样式→读 rect 一帧多次强制布局。**修**：menu 提~120ms 且仅 zones 非空/指针在菜单内复测；sidebar menuhost 改计数/标志；refresh 合并同 rAF 读阶段。**确定（毫秒需 profile）**。
- **CT6** pass() 热路径 sampleSeen(4206 无条件,3577–3591) 每帧两次全量锚点行扫描+逐行 gBCR，O(rows)/帧；mode off 仍采样。**修**：off 早退+合并两函数一次遍历+节流。**确定（量级需 profile）**。
- **O3** startLandGuard(6799) 2.6s 内每帧 gBCR×2(6815)+drift>1.5 时 scrollTop+=drift(6819) → 与 DSH preserve 逐帧拉锯+每帧强制布局，每次大纲跳转后持续 → 卡顿源。**修**：稳定 N 帧后停/节流。**确定**。
- **O5** currentOutlineTurn(6609) 每帧遍历全部 turn×questionForTurn（各 querySelectorAll+hasBox 强制布局）O(turns×rows)；renderPill 每 turn 变化重建卡片+paintCardLens 放大成本。**修**：早退/缓存/降频。**确定**。
- **L2** lensMapDataUrl(2029–2112) O(W×H) 逐像素 ~6 超越函数；连续窗口拖动每帧尺寸唯一→cache 不命中→每帧重算。**修**：resize debounce 或降采样 map。**确定（量级需 profile）**。

**交互/导航**
- **O1** onMarkClick(6870) capture 先 preventDefault+stopPropagation(6874–6875) 再校验 turnNo；turnNo<0(6879) 直接 return → 死点击（DSH 自身导航也被吞）；fallback 重派发(6892) 不覆盖 turnNo<0。**修**：校验后再 preventDefault，或 turnNo<0 补重派发。**确定**。
- **O2** onMarkClick fallback/navigateMark(7070) 派发合成 untrusted click；onMarkClick 有 !isTrusted 守卫不重入✓，但 DSH 是否忽略 untrusted click 未知 → fallback 可能静默失效。**需核对 DSH**。
- **Z6** 见条件性严重（键盘焦点缺口）。**确定（CSS+无 focus）/需确认（宿主 outline）**。

**诊断/配置**
- **D3** DIAG_TAG="0.7.7"(30) vs BUILD="0.8.37"(501)；sync-version.mjs:22 只替换 BUILD → diagDump/boot 误报 0.7.7。**修**：DIAG_TAG 引用 BUILD。**确定**。
- **D4** syncDiagButton(56–66) 按 id 复用按钮但 click 绑旧 factory 闭包 → 重挂后导出读旧 diagOn/store（"导出后清空"可能失效）。**修**：cloneNode 去监听或 click 读当前 window.__dumpScrollDiag。**确定**。
- **D5** diagBuf 跨 factory 复用但 diagSeq/diagT0(36–38) 每次重置 → 重挂后重复 n/不可比 ms；`window[DIAG_KEY]||[]` 不校验 Array.isArray → 预置非数组让 push/shift 抛错被吞，诊断静默全丢。**修**：续接 seq 或重挂 reset + Array.isArray。**确定**。

---

## 四、建议问题（精简 listing）

- **A5** dispose 链 8 个 dispose 无逐项 try/catch，一个抛错跳过其余（7843）。
- **A6** StarButton fetch 无超时（AbortController 缺失时 7418 controller=null 可无限挂起）；window.open 有 noopener✓（7467）。
- **A7** `const disabled=false` 死代码（7507）。
- **A8** ctx.slots.inject/locale.register 卸载清理语义需核对 DSH 文档/版本（inject 返回值被忽略）。
- **S1** animateScroll(2997) 模块单例，新 glide 取消旧 rAF 但旧 onDone 永不回调 → 依赖 onDone 清理的调用方被中断时可能残留（outline 内已缓解，跨 controller 需核对）。
- **S2** duration=NaN 首帧直接落 target（非崩溃，配置已钳制）；pinToAnswerStart(3118) 无 scroller null 守卫（__internal 暴露）。
- **S3** onGesture(3421) 键盘滚动不在手势守卫（同 CT5）。
- **C2** railMaskObserver(4309) 模块全局，outline.dispose 调 updateOutlineMask(false) 断✓（已解决）；markRailNavs(4310) 每次 body mutation 全 nav 扫描，建议 rAF 合帧。
- **C3** makeCapsulePress(4604) 仅返回 {press} 无 stop；press 内 gBCR(4696)+void offsetWidth(4711) 每次按压强制布局；ensure() 只查 core.isConnected，ring 脱落不补。
- **C4** fiberOf(4340)/loadThroughOf(4401) 依赖 React fiber key+DSH 私有 props，跨版本无稳定保证（有 null 降级）；turnFromMark(4371) data-index 末位降级用已加载子集映射，aria-label 无数字且 fiber 失败时未加载轮次取错 turn。
- **C5** headingsForTurn(4512) 无条目上限；turn 拼选择器字符串（实际数值，防御性 CSS.escape）。
- **CT7** pageHistory(3814–3831) 无翻页上限，锚点永不挂载时每≥120ms 点 history，30s ~250 次翻全部历史进 DOM；loading 判定靠 span aria-hidden 魔法索引 cur===1||2||4(3825)。**修**：pageCount 上限/floor 不增长即停 + 用 button.disabled。
- **CT8/L3** managed/restoreTops/lastSeen(3699–3701) 与 lensCache(2281–2287) 按插入序非 LRU 淘汰，与注释不符；lens 淘汰 removeChild 可能让活引用卡片折射失效。**修**：delete 再 set 移队尾。
- **CT9** startHold(4073–4078) 见 holdActive=true 直接 return 不补 rAF（当前不可达，加固）。**修**：幂等自愈 `if(holdFrame===0) holdFrame=rAF(holdStep)`。
- **CT10** anchorScrollTop(3628–3639) 死代码；rememberLeaving 注释(3678–3687) 与实现(3702–3720) 矛盾。
- **D6** makeStore set/patch(305–319) 无校验钳制（现 UI 安全，新调用点 NaN/越界直入运行时+持久化）。
- **D7** diagDump(97–116) JSON.stringify 失败 fallback "[object Object]"；clipboard.writeText(101) 未 .catch → unhandled rejection。
- **D8** diag()(89) for-in 允许覆盖 n/ms/tag 保留键+遍历继承属性。**修**：Object.keys+跳过保留键。
- **D9** boot 记完整 location.href(7771)、scroll/visibility 记 session key(7790/7801)，导出剪贴板+下载 → 贴公开 issue 泄露面（风险需产品判断）。**修**：href 留 pathname/session key 哈希截断+导出提示。
- **D10** saveConfig(301–303) 写失败静默吞 → 设置页显示已改刷新即丢。
- **O4** landGuard nudge WheelEvent bubbles:false(6812)，若 DSH stopPreserving 监听在 window 则收不到（需核对）。
- **O6** onPillKey(6710) 仅 Escape；role=dialog 但 togglePill 不移焦点入卡片、无方向键/焦点陷阱 → 键盘可达性缺口。
- **O7** 模块全局 cancelLandGuardFn/pillOutlineApi/capsuleSyncs/currentController/dropCompensation 跨 factory 共享 → 重挂耦合（关联严重-1/D4）。
- **Z7** menu scan(5858–5862) 只查 menu.isConnected 不查 capsule.isConnected（对照 guide/action 双查）→ 宿主重渲染移除胶囊后 zone 残留 moveTo 永久 no-op。
- **Z8** settings findList(5595–5606) 启发式（任何 dialog 内有 aria-current button+≥2 兄弟）可能误挂非设置对话框（需核对宿主其他 dialog）。
- **Z9** CSS 1414–1417/1802 不带 html[data-ap-uiskin] 门控，与 1392 "off 即回 stock" 注释不符；isolation:isolate 常驻新建堆叠上下文可能影响宿主弹出层叠序。
- **Z10/P3** settings 节流 setTimeout(5674)/sidebar setTimeout0(5103/5194)/focusout setTimeout(4971)/spawnGhost timers(2524–2527) 未跟踪，dispose 后空跑（有守卫，危害极低）。
- **Z11/P5** account BTN(6223)/findArrow(2426–2435) 大量哈希类名随宿主构建静默失配；account 纯 pointer 无焦点态(6256–6274)。**修**：优先 aria-label/data-* + 补 focusin/out。
- **L1** lensOk 重复定义两次（1966/2001）+重复注释块，死代码冗余。
- **P1** armArrow ResizeObserver(2626) 无引用保存/从不 disconnect，依赖 GC 回收（非严格无界）。
- **P4** capsule span 一次性 append，armedArrows 防 re-arm → 宿主 React 重渲染移除后不重建（需确认 React reconciliation）。

---

## 五、总体结论

**判定：修改后可合并（conditionally mergeable）。**

无安全漏洞（全 textContent/createElementNS，无 innerHTML/XSS；window.open 有 noopener；导出 blob 无注入），动画数学正确，防御性守卫扎实，observer 无死循环。但存在 **4 条确定的严重问题**，集中在生命周期：apply 守卫永久卡死、卸载清理不完整、跨会话 pin 拽回、关开关后菜单悬停 TypeError。这些在正常使用（不反复卸载/不关开关）下不一定触发，但违反插件"off 即回 stock / dispose 零残留"契约，且热重载/禁用再启用是 DSH 插件常见路径，**必须修复后再合并**。

### 最优先 3 问题
1. **严重-1 apply 守卫卡死**（7768–7770/7843）：一行守卫顺序 + cleanup 复位，修复成本最低、影响最大（插件完全失效）。
2. **严重-2 卸载清理不完整**（7776/7798/7833/7843 + lens/P2）：保存 subscribe 退订 + 具名监听解绑 + 注入物清理，是其余泄漏类问题（C1/Z3/Z4/P2/L4）的总纲。
3. **严重-4 shrinkAway 空指针**（5112/5263）：两行 null/enabled 守卫，消除关开关后的确定崩溃。

（严重-3 跨会话拽回紧随其后；Z6 键盘焦点需实测定级，若宿主无独立 outline 则并入优先。）

### 最小测试清单
1. **生命周期**：apply→dispose→apply 重新生效；dispose 后 document 监听数/`window.__DSH_ANSWER_PIN__`/注入 style/CSS 变量/lens svg/diag 按钮全部归零；dispose 后改配置无回调无抛错。
2. **开关崩溃**：关 uiCapsule 后打开模型/权限菜单移入指针，无控制台异常；删 `[role=tree]` 后重复。
3. **跨会话**：A 触发 pin 后 40–680ms 内切 B，B 不被拽回、restore 正常落地；快速 A→B→A→B 往返回 A 位置正确（非顶部/非 tail）。
4. **模式切换**：pin→qianwen 流式中无抖动；mode off 后切回 pin 不重落旧位置。
5. **键盘 a11y**：纯键盘打开模型菜单方向键导航，焦点项有可见高亮（定级 Z6）；大纲卡片 Tab 可达、Esc 关闭回汉堡。
6. **性能**：长对话（≥200 条）+流式输出，Performance 录 10s，统计 >50ms 长任务与 menu/sidebar scan/sync 的 self time，对比修复前后；连续窗口拖动测 lens 重算 jank。
7. **重挂诊断**：重挂后导出 diag 版本号正确（非 0.7.7）、n 连续、"导出后清空"生效。

### 剩余风险（无严重问题部分）
- **宿主耦合**：fiber key/DSH 私有 props（C4）、哈希类名（Z11/P5）、untrusted click 是否被 DSH 忽略（O2）、wheel nudge 监听目标（O4）、slot/locale 卸载语义（A8）均跨版本无稳定保证，已有 null 降级但宿主构建变化会静默失配——建议建立宿主 DOM 契约的冒烟测试。
- **性能**：Z5/CT6/O3/O5/L2 热路径在长会话/流式/resize 下的毫秒级影响需 profile 确认，是历史长任务修复后最可能的残留卡顿源。
- **诊断隐私**：D9 导出含完整 href/session key，贴公开 issue 有泄露面，需产品判断脱敏策略。