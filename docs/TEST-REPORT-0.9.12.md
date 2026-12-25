# 0.9.12 测试报告

- 版本：`dsh-scroll-response@0.9.12`（`lib/client.js` BUILD `0.9.12`）
- 平台：macOS，DSH 桌面版 Web 界面 `http://127.0.0.1:65516`
- 测试配置：默认（`dsh-scroll-response.config` 未设置）
- 自动化：`scripts/selfcheck.mjs`（全部通过）+ `node --check lib/client.js`

## 1. 本轮问题

用户反馈（m14682）：加号按钮、输入框输入 `@`、`/` 打开的弹窗出现时，会有一个玻璃胶囊从下往上滑到第一条的动画；弹窗刚出现时不应该显示胶囊，应该在鼠标开始选择或按键盘之后才出现。

调查（0.9.11 代码）：菜单打开时 DSH 已设置 `aria-activedescendant=...-option-0`，`scan()` 的键盘跟随循环立刻 `moveTo(marked)` 显示胶囊。同时 DSH 弹窗有自己的入场滑动（实测 listbox 的 y 在约 240ms 内 457→402→295→220→176→152→137→127→120→118），胶囊绝对定位在菜单内部、`translate` 一直没变（`0px 30px`），所以看起来是“胶囊从下滑到最上方”。0.9.11 之前打开弹窗时胶囊默认不显示（只 hover 才显示），所以之前没有这个现象。

## 2. 修复（0.9.12）

`lib/client.js` → `createMenuCapsules`：

- 每个 zone 对象增加 `armed: false`。
- `scan()` 创建分支删除 `pointerItem(z)` 自动显示；不再存在 `pointerItem` 函数。
- `scan()` 键盘跟随循环先判断 `if (!z.armed) continue;`；条件从 `marked === null || marked === z.marked` 改为 `marked === null`（跳过）+ `marked === z.marked && z.cap.shown()`（已显示且相同才跳过），使胶囊在曾 hover 后淡出、再按键盘时也能重新出现。
- `point()` 命中菜单条目时 `z.armed = true`（鼠标 hover 条目后显示）。
- document 捕获阶段新增 `keydown` 监听 `onKeyDown`：若 enabled、未 disposed 且 zones 非空，则把所有 `z.menu.isConnected` 的 zone 置为 `armed = true` 并 `schedule(0)`；`dispose()` 移除该监听。
- 结果：弹窗刚打开时胶囊保持 `opacity: 0`；指针移到条目或按任意键后胶囊才出现，之后键盘切换和 hover 跟随行为与 0.9.11 一致。

## 3. 实测（页面 65516，served BUILD 0.9.12，bundle 含 `marked: null, armed: false`，无 `pointerItem`）

| 场景 | 结果 |
| --- | --- |
| 点加号打开 `/` 列表（`role=listbox`，18 项，`aria-activedescendant=...-command-0`） | 胶囊 `opacity: 0`，`translate: ""`（未显示） |
| ArrowDown ×1 | selection index 1，胶囊 `opacity: 1`，`translate 0px 64px`，矩形 y=152 h=34 与条目一致 |
| ArrowDown ×2 | selection index 2，`opacity: 1`，`0px 98px` |
| Escape | listbox 0，`.ap-menuCapsule` 0 |
| 重开列表 | 初始 `opacity: 0` |
| 真实指针移到 index 3 | selection index 3，`opacity: 1`，`0px 132px`，矩形与条目一致 |
| 指针移出到 (100,500) | `opacity: 0`（弹窗仍在） |
| 随后 ArrowDown | selection index 4，`opacity: 1`，`0px 199px` |
| 输入 `@` 打开列表 | `opacity: 0`；ArrowDown 后 selection index 1，`opacity: 1`，`0px 64px` |
| 输入 `/` 打开列表 | `opacity: 0` |

- 清理：输入框用 Meta+A + Backspace 清空；`dsh-scroll-response.config` 仍为 null（默认配置）；`dsh-scroll-response.diag` 不存在；页面无 listbox/capsule 残留。
- selfcheck：新增 `menu capsule hidden until interaction (0.9.12 armed gate)`（检查 `marked: null, armed: false`、`!z.armed`、keydown 添加/移除、无 `pointerItem`），全部通过。`node --check lib/client.js` 通过。

## 4. 已知边界

- 打开弹窗后在用户交互前胶囊不显示（包括首项），这是本轮要求的行为；DSH 自己的 `aria-selected` 仍然正常更新，只是高亮底色不显示。
- `keydown` 是 document 捕获阶段的全局监听：弹窗打开时按任意键（不只方向键）都会 arm 当前菜单并立即显示胶囊；若用户认为只有导航键才应算交互，可再把按键限制为 Arrow*/Home/End/PageUp/PageDown/Tab/Enter。
- 虚拟滚动列表中尚未挂载的条目无法测量；胶囊只跟随当前 DOM 中存在的 active 条目。
