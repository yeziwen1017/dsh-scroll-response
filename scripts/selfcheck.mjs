#!/usr/bin/env node
/**
 * Minimal regression self-check for dsh-scroll-response (added in 0.8.54).
 *
 * Run:  node scripts/selfcheck.mjs   (or: npm run selfcheck)
 *
 * This is a static guard, not a full test suite: it verifies the invariants
 * that the 0.8.54 review fixes rely on, so a future edit cannot silently
 * drop them, plus a `node --check` syntax pass over the browser bundle.
 * Exit code 0 = all checks passed.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { execFileSync } from "node:child_process";
import vm from "node:vm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const clientPath = join(root, "lib", "client.js");
const src = readFileSync(clientPath, "utf8");

let failed = 0;
function check(name, ok, detail) {
  if (ok) console.log("  ok   " + name);
  else { failed += 1; console.log("  FAIL " + name + (detail ? " — " + detail : "")); }
}

console.log("dsh-scroll-response selfcheck (" + pkg.version + ")");

// 1. version stamps: package.json -> BUILD -> DIAG_TAG (one source of truth)
const buildMatch = src.match(/const BUILD = "([^"]*)";/);
check("package.json version === BUILD", buildMatch && buildMatch[1] === pkg.version,
  "package " + pkg.version + " / BUILD " + (buildMatch ? buildMatch[1] : "missing"));
check("DIAG_TAG === BUILD (no hard-coded version)", /const DIAG_TAG = BUILD;/.test(src));
check("no legacy DIAG_TAG literal", !/const DIAG_TAG = "[0-9]/.test(src));

// 2. S1: arrow / scroller listeners are torn down via AbortController
check("disarmArrowHooks is defined", /function disarmArrowHooks\(\)/.test(src));
check("disarmScrollerHooks is defined", /function disarmScrollerHooks\(\)/.test(src));
check("controller dispose calls disarmArrowHooks()", /unpaintAll\(\);\s*\n\s*disarmArrowHooks\(\);/.test(src));
check("controller dispose calls disarmScrollerHooks()", /disarmArrowHooks\(\);\s*\n\s*disarmScrollerHooks\(\);/.test(src));

// 3. Session-switch position restore is delegated to DSH: the plugin's old
//    restore chain is removed entirely, not merely unreachable.
const deadSymbols = ["rememberLeaving", "armRestore", "restoreStep", "restoreTwoStage",
  "cancelRestore", "sampleSeen", "restoreTops", "readerGestureAt", "pluginLandedAt",
  "visibleAnchor", "stableVisibleAnchor", "anchorScrollTop", "floorGap"];
const foundDead = deadSymbols.filter((sym) => src.includes(sym));
check("no legacy session-restore chain in bundle", foundDead.length === 0, foundDead.join(", "));
check("pin mode and DSH-default mode are explicit modes", src.includes('modeOff: "DSH默认"') && src.includes('modeOff: "DSH default"'));
check("stream engine mode=off exits without writing scrollTop", /if \(!cfg\.enabled \|\| cfg\.mode === "off"\) \{\s*stopAllMotion\(\);\s*return;\s*\}/.test(src));

// 3c. answerStart lands on the FINAL response row (not first intermediate reply) and
// never measures rows hidden inside a collapsed [data-step-process-body] container.
check("answerStart picks LAST response row",
  /responses\[responses\.length - 1\] \?\? rows\[rows\.length - 1\]/.test(src)
    && !/rows\.find\(\(row\) => row\.getAttribute\("data-chat-group-part"\) === "response"\)/.test(src));
const animFnSrc = (src.match(/function animateScroll\([\s\S]*?\n\t\t\}/) || [""])[0];
const animRelCount = (animFnSrc.match(/releaseHostPreserving\(/g) || []).length;
check("releaseHostPreserving defined and called at start and end of animateScroll",
  src.includes("function releaseHostPreserving(node, force)") && src.includes("lastPinTarget") && animRelCount >= 2);
check("rowHiddenInGroup excludes data-step-process-body",
  /function rowHiddenInGroup\(row\)\s*\{[\s\S]{0,200}data-step-process-body/.test(src));
check("anchor lookups skip rows hidden in groups", (src.match(/rowHiddenInGroup\(row\)/g) || []).length >= 3);

// 4. M4: teardown isolated, guard reset in finally
check("cleanup resets __DSH_ANSWER_PIN__ only for current runtime owner",
  /if \(window\.__DSH_SCROLL_RUNTIME__ === runtimeHandle\) \{[\s\S]{0,180}window\.__DSH_ANSWER_PIN__ = false;/.test(src));
check("apply() hard-disposes previous runtime before boot (no boolean early-return)",
  /const prevRuntime = window\.__DSH_SCROLL_RUNTIME__/.test(src) && /prevRuntime\.dispose\(\)/.test(src) && !src.includes("if (window.__DSH_ANSWER_PIN__) return;"));
check("engine and controller carry window-shared generation self-dispose guards",
  src.includes("myEngineGen !== window.__DSH_STREAM_ENGINE_GEN__") && src.includes("myCtrlGen !== window.__DSH_CTRL_GEN__"));
check("diag sequence/clock shared on window meta with per-record instance id",
  src.includes('window[DIAG_META_KEY]') && src.includes('iid: DIAG_IID'));
check("cleanup isolates teardown steps with safe()", /const safe = \(fn\) => \{ try \{ fn\(\); \} catch \(_\) \{\} \};/.test(src));

// 5. M3: zone capsule refresh compares border-radius / corner-shape too
check("zone capsule caches shapeBr/shapeCs", /let shapeBr = "", shapeCs = "";/.test(src));
check("refresh early-return compares br/cs", /\(t\.br \|\| ""\) === shapeBr && \(t\.cs \|\| ""\) === shapeCs/.test(src));

// 6. L1: press feedback has a dispose hook and all three creators call it
check("makeCapsulePress returns dispose", /return \{ press, dispose \};/.test(src));
const pressDisposeCalls = (src.match(/pressFx\.dispose\(\)/g) || []).length;
check("pressFx.dispose() called in 3 places", pressDisposeCalls >= 3, "found " + pressDisposeCalls);

// 7. L2: diag globals install/clear helpers
check("installDiagGlobals / clearDiagGlobals defined", /function installDiagGlobals\(\)/.test(src) && /function clearDiagGlobals\(\)/.test(src));
check("apply calls installDiagGlobals()", /syncDiagButton\(\);\s*\n\s*installDiagGlobals\(\);/.test(src));
check("dispose calls clearDiagGlobals()", /safe\(\(\) => clearDiagGlobals\(\)\);/.test(src));

// 8. L3: segmented control exposes radio semantics
check("Seg uses role radiogroup/radio + aria-checked", /role: "radiogroup"/.test(src) && /role: "radio"/.test(src) && /"aria-checked": option\.value === value \? "true" : "false"/.test(src));

// 8b. menu/listbox glass capsule follows DSH keyboard selection (aria-activedescendant,
// aria-selected, aria-current, optionActive/_active class), not just pointer hover.
check("menu capsule keyboard selection sync (0.9.11)",
  /function markedItem\(z\)/.test(src) &&
  /"aria-selected", "aria-current", "data-active", "aria-activedescendant", "class"/.test(src) &&
  /z\.marked = marked/.test(src) &&
  /z\.mo\.observe\(menu, \{ attributes: true, subtree: true/.test(src) &&
  /z\.mo\.disconnect\(\)/.test(src));

// 8c. 0.9.15: the glass capsule sits on the host-selected item (the first item)
// the moment a menu opens, exactly like stock DSH, and the 0.9.14 CSS hides
// the stock highlight from the first frame so there is no flash. A capsule
// faded out by the pointer only comes back on a list-navigation key (reshow).
check("menu capsule on the host-selected first item from open (0.9.15)",
  /marked: null, reshow: false, cap: makeZoneCapsule/.test(src) &&
  !/armed: false/.test(src) &&
  !/if \(!z\.armed\) continue;/.test(src) &&
  /if \(marked === z\.marked\) \{\s*\n\s*if \(z\.cap\.shown\(\)\) continue;\s*\n\s*if \(!z\.reshow\) continue;/.test(src) &&
  /const firstShow = z\.marked === null;/.test(src) &&
  /if \(firstShow\) z\.cap\.appearAt\(marked\); else z\.cap\.moveTo\(marked\);/.test(src) &&
  /z\.reshow = false;/.test(src) &&
  /for \(const z of zones\.values\(\)\) \{ if \(z\.menu\.isConnected\) z\.reshow = true; \}/.test(src) &&
  /document\.addEventListener\("keydown", onKeyDown, true\)/.test(src) &&
  /document\.removeEventListener\("keydown", onKeyDown, true\)/.test(src) &&
  !/pointerItem\(/.test(src));

// 8d. 0.9.13: typing to filter the list ('@a', '/cmd') must not arm the capsule.
// Only list-navigation keys do; Enter / Escape / Tab / text keys never pop it.
// 8e. 0.9.14: with the capsule hidden at open, DSH's native active-item
// background showed for one frame before the zone tagged the items. It must
// be hidden by CSS from the first frame, for every menu/listbox option.
check("menu stock highlight hidden from the first frame (0.9.14)",
  /html\[data-ap-uiskin\] :is\(\[role="listbox"\],\[role="menu"\]\) :is\(\[role="option"\],\[role="menuitem"\],\[role="menuitemradio"\],\[role="menuitemcheckbox"\],button,a\[href\]\):is\(:hover,:focus-visible,\[aria-selected="true"\],\[aria-current="true"\],\[class\*="_active"\],\[class\*="optionActive"\]\)\{\s*\n\s*background-color:transparent!important;/.test(src));

check("menu capsule arms on navigation keys only (0.9.13)",
  /const NAV_KEYS = \{ ArrowDown: 1, ArrowUp: 1, Home: 1, End: 1, PageUp: 1, PageDown: 1 \};/.test(src) &&
  /if \(!e \|\| !NAV_KEYS\[e\.key\]\) return;/.test(src) &&
  /const onKeyDown = \(e\) => \{/.test(src));

// 9. createController state variables must all be declared.
const ctrlMarker = "function createController(cfg) {";
const ctrlEndMarker = "// ── turn-rail heading outline";
const ctrlStartIdx = src.indexOf(ctrlMarker);
const ctrlEndIdx = src.indexOf(ctrlEndMarker, ctrlStartIdx);
const ctrlSrc = ctrlStartIdx >= 0 && ctrlEndIdx > ctrlStartIdx ? src.slice(ctrlStartIdx, ctrlEndIdx) : "";
check("createController slice found", ctrlSrc.length > 2000);
const ctrlDecl = new Set([...ctrlSrc.matchAll(/\b(?:let|const|var)\s+([A-Za-z_$][\w$]*)/g)].map((m) => m[1]));
const outerDecl = new Set([...src.matchAll(/\b(?:let|const|var)\s+(currentController|diagLastHoldLog|dropCompensation|sessionKey)\b/g)].map((m) => m[1]));
const ctrlAssign = new Set([...ctrlSrc.matchAll(/^\s*([A-Za-z_$][\w$]*)\s*=(?!=)/gm)].map((m) => m[1]));
const undeclared = [...ctrlAssign].filter((n) => !ctrlDecl.has(n) && !outerDecl.has(n));
check("createController has no undeclared assignment targets", undeclared.length === 0, undeclared.join(", "));
check("createController declares sessionKey", /let sessionKey = null;/.test(ctrlSrc));

// 9b. Stream engine invariants: DSH owns scrollTop during smooth follow (no trap,
//     no bottom room padding), visual cushion capped & counter-translates running
//     status bar, fold/sidebar cooldowns, quintic pin return independent of smooth.
const engStart = src.indexOf("function createStreamEngine(host) {");
const engSrc = engStart >= 0 && ctrlStartIdx > engStart ? src.slice(engStart, ctrlStartIdx) : "";
check("stream engine slice found", engSrc.length > 2000);
check("stream engine uses quintic ease curve for pin glide", src.includes("t * t * t * (t * (t * 6 - 15) + 10)"));
check("stream engine never monkey-patches scrollTop or adds bottom room padding",
  !/Object\.defineProperty\s*\(/.test(engSrc)
    && !/prototype\.scrollTop/.test(engSrc)
    && !/paddingBottom|naturalFloor|installTrap|uninstallTrap/.test(engSrc));
check("stream engine smooth follow uses visual transform cushion with running-bar counter transform",
  engSrc.includes("flow.animate(") && engSrc.includes("runEl.animate(") && engSrc.includes('flow.style.transform'));
check("stream engine hands sidebar width changes and fold interactions to DSH",
  engSrc.includes("bound.clientWidth") && src.includes("function isFoldMotionActive(s)") && src.includes("data-input-fold"));
const sGlideIdx = engSrc.indexOf("function startEndGlide(cfg) {");
const sGlideEnd = sGlideIdx >= 0 ? engSrc.indexOf("\n\t\t\tfunction ", sGlideIdx + 10) : -1;
const sGlideSrc = sGlideIdx >= 0 && sGlideEnd > sGlideIdx ? engSrc.slice(sGlideIdx, sGlideEnd) : "";
check("pin landing target uses pinTargetFor and does not depend on cfg.smooth",
  sGlideSrc.includes("pinTargetFor(bound, cfg)") && !sGlideSrc.includes("cfg.smooth"));
check("synthetic/untrusted events ignored by gesture listeners", /event\.isTrusted === false/.test(engSrc));

// 9c. Behavioral smoke tests over createStreamEngine with a mock DOM scroller.
let behavioralPassed = true;
let behavioralDetail = "";
try {
  const behavioralResult = runStreamEngineBehavioralTests();
  for (const r of behavioralResult.results) check("behavior: " + r.name, r.ok, r.detail);
} catch (err) {
  check("stream engine behavioral suite runs", false, String(err && err.stack || err).split("\n")[0]);
}

function runStreamEngineBehavioralTests() {
  let now = 0;
  const rafQueue = [];
  const timers = [];
  let nextTimerId = 1;
  class FakeAbortController {
    constructor() { this.signal = { aborted: false, listeners: [] }; }
    abort() { this.signal.aborted = true; for (const l of this.signal.listeners) l(); }
  }
  const roInstances = [];
  const moInstances = [];
  class FakeResizeObserver {
    constructor(cb) { this.cb = cb; this.targets = []; roInstances.push(this); }
    observe(t) { this.targets.push(t); }
    disconnect() { this.targets = []; }
    fire() { this.cb([]); }
  }
  const allRows = [];
  const scrollEvents = [];
  function makeRow(docTop, height, attrs) {
    const row = {
      docTop, _height: height, attrs,
      getAttribute: (k) => (k in attrs ? attrs[k] : null),
      hasAttribute: (k) => k in attrs,
      closest: () => null,
      getBoundingClientRect: () => ({ top: row.docTop - sObj._top, bottom: row.docTop - sObj._top + row._height, height: row._height, width: 800, left: 0, right: 800 })
    };
    return row;
  }
  function matchesSimple(el, sel) {
    if (sel === '[data-chat-flow-kind="assistant-step"]') return el.attrs["data-chat-flow-kind"] === "assistant-step";
    if (sel === '[data-chat-flow-kind="user"]') return el.attrs["data-chat-flow-kind"] === "user";
    if (sel === '[data-chat-flow-kind="turn-error"]') return el.attrs["data-chat-flow-kind"] === "turn-error";
    return false;
  }
  let foldMotionFlag = false;
  const runningEl = { style: { transform: "", willChange: "" }, hasAttribute: () => false };
  const foldMotionEl = { hasAttribute: () => true, style: {} };
  const flow = {
    style: { transform: "", willChange: "" },
    hasAttribute: () => false,
    querySelector: (sel) => (sel === "[data-chat-running]" ? (sObj.hasRunning ? runningEl : null) : null),
    getBoundingClientRect: () => ({ top: 100 - sObj._top, bottom: sObj.scrollHeight - sObj._top, height: sObj.scrollHeight - 100, width: 800, left: 0, right: 800 })
  };
  const followMarker = { contains: (n) => n === flow || n === sObj };
  let followFlag = true;
  const sObj = {
    _top: 2400, scrollHeight: 3000, clientHeight: 600, clientWidth: 993, listeners: {}, writes: 0, hasRunning: true,
    get scrollTop() { return this._top; },
    set scrollTop(v) { this.writes++; this._top = v; scrollEvents.push(v); },
    externalScrollTo(v) { this._top = v; scrollEvents.push(v); },
    getBoundingClientRect: () => ({ top: 0, bottom: 600, height: 600, width: 800, left: 0, right: 800 }),
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); },
    removeEventListener() {},
    hasAttribute: () => false,
    closest(sel) {
      if (sel === "[data-conversation-session]") return { getAttribute: () => "sess-A" };
      if (sel === "[data-chat-following-tail]") return followFlag ? followMarker : null;
      return null;
    },
    querySelector(sel) {
      if (sel === "[data-chat-flow]") return flow;
      if (sel === "[data-chat-running]") return this.hasRunning ? runningEl : null;
      if (sel === "[data-chat-motion]" || sel === "[data-input-fold]") return foldMotionFlag ? foldMotionEl : null;
      return null;
    },
    querySelectorAll(sel) {
      if (sel === "[data-input-fold]" || sel === "[data-chat-motion]") return foldMotionFlag ? [foldMotionEl] : [];
      if (sel === "[data-chat-motion]:not([data-chat-motion=''])" || sel === "[data-chat-motion]:not([data-chat-motion=\"\"])") return foldMotionFlag ? [foldMotionEl] : [];
      if (sel === "[data-chat-turn]") return allRows.filter((r) => "data-chat-turn" in r.attrs && !r.hasAttribute("hidden"));
      return allRows.filter((r) => matchesSimple(r, sel) && !r.hasAttribute("hidden"));
    }
  };
  const qRow = makeRow(1200, 40, { "data-chat-turn": "1", "data-chat-flow-kind": "user" });
  const aRow = makeRow(1240, 1800, { "data-chat-turn": "1", "data-chat-flow-kind": "assistant-step", "data-chat-group-part": "response" });
  allRows.push(qRow, aRow);
  let loadedExports = null;
  const sandbox = {
    window: {
      __ModuleLoader__: { load(def) { loadedExports = def.factory(() => ({})); } },
      matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
      addEventListener() {}, removeEventListener() {}, devicePixelRatio: 1
    },
    document: { addEventListener() {}, removeEventListener() {}, querySelector: () => sObj, body: {}, activeElement: null },
    performance: { now: () => now },
    requestAnimationFrame: (cb) => { rafQueue.push(cb); return cb; },
    cancelAnimationFrame(id) { const i = rafQueue.indexOf(id); if (i >= 0) rafQueue.splice(i, 1); },
    setTimeout: (fn, ms) => { const id = nextTimerId++; timers.push({ id, at: now + (ms || 0), fn }); return id; },
    clearTimeout: (id) => { const i = timers.findIndex((t) => t.id === id); if (i >= 0) timers.splice(i, 1); },
    getComputedStyle: () => ({ paddingBottom: "16px" }),
    AbortController: FakeAbortController,
    ResizeObserver: FakeResizeObserver,
    MutationObserver: (() => { class FakeMO { constructor(cb) { this.cb = cb; moInstances.push(this); } observe() {} disconnect() { this.cb = null; } } return FakeMO; })(),
    console, Math, JSON, Number, Set, Map, Array, Object, String, Boolean, Promise, Error, isNaN, parseInt, parseFloat, Number
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox);
  const { createStreamEngine, DEFAULTS } = loadedExports.__internal;

  function step(ms) {
    const end = now + ms;
    while (now < end - 0.01) {
      now += Math.min(16.7, end - now);
      for (const t of timers.filter((t) => t.at <= now).sort((a, b) => a.at - b.at)) {
        const i = timers.indexOf(t); if (i >= 0) timers.splice(i, 1);
        t.fn();
      }
      const cbs = rafQueue.splice(0, rafQueue.length);
      for (const cb of cbs) if (typeof cb === "function") cb(now);
      if (scrollEvents.length) {
        scrollEvents.length = 0;
        for (const fn of (sObj.listeners.scroll || [])) fn({ isTrusted: true });
      }
    }
  }
  function fire(type, ev) {
    for (const fn of (sObj.listeners[type] || [])) fn(ev);
  }
  function nativeBurst(px, steps, intervalMs) {
    for (let k = 0; k < steps; k++) {
      sObj.scrollHeight += px; aRow._height += px;
      sObj.externalScrollTo(sObj.scrollHeight - sObj.clientHeight);
      step(intervalMs);
    }
  }
  function flowTy() {
    const m = /translateY\(([-\d.]+)px\)/.exec(flow.style.transform || "");
    return m ? parseFloat(m[1]) : 0;
  }
  function runTy() {
    const m = /translateY\(([-\d.]+)px\)/.exec(runningEl.style.transform || "");
    return m ? parseFloat(m[1]) : 0;
  }

  let cfg = { ...DEFAULTS };
  let running = false, detached = false, turnKey = "sess-A:1";
  const host = {
    getConfig: () => cfg,
    isRunning: () => running,
    isDetached: () => detached,
    clearDetached: () => { detached = false; },
    isSwitching: () => false,
    markDetached: () => { detached = true; }
  };
  const engine = createStreamEngine(host);
  engine.attach(sObj);
  sObj._top = sObj.scrollHeight - sObj.clientHeight;
  step(350); // pass attach quiet window
  const results = [];
  const push = (name, ok, detail) => results.push({ name, ok: !!ok, detail });

  // 1. DSH default (mode=off) does zero writes and zero transforms.
  cfg = { ...cfg, enabled: true, mode: "off", smooth: true, target: "answer" };
  running = true; detached = false;
  sObj.externalScrollTo(sObj.scrollHeight - sObj.clientHeight);
  step(350);
  const wOff0 = sObj.writes;
  nativeBurst(40, 8, 35);
  running = false; engine.onTurnEnd(); step(500);
  push("mode=off (DSH default) writes nothing and applies no transforms",
    sObj.writes === wOff0 && flow.style.transform === "" && runningEl.style.transform === "",
    "writes=" + (sObj.writes - wOff0) + " flowT=" + flow.style.transform);

  // 2. Pin + smooth streaming follow: zero scrollTop writes, visual cushion on flow,
  //    running bar counter-translated (stays fixed), cushion capped within safe band.
  cfg = { ...cfg, enabled: true, mode: "pin", smooth: true, smoothMs: 200, target: "answer" };
  sObj.scrollHeight = 3000; aRow._height = 1800;
  sObj.externalScrollTo(sObj.scrollHeight - sObj.clientHeight);
  running = true; detached = false; followFlag = true;
  engine.handoffStop(); engine.evaluate(); step(900); // let handoffStop cooldown expire
  const wFollow0 = sObj.writes;
  let sawCushion = false, maxAbsTy = 0, maxPairErr = 0;
  for (let k = 0; k < 20; k++) {
    sObj.scrollHeight += 22; aRow._height += 22;
    sObj.externalScrollTo(sObj.scrollHeight - sObj.clientHeight);
    step(14);
    const f = flowTy(), r = runTy();
    sawCushion = sawCushion || f > 0.5;
    maxAbsTy = Math.max(maxAbsTy, Math.abs(f));
    maxPairErr = Math.max(maxPairErr, Math.abs(f + r));
    step(16);
  }
  push("pin smooth follow leaves scrollTop to DSH and cushions visually with fixed running bar",
    sObj.writes === wFollow0 && sawCushion && maxAbsTy <= 30 && maxPairErr < 0.2,
    "extraWrites=" + (sObj.writes - wFollow0) + " sawCushion=" + sawCushion + " maxTy=" + maxAbsTy.toFixed(1) + " pairErr=" + maxPairErr.toFixed(3));

  // 2b. A structural insertion's DSH tail jump is absorbed by the cushion (the
  //     boosted ceiling lets the whole delta glide), then it settles back to 0 and
  //     text growth keeps cushioning within the normal safe band.
  const wStruct0 = sObj.writes;
  const structNode = { nodeType: 1, matches: (sel) => String(sel).indexOf("data-chat-flow-kind") >= 0, querySelector: () => null };
  for (const mo of moInstances) if (typeof mo.cb === "function") mo.cb([{ type: "childList", addedNodes: [structNode], removedNodes: [] }]);
  sObj.scrollHeight += 45; aRow._height += 45;
  sObj.externalScrollTo(sObj.scrollHeight - sObj.clientHeight);
  step(14);
  const structTy = flowTy();
  push("structural insert jump is cushioned smoothly (boosted ceiling), not snapped",
    structTy > 1 && structTy <= 320 && sObj.writes === wStruct0,
    "structTy=" + structTy.toFixed(1) + " writes=" + (sObj.writes - wStruct0));
  step(700); // boost window + decay finished
  const structSettled = flowTy();
  sObj.scrollHeight += 22; aRow._height += 22;
  sObj.externalScrollTo(sObj.scrollHeight - sObj.clientHeight);
  step(14);
  const textTy = flowTy();
  push("after structural glide settles, text growth cushions within the normal band",
    structSettled === 0 && textTy > 0.5 && textTy <= 30 && sObj.writes === wStruct0,
    "settled=" + structSettled + " textTy=" + textTy.toFixed(1) + " writes=" + (sObj.writes - wStruct0));

  // 2c. A bigger structural jump (new answer row after thinking) is cushioned
  //     within the boosted ceiling too; a plain large jump outside the window is left to DSH.
  step(900);
  const wBig0 = sObj.writes;
  for (const mo of moInstances) if (typeof mo.cb === "function") mo.cb([{ type: "childList", addedNodes: [structNode], removedNodes: [] }]);
  sObj.scrollHeight += 280; aRow._height += 280;
  sObj.externalScrollTo(sObj.scrollHeight - sObj.clientHeight);
  step(14);
  const bigTy = flowTy();
  push("big structural jump is cushioned within the boosted ceiling",
    bigTy > 1 && bigTy <= 360 && sObj.writes === wBig0,
    "bigTy=" + bigTy.toFixed(1) + " writes=" + (sObj.writes - wBig0));
  step(1200);
  sObj.scrollHeight += 280; aRow._height += 280;
  sObj.externalScrollTo(sObj.scrollHeight - sObj.clientHeight);
  step(14);
  const plainTy = flowTy();
  push("plain large jump outside a structural window stays native (no cushion)",
    plainTy === 0 && sObj.writes === wBig0,
    "plainTy=" + plainTy + " writes=" + (sObj.writes - wBig0));

  // 3. Sidebar width change immediately drops cushion and keeps hands off during rewrap.
  sObj.clientWidth = 1217;
  for (const ro of roInstances) if (ro.targets.includes(sObj)) ro.fire();
  const rightAfterResize = flow.style.transform;
  sObj.scrollHeight += 60; sObj.externalScrollTo(sObj.scrollHeight - sObj.clientHeight);
  step(120);
  push("sidebar width change clears transform immediately and leaves reflow to DSH",
    rightAfterResize === "" && flow.style.transform === "" && sObj._top === sObj.scrollHeight - sObj.clientHeight,
    "afterResize=" + JSON.stringify(rightAfterResize) + " flowT=" + JSON.stringify(flow.style.transform));
  step(650); // cooldown ends

  // 4. Fold interaction (pointerdown inside chat) clears transform and yields to DSH.
  nativeBurst(20, 3, 20);
  fire("pointerdown", { isTrusted: true, target: null });
  const afterPtr = flow.style.transform;
  sObj.externalScrollTo(sObj._top - 150); // fold anchor adjustment by DSH
  const userFoldTop = sObj._top;
  const wFold0 = sObj.writes;
  step(300);
  push("fold click inside chat yields immediately with zero auto-scroll writes",
    afterPtr === "" && flow.style.transform === "" && detached && sObj.writes === wFold0 && Math.abs(sObj._top - userFoldTop) < 2,
    "afterPtr=" + JSON.stringify(afterPtr) + " top=" + sObj._top.toFixed(1) + " userFoldTop=" + userFoldTop + " detached=" + detached);

  // 5. Reader returns to bottom -> re-arms; end of turn glides back to answer start.
  detached = false; // simulate returning to tail -> controller/engine clearDetached via atTail onScroll
  sObj.externalScrollTo(sObj.scrollHeight - sObj.clientHeight);
  engine.evaluate();
  step(300); // let residual decay and run end
  step(1200); // ensure follow residual fully cleared before measuring pin
  running = false;
  engine.onTurnEnd();
  step(650); // glide (~300ms) has landed, guard still active
  const pinnedTop = sObj._top;
  const cleanAfterPin = flow.style.transform === "" && runningEl.style.transform === "";
  // Simulate DSH late follow bounce pulling downward toward bottom -> guard corrects upward.
  sObj.externalScrollTo(pinnedTop + 45);
  step(320);
  const bouncedBack = Math.abs(sObj._top - 1232) < 3;
  step(800); // let guard expire cleanly
  push("pin end-of-turn glides to answer start, cleans transform, and guards against bounce",
    Math.abs(pinnedTop - 1232) < 1 && cleanAfterPin && bouncedBack,
    "cleanFlag=" + cleanAfterPin + " bounce=" + bouncedBack + " top=" + pinnedTop.toFixed(6) + " flowT=" + JSON.stringify(flow.style.transform) + " runT=" + JSON.stringify(runningEl.style.transform) + " guardTop=" + sObj._top.toFixed(2));

  // 6. Pin return independent of smooth=false.
  running = true; detached = false; followFlag = true;
  cfg = { ...cfg, mode: "pin", smooth: false, target: "question" };
  sObj.externalScrollTo(sObj.scrollHeight - sObj.clientHeight);
  engine.evaluate(); step(800);
  running = false; engine.onTurnEnd(); step(1500);
  push("pin return works with smooth=false (lands on question start)",
    Math.abs(sObj._top - (qRow.docTop - 8)) < 1, "top=" + sObj._top.toFixed(2) + " expected " + (qRow.docTop - 8));

  // 7. Failed turn settles to natural bottom above composer instead of pinning to question.
  const errRow = makeRow(2780, 90, { "data-chat-turn": "1", "data-chat-flow-kind": "turn-error" });
  allRows.push(errRow);
  running = true; detached = false; cfg = { ...cfg, target: "question" };
  engine.evaluate(); step(500);
  running = false; engine.onTurnEnd(); step(1500);
  const naturalMax = sObj.scrollHeight - sObj.clientHeight;
  push("failed turn settles to natural tail above composer",
    Math.abs(sObj._top - naturalMax) < 1, "top=" + sObj._top.toFixed(2) + " naturalMax=" + naturalMax);
  allRows.pop(); // remove error row

  // 8. Idle attach never runs an unsolicited pin.
  const wIdle0 = sObj.writes, idleTopBefore = sObj._top;
  const idleEng = createStreamEngine({ ...host, isRunning: () => false });
  idleEng.attach(sObj);
  idleEng.evaluate();
  step(1000);
  push("idle session attach performs no unsolicited endPin",
    sObj.writes === wIdle0 && sObj._top === idleTopBefore && flow.style.transform === "", "deltaW=" + (sObj.writes - wIdle0));
  idleEng.dispose();

  // 9. Qianwen holds anchor during stream, yields on user gesture, stays put at end.
  sObj.scrollHeight = 3000; aRow._height = 1800; sObj.externalScrollTo(2400);
  qRow.docTop = 1200; aRow.docTop = 1240; qRow.attrs["data-chat-turn"] = "2"; aRow.attrs["data-chat-turn"] = "2";
  running = true; detached = false;
  cfg = { ...cfg, mode: "qianwen", smooth: true, target: "answer" };
  const qwEng = createStreamEngine(host);
  qwEng.attach(sObj);
  step(350);
  qwEng.evaluate();
  step(1600);
  const heldTop = sObj._top;
  sObj.scrollHeight += 400; aRow._height += 400;
  sObj.externalScrollTo(sObj.scrollHeight - sObj.clientHeight);
  step(700);
  const heldAfterGrow = Math.abs(sObj._top - 1232) < 3;
  running = false; qwEng.onTurnEnd(); step(500);
  const endStayed = Math.abs(sObj._top - 1232) < 3;
  // User scrolls up -> detaches and stops holding.
  running = true; detached = false; turnKey = "sess-A:3";
  qwEng.resetTurn(); qwEng.evaluate(); step(1000);
  fire("wheel", { isTrusted: true, deltaY: -300, target: null });
  sObj.externalScrollTo(sObj._top - 260);
  const userPos = sObj._top;
  step(600);
  push("qianwen holds anchor during stream, stays on end, yields to user scroll without re-yank",
    Math.abs(heldTop - 1232) < 2 && heldAfterGrow && endStayed && detached && Math.abs(sObj._top - userPos) < 2,
    "held=" + heldTop.toFixed(1) + " afterGrow=" + heldAfterGrow + " endStayed=" + endStayed + " detached=" + detached + " endUser=" + sObj._top.toFixed(1) + " userPos=" + userPos.toFixed(1));
  qwEng.dispose();

  // 10. Null attach safe + older instance self-disposes.
  let nullOk = true;
  try { engine.attach(null); engine.evaluate(); engine.detach(); } catch (_) { nullOk = false; }
  const newer = createStreamEngine(host);
  sObj.writes = 0;
  engine.attach(sObj);
  sObj.externalScrollTo(sObj.scrollHeight - sObj.clientHeight);
  sObj.scrollHeight += 80; sObj.externalScrollTo(sObj.scrollHeight - sObj.clientHeight);
  step(200);
  push("attach(null) is safe and stale engine from older generation writes nothing",
    nullOk && sObj.writes === 0, "nullOk=" + nullOk + " writes=" + sObj.writes);
  newer.dispose();

  engine.dispose();
  return { results };
}

// 10. syntax pass (node --check)
try {
  execFileSync(process.execPath, ["--check", clientPath], { stdio: "pipe", env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" } });
  check("node --check lib/client.js", true);
} catch (err) {
  check("node --check lib/client.js", false, String(err.stderr || err.message).split("\n")[0]);
}

console.log(failed === 0 ? "all checks passed" : failed + " check(s) failed");
process.exit(failed === 0 ? 0 : 1);
