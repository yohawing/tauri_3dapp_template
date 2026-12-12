#!/usr/bin/env node
/*
 * Design-system conformance audit (runtime) for apps built on this template.
 *
 *   node scripts/ds-audit.mjs --config <file> [--url <base>] [--out <dir>]
 *                             [--only <scenario>] [--sanity] [--strict]
 *
 * Opens each scenario of the config in Chromium (Playwright), runs its steps,
 * takes a screenshot and runs src/design/dsAudit.ts in the page. The module is
 * served by this script (page.route on <base>/__ds-audit/*, TypeScript types
 * stripped), so the audited app needs no change and its Vite config is not
 * involved. Expected token values come from this checkout's
 * src/styles/tokens.css.
 *
 * --sanity injects one known violation per check after the screenshot (an
 * off-palette, off-stack, 15px, 5px-radius swatch, a 25px button with an
 * app-origin rule, a loose form input, an overridden token) and fails the run
 * when any check misses its violation: it proves the instrument can fail.
 *
 * It is a measuring instrument: exit 0 unless the tool itself failed (or
 * --strict and something was flagged, or --sanity and a check missed).
 */

import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import * as nodeModule from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(SCRIPT_DIR, "..");
const DESIGN_DIR = join(REPO, "src", "design");
const TOKENS_CSS = join(REPO, "src", "styles", "tokens.css");

// ---------------------------------------------------------------- arguments

function parseArgs(argv) {
  const args = { strict: false, sanity: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => {
      const value = argv[i + 1];
      if (value === undefined) throw new Error(`${arg} needs a value`);
      i += 1;
      return value;
    };
    if (arg === "--config") args.config = next();
    else if (arg === "--url") args.url = next();
    else if (arg === "--out") args.out = next();
    else if (arg === "--only") args.only = next();
    else if (arg === "--strict") args.strict = true;
    else if (arg === "--sanity") args.sanity = true;
    else if (arg === "--help" || arg === "-h") args.help = true;
    else throw new Error(`unknown argument ${arg}`);
  }
  return args;
}

const USAGE = "usage: node scripts/ds-audit.mjs --config <file> [--url <base>] [--out <dir>] [--only <scenario>] [--sanity] [--strict]";

// ---------------------------------------------------------------- config

function loadConfig(path) {
  const config = JSON.parse(readFileSync(path, "utf8"));
  const problems = [];
  if (!config.app || typeof config.app !== "string") problems.push("\"app\" (string) is required");
  if (!Array.isArray(config.scenarios) || config.scenarios.length === 0) problems.push("\"scenarios\" must be a non-empty array");
  for (const [index, entry] of (config.ignore ?? []).entries()) {
    if (!entry || typeof entry.selector !== "string" || !entry.selector.trim()) problems.push(`ignore[${index}] has no selector`);
    if (!entry || typeof entry.reason !== "string" || !entry.reason.trim()) problems.push(`ignore[${index}] (${entry?.selector ?? "?"}) has no reason; every ignore entry needs one`);
  }
  for (const [index, scenario] of (config.scenarios ?? []).entries()) {
    if (!scenario.name) problems.push(`scenarios[${index}] has no name`);
    if (scenario.lang && !["ja", "en"].includes(scenario.lang)) problems.push(`scenarios[${index}].lang must be "ja" or "en"`);
  }
  if (problems.length > 0) throw new Error(`invalid config ${path}:\n  - ${problems.join("\n  - ")}`);
  return config;
}

// ---------------------------------------------------------------- playwright

function loadPlaywright(configPath) {
  const bases = [join(process.cwd(), "noop.js"), join(dirname(configPath), "noop.js"), join(SCRIPT_DIR, "noop.js")];
  for (const base of bases) {
    const require = createRequire(base);
    for (const name of ["playwright", "@playwright/test"]) {
      try {
        const module = require(name);
        if (module?.chromium) return { chromium: module.chromium, from: require.resolve(name) };
      } catch {
        // try the next one
      }
    }
  }
  throw new Error(
    "Playwright not found. Install `playwright` or `@playwright/test` in the current directory, "
      + "next to the config, or in this checkout (npm i -D playwright; npx playwright install chromium).",
  );
}

// ---------------------------------------------------------------- module serving

let transpiler;
function toJavaScript(source, fileName) {
  if (typeof nodeModule.stripTypeScriptTypes === "function") {
    try {
      const warn = process.emitWarning;
      process.emitWarning = () => {};
      try {
        return nodeModule.stripTypeScriptTypes(source, { mode: "strip" });
      } finally {
        process.emitWarning = warn;
      }
    } catch {
      // fall through to the TypeScript compiler
    }
  }
  if (transpiler === undefined) {
    try {
      transpiler = createRequire(join(SCRIPT_DIR, "noop.js"))("typescript");
    } catch {
      transpiler = null;
    }
  }
  if (!transpiler) throw new Error(`cannot turn ${fileName} into JavaScript: node:module stripTypeScriptTypes failed and typescript is not installed`);
  return transpiler.transpileModule(source, {
    fileName,
    compilerOptions: { module: transpiler.ModuleKind.ESNext, target: transpiler.ScriptTarget.ES2022, verbatimModuleSyntax: false },
  }).outputText;
}

/** src/design/<name>.ts as browser JS; relative imports point back at /__ds-audit/. */
function designModule(name) {
  const base = name.replace(/\.(?:ts|js)$/, "");
  if (!/^[\w-]+$/.test(base)) return null;
  const file = join(DESIGN_DIR, `${base}.ts`);
  if (!existsSync(file)) return null;
  const js = toJavaScript(readFileSync(file, "utf8"), file);
  return js.replace(/(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(["'])\.\/([\w-]+)(?:\.(?:ts|js))?\2/g, (_, lead, quote, spec) => `${lead}${quote}/__ds-audit/${spec}.ts${quote}`);
}

async function importCore() {
  const js = designModule("dsAuditCore");
  return import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);
}

// ---------------------------------------------------------------- sanity probes

/** Runs in the page: one known violation per check. */
function injectSanity(rootSelector) {
  const host = (rootSelector && document.querySelector(rootSelector)) || document.body;
  const style = document.createElement("style");
  style.setAttribute("data-ds-sanity", "");
  style.textContent = ".ds-sanity-button { padding: 0 7px; height: 25px; }";
  document.head.append(style);
  const box = document.createElement("div");
  box.className = "ds-sanity-box";
  box.style.cssText = "position:fixed;left:8px;bottom:8px;z-index:2147483647;display:flex;gap:6px;align-items:center;";
  const swatch = document.createElement("div");
  swatch.className = "ds-sanity-swatch";
  swatch.textContent = "ds-audit sanity";
  swatch.style.cssText = "background-color:rgb(201, 13, 77);color:rgb(250, 250, 250);font-size:15px;font-family:serif;border-radius:5px;padding:2px 6px;";
  const button = document.createElement("button");
  button.className = "ds-sanity-button";
  button.textContent = "S";
  const form = document.createElement("section");
  form.className = "ds-sanity-form";
  form.setAttribute("data-form-surface", "");
  const input = document.createElement("input");
  input.className = "ds-sanity-input";
  input.setAttribute("aria-label", "sanity");
  form.append(input);
  box.append(swatch, button, form);
  host.append(box);
  document.documentElement.style.setProperty("--space-6", "17px");
}

function checkSanity(report) {
  const has = (list, test) => (list ?? []).some(test);
  const checks = {
    "token override": has(report.tokens.overridden, (t) => t.name === "--space-6"),
    "off-palette colour": has(report.palette.offPalette, (g) => g.component === "ds-sanity-swatch" && g.property === "background-color"),
    "off-stack font": has(report.typography.offStack, (g) => g.component === "ds-sanity-swatch"),
    "off-scale font size": has(report.typography.offScale, (g) => g.component === "ds-sanity-swatch" && g.value === "15px"),
    "off-scale radius": has(report.radius.offScale, (g) => g.component === "ds-sanity-swatch" && g.value.includes("5px")),
    "size audit": has(report.sizes.offScale, (g) => g.group.startsWith("ds-sanity-button")),
    "form audit": has(report.form, (v) => v.rule === "outside-row" && v.sample.includes("ds-sanity-input")),
  };
  if (report.provenance.available) {
    checks["provenance (app rule)"] = has(report.provenance.groups, (g) => g.component.startsWith("ds-sanity-button") && g.verdict === "app");
  }
  return checks;
}

// ---------------------------------------------------------------- run

async function runStep(page, step) {
  const timeout = step.timeout ?? 10_000;
  if ("click" in step) await page.locator(step.click).first().click({ timeout });
  else if ("press" in step) await page.keyboard.press(step.press);
  else if ("fill" in step) await page.locator(step.fill[0]).first().fill(step.fill[1], { timeout });
  else if ("waitFor" in step) await page.locator(step.waitFor).first().waitFor({ state: "visible", timeout });
  else if ("wait" in step) await page.waitForTimeout(step.wait);
  else if ("setInputFiles" in step) await page.locator(step.setInputFiles[0]).first().setInputFiles(step.setInputFiles[1], { timeout });
  else if ("hover" in step) await page.locator(step.hover).first().hover({ timeout });
  else throw new Error(`unknown step ${JSON.stringify(step)}`);
}

function violationCounts(report) {
  return {
    tokenOverrides: report.tokens.overridden.length + report.tokens.missing.length,
    offPalette: report.palette.offPalette.length,
    offStack: report.typography.offStack.length,
    offScaleType: report.typography.offScale.length,
    offScaleRadius: report.radius.offScale.length,
    sizeFlags: report.sizes.offScale.length + report.sizes.inconsistent.length,
    form: report.form.length,
  };
}

async function auditScenario(browser, config, scenario, base, tokens, options) {
  const viewport = config.viewport ?? { width: 1440, height: 900 };
  const context = await browser.newContext({
    viewport: { width: viewport.w ?? viewport.width, height: viewport.h ?? viewport.height },
    locale: scenario.lang === "ja" ? "ja-JP" : scenario.lang === "en" ? "en-US" : (config.locale ?? "en-US"),
  });
  if (scenario.localStorage) {
    await context.addInitScript((entries) => {
      for (const [key, value] of Object.entries(entries)) {
        window.localStorage.setItem(key, typeof value === "string" ? value : JSON.stringify(value));
      }
    }, scenario.localStorage);
  }
  const page = await context.newPage();
  const consoleErrors = [];
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text().slice(0, 400));
  });
  page.on("pageerror", (error) => consoleErrors.push(`pageerror: ${String(error?.message ?? error).slice(0, 400)}`));
  // Requests the audit must not make (e.g. an app's data-collection endpoint):
  // aborted, so driving the app has no side effects outside the browser.
  const blockedRequests = [];
  for (const pattern of config.block ?? []) {
    await page.route(pattern.startsWith("/") ? new URL(pattern, base).href : pattern, (route) => {
      blockedRequests.push(`${route.request().method()} ${route.request().url()}`);
      return route.abort();
    });
  }
  await page.route(new URL("/__ds-audit/**", base).href, async (route) => {
    const name = new URL(route.request().url()).pathname.split("/").pop();
    const body = designModule(name);
    if (body === null) return route.fulfill({ status: 404, body: "not found" });
    return route.fulfill({ status: 200, contentType: "text/javascript", body });
  });

  const result = { name: scenario.name, path: scenario.path ?? "/", lang: scenario.lang ?? null, stepErrors: [], consoleErrors, blockedRequests };
  try {
    const url = new URL(scenario.path ?? "/", base).href;
    await page.goto(url, { waitUntil: "load", timeout: 60_000 });
    await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
    await page.evaluate(() => document.fonts.ready.then(() => true));
    for (const [index, step] of (scenario.steps ?? []).entries()) {
      try {
        await runStep(page, step);
      } catch (error) {
        result.stepErrors.push(`step ${index + 1} ${JSON.stringify(step)}: ${String(error?.message ?? error).split("\n")[0]}`);
      }
    }
    await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
    await page.evaluate(() => document.fonts.ready.then(() => true));
    const shot = await page.screenshot({ type: "jpeg", quality: 70 });
    result.screenshot = `data:image/jpeg;base64,${shot.toString("base64")}`;
    if (options.sanity) await page.evaluate(injectSanity, scenario.root ?? null);
    const auditOptions = {
      tokens,
      ignore: config.ignore ?? [],
      dsSourcePattern: config.dsSourcePattern,
      vendorSourcePattern: config.vendorSourcePattern,
      root: scenario.root,
    };
    result.report = await page.evaluate(async (opts) => {
      const module = await import("/__ds-audit/dsAudit.ts");
      return module.runDesignAudit(opts);
    }, auditOptions);
    result.counts = violationCounts(result.report);
    if (options.sanity) result.sanity = checkSanity(result.report);
  } catch (error) {
    result.error = String(error?.stack ?? error);
  } finally {
    await context.close();
  }
  return result;
}

// ---------------------------------------------------------------- HTML report

const esc = (value) => String(value ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" })[c]);

function swatch(key) {
  const parts = String(key).split(",");
  if (parts.length !== 4) return esc(key);
  const css = `rgba(${parts.join(", ")})`;
  return `<span class="sw" style="background:${esc(css)}"></span><code>${esc(css)}</code>`;
}

function table(headers, rows, empty = "none") {
  if (rows.length === 0) return `<p class="none">${esc(empty)}</p>`;
  return `<table><thead><tr>${headers.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows
    .map((cells) => `<tr>${cells.map((cell) => `<td>${cell}</td>`).join("")}</tr>`)
    .join("")}</tbody></table>`;
}

const samples = (list) => (list ?? []).map((s) => `<code>${esc(s)}</code>`).join("<br>");

function scenarioHtml(result) {
  const r = result.report;
  const head = `<h2 id="${esc(result.name)}">${esc(result.name)} <small>${esc(result.path)}${result.lang ? ` · lang ${esc(result.lang)}` : ""}</small></h2>`;
  const problems = [
    ...(result.error ? [`<p class="err">tool error: <pre>${esc(result.error)}</pre></p>`] : []),
    ...result.stepErrors.map((e) => `<p class="err">${esc(e)}</p>`),
  ].join("");
  if (!r) return `${head}${problems}`;
  const c = result.counts;
  const p = r.provenance;
  const summary = table(
    ["check", "flagged", "note"],
    [
      ["token overrides / missing", c.tokenOverrides, `${r.tokens.checked} tokens checked (expected for lang ${esc(r.tokens.expectedFor)})`],
      ["off-palette colour groups", c.offPalette, `${r.palette.entries.length} palette colours, ${r.palette.alphaVariants.length} alpha-variant groups (info)${r.palette.offPaletteDropped ? `, ${r.palette.offPaletteDropped} groups dropped` : ""}`],
      ["off-stack font groups", c.offStack, `stacks: ${esc(r.typography.stacks.sans)} / ${esc(r.typography.stacks.mono)}`],
      ["off-scale font-size groups", c.offScaleType, r.typography.scale.map((s) => `${s.px}px`).join(" ")],
      ["off-scale radius groups", c.offScaleRadius, r.radius.scale.map((s) => `${s.px}px`).join(" ") + ", 0, pill, circle"],
      ["size-audit flags", c.sizeFlags, `${r.sizes.offScale.length} off-scale, ${r.sizes.inconsistent.length} inconsistent of ${r.sizes.groups} groups`],
      ["form violations", c.form, ""],
      ["provenance", p.available ? `${p.counts["app"]} app / ${p.counts["ds+override"]} ds+override` : "unavailable",
        p.available ? `${p.controls} controls: ${Object.entries(p.counts).map(([k, v]) => `${esc(k)} ${v}`).join(", ")}` : esc(p.reason)],
    ].map((row) => row.map((cell, i) => (i === 1 && Number(cell) > 0 ? `<b>${cell}</b>` : String(cell)))),
  );
  const sanity = result.sanity
    ? `<h3>Sanity probes</h3>${table(["check", "caught its injected violation"], Object.entries(result.sanity).map(([k, v]) => [esc(k), v ? "yes" : "<b class=\"err\">NO</b>"]))}`
    : "";
  const fonts = r.typography.fonts.map((f) => `${esc(f.family)}: ${f.loaded}/${f.faces} faces loaded`).join("; ");
  return `${head}${problems}
  <p class="meta">${esc(r.url)} · ${r.viewport.width}×${r.viewport.height} · ${r.elementsChecked} visible elements · fonts: ${fonts || "none"}</p>
  <div class="row"><div>${summary}</div><img class="shot" src="${result.screenshot}" alt="screenshot"></div>
  ${sanity}
  <h3>Tokens</h3>${table(["token", "expected", "actual"], [
    ...r.tokens.missing.map((t) => [`<code>${esc(t.name)}</code>`, `<code>${esc(t.expected)}</code>`, "<i>missing</i>"]),
    ...r.tokens.overridden.map((t) => [`<code>${esc(t.name)}</code>`, `<code>${esc(t.expected)}</code>`, `<code>${esc(t.actual)}</code>`]),
  ])}
  <h3>Off-palette colours</h3>${table(["component", "property", "colour", "count", "samples"],
    r.palette.offPalette.map((g) => [`<code>${esc(g.component)}</code>`, esc(g.property), swatch(g.color), g.count, samples(g.samples)]))}
  <h3>App palette colours in use <small>(info)</small></h3>${table(["token", "colour", "uses", "same value as template token", "declared in"],
    r.palette.appColorsInUse.map((e) => [`<code>${esc(e.name)}</code>`, swatch(e.key), e.uses, esc(e.sameAsTemplate.join(", ")), `<code>${esc(e.source)}</code>`]))}
  <h3>Alpha variants of palette colours <small>(info; token rgb at another alpha, e.g. color-mix with transparent)</small></h3>${table(["component", "property", "colour", "token", "count", "samples"],
    r.palette.alphaVariants.map((g) => [`<code>${esc(g.component)}</code>`, esc(g.property), swatch(g.color), `<code>${esc(g.token)}</code>`, g.count, samples(g.samples)]))}
  <h3>Mint painted <small>(info; the DS keeps mint rare)</small></h3>${table(["component", "property", "token", "count", "samples"],
    r.palette.mint.map((g) => [`<code>${esc(g.component)}</code>`, esc(g.property), `<code>${esc(g.color)}</code>`, g.count, samples(g.samples)]))}
  <h3>Off-stack font families</h3>${table(["component", "first family", "count", "samples"],
    r.typography.offStack.map((g) => [`<code>${esc(g.component)}</code>`, esc(g.value), g.count, samples(g.samples)]))}
  <h3>Off-scale font sizes</h3>${table(["component", "size", "count", "samples"],
    r.typography.offScale.map((g) => [`<code>${esc(g.component)}</code>`, esc(g.value), g.count, samples(g.samples)]))}
  <h3>Off-scale radii</h3>${table(["component", "radius", "count", "samples"],
    r.radius.offScale.map((g) => [`<code>${esc(g.component)}</code>`, esc(g.value), g.count, samples(g.samples)]))}
  <h3>Pill radii <small>(info; reserved for switch track / scrollbar)</small></h3>${table(["component", "count", "samples"],
    r.radius.pill.map((g) => [`<code>${esc(g.component)}</code>`, g.count, samples(g.samples)]))}
  <h3>Size audit</h3>${table(["group", "count", "heights", "flags"],
    [...r.sizes.offScale, ...r.sizes.inconsistent.filter((g) => !g.flags.includes("off-scale"))].map((g) => [
      `<code>${esc(g.group)}</code>`, g.count, g.heights.map((h, i) => `${h}px${g.tokens[i] ? ` (${esc(g.tokens[i])})` : ""}`).join(" / "), esc(g.flags.join(", ")),
    ]))}
  <h3>Form audit</h3>${table(["rule", "message", "sample"], r.form.map((v) => [esc(v.rule), esc(v.message), `<code>${esc(v.sample)}</code>`]))}
  <h3>Provenance: app-styled, overridden and unstyled controls</h3>${p.available
    ? table(["component", "class", "count", "app files", "app properties", "samples"],
      p.groups.map((g) => [`<code>${esc(g.component)}</code>`, esc(g.verdict), g.count, samples(g.appFiles), `<small>${esc(g.properties.join(" "))}</small>`, samples(g.samples)]))
    : `<p class="none">${esc(p.reason)}</p>`}
  <h3>Exemptions</h3>${table(["what", "reason", "elements"], r.exemptions.map((e) => [`<code>${esc(e.what)}</code>`, esc(e.reason), e.elements]))}
  <h3>Blocked requests <small>(config "block")</small></h3>${table(["request"], (result.blockedRequests ?? []).map((m) => [`<code>${esc(m)}</code>`]))}
  <h3>Console errors</h3>${table(["message"], result.consoleErrors.map((m) => [`<code>${esc(m)}</code>`]))}`;
}

function reportHtml(run) {
  const overview = table(
    ["scenario", "tokens", "palette", "fonts", "sizes", "radii", "size audit", "form", "app / ds+override / ds controls", "errors"],
    run.scenarios.map((s) => {
      const c = s.counts;
      const p = s.report?.provenance;
      return [
        `<a href="#${esc(s.name)}">${esc(s.name)}</a>`,
        c?.tokenOverrides ?? "–", c?.offPalette ?? "–", c?.offStack ?? "–", c?.offScaleType ?? "–", c?.offScaleRadius ?? "–", c?.sizeFlags ?? "–", c?.form ?? "–",
        p?.available ? `${p.counts.app} / ${p.counts["ds+override"]} / ${p.counts.ds}` : "n/a",
        s.error ? "tool error" : s.stepErrors.length + s.consoleErrors.length,
      ];
    }),
  );
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>ds-audit · ${esc(run.app)}</title>
<style>
body{font:13px/1.4 system-ui,sans-serif;margin:16px;background:#fff;color:#111}
h1{font-size:18px;margin:0 0 4px}h2{font-size:16px;margin:28px 0 4px;border-top:2px solid #333;padding-top:8px}h2 small,h3 small{font-weight:normal;color:#666}
h3{font-size:13px;margin:14px 0 4px}table{border-collapse:collapse;margin:2px 0 6px}td,th{border:1px solid #ccc;padding:2px 6px;vertical-align:top;text-align:left}
th{background:#f2f2f2}code{font:11px/1.3 ui-monospace,Consolas,monospace}.none{color:#888;margin:2px 0}.err{color:#b00}.meta{color:#555;margin:2px 0 6px}
.row{display:flex;gap:16px;align-items:flex-start}.shot{max-width:640px;border:1px solid #999}.sw{display:inline-block;width:12px;height:12px;border:1px solid #888;margin-right:4px;vertical-align:middle}
</style></head><body>
<h1>Design-system audit · ${esc(run.app)}</h1>
<p class="meta">${esc(run.baseUrl)} · ${esc(run.when)} · tokens from <code>${esc(run.tokensFrom)}</code>${run.sanity ? " · <b>sanity probes injected</b>" : ""}</p>
<p class="meta">Counts are groups (component × value), not elements. Provenance: <b>ds</b> = template component rules only (vendor allowed); <b>ds+override</b> = template and app rules; <b>app</b> = app rules, no template component rule; <b>vendor</b> = vendor-package rules only (node_modules / vendor / dist); <b>unstyled</b> = none (template base resets do not count).</p>
${overview}
${run.scenarios.map(scenarioHtml).join("\n")}
</body></html>`;
}

// ---------------------------------------------------------------- main

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.config) {
    console.log(USAGE);
    return args.help ? 0 : 2;
  }
  const configPath = resolve(args.config);
  const config = loadConfig(configPath);
  const base = args.url ?? config.baseUrl;
  if (!base) throw new Error("no base URL: pass --url or set baseUrl in the config");
  const out = resolve(args.out ?? join(REPO, "artifacts", "ds-audit", config.app));
  const scenarios = config.scenarios.filter((scenario) => !args.only || scenario.name === args.only);
  if (scenarios.length === 0) throw new Error(`no scenario named ${args.only}`);

  const core = await importCore();
  const tokens = core.expectedTokens(readFileSync(TOKENS_CSS, "utf8"));
  const { chromium, from } = loadPlaywright(configPath);
  console.log(`ds-audit: ${config.app} at ${base} (playwright from ${from})`);

  const browser = await chromium.launch();
  const results = [];
  try {
    for (const scenario of scenarios) {
      const result = await auditScenario(browser, config, scenario, base, tokens, args);
      results.push(result);
      const c = result.counts;
      console.log(`  ${scenario.name}: ${result.error ? "TOOL ERROR" : Object.entries(c).map(([k, v]) => `${k}=${v}`).join(" ")}`
        + `${result.report?.provenance.available ? ` provenance=${JSON.stringify(result.report.provenance.counts)}` : ""}`
        + `${result.stepErrors.length ? ` stepErrors=${result.stepErrors.length}` : ""}`
        + `${result.sanity ? ` sanity=${Object.values(result.sanity).every(Boolean) ? "all caught" : `MISSED ${Object.entries(result.sanity).filter(([, v]) => !v).map(([k]) => k).join(", ")}`}` : ""}`);
      for (const error of result.stepErrors) console.log(`    ! ${error}`);
      if (result.error) console.log(`    ! ${result.error.split("\n")[0]}`);
    }
  } finally {
    await browser.close();
  }

  const run = {
    app: config.app,
    baseUrl: base,
    when: new Date().toISOString(),
    tokensFrom: TOKENS_CSS,
    sanity: args.sanity,
    scenarios: results,
  };
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "report.json"), JSON.stringify({ ...run, scenarios: results.map(({ screenshot, ...rest }) => ({ ...rest, hasScreenshot: !!screenshot })) }, null, 2));
  writeFileSync(join(out, "report.html"), reportHtml(run));
  console.log(`ds-audit: wrote ${pathToFileURL(join(out, "report.html")).href}`);

  if (results.some((result) => result.error)) return 1;
  if (args.sanity && results.some((result) => result.sanity && !Object.values(result.sanity).every(Boolean))) return 1;
  if (args.strict && results.some((result) => Object.values(result.counts ?? {}).some((n) => n > 0))) return 1;
  return 0;
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.error(`ds-audit: ${error?.message ?? error}`);
    process.exit(2);
  },
);
