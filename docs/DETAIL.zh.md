| 深色主题实图 | 浅色主题实图 |
| --- | --- |
| ![深色主题：侧栏胶囊、时间线刻度、对话与输入框蓝色焦点环](preview-dark.jpg) | ![浅色主题：同一会话、同一组参数，白底下的玻璃层次与蓝色焦点环](preview-light.jpg) |

# 滚动响应

答完不追尾。一轮回答结束后，把这一轮答案的开头平滑滚到视口顶部，从头开始读，不用再往上翻一屏。

## 三种滚动模式

- **回开头**：只要你没有主动滚离底部或用大纲/箭头跳转（切走会话不算打断），回答结束后就以五次缓动回到选定的「停靠位置」（答案开头或本轮问题），与是否开启「流式平滑跟尾」无关。
- **固定开头**：流式输出时把选定的「停靠位置」钉在视口顶部；手动滚动离开、点大纲或点箭头后交还 DSH（本轮不再强行钉回）。
- **DSH默认**：插件完全不接管滚动，回答区域按 DSH 默认规则跟随；回到底部箭头、时间线大纲等其它功能照常工作。

（0.9.7 起）流式跟尾时 DSH 继续拥有 `scrollTop` 与排版，插件只在「回开头」模式下叠一层 `transform` 视觉缓冲（见文末 0.9.7–0.9.8 一节）；原来的「切走再切回」位置恢复与 `scrollTop` 接管实现已删除，完全交还 DSH。

停靠位置可选「答案开头」或「本轮问题」；问题太长时自动调整落点，让问题结尾和答案开头同时可见。模型没额度、被中断等失败回合完全不跳转。

## 切走再切回

（0.9.7 起）会话切走再切回时的阅读位置恢复完全交给 DSH 原生：插件不再记录/还原位置、不再点击「加载更早」、也不再拦截切换过程。

## 会呼吸的箭头

「回到底部」按钮和时间线卡片换成 macOS 27 风格的液态玻璃透镜：先用 SVG `feDisplacementMap` 生成一张按元素尺寸算的圆角矩形位移场，让边缘把背后的内容真实弯折（真折射，不是单纯的模糊），再叠上饱和度提升、上亮下暗的 Fresnel 边缘高光；按压时从光标处绽放光晕、聚焦时有白+蓝双色环；原先悬停时扫过的那道高光已取消。滤镜顺序是「先模糊后位移」——反过来写会把弯曲抹平，只剩一层磨砂。出现动画可选位移淡入或原地渐隐，各自的时长和滚动时长都有滑块可调。

**按钮悬停反馈**（0.7.15 新增）：鼠标移入箭头或胶囊里的三横线按钮时，按钮上移 2px、阴影加深、底色加深 8%，过渡 150ms ease-out，鼠标变成手形；移出时按同一条曲线平滑恢复，不再有整颗按钮的弹性放大。上移会让命中区域跟着抬起——光标若正好停在按钮最底部的 2px 上，`:hover` 会在「抬起 → 移出 → 落下 → 又移入」之间抖动，所以悬停状态同时用一个属性镜像，只有指针离开按钮未抬起时的原始区域才清除；玻璃、毛玻璃、普通三种样式和胶囊展开共用这套反馈。

**图标悬停胶囊**（0.7.18 重构）：悬停底色不再由每颗图标自己撑出一个 34px 圆斑，而是共用一颗 24px 半透明玻璃圆形胶囊——0.5px 内描边高光、1px 上缘高光与柔和内发光，位于 34px 按钮内、上下左右各留 5px，不贴边框（`corner-shape:round` 抵消 DSH 全局 squircle，让 50% 圆角仍是正圆）。指针从箭头移到三横线（或反过来）时，胶囊用与大纲选中胶囊同一套弹簧（刚度 520、阻尼 31，ζ≈0.68）滑向新图标中心，移动中沿移动方向拉长（上限 1.26 倍）、到位轻微弹性回弹。`data-ap-lens`（`arrow` / `ham`）选目标；按钮宽度 34↔64px 过渡期间指针监听不追三横线（它会从静止的光标下滑过），transitionend 后按指针位置重读一次图标；键盘 focus-visible 与大纲打开（PILL_OPEN）时胶囊也停在对应图标上；退出 ghost 会清掉胶囊。0.7.19 把展开胶囊的宽度从 76px 收到 64px：两颗图标中心距 42→30px，两颗 24px 胶囊之间只留 6px 空隙。0.7.20 把这条弹簧与大纲选中胶囊的阻尼从 25 提到 31（ζ 0.55→0.68），过冲量从行程的约 13% 收到约 5%，仍保留一点弹性落位。

| 深色 | 浅色 |
| --- | --- |
| ![](arrow-glass-dark.png) | ![](arrow-glass-light.png) |

## 时间线大纲卡片

独立开关。打开后，悬停右侧时间线的某轮横线，会弹出一张卡片：**顶部**是这一轮你发的问题，最多两行、超出用 `...` 结尾；**下面**是回答的分段标题（H1–H6 按层级缩进），没有标题时退回段落开头，单行、超出用 `...` 结尾。问题和每个条目都能点，点击带滚动动画跳到对应位置，速度用「大纲滚动时长」滑块调节（0–1200ms，最左端「瞬间」）。鼠标留在卡片内可连续点多个，移开才淡出。

**首次悬停等待**（0.7.4 新增，0.7.7 增强）：从会话列表滑向时间线时，鼠标停在第一个标记上要满「首次悬停等待」滑块设定的时长（默认 400ms，0–1500ms，0 = 立即弹出）才弹卡片，避免只是路过误触；等待期间滑走则不弹。卡片一旦弹出，在时间线上移向其他标记时需在目标标记上停留 180ms 才切换（防止斜向移动时误触上下相邻的时间线刻度），鼠标彻底离开时间线和卡片 600ms 后重新布防，下次回来又要等。久远未加载的轮次悬停时会静默调用 DSH 预加载该轮完整大纲；点击则会加载对应页历史再跳转。

**箭头按钮上的大纲**：开启「时间线大纲卡片」后，右下角跳转箭头悬停会展开成胶囊并露出一个三横线按钮，点它弹出**钉在箭头上方的大纲浮层**（当前这轮的问题 + 回答标题，点哪条跳哪条）。浮层打开后滚动对话不会关，内容跟着视口顶部当前这一轮自动切换（scroll-spy）；再点三横线、按 `Esc` 或点浮层外面即可关闭，`Esc` 关闭后焦点回到三横线按钮。点箭头本体仍然是回到底部。若箭头在胶囊展开时消失（滚到最底部），胶囊会先保持右边缘不动、从左向右收拢回圆形箭头，再淡出。浮层最大高度为视口的 70%，超出在卡片内部滚动。

**胶囊出现方式**（0.7.9 新增）：默认「悬停展开」——移到箭头上向左展开成胶囊并滑出三横线按钮，移开后按「移开后恢复延迟」（0–1500ms，默认 0 = 立即）收拢回圆形箭头；也可选「自动展开」——大纲加载好后胶囊自动展开、无需悬停，滚到底部时先收缩成箭头，再按「出现动画」的设置消失。

**大纲消失方式**（0.7.9 新增）：默认保持到 `Esc` / 点外面关闭；选「离开后自动消失」后，鼠标离开大纲浮层超过「离开后消失延迟」（200–3000ms，默认 800ms）自动关闭，鼠标回到卡片上则取消。仅对箭头胶囊打开的大纲生效。

**入场动效**（0.7.11 优化）：卡片从自己的锚点展开——时间线卡片从所悬停标记的中心、箭头卡片从箭头的中心，以 0.32s 的轻微回弹缩放（0.92 → 1）配 0.2s 淡入；条目再按 14ms 的间隔依次上浮出现（最多错峰 8 行）。在时间线不同标记之间切换时只做 0.18s 的轻量过渡，不重播整套入场；滚动对话触发 scroll-spy 换轮时同样不播入场动画。系统开启「减少动态效果」时所有动画关闭。

**退场动效**（0.7.14 新增）：关闭大纲卡片时不再立刻消失，而是把入场动画倒着播一遍——0.2s 淡出 + 0.32s 缩回并下移（1 → 0.92、下移 6px），播完再移除卡片。`Esc`、再点三横线、点卡片外面、滚离或「离开后自动消失」都走这个退场；时间线标记间切换、scroll-spy 换轮这类原地替换不播退场。系统开启「减少动态效果」时仍立即关闭。

**选中胶囊**（0.7.16 新增）：大纲里当前悬停或点选的条目不再用整行色块，而是一颗半透明玻璃胶囊做底，胶囊边缘有一圈 0.5px 的高光描边（上沿更亮）。鼠标在条目间移动时，胶囊用弹簧（刚度 520、阻尼 31，ζ≈0.68）滑向新位置：移动中沿移动方向拉长（scaleY 随速度增大，最高 1.26，0.8.1 起改以胶囊中心为锚点，和账户弹窗胶囊一致），到位后轻轻过冲一下再回落到 1:1（0.7.20 把阻尼从 25 提到 31，过冲从行程的约 13% 收到约 5%）；点击某条后胶囊留在那条上，指针离开列表时回到它（没点过则淡出）。系统开启「减少动态效果」时直接落位、不滑动。

**液态玻璃材质**（0.8.2 新增）：选中胶囊从磨砂玻璃改成更接近 Apple Liquid Glass 的「清透玻璃」：底色压到很低 alpha 的白色渐变（暗色 0.10 → 0.035 → 0.065，亮色 0.46 → 0.16 → 0.30），`backdrop-filter` 的 blur 由 8px 降到 2.5px（saturate 165% / brightness 1.05），背后文字依旧透得出来。1px 玻璃边缘由 `::before` 的 conic-gradient 圆环画成（`mask-composite:exclude` 只留 1px 边；顶部最亮、底部最暗，夹着一点极弱的冷/暖色散，例如暗色 `rgba(200,228,255,.40)` 与 `rgba(255,240,224,.22)`），另加 `inset 0 0 3px 1px rgba(255,255,255,.10)` 的柔和内棱与上下两条 `inset` 1px 高光。0.8.3 去掉了 0.8.2 试过的斜向镜面高光带（`::after` 与 `--ap-sheen` 变量已删除）——实际看下来有点怪，所以现在只有清透底色、玻璃边环和内棱高光。移动中的拉长补上了横向压扁（squash & stretch：`scale(squash, 1+stretch)`，`squash = 1 − min(.12, stretch × .45)`），弹簧仍是 520 / 31 不变；`overflow:hidden` 让高光带被胶囊圆角裁掉。

**点击反馈**（0.8.4 新增，0.8.5 改为逐帧弹簧，0.8.101 精简）：按在胶囊上（侧边栏 / 面板 / 设置导航 / 大纲卡片 / 菜单胶囊都适用）时，胶囊缩到 scale(0.955, 0.94)（`--ap-press-x` / `--ap-press-y`），按下点出现一枚 16px 的针尖大小镜面微光点。回弹仍是和位置同一套逐帧弹簧（rAF，子步 1/240）：按下段 K 3200 / ζ 0.85，松开段 K 1600 / ζ 0.42（pointerdown 后 220ms 释放），过冲约 1% 后归位 1:1；微光点的 opacity 由同一个弹簧量逐帧写入（不用 CSS transition），归位后不残留。0.8.101 去掉了 `.ap-capRing` 光弧涟漪及其 WAAPI 动画（在右侧玻璃上读成一道扫过的白线）；按下也不再切换 `ap-capDown`、不改 `::before` 的边缘滤镜 / 位移，也不强制读取 `offsetWidth` 触发同步布局——点击时不增加样式重算，滑动中的胶囊点击更跟手。大纲滚动区左右仍各留 4px（`margin: 0 -4px; padding: 0 4px`），胶囊过冲放大时不会被卡片裁掉。实现：`makeCapsulePress(capsule)` 监听 pointerdown（只做视觉，不拦截宿主的点击），`prefers-reduced-motion: reduce` 时跳过。

**设置项按选择显示**：出现动画选「位移淡入」只显示位移动画时长，选「原地渐隐」只显示渐隐动画时长；胶囊出现方式选「悬停展开」才显示移开后恢复延迟；大纲消失方式选「离开后自动消失」才显示离开后消失延迟。

## 侧边栏胶囊与 DSH 工作区液态玻璃效果

**侧边栏胶囊**（0.7.22 新增，0.7.30 完善）：左侧「工作区」里的会话行和工作区文件夹行共用一颗 `ap-outlineCapsule ap-sideCapsule` 玻璃胶囊（`createSidebarCapsule`，弹簧复用大纲胶囊：刚度 520、阻尼 31、移动中沿方向拉长）。指针在行间移动时胶囊滑到新行；停在非选中的行上时，当前选中的会话行会恢复 DSH 自带的选中阴影（`data-ap-capaway`），避免两行同时高亮。滚动侧边栏时胶囊冻在屏幕上的原位（`cap.freeze()`）不跟列表滚，滚动停止 140ms 后用 `document.elementFromPoint` 看指针下有没有行——有就滑过去，没有就留在原地。指针离开工作区时，胶囊在最后一个位置淡出缩小（`--ap-cap-k` 1→0.7、opacity→0，0.16s），180ms 后回到选中的会话行并弹着淡入；指针是从选中的那一行离开时胶囊不动。鼠标再次进入工作区落在某一行时，胶囊直接出现在该行（`snapTo()`，不再从激活行滑过来），之后在行间移动仍是弹簧动画。`prefers-reduced-motion: reduce` 时全部直落。

**悬停意图**（0.7.35 新增，0.7.36 提速，0.8.0 按移动方向提速）：侧边栏、全局面板、设置导航与大纲卡片的胶囊都加了 30ms 的停留判定（`CAPSULE_SETTLE_MS`）：指针进入一行后要停够 30ms 且 20ms 内没有继续移动（`pointermove` 记录 `lastMoveAt`），胶囊才滑向那一行（0.7.36 把 100ms / 70ms / 50ms 缩短为 30ms / 20ms / 15ms，指针停住后约 30ms 内就提交，不再有「等一会」的迟滞），`data-ap-capaway` / `data-ap-panelaway` / `data-ap-setaway` 的切换也推迟到那一刻（`opts.onMove` 回调）。所以指针只是斜着掠过另一行再离开（或继续移向下一行）时，胶囊留在原处，不会先跳过去再消失。0.8.0 起按指针移动方向区分意图：进入一行时若本次位移以纵向为主（`|dy| > |dx|`，即沿列表上下扫行），跳过 30ms 停留判定、立即跟随；横向 / 斜向掠过仍走 30ms 停留判定。从侧边栏外直接进入时仍立即 `snapTo()`，不受此限。**0.8.1 起所有胶囊只用同一套弹簧**：删掉了 0.8.0 扫行时临时加硬的 `K_SWEEP` 3000 / `C_SWEEP` 75，侧边栏、全局面板、设置导航与大纲卡片都和账户弹窗的菜单胶囊一样用 K 520 / C 31（ζ≈0.68），位移、拉长和过冲幅度完全一致；扫行仍然跳过停留判定，只是不再「傻快」地弹射。

**菜单让出**（0.8.5 新增）：指针进入自带胶囊的弹出菜单（带 `data-ap-menuhost` 的会话操作菜单 / 「更多会话视图」列表等）时，侧边栏与全局面板的胶囊先淡出让位（`shrinkAway()` + `data-ap-capaway` / `data-ap-panelaway`，激活行恢复宿主自带的选中阴影），菜单自己的胶囊照常滑动；指针离开菜单、或菜单关闭后约 180ms，侧边栏胶囊回到激活条目（`enterMenu` / `leaveMenu` / `onDocOver` 在 document 捕获阶段监听 `pointerover`，`sync()` 用 `elementFromPoint` 补上「菜单就在指针下打开」的情况）。

**侧边栏全局面板胶囊**（0.7.34 新增）：工作区上方的全局面板列表（`[data-sidebar-scrollport] > nav` 里的 `button:not([class*="Unpin"])`，即插件 / 插件市场 / … / 更多）也穿上同一颗 `ap-outlineCapsule ap-sideCapsule` 玻璃胶囊（`createSidebarCapsule` 的 panel 部分，`data-ap-panelcapsule`），并与工作区胶囊联动。指针进入面板（`pointerenter`）时工作区胶囊从当前位置淡出缩小（`shrinkAway()`）、工作区树标记 `data-ap-capaway`，选中的会话行恢复 DSH 自带选中阴影；指针进入工作区时面板胶囊同样淡出、面板标记 `data-ap-panelaway`。进入面板条目时胶囊直接出现在鼠标所在行（`snapTo()`），在条目间移动仍是弹簧动画；离开整个侧边栏时两颗胶囊各自 180ms 后回到自己的激活条目（面板的激活条目是 `button[aria-current]`，如 `aria-current="page"`）。宿主把面板条目的选中 / 悬停底色画在条目外层 div 与「更多」按钮上，这些底色在胶囊所在条目上被透明化，`button[aria-current]` 条目在胶囊离开（`data-ap-panelaway`）时恢复宿主底色。面板滚动时与工作区规则一致：`cap.freeze()`，停止 140ms 后用 `document.elementFromPoint` 决定是否跟随指针。宽条目里悬停才出现的「取消固定」按钮（`*panelUnpin`）不算一行。

**设置弹窗左侧导航胶囊**（0.7.32 新增）：设置弹窗左侧的导航条目（`role="dialog"` 里的 `button[aria-current="true"]` 所在列表）也穿上同一颗 `ap-sideCapsule` 玻璃胶囊（`createSettingsCapsule`，`data-ap-setnav`）。胶囊停在 `aria-current="true"` 的条目上并不画宿主选中底色；悬停其他条目时胶囊弹簧滑过去、原激活条目恢复 DSH 自带选中背景（`data-ap-setaway`）；点击并切换条目后旧条目的阴影消失。离开条目区域的行为与工作区一致：从激活条目离开胶囊不动，从其他条目离开时胶囊先缩小淡出，180ms 后弹回激活条目。列表自己滚动时胶囊跟着滚，140ms 后用 `document.elementFromPoint` 决定是否跟随指针；滚动期间同样 `cap.freeze()`。**0.8.7**：胶囊被放进一个 `.ap-setClip` 裁剪层（绝对定位 `inset:0`、`overflow:hidden`、`pointer-events:none`）——弹簧拉伸/过冲不再超出 `overflow-y:auto` 的导航列表，不再闪出右侧竖滚动条或底部横滚动条（动画本身没改）。**0.8.8**：裁剪层里的胶囊左右各让 3px（`left:3px;width:calc(100% - 6px)`，与侧边栏一致），并删掉 JS 里写死的 `capsule.style.width`（由 CSS 百分比跟着列表宽度走）——出现时 0.7→1 的过冲（峰值 k≈1.029，宽 187.34 < 188）不再被裁剪层切掉左右两边，圆角完整。

**DSH 工作区液态玻璃效果**（原「DSH 默认界面胶囊」，0.7.26 收窄范围）：开关 `uiCapsule`。`html[data-ap-uiskin]` 下保留两处外观改动——「更多会话视图」按钮（`aria-label="更多会话视图"`）悬停 / 展开时的玻璃底；以及所有 `[role="menu"]` / `[role="listbox"]` 弹出菜单的 `menuitem*` / `option` 条目共用一颗 `ap-menuCapsule` 弹簧胶囊（`createMenuCapsules` / `makeZoneCapsule`），指针在条目间移动时滑过去。输入框的弹窗（「+」指令列表、模型、权限菜单）从 0.8.13 / 0.8.14 起也参与，悬停 / 按压 / 滚动规则与其他菜单一致。只改外观，不改任何点击 / 选中逻辑；关闭开关后 `data-ap-uiskin` 被移除，并停用侧边栏、设置弹窗导航与菜单胶囊。**0.8.1 残影修复**：宿主会在指针所在的菜单条目上自己画一层平底色（`background: var(--dsw-alias-interactive-bg-hover)`，如模型选择卡片里 `htuFrW_optionActive`、账户弹窗里 `:hover`），胶囊还在半路时那一行已经亮了，看起来像跟着胶囊的残影。现在被加上 `data-ap-menuhost` 的菜单里，`[data-ap-menuitem]:hover / :focus-visible / [class*="optionActive"]` 的背景色被强制透明（`background-color: transparent !important`），移动的玻璃胶囊成为唯一高亮，和侧边栏行的处理一致。

**菜单胶囊响应优化**（0.8.6 新增）：弹出菜单（`[role="menu"]` / `[role="listbox"]`）的胶囊有两处拖慢。一是 `composerOwned()`：每次新菜单出现都用 `document.querySelectorAll("body *")` 扫整页找 `anchor-name`（一万多节点时一次 85–250ms），再加上 MutationObserver 的 `schedule(80)` 等 80ms，点开菜单后胶囊总要慢半拍；二是 `pointerover` 在菜单刚出现、胶囊还没建好时就已到达，之后指针不动就再没有 `pointerover`，胶囊得等用户挪一下鼠标才会出现。现在 `composerOwned()` 只在 `.JZLxKW_card`（输入框卡片，约 75 个元素，~1ms）里查锚点，并修掉「锚点属于别的菜单、但输入框有焦点时被误判为 composer 菜单而永久 `skipped`」的旧 bug；`schedule()` 默认延迟 80 → 16ms；`pointermove` / `pointerover` 记录指针坐标，`scan()` 新建胶囊时用 `pointerItem(z)` 量条目矩形，指针已落在某个条目上就直接 `moveTo()`，不用再动鼠标。实测：点开菜单 → 菜单出现 ~69ms、胶囊 ~91ms、~146ms 不透明度到 1；不移动指针时胶囊矩形已等于指针所在条目矩形，之后条目间移动照常跟随。菜单胶囊悬停的长任务（dsh-context 面板打开、约 7k 节点时每步 60–95ms）在改动后同序列为 0。

**左下角账号菜单按钮玻璃胶囊**（0.8.9 新增）：左下角「账号菜单」按钮（`button[aria-label="账号菜单"]`）在鼠标悬停时也穿上同款 `ap-outlineCapsule` 玻璃（`createAccountCapsule`，按钮子元素 `div.ap-accountCapsule`，状态 `data-ap-acglass`）；尺寸跟按钮一致（260×44，圆角 12px），宿主 hover 底色在玻璃显示时透明化。按下时复用 `makeCapsulePress`（`--ap-press-x/y` 压缩 0.955×0.94 + 径向高光核 + 玻璃环 + 弹簧回弹）。点击后弹出账号菜单，指针滑进菜单时 `pointerout` 移除 `data-ap-acglass` → 按钮玻璃淡出，恢复 DSH 默认外观（无 hover 底），菜单自己的 `ap-menuCapsule` 玻璃照常。关闭 `uiCapsule` 时一并停用。

**「新会话」按钮玻璃胶囊**（0.8.10 新增）：侧边栏顶部的「新会话」按钮（`button.kB3qhq_newSession`）也复用 `createAccountCapsule`（选择器 `button[aria-label="账号菜单"], button.kB3qhq_newSession`）：悬停时显示同尺寸 256×38、12px 圆角的 `ap-accountCapsule` 玻璃（`data-ap-acglass`），宿主 hover 底透明化；按下复用 `makeCapsulePress`（0.955×0.94 压缩 + 高光核 + 玻璃环 + 弹簧回弹）；玻璃显示时把按钮的 `overflow:hidden` 临时放开（`[data-ap-acglass]{overflow:visible}`），回弹过冲 ~1% 不再被裁；胶囊以 `left:-1px;width:calc(100% + 2px)` 盖住按钮的 1px 边框；鼠标移走即淡出，恢复 DSH 默认外观。

**侧边栏「收起侧边栏」按钮玻璃胶囊**（0.8.11 新增）：侧边栏顶部的折叠按钮（`button[data-sidebar-toggle="true"]`，展开态 28×28 / 8px 圆角，收起后变成 36×36 / 12px 圆角的「打开侧边栏」按钮）同样复用 `createAccountCapsule`：悬停显示玻璃（`data-ap-acglass`，宿主 hover 底透明化），按下复用 `makeCapsulePress`，移走淡出。胶囊圆角用 `border-radius:inherit` 跟随按钮两种形状。

**输入框与标题栏按钮玻璃胶囊**（0.8.12 新增）：输入框的加号（`button.JZLxKW_add`）、权限（`button.SJRB_q_trigger`）、模型（`button.htuFrW_trigger`）、语音（`button.pn0E2q_trigger`）、发送（`button.JZLxKW_primary`）和「更多会话视图」（`button.kiGsTW_viewsMore`）、「显示会话面板」（`button[data-session-panel-toggle]`）、「展开底部面板」（`button[data-dsh-bottom-toggle]`）、「更多操作」（`button[data-context-menu-trigger][aria-label="更多操作"]`）也加入 `createAccountCapsule`：悬停显示同尺寸、同圆角的 `ap-accountCapsule` 玻璃（`data-ap-acglass`，宿主 hover 底色透明化），按下复用 `makeCapsulePress`，移走淡出。这些按钮原先 `position:static`，现在加 `position:relative;isolation:isolate`，玻璃层 `z-index:-1`（在按钮自身背景之上、图标 / 文字之下；不给子元素加 `z-index`，因为其中还有绝对定位的子 span）。原来「更多会话视图」的旧静态 hover 玻璃规则已删除，改走这套胶囊。点开菜单后指针移进菜单，`pointerout` 去掉 `data-ap-acglass`，按钮回到 DSH 默认外观（例如加号恢复灰色圆形底）。
**按钮胶囊补全与菜单胶囊放开**（0.8.13 新增）：`createAccountCapsule` 的按钮集合再补上「视图选项」（`button[aria-label="视图选项"]`）、「添加工作区」（`button[aria-label="添加工作区"]`）、「打开右侧边栏」（`button[data-sidebar-right-expand]`，收起右侧后顶栏出现的那颗）、语音录音态的圆形按钮（`button.pn0E2q_roundButton`）、「搜索会话」（`button.Kjh-qa_searchButton`）和搜索框里的叉形「清除搜索」（`button.Kjh-qa_clearButton`）。胶囊改用 `border-radius:inherit;corner-shape:inherit` 跟随宿主：发送按钮因此是正圆（32×32，与 DSH 默认一致），视图选项 / 添加工作区等仍是 8px 圆角方片。侧边栏折叠按钮里的裸 `<svg>` 加 `position:relative;z-index:1`，胶囊不再盖住图标（图标发浅、不清晰的问题）。`createMenuCapsules` 放行 composer 内部的 `role="menu"` 弹窗：模型选择菜单、访问模式（权限）菜单悬停时出现 `ap-menuCapsule`，条目间仍是同一套弹簧；`role="listbox"` 的「+」指令列表仍跳过。

**「+」指令列表胶囊**（0.8.14 新增）：`createMenuCapsules` 不再跳过输入框内的 `role="listbox"` 弹窗（`composerOwned()` 已删除）。点击「+」出现的指令列表（`z8WDjq_viewport`，16 个 `role="option"`、可滚动）现在也有 `ap-menuCapsule`：悬停同样用 K520/C31 弹簧滑动跟手，按下走 `makeCapsulePress` 的压缩 / 玻璃环 / 回弹，列表滚动时 `refresh()` 重算目标并跟随指针下的条目。`[data-ap-menuitem]` 的宿主高亮透明化补上 `[aria-selected="true"]` 和 `[class*="_active"]`（指令列表当前项的 `z8WDjq_active`），让玻璃胶囊成为唯一高亮。模型 / 权限菜单照旧。

**桌面端标题栏按钮胶囊**（0.8.15 新增）：macOS 桌面端把侧边栏完全收起后，布局组件会在标题栏（红绿灯右边、`shell.leading` 槽）渲染两个 28×28 图标按钮——`button[data-sidebar-opener]`「打开侧边栏」和 `button.xoYuoq_iconButton`「新建会话」（`HeaderLeadingControls`，`className=HeaderLeadingControls_module_css_default.iconButton` 的哈希类名就是 `xoYuoq_iconButton`）。它们既不是侧边栏里的 `button[data-sidebar-toggle="true"]`，也不是 `button.kB3qhq_newSession`，所以 0.8.13 之前 `createAccountCapsule` 的 `BTN` 选择器抓不到它们，悬停没有玻璃胶囊。0.8.15 把这两个选择器同时加进 `BTN` 和账号胶囊那组 CSS：`position:relative`、`> span` 和 `> svg` 的 `z-index:1`、`> .ap-accountCapsule` 的 100%×100% 定位、`[data-ap-acglass]` 显隐、`html[data-ap-uiskin]` 下的宿主底色透明化，并 `border-radius:inherit` 跟随按钮的 8px（`--dsw-radius-sm`）。浏览器版没有这些控件（`leadingMounted = drawer || darwin && sidebarCollapsed`），验证时可在 Chrome 里 `document.documentElement.setAttribute("data-platform","darwin")` 后再折叠侧边栏。同一批还补上了标题栏右侧那一组 28×28 图标按钮：`button[data-dockkit-add-tab]`（新标签页）、`button[data-dockkit-split-button]`（分栏）、`button[data-sidebar-right-mode="fullscreen"]`（全屏）和 `button[data-sidebar-right-toggle="true"]`（收起右侧边栏）。它们和左右侧栏按钮一样是 8px 圆角、悬停宿主底色 `--dsw-alias-interactive-bg-hover`，加进同一组 `BTN` 与 CSS 后悬停出玻璃、按压有反馈。

**0.8.16 修复**：上面四个右侧按钮的 `> svg` 规则此前只在最后一个选择器上带了 `> svg`，前三个 `svg` 没拿到 `position:relative;z-index:1`，悬停时被玻璃板盖住图标；另外它们的 `[data-ap-acglass]` 条件在 opacity 规则里漏了，鼠标移走后胶囊仍停在 opacity:1。现在每个选择器都带 `> svg` 和 `[data-ap-acglass]`。

**开始页引导卡片胶囊**（0.8.17 新增）：右侧边栏「开始」页的 `.FlLRca_grid` 引导卡片（文件 / 侧边对话 / Git / 线索收集 / 任务管理 / 上下文 / 新建终端 / 浏览器 / Agent 浏览器 / 更多）每个 grid 一颗独立的 `ap-guideCapsule`（`createGuideCapsules()`，复用 `makeZoneCapsule` 的 K520/C31 弹簧）：鼠标在卡片间移动时胶囊弹簧式滑过去（带拉伸）；按下走 `makeCapsulePress` 的压缩 / 玻璃环 / 回弹；键盘 Tab 聚焦卡片也会显示；指针离开 grid 淡出。层级：grid `position:relative;isolation:isolate`，胶囊 `z-index:1`，卡片直属子元素 `position:relative;z-index:2`——玻璃在卡片背景之上、图标与文字之下（不会被遮挡）；悬停时宿主 `.FlLRca_card:hover` 背景被置透明，玻璃成为唯一高亮。分栏后每个 pane 的 grid 各有自己的 zone / capsule（`zones` 按 grid 元素分开，`data-ap-guidehost` 每 grid 一个），互不干扰；切换 tab / 关闭分栏时 zone 自动 drop。

**0.8.18 修复与液态玻璃背景**：开始页引导卡片胶囊左右滑动时，胶囊的横向拉伸（`scale 1.16`）会把 `.FlLRca_root` 的 `scrollWidth` 短暂撑大约 3px；该容器是 `overflow:auto`，横向滚动条一出现就吃掉几 px 高度，页面内容随之上下抖。现在 `data-ap-uiskin` 开启时给 `.FlLRca_root:has([data-ap-guidehost])` 加上 `overflow-x:hidden`，横向溢出被裁掉、不再出现滚动条。同时 `uiCapsule` 开关下的两块大表面也换成胶囊同款液态玻璃底：左侧边栏整列（`.PIRFFq_sidebarCol`，含 macOS 的 `data-platform=darwin` 高优先级规则，盖掉原来的 vibrancy wash）和输入框卡片（`.JZLxKW_card`，原本 `--dsw-specific-input-major` 灰底）改为半透明渐变 + `backdrop-filter` + inset 高光描边；亮色主题有单独一套更亮的玻璃，尺寸、圆角、文字和交互都不变。

**0.8.19 更透的侧栏玻璃与画布配色**：左侧边栏玻璃面的白层再减薄（深色：顶部径向 `rgba(255,255,255,.10)`→`.055`，竖向渐变 `.055/.012/.035`→`.030/.006/.018`，`brightness(1.06)`→`1.02`，内高光相应减弱；浅色：`.55/.48/.26/.34`→`.34/.28/.12/.19`，`brightness(1.03)`→`1.01`），背景更容易透出来。同时 `uiCapsule` 开启时把基础背景色 `--dsw-alias-bg-base` 换成更柔和的冷调：深色 `#151517`→`#1b1f27`、浅色 `#fff`→`#f3f6fa`。`body`、`.PIRFFq_frame` 和 macOS 的 `.PIRFFq_centerCol` 都读这个 token，右侧整片背景随之统一，不再是和玻璃板割裂的纯黑/纯白。

**0.8.20 画布配色改中性**：0.8.19 的深色背景偏蓝（`#1b1f27`）用户反馈不喜欢、更不搭，改成中性深灰 `#1c1c1e`；浅色也从偏冷的 `#f3f6fa` 改为中性柔和白 `#f5f5f7`。仍只在 `uiCapsule` 开启时生效。

**0.8.21 输入框玻璃与侧边栏统一**：输入框 `.JZLxKW_card` 的玻璃改用与侧边栏同一套配方（顶部径向高光 130% 55% at 8% 0% + 竖向三段渐变 + `backdrop-filter: blur(22px) saturate(180%) brightness(1.02)`（亮色 160%/1.01）+ 四边 inset 描边 + 24px 内发光），白层比侧边栏再低一档（深色 `.045/.024/.004/.014`，浅色 `.28/.24/.10/.16`），并保留原来的 `0 1px 2px` 投影，看起来更透、和侧边栏一致。

**0.8.22 深色画布色按用户指定调整**：深色 `--dsw-alias-bg-base` 从 `#1c1c1e` 改为用户给的 `rgb(32,33,35)`（`#202123`）；浅色 `#f5f5f7` 不变。

**0.8.23 深色画布再浅一档**：深色 `--dsw-alias-bg-base` 从 `rgb(32,33,35)` 调到 `rgb(38,39,42)`（`#26272a`）。

**0.8.24 消息操作栏液态玻璃**：每条问题和回答下方的操作按钮（复制 / 好的回答 / 有问题的回答 / 在上下文视图中查看此轮 / 在新对话中分支 / 用量 / 回退到此消息 …）共用一颗会滑动的玻璃胶囊（`createActionCapsules()`，每个 `.ZITbJG_actions` 一颗，复用 `makeZoneCapsule` 的 K520/C31 弹簧和 `makeCapsulePress` 的压缩 / 玻璃环 / 回弹）。按钮压在胶囊上方（`z-index:1`），图标文字不被遮挡，并中和宿主的 hover 底色。这些按钮打开的弹窗沿用同样效果：回退弹窗的选项（`.dsh-rewind-popover-option`）和「提交反馈」对话框的分类标签（`.GSsNcq_chip`）也各有一颗可移动、可按压的胶囊；分栏 / 多个会话各有各自的操作条，互不干扰。

**0.8.25 输入框玻璃分层升级 + 胶囊外阴影**：输入框 `.JZLxKW_card` 的玻璃从「单块模糊 + 一层渐变」升级为有厚度的多层玻璃——背景顶部左上径向镜面高光（`radial-gradient(120% 90% at 14% -12%, rgba(255,255,255,.060+.030*hi))`）+ 右上冷蓝反光（`rgba(150,200,255,.05)`）+ 三段竖向玻璃体渐变；`box-shadow` 叠了十余层：1px 上缘亮线（`.34`）、1px 内描边（`.045`）、底缘回光（`.12`）、`26px` 内发光（`.028`）、顶部内折射（`inset 0 18px 28px -22px rgba(255,255,255,.16)`）、`0 1px 2px` 触地影与 `0 14px 30px -14px` 厚度影。新增 `::before` 1px 渐变边框（`mask-composite: exclude` 的 padding 1px 环形描边，`pointer-events:none`、`z-index:3`，只在边框一圈显形，不遮挡文字、光标、选择、滚动）；它随状态改变不透明度（`.55 → .90`）。

状态用注册的 `@property` 数字变量驱动（`--ap-card-hi` / `--ap-card-focus` / `--ap-card-press` / `--ap-card-err`，`inherits:true` 让 `::before` 也读到）并配 `transition`（`.18s / .2s / .12s`）：悬停 `--ap-card-hi:1`（顶端高光与边框亮起来）；`:focus-within` 同时 `--ap-card-focus:1`（1.5px 蓝色焦点环 + 4px 光晕 + 26px 柔光）；`:active` 时 `--ap-card-press:1`（外阴影收紧一点）；`:has([aria-invalid="true"])` 或 `[data-ap-invalid="true"]` 时 `--ap-card-err:1`，红环三件套 + 红色渐变边框并关掉蓝环；`:has(.JZLxKW_inputDisabled)` / `:has([aria-disabled="true"])` 时状态变量清零、`blur(14px) saturate(120%) brightness(.985)`、边框退到 `.32`。亮色（`body:not([data-ds-dark-theme])`）单独一套更亮的白层、蓝环用 `rgba(54,120,255,·)`、红环用 `rgba(220,70,70,·)`。文字 / 占位符 / 光标颜色完全没动，对比度不变。

无障碍与降级：`prefers-reduced-transparency: reduce` → 去掉 backdrop，输入框改为实底 `var(--dsw-specific-input-major)` / 亮色 `#f6f7f9`，胶囊改为 `var(--dsw-alias-interactive-bg-hover)`；`prefers-reduced-motion: reduce` → 输入框与 `::before` 的 transition 归零；`(pointer: coarse), (max-width: 700px), (update: slow)` → `blur(12px) saturate(150%)`。

胶囊本身也在 `.ap-outlineCapsule` 基础规则上补了一层：顶部 `radial-gradient(60% 42% at 50% 0%)` 反光、底部内折射影 `inset 0 -6px 12px -10px rgba(255,255,255,.16)`、外阴影 `0 6px 14px -8px rgba(0,0,0,.30)`，上缘亮线 `.50→.55`、下缘 `.14→.16`（亮色有对应一套）。所有胶囊（大纲 / 侧栏 / 面板 / 菜单 / 按钮 / 操作条）共用，只改观感，不改弹簧、不改任何点击逻辑。

**0.8.26 滚动性能：不再在每次 DOM 变更时全量扫描**：排查「滑动卡顿」时用 CDP Profiler 实测（会话全量加载后 26 万 DOM 节点）：插件在滚动 / 流式期间每次 mutation 都会触发若干全量查询。这次收掉 4 处热路径：① 侧栏胶囊 `sync()` 里找菜单命中的 `document.elementFromPoint()` 现在只在页面上真有 `[data-ap-menuhost]` 时才跑（原来每次 sync 都强制一次 layout）；② 设置导航胶囊的 `findList()`（`querySelectorAll('[role="dialog"]')`）从每帧一次合并到最多约 8 次/秒（120ms 节流，setTimeout 代替 rAF）；③ 消息操作栏胶囊 `scan()` 同样 16ms→120ms，且已有 zone 先做元素身份比较，列表没变就不重新 `getBoundingClientRect`；④ 引导卡胶囊 `scan()` 16ms→120ms。

**0.8.27 胶囊来回移动卡顿：pointermove 不再扫全文档**：用户反馈卡顿出在液态玻璃胶囊跟着指针来回移动时（侧栏工作区、大纲、设置页胶囊）。复现：会话全量加载（约 25k px、5400+ 个锚点）后在侧栏按 6px 步进横扫，同时录 rAF 间隔与 CPU profile。0.8.26 之后还剩两个热点：① 答案定位箭头的 document 级 pointermove 监听器每移动一次就 document.querySelectorAll("[data-answer-pin-arrow][data-ap-hover]") 扫全文档（一次横扫 141ms）；② 胶囊 place()/rest() 里残留的两次 list.getBoundingClientRect()（返回值没用上，却每帧强制一次样式重算，profile 116ms）。修法：悬停中的箭头改记在 hoverArrows Set 里（pointerenter 加、pointerleave / 离开判定删，断开的节点遍历时清掉），pointermove 直接遍历 Set，空集时立即 return；删掉无用的 lastTop 读取。修复后两次连续横扫 rAF 间隔 p95 9.2–9.3ms、平均 8.4–11.4ms、>20ms 帧 0–4 个（修复前 p95 75–92ms，>20ms 11–12 个）；但仍有轮次会回到 p95 83ms（moveTo 里那次强制样式重算 700–800ms 仍偶发），属 DSH 悬停重渲染 + 大 DOM 的样式重算成本，待续。
**0.8.28 侧栏更透、输入框更深、蓝色焦点环开关**：左侧边栏液态玻璃的白层和内高光减薄——深色主题径向高光 .055→.028、竖向白层 .030/.006/.018→.014/.002/.008，去掉 backdrop-filter 的 brightness(1.02)；亮色主题 .34/.28/.12/.19→.20/.15/.06/.10，内描边 .85/.60→.55/.40。输入框 .JZLxKW_card 玻璃面加了一层暗色底（深色 linear-gradient rgba(0,0,0,.14/.20/.12)），白色高光收一点（.060+.030*hi → .045+.025*hi），整体更深。新增设置开关「输入框蓝色焦点环」(focusRing，默认开)：关掉时 html 加 data-ap-noring，:focus-within 的 --ap-card-focus 强制 0，蓝环、4px 光晕和 26px 柔光都不显示；悬停高光、错误红环照常。
**0.8.29 输入框玻璃：更透 + 更厚**：撤回 0.8.28 加的暗色底（删掉 rgba(0,0,0,·) 那层），白色高光再收薄——深色 radial .045+.025*hi → .026+.018*hi、竖向 .022/.004/.014 → .012/.002/.008；亮色 .34+.12*hi → .24+.10*hi、.24/.10/.16 → .16/.06/.11。厚重感改由边和影来给：blur 22→24px、saturate 180→190%（亮色 160→170%）；顶缘亮线 1px→1.5px 且 .34→.46，加一层底部回光 inset 0 -12px 20px -16px，顶部内折射加深到 inset 0 22px 32px -24px .24；外阴影加厚（0 2px 3px .30、0 16px 34px -14px .52、0 28px 54px -28px .46）；::before 白边 opacity .55+.35*hi → .58+.32*hi。亮色同套；焦点环、错误环不变。
**0.8.30 左侧边栏玻璃：更透 + 更厚**：跟 0.8.29 的输入框同一套手法。白层再减薄——深色 radial .028→.016、竖向 .014/.002/.008→.008/.001/.004；亮色 .20→.12、.15/.06/.10→.09/.035/.06。厚度靠边和影：blur 22→24px、saturate 180→190%（亮色 160→170%）；顶缘亮线 1px→1.5px 且 .14→.32，左右内缘 .06/.03→.16/.08，加底缘亮线 .10 与底部回光 inset 0 -16px 24px -20px，顶部内折射 inset 0 22px 32px -24px .18，内发光 24→30px；新增外阴影 1px 0 0 rgba(0,0,0,.22) 与 2px 0 18px -10px rgba(0,0,0,.38)（亮色对应 rgba(15,23,42,.10/.18)）。
**0.8.31 胶囊跟手：行矩形测量挪进下一帧**：0.8.27 之后最后一个热点在 makeOutlineCapsule.moveTo()——pointerover 处理器里 list.getBoundingClientRect() + el.getBoundingClientRect() 各一次。指针进新行时 DSH 刚改完 hover 样式，此时读矩形会让浏览器立刻同步重算整棵大 DOM 的样式（单次 10–20ms，一次横扫累计 700–800ms）。两种修法（缓存行几何 / 推迟到下一帧）里选了推迟：moveTo 现在只记下目标行（item）并 requestAnimationFrame(measureFrame)，量测在下一帧的 rAF 里做——那一帧本来就要算样式、做绘制，读矩形不再额外触发同步重算。同一帧里连续的 pointerover 合并为最后一行，胶囊晚一帧（约 8ms）起步；frozen / parked / 节点断开时跳过，snapTo 会取消待测的 rAF；没有缓存，也就没有失效后错位的风险。实测（全量加载 ~28.7k px、5800 锚点，侧栏 6px 步进横扫）：profile 里 moveTo 的同步 getBoundingClientRect 消失，变成 measureFrame 在 rAF 里一次横扫合计约 7ms；胶囊落点仍逐行对齐（±1px）；横扫 avg 8.3–8.5ms、p95 9–10.3ms。仍有偶发长帧（0.8.30 与 0.8.31 在重载后第一轮都会出现），profile 指向其它插件 pointer 处理器里的 querySelectorAll（markSettingsNav 21ms、readRightPanelOpen 15ms）和 DSH 自己的 modernRunning 10ms，不在本插件路径上。
**0.8.32 发送按钮液态玻璃（圆形玻璃箭头 → 回答中云朵箭头 + 环绕流光）**：输入框右侧 `button.JZLxKW_primary` 整颗换成液态玻璃圆盘；状态识别纯 CSS——`data-sending`（spinner）或 `> svg > rect`（停止方块）即「回答中」，不用宿主钩子。底色四层渐变（左上镜面径向高光、冷蓝内反光、底缘回光、竖向白层）+ `backdrop-filter:blur(8px) saturate(165%) brightness(1.04)` + 九层 box-shadow（顶缘 1.5px 亮线、底缘、1px 内描边、顶部内折射、底部内影、内发光、触地影与两层外阴影）。亮色主题把图标改成深色 `#1c1f26` 配白色玻璃，保证对比度。回答中：宿主自己的图标缩到 .5 并淡出，`::after` 用 SVG mask 换成云朵+上箭头图标（cloud-upload 路径），`::before` 是 conic-gradient 旋转高光带（`--ap-send-ang`，6.4s 线性无限）+ 盘内光斑漂移（`--ap-send-gx/gy`，4.4s ease-in-out alternate；@property 注册后逐帧插值）。进入/退出用 .18s opacity/transform 过渡，`:active` 缩到 .95；prefers-reduced-motion 关两段动画、prefers-reduced-transparency 去掉 backdrop。只改观感，按钮的点击、尺寸、位置仍是宿主原样（32×32，坐标未动）。

**0.8.33 时间线点击改滑动 + 别轮大纲卡顿的两处热点**：① 点右侧时间线的刻度标记，原来走 DSH 的 `onNavigate → viewport.scrollToTurn`，一帧内直接写 scrollTop，文字瞬间换屏没有滚动动画。现在在 document 捕获阶段拦截可信 click（`onMarkClick`，`preventDefault` + `stopPropagation`）：目标轮的问题行已挂载就直接 `glideTo(row)` 用「大纲滚动时长」滑过去；未加载则先按悬停预加载同一套 `preloadTurn` 静默取回该轮（不移动视口），每 120ms 轮询直到问题行挂载（最多 3s）再滑；宿主没有 loader 时回退成原生 click，不吞掉点击。② 点别轮大纲时的卡顿：`createActionCapsules` 的 `scan()` 在历史页刚落进 DOM 时给每个新消息操作条预建 zone、逐按钮 `getBoundingClientRect()`（一次大纲跳转里 125ms 的长任务）——现在只有指针真在那上面（`:hover`）才建 zone，pointerover/move 的 `point()` 路径照旧按需创建；`paintArrow` 原来每个 pass 都量一次箭头的 `getBoundingClientRect()`（每个滑动帧里约 29ms、强制整页 layout），现在只在 rect 为空、胶囊状态签名（pill/show/open/anim）变化、或距上次超过 250ms 时才量。实测同一条「悬停 100 轮刻度 → 点大纲条目」的流程：长任务 9 个／约 1.0s → 6 个／约 0.6s，其中最大的 204ms 长任务消失；剩下的长帧主要是 DSH 自己把预加载页渲染进 DOM（约 700ms，不在本插件）、其它插件 pointer 处理器和本插件 pass 的约 8ms。

**0.8.34 大纲跳转流畅性 + 落位守卫**：用 Chrome trace 的 invalidation 追踪查到「点别轮大纲时卡顿」的根因：滑动时每帧都在对整份文档重算样式（`UpdateLayoutTree` 40–60ms，elementCount ≈4300 = 全文档），来自两条 `:has()` 规则——侧边面板胶囊的 `:has(button[aria-current])` 和刻度栏遮罩的 `nav:has(button[data-index])`：历史加载 / 流式改动每动一次 DOM 浏览器就要对全文档重新求值。改为 JS 标记：面板由 `markPanelRow()` 给选中项的 wrapper 加 `data-ap-panelon`（CSS 改 `[data-ap-panelon]`），刻度栏由 `markRailNavs()`（MutationObserver）给 nav 加 `data-ap-rail`。冷启动 A/B：>25ms 的「整文档样式重算」9 次 → 4 次。另加「落位守卫」：大纲 / 时间线滑动落位后若 90ms 没有滚动，就向 scroller 派发一个合成 `wheel` 事件让 DSH 停掉它的 preserve 写回，再逐帧把目标行校回 `PIN_GAP`（8px），直到 2.6s 到期、节点断开或下一次 glideTo 取消（`cancelLandGuardFn`）——修正落位后 DSH 继续加载更早内容时目标行上移约 200px 的问题（0.8.32 也有）。

**0.8.35 模型菜单分组标题被条目盖住**：开启「DSH 工作区液态玻璃效果」后，模型选择弹窗里分组的 sticky 标题（`[data-menu-group-heading]`，DSH 自带 `z-index:1` + `[data-stuck]` 的 `--dsw-alias-menu-group-header-fill` 背景）被我们给菜单条目加的 `[data-ap-menuitem]{position:relative;z-index:1}` 追平层级——同层按 DOM 顺序，后面的模型条目盖在标题上，滚动时标题背景看不见、条目文字和标题重叠。补一条 `[data-ap-menuhost] [data-menu-group-heading]{z-index:2}` 把分组标题放回条目上面，恢复 DSH 默认效果。实测滚动后标题 `z-index` 2、`document.elementFromPoint` 命中标题。

**0.8.36 问题气泡液态玻璃**：用户消息的问题气泡（`[data-chat-flow-kind="user"] [data-message-bubble]`，DSH 的 `.ktNy9a_bubble` 原本是纯色 `--dsw-specific-bubble`）改用与输入框卡片同套的分层液态玻璃：左上高光 radial + 冷色副 radial + 纵向渐变底、`backdrop-filter: blur(24px) saturate(190%) brightness(1.01)`、内斜面 / 内阴影 / 外厚度阴影、`::before` 1px 渐变描边（`mask-composite:exclude`）。深色与浅色主题各一套；`prefers-reduced-transparency` 回退为原始纯色，粗指针/窄屏回退为 blur(12px)。文字颜色、字号、内边距、圆角与排版均保持 DSH 原样。


**0.8.37 输入框 / @ 弹窗背景变透明**：给 `.JZLxKW_card` 加 `backdrop-filter` 后，它成为 Chrome 的 backdrop root——卡片内的 `/` 指令与 `@` 候选 listbox 的 `.Osz1Ea_material` 自己那层 `backdrop-filter: blur(40px)` 只能采样卡片内部（相当于没有内容可糊），于是弹窗只剩 64% 的半透明填充，透出底下的聊天文字，看着像全透明。去掉 `.JZLxKW_card` 的 backdrop-filter（深色 / 浅色 / disabled / coarse 四处），玻璃外观由渐变、描边与阴影承担；弹窗的 blur(40px) 恢复，与 DSH 默认一致。

**0.8.38 输入框玻璃上边缘过透 → 加近不透明底衬**：0.8.37 去掉 backdrop-filter 后，卡片背景只剩几层极淡的白层渐变（顶缘竖向白层仅 .012），整张卡片近乎全透——滚动时背后的问答文字直接透进来，和输入框里自己的文字重叠，影响可读性。修法是在 `.JZLxKW_card` 的 `background` 最底层（多层 background 的最后一层）补一层近不透明的玻璃底色：深色 `linear-gradient(180deg, rgba(43,44,48,.94), rgba(37,38,42,.96))`、浅色 `rgba(250,250,252,.94)→rgba(244,245,248,.96)`，色调略高于画布以读作「玻璃面板」。原有的左上镜面高光、冷蓝 radial、竖向白层渐变、1px 描边与内斜面仍叠在上层，玻璃观感不变。A/B 像素验证（卡片背后放高对比白字）：相邻像素对比均值 19.47→1.68（约 12× 抑制），背后文字基本被遮住，输入框自身文字可读性不受影响。

**0.8.39 生命周期漏洞修复（按代码审查报告，前提不影响功能）**：只动 dispose / 开关切换 / 会话切换 / 禁用态路径，正常渲染不变。严重×4：① apply() 把 `window.__DSH_ANSWER_PIN__=true` 移到 `!document.body` 早退之后，body 未就绪不再永久 latch 卡死；② ctx.effect 卸载扩展为完整 teardown——dispose 八个胶囊创建器 + 退订 store + 解绑诊断 scroll/visibilitychange 监听 + 移除 documentElement 的 data-ap-* 标记与 --ap-* 变量 + 移除注入的 style/lens SVG/导出按钮 + 复位 `__DSH_ANSWER_PIN__`；③ pass() 的 scrollerSwap 与 keyChange 两分支在 cancelRestore() 后清掉 pendingPin 重试链，避免切走的会话把新会话拽回旧答案；④ createSidebarCapsule.shrinkAway 的 `cap.hide()` 加 null 守卫、onDocOver 开头加 enabled/disposed 守卫，关掉开关或侧栏收起后悬停菜单不再抛 TypeError。中等：guide focused() 加 enabled/disposed 守卫；menu/guide/action 的 document 级匿名 scroll/focusout 监听提为具名并在 dispose 解绑；makeOutlineCapsule（6 个 list 监听）与 makeZoneCapsule（pointerdown）改具名并新增 dispose()，接入侧栏/设置 detach 与 menu/guide/action drop，开关反复切换不再在同一宿主节点叠加监听；menu scan 断连判定补 `capsule.isConnected`，宿主重渲染移除胶囊后能重建。CDP 实测：菜单/侧栏胶囊正常显隐对齐、模型菜单开关 6 轮无胶囊累积、移除 tree 后悬停菜单无异常、全程无控制台报错。

**0.8.40 发送按钮点击白光收敛 + 问题气泡玻璃修复**：① 点击反馈 `makeCapsulePress(capsule, intensity)` 新增 intensity 增益（默认 1），只缩放白色光核与扩散环的不透明度，按压弹簧（.955/.94 压缩 → ~1% 过冲回弹）不变。发送按钮 `.JZLxKW_primary` 本身已有玻璃圆盘 + `:active` 缩放，满强度光核叠在小按钮上会闪一下白光，故 `createAccountCapsule.attach` 对发送按钮单独传 0.3，其余所有按钮保持 1 不受影响。CDP 实测：发送按钮光核峰值 0.3、加号按钮峰值 1.0。② 问题气泡（0.8.36）原本完全靠 `backdrop-filter` 呈现玻璃，填充渐变极淡（.05）；在 backdrop-filter 不合成的一些 webview 里就读作透明面板、「玻璃消失」。在气泡 `background` 最底层补近不透明底衬（深 `rgba(48,49,53,.90)→rgba(41,42,46,.93)` / 浅 `rgba(252,252,254,.90)→rgba(245,246,249,.93)`），高光 radial / 冷色 radial / 竖向渐变 / blur(24px) / 1px 描边 / 内斜面仍叠在上层，无论 backdrop-filter 是否合成都读作可见玻璃面板；`prefers-reduced-transparency` 仍回退原始纯色。③ 修「点发送后问题先灰后玻璃」：DSH 发送时先挂一个**乐观 pending 气泡**，它尚未带 `[data-chat-flow-kind="user"]` 祖先，等发送被确认后才换成带该祖先的正式气泡。原选择器 `[data-chat-flow-kind="user"] [data-message-bubble]` 只匹配正式气泡，pending 气泡在整个往返期间显示 DSH 默认灰底（`rgb(44,44,46)`），确认后才变玻璃。改为直接匹配 `html[data-ap-uiskin] [data-message-bubble]`（`[data-message-bubble]` 仅用户气泡独有，assistant/tool/context 用别的标记，安全），玻璃从首帧即在。CDP 实测：pending 气泡（无 user flow-kind）挂载首帧即 glass=true、底色透明，不再先灰。

**0.8.41 界面背景色可在设置里自定义、即时生效**：新增「深色主题背景色」「浅色主题背景色」两个颜色设置（设置 → 滚动响应 → 界面液态玻璃卡内），各带一个色板、一个十六进制输入框和一个重置按钮。改的是画布底色变量 `--dsw-alias-bg-base`（`body` / 侧栏框架 / 中央列都读它）：插件维护一个动态 `<style id="ap-bg-tone">`，按当前主题写入对应值，配置一变更就重写、无需刷新页面；深浅两套规则并存，切换主题自动套用对应色。默认深 `#26272a` / 浅 `#f5f5f7`（与之前硬编码一致），重置按钮一键回默认。仅在「界面液态玻璃」开关开启时生效，关掉即恢复 DSH 原生背景。CDP 实测：深色改 `#3a2050` 即时变色并写入 localStorage、重置回 `#26272a`；浅色规则 `#f5f5f7` 正常套用。

**0.8.42 设置页排版重构（分组 + 标题 + 合并）**：原来 5 张卡片都没有标题，第一张把「滚动模式 / 停靠」（行为）和「箭头样式 / 透明度 / 出现动画 / 各时长」（箭头外观）混在一起，「流式平滑跟尾」又单独占一张只有一行的小卡。重构后按职责分成 5 张带标题的卡，顺序为：① **滚动行为**（滚动模式、停靠位置、流式平滑跟尾及其时长——把原来孤立的小卡合并进来）；② **回到底部箭头**（箭头样式、液态玻璃透明度、出现动画、位移/渐隐时长、箭头滚动时长——箭头的外观与动画归一处）；③ **时间线大纲**（原大纲整组不变）；④ **界面液态玻璃**（总开关、输入框焦点环、深/浅背景色）；⑤ **诊断**。每张卡顶部新增标题带（`Card` 组件 + `.ap-cardHead`/`.ap-cardTitle`/`.ap-cardDesc`：13px 半粗标题 + 12px 一句说明 + 底部分隔线 + 略浅底色），卡间距由 `.ap-card + .ap-card{margin-top:16px}` 统一接管（去掉各处内联 marginTop）。纯排版调整：所有配置项、键名、条件显隐逻辑与取值完全不变，只改分组与呈现。CDP 实测：5 卡 5 标题带、各行归组正确无遗漏、标题带样式与 16px 卡间距正常。


## 设置页附加功能

- 设置页右上角的 **Star** 按钮显示 GitHub star 数，点击可打开仓库并可直接点星。
- 设置页底部的 **诊断日志** 开关默认关闭；打开后开始记录滚动、会话切换、位置还原等诊断事件，左下角出现「导出诊断日志」按钮。导出会下载 `dsh-scroll-diag.txt`，并清空当前记录重新开始，便于下一次排查。

![深色主题下的时间线大纲卡片](outline-dark.jpg)

![浅色主题下的时间线大纲卡片](outline-light.png)

### 每行前面的标记

标记是**三选一、互斥**的，由这轮回答的正文决定：

- **`H2` / `H3` …**：回答里写了 Markdown 标题。标记显示标题级别（`H` + 级别数字），不是顺序号；行首缩进按级别递增。
- **`·` 圆点**：回答里一个标题都没有，退回到段落开头（`p` / `li` / response 直接子 `div`），最多 12 条。
- **无标记**：卡片最上面那一行是这一轮的问题，本身不带任何前缀。

判断在 `headingsForTurn()` / `answerEntries()` 里完成：有标题就**只**返回标题（`if (headings.length) return headings;`），绝不与段落混排——所以同一张卡片要么全带 `H` 标记、要么全带圆点，差异只会发生在不同轮次之间。标题文字里若出现「1.」「①」这类序号，那是回答自身 Markdown 的内容，插件只负责加 `H` + 级别数字。久远未加载的轮次显示时间线预览文字（带圆点）。

**久远轮次不再空白**：DSH 只把当前历史窗口内的轮次挂进正文，更早的轮次原先悬停是空卡片。现在会从时间线刻度读出该轮的问题/回答预览显示出来；点条目会先让 DSH 加载那一页历史，再滚到对应位置。

卡片可选毛玻璃或液态玻璃（与箭头同一套 macOS 27 风格光学）。液态玻璃看不清字时，用「文字颜色」选白字或深字（自动跟随主题为默认），插件会自动加全方向文字描边阴影保证任意透明度下都看得清，选中文字时描边和高亮色也保持匹配；另有一个透明度滑块。开关关闭后完全恢复 DSH 原生时间线提示。

## 兼容性与维护提示

本插件依赖聊天视图的 `data-chat-*` DOM 契约。若 DSH 升级改了这些属性名，定位会失效；届时需同步修改 `lastTurn`、`answerStart`、`findArrow` 三处（箭头按类名子串匹配，抗性相对更强）。

所有设置都在「设置 → 滚动响应」独立页面，关掉开关即恢复 DSH 默认行为。

## 0.8.43 默认背景色对齐 DSH 原生

0.8.41 加入的背景色自定义，默认值是插件自定的中性灰（深 `#26272a` / 浅 `#f5f5f7`），与 DSH 原生默认配色并不一致。0.8.43 把默认背景改为**直接跟随 DSH 原生配色**：

- DSH 原生画布底色定义为 `--dsw-alias-bg-base: var(--dsw-static-neutral-bluish-950)`（深色，解析为 `#151517`）与 `var(--dsw-static-neutral-bluish-00)`（浅色，解析为 `#ffffff`）。
- 插件默认不再写死十六进制，而是把这两个原生变量**直通**给 `--dsw-alias-bg-base`（配置项 `bgDark`/`bgLight` 用空串表示「跟随 DSH」）。这样默认背景与 DSH 原生**定义级一致**，且在 Web GUI 与桌面端都自适应，DSH 日后调整调色板也会自动跟上。
- 设置页色板/hex 框仍显示具体颜色（用探针把原生变量解析成 hex 供展示，深色 `#151517`、浅色 `#ffffff`），但存储值保持空串，背景持续跟随 DSH；「重置」即恢复跟随。用户自定义的其它颜色照常保留。
- 静态 CSS 兜底规则也改用原生变量引用。
- **迁移**：旧版默认值（`#26272a` / `#f5f5f7`）在读取配置时自动迁移为「跟随 DSH」，老用户升级后即得到与 DSH 一致的新默认；刻意自定义过的颜色不受影响。

实测：深色画布 `rgb(21,21,23)`、浅色 `rgb(255,255,255)`，均与 DSH 原生逐像素一致；设置页色板显示 `#151517`/`#ffffff`、重置按钮在默认态禁用。

## 0.8.44 输入框液态玻璃恢复「透得过去」

0.8.38 为了挡住输入框背后滚动的聊天文字（当时文字透出来和输入文字重叠、看不清），给输入框 `.JZLxKW_card` 加了一层近不透明底衬（深 `.94/.96`、浅 `.94/.96`）。副作用是把背后内容**完全挡死**，输入框变成一块实心板，失去了玻璃「透得过去」的感觉。

0.8.44 把它改回真正的液态玻璃：**底衬调回半透明**（深 `rgba(43,44,48,.50)→(37,38,42,.58)`、浅 `rgba(250,250,252,.48)→(244,245,248,.56)`），并**在输入框本体加 `backdrop-filter: blur(24px) saturate(180%)`**。背后的聊天文字被模糊成一片柔和的色 wash——仍然看得见（玻璃透得过去），但不再是一行行清晰文字和输入文字抢 readability；输入框里的文字在最上层、保持清晰。高光 wash、冷色 radial、1px rim、内斜面照旧，玻璃质感不变。

关键约束（沿用 0.8.37 的教训）：`backdrop-filter` 必须加在**输入框本体**而不是某个伪元素层。实测发现给 `::after` 伪元素加 backdrop-filter 在本环境完全不取样页面背景（面板仍是平的）；加在输入框本体才真正模糊背后内容。同时输入框本体加 backdrop-filter 会成为 backdrop root，但**不影响**子级弹出层——「/」指令、@ 提及、加号菜单的玻璃来自插件自己的滑动胶囊（`ap-menuCapsule`，模糊 2.5px），面板本体本就透明，胶囊模糊不受输入框 backdrop root 影响（实测菜单胶囊正常）。`prefers-reduced-transparency` 仍回退纯色不透明。

实测：背后原始聊天文字亮度方差约 55（清晰文字），经输入框玻璃后降到约 3（柔和 wash），证明 backdrop-filter 确实在模糊背后内容；输入框文字保持清晰。

## 0.8.45 露出输入框背后的答案文本：DSH 的输入框座位给了不透明渐隐

0.8.44 把底衬调成半透明、也加了 backdrop-filter，但实际看输入框还是「看不到任何答案文本」。根因不在输入框本身，而在 DSH 的**输入框座位** `.kiGsTW_composerSeat`：它有一条不透明的垂直渐隐（`linear-gradient(180deg, transparent 0, var(--dsw-alias-bg-base) 36px)`），而输入框的玻璃卡片就坐在它上面。于是 glass 的 `backdrop-filter` 采样到的是一层被座位盖死的平色，什么也 blur 不出来 —— 半透明底衬 + blur 也就白做了。

0.8.45 给 `[data-composer-seat]` 覆盖了一层同样的座位渐变，但**把透明段拉长到卡片区域**：`linear-gradient(180deg, rgba(0,0,0,0) 0, rgba(0,0,0,0) calc(100% - 30px), var(--dsw-alias-bg-base) 100%) !important`。也就是输入框背后整片座位变透明（让聊天文本成为 backdrop-filter 的采样对象），只在最底下保留约 30px（dock 26px + padding 4px）的遮盖，保持原有的下沉收边。`calc()` 让遮罩随输入框长高自动对齐。

实测（Chrome，滚动到有文本在输入框背后的位置，隐藏卡片子元素后量像素）：座位覆盖前玻璃面板亮度方差 0.2–0.9（完全平）；覆盖后 3.6–5.4（可见被 blur 的文本 wash）；在卡片背后放黑白条纹探针，行方差 17.6–36.8（证明 backdrop 采样确实在发生）。与设座位原渐变时的 0.4–0.9 对比，确认座位渐变就是挡住背景的那一层。

## 0.8.46 再透一档，问题气泡对齐输入框

0.8.45 解决了座位遮挡后，用户反馈输入框还是偏实，而且问题气泡（用户消息气泡）还是 0.8.36/0.8.40 的近不透明底衬（深 `.90/.93`），两者视觉不一致。

0.8.46 把两侧的玻璃底衬讲到同一档：输入框深色 `rgba(43,44,48,.34)→(37,38,42,.42)`（原 `.50/.58`），浅色 `rgba(250,250,252,.34)→(244,245,248,.42)`（原 `.48/.56`）；问题气泡的底衬、高光层（specular wash / cool radial / 纵向高光）和 `backdrop-filter: blur(24px) saturate(180%)` 全部改成与输入框相同的一档（原底衬为深 `.90/.93`、浅 `.90/.93`，saturate 190%/170%+brightness）。气泡的低配降级（coarse pointer 那条 blur 12px）和 reduced-transparency 回退保持原样。

实测：两处 computed background 的最底一层 `linear-gradient(rgba(43,44,48,0.34) 0%, rgba(37,38,42,0.42) 100%)` 一致，backdrop 都是 `blur(24px) saturate(1.8)`。

## 0.8.47 头部图标行与输入框按钮行的滑动玻璃胶囊

用户反馈：对话头部右上角的图标行、以及输入框下方的按钮行，悬停有玻璃盘但没有「滑动弹性」；另外插件往这两行新加的按钮（记忆·智能、识图、上下文诊断…）连玻璃都没有。0.8.47 把这两行接入 `createActionCapsules` 的分区弹簧胶囊：

- 新增两个 zone：`.kiGsTW_titleRow` 里的 `.kiGsTW_headerUtilities` / `.kiGsTW_headerCorner` 按钮（会话面板 / 展开底部面板 / 上下文诊断 / 更多操作 / 打开右侧边栏），和 `.JZLxKW_row` 里**除主发送按钮外的全部 `button`**（加号、完全权限、记忆·智能、识图、模型、录音…）。
- 复用 `makeZoneCapsule` 的同一套 K520/C31 弹簧：一颗胶囊在按钮间滑动、随按钮宽度拉伸、带过冲；`data-ap-rowhost` 让整行 `position:relative; isolation:isolate`，按钮 `z-index:1`、hover 背景透明，胶囊在其下透光。
- 插件新增按钮**自动覆盖**：`scan()` 由 `MutationObserver` 触发，行内多出按钮（比如 dsh-mem-flow 的「记忆·智能」、vr-vision 的「识图」、data-dsh-ctx-entry 的「上下文诊断」）会重建 zone，无需硬编码选择器。
- 主发送按钮继续走自己的账号胶囊（玻璃 + 按压 0.3 增益），因此行胶囊把它排除在 item 之外；指针落在非 item（如发送键）上时行胶囊淡出让位；`createAccountCapsule` 也对这两行里的非发送按钮退让，避免两层玻璃叠加。

实测（CDP，1600×913）：composer 行 5 个按钮 + 头部 5 个按钮的胶囊 rect 逐一跟随、computed opacity 1、旧 acg 盘为 0；动态注入一个测试按钮（等 scan settle 120ms）胶囊 64×28 跟到它；发送键 hover → acg 1 / 行胶囊 0；滑动采样 x 437→486→534→564→580→587→585→582→581→580（width 148→…→81），确认弹簧有过冲后回稳。

## 0.8.48 行胶囊弹性滑动修复（加号圆形 / 两行按钮来回滑动）

0.8.47 的行胶囊在**真实鼠标**来回滑动时没有弹性动画，加号玻璃也不圆。根因是 `point()` 在指针落到「非 item」时一律淡出胶囊：真实鼠标在按钮之间的**空隙**上移动时，`e.target` 是行容器而非按钮，`hit` 为空 → 胶囊在每个空隙里淡出（`on=false`），落到下一个按钮时 `moveTo` 把它当成首次出现直接 `rest()` 落位（不跑弹簧）。于是胶囊在按钮间「瞬移 + 闪烁」，看起来没有弹性，加号也来不及 morph 成圆形。

- **空隙保持点亮**：`point()` 里只有当指针落在一个**非目标按钮**（如发送键，`t.closest("button")` 非空）时才淡出行胶囊；落在裸空隙（`onButton` 为空）时让胶囊停在最后一个按钮上继续亮着。这样指针扫过空隙时胶囊不淡出，落到下一按钮时 `moveTo` 走 K520/C31 弹簧平滑滑过去（带拉伸与过冲）。
- **头部行覆盖全部按钮**：`.kiGsTW_titleRow` 的 item 由 `:is(.kiGsTW_headerUtilities, .kiGsTW_headerCorner) button` 放宽为 `button`，无论按钮落在 headerLeading / headerUtilities / headerTrailing / headerCorner 哪个子容器，都纳入同一颗行胶囊，整行来回滑动都有弹性。
- 加号（`JZLxKW_add`，border-radius 999px）现在平滑滑入并取 999px 圆角，落定后是 32×32 的正圆。

实测（CDP 真实鼠标逐像素滑动采样）：composer 行 opacity 全程 1（空隙不再淡出），transform x 平滑 8→48→106→255→309 且 scale 拉伸到 1.16、过冲后回稳（如 108.56→106）；头部行 4 个按钮 x 250→287→323→349 同样平滑带过冲、opacity 全程 1；加号落定 radius 999px / 32×32 / scale 1。

## 0.8.49 输入框按钮回归「按图标形状」的玻璃 + 弹窗保持 DSH 默认

用户规定「液态玻璃的形状要和 DSH 默认图标形状保持一致」。0.8.47/0.8.48 让输入框那一排按钮共用一颗滑动行胶囊，但这颗胶囊在圆形「+」键和圆角矩形键之间滑动时会把圆形拉伸成圆角矩形，且鼠标移开一点时圆形边缘出现一圈暗色（backdrop-filter 在圆形边缘采样到深色背景形成的暗弯月）。这两点都违背了「形状跟图标一致」。

- **输入框行改回逐按钮玻璃**：把 `.JZLxKW_row` 从 createActionCapsules 的行胶囊 SPECS 里移除，并放开 createAccountCapsule 的 closestBtn 排除（现在只排除头部行 `.kiGsTW_titleRow`）。输入框的添加文件 / 模型 / 权限 / 上下文 / 发送键各自用自己的 account 胶囊（按钮内 inset:0、border-radius:inherit），玻璃形状与每个 DSH 图标完全一致——圆形「+」永远是正圆，没有滑动拉伸、没有边缘暗弯月；鼠标移开胶囊干净淡出（opacity 0），不留残影。
- **头部行保留滑动**：`.kiGsTW_titleRow` 的按钮都是统一的圆角矩形，行胶囊滑动观感好，继续保留弹性滑动。
- **输入框弹窗保持 DSH 默认**：createMenuCapsules 新增 composerOwned(menu) 判断——「+」指令列表渲染在输入框卡片内（menu.closest('.JZLxKW_card')），模型 / 权限菜单虽 portal 到 body 但其 CSS anchor 落在卡片内的触发键上——这些 composer 弹窗不再加滚动玻璃胶囊，恢复 DSH 默认表面（0.8.14 曾把它们纳入，现按用户要求撤回）。其它菜单（更多会话视图等）不受影响。

实测（CDP）：hover「+」account 胶囊 rect 与按钮逐像素一致 [304,709,32,32]、radius 999px、opacity 1，输入框行 rowCaps 0 / rowHost null；鼠标移开 acg 移除、胶囊 opacity 0；「+」弹窗 menuhost null / caps 0（无玻璃胶囊）；头部行 rowHost 1、胶囊 opacity 1 仍正常。

## 0.8.50 输入框行恢复滑动胶囊（圆形「+」始终正圆）+ 弹窗保留胶囊、只恢复 DSH 默认背景

用户否决 0.8.49：输入框那一排要的是会滑动、有弹性的胶囊，不是每个按钮各自一颗；「+」的玻璃必须始终是正圆。弹窗也不是不要胶囊——悬停滑动胶囊要保留，要恢复默认的只是弹窗的**背景**。

- **输入框行回到行胶囊**：`.JZLxKW_row` 重新进入 createActionCapsules 的 SPECS（item = `button:not(.JZLxKW_primary)`，发送键仍自己一颗圆盘），closestBtn 重新排除 `.JZLxKW_row, .kiGsTW_titleRow`。
- **圆形目标走真圆模型**：makeZoneCapsule 新增 targetOf(el)——按元素 border-top-left-radius 判断是否圆形目标（半径 ≥ 短边 45%，如 32×32 的「+」）。圆形目标按 min(w,h) 的正圆居中（w=h=直径），不再随 50×28 的胶囊把宽高分别弹簧。离开宽按钮时先把盒子按 min(w,h) 收成同心的圆（`x += (w-d)/2`、`y += (h-d)/2`），再以同一个直径弹簧到目标（带回弹过冲）。paint() 对圆形目标用各向同性拉伸（`sqrt(vx²+vy²)` 驱动同一个 scale），所以滑动过程中永远是正圆，不会变椭圆 / 圆角矩形。refresh() 也走 targetOf。
- **空隙不再露出按钮自己的底色**：胶囊停在某个键上时给该元素挂 `data-ap-capon`，CSS `[data-ap-rowhost] button[data-ap-capon]{background-color:transparent!important}`（replyhost 同理）。以前指针挪到两个键之间的空隙、`:hover` 掉了，圆形「+」的默认底色 rgb(53,54,56) 会重新出现，盖在玻璃上像「黑一块」；现在只要胶囊还亮着，按钮底色保持透明。
- **弹窗胶囊恢复 + 只改背景**：删掉 0.8.49 的 composerOwned 跳过，composer 的「+」指令列表 / 模型 / 权限菜单重新有悬停滑动胶囊。弹窗背景回 DSH 默认：`.JZLxKW_card:has([role="listbox"]) { backdrop-filter:none }`——卡片自己的 backdrop-filter 会让卡片成为 backdrop root，弹窗里的 .Osz1Ea_material blur(40px) 只能采到卡片内部，弹窗就显得平透明；弹窗打开时临时撤掉卡片的 blur，listbox 又能像 DSH 默认那样采样页面。弹窗关掉后卡片 blur 自动回来（:has 失配）。

实测（CDP）：从权限键滑到「+」：全程 w==h（32.5→35.6→33.5→32.3→32），border-radius 999px、sx==sy（1.15→1.16→1.05→1.0），落定 32×32 正圆；指针停在空隙时 add 的 data-ap-capon=1、backgroundColor rgba(0,0,0,0)、胶囊 opacity 1；点开「+」弹窗：card backdropFilter none、material 仍 blur(40px) saturate(1.5)、菜单胶囊存在、hover「计划」项后胶囊 rect [300,347,371,34] radius 12px；Esc 后 listbox 消失、card blur 恢复 blur(24px) saturate(1.8)。

## 0.8.51 圆形判定只认正方形按钮 + 圆角形状跟随目标 + 去掉硬收圆

用户反馈 0.8.50 之后：「+」还不是正圆；「记忆·智能」按钮的液态玻璃没了；从记忆智能滑到识图按钮，中途胶囊变成圆形又变回目标形状，弹性也和以前不一样。

- **圆判定误伤胶囊形按钮**：0.8.50 的 targetOf 只看「圆角 ≥ 短边 45%」——「记忆·智能」是 81×24 的按钮、`border-radius:999px`（胶囊/跑道形），被误判为圆 → 胶囊被收成 24×24 的小圆，81px 宽的按钮上只剩中间 24px 玻璃，看起来像没有玻璃。现在要求 **既是圆角又是近似正方形**：`r >= side*0.45 && Math.max(W,H) <= side*1.2`。32×32 的「+」/发送键仍是圆，81×24 的「记忆·智能」恢复 81×24 的整条玻璃。
- **「+」其实一直是超椭圆不是圆**：DSH 全局 `corner-shape: superellipse(1.5)` 会被胶囊继承（corner-shape 是继承属性），32×32 + 999px 半径渲染出来是 squircle（圆角方形）而不是正圆。现在 targetOf 读取目标自己的 `corner-shape`，圆目标强制 `corner-shape: round`（computed 为 `superellipse(1)`，与「+」按钮本身一致），普通目标跟随目标自己的 corner-shape（如 superellipse(1.5)）。moveTo / refresh 里 `capsule.style.setProperty("corner-shape", t.cs)`。
- **去掉硬收圆**：0.8.50 在 moveTo 里把宽胶囊瞬间收成 `min(w,h)` 的正圆再弹（132→28 的瞬跳），既跳变又在长空隙里显形变。现在删掉该 collapse 分支，宽高两个弹簧自然从胶囊形过渡到圆形/目标形状，恢复原来的滑动弹性。
- 另：0.8.50 把 `round` 目标改各向同性拉伸仍保留（滑向「+」时 sx==sy 不拉扁）。

实测（CDP）：hover「记忆·智能」→ 胶囊 81×24、opacity 1、corner superellipse(1.5)；hover「+」→ 胶囊 32×32、corner 与按钮相同（computed superellipse(1) = round）、bg transparent；截图对比 0.8.50 的 squircle vs 0.8.51 的正圆；从记忆智能扫到识图：w 84.8→71.6→60.4→60（含过冲 63.2），全程没有一帧 w<=h+2（不再中途变圆），落定 60×28。

## 0.8.52 「记忆 · 智能」悬停时恢复液态玻璃

用户反馈：鼠标放上去「记忆 · 智能」按钮没有任何变化，看不到液态玻璃。

- **根因**：dsh-mem 插件给 `.dsh-mem-flow` 自己画了 `background-image`（不透明的 linear-gradient 深色底 + 旋转的 conic-gradient 流光）和蓝色 `box-shadow`，按钮 `z-index:1` 画在胶囊（`z-index:0`）上面 → 胶囊被整块盖住。之前的 `button[data-ap-capon]{background-color:transparent}` 只清 background-color，清不掉 background-image。
- **改法**：`[data-ap-rowhost] button[data-ap-capon]{background-image:none!important}`。`data-ap-capon` 在胶囊停到某个键上时由 makeZoneCapsule 设置；输入框行里带 background-image 的只有「记忆 · 智能」和发送键（发送键不在行胶囊目标内，仍是自己的玻璃圆盘），其他键不受影响。
- 实测（CDP）：悬停「记忆 · 智能」→ data-ap-capon=1、backgroundImage none、backgroundColor rgba(0,0,0,0)、胶囊 81×24 opacity 1；截图对比可见边缘提亮与玻璃底（视觉描述：边框提亮 + 底色略亮）。

## 0.8.53 输入框行：大空隙改用「淡出 → 淡入」，不再滑动

用户要求：这一排按钮之间如果空隙很大（不挨着），就改用之前用过的另一种方案——鼠标移开上一个按钮后胶囊淡出，出现在下一个按钮上时淡入。

- SPECS 里给 `.JZLxKW_row` 加 `far: true`（只有输入框行生效；标题行保持原样）。
- createActionCapsules 里新增常量 `FAR_GAP = 24`（该行相邻键的 gap 是 12px，所以正常滑动永远到不了 24px）。
- point() 在指针没落在目标键上（空隙 / 行容器）时：若 `z.spec.far && active === z && z.cap.shown()`，量指针到胶囊当前按钮 rect 的距离（dx/dy 都是到边界的距离、取 hypot），超过 `FAR_GAP` 就 `z.cap.fade()` —— 用的就是胶囊已有的 `transition:opacity .14s ease`，即现成的淡出。
- 指针随后进入下一个按钮时 `moveTo` 走 `!on` 分支：瞬移到按钮盒子并置 opacity 1（CSS transition 淡入）；不经过滑动弹簧，所以 x 是直接跳过去的。
- 窄空隙（12px）永远不可能离按钮超过 24px，不会触发 fade，继续走原来的弹性滑动；跨大空隙时也不会再看到「中途变形」的滑动过程。

实测（CDP 真实鼠标逐帧采样）：记忆·智能 → 识图：opacity 1→0（~130ms，发生在指针离按钮 ~24px 时），到进入识图才 0→1（~130ms），且 x 全程只有 617 和 923 两个值（没有中间帧 → 确认不是滑动）；识图 → 模型（gap 12）：opacity 全程 1，x 有 20 个中间值 923→998（弹性滑动还在）；反向 模型→识图→记忆·智能：先滑动到识图，518ms 处淡出，进入记忆·智能时（1494ms）淡入到 x=617。

## 0.8.54 代码审查修复：监听器泄漏、切模式恢复冲突、诊断版本号、卸载健壮性

按 0.8.53 后的代码审查结论全部修复（不改用户可见的正常行为）：

- **S1 卸载后监听器残留**：armArrow / armScroller 装到 DSH 元素上的监听器（click / keydown / pointerenter / pointerleave / focusin / focusout / transitionrun / transitioncancel / transitionend、ResizeObserver、document 的 pointermove 悬停监视、scroller 的 wheel / touchstart / pointerdown）以前在 dispose 后仍挂着（热重载后还会重复挂）。现在全部绑到各自的 AbortController（arrowAborts / scrollerAborts，悬停监视用 hoverWatchAbort）；controller.dispose 调 `disarmArrowHooks()` / `disarmScrollerHooks()`：abort、断开 ResizeObserver、清 armedArrows / armedScrollers 等记录，重新 apply 可正常再装。
- **M1 切模式时取消两阶段恢复**：update() 的 modeChanged 分支加 `cancelRestore()`；两阶段恢复的 tick 守卫从 `mode === "off"` 改成 `mode !== "pin"` —— 从 pin 切到 qianwen 后残留的恢复写入不再与 hold 的 scrollTop 互抢。
- **M2 诊断版本号**：DIAG_TAG 原来硬编码 "0.7.7"；现在 `const BUILD` 移到文件顶部，`const DIAG_TAG = BUILD;`，导出 JSON 的 build 与设置页版本号一致。
- **M3 区域胶囊 refresh() 补 shape 比较**：新增 shapeBr / shapeCs 缓存（moveTo 与 refresh 都更新），目标框没变但 border-radius / corner-shape 变了也会刷新。
- **M4 卸载链路隔离**：cleanup 里 8 个 dispose 以及 unsubStore、监听器移除、样式/节点清理逐项 `safe()`（try/catch），`window.__DSH_ANSWER_PIN__ = false` 放进 finally —— 任一步抛错不再跳过后面的清理，也不会把 apply 守卫永久锁死。
- **L1 makeCapsulePress 加 dispose()**：清 timerDown / timerUp、rAF、扩散环动画并 restState；makeOutlineCapsule / makeZoneCapsule / createAccountCapsule 三处 dispose 都调用。
- **L2 诊断全局句柄**：window.__dumpScrollDiag / window.__dshScrollDiag 改由 installDiagGlobals() / clearDiagGlobals() 管理；dispose 删除，apply 时重装（不必重跑模块）。
- **L3 分段控件无障碍**：Seg 容器 role="radiogroup"，按钮 role="radio" + aria-checked。
- **L4 最小自检**：新增 scripts/selfcheck.mjs（`npm run selfcheck`）——检查 package/BUILD/DIAG_TAG 一致、S1/M1/M3/M4/L1/L2/L3 的关键标记、并对 lib/client.js 跑 `node --check`。

验证：node --check 通过；selfcheck 全绿（20 项）。本轮未在浏览器实测（纯生命周期/清理类改动，不改变正常路径）。


## 0.8.55 界面液态玻璃：新增「液态玻璃透明度」滑块

「界面液态玻璃」卡片新增一个「液态玻璃透明度」滑块（50–100%，默认 100%）。

- 一根 `--ap-ui-a`（0.5–1，默认 1）乘在输入框卡片 `.JZLxKW_card`、问题气泡 `[data-message-bubble]`、左侧边栏 `.PIRFFq_sidebarCol` 三块液态玻璃面的全部底色层上：径向高光、白色竖向渐变、深/浅底色渐变里的每个 alpha 都写成 `calc(... * var(--ap-ui-a,1))`。只改底色浓淡，背景模糊（backdrop-filter）、内高光描边、文字颜色和所有动效不变。
- 100% = 0.8.54 的默认观感；范围下限 50% 是为了保证文字和背后图表的可读性——再低玻璃底色太薄，24px 模糊后面的字会透出来变得难读，所以滑到头就停在那里。
- 配置键 `uiAlpha`（默认 100），`loadConfig` 里 clamp 到 50–100；`applyUiSkin` 把它写进 `html` 的 `--ap-ui-a`，拖动立即生效；关闭「DSH工作区液态玻璃效果」开关时滑块和其它玻璃设置一起隐藏，该开关关闭时玻璃块本身也不生效。cleanup 里 removeProperty 掉 `--ap-ui-a`。
- 中英文案 `uiAlpha` / `uiAlphaDesc` 已加；`DETAIL` + `UPDATE-PROCESS` 已记。


## 0.8.56 界面背景：液态玻璃 ↔ 背景色，二选一

「界面液态玻璃」卡片的第一项由「DSH工作区液态玻璃效果」开关改成「界面背景」**二选一**（分段按钮）：

- **液态玻璃**（默认，`uiCapsule: true`）：界面铺玻璃表面（侧栏、输入框、气泡、按钮、菜单等），下方显示「液态玻璃透明度」滑块和「输入框蓝色焦点环」开关；画布跟随 DSH 原生配色（不写自定义背景色），深/浅主题背景色两项隐藏。
- **背景色**（`uiCapsule: false`）：玻璃表面全部关闭（`data-ap-uiskin` 移除），下方只显示「深色主题背景色」「浅色主题背景色」两个颜色项（默认「跟随 DSH」），可自定义画布底色。以前这两个颜色项只在开关开时出现，现在选背景色就归它调。
- 实现：`setBgTone()` 在玻璃模式清空动态 `<style id="ap-bg-tone">`，只在背景色模式写颜色规则；选择器从 `html[data-ap-uiskin] body` 改为 `html[data-ap-bgtone] body` —— `applyUiSkin` 在背景色模式给 html 挂 `data-ap-bgtone="1"`（玻璃模式移除），cleanup 一并移除。双方互斥：玻璃模式的画布始终是 DSH 原生色（自定义颜色仍保存在配置里，切回背景色模式恢复）。
- 中英文新增 `uiBg` / `uiBgDesc` / `uiBgGlass` / `uiBgColor`；`uiAlphaDesc` 里「仅在开启 DSH工作区液态玻璃效果时生效」改为「仅在『界面背景』选液态玻璃时生效」。

## 0.8.57 修正「界面背景」的范围：只管右侧对话区（液态玻璃 ↔ 背景色），不再关掉其它玻璃

0.8.56 的「界面背景」二选一借用了 `uiCapsule` 开关，选「背景色」会把整个界面液态玻璃与胶囊效果一起关掉 —— 这是错的。0.8.57 拆开：

- 新增配置键 `bgMode`（`"glass"` 默认 / `"color"`），「界面背景」分段按钮改为读写它；`uiCapsule` 不再被这个选择改动（固定保持开启，所有玻璃面、胶囊、按钮、菜单、设置的玻璃都不受影响）。
- **只改右侧对话区背景**：`setBgTone()` 不再写 body 的 `--dsw-alias-bg-base`，改成只写对话区根节点 `html[data-ap-bgtone] .kiGsTW_root{--dsw-alias-bg-base: <深色>}`（浅色 `body:not([data-ds-dark-theme]) .kiGsTW_root`），侧栏、输入框、气泡、按钮等其它区域保持原样。`data-ap-bgtone` 只表示「背景色」模式。
- **液态玻璃模式给对话区铺玻璃面**：新增 CSS `html[data-ap-uiskin]:not([data-ap-bgtone]) .kiGsTW_root` —— 与侧栏同款的高光渐变 + backdrop blur + inset 描边，所有 alpha 乘 `var(--ap-ui-a,1)`，所以「液态玻璃透明度」滑块也作用到对话区背景（`prefers-reduced-transparency` 时退回纯 `--dsw-alias-bg-base`）。
- 迁移：0.8.56 把选择存在 `uiCapsule:false` 里的配置，读取时转成 `bgMode:"color"` 并把 `uiCapsule` 恢复 true（玻璃照常），老用户不用手动改。
- 文案：`uiBgDesc`、`uiAlphaDesc`、`bgDarkDesc`、`bgLightDesc` 改为「右侧对话区」，并说明不影响其它玻璃效果。版本 0.8.57。

## 0.8.58 「液态玻璃」对话区背景加亮，真正看得出玻璃

0.8.57 给 `.kiGsTW_root` 铺的玻璃面配方太淡（左上角白色高光 .045、底色 43/44/48 仅 .34），叠在 #151517 的深色画布上测出来还是 30 多，肉眼就是「一片黑」，完全看不出液态玻璃。0.8.58 只调这个对话区背景的玻璃配方（不动其它玻璃面）：

- 底色层：`rgba(56,60,70,.62) → rgba(42,46,56,.74)`（原 .34/.42），左上白色高光 .045→.11，右上冷蓝高光 .04→.11，新增右下角紫色反光 .07（rgb(130,110,255)），竖向白色渐变 .018/.004/.010→.050/.018/.035。
- 内阴影：顶部 1.5px 高光 .20→.32，新增左侧 1px 高光 .10，底部 .06→.10，加 42px 顶部内发光 .12 和 120px 冷蓝内光 .06。
- 浅色主题同样按比例加亮：左上高光 .34→.50，右上蓝 .14→.22，渐变 .20/.06/.12→.32/.10/.18，底色 (250,250,252,.34)/(244,245,248,.42) → (236,241,250,.50)/(226,235,248,.62)，内阴影同步加强。
- 所有 alpha 仍乘 `var(--ap-ui-a,1)`，「液态玻璃透明度」滑块的缩放逻辑不变；「背景色」模式（data-ap-bgtone）不受影响，玻璃 CSS 不生效。
- 截图取样对比（深色、uiAlpha=100）：对话区左上 39,40,43 → **82,84,92**，中部 30,30,33 → **44,46,54**，右上 32,34,37 → **55,58,68**；侧栏仍是 27,27,28。版本 0.8.58。

## 0.8.59 对话区「液态玻璃」背景：Apple Liquid Glass（清透玻璃，不是毛玻璃）

0.8.58 的「加亮」思路被否：拿大块不透明底色去堆亮度不是液态玻璃。0.8.59 按 Apple Liquid Glass 的材质特征重做 `.kiGsTW_root`（界面背景 → 液态玻璃）这一层，玻璃本身保持无色、中间区域透出画布，材质感改由边缘的光来给：

- **通透度回到 0.08–0.18**：去掉 0.8.58 的 .62–.74 灰底，底色层只剩 `rgba(130,150,185,.10)`；左上/右上/右下的光谱层分别 .10 / .05 / .035，竖向 .055/.012/.008/.028 —— 全部乘 `--ap-ui-a`。
- **基体模糊**：`backdrop-filter: blur(20px) saturate(180%) contrast(105%)`（0.8.58 只有 blur+saturate）。
- **边缘高光/折射**：`.kiGsTW_root::after` 用 `padding:1px` + `mask-composite: exclude` 画一条从顶部暖白 .46 渐隐、底部带冷蓝 (.06→.24) 的 1px 折射边；再配 `inset 0 1px 0 rgba(255,255,255,.44)` 亮边、inset 四边 1px 高光、`inset 0 14px 22px -14px` 顶部倒角内光和 `inset 0 -22px 30px -26px rgba(0,0,0,.45)` 底部厚度。
- **镜面高光跟指针**：`apply()` 里新增 `onSpecularMove`（document pointermove，rAF 节流，每帧只读一次 `getBoundingClientRect`），把指针位置换成 `--ap-spec-x / --ap-spec-y`（百分比，写到 html 的 style），第一层 radial-gradient 用 `at var(--ap-spec-x,22%) var(--ap-spec-y,-12%)` 跟着走；dispose 时移除监听、cancelAnimationFrame、removeProperty 两个变量。
- **深度**：外投影 `0 26px 56px -26px rgba(0,0,0,.60)` + `0 0 0 1px rgba(255,255,255,.08)` 外描边，让玻璃面有悬浮感。
- 浅色主题单独一套：底色 `rgba(232,241,255,.14)`，高光 .60/.10，顶部亮边 .92，rim ::after 换白/冷蓝渐变（.90→.10→.14→.55），外投影换淡蓝灰 .20。
- `prefers-reduced-transparency: reduce` 时退回纯 `--dsw-alias-bg-base`，去掉 backdrop-filter / box-shadow / ::after。
- 折射的妥协点：本插件已有 SVG feDisplacementMap 折射（installLens，胶囊/卡片用，0.8.2 起），但对话区这块玻璃背后是 DSH 的纯色画布，位移纯色什么也看不出来——所以这块的边缘折射用渐变 rim + 倒角内光来模拟，这是纯 CSS 下最接近的做法。
- 实测（CDP，1600×1000 视口、2x 截图）：顶部 1px 亮边 205,206,208；紧贴顶边 74→56 渐隐；左上 49,50,56、中部 30,31,38；背景色模式 / uiAlpha 缩放逻辑不变；`--ap-spec-x=72.0%`、`--ap-spec-y=18.0%` 能跟着 pointermove 更新。版本 0.8.59。


## 0.8.60 对话区玻璃去底色、聚光缩小，并修好指针高光引起的胶囊卡顿

- **去掉底色**（「玻璃原色」）：删掉 `.kiGsTW_root` 背景最底层的 `rgba(130,150,185,.10)` 平涂和两块彩色 radial（右上冷蓝 .05、左下紫 .035），浅色同样删掉 `rgba(232,241,255,.14)` 与冷蓝层；现在背景只剩竖向白色 sheen 渐变（.055/.012/.008/.028，浅色 .30/.08/.05/.16，都乘 `--ap-ui-a`）＋ rim ＋ specular。box-shadow 里的 `inset 0 0 70px rgba(140,190,255,.05)` 一并删掉。
- **聚光缩小**：跟指针的 specular 从 52%×40% 缩到 26%×20%，并改成独立的合成层 `.kiGsTW_root > .ap-lgSpec > i`（`position:absolute; width:26%; height:20%; radial-gradient(closest-side, rgba(255,255,255,.10), transparent)`，浅色 .60）。位置用 `style.transform = translate3d(...)` 写。
- **卡顿根因**（确认是 0.8.59 新背景引起的）：0.8.59 在 pointermove 的 rAF 里往 `<html>` 写 `--ap-spec-x/--ap-spec-y`，自定义属性可继承 → 每帧整棵文档树重新计算样式。实测（1600×1000，rAF 帧间隔 1.5s）：空闲 8.3ms(p50 8)；移动 22.6ms(p50 25，66 帧中 43 帧 >20ms)；把这两个变量写入屏蔽后 8.3ms。0.8.60 只改 `.ap-lgSpec > i` 的 transform（合成器更新，不重排不重绘）：移动时 8.3ms、p50 8、无 >20ms 帧，与空闲相同。
- **种层**：apply 时 `.kiGsTW_root` 存在就建层并摆到 (22%, -2%) 默认位；首页没有 pane 时用 700ms 轻量 poll（specPollTick）等会话打开后补建，dispose 清掉。`z-index:-1` + `.kiGsTW_root{isolation:isolate}` 让高光在面板背景之上、正文之下（实测中心 42,42,45 vs 周围 18,18,22，文字正常）。
- `prefers-reduced-transparency: reduce` 时隐藏 `.ap-lgSpec`；dispose 移除监听、取消 rAF、clearTimeout、删层。版本 0.8.60。


## 0.8.61 输入框玻璃恢复近不透明底衬（修背后聊天文字与输入文字重叠）

用户反馈：输入框液态玻璃太透明，滚到有回答文字在输入框背后时，文字与输入框里的文字重叠看不清；「之前的版本这个问题解决过」。0.8.46 把输入框底衬降到 `.34/.42`（透得过去），这次恢复 0.8.38 的做法：

- `.JZLxKW_card` 背景最底层底衬 alpha 回到深色 `rgba(43,44,48,.94) → rgba(37,38,42,.96)`、浅色 `rgba(250,250,252,.94) → rgba(244,245,248,.96)`（仍乘 `--ap-ui-a`）。
- `backdrop-filter: blur(24px) saturate(180%)`、顶部高光 wash、冷蓝 radial、`::before` 1px rim、内斜面/投影、蓝色焦点环都不变；只改底衬 alpha。
- 问题气泡不改（仍是 .34/.42）；「液态玻璃透明度」滑块在 100% 时就是恢复后的样子。


## 0.8.62 对话区玻璃同左侧透底、背景色开关、透明度滑块管模糊、光晕形变

- **右侧黑底的原因**：macOS 桌面端 DSH 的 `frame/body` 本来就是透明的（窗口 vibrancy 可以直接透到侧栏），但 `.PIRFFq_centerCol` 自己铺了 `background: var(--dsw-alias-bg-base)`（#151517），把右侧对话区刷成了不透明黑。新增规则：`html[data-ap-uiskin]:not([data-ap-bgtone])[data-platform="darwin"] .PIRFFq_frame .PIRFFq_centerCol, ... .PIRFFq_rightbarCol { background: transparent !important }`（右侧边栏列一并透明），于是对话区玻璃背后和左侧一样能透出客户端后方的内容。
- **对话区玻璃与左侧同款**（仅在液态玻璃模式）：`html[data-ap-uiskin]:not([data-ap-bgtone]) .kiGsTW_root > .ap-lgSpec > i` 那层之外，`.kiGsTW_root` 的深色背景改用侧栏的 `radial-gradient(130% 55% at 8% 0%, .016 …) + linear-gradient(180deg, .008/.001/.004)`，浅色用侧栏的 `.12/.09/.035/.06`；`backdrop-filter` 也用侧栏同款 `blur(24px) saturate(190%)`（浅色 170%）。原来 pane 的深色渐变 / `contrast(105%)` 删掉，只保留 rim/内斜面。`[data-composer-seat]` 在液态玻璃模式下不再画底部 30px 的 bg-base 渐变条（`background-image:none!important`）。背景色模式（`data-ap-bgtone`）下这些规则都不生效，维持原样。
- **设置页「界面背景」二选一 → 「使用背景色」开关**：开 = 用自定义背景色（下方显示深色/浅色主题颜色），关 = 液态玻璃（深色/浅色各自跟随左侧边栏的玻璃颜色）。原 `TogetherSeg` 删除，改为 `SettingRow + Switch`；默认关闭（液态玻璃）。`uiAlpha` 滑块和「输入框蓝色焦点环」开关现在两种模式下都显示。
- **透明度滑块同时调模糊**：侧栏与对话区的 `backdrop-filter: blur(24px)` 改为 `blur(calc(24px * var(--ap-ui-a,1)))`——50% 时 blur 12px、100% 时 24px；透明度（alpha）乘法不变。输入框、问题气泡只按 alpha 变，blur 不参与缩放。
- **光晕更小 + 移动时轻微形变**：`.ap-lgSpec > i` 由 26%×20% 缩到 16%×12%（1600×1000 下 343×183 → 211×110）。`placeSpec(layer, px, py, angle, sx, sy)` 现在在 transform 里同时写 `rotate(angle) scale(sx, sy)`；pointermove 的 rAF 里按速度 `speed = min(1, |v| / 1.6 px/ms)` 算形变：`scale(1 + 0.14·speed, 1 - 0.10·speed)`，方向 `atan2(dy,dx)` 沿移动方向拉伸（`.ap-lgLive` 关掉 transition）；指针停下 90ms 后移除 `.ap-lgLive` 并写回 `rotate(0) scale(1,1)`，由 `transition: transform .28s cubic-bezier(.22,1,.36,1)` 缓缓回正。只在 `.kiGsTW_root` 矩形内的 pointermove 生效（矩形外移动直接忽略，不改 transform）。dispose 时 `clearTimeout(specStopTimer)`。
- 验证（CDP 9334，`data-platform=darwin`）：centerCol backgroundColor `rgba(0,0,0,0)`（0.8.61 为 rgb(21,21,23)）；pane 与 sidebar 的 backgroundImage、backdropFilter 完全一致（blur(24px) saturate(1.9)）；`--ap-ui-a=.5` → pane/sidebar `blur(12px)`，composer 卡片仍 `blur(24px)`；spot 211×110；移动时 `rotate(0deg) scale(1.14, 0.9)` 且 `.ap-lgLive` 为 true，停 600ms 后 `scale(1,1)` 且 class 消失；对话区外 pointermove 不改 transform；设置页「使用背景色」开关：开 → `bgMode:"color"`、`data-ap-bgtone=1`、centerCol 回到 rgb(21,21,23)、出现深/浅色选项，关 → `bgMode:"glass"`、属性移除。node --check + selfcheck 通过，BUILD 0.8.62。

## 0.8.63 液态玻璃透明度改为「0 = 不透明，100 = 最透明」，并扩大作用范围

「液态玻璃透明度」滑块的语义翻转并扩大范围：**0 = 不透明，100 = 最透明**，默认 **50**（正好是 0.8.54 的玻璃观感，升级后观感不变）。

- 滑块范围改为 0–100（`UI_ALPHA_MIN = 0`，`UI_ALPHA_MAX = 100`），默认值 `uiAlpha` 100 → **50**。
- 映射（`applyUiSkin`）：t = uiAlpha / 100。t ≤ 0.5 时 `--ap-ui-a = 1`、`--ap-ui-solid = (0.5 − t) × 2`（0→1 纯色遮罩）；t > 0.5 时 `--ap-ui-solid = 0`、`--ap-ui-a = 1 − (t − 0.5)`（50→1，100→0.5）。
- 新增变量 `--ap-ui-solid`：纯深色 `rgba(21,21,23,1)` / 纯浅色 `rgba(255,255,255,1)` 的遮罩层，作为**侧栏 `.PIRFFq_sidebarCol` 与对话区 `.kiGsTW_root`** 的 background 最后一层 `linear-gradient(180deg, ... var(--ap-ui-solid,0) ...)`；t=0 时把玻璃完全盖成纯色（不透明），t=50 及以上完全不出现。
- **作用范围扩大到左侧工作区玻璃 + 右侧对话区玻璃**的底色与背景模糊（`backdrop-filter: blur(calc(24px * var(--ap-ui-a,1)))`，t=50 时 24px、t=100 时 12px）。
- **输入框 `.JZLxKW_card` 与问题气泡 `[data-message-bubble]` 不再乘 `--ap-ui-a`**：去掉这 4 个样式块里的 `calc(X * var(--ap-ui-a,1))` 乘法，保持 0.8.61 的 .94/.96 近不透明底衬，避免输入文字与背后聊天文字重叠看不清（输入框模糊也不再随滑块变）。
- 旧配置迁移：`loadConfig` 读入旧 `uiAlpha`（50–100 不透明度口径）时 `t_new = 150 − v`（旧 100→50、旧 50→100，观感保持）；新值写 `uiAlphaV: 2`（`DEFAULTS.uiAlphaV = 2`），已迁移的不再换算。
- `uiAlphaDesc` 中英文案重写（0 不透明 / 100 最透明 / 默认 50 / 不再影响输入框与气泡）；dispose 时 `removeProperty("--ap-ui-solid")`。
- 验证（CDP 9334，GUI 62676）：默认（旧 100 迁移后）`--ap-ui-a=1` `--ap-ui-solid=0`，侧栏/对话区 bdf 24px、背景尾段 `rgba(21,21,23,0)`；t=0 → solid=1、尾段 `rgb(21,21,23)` 全不透明、bdf 24px；t=100 → a=.5、solid=0、侧栏/对话区 blur(12px)（气泡与输入框背景全程不变）；t=50 → a=1、blur(24px)。node --check + scripts/selfcheck.mjs 通过，BUILD 0.8.63。


## 0.8.64 非对话页面的液态玻璃（插件 / 插件市场）+ 输入框更透

- **黑底来源**：0.8.62 的对话区玻璃只挂在 `.kiGsTW_root`；插件管理页 / 插件市场页的 `.PIRFFq_centerCol` 里没有 `.kiGsTW_root`，露出的还是 `.PIRFFq_frame` 的 `--dsw-alias-bg-base`（#151517）→ 上方和背景仍是黑色。
- **主列玻璃**：新增 `html[data-ap-uiskin]:not([data-ap-bgtone]) .PIRFFq_centerCol:not(:has(.kiGsTW_root))`，套用与对话区同款的玻璃配方：radial + 白色竖向 sheen（alpha 乘 `--ap-ui-a`）+ `--ap-ui-solid` 纯色遮罩层 + `backdrop-filter: blur(calc(24px * var(--ap-ui-a,1))) saturate(190%)`（浅色 170%，并换浅色 sheen 配方）。`:not(:has(.kiGsTW_root))` 保证对话页仍走 `.kiGsTW_root`、不会叠两层。
- **插件市场内部的黑块**：市场用自己的设计令牌把卡片/搜索框/胶囊刷成实色（`--dsw-alias-settings-card-fill` #2c2c2e、`--dsw-alias-bg-layer-1` #232324、`--dsw-alias-bg-layer-2` 胶囊）。在 `.nUhMVa_root` 上覆盖三个令牌为半透明白：深色 `.055 / .06 / .075`，浅色 `.58 / .62 / .70`。吸顶搜索条 `.nUhMVa_stickyHead` 另给 `rgba(21,21,23,.62)` + `backdrop-filter: blur(18px) saturate(1.8)`（浅色 `rgba(255,255,255,.68)`）；普通 `.nUhMVa_head` 不加（否则会把原本透明的页头刷黑）。
- **输入框再透一档**：`.JZLxKW_card` 的底衬深/浅都从 `.94/.96` 改为 **`.80/.84`**；blur 24px、高光、rim、内斜面、焦点环不变（问题气泡仍 .34/.42）。
- **验证**（CDP 9334，GUI 65084）：插件页 centerCol `backgroundImage` 为玻璃配方、`backdrop-filter: blur(24px) saturate(1.9)`；插件市场 `.nUhMVa_stickyHead` `rgba(21,21,23,.62)` + blur(18px)、搜索框 `rgba(255,255,255,.06)`、卡片 `rgba(255,255,255,.055)`、胶囊半透明；`已安装` 与 `发现` 页的 `.nUhMVa_head` 仍透明；回到对话页 centerCol 为 `none`（不叠层）；输入框底层为 `rgba(43,44,48,.8)→rgba(37,38,42,.84)`、气泡仍是 `.34/.42`。


## 0.8.65 滑块统一为「0 = 不透明，100 = 最透明」；大纲玻璃重做（中性色磨砂）；隐藏大纲滚动条

- **滑块方向统一**：`outlineAlpha`（大纲卡片）和 `arrowAlpha`（箭头）翻转成与 `uiAlpha` 相同的透明度口径（0 = 不透明，100 = 最透明）。默认值 `30 → 70`（等于原来 30% 不透明度的观感）。旧配置迁移：`loadConfig` 中 `parsed.alphaV === 2 ? v : 100 - v`，返回对象与 `DEFAULTS` 都带 `alphaV: 2`。CSS 的 `--ap-card-t` / `--ap-arrow-t` 由 `calc(var(--ap-outline-alpha) / 100)` 改为 `calc((100 - var(--ap-outline-alpha, 70)) / 100)`（回退值 70）。
- **大纲液态玻璃重做**（`.ap-outline[data-style="glass"]` 深色、浅色与 `[data-ap-lens="1"]` 透镜三个变体）：t 现在表示实心度（1 − 透明度）。
  - 深色填充 `linear-gradient(135deg, rgba(30,30,32,t), rgba(21,21,23,.99t) 62%)` —— t=1 完全不透明（`rgb(30,30,32)`），不再透出背后的字，也不发蓝；浅色 `rgba(252,252,253,t)` → `rgba(241,242,246,.99t)`。
  - 去掉 `saturate()` 和 `brightness()`（深色原来的 saturate 1+.95t / brightness 1−.12t 是卡片发蓝的来源）；背景模糊改为 `blur(calc(28px * t))`（原来 20px/18px），t 越大越接近磨砂玻璃。
  - 彩色 sheen（蓝 120,190,255 / 紫 190,140,255 / 橙 255,190,150）改为白色 sheen（.08/.05/.05）；浅色阴影的蓝灰 (130,155,195) 与 (15,23,42) 换成中性黑。
  - 透镜变体也改为 `blur(calc(28px * t)) var(--ap-lens-card)`，不再叠 saturate/brightness/contrast。
  - 效果：0 → 纯色磨砂卡（看不到背后字），100 → 完全透明，中间线性过渡。
- **灰色竖线**：`.ap-outlineScroll` 加 `scrollbar-width:none; -ms-overflow-style:none`，并新增 `.ap-outlineScroll::-webkit-scrollbar{width:0;height:0;display:none}`。macOS 原生滚动条在滑到最后条目时出现、盖住行尾文字，出现/消失又改变内容宽度导致闪烁，现在完全隐藏（滚轮与键盘滚动不变）。
- 文案：中英文 `arrowAlphaDesc` / `outlineAlphaDesc` 改为「0 是不透明，100 是最透明（越往右越透明）」。
- 验证（CDP 9334，GUI 54592）：默认 `--ap-outline-alpha=70`、`--ap-arrow-alpha=70`；hover 时间线卡片 `backgroundImage: linear-gradient(135deg, rgba(30,30,32,.3), ...)`, `backdrop-filter: blur(8.4px)`, `border rgba(255,255,255,.165)`；把变量设为 0 → `rgb(30,30,32)` + `blur(28px)` + 边框 .55；50 → 0.5 + blur(14px)；100 → alpha 0 + blur(0px)；`scrollbarWidth: none`；旧配置 `{outlineAlpha:30, arrowAlpha:30}` 重载后 = 70/70；删除配置重载仍 70/70。`node --check` 与 `scripts/selfcheck.mjs` 通过。



## 0.8.66 重新落地非对话页面玻璃 + 插件市场吸顶条/插件页顶部磨砂 + 输入框去深色底衬（不含接缝圆角）

0.8.66/0.8.67 因 0.8.68 的 body 底色把桌面端 vibrancy 盖黑而整体回退到 0.8.65；本轮把其中有效的部分重新落地（**不带**当时一起加的 macOS 侧栏/主列接缝 20.5px 圆角），并按要求改输入框。

- **插件页顶部黑带（darwin 优先级）**：0.8.62 的 `html[data-ap-uiskin]:not([data-ap-bgtone])[data-platform="darwin"] … .PIRFFq_centerCol`（特异性更高）会在 macOS 上把非对话页的 `.PIRFFq_centerCol` 也设成 `background: none`，盖掉 0.8.64 的主列玻璃 → 露出黑底。改为只对对话页生效：`… .PIRFFq_centerCol:has(.kiGsTW_root)`；其它页面走 `.PIRFFq_centerCol:not(:has(.kiGsTW_root))` 的玻璃配方。
- **主列玻璃补齐**：`.PIRFFq_centerCol:not(:has(.kiGsTW_root))` 加 `position:relative; isolation:isolate`，套用与 `.kiGsTW_root` 同款的 box-shadow（斜面/内高光/投影，深/浅两套）和 `::after` 1px 渐变 rim（`z-index:60`、mask xor、`opacity:var(--ap-ui-a,1)`）。
- **页面自带黑底**：`html[data-ap-uiskin]:not([data-ap-bgtone]) .PIRFFq_centerCol .lc-ov-page`（上下文洞察）与 `.CDG4uW_page`（自动化任务）`background: transparent !important`。
- **插件市场吸顶条**：`.nUhMVa_root .nUhMVa_stickyHead` 深色 `rgba(21,21,23,.96)` / 浅色 `rgba(255,255,255,.96)` + `backdrop-filter: blur(24px) saturate(1.8)`（0.8.64 的 `.62` 太透，滚动时文字压上来；全透明更糟）。
- **插件页顶部 sticky 磨砂**：`.w6M7KW_pageBar[data-natural]::before` 原用 `var(--dsw-alias-bg-base)`（#151517，高 178px）刷出顶部黑带 → 改同样的 `.96` 磨砂底 + `blur(24px) saturate(1.8)`（深/浅两套）。
- **输入框去深色底衬**：`.JZLxKW_card` 背景最底下的深色 `rgba(43,44,48,.80) → rgba(37,38,42,.84)`（浅色 `rgba(250,250,252,.80) → rgba(244,245,248,.84)`）整层删除，只留白色 radial 高光、sheen 与 `backdrop-filter: blur(24px) saturate(180%)` —— 输入框和对话区玻璃一样通透，不再有一块深色板压在上面。
- 验证（CDP 9334，GUI 49837，`data-platform="darwin"`）：插件页 centerCol `backgroundImage` 非 none、`backdrop-filter: blur(24px) saturate(1.9)`、`position: relative`；`pageBar::before` bg `rgba(21,21,23,.96)` + blur(24px) saturate(1.8)、高 178px；插件市场 stickyHead bg `rgba(21,21,23,.96)` + blur(24px) saturate(1.8)；上下文洞察 `.lc-ov-page` / 自动化任务 `.CDG4uW_page` 背景透明；对话页 centerCol 仍 `background-image: none`（不叠层）；`.JZLxKW_card` 的 backgroundImage 只剩 3 层高光（末层 `linear-gradient(rgba(255,255,255,.01)…`），bf 仍 blur(24px) saturate(1.8)。三张截图 + vision 复核：顶部黑带消失、市场行与周围同色、输入框无深灰板。

## 0.8.67 大纲玻璃的不透明端不再发黑：改为无色磨砂玻璃

- 用户反馈：大纲的透明度往「不透明」调，整张卡会发黑。`--ap-card-t`（= 1 − outlineAlpha/100）是实心度，旧配方是 `rgba(30,30,32,t) → rgba(21,21,23,.99t)` 近黑填充 + 黑 inset 阴影 —— t→1 就是一块黑卡。
- 改为**无色玻璃**（深色）：`linear-gradient(135deg, rgba(255,255,255,calc(var(--ap-card-t) * .085)), rgba(255,255,255,calc(var(--ap-card-t) * .04)) 62%)`；浅色：`rgba(255,255,255,calc(var(--ap-card-t) * .72)) → rgba(255,255,255,calc(var(--ap-card-t) * .54))`。背景模糊 `blur(calc(28px * t))` 保留（t→1 磨砂更强），并在 backdrop-filter 上加 `saturate(190%)`（浅色 170%）。
- 深色内阴影的黑色从 `.38` / `.62` 调淡到 `.22` / `.28`，不再用黑色压暗。
- 结果：0 → 白色磨砂玻璃（背后内容被模糊，没有黑色）；70（默认）→ 淡淡的白色薄纱；100 → 完全透明（同之前）。
- 验证（CDP 9334，GUI 49837）：`--ap-outline-alpha=0` 时 mock 大纲卡 computed bg `linear-gradient(135deg, rgba(255,255,255,0.086), rgba(255,255,255,0.04) 62%)`、bf `blur(28px) saturate(1.9)`；截图 vision 复核：不透明档为中灰半透明磨砂玻璃、背后文字被模糊、无黑块。

## 0.8.68 液态玻璃透明度统一：新增输入框 / 问题气泡 / 胶囊三个滑块；去掉鼠标光晕；箭头去黑；弹窗恢复 DSH 默认底

- **新增 3 个滑块**（`composerAlpha`「输入框液态玻璃透明度」、`bubbleAlpha`「问题气泡液态玻璃透明度」、`capsuleAlpha`「胶囊液态玻璃透明度」）：默认 70，范围 0–100，语义与大纲/箭头一致 —— **0 是最不透明（磨砂玻璃），100 是最透明**。`DEFAULTS` / `loadConfig`（clamp） / `applyUiSkin`（写 `--ap-composer-alpha` / `--ap-bubble-alpha` / `--ap-capsule-alpha`）全链补齐，中英文文案已加。
- **CSS 统一公式**：`--ap-composer-t`、`--ap-bubble-t`、`--ap-capsule-t` = `calc((100 − alpha) / 30)`（深色；浅色为 `/ 100`）。t 乘进各自的白色高光层 / inset 高光；`::before` 的 opacity 再乘 `min(1, t)`；`backdrop-filter` 的 blur 变成 `min(上限, 基准 × t)`（输入框 `min(40px, 24px*t)`，气泡同，胶囊 `min(20px, 2.5px*t)`，大纲 `min(40px, 28px*t)`，箭头 `min(30px, 14px*t)`）。
- **大纲 / 箭头的分母从 100 改为 30**：默认 70 → t=1 即全强度（0.8.65 时 70 只给 0.3 强度）；0 → t>1 被 clamp 成 1；100 → 0。
- **箭头玻璃去黑**：深色填充从 `rgba(16,22,32,.62t)/rgba(4,7,12,.34t)/rgba(52,92,150,.28t)` 改为白色 `rgba(255,255,255,.10t/.05t/.07t)`；bf 改 `saturate(1 + .8t)`，去掉 brightness/contrast；底部蓝光 inset 改白光。
- **去掉鼠标跟随光晕**（0.8.59–0.8.62 的 `.ap-lgSpec`）：CSS 规则、`apply` 里的 specRaf / specLayer / placeSpec / ensureSpecLayer / onSpecularMove / specPollTick 以及 dispose 里的引用全部删除（`.ap-lgSpec` count 0）。
- **输入框弹层打开时恢复 DSH 默认**：`.JZLxKW_card:has([role="listbox"])` 除了 `backdrop-filter:none` 再补 `background:var(--dsw-specific-input-major); box-shadow:var(--dsw-elevation-soft);` 并 `::before{opacity:0}`。之前只去掉了 bf，弹窗材料（#303136a3 + blur 40）仍透出后面的对话文字。
- 验证（CDP 9334，GUI 54362，Page.bringToFront 后测）：composer alpha 70 → bf `blur(24px) saturate(1.8)`；0 → 高光 .145 / blur 40；85 → .01 / blur 12；100 → 0 / blur 0；`::before` opacity 0 → .9、85 → .29、100 → 0。bubble 0 → .086 / blur 40、100 → 0 / 0；capsule bg 0 → .533、100 → 0。listbox 打开时 card `backgroundImage:none`、`bf:none`、`::before opacity 0`、box-shadow 回到 elevation-soft，Esc 关闭后玻璃恢复；`.ap-lgSpec` count 0。`node --check` / `selfcheck` 通过。
- 测试注意：Chrome 窗口不在前台时 rAF / transition 不推进，`getComputedStyle` 读到的过渡值会停在旧值 —— 测试前先 `Page.bringToFront`。

## 0.8.69 透明度滑块真正变成「磨砂」端；输入框/气泡/胶囊/箭头/大纲五路统一；发送按钮并入滑动胶囊；页面顶部条与玻璃同色

用户反馈：透明度滑块调到底只是变白，看不到「磨砂不透」的层次；「+」弹窗背景还是黑的；插件页顶部一条比页面深（断层）；鼠标滑过发送按钮时胶囊会消失再出现，不像其它键那样滑过去。

- **五个透明度滑块加「磨砂端」**：新增 JS 写入的 `--ap-*-solid`（composer/bubble/capsule/card(大纲)/arrow），公式 `solid = max(0, (70 − alpha) / 70)`——alpha=70（默认）→ 0，就是出厂观感；往 0 拉 → 长到 1，此时表面获得真正的近不透明底衬（深 rgba(43,44,48,.94)→(37,38,42,.96)，浅 rgba(250,250,252,.94)→(244,245,248,.96)）且 backdrop blur 随 solid 加深（如输入框 24px→40px 封顶）。之前「更不透明＝更白」的问题解决：白层保持原样，磨砂由底衬+blur 承担。所有 t 定义统一加 `max(0, min(1, …))` 夹取，alpha>70 也不会出负值。
- **箭头悬停不再上浮**：删掉 `[data-answer-pin-arrow]:hover{translateY(-2px)}`（三个变体），只保留高光和 rim 变化。
- **「+」弹窗背景**：`.JZLxKW_card:has([role="listbox"])` 恢复 DSH 原生 `var(--dsw-specific-input-major)`(#2c2c2e) + `--dsw-elevation-soft` 阴影、去 backdrop-filter——实测规则命中、computed rgb(44,44,46)，弹窗回到 DSH 默认观感。
- **发送按钮并入行胶囊**：删掉它自己的玻璃圆盘（径向渐变/blur/内阴影全套），`.JZLxKW_row` 的 item 从 `button:not(.JZLxKW_primary)` 改为全部 `button`，accountCapsule 也不再给行内按钮开特例——现在从录音键滑到发送键，胶囊直接弹性滑过去，不再淡出重进。发送态的轨道光/云图标切换保留（补了个轻 drop shadow 让它脱离玻璃也立体）。
- **插件页顶部条 / 市场吸顶头不再发黑**：0.8.67 的 flat `rgba(21,21,23,.96)!important` 条是盖在玻璃柱「上面」的，而柱子靠 blur(24px) saturate(190%) 把 vibrant 桌面背景提亮，所以条比页面深出一截。现在两条（`.nUhMVa_stickyHead`、`.w6M7KW_pageBar[data-natural]::before`）直接复刻 `.PIRFFq_centerCol` 的 tint 栈（白色 sheen 层 + `--ap-ui-solid` 底衬 + 同款 blur/saturate），条和页面成为同一块连续表面，滚过的内容照样被模糊看不见。
- 版本 package.json/BUILD → 0.8.69；node --check 通过。

## 0.8.70–0.8.89 玻璃质感收敛与设置页按功能效果重排（当前版本）

> 0.8.42 的「5 张按职责分组的卡片」与 0.8.68 / 0.8.69 的「透明度越高越透明」语义到此已被取代，以下为当前实现。

### 当前设置页：6 张按功能效果分组的卡片

设置 → 滚动响应独立设置页，沿用 `Card` 组件 + `.ap-cardHead`/`.ap-cardTitle`/`.ap-cardDesc` 标题带与 16px 卡间距，卡片顺序与内容：

1. **滚动与定位**（`secScroll`）：滚动模式 `mode`（回开头 / 固定开头 / DSH默认）、停靠位置 `target`（回开头与固定开头共用）、流式平滑跟尾 `smooth` + 平滑时长 `smoothMs`（仅开启显示，仅作用于「回开头」流式跟尾）。
2. **液态玻璃外观**（`secGlass`）：箭头样式 `style`、箭头玻璃浓度 `arrowAlpha`（仅液态玻璃）、卡片样式 `outlineStyle`、大纲玻璃浓度 `outlineAlpha`（仅大纲+液态玻璃）、DSH 工作区液态玻璃效果 `uiCapsule`、胶囊透明度 `capsuleAlpha`（仅 `uiCapsule` 开）、输入框蓝色焦点环 `focusRing`。
3. **时间线大纲**（`secOutline`）：时间线标题大纲 `outline`、卡片文字颜色 `outlineTextColor`、大纲滚动时长 `outlineScrollMs`、首次悬停等待 `outlineHoverDelay`、胶囊出现方式 `pillReveal`、移开后恢复延迟 `pillLeaveMs`、大纲消失方式 `outlineClose`、离开后消失延迟 `outlineLeaveMs`。
4. **箭头动画**（`secArrowAnim`）：出现动画 `anim`（位移淡入 / 原地渐隐 / 直接出现）、位移动画时长 `moveMs` 或渐隐动画时长 `fadeMs`（按选择二选一）、箭头滚动时长 `returnMs`。
5. **背景色**（`secBgColor`）：深色主题背景色 `bgDark`、浅色主题背景色 `bgLight`，各带色块 + 十六进制输入 + 「重置」。默认空字符串 = 跟随 DSH 原生底色（深色 `#151517` / 浅色 `#ffffff`），不再写死 `#26272a` / `#f5f5f7`；改动立即生效并分别持久化。
6. **诊断**（`secDiag`）：诊断日志 `diag` 开关，导出按钮在左下角。

默认值（与「新用户默认」一致）：`arrowAlpha: 30`、`outlineAlpha: 30`、`capsuleAlpha: 55`、`questionAlpha: 40`、`focusRing: true`、`bgDark: ""`、`bgLight: ""`、`smooth: false`、`outline: true`、`uiCapsule: true`、`pillReveal: "hover"`、`outlineClose: "stay"`。

**透明度语义统一**：与 0.8.68 / 0.8.69 相反，现在所有透明度滑块都是**越往右越不透明、玻璃越实**（`--ap-arrow-t = var(--ap-arrow-alpha)/100`，大纲 `--ap-card-t = var(--ap-outline-alpha)/100`，胶囊 `--ap-cap-t = var(--ap-capsule-alpha)/100`）；0 为几乎无玻璃，100 为最强玻璃。箭头、大纲、胶囊三套玻璃配方彼此对齐：径向高光 + 竖向渐变 + `blur(calc(24px * t))` + `saturate(1 + .8t)` + 四周 inset 高光 + 均匀悬浮阴影 + 1px 渐变描边。

### 视觉与稳定性收敛

- **去蓝**：箭头/大纲/胶囊/描边里的蓝色高光与染色全部改中性白，深色填充不再带冷蓝；饱和度下调（玻璃 1.6 / 胶囊 120%），描边更细（外轮廓 `.4px` peak `.12`、图标 `.35px` peak `.09`、大纲/胶囊 1px 渐变描边）。
- **箭头悬停**：只剩边缘高光变亮，无位移、无阴影加深、无底色加深；图标胶囊 `.ap-iconCapsule` 自 0.8.71 起是 28px 的**纯高光标记**（顶部径向反光 + 0.35px  conic 细光圈，无自身背景、无 backdrop-filter），避免与按钮自身的液态玻璃叠层冲突。
- **发送按钮**：图标切换改为纯 `opacity .22s` 淡入淡出，移除缩放；悬停时宿主 `background-color` 被显式 `transparent!important` 覆盖，避免露出圆角矩形底。
- **胶囊玻璃感**：在较低透明度下仍保留至少 6px 模糊（`max(6px, 24px * t)`），并提高径向高光与亮度，避免「透明到看不见」。
- **浅色主题**：画布底色跟随 DSH 原生白色，玻璃亮度/阴影单独调校，白底上仍能看清轮廓；输入框蓝色焦点环由 `focusRing` 独立开关控制。
- **代码审查修复**：大纲浮层 `Esc` 关闭后焦点回到三横线按钮；胶囊按压的 DOM 监听在 dispose 时解绑；会话切换与引脚恢复的回调带 sessionKey 校验；Star 按钮 fetch 加超时；弹簧参数收敛为共享常量 `SPRING_K=520 / SPRING_C=31 / SPRING_SUB=1/240`；预加载队列上限 20 条 FIFO 淘汰；移除 CSS `@layer` 包裹（分层样式优先级低于宿主的未分层样式，曾导致输入框蓝环与开关失效），改由 `html[data-ap-uiskin]` 选择器特异性保证隔离。


## 0.8.100 胶囊按压反馈：白雾核 → 微光点 + 细光弧涟漪

用户反馈：鼠标按在玻璃胶囊上的效果是一团白灰色的雾，有点生硬。旧实现是 72px 径向白色高光核（峰值 alpha .34）＋ 从按下点扩散的宽白环（遮罩 68%→100% 的环带，conic 白/冷色 alpha .40 铺满整圈，并带 backdrop-filter），在玻璃上读起来像一整块灰白雾盖住胶囊。

- **微光点**：`.ap-capCore` 从 72px 缩到 16px（margin -8px），渐变峰值改为 .62、很快衰减到 0，只做针尖处的镜面反光；浅色主题单独一套（峰值 .90 / .40）。不透明度仍由按压弹簧逐帧写入，无 CSS transition 残留。
- **细光弧涟漪**：`.ap-capRing` 使用更窄的径向遮罩 `transparent 95%, #000 97%, #000 99%, transparent 100%`，内部完全透明。环带**不加 `backdrop-filter`**：Chromium 的 mask-image 不裁 backdrop-filter，这圈细环带仍会让整颗胶囊起雾（`currentTime=90` 时切换环的 visibility 做隔离，胶囊区域 40% 的像素变了、带符号均值 +4.6）。去掉 backdrop-filter 后只剩细光弧。conic 更只点亮胶囊左右两侧的一段亮弧（92° 附近，55→140deg）与一段更淡的返光弧（270° 附近，235→310deg），其余角度完全透明；浅色主题换成白色亮弧 + 淡蓝灰返光弧。
- **环心对齐**：`startRing` 现在写 `ring.style.left = rx - d/2`、`top = ry - d/2`（原为 `rx` / `ry`）。胶囊是 `overflow:hidden`，旧的左上角定位让环带落在胶囊之外、根本扫不到玻璃；现在环心就在按下点（实测 ring rect 中心 (140,454) == pointer），环带会扫过胶囊。
- **节奏**：按下压缩（K3200 ζ.85，scale .955/.94）、220ms 释放回弹（K1600 ζ.42，~1% 过冲）与 `::before` 边缘高光偏移 2px 的参数全部不变；只把环动画从 300ms 放到 400ms（80→480ms），关键帧 opacity 0 → .62 → .36 → 0，scale .06 → .38 → .72 → 1，长时间保持「透明环带 + 弧光」而非宽白带。
- 验证（CDP/ego 浏览器，DSH Web 60992，本地 symlink 直接加载新代码）：`.ap-capCore` 16×16；`.ap-capRing` 的 computed `backdrop-filter` 为 `none`，`mask-image` 为 95/97/99/100 窄环，conic 为 92° 亮弧 + 270° 返光弧。对侧栏胶囊派发 pointerover → pointerdown，把胶囊停在 rest、ring 暂停在 `currentTime=90`，只切换 `ring.style.visibility`：胶囊里只有左右两条边缘带变化——左 rel x5–10（max 37）、右 rel x246–252（max 74），426 px（>4: 367；>30: 203）/ 8256，中间 rel x11–245 无 >4 像素；再恢复可见的重复帧与第一帧一致（最大通道差 3、0 px >4）→ 无整颗起雾、无 backdrop-filter 泄漏。`node --check` 与 selfcheck 全部通过。

## 0.8.101 胶囊点击反馈：去掉光弧涟漪，点击更轻

用户反馈：点右侧玻璃时有一道白线扫过，而且点击滑动中的胶囊要顺滑。

- **去掉涟漪**：删除 `.ap-capRing`（span、遮罩 + 两套 conic 渐变、WAAPI 关键帧）。按下只保留胶囊压缩（`--ap-press-x/y` scale .955/.94）、按下点的 16px 微光点，以及 220ms 释放的弹簧回弹（K3200 ζ.85 / K1600 ζ.42，约 1% 过冲）——即 0.8.4/0.8.5 的核心与弹簧，不再有白线。
- **pointerdown 更轻**：去掉 `ap-capDown` 类切换、它对 `::before` 的滤镜提亮 / 2px 偏移与过渡，以及每次按下强制读取 `void capsule.offsetWidth` 触发的同步布局。每帧只有弹簧 rAF 写入 `--ap-press-x/y`，滑动中点击不再有额外的样式重算或 DOM 插入。
- **文档**：README、两种语言的 UI-GLASS 以及 DETAIL 的点击反馈描述已同步；此条记录同时写入两份 DETAIL。
- **验证**：本地 DSH Web 51898（插件 symlink，重新加载）上，两颗侧栏胶囊的 `.ap-capRing` 数量为 0 而 `.ap-capCore` 仍在；对 row 派发 pointerdown 后 50ms `--ap-press-x/y` 为 .964/.953、150ms 为 .955/.940，微光点 opacity 从 0 升起再回到 0（500ms 时过冲 1.0003）；`ap-capDown` 始终为 false、`::before` transform 为 none、没有创建 ring 元素。`node --check lib/client.js` 与 selfcheck（0.8.101）全部通过。

## 0.8.102 菜单响应：状态镜像替代 `:has()`，菜单胶囊更轻

用户反馈（m04774）：右上角「更多操作」弹出的菜单，鼠标移到最后两个条目时，液态玻璃的动画仍然明显卡顿，不如其他条目流畅。

- **CSS 状态镜像**：输入框 invalid / disabled / listbox / sending、大纲 focus-visible、引导页裁剪五组 CSS 原来用 `:has()`。这会让宿主样式在任意 DOM 变更时重算大范围 `:has()` 选择器，悬停时样式重算被放大。现在改读插件维护的属性：输入框卡片 / 发送按钮上的 `data-ap-invalid="true"`、`data-ap-disabled="true"`、`data-ap-listbox="true"`、`data-ap-sending="true"`；大纲箭头的 `data-ap-pill-focus="1"`；引导页根节点的 `data-ap-guideclip="1"`。`createComposerGlassState()` 只监听相关变更、用 rAF 合并扫描，禁用 / dispose 时清除状态；大纲焦点与引导裁剪属性也在清理时移除。
- **更省的菜单 / 条目查找**：菜单胶囊每次 scan 不再对每个条目调用 `getBoundingClientRect()`；隐藏条目仍保留在列表里，由 `pointerItem` 校验边界。胶囊仍落在悬停条目上，按压反馈逻辑不变。
- **菜单不再写 `data-ap-capon`**：该标记只被行 / 回复胶囊的 CSS 使用。`makeZoneCapsule(container, capsule, markTarget = true)` 现在由菜单和引导页传入 `false`，只有消息操作条（行 / 回复）传 `true`；鼠标滑过最后两个菜单项不再逐个增删条目属性。（宿主自身 `:has()` 规则不归插件控制。）
- **验证（本地 DSH Web，空闲会话，合成悬停最后两个子菜单项）**：加载 0.8.102（symlink 重新加载）后用 rAF / CDP trace 量测：进入子菜单后的主线程样式重算峰值从 31ms 降到 **14.4ms**（单次 `UpdateLayoutTree`、2144 元素、在 renderer 内），关闭界面玻璃的基线为 **16.9ms**。原 +52ms / +70ms 两次 17ms + 14.2ms 的样式重算（由逐条写属性和定时器触发）已消失；菜单胶囊仍在（打开后有 `.ap-menuCapsule`、5 个 `data-ap-menuitem`、0 个 `data-ap-capon`），悬停输入框按钮仍恰好标出一个 `button[data-ap-capon]` 与一个 `.ap-actionCapsule`。取消标记后最后两次子菜单过渡的 rAF 最大间隔为 **17.2ms / 9.3ms**（各 20 帧，无 >20ms 间隙），基线 **16.7ms / 9.4ms**；trace 报告取消标记后除那次 14.4ms React 样式重算外没有 >3ms 的更新。重复测试一致（m4 三次均为 9.3ms）。取消标记之前的 trace 显示进入子菜单后有 17ms + 20ms 的强制样式链；失效追踪把它归到 `moveTo` 增删 `data-ap-capon` 与 `makeZone` 写 `data-ap-menuhost` / `data-ap-menuitem` 触发宿主的 `:has()` 失效集。
- **构建**：`node --check lib/client.js` 与 `scripts/selfcheck.mjs` 在 `package.json` / `BUILD = 0.8.102` 下通过；UI-GLASS（双语）和本 DETAIL 同步更新。

## 0.8.103 菜单胶囊跑在合成器上：CSS translate 过渡取代 JS 弹簧

用户反馈（m05606）：0.8.102 之后「更多操作」菜单最后两个条目仍然看着卡（「你改了半天还是没用啊。还是卡顿」）。

- **JS 弹簧为什么会冻结**：指针滑进最后几行菜单时宿主会挂载子菜单（一次 React 提交＋附件测量），把主线程卡住约 30–50ms。旧胶囊的弹簧跑在 `requestAnimationFrame` 循环里——同一条主线程——恰好在宿主卡顿的瞬间冻在半路，卡顿感因此被放大。
- **菜单胶囊改为 CSS 驱动**（菜单 zone 传入 `cssDrive: true`）：`cssPlace()` 改写 `style.translate`（合成器）并内联吸附宽高；胶囊 CSS 挂 `transition: opacity .14s ease, translate 220ms cubic-bezier(.4,.5,.2,.9)`，`prefers-reduced-motion: reduce` 时 `transition: none`。首帧落位先停用过渡、一次性读 `getComputedStyle`，避免从 0,0 滑入。`squash(dx,dy)` 是沿移动轴的一次性 WAAPI `scale` 拉伸（q = min(.16, dist*.0042)，240ms ease-out）——菜单胶囊滑行期间完全没有逐帧 JS。
- **0.8.103 实测**（本地 DSH Web，真实指针扫过「更多操作」五项菜单）：
  - 逐项慢速悬停（每项 600ms）：long-animation-frame **0 条**。
  - 最后两项之间快速来回（140ms 停留交替＋一次快速纵向拖拽），玻璃开：715 个 rAF 样本、20 个 25–36ms 间隙，除一次 56ms React 提交（36ms 脚本）外无长帧。
  - 关闭界面玻璃（`uiCapsule: false`，skin 属性消失、0 颗胶囊）同样扫法：622 样本、**18 个 27–31ms 间隙**——插件玻璃完全移除后同样的量级。
  - 插件整体停用（`enabled: false`）：26 个间隙、最大 43ms。
  - 结论：快速扫描时剩余的掉帧是宿主侧（DSH 自身菜单悬停渲染提交），插件关掉也在；胶囊本身不再冻结，因为它的过渡跑在合成器上，主线程卡住时仍继续滑动。
- **构建**：`node --check lib/client.js` 与 `scripts/selfcheck.mjs` 在 `package.json` / `BUILD = 0.8.103` 下通过；UI-GLASS（双语）与本 DETAIL 同步更新。

## 0.9.0 流式合并：三个全文档扫描节流到约 8 次/秒

性能审计（用户 m05768：「可以看看还有没有性能问题的bug」）——消息流式输出期间，三个模块以 DOM 变动频率做全文档遍历，而历史列表模块早已把同款模式节流到 ~8 次/秒：

- **`createSidebarCapsule` 的 schedule()**（`lib/client.js:5620+`）：流式期间每个动画帧跑一次 `sync()`。每次 sync 都全树扫 `[data-ap-menuhost]`、查会话树和面板列表；指针停在侧栏行上时 `cap.refresh()` 还要做两次 `getBoundingClientRect` 强制布局读（最坏 60 次强制 reflow/秒）。现在套用历史列表同款 120ms 尾随合并（`lastSyncAt` + `setTimeout`，≤8 次/秒）。代价：「菜单在静止指针下打开」的兜底拾取最多晚 120ms——那只是悬停高亮，菜单模块自己的 16ms 扫描和任何指针移动仍会立即摆好胶囊。
- **发送按钮的 MutationObserver**（`lib/client.js:8876+`）：原来是 `new MutationObserver(() => scan())`——每个变动批次（微任务频率，比逐帧还密）都跑一次 `document.querySelector(SEL)` 全树遍历，整个流式期间不停。现在属性记录（`data-sending` 翻转，离散状态变化）仍然立即 `scan()`，发送图标 crossfade 即刻启动；childList 噪声（流式 token、重挂载）合并到 ≤8 次/秒。
- **`createComposerGlassState` 的 schedule()**（`lib/client.js:8924+`）：原来只有 rAF 合并——流式期间 `scan()` 每帧最多 60 次跑 `document.querySelectorAll(CARD)` 加每卡三个 `querySelector`。现在同样 120ms 尾随合并；镜像的 `data-ap-invalid/disabled/listbox/sending` 玻璃旗标可能比宿主状态晚 ≤120ms（纯外观镜像——宿主自己的无效抖动/发送 crossfade 不受影响，crossfade 由发送按钮模块的立即路径驱动）。

有意不改：菜单模块（16ms 合并——菜单挂载时胶囊要快速拾取）；`cap.refresh()` 的早退门槛 `Math.abs(ny - ty) < 0.5` 已经挡掉了大部分布局读。

- **构建**：`node --check lib/client.js` 与 `scripts/selfcheck.mjs` 在 `package.json` / `BUILD = 0.9.0` 下通过。

## 0.9.1 发送中图标二选一：云朵 + 箭头，或 DSH 原生暂停方块（新设置）

用户反馈（m06047 / m06054）：点发送后，按钮图标先变 DSH 的圆角停止方块，然后才变成自定义的云朵 + 箭头。

- **新设置 `sendIcon`**（设置 → 液态玻璃外观，开启 DSH 工作区液态玻璃效果时显示）：云朵 + 箭头（默认）——箭头直接渐变成云朵；圆角矩形（暂停）——保留 DSH 自己的图标（转圈 → 圆角停止方块），不显示云朵。
- **方块为什么会露出来**：`createComposerGlassState` 通过 120ms 尾随合并把发送状态镜像到 `data-ap-sending`，宿主的转圈 / 停止方块可能先被绘制；`animateToSending` 又在动画宿主 svg（scale 1→0.3、rotate 0→90°、opacity 1→0，280ms），方块在云朵淡入时仍然可见；svg 自己的 .22s 透明度过渡也从方块开始淡出。
- **修复（云朵模式）**：目标在 `button.JZLxKW_primary` 内的变动（svg 被换、`data-sending` 翻转）现在在 MutationObserver 里同步 `scan()`，赶在绘制之前设好旗标；`[data-ap-sending="true"] > svg` 去掉过渡（`opacity:0; transition:none`），宿主图标不再露出；云朵（`::after`）仍用 .22s 淡入，发送结束后箭头按基础过渡淡回。`animateToSending` 不再跑 anime 时间线，只清理残留的内联 svg 样式（完成时的绿色光晕不变）。
- **圆角矩形模式**：`html[data-ap-sendicon="square"]` 覆盖 `> svg{opacity:1}` 与 `::after{opacity:0}`，并关闭自定义的发送光效（按钮 `animation:none`、`::before{opacity:0;animation:none}`），只保留 DSH 原生图标；完成光晕不变。
- **构建**：`node --check lib/client.js` 与 `scripts/selfcheck.mjs` 在 `package.json` / `BUILD = 0.9.1` 下通过。

## 0.9.3 菜单高亮：跨菜单只有一颗胶囊滑过去；停在分隔线上会淡出

用户反馈（m09863 / m09877）：菜单胶囊在菜单之间切换时没有在同一个区域里流畅，能看到一点残影——让检查是不是看错了。

- **跨菜单的残影**：进入另一层菜单（例如「移动到工作区」→ 它的子菜单）时，旧胶囊用 140ms 淡出、新胶囊同时淡入——两个条目同时亮着；新条目的胶囊也是在原地淡入，而不是滑过去。`createMenuCapsules` 现在交给 `document.body` 上的一个固定副本（`.ap-menuGlider`，`position:fixed`，`z-index:2147483000`）：先以 `transition:none` 停在旧胶囊的矩形上，一次 reflow 提交后，再用和单菜单内相同的 220ms `cubic-bezier(.4,.5,.2,.9)` 把 `translate` / 宽度滑到新条目的矩形。旧胶囊立即隐藏（`fade(true)`）；落地时（250ms 定时器）接收方 zone 的 `appearAt()` 在精确矩形上以 `opacity:1` 接管，不再淡入。同一次移动的 pointerover + pointermove 也不会再把刚启动的滑行取消。
- **分隔线上的残留高亮**：0.8.72 的规则在指针停在菜单内但不在条目上（分隔线 / padding）时，一直把胶囊亮在上一项。现在加了 220ms 停留计时器，到时淡出（快穿或短暂停留仍保留跨分隔线滑行）；指针落回条目时清除计时器，离开菜单仍立即淡出。
- **实测**（本地 DSH Web 56037，真实指针事件操作会话右键菜单，每 10ms 采样）：主菜单 → 子菜单（移动到工作区 → 微信）：约 250ms 内 26 个 glider 样本，`translate` 从 (16,261) 到 (158,295)，全程 0 个样本出现两颗普通胶囊同时亮；反向滑回同样成立；指针在分隔线停 220ms → 100ms 时透明度 1、500ms 时 0；滑行中按 Escape → 剩余 `.ap-menuGlider` 为 0、胶囊全部移除。
- **构建**：`node --check lib/client.js` 与 `scripts/selfcheck.mjs` 在 `package.json` / `BUILD = 0.9.3` 下通过。

## 0.9.7–0.9.8 流式跟尾 / 回开头重构：DSH 拥有滚动，插件只叠视觉缓冲

用户要求（m12854）：删掉旧实现，重新设计，不干扰 DSH 默认；需要替换 DSH 默认功能的地方设计好不冲突；平滑输出的最后一行位置和 DSH 默认保持一致。设计文档 [STREAM-ENGINE-DESIGN.md](STREAM-ENGINE-DESIGN.md)，测试报告 [TEST-REPORT-0.9.8.md](TEST-REPORT-0.9.8.md)。

- **删除**：旧 `createSmoother`（实例 `scrollTop` 拦截 + 底部 padding + 每帧追 floor）和整条会话恢复链（`rememberLeaving` / `armRestore` / `restoreStep` 等，selfcheck 的 `deadSymbols` 防止复活）。新 `createStreamEngine`（:3943）+ `createController`（:4494）。
- **平滑跟尾**（pin + smooth）：DSH 原生 `scrollTop` 跟尾不变；插件给 `[data-chat-flow]` 叠 WAAPI `translateY` 指数衰减缓冲（`smoothMs` 40–600ms，默认 180），`[data-chat-running]` 等量反向以保持状态条静止；缓冲上限 `maxLag` = min(28px, clientHeight×4%, 末行到状态条空隙×0.7)，最后一行始终在状态条 / 输入框上方。不写 `scrollTop`、不改 padding、不改任何布局。
- **让位**：wheel/touch/keydown（非 `isTrusted` 忽略）→ 600ms quiet + detach；聊天区 pointerdown → 800ms；宽度变化（侧栏开合）→ 600ms + 立刻清 transform；`data-input-fold` 或非空 `data-chat-motion` → 立刻清；`data-conversation-session` 切换 → 1200ms 静默。
- **结束回开头**（pin）：`quinticEase(t) = 6t⁵ - 15t⁴ + 10t³`，时长 `clamp(260, 560, 240 + dist×0.08)` ms，目标 `pinTargetFor`（答案开头 / 本轮问题）；失败回合落到自然底部；落点后 `STREAM_PIN_GUARD_MS = 650` 的向下反弹守卫。
- **0.9.8 修复**：running 时 DSH 在 flow 上带 `data-chat-motion="reveal"`（不是 UI 折叠），旧 `isFoldMotionActive` 只看属性存在与否，把每个流式回合都误判为折叠运动，导致视觉缓冲从不启动（真实采样 `fty = 0`）。现在只有非空的 `data-chat-motion`（collapse/reveal）才当折叠运动。
- **验证**：`scripts/selfcheck.mjs` 48 项通过（静态 38 + 行为 10）；0.9.8 真实短答流式 `tyNZ=176 / 2303`、`maxTy=28px`；流式中「收起侧边栏」后 80/80 帧 `ty=0` 且 `top==max`；429 失败回合停在自然底部（`top=max=14013`）；0.9.7 真实长答结束 `top=194`，答案行距顶 8px。

## 0.9.9 结构行插入不再叠缓冲（修复「先有过渡动画、随后又从下到上滑一次」）

用户反馈（m13699）：发问题后问题行出现有过渡动画是正常的，但模型的分析/过程行出现在下方时画面第二次从下到上滑动、抖动；原生 DSH 在此处只做一次自然的跳变。

- **根因**：`createStreamEngine` 把结构插入（流式里新出现的 `[data-chat-flow-kind]` 行、`[data-chat-running]` 运行状态条）触发的 DSH 原生 `scrollTop` 跳变也当正文增量做了 `translateY` 视觉缓冲，原生跳完之后插件又叠一段约 270ms 的滑行。真实采样（51066）：runningEl 后方 scroll +45 时 transform 28；context/user 后 +41 时 8；assistant-step 后 +41 时 8——三次都是结构插入。
- **修复**：`createStreamEngine` 新增 `STREAM_STRUCT_QUIET_MS = 280`、`isStructuralNode()`、`structuralUntil` 与该 scroller 自己的 `MutationObserver`（`attach` 时 observe、`detach` 时 disconnect）。观测到结构节点插入/移除后 280ms 内 `followEligible()` 返回 false，不产生新缓冲；窗口之后的正文增量照常缓冲。不动 `onTurnEnd` 的 `quinticEase` 回开头、qianwen、侧边栏/折叠让位、失败落底逻辑。
- **验证**：`scripts/selfcheck.mjs` 全部通过（新增行为测试 2b：结构插入后 transform 为 0，窗口后正文增量仍 >0.5，写入数不变）；真实流式（极光 400 字）1108 帧，结构 scroll（909/1703/4051ms）transform 全为 0，正文增长 scroll（4357ms 起）transform 8px，`maxTrans=8`，无反向 scroll。详见 [TEST-REPORT-0.9.9.md](TEST-REPORT-0.9.9.md)。


## 0.9.10 结构行插入改为短暂 boost 缓冲（不再生硬跳变）

用户反馈（m14036）：0.9.9 之后不再二次滑行，但分析/过程行出现在下方时问题行直接闪到上方，过于生硬；希望像原生 DSH 一样有过渡，并给新出现的行留出空间。

- **根因**：0.9.9 的 `STREAM_STRUCT_QUIET_MS = 280` 静默窗让 `followEligible()` 在结构插入期间返回 false，DSH 原生的 `scrollTop` 跳变（+45 / +41 / +84 px）完全没有被缓冲。
- **修复**：去掉静默窗，新增 `STREAM_STRUCT_BOOST_MS = 320` 与 `structuralBoostUntil`；`[data-chat-flow-kind]` / `[data-chat-running]` 增删后开 320ms boost 窗。`structuralCap() = Math.min(360, Math.round(bound.clientHeight * 0.5))`；窗内 `maxLag()` 返回 `Math.max(baseCap, structuralCap())`；`consume()` 在窗内允许 delta 上限 `Math.max(clientHeight * 0.35, structuralCap())`，窗外仍为 `clientHeight * 0.35`。依旧不写 `scrollTop`、不加 padding、不改布局、不装 trap。
- **验证**：selfcheck 全部通过（新增行为测试：结构插入跳变被 boost 上限平滑吸收；衰减后正文增量仍按普通上限缓冲；大幅结构跳变落在 boost 上限内；窗口外大跳变交还原生）。51066 真实流式 554 帧：+45 → ty 45、+41 → ty 41、+84 → ty 84、正文 +25 → ty 8、回合结束 ty=0，无插件 scrollTop 写入。见 [TEST-REPORT-0.9.10.md](TEST-REPORT-0.9.10.md)。

## 0.9.11 键盘选择时弹窗玻璃胶囊跟随（`/`、`@`、加号按钮）

用户反馈（m14496）：加号按钮与输入框输入 `@` / `/` 弹出的列表里，上下方向键切换条目时液态玻璃胶囊不跟随，看不出当前选中的是哪一项；DSH 默认支持键盘选择，插件只是要把高亮底色换成玻璃胶囊。

- **修复**（`createMenuCapsules`）：每个菜单 zone 增加局部 `MutationObserver`（subtree attributes：`aria-selected` / `aria-current` / `data-active` / `aria-activedescendant` / `class`）→ `schedule()`；`zoneObservers` 在 `drop()` 与 `dispose()` 中断开。新增 `markedItem(z)`：优先取 id 等于菜单 `aria-activedescendant` 的条目，其次 `aria-selected="true"` / `aria-current="true"`，最后类名含 `optionActive` / `_active`。`scan()` 比较 `markedItem(z)` 与 `z.marked`，变化时取消 glider、清 gap 计时器、把该 zone 设为 active（上一 zone 胶囊淡出）并调用 `z.cap.moveTo(marked)`；指针路径继续更新 `z.marked`。
- **验证**（页面 65516）：`/` 列表 ArrowDown ×5 使条目 0→5，胶囊 translate 30→64→98→132→199→233，矩形与激活条目一致；ArrowUp 回到 4（199）。`@` 列表 ArrowDown 0→1→2（30→64→98）；鼠标移入 index 4 时激活项与胶囊一起到 166。Escape 后 listbox 与胶囊数量均为 0。selfcheck 全过。见 [TEST-REPORT-0.9.11.md](TEST-REPORT-0.9.11.md)。

## 0.9.12 弹窗玻璃胶囊默认隐藏，指针或键盘交互后才显示

用户反馈（m14682）：加号按钮、`@`、`/` 弹窗出现时，会看到一个玻璃胶囊从下往上滑到第一条；弹窗刚出现时不应该显示胶囊，应该在鼠标开始选择或按键盘之后才出现。0.9.11 在 listbox 打开的瞬间就按 DSH 的 `aria-activedescendant` 显示胶囊，而 DSH 弹窗自身有约 240ms 的入场滑动（listbox 的 y 从 457 一点点到 118），胶囊绝对定位在菜单内部被一起带上去，看起来就像胶囊自己从下往上滑。

- **修复**（`createMenuCapsules`）：每个菜单 zone 增加 `armed: false` 状态。`scan()` 创建分支不再通过 `pointerItem(z)` 自动显示（该辅助函数删除）；键盘跟随循环先判断 `if (!z.armed) continue;`，并允许 `marked === z.marked` 但 `z.cap.shown()` 为 false 时重新显示。`point()` 只在指针真正落到菜单条目上时设 `z.armed = true`；document 捕获阶段新增 `keydown` 监听（`onKeyDown`），在 enabled 且存在菜单 zone 时把已连接菜单的 zone 置为 armed 并 `schedule(0)`，`dispose()` 中移除。
- **验证**（页面 65516）：点加号打开 `/` 列表后 `aria-activedescendant=...-command-0` 但胶囊 `opacity: 0`；ArrowDown 后在条目 1 显示（`translate 0px 64px`，矩形与条目一致），再按 ArrowDown 到条目 2（`0px 98px`）。重开菜单：真实指针移到 index 3 时胶囊显示（`0px 132px`），指针移出后隐藏（`opacity: 0`），随后 ArrowDown 在 index 4 重新显示（`0px 199px`）。`@` 菜单打开 `opacity: 0`，ArrowDown 后在条目 1 显示（`0px 64px`）；输入 `/` 菜单打开同样 `opacity: 0`；Escape 后 listbox 与胶囊均为 0。selfcheck 新增 0.9.12 断言，全部通过。见 [TEST-REPORT-0.9.12.md](TEST-REPORT-0.9.12.md)。

## 0.9.13 只有列表导航键才会激活弹窗胶囊

0.9.12 之后用户反馈：发送输入对话 / 继续输入过滤文字时胶囊还是会弹。0.9.12 是任意 keydown 都把菜单置为 armed，所以 `@` 后打过滤字母（`@a`、`/c`）就会把胶囊显示出来。

- **修复**（`createMenuCapsules` 的 `onKeyDown`）：只有真正导航列表的按键才 arm 打开的 zone —— `NAV_KEYS = { ArrowDown, ArrowUp, Home, End, PageUp, PageDown }`。字母等文字输入、Enter、Escape、Tab 都不显示胶囊；鼠标悬停仍由 `point()` 置 armed。
- **验证**（页面 65516）：输入 `@` 打开列表时 `opacity: 0`；接着按 `a` 过滤（选中项变为 `...-reference-0`）胶囊仍 `opacity: 0`；再按 ArrowDown 后胶囊出现（`opacity: 1`、`translate 0px 203px`，矩形与激活条目一致 [425,291,698,34]）。鼠标悬停到其它条目仍正常显示并跟随；Escape 后 listbox 与胶囊为 0。输入 `/` 打开列表 `opacity: 0`，按 `c` 过滤后仍 `opacity: 0`。selfcheck 新增 0.9.13 的 NAV_KEYS 断言，全部通过。见 [TEST-REPORT-0.9.13.md](TEST-REPORT-0.9.13.md)。

## 0.9.14 弹窗打开时从第一帧起隐藏原生高亮

用户反馈 0.9.13 之后「弹窗打开出现了闪烁」。逐帧采样：弹窗第一帧 DSH 会给选中项画自己的高亮（`background-color: rgba(255,255,255,0.08)`），此时 `createMenuCapsules` 尚未扫描到菜单、条目还没有 `data-ap-menuitem`、胶囊也不存在；下一帧 zone 建好把原生背景设为透明，而胶囊默认 `opacity: 0` —— 于是首项「白一下」再变暗 = 闪烁。

- **修复**：在 `html[data-ap-uiskin]` 作用域加 CSS 规则，对 `[role="listbox"]` / `[role="menu"]` 里的 option / menuitem(radio/checkbox) / button / a[href] 的 `:hover`、`:focus-visible`、`[aria-selected="true"]`、`[aria-current="true"]`、`*_active`、`optionActive` 背景从第一帧起就 `background-color: transparent !important`。胶囊本身的显示逻辑（0.9.12/0.9.13 的 armed 门控）不变。
- **验证**（页面 54049，0.9.14 重载后）：在输入框输入 `/` 打开列表，首个采样帧条目背景已是 `rgba(0, 0, 0, 0)`（修复前 0.9.13 为 `rgba(255,255,255,0.08)` 一帧）；点加号打开列表同样无高亮闪帧（`nomenu -> rgba(0, 0, 0, 0)|nocap -> rgba(0, 0, 0, 0)|cap`）；ArrowDown 后胶囊仍正常显示（`opacity: 1`、`translate 0px 64px`）。selfcheck 全部通过（新增 0.9.14 断言）。见 [TEST-REPORT-0.9.14.md](TEST-REPORT-0.9.14.md)。
## 0.9.15 默认就显示在宿主选中的第一个条目（与 DSH 默认一致）

用户（m15052）：DSH 默认就是选中第一个条目，如果是的话也给改成和默认一样——默认胶囊出现在第一个位置。

- **修复**（`createMenuCapsules`）：去掉 0.9.12 的 armed 门控（`armed: false` → `reshow: false`，删除 `if (!z.armed) continue;`，`point()` 不再置 armed）。zone 创建后的同一轮扫描按宿主 `aria-activedescendant` / `aria-selected` 找到当前选中项（打开时即第一条）并让胶囊落在那里；首次落位改走 `appearAt`，且 `appearAt` 改为在 `transition: none` 时就把 `opacity` 设为 1 再 flush，取消 ~150ms 淡入，弹窗打开那一帧胶囊即完整显示。指针移出淡出后，仅列表导航键（`NAV_KEYS`，`onKeyDown` 置 `z.reshow = true`）能让胶囊重新出现，无关 DOM 变更触发的 scan 不会。保留 0.9.14 的 CSS（第一帧起隐藏原生条目高亮）。
- **验证**（页面 54049，0.9.15 重载后逐帧采样）：输入 `/`：t=221 listbox 出现（首项背景透明、ad=command-0），t=241 胶囊 `opacity: 1`、`translate 0px 30px`；ArrowDown → `0px 64px`；悬停第 3 项 → `0px 98px`；指针移出后 `opacity: 0`，强制 body DOM 变更后仍 `opacity: 0`，再按 ArrowDown → `opacity: 1`、`0px 132px`；`@` 在宿主给出 ad 后胶囊出现在 `0px 30px`；加号弹窗 t=185 胶囊 `opacity: 1`、`0px 30px`；Escape 后 listbox 与胶囊均为 0。selfcheck 全部通过（新增 0.9.15 断言）。见 [TEST-REPORT-0.9.15.md](TEST-REPORT-0.9.15.md)。

## 0.9.16 减少 body 变更时的全文档扫描（性能）

用户反馈 DSH 越用越卡：切换会话要等、鼠标滚动也感觉卡。上一轮 A/B 实测（插件开/关）：切换会话 129–179ms vs 126–174ms、滚轮帧均 9.0 vs 8.4ms、空闲 rAF 0 次；主要开销是重会话（约 7500 元素）的整页重建与「加载更早」。静态审查发现 body 每个 childList 批次上仍有两次多余扫描：

- **修复**：大纲的 `railMaskObserver` 不再直接以 `markRailNavs` 作回调——新增 `scheduleMarkRailNavs()`（80ms `setTimeout` 合并）、`cancelMarkRailNavs()`（关闭大纲时清 timer）；`createMenuCapsules` 的 observer 只在菜单开着（`zones.size > 0`）或该批次确实新增了菜单/listbox 子树（`hasMenuAdditions(records)` 检查 addedNodes 的 `matches(MENUS)` / `querySelector(MENUS)`）时才 `schedule()`；没有 DOM 插入的隐藏菜单仍由 `point()`（pointerover/move）或后续扫描发现。
- **验证**（页面 65394，0.9.16 重载后）：加号弹窗 listbox 于 t=53ms 出现（选中 `...-command-0`），胶囊 t=97ms 出现（`opacity: 1`、`translate: 0px 30px`），ArrowDown 后 `0px 64px`；Escape 后 listbox 与胶囊均为 0。切换会话渲染 29 / 238 个 flow 行，约 704ms / 800ms（含数据加载）。selfcheck 全过。见 [TEST-REPORT-0.9.16.md](TEST-REPORT-0.9.16.md)。
