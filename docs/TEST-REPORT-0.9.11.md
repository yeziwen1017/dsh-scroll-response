# 0.9.11 测试报告

- 版本：`dsh-scroll-response@0.9.11`（`lib/client.js` BUILD `0.9.11`）
- 平台：macOS，DSH 桌面版 Web 界面 `http://127.0.0.1:65516`
- 测试配置：默认（`dsh-scroll-response.config` 未设置）
- 自动化：`scripts/selfcheck.mjs`（全部通过）+ `node --check lib/client.js`

## 1. 本轮问题

用户反馈（m14496）：点击加号按钮、以及在输入框输入 `@` 或 `/` 弹出的列表里，用键盘上下键切换条目时液态玻璃胶囊不跟着走，看不出当前选中的是哪一条。DSH 默认效果是支持键盘选择的（`aria-activedescendant` / `aria-selected` 会随方向键改变），插件只是用玻璃胶囊替代了原本的高亮底色。

## 2. 修复（0.9.11）

`lib/client.js` → `createMenuCapsules`：

- 每个菜单 zone 增加一个局部 `MutationObserver`（`attributes: true, subtree: true`，`attributeFilter: ["aria-selected", "aria-current", "data-active", "aria-activedescendant", "class"]`），变化时调用 `schedule()` 进入扫描；`zoneObservers` 记录并在 `drop()` / `dispose()` 时断开。
- 新增 `markedItem(z)`：先读菜单上的 `aria-activedescendant`（按 id 匹配条目），再回退到 `aria-selected="true"` / `aria-current="true"`，最后看类名含 `optionActive` / `_active` 的条目。
- `scan()` 对已存在的 zone 比较 `markedItem(z)` 与 `z.marked`：变化时取消 glider 过渡、清 gap 计时器，把当前 zone 设为 active（上一个 zone 的胶囊淡出），调 `z.cap.moveTo(marked)`，并更新 `z.marked`。
- 指针路径同样更新 `z.marked`；菜单刚出现且指针就在某一项上时也同步记录。

## 3. 键盘 / 指针实测（页面 65516）

`/` 弹窗（8 个 command 条目）：

| 操作 | `aria-activedescendant` | 胶囊 `translate` | 胶囊矩形 |
| --- | --- | --- | --- |
| 打开（指针不在条目上） | `dsh-slash-option-command-0` | `0px 30px` | 与条目 0 一致 [425,118,698,34] |
| ArrowDown ×1 | `...-command-1` | `0px 64px` | [425,152,698,34] |
| ArrowDown ×2 | `...-command-2` | `0px 98px` | [425,186,698,34] |
| ArrowDown ×3 | `...-command-3` | `0px 132px` | [425,220,698,34] |
| ArrowDown ×4 | `...-command-4` | `0px 199px` | [425,287,698,34] |
| ArrowDown ×5 | `...-command-5` | `0px 233px` | [425,321,698,34] |
| ArrowUp ×1 | `...-command-4` | `0px 199px` | 与条目 4 一致 [425,287,698,34] |

`@` 弹窗：

| 操作 | `aria-activedescendant` | 胶囊 `translate` |
| --- | --- | --- |
| 打开 | `dsh-slash-option-reference-0` | `0px 30px` |
| ArrowDown ×1 | `...-reference-1` | `0px 64px` |
| ArrowDown ×2 | `...-reference-2` | `0px 98px` |
| 鼠标移入第 5 项（index 4） | `...-reference-4` | `0px 166px` |

- 键盘切换后胶囊的 `getBoundingClientRect()` 与当前激活条目完全重合（x/y/w/h 均一致）。
- 鼠标 hover 路径未回归：指针移入后 DSH 与胶囊均切到该条目。
- `Escape` 关闭后 `[role="listbox"]` 与 `.ap-menuCapsule` 数量均为 0，`[data-ap-menuhost]` 被清理。
- 页面默认配置：`localStorage` 中无 `dsh-scroll-response.config` / `.diag`（测试后已确认未留下测试配置）。

## 4. 已知边界

- 只监听菜单 zone 自身的属性变化；若宿主改为在菜单外部的节点上写选中状态（目前 DSH 菜单是在条目上写 `aria-selected` 与 `aria-activedescendant`），需再扩展观察对象。
- 虚拟滚动列表中尚未挂载的条目无法测量，胶囊只跟随当前 DOM 中存在的 active 条目。
