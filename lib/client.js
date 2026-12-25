// dsh-scroll-response — browser client half.
//
// Two behaviours, both gated by one switch in Settings → General:
//   1. PIN: when a running turn finishes, the transcript scrolls so the start of
//      that turn's answer sits at the top of the viewport — you read from the
//      beginning instead of being parked at the end of a long answer. Only fires
//      when the reader was at the tail at that moment (a reader who scrolled up
//      to read history is left alone).
//   2. GLASS: the shipped jump-to-bottom arrow is restyled as liquid glass, with
//      a plain look as the fallback. Switching the feature off restores stock.
//
// Everything is done from the outside: the shipped chat view owns the scroll
// container (`[data-conversation-scroll]`), the running marker
// (`[data-chat-running]`) and the arrow, so this plugin only observes and nudges
// them — it never replaces them and never renders a second chat surface.

window.__ModuleLoader__.load({
	id: "dsh-scroll-response",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

		let react = require("react");

		// ═══════════════════════ DIAGNOSTIC LOG (opt-in) ════════════════════════
		// 全流程诊断日志：只观测，绝不改变任何行为。所有 sink 包在 try/catch 里。
		// 默认关闭。在插件设置页最下方的「诊断日志」开关打开后开始记录，
		// 左下角出现「导出诊断日志」按钮；导出后记录清空并重新开始记录。
		// Mirrored from package.json by scripts/sync-version.mjs; shown in
		// Settings so "did the new build load?" is never a guess.
		const BUILD = "0.9.16";
		// One source of truth (0.8.54): the diagnostics export used to carry a
		// hard-coded 0.7.7 build tag, which made every exported log look stale.
		const DIAG_TAG = BUILD;
		const DIAG_KEY = "__DSH_SCROLL_DIAG__";
		const DIAG_MAX = 4000;
		const DIAG_STORAGE = "dsh-scroll-response.diag";
		/* 0.8.96: Apple HIG-inspired spring (ζ ≈ 0.92, <1% overshoot).
		   Higher stiffness + heavier damping → faster settle, no visible bounce.
		   Feels like iOS system animations: responsive yet organic. */
		const SPRING_K = 680;   // stiffness (rad²/s²)
		const SPRING_C = 48;    // damping coefficient (ζ ≈ 0.92)
		const SPRING_SUB = 1 / 240; // substep interval
		let diagOn = false;
		try { diagOn = window.localStorage.getItem(DIAG_STORAGE) === "1"; } catch (_) { diagOn = false; }
		const diagBuf = (window[DIAG_KEY] = window[DIAG_KEY] || []);
		const DIAG_META_KEY = "__DSH_SCROLL_DIAG_META__";
		const nowClock = () => (typeof performance === "object" ? performance.now() : Date.now());
		const diagMeta = (window[DIAG_META_KEY] = window[DIAG_META_KEY] || { seq: 0, t0: nowClock(), activeIid: null });
		const DIAG_IID = Math.random().toString(36).slice(2, 6);
		const diagSubs = new Set();
		let diagBtnEl = null;

		/* 0.8.86: anime.js send button — dynamic loader (UMD, loads once) */
		let _animeLoading = null;
		function loadAnime() {
			if (window.anime) return Promise.resolve(window.anime);
			if (_animeLoading) return _animeLoading;
			_animeLoading = new Promise((resolve) => {
				try {
					const s = document.createElement("script");
					s.src = "https://cdn.jsdelivr.net/npm/animejs@3.2.2/lib/anime.min.js";
					s.async = true;
					s.onload = () => resolve(window.anime || null);
					s.onerror = () => { _animeLoading = null; resolve(null); };
					document.head.appendChild(s);
				} catch (_) { _animeLoading = null; resolve(null); }
			});
			return _animeLoading;
		}
		function diagResetCapture() {
			diagBuf.length = 0;
			diagMeta.seq = 0;
			diagMeta.t0 = nowClock();
			diagLastScrollLog = 0;
			diagLastScrollTop = null;
			diagLastConsumeLog = 0;
			diagLastHoldLog = 0;
		}
		function diagNotify() {
			for (const fn of Array.from(diagSubs)) { try { fn(diagOn); } catch (_) {} }
		}
		function syncDiagButton() {
			try {
				if (typeof document === "undefined" || !document.body) return;
				if (diagBtnEl === null || !diagBtnEl.isConnected) {
					let b = document.getElementById("__diagExportBtn");
					if (b === null) {
						b = document.createElement("button");
						b.id = "__diagExportBtn";
						b.textContent = "导出诊断日志";
						b.style.cssText = "position:fixed;left:8px;bottom:8px;z-index:2147483647;padding:4px 8px;font:11px/1.4 system-ui;color:#fff;background:#0a84ffcc;border:0;border-radius:6px;cursor:pointer;opacity:.8;";
						b.addEventListener("click", (ev) => { ev.stopPropagation(); diagDump(); }, true);
						(document.body || document.documentElement).appendChild(b);
					}
					diagBtnEl = b;
				}
				diagBtnEl.style.display = diagOn ? "" : "none";
			} catch (_) {}
		}
		function setDiagOn(on) {
			const next = !!on;
			if (diagOn === next) { syncDiagButton(); return diagOn; }
			diagOn = next;
			try {
				if (diagOn) window.localStorage.setItem(DIAG_STORAGE, "1");
				else window.localStorage.removeItem(DIAG_STORAGE);
			} catch (_) {}
			diagResetCapture();
			syncDiagButton();
			diagNotify();
			return diagOn;
		}
		function subscribeDiag(fn) { diagSubs.add(fn); return () => { diagSubs.delete(fn); }; }
		function diag(tag, data) {
			if (!diagOn) return;
			try {
				if (diagMeta.activeIid !== null && diagMeta.activeIid !== DIAG_IID) return;
				const rec = { n: ++diagMeta.seq, ms: Math.round(nowClock() - diagMeta.t0), iid: DIAG_IID, tag };
				if (data) for (const k in data) rec[k] = data[k];
				diagBuf.push(rec);
				if (diagBuf.length > DIAG_MAX) diagBuf.shift();
				if (typeof console !== "undefined" && typeof console.log === "function") {
					console.log("%c[scroll " + rec.ms + "ms] " + tag, "color:#0a84ff;font-weight:bold", data || "");
				}
			} catch (_) { /* 诊断绝不能弄坏插件 */ }
		}
		function diagDump() {
			let text;
			try { text = JSON.stringify({ build: DIAG_TAG, cfg: (typeof store === "function" ? store().get() : null), events: diagBuf }, null, 2); }
			catch (_) { text = String(diagBuf); }
			try { if (navigator && navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text); } catch (_) {}
			try {
				const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
				const url = URL.createObjectURL(blob);
				const a = document.createElement("a");
				a.href = url;
				a.download = "dsh-scroll-diag.txt";
				document.body.appendChild(a);
				a.click();
				a.remove();
				setTimeout(() => URL.revokeObjectURL(url), 1000);
			} catch (_) {}
			// 导出后清空记录，下次导出只含导出之后新产生的事件。
			if (diagOn) diagResetCapture();
			return text;
		}
		// 0.8.54: expose the diagnostic handles through helpers so dispose() can
		// remove them (they used to linger for the lifetime of the page) and a
		// re-apply can put them back without re-evaluating the module.
		function installDiagGlobals() {
			try { window.__dumpScrollDiag = diagDump; } catch (_) {}
			try {
				window.__dshScrollDiag = {
					on() { return setDiagOn(true); },
					off() { return setDiagOn(false); },
					dump: diagDump
				};
			} catch (_) {}
		}
		function clearDiagGlobals() {
			try { if (window.__dumpScrollDiag === diagDump) delete window.__dumpScrollDiag; } catch (_) {}
			try { delete window.__dshScrollDiag; } catch (_) {}
		}
		installDiagGlobals();
		let diagLastScrollLog = 0;      // scroll 事件节流
		let diagLastScrollTop = null;   // 上一次 scroll 的 top
		let diagLastConsumeLog = 0;     // smoother.consume 节流
		let diagLastHoldLog = 0;        // holdStep 节流
		// ═══════════════ END TEMPORARY DIAGNOSTIC ═════════════════════════════

		// ── config ───────────────────────────────────────────────────────────
		const STORAGE_KEY = "dsh-scroll-response.config";
		// mode:   "pin"     — stream follows the tail, then glide back when done
		//         "qianwen" — keep the answer start pinned while streaming; show the arrow;
		//                     a click glides to the tail and hands the stream back to DSH.
		// style:  "glass"   — liquid glass: strong blur + saturation + lens-edge rim light
		//         "frost"   — frosted glass: even blur, low saturation, soft, no highlight
		//         "plain"   — stock-like flat pill
		// target: "answer"  — land on this turn's answer start
		//         "question" — land on this turn's own question (with a smart offset for long ones)
		// anim:   "move"    — entrance/exit also translate + scale (rise from below)
		//         "fade"    — pure opacity: the icon fades in/out in place, no movement
		// moveMs: duration of the rise & fade (move) entrance/exit, in milliseconds.
		// fadeMs: duration of the fade-in-place entrance/exit, in milliseconds.
		// returnMs: duration of the arrow-click glide (0 = jump instantly, larger = slower).
		// outline:        replace the DSH turn-rail tooltip with our own glass card.
		//                 Its top row is the turn's question; below it are the answer's
		//                 section headings (or paragraph openings). Both are clickable.
		// outlineStyle:   "glass" (default) — liquid lens + opacity; "frost" — even frosted glass.
		// outlineAlpha:   liquid-glass card background opacity, in percent (5..80).
		// outlineScrollMs: duration of the glide when clicking a question/heading.
		// outlineHoverDelay: first hover on the turn rail waits this long (ms) before
		//                    the card opens. Once it has opened, moving to another
		//                    mark is instant; leaving the rail resets the gate.
		//                    0 keeps DSH's stock instant behaviour.
		// outlineTextColor:"auto" — follow theme; "light"/"dark" — force, with a shadow
		//                  so text stays readable over the lens at any opacity.
		// pillReveal:     "hover" — the arrow capsule expands while hovered (default);
		//                 "auto"  — it expands by itself once the outline is loaded.
		// pillLeaveMs:    hover mode only — how long the capsule lingers after the
		//                 pointer leaves before collapsing back into the round arrow.
		// outlineClose:   "stay"  — the outline card stays until Esc / outside click
		//                 "leave" — it auto-closes once the pointer has left it for
		//                 outlineLeaveMs milliseconds.
		// outlineLeaveMs: delay before the auto-close (only for the pill card).
		// smooth:  false — stock DSH tail-follow (each flush jumps).
		//          true  — visually smooth the tail jumps with a compositor-driven
		//                  transform animation.
		//                  scrollTop is still written by DSH exactly as before, so its
		//                  follow intent, anchoring and history paging are untouched.
		// smoothMs: smoothing dial (40..600ms) of a two-stage cascaded EMA filter
		// on native scrollTop (stage-1 ref `refPos`, stage-2 `pos`), purely convex
		// per frame so `pos` never overshoots bottom and never needs a hard clamp.
		// GitHub repo shown by the settings-page Star button.
		const STAR_REPO = "https://github.com/yeziwen1017/dsh-scroll-response";
		const STAR_API = "https://api.github.com/repos/yeziwen1017/dsh-scroll-response";
		const STAR_CACHE_KEY = "dsh-scroll-response.star";
		const STAR_TTL_MS = 5 * 60 * 1000;
		// Refresh points after a Star click: the user comes back from GitHub and
		// the count catches up within seconds; stop as soon as it changes.
		const STAR_RETRY_MS = [2000, 8000, 20000, 45000];
		const RETURN_MIN_MS = 0;
		const RETURN_MAX_MS = 1200;
		const ANIM_MIN_MS = 60;
		const ANIM_MAX_MS = 1200;
		// Both glass dials now share 0..100 so the arrow and the card read the
		// same at the same slider position. 0 = fully clear, 100 = opaque.
		const ALPHA_MIN = 0;
		const ALPHA_MAX = 100;
		// The arrow's own fill runs 0..100: it is a single 38px disc, so a fully
		// transparent top end is still legible via the rim light and shadow.
		const ARROW_ALPHA_MIN = 0;
		const ARROW_ALPHA_MAX = 100;
		const OUTLINE_SCROLL_MIN_MS = 0;
		const OUTLINE_SCROLL_MAX_MS = 1200;
		const OUTLINE_HOVER_MIN_MS = 0;
		const OUTLINE_HOVER_MAX_MS = 1500;
		const PILL_LEAVE_MIN_MS = 0;
		const PILL_LEAVE_MAX_MS = 1500;
		const OUTLINE_LEAVE_MIN_MS = 200;
		const OUTLINE_LEAVE_MAX_MS = 3000;
		// How long the pointer must be off every rail mark and the card before the
		// "first hover" gate is re-armed. Mirrors CLOSE_GRACE_MS's timescale but is
		// deliberately longer: a quick hop between two marks must not reset it.
		const RAIL_LEAVE_MS = 600;
		const SMOOTH_MIN_MS = 40;
		// Two-stage EMA time constants (ms): tau1 = 18.72 + 0.1716*smoothMs,
		// tau2 = 17.28 + 0.1584*smoothMs. Lag on a steady stream is V*(tau1+tau2)
		// (~60px at 600px/s for 180ms dial), far smaller and smoother than a hard
		// maxLag lock which re-exposed raw chunk steps whenever lag saturated.
		const SMOOTH_MAX_MS = 600;
		// Steady-state lag soft cap: how far behind the bottom the content may sit
		// while streaming. Small enough that the last line stays readable above the
		// composer; big enough to absorb normal chunk sizes smoothly.
		// Smoother: chase DSH's tail with native scrollTop writes, never transforms.
		const DEFAULTS = { enabled: true, style: "glass", arrowAlpha: 30, mode: "pin", target: "answer", anim: "move", moveMs: 220, fadeMs: 180, returnMs: 360, outline: true, outlineStyle: "glass", outlineAlpha: 30, outlineScrollMs: 360, outlineHoverDelay: 400, outlineTextColor: "auto", pillReveal: "hover", pillLeaveMs: 0, outlineClose: "stay", outlineLeaveMs: 800, smooth: true, smoothMs: 180, uiCapsule: true, capsuleAlpha: 55, questionAlpha: 40, focusRing: true, focusRainbow: true, sendIcon: "cloud", bgDark: "", bgLight: "" };
		// Canvas tone (0.8.43): the DEFAULT background follows DSH's own native tone
		// exactly — dark = --dsw-static-neutral-bluish-950, light = bluish-00 — by
		// passing those variables straight through, so it is identical to DSH in both
		// the web GUI and the desktop app and tracks any future palette change. An
		// empty string means "follow DSH"; a hex value is a user override. setBgTone()
		// writes a dynamic stylesheet so an override applies live without a reload.
		const BG_DARK_DEFAULT = "";
		const BG_LIGHT_DEFAULT = "";
		const NATIVE_BG_DARK = "var(--dsw-static-neutral-bluish-950)";
		const NATIVE_BG_LIGHT = "var(--dsw-static-neutral-bluish-00)";
		const BG_TONE_STYLE_ID = "ap-bg-tone";
		function isHex6(v) { return typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v); }
		function normHex(v, fallback) { return isHex6(v) ? v.toLowerCase() : fallback; }
		// Resolve DSH's native canvas tone to a concrete hex for the settings swatch /
		// hex box (the stored value stays "" so the background keeps following DSH).
		function nativeBgHex(dark) {
			const fallback = dark ? "#151517" : "#ffffff";
			try {
				const probe = document.createElement("div");
				probe.style.cssText = "position:fixed;left:-9999px;top:0;width:1px;height:1px;pointer-events:none;";
				probe.style.backgroundColor = dark ? NATIVE_BG_DARK : NATIVE_BG_LIGHT;
				document.body.appendChild(probe);
				const rgb = getComputedStyle(probe).backgroundColor;
				probe.remove();
				const m = rgb.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/);
				if (!m) return fallback;
				const to2 = (n) => Math.max(0, Math.min(255, Math.round(parseFloat(n)))).toString(16).padStart(2, "0");
				return "#" + to2(m[1]) + to2(m[2]) + to2(m[3]);
			} catch (_) { return fallback; }
		}

		// Mirror of the two animation durations for the exit ghost's cleanup timer.
		// Kept in sync with the config by setAnimVars(); CSS reads the same values
		// through --ap-move-ms / --ap-fade-ms so changes take effect immediately.
		let animDurations = { move: 220, fade: 180 };
		function clampAnim(ms, fallback) {
			return typeof ms === "number" && Number.isFinite(ms)
				? Math.max(ANIM_MIN_MS, Math.min(ANIM_MAX_MS, Math.round(ms)))
				: fallback;
		}
		function setAnimVars(cfg) {
			animDurations = { move: cfg.moveMs, fade: cfg.fadeMs };
			try {
				const root = document.documentElement;
				root.style.setProperty("--ap-move-ms", cfg.moveMs + "ms");
				root.style.setProperty("--ap-fade-ms", cfg.fadeMs + "ms");
			} catch (_) { /* no document during early init */ }
		}

		// User-adjustable canvas tone (0.8.41). The static rules near the glass skin
		// set --dsw-alias-bg-base to a fixed dark/light tone; this writes a dedicated
		// stylesheet AFTER the main one so the same-specificity rules win by source
		// order, letting the settings page recolour the base background per theme.
		// Theme switching stays automatic (the :not([data-ds-dark-theme]) rule), so we
		// only rewrite the sheet when the config changes — the effect is immediate.
		function setBgTone(cfg) {
			try {
				let el = document.getElementById(BG_TONE_STYLE_ID);
				// Background colour is independent of uiCapsule — always apply when set.
				if (!el) {
					el = document.createElement("style");
					el.id = BG_TONE_STYLE_ID;
					document.head.appendChild(el);
				}
				const dark = normHex(cfg.bgDark, "") || NATIVE_BG_DARK;
				const light = normHex(cfg.bgLight, "") || NATIVE_BG_LIGHT;
				// 0.8.77: also set --dsw-alias-bg-layer-1/2 and target common DSH
				// containers (settings page, sidebar, main area) so the background
				// change syncs across the entire UI, not just the chat canvas.
				el.textContent =
					"html[data-ap-uiskin] body{" +
						"--dsw-alias-bg-base:" + dark + ";" +
						"--dsw-alias-bg-layer-1:" + dark + ";" +
						"--dsw-alias-bg-layer-2:" + dark +
					"}" +
					"html[data-ap-uiskin] body:not([data-ds-dark-theme]){" +
						"--dsw-alias-bg-base:" + light + ";" +
						"--dsw-alias-bg-layer-1:" + light + ";" +
						"--dsw-alias-bg-layer-2:" + light +
					"}";
			} catch (_) { /* no document during early init */ }
		}

		function loadConfig() {
			try {
				const raw = window.localStorage.getItem(STORAGE_KEY);
				if (!raw) return { ...DEFAULTS };
				const parsed = JSON.parse(raw);
				let returnMs = DEFAULTS.returnMs;
				if (parsed && typeof parsed.returnMs === "number" && Number.isFinite(parsed.returnMs)) {
					returnMs = Math.max(RETURN_MIN_MS, Math.min(RETURN_MAX_MS, Math.round(parsed.returnMs)));
				}
				let outlineAlpha = DEFAULTS.outlineAlpha;
				if (parsed && typeof parsed.outlineAlpha === "number" && Number.isFinite(parsed.outlineAlpha)) {
					outlineAlpha = Math.max(ALPHA_MIN, Math.min(ALPHA_MAX, Math.round(parsed.outlineAlpha)));
				}
				let arrowAlpha = DEFAULTS.arrowAlpha;
				if (parsed && typeof parsed.arrowAlpha === "number" && Number.isFinite(parsed.arrowAlpha)) {
					arrowAlpha = Math.max(ARROW_ALPHA_MIN, Math.min(ARROW_ALPHA_MAX, Math.round(parsed.arrowAlpha)));
				}
				let outlineScrollMs = DEFAULTS.outlineScrollMs;
				if (parsed && typeof parsed.outlineScrollMs === "number" && Number.isFinite(parsed.outlineScrollMs)) {
					outlineScrollMs = Math.max(OUTLINE_SCROLL_MIN_MS, Math.min(OUTLINE_SCROLL_MAX_MS, Math.round(parsed.outlineScrollMs)));
				}
				let outlineHoverDelay = DEFAULTS.outlineHoverDelay;
				if (parsed && typeof parsed.outlineHoverDelay === "number" && Number.isFinite(parsed.outlineHoverDelay)) {
					outlineHoverDelay = Math.max(OUTLINE_HOVER_MIN_MS, Math.min(OUTLINE_HOVER_MAX_MS, Math.round(parsed.outlineHoverDelay)));
				}
				let smoothMs = DEFAULTS.smoothMs;
				if (parsed && typeof parsed.smoothMs === "number" && Number.isFinite(parsed.smoothMs)) {
					smoothMs = Math.max(SMOOTH_MIN_MS, Math.min(SMOOTH_MAX_MS, Math.round(parsed.smoothMs)));
				}
				let pillLeaveMs = DEFAULTS.pillLeaveMs;
				if (parsed && typeof parsed.pillLeaveMs === "number" && Number.isFinite(parsed.pillLeaveMs)) {
					pillLeaveMs = Math.max(PILL_LEAVE_MIN_MS, Math.min(PILL_LEAVE_MAX_MS, Math.round(parsed.pillLeaveMs)));
				}
				let outlineLeaveMs = DEFAULTS.outlineLeaveMs;
				if (parsed && typeof parsed.outlineLeaveMs === "number" && Number.isFinite(parsed.outlineLeaveMs)) {
					outlineLeaveMs = Math.max(OUTLINE_LEAVE_MIN_MS, Math.min(OUTLINE_LEAVE_MAX_MS, Math.round(parsed.outlineLeaveMs)));
				}
				return {
					// 开关统一交给市场/loader：这里恒为 true，避免旧配置里残留的 enabled:false 把插件卡死。
					enabled: true,
					style: parsed && (parsed.style === "plain" || parsed.style === "frost") ? parsed.style : "glass",
					arrowAlpha,
					mode: parsed && (parsed.mode === "qianwen" || parsed.mode === "off") ? parsed.mode : "pin",
					target: parsed && parsed.target === "question" ? "question" : "answer",
					anim: parsed && parsed.anim === "fade" ? "fade" : "move",
					moveMs: clampAnim(parsed && parsed.moveMs, DEFAULTS.moveMs),
					fadeMs: clampAnim(parsed && parsed.fadeMs, DEFAULTS.fadeMs),
					returnMs,
					outline: parsed && typeof parsed.outline === "boolean" ? parsed.outline : DEFAULTS.outline,
					outlineStyle: parsed && (parsed.outlineStyle === "glass" || parsed.outlineStyle === "frost") ? parsed.outlineStyle : DEFAULTS.outlineStyle,
					outlineAlpha,
					outlineScrollMs,
					outlineHoverDelay,
					outlineTextColor: parsed && (parsed.outlineTextColor === "light" || parsed.outlineTextColor === "dark") ? parsed.outlineTextColor : "auto",
					pillReveal: parsed && parsed.pillReveal === "auto" ? "auto" : "hover",
					pillLeaveMs,
					outlineClose: parsed && parsed.outlineClose === "leave" ? "leave" : "stay",
					outlineLeaveMs,
					smooth: parsed && typeof parsed.smooth === "boolean" ? parsed.smooth : DEFAULTS.smooth,
					smoothMs,
					uiCapsule: parsed && typeof parsed.uiCapsule === "boolean" ? parsed.uiCapsule : DEFAULTS.uiCapsule,
					capsuleAlpha: (() => { let v = DEFAULTS.capsuleAlpha; if (parsed && typeof parsed.capsuleAlpha === "number" && Number.isFinite(parsed.capsuleAlpha)) v = Math.max(ALPHA_MIN, Math.min(ALPHA_MAX, Math.round(parsed.capsuleAlpha))); return v; })(),
					sendIcon: parsed && parsed.sendIcon === "square" ? "square" : DEFAULTS.sendIcon,
					focusRing: parsed && typeof parsed.focusRing === "boolean" ? parsed.focusRing : DEFAULTS.focusRing,
					focusRainbow: parsed && typeof parsed.focusRainbow === "boolean" ? parsed.focusRainbow : DEFAULTS.focusRainbow,
					// Migrate the pre-0.8.43 default tones (#26272a / #f5f5f7) to
					// "follow DSH" so existing users pick up the new native-matching
					// default; a deliberately chosen custom colour is preserved.
					bgDark: normHex(parsed && parsed.bgDark, "") === "#26272a" ? "" : normHex(parsed && parsed.bgDark, ""),
					bgLight: normHex(parsed && parsed.bgLight, "") === "#f5f5f7" ? "" : normHex(parsed && parsed.bgLight, "")
				};
			} catch (_) {
				return { ...DEFAULTS };
			}
		}

		function saveConfig(cfg) {
			try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg)); } catch (_) { /* private mode */ }
		}

		function makeStore(initial) {
			let state = initial;
			const subs = new Set();
			const commit = (next) => {
				state = next;
				saveConfig(state);
				for (const fn of [...subs]) { try { fn(); } catch (_) { /* a listener must not break the store */ } }
			};
			return {
				get: () => state,
				set: commit,
				patch: (partial) => commit({ ...state, ...partial }),
				subscribe: (fn) => { subs.add(fn); return () => { subs.delete(fn); }; }
			};
		}

		let _store = null;
		function store() { if (_store === null) _store = makeStore(loadConfig()); return _store; }

		// ── locale ───────────────────────────────────────────────────────────
		// Read from <html lang> instead of the locale service: this row is rendered
		// inside the settings page, and a plain read keeps the component free of any
		// hook the slot owner might not pass.
		function isZh() {
			try {
				const lang = document.documentElement.getAttribute("lang") || "";
				return lang.toLowerCase().startsWith("zh");
			} catch (_) { return true; }
		}

		const TEXT = {
			zh: {
				nav: "滚动响应",
				title: "滚动响应",
				desc: "回答结束后自动把这一轮答案的开头滚到顶部，方便从头读；右侧箭头同时变成液态玻璃效果。关闭后完全恢复 DSH 默认行为。",
				enable: "启用",
				mode: "滚动模式",
				modePin: "回开头",
				modeQianwen: "固定开头",
				modeOff: "DSH默认",
				modeDesc: "回开头：只要你没有主动滚离底部或用大纲跳转打断，回答结束后就平滑回到下方选定的开头。固定开头：回答过程中把你选定的开头钉在顶部，直到你手动跳转离开，切走会话再回来仍然有效。DSH默认：插件完全不接管滚动位置，完全按 DSH 原生跟随处理。",
				target: "停靠位置",
				targetAnswer: "答案开头",
				targetQuestion: "本轮问题",
				targetDesc: "选答案开头就停在回答第一行；选本轮问题就停在你刚发的那句话。「回开头」的结束停靠和「固定开头」的钉住位置都用这项；固定开头遇到长问题时直接把问题开头钉在顶部，回开头遇到长问题会自动留出问题结尾。",
				style: "箭头样式",
				glass: "液态玻璃",
				frost: "毛玻璃",
				plain: "普通",
				styleDesc: "液态玻璃：真实折射的透镜，边缘会把背后的字挤弯，晶莹剔透。毛玻璃：均匀磨砂、柔和低调。普通：接近原生。",
				arrowAlpha: "液态玻璃透明度",
				arrowAlphaDesc: "箭头背景的透明程度；越往右越不透明，越往左越能看见背后的内容。仅在箭头样式选液态玻璃时生效。",
				anim: "出现动画",
				animMove: "位移淡入",
				animFade: "原地渐隐",
				animDesc: "位移淡入：从下方浮起并放大。原地渐隐：图标固定在原位，只做渐隐渐现，不移动。",
				moveSpeed: "位移动画时长",
				moveSpeedDesc: "位移淡入的出现和消失速度；越往右越慢，最左最快。",
				fadeSpeed: "渐隐动画时长",
				fadeSpeedDesc: "原地渐隐的出现和消失速度；越往右越慢，最左最快。",
				speed: "箭头滚动时长",
				speedDesc: "点击箭头滚到底部的动画时长；越往右越慢，最左为瞬间跳转。",
				instant: "瞬间",
				sec: "秒",
				off: "已关闭",
				secScroll: "滚动与定位",
				secScrollDesc: "回答出现时如何滚动、停靠，以及流式输出的跟尾节奏。",
				secGlass: "液态玻璃外观",
				secGlassDesc: "调节箭头、大纲、胶囊和输入框的液态玻璃透明度与光效强度。",
				secArrowAnim: "箭头动画",
				secArrowAnimDesc: "回到底部箭头的出入场动效类型与时长。",
				secBgColor: "背景色",
				secBgColorDesc: "自定义对话主窗口的底色，深色与浅色主题分别调节。",
				secOutline: "时间线大纲",
				secOutlineDesc: "悬停右侧时间线刻度时弹出的玻璃大纲卡片。",
				secDiag: "诊断",
				secDiagDesc: "排查问题时记录滚动 / 切换会话 / 还原位置等事件。",
				capsuleAlpha: "胶囊透明度",
				capsuleAlphaDesc: "液态玻璃胶囊的背景透明程度；越往右越不透明。仅在开启 DSH 工作区液态玻璃效果时生效。",
				questionAlpha: "问题行透明度",
				questionAlphaDesc: "大纲卡片中问题行的液态玻璃背景透明度；越靠右越不透明。",
				uiCapsule: "DSH工作区液态玻璃效果",
				focusRing: "输入框蓝色焦点环",
				focusRingDesc: "开启后，输入框获得焦点时外圈显示蓝色焦点环与柔光；关闭后不显示蓝环（悬停高光、错误红环照常）。可与彩虹光效同时或单独开启。",
				focusRainbow: "输入框彩虹光效",
				focusRainbowDesc: "开启后，输入框获得焦点时边缘出现旋转的 Siri 风格彩虹光环，并向四周散发彩色柔光；关闭后不显示彩虹环与彩色柔光。可与蓝色焦点环同时或单独开启。",
				uiCapsuleDesc: "为 DSH 界面元素添加液态玻璃效果：侧栏会话行滑动胶囊、按钮悬停玻璃 + 按压反馈、弹出菜单玻璃底、侧栏与输入框液态玻璃面。只改外观，不改原有逻辑；关闭后恢复 DSH 默认效果。",
				sendIcon: "发送中的图标",
				sendIconDesc: "点发送后，按钮上的图标直接变成什么。云朵 + 箭头：箭头直接渐变成自定义的云朵 + 箭头；圆角矩形：使用 DSH 原生的圆角方块（传统暂停按钮）。仅在开启 DSH 工作区液态玻璃效果时生效。",
				sendIconCloud: "云朵 + 箭头",
				sendIconSquare: "圆角矩形（暂停）",
				bgDark: "深色主题背景色",
				bgDarkDesc: "调节深色主题下整个文本界面的底色，改动立即生效。默认跟随 DSH 原生配色，点色块选色或输入十六进制色值（如 #151517）即可自定义，「重置」恢复跟随 DSH。",
				bgLight: "浅色主题背景色",
				bgLightDesc: "调节浅色主题下整个文本界面的底色，改动立即生效。默认跟随 DSH 原生配色，点色块选色或输入十六进制色值（如 #ffffff）即可自定义，「重置」恢复跟随 DSH。",
				reset: "重置",
				outline: "时间线标题大纲",
				outlineDesc: "开启后，鼠标悬停在右侧时间线横线上会弹出卡片：顶部是这一轮的问题，下面是答案的分段标题或开头。问题和标题都能点击平滑滚到对应位置，点完卡片不关闭，可继续点。久远未加载的轮次悬停会显示预览、点条目自动加载该页历史。关闭后恢复 DSH 默认时间线。注意：此功能与上方总开关独立。",
				outlineStyle: "卡片样式",
				outlineFrost: "毛玻璃",
				outlineGlass: "液态玻璃",
				outlineStyleDesc: "毛玻璃：均匀磨砂、柔和低调。液态玻璃：真实折射的透镜，边缘会把背后的字挤弯，可通过下方滑块调节透明度。",
				outlineAlpha: "液态玻璃透明度",
				outlineAlphaDesc: "液态玻璃卡片的背景透明程度；越往右越不透明。仅在卡片样式选液态玻璃时生效。",
				outlineScrollSpeed: "大纲滚动时长",
				outlineScrollSpeedDesc: "点击卡片里的问题或标题时，滚动到对应位置的动画时长；越往右越慢，最左为瞬间跳转。独立于上方箭头滚动时长。",
				outlineHoverDelay: "首次悬停等待",
				outlineHoverDelayDesc: "从会话列表滑到时间线时，鼠标停在某个标记上等待多久才弹出大纲；0 为立即弹出，可避免只是滑过时误触。大纲弹出后，在时间线上继续移到其他标记会立即弹出；鼠标离开时间线后再回来，又需等待。",
				pillReveal: "胶囊出现方式",
				pillRevealHover: "悬停展开",
				pillRevealAuto: "自动展开",
				pillRevealDesc: "悬停展开：鼠标移到箭头上，按钮向左展开成胶囊并滑出三横线大纲按钮，移开后恢复成圆形箭头。自动展开：大纲加载好后胶囊自动展开，无需悬停；滚动到底部时先收缩成箭头，再按上面的出现动画消失。",
				pillLeaveMs: "移开后恢复延迟",
				pillLeaveMsDesc: "悬停展开时，鼠标离开胶囊后停留多久才收拢回圆形箭头；最左为立即恢复。",
				outlineClose: "大纲消失方式",
				outlineCloseStay: "默认",
				outlineCloseLeave: "离开后自动消失",
				outlineCloseDesc: "默认：大纲卡片保持打开，直到按 Esc、点击卡片外或点箭头关闭。离开后自动消失：鼠标离开大纲卡片超过设定时间后自动关闭（仅对箭头胶囊打开的大纲生效）。",
				outlineLeaveMs: "离开后消失延迟",
				outlineLeaveMsDesc: "鼠标离开大纲卡片后多久自动关闭；越往右越久。",
				outlineTextColor: "卡片文字颜色",
				outlineTextColorDesc: "液态玻璃背景下文字可能看不清，可强制设为白色或深色，并自动加文字阴影增强对比。自动则跟随主题。",
				outlineTextAuto: "自动",
				outlineTextLight: "白色",
				outlineTextDark: "深色",
				outlineEmpty: "这一轮还没有正文内容",
				turnLabel: "第 {n} 轮",
				smooth: "流式平滑跟尾",
				smoothDesc: "开启后，在底部跟随时把每次刷屏衔接成平滑过渡（「回开头」模式下让跟尾更柔和，「固定开头」下让钉住位置平滑移动）；滑块调节柔和度。侧边栏开合、思考折叠和会话切换始终交给 DSH 原生处理。关闭则由 DSH 直接跟底。",
				smoothSpeed: "跟尾时长",
				smoothOffDesc: "关闭流式平滑：流式期间由 DSH 原生直接跟尾；「固定开头」直接落位到锚点不缓动。「回开头」模式结束后仍会平滑回到选定的开头。",
				smoothSpeedDesc: "数值越小跟尾越紧、越快贴住底部；数值越大越绵柔、拖尾越柔和。",
				smoothPresetSnappy: "轻快",
				smoothPresetBalanced: "均衡",
				smoothPresetSilky: "绵柔"
				,
				diag: "诊断日志",
				diagDesc: "打开后开始记录滚动、切换会话、还原位置等诊断日志，左下角会出现「导出诊断日志」按钮；关闭后不再记录任何日志。导出后会清空当前记录并重新开始记录，方便下一次排查。",
				star: "Star",
				starTitle: "在 GitHub 上给这个插件点 Star"
			},
			en: {
				nav: "Scroll response",
				title: "Scroll response",
				desc: "When a turn finishes, scroll that answer's start to the top so you read from the beginning; the jump-to-bottom arrow is restyled as liquid glass. Turn off to restore stock DSH behaviour.",
				enable: "Enable",
				mode: "Scroll mode",
				modePin: "Back to start",
				modeQianwen: "Fixed at start",
				modeOff: "DSH default",
				modeDesc: "Back to start: if you never scroll away from the tail or jump via the outline, the view glides back to the chosen start when the turn ends. Fixed at start: holds the chosen start at the top during streaming until you deliberately move away, and still applies after switching away and back. DSH default: the plugin never takes over scroll position; DSH handles following natively.",
				target: "Land on",
				targetAnswer: "Answer start",
				targetQuestion: "This question",
				targetDesc: "Answer start stops at the reply's first line; This question stops at the message you just sent. Used both for Back-to-start landing and as the Fixed-at-start anchor. Long questions auto-adjust on Back-to-start; Fixed-at-start pins the question top directly.",
				style: "Arrow style",
				glass: "Liquid glass",
				frost: "Frosted glass",
				plain: "Plain",
				styleDesc: "Liquid glass: a true refractive lens that bends the text behind its rim. Frosted glass: even, soft, understated. Plain: near-stock.",
				arrowAlpha: "Liquid glass opacity",
				arrowAlphaDesc: "Background opacity of the liquid-glass arrow; further right is more opaque, further left shows more of what is behind it. Only applies when the arrow style is liquid glass.",
				anim: "Entrance animation",
				animMove: "Rise & fade",
				animFade: "Fade in place",
				animDesc: "Rise & fade: floats up and scales from below. Fade in place: the icon stays put and only fades in/out, no movement.",
				moveSpeed: "Rise animation duration",
				moveSpeedDesc: "Speed of the rise & fade entrance and exit; further right is slower, far left is fastest.",
				fadeSpeed: "Fade animation duration",
				fadeSpeedDesc: "Speed of the fade-in-place entrance and exit; further right is slower, far left is fastest.",
				speed: "Arrow scroll duration",
				speedDesc: "Animation time when the arrow glides to the bottom; further right is slower, far left jumps instantly.",
				instant: "Instant",
				sec: "s",
				off: "Off",
				secScroll: "Scroll & positioning",
				secScrollDesc: "How the view scrolls and lands when an answer appears, plus the streaming follow pacing.",
				secGlass: "Liquid glass appearance",
				secGlassDesc: "Adjust transparency and light intensity of the arrow, outline, capsules and input focus ring.",
				secArrowAnim: "Arrow animation",
				secArrowAnimDesc: "Entrance and exit motion type and duration for the jump-to-bottom arrow.",
				secBgColor: "Background colours",
				secBgColorDesc: "Customise the conversation pane base colour; dark and light themes are adjusted separately.",
				secOutline: "Timeline outline",
				secOutlineDesc: "The glass outline card that opens when you hover a mark on the right-hand turn rail.",
				secDiag: "Diagnostics",
				secDiagDesc: "Record scroll / session-switch / restore events when investigating a problem.",
				capsuleAlpha: "Capsule opacity",
				capsuleAlphaDesc: "Background opacity of the liquid-glass capsule; further right is more opaque. Only applies when DSH workspace liquid-glass effects are on.",
				questionAlpha: "Question row opacity",
				questionAlphaDesc: "Background opacity of the liquid-glass plate behind the question in the outline card; further right is more opaque.",
				uiCapsule: "DSH workspace liquid-glass effects",
				focusRing: "Blue focus ring on the composer",
				focusRingDesc: "When on, focusing the composer shows the blue focus ring and its glow. Off hides the blue ring (hover highlight and the red error ring still work). Works together with or independently of the rainbow glow.",
				focusRainbow: "Rainbow glow on the composer",
				focusRainbowDesc: "When on, focusing the composer shows a rotating Siri-style rainbow rim with a coloured glow around all four sides; off hides the rainbow rim and glow. Works together with or independently of the blue focus ring.",
				uiCapsuleDesc: "Add liquid-glass effects across the DSH interface: sliding capsules on sidebar session rows, glass hover + press feedback on buttons, glass-backed popup menus, and liquid-glass surfaces on the sidebar and composer. Appearance only; off restores the stock DSH look.",
				sendIcon: "Icon while sending",
				sendIconDesc: "What the send button's icon turns into after you press send. Cloud + arrow: the arrow fades straight into the custom cloud + arrow; rounded square: DSH's own rounded stop square (the traditional pause button). Only applies when DSH workspace liquid-glass effects are on.",
				sendIconCloud: "Cloud + arrow",
				sendIconSquare: "Rounded square (pause)",
				bgDark: "Dark theme background",
				bgDarkDesc: "Recolour the base background of the whole text interface in the dark theme; applies instantly. Defaults to DSH's native tone; pick a colour with the swatch or type a hex value (e.g. #151517) to customise. Reset follows DSH again.",
				bgLight: "Light theme background",
				bgLightDesc: "Recolour the base background of the whole text interface in the light theme; applies instantly. Defaults to DSH's native tone; pick a colour with the swatch or type a hex value (e.g. #ffffff) to customise. Reset follows DSH again.",
				reset: "Reset",
				outline: "Timeline heading outline",
				outlineDesc: "When on, hovering a mark on the right-hand turn rail opens a card: the turn's question on top, then the answer's section headings or paragraph openings below. Both are clickable to glide there and the card stays open for more clicks. Older unloaded turns show a hover preview and clicking an entry pages that history in. Off restores DSH's default timeline. Independent of the master switch above.",
				outlineStyle: "Card style",
				outlineFrost: "Frosted glass",
				outlineGlass: "Liquid glass",
				outlineStyleDesc: "Frosted glass: even, soft, understated. Liquid glass: a true refractive lens that bends the text behind its rim; its opacity is set by the slider below.",
				outlineAlpha: "Liquid glass opacity",
				outlineAlphaDesc: "Background opacity of the liquid-glass card; further right is more opaque. Only applies when the card style is liquid glass.",
				outlineScrollSpeed: "Outline scroll duration",
				outlineScrollSpeedDesc: "Animation time when clicking a question or heading in the card; further right is slower, far left jumps instantly. Independent of the arrow scroll duration above.",
				outlineHoverDelay: "First-hover delay",
				outlineHoverDelayDesc: "How long the pointer must rest on a mark before the outline opens when you slide in from the session list; 0 opens instantly and helps avoid accidental opens while merely passing over. Once open, moving to another mark is instant; leaving the rail and coming back re-arms the delay.",
				pillReveal: "Capsule reveal",
				pillRevealHover: "On hover",
				pillRevealAuto: "Automatic",
				pillRevealDesc: "On hover: the arrow widens into a capsule and reveals the three-bar outline button; it returns to the round arrow when the pointer leaves. Automatic: the capsule opens by itself once the outline is loaded — no hover needed; at the bottom it collapses into the arrow first, then disappears with the entrance animation above.",
				pillLeaveMs: "Collapse delay",
				pillLeaveMsDesc: "In hover mode, how long the capsule lingers after the pointer leaves before collapsing back to the round arrow; far left collapses immediately.",
				outlineClose: "Outline dismissal",
				outlineCloseStay: "Default",
				outlineCloseLeave: "Auto-hide on leave",
				outlineCloseDesc: "Default: the outline card stays open until Esc, a click outside, or the arrow. Auto-hide on leave: the card closes once the pointer has been away from it for the set time (only for the card opened from the arrow capsule).",
				outlineLeaveMs: "Auto-hide delay",
				outlineLeaveMsDesc: "How long the outline card stays after the pointer leaves it; further right is longer.",
				outlineTextColor: "Card text color",
				outlineTextColorDesc: "Text can be hard to read over the liquid-glass lens; force white or dark, with an automatic text shadow for contrast. Auto follows the theme.",
				outlineTextAuto: "Auto",
				outlineTextLight: "White",
				outlineTextDark: "Dark",
				outlineEmpty: "No body content in this turn yet",
				turnLabel: "Turn {n}",
				smooth: "Smooth stream follow",
				smoothDesc: "When on, blends incoming stream text smoothly while you are at the tail (softens tail follow in Back-to-start, and anchor movement in Fixed-at-start); the slider sets softness. Sidebar toggles, thinking-fold expand/collapse and session switches always stay on native DSH handling. Off lets DSH follow directly.",
				smoothSpeed: "Follow duration",
				smoothOffDesc: "Smooth follow off: native DSH follows the tail during streaming, and Fixed-at-start snaps to its anchor. Back-to-start still glides to your chosen start when the turn finishes.",
				smoothSpeedDesc: "Lower values keep the tail tight; higher values feel softer and floatier.",
				smoothPresetSnappy: "Snappy",
				smoothPresetBalanced: "Balanced",
				smoothPresetSilky: "Silky"
				,
				diag: "Diagnostic logs",
				diagDesc: "When on, records scroll, session-switch and restore diagnostics and shows an export button at the bottom-left; when off, nothing is recorded. Exporting clears the current log and starts a fresh capture for the next investigation.",
				star: "Star",
				starTitle: "Star this plugin on GitHub"
			}
		};

		function text() { return isZh() ? TEXT.zh : TEXT.en; }

		// ── css ──────────────────────────────────────────────────────────────
		const STYLE_ID = "dsh-scroll-response-css";
		// Cloud-upload glyph used by the send button's answering state (CSS mask).
		// Inline SVG so nothing extra is fetched; encodeURIComponent keeps the
		// data URI safe inside the CSS template literal.
		const SEND_CLOUD = 'url("data:image/svg+xml,' + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='white' stroke-width='1.7' stroke-linecap='round' stroke-linejoin='round'><path d='M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242'/><path d='M12 13v8'/><path d='m8 17 4-4 4 4'/></svg>") + '")';
		const CSS = `
.ap-row{border-bottom:.5px solid var(--dsw-alias-border-l2);justify-content:space-between;align-items:center;gap:24px;padding:16px 0;display:flex;color:var(--dsw-alias-label-primary)}
.ap-row:last-child{border-bottom:none}
.ap-main{min-width:0}
.ap-title{font-size:14px;line-height:20px}
.ap-desc{color:var(--dsw-alias-label-secondary);margin-top:4px;font-size:12px;line-height:18px}
.ap-side{flex:none;display:flex;align-items:center;gap:12px}
/* The switch mirrors the shipped one (36×20 track, 16px thumb inset 2px) so this
   row reads as part of the same list rather than a bolted-on control. */
.ap-switch{appearance:none;border:none;padding:0;margin:0;width:36px;height:20px;border-radius:999px;background:var(--dsw-alias-border-l2, rgba(127,127,127,.4));position:relative;cursor:pointer;transition:background .16s ease;flex:none}
.ap-switch:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.ap-switch[aria-checked="true"]{background:var(--dsw-alias-label-primary, #f9fafb)}
.ap-switch:disabled{opacity:.45;cursor:default}
.ap-knob{position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:var(--dsw-alias-bg-base, #0f1115);transition:transform .16s ease}
.ap-switch[aria-checked="true"] .ap-knob{transform:translateX(16px)}
.ap-seg{display:flex;gap:2px;padding:2px;border-radius:9px;background:var(--dsw-alias-bg-layer-2, rgba(127,127,127,.14))}
.ap-segBtn{appearance:none;border:none;background:transparent;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;padding:3px 10px;border-radius:7px;cursor:pointer;transition:background .15s ease,color .15s ease}
.ap-segBtn[data-on]{background:var(--dsw-alias-bg-layer-1, rgba(127,127,127,.26));color:var(--dsw-alias-label-primary);box-shadow:0 1px 2px rgba(0,0,0,.18)}
.ap-seg[data-disabled] .ap-segBtn{opacity:.5;cursor:default}
.ap-side{flex-direction:column;align-items:flex-end;gap:10px}
.ap-ctl{display:flex;align-items:center;gap:10px;justify-content:flex-end}
.ap-ctlLabel{color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;white-space:nowrap}
.ap-slider{display:flex;align-items:center;gap:10px}
.ap-range{appearance:none;-webkit-appearance:none;width:120px;height:4px;border-radius:999px;background:var(--dsw-alias-border-l2, rgba(127,127,127,.4));cursor:pointer;outline:none}
.ap-range::-webkit-slider-thumb{-webkit-appearance:none;width:14px;height:14px;border-radius:50%;background:var(--dsw-alias-label-primary, #f9fafb);border:2px solid var(--dsw-alias-bg-base, #0f1115);box-shadow:0 1px 3px rgba(0,0,0,.3);cursor:grab}
.ap-range::-moz-range-thumb{width:14px;height:14px;border-radius:50%;background:var(--dsw-alias-label-primary, #f9fafb);border:2px solid var(--dsw-alias-bg-base, #0f1115);box-shadow:0 1px 3px rgba(0,0,0,.3);cursor:grab}
.ap-range:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:4px}
.ap-range:disabled{opacity:.45;cursor:default}
.ap-speedVal{min-width:52px;text-align:right;font-size:12px;line-height:18px;color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums}
.ap-color{display:flex;align-items:center;gap:8px}
.ap-colorSwatch{appearance:none;-webkit-appearance:none;width:30px;height:24px;padding:0;border:.5px solid var(--dsw-alias-border-l2, rgba(127,127,127,.4));border-radius:7px;background:transparent;cursor:pointer}
.ap-colorSwatch::-webkit-color-swatch-wrapper{padding:2px}
.ap-colorSwatch::-webkit-color-swatch{border:none;border-radius:5px}
.ap-colorSwatch::-moz-color-swatch{border:none;border-radius:5px}
.ap-colorSwatch:disabled{opacity:.45;cursor:default}
.ap-colorHex{width:78px;font-size:12px;line-height:18px;padding:3px 7px;border-radius:7px;border:.5px solid var(--dsw-alias-border-l2, rgba(127,127,127,.4));background:var(--dsw-alias-bg-layer-2, rgba(127,127,127,.12));color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums;text-transform:lowercase}
.ap-colorHex:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.ap-colorHex:disabled{opacity:.45;cursor:default}
.ap-colorReset{appearance:none;border:.5px solid var(--dsw-alias-border-l2, rgba(127,127,127,.4));background:transparent;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;padding:3px 9px;border-radius:7px;cursor:pointer;transition:background .15s ease,color .15s ease}
.ap-colorReset:hover:not(:disabled){background:var(--dsw-alias-bg-layer-1, rgba(127,127,127,.2));color:var(--dsw-alias-label-primary)}
.ap-colorReset:disabled{opacity:.4;cursor:default}

/* ── standalone settings page ───────────────────────────────────────────── */
.ap-page{max-width:720px;padding:8px 0 24px;color:var(--dsw-alias-label-primary)}
.ap-pageHead{display:flex;align-items:flex-start;justify-content:space-between;gap:24px;margin-bottom:24px}
.ap-pageHeadMain{min-width:0}
.ap-pageTitle{font-size:20px;line-height:28px;font-weight:600}
.ap-pageDesc{color:var(--dsw-alias-label-secondary);margin-top:8px;font-size:13px;line-height:20px}
.ap-pageVersion{color:var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));margin-top:6px;font-size:11px;line-height:16px;font-variant-numeric:tabular-nums;opacity:.7}
.ap-starBtn{appearance:none;display:inline-flex;align-items:center;gap:7px;flex:none;height:32px;padding:0 12px 0 10px;border-radius:999px;cursor:pointer;font-size:12.5px;line-height:1;font-weight:500;white-space:nowrap;color:var(--dsw-alias-label-primary);border:.5px solid var(--dsw-alias-border-l2);background:linear-gradient(180deg,rgba(255,255,255,.09),rgba(255,255,255,.03));box-shadow:inset 0 1px 0 rgba(255,255,255,.10),0 1px 2px rgba(0,0,0,.28);transition:background .16s ease,border-color .16s ease,transform .12s ease,box-shadow .16s ease}
.ap-starBtn:hover{border-color:rgba(255,255,255,.24);background:linear-gradient(180deg,rgba(255,255,255,.14),rgba(255,255,255,.05));box-shadow:inset 0 1px 0 rgba(255,255,255,.14),0 2px 8px rgba(0,0,0,.35)}
.ap-starBtn:active{transform:translateY(1px)}
.ap-starBtn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.ap-starBtn svg{width:15px;height:15px;display:block;flex:none;fill:currentColor;color:#f6c453}
.ap-starBtn:hover svg{color:#ffd66b}
.ap-starCount{color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;font-size:12px;line-height:1}
.ap-starBtn:hover .ap-starCount{color:var(--dsw-alias-label-primary)}
.ap-starBtn[data-starred]{border-color:rgba(246,196,83,.45);background:linear-gradient(180deg,rgba(246,196,83,.18),rgba(246,196,83,.06))}
.ap-starBtn[data-starred] .ap-starLabel{color:#ffd66b}
body:not([data-ds-dark-theme]) .ap-starBtn{background:linear-gradient(180deg,rgba(255,255,255,.9),rgba(255,255,255,.6));box-shadow:inset 0 1px 0 rgba(255,255,255,.9),0 1px 2px rgba(15,20,30,.10)}
body:not([data-ds-dark-theme]) .ap-starBtn:hover{background:linear-gradient(180deg,#fff,rgba(255,255,255,.8));border-color:rgba(15,20,30,.22)}
body:not([data-ds-dark-theme]) .ap-starBtn svg{color:#e8a93a}
body:not([data-ds-dark-theme]) .ap-starBtn[data-starred]{border-color:rgba(232,169,58,.5);background:linear-gradient(180deg,rgba(255,236,190,.7),rgba(255,244,214,.35))}
body:not([data-ds-dark-theme]) .ap-starBtn[data-starred] .ap-starLabel{color:#a8700f}
.ap-card{border:.5px solid var(--dsw-alias-border-l2);border-radius:12px;overflow:hidden;background:var(--dsw-alias-bg-layer-1, transparent)}
.ap-card + .ap-card{margin-top:16px}
.ap-card .ap-row{padding:16px 20px}
/* Section header: a titled band atop each settings card so the groups can be
   scanned at a glance (0.8.42 layout pass). */
.ap-cardHead{padding:13px 20px 12px;border-bottom:.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2, transparent)}
.ap-cardTitle{font-size:13px;font-weight:600;line-height:18px;color:var(--dsw-alias-label-primary);letter-spacing:.01em}
.ap-cardDesc{margin-top:3px;font-size:12px;line-height:17px;color:var(--dsw-alias-label-secondary)}
.ap-rowLabel{font-size:14px;line-height:20px;color:var(--dsw-alias-label-primary)}
.ap-rowHint{color:var(--dsw-alias-label-secondary);margin-top:4px;font-size:12px;line-height:18px}
.ap-navIcon{display:block;object-fit:contain}
/* On the standalone page each row stacks its label above a left-aligned control. */
.ap-page .ap-row{display:block}
.ap-page .ap-side{flex-direction:column;align-items:stretch;gap:14px;margin-top:12px}
.ap-page .ap-ctl{justify-content:flex-start}

/* ═══════════════════════════════════════════════════════════════════════════
   GLASS DESIGN TOKENS — unified liquid glass system
   All glass components reference these tokens. Dark/light themes override
   at the :root level; individual components only reference token names.
   ═══════════════════════════════════════════════════════════════════════════ */
:root{
  /* ── Base optics ── */
  --ap-glass-blur:14px;
  --ap-glass-saturate:1.6;
  --ap-glass-brightness:.84;
  --ap-glass-contrast:1.08;
  /* ── Tint fill (dark mode default) ── */
  --ap-glass-fill-start:rgba(16,22,32,.62);
  --ap-glass-fill-mid:rgba(4,7,12,.34);
  --ap-glass-fill-end:rgba(40,40,44,.28);
  --ap-glass-fill-angle:135deg;
  /* ── Border / rim ── */
  --ap-glass-border-w:.5px;
  --ap-glass-border-base:.10;
  --ap-glass-border-scale:.76;
  --ap-glass-border-color:255,255,255;
  /* ── Inner shadows (Fresnel bezel) ── */
  --ap-glass-inset-top:inset 0 1px 1px rgba(255,255,255,.45);
  --ap-glass-inset-left:inset 1px 0 1.5px rgba(255,255,255,.25);
  --ap-glass-inset-br:inset -1.5px -1px 2px rgba(255,255,255,.22);
  --ap-glass-inset-ring:inset 0 0 0 4px rgba(255,255,255,.07);
  --ap-glass-inset-bottom:inset 0 -8px 14px rgba(80,80,90,.18);
  /* ── Outer shadows (lift) ── */
  --ap-glass-shadow-near:0 1px 2px rgba(0,0,0,.38);
  --ap-glass-shadow-far:0 12px 30px rgba(0,0,0,.46);
  /* ── Specular ::before ── */
  --ap-glass-spec-radial:radial-gradient(80% 60% at 28% -4%, rgba(255,255,255,.28), rgba(255,255,255,0) 66%);
  --ap-glass-spec-linear:linear-gradient(118deg, rgba(255,255,255,.18) 0%, rgba(200,140,255,.12) 22%, rgba(255,255,255,0) 42% 68%, rgba(255,190,150,.18) 100%);
  --ap-glass-spec-blend:screen;
  /* ── Hover state (refraction + chromatic rim) ── */
  --ap-glass-hover-rise:0px;
  --ap-glass-hover-blur-delta:1.12;
  --ap-glass-hover-sat-delta:1.08;
  --ap-glass-hover-shadow-near:0 3px 6px rgba(0,0,0,.46);
  --ap-glass-hover-shadow-far:0 16px 36px rgba(0,0,0,.58);
  --ap-glass-hover-chromatic:inset 0 0 0 .5px rgba(255,255,255,.14), inset 0 0 0 1.5px rgba(255,255,255,.06);
  /* ── Active state (spring bounce) ── */
  --ap-glass-active-scale:.94;
  --ap-glass-active-brightness:1.06;
  /* ── Transition (spring-like cubic-bezier for scale) ── */
  --ap-glass-transition:transform 220ms cubic-bezier(.34,1.4,.64,1), box-shadow 180ms ease-out, backdrop-filter 180ms ease-out, filter 180ms ease-out;
  /* ── Capsule tokens ── */
  --ap-cap-blur:12px;
  --ap-cap-saturate:120%;
  --ap-cap-brightness:1.12;
  --ap-cap-radius:9px;
  --ap-cap-rim:conic-gradient(from 0deg at 50% 50%,
    rgba(255,255,255,.14) 0deg,
    rgba(200,228,255,.09) 22deg,
    rgba(255,255,255,.03) 70deg,
    rgba(255,255,255,.01) 150deg,
    rgba(255,255,255,.01) 210deg,
    rgba(255,240,224,.05) 286deg,
    rgba(255,255,255,.07) 336deg,
    rgba(255,255,255,.14) 360deg);
}
/* Light theme overrides — 0.8.77: overhauled for white/near-white backgrounds.
   Old near-white fills and faint grey borders vanished on #fff surfaces.
   Deeper warm-grey tint, stronger border, visible shadows give the glass body. */
body:not([data-ds-dark-theme]){
  --ap-glass-blur:18px;
  --ap-glass-saturate:1.8;
  --ap-glass-brightness:1.04;
  --ap-glass-contrast:1.06;
  --ap-glass-fill-start:rgba(245,245,247,.88);
  --ap-glass-fill-mid:rgba(232,234,238,.72);
  --ap-glass-fill-end:rgba(222,224,230,.68);
  --ap-glass-border-base:.22;
  --ap-glass-border-scale:.52;
  --ap-glass-border-color:120,122,130;
  --ap-glass-inset-top:inset 0 1px 1px rgba(255,255,255,.72);
  --ap-glass-inset-left:inset 1px 0 1.5px rgba(255,255,255,.50);
  --ap-glass-inset-br:none;
  --ap-glass-inset-ring:none;
  --ap-glass-inset-bottom:inset 0 -2px 4px rgba(100,102,112,.22);
  --ap-glass-shadow-near:0 1px 3px rgba(15,23,42,.14);
  --ap-glass-shadow-far:0 10px 28px rgba(15,23,42,.18);
  --ap-glass-spec-radial:radial-gradient(80% 60% at 28% -4%, rgba(255,255,255,.52), rgba(255,255,255,0) 68%);
  --ap-glass-spec-linear:linear-gradient(118deg, rgba(255,255,255,.36) 0%, rgba(210,170,255,.16) 22%, rgba(255,255,255,0) 44% 70%, rgba(255,200,160,.22) 100%);
  --ap-glass-spec-blend:normal;
  --ap-glass-hover-shadow-near:0 2px 6px rgba(15,23,42,.18);
  --ap-glass-hover-shadow-far:0 16px 36px rgba(15,23,42,.26);
  --ap-glass-hover-chromatic:inset 0 0 0 .5px rgba(180,185,195,.22), inset 0 0 0 1.5px rgba(180,185,195,.10);
  --ap-cap-saturate:160%;
  --ap-cap-brightness:1.10;
  --ap-cap-rim:conic-gradient(from 0deg at 50% 50%,
    rgba(140,145,160,.32) 0deg,
    rgba(160,180,210,.18) 22deg,
    rgba(140,145,160,.08) 70deg,
    rgba(140,145,160,.04) 150deg,
    rgba(140,145,160,.04) 210deg,
    rgba(180,165,140,.12) 286deg,
    rgba(140,145,160,.18) 336deg,
    rgba(140,145,160,.32) 360deg);
}
/* Reduced motion: disable all glass transitions and animations */
@media (prefers-reduced-motion: reduce){
  :root{--ap-glass-transition:none}
}

/* ── the arrow ───────────────────────────────────────────────────────────── */
/* Arrow Glass — 0.8.80: matches the composer input's liquid glass in both
   dark and light themes. --ap-arrow-t (0..1) scales every optical layer.
   At t=0 the button is a bare outline; at t=1 it is full liquid glass. */
[data-answer-pin-arrow="glass"]{
  --ap-arrow-t:calc(var(--ap-arrow-alpha,52) / 100);
  position:relative !important;
  overflow:hidden !important;
  isolation:isolate;
  color:var(--ap-arrow-color, rgba(255,255,255,.96)) !important;
  /* Composer dark bg: specular wash + cool radial + body gradient + dark base */
  background:
    radial-gradient(120% 90% at 14% -12%, rgba(255,255,255,calc((.026 + .018 * var(--ap-arrow-t)) * var(--ap-arrow-t))), rgba(255,255,255,0) 58%),
    radial-gradient(90% 70% at 100% 0%, rgba(150,200,255,calc(.028 * var(--ap-arrow-t))), rgba(150,200,255,0) 66%),
    linear-gradient(180deg, rgba(255,255,255,calc(.012 * var(--ap-arrow-t))) 0%, rgba(255,255,255,calc(.002 * var(--ap-arrow-t))) 46%, rgba(255,255,255,calc(.008 * var(--ap-arrow-t))) 100%),
    linear-gradient(180deg, rgba(43,44,48,calc(.34 * var(--ap-arrow-t))) 0%, rgba(37,38,42,calc(.42 * var(--ap-arrow-t))) 100%) !important;
  -webkit-backdrop-filter:blur(calc(24px * var(--ap-arrow-t))) saturate(calc(1 + .80 * var(--ap-arrow-t))) !important;
  backdrop-filter:blur(calc(24px * var(--ap-arrow-t))) saturate(calc(1 + .80 * var(--ap-arrow-t))) !important;
  box-shadow:
    inset 0 1.5px 0 rgba(255,255,255,calc(.46 * var(--ap-arrow-t))),
    inset 0 0 0 1px rgba(255,255,255,calc(.06 * var(--ap-arrow-t))),
    inset 0 -1px 0 rgba(255,255,255,calc(.18 * var(--ap-arrow-t))),
    inset 0 -8px 14px -10px rgba(255,255,255,calc(.16 * var(--ap-arrow-t))),
    inset 0 0 20px rgba(255,255,255,calc(.032 * var(--ap-arrow-t))),
    inset 0 14px 22px -16px rgba(255,255,255,calc(.24 * var(--ap-arrow-t))),
    0 0 8px rgba(255,255,255,calc(.08 * var(--ap-arrow-t))),
    0 0 3px rgba(0,0,0,calc(.24 * var(--ap-arrow-t))),
    0 4px 12px -4px rgba(0,0,0,calc(.36 * var(--ap-arrow-t))) !important;
  border:none !important;
  transition:transform .18s ease, box-shadow .18s ease !important;
  filter:none;
}
/* Arrow rim — composer-matched gradient border */
[data-answer-pin-arrow="glass"]::before{
  content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;z-index:0;
  padding:1px;
  -webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);
  -webkit-mask-composite:xor;
  mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);
  mask-composite:exclude;
  background:
    radial-gradient(70% 120% at 16% -20%, rgba(255,255,255,calc(.85 * var(--ap-arrow-t))), rgba(255,255,255,0) 46%),
    linear-gradient(180deg, rgba(255,255,255,calc(.58 * var(--ap-arrow-t))) 0%, rgba(255,255,255,calc(.18 * var(--ap-arrow-t))) 22%, rgba(255,255,255,calc(.05 * var(--ap-arrow-t))) 56%, rgba(255,255,255,calc(.14 * var(--ap-arrow-t))) 80%, rgba(255,255,255,calc(.30 * var(--ap-arrow-t))) 100%);
  opacity:calc(.58 + .32 * var(--ap-arrow-t));
  transition:opacity .18s ease;
}
/* Hover: brighter rim only (no lift, no shadow change) */
[data-answer-pin-arrow="glass"]:hover,
[data-answer-pin-arrow="glass"][data-ap-hover="1"]{
}
[data-answer-pin-arrow="glass"]:hover::before,
[data-answer-pin-arrow="glass"][data-ap-hover="1"]::before{
  opacity:calc(.78 + .22 * var(--ap-arrow-t));
}
/* Active: spring bounce */
[data-answer-pin-arrow="glass"]:active{
  transform:translateY(0) scale(.94);
  filter:brightness(1.12);
}
[data-answer-pin-arrow="glass"] svg{position:relative;z-index:1}

/* Light theme arrow — 0.8.78: matches the composer input's liquid glass
   exactly (same gradients, shadows, rim and blur). The arrow is a small disc
   so some layers are scaled down proportionally, but the optical recipe is
   identical to .JZLxKW_card in light mode. */
body:not([data-ds-dark-theme]) [data-answer-pin-arrow="glass"]{
  --ap-arrow-color:rgba(20,28,44,.92);
  /* Composer-matched background: specular wash + cool radial + body gradient + base tint */
  background:
    radial-gradient(120% 90% at 14% -12%, rgba(255,255,255,calc(.24 + .10 * var(--ap-arrow-t))), rgba(255,255,255,0) 58%),
    radial-gradient(90% 70% at 100% 0%, rgba(150,200,255,.14), rgba(150,200,255,0) 66%),
    linear-gradient(180deg, rgba(255,255,255,.16) 0%, rgba(255,255,255,.06) 46%, rgba(255,255,255,.11) 100%),
    linear-gradient(180deg, rgba(250,250,252,.34) 0%, rgba(244,245,248,.42) 100%) !important;
  /* Composer-matched backdrop-filter */
  -webkit-backdrop-filter:blur(calc(24px * var(--ap-arrow-t))) saturate(calc(1 + .80 * var(--ap-arrow-t))) !important;
  backdrop-filter:blur(calc(24px * var(--ap-arrow-t))) saturate(calc(1 + .80 * var(--ap-arrow-t))) !important;
  /* Even-floating box-shadow (scaled for 34px disc) */
  box-shadow:
    inset 0 1.5px 0 rgba(255,255,255,.95),
    inset 0 0 0 1px rgba(255,255,255,.55),
    inset 0 -1px 0 rgba(255,255,255,.60),
    inset 0 -8px 14px -10px rgba(255,255,255,.30),
    inset 0 0 20px rgba(255,255,255,.18),
    inset 0 14px 22px -16px rgba(255,255,255,.55),
    0 0 8px rgba(15,23,42,.06),
    0 0 3px rgba(15,23,42,.16),
    0 4px 12px -4px rgba(15,23,42,.22) !important;
  /* Disable the generic glass border — the ::before rim handles it */
  border:none !important;
  filter:none;
}
/* Light theme arrow rim — composer-matched gradient border */
body:not([data-ds-dark-theme]) [data-answer-pin-arrow="glass"]::before{
  background:
    radial-gradient(70% 120% at 16% -20%, rgba(255,255,255,1), rgba(255,255,255,0) 46%),
    linear-gradient(180deg, rgba(255,255,255,.95) 0%, rgba(255,255,255,.55) 22%, rgba(255,255,255,.20) 56%, rgba(255,255,255,.45) 80%, rgba(255,255,255,.82) 100%);
  opacity:calc(.58 + .32 * var(--ap-arrow-t));
}
/* Light theme arrow hover — brighter rim only (no lift, no shadow change) */
body:not([data-ds-dark-theme]) [data-answer-pin-arrow="glass"]:hover,
body:not([data-ds-dark-theme]) [data-answer-pin-arrow="glass"][data-ap-hover="1"]{
}
body:not([data-ds-dark-theme]) [data-answer-pin-arrow="glass"] svg{filter:none}

/* ── frosted glass ────────────────────────────────────────────────────────
   A softer sibling of liquid glass: even blur, low saturation, a uniform
   translucent tint, and a subtle rim — no specular sweep, no thick inner
   glow. It reads as "ground glass" rather than a polished lens. */
[data-answer-pin-arrow="frost"]{
  position:relative !important;
  color:rgba(255,255,255,.92) !important;
  background:rgba(255,255,255,.14) !important;
  border:.5px solid rgba(255,255,255,.28) !important;
  -webkit-backdrop-filter:blur(12px) saturate(115%) !important;
  backdrop-filter:blur(12px) saturate(115%) !important;
  box-shadow:
    inset 0 0 0 .5px rgba(255,255,255,.10),
    0 2px 10px rgba(0,0,0,.28) !important;
  transition:transform 150ms ease-out, background 150ms ease-out, box-shadow 150ms ease-out !important;
}
[data-answer-pin-arrow="frost"]:hover,
[data-answer-pin-arrow="frost"][data-ap-hover="1"]{
  box-shadow:
    inset 0 0 0 .5px rgba(255,255,255,.16),
    inset 0 0 0 100px rgba(0,0,0,.08),
    0 4px 14px rgba(0,0,0,.38),
    0 12px 28px rgba(0,0,0,.22) !important;
}
[data-answer-pin-arrow="frost"]:active{transform:translateY(0) scale(.95)}
[data-answer-pin-arrow="frost"] svg{position:relative;z-index:1}
/* Light theme frost arrow — 0.8.77: deeper tint + visible border on white */
body:not([data-ds-dark-theme]) [data-answer-pin-arrow="frost"]{
  color:rgba(20,28,44,.90) !important;
  background:rgba(220,224,232,.72) !important;
  border:.5px solid rgba(140,145,160,.40) !important;
  -webkit-backdrop-filter:blur(14px) saturate(120%) !important;
  backdrop-filter:blur(14px) saturate(120%) !important;
  box-shadow:
    inset 0 0 0 .5px rgba(255,255,255,.45),
    0 2px 10px rgba(15,23,42,.22) !important;
}
body:not([data-ds-dark-theme]) [data-answer-pin-arrow="frost"]:hover,
body:not([data-ds-dark-theme]) [data-answer-pin-arrow="frost"][data-ap-hover="1"]{
  box-shadow:
    inset 0 0 0 .5px rgba(255,255,255,.50),
    inset 0 0 0 100px rgba(0,0,0,.06),
    0 4px 14px rgba(15,23,42,.28),
    0 12px 26px rgba(15,23,42,.18) !important;
}

[data-answer-pin-arrow="plain"]{
  background:var(--dsw-alias-bg-layer-1, var(--dsw-alias-bg-overlay)) !important;
  border:.5px solid var(--dsw-alias-border-l2) !important;
  box-shadow:0 2px 8px rgba(0,0,0,.20) !important;
  transition:transform 150ms ease-out, box-shadow 150ms ease-out, background 150ms ease-out !important;
}
[data-answer-pin-arrow="plain"]:hover,
[data-answer-pin-arrow="plain"][data-ap-hover="1"]{
  box-shadow:
    inset 0 0 0 100px rgba(0,0,0,.08),
    0 4px 14px rgba(0,0,0,.30) !important;
}

/* Icon capsule: the active icon (chevron / hamburger) sits on a translucent
   round glass disc — ONE 24px element that glides between the two icon centres
   with the same spring as the outline selection capsule (stretches along its
   travel, settles with an elastic overshoot). The 0.5px bright inset ring is
   its rim light. It is 24px inside the 34px button: 5px clear of the border,
   so the highlight never hugs the button frame. The chevron is just its 16px
   svg again — the old 34px padding hack for per-icon discs is gone. */
/* Icon Capsule — liquid glass disc matching outline capsule style.
   Shares --ap-cap-t dial from --ap-capsule-alpha. */
/* 0.8.71: Icon capsule is now a pure highlight marker — no own background or
   backdrop-filter. The arrow button already has full liquid glass via the
   --ap-glass-* token system; stacking a second glass layer caused visual
   conflict. This disc only adds a subtle rim light + top highlight to mark
   the active icon, blending seamlessly into the button's own glass. */
.ap-iconCapsule{
  --ap-cap-t:calc(var(--ap-capsule-alpha,55) / 100);
  position:absolute;left:-2px;top:3px;
  width:28px;height:28px;border-radius:50%;
  corner-shape:round;
  box-sizing:border-box;pointer-events:none;z-index:0;
  opacity:0;overflow:hidden;
  /* Dark theme: boosted liquid glass — heavier fill + stronger blur/shadow for
     visible "glass weight" on the small 28px disc. Base alpha multipliers are
     ~1.6× the outline capsule so the disc reads as solid glass, not a whisper. */
  background:var(--ap-ic-bg,
    radial-gradient(120% 90% at 14% -12%, rgba(255,255,255,calc((.042 + .030 * var(--ap-cap-t)) * var(--ap-cap-t))), rgba(255,255,255,0) 58%),
    radial-gradient(90% 70% at 100% 0%, rgba(150,200,255,calc(.048 * var(--ap-cap-t))), rgba(150,200,255,0) 66%),
    linear-gradient(180deg, rgba(255,255,255,calc(.022 * var(--ap-cap-t))) 0%, rgba(255,255,255,calc(.006 * var(--ap-cap-t))) 46%, rgba(255,255,255,calc(.016 * var(--ap-cap-t))) 100%),
    linear-gradient(180deg, rgba(43,44,48,calc(.52 * var(--ap-cap-t))) 0%, rgba(37,38,42,calc(.62 * var(--ap-cap-t))) 100%));
  /* Heavier backdrop-filter: more blur + saturation + brightness lift */
  --ap-ic-blur:28px;
  --ap-ic-saturate:220%;
  --ap-ic-brightness:1.08;
  -webkit-backdrop-filter:blur(calc(max(8px, var(--ap-ic-blur) * var(--ap-cap-t)))) saturate(calc(1 + (var(--ap-ic-saturate) - 1) * var(--ap-cap-t))) brightness(calc(var(--ap-ic-brightness) + (1 - var(--ap-ic-brightness)) * (1 - var(--ap-cap-t))));
  backdrop-filter:blur(calc(max(8px, var(--ap-ic-blur) * var(--ap-cap-t)))) saturate(calc(1 + (var(--ap-ic-saturate) - 1) * var(--ap-cap-t))) brightness(calc(var(--ap-ic-brightness) + (1 - var(--ap-ic-brightness)) * (1 - var(--ap-cap-t))));
  /* Heavier shadows: thicker top highlight, stronger outer glow + drop shadow */
  box-shadow:var(--ap-ic-shadows,
    inset 0 1.5px 0 rgba(255,255,255,calc(.62 * var(--ap-cap-t))),
    inset 0 0 0 1px rgba(255,255,255,calc(.10 * var(--ap-cap-t))),
    inset 0 -1px 0 rgba(255,255,255,calc(.26 * var(--ap-cap-t))),
    inset 0 -6px 10px -8px rgba(255,255,255,calc(.22 * var(--ap-cap-t))),
    inset 0 0 16px rgba(255,255,255,calc(.05 * var(--ap-cap-t))),
    inset 0 10px 16px -12px rgba(255,255,255,calc(.32 * var(--ap-cap-t))),
    0 0 8px rgba(255,255,255,calc(.12 * var(--ap-cap-t))),
    0 0 3px rgba(0,0,0,calc(.30 * var(--ap-cap-t))),
    0 4px 10px -3px rgba(0,0,0,calc(.42 * var(--ap-cap-t))));
  transition:opacity .14s ease;
  transform:translate3d(0,0,0);
  transform-origin:left center;
  will-change:transform;
}
/* Icon capsule rim — thicker gradient border for glass weight */
.ap-iconCapsule::before{
  content:"";position:absolute;inset:0;border-radius:inherit;box-sizing:border-box;
  pointer-events:none;padding:.9px;
  -webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);
  -webkit-mask-composite:xor;
  mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);
  mask-composite:exclude;
  background:var(--ap-ic-rim,
    radial-gradient(70% 120% at 16% -20%, rgba(255,255,255,calc(.92 * var(--ap-cap-t))), rgba(255,255,255,0) 46%),
    linear-gradient(180deg, rgba(255,255,255,calc(.72 * var(--ap-cap-t))) 0%, rgba(255,255,255,calc(.26 * var(--ap-cap-t))) 22%, rgba(255,255,255,calc(.08 * var(--ap-cap-t))) 56%, rgba(255,255,255,calc(.20 * var(--ap-cap-t))) 80%, rgba(255,255,255,calc(.42 * var(--ap-cap-t))) 100%));
}
/* Light theme icon capsule — boosted for visible glass on white backgrounds */
body:not([data-ds-dark-theme]) .ap-iconCapsule{
  --ap-ic-bg:
    radial-gradient(120% 90% at 14% -12%, rgba(255,255,255,calc(.36 * var(--ap-cap-t))), rgba(255,255,255,0) 58%),
    radial-gradient(90% 70% at 100% 0%, rgba(150,200,255,calc(.20 * var(--ap-cap-t))), rgba(150,200,255,0) 66%),
    linear-gradient(180deg, rgba(255,255,255,calc(.24 * var(--ap-cap-t))) 0%, rgba(255,255,255,calc(.10 * var(--ap-cap-t))) 46%, rgba(255,255,255,calc(.18 * var(--ap-cap-t))) 100%),
    linear-gradient(180deg, rgba(250,250,252,calc(.50 * var(--ap-cap-t))) 0%, rgba(244,245,248,calc(.58 * var(--ap-cap-t))) 100%);
  --ap-ic-blur:28px;
  --ap-ic-saturate:220%;
  --ap-ic-brightness:1.06;
  --ap-ic-shadows:
    inset 0 1.5px 0 rgba(255,255,255,calc(.98 * var(--ap-cap-t))),
    inset 0 0 0 1px rgba(255,255,255,calc(.65 * var(--ap-cap-t))),
    inset 0 -1px 0 rgba(255,255,255,calc(.70 * var(--ap-cap-t))),
    inset 0 -6px 10px -8px rgba(255,255,255,calc(.40 * var(--ap-cap-t))),
    inset 0 0 16px rgba(255,255,255,calc(.24 * var(--ap-cap-t))),
    inset 0 10px 16px -12px rgba(255,255,255,calc(.65 * var(--ap-cap-t))),
    0 0 8px rgba(15,23,42,calc(.08 * var(--ap-cap-t))),
    0 0 3px rgba(15,23,42,calc(.20 * var(--ap-cap-t))),
    0 4px 10px -3px rgba(15,23,42,calc(.28 * var(--ap-cap-t)));
  --ap-ic-rim:
    radial-gradient(70% 120% at 16% -20%, rgba(255,255,255,calc(1 * var(--ap-cap-t))), rgba(255,255,255,0) 46%),
    linear-gradient(180deg, rgba(255,255,255,calc(.98 * var(--ap-cap-t))) 0%, rgba(255,255,255,calc(.65 * var(--ap-cap-t))) 22%, rgba(255,255,255,calc(.28 * var(--ap-cap-t))) 56%, rgba(255,255,255,calc(.55 * var(--ap-cap-t))) 80%, rgba(255,255,255,calc(.88 * var(--ap-cap-t))) 100%);
}
/* The icons must paint above the capsule. glass/frost set this on their svg
   already; the generic rule also covers the plain style. */
[data-answer-pin-arrow] > svg{position:relative;z-index:1}

/* ── appear / disappear transitions ──────────────────────────────────────
   DSH conditionally renders the arrow (not followingTail => button mounted): the
   element is mounted/unmounted outright, so a plain CSS transition cannot
   animate its exit. We animate the entrance with a keyframe on the real
   button, and animate the exit with a fixed-position clone (a "ghost") left
   behind at the button's last screen rectangle. */
/* Two animation families, selected by data-answer-pin-anim:
   "move" = rise from below + scale; "fade" = pure opacity in place. */
@keyframes ap-arrow-in-move{
  from{opacity:0;transform:translateY(6px) scale(.82)}
  to{opacity:1;transform:translateY(0) scale(1)}
}
@keyframes ap-arrow-in-fade{
  from{opacity:0}
  to{opacity:1}
}
[data-answer-pin-arrow]:not(.ap-arrow-ghost){
  /* backwards (not both): hold the from-state before the first frame, but do not
     pin transform after the animation — otherwise :hover/:active scaling breaks.
     Durations come from CSS vars the plugin updates on every config change. */
  animation:ap-arrow-in-move var(--ap-move-ms,220ms) cubic-bezier(.22,.61,.36,1) backwards;
}
[data-answer-pin-arrow][data-answer-pin-anim="fade"]:not(.ap-arrow-ghost){
  animation:ap-arrow-in-fade var(--ap-fade-ms,180ms) cubic-bezier(.22,.61,.36,1) backwards;
}
/* Exit ghost: copied inline styles of the real button, frozen at its last
   position, fading out. pointer-events:none so clicks pass through.
   ease-out (fast off the mark), NOT ease-in: an ease-in fade holds near opacity 1
   for its first half, which reads as a visible "freeze" before the arrow vanishes. */
.ap-arrow-ghost{
  position:fixed !important;
  margin:0 !important;
  z-index:9 !important;
  pointer-events:none !important;
  /* Exit is a touch quicker than entrance (0.8x) but scales with the same slider. */
  animation:ap-arrow-out-move calc(var(--ap-move-ms,220ms) * .8) cubic-bezier(.22,.61,.36,1) forwards;
}
.ap-arrow-ghost[data-answer-pin-anim="fade"]{
  animation:ap-arrow-out-fade calc(var(--ap-fade-ms,180ms) * .8) cubic-bezier(.22,.61,.36,1) forwards;
}
@keyframes ap-arrow-out-move{
  from{opacity:1;transform:translateY(0) scale(1)}
  to{opacity:0;transform:translateY(6px) scale(.82)}
}
@keyframes ap-arrow-out-fade{
  from{opacity:1}
  to{opacity:0}
}
/* A pill that vanishes while expanded plays the entrance in reverse: first the
   capsule collapses back into the round arrow (right edge pinned, the same
   width curve as the live expansion) while the hamburger slides back out of
   view, and only then does the arrow itself disappear with the chosen exit
   animation. DSH unmounts the button the instant the reader reaches the
   bottom, so the width transition never runs on the real element — the exit
   ghost runs both stages: a transition for the collapse (the JS adds
   .ap-arrow-ghost-pill-out on transitionend to hand over to the exit keyframes). */
.ap-arrow-ghost-pill{
  /* The ghost drops data-ap-pill so the 34px !important pill width no longer
     applies (animations cannot beat it) — re-apply the pill's layout here. */
  box-sizing:border-box !important;
  padding:0 9px 0 0 !important;
  justify-content:flex-end !important;
  overflow:hidden !important;
  /* No exit animation yet: the collapse transition has to finish first. */
  animation:none !important;
  transition:width .26s cubic-bezier(.34,1.3,.64,1), left .26s cubic-bezier(.34,1.3,.64,1) !important;
}
/* The ghost dropped data-ap-pill, so the hover rule that reveals the hamburger
   no longer matches — keep the hamburger shown for the collapse (it was visible
   on the live arrow the moment it unmounted), then retract it while the width
   collapses: the reverse of the live .ap-pillOutline transition. */
.ap-arrow-ghost-pill .ap-pillOutline{
  opacity:1;
  transform:none;
  pointer-events:none;
  transition:opacity .12s ease, transform .2s cubic-bezier(.34,1.3,.64,1);
}
.ap-arrow-ghost-pill-collapsing .ap-pillOutline{
  opacity:0;
  transform:translateX(3px) scale(.86);
}
/* Collapse has landed: now run the normal exit keyframes (same families as the
   plain ghost, so the appearance mode still picks fade-in-place vs rise). */
.ap-arrow-ghost-pill-out{
  animation:ap-arrow-out-move calc(var(--ap-move-ms,220ms) * .8) cubic-bezier(.22,.61,.36,1) forwards !important;
  transition:none !important;
}
.ap-arrow-ghost-pill-out[data-answer-pin-anim="fade"]{
  animation:ap-arrow-out-fade calc(var(--ap-fade-ms,180ms) * .8) cubic-bezier(.22,.61,.36,1) forwards !important;
}
@media (prefers-reduced-motion: reduce){
  [data-answer-pin-arrow]{animation:none}
  .ap-arrow-ghost{animation:none;display:none}
}

/* ── the arrow's outline pill ──────────────────────────────────────────────
   With the turn outline enabled the arrow becomes a capsule on hover: it
   widens to the left and reveals a three-bar hamburger button, which opens
   the outline card for the question currently at the viewport top. */
[data-answer-pin-arrow][data-ap-pill="1"]{
  box-sizing:border-box !important;
  width:34px !important;
  padding:0 9px 0 0 !important;
  justify-content:flex-end !important;
  overflow:hidden !important;
  transform-origin:right center;
  transition:width .26s cubic-bezier(.34,1.3,.64,1), transform 150ms ease-out, box-shadow 150ms ease-out, background 150ms ease-out !important;
}
[data-answer-pin-arrow][data-ap-pill="1"]:hover,
[data-answer-pin-arrow][data-ap-pill="1"][data-ap-hover="1"],
[data-answer-pin-arrow][data-ap-pill="1"][data-ap-pill-show="1"],
[data-answer-pin-arrow][data-ap-pill="1"][data-ap-outline-open="1"],
[data-answer-pin-arrow][data-ap-pill="1"][data-ap-pill-focus="1"]{
  width:64px !important;
}
.ap-pillOutline{
  position:absolute;
  left:0;
  top:0;
  width:34px;
  height:34px;
  display:flex;
  align-items:center;
  justify-content:center;
  z-index:2;
  cursor:pointer;
  border-radius:100px;
  opacity:0;
  transform:translateX(3px) scale(.86);
  pointer-events:none;
  transition:opacity .12s ease, transform .2s cubic-bezier(.34,1.3,.64,1), background 150ms ease-out, box-shadow 150ms ease-out;
}
[data-answer-pin-arrow][data-ap-pill="1"]:hover .ap-pillOutline,
[data-answer-pin-arrow][data-ap-pill="1"][data-ap-hover="1"] .ap-pillOutline,
[data-answer-pin-arrow][data-ap-pill="1"][data-ap-pill-show="1"] .ap-pillOutline,
[data-answer-pin-arrow][data-ap-pill="1"][data-ap-outline-open="1"] .ap-pillOutline,
.ap-pillOutline:focus-visible{
  opacity:1;
  transform:none;
  pointer-events:auto;
}
/* The hamburger's round hover lens lives with the arrow's chevron lens (search
   "Icon hover lens"): both share the same 34px disc. Its box-shadow ring is
   inset, so the capsule's overflow:hidden clip does not touch it. */
.ap-pillOutline:active{transform:scale(.9)}
.ap-pillOutline svg{display:block;width:16px;height:16px;flex:none}

/* ── turn-rail heading outline card ───────────────────────────────────────
   A hover card that replaces DSH's native turn tooltip with the answer's
   markdown headings. It is owned entirely by us (fixed-position, outside the
   rail's React tree) so DSH's pointerLeave cannot close it: the card closes on
   its own pointerleave, with a small grace delay so the cursor can travel from
   the mark into the card. */
.ap-outline{
  position:fixed;
  z-index:1200;
  width:min(340px, calc(100vw - 32px));
  max-height:min(70vh, 560px);
  /* The card is the glass SHELL: it never scrolls, so the lens, the ::before
     sheen and the rounded clip all stay pinned to one box. Scrolling belongs to
     .ap-outlineScroll inside it. This used to be overflow:auto here and
     overflow:hidden in the glass variant, which silently made a long outline
     unscrollable — 31 rows, 21 of them clipped and unreachable. */
  display:flex;
  flex-direction:column;
  overflow:hidden;
  box-sizing:border-box;
  padding:10px;
  border-radius:14px;
  color:var(--dsw-alias-label-primary, #f9fafb);
  font:var(--dsw-font-xs-13, 13px/1.5 system-ui, sans-serif);
  -webkit-app-region:no-drag;
  transform-origin:50% 100%;
  animation:ap-outline-fade .2s cubic-bezier(.22,.61,.36,1) backwards,
            ap-outline-pop .32s cubic-bezier(.22,1.12,.36,1) backwards;
}
/* The only scrolling box in the card. min-height:0 is what lets a flex child
   shrink below its content size; overscroll-behavior stops a wheel at the end
   of the list from chaining to the conversation behind it. */
.ap-outlineScroll{
  flex:1 1 auto;
  min-height:0;
  overflow-y:auto;
  overflow-x:hidden;
  overscroll-behavior:contain;
  /* 4px of breathing room on each side: the press spring overshoots ~1.3%
     (≈2.2px here) and must not be clipped by the horizontal overflow. The
     negative margin keeps the list itself exactly as wide as before. */
  margin:0 -4px;
  padding:0 4px;
}
.ap-outlineScroll::-webkit-scrollbar{display:none}
.ap-outlineScroll{scrollbar-width:none;-ms-overflow-style:none}
@keyframes ap-outline-fade{from{opacity:0}to{opacity:1}}
@keyframes ap-outline-pop{from{transform:translateY(6px) scale(.92)}to{transform:translateY(0) scale(1)}}
/* Dismissal: the entrance played backwards. These must be NEW keyframe names:
   an animation is identified by its name, so reusing ap-outline-fade/pop with
   animation-direction:reverse keeps the finished entrance alive and flips it
   to its 0% frame — the card would just snap out. Same durations and easing,
   direction:reverse mirrors both curves. */
@keyframes ap-outline-fade-out{from{opacity:0}to{opacity:1}}
@keyframes ap-outline-pop-out{from{transform:translateY(6px) scale(.92)}to{transform:translateY(0) scale(1)}}
@keyframes ap-outline-swap{from{opacity:.55;transform:translateY(2px)}to{opacity:1;transform:translateY(0)}}
@keyframes ap-outline-row{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:translateY(0)}}
/* A mark-to-mark switch rebuilds the same card with new rows: a soft swap,
   never a second spring-back. */
.ap-outline[data-ap-swap="1"]{animation:ap-outline-swap .18s cubic-bezier(.22,.61,.36,1) backwards}
/* A dismissed card plays the entrance in reverse: fade 1→0 over 200ms and
   the spring scale back down over 320ms. !important beats the swap rule and
   renderPill's inline animation:none. pointer-events off while it fades. */
.ap-outline[data-ap-closing="1"]{
  animation:ap-outline-fade-out .2s cubic-bezier(.22,.61,.36,1) reverse both,
            ap-outline-pop-out .32s cubic-bezier(.22,1.12,.36,1) reverse both !important;
  pointer-events:none;
}
/* Rows only stagger on a fresh open (data-ap-rowanim) — scroll-spy rebuilds
   and mark switches stay instant. */
.ap-outline[data-ap-rowanim="1"] .ap-outlineList > li{
  animation:ap-outline-row .24s cubic-bezier(.22,.61,.36,1) backwards;
  animation-delay:calc(var(--ap-row,0) * 14ms);
}
@media (prefers-reduced-motion: reduce){
  .ap-outline,.ap-outline[data-ap-swap="1"],.ap-outline[data-ap-closing="1"]{animation:none !important}
  .ap-outline[data-ap-rowanim="1"] .ap-outlineList > li{animation:none !important}
}

/* Frosted: even blur, uniform tint, subtle rim — no specular sweep. */
.ap-outline[data-style="frost"]{
  background:rgba(28,32,42,.72);
  border:.5px solid rgba(255,255,255,.20);
  -webkit-backdrop-filter:blur(18px) saturate(120%);
  backdrop-filter:blur(18px) saturate(120%);
  box-shadow:inset 0 0 0 .5px rgba(255,255,255,.08), 0 8px 32px rgba(0,0,0,.45);
}
body:not([data-ds-dark-theme]) .ap-outline[data-style="frost"]{
  background:rgba(255,255,255,.80);
  color:rgba(20,28,44,.92);
  border:.5px solid rgba(255,255,255,.9);
  box-shadow:inset 0 0 0 .5px rgba(255,255,255,.6), 0 8px 30px rgba(15,23,42,.22);
}

/* Outline Card Glass — token-driven, unified dark/light.
   Uses --ap-card-t dial (0..1) from --ap-outline-alpha setting.
   Card-specific tokens extend the base --ap-glass-* system. */
/* Outline glass — 0.8.82: matches the composer input's liquid glass in both
   dark and light themes. --ap-card-t (0..1) from --ap-outline-alpha controls
   intensity. Even-floating shadows for uniform lift on all sides. */
.ap-outline[data-style="glass"]{
  --ap-card-t:calc(var(--ap-outline-alpha,22) / 100);
  position:fixed;
  box-sizing:border-box;
  isolation:isolate;
  overflow:hidden;
  color:rgba(255,255,255,.97);
  /* Composer dark bg: specular wash + cool radial + body gradient + dark base */
  background:
    radial-gradient(120% 90% at 14% -12%, rgba(255,255,255,calc((.026 + .018 * var(--ap-card-t)) * var(--ap-card-t))), rgba(255,255,255,0) 58%),
    radial-gradient(90% 70% at 100% 0%, rgba(150,200,255,calc(.028 * var(--ap-card-t))), rgba(150,200,255,0) 66%),
    linear-gradient(180deg, rgba(255,255,255,calc(.012 * var(--ap-card-t))) 0%, rgba(255,255,255,calc(.002 * var(--ap-card-t))) 46%, rgba(255,255,255,calc(.008 * var(--ap-card-t))) 100%),
    linear-gradient(180deg, rgba(43,44,48,calc(.34 * var(--ap-card-t))) 0%, rgba(37,38,42,calc(.42 * var(--ap-card-t))) 100%) !important;
  -webkit-backdrop-filter:blur(calc(24px * var(--ap-card-t))) saturate(calc(1 + .80 * var(--ap-card-t))) !important;
  backdrop-filter:blur(calc(24px * var(--ap-card-t))) saturate(calc(1 + .80 * var(--ap-card-t))) !important;
  border:none !important;
  /* Even-floating shadows */
  box-shadow:
    inset 0 1.5px 0 rgba(255,255,255,calc(.46 * var(--ap-card-t))),
    inset 0 0 0 1px rgba(255,255,255,calc(.06 * var(--ap-card-t))),
    inset 0 -1px 0 rgba(255,255,255,calc(.18 * var(--ap-card-t))),
    inset 0 -12px 20px -16px rgba(255,255,255,calc(.16 * var(--ap-card-t))),
    inset 0 0 30px rgba(255,255,255,calc(.032 * var(--ap-card-t))),
    inset 0 22px 32px -24px rgba(255,255,255,calc(.24 * var(--ap-card-t))),
    0 0 10px rgba(255,255,255,calc(.06 * var(--ap-card-t))),
    0 0 4px rgba(0,0,0,calc(.22 * var(--ap-card-t))),
    0 6px 18px -6px rgba(0,0,0,calc(.38 * var(--ap-card-t)));
  transition:box-shadow .18s ease, background .18s ease, transform .18s cubic-bezier(.34,1.3,.64,1);
}
/* Outline rim — composer-matched gradient border */
.ap-outline[data-style="glass"]::before{
  content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;z-index:0;
  padding:1px;
  -webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);
  -webkit-mask-composite:xor;
  mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);
  mask-composite:exclude;
  background:
    radial-gradient(70% 120% at 16% -20%, rgba(255,255,255,calc(.85 * var(--ap-card-t))), rgba(255,255,255,0) 46%),
    linear-gradient(180deg, rgba(255,255,255,calc(.58 * var(--ap-card-t))) 0%, rgba(255,255,255,calc(.18 * var(--ap-card-t))) 22%, rgba(255,255,255,calc(.05 * var(--ap-card-t))) 56%, rgba(255,255,255,calc(.14 * var(--ap-card-t))) 80%, rgba(255,255,255,calc(.30 * var(--ap-card-t))) 100%);
  opacity:calc(.58 + .32 * var(--ap-card-t));
  transition:opacity .18s ease;
}
.ap-outline[data-style="glass"] > *{position:relative;z-index:1}
/* Focus ring (WCAG C40) */
.ap-outline[data-style="glass"]:focus-visible{
  outline:2px solid #fff;outline-offset:2px;
  box-shadow:0 0 0 5px rgba(37,99,235,.9), 0 0 10px rgba(37,99,235,.3);
}
/* Light theme outline glass — composer-matched */
body:not([data-ds-dark-theme]) .ap-outline[data-style="glass"]{
  color:rgba(20,28,44,.96);
  background:
    radial-gradient(120% 90% at 14% -12%, rgba(255,255,255,calc(.24 * var(--ap-card-t))), rgba(255,255,255,0) 58%),
    radial-gradient(90% 70% at 100% 0%, rgba(150,200,255,calc(.14 * var(--ap-card-t))), rgba(150,200,255,0) 66%),
    linear-gradient(180deg, rgba(255,255,255,calc(.16 * var(--ap-card-t))) 0%, rgba(255,255,255,calc(.06 * var(--ap-card-t))) 46%, rgba(255,255,255,calc(.11 * var(--ap-card-t))) 100%),
    linear-gradient(180deg, rgba(250,250,252,calc(.34 * var(--ap-card-t))) 0%, rgba(244,245,248,calc(.42 * var(--ap-card-t))) 100%) !important;
  -webkit-backdrop-filter:blur(calc(24px * var(--ap-card-t))) saturate(calc(1 + .80 * var(--ap-card-t))) !important;
  backdrop-filter:blur(calc(24px * var(--ap-card-t))) saturate(calc(1 + .80 * var(--ap-card-t))) !important;
  /* Even-floating shadows (light) */
  box-shadow:
    inset 0 1.5px 0 rgba(255,255,255,calc(.95 * var(--ap-card-t))),
    inset 0 0 0 1px rgba(255,255,255,calc(.55 * var(--ap-card-t))),
    inset 0 -1px 0 rgba(255,255,255,calc(.60 * var(--ap-card-t))),
    inset 0 -12px 20px -16px rgba(255,255,255,calc(.30 * var(--ap-card-t))),
    inset 0 0 30px rgba(255,255,255,calc(.18 * var(--ap-card-t))),
    inset 0 22px 32px -24px rgba(255,255,255,calc(.55 * var(--ap-card-t))),
    0 0 10px rgba(15,23,42,calc(.05 * var(--ap-card-t))),
    0 0 4px rgba(15,23,42,calc(.14 * var(--ap-card-t))),
    0 6px 18px -6px rgba(15,23,42,calc(.24 * var(--ap-card-t)));
}
/* Light theme outline rim */
body:not([data-ds-dark-theme]) .ap-outline[data-style="glass"]::before{
  background:
    radial-gradient(70% 120% at 16% -20%, rgba(255,255,255,calc(1 * var(--ap-card-t))), rgba(255,255,255,0) 46%),
    linear-gradient(180deg, rgba(255,255,255,calc(.95 * var(--ap-card-t))) 0%, rgba(255,255,255,calc(.55 * var(--ap-card-t))) 22%, rgba(255,255,255,calc(.20 * var(--ap-card-t))) 56%, rgba(255,255,255,calc(.45 * var(--ap-card-t))) 80%, rgba(255,255,255,calc(.82 * var(--ap-card-t))) 100%);
}

/* Card contents */
/* The question row is an ordinary .ap-outlineItem that carries data-role="question"
   — it shares the answer entries' render path exactly, so it cannot paint
   differently. This rule only adds the tinted plate; it sets no text properties.
   The .ap-outline prefix raises specificity above the later .ap-outlineItem
   rules (which reset background to transparent), so the plate survives. */
/* The plate colour must follow the INK, not just the theme: a dark slab under
   dark text (or a pale slab under white text) erases the row. A neutral grey
   reads as a soft inset band on the lens; pure black at high alpha looked like
   a dirty patch sitting on the glass, so the default stays translucent grey. */
.ap-outline .ap-outlineItem[data-role="question"]{
  background:linear-gradient(180deg,rgba(255,255,255,calc(.18 * var(--ap-question-t))),rgba(255,255,255,calc(.06 * var(--ap-question-t))) 100%);
  border-radius:9px;
  padding:9px 11px;
  margin-bottom:10px;
  --ap-question-t:calc(var(--ap-question-alpha,40) / 100);
  -webkit-backdrop-filter:blur(calc(8px * var(--ap-question-t))) saturate(calc(1 + .4 * var(--ap-question-t)));
  backdrop-filter:blur(calc(8px * var(--ap-question-t))) saturate(calc(1 + .4 * var(--ap-question-t)));
  box-shadow:inset 0 1px 0 rgba(255,255,255,calc(.22 * var(--ap-question-t))),inset 0 -1px 0 rgba(255,255,255,calc(.08 * var(--ap-question-t))),inset 0 0 0 .5px rgba(255,255,255,calc(.12 * var(--ap-question-t)));
}
.ap-outline .ap-outlineItem[data-role="question"]:hover,
.ap-outline .ap-outlineItem[data-role="question"]:focus-visible{
  outline:none;
}
/* Light theme with auto ink (dark text) — deepen toward navy, never black. */
body:not([data-ds-dark-theme]) .ap-outline[data-text-color="auto"] .ap-outlineItem[data-role="question"]{
  background:transparent;
  box-shadow:none;
}
/* Forced dark ink in any theme — the plate must stay pale. */
.ap-outline[data-text-color="dark"] .ap-outlineItem[data-role="question"]{
  background:transparent;
  box-shadow:none;
}
/* The question may wrap to two lines. This is a plain max-height clamp on a
   normal block — NOT display:-webkit-box + -webkit-line-clamp, which rendered a
   painted-but-wordless row inside this backdrop-filter lens.
   The question is deliberately LARGER and BOLDER than the answer entries so the
   card reads top-down: question first, outline under it. */
.ap-outline .ap-outlineItem[data-role="question"] .ap-outlineText{
  white-space:normal;
  overflow:hidden;
  max-height:2.85em;
  line-height:1.42;
  font-size:16px;
  font-weight:700;
  letter-spacing:.005em;
  opacity:1;
}
.ap-outlineList{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:2px}
.ap-outlineItem{width:100%;text-align:left;cursor:pointer;background:transparent;border:none;border-radius:8px;padding:6px 8px;color:inherit;font:inherit;display:flex;align-items:baseline;gap:8px}
/* Rows answer the pointer themselves. Dark glass: a LIGHT plate + light halo
   lifts the row. Light glass: a DARK plate + dark shadow presses it in. The
   card never repaints, so a click can no longer wash the whole window white. */
/* The per-row hover plate is gone: one shared glass capsule (see
   .ap-outlineCapsule below) marks the active row and glides between rows.
   Rows only keep the press squash. */
.ap-outlineItem{transition:transform .12s ease}
.ap-outlineItem:focus-visible{outline:none}
.ap-outlineItem:active{transform:scale(.985)}
.ap-outlineItem[data-level="1"]{font-weight:600;padding-left:8px}
.ap-outlineItem[data-level="2"]{padding-left:14px}
.ap-outlineItem[data-level="3"]{padding-left:20px}
.ap-outlineItem[data-level="4"]{padding-left:26px}
.ap-outlineItem[data-level="5"]{padding-left:32px}
.ap-outlineItem[data-level="6"]{padding-left:38px}
.ap-outlineMark{opacity:.55;font-size:11px;flex:none;font-variant-numeric:tabular-nums;min-width:16px}
.ap-outlineText{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;min-width:0}
/* Answer rows carry a bold middot so each entry starts with a clear mark; the
   dot is a real element (not a text prefix) so it stays crisp and never becomes
   part of the truncated label. */
.ap-outlineItem[data-role="entry"] .ap-outlineDot{
  flex:none;font-weight:900;font-size:13px;line-height:1;
  opacity:.85;
}
.ap-outlineEmpty{padding:8px 6px;opacity:.62;font-size:12px}

/* ── the sliding selection capsule ───────────────────────────────────────
   ONE absolutely positioned box behind the rows. Its translateY and height
   are driven by a spring in makeOutlineCapsule(); while it travels it
   stretches along the direction of motion (scaleY) and settles back to 1:1
   with a small elastic overshoot. The thin rim highlight is the first inset
   shadow: a 0.5px bright ring that reads as the bevel of a glass pill. */
.ap-outlineList{position:relative}
.ap-outlineList > li{position:relative;z-index:1}
/* Liquid Glass (0.8.2): a clear pane instead of a frosted plate.  The page
   behind stays readable through it — only a 2.5px softening, no white fog.
   Thickness comes from the hairline rim (::before: bright along the top,
   dimmer at the bottom, with a whisper of cool/warm dispersion) plus a soft
   inner bevel. */
/* Sliding selection capsule — 0.8.80: matches the composer input's liquid glass.
   --ap-cap-t dial (0..1) from --ap-capsule-alpha setting controls intensity. */
.ap-outlineCapsule{
  --ap-cap-t:calc(var(--ap-capsule-alpha,55) / 100);
  position:absolute;left:0;top:0;width:100%;height:0;
  box-sizing:border-box;border-radius:var(--ap-cap-radius);
  pointer-events:none;z-index:0;
  opacity:0;
  overflow:hidden;
  /* Composer dark bg: specular wash + cool radial + body gradient + dark base */
  background:var(--ap-cap-bg,
    radial-gradient(120% 90% at 14% -12%, rgba(255,255,255,calc((.026 + .018 * var(--ap-cap-t)) * var(--ap-cap-t))), rgba(255,255,255,0) 58%),
    radial-gradient(90% 70% at 100% 0%, rgba(150,200,255,calc(.028 * var(--ap-cap-t))), rgba(150,200,255,0) 66%),
    linear-gradient(180deg, rgba(255,255,255,calc(.012 * var(--ap-cap-t))) 0%, rgba(255,255,255,calc(.002 * var(--ap-cap-t))) 46%, rgba(255,255,255,calc(.008 * var(--ap-cap-t))) 100%),
    linear-gradient(180deg, rgba(43,44,48,calc(.34 * var(--ap-cap-t))) 0%, rgba(37,38,42,calc(.42 * var(--ap-cap-t))) 100%));
  /* Composer-matched backdrop-filter with 6px floor */
  --ap-cap-blur:24px;
  --ap-cap-saturate:180%;
  --ap-cap-brightness:1.04;
  -webkit-backdrop-filter:blur(calc(max(6px, var(--ap-cap-blur) * var(--ap-cap-t)))) saturate(calc(1 + (var(--ap-cap-saturate) - 1) * var(--ap-cap-t))) brightness(calc(var(--ap-cap-brightness) + (1 - var(--ap-cap-brightness)) * (1 - var(--ap-cap-t))));
  backdrop-filter:blur(calc(max(6px, var(--ap-cap-blur) * var(--ap-cap-t)))) saturate(calc(1 + (var(--ap-cap-saturate) - 1) * var(--ap-cap-t))) brightness(calc(var(--ap-cap-brightness) + (1 - var(--ap-cap-brightness)) * (1 - var(--ap-cap-t))));
  /* Even-floating shadows */
  box-shadow:var(--ap-cap-shadows,
    inset 0 1.5px 0 rgba(255,255,255,calc(.46 * var(--ap-cap-t))),
    inset 0 0 0 1px rgba(255,255,255,calc(.06 * var(--ap-cap-t))),
    inset 0 -1px 0 rgba(255,255,255,calc(.18 * var(--ap-cap-t))),
    inset 0 -8px 14px -10px rgba(255,255,255,calc(.16 * var(--ap-cap-t))),
    inset 0 0 20px rgba(255,255,255,calc(.032 * var(--ap-cap-t))),
    inset 0 14px 22px -16px rgba(255,255,255,calc(.24 * var(--ap-cap-t))),
    0 0 8px rgba(255,255,255,calc(.08 * var(--ap-cap-t))),
    0 0 3px rgba(0,0,0,calc(.24 * var(--ap-cap-t))),
    0 4px 12px -4px rgba(0,0,0,calc(.36 * var(--ap-cap-t))));
  transition:opacity .14s ease;
  will-change:transform,height;
}
/* Capsule rim — 0.8.80: composer-matched gradient border */
.ap-outlineCapsule::before{
  content:"";position:absolute;inset:0;border-radius:inherit;box-sizing:border-box;
  pointer-events:none;padding:1px;
  -webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);
  -webkit-mask-composite:xor;
  mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);
  mask-composite:exclude;
  background:
    radial-gradient(70% 120% at 16% -20%, rgba(255,255,255,calc(.85 * var(--ap-cap-t))), rgba(255,255,255,0) 46%),
    linear-gradient(180deg, rgba(255,255,255,calc(.58 * var(--ap-cap-t))) 0%, rgba(255,255,255,calc(.18 * var(--ap-cap-t))) 22%, rgba(255,255,255,calc(.05 * var(--ap-cap-t))) 56%, rgba(255,255,255,calc(.14 * var(--ap-cap-t))) 80%, rgba(255,255,255,calc(.30 * var(--ap-cap-t))) 100%);
}
/* Light theme capsule — 0.8.79: matches the composer input's liquid glass.
   Uses white-based gradients + strong backdrop-filter for real glass refraction
   on white surfaces, instead of the old grey-tinted fills that looked like a
   solid grey overlay at high alpha and vanished at low alpha. */
body:not([data-ds-dark-theme]) .ap-outlineCapsule{
  --ap-cap-bg:
    radial-gradient(120% 90% at 14% -12%, rgba(255,255,255,calc(.24 * var(--ap-cap-t))), rgba(255,255,255,0) 58%),
    radial-gradient(90% 70% at 100% 0%, rgba(150,200,255,calc(.14 * var(--ap-cap-t))), rgba(150,200,255,0) 66%),
    linear-gradient(180deg, rgba(255,255,255,calc(.16 * var(--ap-cap-t))) 0%, rgba(255,255,255,calc(.06 * var(--ap-cap-t))) 46%, rgba(255,255,255,calc(.11 * var(--ap-cap-t))) 100%),
    linear-gradient(180deg, rgba(250,250,252,calc(.34 * var(--ap-cap-t))) 0%, rgba(244,245,248,calc(.42 * var(--ap-cap-t))) 100%);
  /* Composer-matched backdrop-filter: stronger blur + saturation for real refraction */
  --ap-cap-blur:24px;
  --ap-cap-saturate:180%;
  --ap-cap-brightness:1.04;
  --ap-cap-shadows:
    inset 0 1.5px 0 rgba(255,255,255,calc(.95 * var(--ap-cap-t))),
    inset 0 0 0 1px rgba(255,255,255,calc(.55 * var(--ap-cap-t))),
    inset 0 -1px 0 rgba(255,255,255,calc(.60 * var(--ap-cap-t))),
    inset 0 -8px 14px -10px rgba(255,255,255,calc(.30 * var(--ap-cap-t))),
    inset 0 0 20px rgba(255,255,255,calc(.18 * var(--ap-cap-t))),
    inset 0 14px 22px -16px rgba(255,255,255,calc(.55 * var(--ap-cap-t))),
    0 0 8px rgba(15,23,42,calc(.06 * var(--ap-cap-t))),
    0 0 3px rgba(15,23,42,calc(.16 * var(--ap-cap-t))),
    0 4px 12px -4px rgba(15,23,42,calc(.22 * var(--ap-cap-t)));
}
/* Light theme capsule rim — composer-matched gradient border */
body:not([data-ds-dark-theme]) .ap-outlineCapsule::before{
  background:
    radial-gradient(70% 120% at 16% -20%, rgba(255,255,255,calc(1 * var(--ap-cap-t))), rgba(255,255,255,0) 46%),
    linear-gradient(180deg, rgba(255,255,255,calc(.95 * var(--ap-cap-t))) 0%, rgba(255,255,255,calc(.55 * var(--ap-cap-t))) 22%, rgba(255,255,255,calc(.20 * var(--ap-cap-t))) 56%, rgba(255,255,255,calc(.45 * var(--ap-cap-t))) 80%, rgba(255,255,255,calc(.82 * var(--ap-cap-t))) 100%);
}

/* ── sidebar session capsule ───────────────────────────────────────────
   Same liquid-glass pill as the outline capsule, on the workspace sidebar
   session rows. The host paints its own hover / selected flat background on
   those rows; neutralise it so the moving capsule is the only highlight. */
[data-ap-sidecapsule]{position:relative}
[data-ap-sidecapsule] [data-row-key^="session:"],
[data-ap-sidecapsule] [data-row-key^="workspace:"]{
  position:relative;z-index:1;
}
/* While the capsule sits on a row, that row paints no flat background of its own. */
[data-ap-sidecapsule] [data-row-key^="workspace:"],
[data-ap-sidecapsule] [data-row-key^="session:"]:not([aria-selected="true"]){
  background-color:transparent!important;
}
/* The capsule has left the active session for another row: the active row gets
   the host's own selected highlight (its "default shadow") back. While the
   capsule rests on it, or the pointer is outside the tree, it stays transparent. */
[data-ap-sidecapsule]:not([data-ap-capaway]) [data-row-key^="session:"][aria-selected="true"]{
  background-color:transparent!important;
}
@property --ap-cap-k{syntax:"<number>";inherits:false;initial-value:1}
[data-ap-sidecapsule] .ap-sideCapsule,
[data-ap-setnav] .ap-sideCapsule,
[data-ap-panelcapsule] .ap-sideCapsule{
  border-radius:12px;
  left:3px;width:calc(100% - 6px);
  /* Leaving the tree: the lens collapses toward its centre while it fades.
     The active session gets it back with a springy grow (see .ap-sideOut).
     k rides inside the same transform string as the spring translate, so the
     shrink is around the capsule centre instead of scaling the translate. */
  transition:opacity .16s ease, --ap-cap-k .26s cubic-bezier(.34,1.56,.64,1);
}
[data-ap-sidecapsule] .ap-sideCapsule.ap-sideOut,
[data-ap-setnav] .ap-sideCapsule.ap-sideOut,
[data-ap-panelcapsule] .ap-sideCapsule.ap-sideOut{
  --ap-cap-k:.7;
  transition:opacity .16s ease, --ap-cap-k .16s cubic-bezier(.4,0,.2,1);
}
@media (prefers-reduced-motion: reduce){
  [data-ap-sidecapsule] .ap-sideCapsule,
  [data-ap-sidecapsule] .ap-sideCapsule.ap-sideOut,
  [data-ap-setnav] .ap-sideCapsule,
  [data-ap-setnav] .ap-sideCapsule.ap-sideOut,
  [data-ap-panelcapsule] .ap-sideCapsule,
  [data-ap-panelcapsule] .ap-sideCapsule.ap-sideOut{transition:none; --ap-cap-k:1}
}

/* ── settings dialog left-nav capsule ──────────────────────────────────
   The section list inside the settings dialog wears the same roving glass
   capsule. The host paints its own active (rgb 67,69,74) and hover
   (rgba 255,255,255,.08) flat backgrounds on these buttons; neutralise them
   while the capsule is on that row. When the capsule chases another row the
   active button gets the host's own selected background back (setaway). */
[data-ap-setnav]{position:relative}
[data-ap-setnav] > button{position:relative;z-index:1}
[data-ap-setnav] > button:not([aria-current="true"]){
  background-color:transparent!important;
}
[data-ap-setnav]:not([data-ap-setaway]) > button[aria-current="true"]{
  background-color:transparent!important;
}
/* 3px inset, same as the sidebar: leaves room for the .ap-sideOut grow
   overshoot (peak k≈1.029 → 187.34px < 188). Without it the clip layer
   cut both side edges while the capsule reappeared on the active item. */
[data-ap-setnav] .ap-sideCapsule{left:3px;width:calc(100% - 6px)}
/* The spring scales the capsule past the list box while chasing the last row
   (and overshoots sideways on the way back). The nav list is overflow-y:auto,
   so that overflow flashes a scrollbar. A clipped, absolutely positioned
   layer keeps the transform out of the scrollable overflow without touching
   the animation. */
[data-ap-setnav] .ap-setClip{position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:0}

/* ── sidebar global-panel capsule ───────────────────────────────────────
   The panel list above the workspace tree (插件 / 插件市场 / … / 更多) wears
   the same glass capsule, linked with the tree capsule: whichever list the
   pointer is in owns the capsule, the other list falls back to the host's
   own highlight. "Active" is the button[aria-current] entry; the host paints
   its selected/hover backgrounds on the entry wrapper (div) and on the 更多
   button, so those are neutralised while the capsule is on that row. */
[data-ap-panelcapsule]{position:relative}
[data-ap-panelcapsule] > :not(.ap-sideCapsule){position:relative;z-index:1}
[data-ap-panelcapsule] > :not(.ap-sideCapsule):not([data-ap-panelon]){
  background-color:transparent!important;
}
[data-ap-panelcapsule]:not([data-ap-panelaway]) > :not(.ap-sideCapsule)[data-ap-panelon]{
  background-color:transparent!important;
}
[data-ap-panelcapsule] button:not([aria-expanded="true"]){
  background-color:transparent!important;
}
[data-ap-panelcapsule] .ap-sideCapsule{left:3px;width:calc(100% - 6px)}


/* ── DSH default-UI capsule skin ─────────────────────────────────────────
   One switch (html[data-ap-uiskin]) re-skins every other clickable button of
   the default DSH shell with the same liquid-glass plate. It only lights up
   on states the host already has: :hover / :active and the attributes DSH
   itself writes (aria-expanded / aria-pressed / aria-selected / data-active
   ...). No new state is invented and no handler is touched — off removes the
   attribute and every control falls back to its stock style. Geometry stays
   the button's own: the capsule takes the control's size and border radius. */
html[data-ap-uiskin]{
  --ap-ui-plate:linear-gradient(135deg, rgba(255,255,255,.24), rgba(255,255,255,.07) 62%);
  --ap-ui-shadow:inset 0 0 0 .5px rgba(255,255,255,.66), inset 0 1px 0 rgba(255,255,255,.58), inset 0 0 12px rgba(255,255,255,.10), 0 2px 10px rgba(0,0,0,.24);
}
html[data-ap-uiskin] body:not([data-ds-dark-theme]){
  --ap-ui-plate:linear-gradient(135deg, rgba(255,255,255,.80), rgba(255,255,255,.42) 62%);
  --ap-ui-shadow:inset 0 0 0 .5px rgba(255,255,255,.98), inset 0 1px 0 rgba(255,255,255,.95), inset 0 0 12px rgba(255,255,255,.30), 0 2px 10px rgba(15,23,42,.14);
}
/* The old one-shot hover plate on the “更多会话视图” button is gone (0.8.12):
   that button uses the roving account-style plate below, same as the other
   composer / title-bar controls. */

/* Bottom-left account button (user area) and the 新会话 button — the same glass
   plate as the capsules while the pointer is on it, plus the same press feedback on
   click (makeCapsulePress sets --ap-press-x/y on the plate). The plate is a
   child of the button and only shows in the [data-ap-acglass] state: when
   the account menu opens and the pointer travels into it, pointerleave drops
   the state, the plate fades and the button is back to the stock DSH look —
   the menu's own roving capsule (createMenuCapsules) carries the glass. */
button[aria-label="账号菜单"],button.kB3qhq_newSession,button[data-sidebar-toggle="true"],button[data-sidebar-opener],button.xoYuoq_iconButton,button[data-dockkit-add-tab],button[data-dockkit-split-button],button[data-sidebar-right-mode="fullscreen"],button[data-sidebar-right-toggle="true"]{position:relative}
button[aria-label="账号菜单"] > span,button.kB3qhq_newSession > span,button[data-sidebar-toggle="true"] > span,button[data-sidebar-opener] > span,button.xoYuoq_iconButton > span,button[data-dockkit-add-tab] > span,button[data-dockkit-split-button] > span,button[data-sidebar-right-mode="fullscreen"] > span,button[data-sidebar-right-toggle="true"] > span{position:relative;z-index:1}
/* the sidebar toggle has a bare <svg> child (no <span> wrapper) — keep it above the plate */
button[data-sidebar-toggle="true"] > svg,button[data-sidebar-opener] > svg,button.xoYuoq_iconButton > svg,button[data-dockkit-add-tab] > svg,button[data-dockkit-split-button] > svg,button[data-sidebar-right-mode="fullscreen"] > svg,button[data-sidebar-right-toggle="true"] > svg{position:relative;z-index:1}
button[aria-label="账号菜单"] > .ap-accountCapsule,button.kB3qhq_newSession > .ap-accountCapsule,button[data-sidebar-toggle="true"] > .ap-accountCapsule,button[data-sidebar-opener] > .ap-accountCapsule,button.xoYuoq_iconButton > .ap-accountCapsule,button[data-dockkit-add-tab] > .ap-accountCapsule,button[data-dockkit-split-button] > .ap-accountCapsule,button[data-sidebar-right-mode="fullscreen"] > .ap-accountCapsule,button[data-sidebar-right-toggle="true"] > .ap-accountCapsule{
  left:0;top:0;width:100%;height:100%;border-radius:12px;
  transform:scale(var(--ap-press-x,1),var(--ap-press-y,1));
  opacity:0;
}
button[aria-label="账号菜单"][data-ap-acglass] > .ap-accountCapsule,button.kB3qhq_newSession[data-ap-acglass] > .ap-accountCapsule,button[data-sidebar-toggle="true"][data-ap-acglass] > .ap-accountCapsule,button[data-sidebar-opener][data-ap-acglass] > .ap-accountCapsule,button.xoYuoq_iconButton[data-ap-acglass] > .ap-accountCapsule,button[data-dockkit-add-tab][data-ap-acglass] > .ap-accountCapsule,button[data-dockkit-split-button][data-ap-acglass] > .ap-accountCapsule,button[data-sidebar-right-mode="fullscreen"][data-ap-acglass] > .ap-accountCapsule,button[data-sidebar-right-toggle="true"][data-ap-acglass] > .ap-accountCapsule{opacity:1}
html[data-ap-uiskin] button[aria-label="账号菜单"][data-ap-acglass],html[data-ap-uiskin] button.kB3qhq_newSession[data-ap-acglass],html[data-ap-uiskin] button[data-sidebar-toggle="true"][data-ap-acglass],html[data-ap-uiskin] button[data-sidebar-opener][data-ap-acglass],html[data-ap-uiskin] button.xoYuoq_iconButton[data-ap-acglass],html[data-ap-uiskin] button[data-dockkit-add-tab][data-ap-acglass], html[data-ap-uiskin] button[data-dockkit-split-button][data-ap-acglass], html[data-ap-uiskin] button[data-sidebar-right-mode="fullscreen"][data-ap-acglass], html[data-ap-uiskin] button[data-sidebar-right-toggle="true"][data-ap-acglass]{background-color:transparent!important}
/* the 新会话 button has a 1px border — the plate covers the border box */
button.kB3qhq_newSession > .ap-accountCapsule{left:-1px;top:-1px;width:calc(100% + 2px);height:calc(100% + 2px)}
/* the sidebar toggle follows the button's own radius (28x28/8px open, 36x36/12px collapsed) */
button[data-sidebar-toggle="true"] > .ap-accountCapsule,button[data-sidebar-opener] > .ap-accountCapsule,button.xoYuoq_iconButton > .ap-accountCapsule,button[data-dockkit-add-tab] > .ap-accountCapsule,button[data-dockkit-split-button] > .ap-accountCapsule,button[data-sidebar-right-mode="fullscreen"] > .ap-accountCapsule,button[data-sidebar-right-toggle="true"] > .ap-accountCapsule{border-radius:inherit}
/* the 新会话 button clips (overflow:hidden) — lift the clip while the glass is up so the press rebound is not cut */
button.kB3qhq_newSession[data-ap-acglass]{overflow:visible}

/* Composer and title-bar controls (0.8.12): the add / permission / model /
   voice / send buttons, plus 更多会话视图, 显示会话面板, 展开底部面板 and 更多操作.
   Same hover glass + press feedback as the account button. These are
   position:static and their children are a mix of direct svg / span nodes
   (some absolutely positioned), so instead of lifting every child the button
   gets a local stacking context and the plate sits at z-index:-1 — above the
   button's own background, below its icon / label. */
:is(button.JZLxKW_add,button.SJRB_q_trigger,button.htuFrW_trigger,button.pn0E2q_trigger,button.JZLxKW_primary,button.kiGsTW_viewsMore,button[data-session-panel-toggle],button[data-dsh-bottom-toggle],button[data-context-menu-trigger][aria-label="更多操作"],button.pn0E2q_roundButton,button[aria-label="视图选项"],button[aria-label="添加工作区"],button[data-sidebar-right-expand],button.Kjh-qa_searchButton,button.Kjh-qa_clearButton){position:relative;isolation:isolate}
:is(button.JZLxKW_add,button.SJRB_q_trigger,button.htuFrW_trigger,button.pn0E2q_trigger,button.JZLxKW_primary,button.kiGsTW_viewsMore,button[data-session-panel-toggle],button[data-dsh-bottom-toggle],button[data-context-menu-trigger][aria-label="更多操作"],button.pn0E2q_roundButton,button[aria-label="视图选项"],button[aria-label="添加工作区"],button[data-sidebar-right-expand],button.Kjh-qa_searchButton,button.Kjh-qa_clearButton) > .ap-accountCapsule{
  left:0;top:0;width:100%;height:100%;border-radius:inherit;corner-shape:inherit;z-index:-1;
  transform:scale(var(--ap-press-x,1),var(--ap-press-y,1));
  opacity:0;
}
:is(button.JZLxKW_add,button.SJRB_q_trigger,button.htuFrW_trigger,button.pn0E2q_trigger,button.JZLxKW_primary,button.kiGsTW_viewsMore,button[data-session-panel-toggle],button[data-dsh-bottom-toggle],button[data-context-menu-trigger][aria-label="更多操作"],button.pn0E2q_roundButton,button[aria-label="视图选项"],button[aria-label="添加工作区"],button[data-sidebar-right-expand],button.Kjh-qa_searchButton,button.Kjh-qa_clearButton)[data-ap-acglass] > .ap-accountCapsule{opacity:1}
html[data-ap-uiskin] :is(button.JZLxKW_add,button.SJRB_q_trigger,button.htuFrW_trigger,button.pn0E2q_trigger,button.JZLxKW_primary,button.kiGsTW_viewsMore,button[data-session-panel-toggle],button[data-dsh-bottom-toggle],button[data-context-menu-trigger][aria-label="更多操作"],button.pn0E2q_roundButton,button[aria-label="视图选项"],button[aria-label="添加工作区"],button[data-sidebar-right-expand],button.Kjh-qa_searchButton,button.Kjh-qa_clearButton)[data-ap-acglass]{background-color:transparent!important}

/* ── liquid-glass surfaces (0.8.18) ───────────────────────────────────────
   The two big flat surfaces of the shell get the same clear glass the
   capsules wear while the uiCapsule switch is on: the left sidebar column
   (on macOS a frosted native-vibrancy wash, elsewhere a flat fill) and the
   composer card (normally a flat grey --dsw-specific-input-major). Only
   background / backdrop-filter / inset bevel are touched — no layout, no
   size, no text colour. Light theme gets a brighter plate. */
/* Sidebar Surface — token-driven glass surface */
html[data-ap-uiskin][data-platform="darwin"] .PIRFFq_frame .PIRFFq_sidebarCol,
html[data-ap-uiskin] .PIRFFq_frame .PIRFFq_sidebarCol{
  background:var(--ap-surface-bg,
    radial-gradient(130% 55% at 8% 0%, rgba(255,255,255,.016), rgba(255,255,255,0) 62%),
    linear-gradient(180deg, rgba(255,255,255,.008) 0%, rgba(255,255,255,.001) 46%, rgba(255,255,255,.004) 100%));
  -webkit-backdrop-filter:blur(var(--ap-surface-blur, 24px)) saturate(var(--ap-surface-sat, 190%));
  backdrop-filter:blur(var(--ap-surface-blur, 24px)) saturate(var(--ap-surface-sat, 190%));
  box-shadow:var(--ap-surface-shadows,
    inset 0 1.5px 0 rgba(255,255,255,.32),
    inset -1px 0 0 rgba(255,255,255,.16),
    inset 1px 0 0 rgba(255,255,255,.08),
    inset 0 -1px 0 rgba(255,255,255,.10),
    inset 0 -16px 24px -20px rgba(255,255,255,.14),
    inset 0 0 30px rgba(255,255,255,.018),
    inset 0 22px 32px -24px rgba(255,255,255,.18),
    1px 0 0 rgba(0,0,0,.22),
    2px 0 18px -10px rgba(0,0,0,.38));
}
/* ── composer liquid glass v2 (0.8.25) ───────────────────────────────────
   Layered like a pane of thick glass instead of a single blurred
   rectangle: a top-left specular wash, a cool secondary radial, a vertical
   body gradient, a true 1px gradient rim (::before, masked border), an
   inset top bevel + bottom bounce light, and a soft outer thickness shadow.
   State is driven by registered custom properties so the change eases
   naturally without trying to interpolate gradient strings:
     --ap-card-hi     hover         0→1  brighter edge / top wash
     --ap-card-focus  focus-within  0→1  1.5px ring + 4px halo + soft glow
     --ap-card-press  active        0→1  outer shadow tightens slightly
     --ap-card-err    aria-invalid  0→1  clear error ring + tinted rim
   Text colour, placeholder and caret are never touched by this block. */
@property --ap-card-hi{syntax:"<number>";inherits:true;initial-value:0}
@property --ap-card-focus{syntax:"<number>";inherits:true;initial-value:0}
@property --ap-card-press{syntax:"<number>";inherits:true;initial-value:0}
@property --ap-card-err{syntax:"<number>";inherits:true;initial-value:0}
@property --ap-card-rainbow{syntax:"<number>";inherits:true;initial-value:0}
/* 0.8.96: Siri-style rainbow border angle for composer focus (0.8.98 simplified:
   no freeze/pause logic — DSH keeps focus on the composer after send). */
@property --ap-rainbow-angle{syntax:"<angle>";inherits:false;initial-value:0deg}
@keyframes ap-rainbow-spin{to{--ap-rainbow-angle:360deg}}
/* 0.8.45: DSH's composer seat paints an opaque fade behind the composer
   (linear-gradient(transparent 0, bg-base 36px)). It is drawn behind our
   glass card, so the backdrop-filter had nothing but a flat slab to sample —
   the composer still read as an opaque plate. Make the seat transparent over
   the card area (so the chat text behind is what the glass blurs) and keep
   only the bottom strip (dock + padding ≈ 30px) masked. calc keeps the mask
   aligned when the composer grows. */
html[data-ap-uiskin] [data-composer-seat]{
  background-image:linear-gradient(180deg, rgba(0,0,0,0) 0, rgba(0,0,0,0) calc(100% - 30px), var(--dsw-alias-bg-base) 100%)!important;
}
/* Composer Glass v2 — token-driven with state custom properties */
html[data-ap-uiskin] .JZLxKW_card{
  --ap-card-hi:0;--ap-card-focus:0;--ap-card-rainbow:0;--ap-card-press:0;--ap-card-err:0;
  position:relative;
  background:var(--ap-composer-bg,
    radial-gradient(120% 90% at 14% -12%, rgba(255,255,255,calc(.026 + .018 * var(--ap-card-hi))), rgba(255,255,255,0) 58%),
    radial-gradient(90% 70% at 100% 0%, rgba(150,200,255,.028), rgba(150,200,255,0) 66%),
    linear-gradient(180deg, rgba(255,255,255,.012) 0%, rgba(255,255,255,.002) 46%, rgba(255,255,255,.008) 100%),
    linear-gradient(180deg, rgba(43,44,48,.34) 0%, rgba(37,38,42,.42) 100%));
  -webkit-backdrop-filter:blur(var(--ap-composer-blur, 24px)) saturate(var(--ap-composer-sat, 180%));
  backdrop-filter:blur(var(--ap-composer-blur, 24px)) saturate(var(--ap-composer-sat, 180%));
  box-shadow:var(--ap-composer-shadows,
    inset 0 1.5px 0 rgba(255,255,255,.46),
    inset 0 0 0 1px rgba(255,255,255,.06),
    inset 0 -1px 0 rgba(255,255,255,.18),
    inset 0 -12px 20px -16px rgba(255,255,255,.16),
    inset 0 0 30px rgba(255,255,255,.032),
    inset 0 22px 32px -24px rgba(255,255,255,.24),
    0 0 10px rgba(255,255,255,.06),
    0 0 4px rgba(0,0,0,.22),
    0 6px 18px -6px rgba(0,0,0,calc(.38 - .10 * var(--ap-card-press))),
    0 0 0 1.5px rgba(122,170,255,calc(.85 * var(--ap-card-focus))),
    0 0 0 4px rgba(122,170,255,calc(.14 * var(--ap-card-focus))),
    0 0 26px 2px rgba(122,170,255,calc(.20 * var(--ap-card-focus))),
    0 0 0 1.5px rgba(242,90,90,calc(.85 * var(--ap-card-err))),
    0 0 0 4px rgba(242,90,90,calc(.14 * var(--ap-card-err))),
    0 0 24px 2px rgba(242,90,90,calc(.18 * var(--ap-card-err))));
  transition:--ap-card-hi .18s ease,--ap-card-focus .2s ease,--ap-card-rainbow .22s ease,--ap-card-press .12s ease;
}
/* Composer rim — token-driven gradient border. 0.8.99: the Siri rainbow ring
   lives on ::before as a conic-gradient layer whose alpha follows
   --ap-card-rainbow, so the blue ring (--ap-card-focus) and the rainbow can be
   toggled independently. ::after is now a blurred conic aura around all four
   sides of the composer. */
html[data-ap-uiskin] .JZLxKW_card::before{
  content:"";position:absolute;inset:0;box-sizing:border-box;border-radius:inherit;
  padding:1px;pointer-events:none;z-index:3;
  -webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);
  -webkit-mask-composite:xor;
  mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);
  mask-composite:exclude;
  background:
    conic-gradient(from var(--ap-rainbow-angle),
      color-mix(in srgb,#ff6b6b calc(var(--ap-card-rainbow) * 100%),transparent),
      color-mix(in srgb,#feca57 calc(var(--ap-card-rainbow) * 100%),transparent),
      color-mix(in srgb,#48dbfb calc(var(--ap-card-rainbow) * 100%),transparent),
      color-mix(in srgb,#ff9ff3 calc(var(--ap-card-rainbow) * 100%),transparent),
      color-mix(in srgb,#54a0ff calc(var(--ap-card-rainbow) * 100%),transparent),
      color-mix(in srgb,#5f27cd calc(var(--ap-card-rainbow) * 100%),transparent),
      color-mix(in srgb,#ff6b6b calc(var(--ap-card-rainbow) * 100%),transparent)),
    var(--ap-composer-rim,
      radial-gradient(70% 120% at 16% -20%, rgba(255,255,255,.85), rgba(255,255,255,0) 46%),
      linear-gradient(180deg, rgba(255,255,255,.58) 0%, rgba(255,255,255,.18) 22%, rgba(255,255,255,.05) 56%, rgba(255,255,255,.14) 80%, rgba(255,255,255,.30) 100%));
  opacity:calc(.58 + .32 * var(--ap-card-hi));
  transition:opacity .18s ease;
  animation:ap-rainbow-spin 3s linear infinite;
}
/* Siri rainbow aura — a blurred conic ring just outside the composer edge so
   the coloured light bleeds out on all four sides. Alpha follows
   --ap-card-rainbow (the independent rainbow switch). */
html[data-ap-uiskin] .JZLxKW_card::after{
  content:"";position:absolute;inset:-2px;box-sizing:border-box;border-radius:inherit;
  padding:3px;pointer-events:none;z-index:1;
  -webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);
  -webkit-mask-composite:xor;
  mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);
  mask-composite:exclude;
  background:conic-gradient(from var(--ap-rainbow-angle),
    #ff6b6b,#feca57,#48dbfb,#ff9ff3,#54a0ff,#5f27cd,#ff6b6b);
  filter:blur(11px);
  opacity:0;
  transition:opacity .3s ease;
  animation:ap-rainbow-spin 3s linear infinite;
}
html[data-ap-uiskin] body .JZLxKW_card:focus-within::after{
  opacity:calc(.60 * var(--ap-card-rainbow));
}
html[data-ap-uiskin] body .JZLxKW_card:hover{--ap-card-hi:1}
html[data-ap-uiskin] body .JZLxKW_card:focus-within{--ap-card-focus:1;--ap-card-rainbow:1;--ap-card-hi:1}
html[data-ap-uiskin][data-ap-noring] body .JZLxKW_card:focus-within{--ap-card-focus:0}
html[data-ap-uiskin][data-ap-norainbow] body .JZLxKW_card:focus-within{--ap-card-rainbow:0}
html[data-ap-uiskin] body .JZLxKW_card:active{--ap-card-press:1}
html[data-ap-uiskin] body .JZLxKW_card[data-ap-invalid="true"]{--ap-card-err:1;--ap-card-focus:0;--ap-card-rainbow:0}
html[data-ap-uiskin] body .JZLxKW_card[data-ap-invalid="true"]::before{
  background:
    radial-gradient(70% 120% at 16% -20%, rgba(255,214,204,.85), rgba(255,255,255,0) 46%),
    linear-gradient(180deg, rgba(255,190,180,.72) 0%, rgba(242,90,90,.34) 24%, rgba(242,90,90,.16) 58%, rgba(255,150,130,.5) 100%);
}
html[data-ap-uiskin] body .JZLxKW_card[data-ap-disabled="true"]{
  --ap-card-hi:0;--ap-card-focus:0;--ap-card-rainbow:0;--ap-card-press:0;
}
html[data-ap-uiskin] body .JZLxKW_card[data-ap-disabled="true"]::before{opacity:.32}

/* 0.8.50: composer popups keep their roving glass capsule; only the popup
   BACKGROUND goes back to stock DSH. DSH's own listbox is an .Osz1Ea_material
   with blur(40px) saturate(1.5) that is meant to blur the page behind it. Our
   composer card's backdrop-filter turns the card into a backdrop root, so the
   listbox blur could only sample the card itself and the popup read as flat
   transparent glass. Lift the card's blur while an in-card listbox is open
   and the listbox samples the page again — exactly like stock DSH. */
html[data-ap-uiskin] .JZLxKW_card[data-ap-listbox="true"]{
  -webkit-backdrop-filter:none;
  backdrop-filter:none;
}

html[data-ap-uiskin][data-platform="darwin"] body:not([data-ds-dark-theme]) .PIRFFq_frame .PIRFFq_sidebarCol,
html[data-ap-uiskin] body:not([data-ds-dark-theme]) .PIRFFq_frame .PIRFFq_sidebarCol{
  background:
    radial-gradient(130% 55% at 8% 0%, rgba(255,255,255,.12), rgba(255,255,255,0) 62%),
    linear-gradient(180deg, rgba(255,255,255,.09) 0%, rgba(255,255,255,.035) 46%, rgba(255,255,255,.06) 100%);
  -webkit-backdrop-filter:blur(24px) saturate(170%);
  backdrop-filter:blur(24px) saturate(170%);
  box-shadow:
    inset 0 1.5px 0 rgba(255,255,255,.85),
    inset -1px 0 0 rgba(255,255,255,.55),
    inset 1px 0 0 rgba(255,255,255,.55),
    inset 0 -1px 0 rgba(255,255,255,.35),
    inset 0 -16px 24px -20px rgba(255,255,255,.30),
    inset 0 0 30px rgba(255,255,255,.06),
    inset 0 22px 32px -24px rgba(255,255,255,.35),
    1px 0 0 rgba(15,23,42,.10),
    2px 0 18px -10px rgba(15,23,42,.18);
}
html[data-ap-uiskin] body:not([data-ds-dark-theme]) .JZLxKW_card{
  background:
    radial-gradient(120% 90% at 14% -12%, rgba(255,255,255,calc(.24 + .10 * var(--ap-card-hi))), rgba(255,255,255,0) 58%),
    radial-gradient(90% 70% at 100% 0%, rgba(150,200,255,.14), rgba(150,200,255,0) 66%),
    linear-gradient(180deg, rgba(255,255,255,.16) 0%, rgba(255,255,255,.06) 46%, rgba(255,255,255,.11) 100%),
    linear-gradient(180deg, rgba(250,250,252,.34) 0%, rgba(244,245,248,.42) 100%);
  box-shadow:
    inset 0 1.5px 0 rgba(255,255,255,.95),
    inset 0 0 0 1px rgba(255,255,255,.55),
    inset 0 -1px 0 rgba(255,255,255,.60),
    inset 0 -12px 20px -16px rgba(255,255,255,.30),
    inset 0 0 30px rgba(255,255,255,.18),
    inset 0 22px 32px -24px rgba(255,255,255,.55),
    0 0 10px rgba(15,23,42,.05),
    0 0 4px rgba(15,23,42,.14),
    0 6px 18px -6px rgba(15,23,42,calc(.24 - .08 * var(--ap-card-press))),
    0 0 0 1.5px rgba(54,120,255,calc(.80 * var(--ap-card-focus))),
    0 0 0 4px rgba(54,120,255,calc(.14 * var(--ap-card-focus))),
    0 0 26px 2px rgba(54,120,255,calc(.16 * var(--ap-card-focus))),
    0 0 0 1.5px rgba(220,70,70,calc(.85 * var(--ap-card-err))),
    0 0 0 4px rgba(220,70,70,calc(.14 * var(--ap-card-err))),
    0 0 24px 2px rgba(220,70,70,calc(.18 * var(--ap-card-err)));
}
html[data-ap-uiskin] body:not([data-ds-dark-theme]) .JZLxKW_card::before{
  background:
    conic-gradient(from var(--ap-rainbow-angle),
      color-mix(in srgb,#ff8a8a calc(var(--ap-card-rainbow) * 100%),transparent),
      color-mix(in srgb,#ffe082 calc(var(--ap-card-rainbow) * 100%),transparent),
      color-mix(in srgb,#80deea calc(var(--ap-card-rainbow) * 100%),transparent),
      color-mix(in srgb,#ce93d8 calc(var(--ap-card-rainbow) * 100%),transparent),
      color-mix(in srgb,#90caf9 calc(var(--ap-card-rainbow) * 100%),transparent),
      color-mix(in srgb,#b39ddb calc(var(--ap-card-rainbow) * 100%),transparent),
      color-mix(in srgb,#ff8a8a calc(var(--ap-card-rainbow) * 100%),transparent)),
    radial-gradient(70% 120% at 16% -20%, rgba(255,255,255,1), rgba(255,255,255,0) 46%),
    linear-gradient(180deg, rgba(255,255,255,.95) 0%, rgba(255,255,255,.55) 22%, rgba(255,255,255,.20) 56%, rgba(255,255,255,.45) 80%, rgba(255,255,255,.82) 100%);
}
/* Light theme rainbow — slightly softer saturation on white backgrounds */
html[data-ap-uiskin] body:not([data-ds-dark-theme]) .JZLxKW_card::after{
  background:conic-gradient(from var(--ap-rainbow-angle),
    #ff8a8a,#ffe082,#80deea,#ce93d8,#90caf9,#b39ddb,#ff8a8a);
}
/* Accessibility / low-power fallbacks for the composer glass. */
@media (prefers-reduced-transparency: reduce){
  html[data-ap-uiskin] .JZLxKW_card{-webkit-backdrop-filter:none;backdrop-filter:none;background:var(--dsw-specific-input-major)}
  html[data-ap-uiskin] body:not([data-ds-dark-theme]) .JZLxKW_card{background:#f6f7f9}
  .ap-outlineCapsule{-webkit-backdrop-filter:none;backdrop-filter:none;background:var(--dsw-alias-interactive-bg-hover)}
}
@media (prefers-reduced-motion: reduce){
  html[data-ap-uiskin] .JZLxKW_card{transition:none}
  html[data-ap-uiskin] .JZLxKW_card::before{transition:none;animation:none}
  html[data-ap-uiskin] .JZLxKW_card::after{animation:none;transition:none;opacity:calc(.50 * var(--ap-card-rainbow))}
}


/* ── question bubble liquid glass (0.8.36) ───────────────────────────────
   The user's question bubble wears the same layered glass as the composer
   card: top-left specular wash + cool secondary radial + vertical body
   gradient, a masked 1px gradient rim, inset bevels and a soft thickness
   shadow. Text colour / selection / layout are untouched.
   The selector targets [data-message-bubble] directly, NOT gated on
   [data-chat-flow-kind="user"] (0.8.40): on send, DSH first mounts an
   optimistic pending bubble that does NOT yet carry the user flow-kind
   ancestor, and only swaps in the confirmed bubble (with it) once the send
   is acknowledged. Gating on the flow-kind left that pending bubble showing
   DSH's stock grey for the whole round-trip — "grey first, glass a moment
   later". [data-message-bubble] exists only on user bubbles (assistant /
   tool / context rows use other markup), so matching it directly is safe and
   the glass is present from the first paint.
   A near-opaque base fill sits under the gradients (0.8.40): the bubble used
   to lean entirely on backdrop-filter, so wherever the blur did not composite
   (some webviews) the .05 wash read as a transparent panel and the glass
   "disappeared". The base fill keeps it a visible glass pane regardless, while
   the blur + rim + bevels layered on top carry the liquid look. */
html[data-ap-uiskin] [data-message-bubble]{
  position:relative;
  background:
    radial-gradient(120% 90% at 14% -12%, rgba(255,255,255,.026), rgba(255,255,255,0) 58%),
    radial-gradient(90% 70% at 100% 0%, rgba(150,200,255,.028), rgba(150,200,255,0) 66%),
    linear-gradient(180deg, rgba(255,255,255,.012) 0%, rgba(255,255,255,.002) 46%, rgba(255,255,255,.008) 100%),
    linear-gradient(180deg, rgba(43,44,48,.34) 0%, rgba(37,38,42,.42) 100%);
  -webkit-backdrop-filter:blur(24px) saturate(180%);
  backdrop-filter:blur(24px) saturate(180%);
  box-shadow:
    inset 0 1.5px 0 rgba(255,255,255,.42),
    inset 0 0 0 1px rgba(255,255,255,.06),
    inset 0 -1px 0 rgba(255,255,255,.16),
    inset 0 -10px 18px -14px rgba(255,255,255,.14),
    inset 0 0 26px rgba(255,255,255,.030),
    inset 0 20px 30px -24px rgba(255,255,255,.22),
    0 2px 3px rgba(0,0,0,.28),
    0 14px 30px -14px rgba(0,0,0,.48),
    0 26px 48px -26px rgba(0,0,0,.40);
}
html[data-ap-uiskin] [data-message-bubble]::before{
  content:"";position:absolute;inset:0;box-sizing:border-box;border-radius:inherit;
  padding:1px;pointer-events:none;z-index:3;
  -webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);
  -webkit-mask-composite:xor;
  mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);
  mask-composite:exclude;
  background:
    radial-gradient(70% 120% at 16% -20%, rgba(255,255,255,.80), rgba(255,255,255,0) 46%),
    linear-gradient(180deg, rgba(255,255,255,.48) 0%, rgba(255,255,255,.14) 22%, rgba(255,255,255,.04) 56%, rgba(255,255,255,.12) 80%, rgba(255,255,255,.26) 100%);
  opacity:.82;
}
html[data-ap-uiskin] body:not([data-ds-dark-theme]) [data-message-bubble]{
  background:
    radial-gradient(120% 90% at 14% -12%, rgba(255,255,255,.24), rgba(255,255,255,0) 58%),
    radial-gradient(90% 70% at 100% 0%, rgba(150,200,255,.14), rgba(150,200,255,0) 66%),
    linear-gradient(180deg, rgba(255,255,255,.16) 0%, rgba(255,255,255,.06) 46%, rgba(255,255,255,.11) 100%),
    linear-gradient(180deg, rgba(250,250,252,.34) 0%, rgba(244,245,248,.42) 100%);
  -webkit-backdrop-filter:blur(24px) saturate(180%);
  backdrop-filter:blur(24px) saturate(180%);
  box-shadow:
    inset 0 1.5px 0 rgba(255,255,255,.95),
    inset 0 0 0 1px rgba(255,255,255,.55),
    inset 0 -1px 0 rgba(255,255,255,.60),
    inset 0 -10px 18px -14px rgba(255,255,255,.30),
    inset 0 0 26px rgba(255,255,255,.18),
    inset 0 20px 30px -24px rgba(255,255,255,.55),
    0 2px 3px rgba(15,23,42,.18),
    0 14px 30px -14px rgba(15,23,42,.24),
    0 26px 48px -26px rgba(15,23,42,.18);
}
html[data-ap-uiskin] body:not([data-ds-dark-theme]) [data-message-bubble]::before{
  background:
    radial-gradient(70% 120% at 16% -20%, rgba(255,255,255,1), rgba(255,255,255,0) 46%),
    linear-gradient(180deg, rgba(255,255,255,.95) 0%, rgba(255,255,255,.55) 22%, rgba(255,255,255,.20) 56%, rgba(255,255,255,.45) 80%, rgba(255,255,255,.82) 100%);
}
@media (prefers-reduced-transparency: reduce){
  html[data-ap-uiskin] [data-message-bubble]{-webkit-backdrop-filter:none;backdrop-filter:none;background:var(--dsw-specific-bubble)}
  html[data-ap-uiskin] [data-message-bubble]::before{display:none}
}
@media (pointer: coarse),(max-width:700px),(update: slow){
  html[data-ap-uiskin] [data-message-bubble]{-webkit-backdrop-filter:blur(12px) saturate(150%);backdrop-filter:blur(12px) saturate(150%)}
}

/* ── send button: liquid-glass disc + cloud arrow while answering (0.8.32) ─
   The composer's primary button (idle arrow → sending spinner → stop square)
   gets the same clear glass as the panels: a translucent gradient fill, a
   bright top edge, an inner bevel and a soft drop shadow (light theme has its
   own plate). While the host is sending (data-sending) or the button shows
   its stop square (svg > rect) the host icon cross-fades into a cloud-arrow
   mask, a slow conic highlight orbits the rim and a light blob drifts inside
   the disc. Only paint properties are touched — handlers, size and placement
   stay the host's; removing the state gives the stock look back. */
@property --ap-send-ang{syntax:"<angle>";inherits:false;initial-value:0deg}
@property --ap-send-gx{syntax:"<percentage>";inherits:false;initial-value:30%}
@property --ap-send-gy{syntax:"<percentage>";inherits:false;initial-value:22%}
html[data-ap-uiskin] .JZLxKW_card button.JZLxKW_primary{
  position:relative;border-radius:999px;background-color:transparent!important;
  background-image:
    radial-gradient(70% 70% at var(--ap-send-gx) var(--ap-send-gy), rgba(255,255,255,.30), rgba(255,255,255,0) 62%),
    radial-gradient(120% 120% at 28% 4%, rgba(255,255,255,.44), rgba(255,255,255,0) 52%),
    radial-gradient(110% 100% at 80% 104%, rgba(170,215,255,.22), rgba(170,215,255,0) 60%),
    linear-gradient(180deg, rgba(255,255,255,.10) 0%, rgba(255,255,255,.015) 46%, rgba(255,255,255,.08) 100%);
  -webkit-backdrop-filter:blur(8px) saturate(165%) brightness(1.04);
  backdrop-filter:blur(8px) saturate(165%) brightness(1.04);
  box-shadow:
    inset 0 1.5px 0 rgba(255,255,255,.96),
    inset 0 -1.5px 0 rgba(255,255,255,.30),
    inset 0 0 0 1px rgba(255,255,255,.16),
    inset 0 9px 12px -9px rgba(255,255,255,.38),
    inset 0 -10px 12px -9px rgba(0,0,0,.22),
    inset 0 0 14px rgba(255,255,255,.10),
    0 1px 2px rgba(0,0,0,.30),
    0 8px 16px -8px rgba(0,0,0,.46),
    0 14px 26px -16px rgba(0,0,0,.40);
  transition:transform .2s cubic-bezier(.22,.61,.36,1),box-shadow .2s ease;
}
html[data-ap-uiskin] body:not([data-ds-dark-theme]) .JZLxKW_card button.JZLxKW_primary{
  color:#1c1f26;background-color:transparent!important;
  background-image:
    radial-gradient(70% 70% at var(--ap-send-gx) var(--ap-send-gy), rgba(255,255,255,.70), rgba(255,255,255,0) 62%),
    radial-gradient(120% 120% at 28% 4%, rgba(255,255,255,.95), rgba(255,255,255,0) 52%),
    radial-gradient(110% 100% at 80% 104%, rgba(205,230,255,.70), rgba(205,230,255,0) 60%),
    linear-gradient(180deg, rgba(255,255,255,.65) 0%, rgba(255,255,255,.30) 46%, rgba(255,255,255,.50) 100%);
  box-shadow:
    inset 0 1.5px 0 rgba(255,255,255,1),
    inset 0 -1.5px 0 rgba(255,255,255,.60),
    inset 0 0 0 1px rgba(15,23,42,.12),
    inset 0 9px 12px -9px rgba(255,255,255,.80),
    inset 0 -10px 12px -9px rgba(15,23,42,.16),
    0 1px 2px rgba(15,23,42,.20),
    0 8px 16px -8px rgba(15,23,42,.26),
    0 14px 26px -16px rgba(15,23,42,.22);
}
html[data-ap-uiskin] .JZLxKW_card button.JZLxKW_primary > svg{position:relative;z-index:2;filter:drop-shadow(0 1px 1px rgba(0,0,0,.30));transition:opacity .22s ease}
html[data-ap-uiskin] .JZLxKW_card button.JZLxKW_primary::after{
  content:"";position:absolute;inset:0;pointer-events:none;z-index:2;
  background:currentColor;opacity:0;
  transition:opacity .22s ease;
  -webkit-mask:${SEND_CLOUD} center/19px 19px no-repeat;
  mask:${SEND_CLOUD} center/19px 19px no-repeat;
  filter:drop-shadow(0 1px 1px rgba(0,0,0,.32));
}
html[data-ap-uiskin] .JZLxKW_card button.JZLxKW_primary::before{
  content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;z-index:1;
  opacity:0;transition:opacity .24s ease;
  background:conic-gradient(from var(--ap-send-ang) at 50% 50%,
    rgba(255,255,255,0) 0deg,rgba(255,255,255,.65) 26deg,rgba(190,225,255,.30) 48deg,rgba(255,255,255,0) 82deg,
    rgba(255,255,255,0) 196deg,rgba(255,255,255,.30) 232deg,rgba(255,255,255,0) 272deg,rgba(255,255,255,0) 360deg);
  -webkit-mask:radial-gradient(closest-side at 50% 50%, rgba(0,0,0,0) calc(100% - 9px), #000 calc(100% - 2px));
  mask:radial-gradient(closest-side at 50% 50%, rgba(0,0,0,0) calc(100% - 9px), #000 calc(100% - 2px));
}
html[data-ap-uiskin] .JZLxKW_card button.JZLxKW_primary[data-ap-sending="true"]{animation:apSendDrift 4.4s ease-in-out infinite alternate}
html[data-ap-uiskin] .JZLxKW_card button.JZLxKW_primary[data-ap-sending="true"]::before{opacity:1;animation:apSendOrbit 6.4s linear infinite}
html[data-ap-uiskin] .JZLxKW_card button.JZLxKW_primary[data-ap-sending="true"]::after{opacity:1}
/* 0.9.1: the host swaps its arrow for a spinner and then the stop square the
   instant sending starts. Hide its icon at once (no fade of the square) and
   let the cloud fade in; the arrow fades back on the base transition once the
   state ends. */
html[data-ap-uiskin] .JZLxKW_card button.JZLxKW_primary[data-ap-sending="true"] > svg{opacity:0;transition:none}
/* 0.9.1 sendIcon="square": keep DSH's own icon (spinner → stop square), no cloud. */
html[data-ap-uiskin][data-ap-sendicon="square"] .JZLxKW_card button.JZLxKW_primary[data-ap-sending="true"] > svg{opacity:1;transition:opacity .22s ease}
html[data-ap-uiskin][data-ap-sendicon="square"] .JZLxKW_card button.JZLxKW_primary[data-ap-sending="true"]::after{opacity:0}
html[data-ap-uiskin][data-ap-sendicon="square"] .JZLxKW_card button.JZLxKW_primary[data-ap-sending="true"]{animation:none}
html[data-ap-uiskin][data-ap-sendicon="square"] .JZLxKW_card button.JZLxKW_primary[data-ap-sending="true"]::before{opacity:0;animation:none}
html[data-ap-uiskin] .JZLxKW_card button.JZLxKW_primary:active:not(:disabled){transform:scale(.97);box-shadow:inset 0 1px 0 rgba(255,255,255,.60),inset 0 -1px 0 rgba(255,255,255,.20),inset 0 0 0 1px rgba(255,255,255,.12),0 1px 2px rgba(0,0,0,.20),0 4px 8px -4px rgba(0,0,0,.30)}
@keyframes apSendOrbit{to{--ap-send-ang:360deg}}
@keyframes apSendDrift{0%{--ap-send-gx:26%;--ap-send-gy:20%}50%{--ap-send-gx:64%;--ap-send-gy:40%}100%{--ap-send-gx:34%;--ap-send-gy:62%}}
@media (prefers-reduced-motion: reduce){
  html[data-ap-uiskin] .JZLxKW_card button.JZLxKW_primary,
  html[data-ap-uiskin] .JZLxKW_card button.JZLxKW_primary::before{animation:none}
  html[data-ap-uiskin] .JZLxKW_card button.JZLxKW_primary > svg,
  html[data-ap-uiskin] .JZLxKW_card button.JZLxKW_primary::after,
  html[data-ap-uiskin] .JZLxKW_card button.JZLxKW_primary::before{transition:none}
}
@media (prefers-reduced-transparency: reduce){
  html[data-ap-uiskin] .JZLxKW_card button.JZLxKW_primary{-webkit-backdrop-filter:none;backdrop-filter:none}
}
/* 0.8.86: anime.js send button — disable CSS :active scale when anime handles it */
html[data-ap-uiskin] .JZLxKW_card button.JZLxKW_primary[data-ap-anime="1"]:active:not(:disabled){transform:none;box-shadow:inset 0 1px 0 rgba(255,255,255,.60),inset 0 -1px 0 rgba(255,255,255,.20),inset 0 0 0 1px rgba(255,255,255,.12),0 1px 2px rgba(0,0,0,.20),0 4px 8px -4px rgba(0,0,0,.30)}
/* 0.8.86: completion glow keyframe */
@keyframes apSendCompleteGlow{0%{box-shadow:inset 0 1.5px 0 rgba(255,255,255,.96),inset 0 -1.5px 0 rgba(255,255,255,.30),inset 0 0 0 1px rgba(255,255,255,.16),0 0 0 0 rgba(74,222,128,0)}40%{box-shadow:inset 0 1.5px 0 rgba(255,255,255,.96),inset 0 -1.5px 0 rgba(255,255,255,.30),inset 0 0 0 1.5px rgba(74,222,128,.70),0 0 12px 2px rgba(74,222,128,.45)}100%{box-shadow:inset 0 1.5px 0 rgba(255,255,255,.96),inset 0 -1.5px 0 rgba(255,255,255,.30),inset 0 0 0 1px rgba(255,255,255,.16),0 0 0 0 rgba(74,222,128,0)}}

/* ── canvas tone for the glass skin (0.8.19) ───────────────────────────────
   The stock canvas is a near-black #151517 in the dark theme and pure white
   in the light one; next to a translucent glass plate those two extremes
   read as a hard cut. While the uiCapsule switch is on, shift the base
   background token to a softer, slightly cooler tone so the glass sits on
   the canvas instead of on a black/white wall. body, .PIRFFq_frame and
   .PIRFFq_centerCol (macOS) all read this token, so the whole shell follows. */
html[data-ap-uiskin] body{--dsw-alias-bg-base:var(--dsw-static-neutral-bluish-950);--dsw-alias-bg-layer-1:var(--dsw-static-neutral-bluish-950);--dsw-alias-bg-layer-2:var(--dsw-static-neutral-bluish-950)}
html[data-ap-uiskin] body:not([data-ds-dark-theme]){--dsw-alias-bg-base:var(--dsw-static-neutral-bluish-00);--dsw-alias-bg-layer-1:var(--dsw-static-neutral-bluish-00);--dsw-alias-bg-layer-2:var(--dsw-static-neutral-bluish-00)}

/* Roving capsule for popup menus only (see createMenuCapsules). The host
   paints its own flat hover background on the row the pointer is over (and
   keeps it while the glass capsule is still travelling there), which reads as
   a second, lagging highlight — an afterimage trailing the capsule. Neutralise
   it while the menu is skinned so the moving capsule is the only highlight,
   exactly like the sidebar rows. */
/* 0.9.3: never force position:relative on a menu here. DSH's context-menu
   submenu is itself a role="menu" positioned fixed (e.g. .dsham_moveSubmenu);
   this attribute selector sat later in the cascade against the same
   specificity as the submenu's class and turned it relative, so the submenu
   fell into the main menu's flow and stretched it to full height on hover.
   makeZone() below sets position:relative inline only when a host is truly
   static. */
[data-ap-menuitem]{position:relative;z-index:1}
/* items are raised to z-index 1 so their icon/text sits above the capsule.
   DSH's own sticky group heading also uses z-index 1: the tie goes to DOM
   order, so the options that follow paint over the heading and its stuck
   background (menu-group-header-fill) is hidden behind them. Put the
   heading back on top so it reads exactly like stock DSH. */
[data-ap-menuhost] [data-menu-group-heading]{z-index:2}
/* 0.9.14/0.9.15: DSH's stock highlight (base :hover / aria-selected /
   aria-current / *_active class) is painted on the popup's first frame,
   before createMenuCapsules has seen the menu and tagged its items
   data-ap-menuitem; with no capsule covering it yet, that was one bright
   frame then dark ("闪一下"). Hide the stock highlight for menu options
   from the first frame. The glass capsule takes its place on the host's
   selected item (the first item) as soon as the zone is created (0.9.15). */
html[data-ap-uiskin] :is([role="listbox"],[role="menu"]) :is([role="option"],[role="menuitem"],[role="menuitemradio"],[role="menuitemcheckbox"],button,a[href]):is(:hover,:focus-visible,[aria-selected="true"],[aria-current="true"],[class*="_active"],[class*="optionActive"]){
  background-color:transparent!important;
}
[data-ap-menuhost] [data-ap-menuitem]:hover,
[data-ap-menuhost] [data-ap-menuitem]:focus-visible,
[data-ap-menuhost] [data-ap-menuitem][class*="optionActive"],
[data-ap-menuhost] [data-ap-menuitem][aria-selected="true"],
[data-ap-menuhost] [data-ap-menuitem][class*="_active"]{
  background-color:transparent!important;
}
.ap-menuCapsule{
  border-radius:9px;
  /* 0.8.103: menus drive their capsule through the CSS translate property
     with a 220ms cubic-bezier(.4,.5,.2,.9) transition fitted to the
     K=680/C=48 spring, plus a one-shot compositor squash (WAAPI on the
     scale property, see makeZoneCapsule). Both run on the compositor
     thread: gliding into the last rows of the 更多操作 menu mounts its
     submenu and blocks the main thread ~30-50ms (React commit +
     dsh-client-ui-attachment measuring), which froze the JS-spring capsule
     mid-glide — the stutter the user kept reporting on those items. A
     composited translate keeps sliding while the main thread is blocked.
     The base transform (press squash via --ap-press-x/y) lives here because
     the JS no longer writes an inline transform for menu capsules;
     width/height snap with the target (transitioning layout properties
     would run on the main thread and re-create the stutter). */
  transform:scale(var(--ap-press-x,1),var(--ap-press-y,1));
  transition:opacity .14s ease, translate 220ms cubic-bezier(.4,.5,.2,.9);
}
@media (prefers-reduced-motion: reduce){.ap-menuCapsule{transition:none}}
/* 0.9.3: the one highlight crossing from a menu to a submenu (or sibling
   popup) is a copy parked on the page in the fixed layer. It has no menu
   clipping its travel, so it can glide across both at the same 220ms curve
   as within one menu. Removed as soon as it lands on the new item's capsule. */
.ap-outlineCapsule.ap-menuGlider{
  position:fixed;
  z-index:2147483000;
}
/* ── 开始页引导卡片胶囊 (0.8.17) ─────────────────────────────────────────
   The guide cards of the right-sidebar "开始" tab (文件 / 侧边对话 / Git /
   新建终端 / … / 更多) share one spring capsule per grid. Every .FlLRca_grid
   (one per pane) gets its own capsule, so split panes never interfere.
   The capsule paints above the card background but below the card content
   (the direct children of .FlLRca_card get z-index:2) — the icon and the
   text stay on top. The card's own hover background is hidden while the
   glass is on; press feedback reuses makeCapsulePress. */
.FlLRca_grid{position:relative;isolation:isolate}
.ap-guideCapsule{z-index:1}
[data-ap-guidehost] .FlLRca_card > *{position:relative;z-index:2}
[data-ap-guidehost] .FlLRca_card:hover{background-color:transparent!important}
/* The capsule stretches while it slides (scale 1.16) and can push a couple
   of px past the right edge of .FlLRca_root (overflow:auto) → a horizontal
   scrollbar appears, stealing 5px of height and making the page jump.
   Clip the horizontal overflow of the guide scroller while the capsule is on. */
.FlLRca_root[data-ap-guideclip="1"]{overflow-x:hidden}
/* ── message action-bar capsules (0.8.24) ─────────────────────────────────
   The small buttons under every question and answer (复制 / 评价 / 回退 /
   在新对话中分支 / 用量 …) share one roving glass capsule per bar
   (.ZITbJG_actions). Each bar gets its own capsule, so split panes and
   different messages never share state. The popups opened from those buttons
   get the same capsule too: the options of the 回退 popover and the feedback
   dialog's category chips. The capsule paints below the buttons (raised to
   z-index 1), so icons and text always stay on top; the host's flat hover
   background is neutralised while the bar is skinned. */
[data-ap-replyhost]{position:relative}
[data-ap-replyhost] button{position:relative;z-index:1}
[data-ap-replyhost] button:hover{background-color:transparent!important}
[data-ap-chiphost]{position:relative}
[data-ap-chiphost] .GSsNcq_chip{position:relative;z-index:1}
[data-ap-chiphost] .GSsNcq_chip:not([aria-pressed="true"]):hover:not(:disabled){background-color:transparent!important}
[data-ap-rewindhost] .dsh-rewind-popover-option{position:relative;z-index:1}
[data-ap-rewindhost] .dsh-rewind-popover-option:hover:not(:disabled),
[data-ap-rewindhost] .dsh-rewind-popover-option:focus-visible:not(:disabled){background-color:transparent!important}

/* ── toolbar rows: composer control row + header icon cluster (0.8.47) ─────
   The buttons under the composer (.JZLxKW_row) and the conversation header's
   top-right icon cluster (.kiGsTW_headerUtilities / .kiGsTW_headerCorner)
   share one roving spring capsule per row, just like the message action
   bars. Unlike the fixed per-button list of the account capsule, every
   <button> in the row is a target — so buttons added by other plugins
   (记忆·智能, 识图, 上下文诊断 …) get the glass and the sliding motion too,
   and any future plugin button is picked up automatically. The send button
   is excluded (it wears its own liquid glass disc); the capsule sits below
   the buttons (z-index 1) and the host's flat hover background is hidden. */
[data-ap-rowhost]{position:relative;isolation:isolate}
[data-ap-rowhost] button{position:relative;z-index:1}
[data-ap-rowhost] button:not(.JZLxKW_primary):hover{background-color:transparent!important}
/* 0.8.50: the capsule stays on its last key while the pointer crosses a bare
   gap between keys — keep that key's own DSH hover plate transparent for as
   long as the capsule is on it. If the plate came back the moment :hover
   dropped, a dark disc (the "+"键的 rgb(53,54,56) 圆底) would sit under the glass
   and show up as a dark patch at the icon edge. */
[data-ap-rowhost] button[data-ap-capon]{background-color:transparent!important}
/* 0.8.52: the 记忆·智能 pill (dsh-mem-flow) paints its own opaque gradient +
   conic flow as background-image (z-index 1) — it sat on top of the capsule
   (z-index 0) so hovering it showed no glass at all. While the capsule is on
   a row button, drop its background-image too; only buttons that carry one
   are the mem pill and the send disc (the send disc is not a row target), so
   no other key is affected. */
[data-ap-rowhost] button[data-ap-capon]{background-image:none!important}
[data-ap-replyhost] button[data-ap-capon]{background-color:transparent!important}


/* ── capsule press feedback (makeCapsulePress) ───────────────────────────
   pointerdown on a row presses the glass in (scale .955/.94 via
   --ap-press-x/y, a weighted spring), then at 220ms a release spring
   (K1600 ζ.42, ~1% overshoot) brings the capsule back to 1:1. A tiny 16px
   specular glint is painted at the pointer; its opacity follows the same
   spring value p, so it fades with the bounce. Purely visual.

   0.8.101: removed the .ap-capRing light-arc ripple — it read as a white
   line sweeping over the right-hand glass. The press also no longer toggles
   ap-capDown / --ap-shift-x/y, changes the ::before filter, or forces a
   synchronous offsetWidth reflow on pointerdown: those per-click style and
   layout invalidations made a capsule glide less smooth while a click was
   landing. Scale + glint use the existing spring only. */
@property --ap-press-x{syntax:"<number>";inherits:false;initial-value:1}
@property --ap-press-y{syntax:"<number>";inherits:false;initial-value:1}
.ap-outlineCapsule{--ap-press-x:1;--ap-press-y:1}
.ap-outlineCapsule > .ap-capCore{
  position:absolute;left:0;top:0;border-radius:50%;pointer-events:none;opacity:0;
  width:16px;height:16px;margin:-8px 0 0 -8px;
  filter:blur(.25px);
  background:radial-gradient(closest-side,
    rgba(255,255,255,.62) 0%, rgba(255,255,255,.22) 36%,
    rgba(255,255,255,.05) 62%, rgba(255,255,255,0) 82%);
  /* opacity is written every frame by the press spring — no CSS transition,
     or the core would linger after the capsule is back at rest. */
}
body:not([data-ds-dark-theme]) .ap-outlineCapsule > .ap-capCore{
  background:radial-gradient(closest-side,
    rgba(255,255,255,.90) 0%, rgba(255,255,255,.40) 34%,
    rgba(255,255,255,.10) 60%, rgba(255,255,255,0) 82%);
}

/* Forced text colors for readability over the liquid-glass lens. A strong
   multi-directional halo keeps glyphs legible at any background opacity —
   including when the reader selects the text (selection keeps the halo). */
.ap-outline[data-text-color="light"],
.ap-outline[data-text-color="light"] .ap-outlineItem{
  color:#fff !important;
  text-shadow:0 1px 2px rgba(0,0,0,.95),0 -1px 2px rgba(0,0,0,.85),1px 0 2px rgba(0,0,0,.85),-1px 0 2px rgba(0,0,0,.85),0 0 5px rgba(0,0,0,.75);
}
.ap-outline[data-text-color="dark"],
.ap-outline[data-text-color="dark"] .ap-outlineItem{
  color:#0d1424 !important;
  text-shadow:0 1px 2px rgba(255,255,255,.98),0 -1px 2px rgba(255,255,255,.98),1px 0 2px rgba(255,255,255,.95),-1px 0 2px rgba(255,255,255,.95),0 0 5px rgba(255,255,255,.9);
}
/* Selected text: keep the halo and pick a selection colour that matches the
   forced ink so the highlight does not erase the contrast. */
/* Chromium ignores text-shadow inside ::selection (long-standing engine bug),
   so the highlight itself must carry the contrast: opaque deep blue behind
   light ink, opaque pale blue behind dark ink. No reliance on a shadow the
   engine will throw away. */
.ap-outline[data-text-color="light"] ::selection{background:#1b56c4;color:#fff}
.ap-outline[data-text-color="dark"] ::selection{background:#b9d6ff;color:#0d1424}
.ap-outline[data-text-color="auto"] ::selection{background:#1b56c4;color:#fff}
body:not([data-ds-dark-theme]) .ap-outline[data-text-color="auto"] ::selection{background:#b9d6ff;color:#0d1424}

/* ── lens on ───────────────────────────────────────────────────────────
   Gated on an attribute the lens installer sets on the element itself, so
   these rules simply never match when the lens is absent: nothing to
   un-declare, no invalid-value fallback tricks, and the blur above stays
   exactly as it was. No browser sniffing either — this is only about whether
   a lens element exists.

   The filter ORDER is the whole trick: blur first, displace second. Written
   the other way round the displacement hits a sharp backdrop and the
   blur that follows smears the bend away; measured, displace-then-blur reads
   as plain frost. Blur-then-displace keeps the frosted texture AND the bent
   edge. Radius is a taste trade-off, not a correctness one: much past ~12px
   the backdrop has no structure left to bend. */
[data-answer-pin-arrow="glass"][data-ap-lens="1"]{
  -webkit-backdrop-filter:blur(calc(2px * var(--ap-arrow-t))) var(--ap-lens-arrow) saturate(calc(1 + 1.2 * var(--ap-arrow-t))) brightness(calc(1 + .12 * var(--ap-arrow-t))) contrast(calc(1 + .06 * var(--ap-arrow-t))) !important;
  backdrop-filter:blur(calc(2px * var(--ap-arrow-t))) var(--ap-lens-arrow) saturate(calc(1 + 1.2 * var(--ap-arrow-t))) brightness(calc(1 + .12 * var(--ap-arrow-t))) contrast(calc(1 + .06 * var(--ap-arrow-t))) !important;
}
body:not([data-ds-dark-theme]) [data-answer-pin-arrow="glass"][data-ap-lens="1"]{
  -webkit-backdrop-filter:blur(calc(2px * var(--ap-arrow-t))) var(--ap-lens-arrow) saturate(calc(1 + var(--ap-arrow-t))) brightness(calc(1 + .02 * var(--ap-arrow-t))) contrast(calc(1 + .05 * var(--ap-arrow-t))) !important;
  backdrop-filter:blur(calc(2px * var(--ap-arrow-t))) var(--ap-lens-arrow) saturate(calc(1 + var(--ap-arrow-t))) brightness(calc(1 + .02 * var(--ap-arrow-t))) contrast(calc(1 + .05 * var(--ap-arrow-t))) !important;
}
.ap-outline[data-style="glass"][data-ap-lens="1"]{
  -webkit-backdrop-filter:blur(calc(12px * var(--ap-card-t))) var(--ap-lens-card) saturate(calc(1 + .4 * var(--ap-card-t))) brightness(calc(1 - .12 * var(--ap-card-t))) contrast(calc(1 + .08 * var(--ap-card-t)));
  backdrop-filter:blur(calc(12px * var(--ap-card-t))) var(--ap-lens-card) saturate(calc(1 + .4 * var(--ap-card-t))) brightness(calc(1 - .12 * var(--ap-card-t))) contrast(calc(1 + .08 * var(--ap-card-t)));
}
body:not([data-ds-dark-theme]) .ap-outline[data-style="glass"][data-ap-lens="1"]{
  /* 0.8.77: stronger lens effect on light — more blur + contrast to separate
     the card from white backgrounds */
  -webkit-backdrop-filter:blur(calc(14px * var(--ap-card-t))) var(--ap-lens-card) saturate(calc(1 + .5 * var(--ap-card-t))) brightness(calc(1 + .06 * var(--ap-card-t))) contrast(calc(1 + .06 * var(--ap-card-t)));
  backdrop-filter:blur(calc(14px * var(--ap-card-t))) var(--ap-lens-card) saturate(calc(1 + .5 * var(--ap-card-t))) brightness(calc(1 + .06 * var(--ap-card-t))) contrast(calc(1 + .06 * var(--ap-card-t)));
}
`;

		function injectCss() {
			if (typeof document === "undefined") return;
			if (document.getElementById(STYLE_ID)) return;
			const tag = document.createElement("style");
			tag.id = STYLE_ID;
			// M5 review noted CSS scoping risk, but @layer lowers ALL plugin styles
			// below un-layered host styles (CSS Cascade Layers spec), breaking focus
			// rings, switches, and glass overrides. Reverted to direct injection;
			// scoping via selector specificity instead. (0.8.88)
			tag.textContent = CSS;
			document.head.appendChild(tag);
		}

		// ── the lens ─────────────────────────────────────────────────────────
		// Real refraction needs a displacement map: backdrop-filter can blur, but it
		// cannot move a pixel. An SVG feDisplacementMap can — and Chromium is the only
		// engine that accepts url() inside backdrop-filter, so everything here sits
		// behind a capability check. Where it is unsupported the base blur rules stay
		// in force untouched and nothing is added to the DOM.
		//
		// The map is generated per element size from a rounded-rect signed distance
		// field: inside a rim band of `band` px the normal is pushed outward with a
		// t^2.5 falloff, which reads as a thick bevelled edge. R/G carry that normal
		// offset around the neutral 128. A shared square map cannot be reused across
		// sizes — it would smear diagonally on a rectangle — hence the size-keyed cache.
		//
		// One trap worth recording: ANY meaningful blur on top of the displacement
		// erases it. blur(3px) turned a 14px displacement into "just a soft edge" in
		// testing; 0-2px keeps the bend visible, which is why the lens rules below
		// drop the blur radius from 16-20px down to 1-2px.
		const LENS_SVG_ID = "dsh-scroll-response-lens";
		const LENS_ROOT_ATTR = "data-ap-lens";
		const LENS_CACHE_MAX = 16;
		let lensSupported = null;
		let lensSeq = 0;
		let lensSvg = null;
		const lensCache = new Map();
		const SVG_NS = "http://www.w3.org/2000/svg";

		/** Does this engine accept url() inside backdrop-filter? */
		function lensOk() {
			if (lensSupported !== null) return lensSupported;
			try {
				lensSupported = typeof CSS !== "undefined" && typeof CSS.supports === "function" &&
					(CSS.supports("backdrop-filter", "url(#x)") ||
						CSS.supports("-webkit-backdrop-filter", "url(#x)"));
			} catch (_) {
				lensSupported = false;
			}
			return lensSupported;
		}

		// ── the lens ─────────────────────────────────────────────────────────
		// Real refraction needs a displacement map: backdrop-filter can blur, but it
		// cannot move a pixel. An SVG feDisplacementMap can — and Chromium is the only
		// engine that accepts url() inside backdrop-filter, so everything here sits
		// behind a capability check. Where it is unsupported the base blur rules stay
		// in force untouched and nothing is added to the DOM.
		//
		// The map is generated per element size from a rounded-rect signed distance
		// field. Instead of the old t^2.5 falloff it now follows a physical bevel:
		// the surface height is a quarter circle, its slope gives the incidence angle,
		// Snell's law gives the refracted angle, and the displacement is the real
		// lateral shift of the backdrop. The B channel carries the Fresnel result:
		// a grazing rim turns mirror-bright, the body absorbs, and the intensity is
		// windowed to the bevel so the card's interior stays flat and readable.
		//
		// One trap worth recording: ANY meaningful blur on top of the displacement
		// erases it. blur(3px) turned a 14px displacement into "just a soft edge" in
		// testing; 0-2px keeps the bend visible, which is why the lens rules below
		// drop the blur radius from 16-20px down to 1-2px.
		const LENS_N = 1.5; // glass IOR
		const LENS_SQRT_N2_1 = Math.sqrt(LENS_N * LENS_N - 1);

		/** Does this engine accept url() inside backdrop-filter? */
		function lensOk() {
			if (lensSupported !== null) return lensSupported;
			try {
				lensSupported = typeof CSS !== "undefined" && typeof CSS.supports === "function" &&
					(CSS.supports("backdrop-filter", "url(#x)") ||
						CSS.supports("-webkit-backdrop-filter", "url(#x)"));
			} catch (_) {
				lensSupported = false;
			}
			return lensSupported;
		}

		/** Unpolarised Fresnel reflectance at incidence cos `cosA`, n1=1 n2=LENS_N. */
		function lensFresnel(cosA) {
			const n = LENS_N;
			const sinA2 = Math.max(0, 1 - cosA * cosA);
			const sinB2 = Math.min(1, sinA2 / (n * n));
			const cosB = Math.sqrt(Math.max(1e-6, 1 - sinB2));
			const rs = ((cosA - n * cosB) / (cosA + n * cosB)) ** 2;
			const rp = ((n * cosA - cosB) / (n * cosA + cosB)) ** 2;
			return (rs + rp) / 2;
		}

		/**
		 * Rounded-rect SDF → Snell displacement (R/G) + Fresnel shading (B).
		 * Returns { url, maxDisp } so the caller can pick a matching feDisplacementMap
		 * scale: a channel value of ±127 means ±maxDisp px.
		 */
		function lensMapDataUrl(w, h, radius, band, tune) {
			const W = Math.max(2, Math.round(w));
			const H = Math.max(2, Math.round(h));
			let cv;
			try {
				cv = document.createElement("canvas");
				cv.width = W;
				cv.height = H;
			} catch (_) { return null; }
			const ctx = cv.getContext("2d");
			if (!ctx) return null;
			const img = ctx.createImageData(W, H);
			const data = img.data;
			const hw = W / 2;
			const hh = H / 2;
			const r = Math.min(radius, hw, hh);
			const bandPx = Math.max(2, Math.min(band, Math.min(hw, hh)));
			const T = Math.max(0.5, Math.min(tune.thickness, bandPx * 1.6));
			const rimW = Math.max(0.5, tune.rimW == null ? 2.5 : tune.rimW);
			const specW = Math.max(0.5, tune.specW == null ? 2.5 : tune.specW);
			const rim = tune.rim == null ? 1.4 : tune.rim;
			const shade = tune.shade == null ? 0.4 : tune.shade;
			const spec = tune.spec == null ? 0.8 : tune.spec;
			const absorb = tune.absorb == null ? 0.5 : tune.absorb;
			// Peak displacement sits at the rim: slope → ∞, α → 90°, so the Snell
			// lateral shift saturates at T·tan(90° − asin(1/n)) = T·√(n²−1).
			const maxDisp = T * LENS_SQRT_N2_1;
			for (let y = 0; y < H; y++) {
				const py = y + 0.5 - hh;
				const ay0 = Math.abs(py) - (hh - r);
				for (let x = 0; x < W; x++) {
					const px = x + 0.5 - hw;
					const qx = Math.abs(px) - (hw - r);
					const ax = qx > 0 ? qx : 0;
					const ay = ay0 > 0 ? ay0 : 0;
					const outside = Math.sqrt(ax * ax + ay * ay);
					const inside = Math.min(Math.max(qx, ay0), 0);
					const depth = -(outside + inside - r); // 0 on the edge, grows inward
					let k = 0;
					let shadeV = 0;
					if (depth >= 0 && depth < bandPx) {
						const t = depth / bandPx; // 0 at the rim → 1 at the inner edge
						const uc = 1 - t;
						// Quarter-circle bevel: steep at the rim, flat inside.
						const dHc = uc / Math.sqrt(Math.max(1e-4, 1 - uc * uc));
						const dhdx = (T / bandPx) * dHc; // dimensionless surface slope
						const alpha = Math.atan(dhdx);
						const cosA = Math.cos(alpha);
						const beta = Math.asin(Math.min(1, Math.sin(alpha) / LENS_N));
						const disp = T * Math.tan(alpha - beta); // Snell lateral shift
						k = maxDisp > 0 ? Math.min(1, disp / maxDisp) : 0;
						// Fresnel: the rim goes mirror-bright at grazing angles, then a
						// darker band reads as glass thickness, then the interior is flat.
						const R = lensFresnel(cosA);
						const rimWin = Math.exp(-depth / rimW);
						const specWin = Math.exp(-depth / specW);
						const bodyWin = 4 * t * (1 - t); // peaks mid-bevel, zero at both ends
						const rimLight = R * rim * rimWin + specWin * spec;
						const bodyShade = (1 - R) * shade * bodyWin * absorb;
						shadeV = Math.max(-1, Math.min(1, rimLight - bodyShade));
					}
					let nx = 0;
					let ny = 0;
					if (ax > 0 || ay > 0) {
						const len = outside || 1;
						nx = (px > 0 ? 1 : -1) * ax / len;
						ny = (py > 0 ? 1 : -1) * ay / len;
					} else if (qx > ay0) {
						nx = px > 0 ? 1 : -1;
					} else {
						ny = py > 0 ? 1 : -1;
					}
					const i = (y * W + x) * 4;
					data[i] = 128 + nx * k * 127;
					data[i + 1] = 128 + ny * k * 127;
					data[i + 2] = 128 + shadeV * 127;
					data[i + 3] = 255;
				}
			}
			ctx.putImageData(img, 0, 0);
			let url;
			try { url = cv.toDataURL(); } catch (_) { return null; }
			return { url: url, maxDisp: maxDisp };
		}

		function ensureLensSvg() {
			if (lensSvg !== null && lensSvg.isConnected) return lensSvg;
			lensSvg = document.createElementNS(SVG_NS, "svg");
			lensSvg.setAttribute("id", LENS_SVG_ID);
			lensSvg.setAttribute("aria-hidden", "true");
			lensSvg.setAttribute("focusable", "false");
			lensSvg.style.cssText = "position:absolute;width:0;height:0;overflow:hidden;pointer-events:none";
			document.body.appendChild(lensSvg);
			return lensSvg;
		}

		function lensFunc(type, table) {
			const f = document.createElementNS(SVG_NS, type);
			f.setAttribute("type", "table");
			f.setAttribute("tableValues", table);
			return f;
		}

		/**
		 * Build (or reuse) a displacement + Fresnel filter for this exact size.
		 * The map's R/G steer feDisplacementMap (Snell), its B feeds two blends:
		 * multiply for the darker body, screen for the mirror-bright rim.
		 */
		function installLens(w, h, radius, band, tune, dispMul) {
			if (!lensOk() || typeof document === "undefined" || !document.body) return null;
			const W = Math.round(w);
			const H = Math.round(h);
			if (!(W > 0) || !(H > 0)) return null;
			const tuneKey = [tune.thickness, tune.rim, tune.shade, tune.rimW, tune.specW, tune.spec, tune.absorb].join(",");
			const dScale = Math.max(0, tune.dispersion || 0);
			const key = W + "x" + H + ":" + radius + ":" + band + ":" + tuneKey + ":" + dispMul + ":" + dScale;
			const hit = lensCache.get(key);
			if (hit !== undefined && document.getElementById(hit) !== null) return "url(#" + hit + ")";
			const built = lensMapDataUrl(W, H, radius, band, tune);
			if (!built || !built.url) return null;
			const scale = Math.max(2, built.maxDisp * 2 * dispMul);
			const svg = ensureLensSvg();
			const id = "ap-lens-" + (++lensSeq);
			const filter = document.createElementNS(SVG_NS, "filter");
			filter.setAttribute("id", id);
			filter.setAttribute("filterUnits", "userSpaceOnUse");
			filter.setAttribute("x", "0");
			filter.setAttribute("y", "0");
			filter.setAttribute("width", String(W));
			filter.setAttribute("height", String(H));
			filter.setAttribute("color-interpolation-filters", "sRGB");
			const map = document.createElementNS(SVG_NS, "feImage");
			map.setAttribute("href", built.url);
			map.setAttribute("x", "0");
			map.setAttribute("y", "0");
			map.setAttribute("width", String(W));
			map.setAttribute("height", String(H));
			map.setAttribute("preserveAspectRatio", "none");
			map.setAttribute("result", "map");
			const disp = document.createElementNS(SVG_NS, "feDisplacementMap");
			disp.setAttribute("in", "SourceGraphic");
			disp.setAttribute("in2", "map");
			disp.setAttribute("scale", String(scale));
			disp.setAttribute("xChannelSelector", "R");
			disp.setAttribute("yChannelSelector", "G");
			disp.setAttribute("result", "glass");
			// Chromatic dispersion: the same displacement map runs three times at
			// slightly different strengths, then the channels are split back out and
			// summed. Only the R/G/B channel is kept per pass, so the three adds are
			// disjoint and the recombined image is exact.
			let dispR = null, dispB = null, redOnly = null, grnOnly = null, bluOnly = null;
			let addRG = null, addRGB = null, cmAlpha = null;
			if (dScale > 0) {
				const mkDisp = (scaleV, res) => {
					const d = document.createElementNS(SVG_NS, "feDisplacementMap");
					d.setAttribute("in", "SourceGraphic");
					d.setAttribute("in2", "map");
					d.setAttribute("scale", String(scaleV));
					d.setAttribute("xChannelSelector", "R");
					d.setAttribute("yChannelSelector", "G");
					d.setAttribute("result", res);
					return d;
				};
				dispR = mkDisp(scale + dScale, "dispR");
				dispB = mkDisp(Math.max(2, scale - dScale), "dispB");
				const mkChan = (inRes, row, res) => {
					const cm = document.createElementNS(SVG_NS, "feColorMatrix");
					cm.setAttribute("in", inRes);
					cm.setAttribute("type", "matrix");
					cm.setAttribute("values", row + "  0 0 0 0 1");
					cm.setAttribute("result", res);
					return cm;
				};
				redOnly = mkChan("dispR", "1 0 0 0 0  0 0 0 0 0  0 0 0 0 0", "redOnly");
				grnOnly = mkChan("glass", "0 0 0 0 0  0 1 0 0 0  0 0 0 0 0", "grnOnly");
				bluOnly = mkChan("dispB", "0 0 0 0 0  0 0 0 0 0  0 0 1 0 0", "bluOnly");
				const mkAdd = (a, b, res) => {
					const c = document.createElementNS(SVG_NS, "feComposite");
					c.setAttribute("in", a);
					c.setAttribute("in2", b);
					c.setAttribute("operator", "arithmetic");
					c.setAttribute("k1", "0");
					c.setAttribute("k2", "1");
					c.setAttribute("k3", "1");
					c.setAttribute("k4", "0");
					c.setAttribute("result", res);
					return c;
				};
				addRG = mkAdd("redOnly", "grnOnly", "rg");
				addRGB = mkAdd("rg", "bluOnly", "rgb");
				cmAlpha = document.createElementNS(SVG_NS, "feColorMatrix");
				cmAlpha.setAttribute("in", "rgb");
				cmAlpha.setAttribute("type", "matrix");
				cmAlpha.setAttribute("values", "1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 0 1");
				cmAlpha.setAttribute("result", "glassC");
			}
			// Shade pass: B<0.5 goes through table "0 1 1" (i.e. 2B) and multiplies.
			const cmShade = document.createElementNS(SVG_NS, "feColorMatrix");
			cmShade.setAttribute("in", "map");
			cmShade.setAttribute("type", "matrix");
			cmShade.setAttribute("values", "0 0 1 0 0  0 0 1 0 0  0 0 1 0 0  0 0 0 0 1");
			cmShade.setAttribute("result", "shadeSrc");
			const ctShade = document.createElementNS(SVG_NS, "feComponentTransfer");
			ctShade.setAttribute("in", "shadeSrc");
			ctShade.setAttribute("result", "shade");
			ctShade.appendChild(lensFunc("feFuncR", "0 1 1"));
			ctShade.appendChild(lensFunc("feFuncG", "0 1 1"));
			ctShade.appendChild(lensFunc("feFuncB", "0 1 1"));
			const blendShade = document.createElementNS(SVG_NS, "feBlend");
			blendShade.setAttribute("in", dScale > 0 ? "glassC" : "glass");
			blendShade.setAttribute("in2", "shade");
			blendShade.setAttribute("mode", "multiply");
			blendShade.setAttribute("result", "shaded");
			// Light pass: B>0.5 goes through table "0 0 1" and screens on top.
			const cmLight = document.createElementNS(SVG_NS, "feColorMatrix");
			cmLight.setAttribute("in", "map");
			cmLight.setAttribute("type", "matrix");
			cmLight.setAttribute("values", "0 0 1 0 0  0 0 1 0 0  0 0 1 0 0  0 0 0 0 1");
			cmLight.setAttribute("result", "lightSrc");
			const ctLight = document.createElementNS(SVG_NS, "feComponentTransfer");
			ctLight.setAttribute("in", "lightSrc");
			ctLight.setAttribute("result", "light");
			ctLight.appendChild(lensFunc("feFuncR", "0 0 1"));
			ctLight.appendChild(lensFunc("feFuncG", "0 0 1"));
			ctLight.appendChild(lensFunc("feFuncB", "0 0 1"));
			const blendLight = document.createElementNS(SVG_NS, "feBlend");
			blendLight.setAttribute("in", "shaded");
			blendLight.setAttribute("in2", "light");
			blendLight.setAttribute("mode", "screen");
			blendLight.setAttribute("result", "out");
			filter.appendChild(map);
			filter.appendChild(disp);
			if (dScale > 0) {
				filter.appendChild(dispR);
				filter.appendChild(dispB);
				filter.appendChild(redOnly);
				filter.appendChild(grnOnly);
				filter.appendChild(bluOnly);
				filter.appendChild(addRG);
				filter.appendChild(addRGB);
				filter.appendChild(cmAlpha);
			}
			filter.appendChild(cmShade);
			filter.appendChild(ctShade);
			filter.appendChild(blendShade);
			filter.appendChild(cmLight);
			filter.appendChild(ctLight);
			filter.appendChild(blendLight);
			svg.appendChild(filter);
			lensCache.set(key, id);
			// Old sizes are dead weight: the card is regenerated whenever it resizes,
			// so cap the ledger and drop the oldest filters.
			if (lensCache.size > LENS_CACHE_MAX) {
				const oldestKey = lensCache.keys().next().value;
				const oldestId = lensCache.get(oldestKey);
				lensCache.delete(oldestKey);
				const stale = document.getElementById(oldestId);
				if (stale && stale.parentNode) stale.parentNode.removeChild(stale);
			}
			try { document.documentElement.setAttribute(LENS_ROOT_ATTR, ""); } catch (_) { /* detached */ }
			return "url(#" + id + ")";
		}

		/** Lens for the arrow: one size, cached, published as a CSS variable. */
		let arrowLensKey = "";
		function paintArrowLens(arrow) {
			if (!lensOk() || !arrow) return;
			const rect = arrow.getBoundingClientRect();
			const W = Math.round(rect.width);
			const H = Math.round(rect.height);
			if (!(W > 0) || !(H > 0)) return;
			const key = W + "x" + H;
			// Set the attribute even on a cache hit: the node may be a fresh one
			// (element re-created after a style toggle) that never got marked.
			try { arrow.setAttribute(LENS_ROOT_ATTR, "1"); } catch (_) { /* detached */ }
			if (key === arrowLensKey) return;
			const side = Math.min(W, H);
			const url = installLens(
				W, H,
				side / 2,
				Math.max(8, Math.round(side * 0.30)),
				{ thickness: Math.max(8, side * 0.22), rim: 1.5, shade: 0.6, rimW: 2, specW: 2.2, spec: 0.95, absorb: 0.5, dispersion: 4 },
				0.85
			);
			if (url === null) return;
			arrowLensKey = key;
			try { document.documentElement.style.setProperty("--ap-lens-arrow", url); } catch (_) { /* detached */ }
		}

		/** Lens for the outline card: sized to the card as laid out right now. */
		function paintCardLens(card) {
			if (!lensOk() || !card) return;
			const W = Math.round(card.offsetWidth);
			const H = Math.round(card.offsetHeight);
			if (!(W > 0) || !(H > 0)) return;
			const url = installLens(
				W, H,
				18,
				26,
				{ thickness: 18, rim: 1.7, shade: 0.62, rimW: 3, specW: 3.4, spec: 1.05, absorb: 0.55, dispersion: 8 },
				0.9
			);
			if (url === null) return;
			try {
				card.style.setProperty("--ap-lens-card", url);
				card.setAttribute(LENS_ROOT_ATTR, "1");
			} catch (_) { /* detached */ }
		}

		// ── the outline pill ────────────────────────────────────────────────
		// With the turn outline enabled, the arrow button gains a three-bar
		// hamburger child. The button's CSS widens it into a capsule on hover
		// and the hamburger opens the outline card for the question currently
		// at the viewport top (see createOutline's pill block).
		const PILL_ATTR = "data-ap-pill";
		const PILL_OPEN_ATTR = "data-ap-outline-open";
		// JS-driven "show the capsule" flag: auto mode keeps it on, hover mode uses
		// it only for the linger window after the pointer leaves the arrow.
		const PILL_SHOW_ATTR = "data-ap-pill-show";
		// Mirrors :focus-visible inside the arrow's pill (keyboard focus on the
		// hamburger also has to widen it). Kept as an attribute instead of a
		// CSS :has() selector: :has() on this ancestor makes Chromium run its
		// subtree invalidation check on every DOM/style mutation.
		const PILL_FOCUS_ATTR = "data-ap-pill-focus";
		// Mirrors :hover on the arrow. The hover rule lifts the button 2px, which
		// would move the hit box out from under a cursor resting on its bottom
		// edge (:hover flips off → the button drops → :hover flips on → flicker).
		// The attribute is set on pointerenter and only cleared once the pointer
		// leaves the button's resting box, so the lifted look stays put. The CSS
		// hover rules accept either :hover or this attribute.
		const HOVER_ATTR = "data-ap-hover";
		// Which icon of the capsule the pointer is on ("arrow" | "ham"). Written
		// next to HOVER_ATTR so the round hover lens (CSS "Icon hover lens")
		// survives the 2px lift dropping :hover; the CSS accepts either.
		const LENS_ATTR = "data-ap-lens";
		const PILL_BTN_CLASS = "ap-pillOutline";
		const SVG_NS_PILL = "http://www.w3.org/2000/svg";
		// Set by createOutline; lets the arrow click hook reach the outline.
		let pillOutlineApi = null;

		function makePillHamburger() {
			const ham = document.createElement("span");
			ham.className = PILL_BTN_CLASS;
			ham.setAttribute("role", "button");
			ham.setAttribute("tabindex", "0");
			ham.setAttribute("aria-label", "展开当前回答大纲");
			ham.setAttribute("aria-haspopup", "dialog");
			ham.setAttribute("aria-expanded", "false");
			const svg = document.createElementNS(SVG_NS_PILL, "svg");
			svg.setAttribute("viewBox", "0 0 16 16");
			svg.setAttribute("width", "16");
			svg.setAttribute("height", "16");
			svg.setAttribute("aria-hidden", "true");
			const path = document.createElementNS(SVG_NS_PILL, "path");
			path.setAttribute("d", "M3 4.5h10M3 8h10M3 11.5h10");
			path.setAttribute("fill", "none");
			path.setAttribute("stroke", "currentColor");
			path.setAttribute("stroke-width", "1.6");
			path.setAttribute("stroke-linecap", "round");
			svg.appendChild(path);
			ham.appendChild(svg);
			return ham;
		}

		/** Keep the arrow's hamburger (and its capsule styling) in sync with cfg. */
		function paintPill(arrow, cfg) {
			if (!arrow) return;
			if (!cfg.outline) {
				if (arrow.hasAttribute(PILL_ATTR)) arrow.removeAttribute(PILL_ATTR);
				if (arrow.hasAttribute(PILL_OPEN_ATTR)) arrow.removeAttribute(PILL_OPEN_ATTR);
				if (arrow.hasAttribute(PILL_SHOW_ATTR)) arrow.removeAttribute(PILL_SHOW_ATTR);
				if (arrow.hasAttribute(PILL_FOCUS_ATTR)) arrow.removeAttribute(PILL_FOCUS_ATTR);
				const stale = arrow.querySelector("." + PILL_BTN_CLASS);
				if (stale) stale.remove();
				const capSync = capsuleSyncs.get(arrow);
				if (capSync !== undefined) capSync();
				return;
			}
			if (arrow.getAttribute(PILL_ATTR) !== "1") arrow.setAttribute(PILL_ATTR, "1");
			if (!arrow.querySelector("." + PILL_BTN_CLASS)) {
				arrow.insertBefore(makePillHamburger(), arrow.firstChild);
			}
		}

		// ── the arrow's DOM contract ─────────────────────────────────────────
		// The shipped arrow lives in the chat frame's sticky slot. Its class hash is
		// build-specific, so discovery matches on the stable part of the name and
		// falls back to any direct button child of the slot.
		const ARROW_ATTR = "data-answer-pin-arrow";
		const ANIM_ATTR = "data-answer-pin-anim";
		let cachedArrow = null;
		// Exit-animation snapshot: while the real arrow is mounted we keep a detached
		// clone of it plus its last screen rect. When React unmounts the button we
		// drop this clone in as a fixed "ghost" that fades out, because DSH removes
		// the element outright and a CSS transition would have nothing to animate.
		let lastArrowClone = null;
		let lastArrowRect = null;
		let lastArrowNode = null;
		let lastArrowAnim = null;
		let lastArrowSig = "";
		let lastArrowRectAt = 0;
		let lastArrowRectSig = "";

		function findArrow(scroller) {
			const slot = scroller.querySelector('[class*="toBottomSlot"]');
			if (slot) {
				const direct = slot.querySelector("button:not(.ap-arrow-ghost)");
				if (direct) return direct;
			}
			const any = scroller.querySelector('[class*="toBottom"] button:not(.ap-arrow-ghost)');
			if (any && any.tagName === "BUTTON") return any;
			return null;
		}

		/** Drop a fading clone at the arrow's last position, then clean it up. */
		function spawnGhost() {
			if (lastArrowClone === null || lastArrowRect === null) return;
			const r = lastArrowRect;
			if (r.width <= 0 || r.height <= 0) return;
			const ghost = lastArrowClone.cloneNode(true);
			ghost.classList.add("ap-arrow-ghost");
			// The icon capsule is live-driven; its frozen clone would keep the last
			// transform through the collapse and no JS would move it any more.
			for (const cp of ghost.querySelectorAll(".ap-iconCapsule")) cp.remove();
			// The clone copies the hover mirror too; a ghost must never look hovered.
			ghost.removeAttribute(HOVER_ATTR);
			ghost.removeAttribute(LENS_ATTR);
			ghost.removeAttribute(PILL_FOCUS_ATTR);
			// Carry the animation mode onto the ghost so the exit curve matches the
			// entrance (pure fade in place stays in place, rise mode drifts down).
			if (lastArrowAnim !== null) ghost.setAttribute(ANIM_ATTR, lastArrowAnim);
			const pillGhost = ghost.getAttribute(PILL_ATTR) === "1";
			// An expanded pill (hover/open, so wider than the 34px round arrow)
			// collapses left→right before fading. Drop data-ap-pill on the ghost so
			// the 34px !important width rule no longer applies, then let the
			// keyframes animate the inline width down to the round arrow.
			const pillExpanded = pillGhost && r.width > 44;
			ghost.style.left = r.left + "px";
			ghost.style.top = r.top + "px";
			ghost.style.width = r.width + "px";
			ghost.style.height = r.height + "px";
			if (pillGhost && !pillExpanded) {
				// The rect may have been measured mid entrance animation (scaled),
				// while the pill CSS forces the ghost to 34px — pin its right edge
				// and bottom to the arrow's so the hand-off doesn't jump. The inline
				// width must be !important: otherwise the expanded pill's 64px CSS
				// (data-ap-pill + data-ap-pill-show, copied with the clone) outranks
				// it and the ghost would render 34px wide but 64px wide in effect,
				// sticking out to the right of the real arrow.
				ghost.style.setProperty("width", "34px", "important");
				ghost.style.setProperty("height", "34px", "important");
				ghost.style.left = (r.left + r.width - 34) + "px";
				ghost.style.top = (r.top + r.height - 34) + "px";
				ghost.removeAttribute(PILL_SHOW_ATTR);
				ghost.removeAttribute(PILL_OPEN_ATTR);
			}
			if (pillExpanded) {
				ghost.removeAttribute(PILL_ATTR);
				// The show flag is keyed on data-ap-pill too; drop it so the ghost's
				// 34px !important width can never outrank the collapse keyframes.
				ghost.removeAttribute(PILL_SHOW_ATTR);
				ghost.removeAttribute(PILL_OPEN_ATTR);
				ghost.classList.add("ap-arrow-ghost-pill");
			}
			// Keep data-answer-pin-arrow on the ghost so it inherits the liquid-glass
			// look. findArrow() excludes .ap-arrow-ghost, so it can never be mistaken
			// for the live arrow or receive a click hook.
			let removed = false;
			const remove = () => { if (removed) return; removed = true; ghost.remove(); };
			ghost.addEventListener("animationend", (event) => {
				if (event.target === ghost) remove();
			}, { once: true });
			document.body.appendChild(ghost);
			// Fallback if the animation never fires: exit runs at 0.8x the entrance
			// duration, so base the timer on the active mode's slider value + buffer.
			const base = animDurations[lastArrowAnim || "move"] || 220;
			if (pillExpanded) {
				// Reverse the live expansion: force a layout pass at the expanded
				// size first, then shrink to the 34px round arrow with the same
				// 260ms curve and the right edge pinned. transitionend hands over to
				// the exit keyframes ('ap-arrow-ghost-pill-out').
				let collapsed = false;
				const finishCollapse = () => {
					if (collapsed || removed) return;
					collapsed = true;
					ghost.classList.add("ap-arrow-ghost-pill-out");
				};
				ghost.addEventListener("transitionend", (event) => {
					if (event.target === ghost && event.propertyName === "width") finishCollapse();
				});
				// Hover only lifts the live arrow 2px now (no scale), so its measured
				// box is already the 34px round arrow — just 2px higher. Re-centre
				// anyway in case a style ever changes the measured height again.
				ghost.style.height = "34px";
				ghost.style.top = (r.top + (r.height - 34) / 2) + "px";
				void ghost.offsetWidth;
				ghost.style.left = (r.left + r.width - 34) + "px";
				ghost.style.width = "34px";
				ghost.classList.add("ap-arrow-ghost-pill-collapsing");
				// The width may already be 34px (nothing to transition); make sure the
				// exit still runs after the same beat. The margin also covers a
				// transitionend that never arrives on a slow frame.
				const t1 = setTimeout(finishCollapse, 460);
				const t2 = setTimeout(remove, 460 + base * 0.8 + 200);
				ghostTimers.add(t1); ghostTimers.add(t2);
			} else {
				const t3 = setTimeout(remove, base * 0.8 + 160);
				ghostTimers.add(t3);
			}
		}

		// Arrows already given a capture-phase click hook (one per arrow element).
		const armedArrows = new WeakSet();
		// Arrows whose pill width is mid-transition: the hamburger slides under a
		// stationary cursor during the 34→64px expansion, so the pointer watcher must
		// not chase that transient hit when it picks the capsule target.
		const pillAnimating = new WeakSet();
		// arrow -> its capSync (defined inside armArrow).
		const capsuleSyncs = new WeakMap();
		// Teardown for everything armArrow installs on DSH's own arrow node
		// (0.8.54): the abort controller removes the listeners, arrowObservers
		// holds the ResizeObserver to disconnect. Without this a disabled or
		// hot-reloaded plugin kept hijacking the arrow click.
		const arrowAborts = new Map();
		const arrowObservers = new Map();
		// Ghost timers (S1-1): track fire-and-forget setTimeout ids from spawnGhost
		// so disarmArrowHooks can cancel them on dispose.
		const ghostTimers = new Set();
		// Abort controller of the document-level pointermove watcher for HOVER_ATTR.
		let hoverWatchAbort = null;
		// Arrows that currently carry HOVER_ATTR. Kept so the pointermove watcher
		// does not have to query the whole document (10k+ nodes) on every move.
		const hoverArrows = new Set();
		// The last pointer position the watcher saw. The capsule's width transition
		// can slide an icon out from under a stationary cursor without a further
		// pointermove, so transitionend re-reads the lens with these coordinates.
		let lastPointerX = -1;
		let lastPointerY = -1;
		// Scrollports already watching for a manual gesture that should cut a glide short.
		const armedScrollers = new WeakSet();
		// Teardown for armScroller's gesture listeners (see arrowAborts).
		const scrollerAborts = new Map();
		// The live controller, so the arrow hook can tell qianwen mode to follow the tail.
		let currentController = null;
		/** Cancels any post-glide landing guard; installed by the outline module. */
		let cancelLandGuardFn = null;
		/**
		 * Drop the smoother's `translateY` compensation before measuring a jump
		 * target. The compensation is a transform on the content column, so it
		 * moves every `getBoundingClientRect()` inside it. Measuring while one is
		 * live adds that offset to the computed scroll target — the jump lands
		 * short by exactly the residual, and repeated clicks walk the viewport.
		 * The controller installs the real flush; until then this is a no-op.
		 */
		let dropCompensation = () => {};

		/** A real scroll gesture mid-glide means the reader took over: stop animating. */
		function armScroller(scroller) {
			if (armedScrollers.has(scroller)) return;
			armedScrollers.add(scroller);
			const abort = new AbortController();
			scrollerAborts.set(scroller, abort);
			const stop = (event) => {
				if (event && event.isTrusted === false) return;
				// Wheel/pointer events from a popup list inside the scroll area (the
				// composer's command list, menus) bubble here but are not a gesture on
				// the conversation: ignore them, or opening the "+" list floods the diag
				// and cancels a live glide for nothing.
				if (event && event.target && event.target.closest && event.target.closest('[role="listbox"],[role="menu"]')) return;
				diag("gesture", { via: "scroller" });
				cancelScrollAnim();
				if (cancelLandGuardFn !== null) cancelLandGuardFn();
				// A manual gesture during qianwen's glide wins; the auto-pin hold is
				// keyed to the running marker and restarts naturally on the next turn.
			};
			scroller.addEventListener("wheel", stop, { passive: true, signal: abort.signal });
			scroller.addEventListener("touchstart", stop, { passive: true, signal: abort.signal });
			scroller.addEventListener("pointerdown", stop, { passive: true, signal: abort.signal });
		}

		/**
		 * Undo everything armArrow / armScroller installed (0.8.54). Called from
		 * the controller's dispose: the arrow element belongs to DSH and outlives
		 * the plugin, so without this its listeners stayed active after the plugin
		 * was disabled or reloaded (click still hijacked; a hot reload, which
		 * re-evaluates the module and makes a fresh WeakSet, even armed the same
		 * arrow twice).
		 */
		function disarmArrowHooks() {
			for (const arrow of Array.from(arrowAborts.keys())) {
				const abort = arrowAborts.get(arrow);
				arrowAborts.delete(arrow);
				try { abort.abort(); } catch (_) {}
				armedArrows.delete(arrow);
				capsuleSyncs.delete(arrow);
				hoverArrows.delete(arrow);
				arrow.removeAttribute(PILL_FOCUS_ATTR);
				const ro = arrowObservers.get(arrow);
				if (ro !== undefined) {
					arrowObservers.delete(arrow);
					try { ro.disconnect(); } catch (_) {}
				}
			}
			hoverArrows.clear();
			// Cancel any pending ghost timers (S1-1).
			for (const id of ghostTimers) clearTimeout(id);
			ghostTimers.clear();
			if (hoverWatchAbort !== null) {
				try { hoverWatchAbort.abort(); } catch (_) {}
				hoverWatchAbort = null;
			}
		}

		function disarmScrollerHooks() {
			for (const scroller of Array.from(scrollerAborts.keys())) {
				const abort = scrollerAborts.get(scroller);
				scrollerAborts.delete(scroller);
				armedScrollers.delete(scroller);
				try { abort.abort(); } catch (_) {}
			}
		}

		/**
		 * Take over the arrow click so it glides to the floor instead of the shipped
		 * instant jump. A capture listener on the button runs at the target before
		 * React's root-level bubble handler, so stopPropagation here suppresses the
		 * stock `returnToBottom` without touching the chat package. When the feature
		 * is off, the hook is inert: the click bubbles to the shipped handler and the
		 * stock instant jump is preserved.
		 */
		// Which of the capsule's two icons the pointer (x, y) is over. The
		// hamburger exists in the DOM even before it is revealed
		// (pointer-events:none), so its computed pointer-events tells whether it
		// currently owns the hit test.
		function lensAt(arrow, x, y) {
			const ham = arrow.querySelector("." + PILL_BTN_CLASS);
			if (ham !== null && window.getComputedStyle(ham).pointerEvents !== "none") {
				const hr = ham.getBoundingClientRect();
				if (x >= hr.left && x <= hr.right && y >= hr.top && y <= hr.bottom) return "ham";
			}
			return "arrow";
		}

		function armArrow(scroller, arrow) {
			if (armedArrows.has(arrow)) return;
			armedArrows.add(arrow);
			const abort = new AbortController();
			const signal = abort.signal;
			arrowAborts.set(arrow, abort);
			// The pill width transition (34→64px, 260ms) ends without any DOM mutation:
			// pass() is only scheduled by the MutationObserver, so the exit snapshot
			// would keep the early, half-expanded rect measured at mount and the ghost
			// would collapse from the wrong geometry. Watch the button's box so the
			// snapshot follows the transition to its final size.
			if (typeof ResizeObserver === "function") {
				try {
					// Remember the box here directly: schedule()/pass() live in
					// createController's closure, not in reach of this module scope.
					const ro = new ResizeObserver(() => {
						if (!arrow.isConnected) return;
						const r = arrow.getBoundingClientRect();
						if (r.width > 0 && r.height > 0) lastArrowRect = { left: r.left, top: r.top, width: r.width, height: r.height };
					});
					ro.observe(arrow);
					arrowObservers.set(arrow, ro);
				} catch (_) { /* no observer: painting while streaming still measures */ }
			}
			// Set while we re-dispatch a clean click to hand control back to DSH;
			// our capture handler must let that one bubble to the stock handler.
			let handingOff = false;
			arrow.addEventListener("click", (event) => {
				if (handingOff) return;
				// The hamburger inside the pill is the outline button, not "jump to
				// bottom": it must never reach the stock returnToBottom handler.
				const ham = event.target && event.target.closest ? event.target.closest("." + PILL_BTN_CLASS) : null;
				if (ham && arrow.contains(ham)) {
					event.preventDefault();
					event.stopPropagation();
						cancelScrollAnim();
					if (pillOutlineApi !== null) pillOutlineApi.togglePill(arrow);
					return;
				}
				const cfg = store().get();
				diag("arrowClick", { mode: cfg.mode, top: Math.round(scroller.scrollTop) });
				event.stopPropagation();
				cancelScrollAnim();
				// Going back to the floor: the outline card's anchor is about to vanish.
				if (pillOutlineApi !== null) pillOutlineApi.closePill(false);
				const managesTail = cfg.mode !== "off" && currentController !== null;
				if (managesTail) currentController.handoffStart();
				const floor = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
				animateScroll(scroller, floor, cfg.returnMs, () => {
					if (!managesTail) return;
					// Give the tail back to DSH's own returnToBottom so native follow
					// resumes, then (in pin mode) let smooth follow take over from floor.
					handingOff = true;
					try { arrow.click(); } catch (_) { /* arrow may have unmounted */ }
					finally { handingOff = false; }
					if (cfg.mode === "pin" && currentController !== null && typeof currentController.resumeFollow === "function") {
						currentController.resumeFollow();
					}
				});
			}, { capture: true, signal });
			// A span[role=button] does not turn Enter/Space into a click by itself.
			arrow.addEventListener("keydown", (event) => {
				if (event.key !== "Enter" && event.key !== " ") return;
				const ham = event.target && event.target.closest ? event.target.closest("." + PILL_BTN_CLASS) : null;
				if (!ham || !arrow.contains(ham)) return;
				event.preventDefault();
				event.stopPropagation();
				if (pillOutlineApi !== null) pillOutlineApi.togglePill(arrow);
			}, { signal });
			// Pointer enter/leave of the capsule. CSS :hover handles the expansion
			// itself; these calls only let the outline module keep the capsule open
			// for `pillLeaveMs` after the pointer leaves (hover mode) and clear the
			// show flag that auto mode owns.
			//
			// The hover style lifts the button 2px (transform), which moves the hit
			// box out from under a cursor resting on the bottom edge: :hover flips
			// off, the button drops, :hover flips on — a visible flicker. So mirror
			// :hover into HOVER_ATTR (the CSS hover rules accept either) and clear
			// it only once the pointer is outside the *resting* box — the lifted
			// box plus the 2px it rose from.
			const insideHoverBox = (x, y) => {
				const r = arrow.getBoundingClientRect();
				const extra = arrow.hasAttribute(HOVER_ATTR) ? 2 : 0;
				return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom + extra;
			};
			arrow.addEventListener("pointerenter", (event) => {
				arrow.setAttribute(HOVER_ATTR, "1");
				hoverArrows.add(arrow);
				arrow.setAttribute(LENS_ATTR, lensAt(arrow, event.clientX, event.clientY));
				if (pillOutlineApi !== null) pillOutlineApi.pillPointer(true, arrow);
				capSync();
			}, { signal });
			arrow.addEventListener("pointerleave", (event) => {
				// Still on the strip the button rose from: keep the lifted look and
				// let the document pointermove watcher decide when the pointer is out.
				if (insideHoverBox(event.clientX, event.clientY)) return;
				arrow.removeAttribute(HOVER_ATTR);
				hoverArrows.delete(arrow);
				arrow.removeAttribute(LENS_ATTR);
				if (pillOutlineApi !== null) pillOutlineApi.pillPointer(false, arrow);
				capSync();
			}, { signal });
			// ── the sliding icon capsule ─────────────────────────────────────
			// A single 24px glass disc marks the active icon (chevron or hamburger).
			// It springs between the two icon centres with the same physics as the
			// outline selection capsule: stretched along its travel and settling with
			// a small elastic overshoot. data-ap-lens (written by the pointer
			// watcher / transitionend) picks the target; the disc itself is driven
			// here, not by CSS :hover rules.
			const capsule = document.createElement("span");
			capsule.className = "ap-iconCapsule";
			capsule.setAttribute("aria-hidden", "true");
			arrow.appendChild(capsule);
			const CAP_R = 12;       // half the 24px disc
			const CAP_K = SPRING_K;      // same spring as the outline selection capsule
			const CAP_C = SPRING_C;       // ζ ≈ 0.68: visible but smaller overshoot (~5%)
			const CAP_SUB = 1 / 240;
			let capOn = false;
			let capMode = "arrow";
			let capX = 0, capV = 0, capT = 0;
			let capRaf = 0, capLast = 0;

			function capStop() { if (capRaf !== 0) { cancelAnimationFrame(capRaf); capRaf = 0; } }
			function capRest() {
				capsule.style.transformOrigin = "left center";
				capsule.style.transform = "translate3d(" + capX.toFixed(2) + "px,0,0)";
			}
			function capTargetFor(mode) {
				const ar = arrow.getBoundingClientRect();
				const icon = mode === "ham"
					? arrow.querySelector("." + PILL_BTN_CLASS)
					: arrow.querySelector(":scope > svg");
				if (icon === null) return null;
				const r = icon.getBoundingClientRect();
				if (r.width <= 0) return null;
				return r.left + r.width / 2 - ar.left - arrow.clientLeft - CAP_R;
			}
			function capFrame(now) {
				capRaf = 0;
				if (!capsule.isConnected || !capOn) return;
				const t = capTargetFor(capMode);
				if (t !== null) capT = t;
				// While the pill's width transition runs, the chevron's centre is
				// pinned to the right edge: its target relative to the button's left
				// edge slides by the full 42px. Snap to the icon there instead of
				// letting the spring lag behind it; the spring takes over again once
				// the pill has settled.
				if (pillAnimating.has(arrow) && capMode === "arrow") {
					capX = capT; capV = 0;
					capRest();
					capLast = performance.now();
					capRaf = requestAnimationFrame(capFrame);
					return;
				}
				let dt = (now - capLast) / 1000;
				capLast = now;
				if (!(dt > 0)) dt = 1 / 60;
				if (dt > 0.05) dt = 0.05;
				const n = Math.max(1, Math.ceil(dt / CAP_SUB));
				const step = dt / n;
				for (let i = 0; i < n; i++) {
					capV += (-CAP_K * (capX - capT) - CAP_C * capV) * step;
					capX += capV * step;
				}
				if (Math.abs(capX - capT) < 0.3 && Math.abs(capV) < 12) {
					capX = capT; capV = 0;
					capRest();
					return;
				}
				// Stretch along the direction of travel — same amount curve and the
				// same centre anchor the account-menu capsule uses.
				capsule.style.transformOrigin = "50% 50%";
				capsule.style.transform =
					"translate3d(" + capX.toFixed(2) + "px,0,0) scaleX(" +
					(1 + Math.min(0.26, Math.abs(capV) * 0.00042)).toFixed(4) + ")";
				capRaf = requestAnimationFrame(capFrame);
			}
			function capSync() {
				let mode = null;
				if (arrow.hasAttribute(HOVER_ATTR)) {
					mode = arrow.getAttribute(LENS_ATTR) === "ham" ? "ham" : "arrow";
				} else if (arrow.hasAttribute(PILL_OPEN_ATTR)) {
					// The hamburger's outline is open: it stays the selected icon.
					mode = "ham";
				} else if (arrow.matches(":focus-visible")) {
					mode = "arrow";
				} else {
					const fv = arrow.querySelector(":focus-visible");
					if (fv !== null) mode = fv.closest("." + PILL_BTN_CLASS) !== null ? "ham" : "arrow";
				}
				// Same states as the icon capsule above, written on the button too:
				// the widened-pill CSS keyed on this attribute replaces an ancestor
				// :has(:focus-visible), which made Chromium scan the subtree on
				// every DOM/style mutation.
				const focusVisible = arrow.matches(":focus-visible") || arrow.querySelector(":focus-visible") !== null;
				if (focusVisible) {
					if (arrow.getAttribute(PILL_FOCUS_ATTR) !== "1") arrow.setAttribute(PILL_FOCUS_ATTR, "1");
				} else if (arrow.hasAttribute(PILL_FOCUS_ATTR)) {
					arrow.removeAttribute(PILL_FOCUS_ATTR);
				}
				if (mode === null) {
					if (capOn) { capOn = false; capStop(); capsule.style.opacity = "0"; }
					return;
				}
				const t = capTargetFor(mode);
				if (t === null) {
					// The icon is gone (e.g. the hamburger was removed when the outline was turned off): drop the capsule.
					if (capOn) { capOn = false; capStop(); capsule.style.opacity = "0"; }
					return;
				}
				capMode = mode;
				if (!capOn) {
					capOn = true;
					capX = t; capV = 0; capT = t;
					capRest();
					capsule.style.opacity = "1";
					if (prefersReducedMotion()) return;
					capLast = performance.now();
					if (capRaf === 0) capRaf = requestAnimationFrame(capFrame);
					return;
				}
				capT = t;
				if (prefersReducedMotion()) { capStop(); capX = t; capV = 0; capRest(); return; }
				capLast = performance.now();
				if (capRaf === 0) capRaf = requestAnimationFrame(capFrame);
			}
			arrow.addEventListener("focusin", capSync, { signal });
			arrow.addEventListener("focusout", () => { setTimeout(capSync, 0); }, { signal });

			// The width transition slides the hamburger under a stationary cursor
			// and then away again. Mark the transition so the pointer watcher does
			// not chase that transient hit, let the capsule snap to the chevron while
			// the pill is moving, then re-read the icon under the pointer once the
			// pill has settled.
			arrow.addEventListener("transitionrun", (event) => {
				if (event.target === arrow && event.propertyName === "width") pillAnimating.add(arrow);
			}, { signal });
			arrow.addEventListener("transitioncancel", (event) => {
				if (event.target !== arrow || event.propertyName !== "width") return;
				pillAnimating.delete(arrow);
				capSync();
			}, { signal });
			arrow.addEventListener("transitionend", (event) => {
				if (event.target !== arrow || event.propertyName !== "width") return;
				pillAnimating.delete(arrow);
				if (arrow.hasAttribute(HOVER_ATTR)) arrow.setAttribute(LENS_ATTR, lensAt(arrow, lastPointerX, lastPointerY));
				capSync();
			}, { signal });
			if (hoverWatchAbort === null) {
				hoverWatchAbort = new AbortController();
				// S2-1: throttle pointermove processing to at most once per frame.
				// The raw handler only records coordinates; the actual hover check
				// runs in the next rAF so multiple events per frame coalesce.
				let hoverRafScheduled = false;
				const processHover = () => {
					hoverRafScheduled = false;
					if (hoverArrows.size === 0) return;
					const px = lastPointerX, py = lastPointerY;
					for (const a of hoverArrows) {
						if (!a.isConnected || !a.hasAttribute(HOVER_ATTR)) { hoverArrows.delete(a); continue; }
						const r = a.getBoundingClientRect();
						if (px >= r.left && px <= r.right && py >= r.top && py <= r.bottom + 2) {
							// Keep the lens on the icon the pointer is actually on. Mid-width-
							// transition the hamburger is still sliding through the spot the
							// cursor rests on — not a real hover, so don't follow it.
							if (pillAnimating.has(a)) continue;
							const next = lensAt(a, px, py);
							if (a.getAttribute(LENS_ATTR) !== next) {
								a.setAttribute(LENS_ATTR, next);
								const sync = capsuleSyncs.get(a);
								if (sync !== undefined) sync();
							}
							continue;
						}
						a.removeAttribute(HOVER_ATTR);
						hoverArrows.delete(a);
						a.removeAttribute(LENS_ATTR);
						const sync = capsuleSyncs.get(a);
						if (sync !== undefined) sync();
						if (pillOutlineApi !== null) pillOutlineApi.pillPointer(false, a);
					}
				};
				document.addEventListener("pointermove", (event) => {
					lastPointerX = event.clientX;
					lastPointerY = event.clientY;
					if (!hoverRafScheduled && hoverArrows.size > 0) {
						hoverRafScheduled = true;
						requestAnimationFrame(processHover);
					}
				}, { capture: true, signal: hoverWatchAbort.signal });
			}
			capsuleSyncs.set(arrow, capSync);
		}

		function paintArrow(scroller, cfg) {
			armScroller(scroller);
			const want = cfg.style;
			// Reuse the last hit while it is still in the document: streaming calls this
			// once per frame, and the arrow only appears when the reader leaves the tail.
			if (cachedArrow !== null && !cachedArrow.isConnected) {
				// The arrow was unmounted by DSH (reader returned to the tail). Play the
				// exit ghost from its frozen snapshot before forgetting it.
				if (want !== null && lastArrowNode === cachedArrow) spawnGhost();
				cachedArrow = null;
				lastArrowNode = null;
				lastArrowClone = null;
				lastArrowRect = null;
				lastArrowAnim = null;
				if (pillOutlineApi !== null) pillOutlineApi.onArrowLost();
			}
			if (cachedArrow === null) cachedArrow = findArrow(scroller);
			const arrow = cachedArrow;
			if (arrow === null) return;
			if (want !== null) armArrow(scroller, arrow);
			if (want === null) {
				if (arrow.hasAttribute(ARROW_ATTR)) arrow.removeAttribute(ARROW_ATTR);
				if (arrow.hasAttribute(ANIM_ATTR)) arrow.removeAttribute(ANIM_ATTR);
				return;
			}
			if (arrow.getAttribute(ARROW_ATTR) !== want) arrow.setAttribute(ARROW_ATTR, want);
			const anim = cfg.anim === "fade" ? "fade" : "move";
			if (arrow.getAttribute(ANIM_ATTR) !== anim) arrow.setAttribute(ANIM_ATTR, anim);
			paintPill(arrow, cfg);
			if (pillOutlineApi !== null) pillOutlineApi.syncAuto(arrow);
			lastArrowAnim = anim;
			// Snapshot the styled arrow for the exit ghost. Clone AFTER setting
			// ARROW_ATTR so the copy carries the liquid-glass/plain look; re-clone
			// whenever the pill state changes (show / open / pill): the ghost is built
			// from this copy, and a stale data-ap-pill-show flag would let the 64px
			// !important expanded width win over the collapse animation.
			const arrowSig = [
				arrow.getAttribute(PILL_ATTR) || "",
				arrow.getAttribute(PILL_SHOW_ATTR) || "",
				arrow.getAttribute(PILL_OPEN_ATTR) || "",
				anim
			].join("|");
			if (lastArrowNode !== arrow || lastArrowClone === null || lastArrowSig !== arrowSig) {
				lastArrowNode = arrow;
				lastArrowClone = arrow.cloneNode(true);
				lastArrowClone.classList.remove("ap-arrow-ghost");
				lastArrowSig = arrowSig;
			}
			// The exit ghost is the only reader of this box. Measuring it on every
			// pass forced a layout (~29ms) inside every glide frame; an unchanged
			// arrow only needs a fresh rect when its own state changed or once in a
			// while (a layout shift the reader did not cause).
			const nowMs = performance.now();
			if (lastArrowRect === null || lastArrowRectSig !== arrowSig || nowMs - lastArrowRectAt > 250) {
				const rect = arrow.getBoundingClientRect();
				if (rect.width > 0 && rect.height > 0) lastArrowRect = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
				lastArrowRectAt = nowMs;
				lastArrowRectSig = arrowSig;
			}
			// Give the disc its displacement map. Cheap after the first call: the
			// size is cached, so this only rebuilds when the arrow is resized.
			if (want === "glass") paintArrowLens(arrow);
		}

		function unpaintAll() {
			cachedArrow = null;
			lastArrowNode = null;
			lastArrowClone = null;
			lastArrowRect = null;
			lastArrowAnim = null;
			lastArrowSig = "";
			for (const el of document.querySelectorAll(`[${ARROW_ATTR}]`)) el.removeAttribute(ARROW_ATTR);
			for (const el of document.querySelectorAll(`[${ANIM_ATTR}]`)) el.removeAttribute(ANIM_ATTR);
			for (const el of document.querySelectorAll(".ap-arrow-ghost")) el.remove();
			for (const el of document.querySelectorAll("." + PILL_BTN_CLASS)) el.remove();
			for (const el of document.querySelectorAll(".ap-iconCapsule")) el.remove();
			for (const el of document.querySelectorAll(`[${PILL_ATTR}]`)) el.removeAttribute(PILL_ATTR);
			for (const el of document.querySelectorAll(`[${PILL_OPEN_ATTR}]`)) el.removeAttribute(PILL_OPEN_ATTR);
			if (pillOutlineApi !== null) pillOutlineApi.closePill(false);
		}

		// ── smooth scrolling ────────────────────────────────────────────────
		/** Duration of the pin glide (tail → answer start), in milliseconds. */
		const PIN_ANIM_MS = 360;
		/** Cubic ease-out: quick off the mark, settling gently at the landing. */
		function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
		let activeScrollAnim = null;

		let reducedMqlCache = null;
		function prefersReducedMotion() {
			if (typeof matchMedia !== "function") return false;
			try {
				if (reducedMqlCache === null) reducedMqlCache = matchMedia("(prefers-reduced-motion: reduce)");
				return reducedMqlCache.matches;
			} catch (_) { return false; }
		}

		function cancelScrollAnim() {
			if (activeScrollAnim !== null) {
				cancelAnimationFrame(activeScrollAnim);
				activeScrollAnim = null;
			}
			if (activeNativeCancel !== null) {
				const fn = activeNativeCancel;
				activeNativeCancel = null;
				try { fn(); } catch (_) {}
			}
		}

		/**
		 * Glide the scrollport to an absolute offset on a fixed-duration rAF clock.
		 * DSH attributes any scroll it did not write itself to the reader, so these
		 * writes are never pulled back to the tail; when the glide settles, its
		 * 500ms reader sample lands follow intent at the destination — false up at
		 * the answer start, true back at the floor — which is exactly what both
		 * behaviours want. A manual scroll gesture cancels the glide early.
		 *
		 * `options.alwaysAnimate` makes a short hop animate like a long one. The
		 * 24px tolerance below is right for the tail-follow pin — such a hop is
		 * inside DSH's follow slack and must not fight it — but wrong for an
		 * outline click, where two rows a few pixels apart must still feel the
		 * same as two rows a screen apart.
		 */
		/**
		 * Exit DSH's "preserving" / manual-paging mode and any pending navigation jump
		 * before a programmatic glide or landing. While `viewport.preserving` is on,
		 * ChatViewport.preserve() re-applies its saved paging anchor on every commit
		 * and resize — only a reader intent (wheel / pointer / touch) clears it via
		 * ChatViewport.onIntent, and programmatic `scrollTop` writes never count as a
		 * reader gesture. Our own listeners ignore untrusted events, so this synthetic
		 * wheel only reaches the host.
		 */
		let hostPreserveReleaseAt = 0;
		let lastPinTarget = null;
		let activeNativeCancel = null;
		function releaseHostPreserving(node, force) {
			if (node === null) return;
			const t = Date.now();
			if (!force && t - hostPreserveReleaseAt < 150) return;
			hostPreserveReleaseAt = t;
			try { node.dispatchEvent(new WheelEvent("wheel", { bubbles: false, cancelable: true })); } catch (_) {}
		}

		function animateScroll(scroller, targetTop, duration, onDone, options) {
			releaseHostPreserving(scroller, true);
			cancelScrollAnim();
			const floor = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
			const target = Math.max(0, Math.min(floor, targetTop));
			const start = scroller.scrollTop;
			const dist = target - start;
			diag("glide:start", { from: Math.round(start), to: Math.round(target), dist: Math.round(dist), ms: duration, always: !!(options && options.alwaysAnimate) });
			const alwaysAnimate = options !== undefined && options.alwaysAnimate === true;
			const finish = () => {
				activeScrollAnim = null;
				diag("glide:finish", { top: Math.round(scroller.scrollTop) });
				if (typeof onDone === "function") onDone();
			};
			// Sub-threshold moves are inside DSH's follow tolerance: a short hop is
			// both invisible and safe from being folded back into a follow jump.
			// A zero duration is the "instant" end of the slider.
			if (duration <= 0 || (!alwaysAnimate && Math.abs(dist) < 24) || prefersReducedMotion()) {
				noteOurScrollWrite();
				scroller.scrollTop = target;
				releaseHostPreserving(scroller, true);
				finish();
				return;
			}
			// Long pin glides (tail back to the answer start) run on the compositor's
			// native smooth scroll: sampling a 360ms cubic easeOut on main-thread rAF
			// jumps 800-1072px in a single frame at stream end and amplifies 8/17ms
			// vsync jitter. Native smooth scroll ramps velocity continuously without
			// main-thread sampling stalls; a read-only rAF watcher keeps
			// activeScrollAnim bookkeeping and onDone callbacks intact.
			if (options && options.native === true && typeof scroller.scrollTo === "function") {
				let stillTicks = 0, lastSeenTop = scroller.scrollTop;
				const startAt = performance.now();
				const maxGlideMs = Math.max(2500, Math.min(6000, Math.abs(dist) * 0.35 + 1400));
				const finishNative = () => {
					if (activeScrollAnim === null) return;
					activeScrollAnim = null;
					activeNativeCancel = null;
					noteOurScrollWrite();
					releaseHostPreserving(scroller, true);
					finish();
				};
				activeNativeCancel = () => {
					try { scroller.scrollTo({ top: scroller.scrollTop, behavior: "instant" }); } catch (_) {}
				};
				noteOurScrollWrite();
				try {
					scroller.scrollTo({ top: target, behavior: "smooth" });
				} catch (_) {
					activeNativeCancel = null;
					scroller.scrollTop = target;
					releaseHostPreserving(scroller, true);
					finish();
					return;
				}
				const watch = (now) => {
					if (activeScrollAnim === null) return;
					const top = scroller.scrollTop;
					if (Math.abs(top - target) <= 2 || now - startAt >= maxGlideMs) {
						if (Math.abs(top - target) <= 2 && top !== target) {
							try { scroller.scrollTo({ top: target, behavior: "instant" }); } catch (_) {}
						}
						finishNative();
						return;
					}
					if (Math.abs(top - lastSeenTop) < 0.5) stillTicks++;
					else stillTicks = 0;
					lastSeenTop = top;
					// An external writer (reader gesture / restore) stopped native glide early.
					if (stillTicks >= 10 && now - startAt > 160) {
						finishNative();
						return;
					}
					activeScrollAnim = requestAnimationFrame(watch);
				};
				activeScrollAnim = requestAnimationFrame(watch);
				return;
			}
			const t0 = performance.now();
			const step = (now) => {
				const p = Math.min(1, (now - t0) / duration);
				const next = start + dist * easeOut(p);
				noteOurScrollWrite();
				scroller.scrollTop = next;
				if (p < 1) {
					activeScrollAnim = requestAnimationFrame(step);
				} else {
					noteOurScrollWrite();
					scroller.scrollTop = target;
					// Re-assert AFTER the final write, inside this rAF: DSH may have
					// re-entered preserving() mid-glide (checkHistory on empty
					// historyScrolling), and its ResizeObserver runs after this rAF
					// in the same frame — clearing here keeps applyPaging from
					// yanking the just-landed viewport back to a saved anchor.
					releaseHostPreserving(scroller, true);
					finish();
				}
			};
			activeScrollAnim = requestAnimationFrame(step);
		}

		// ── the pin ──────────────────────────────────────────────────────────
		/** Gap kept between the viewport top and the pinned answer. */
		const PIN_GAP = 8;
		/**
		 * How close counts as "already there" for an outline jump.
		 *
		 * Every row in the card lands at PIN_GAP, so clicking a row that is already
		 * at that height must be a no-op. Without this the row whose element sits a
		 * few px off the landing height would re-jump on every click — the exact
		 * "keeps scrolling" symptom. It is larger than any sub-pixel rounding and
		 * far smaller than a real row distance.
		 */
		const OUTLINE_IDLE_PX = 2;
		/** A reader further than this from the floor at completion is reading, not waiting. */
		const TAIL_SLACK = 260;

		/**
		 * The newest turn is the highest data-chat-turn over ALL flow rows, not just
		 * answer rows. A failed turn (no quota, sign-out, interruption) still has a
		 * user row and a `turn-error` row carrying data-chat-turn — only its
		 * `assistant-step` answer is absent. Scanning every row is what lets us tell
		 * "this turn failed" from "this turn's answer has not mounted yet".
		 */
		function lastTurn(scroller) {
			let turn = -1;
			for (const row of scroller.querySelectorAll("[data-chat-turn]")) {
				if (row.hasAttribute("hidden")) continue;
				const value = Number(row.getAttribute("data-chat-turn"));
				if (Number.isSafeInteger(value) && value > turn) turn = value;
			}
			return turn;
		}

		/**
		 * True when a row is laid out inside a collapsed group / process container.
		 * Children of `[data-step-process-body]` (height: 0) keep their layout boxes
		 * (rect.height > 0, visibility: visible) and report rect.top values extending
		 * thousands of px past the column bottom, so `height > 0` alone cannot tell
		 * whether a row is actually on screen.
		 */
		function rowHiddenInGroup(row) {
			if (!row || typeof row.closest !== "function") return false;
			return row.closest('[hidden], [data-chat-motion="collapse"], [data-turn-process-hidden], [data-step-process-body]') !== null;
		}

		function answerStart(scroller, turn) {
			const all = [...scroller.querySelectorAll('[data-chat-flow-kind="assistant-step"]')].filter((row) => {
				if (Number(row.getAttribute("data-chat-turn")) !== turn) return false;
				return row.getBoundingClientRect().height > 0;
			});
			const visible = all.filter((row) => !rowHiddenInGroup(row));
			const rows = visible.length > 0 ? visible : all;
			if (rows.length === 0) return null;
			// With foldedReplies="all", every intermediate status message of a multi-step
			// turn ALSO carries group-part="response". Picking the FIRST one landed the
			// pin on an early progress note ("现在实现...") and left the real final reply
			// hundreds of px below the fold. The final answer is the LAST response row
			// (host's processAnswer sits right above turn-tail).
			const responses = rows.filter((row) => row.getAttribute("data-chat-group-part") === "response");
			return responses[responses.length - 1] ?? rows[rows.length - 1];
		}

		/** The user's own message that opened this turn. */
		function questionStart(scroller, turn) {
			for (const row of scroller.querySelectorAll('[data-chat-flow-kind="user"]')) {
				if (Number(row.getAttribute("data-chat-turn")) !== turn) continue;
				if (row.getBoundingClientRect().height > 0 && !rowHiddenInGroup(row)) return row;
			}
			return null;
		}

		/** A terminal failure row for this turn means there is no answer to land on. */
		function turnFailed(scroller, turn) {
			for (const row of scroller.querySelectorAll('[data-chat-flow-kind="turn-error"]')) {
				if (Number(row.getAttribute("data-chat-turn")) === turn) return true;
			}
			return false;
		}

		function atTail(scroller) {
			const floor = scroller.scrollHeight - scroller.clientHeight;
			return floor - scroller.scrollTop <= TAIL_SLACK;
		}

		/**
		 * Pure landing target (absolute scrollTop) for a finished turn's pin.
		 * Returns null while the answer row is not mounted yet, on a failed turn,
		 * or when no turn row exists. Never touches the DOM scroll position.
		 */
		function pinTargetFor(scroller, cfg) {
			if (scroller === null || scroller === undefined) return null;
			const turn = lastTurn(scroller);
			if (turn < 0) return null;
			if (turnFailed(scroller, turn)) return null;
			const answer = answerStart(scroller, turn);
			if (answer === null) return null;

			const viewTop = scroller.getBoundingClientRect().top;
			const floor = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
			let delta;
			if (cfg.target === "question") {
				const question = questionStart(scroller, turn);
				if (question === null) return null;
				const qh = question.getBoundingClientRect().height;
				const viewH = scroller.clientHeight;
				// Long question: keep its tail and the answer start visible together.
				delta = qh > viewH * 0.45
					? answer.getBoundingClientRect().top - viewTop - viewH * 0.4
					: question.getBoundingClientRect().top - viewTop - PIN_GAP;
			} else {
				delta = answer.getBoundingClientRect().top - viewTop - PIN_GAP;
			}
			const top = Math.max(0, Math.min(floor, Math.round(scroller.scrollTop + delta)));
			return { top, delta };
		}

		/**
		 * Scroll so the finished turn's chosen anchor (answer start or this question)
		 * sits near the top of the viewport. Kept for `__internal` callers; the stream
		 * engine drives its own quintic pin glide via `pinTargetFor`.
		 *
		 * @returns true when the viewport actually moved.
		 */
		function pinToAnswerStart(scroller, cfg) {
			cfg = cfg ?? store().get();
			releaseHostPreserving(scroller, true);
			diag("pin:enter", { top: Math.round(scroller.scrollTop), atTail: atTail(scroller) });
			const target = pinTargetFor(scroller, cfg);
			if (target === null) return false;
			lastPinTarget = target.top;
			if (Math.abs(target.delta) < 2) return false;
			animateScroll(scroller, target.top, PIN_ANIM_MS, undefined, { native: true });
			return true;
		}

		// ── shared scroll-write window ───────────────────────────────────────
		/**
		 * How long our own scroll motion is assumed to still be painting. Other
		 * subsystems (outline glide, landing guard, diag `own` flag) mark their
		 * writes through `noteOurScrollWrite()`.
		 */
		const SMOOTH_SELF_MS = 160;
		/** Window in which a scroll position change is this plugin's own animation. */
		let smootherSelfUntil = 0;

		/**
		 * Record that this plugin just wrote a scroll position. Our own glides and
		 * qianwen's hold are deliberate motion, so the smoother must never mistake
		 * them for a streaming jump — a whole glide is many small steps toward one
		 * target, and matching the exact offset would miss the intermediate ones.
		 */
		function noteOurScrollWrite() { smootherSelfUntil = Date.now() + SMOOTH_SELF_MS; }

		/**
		 * Stream motion engine — native `scrollTop` only, zero DOM transforms, zero
		 * instance/prototype/fiber patches.
		 *
		 * Three mutually-exclusive motion states, all driven by one rAF loop:
		 *   - `follow` (mode="pin" and smooth on, while running): two-stage cascaded
		 *     EMA toward the bottom. DSH's own bottom writes are simply overwritten
		 *     before paint (in `scroll` + rAF), never fed into the filter, so its
		 *     step jumps never tear the text.
		 *   - `hold`   (mode="qianwen", while running): holds `cfg.target` (answer
		 *     start or this question) at PIN_GAP. Briefly yields while the reader
		 *     wheels/touches so gestures are never fought, then either re-engages
		 *     (small nudge) or hands off to DSH for the rest of the turn.
		 *   - `endpin` (mode="pin", once running ends and reader stayed at tail):
		 *     quintic ease-in-out glide to `pinTargetFor`, independent of `smooth`,
		 *     followed by a short landing guard against DSH's late follow bounce.
		 *
		 * Mode "off" (DSH default) never touches scrollTop.
		 */
		/**
		 * Stream motion engine — redesigned from scratch around one boundary:
		 * the plugin only smooths two things the user explicitly opted into, and
		 * leaves everything else 100% to DSH.
		 *
		 *   1. Smooth stream follow (mode != "off" and `smooth` on, while running):
		 *      DSH keeps owning `scrollTop` and layout. When DSH's native tail-follow
		 *      writes `scrollTop` forward by `delta`, the flow column gets a matching
		 *      compositor `translateY` cushion that decays exponentially to 0 on the
		 *      exponential curve `exp(-3t)`. `[data-chat-running]` gets the exact
		 *      negated animation so the running status bar stays pixel-fixed above
		 *      the composer, and the cushion is capped to the measured free space
		 *      above it so the last line never sinks behind the status bar or input.
		 *      Zero `scrollTop` writes and zero layout (`padding` / room) mutations.
		 *
		 *   2. Turn-end motion:
		 *      - mode "pin" (回开头): when a turn ends and the reader never left the
		 *        tail, quintic ease-in-out glide to `pinTargetFor` (independent of
		 *        `smooth`), followed by a short downward-only landing guard against
		 *        DSH's late follow bounce. Failed turns glide to the natural bottom
		 *        (`scrollHeight - clientHeight`, above the composer) instead.
		 *      - mode "qianwen" (固定开头): while running, gently hold the chosen
		 *        anchor near the top; stop on user detach and stay put on turn end.
		 *
		 * Strict non-goals (all delegated to DSH and guarded by cooldowns):
		 *   - Session switching / restoring positions: zero compensation.
		 *   - Sidebar open/close (scroller `clientWidth` change): immediate flush and
		 *     hands-off cooldown so text rewraps and DSH native anchoring run alone.
		 *   - Thinking/process fold expand or collapse (any trusted click/pointer in
		 *     the chat, `[data-chat-motion]`, or `data-input-fold`): immediate flush
		 *     and cooldown so DSH's fold motion never competes with the plugin.
		 *   - User scroll gestures (wheel / touch / keyboard): immediate flush; when
		 *     the reader leaves the tail the turn detaches and re-engages only if the
		 *     reader returns to the bottom themselves.
		 *   - mode "off" (DSH默认) or `enabled === false`: zero writes and zero styles.
		 */

		const STREAM_PIN_GUARD_MS = 650;
		const STREAM_DETACH_PX = 48;
		// DSH inserts structural rows (a flow item, the running bar) with its own
		// native tail write. To let that jump read as one smooth move, raise the
		// visual cushion ceiling for a short window so the whole delta can be
		// absorbed by the visual transform and glide to rest instead of snapping.
		const STREAM_STRUCT_BOOST_MS = 320;

		function isStructuralNode(node) {
			if (node === null || node === undefined || node.nodeType !== 1) return false;
			try {
				if (typeof node.matches === "function" && node.matches("[data-chat-flow-kind], [data-chat-running]")) return true;
				if (typeof node.querySelector === "function" && node.querySelector("[data-chat-flow-kind], [data-chat-running]") !== null) return true;
			} catch (_) { /* ignore */ }
			return false;
		}

		function quinticEase(t) {
			return t * t * t * (t * (t * 6 - 15) + 10);
		}

		function computeHoldAnchor(s, cfg) {
			const turn = lastTurn(s);
			if (turn < 0) return null;
			const wantQuestion = cfg.target === "question";
			let el = wantQuestion ? questionStart(s, turn) : answerStart(s, turn);
			if (el === null || el === undefined) {
				el = wantQuestion ? answerStart(s, turn) : questionStart(s, turn);
			}
			if (el === null || el === undefined || rowHiddenInGroup(el)) return null;
			const viewTop = s.getBoundingClientRect().top;
			const floor = Math.max(0, s.scrollHeight - s.clientHeight);
			const raw = s.scrollTop + (el.getBoundingClientRect().top - viewTop) - PIN_GAP;
			const top = Math.max(0, Math.min(floor, raw));
			return { top, raw };
		}

		function isFoldMotionActive(s) {
			try {
				if (s.hasAttribute("data-input-fold")) return true;
				if (s.closest("[data-input-fold]") !== null) return true;
				const flow = s.querySelector("[data-chat-flow]");
				if (flow !== null && flow.hasAttribute("data-input-fold")) return true;
				if (s.querySelector("[data-input-fold]") !== null) return true;
				// DSH puts an empty `data-chat-motion` on the chat column for the whole
				// running stream (ChatView: running || motionTail || pendingInputs). That
				// is its normal motion mode, NOT a fold animation. Only a non-empty
				// value ("collapse" / "reveal") is a transient fold motion on a row.
				const marks = s.querySelectorAll("[data-chat-motion]");
				for (const mark of marks) {
					let v = "collapse";
					if (typeof mark.getAttribute === "function") v = mark.getAttribute("data-chat-motion");
					if (v !== "") return true;
				}
				return false;
			} catch (_) {
				return false;
			}
		}

		function createStreamEngine(host) {
			const myEngineGen = (window.__DSH_STREAM_ENGINE_GEN__ = (window.__DSH_STREAM_ENGINE_GEN__ || 0) + 1);
			let bound = null;
			let flow = null;
			let abort = null;
			let ro = null;
			let disposed = false;
			let lastTop = 0;
			let lastWidth = 0;
			let quietUntil = 0;
			let structuralBoostUntil = 0;
			let sobs = null;
			// Visual follow state (rAF `pending` or compositor WAAPI `anim`).
			let pending = 0;
			let lastTs = 0;
			let smoothFrame = 0;
			let frame = 0;
			let anim = null;
			let animValues = null;
			let animStart = 0;
			let animDur = 0;
			let runAnim = null;
			let runAnimEl = null;
			let capCacheAt = 0;
			let capCacheVal = 20;
			// End-pin glide + guard and qianwen hold share one loop.
			let glide = null;
			let guard = null;
			let holding = false;
			let lastHoldWrite = null;
			let lastTickTs = 0;
			const SMOOTH_REST = 0.3;

			function now() { return typeof performance === "object" ? performance.now() : Date.now(); }

			function cfgNow() { return host.getConfig(); }

			function stopLoop() {
				if (frame !== 0) { cancelAnimationFrame(frame); frame = 0; }
				if (smoothFrame !== 0) { cancelAnimationFrame(smoothFrame); smoothFrame = 0; }
			}

			function writeTop(el, value) {
				noteOurScrollWrite();
				el.scrollTop = value;
				lastTop = el.scrollTop;
				lastHoldWrite = el.scrollTop;
			}

			function clearFlowAnim() {
				if (anim !== null) {
					const a = anim;
					anim = null;
					animValues = null;
					try { a.cancel(); } catch (_) { /* already gone */ }
				}
				if (flow !== null) {
					flow.style.transform = "";
					flow.style.willChange = "";
				}
				clearRunAnim();
			}

			function clearRunAnim() {
				if (runAnim !== null) {
					const ra = runAnim;
					runAnim = null;
					try { ra.cancel(); } catch (_) { /* already gone */ }
				}
				if (runAnimEl !== null) {
					runAnimEl.style.transform = "";
					runAnimEl.style.willChange = "";
					runAnimEl = null;
				}
			}

			function clearPendingPaint() {
				pending = 0;
				lastTs = 0;
				if (flow !== null) {
					flow.style.transform = "";
					flow.style.willChange = "";
					const r = flow.querySelector("[data-chat-running]");
					if (r !== null) { r.style.transform = ""; r.style.willChange = ""; }
				}
				clearRunAnim();
			}

			/** Drop all visual follow displacement immediately and restore native layout. */
			function stopVisual() {
				stopLoop();
				clearFlowAnim();
				clearPendingPaint();
			}

			function stopGlideAndGuard() {
				glide = null;
				guard = null;
			}

			function stopAllMotion() {
				stopVisual();
				stopGlideAndGuard();
				holding = false;
				lastHoldWrite = null;
			}

			/** Is DSH itself following the tail right now for this scroller? */
			function dshFollowingTail() {
				if (bound === null) return false;
				try {
					const marker = bound.closest("[data-chat-following-tail]") || bound.querySelector("[data-chat-following-tail]");
					if (marker === null) return false;
					if (flow !== null && !marker.contains(flow)) return false;
					return true;
				} catch (_) {
					return false;
				}
			}

			function followEligible() {
				const cfg = cfgNow();
				if (disposed || bound === null || flow === null) return false;
				if (!cfg.enabled || cfg.mode === "off" || !cfg.smooth) return false;
				if (cfg.mode === "qianwen") return false;
				if (!host.isRunning() || host.isDetached() || host.isSwitching()) return false;
				if (prefersReducedMotion() || isFoldMotionActive(bound)) return false;
				if (now() < quietUntil) return false;
				if (!atTail(bound) || !dshFollowingTail()) return false;
				return true;
			}

			/** Ceiling for the short structural-insert window (a row / the running bar). */
			function structuralCap() {
				return Math.min(360, Math.round(bound.clientHeight * 0.5));
			}

			/**
			 * Maximum downward cushion: small enough to stay inside the free band
			 * between the last turn row and the running bar (or composer seat).
			 * Cached briefly because layout rects must not be read on every scroll.
			 */
			function maxLag() {
				if (bound === null) return 20;
				const baseCap = Math.min(28, Math.max(10, bound.clientHeight * 0.04));
				const t = now();
				// A structural insert's native jump may be absorbed as a whole for a
				// moment, so the row glides into view instead of snapping up.
				if (t < structuralBoostUntil) return Math.max(baseCap, structuralCap());
				if (t - capCacheAt < 250) return Math.min(baseCap, capCacheVal);
				capCacheAt = t;
				let cap = baseCap;
				try {
					const turn = lastTurn(bound);
					let lastRowBottom = null;
					if (turn >= 0) {
						for (const row of bound.querySelectorAll("[data-chat-turn]")) {
							if (row.hasAttribute("hidden") || Number(row.getAttribute("data-chat-turn")) !== turn) continue;
							if (rowHiddenInGroup(row)) continue;
							const r = row.getBoundingClientRect();
							if (r.height > 0) lastRowBottom = Math.max(lastRowBottom === null ? r.bottom : lastRowBottom, r.bottom);
						}
					}
					const runEl = flow !== null ? flow.querySelector("[data-chat-running]") : null;
					const limitTop = runEl !== null ? runEl.getBoundingClientRect().top : (bound.getBoundingClientRect().bottom - 20);
					if (lastRowBottom !== null) {
						const gap = limitTop - lastRowBottom;
						if (Number.isFinite(gap) && gap >= 8) cap = Math.min(baseCap, Math.max(8, Math.floor(gap * 0.7)));
						else if (Number.isFinite(gap) && gap < 8) cap = 4;
					}
				} catch (_) { /* keep conservative baseCap */ }
				capCacheVal = cap;
				return Math.min(baseCap, capCacheVal);
			}

			function currentVisualOffset() {
				if (anim !== null && animValues !== null) {
					const t = now() - animStart;
					if (t <= 0) return animValues[0];
					if (t >= animDur) return 0;
					const pos = (t / animDur) * (animValues.length - 1);
					const i = Math.floor(pos);
					const f = pos - i;
					const a = animValues[i];
					const b = animValues[Math.min(i + 1, animValues.length - 1)];
					return a + (b - a) * f;
				}
				return pending;
			}

			function rafStep(ts) {
				smoothFrame = 0;
				if (disposed) return;
				if (myEngineGen !== window.__DSH_STREAM_ENGINE_GEN__) { dispose(); return; }
				if (anim !== null || glide !== null || holding) { clearPendingPaint(); return; }
				const dt = lastTs === 0 ? 16 : Math.min(50, Math.max(1, ts - lastTs));
				lastTs = ts;
				const cfg = cfgNow();
				pending *= Math.exp(-dt * 3 / Math.max(1, cfg.smoothMs));
				if (pending < SMOOTH_REST || !followEligible()) {
					clearPendingPaint();
					return;
				}
				paintRafOffset(pending);
				smoothFrame = requestAnimationFrame(rafStep);
			}

			function paintRafOffset(v) {
				if (flow === null) return;
				flow.style.willChange = "transform";
				flow.style.transform = "translateY(" + v.toFixed(2) + "px)";
				if (flow !== null) {
					const runEl = flow.querySelector("[data-chat-running]");
					if (runEl !== null) {
						runEl.style.willChange = "transform";
						runEl.style.transform = "translateY(" + (-v).toFixed(2) + "px)";
					}
				}
			}

			function startVisual(offset) {
				if (flow === null) return;
				if (Math.abs(offset) < SMOOTH_REST) return;
				const cfg = cfgNow();
				const smoothMs = Math.max(1, cfg.smoothMs);
				clearFlowAnim();
				pending = 0;
				if (typeof flow.animate !== "function") {
					pending = offset;
					paintRafOffset(pending);
					if (smoothFrame === 0) { lastTs = 0; smoothFrame = requestAnimationFrame(rafStep); }
					return;
				}
				const dur = Math.max(SMOOTH_MIN_MS, smoothMs * Math.log(Math.abs(offset) / SMOOTH_REST) / 3);
				const n = 16;
				const values = [];
				for (let k = 0; k <= n; k++) values.push(offset * Math.exp(-3 * (k / n) * dur / smoothMs));
				values[n] = 0;
				const frames = values.map((v) => ({ transform: "translateY(" + v.toFixed(2) + "px)" }));
				try {
					const a = flow.animate(frames, { duration: dur, easing: "linear", fill: "none" });
					anim = a;
					animValues = values;
					animStart = now();
					animDur = dur;
					a.onfinish = () => {
						if (anim !== a) return;
						anim = null;
						animValues = null;
						if (flow !== null && flow.style.willChange === "transform") flow.style.willChange = "";
						clearRunAnim();
					};
					const runEl = flow.querySelector("[data-chat-running]");
					if (runEl !== null && typeof runEl.animate === "function") {
						const runFrames = values.map((v) => ({ transform: "translateY(" + (-v).toFixed(2) + "px)" }));
						runEl.style.willChange = "transform";
						runAnimEl = runEl;
						runAnim = runEl.animate(runFrames, { duration: dur, easing: "linear", fill: "none" });
					}
				} catch (_) {
					anim = null;
					animValues = null;
					clearRunAnim();
					pending = offset;
					paintRafOffset(pending);
					if (smoothFrame === 0) { lastTs = 0; smoothFrame = requestAnimationFrame(rafStep); }
				}
			}

			/**
			 * One `scroll` delta from native scrolling. Only small forward steps made
			 * by DSH's tail-follow while all whitelist conditions hold are cushioned.
			 * Everything else flushes any residual cushion back to native at once.
			 */
			function consume(delta) {
				if (delta === 0 || bound === null) return;
				if (Date.now() <= smootherSelfUntil) return;
				if (glide !== null || holding) return;
				// A structural insertion (a new row, the running bar) may arrive as a
				// bigger native jump; within the short boost window let the cushion
				// take the whole delta up to the same raised ceiling.
				const limit = now() < structuralBoostUntil
					? Math.max(bound.clientHeight * 0.35, structuralCap())
					: bound.clientHeight * 0.35;
				if (delta < 0 || delta > limit) {
					stopVisual();
					if (delta < -STREAM_DETACH_PX && host.isRunning()) host.markDetached("scroll-up");
					return;
				}
				if (!followEligible()) {
					if (anim !== null || pending !== 0) stopVisual();
					return;
				}
				const cur = currentVisualOffset();
				// Never clip an ongoing cushion below its current value: the decay
				// animation is already heading to 0, slicing it would jump forward.
				const next = Math.min(Math.max(maxLag(), cur), cur + delta);
				startVisual(next);
			}

			function onScroll() {
				if (bound === null) return;
				const top = bound.scrollTop;
				const delta = top - lastTop;
				lastTop = top;
				consume(delta);
				// If the reader scrolls back to the tail themselves, let the turn re-arm.
				if (host.isRunning() && host.isDetached() && atTail(bound) && now() >= quietUntil && glide === null) {
					host.clearDetached();
				}
			}

			function onUserGesture(event) {
				if (event && event.isTrusted === false) return;
				quietUntil = now() + 600;
				stopVisual();
				stopGlideAndGuard();
				if (holding) { holding = false; lastHoldWrite = null; }
				if (host.isRunning()) host.markDetached("gesture");
			}

			function onPointerDown(event) {
				if (event && event.isTrusted === false) return;
				// Clicking a thinking/process fold, a button or text inside the chat is
				// a reader interaction — give DSH sole ownership for 800ms.
				quietUntil = now() + 800;
				stopVisual();
				stopGlideAndGuard();
			}

			function onKeyDown(event) {
				if (event && event.isTrusted === false) return;
				const k = event.key;
				if (k === "ArrowUp" || k === "ArrowDown" || k === "PageUp" || k === "PageDown" || k === "Home" || k === "End" || k === " ") {
					onUserGesture(event);
				}
			}

			function onResize() {
				if (bound === null) return;
				const w = bound.clientWidth;
				if (Math.abs(w - lastWidth) >= 1) {
					// Sidebar toggle / window resize: DSH + browser scroll anchoring own
					// the position; clear our visual cushion and stay hands-off.
					lastWidth = w;
					quietUntil = now() + 600;
					stopVisual();
					if (glide !== null || guard !== null) stopGlideAndGuard();
				}
			}

			/**
			 * A new flow item or the running bar was inserted/removed by DSH: its
			 * native tail write lands as a jump. Boost the cushion ceiling briefly so
			 * that whole jump can be absorbed visually and glide up into place.
			 */
			function onStructuralMutations(records) {
				if (disposed || bound === null) return;
				let hit = false;
				for (const rec of records) {
					if (!rec || rec.type !== "childList") continue;
					const lists = [rec.addedNodes, rec.removedNodes];
					for (const list of lists) {
						if (!list) continue;
						for (let i = 0; i < list.length; i++) {
							if (isStructuralNode(list[i])) { hit = true; break; }
						}
						if (hit) break;
					}
					if (hit) break;
				}
				if (!hit) return;
				structuralBoostUntil = now() + STREAM_STRUCT_BOOST_MS;
			}

			/**
			 * Turn-end entry from the controller (running true -> false).
			 * - pin + detached reader: leave position untouched.
			 * - pin + failed turn: glide to natural tail (above composer) so the error
			 *   and final line are visible.
			 * - pin + normal turn: quintic glide to `pinTargetFor` (`cfg.target`).
			 * - qianwen: stop holding and stay put.
			 */
			function onTurnEnd() {
				holding = false;
				lastHoldWrite = null;
				stopVisual();
				stopGlideAndGuard();
				const cfg = cfgNow();
				if (disposed || bound === null || !cfg.enabled || cfg.mode !== "pin" || host.isDetached()) {
					diag("streamTurnEnd", { skipped: true, disposed: disposed, noBound: bound === null, enabled: cfg.enabled, mode: cfg.mode, detached: host.isDetached() });
					return;
				}
				quietUntil = now() + 600;
				diag("streamTurnEnd", { skipped: false, top: bound.scrollTop, max: bound.scrollHeight - bound.clientHeight });
				startEndGlide(cfg);
			}

			function startEndGlide(cfg) {
				if (bound === null) return;
				const from = bound.scrollTop;
				let to = from;
				let toTail = false;
				const info = pinTargetFor(bound, cfg);
				if (info === null) {
					// Failed turn or missing response row: settle at natural bottom.
					to = Math.max(0, bound.scrollHeight - bound.clientHeight);
					toTail = true;
				} else {
					to = info.top;
				}
				to = Math.max(0, Math.min(Math.max(0, bound.scrollHeight - bound.clientHeight), to));
				if (Math.abs(to - from) < 1.5) {
					// Even if already at target, mark a brief quiet window so DSH's
					// late stream-end follow doesn't bounce the viewport.
					if (!toTail) guard = { until: now() + STREAM_PIN_GUARD_MS, lastFix: 0, fixes: 0, quietStamp: quietUntil };
					ensureLoop();
					return;
				}
				releaseHostPreserving(bound, true);
				const dist = Math.abs(to - from);
				const dur = Math.min(560, Math.max(260, Math.round(240 + dist * 0.08)));
				glide = { start: now(), from, to, dur, toTail, quietStamp: quietUntil };
				diag("streamGlideStart", { from: Math.round(from), to: Math.round(to), dist: Math.round(dist), dur: dur, toTail: toTail });
				ensureLoop();
			}

			function holdTick(ts, dt) {
				const cfg = cfgNow();
				if (!cfg.enabled || cfg.mode !== "qianwen" || !host.isRunning() || host.isDetached()) {
					holding = false;
					lastHoldWrite = null;
					return;
				}
				if (now() < quietUntil || isFoldMotionActive(bound)) return;
				const A = computeHoldAnchor(bound, cfg);
				if (A === null) return;
				const cur = bound.scrollTop;
				const dev = A.top - cur;
				if (Math.abs(dev) < 0.5 || !cfg.smooth) { writeTop(bound, A.top); return; }
				const next = cur + dev * (1 - Math.exp(-dt / 80));
				writeTop(bound, next);
			}

			function tick(ts) {
				frame = 0;
				if (disposed) return;
				if (myEngineGen !== window.__DSH_STREAM_ENGINE_GEN__) { dispose(); return; }
				if (bound === null) { stopAllMotion(); return; }
				const nowMs = now();
				const dt = lastTickTs === 0 ? 16.7 : Math.min(64, Math.max(1, ts - lastTickTs));
				lastTickTs = ts;

				// External large jump (navigation, fold driver, restore) cancels our motion.
				if (holding && lastHoldWrite !== null && Date.now() > smootherSelfUntil && Math.abs(bound.scrollTop - lastHoldWrite) > STREAM_DETACH_PX) {
					host.markDetached("hold-jump");
					holding = false;
				}

				if (holding) holdTick(ts, dt);

				if (glide !== null) {
					if (quietUntil !== glide.quietStamp) {
						// A user interaction set quietUntil after glide began: hand over.
						glide = null;
						guard = null;
					} else {
						const p = Math.min(1, Math.max(0, (nowMs - glide.start) / glide.dur));
						const next = glide.from + (glide.to - glide.from) * quinticEase(p);
						writeTop(bound, next);
						if (p >= 1) {
							writeTop(bound, glide.to);
							releaseHostPreserving(bound, true);
							const wasTail = glide.toTail;
							glide = null;
							if (!wasTail) guard = { until: nowMs + STREAM_PIN_GUARD_MS, lastFix: 0, fixes: 0, quietStamp: quietUntil };
						}
					}
				} else if (guard !== null) {
					if (nowMs >= guard.until || quietUntil !== guard.quietStamp || isFoldMotionActive(bound)) {
						guard = null;
					} else if (nowMs - guard.lastFix >= 70 && guard.fixes < 5) {
						guard.lastFix = nowMs;
						const live = pinTargetFor(bound, cfgNow());
						if (live !== null) {
							const dev = live.top - bound.scrollTop;
							// Only counter DSH pulling us down toward the bottom; never
							// pull the reader downward or fight above-anchor growth.
							if (dev < -3) {
								guard.fixes++;
								writeTop(bound, bound.scrollTop + dev * 0.8);
							}
						}
					}
				}

				if (holding || glide !== null || guard !== null || (anim === null && pending >= SMOOTH_REST)) {
					frame = requestAnimationFrame(tick);
				}
			}

			function ensureLoop() {
				if (frame === 0 && (holding || glide !== null || guard !== null || (anim === null && pending >= SMOOTH_REST))) {
					lastTickTs = 0;
					frame = requestAnimationFrame(tick);
				}
			}

			function wantHolding() {
				const cfg = cfgNow();
				return !disposed && bound !== null && cfg.enabled && cfg.mode === "qianwen"
					&& host.isRunning() && !host.isDetached() && !host.isSwitching();
			}

			function evaluate() {
				if (disposed) return;
				const cfg = cfgNow();
				if (!cfg.enabled || cfg.mode === "off") {
					stopAllMotion();
					return;
				}
				if (isFoldMotionActive(bound)) {
					if (anim !== null || pending !== 0) stopVisual();
					return;
				}
				if (holding && !wantHolding()) { holding = false; lastHoldWrite = null; }
				if (!holding && wantHolding()) {
					stopVisual();
					holding = true;
					quietUntil = Math.max(quietUntil, now() + 120);
					// Initial glide to anchor is handled by the smooth hold step.
					ensureLoop();
				}
				if (!host.isRunning() && !wantHolding() && holding) { holding = false; }
				ensureLoop();
			}

			function attach(s) {
				detach();
				if (disposed || s === null || s === undefined) return;
				bound = s;
				flow = s.querySelector("[data-chat-flow]");
				lastTop = s.scrollTop;
				lastWidth = s.clientWidth;
				quietUntil = now() + 300;
				structuralBoostUntil = 0;
				if (typeof MutationObserver === "function") {
					try {
						sobs = new MutationObserver(onStructuralMutations);
						sobs.observe(s, { childList: true, subtree: true });
					} catch (_) { sobs = null; }
				}
				if (typeof s.addEventListener === "function") {
					abort = new AbortController();
					s.addEventListener("scroll", onScroll, { passive: true, signal: abort.signal });
					s.addEventListener("wheel", onUserGesture, { passive: true, signal: abort.signal });
					s.addEventListener("touchstart", onUserGesture, { passive: true, signal: abort.signal });
					s.addEventListener("touchmove", onUserGesture, { passive: true, signal: abort.signal });
					s.addEventListener("pointerdown", onPointerDown, { passive: true, signal: abort.signal });
					s.addEventListener("keydown", onKeyDown, { passive: true, signal: abort.signal });
				}
				if (typeof ResizeObserver === "function") {
					try {
						ro = new ResizeObserver(onResize);
						ro.observe(s);
					} catch (_) { ro = null; }
				}
				evaluate();
			}

			function detach() {
				stopAllMotion();
				if (abort !== null) {
					try { abort.abort(); } catch (_) { /* ignore */ }
					abort = null;
				}
				if (ro !== null) {
					try { ro.disconnect(); } catch (_) { /* ignore */ }
					ro = null;
				}
				if (sobs !== null) {
					try { sobs.disconnect(); } catch (_) { /* ignore */ }
					sobs = null;
				}
				structuralBoostUntil = 0;
				bound = null;
				flow = null;
			}

			function dispose() {
				if (disposed) return;
				disposed = true;
				detach();
			}

			return {
				attach,
				detach,
				dispose,
				evaluate,
				onTurnEnd,
				clearVisual: () => { stopVisual(); },
				handoffStop: () => {
					stopAllMotion();
					quietUntil = now() + 800;
				},
				resetTurn: () => { quietUntil = now() + 150; },
				noteDetached: () => { stopAllMotion(); }
			};
		}

		function createController(cfg) {
			const myCtrlGen = (window.__DSH_CTRL_GEN__ = (window.__DSH_CTRL_GEN__ || 0) + 1);
			let observer = null;
			let scroller = null;
			let running = false;
			let sessionKey = null;
			let frame = 0;
			let disposed = false;
			let current = cfg;
			let sessionSwitchUntil = 0;
			const detachedByTurn = new Map();

			function sessionKeyOf(node) {
				if (node === null || typeof document === "undefined") return null;
				const host = node.closest("[data-conversation-session]");
				return host === null ? null : host.getAttribute("data-conversation-session");
			}

			function runningNow(node) {
				if (node === null) return false;
				if (node.closest("[data-chat-running]") !== null) return true;
				return node.querySelector("[data-chat-running]") !== null;
			}

			function currentTurnKey() {
				if (sessionKey === null || scroller === null) return null;
				const turn = lastTurn(scroller);
				return turn < 0 ? null : sessionKey + ":" + turn;
			}

			function markDetachedTurn() {
				const k = currentTurnKey();
				if (k !== null) {
					detachedByTurn.set(k, true);
					if (detachedByTurn.size > 32) detachedByTurn.delete(detachedByTurn.keys().next().value);
				}
			}

			function isDetached() {
				const k = currentTurnKey();
				return k !== null && detachedByTurn.has(k);
			}

			function clearDetached() {
				const k = currentTurnKey();
				if (k !== null) detachedByTurn.delete(k);
			}

			const engine = createStreamEngine({
				getConfig: () => current,
				isRunning: () => runningNow(scroller),
				isDetached,
				clearDetached,
				isSwitching: () => performance.now() < sessionSwitchUntil,
				markDetached: (reason) => {
					diag("turnDetached", { reason: reason || "engine", key: currentTurnKey() });
					markDetachedTurn();
					engine.noteDetached();
				}
			});

			/**
			 * Outline and back-to-bottom arrow call handoffStart() right before
			 * starting their own `animateScroll`. Stop any engine motion and mark
			 * the turn reader-driven, without cancelling their animation.
			 */
			const clearVisualHook = () => { engine.clearVisual(); };
			dropCompensation = clearVisualHook;

			function handoffStart() {
				markDetachedTurn();
				engine.handoffStop();
			}

			function pass() {
				frame = 0;
				if (disposed) return;
				if (myCtrlGen !== window.__DSH_CTRL_GEN__) { dispose(); return; }
				const found = document.querySelector("[data-conversation-scroll]");
				const nowMs = performance.now();
				if (found !== scroller) {
					scroller = found;
					sessionKey = sessionKeyOf(scroller);
					running = runningNow(scroller);
					detachedByTurn.clear();
					sessionSwitchUntil = nowMs + 1200;
					engine.attach(scroller);
					if (scroller !== null) paintArrow(scroller, current);
					return;
				}
				if (scroller === null) return;
				const key = sessionKeyOf(scroller);
				if (key !== sessionKey) {
					sessionKey = key;
					running = runningNow(scroller);
					detachedByTurn.clear();
					sessionSwitchUntil = nowMs + 1200;
					engine.detach();
					engine.attach(scroller);
					paintArrow(scroller, current);
					return;
				}
				const nowRunning = runningNow(scroller);
				const prevRunning = running;
				running = nowRunning;
				if (!prevRunning && nowRunning) {
					clearDetached();
					engine.resetTurn();
					engine.evaluate();
				} else if (prevRunning && !nowRunning) {
					engine.onTurnEnd();
				} else {
					engine.evaluate();
				}
				paintArrow(scroller, current);
			}

			function schedule() {
				if (frame !== 0 || disposed) return;
				frame = requestAnimationFrame(pass);
			}

			function update(next) {
				const prev = current;
				current = next;
				if (scroller !== null) paintArrow(scroller, current);
				if (!next.enabled || next.mode === "off") {
					engine.handoffStop();
					if (!next.enabled) unpaintAll();
					return;
				}
				if (prev.mode !== next.mode || prev.enabled !== next.enabled || prev.target !== next.target) {
					clearDetached();
					engine.handoffStop();
				}
				engine.evaluate();
			}

			function dispose() {
				disposed = true;
				engine.dispose();
				cancelScrollAnim();
				if (cancelLandGuardFn !== null) cancelLandGuardFn();
				if (frame !== 0) { cancelAnimationFrame(frame); frame = 0; }
				if (observer !== null) { observer.disconnect(); observer = null; }
				unpaintAll();
				disarmArrowHooks();
				disarmScrollerHooks();
				if (dropCompensation === clearVisualHook) dropCompensation = () => {};
				scroller = null;
				detachedByTurn.clear();
				if (currentController !== null && currentController.dispose === dispose) currentController = null;
			}

			pass();
			observer = new MutationObserver(schedule);
			observer.observe(document.body, {
				childList: true,
				subtree: true,
				attributes: true,
				attributeFilter: ["data-chat-running", "data-conversation-session"]
			});

			const api = {
				update,
				dispose,
				handoffStart,
				resumeFollow: () => { clearDetached(); engine.evaluate(); }
			};
			currentController = api;
			return api;
		}

		// ── turn-rail heading outline ───────────────────────────────────────
		// The rail's own tooltip (question + answer preview) is React-owned and
		// closes on the nav's pointerLeave. We replace it with a card we own: a
		// fixed-position node outside the rail, so it stays open while the reader
		// clicks several headings. DSH's native tooltip is masked with CSS while
		// this feature is on, and restored when it is off.
		const HEADING_SELECTOR = 'h1,h2,h3,h4,h5,h6,[role="heading"][aria-level],[data-heading],[data-level],[class*="md-heading"],[class*="markdown-heading"]';
		const MASK_ID = "dsh-scroll-response-outline-mask";
		const CLOSE_GRACE_MS = 220;
		// While a card is already open, switching to another rail mark waits this
		// long. Moving the pointer from a mark toward its card crosses the
		// neighbouring marks on a slightly diagonal path; those pass-throughs must
		// not immediately replace the card.
		const OUTLINE_SWITCH_DELAY_MS = 180;

		function setOutlineVars(cfg) {
			try {
				document.documentElement.style.setProperty("--ap-outline-alpha", String(cfg.outlineAlpha));
			} catch (_) { /* no document during early init */ }
		}

		function setArrowVars(cfg) {
			try {
				document.documentElement.style.setProperty("--ap-arrow-alpha", String(cfg.arrowAlpha));
			} catch (_) { /* no document during early init */ }
		}

		function setCapsuleVars(cfg) {
			try {
				document.documentElement.style.setProperty("--ap-capsule-alpha", String(cfg.capsuleAlpha));
			} catch (_) { /* no document during early init */ }
		}

		function setQuestionVars(cfg) {
			try {
				document.documentElement.style.setProperty("--ap-question-alpha", String(cfg.questionAlpha));
			} catch (_) { /* no document during early init */ }
		}

		// The rail nav is the nav that owns button[data-index] turn marks. Marking
		// it with data-ap-rail (instead of CSS nav:has(button[data-index])) keeps
		// the same language-independent rule without a :has() selector sitting on
		// the nav: that one invalidated the whole document on every rail mutation.
		const RAIL_ATTR = "data-ap-rail";
		let railMaskObserver = null;
		let railMaskTimer = 0;
		// 0.9.16: coalesce the rail scan. This observer watches the whole body on
		// every childList batch (streaming, session switch); it used to run
		// document.querySelectorAll("nav") + a per-nav query synchronously per
		// batch. The rail only needs the attribute shortly after a change.
		function scheduleMarkRailNavs() {
			if (railMaskTimer !== 0) return;
			railMaskTimer = setTimeout(() => {
				railMaskTimer = 0;
				try { markRailNavs(); } catch (_) {}
			}, 80);
		}
		function cancelMarkRailNavs() {
			if (railMaskTimer !== 0) { clearTimeout(railMaskTimer); railMaskTimer = 0; }
		}
		function markRailNavs() {
			for (const nav of document.querySelectorAll("nav")) {
				const on = nav.querySelector("button[data-index]") !== null;
				if (on) { if (nav.getAttribute(RAIL_ATTR) !== "1") nav.setAttribute(RAIL_ATTR, "1"); }
				else if (nav.hasAttribute(RAIL_ATTR)) nav.removeAttribute(RAIL_ATTR);
			}
		}

		function updateOutlineMask(on) {
			if (typeof document === "undefined") return;
			let tag = document.getElementById(MASK_ID);
			if (on) {
				if (tag) return;
				tag = document.createElement("style");
				tag.id = MASK_ID;
				tag.textContent = '[data-ap-rail] [role="tooltip"]{display:none !important}';
				document.head.appendChild(tag);
				markRailNavs();
				if (railMaskObserver === null && typeof MutationObserver === "function") {
					railMaskObserver = new MutationObserver(scheduleMarkRailNavs);
					try { railMaskObserver.observe(document.body, { childList: true, subtree: true }); } catch (_) {}
				}
			} else if (tag) {
				tag.remove();
				cancelMarkRailNavs();
				if (railMaskObserver !== null) { try { railMaskObserver.disconnect(); } catch (_) {} railMaskObserver = null; }
				for (const nav of document.querySelectorAll("[" + RAIL_ATTR + "]")) nav.removeAttribute(RAIL_ATTR);
			}
		}

		/** Find a React fiber handle on a DOM node (key name varies by React build). */
		function fiberOf(el) {
			if (!el) return null;
			for (const k in el) {
				if (k.indexOf("__reactFiber$") === 0 || k.indexOf("__reactInternalInstance$") === 0) return el[k];
			}
			return null;
		}

		/**
		 * The turn mark button is virtualized and every started turn owns one, even
		 * when its body rows are not in the loaded history window. TurnMark receives
		 * a `item` prop (TurnRailItem: {turn, prompt, response, anchor}) via memo();
		 * walk up a few fibers to reach it. This is the only text available for an
		 * unloaded turn — DSH itself truncates prompt/response in the projection —
		 * but it is enough to keep the hover card from being blank.
		 */
		function railItemFromMark(btn) {
			let fiber = fiberOf(btn);
			let depth = 0;
			while (fiber && depth < 10) {
				const props = fiber.memoizedProps;
				if (props && props.item && typeof props.item.turn === "number" && typeof props.item.prompt === "string") {
					return props.item;
				}
				fiber = fiber.return;
				depth++;
			}
			return null;
		}

		/** Parse the turn number out of a rail mark's localized aria-label. */
		function turnFromMark(btn) {
			// aria-label is "跳转到第 N 轮" / "Jump to turn N" — the digits are the
			// host turn number, the same value carried by [data-chat-turn] on the
			// body rows. This is the path v0.4 used and is language-independent.
			// Prefer it over the React fiber: walking fiber.return can land on a
			// different component whose props happen to carry {turn, prompt}, which
			// yields a wrong turn number and makes EVERY question row come up empty.
			const label = btn.getAttribute("aria-label") || "";
			const m = label.match(/(\d+)/);
			if (m) return Number(m[1]);
			// Fiber is a fallback for builds whose aria-label carries no digits.
			const item = railItemFromMark(btn);
			if (item) return item.turn;
			// Last resort: data-index is the mark's position in the ascending list.
			const scroller = document.querySelector("[data-conversation-scroll]");
			if (!scroller) return -1;
			const turns = [...new Set([...scroller.querySelectorAll("[data-chat-turn]")]
				.map((r) => Number(r.getAttribute("data-chat-turn")))
				.filter((v) => Number.isSafeInteger(v) && v >= 0))].sort((a, b) => a - b);
			const idx = Number(btn.getAttribute("data-index"));
			return Number.isSafeInteger(idx) ? (turns[idx] ?? -1) : -1;
		}

		/**
		 * Walk up a rail mark's React fiber tree to the ChatView props and lift
		 * out its `loadThrough(seq)` loader. DSH passes this straight through to
		 * `session.loadThrough`, which pages a turn's full body into the client
		 * window WITHOUT scrolling — exactly what silent hover preloading needs.
		 * (Calling navigation.navigateToTurn instead would jump the viewport.)
		 */
		function loadThroughOf(btn) {
			let fiber = fiberOf(btn), depth = 0;
			while (fiber && depth < 60) {
				const props = fiber.memoizedProps;
				if (props && typeof props.loadThrough === "function") return props.loadThrough;
				fiber = fiber.return;
				depth++;
			}
			return null;
		}

		/**
		 * The full rail item list lives on the TurnNavigatorRail fiber (its `items`
		 * prop), NOT in the DOM: the rail virtualizes marks, so only a few
		 * `button[data-index]` elements are mounted near the current rail position.
		 * Walk up from any rendered mark to read the complete list, which still
		 * carries {anchor:{kind:'unloaded',seq}} for turns whose marks are not
		 * currently rendered (e.g. turn 13/14 while the rail rests at the tail).
		 */
		function railItemsFromMark(btn) {
			let fiber = fiberOf(btn), depth = 0;
			while (fiber && depth < 40) {
				const props = fiber.memoizedProps;
				if (props && Array.isArray(props.items) && props.items.some(function (it) { return it && typeof it.turn === "number"; })) {
					return props.items;
				}
				fiber = fiber.return;
				depth++;
			}
			return null;
		}

		function turnFromAnchorKey(key) {
			if (typeof key !== "string" || key.length === 0) return null;
			const m = key.match(/^(\d+):/) || key.match(/"(\d+):/);
			if (!m) return null;
			const n = Number(m[1]);
			return Number.isSafeInteger(n) && n >= 0 ? n : null;
		}

		/** A turn's full body rows are present only once paging has materialised them. */
		function turnBodyRevealed(turn) {
			const scroller = document.querySelector("[data-conversation-scroll]");
			if (!scroller || turn < 0) return false;
			for (const row of scroller.querySelectorAll(
				'[data-chat-flow-kind="assistant-step"][data-chat-turn="' + turn + '"]'
			)) {
				if (hasBox(row)) return true;
			}
			return false;
		}
		/** The user's question for a turn: its element + text (the card's top row). */
		/**
		 * Text that actually renders. Zero-width and bidi-control characters are
		 * stripped: a label made only of them is truthy but has no glyphs, which
		 * produces a visible plate with no words — the exact failure this guards.
		 */
		function visibleText(el) {
			return (el.textContent || "")
				.replace(/[\u200b-\u200f\u202a-\u202e\u2060\ufeff]/g, "")
				.replace(/\s+/g, " ")
				.trim();
		}

		function questionForTurn(turn) {
			const scroller = document.querySelector("[data-conversation-scroll]");
			if (!scroller || turn < 0) return null;
			// A turn can carry MORE than one user row (DSH may emit an empty
			// placeholder or a collapsed row alongside the real message), so take the
			// candidate with the most visible text instead of trusting the first.
			const rows = [...scroller.querySelectorAll(
				'[data-chat-flow-kind="user"][data-chat-turn="' + turn + '"],'
				+ '[data-chat-flow-kind="steering"][data-chat-turn="' + turn + '"]'
			)];
			let best = null;
			for (const row of rows) {
				// A collapsed or paged-away row has no box; it can never be a target.
				if (!hasBox(row)) continue;
				const bubble = row.querySelector("[data-message-bubble]");
				const label = visibleText(bubble || row);
				if (!label) continue;
				if (!best || label.length > best.label.length) {
					// Two elements, on purpose. `el` is the bubble — its text is the
					// row label. `row` is the whole flow row, which is what DSH's own
					// rail navigation aligns: `scrollToTurn` resolves the turn's
					// anchorKey to this row, and that row starts ABOVE the bubble at
					// the attachment strip. Scrolling to `el` therefore dropped the
					// reader below any images the question carried.
					best = { el: bubble || row, row, label };
				}
			}
			return best;
		}

		/**
		 * Does this element actually occupy a box on screen?
		 *
		 * DSH keeps a turn's older step rows in the DOM with the `hidden`
		 * attribute once they collapse, and history paging hides whole stretches
		 * the same way. A hidden element has NO box: `getBoundingClientRect()`
		 * returns all zeros. Such an element must never become a jump target —
		 * a zero rect means `rect.top - viewTop` is a large negative number, so
		 * "scroll to it" becomes "scroll up by a fixed step", once per click.
		 */
		function hasBox(el) {
			if (!el || !el.isConnected) return false;
			const rect = el.getBoundingClientRect();
			return rect.width > 0 && rect.height > 0;
		}

		/** Collect the turn's answer headings, in document order. */
		function headingsForTurn(turn) {
			const scroller = document.querySelector("[data-conversation-scroll]");
			if (!scroller || turn < 0) return [];
			const rows = [...scroller.querySelectorAll('[data-chat-flow-kind="assistant-step"][data-chat-turn="' + turn + '"]')];
			const seen = new Set();
			const out = [];
			for (const row of rows) {
				if (!hasBox(row)) continue;
				const response = row.querySelector('[data-chat-group-part="response"]') || row;
				for (const el of response.querySelectorAll(HEADING_SELECTOR)) {
					if (seen.has(el)) continue;
					seen.add(el);
					// A collapsed step row keeps its headings in the DOM at zero size.
					// Listing one would put a dead row in the card that scrolls the
					// reader up instead of down to a section.
					if (!hasBox(el)) continue;
					const label = (el.textContent || "").replace(/\s+/g, " ").trim();
					if (!label) continue;
					let level = Number(el.getAttribute("aria-level") || el.getAttribute("data-level"));
					if (!Number.isFinite(level) || level < 1 || level > 6) {
						const tag = (el.tagName || "").match(/^H([1-6])$/);
						level = tag ? Number(tag[1]) : 6;
					}
					out.push({ el, label, level, mark: "H" + level });
				}
			}
			return out;
		}

		/**
		 * Answer entries for the card. Prefer real section headings; if the answer
		 * has none, fall back to paragraph openings (one short line each) so the
		 * card is still useful. Each entry carries its DOM element for gliding.
		 */
		const PARAGRAPH_SELECTOR = 'p,li,[data-chat-group-part="response"] > div';
		function answerEntries(turn) {
			const scroller = document.querySelector("[data-conversation-scroll]");
			if (!scroller || turn < 0) return [];
			const rows = [...scroller.querySelectorAll('[data-chat-flow-kind="assistant-step"][data-chat-turn="' + turn + '"]')];
			const headings = headingsForTurn(turn);
			if (headings.length) return headings;
			const seen = new Set();
			const out = [];
			for (const row of rows) {
				if (!hasBox(row)) continue;
				const response = row.querySelector('[data-chat-group-part="response"]') || row;
				for (const el of response.querySelectorAll(PARAGRAPH_SELECTOR)) {
					if (seen.has(el)) continue;
					seen.add(el);
					// Same rule as the headings: a zero-size paragraph is a collapsed
					// or unrendered row, and jumping to it would move the wrong way.
					if (!hasBox(el)) continue;
					const label = (el.textContent || "").replace(/\s+/g, " ").trim();
					if (!label) continue;
					out.push({ el, label, level: 1, mark: "" });
					if (out.length >= 12) break;
				}
				if (out.length >= 12) break;
			}
			return out;
		}

		// Hover intent for every capsule list: the capsule only commits to a
		// hovered row after the pointer has rested on it for this long. A pointer
		// that merely crosses a row on its way out of the list (a diagonal exit
		// from the active row) no longer drags the capsule over there and back.
		// A pointer that is clearly travelling along the list (up/down from row
		// to row) skips the dwell and the capsule follows it at once.
		const CAPSULE_SETTLE_MS = 30;

	// ── capsule press feedback ──────────────────────────────────────────
	// Runs on the capsule element only — the host's click handling is never
	// touched. pointerdown starts a stiff spring (scale .955/.94 via
	// --ap-press-*), and at 220ms a lightly underdamped release spring
	// (ζ .42) pops the capsule back to 1:1 with a ~1.3% overshoot before
	// settling — that overshoot is the "Q弹", and it is small enough for the
	// 4px the outline list now reserves on each side of its capsule, so the
	// scroll box never clips it. The tiny specular glint at the pointer
	// follows the same spring value p as the scale (no CSS transition), so it
	// fades out with the bounce and nothing is left glowing once the capsule
	// is back at rest. No ripple ring: 0.8.101 removed it.
	const CAPSULE_PRESS_RELEASE = 220;
	const CAPSULE_PRESS_SQUASH_X = 0.045; // scale x at full press → .955
	const CAPSULE_PRESS_SQUASH_Y = 0.06;  // scale y at full press → .94
	const CAPSULE_PRESS_IN_K = 3200;
	const CAPSULE_PRESS_IN_C = 2 * 0.85 * Math.sqrt(CAPSULE_PRESS_IN_K);
	const CAPSULE_PRESS_OUT_K = 1600;
	const CAPSULE_PRESS_OUT_C = 2 * 0.42 * Math.sqrt(CAPSULE_PRESS_OUT_K);
	function makeCapsulePress(capsule, intensity) {
		// gain scales the glint only (the squash/rebound spring is unchanged).
		// The send button passes a low gain so its click does not flash over
		// its own glass disc; every other capsule keeps 1.
		const gain = (typeof intensity === "number" && intensity >= 0) ? intensity : 1;
		let core = document.createElement("span");
		let timerUp = 0;
		let raf = 0;
		let last = 0;
		let p = 0;      // 0 = rest, 1 = fully pressed, < 0 = rebound overshoot
		let v = 0;      // dp/dt
		let target = 0;
		function reduced() {
			try { return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); }
			catch (_) { return false; }
		}
		// Press starts must not mutate the DOM: the capsule lives inside the
		// outline tree, so appending nodes at click time re-invalidates every
		// ancestor's :has() style dependency all the way up to <html> and
		// forces a whole-document style recalc mid-glide. The glint is default
		// opacity:0; mount it once when the capsule is built.
		core.className = "ap-capCore";
		core.setAttribute("aria-hidden", "true");
		capsule.appendChild(core);
		function ensure() {
			if (core.isConnected) return;
			capsule.appendChild(core);
		}
		function paint() {
			capsule.style.setProperty("--ap-press-x", (1 - CAPSULE_PRESS_SQUASH_X * p).toFixed(4));
			capsule.style.setProperty("--ap-press-y", (1 - CAPSULE_PRESS_SQUASH_Y * p).toFixed(4));
			if (core) core.style.opacity = (Math.max(0, Math.min(1, p)) * gain).toFixed(3);
		}
		function restState() {
			p = 0; v = 0;
			capsule.style.removeProperty("--ap-press-x");
			capsule.style.removeProperty("--ap-press-y");
			if (core) core.style.opacity = "0";
		}
		function frame(now) {
			raf = 0;
			if (!capsule.isConnected) { restState(); return; }
			// G7: respect prefers-reduced-motion for spring animations too.
			if (prefersReducedMotion()) { p = target; v = 0; if (target === 0) { restState(); return; } paint(); return; }
			let dt = (now - last) / 1000;
			if (!(dt > 0)) dt = 1 / 60;
			// S3-5: snap to target after long tab suspension (>200ms).
			if (dt > 0.2) { p = target; v = 0; if (target === 0) { restState(); return; } paint(); return; }
			if (dt > 0.05) dt = 0.05;
			last = now;
			const K = target === 1 ? CAPSULE_PRESS_IN_K : CAPSULE_PRESS_OUT_K;
			const C = target === 1 ? CAPSULE_PRESS_IN_C : CAPSULE_PRESS_OUT_C;
			const n = Math.max(1, Math.ceil(dt / (1 / 240)));
			const h = dt / n;
			for (let i = 0; i < n; i++) {
				v += (K * (target - p) - C * v) * h;
				p += v * h;
			}
			if (Math.abs(p - target) < 0.0006 && Math.abs(v) < 0.02) {
				p = target; v = 0;
				if (target === 0) { restState(); return; }
				paint();
				return;
			}
			paint();
			raf = requestAnimationFrame(frame);
		}
		function release() {
			timerUp = 0;
			target = 0;
			if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
		}
		function press(clientX, clientY) {
			if (reduced() || !capsule.isConnected) return;
			const r = capsule.getBoundingClientRect();
			if (r.width < 2 || r.height < 2) return;
			ensure();
			const rx = Math.max(0, Math.min(r.width, clientX - r.left));
			const ry = Math.max(0, Math.min(r.height, clientY - r.top));
			core.style.left = rx.toFixed(1) + "px";
			core.style.top = ry.toFixed(1) + "px";
			clearTimeout(timerUp);
			target = 1;
			if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
			timerUp = setTimeout(release, CAPSULE_PRESS_RELEASE);
		}
		function dispose() {
			clearTimeout(timerUp);
			timerUp = 0;
			if (raf !== 0) { cancelAnimationFrame(raf); raf = 0; }
			p = 0; v = 0; target = 0;
			try { restState(); } catch (_) {}
			// M1: remove the glint span from DOM on dispose (review M1, 0.8.87)
			if (core && core.parentNode) { try { core.remove(); } catch (_) {} }
			core = null;
		}
		return { press, dispose };
	}

		function makeOutlineCapsule(list, capsule, rowSelector, onLeave, opts) {
			const ROW = rowSelector || ".ap-outlineItem";
			// ONE spring for every capsule, shared with makeZoneCapsule.
			// Apple HIG-inspired: K 680 / C 48, ζ ≈ 0.92 (<1% overshoot).
			const K = SPRING_K;      // spring stiffness (rad²/s²)
			const C = SPRING_C;       // damping — ζ ≈ 0.92: fast settle, no visible bounce
			const SUB = 1 / 240;
			let item = null;       // row the capsule is sent to
			let selected = null;   // clicked row: where it rests after the pointer leaves
			let on = false;
			let raf = 0;
			let last = 0;
			let y = 0, vy = 0, h = 0, vh = 0;
			let ty = 0, th = 0;
			// Sidebar scrolling: while the list is scrolling the capsule pins to its
			// on-screen position; after the scroll ends it resumes the target (or
			// stays parked where it is when the pointer is not over a row).
			let frozen = false;
			let frozenTop = 0;
			let lastTop = 0;   // last on-screen top we painted (list-relative y + list top)
			let parked = false;
			const settle = opts && opts.settle ? opts.settle : 0;
			const onMove = opts && typeof opts.onMove === "function" ? opts.onMove : null;
			let dwellTimer = 0;
			let dwellEl = null;
			let lastMoveAt = 0;
			let lastX = 0;
			let lastY = 0;

			function clearDwell() {
				if (dwellTimer) { clearTimeout(dwellTimer); dwellTimer = 0; }
				dwellEl = null;
			}
			// A hovered row is only committed once the pointer has come to rest on
			// it: it must have been there for `settle` ms and must not have moved
			// for the last ~20ms. A pointer that is still travelling (a diagonal
			// exit from the active row crossing a neighbouring row) therefore
			// never drags the capsule over there and back.
			function dwellCheck(el) {
				dwellTimer = 0;
				if (frozen || !el.isConnected) { dwellEl = null; return; }
				if (performance.now() - lastMoveAt < 20) {
					dwellTimer = setTimeout(() => dwellCheck(el), 15);
					return;
				}
				dwellEl = null;
				moveTo(el);
			}
			// The same row keeps its pending timer while the pointer moves
			// between its children. `vertical` marks a pointer that came into
			// this row moving up/down the list (not sideways): it is sweeping
			// from row to row, so the capsule follows immediately.
			function hoverTo(el, vertical) {
				if (!el || el === item) { clearDwell(); return; }
				if (!settle) { moveTo(el); return; }
				if (vertical) {
					clearDwell();
					moveTo(el);
					return;
				}
				if (dwellTimer && dwellEl === el) return;
				clearDwell();
				dwellEl = el;
				dwellTimer = setTimeout(() => dwellCheck(el), settle);
			}

			function reduced() {
				try { return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); }
				catch (_) { return false; }
			}
			function stop() { if (raf !== 0) { cancelAnimationFrame(raf); raf = 0; } }
			function rest() {
				vy = 0; vh = 0;
				capsule.style.transformOrigin = "50% 50%";
				capsule.style.transform = "translate3d(0," + y.toFixed(2) + "px,0) scale(var(--ap-cap-k,1)) scale(var(--ap-press-x,1),var(--ap-press-y,1))";
				capsule.style.height = h.toFixed(2) + "px";
			}
			function place() {
				const stretch = Math.min(0.26, Math.abs(vy) * 0.00042);
				// Squash & stretch: while it travels the capsule stretches along the
				// travel axis and is pressed a little across it (never only one way).
				const squash = 1 - Math.min(0.12, stretch * 0.45);
				// Scale around the centre — exactly like the account-menu capsule
				// (makeZoneCapsule's paint()), so the stretch grows both ways
				// instead of anchoring at the leading edge.
				capsule.style.transformOrigin = "50% 50%";
				capsule.style.transform =
					"translate3d(0," + y.toFixed(2) + "px,0) scale(" + squash.toFixed(4) + "," + (1 + stretch).toFixed(4) + ") scale(var(--ap-cap-k,1)) scale(var(--ap-press-x,1),var(--ap-press-y,1))";
				capsule.style.height = h.toFixed(2) + "px";
			}
			function frame(now) {
				raf = 0;
				if (!capsule.isConnected) return;
				// G7: respect prefers-reduced-motion for spring animations.
				if (reduced()) { y = ty; h = th; vy = 0; vh = 0; rest(); return; }
				let dt = (now - last) / 1000;
				last = now;
				if (!(dt > 0)) dt = 1 / 60;
				// S3-5: if the tab was suspended for a long time (>200ms gap), snap
				// to target instead of clamping. Clamping at 0.05s after seconds of
				// suspension makes the spring crawl from a stale position; snapping
				// gives an instant correction that looks intentional rather than laggy.
				if (dt > 0.2) { y = ty; h = th; vy = 0; vh = 0; rest(); return; }
				if (dt > 0.05) dt = 0.05;
				const n = Math.max(1, Math.ceil(dt / SUB));
				const step = dt / n;
				for (let i = 0; i < n; i++) {
					vy += (-K * (y - ty) - C * vy) * step;
					y += vy * step;
					vh += (-K * (h - th) - C * vh) * step;
					h += vh * step;
				}
				if (Math.abs(y - ty) < 0.3 && Math.abs(vy) < 12 && Math.abs(h - th) < 0.3 && Math.abs(vh) < 12) {
					y = ty; h = th;
					rest();
					return;
				}
				place();
				raf = requestAnimationFrame(frame);
			}
			// 0.8.31 — measure the row one animation frame later. pointerover
			// arrives right after the hover style change, so a
			// getBoundingClientRect() inside that handler forces the browser to
			// recalc the style of the whole (huge) DOM synchronously — 10–20ms
			// per row crossed, the occasional 80ms frame. In the next frame that
			// style work has to happen for paint anyway. Consecutive pointerover
			// events in the same frame coalesce to the last row (item); the
			// capsule starts moving one frame (~8ms) later.
			let measureRaf = 0;

			function measure(el) {
				// offsetTop is no use here: the <li> is the positioned ancestor
				// (z-index above the capsule), so every item reports 0. Measure
				// against the list itself instead.
				const lr = list.getBoundingClientRect();
				const rr = el.getBoundingClientRect();
				// A list that scrolls itself (the settings nav) needs content
				// coordinates: the absolutely positioned capsule scrolls with it.
				ty = rr.top - lr.top + (list.scrollTop || 0);
				th = rr.height;
				if (!on) {
					on = true;
					y = ty; h = th; vy = 0; vh = 0;
					rest();
					capsule.style.opacity = "1";
					return;
				}
				if (reduced()) {
					stop();
					y = ty; h = th;
					rest();
					return;
				}
				last = performance.now();
				if (raf === 0) raf = requestAnimationFrame(frame);
			}
			function measureFrame() {
				measureRaf = 0;
				const el = item;
				if (!el || frozen || parked || !el.isConnected || !capsule.isConnected) return;
				measure(el);
			}
			function moveTo(el) {
				if (!el || el === item || !capsule.isConnected) return;
				clearDwell();
				item = el;
				parked = false;
				if (onMove) { try { onMove(el); } catch (_) {} }
				// S2-2: cancel any pending measureRaf before scheduling a new one.
				// A rapid hover switch could leave the old rAF queued, causing two
				// measure() calls in consecutive frames with stale spring state.
				if (measureRaf !== 0) { cancelAnimationFrame(measureRaf); measureRaf = 0; }
				measureRaf = requestAnimationFrame(measureFrame);
			}
			function hide() {
				clearDwell();
				if (!on) return;
				on = false;
				item = null;
				frozen = false;
				parked = false;
				stop();
				capsule.style.opacity = "0";
			}
			function freeze() {
				if (!on || frozen) return;
				clearDwell();
				// While the list scrolls the capsule stays on the row it currently
				// belongs to: its position is list-relative, so it scrolls with the
				// content instead of being pinned to the pointer's screen position.
				frozen = true;
				stop();
				vy = 0; vh = 0;
				y = ty; h = th;
				rest();
			}
			function follow() {
				if (!frozen) return;
				// The capsule remains glued to the same row in list coordinates.
				y = ty; h = th;
				rest();
			}
			function thaw(el) {
				if (!frozen) return;
				frozen = false;
				vy = 0; vh = 0;
				item = null;
				if (el && list.contains(el)) moveTo(el);
				else parked = true;
			}
			function rowOf(target) {
				const el = target && target.closest ? target.closest(ROW) : null;
				return el && list.contains(el) ? el : null;
			}
			const pressFx = makeCapsulePress(capsule);
			const onListMove = (e) => {
				lastMoveAt = performance.now();
				lastX = e.clientX;
				lastY = e.clientY;
			};
			const onListDown = (e) => {
				if (!on) return;
				const el = rowOf(e.target);
				if (!el) return;
				pressFx.press(e.clientX, e.clientY);
			};
			const onListOver = (e) => {
				if (frozen) return;
				const el = rowOf(e.target);
				if (!el) { clearDwell(); return; }
				// Mostly vertical travel between rows = an intentional sweep: let
				// the capsule follow at pointer speed. A sideways (or nearly
				// sideways) crossing — the diagonal exit from the active row —
				// still needs the dwell confirmation.
				const vertical = Math.abs(e.clientY - lastY) > Math.abs(e.clientX - lastX);
				// Chrome also fires boundary pointerover events (with no pointer
				// movement) when scrolling slides another row under a still pointer.
				// Defer those a tick so the scroll event that follows can freeze the
				// capsule on its row first — a scroll must not reassign it.
				if (e.movementX === 0 && e.movementY === 0) {
					setTimeout(() => { if (!frozen) hoverTo(el, vertical); }, 0);
					return;
				}
				hoverTo(el, vertical);
			};
			const onListLeave = (e) => {
				if (frozen) return;
				clearDwell();
				if (onLeave) { try { onLeave(e); } catch (_) {} return; }
				if (selected && selected.isConnected) moveTo(selected);
				else hide();
			};
			const onListFocusIn = (e) => {
				if (frozen) return;
				const el = rowOf(e.target);
				if (el) moveTo(el);
			};
			const onListFocusOut = () => {
				setTimeout(() => {
					if (frozen) return;
					if (list.contains(document.activeElement)) return;
					// Clicking a row often moves focus to the composer/editor while
					// the pointer stays on the row: keep following the hovered row
					// instead of treating a focus change as "pointer left the list".
					let hov = null;
					try {
						const rows = list.querySelectorAll(ROW);
						for (let i = 0; i < rows.length; i++) {
							if (rows[i].matches(":hover")) { hov = rows[i]; break; }
						}
					} catch (_) {}
					if (hov) { moveTo(hov); return; }
					if (onLeave) { try { onLeave(); } catch (_) {} return; }
					if (selected && selected.isConnected) moveTo(selected);
					else if (!item || !item.matches(":hover")) hide();
				}, 0);
			};
			list.addEventListener("pointermove", onListMove, { passive: true });
			list.addEventListener("pointerdown", onListDown, true);
			list.addEventListener("pointerover", onListOver);
			list.addEventListener("pointerleave", onListLeave);
			list.addEventListener("focusin", onListFocusIn);
			list.addEventListener("focusout", onListFocusOut);
			function refresh() {
				if (!on || frozen || parked) return;
				let el = item && item.isConnected && list.contains(item) ? item : null;
				if (!el) el = selected && selected.isConnected && list.contains(selected) ? selected : null;
				if (!el) { hide(); return; }
				if (el !== item) { moveTo(el); return; }
				const lr = list.getBoundingClientRect();
				const rr = el.getBoundingClientRect();
				const ny = rr.top - lr.top + (list.scrollTop || 0);
				const nh = rr.height;
				if (Math.abs(ny - ty) < 0.5 && Math.abs(nh - th) < 0.5) return;
				ty = ny; th = nh;
				if (reduced()) { stop(); y = ty; h = th; rest(); return; }
				last = performance.now();
				if (raf === 0) raf = requestAnimationFrame(frame);
			}

			return {
				hoverTo,
				select(el) {
					selected = el;
					if (!frozen) moveTo(el);
				},
				// Appear at `el` with no spring travel: used when the pointer
				// re-enters a list (after leaving it once) and must not watch the
				// capsule slide over from the previously active row.
				snapTo(el) {
					if (!el || !capsule.isConnected) return;
					clearDwell();
					if (measureRaf) { cancelAnimationFrame(measureRaf); measureRaf = 0; }
					item = el;
					parked = false;
					if (onMove) { try { onMove(el); } catch (_) {} }
					const lr = list.getBoundingClientRect();
					const rr = el.getBoundingClientRect();
					ty = rr.top - lr.top + (list.scrollTop || 0);
					th = rr.height;
					stop();
					on = true;
					vy = 0; vh = 0;
					y = ty; h = th;
					rest();
					capsule.style.opacity = "1";
				},
				hide,
				refresh,
				freeze,
				follow,
				thaw,
				current() { return item; },
				isFrozen() { return frozen; },
				dispose() {
					list.removeEventListener("pointermove", onListMove, { passive: true });
					list.removeEventListener("pointerdown", onListDown, true);
					list.removeEventListener("pointerover", onListOver);
					list.removeEventListener("pointerleave", onListLeave);
					list.removeEventListener("focusin", onListFocusIn);
					list.removeEventListener("focusout", onListFocusOut);
					clearDwell();
					stop();
					if (measureRaf) { cancelAnimationFrame(measureRaf); measureRaf = 0; }
					try { pressFx.dispose(); } catch (_) {}
					on = false;
				}
			};
		}

		// ── sidebar session capsule ─────────────────────────────────────────
		// The workspace sidebar session rows wear the same spring-driven glass
		// capsule as the outline: one box behind the rows that rests on the
		// selected session (aria-selected), follows the pointer and returns to
		// the selection when the pointer leaves. The host paints its own
		// hover/selected backgrounds; CSS below neutralises those on these rows
		// so the capsule is the only highlight.
			function createSidebarCapsule() {
			const TREE = '[role="tree"]';
			// Session AND workspace rows share the capsule.
			const ROW = '[data-row-key^="session:"],[data-row-key^="workspace:"]';
			const SEL = '[data-row-key^="session:"][aria-selected="true"]';
			const MARK = "data-ap-sidecapsule";
			// The global panel list (插件 / 插件市场 / … / 更多) above the workspace
			// tree wears a second capsule, linked with the tree one.
			const PANEL = '[data-sidebar-scrollport] > nav';
			// A row is the panel button; the hover-only unpin button that sits
			// inside a wide entry (opacity 0 until hover) is not a row.
			const PROW = 'button:not([class*="Unpin"])';
			const PSEL = "button[aria-current]";
			const PMARK = "data-ap-panelcapsule";
			let tree = null;
			let capsule = null;
			let cap = null;
			let lastSel = null;
			let queued = false;
			let syncTimer = 0;
			let lastSyncAt = 0;
			let disposed = false;
			let observer = null;
			let enabled = true;
			let scrollTimer = 0;
			let leaveTimer = 0;
			// True while the pointer is outside the tree: the next row entered
			// gets the capsule right where the pointer is, without the capsule
			// travelling over from the active row.
			let outside = true;
			const pointer = { x: -1, y: -1 };
			let panel = null;
			let pcapsule = null;
			let pcap = null;
			let pLastSel = null;
			let pOutside = true;
			let pScrollTimer = 0;
			let pLeaveTimer = 0;
			// The capsule menu (session action menu / views list / …) the pointer
			// is currently inside: while set, the sidebar capsules stand aside.
			let inMenu = null;

			function clearLeave() {
				if (leaveTimer) { clearTimeout(leaveTimer); leaveTimer = 0; }
			}
			function clearPanelLeave() {
				if (pLeaveTimer) { clearTimeout(pLeaveTimer); pLeaveTimer = 0; }
			}
			// Row (inside `el`, matching `sel`) currently under the tracked
			// pointer position, or null when the pointer is elsewhere. Used so a
			// delayed 180ms "return to selected row" timer can never pull the
			// capsule off the row the pointer is resting on.
			function hoverRowIn(el, sel) {
				if (!el || pointer.x < 0 || pointer.y < 0) return null;
				try {
					const hit = document.elementFromPoint(pointer.x, pointer.y);
					if (!hit || !hit.closest || !el.contains(hit)) return null;
					const row = hit.closest(sel);
					return row && el.contains(row) ? row : null;
				} catch (_) { return null; }
			}
			function onTreeLeave(e) {
				outside = true;
				// pointermove fires AFTER boundary events (pointerleave), so on
				// leave `pointer` still holds the old row's coords; take the leave
				// event's own coordinates for every hit test below.
				if (e && typeof e.clientX === "number" && typeof e.clientY === "number") {
					pointer.x = e.clientX;
					pointer.y = e.clientY;
				}
			}
			function setAway(v) {
				if (!tree) return;
				if (v) tree.setAttribute("data-ap-capaway", "1");
				else tree.removeAttribute("data-ap-capaway");
			}
			function markAwayFor(el) {
				// The capsule is chasing a non-selected row: the active session falls
				// back to the host's own selected shadow.
				setAway(el !== lastSel);
			}
			function onTreeOver(e) {
				if (!tree || !cap) return;
				const el = e.target && e.target.closest ? e.target.closest(ROW) : null;
				if (!el || !tree.contains(el)) return;
				pointer.x = e.clientX;
				pointer.y = e.clientY;
				// Always cancel pending return-to-active timers when a tree row is
				// hovered. pointerover frequently reports movementX/Y === 0 (and can
				// arrive while frozen from a scroll): returning early without
				// clearLeave() let leaveTree()'s 180ms timer fire after the pointer
				// had already re-entered, yanking the capsule back to lastSel.
				// clearPanelLeave() too: onPanelLeave's timer restores BOTH capsules.
				clearLeave();
				clearPanelLeave();
				if (cap.isFrozen()) return;
				if (capsule) capsule.classList.remove("ap-sideOut");
				if (e.movementX === 0 && e.movementY === 0) {
					// Boundary event from a scroll: let the scroll event land first,
					// and only snap if the pointer is still on this row afterwards.
					setTimeout(() => {
						if (!tree || !cap || cap.isFrozen() || !el.isConnected) return;
						if (outside && hoverRowIn(tree, ROW) === el) { outside = false; cap.snapTo(el); }
					}, 0);
					return;
				}
				if (outside) { outside = false; cap.snapTo(el); }
			}
			function shrinkAway() {
				// Collapse the lens toward its centre while it fades out.
				if (capsule) capsule.classList.add("ap-sideOut");
				// cap is null once detached (switch off / sidebar collapsed); guard it
				// so hovering a menu after setEnabled(false) cannot throw. (severe-4)
				if (cap) cap.hide();
			}
			function leaveTree(e) {
				if (!tree || !cap) return;
				clearLeave();
				if (inMenu) return;
				if (e && typeof e.clientX === "number" && typeof e.clientY === "number") {
					pointer.x = e.clientX;
					pointer.y = e.clientY;
				}
				const hov = hoverRowIn(tree, ROW);
				if (hov) {
					// Pointer never actually left a row (e.g. focusout raced re-entry):
					// stay on that row instead of fading out and restoring lastSel.
					outside = false;
					if (!cap.isFrozen()) cap.hoverTo(hov, true);
					return;
				}
				const cur = cap.current();
				// Leaving from the active session itself: the capsule stays put.
				if (!lastSel || !lastSel.isConnected) { shrinkAway(); schedulePanelRest(); return; }
				if (!cur || cur === lastSel) { schedulePanelRest(); return; }
				// Left from another row: fade at the last position, then the active
				// session takes the capsule back and gets its own highlight removed.
				shrinkAway();
				leaveTimer = setTimeout(() => {
					leaveTimer = 0;
					restoreTreeRest();
					restorePanelRest();
				}, 180);
			}
			function schedulePanelRest() {
				// The pointer left the tree for somewhere outside the sidebar: after
				// the same 180ms beat the panel capsule returns to its active entry.
				// (Entering the panel list cancels this via clearPanelLeave.)
				clearPanelLeave();
				pLeaveTimer = setTimeout(() => {
					pLeaveTimer = 0;
					restorePanelRest();
				}, 180);
			}
			function restoreTreeRest() {
				if (!tree || !cap) return;
				if (inMenu) return;
				// Pointer is resting on a tree row: any delayed restore from leaveTree /
				// onPanelLeave / leaveMenu must not move the capsule to lastSel.
				const hov = hoverRowIn(tree, ROW);
				if (hov) {
					clearLeave();
					clearPanelLeave();
					outside = false;
					shrinkPanelAway();
					setPanelAway(true);
					setAway(hov !== lastSel);
					if (capsule) capsule.classList.remove("ap-sideOut");
					if (!cap.isFrozen()) cap.hoverTo(hov, true);
					return;
				}
				if (!lastSel || !lastSel.isConnected) return;
				setAway(false);
				if (capsule) capsule.classList.remove("ap-sideOut");
				cap.select(lastSel);
				cap.refresh();
			}
			function restorePanelRest() {
				if (!panel || !pcap) return;
				if (inMenu) return;
				// While the pointer is inside the tree the panel capsule stays out
				// of its way (never restored on top of panel rows underneath tree).
				if (tree && hoverRowIn(tree, ROW)) {
					shrinkPanelAway();
					setPanelAway(true);
					return;
				}
				const hov = hoverRowIn(panel, PROW);
				if (hov) {
					clearPanelLeave();
					clearLeave();
					pOutside = false;
					setPanelAway(hov !== pLastSel);
					if (pcapsule) pcapsule.classList.remove("ap-sideOut");
					if (!pcap.isFrozen()) pcap.hoverTo(hov, true);
					return;
				}
				if (!pLastSel || !pLastSel.isConnected) return;
				setPanelAway(false);
				if (pcapsule) pcapsule.classList.remove("ap-sideOut");
				pcap.select(pLastSel);
				pcap.refresh();
			}
			function setPanelAway(v) {
				if (!panel) return;
				if (v) panel.setAttribute("data-ap-panelaway", "1");
				else panel.removeAttribute("data-ap-panelaway");
			}
			function markPanelAwayFor(el) { setPanelAway(el !== pLastSel); }
			function shrinkPanelAway() {
				if (pcapsule) pcapsule.classList.add("ap-sideOut");
				if (pcap) pcap.hide();
			}
			function onPanelEnter() {
				// The workspace capsule yields to the panel list: it fades from
				// wherever it is and the active session falls back to the host's
				// own selected shadow.
				clearLeave();
				shrinkAway();
				setAway(true);
				outside = true;
				clearPanelLeave();
			}
			function onTreeEnter() {
				// Symmetric: entering the workspace tree makes the panel capsule
				// fade where it is; the active panel row shows the host shadow.
				clearPanelLeave();
				shrinkPanelAway();
				setPanelAway(true);
				pOutside = true;
			}
			function onPanelOver(e) {
				if (!panel || !pcap) return;
				const el = e.target && e.target.closest ? e.target.closest(PROW) : null;
				if (!el || !panel.contains(el)) return;
				pointer.x = e.clientX;
				pointer.y = e.clientY;
				// Symmetric to onTreeOver: clear BOTH timers before any early return.
				clearPanelLeave();
				clearLeave();
				if (pcap.isFrozen()) return;
				if (pcapsule) pcapsule.classList.remove("ap-sideOut");
				if (e.movementX === 0 && e.movementY === 0) {
					// Boundary event from a scroll: let the scroll event land first.
					setTimeout(() => {
						if (!panel || !pcap || pcap.isFrozen() || !el.isConnected) return;
						if (pOutside && hoverRowIn(panel, PROW) === el) { pOutside = false; pcap.snapTo(el); }
					}, 0);
					return;
				}
				if (pOutside) { pOutside = false; pcap.snapTo(el); }
			}
			function onPanelLeave(e) {
				pOutside = true;
				if (e && typeof e.clientX === "number" && typeof e.clientY === "number") {
					pointer.x = e.clientX;
					pointer.y = e.clientY;
				}
				if (!panel || !pcap) return;
				clearPanelLeave();
				// Moving into the workspace tree: the workspace capsule takes over
				// at the pointer; the panel capsule just fades where it is.
				let toTree = false;
				try {
					const hit = e && document.elementFromPoint(e.clientX, e.clientY);
					toTree = !!(hit && tree && tree.contains(hit));
				} catch (_) {}
				if (toTree) { shrinkPanelAway(); return; }
				// Left the sidebar entirely: both capsules return to rest on their
				// own active rows (same 180ms beat as the tree).
				const cur = pcap.current();
				if (!(cur && cur === pLastSel)) shrinkPanelAway();
				pLeaveTimer = setTimeout(() => {
					pLeaveTimer = 0;
					restorePanelRest();
					restoreTreeRest();
				}, 180);
			}
			function onPanelScroll(e) {
				if (!pcap || !panel) return;
				const target = e && e.target;
				if (!target || !target.contains || !target.contains(panel)) return;
				clearPanelLeave();
				pcap.freeze();
				if (pScrollTimer) clearTimeout(pScrollTimer);
				pScrollTimer = setTimeout(endPanelScroll, 140);
			}
			function endPanelScroll() {
				pScrollTimer = 0;
				if (!pcap || !panel) return;
				let row = null;
				try {
					const hit = document.elementFromPoint(pointer.x, pointer.y);
					row = hit && hit.closest ? hit.closest(PROW) : null;
					if (row && !panel.contains(row)) row = null;
				} catch (_) {}
				pcap.thaw(row);
				if (row) markPanelAwayFor(row);
			}
			function onPointer(e) { pointer.x = e.clientX; pointer.y = e.clientY; }
			function enterMenu(menu) {
				if (inMenu === menu) return;
				inMenu = menu;
				clearLeave(); clearPanelLeave();
				shrinkAway(); setAway(true); outside = true;
				shrinkPanelAway(); setPanelAway(true); pOutside = true;
			}
			function leaveMenu() {
				inMenu = null;
				clearLeave();
				leaveTimer = setTimeout(() => {
					leaveTimer = 0;
					restoreTreeRest();
					restorePanelRest();
				}, 180);
			}
			function onDocOver(e) {
				// The document-level listener stays bound after setEnabled(false)
				// (only dispose unbinds it); without this guard a menu hover while
				// disabled would reach enterMenu -> shrinkAway on a null cap.
				if (!enabled || disposed) return;
				// A menu that carries its own glass capsule is another roving list.
				// Moving into it makes the sidebar capsules yield the same way they
				// yield to the panel list: fade where they are, and the active row
				// gets the host's own highlight back.
				const t = e.target;
				const menu = t && t.closest ? t.closest("[data-ap-menuhost]") : null;
				if (menu) { enterMenu(menu); return; }
				if (!inMenu) return;
				inMenu = null;
				// Pointer left the menu. Over the tree, onTreeOver places the capsule
				// under the pointer as usual; anywhere else the 180ms beat restores
				// both sidebar capsules to their active rows.
				if (tree && t && tree.contains(t)) return;
				leaveMenu();
			}
			function onScroll(e) {
				if (!cap || !tree) return;
				const target = e && e.target;
				// Any scroller that contains the sidebar (DSH may rebuild it) counts.
				if (!target || !target.contains || !target.contains(tree)) return;
				clearLeave();
				cap.freeze();
				if (scrollTimer) clearTimeout(scrollTimer);
				scrollTimer = setTimeout(endScroll, 140);
			}
			function endScroll() {
				scrollTimer = 0;
				if (!cap || !tree) return;
				let row = null;
				try {
					const hit = document.elementFromPoint(pointer.x, pointer.y);
					row = hit && hit.closest ? hit.closest(ROW) : null;
					if (row && !tree.contains(row)) row = null;
				} catch (_) {}
				cap.thaw(row);
				if (row) setAway(row !== lastSel);
			}

			function findTree() {
				for (const t of document.querySelectorAll(TREE)) {
					if (t.querySelector(ROW)) return t;
				}
				return null;
			}

			function findPanel() {
				for (const n of document.querySelectorAll(PANEL)) {
					if (n.querySelector(PROW)) return n;
				}
				return null;
			}

			// JS marks the wrapper of the active panel entry with data-ap-panelon
			// instead of a CSS :has(button[aria-current]) selector: that :has() sits
			// under [data-ap-panelcapsule] and makes every DOM change inside the
			// panel invalidate styles all the way up to <html>, turning a glide into
			// whole-document style recalcs (~40ms each).
			function markPanelRow(sel) {
				if (!panel) return;
				let row = sel || null;
				while (row && row.parentElement !== panel) row = row.parentElement;
				for (const c of panel.children) {
					if (c === pcapsule) continue;
					if (c === row) {
						if (c.getAttribute("data-ap-panelon") !== "1") c.setAttribute("data-ap-panelon", "1");
					} else if (c.hasAttribute("data-ap-panelon")) {
						c.removeAttribute("data-ap-panelon");
					}
				}
			}

			function attachPanel(n) {
				panel = n;
				pcapsule = document.createElement("div");
				pcapsule.className = "ap-outlineCapsule ap-sideCapsule";
				pcapsule.setAttribute("aria-hidden", "true");
				n.setAttribute(PMARK, "1");
				n.appendChild(pcapsule);
				pcap = makeOutlineCapsule(n, pcapsule, PROW, onPanelLeave, { settle: CAPSULE_SETTLE_MS, onMove: markPanelAwayFor });
				n.addEventListener("pointerover", onPanelOver);
				n.addEventListener("pointerenter", onPanelEnter);
				pOutside = true;
				pLastSel = null;
				const sel = n.querySelector(PSEL);
				if (sel) { pLastSel = sel; pcap.select(sel); }
			}

			function detachPanel() {
				if (pScrollTimer) { clearTimeout(pScrollTimer); pScrollTimer = 0; }
				clearPanelLeave();
				if (panel) {
					panel.removeEventListener("pointerover", onPanelOver);
					panel.removeEventListener("pointerenter", onPanelEnter);
					for (const c of panel.children) c.removeAttribute("data-ap-panelon");
					panel.removeAttribute(PMARK);
					panel.removeAttribute("data-ap-panelaway");
				}
				if (pcapsule && pcapsule.parentNode) pcapsule.parentNode.removeChild(pcapsule);
				panel = null;
				pcapsule = null;
				if (pcap) { try { pcap.dispose(); } catch (_) {} }
				pcap = null;
				pLastSel = null;
			}

			function syncPanel() {
				let next = panel && panel.isConnected ? panel : null;
				if (!next) next = findPanel();
				if (next !== panel) {
					detachPanel();
					if (next) attachPanel(next);
					return;
				}
				if (!panel) return;
				if (!panel.contains(pcapsule)) panel.appendChild(pcapsule);
				const sel = panel.querySelector(PSEL);
				markPanelRow(sel);
				if (sel !== pLastSel) {
					pLastSel = sel;
					const hov = !inMenu ? hoverRowIn(panel, PROW) : null;
					if (hov && !pcap.isFrozen()) {
						// Selection changed while pointer hovers a panel row: keep
						// the capsule with the pointer's row.
						setPanelAway(hov !== sel);
						if (pcapsule) pcapsule.classList.remove("ap-sideOut");
						pcap.hoverTo(hov, true);
					}
					else if (sel) { setPanelAway(false); if (pcapsule) pcapsule.classList.remove("ap-sideOut"); pcap.select(sel); }
					else pcap.hide();
				}
				if (sel) pcap.refresh();
			}

			function attach(t) {
				tree = t;
				capsule = document.createElement("div");
				capsule.className = "ap-outlineCapsule ap-sideCapsule";
				capsule.setAttribute("aria-hidden", "true");
				t.setAttribute(MARK, "1");
				t.appendChild(capsule);
				cap = makeOutlineCapsule(t, capsule, ROW, leaveTree, { settle: CAPSULE_SETTLE_MS, onMove: markAwayFor });
				t.addEventListener("pointerover", onTreeOver);
				t.addEventListener("pointerleave", onTreeLeave);
				t.addEventListener("pointerenter", onTreeEnter);
				outside = true;
				lastSel = null;
				const sel = t.querySelector(SEL);
				if (sel) { lastSel = sel; cap.select(sel); }
			}

			function detach() {
				if (scrollTimer) { clearTimeout(scrollTimer); scrollTimer = 0; }
				clearLeave();
				inMenu = null;
				if (tree) {
					tree.removeEventListener("pointerover", onTreeOver);
					tree.removeEventListener("pointerleave", onTreeLeave);
					tree.removeEventListener("pointerenter", onTreeEnter);
					tree.removeAttribute(MARK);
					tree.removeAttribute("data-ap-capaway");
				}
				if (capsule && capsule.parentNode) capsule.parentNode.removeChild(capsule);
				tree = null;
				capsule = null;
				if (cap) { try { cap.dispose(); } catch (_) {} }
				cap = null;
				lastSel = null;
				detachPanel();
			}

			function sync() {
				if (disposed || !enabled) return;
				let next = tree && tree.isConnected ? tree : null;
				if (!next) next = findTree();
				if (next !== tree) {
					detach();
					if (next) attach(next);
				} else if (tree) {
					if (!tree.contains(capsule)) tree.appendChild(capsule);
					const sel = tree.querySelector(SEL);
					if (sel !== lastSel) {
						lastSel = sel;
						const hov = !inMenu ? hoverRowIn(tree, ROW) : null;
						if (hov && !cap.isFrozen()) {
							// Selection changed while pointer hovers a different row:
							// keep the capsule on the hovered row and keep the host's
							// selected highlight off only while the capsule is away.
							setAway(hov !== sel);
							if (capsule) capsule.classList.remove("ap-sideOut");
							cap.hoverTo(hov, true);
						}
						else if (sel) { setAway(false); if (capsule) capsule.classList.remove("ap-sideOut"); cap.select(sel); }
						else cap.hide();
					}
					if (sel) cap.refresh();
				}
				syncPanel();
				if (inMenu) {
					if (!inMenu.isConnected) leaveMenu();
				} else if (document.querySelector("[data-ap-menuhost]") !== null) {
					// A menu that opened right under a stationary pointer (the action
					// menu appears where it was clicked) only gets its capsule host
					// attribute a tick later, so pick it up from the pointer position.
					// Only pay for elementFromPoint when a menu capsule host exists:
					// this sync runs on every DOM mutation (streaming, scrolling) and
					// the hit test forces a layout each time.
					let hit = null;
					try {
						const el = pointer.x >= 0 ? document.elementFromPoint(pointer.x, pointer.y) : null;
						hit = el && el.closest ? el.closest("[data-ap-menuhost]") : null;
					} catch (_) {}
					if (hit) enterMenu(hit);
				}
			}

		function schedule() {
				if (queued || disposed || !enabled) return;
				queued = true;
				// 0.8.104: the observer fires on every DOM mutation (streaming,
				// scrolling, paging) and every sync() walks the whole document
				// (menu-host query + panel lookups). Coalesce to at most ~8
				// syncs/s — the same trailing throttle the history list module
				// uses — instead of one per animation frame.
				const wait = Math.max(0, 120 - (performance.now() - lastSyncAt));
				syncTimer = setTimeout(() => {
					queued = false;
					syncTimer = 0;
					lastSyncAt = performance.now();
					sync();
				}, wait);
			}

			try {
				observer = new MutationObserver(schedule);
				observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-selected", "aria-current", "data-ap-menuhost"] });
			} catch (_) { observer = null; }
			try { window.addEventListener("resize", schedule); } catch (_) {}
			try { document.addEventListener("pointermove", onPointer, true); } catch (_) {}
			try { document.addEventListener("pointerover", onDocOver, true); } catch (_) {}
			try { document.addEventListener("scroll", onScroll, true); } catch (_) {}
			try { document.addEventListener("scroll", onPanelScroll, true); } catch (_) {}
			sync();

			return {
				setEnabled(v) {
					v = !!v;
					if (v === enabled) return;
					enabled = v;
					if (!enabled) { detach(); return; }
					sync();
				},
			dispose() {
				disposed = true;
				if (observer) observer.disconnect();
				if (syncTimer) { clearTimeout(syncTimer); syncTimer = 0; }
				try { window.removeEventListener("resize", schedule); } catch (_) {}
					try { document.removeEventListener("pointermove", onPointer, true); } catch (_) {}
					try { document.removeEventListener("pointerover", onDocOver, true); } catch (_) {}
					try { document.removeEventListener("scroll", onScroll, true); } catch (_) {}
					try { document.removeEventListener("scroll", onPanelScroll, true); } catch (_) {}
					detach();
				}
			};
		}

		// ── settings dialog left-nav capsule ────────────────────────────────
		// The settings dialog's section list (buttons inside its <nav>) gets the
		// same roving glass capsule as the workspace sidebar: it rests on the
		// aria-current section, springs to a hovered item, hands the active item
		// its own host highlight back while away, and on pointer leave fades at
		// the last position before springing back to the active section.
		function createSettingsCapsule() {
			const SEL = 'button[aria-current="true"]';
			const ROW = "button";
			const MARK = "data-ap-setnav";
			let list = null;
			let capsule = null;
			let clip = null;
			let cap = null;
			let lastSel = null;
			let queued = false;
			let disposed = false;
			let observer = null;
			let enabled = true;
			let scrollTimer = 0;
			let leaveTimer = 0;
			let outside = true;
			const pointer = { x: -1, y: -1 };

			function clearLeave() {
				if (leaveTimer) { clearTimeout(leaveTimer); leaveTimer = 0; }
			}
			function onListLeave() { outside = true; }
			function setAway(v) {
				if (!list) return;
				if (v) list.setAttribute("data-ap-setaway", "1");
				else list.removeAttribute("data-ap-setaway");
			}
			function markAwayFor(el) {
				setAway(el !== lastSel);
			}
			function onListOver(e) {
				if (!list || !cap || cap.isFrozen()) return;
				const el = e.target && e.target.closest ? e.target.closest(ROW) : null;
				if (!el || !list.contains(el)) return;
				if (capsule) capsule.classList.remove("ap-sideOut");
				if (e.movementX === 0 && e.movementY === 0) {
					setTimeout(() => {
						if (!list || !cap || cap.isFrozen() || !el.isConnected) return;
						if (outside) { outside = false; cap.snapTo(el); }
					}, 0);
					return;
				}
				clearLeave();
				if (outside) { outside = false; cap.snapTo(el); }
			}
			function shrinkAway() {
				if (capsule) capsule.classList.add("ap-sideOut");
				cap.hide();
			}
			function leaveList() {
				if (!list || !cap) return;
				clearLeave();
				const cur = cap.current();
				if (!lastSel || !lastSel.isConnected) { shrinkAway(); return; }
				if (!cur || cur === lastSel) return;
				shrinkAway();
				leaveTimer = setTimeout(() => {
					leaveTimer = 0;
					if (!list || !lastSel || !lastSel.isConnected) return;
					setAway(false);
					if (capsule) capsule.classList.remove("ap-sideOut");
					cap.select(lastSel);
					cap.refresh();
				}, 180);
			}
			function onPointer(e) { pointer.x = e.clientX; pointer.y = e.clientY; }
			function onScroll(e) {
				if (!cap || !list) return;
				const target = e && e.target;
				if (!target || !target.contains || !target.contains(list)) return;
				clearLeave();
				cap.freeze();
				if (scrollTimer) clearTimeout(scrollTimer);
				scrollTimer = setTimeout(endScroll, 140);
			}
			function endScroll() {
				scrollTimer = 0;
				if (!cap || !list) return;
				let row = null;
				try {
					const hit = document.elementFromPoint(pointer.x, pointer.y);
					row = hit && hit.closest ? hit.closest(ROW) : null;
					if (row && !list.contains(row)) row = null;
				} catch (_) {}
				cap.thaw(row);
				if (row) setAway(row !== lastSel);
			}

			function findList() {
				for (const d of document.querySelectorAll('[role="dialog"]')) {
					const sel = d.querySelector(SEL);
					if (!sel) continue;
					const parent = sel.parentElement;
					if (!parent) continue;
					let n = 0;
					for (const c of parent.children) if (c.tagName === "BUTTON") n++;
					if (n >= 2) return parent;
				}
				return null;
			}

			function attach(t) {
				list = t;
				clip = document.createElement("div");
				clip.className = "ap-setClip";
				clip.setAttribute("aria-hidden", "true");
				capsule = document.createElement("div");
				capsule.className = "ap-outlineCapsule ap-sideCapsule ap-setCapsule";
				capsule.setAttribute("aria-hidden", "true");
				t.setAttribute(MARK, "1");
				t.appendChild(clip);
				clip.appendChild(capsule);
				cap = makeOutlineCapsule(t, capsule, ROW, leaveList, { settle: CAPSULE_SETTLE_MS, onMove: markAwayFor });
				t.addEventListener("pointerover", onListOver);
				t.addEventListener("pointerleave", onListLeave);
				outside = true;
				lastSel = null;
				const sel = t.querySelector(SEL);
				if (sel) { lastSel = sel; cap.select(sel); }
			}

			function detach() {
				if (scrollTimer) { clearTimeout(scrollTimer); scrollTimer = 0; }
				clearLeave();
				if (list) {
					list.removeEventListener("pointerover", onListOver);
					list.removeEventListener("pointerleave", onListLeave);
					list.removeAttribute(MARK);
					list.removeAttribute("data-ap-setaway");
				}
				if (clip && clip.parentNode) clip.parentNode.removeChild(clip);
				list = null;
				capsule = null;
				clip = null;
				if (cap) { try { cap.dispose(); } catch (_) {} }
				cap = null;
				lastSel = null;
			}

			function sync() {
				if (disposed || !enabled) return;
				let next = list && list.isConnected ? list : null;
				if (!next) next = findList();
				if (next !== list) {
					detach();
					if (next) attach(next);
					return;
				}
				if (!list) return;
				if (!list.contains(clip)) list.appendChild(clip);
				if (capsule && capsule.parentNode !== clip) clip.appendChild(capsule);
				const sel = list.querySelector(SEL);
				if (sel !== lastSel) {
					lastSel = sel;
					if (sel) { setAway(false); if (capsule) capsule.classList.remove("ap-sideOut"); cap.select(sel); }
					else cap.hide();
				}
				if (sel) cap.refresh();
			}

			let lastSyncAt = 0;
			function schedule() {
				if (queued || disposed || !enabled) return;
				queued = true;
				// The observer fires on every DOM mutation (streaming, scrolling,
				// paging), and findList() walks the whole document for [role="dialog"].
				// Coalesce to at most ~8 syncs/s instead of one per animation frame.
				const wait = Math.max(0, 120 - (performance.now() - lastSyncAt));
				setTimeout(() => {
					queued = false;
					lastSyncAt = performance.now();
					sync();
				}, wait);
			}

			try {
				observer = new MutationObserver(schedule);
				observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-current"] });
			} catch (_) { observer = null; }
			try { window.addEventListener("resize", schedule); } catch (_) {}
			try { document.addEventListener("pointermove", onPointer, true); } catch (_) {}
			try { document.addEventListener("scroll", onScroll, true); } catch (_) {}
			sync();

			return {
				setEnabled(v) {
					v = !!v;
					if (v === enabled) return;
					enabled = v;
					if (!enabled) { detach(); return; }
					sync();
				},
				dispose() {
					disposed = true;
					if (observer) observer.disconnect();
					try { window.removeEventListener("resize", schedule); } catch (_) {}
					try { document.removeEventListener("pointermove", onPointer, true); } catch (_) {}
					try { document.removeEventListener("scroll", onScroll, true); } catch (_) {}
					detach();
				}
			};
		}

		function makeZoneCapsule(container, capsule, markTarget, opts) {
			const K = SPRING_K, C = SPRING_C, SUB = SPRING_SUB;
			// 0.8.102: data-ap-capon is only read by the row / reply CSS. Menus and
			// the guide grid have no rule for it: writing it there made a pointer
			// glide schedule two attribute invalidations (and a full :has() style
			// pass through the host CSS) for no visible benefit. Opt out per zone.
			const mark = markTarget !== false;
			// 0.8.103 css-drive: menus animate through a composited CSS
			// `translate` transition + one-shot WAAPI `scale` squash instead of
			// the per-frame JS spring, so the glass keeps gliding while the
			// main thread is blocked (submenu mount on the last menu rows).
			const cssDrive = !!(opts && opts.cssDrive);
			let item = null, on = false, raf = 0, last = 0;
			let x = 0, y = 0, w = 0, h = 0, vx = 0, vy = 0, vw = 0, vh = 0;
			let tx = 0, ty = 0, tw = 0, th = 0;
			// The current target is a round control (the 32×32 "+", the send
			// disc, …): its capsule is driven as a true circle (see targetOf).
			let round = false;
			// Shape cache for refresh() (0.8.54): a target can change its
			// border-radius / corner-shape without changing its box.
			let shapeBr = "", shapeCs = "";

			function reduced() {
				try { return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); }
				catch (_) { return false; }
			}
			function stop() { if (raf !== 0) { cancelAnimationFrame(raf); raf = 0; } }
			// css-drive writes: `translate` glides via the transition; the box
			// snaps. paint()/rest() (inline transform every rAF) are unused.
			function cssPlace() {
				capsule.style.translate = tx.toFixed(2) + "px " + ty.toFixed(2) + "px";
				capsule.style.width = tw.toFixed(2) + "px";
				capsule.style.height = th.toFixed(2) + "px";
			}
			let squashAnim = null;
			// One-shot compositor squash for css-drive zones: WAAPI stretch of
			// the `scale` property along the travel axis, sized from the hop
			// distance the way the spring's velocity stretch was (0.16 cap).
			function squash(dx, dy) {
				if (reduced()) return;
				const dist = Math.hypot(dx, dy);
				if (dist < 2) return;
				const q = Math.min(0.16, dist * 0.0042);
				const vert = Math.abs(dy) >= Math.abs(dx);
				try {
					if (squashAnim) squashAnim.cancel();
					const kf = vert
						? [{ scale: "1 1" }, { scale: "1 " + (1 + q).toFixed(3) }, { scale: "1 1" }]
						: [{ scale: "1 1" }, { scale: (1 + q).toFixed(3) + " 1" }, { scale: "1 1" }];
					squashAnim = capsule.animate(kf, { duration: 240, easing: "ease-out" });
					squashAnim.onfinish = () => { squashAnim = null; };
				} catch (_) {}
			}
			function paint() {
				let sx, sy;
				if (round) {
					// stay a circle while gliding: isotropic stretch only
					sx = sy = 1 + Math.min(0.16, Math.sqrt(vx * vx + vy * vy) * 0.00042);
				} else {
					sx = 1 + Math.min(0.16, Math.abs(vx) * 0.00042);
					sy = 1 + Math.min(0.26, Math.abs(vy) * 0.00042);
				}
				capsule.style.transform =
					"translate3d(" + x.toFixed(2) + "px," + y.toFixed(2) + "px,0) scale(" + sx.toFixed(4) + "," + sy.toFixed(4) + ") scale(var(--ap-press-x,1),var(--ap-press-y,1))";
				capsule.style.width = w.toFixed(2) + "px";
				capsule.style.height = h.toFixed(2) + "px";
			}
			function rest() {
				vx = vy = vw = vh = 0;
				capsule.style.transform = "translate3d(" + x.toFixed(2) + "px," + y.toFixed(2) + "px,0) scale(var(--ap-press-x,1),var(--ap-press-y,1))";
				capsule.style.width = w.toFixed(2) + "px";
				capsule.style.height = h.toFixed(2) + "px";
			}
			function frame(now) {
				raf = 0;
				if (!capsule.isConnected) return;
				// G7: respect prefers-reduced-motion for spring animations.
				if (reduced()) { x = tx; y = ty; w = tw; h = th; vx = vy = vw = vh = 0; rest(); return; }
				let dt = (now - last) / 1000;
				last = now;
				if (!(dt > 0)) dt = 1 / 60;
				// S3-5: snap to target after long tab suspension (>200ms).
				if (dt > 0.2) { x = tx; y = ty; w = tw; h = th; vx = vy = vw = vh = 0; rest(); return; }
				if (dt > 0.05) dt = 0.05;
				const n = Math.max(1, Math.ceil(dt / SUB));
				const step = dt / n;
				for (let i = 0; i < n; i++) {
					vx += (-K * (x - tx) - C * vx) * step; x += vx * step;
					vy += (-K * (y - ty) - C * vy) * step; y += vy * step;
					vw += (-K * (w - tw) - C * vw) * step; w += vw * step;
					vh += (-K * (h - th) - C * vh) * step; h += vh * step;
				}
				if (Math.abs(x - tx) < 0.3 && Math.abs(vx) < 12 && Math.abs(y - ty) < 0.3 && Math.abs(vy) < 12 &&
					Math.abs(w - tw) < 0.3 && Math.abs(vw) < 12 && Math.abs(h - th) < 0.3 && Math.abs(vh) < 12) {
					x = tx; y = ty; w = tw; h = th;
					rest();
					return;
				}
				paint();
				raf = requestAnimationFrame(frame);
			}
			// Raw box of an item plus its shape. A round control (border radius
			// >= 45% of the short side, e.g. the 32×32 "+") is drawn as a TRUE
			// circle of diameter min(w,h) centred in its slot: the box spring
			// animates w and h independently, so without this the 50×28 pill it
			// comes from would land on the "+" as a rounded rectangle / stretched
			// ellipse for ~150ms. Normal targets keep their own border radius.
			// Shape cache: getComputedStyle forces a synchronous style recalc on
			// every call (~1-3ms per item). Since moveTo is called on every
			// pointerover and the capsule spring reads target dimensions each
			// frame, cache the shape and only re-read when the element changes.
			let _shapeEl = null, _shapeBr = "", _shapeCs = "";
			function targetOf(el) {
				const cr = container.getBoundingClientRect();
				const rr = el.getBoundingClientRect();
				const sx0 = container.scrollLeft || 0, sy0 = container.scrollTop || 0;
				let X = rr.left - cr.left + sx0, Y = rr.top - cr.top + sy0, W = rr.width, H = rr.height;
				let br, cs;
				if (el === _shapeEl) { br = _shapeBr; cs = _shapeCs; }
				else {
					try { br = getComputedStyle(el).borderTopLeftRadius || ""; cs = getComputedStyle(el).cornerShape || ""; } catch (_) { br = ""; cs = ""; }
					_shapeEl = el; _shapeBr = br; _shapeCs = cs;
				}
				const side = Math.min(W, H) || 1;
				const r = br.indexOf("%") >= 0 ? (parseFloat(br) || 0) / 100 * side : (parseFloat(br) || 0);
				// Only a SQUARE control (32×32 "+", send disc) is a circle. A wide
				// pill that also has border-radius:999px (the 81×24 记忆·智能
				// button) must keep its full-width highlight — treating it as
				// round shrank the capsule to a 24px circle (no glass left).
				const isRound = r >= side * 0.45 && Math.max(W, H) <= side * 1.2;
				if (isRound) { const d = side; X += (W - d) / 2; Y += (H - d) / 2; W = H = d; }
				// DSH's global corner-shape (superellipse) turns a 999px radius into
				// a squircle, not a circle. A round target asks for the real round.
				if (isRound) cs = "round";
				return { x: X, y: Y, w: W, h: H, br: br, cs: cs, round: isRound };
			}
			function moveTo(el) {
				if (!el || el === item || !capsule.isConnected) return;
				if (mark && item && item !== el) { try { item.removeAttribute("data-ap-capon"); } catch (_) {} }
				item = el;
				if (mark) { try { el.setAttribute("data-ap-capon", "1"); } catch (_) {} }
				const t = targetOf(el);
				const ox = tx, oy = ty;
				tx = t.x; ty = t.y; tw = t.w; th = t.h; round = t.round;
				shapeBr = t.br || ""; shapeCs = t.cs || "";
				try { if (t.br) capsule.style.borderRadius = t.br; } catch (_) {}
				try { if (t.cs) capsule.style.setProperty("corner-shape", t.cs); } catch (_) {}
				if (cssDrive) {
					if (!on) {
						on = true; x = tx; y = ty; w = tw; h = th;
						vx = vy = vw = vh = 0;
						// First show: park the capsule at the item with the
						// transition off, flush the style once so the translate
						// lands committed, then re-enable the transition —
						// otherwise the first glide would slide in from (0,0).
						try { capsule.style.transition = "none"; } catch (_) {}
						cssPlace();
						try { void getComputedStyle(capsule).width; } catch (_) {}
						try { capsule.style.transition = reduced() ? "none" : ""; } catch (_) {}
						capsule.style.opacity = "1";
						return;
					}
					squash(tx - ox, ty - oy);
					cssPlace();
					return;
				}
				if (!on) {
					on = true; x = tx; y = ty; w = tw; h = th;
					vx = vy = vw = vh = 0;
					rest();
					capsule.style.opacity = "1";
					return;
				}
				// 0.8.51: no hard collapse to a circle any more — the width/height
				// springs morph the pill into the round target naturally (the old
				// instant 132→28 snap was what made the glide feel different).
				if (reduced()) { stop(); x = tx; y = ty; w = tw; h = th; rest(); return; }
				last = performance.now();
				if (raf === 0) raf = requestAnimationFrame(frame);
			}
			// 0.9.3: show the capsule on an item without the fade-in — used by a
			// menu handoff, where a fixed glider has just landed exactly on this
			// item's rect and the zone takes over from there (no second glow).
			function appearAt(el) {
				if (!el) return;
				if (mark && item && item !== el) { try { item.removeAttribute("data-ap-capon"); } catch (_) {} }
				if (mark) { try { el.setAttribute("data-ap-capon", "1"); } catch (_) {} }
				item = el;
				const t = targetOf(el);
				tx = t.x; ty = t.y; tw = t.w; th = t.h;
				round = t.round;
				shapeBr = t.br || ""; shapeCs = t.cs || "";
				try { if (t.br) capsule.style.borderRadius = t.br; } catch (_) {}
				try { if (t.cs) capsule.style.setProperty("corner-shape", t.cs); } catch (_) {}
				if (cssDrive) {
					if (squashAnim) { try { squashAnim.cancel(); } catch (_) {} squashAnim = null; }
					on = true; x = tx; y = ty; w = tw; h = th;
					vx = vy = vw = vh = 0;
					// No transition for the write: set opacity to 1 while the
					// transition is still off, flush, then restore it so the
					// next glide still animates. This appearance never fades
					// in (0.9.15: fixed — opacity used to be set after the
					// transition came back, so it still faded in ~150ms).
					try { capsule.style.transition = "none"; } catch (_) {}
					cssPlace();
					capsule.style.opacity = "1";
					try { void getComputedStyle(capsule).opacity; } catch (_) {}
					try { capsule.style.transition = reduced() ? "none" : ""; } catch (_) {}
					return;
				}
				moveTo(el);
			}
			function fade(instant) {
				if (!on) return;
				if (mark && item) { try { item.removeAttribute("data-ap-capon"); } catch (_) {} }
				on = false; item = null;
				stop();
				if (squashAnim) { try { squashAnim.cancel(); } catch (_) {} squashAnim = null; }
				if (instant) {
					// 0.9.3: a handoff hides the old capsule at once (the glider
					// copies its pixels for the way across), so the two never
					// glow together.
					try { capsule.style.transition = "none"; } catch (_) {}
					capsule.style.opacity = "0";
					try { void getComputedStyle(capsule).opacity; } catch (_) {}
					try { capsule.style.transition = ""; } catch (_) {}
				} else {
					capsule.style.opacity = "0";
				}
			}
			function refresh() {
				if (!on || !item) return;
				if (!item.isConnected) { fade(); return; }
				// Invalidate shape cache so targetOf re-reads getComputedStyle:
				// the element may have changed its border-radius / corner-shape
				// without changing identity (e.g. a class toggle on hover).
				_shapeEl = null;
				const t = targetOf(item);
				if (Math.abs(t.x - tx) < 0.5 && Math.abs(t.y - ty) < 0.5 && Math.abs(t.w - tw) < 0.5 && Math.abs(t.h - th) < 0.5 && t.round === round
					&& (t.br || "") === shapeBr && (t.cs || "") === shapeCs) return;
				tx = t.x; ty = t.y; tw = t.w; th = t.h;
				round = t.round;
				shapeBr = t.br || ""; shapeCs = t.cs || "";
				try { if (t.br) capsule.style.borderRadius = t.br; } catch (_) {}
				try { if (t.cs) capsule.style.setProperty("corner-shape", t.cs); } catch (_) {}
				if (cssDrive) { cssPlace(); return; }
				if (reduced()) { stop(); x = tx; y = ty; w = tw; h = th; rest(); return; }
				last = performance.now();
				if (raf === 0) raf = requestAnimationFrame(frame);
			}
			const pressFx = makeCapsulePress(capsule);
			const onZoneDown = (e) => {
				if (!on) return;
				pressFx.press(e.clientX, e.clientY);
			};
			container.addEventListener("pointerdown", onZoneDown, true);
			return { moveTo, fade, appearAt, refresh, current() { return item; }, shown() { return on; },
				dispose() {
					container.removeEventListener("pointerdown", onZoneDown, true);
					stop();
					if (squashAnim) { try { squashAnim.cancel(); } catch (_) {} squashAnim = null; }
					try { pressFx.dispose(); } catch (_) {}
					if (mark && item) { try { item.removeAttribute("data-ap-capon"); } catch (_) {} }
					on = false; item = null;
				} };
		}


		// ── roving capsule for popup menus only ──────────────────────────────
		// The only other place a capsule remains is a popup menu: every
		// [role="menu"] / [role="listbox"] gets one spring box behind its
		// item list. It follows the hovered item and fades out on leave.
		function createMenuCapsules() {
			const MENUS = '[role="menu"],[role="listbox"]';
			// 0.8.70: also match plain buttons and links inside menus so items
			// without an explicit menuitem role (e.g. DSH's "more" menu footer
			// entries) still get the roving capsule.
			const ITEM = '[role="menuitem"],[role="menuitemradio"],[role="menuitemcheckbox"],[role="option"],button,a[href]';
			let zones = new Map();
			let byItem = new WeakMap();
			let active = null;
			let enabled = true, disposed = false;
			let observer = null, timer = 0, queued = false;
			let px = -1, py = -1;
			// 0.9.3: the capsule crossing between menus (a fixed copy), and the
			// short dwell on a separator/padding before the highlight fades.
			let glider = null, gapTimer = 0;
			// 0.9.11: one attribute observer per menu zone so keyboard selection
			// (arrow keys / type-ahead) moves the capsule too.
			let zoneObservers = [];

			function itemsOf(menu) {
				return Array.from(menu.querySelectorAll(ITEM)).filter((el) => {
					if (el.closest(MENUS) !== menu) return false;
					if (el.disabled || el.getAttribute("aria-disabled") === "true") return false;
					// 0.8.102: don't force a synchronous style/layout read for
					// every item here. The menu scan runs from a body-wide
					// MutationObserver; after React changes a menu, measuring
					// all items there forced a full-document style recalc in a
					// timer and dropped the frame entering the submenu trigger.
					// Hidden items can stay in the list: pointerItem bounds-checks
					// them when the pointer is already resting on the menu.
					return true;
				});
			}

		function makeZone(menu) {
				const items = itemsOf(menu);
				if (!items.length) return null;
				const capsule = document.createElement("div");
				capsule.className = "ap-outlineCapsule ap-menuCapsule";
				capsule.setAttribute("aria-hidden", "true");
				menu.setAttribute("data-ap-menuhost", "1");
				// The capsule is position:absolute and must be contained by the
				// menu. Portals/submenus are usually fixed or absolute already;
				// only a static host (e.g. an inline listbox) needs help.
				const rel = getComputedStyle(menu).position === "static";
				if (rel) menu.style.position = "relative";
				menu.appendChild(capsule);
				const z = { menu, capsule, items, marked: null, reshow: false, cap: makeZoneCapsule(menu, capsule, false, { cssDrive: true }), rel };
				for (const it of items) { it.setAttribute("data-ap-menuitem", "1"); byItem.set(it, z); }
				// 0.9.11: keyboard navigation (ArrowUp / ArrowDown / Home / End,
				// type-ahead) moves DSH's own selection attributes on the items
				// (aria-selected="true", aria-current, optionActive / _active class)
				// and/or aria-activedescendant on the listbox, with no pointer move.
				// Watch this menu's own subtree (small, so cheap) and let the glass
				// capsule follow that selection, just as stock DSH's highlight does.
				try {
					z.mo = new MutationObserver(() => schedule());
					z.mo.observe(menu, { attributes: true, subtree: true, attributeFilter: ["aria-selected", "aria-current", "data-active", "aria-activedescendant", "class"] });
					zoneObservers.push(z.mo);
				} catch (_) { z.mo = null; }
				return z;
			}

			/** The item stock DSH currently marks as active/selected (keyboard or hover). */
			function markedItem(z) {
				const ad = z.menu.getAttribute("aria-activedescendant");
				if (ad) {
					for (const it of z.items) if (it.id === ad) return it;
				}
				for (const it of z.items) {
					if (!it.isConnected) continue;
					if (it.getAttribute("aria-selected") === "true" || it.getAttribute("aria-current") === "true") return it;
					const cls = typeof it.className === "string" ? it.className : "";
					if (cls.indexOf("optionActive") !== -1 || cls.indexOf("_active") !== -1) return it;
				}
				return null;
			}

			function drop(z) {
				if (active === z) active = null;
				if (glider && glider.to === z) cancelGlide();
				if (z.mo) { try { z.mo.disconnect(); } catch (_) {} z.mo = null; }
				for (const it of z.items) {
					if (it.hasAttribute("data-ap-menuitem")) it.removeAttribute("data-ap-menuitem");
				}
				try { z.cap.dispose(); } catch (_) {}
				if (z.capsule.parentNode) z.capsule.parentNode.removeChild(z.capsule);
				if (z.menu.getAttribute("data-ap-menuhost") === "1") z.menu.removeAttribute("data-ap-menuhost");
				if (z.rel) z.menu.style.position = "";
			}

			function scan() {
				if (disposed || !enabled) return;
				for (const [menu, z] of Array.from(zones)) {
					if (!menu.isConnected || !z.capsule.isConnected) { drop(z); zones.delete(menu); continue; }
					const now = itemsOf(menu);
					if (now.length !== z.items.length || now.some((e, i) => e !== z.items[i])) { drop(z); zones.delete(menu); }
				}
			for (const menu of document.querySelectorAll(MENUS)) {
				if (zones.has(menu)) continue;
				// 0.8.50: composer popups keep the roving glass capsule again (only
				// the popup BACKGROUND goes back to stock DSH — see the
				// .JZLxKW_card[data-ap-listbox="true"] rule (0.8.102; was :has()) that
				// lifts the card's backdrop-filter while an in-card listbox is open, so the listbox's
				// own blur(40px) samples the page again like stock DSH).
				const z = makeZone(menu);
				if (z) zones.set(menu, z);
			}
			// 0.9.15: like stock DSH, the capsule sits on the host-selected
			// item (the first item) the moment a menu opens. 0.9.14's CSS hides
			// the stock highlight from the first frame, so the brief gap before
			// the zone is tagged does not flash. A capsule the pointer faded
			// out only returns on a navigation key, not on an unrelated DOM
			// mutation (z.reshow is set by onKeyDown, cleared here).
			for (const [menu, z] of Array.from(zones)) {
				if (zones.get(menu) !== z) continue;
				const marked = markedItem(z);
				if (marked === null) continue;
				if (marked === z.marked) {
					if (z.cap.shown()) continue;
					if (!z.reshow) continue;
				}
				z.reshow = false;
					if (glider && glider.to === z && glider.hit === marked) continue;
					if (glider) cancelGlide();
					const firstShow = z.marked === null;
					z.marked = marked;
					if (active !== z) {
						const prev = active;
						active = z;
						if (prev && prev !== z && prev.cap.shown()) prev.cap.fade(true);
					}
					clearGapTimer();
					// 0.9.15: the very first placement at popup open is instant (no
					// fade-in), just like DSH's own active-item highlight. Later
					// moves (hover, arrow keys) keep the glass glide.
					if (firstShow) z.cap.appearAt(marked); else z.cap.moveTo(marked);
				}
			}

			function schedule(ms) {
				if (disposed || !enabled || queued) return;
				queued = true;
				timer = setTimeout(() => { queued = false; timer = 0; try { scan(); } catch (_) {} }, ms == null ? 16 : ms);
			}

			function clearGapTimer() {
				if (gapTimer) { clearTimeout(gapTimer); gapTimer = 0; }
			}

			function cancelGlide() {
				if (!glider) return;
				if (glider.timer) clearTimeout(glider.timer);
				if (glider.el.parentNode) glider.el.parentNode.removeChild(glider.el);
				glider = null;
			}

			// 0.9.3: within one menu the capsule glides (220ms, composited). On
			// entering another menu it used to fade out over 140ms while the
			// new one faded in — two lit items at once (a ghost), and the new
			// one appeared rather than slid. Now the old capsule is hidden at
			// once and a fixed copy of it glides across to the new item's rect
			// (same 220ms curve); the receiving zone then takes over there.
			function finishGlide() {
				if (!glider) return;
				const g = glider;
				glider = null;
				if (g.el.parentNode) g.el.parentNode.removeChild(g.el);
				if (g.to && g.to.menu.isConnected && g.hit && g.hit.isConnected && active === g.to) g.to.cap.appearAt(g.hit);
			}

			function handoff(prev, z, hit) {
				const src = glider ? glider.el : (prev && prev.cap.shown() ? prev.capsule : null);
				if (!src) return false;
				const o = src.getBoundingClientRect();
				if (!(o.width > 1 && o.height > 1)) { cancelGlide(); return false; }
				const nr = hit.getBoundingClientRect();
				if (!(nr.width > 1 && nr.height > 1)) { cancelGlide(); return false; }
				if (glider && glider.timer) { clearTimeout(glider.timer); glider.timer = 0; }
				if (!glider) {
					const el = document.createElement("div");
					el.className = "ap-outlineCapsule ap-menuCapsule ap-menuGlider";
					el.setAttribute("aria-hidden", "true");
					document.body.appendChild(el);
					glider = { el, timer: 0, to: null, hit: null };
				}
				const el = glider.el;
				let cs = null;
				try { cs = getComputedStyle(src); } catch (_) {}
				// Park the glider on the old rect with no transition, commit that
				// position (a reflow), then switch the transition back on and
				// write the target rect — the glide across is one compositor
				// translate/size transition, like a glide within a menu.
				try { el.style.transition = "none"; } catch (_) {}
				el.style.opacity = "1";
				el.style.width = o.width.toFixed(2) + "px";
				el.style.height = o.height.toFixed(2) + "px";
				el.style.translate = o.left.toFixed(2) + "px " + o.top.toFixed(2) + "px";
				try { el.style.borderRadius = cs ? cs.borderTopLeftRadius : "9px"; } catch (_) {}
				try { if (cs && cs.cornerShape) el.style.setProperty("corner-shape", cs.cornerShape); } catch (_) {}
				try { void getComputedStyle(el).opacity; } catch (_) {}
				try { el.style.transition = prefersReducedMotion() ? "none" : ""; } catch (_) {}
				el.style.width = nr.width.toFixed(2) + "px";
				el.style.height = nr.height.toFixed(2) + "px";
				el.style.translate = nr.left.toFixed(2) + "px " + nr.top.toFixed(2) + "px";
				const ncs = getComputedStyle(hit);
				try { el.style.borderRadius = ncs.borderTopLeftRadius; } catch (_) {}
				try { if (ncs.cornerShape) el.style.setProperty("corner-shape", ncs.cornerShape); } catch (_) {}
				glider.to = z;
				glider.hit = hit;
				glider.timer = setTimeout(finishGlide, 250);
				if (prev && prev !== z && prev.cap.shown()) prev.cap.fade(true);
				return true;
			}

			function point(e) {
				if (!enabled || disposed) return;
				px = e.clientX; py = e.clientY;
				const t = e.target;
				if (!t || !t.closest) return;
				const hit = t.closest(ITEM);
				const z = hit ? byItem.get(hit) : null;
				if (z && z.menu.isConnected) {
					z.reshow = false;
					clearGapTimer();
					z.marked = hit;
					if (active !== z) {
						const prev = active;
						active = z;
						if (handoff(prev, z, hit)) return;
					}
					if (glider) {
						// The pointerover and pointermove of one move both land
						// on the same item: a glide that was just started for
						// this very item must be left to land, not cancelled.
						if (glider.to === z && glider.hit === hit) return;
						cancelGlide();
					}
					z.cap.moveTo(hit);
					return;
				}
				// 0.8.72: When the pointer is inside the active menu but not on
				// an item (e.g. on a separator or padding), keep the capsule
				// visible at its last position instead of fading it. This lets
				// the capsule glide smoothly across separators between items.
				// 0.9.3: it used to stay there for as long as the pointer
				// rested on the separator — a stale highlight. A crossing (or
				// a short dwell) is far shorter than 220ms; after that the
				// highlight fades if the pointer is still not on an item.
				// Only fade immediately when the pointer has truly left the
				// menu container.
				if (active && active.menu.isConnected) {
					const mr = active.menu.getBoundingClientRect();
					if (px >= mr.left && px < mr.right && py >= mr.top && py < mr.bottom) {
						if (!gapTimer) {
							const zgap = active;
							gapTimer = setTimeout(() => {
								gapTimer = 0;
								if (active !== zgap) return;
								if (glider) cancelGlide();
								if (zgap.cap.shown()) zgap.cap.fade();
							}, 220);
						}
						return;
					}
				}
				clearGapTimer();
				if (glider) cancelGlide();
				if (active) { const z0 = active; active = null; z0.cap.fade(); }
			}

			// 0.9.16: with no menu on screen, only a batch that actually adds a
			// menu/listbox subtree can need a scan. Without this check every
			// streaming / session-switch childList batch on body scheduled a scan
			// that walked the whole document for [role=menu]/[role=listbox] at
			// 16ms cadence. A menu revealed from an existing (hidden) node is
			// still picked up by point() on pointerover/move and by a later scan.
			function hasMenuAdditions(records) {
				if (zones.size > 0) return true;
				for (const rec of records) {
					const list = rec.addedNodes;
					if (!list) continue;
					for (let i = 0; i < list.length; i++) {
						const n = list[i];
						if (n.nodeType !== 1) continue;
						try { if (n.matches(MENUS) || n.querySelector(MENUS) !== null) return true; } catch (_) {}
					}
				}
				return false;
			}
			try {
				observer = new MutationObserver((records) => {
					if (hasMenuAdditions(records)) schedule();
				});
				observer.observe(document.body, { childList: true, subtree: true });
			} catch (_) { observer = null; }
			try { document.addEventListener("pointerover", point, true); } catch (_) {}
			try { document.addEventListener("pointermove", point, true); } catch (_) {}
			// 0.9.13/0.9.15: only keys that navigate a list may bring the capsule
			// back after the pointer faded it out (z.reshow). Text keys while
			// filtering ("@a", "/cmd") never pop it; Enter, Escape, Tab are left
			// alone. Pointer hover still shows/moves it through point().
			const NAV_KEYS = { ArrowDown: 1, ArrowUp: 1, Home: 1, End: 1, PageUp: 1, PageDown: 1 };
			const onKeyDown = (e) => {
				if (!enabled || disposed || !zones.size) return;
				if (!e || !NAV_KEYS[e.key]) return;
				for (const z of zones.values()) { if (z.menu.isConnected) z.reshow = true; }
				schedule(0);
			};
			try { document.addEventListener("keydown", onKeyDown, true); } catch (_) {}
			const onScroll = () => { if (active) active.cap.refresh(); };
			try { document.addEventListener("scroll", onScroll, true); } catch (_) {}
			schedule(0);

			return {
				setEnabled(v) {
					v = !!v;
					if (v === enabled) return;
					enabled = v;
					if (!enabled) {
						clearGapTimer();
						cancelGlide();
						for (const z of zones.values()) drop(z);
						zones = new Map(); active = null;
					} else schedule(0);
				},
				dispose() {
					disposed = true;
					clearGapTimer();
					cancelGlide();
					if (observer) observer.disconnect();
					for (const mo of zoneObservers) { try { mo.disconnect(); } catch (_) {} }
					zoneObservers = [];
					if (timer) { clearTimeout(timer); timer = 0; }
					try { document.removeEventListener("pointerover", point, true); } catch (_) {}
					try { document.removeEventListener("pointermove", point, true); } catch (_) {}
					try { document.removeEventListener("keydown", onKeyDown, true); } catch (_) {}
					try { document.removeEventListener("scroll", onScroll, true); } catch (_) {}
					for (const z of zones.values()) drop(z);
					zones = new Map(); active = null;
				},
				info() { return Array.from(zones.values()).map((z) => ({ items: z.items.length, shown: z.cap.shown() })); }
			};
		}

		// ── right-sidebar guide ("开始" tab) capsule ─────────────────────────
		// Each .FlLRca_grid of the guide page gets its own roving capsule (one
		// per pane, so split panes never share state). It springs from card to
		// card, fades when the pointer leaves the grid, and pointerdown runs
		// the same makeCapsulePress feedback as every other capsule.
		function createGuideCapsules() {
			const GRID = ".FlLRca_grid";
			const CARD = ".FlLRca_card";
			let zones = new Map();
			let active = null;
			let enabled = true, disposed = false;
			let observer = null, timer = 0, queued = false;
			let px = -1, py = -1;

			function cardsOf(grid) {
				return Array.from(grid.querySelectorAll(CARD)).filter((el) => {
					if (el.closest(GRID) !== grid) return false;
					const r = el.getBoundingClientRect();
					return r.width >= 2 && r.height >= 2;
				});
			}

			function makeZone(grid) {
				const cards = cardsOf(grid);
				if (!cards.length) return null;
				const capsule = document.createElement("div");
				capsule.className = "ap-outlineCapsule ap-guideCapsule";
				capsule.setAttribute("aria-hidden", "true");
				grid.setAttribute("data-ap-guidehost", "1");
				// overflow-x:hidden used to be selected by .FlLRca_root:has([data-ap-guidehost]).
				// Keep the exact same clip with an attribute written here instead: the
				// :has() rule made Chromium check this ancestor subtree on every mutation.
				const root = grid.closest(".FlLRca_root");
				if (root !== null) root.setAttribute("data-ap-guideclip", "1");
				grid.appendChild(capsule);
				return { grid, capsule, cards, cap: makeZoneCapsule(grid, capsule, false) };
			}

			function drop(z) {
				if (active === z) active = null;
				try { z.cap.fade(); } catch (_) {}
				if (z.capsule.parentNode) z.capsule.parentNode.removeChild(z.capsule);
				try { z.cap.dispose(); } catch (_) {}
				if (z.grid.getAttribute("data-ap-guidehost") === "1") z.grid.removeAttribute("data-ap-guidehost");
				const root = z.grid.closest ? z.grid.closest(".FlLRca_root") : null;
				if (root !== null && root.querySelector(GRID + '[data-ap-guidehost="1"]') === null) root.removeAttribute("data-ap-guideclip");
			}

			function scan() {
				if (disposed || !enabled) return;
				for (const [grid, z] of Array.from(zones)) {
					if (!grid.isConnected || !z.capsule.isConnected) { drop(z); zones.delete(grid); continue; }
					const now = cardsOf(grid);
					if (now.length !== z.cards.length || now.some((e, i) => e !== z.cards[i])) { drop(z); zones.delete(grid); }
				}
				for (const grid of document.querySelectorAll(GRID)) {
					if (zones.has(grid)) continue;
					const z = makeZone(grid);
					if (z) zones.set(grid, z);
				}
			}

			function schedule(ms) {
				if (disposed || !enabled || queued) return;
				queued = true;
				timer = setTimeout(() => { queued = false; timer = 0; try { scan(); } catch (_) {} }, ms == null ? 120 : ms);
			}

			function point(e) {
				if (!enabled || disposed) return;
				px = e.clientX; py = e.clientY;
				const t = e.target;
				if (!t || !t.closest) return;
				const grid = t.closest(GRID);
				if (!grid) {
					if (active) { const z0 = active; active = null; z0.cap.fade(); }
					return;
				}
				let z = zones.get(grid);
				if (!z) { z = makeZone(grid); if (z) zones.set(grid, z); }
				if (!z) return;
				if (active !== z) { if (active) active.cap.fade(); active = z; }
				const card = t.closest(CARD);
				if (card && card.closest(GRID) === grid) z.cap.moveTo(card);
			}

			try {
				observer = new MutationObserver(() => schedule());
				observer.observe(document.body, { childList: true, subtree: true });
			} catch (_) { observer = null; }
			function focused(e) {
				if (!enabled || disposed) return;
				const t = e.target;
				if (!t || !t.closest) return;
				const grid = t.closest(GRID);
				if (!grid) return;
				const card = t.closest(CARD);
				if (!card || card.closest(GRID) !== grid) return;
				let z = zones.get(grid);
				if (!z) { z = makeZone(grid); if (z) zones.set(grid, z); }
				if (!z) return;
				if (active !== z) { if (active) active.cap.fade(); active = z; }
				z.cap.moveTo(card);
			}
			try { document.addEventListener("pointerover", point, true); } catch (_) {}
			try { document.addEventListener("focusin", focused, true); } catch (_) {}
			const onFocusOut = () => { if (active) { const z0 = active; active = null; z0.cap.fade(); } };
			try { document.addEventListener("focusout", onFocusOut, true); } catch (_) {}
			try { document.addEventListener("pointermove", point, true); } catch (_) {}
			const onScroll = () => {
					if (!active) return;
					const el = px >= 0 ? document.elementFromPoint(px, py) : null;
					if (el && el.closest) {
						const grid = el.closest(GRID);
						if (grid !== active.grid) { const z0 = active; active = null; z0.cap.fade(); return; }
						const card = el.closest(CARD);
						if (card && card.closest(GRID) === grid) active.cap.moveTo(card);
					}
					active.cap.refresh();
			};
			try { document.addEventListener("scroll", onScroll, true); } catch (_) {}
			schedule(0);

			return {
				setEnabled(v) {
					v = !!v;
					if (v === enabled) return;
					enabled = v;
					if (!enabled) {
						for (const z of zones.values()) drop(z);
						zones = new Map(); active = null;
					} else schedule(0);
				},
				dispose() {
					disposed = true;
					if (observer) observer.disconnect();
					if (timer) { clearTimeout(timer); timer = 0; }
					try { document.removeEventListener("pointerover", point, true); } catch (_) {}
					try { document.removeEventListener("focusin", focused, true); } catch (_) {}
					try { document.removeEventListener("focusout", onFocusOut, true); } catch (_) {}
					try { document.removeEventListener("pointermove", point, true); } catch (_) {}
					try { document.removeEventListener("scroll", onScroll, true); } catch (_) {}
					for (const z of zones.values()) drop(z);
					zones = new Map(); active = null;
				},
				info() { return Array.from(zones.values()).map((z) => ({ cards: z.cards.length, shown: z.cap.shown() })); }
			};
		}

		// ── message action-bar capsules (0.8.24) ─────────────────────────────
		// The buttons under every question and answer (复制 / 评价 / 回退 / 在新对话中
		// 分支 / 用量 …) get one roving glass capsule per bar (.ZITbJG_actions).
		// The popups opened from those buttons — the 回退 popover's options and
		// the feedback dialog's category chips — get the same capsule, so a
		// popup behaves like the existing menus. One zone per container: split
		// panes and different messages never share a capsule. The capsule sits
		// below the buttons (z-index; see CSS); press feedback reuses
		// makeCapsulePress through makeZoneCapsule.
		function createActionCapsules() {
			const HOST = ".ZITbJG_actions, .dsh-rewind-popover, .GSsNcq_categories, .JZLxKW_row, .kiGsTW_titleRow";
			const SPECS = [
				{ host: ".ZITbJG_actions", item: "button", attr: "data-ap-replyhost" },
				{ host: ".dsh-rewind-popover", item: ".dsh-rewind-popover-option", attr: "data-ap-rewindhost" },
				{ host: ".GSsNcq_categories", item: ".GSsNcq_chip", attr: "data-ap-chiphost" },
				// 0.8.50: the composer row is back in the roving row capsule (the
				// elastic glide between the "+" and the other keys is wanted). The
				// capsule's shape follows the key it is on: see setShape() in
				// makeZoneCapsule — a round target (radius >= half the box) is drawn
				// as a TRUE circle of min(w,h) centred in the slot, so the round "+"
				// never reads as a rounded rect or a stretched pill.
				// 0.8.53: `far` — across a WIDE gap the row does not glide; the
				// capsule fades out once the pointer is FAR_GAP px away from the
				// button it rests on and fades in on the next button (the same
				// .14s opacity transition every capsule already has). Neighbouring
				// keys (12px gap) never get that far and keep the elastic glide.
				// 0.8.66: include the send button (.JZLxKW_primary) so the capsule
				// glides elastically from neighbouring keys onto it and back.
				{ host: ".JZLxKW_row", item: "button", attr: "data-ap-rowhost", far: true },
				{ host: ".kiGsTW_titleRow", item: "button", attr: "data-ap-rowhost" }
			];
			let zones = new Map();
			let active = null;
			let enabled = true, disposed = false;
			let observer = null, timer = 0, queued = false;
			// 0.8.53: how far the pointer may stray from the capsule's button
			// before the row capsule treats it as a wide gap and fades out.
			// The row's own gap between neighbours is 12px, so a normal glide
			// (≤ 12px) is always below this.
			const FAR_GAP = 24;

			function specOf(host) {
				for (const s of SPECS) if (host.matches(s.host)) return s;
				return null;
			}
			function itemsOf(spec, host) {
				return Array.from(host.querySelectorAll(spec.item)).filter((el) => {
					if (el.disabled || el.getAttribute("aria-disabled") === "true") return false;
					const r = el.getBoundingClientRect();
					return r.width >= 2 && r.height >= 2;
				});
			}
			function makeZone(host) {
				const spec = specOf(host);
				if (!spec) return null;
				const items = itemsOf(spec, host);
				if (!items.length) return null;
				const capsule = document.createElement("div");
				capsule.className = "ap-outlineCapsule ap-actionCapsule";
				capsule.setAttribute("aria-hidden", "true");
				host.setAttribute(spec.attr, "1");
				host.appendChild(capsule);
				const mark = spec.attr === "data-ap-rowhost" || spec.attr === "data-ap-replyhost";
				return { host, spec, capsule, items, cap: makeZoneCapsule(host, capsule, mark) };
			}
			function drop(z) {
				if (active === z) active = null;
				try { z.cap.fade(); } catch (_) {}
				if (z.capsule.parentNode) z.capsule.parentNode.removeChild(z.capsule);
				try { z.cap.dispose(); } catch (_) {}
				if (z.host.getAttribute(z.spec.attr) === "1") z.host.removeAttribute(z.spec.attr);
			}
			function scan() {
				if (disposed || !enabled) return;
				for (const [host, z] of Array.from(zones)) {
					if (!host.isConnected || !z.capsule.isConnected) { drop(z); zones.delete(host); continue; }
					// Cheap identity check first: re-running itemsOf() for every zone
					// forces a getBoundingClientRect per button on every mutation. If
					// the element list is unchanged, keep the zone as-is.
					const els = host.querySelectorAll(z.spec.item);
					if (els.length === z.items.length) {
						let same = true;
						for (let i = 0; i < els.length; i += 1) if (els[i] !== z.items[i]) { same = false; break; }
						if (same) continue;
					}
					const now = itemsOf(z.spec, host);
					if (now.length !== z.items.length || now.some((e, i) => e !== z.items[i])) { drop(z); zones.delete(host); }
				}
				for (const host of document.querySelectorAll(HOST)) {
					if (zones.has(host)) continue;
					// Measuring a host costs a getBoundingClientRect per action button.
					// Doing that for every freshly paged-in message after a history load
					// was the biggest long task of an outline glide (~125ms in one sweep).
					// The pointerover/move path (`point`) already creates the zone on
					// demand, so only build one here when the pointer is actually over
					// it (e.g. a re-render replaced the host under a resting cursor).
					let under = false;
					try { under = host.matches(":hover"); } catch (_) {}
					if (!under) continue;
					const z = makeZone(host);
					if (z) zones.set(host, z);
				}
			}
			function schedule(ms) {
				if (disposed || !enabled || queued) return;
				queued = true;
				timer = setTimeout(() => { queued = false; timer = 0; try { scan(); } catch (_) {} }, ms == null ? 120 : ms);
			}
			function point(e) {
				if (!enabled || disposed) return;
				const t = e.target;
				if (!t || !t.closest) return;
				const host = t.closest(HOST);
				if (!host) {
					if (active) { const z0 = active; active = null; z0.cap.fade(); }
					return;
				}
				let z = zones.get(host);
				if (!z) { z = makeZone(host); if (z) zones.set(host, z); }
				if (!z) return;
				const hit = t.closest(z.spec.item);
				if (!hit || hit.closest(z.spec.host) !== host) {
					// 0.8.48: a real mouse crosses the bare gaps between row buttons.
					// Fading the capsule in every gap made it re-appear snapped (no
					// spring) on the next button, so the row lost its elastic glide and
					// the round "+" key read as a square plate. Keep the capsule resting
					// on its last button while the pointer is in a gap; only fade when it
					// lands on a non-target BUTTON (the send key keeps its own glass disc).
					const onButton = t.closest ? t.closest("button") : null;
					if (z.spec.attr === "data-ap-rowhost" && active === z && onButton) { active = null; z.cap.fade(); }
					// 0.8.53: wide gap → no glide. Once the pointer is FAR_GAP px
					// away from the button the capsule rests on, fade it out (the
					// capsule's own .14s opacity transition). The next button then
					// fades it in at its own box (moveTo's !on branch). Narrow gaps
					// (12px between neighbouring keys) never get that far, so they
					// still glide.
					if (z.spec.far && active === z && z.cap.shown()) {
						const cur = z.cap.current();
						if (cur) {
							const r = cur.getBoundingClientRect();
							const dx = Math.max(r.left - e.clientX, e.clientX - r.right, 0);
							const dy = Math.max(r.top - e.clientY, e.clientY - r.bottom, 0);
							if (Math.sqrt(dx * dx + dy * dy) > FAR_GAP) z.cap.fade();
						}
					}
					return;
				}
				if (active !== z) { if (active) active.cap.fade(); active = z; }
				z.cap.moveTo(hit);
			}
			try {
				observer = new MutationObserver(() => schedule());
				observer.observe(document.body, { childList: true, subtree: true });
			} catch (_) { observer = null; }
			try { document.addEventListener("pointerover", point, true); } catch (_) {}
			try { document.addEventListener("pointermove", point, true); } catch (_) {}
			const onScroll = () => { if (active) active.cap.refresh(); };
			try { document.addEventListener("scroll", onScroll, true); } catch (_) {}
			schedule(0);

			return {
				setEnabled(v) {
					v = !!v;
					if (v === enabled) return;
					enabled = v;
					if (!enabled) {
						for (const z of zones.values()) drop(z);
						zones = new Map(); active = null;
					} else schedule(0);
				},
				dispose() {
					disposed = true;
					if (observer) observer.disconnect();
					if (timer) { clearTimeout(timer); timer = 0; }
					try { document.removeEventListener("pointerover", point, true); } catch (_) {}
					try { document.removeEventListener("pointermove", point, true); } catch (_) {}
					try { document.removeEventListener("scroll", onScroll, true); } catch (_) {}
					for (const z of zones.values()) drop(z);
					zones = new Map(); active = null;
				},
				info() { return Array.from(zones.values()).map((z) => ({ items: z.items.length, shown: z.cap.shown() })); }
			};
		}

		// ── bottom-left user-area (account) capsule ──────────────────────────
			// The 账号菜单 and 新会话 buttons get the same glass plate while the pointer
		// is on them and the same press feedback (makeCapsulePress) on pointerdown.
		// The plate is a child of the button and only exists in the
		// [data-ap-acglass] state: when the account menu opens and the pointer
		// travels into it, pointerleave drops the state → the plate fades and
		// the button falls back to the stock DSH look; the menu's own roving
		// capsule (createMenuCapsules) takes the glass from there.
		function createAccountCapsule() {
			const BTN = 'button[aria-label="账号菜单"], button.kB3qhq_newSession, button[data-sidebar-toggle="true"], button[data-sidebar-opener], button.xoYuoq_iconButton, button[data-dockkit-add-tab], button[data-dockkit-split-button], button[data-sidebar-right-mode="fullscreen"], button[data-sidebar-right-toggle="true"], button.JZLxKW_add, button.SJRB_q_trigger, button.htuFrW_trigger, button.pn0E2q_trigger, button.JZLxKW_primary, button.kiGsTW_viewsMore, button[data-session-panel-toggle], button[data-dsh-bottom-toggle], button[data-context-menu-trigger][aria-label="更多操作"], button.pn0E2q_roundButton, button[aria-label="视图选项"], button[aria-label="添加工作区"], button[data-sidebar-right-expand], button.Kjh-qa_searchButton, button.Kjh-qa_clearButton';
			const ATTR = "data-ap-acglass";
			let enabled = true;
			let btn = null;
			let capsule = null;
			let pressFx = null;

			function detach() {
				if (pressFx) { try { pressFx.dispose(); } catch (_) {} }
				if (btn) { try { btn.removeAttribute(ATTR); } catch (_) {} }
				if (capsule) { try { capsule.remove(); } catch (_) {} }
				btn = null; capsule = null; pressFx = null;
			}
			function attach(b) {
				detach();
				const el = document.createElement("div");
				el.className = "ap-outlineCapsule ap-accountCapsule";
				el.setAttribute("aria-hidden", "true");
			b.insertBefore(el, b.firstChild);
			btn = b; capsule = el;
			// The send button already wears its own glass disc + :active scale;
			// a full-strength press core flashes white over it, so damp the
			// white layers there only. Every other button keeps gain 1.
			const isSend = !!(b.classList && b.classList.contains("JZLxKW_primary"));
			pressFx = makeCapsulePress(el, isSend ? 0.3 : 1);
		}
		function show(b) {
				if (!enabled || !b || !b.isConnected) return;
				if (b !== btn || !capsule || !capsule.isConnected) attach(b);
				b.setAttribute(ATTR, "1");
			}
			function hide(b) {
				if (b) { try { b.removeAttribute(ATTR); } catch (_) {} }
			}
			function closestBtn(e) {
				const t = e.target;
				const b = t && t.closest ? t.closest(BTN) : null;
				// 0.8.47: buttons in the two toolbar rows belong to the roving row
				// capsule (createActionCapsules) — no per-button plate here, or the
				// two glass layers would stack on the same hover. The send button
				// is the exception: it is excluded from the row capsule and keeps
				// its own glass disc + the account capsule press here.
				if (b && b.closest && b.closest(".JZLxKW_row, .kiGsTW_titleRow") && !b.classList.contains("JZLxKW_primary")) return null;
				return b;
			}
			function onOver(e) {
				if (!enabled) return;
				const b = closestBtn(e);
				if (b) show(b);
			}
			function onOut(e) {
				if (!enabled) return;
				const b = closestBtn(e);
				if (!b || b !== btn) return;
				const to = e.relatedTarget;
				if (to && to.closest && to.closest(BTN) === b) return;
				hide(b);
			}
			function onDown(e) {
				if (!enabled) return;
				const b = closestBtn(e);
				if (!b || b !== btn || !capsule || !pressFx) return;
				pressFx.press(e.clientX, e.clientY);
			}
			try { document.addEventListener("pointerover", onOver, true); } catch (_) {}
			try { document.addEventListener("pointerout", onOut, true); } catch (_) {}
			try { document.addEventListener("pointerdown", onDown, true); } catch (_) {}

			return {
				setEnabled(v) {
					v = !!v;
					if (v === enabled) return;
					enabled = v;
					if (!enabled) detach();
				},
				dispose() {
					enabled = false;
					try { document.removeEventListener("pointerover", onOver, true); } catch (_) {}
					try { document.removeEventListener("pointerout", onOut, true); } catch (_) {}
					try { document.removeEventListener("pointerdown", onDown, true); } catch (_) {}
					detach();
				}
			};
		}

		function createOutline(cfg) {
			let current = cfg;
			let card = null;
			let currentMark = null;
			let closeTimer = 0;
			let switchTimer = 0;
			let pendingSwitchBtn = null;
			let disposed = false;
			// First-hover gate. `railArmed` means the next mark the pointer rests on
			// must wait outlineHoverDelay ms before the card opens. open() consumes
			// the gate (so moving between marks while a card is up stays instant),
			// and a stale pointer check re-arms it once the cursor has been off the
			// rail and the card for RAIL_LEAVE_MS.
			let railArmed = true;
			let hoverTimer = 0;
			let hoverBtn = null;
			let railCheckTimer = 0;
			// A pending "load this turn then land on the row" chain. It outlives a
			// single open() because clicking a row is a navigation promise — moving
			// the mouse away must not cancel it. But a NEW click, or disposal, must.
			let seekTimer = 0;
			let seekGen = 0;
			// Hover preloading: turn number -> { seq, status, gen }. Keeps one
			// in-flight loader per turn and lets a superseded poll die quietly.
			const preloads = new Map();
			// Arrow-pill outline state. The rail-hover card and this pill card share
			// the `card` element one at a time, but only the pill card stays open
			// while the reader scrolls and follows the turn at the viewport top.
			let pillOpen = false;
			let pillTurn = null;
			let pillArrow = null;
			let pillScroller = null;
			let pillFollowFrame = 0;
			let pillObserver = null;
			let pillKeyHandler = null;
			let pillDownHandler = null;
			// Hover-mode linger: the capsule stays open for pillLeaveMs after the
			// pointer leaves the arrow (the show flag is dropped when this fires).
			let pillLingerTimer = 0;
			let pillLingerArrow = null;
			// Auto-hide timer for the pill outline card (outlineClose === "leave").
			let pillHideTimer = 0;

			function clearClose() { if (closeTimer) { clearTimeout(closeTimer); closeTimer = 0; } }
			function clearSwitchTimer() {
				if (switchTimer) { clearTimeout(switchTimer); switchTimer = 0; }
				pendingSwitchBtn = null;
			}
			function clearSeek() { seekGen++; if (seekTimer) { clearTimeout(seekTimer); seekTimer = 0; } }
			function clearHoverTimer() { if (hoverTimer) { clearTimeout(hoverTimer); hoverTimer = 0; } hoverBtn = null; }
			function clearRailCheck() { if (railCheckTimer) { clearTimeout(railCheckTimer); railCheckTimer = 0; } }
			function clearPillLinger() {
				if (pillLingerTimer) { clearTimeout(pillLingerTimer); pillLingerTimer = 0; }
				pillLingerArrow = null;
			}
			function clearPillHide() { if (pillHideTimer) { clearTimeout(pillHideTimer); pillHideTimer = 0; } }

			/** Is there an outline worth showing for the turn at the viewport top? */
			function hasOutlineNow() {
				const turn = currentOutlineTurn();
				if (turn === null) return false;
				return !!questionForTurn(turn) || answerEntries(turn).length > 0;
			}

			/**
			 * Keep the capsule's show flag in sync with the reveal mode. Auto mode
			 * expands it as soon as the outline is loaded; hover mode leaves the
			 * flag to the pointer handlers (only the linger window sets it).
			 */
			function syncAuto(arrow) {
				if (!arrow) return;
				if (!current.outline) {
					if (arrow.hasAttribute(PILL_SHOW_ATTR)) arrow.removeAttribute(PILL_SHOW_ATTR);
					return;
				}
				if (current.pillReveal === "auto") {
					const show = hasOutlineNow();
					if (show) {
						if (arrow.getAttribute(PILL_SHOW_ATTR) !== "1") arrow.setAttribute(PILL_SHOW_ATTR, "1");
					} else if (arrow.hasAttribute(PILL_SHOW_ATTR)) {
						arrow.removeAttribute(PILL_SHOW_ATTR);
					}
					return;
				}
				// Hover mode: a leftover show flag from auto mode must go, unless the
				// linger timer is the one holding it.
				if (pillLingerTimer === 0 && arrow.hasAttribute(PILL_SHOW_ATTR)) {
					arrow.removeAttribute(PILL_SHOW_ATTR);
				}
			}

			/**
			 * Pointer enter/leave of the arrow capsule (hover mode).
			 * On leave the capsule lingers for pillLeaveMs before collapsing: the
			 * show flag keeps it open (and its hamburger clickable) during the wait.
			 */
			function pillPointer(entering, arrow) {
				if (disposed || !arrow) return;
				if (entering) {
					clearPillLinger();
					if (current.pillReveal === "hover" && arrow.hasAttribute(PILL_SHOW_ATTR)) {
						arrow.removeAttribute(PILL_SHOW_ATTR);
					}
					return;
				}
				if (current.pillReveal !== "hover") return;
				clearPillLinger();
				const wait = current.pillLeaveMs;
				if (!(wait > 0)) {
					if (arrow.hasAttribute(PILL_SHOW_ATTR)) arrow.removeAttribute(PILL_SHOW_ATTR);
					return;
				}
				if (arrow.getAttribute(PILL_SHOW_ATTR) !== "1") arrow.setAttribute(PILL_SHOW_ATTR, "1");
				pillLingerArrow = arrow;
				pillLingerTimer = setTimeout(() => {
					pillLingerTimer = 0;
					const a = pillLingerArrow;
					pillLingerArrow = null;
					if (a && a.hasAttribute(PILL_SHOW_ATTR)) a.removeAttribute(PILL_SHOW_ATTR);
				}, wait);
			}

			/** Arm the auto-hide timer once the pointer is off the outline card. */
			function schedulePillHide() {
				if (!pillOpen || current.outlineClose !== "leave") return;
				clearPillHide();
				pillHideTimer = setTimeout(() => {
					pillHideTimer = 0;
					if (!pillOpen) return;
					let overCard = false;
					try { overCard = !!card && card.matches(":hover"); } catch (_) {}
					if (overCard) { schedulePillHide(); return; }
					closePill(false);
				}, current.outlineLeaveMs);
			}

			/**
			 * Re-arm the first-hover gate once the pointer has left BOTH every rail
			 * mark and the card. Called on pointer-out and on scroll; the delayed
			 * check means a quick hop between two marks never resets the gate.
			 */
			function scheduleRailCheck() {
				clearRailCheck();
				railCheckTimer = setTimeout(() => {
					railCheckTimer = 0;
					if (disposed) return;
					let overMark = false, overCard = false;
					try { overMark = !!document.querySelector("button[data-index]:hover"); } catch (_) {}
					try { overCard = !!card && card.matches(":hover"); } catch (_) {}
					if (!overMark && !overCard) { railArmed = true; clearHoverTimer(); }
				}, RAIL_LEAVE_MS);
			}

			/**
			 * Silently page an unloaded turn's full body in on hover. The rail item's
			 * anchor is `{kind:'unloaded', seq}`; `loadThrough(seq)` loads the body
			 * with NO viewport movement. Once the body rows appear, rebuild the card
			 * so its outline shows the complete headings instead of the blurb.
			 */
			const PRELOAD_MAX = 20; // 0.8.87: LRU-style cap to prevent unbounded growth
			function preloadTurn(btn) {
				if (disposed || !current.outline) return;
				const item = railItemFromMark(btn);
				if (!item || !item.anchor || item.anchor.kind !== "unloaded") return;
				const turn = item.turn;
				const seq = item.anchor.seq;
				if (!Number.isSafeInteger(turn) || !Number.isSafeInteger(seq)) return;
				if (preloads.has(turn)) return; // already loading / loaded
				// Evict oldest entries when over cap
				if (preloads.size >= PRELOAD_MAX) {
					const firstKey = preloads.keys().next().value;
					preloads.delete(firstKey);
				}
				const loader = loadThroughOf(btn);
				if (!loader) return;
				const st = { seq, status: "loading", gen: seekGen };
				preloads.set(turn, st);
				// Fire the loader; the poll below watches the DOM it produces rather
				// than the promise, because React paints the rows asynchronously.
				try { Promise.resolve(loader(seq)).catch(() => {}); } catch (_) {}
				const deadline = Date.now() + 4000;
				const poll = () => {
					if (disposed || preloads.get(turn) !== st) return;
					if (turnBodyRevealed(turn)) {
						preloads.set(turn, { seq, status: "loaded", gen: seekGen });
						// Card still open on this mark? Rebuild it with the full outline.
						if (currentMark === btn && card) {
							currentMark = null; // force open() past its identity guard
							open(btn);
						}
					return;
					}
					if (Date.now() > deadline) { preloads.delete(turn); return; }
					setTimeout(poll, 120);
				};
				setTimeout(poll, 120);
			}

			/**
			 * Dismiss a card by playing its entrance backwards. State lets go of
			 * the card at once; the detached shell just plays the collapse out
			 * and removes itself, so a quick re-open can never be blocked by an
			 * element on its way out. Reduced motion skips the animation.
			 */
			function collapseCard(el) {
				if (!el) return;
				el.removeAttribute("data-ap-swap");
				el.removeAttribute("data-ap-rowanim");
				el.style.animation = "";
				if (prefersReducedMotion()) { try { el.remove(); } catch (_) {} return; }
				el.setAttribute("data-ap-closing", "1");
				el.style.pointerEvents = "none";
				let settled = false;
				const finish = () => {
					if (settled) return;
					settled = true;
					el.removeEventListener("animationend", onEnd);
					try { el.remove(); } catch (_) {}
				};
				// The fade finishes at 200ms while the slower pop runs to 320ms —
				// wait for the pop, else removing the card cuts its shrink short.
				const onEnd = (e) => { if (e.target === el && e.animationName === "ap-outline-pop-out") finish(); };
				el.addEventListener("animationend", onEnd);
				// S2-4: guard the fallback timer so it never fires after dispose.
				// The element is detached from state immediately, so a late fire
				// only calls el.remove() on an already-removed node (harmless but
				// wasteful). The isConnected check makes it a no-op in that case.
				setTimeout(() => { if (el.isConnected) finish(); }, 560);
			}

			/** `instant` skips the collapse: a mark switch or a rebuild replaces
			 * the card in place, so the old shell must not linger underneath. */
			function close(instant) {
				clearClose();
				clearSwitchTimer();
				if (pillOpen) closePill(false);
				if (card) {
					if (instant) { try { card.remove(); } catch (_) {} } else collapseCard(card);
					card = null;
				}
				currentMark = null;
			}

			function scheduleClose() {
				clearClose();
				closeTimer = setTimeout(() => {
					closeTimer = 0;
					// Stay open while the cursor is on either the mark or the card —
					// this is what lets a reader click one heading and keep going.
					let overMark = false, overCard = false;
					try { overMark = !!currentMark && currentMark.matches(":hover"); } catch (_) {}
					try { overCard = !!card && card.matches(":hover"); } catch (_) {}
					if (overMark || overCard) { scheduleClose(); return; }
					close();
				}, CLOSE_GRACE_MS);
			}

			function place(markRect) {
				if (!card) return;
				const w = card.offsetWidth || 340;
				const h = card.offsetHeight || 200;
				let left = markRect.left - w - 12;
				if (left < 8) left = markRect.right + 12;
				if (left + w > window.innerWidth - 8) left = window.innerWidth - w - 8;
				if (left < 8) left = 8;
				let top = markRect.top - 6;
				if (top + h > window.innerHeight - 8) top = window.innerHeight - h - 8;
				if (top < 8) top = 8;
				card.style.left = left + "px";
				card.style.top = top + "px";
				// Grow out of the mark the card belongs to.
				card.style.transformOrigin =
					Math.round(markRect.left + markRect.width / 2 - left) + "px " +
					Math.round(markRect.top + markRect.height / 2 - top) + "px";
			}

			// ── the arrow pill's outline (click-opened, scroll-following) ────────
			// Everything below belongs to the hamburger inside the expanded arrow.
			// Unlike the rail-hover card, this one is a pinned popover: it stays
			// open while the reader scrolls, and whenever another question reaches
			// the viewport top its rows are rebuilt for that turn (scroll-spy).
			function closePill(restoreFocus) {
				if (!pillOpen && pillArrow === null) return;
				clearPillHide();
				pillOpen = false;
				pillTurn = null;
				if (pillFollowFrame) { cancelAnimationFrame(pillFollowFrame); pillFollowFrame = 0; }
				if (pillScroller !== null) {
					try { pillScroller.removeEventListener("scroll", onPillScroll); } catch (_) {}
					pillScroller = null;
				}
				if (pillObserver !== null) { try { pillObserver.disconnect(); } catch (_) {} pillObserver = null; }
				if (pillKeyHandler !== null) { document.removeEventListener("keydown", pillKeyHandler, true); pillKeyHandler = null; }
				if (pillDownHandler !== null) { document.removeEventListener("pointerdown", pillDownHandler, true); pillDownHandler = null; }
				const arrow = pillArrow;
				pillArrow = null;
				if (arrow !== null) {
					try { arrow.removeAttribute(PILL_OPEN_ATTR); } catch (_) {}
					const capSync = capsuleSyncs.get(arrow);
					if (capSync !== undefined) capSync();
					const ham = arrow.querySelector("." + PILL_BTN_CLASS);
					if (ham) ham.setAttribute("aria-expanded", "false");
					if (restoreFocus) {
						try {
							// Hand focus back to the hamburger that owns the card instead of
							// dropping it on <body>: the next Tab starts from the trigger.
							if (ham && typeof ham.focus === "function") ham.focus({ preventScroll: true });
							else if (typeof arrow.focus === "function") arrow.focus({ preventScroll: true });
						} catch (_) {}
					}
				}
				if (card && card.getAttribute("data-ap-pill-card") === "1") { collapseCard(card); card = null; }
				currentMark = null;
			}

			/**
			 * Which loaded turn does the reader currently have at the viewport top?
			 *
			 * The activation line sits just under the scrollport's top edge, so a
			 * turn becomes current when its question crosses that edge. A heading
			 * jump lands PIN_GAP below the edge, which keeps the turn you clicked in
			 * current instead of flipping to the next question on arrival.
			 */
			function currentOutlineTurn() {
				const scroller = document.querySelector("[data-conversation-scroll]");
				if (!scroller) return null;
				const sr = scroller.getBoundingClientRect();
				const line = sr.top + PIN_GAP + 2;
				const turns = new Set();
				for (const row of scroller.querySelectorAll("[data-chat-flow-kind][data-chat-turn]")) {
					const n = Number(row.getAttribute("data-chat-turn"));
					if (Number.isFinite(n)) turns.add(n);
				}
				const sorted = [...turns].sort((a, b) => a - b);
				let found = null;
				let first = null;
				for (const turn of sorted) {
					const q = questionForTurn(turn);
					if (!q) continue;
					const el = q.row || q.el;
					if (!el || !hasBox(el)) continue;
					if (first === null) first = turn;
					if (el.getBoundingClientRect().top <= line) found = turn;
					else if (found !== null) break;
				}
				return found !== null ? found : first;
			}

			function placePill() {
				if (!card || !pillArrow || !pillArrow.isConnected) return;
				const r = pillArrow.getBoundingClientRect();
				const w = card.offsetWidth || 340;
				const maxH = Math.min(560, Math.round(window.innerHeight * 0.7), window.innerHeight - 16, r.top - 18);
				card.style.maxHeight = Math.max(160, maxH) + "px";
				const h = card.offsetHeight || 200;
				let left = r.right - w;
				if (left < 8) left = 8;
				if (left + w > window.innerWidth - 8) left = window.innerWidth - w - 8;
				let top = r.top - 10 - h;
				if (top < 8) top = 8;
				card.style.left = Math.round(left) + "px";
				card.style.top = Math.round(top) + "px";
				// Grow out of the arrow button instead of the card's own centre.
				card.style.transformOrigin =
					Math.round(r.left + r.width / 2 - left) + "px " +
					Math.round(r.top + r.height / 2 - top) + "px";
			}

			function pillJump(entry) {
				diag("outline:pillJump", { turn: pillTurn, role: entry.role, label: String(entry.label || "").slice(0, 40) });
				if (entry.el && hasBox(entry.el)) { glideTo(entry.el); return; }
				// Stale element: re-resolve the same row in the current turn.
				if (entry.role === "question") {
					const q = questionForTurn(pillTurn);
					const el = q && (q.row || q.el);
					if (el && hasBox(el)) glideTo(el);
					return;
				}
				const found = answerEntries(pillTurn).find((x) => x.label === entry.label);
				if (found && hasBox(found.el)) glideTo(found.el);
			}

			function renderPill(turn, animate) {
				if (!pillOpen || !pillArrow) return;
				pillTurn = turn;
				if (card) { card.remove(); card = null; }
				const t = text();
				card = document.createElement("div");
				card.className = "ap-outline";
				card.setAttribute("data-style", current.outlineStyle);
				card.setAttribute("data-text-color", current.outlineTextColor);
				card.setAttribute("data-ap-pill-card", "1");
				card.setAttribute("role", "dialog");
				card.setAttribute("aria-label", t.outline || "大纲");
				// A scroll-spy rebuild is the same card with new rows: replaying the
				// entrance on every turn change would blink while the reader scrolls.
				if (animate === false) card.style.animation = "none";
				else card.setAttribute("data-ap-rowanim", "1");
				fillOutlineCard(card, outlineEntriesFor(turn, null, t), pillJump, t);
				// Auto-hide on leave (outlineClose === "leave"): re-arm the timer
				// whenever the card is (re)built, unless the pointer is already on it.
				card.addEventListener("pointerenter", () => { clearPillHide(); });
				card.addEventListener("pointerleave", () => { schedulePillHide(); });
				document.body.appendChild(card);
				placePill();
				if (current.outlineClose === "leave") {
					let overCard = false;
					try { overCard = card.matches(":hover"); } catch (_) {}
					if (overCard) clearPillHide(); else schedulePillHide();
				}
				if (current.outlineStyle === "glass") paintCardLens(card);
			}

			function onPillScroll() {
				if (!pillOpen || pillFollowFrame) return;
				pillFollowFrame = requestAnimationFrame(() => {
					pillFollowFrame = 0;
					if (!pillOpen) return;
					if (!pillArrow || !pillArrow.isConnected) { closePill(false); return; }
					const turn = currentOutlineTurn();
					if (turn !== null && turn !== pillTurn) renderPill(turn, false);
				});
			}

			function onPillKey(e) {
				if (e.key !== "Escape") return;
				e.stopPropagation();
				closePill(true);
			}

			function onPillDown(e) {
				const t = e.target;
				if (card && t && card.contains(t)) return;
				if (t && t.closest && t.closest("." + PILL_BTN_CLASS)) return;
				closePill(false);
			}

			function togglePill(arrow) {
				if (disposed || !current.outline || !arrow) return;
				if (pillOpen) { closePill(true); return; }
				const turn = currentOutlineTurn();
				if (turn === null) return;
				clearClose(); clearSwitchTimer(); clearHoverTimer(); clearSeek();
				if (card) { card.remove(); card = null; }
				currentMark = null;
				pillOpen = true;
				pillArrow = arrow;
				pillTurn = null;
				try { arrow.setAttribute(PILL_OPEN_ATTR, "1"); } catch (_) {}
				const capSync = capsuleSyncs.get(arrow);
				if (capSync !== undefined) capSync();
				const ham = arrow.querySelector("." + PILL_BTN_CLASS);
				if (ham) ham.setAttribute("aria-expanded", "true");
				const scroller = document.querySelector("[data-conversation-scroll]");
				if (scroller) {
					pillScroller = scroller;
					scroller.addEventListener("scroll", onPillScroll, { passive: true });
				}
				try {
					if (arrow.parentNode) {
						pillObserver = new MutationObserver(() => {
							if (pillArrow !== null && !pillArrow.isConnected) closePill(false);
						});
						pillObserver.observe(arrow.parentNode, { childList: true });
					}
				} catch (_) { pillObserver = null; }
				pillKeyHandler = onPillKey;
				pillDownHandler = onPillDown;
				document.addEventListener("keydown", pillKeyHandler, true);
				document.addEventListener("pointerdown", pillDownHandler, true);
				renderPill(turn);
			}

			function onArrowLost() {
				if (pillOpen) closePill(false);
			}

			/**
			 * Jump the conversation scroller so `el` sits `gap` px under the
			 * scrollport's top edge.
			 *
			 * Every row in the card goes through THIS one function — the turn's
			 * question and every answer heading alike. Earlier versions branched per
			 * row type (a different gap for the question, a different path when the
			 * row had no element), and those branches are exactly what made one row
			 * behave unlike its neighbours: the same click produced a different
			 * landing height, a different animation, or no jump at all.
			 *
			 * Two invariants keep every row interchangeable:
			 *   - one gap, for every row;
			 *   - idempotent: a click that would move the viewport less than
			 *     OUTLINE_IDLE_PX does nothing at all, so clicking the same row twice
			 *     is a no-op the second time instead of a fresh nudge.
			 */
			// ── landing guard: keep the clicked row where it landed ──────────
			// Right after an outline jump lands, DSH may page in older turns (the
			// jump left the view near the top of the loaded range). Its "preserve"
			// anchor is not the row we aimed at, so the question row ends up
			// ~200 px higher — and worse, the preserve keeps writing scrollTop
			// back over any correction. Once the glide settles: send DSH the
			// reader-intent nudge (a synthetic wheel) so it calls stopPreserving(), then re-align the
			// target row to PIN_GAP until the page stops changing.
			let landGuard = null;

			function cancelLandGuard() {
				if (landGuard !== null) {
					cancelAnimationFrame(landGuard.raf);
					landGuard = null;
				}
			}
			cancelLandGuardFn = cancelLandGuard;

			function startLandGuard(scroller, el) {
				cancelLandGuard();
				const guard = { raf: 0, until: performance.now() + 2600, lastTop: scroller.scrollTop, idle: performance.now(), nudged: false };
				landGuard = guard;
				const loop = () => {
					if (landGuard !== guard) return;
					if (disposed || !current.enabled || !el.isConnected) { cancelLandGuard(); return; }
					const now = performance.now();
					const sc = scroller.scrollTop;
					if (sc !== guard.lastTop) { guard.lastTop = sc; guard.idle = now; }
					if (!guard.nudged && now - guard.idle > 90) {
						guard.nudged = true;
						diag("landGuard:nudge", { top: Math.round(sc) });
						try { scroller.dispatchEvent(new WheelEvent("wheel", { bubbles: false, cancelable: true })); } catch (_) { /* WheelEvent unavailable */ }
					}
					if (guard.nudged) {
						const drift = el.getBoundingClientRect().top - scroller.getBoundingClientRect().top - PIN_GAP;
						if (Math.abs(drift) > 1.5) {
							diag("landGuard:align", { top: Math.round(sc), drift: Math.round(drift) });
							noteOurScrollWrite();
							scroller.scrollTop += drift;
							guard.lastTop = scroller.scrollTop;
							guard.idle = now;
						}
					}
					if (now < guard.until) guard.raf = requestAnimationFrame(loop); else cancelLandGuard();
				};
				guard.raf = requestAnimationFrame(loop);
			}

			function glideTo(el) {
				cancelLandGuard();
				const scroller = document.querySelector("[data-conversation-scroll]");
				if (!scroller || !el || !el.isConnected) return;
				diag("glideTo:hit", { role: el.getAttribute && el.getAttribute("data-role"), label: (el.textContent || "").trim().slice(0, 40), top: Math.round(scroller.scrollTop), max: Math.round(Math.max(0, scroller.scrollHeight - scroller.clientHeight)), mode: current.mode });
				// A target with no box is not a destination. Bailing out is what stops
				// a stale entry from walking the viewport upward on every click.
				if (!hasBox(el)) return;
				// Measure with no compensation applied, or the residual is baked into
				// the target and each click drifts by that amount.
				dropCompensation();
				// An outline jump is the reader taking control, exactly like the arrow,
				// so release EVERY automatic scroll before measuring — in BOTH modes.
				// Gating this on qianwen was the bug: pin mode also arms a pendingPin
				// retry chain when a turn ends, and a click landing inside that ~680 ms
				// window had its jump overwritten a frame later. Releasing here clears
				// the hold, any in-flight glide, and that chain in one place.
				if (currentController !== null) currentController.handoffStart();
				else cancelScrollAnim();
				const viewTop = scroller.getBoundingClientRect().top;
				const targetTop = scroller.scrollTop + el.getBoundingClientRect().top - viewTop - PIN_GAP;
				// Never glide above the top: a target computed from a partly hidden row
				// can come out negative, and clamping here keeps the direction honest.
				const target = Math.max(0, targetTop);
				// Already there: do nothing. Without this, a row whose element sits a
				// few px off the landing height would re-jump on every click, which
				// reads as "it keeps scrolling" instead of "it stays put".
				if (Math.abs(target - scroller.scrollTop) <= OUTLINE_IDLE_PX) return;
				// alwaysAnimate: a row 14px away must glide exactly like one 900px away.
				// The 24px instant branch exists for the tail pin, not for outline rows.
				animateScroll(scroller, target, current.outlineScrollMs, () => startLandGuard(scroller, el), { alwaysAnimate: true });
				// Deliberately keep the card open for further clicks.
			}

			// ── rail mark click: glide instead of DSH's instant jump ──────────
			// DSH's own onNavigate → viewport.scrollToTurn writes the new scrollTop
			// in ONE go: the text under the reader swaps in a single frame — the
			// "text jumps with no scroll animation" feel on clicking a timeline
			// mark. Intercept the trusted click and reuse the outline's glide: a
			// loaded turn glides to its question row; an unloaded one is paged in
			// with loadThrough (no viewport movement) and glides once it mounts.
			function onMarkClick(e) {
				if (disposed || !e.isTrusted) return;
				const btn = e.target && e.target.closest ? e.target.closest("button[data-index]") : null;
				if (!btn) return;
				e.preventDefault();
				e.stopPropagation();
				clearSeek();
				const myGen = seekGen;
				const turnNo = turnFromMark(btn);
				if (!(turnNo >= 0)) return;
				const q = questionForTurn(turnNo);
				if (q && hasBox(q.row)) { glideTo(q.row); return; }
				const item = railItemFromMark(btn);
				const seq = item && item.anchor && Number.isSafeInteger(item.anchor.seq) ? item.anchor.seq : -1;
				const loader = loadThroughOf(btn);
				if (seq >= 0 && loader) {
					// Same silent loader the hover preload uses; its poll also rebuilds
					// the open card's outline for this turn.
					preloadTurn(btn);
				} else {
					// No loader available (older host build): fall back to DSH's own
					// navigation rather than swallowing the click.
					btn.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window }));
				}
				const deadline = Date.now() + 3000;
				const seek = () => {
					if (disposed || myGen !== seekGen) return;
					const qq = questionForTurn(turnNo);
					if (qq && hasBox(qq.row)) { seekTimer = 0; glideTo(qq.row); return; }
					if (Date.now() > deadline) { seekTimer = 0; return; }
					seekTimer = setTimeout(seek, 120);
				};
				seekTimer = setTimeout(seek, 120);
			}

			/**
			 * The card's rows for one turn: the question first, then the answer's
			 * headings (or paragraph openings). Shared by the rail-hover card and
			 * the arrow-pill card so both always show the same outline.
			 */
			function outlineEntriesFor(turn, railItem, t) {
				// Top row: this turn's question, clickable, clamped to two lines.
				// Falls back to the rail's preview prompt when the body is not loaded.
				const question = questionForTurn(turn);
				// Last-resort label keeps the row non-blank even if every source
				// misses — a numbered placeholder is far better than an empty bar.
				let questionLabel = question ? question.label : (railItem && railItem.prompt ? railItem.prompt : "");
				if (!questionLabel && Number.isSafeInteger(turn) && turn >= 0) {
					questionLabel = (t.turnLabel || "第 {n} 轮").replace("{n}", String(turn));
				}
				// Below: the answer's section headings (or paragraph openings).
				// For an unloaded turn, show the rail's response preview as one line.
				let entries = answerEntries(turn);
				if (entries.length === 0 && railItem && railItem.response) {
					entries = [{ el: null, label: railItem.response, level: 1, mark: "" }];
				}
				// The question is prepended as an ORDINARY entry in the same array, so
				// it goes through the very same render path — same <li>, same
				// <button.ap-outlineItem>, same <span.ap-outlineText>, same classes.
				// Nothing about it is special except the data-role attribute used for
				// its tinted plate. Earlier versions built the row separately and it
				// painted as an empty bar in the live app while these entries rendered
				// fine; sharing one path makes that divergence impossible.
				if (questionLabel) {
					// Truncate in JS, never in CSS. The old row relied on a CSS clamp
					// inside a backdrop-filter + overflow:hidden card, and Chromium
					// could compute the line boxes to zero: the plate painted, clicks
					// worked, the glyphs vanished. Cutting the string keeps the row
					// short with no clamp involved at all.
					const QUESTION_MAX = 120;
					if (questionLabel.length > QUESTION_MAX) {
						questionLabel = questionLabel.slice(0, QUESTION_MAX).trimEnd() + "…";
					}
					entries = [{
						// `row`, not `el`: the row starts above the bubble, at the
						// attachment strip, so images stay in view exactly as they do
						// when DSH's own rail navigation lands on this turn.
						el: question ? (question.row || question.el) : null,
						label: questionLabel,
						level: 1,
						mark: "",
						role: "question"
					}].concat(entries);
				}
				return entries;
			}

			/**
			 * Build the scrollable list inside an already-created .ap-outline shell.
			 * One path for both cards: same rows, same classes, same click target.
			 */
			/**
			 * One shared glass capsule that marks the active outline row.
			 *
			 * It is a single absolutely-positioned box behind the rows (never one
			 * plate per row), so moving from row to row reads as one object gliding
			 * down the list. translateY and height follow a damped spring; while it
			 * travels it stretches along the direction of motion (scaleY grows with
			 * |velocity|, around the centre like the account-menu capsule), overshoots
			 * a little, then settles back to 1:1 — the elastic snap the reader asked for.
			 *
			 * Hover sends it to the row under the pointer; a click pins it there
			 * (the card stays open, so the reader keeps seeing where they jumped);
			 * when the pointer leaves the list it returns to that pinned row, or
			 * fades out if nothing was clicked.
			 */

			function fillOutlineCard(shell, entries, onPick, t) {
				// The card itself is the glass shell (overflow:hidden so the lens,
				// sheen and rounded clip stay fixed). All scrollable content lives in
				// this inner box — otherwise a long outline is clipped and unreachable
				// in the glass style.
				const scrollerBox = document.createElement("div");
				scrollerBox.className = "ap-outlineScroll";
				shell.appendChild(scrollerBox);

				if (entries.length === 0) {
					const empty = document.createElement("div");
					empty.className = "ap-outlineEmpty";
					empty.textContent = t.outlineEmpty;
					scrollerBox.appendChild(empty);
				} else {
					const list = document.createElement("ul");
					list.className = "ap-outlineList";
					const capsule = document.createElement("div");
					capsule.className = "ap-outlineCapsule";
					capsule.setAttribute("aria-hidden", "true");
					list.appendChild(capsule);
					const cap = makeOutlineCapsule(list, capsule, undefined, undefined, { settle: CAPSULE_SETTLE_MS });
					let rowIndex = 0;
					for (const entry of entries) {
						const li = document.createElement("li");
						li.style.setProperty("--ap-row", String(Math.min(rowIndex++, 8)));
						const item = document.createElement("button");
						item.type = "button";
						item.className = "ap-outlineItem";
						item.setAttribute("data-level", String(entry.level));
						item.setAttribute("data-role", entry.role || "entry");
						// One leading mark per row, never two: a heading keeps its H-level
						// marker, a plain paragraph opens with a bold middot.
						if (entry.role !== "question") {
							const dot = document.createElement("span");
							dot.className = entry.mark ? "ap-outlineMark" : "ap-outlineDot";
							dot.setAttribute("aria-hidden", "true");
							dot.textContent = entry.mark || "·";
							item.appendChild(dot);
						}
						const label = document.createElement("span");
						label.className = "ap-outlineText";
						label.textContent = entry.label;
						item.appendChild(label);
						// Native tooltip carries the full text even when the row is
						// ellipsised — and it doubles as a live diagnostic: if hovering
						// shows words while the row looks blank, the DOM has the text
						// and the fault is purely in painting.
						if (entry.label) item.title = entry.label;
						item.addEventListener("click", (e) => {
							e.preventDefault();
							e.stopPropagation();
							// Every row — question and heading alike — goes through the
							// same jump at the same gap. Only the label and the marker
							// differ; behaviour does not.
							onPick(entry, e);
						});
						item.addEventListener("click", () => cap.select(item));
						li.appendChild(item);
						list.appendChild(li);
					}
					scrollerBox.appendChild(list);
				}
			}

			function open(btn) {
				if (disposed || !current.outline || btn === currentMark) return;
				const hadCard = !!card;
				// A card is actually up: consume the first-hover gate so moving to
				// any other mark opens instantly from here on.
				railArmed = false;
				clearRailCheck();
				close(true);
				const turn = turnFromMark(btn);
				const railItem = railItemFromMark(btn);
				const t = text();
				card = document.createElement("div");
				card.className = "ap-outline";
				card.setAttribute("data-style", current.outlineStyle);
				card.setAttribute("data-text-color", current.outlineTextColor);
				card.setAttribute("role", "dialog");
				// A mark switch / a rebuild after preload is the same card trading
				// rows — a soft swap reads far calmer than replaying the full pop.
				if (hadCard) card.setAttribute("data-ap-swap", "1");
				else card.setAttribute("data-ap-rowanim", "1");

				// For an unloaded turn the body row is absent, so clicking a preview
				// entry must first page that history in. Replaying a real click on the
				// originating rail mark invokes DSH's own onNavigate(item) → loadThrough.
				function navigateMark(e) {
					e.preventDefault();
					e.stopPropagation();
					diag("outline:pageHistory", { turn: turn, key: sessionKeyOf(document.querySelector("[data-conversation-scroll]")) });
					btn.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window }));
				}

				/**
				 * One jump for every row in the card.
				 *
				 * A loaded row has its element already; an unloaded turn does not, and
				 * paging it in is asynchronous. Both cases end the same way — the row
				 * sits PIN_GAP under the top edge — so the difference is only HOW the
				 * element is obtained, never what the reader sees.
				 *
				 * The card stays open either way: a reader comparing two sections
				 * should not have to re-open it after every click.
				 */
				function jumpTo(entry, e) {
					diag("outline:jump", { role: entry.role, hasEl: !!(entry.el && entry.el.isConnected), label: String(entry.label || "").slice(0, 40) });
					// A captured element can go stale while the card stays open (a row
					// collapses, history re-renders). Treat a boxless element exactly
					// like a missing one rather than silently doing nothing.
					if (entry.el && hasBox(entry.el)) { glideTo(entry.el); return; }

					// A newer click supersedes an older pending load — only one chain
					// may own the viewport at a time.
					clearSeek();
					const myGen = seekGen;
					// No usable element: page the turn in, then land on it like any other row.
					navigateMark(e);
					const turnNo = turn;
					const scroller = document.querySelector("[data-conversation-scroll]");
					const deadline = Date.now() + 2500;
					// A preview-only entry's label is the rail's blurb, never the text
					// of a heading that mounts later — matching it would never succeed.
					// Mark it so its landing target is the answer's first row instead.
					const isPreview = entry.role !== "question" && entry.el === null;
					const seek = () => {
						// Generation + disposed check: a superseded click, a closed card
						// or a disposed plugin must not move the viewport any more.
						if (disposed || myGen !== seekGen) return;
						let el;
						if (entry.role === "question") {
							const q = questionForTurn(turnNo);
							el = q && (q.row || q.el);
						} else if (isPreview) {
							// The turn just paged in: land at the answer's start, the same
							// place the real headings live, instead of an unmatchable label.
							el = scroller ? answerStart(scroller, turnNo) : null;
						} else {
							const found = answerEntries(turnNo).find((x) => x.label === entry.label);
							el = found && found.el;
						}
						if (el && hasBox(el)) {
							seekTimer = 0;
							glideTo(el);
							return;
						}
						if (Date.now() > deadline) { seekTimer = 0; close(); return; }
						seekTimer = setTimeout(seek, 120);
					};
					seekTimer = setTimeout(seek, 120);
				}

				const entries = outlineEntriesFor(turn, railItem, t);
				fillOutlineCard(card, entries, (entry, e) => jumpTo(entry, e), t);

				card.addEventListener("pointerenter", () => { clearClose(); clearRailCheck(); clearSwitchTimer(); });
				card.addEventListener("pointerleave", () => { scheduleClose(); scheduleRailCheck(); });
				// S3: keyboard accessibility — Escape closes the card (review S3, 0.8.87)
				const onCardKey = (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); } };
				card.addEventListener("keydown", onCardKey);
				// Press feedback is CSS-only (:active on .ap-outlineItem). The card
				// deliberately has no pointerdown handler: repainting the whole lens
				// on click was the "window turns white" bug.
				document.body.appendChild(card);
				currentMark = btn;
				place(btn.getBoundingClientRect());
				// Lay-out is settled by now, so the card's real size is known and the
				// displacement map can be generated for exactly this box.
				if (current.outlineStyle === "glass") paintCardLens(card);
			}

			function onOver(e) {
				if (disposed || !current.outline) return;
				const btn = e.target && e.target.closest ? e.target.closest("button[data-index]") : null;
				if (!btn) return;
				preloadTurn(btn);
				// First hover after the pointer (re)enters the rail waits the configured
				// delay — this is what filters a pass-through from the session list.
				// Once a card has opened (railArmed false), every subsequent mark is
				// instant, exactly like before.
				if (!railArmed || current.outlineHoverDelay <= 0) {
					if (card && btn !== currentMark) {
						// A card is already open. A mark crossed on the way to the card
						// must not steal it: require the pointer to rest on the new mark.
						if (pendingSwitchBtn === btn) return;
						clearSwitchTimer();
						pendingSwitchBtn = btn;
						switchTimer = setTimeout(() => {
							switchTimer = 0;
							pendingSwitchBtn = null;
							if (disposed || !current.outline) return;
							if (!btn.isConnected || !btn.matches(":hover")) return;
							if (card && card.matches(":hover")) return;
							open(btn);
						}, OUTLINE_SWITCH_DELAY_MS);
						return;
					}
					clearSwitchTimer();
					open(btn);
					return;
				}
				if (hoverTimer && hoverBtn === btn) return; // already waiting on this mark
				clearHoverTimer();
				hoverBtn = btn;
				hoverTimer = setTimeout(() => {
					hoverTimer = 0;
					hoverBtn = null;
					if (disposed || !current.outline) return;
					// The pointer may have left before the delay elapsed. Opening now
					// would flash a card for a mark no longer under the cursor.
					if (!btn.isConnected || !btn.matches(":hover")) return;
					open(btn);
				}, current.outlineHoverDelay);
			}

			function onOut(e) {
				if (disposed || !current.outline) return;
				const btn = e.target && e.target.closest ? e.target.closest("button[data-index]") : null;
				if (btn && btn === pendingSwitchBtn) clearSwitchTimer();
				if (btn && btn === currentMark) {
					const to = e.relatedTarget;
					if (card && to && card.contains(to)) return;
					scheduleClose();
				}
				if (btn) scheduleRailCheck();
			}

			// Close the card when the READER scrolls the conversation. A wheel over
			// the card itself is not that: it is either the reader examining a long
			// outline, or reaching the end of it. Ignore those so the card does not
			// vanish under the cursor mid-read.
			function onScroll(e) {
				// A wheel inside the card leaves both the card AND any pending
				// jump alone. Any wheel elsewhere is the reader taking back
				// control: drop the pending jump and close the card.
				if (e && e.target && card && card.contains(e.target)) return;
				clearSeek();
				// The pill card follows the reader instead of closing: its scroll
				// listener re-renders it for whichever question reaches the top.
				if (!pillOpen && card) close();
				scheduleRailCheck();
			}

			function update(next) {
				const prevReveal = current.pillReveal;
				current = next;
				setOutlineVars(next);
				// updateOutlineMask is keyed purely on its argument (create-once /
				// delete-if-present), so one call with next.outline covers every
				// transition. The old extra `if (!wasOn) updateOutlineMask(true)`
				// repeated the same value and was dead weight.
				updateOutlineMask(next.outline);
				if (!next.outline) {
					close();
					railArmed = true;
					clearHoverTimer();
					clearRailCheck();
				}
				if (next.pillReveal === "hover" && prevReveal === "auto") {
					clearPillLinger();
					for (const el of document.querySelectorAll(`[${PILL_SHOW_ATTR}]`)) el.removeAttribute(PILL_SHOW_ATTR);
				}
				if (next.pillReveal === "auto") clearPillLinger();
				// Re-evaluate the capsule for the live arrow (paintArrow also does this
				// on every pass, but a settings change must apply without a DOM mutation).
				const live = document.querySelector(`[${PILL_ATTR}="1"]`);
				if (live) syncAuto(live);
				if (pillOpen) {
					if (next.outlineClose === "leave") schedulePillHide(); else clearPillHide();
				} else {
					clearPillHide();
				}
			}

			function dispose() {
				disposed = true;
				clearSeek();
				clearHoverTimer();
				clearRailCheck();
				clearSwitchTimer();
				clearPillLinger();
				clearPillHide();
				preloads.clear();
				close(true);
				document.removeEventListener("pointerover", onOver, true);
				document.removeEventListener("pointerout", onOut, true);
				document.removeEventListener("click", onMarkClick, true);
				window.removeEventListener("wheel", onScroll, { passive: true });
				updateOutlineMask(false);
				if (pillOutlineApi === api) pillOutlineApi = null;
			}

			setOutlineVars(current);
			updateOutlineMask(current.outline);
			document.addEventListener("pointerover", onOver, true);
			document.addEventListener("pointerout", onOut, true);
			document.addEventListener("click", onMarkClick, true);
			window.addEventListener("wheel", onScroll, { passive: true });
			const api = { update, dispose, togglePill, closePill, onArrowLost, pillPointer, syncAuto };
			pillOutlineApi = api;
			return api;
		}

		// ── settings row ─────────────────────────────────────────────────────
		function Switch({ checked, label, disabled, onChange }) {
			return react.createElement("button", {
				type: "button",
				role: "switch",
				"aria-checked": checked ? "true" : "false",
				"aria-label": label,
				className: "ap-switch",
				disabled: disabled === true,
				onClick: () => onChange(!checked)
			}, react.createElement("span", { className: "ap-knob" }));
		}

		function Seg({ value, options, disabled, onChange }) {
			return react.createElement("div", {
				className: "ap-seg",
				role: "radiogroup",
				"data-disabled": disabled ? "" : undefined
			}, options.map((option) => react.createElement("button", {
				key: option.value,
				type: "button",
				role: "radio",
				"aria-checked": option.value === value ? "true" : "false",
				className: "ap-segBtn",
				"data-on": option.value === value ? "" : undefined,
				disabled: disabled === true,
				onClick: () => { if (!disabled) onChange(option.value); }
			}, option.label)));
		}

		function formatSpeed(ms, t) {
			if (ms <= 0) return t.instant;
			return (ms / 1000).toFixed(2).replace(/0$/, "") + " " + t.sec;
		}

		/** A labelled duration slider shared by the anim and scroll durations. */
		function SpeedSlider({ label, hint, value, min, max, step, disabled, onInput, t, presets, rangeWidth }) {
			return react.createElement(SettingRow, { label, hint },
				presets ? react.createElement(Seg, {
					key: "presets",
					value: presets.some((p) => p.value === value) ? value : null,
					disabled,
					onChange: onInput,
					options: presets.map((p) => ({ value: p.value, label: p.label }))
				}) : null,
				react.createElement("div", { className: "ap-slider" },
					react.createElement("input", {
						type: "range",
						className: "ap-range",
						min, max, step,
						value,
						disabled,
						style: rangeWidth ? { width: rangeWidth } : undefined,
						title: hint,
						"aria-label": label,
						onChange: (e) => onInput(Number(e.target.value))
					}),
					react.createElement("span", { className: "ap-speedVal" }, formatSpeed(value, t))
				)
			);
		}

		/** Percentage slider for the liquid-glass card opacity. */
		function AlphaSlider({ label, hint, value, min, max, step, onInput, t }) {
			return react.createElement(SettingRow, { label, hint },
				react.createElement("div", { className: "ap-slider" },
					react.createElement("input", {
						type: "range",
						className: "ap-range",
						min, max, step,
						value,
						title: hint,
						"aria-label": label,
						onChange: (e) => onInput(Number(e.target.value))
					}),
					react.createElement("span", { className: "ap-speedVal" }, value + "%")
				)
			);
		}

		function SettingRow({ label, hint, children }) {
			return react.createElement("div", { className: "ap-row" },
				react.createElement("div", { className: "ap-main" },
					react.createElement("div", { className: "ap-rowLabel" }, label),
					hint ? react.createElement("div", { className: "ap-rowHint" }, hint) : null
				),
				react.createElement("div", { className: "ap-side" }, children)
			);
		}

		// A titled settings card (0.8.42 layout pass): a section header band
		// (title + one-line description) above the rows, so each group can be
		// scanned at a glance. Spacing between cards comes from `.ap-card +
		// .ap-card` in CSS, so no inline margin is needed here.
		function Card({ title, desc, children }) {
			return react.createElement("div", { className: "ap-card" },
				react.createElement("div", { className: "ap-cardHead" },
					react.createElement("div", { className: "ap-cardTitle" }, title),
					desc ? react.createElement("div", { className: "ap-cardDesc" }, desc) : null
				),
				children
			);
		}

		// Canvas-tone colour field (0.8.41): a native colour swatch plus a hex box
		// (commits on blur / Enter) and a reset-to-default button. Every commit goes
		// through store().patch, so setBgTone repaints the base background live.
		function ColorField({ label, hint, value, defaultValue, nativeHex, disabled, onChange, t }) {
			const commit = (raw) => {
				const v = (raw || "").trim().toLowerCase();
				if (isHex6(v)) onChange(v);
			};
			return react.createElement(SettingRow, { label, hint },
				react.createElement("div", { className: "ap-color" },
					react.createElement("input", {
						type: "color",
						className: "ap-colorSwatch",
						value: isHex6(value) ? value : (nativeHex || defaultValue),
						disabled,
						"aria-label": label,
						onChange: (e) => onChange(e.target.value.toLowerCase())
					}),
					react.createElement("input", {
						type: "text",
						className: "ap-colorHex",
						key: value,
						defaultValue: isHex6(value) ? value : (nativeHex || defaultValue),
						disabled,
						spellCheck: false,
						maxLength: 7,
						"aria-label": label,
						onBlur: (e) => commit(e.target.value),
						onKeyDown: (e) => { if (e.key === "Enter") { commit(e.target.value); e.target.blur(); } }
					}),
					react.createElement("button", {
						type: "button",
						className: "ap-colorReset",
						disabled: disabled || value === defaultValue,
						onClick: () => onChange(defaultValue)
					}, t.reset)
				)
			);
		}

		// ── settings-page Star button ────────────────────────────────────────
		// The plugin cannot see the user's GitHub login, so it cannot know whether
		// they starred the repo or bump the count itself. Clicking opens the repo;
		// the count is re-read from the public GitHub API on mount (cached for a few
		// minutes) and again shortly after the user returns from GitHub, retrying a
		// few times until it changes. Failure simply hides the number.
		function readStarCache() {
			try {
				const raw = window.localStorage.getItem(STAR_CACHE_KEY);
				if (!raw) return null;
				const obj = JSON.parse(raw);
				if (typeof obj !== "object" || obj === null) return null;
				return {
					count: typeof obj.count === "number" && Number.isFinite(obj.count) ? obj.count : null,
					ts: typeof obj.ts === "number" ? obj.ts : 0
				};
			} catch (_) { return null; }
		}

		function writeStarCache(count) {
			try {
				window.localStorage.setItem(STAR_CACHE_KEY, JSON.stringify({ count, ts: Date.now() }));
			} catch (_) { /* private mode */ }
		}

		function fetchStarCount(signal) {
			if (typeof fetch !== "function") return Promise.resolve(null);
			const init = { headers: { Accept: "application/vnd.github+json" } };
			// M6: combine caller's abort signal with a 5s timeout so the GitHub API
			// call never hangs indefinitely. (review M6, 0.8.87)
			const timeoutSignal = typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
				? AbortSignal.timeout(5000) : null;
			if (signal && timeoutSignal && typeof AbortSignal.any === "function") {
				init.signal = AbortSignal.any([signal, timeoutSignal]);
			} else if (signal) {
				init.signal = signal;
			} else if (timeoutSignal) {
				init.signal = timeoutSignal;
			}
			return fetch(STAR_API, init)
				.then((res) => (res && res.ok ? res.json() : null))
				.then((data) => {
					const n = data && typeof data.stargazers_count === "number" ? data.stargazers_count : null;
					if (n !== null) writeStarCache(n);
					return n;
				})
				.catch(() => null);
		}

		function StarButton() {
			const t = text();
			const [count, setCount] = react.useState(() => {
				const cached = readStarCache();
				return cached && cached.count !== null ? cached.count : null;
			});
			const [starred, setStarred] = react.useState(false);
			const timers = react.useRef([]);
			const pending = react.useRef(false);
			const seen = react.useRef(count);
			const alive = react.useRef(true);
			const abort = react.useRef(null);

			const clearTimers = react.useCallback(() => {
				for (const id of timers.current) clearTimeout(id);
				timers.current = [];
			}, []);

			const refresh = react.useCallback((stopWhenChanged) => {
				if (!alive.current) return;
				if (abort.current !== null) abort.current.abort();
				const controller = typeof AbortController === "function" ? new AbortController() : null;
				abort.current = controller;
				const before = seen.current;
				// S2-5: capture alive ref at call time so the .then callback checks
				// the same ref that was current when the fetch started. This closes
				// the race where abort()+alive=false runs between fetch resolve and
				// .then execution, preventing setState on an unmounted component.
				const aliveRef = alive;
				fetchStarCount(controller ? controller.signal : undefined).then((n) => {
					if (!aliveRef.current) return;
					if (n === null) return;
					if (stopWhenChanged && before !== null && n !== before) {
						clearTimers();
						pending.current = false;
					}
					seen.current = n;
					setCount(n);
				});
			}, [clearTimers]);

			// On mount: use a fresh cache without a request; otherwise refresh.
			react.useEffect(() => {
				alive.current = true;
				const cached = readStarCache();
				const fresh = cached && cached.count !== null && Date.now() - cached.ts < STAR_TTL_MS;
				if (!fresh) refresh(false);
				return () => {
					alive.current = false;
					if (abort.current !== null) { abort.current.abort(); abort.current = null; }
					clearTimers();
				};
			}, [refresh, clearTimers]);

			// Returning from the GitHub tab: retry a few times so the count catches
			// up once the user has clicked Star there.
			react.useEffect(() => {
				const onReturn = () => {
					if (!pending.current) return;
					clearTimers();
					refresh(true);
					for (const ms of STAR_RETRY_MS) {
						timers.current.push(setTimeout(() => { if (pending.current) refresh(true); }, ms));
					}
				};
				const onVis = () => { if (document.visibilityState === "visible") onReturn(); };
				document.addEventListener("visibilitychange", onVis);
				window.addEventListener("focus", onReturn);
				return () => {
					document.removeEventListener("visibilitychange", onVis);
					window.removeEventListener("focus", onReturn);
				};
			}, [refresh, clearTimers]);

			const onClick = () => {
				try { window.open(STAR_REPO, "_blank", "noopener,noreferrer"); } catch (_) { /* popup blocked */ }
				setStarred(true);
				pending.current = true;
				clearTimers();
				refresh(true);
				for (const ms of STAR_RETRY_MS) {
					timers.current.push(setTimeout(() => { if (pending.current) refresh(true); }, ms));
				}
				timers.current.push(setTimeout(() => setStarred(false), 4000));
			};

			return react.createElement("button", {
				className: "ap-starBtn",
				type: "button",
				title: t.starTitle,
				"aria-label": t.starTitle,
				"data-starred": starred ? "1" : undefined,
				onClick
			},
				react.createElement("svg", { viewBox: "0 0 24 24", "aria-hidden": "true" },
					react.createElement("path", { d: "M12 2.6l2.9 6.02 6.6.9-4.8 4.62 1.18 6.55L12 17.5l-5.88 3.19L7.3 14.14 2.5 9.52l6.6-.9L12 2.6z" })
				),
				react.createElement("span", { className: "ap-starLabel" }, t.star),
				count !== null ? react.createElement("span", { className: "ap-starCount" }, String(count)) : null
			);
		}

		function DiagSwitch({ t }) {
			const on = react.useSyncExternalStore(subscribeDiag, () => diagOn);
			return react.createElement(Switch, {
				checked: on,
				label: t.diag,
				onChange: (v) => setDiagOn(v)
			});
		}

		/** The whole settings page, registered in the standalone `settings.section`. */
		function AnswerPinSection() {
			const cfg = react.useSyncExternalStore(store().subscribe, store().get);
			const t = text();
			const disabled = false;
			return react.createElement("div", { className: "ap-page" },
				react.createElement("div", { className: "ap-pageHead" },
					react.createElement("div", { className: "ap-pageHeadMain" },
						react.createElement("div", { className: "ap-pageTitle" }, t.title),
						react.createElement("div", { className: "ap-pageDesc" }, t.desc),
						// A visible build stamp: "is the new code actually running?" must
						// never be a guess when a fix is being verified.
						react.createElement("div", { className: "ap-pageVersion" }, "v" + BUILD)
					),
					react.createElement(StarButton)
				),
				// 1) Scroll & positioning — how the view scrolls / lands, plus streaming follow.
				react.createElement(Card, { title: t.secScroll, desc: t.secScrollDesc },
					react.createElement(SettingRow, {
						label: t.mode,
						hint: t.modeDesc
					}, react.createElement(Seg, {
						value: cfg.mode,
						disabled,
						onChange: (mode) => store().patch({ mode }),
						options: [
							{ value: "pin", label: t.modePin },
							{ value: "qianwen", label: t.modeQianwen },
							{ value: "off", label: t.modeOff }
						]
					})),
					react.createElement(SettingRow, {
						label: t.target,
						hint: t.targetDesc
					}, react.createElement(Seg, {
						value: cfg.target,
						disabled,
						onChange: (target) => store().patch({ target }),
						options: [
							{ value: "answer", label: t.targetAnswer },
							{ value: "question", label: t.targetQuestion }
						]
					})),
					react.createElement(SettingRow, {
						label: t.smooth,
						hint: cfg.smooth ? t.smoothDesc : t.smoothOffDesc
					}, react.createElement(Switch, {
						checked: cfg.smooth,
						label: t.smooth,
						onChange: (smooth) => store().patch({ smooth })
					})),
					cfg.smooth
						? react.createElement(SpeedSlider, {
							label: t.smoothSpeed, hint: t.smoothSpeedDesc,
							value: cfg.smoothMs, min: SMOOTH_MIN_MS, max: SMOOTH_MAX_MS, step: 10,
							rangeWidth: 150,
							presets: [
								{ value: 80, label: t.smoothPresetSnappy },
								{ value: 180, label: t.smoothPresetBalanced },
								{ value: 340, label: t.smoothPresetSilky }
							],
							t, onInput: (smoothMs) => store().patch({ smoothMs })
						})
						: null
				),
				// 2) Liquid glass appearance — all glass/transparency/visual intensity controls.
				react.createElement(Card, { title: t.secGlass, desc: t.secGlassDesc },
					react.createElement(SettingRow, {
						label: t.style,
						hint: t.styleDesc
					}, react.createElement(Seg, {
						value: cfg.style,
						disabled,
						onChange: (style) => store().patch({ style }),
						options: [
							{ value: "glass", label: t.glass },
							{ value: "frost", label: t.frost },
							{ value: "plain", label: t.plain }
						]
					})),
					cfg.style === "glass"
						? react.createElement(AlphaSlider, {
							label: t.arrowAlpha, hint: t.arrowAlphaDesc,
							value: cfg.arrowAlpha, min: ARROW_ALPHA_MIN, max: ARROW_ALPHA_MAX, step: 1,
							t, onInput: (arrowAlpha) => store().patch({ arrowAlpha })
						})
						: null,
					react.createElement(SettingRow, {
						label: t.outlineStyle,
						hint: t.outlineStyleDesc
					}, react.createElement(Seg, {
						value: cfg.outlineStyle,
						disabled: !cfg.outline,
						onChange: (outlineStyle) => store().patch({ outlineStyle }),
						options: [
							{ value: "frost", label: t.outlineFrost },
							{ value: "glass", label: t.outlineGlass }
						]
					})),
					cfg.outline && cfg.outlineStyle === "glass"
						? react.createElement(AlphaSlider, {
							label: t.outlineAlpha, hint: t.outlineAlphaDesc,
							value: cfg.outlineAlpha, min: ALPHA_MIN, max: ALPHA_MAX, step: 1,
							t, onInput: (outlineAlpha) => store().patch({ outlineAlpha })
						})
						: null,
					react.createElement(SettingRow, {
						label: t.uiCapsule,
						hint: cfg.uiCapsule ? t.uiCapsuleDesc : t.off
					}, react.createElement(Switch, {
						checked: cfg.uiCapsule,
						label: t.uiCapsule,
						onChange: (uiCapsule) => store().patch({ uiCapsule })
					})),
					cfg.uiCapsule ? react.createElement(AlphaSlider, {
						label: t.capsuleAlpha, hint: t.capsuleAlphaDesc,
						value: cfg.capsuleAlpha, min: ALPHA_MIN, max: ALPHA_MAX, step: 1,
						t, onInput: (capsuleAlpha) => store().patch({ capsuleAlpha })
					}) : null,
					cfg.uiCapsule ? react.createElement(SettingRow, {
						label: t.sendIcon,
						hint: t.sendIconDesc
					}, react.createElement(Seg, {
						value: cfg.sendIcon,
						disabled,
						onChange: (sendIcon) => store().patch({ sendIcon }),
						options: [
							{ value: "cloud", label: t.sendIconCloud },
							{ value: "square", label: t.sendIconSquare }
						]
					})) : null,
					react.createElement(SettingRow, {
						label: t.focusRing,
						hint: cfg.focusRing !== false ? t.focusRingDesc : t.off
					}, react.createElement(Switch, {
						checked: cfg.focusRing !== false,
						label: t.focusRing,
						onChange: (focusRing) => store().patch({ focusRing })
					})),
					react.createElement(SettingRow, {
						label: t.focusRainbow,
						hint: cfg.focusRainbow !== false ? t.focusRainbowDesc : t.off
					}, react.createElement(Switch, {
						checked: cfg.focusRainbow !== false,
						label: t.focusRainbow,
						onChange: (focusRainbow) => store().patch({ focusRainbow })
					}))
				),
				// 3) Timeline outline — behavior settings (not appearance).
				react.createElement(Card, { title: t.secOutline, desc: t.secOutlineDesc },
					react.createElement(SettingRow, {
						label: t.outline,
						hint: cfg.outline ? t.outlineDesc : t.off
					}, react.createElement(Switch, {
						checked: cfg.outline,
						label: t.outline,
						onChange: (outline) => store().patch({ outline })
					})),
					cfg.outline && cfg.outlineStyle === "glass"
						? react.createElement(SettingRow, {
							label: t.outlineTextColor,
							hint: t.outlineTextColorDesc
						}, react.createElement(Seg, {
							value: cfg.outlineTextColor,
							disabled: !cfg.outline,
							onChange: (outlineTextColor) => store().patch({ outlineTextColor }),
							options: [
								{ value: "auto", label: t.outlineTextAuto },
								{ value: "light", label: t.outlineTextLight },
								{ value: "dark", label: t.outlineTextDark }
							]
						}))
						: null,
					cfg.outline
						? react.createElement(SpeedSlider, {
							label: t.outlineScrollSpeed, hint: t.outlineScrollSpeedDesc,
							value: cfg.outlineScrollMs, min: OUTLINE_SCROLL_MIN_MS, max: OUTLINE_SCROLL_MAX_MS, step: 60,
							disabled: !cfg.outline, t, onInput: (outlineScrollMs) => store().patch({ outlineScrollMs })
						})
						: null,
					cfg.outline
						? react.createElement(SpeedSlider, {
							label: t.outlineHoverDelay, hint: t.outlineHoverDelayDesc,
							value: cfg.outlineHoverDelay, min: OUTLINE_HOVER_MIN_MS, max: OUTLINE_HOVER_MAX_MS, step: 50,
							disabled: !cfg.outline, t, onInput: (outlineHoverDelay) => store().patch({ outlineHoverDelay })
						})
						: null,
					cfg.outline
						? react.createElement(SettingRow, {
							label: t.pillReveal,
							hint: t.pillRevealDesc
						}, react.createElement(Seg, {
							value: cfg.pillReveal,
							disabled: !cfg.outline,
							onChange: (pillReveal) => store().patch({ pillReveal }),
							options: [
								{ value: "hover", label: t.pillRevealHover },
								{ value: "auto", label: t.pillRevealAuto }
							]
						}))
						: null,
					// The linger slider only belongs to hover mode.
					cfg.outline && cfg.pillReveal === "hover"
						? react.createElement(SpeedSlider, {
							label: t.pillLeaveMs, hint: t.pillLeaveMsDesc,
							value: cfg.pillLeaveMs, min: PILL_LEAVE_MIN_MS, max: PILL_LEAVE_MAX_MS, step: 50,
							disabled: !cfg.outline, t, onInput: (pillLeaveMs) => store().patch({ pillLeaveMs })
						})
						: null,
					cfg.outline
						? react.createElement(SettingRow, {
							label: t.outlineClose,
							hint: t.outlineCloseDesc
						}, react.createElement(Seg, {
							value: cfg.outlineClose,
							disabled: !cfg.outline,
							onChange: (outlineClose) => store().patch({ outlineClose }),
							options: [
								{ value: "stay", label: t.outlineCloseStay },
								{ value: "leave", label: t.outlineCloseLeave }
							]
						}))
						: null,
					// The auto-hide delay only belongs to the leave-to-dismiss mode.
					cfg.outline && cfg.outlineClose === "leave"
						? react.createElement(SpeedSlider, {
							label: t.outlineLeaveMs, hint: t.outlineLeaveMsDesc,
							value: cfg.outlineLeaveMs, min: OUTLINE_LEAVE_MIN_MS, max: OUTLINE_LEAVE_MAX_MS, step: 100,
							disabled: !cfg.outline, t, onInput: (outlineLeaveMs) => store().patch({ outlineLeaveMs })
						})
						: null
				),
				// 4) Arrow animation — entrance/exit motion parameters.
				react.createElement(Card, { title: t.secArrowAnim, desc: t.secArrowAnimDesc },
					react.createElement(SettingRow, {
						label: t.anim,
						hint: t.animDesc
					}, react.createElement(Seg, {
						value: cfg.anim,
						disabled,
						onChange: (anim) => store().patch({ anim }),
						options: [
							{ value: "move", label: t.animMove },
							{ value: "fade", label: t.animFade }
						]
					})),
					// Only the slider of the selected animation is shown: one duration
					// control at a time instead of two stacked sliders.
					cfg.anim === "move"
						? react.createElement(SpeedSlider, {
							label: t.moveSpeed, hint: t.moveSpeedDesc,
							value: cfg.moveMs, min: ANIM_MIN_MS, max: ANIM_MAX_MS, step: 40,
							disabled, t, onInput: (moveMs) => store().patch({ moveMs })
						})
						: react.createElement(SpeedSlider, {
							label: t.fadeSpeed, hint: t.fadeSpeedDesc,
							value: cfg.fadeMs, min: ANIM_MIN_MS, max: ANIM_MAX_MS, step: 40,
							disabled, t, onInput: (fadeMs) => store().patch({ fadeMs })
						}),
					react.createElement(SpeedSlider, {
						label: t.speed, hint: t.speedDesc,
						value: cfg.returnMs, min: RETURN_MIN_MS, max: RETURN_MAX_MS, step: 60,
						disabled, t, onInput: (returnMs) => store().patch({ returnMs })
					})
				),
				// 5) Background colours — independent dark/light customization.
				react.createElement(Card, { title: t.secBgColor, desc: t.secBgColorDesc },
					react.createElement(ColorField, {
						label: t.bgDark,
						hint: t.bgDarkDesc,
						value: cfg.bgDark,
						defaultValue: BG_DARK_DEFAULT,
						nativeHex: nativeBgHex(true),
						t,
						onChange: (bgDark) => store().patch({ bgDark })
					}),
					react.createElement(ColorField, {
						label: t.bgLight,
						hint: t.bgLightDesc,
						value: cfg.bgLight,
						defaultValue: BG_LIGHT_DEFAULT,
						nativeHex: nativeBgHex(false),
						t,
						onChange: (bgLight) => store().patch({ bgLight })
					})
				),
				// 6) Diagnostics.
				react.createElement(Card, { title: t.secDiag, desc: t.secDiagDesc },
					react.createElement(SettingRow, {
						label: t.diag,
						hint: t.diagDesc
					}, react.createElement(DiagSwitch, { t }))
				)
			);
		}

		/** The small glyph in the settings navigation rail: the plugin's icon.svg, inlined. */
		const NAV_ICON_URI = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(
			'<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64" fill="none">' +
			'<defs><linearGradient id="g" x1="8" y1="8" x2="56" y2="56" gradientUnits="userSpaceOnUse">' +
			'<stop stop-color="#5B8DEF"/><stop offset="1" stop-color="#2F4FA8"/></linearGradient></defs>' +
			'<rect x="4" y="4" width="56" height="56" rx="16" fill="url(#g)"/>' +
			'<path d="M20 22h24" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/>' +
			'<path d="M32 32v14" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/>' +
			'<path d="M25 40l7 7 7-7" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>' +
			'</svg>'
		);
		function AnswerPinNavIcon({ size }) {
			return react.createElement("img", {
				className: "ap-navIcon",
				src: NAV_ICON_URI,
				width: size,
				height: size,
				alt: ""
			});
		}

		/* 0.8.86: anime.js send button animations ───────────────────────────────
		   Four interaction moments enhanced with anime.js:
		   1. Click: elastic scale press→release
		   2. Sending transition: coordinated icon morph + orbit startup
		   3. Hover: subtle breathing bounce on icon
		   4. Completion: green glow pulse + scale pop
		   All respect prefers-reduced-motion. Falls back to pure CSS if anime
		   fails to load. */
		function createSendButtonAnime() {
			const SEL = 'html[data-ap-uiskin] .JZLxKW_card button.JZLxKW_primary';
			let disposed = false;
			let observer = null;
			let btn = null;
			let hoverAnim = null;
			let sendingAnim = null;
			let wasSending = false;
			const reducedMotion = () => {
				try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (_) { return false; }
			};

			function bindButton(el) {
				if (!el || el === btn) return;
				// Unbind previous
				if (btn) {
					btn.removeEventListener("mousedown", onMouseDown);
					btn.removeEventListener("touchstart", onTouchStart);
					btn.removeEventListener("mouseenter", onMouseEnter);
					btn.removeEventListener("mouseleave", onMouseLeave);
					btn.removeAttribute("data-ap-anime");
				}
				btn = el;
				el.setAttribute("data-ap-anime", "1");
				el.addEventListener("mousedown", onMouseDown);
				el.addEventListener("touchstart", onTouchStart, { passive: true });
				el.addEventListener("mouseenter", onMouseEnter);
				el.addEventListener("mouseleave", onMouseLeave);
			}

			function unbindButton() {
				if (!btn) return;
				btn.removeEventListener("mousedown", onMouseDown);
				btn.removeEventListener("touchstart", onTouchStart);
				btn.removeEventListener("mouseenter", onMouseEnter);
				btn.removeEventListener("mouseleave", onMouseLeave);
				btn.removeAttribute("data-ap-anime");
				btn = null;
			}

			/* ── 1. Click: elastic scale ─────────────────────────────────────── */
			function onMouseDown(e) {
				if (!window.anime || reducedMotion() || !btn || btn.disabled) return;
				if (isSending()) return; // don't animate click during sending
				window.anime({
					targets: btn,
					scale: [1, 0.88, 1],
					duration: 400,
					easing: "easeOutElastic(1, .6)"
				});
			}
			function onTouchStart(e) { onMouseDown(e); }

			/* ── 3. Hover: breathing bounce ──────────────────────────────────── */
			function onMouseEnter() {
				if (!window.anime || reducedMotion() || !btn || isSending()) return;
				if (hoverAnim) hoverAnim.pause();
				const svg = btn.querySelector("svg");
				hoverAnim = window.anime({
					targets: svg || btn,
					translateY: [0, -2, 0],
					scale: [1, 1.08, 1],
					duration: 300,
					easing: "easeInOutSine"
				});
			}
			function onMouseLeave() {
				if (hoverAnim) { hoverAnim.pause(); hoverAnim = null; }
				if (!window.anime || reducedMotion() || !btn) return;
				const svg = btn.querySelector("svg");
				window.anime({
					targets: svg || btn,
					translateY: 0,
					scale: 1,
					duration: 200,
					easing: "easeOutSine"
				});
			}

			/* ── helpers ─────────────────────────────────────────────────────── */
			function isSending() {
				if (!btn) return false;
				return btn.hasAttribute("data-sending") || btn.querySelector("svg > rect") !== null;
			}

			/* ── 2. Sending transition ───────────────────────────────────────── */
			function animateToSending() {
				// 0.9.1: the sending icon swap is pure CSS now. Animating the
				// host svg (scale / rotate / fade) kept the spinner and the stop
				// square on screen during the transition — the user saw the
				// rounded square before the cloud. The svg is hidden the same
				// frame the host swaps it (cloud mode) or left to the host
				// (square mode), and the cloud fades in on ::after's transition.
				if (!btn) return;
				if (sendingAnim) { sendingAnim.pause(); sendingAnim = null; }
				const svg = btn.querySelector("svg");
				if (svg) { svg.style.transform = ""; svg.style.opacity = ""; }
			}

			/* ── 4. Completion feedback ──────────────────────────────────────── */
			function animateComplete() {
				if (!window.anime || reducedMotion() || !btn) return;
				// Reset any inline transform left by the sending animation so the
				// icon (which lives inside the button and inherits its transform)
				// is visible again. Without this the SVG stays at scale(0.3) /
				// rotate(90deg) / opacity(0) from animateToSending's first step.
				const svg = btn.querySelector("svg");
				if (svg) {
					svg.style.transform = "";
					svg.style.opacity = "";
				}
				// Green glow pulse + scale pop
				window.anime({
					targets: btn,
					scale: [1, 1.12, 1],
					duration: 500,
					easing: "easeOutBack",
					begin: () => {
						btn.style.animation = "apSendCompleteGlow .5s ease-out forwards";
					},
					complete: () => {
						btn.style.animation = "";
					}
				});
			}

			/* ── MutationObserver: watch for sending state changes ───────────── */
			function checkState() {
				if (disposed || !btn) return;
				const nowSending = isSending();
				if (nowSending && !wasSending) {
					animateToSending();
				} else if (!nowSending && wasSending) {
					animateComplete();
				}
				wasSending = nowSending;
			}

			function scan() {
				if (disposed) return;
				const el = document.querySelector(SEL);
				if (el) {
					bindButton(el);
					checkState();
				} else {
					unbindButton();
				}
			}

			// Start: load anime.js then set up observer
			loadAnime().then(() => {
				if (disposed || !window.anime) return;
				scan();
				try {
					// 0.8.104: childList records are streaming noise and scan()
					// walks the whole document for the button — coalesce those to
					// ~8/s. Attribute records (data-sending flips) are discrete
					// state changes and stay immediate so the send icon crossfade
					// starts at once.
					let obQueued = false, obTimer = 0, obLastAt = 0;
					const coalesce = () => {
						if (obQueued || disposed) return;
						obQueued = true;
						const wait = Math.max(0, 120 - (performance.now() - obLastAt));
						obTimer = setTimeout(() => {
							obQueued = false; obTimer = 0;
							obLastAt = performance.now();
							scan();
						}, wait);
					};
					observer = new MutationObserver((records) => {
						for (const r of records) {
							if (r.type === "attributes") { scan(); return; }
						}
						coalesce();
					});
					observer.observe(document.body, {
						childList: true, subtree: true,
						attributes: true, attributeFilter: ["data-sending"]
					});
				} catch (_) {}
			});

			return {
				dispose() {
					disposed = true;
					if (observer) { try { observer.disconnect(); } catch (_) {} observer = null; }
					if (hoverAnim) { hoverAnim.pause(); hoverAnim = null; }
					if (sendingAnim) { sendingAnim.pause(); sendingAnim = null; }
					unbindButton();
				}
			};
		}

		/* 0.8.102: composer state mirrors ───────────────────────────────────────
		   Card invalid / disabled, an open listbox and the sending icon used
		   CSS :has() selectors. Chromium treats :has() as a style-invalidation
		   dependency of the whole ancestor subtree: the rules below added ~6 ms
		   of UpdateLayoutTree on every menu-hover change. Mirror those states
		   onto attributes in one rAF-coalesced scan instead; CSS stays just as
		   live without a :has() selector. */
		function createComposerGlassState() {
			const CARD = ".JZLxKW_card";
			const FLAGS = ["data-ap-invalid", "data-ap-disabled", "data-ap-listbox", "data-ap-sending"];
			let disposed = false;
			let enabled = true;
			let scanTimer = 0;
			let lastScanAt = 0;
			let observer = null;

			function flag(el, name, on) {
				if (on) {
					if (el.getAttribute(name) !== "true") el.setAttribute(name, "true");
				} else if (el.hasAttribute(name)) el.removeAttribute(name);
			}
			function scan() {
				if (disposed || !enabled) return;
				for (const card of document.querySelectorAll(CARD)) {
					flag(card, "data-ap-invalid", card.querySelector('[aria-invalid="true"]') !== null);
					flag(card, "data-ap-disabled", card.querySelector('.JZLxKW_inputDisabled, [aria-disabled="true"]') !== null);
					flag(card, "data-ap-listbox", card.querySelector('[role="listbox"]') !== null);
					for (const btn of card.querySelectorAll("button.JZLxKW_primary")) {
						flag(btn, "data-ap-sending", btn.hasAttribute("data-sending") || btn.querySelector(":scope > svg > rect") !== null);
					}
				}
			}
			function clear() {
				for (const el of document.querySelectorAll(FLAGS.map((x) => "[" + x + "]").join(","))) {
					for (const name of FLAGS) el.removeAttribute(name);
				}
			}
			// 0.8.104: streaming fires the observer every few ms and scan()
			// walks the whole document (querySelectorAll(CARD) + per-card
			// queries). Coalesce to at most ~8 scans/s.
			function schedule() {
				if (disposed || !enabled || scanTimer !== 0) return;
				const wait = Math.max(0, 120 - (performance.now() - lastScanAt));
				scanTimer = setTimeout(() => {
					scanTimer = 0;
					lastScanAt = performance.now();
					scan();
				}, wait);
			}
			try {
				// 0.9.1: a mutation on the send button itself (the host swapping
				// its svg, or adding/removing data-sending) must set the mirrored
				// flag before the browser paints that frame — otherwise the
				// spinner / stop square shows for a frame before the cloud
				// appears. Scan synchronously for those records; everything else
				// keeps the 120ms coalescing.
				observer = new MutationObserver((records) => {
					for (const r of records) {
						const t = r.target;
						if (t && t.nodeType === 1 && t.closest && t.closest("button.JZLxKW_primary") !== null) { scan(); return; }
					}
					schedule();
				});
				observer.observe(document.body, {
					childList: true, subtree: true, attributes: true,
					attributeFilter: ["class", "role", "aria-invalid", "aria-disabled", "data-sending"]
				});
			} catch (_) { observer = null; }
			scan();
			return {
				setEnabled(v) {
					v = !!v;
					if (v === enabled) return;
					enabled = v;
					if (!enabled) {
						if (scanTimer !== 0) { clearTimeout(scanTimer); scanTimer = 0; }
						clear();
					} else scan();
				},
				dispose() {
					disposed = true;
					if (observer) { try { observer.disconnect(); } catch (_) {} observer = null; }
					if (scanTimer !== 0) { clearTimeout(scanTimer); scanTimer = 0; }
					clear();
				}
			};
		}

		// ── plugin body ──────────────────────────────────────────────────────
		const NS = "answer-pin";
		const inject = ["slots", "locale"];

		function apply(ctx) {
			if (typeof document === "undefined" || !document.body) return;
			// Hard singleton takeover: dispose any previous live runtime before
			// creating a new one. Never early-return on a bare boolean flag — a stale
			// flag (from a leaked or partially torn-down instance) used to either
			// block the new instance completely or coexist with a still-running one.
			const prevRuntime = window.__DSH_SCROLL_RUNTIME__ || null;
			if (prevRuntime && typeof prevRuntime.dispose === "function") {
				try { prevRuntime.dispose(); } catch (_) {}
			}
			window.__DSH_ANSWER_PIN__ = true;
			diagMeta.activeIid = DIAG_IID;
			diag("boot", { version: DIAG_TAG, mode: store().get().mode, smooth: store().get().smooth, outline: store().get().outline, href: location.href });

			// Log every scroll the plugin did NOT write (own=false). DSH pulling the
			// viewport to the tail (the A/B suspects) shows up here as own=false.
			const onDiagScroll = () => {
					if (!diagOn) return;
					const s = document.querySelector("[data-conversation-scroll]");
					if (!s) return;
					const top = s.scrollTop;
					const now = Date.now();
					if (now - diagLastScrollLog < 40) return;
					if (diagLastScrollTop !== null && Math.abs(top - diagLastScrollTop) < 2) return;
					diagLastScrollLog = now;
					const host = s.closest("[data-conversation-session]");
					diag("scroll", {
						top: Math.round(top),
						delta: diagLastScrollTop === null ? null : Math.round(top - diagLastScrollTop),
						own: now <= smootherSelfUntil,
						key: host ? host.getAttribute("data-conversation-session") : null,
						running: s.closest("[data-chat-running]") !== null || s.querySelector("[data-chat-running]") !== null,
						max: Math.round(Math.max(0, s.scrollHeight - s.clientHeight))
					});
					diagLastScrollTop = top;
			};
			try { document.addEventListener("scroll", onDiagScroll, true); } catch (_) {}
			const onDiagVisibility = () => {
					if (!diagOn) return;
					const h = document.querySelector("[data-conversation-session]");
					diag("visibility", { hidden: document.hidden, key: h ? h.getAttribute("data-conversation-session") : null });
			};
			try { document.addEventListener("visibilitychange", onDiagVisibility, true); } catch (_) {}
			syncDiagButton();
			installDiagGlobals();

			injectCss();
			setAnimVars(store().get());
			setBgTone(store().get());
			setArrowVars(store().get());
			setCapsuleVars(store().get()); setQuestionVars(store().get());
			const controller = createController(store().get());
			const outline = createOutline(store().get());
			const sidebarCapsule = createSidebarCapsule();
			const settingsCapsule = createSettingsCapsule();
			const menuCapsules = createMenuCapsules();
			const accountCapsule = createAccountCapsule();
			const guideCapsules = createGuideCapsules();
			const actionCapsules = createActionCapsules();
			const composerGlass = createComposerGlassState();
			/* 0.8.86: anime.js send button */
			const sendBtnAnime = createSendButtonAnime();
			const applyUiSkin = (cfg) => {
				const on = cfg.uiCapsule !== false;
				try {
					if (on) document.documentElement.setAttribute("data-ap-uiskin", "1");
					else document.documentElement.removeAttribute("data-ap-uiskin");
					if (cfg.focusRing === false) document.documentElement.setAttribute("data-ap-noring", "1");
					else document.documentElement.removeAttribute("data-ap-noring");
					if (cfg.focusRainbow === false) document.documentElement.setAttribute("data-ap-norainbow", "1");
					else document.documentElement.removeAttribute("data-ap-norainbow");
					if (cfg.sendIcon === "square") document.documentElement.setAttribute("data-ap-sendicon", "square");
					else document.documentElement.removeAttribute("data-ap-sendicon");
				} catch (_) {}
				sidebarCapsule.setEnabled(on);
				settingsCapsule.setEnabled(on);
				menuCapsules.setEnabled(on);
				accountCapsule.setEnabled(on);
				guideCapsules.setEnabled(on);
				actionCapsules.setEnabled(on);
				composerGlass.setEnabled(on);
			};
			applyUiSkin(store().get());
			const unsubStore = store().subscribe(() => {
				const cfg = store().get();
				setAnimVars(cfg);
				setBgTone(cfg);
				setArrowVars(cfg);
				setCapsuleVars(cfg);
				setQuestionVars(cfg);
				controller.update(cfg);
				outline.update(cfg);
				applyUiSkin(cfg);
			});

			let torn = false;
			const runtimeHandle = {
				iid: DIAG_IID,
				dispose: () => {
					if (torn) return;
					torn = true;
					const safe = (fn) => { try { fn(); } catch (_) {} };
					// Per-instance listeners/controllers always stop, even if a newer runtime already took over.
					safe(() => controller.dispose());
					safe(() => outline.dispose());
					safe(() => sidebarCapsule.dispose());
					safe(() => settingsCapsule.dispose());
					safe(() => menuCapsules.dispose());
					safe(() => accountCapsule.dispose());
					safe(() => guideCapsules.dispose());
					safe(() => actionCapsules.dispose());
					safe(() => composerGlass.dispose());
					safe(() => sendBtnAnime.dispose());
					safe(() => unsubStore());
					safe(() => document.removeEventListener("scroll", onDiagScroll, true));
					safe(() => document.removeEventListener("visibilitychange", onDiagVisibility, true));
					// Shared DOM/window globals belong to the CURRENT runtime only:
					// an old instance's late teardown must never strip the new instance's styles/flags.
					if (window.__DSH_SCROLL_RUNTIME__ === runtimeHandle) {
						safe(() => {
							const root = document.documentElement;
							root.removeAttribute("data-ap-uiskin");
							root.removeAttribute("data-ap-noring");
							root.removeAttribute("data-ap-norainbow");
							root.removeAttribute("data-ap-sendicon");
							root.style.removeProperty("--ap-move-ms");
							root.style.removeProperty("--ap-fade-ms");
							root.style.removeProperty("--ap-outline-alpha");
							root.style.removeProperty("--ap-arrow-alpha");
							root.style.removeProperty("--ap-lens-arrow");
						});
						safe(() => { const st = document.getElementById(STYLE_ID); if (st) st.remove(); });
						safe(() => { const bg = document.getElementById(BG_TONE_STYLE_ID); if (bg) bg.remove(); });
						safe(() => { const lens = document.getElementById(LENS_SVG_ID); if (lens) lens.remove(); });
						safe(() => { const db = document.getElementById("__diagExportBtn"); if (db) db.remove(); });
						safe(() => clearDiagGlobals());
					}
				}
			};
			window.__DSH_SCROLL_RUNTIME__ = runtimeHandle;
			window.__DSH_ANSWER_PIN__ = true;

			try {
				ctx.effect(() => () => {
					try {
						runtimeHandle.dispose();
					} finally {
						if (window.__DSH_SCROLL_RUNTIME__ === runtimeHandle) {
							try { delete window.__DSH_SCROLL_RUNTIME__; } catch (_) { window.__DSH_SCROLL_RUNTIME__ = null; }
							window.__DSH_ANSWER_PIN__ = false;
						}
					}
				}, "dsh-scroll-response: controller");
			} catch (_) { /* no effect scope: the observer lives with the page */ }

			// Register our own locale dictionary so the section's label thunk follows
			// the active language; the section component reads <html lang> directly.
			const locale = ctx.locale;
			try {
				ctx.effect(() => locale.register(NS, { zh: TEXT.zh, en: TEXT.en }), "dsh-scroll-response: dictionaries");
			} catch (_) { /* no effect scope: dictionaries persist with the page */ }
			const label = () => {
				try { return locale.bind(NS)("nav") || text().nav; }
				catch (_) { return text().nav; }
			};

			try {
				ctx.slots.inject("settings.section", () => ctx.slots.register({
					name: "settings.section",
					id: "answer-pin",
					order: 30,
					label,
					locale: NS
				}, AnswerPinSection));
			} catch (_) { /* a missing seat must not break the shell */ }

			try {
				ctx.slots.inject("settings.section.icon", () => ctx.slots.register({
					name: "settings.section.icon",
					id: "answer-pin"
				}, AnswerPinNavIcon));
			} catch (_) { /* the icon is optional */ }
		}

		exports.apply = apply;
		exports.inject = inject;

		// 0.8.87: __internal exports are for testing/debugging only.
		// Do not import from external code — the surface may shrink without notice.
		exports.__internal = { createStreamEngine, createController, createOutline, createSidebarCapsule, createSettingsCapsule, createMenuCapsules, createGuideCapsules, createActionCapsules, createSendButtonAnime, makeZoneCapsule, injectCss, noteOurScrollWrite, STORAGE_KEY, DEFAULTS, TEXT, formatSpeed, findArrow, pinToAnswerStart, atTail, lastTurn, answerStart, questionStart, turnFailed, loadConfig, AnswerPinSection, AnswerPinNavIcon, fiberOf, railItemFromMark, turnFromMark, questionForTurn, headingsForTurn, answerEntries, HEADING_SELECTOR, PARAGRAPH_SELECTOR };
		return module.exports;
	}
});
