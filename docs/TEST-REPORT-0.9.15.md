# 0.9.15 测试报告

- 版本：`dsh-scroll-response@0.9.15`（`lib/client.js` BUILD `0.9.15`）
- 平台：macOS，DSH 桌面版 Web 界面 `http://127.0.0.1:54049`
- 测试配置：默认（`dsh-scroll-response.config` 未设置）
- 自动化：`scripts/selfcheck.mjs`（全部通过）+ `node --check lib/client.js`

## 1. 本轮问题

0.9.12–0.9.14 把弹窗胶囊改成“默认隐藏，悬停或按方向键后才显示”。用户指出 DSH 默认在弹窗打开时就选中第一个条目（`aria-activedescendant=...-0` / `aria-selected="true"`），要求改回和默认一样：胶囊默认就出现在第一个位置。

## 2. 修复（0.9.15）

- **去掉 armed 门控**：`createMenuCapsules` 的 zone 从 `{ marked: null, armed: false }` 改为 `{ marked: null, reshow: false }`，`scan()` 不再 `if (!z.armed) continue;`。zone 创建后的同一轮扫描里读到宿主选中的条目（打开时即第一条）就调用胶囊 `moveTo`/`appearAt`，和 DSH 原生高亮一样落在第一项。`point()` 不再 `z.armed = true`。
- **首次出现不再淡入**（0.9.15 补）：既往 `moveTo` 的首次显示会在恢复 transition 之后才写 `opacity: 1`，所以是 0→1 的 ~150ms 淡入。现在第一项落位走 `appearAt`，并把 `appearAt` 改成在 `transition: none` 期间就把 `opacity` 设为 1、flush 后再恢复 transition，所以胶囊在 zone 建好的那一帧就完整显示（`opacity: 1`）。
- **淡出后只由导航键唤回**：指针移出淡出后，`z.reshow` 默认 false，`scan()` 里 `marked === z.marked && !cap.shown()` 时直接跳过，不会被无关的 DOM 变更重新拉起；`onKeyDown` 只对列表导航键（ArrowUp/Down/Home/End/PageUp/PageDown）把已连接 zone 的 `z.reshow` 置 true 并 `schedule(0)`。
- **保留 0.9.14 的 CSS**：从弹窗第一帧起隐藏 DSH 原生条目高亮，避免“白一下”的闪烁。

## 3. 实测（页面 54049，0.9.15 重载后，逐帧 rAF 采样）

| 场景 | 结果 |
| --- | --- |
| 输入 `/` 打开列表 | t=221 listbox 出现（首项 `background-color: rgba(0,0,0,0)`，`aria-activedescendant=...-command-0`）；t=241 胶囊出现即 `opacity: 1`、`translate: 0px 30px`（第一项位置，无淡入） |
| ArrowDown | `aria-activedescendant=...-command-1`，`opacity: 1`，`translate: 0px 64px` |
| 指针悬停第 3 项 | `ad=...-command-2`，`opacity: 1`，`translate: 0px 98px` |
| 指针移出菜单 | `opacity: 0`（已淡出）；再强制一次 body DOM 变更触发 scan → 仍 `opacity: 0`（不重亮） |
| 淡出后按 ArrowDown | `ad=...-command-3`，`opacity: 1`，`translate: 0px 132px`（导航键唤回） |
| 输入 `@` 打开列表 | t=166 listbox 出现；t≈633 宿主给出 `aria-activedescendant=...-reference-0` 后胶囊出现，`opacity: 1`，`translate: 0px 30px` |
| 点加号 `.JZLxKW_add` 打开列表 | t=167 listbox 出现（首项背景透明、`ad=...-command-0`）；t=185 胶囊 `opacity: 1`、`translate: 0px 30px` |
| Escape | listbox 0、胶囊 0；输入框清空（Meta+A 选中 + Backspace 后只剩换行） |

- selfcheck：把 0.9.12 的 armed 断言换成 `menu capsule on the host-selected first item from open (0.9.15)`（检查无 `armed: false`/`if (!z.armed) continue;`、有 `reshow` 逻辑与 `appearAt` 首次显示、保留 NAV_KEYS 与 keydown 监听注册/移除），全部通过；`node --check lib/client.js` 通过。
- 打包：`dist/dsh-scroll-response-0.9.15.tgz`。

## 4. 已知边界

- 胶囊绝对定位在 listbox 内部；如果某处 DSH 弹窗的入场动画是整体位移/缩放（例如带滚动的会话界面里 listbox 从下方滑入），胶囊会像 DSH 自己的高亮一样跟着列表一起移动。这是 DSH 默认效果，插件不再额外改变胶囊的位置/动画来对抗它。
