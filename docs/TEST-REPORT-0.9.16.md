# 0.9.16 测试报告

- 版本：`dsh-scroll-response@0.9.16`（`lib/client.js` BUILD `0.9.16`）
- 平台：macOS，DSH 桌面版 Web 界面 `http://127.0.0.1:65394`
- 测试配置：`{"enabled":true,"mode":"pin","target":"question","smooth":true,"smoothMs":600}`（`dsh-scroll-response.diag` 未开启）
- 自动化：`scripts/selfcheck.mjs`（全部通过）+ `node --check lib/client.js`

## 1. 本轮问题

用户反馈 DSH 越用越卡：切换会话要等、鼠标滚动也有点卡。上一轮 A/B 实测（插件开 / 关）显示切换会话耗时 129–179ms vs 126–174ms、滚轮帧均 9.0 vs 8.4ms、空闲时 rAF 0 次，主要开销来自重会话（约 7500 元素）切换时的整页重建与「加载更早」；但静态审查发现插件自身在每次 body 的 childList 批次上仍有两次明显多余的扫描：

- `outline` 的 `railMaskObserver` 直接以 `markRailNavs` 作回调（没有合并），每个 mutation 批次同步执行 `document.querySelectorAll("nav")` 并对每个 nav 再查询一次；
- `createMenuCapsules` 的 observer 无条件 `schedule()`，没有菜单打开时也会以 16ms 节拍全文档 `querySelectorAll(MENUS)`。

## 2. 修复（0.9.16）

- **rail 扫描合并**：新增 `railMaskTimer`、`scheduleMarkRailNavs()`（首次触发后 80ms `setTimeout` 合并一批）、`cancelMarkRailNavs()`；`railMaskObserver = new MutationObserver(scheduleMarkRailNavs)`；`updateOutlineMask(false)` 里先 `cancelMarkRailNavs()` 再 disconnect。
- **menu 扫描按需**：`createMenuCapsules` 新增 `hasMenuAdditions(records)` —— 已有 zone（菜单开着）时返回 true；否则只检查 `addedNodes` 里的元素是否 `matches(MENUS)` 或 `querySelector(MENUS)`。observer 回调改为 `if (hasMenuAdditions(records)) schedule();`。已存在的菜单仍由 `pointerover`/`pointermove` 的 `point()` 或后续扫描发现。
- 其余 observer 原本就已有 rAF / 120ms / 16ms 合并，本次未动。

## 3. 实测（页面 65394，0.9.16 重载后）

- **加载确认**：插件 bundle 含 `const BUILD = "0.9.16"`、`scheduleMarkRailNavs`、`hasMenuAdditions`。
- **加号按钮弹窗**（`.JZLxKW_add`）：点击后 listbox 在 t=53ms 出现（`aria-selected` 首项 `...-command-0`）；t=97ms 胶囊出现，`opacity: 1`、`translate: 0px 30px`，矩形与首项一致；ArrowDown 后 `aria-activedescendant=...-command-1`、胶囊 `0px 64px`；Escape 后 listbox 0、胶囊 0。
- **切换会话**：点侧边栏「滚动插件」→ 标题变为「滚动插件 — DeepSeek Harness」，渲染 29 个 flow 行（约 704ms，含数据加载）；再切回「会话切换与流式平滑滚动」→ 238 个 flow 行（约 800ms）。此耗时包含会话数据加载，不是纯插件耗时。
- selfcheck 全部通过（含全部行为测试），`node --check lib/client.js` 通过。
- 打包：`dist/dsh-scroll-response-0.9.16.tgz`。

## 4. 已知边界

- 切换会话的体感耗时主要由会话数据加载与整页重建决定，0.9.16 只减少插件侧的扫描工作，不改变 DSH 的加载路径。
