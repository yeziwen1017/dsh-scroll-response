# 0.9.14 测试报告

- 版本：`dsh-scroll-response@0.9.14`（`lib/client.js` BUILD `0.9.14`）
- 平台：macOS，DSH 桌面版 Web 界面 `http://127.0.0.1:54049`
- 测试配置：默认（`dsh-scroll-response.config` 未设置）
- 自动化：`scripts/selfcheck.mjs`（全部通过）+ `node --check lib/client.js`

## 1. 本轮问题

0.9.12/0.9.13 把弹窗胶囊改为“默认隐藏，悬停或方向键后显示”后，用户反馈“弹窗打开出现了闪烁”。

逐帧采样（0.9.13，`/` 列表）定位：弹窗打开的第一帧 DSH 原生给选中项画了 `background-color: rgba(255,255,255,0.08)`（DSH 自己的 active 高亮），此帧 `createMenuCapsules` 还没扫到菜单、条目未带 `data-ap-menuitem`，胶囊也不存在；下一帧 zone 才建好并把原生背景设为透明，但胶囊默认 `opacity: 0`。表现就是首项“白一下”然后变暗 = 闪烁。

## 2. 修复（0.9.14）

`lib/client.js` CSS 增加（位于 `[data-ap-menuhost] [data-ap-menuitem]:hover,` 规则之前）：

```css
html[data-ap-uiskin] :is([role="listbox"],[role="menu"]) :is([role="option"],[role="menuitem"],[role="menuitemradio"],[role="menuitemcheckbox"],button,a[href]):is(:hover,:focus-visible,[aria-selected="true"],[aria-current="true"],[class*="_active"],[class*="optionActive"]){
  background-color:transparent!important;
}
```

从弹窗第一帧起就隐藏宿主原生高亮；交互后的玻璃胶囊行为不变（仍由 armed 状态决定显示）。

## 3. 实测（页面 54049，0.9.14 重载后）

| 场景 | 结果 |
| --- | --- |
| 输入 `/` 打开列表，逐帧采样首项 `background-color` | 第一帧即 `rgba(0, 0, 0, 0)`（修复前 0.9.13 第一帧为 `rgba(255,255,255,0.08)`，下一帧才透明） |
| 点加号打开列表 | 第一帧即透明：`nomenu → rgba(0, 0, 0, 0)|nocap → rgba(0, 0, 0, 0)|cap`，无高亮闪帧 |
| ArrowDown | `aria-activedescendant=...-command-1`，胶囊 `opacity: 1`，`translate 0px 64px` |
| 弹窗打开时胶囊 | `opacity: 0`；打字/过滤不显示（沿用 0.9.13） |

- 清理：输入框已清空（Meta+A + Backspace）；无 listbox / capsule 残留；`localStorage` 无 `dsh-scroll-response.*` 键（默认配置）。
- selfcheck：新增 `menu stock highlight hidden from the first frame (0.9.14)`；全部通过。`node --check lib/client.js` 通过。
- 打包：`dist/dsh-scroll-response-0.9.14.tgz`。

## 4. 已知边界

- 新 CSS 规则只负责屏蔽 `[role="listbox"]` / `[role="menu"]` 内条目自身的原生高亮背景，不创建胶囊，也不改变胶囊的显示时机。
