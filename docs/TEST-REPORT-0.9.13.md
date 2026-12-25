# 0.9.13 测试报告

- 版本：`dsh-scroll-response@0.9.13`（`lib/client.js` BUILD `0.9.13`）
- 平台：macOS，DSH 桌面版 Web 界面 `http://127.0.0.1:65516`
- 测试配置：默认（`dsh-scroll-response.config` 未设置）
- 自动化：`scripts/selfcheck.mjs`（全部通过）+ `node --check lib/client.js`

## 1. 本轮问题

0.9.12 把胶囊改成“交互前默认隐藏，指针或任意按键后显示”。用户反馈发送输入对话 / 继续输入过滤文字时胶囊仍会弹：因为 0.9.12 的 document `keydown` 对任何键都 `armed = true`，所以在 `@` 输完接着打过滤字母（`@a`）或 `/` 后打 `c`，`schedule(0)` 立即把胶囊显示到列表项上。

复现（0.9.12）：`@` 打开列表 `opacity: 0`；按 `a` 后 `opacity: 1`（选中第 0 项）——确实会弹。

## 2. 修复（0.9.13）

`lib/client.js` → `createMenuCapsules` 的 `keydown` 监听：

- 新增导航键表 `const NAV_KEYS = { ArrowDown: 1, ArrowUp: 1, Home: 1, End: 1, PageUp: 1, PageDown: 1 };`
- `onKeyDown(e)` 先判 `if (!e || !NAV_KEYS[e.key]) return;`，只有这些列表导航键才把打开的 zone 置 `armed = true` 并 `schedule(0)`。
- 文字输入（字母、数字、输入法等）、Enter、Escape、Tab 都不会让胶囊出现；鼠标悬停条目的 `point()` 仍会将 `z.armed = true` 并显示；首次按方向键后才显示并跟随 DSH 的选中项。

## 3. 实测（页面 65516，served BUILD 0.9.13，bundle 含 `const NAV_KEYS = { ArrowDown: 1 ...`）

| 场景 | 结果 |
| --- | --- |
| 输入 `@` 打开列表（90 项） | `opacity: 0`，`translate: ""` |
| 在列表里按 `a`（过滤，`aria-activedescendant=...-reference-0`，文字 `@a`） | 胶囊仍 `opacity: 0`（修复前为 1） |
| 再按 ArrowDown | selection 变为 `...-reference-1`，胶囊 `opacity: 1`，`translate 0px 203px`，矩形 [425,291,698,34] 与激活条目完全一致 |
| 鼠标移动到另一条目 | `aria-activedescendant` 变化，胶囊 `opacity: 1`，`translate 0px 68px` 跟随 |
| Escape | listbox 0，`.ap-menuCapsule` 0 |
| 输入 `/` 打开列表（28 项） | `opacity: 0` |
| 在列表里按 `c`（文字 `/c`） | 胶囊仍 `opacity: 0` |

- 清理：输入框已清空（Meta+A + Backspace）；无 listbox / capsule 残留；`localStorage` 无 `dsh-scroll-response.*` 键（默认配置）。
- selfcheck：新增 `menu capsule arms on navigation keys only (0.9.13)`，检查 NAV_KEYS 定义、`if (!e || !NAV_KEYS[e.key]) return;`、`const onKeyDown = (e) => {`；全部通过。`node --check lib/client.js` 通过。

## 4. 已知边界

- 用方向键（ArrowDown/ArrowUp/Home/End/PageUp/PageDown）之后胶囊才出现；单独按 Enter/Escape/Tab 或打字不会让它出现（Enter 仍正常选中并关闭）。
- 指针悬停仍然会显示胶囊（`point()` 设置 `armed`），这与上一版行为一致。
- 虚拟滚动列表中尚未挂载的条目无法测量；胶囊只跟随当前 DOM 中存在的 active 条目。
