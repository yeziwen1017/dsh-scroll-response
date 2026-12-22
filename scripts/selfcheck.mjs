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

// 3. M1: leaving pin mode cancels a two-stage restore and the tick guard follows pin only
const modeBlockStart = src.indexOf("} else if (modeChanged) {");
check("modeChanged calls cancelRestore()", modeBlockStart >= 0 && src.slice(modeBlockStart, modeBlockStart + 900).includes("cancelRestore();"));
check("two-stage tick guard requires pin mode", /current\.mode !== "pin"/.test(src));

// 4. M4: teardown isolated, guard reset in finally
check("cleanup has finally reset of __DSH_ANSWER_PIN__", /finally \{\s*\n\s*window\.__DSH_ANSWER_PIN__ = false;/.test(src));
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

// 9. syntax pass (node --check)
try {
  execFileSync(process.execPath, ["--check", clientPath], { stdio: "pipe" });
  check("node --check lib/client.js", true);
} catch (err) {
  check("node --check lib/client.js", false, String(err.stderr || err.message).split("\n")[0]);
}

console.log(failed === 0 ? "all checks passed" : failed + " check(s) failed");
process.exit(failed === 0 ? 0 : 1);
