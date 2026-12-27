// Compares builds of the site in headless Chrome. No dependencies.
//
//   node scripts/bench.mjs load|run name=dir [name=dir ...]   (RUNS=n, PAGE=path, ONLY=idle, SETTLE=ms)
//
// run:  main-thread CPU, layouts and style recalcs while the page sits idle,
//       scrolls, and has the mouse moving over the gallery. CPU is thread time,
//       not wall time, so other programs on the machine disturb it less.
// load: paint times from a cold cache on an emulated slow phone connection.
//
// A build is a folder with index.html and its CSS and JS; anything missing from
// it (photos, videos) is read from src/, so a version can be saved with
//   git archive REF src/index.html src/styles.css src/script.js
//
// Builds take turns within each round and the median is reported. No new round
// starts after BUDGET seconds (60), so a busy machine gives fewer runs, not a hang.
import { spawn } from "node:child_process";
import { createReadStream, existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";
import { gzipSync } from "node:zlib";

const [mode, ...pairs] = process.argv.slice(2);
const builds = pairs.map(p => p.split("="));
if (!["load", "run"].includes(mode) || !builds.length) {
  console.error("usage: node scripts/bench.mjs load|run name=dir [name=dir ...]");
  process.exit(1);
}
const RUNS = Number(process.env.RUNS || 5);
const BUDGET = Number(process.env.BUDGET || 60) * 1000;
const PAGE = process.env.PAGE || "";
const ONLY = new RegExp(process.env.ONLY || "");
const CHROME = process.env.CHROME || [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/usr/bin/google-chrome",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].find(existsSync);
const TYPES = {
  ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".json": "application/json",
  ".webp": "image/webp", ".png": "image/png", ".mp4": "video/mp4", ".woff2": "font/woff2",
};
const sleep = ms => new Promise(r => setTimeout(r, ms));
const median = a => {
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

// gzip text and cache for ten minutes, as GitHub Pages does
const serve = dir => new Promise(done => {
  const server = createServer((req, res) => {
    let file = normalize(join(dir, decodeURIComponent(req.url.split("?")[0])));
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
    if (!existsSync(file)) file = normalize(join("src", decodeURIComponent(req.url.split("?")[0])));
    if (!existsSync(file)) { res.writeHead(404); res.end(); return; }
    const head = { "Content-Type": TYPES[extname(file)] || "application/octet-stream", "Cache-Control": "max-age=600" };
    if (/\.(html|css|js|json)$/.test(file)) {
      res.writeHead(200, { ...head, "Content-Encoding": "gzip" });
      res.end(gzipSync(readFileSync(file)));
    } else {
      res.writeHead(200, { ...head, "Content-Length": statSync(file).size });
      createReadStream(file).pipe(res);
    }
  }).listen(0, "127.0.0.1", () => done(server));
});

const profile = mkdtempSync(join(tmpdir(), "carpenza-bench-"));
const chrome = spawn(CHROME, [
  "--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run",
  "--disable-extensions", "--disable-background-networking", "--window-size=1440,900", "about:blank",
], { stdio: ["ignore", "ignore", "pipe"] });
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => { chrome.kill(); process.exit(1); });
const wsUrl = await new Promise((ok, bad) => {
  let out = "";
  chrome.stderr.on("data", d => {
    out += d;
    const m = out.match(/ws:\/\/\S+/);
    if (m) ok(m[0]);
  });
  chrome.on("exit", () => bad(new Error("Chrome exited: " + out)));
});
const ws = new WebSocket(wsUrl);
await new Promise(r => ws.addEventListener("open", r, { once: true }));
let id = 0;
const pending = new Map();
ws.addEventListener("message", e => {
  const m = JSON.parse(e.data);
  if (!m.id) return;
  if (!pending.has(m.id)) return;
  const { ok, bad } = pending.get(m.id);
  pending.delete(m.id);
  if (m.error) bad(new Error(m.error.message)); else ok(m.result);
});
const send = (method, params = {}, sessionId) => new Promise((ok, bad) => {
  const n = ++id;
  const timer = setTimeout(() => { pending.delete(n); bad(new Error(`no answer to ${method} in 20 s`)); }, 20000);
  pending.set(n, { ok: v => { clearTimeout(timer); ok(v); }, bad: e => { clearTimeout(timer); bad(e); } });
  ws.send(JSON.stringify({ id: n, method, params, sessionId }));
});

const WATCH = `
  window.__b = { lcp: 0, cls: 0, clear: 0 };
  new PerformanceObserver(l => { for (const e of l.getEntries()) __b.lcp = e.startTime; })
    .observe({ type: "largest-contentful-paint", buffered: true });
  new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) __b.cls += e.value; })
    .observe({ type: "layout-shift", buffered: true });
  document.addEventListener("transitionend", e => {
    if (e.target.id === "loader" && !__b.clear) __b.clear = performance.now();
  }, true);
`;

async function visit(url) {
  const { browserContextId } = await send("Target.createBrowserContext");
  const { targetId } = await send("Target.createTarget", { url: "about:blank", browserContextId, width: 1440, height: 900 });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const s = (m, p) => send(m, p, sessionId);
  const evaluate = async expression => {
    const r = await s("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const close = () => send("Target.disposeBrowserContext", { browserContextId });
  await s("Page.enable");
  await s("Page.addScriptToEvaluateOnNewDocument", { source: WATCH });
  await s("Performance.enable", { timeDomain: "threadTicks" });
  if (mode === "load") {
    await s("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await s("Emulation.setTouchEmulationEnabled", { enabled: true });
    await s("Network.enable");
    await s("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 });
  }
  await s("Page.bringToFront");
  await s("Emulation.setFocusEmulationEnabled", { enabled: true });
  await s("Page.navigate", { url });
  return { s, evaluate, close };
}

async function measureLoad(url) {
  const { evaluate, close } = await visit(url);
  await sleep(5000);
  const r = await evaluate(`(() => {
    const all = performance.getEntriesByType("resource");
    return {
      "first paint ms": performance.getEntriesByName("first-contentful-paint")[0]?.startTime || 0,
      "largest paint ms": __b.lcp,
      "loading screen gone ms": __b.clear,
      "layout shift": __b.cls,
      "requests": all.length,
    };
  })()`);
  await close();
  return r;
}

async function measureRun(url) {
  const { s, evaluate, close } = await visit(url);
  const out = {};
  const read = async () => {
    const m = Object.fromEntries((await s("Performance.getMetrics")).metrics.map(x => [x.name, x.value]));
    const { processInfo } = await send("SystemInfo.getProcessInfo");
    // painting and compositing happen outside the main thread
    m.browser = new Map(processInfo.map(x => [x.id, x.cpuTime]));
    return m;
  };
  // work() returns how many frames it drew: a busy machine changes how
  // many fit in a second, so moving phases are reported per frame, idle per second
  const phase = async (name, work) => {
    if (!ONLY.test(name)) return;
    // a page Chrome has stopped drawing would look wonderfully idle
    const drawing = await evaluate(`new Promise(r => {
      setTimeout(() => r(false), 2000);
      let n = 0;
      (function f() { ++n > 5 ? r(document.visibilityState === "visible") : requestAnimationFrame(f); })();
    })`);
    if (!drawing) throw new Error("page is not drawing");
    const a = await read(), t = Date.now();
    const steps = await work();
    const b = await read(), n = steps || (Date.now() - t) / 1000;
    const per = steps ? "frame" : "s";
    const browser = [...b.browser].reduce((sum, [pid, cpu]) => sum + cpu - (a.browser.get(pid) || 0), 0);
    out[`${name}: main-thread CPU ms/${per}`] = (b.TaskDuration - a.TaskDuration) * 1000 / n;
    out[`${name}: whole-browser CPU ms/${per}`] = browser * 1000 / n;
    out[`${name}: layouts/${per}`] = (b.LayoutCount - a.LayoutCount) / n;
    out[`${name}: style recalcs/${per}`] = (b.RecalcStyleCount - a.RecalcStyleCount) / n;
  };
  const show = async selector => {
    await evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({ behavior: "instant" })`);
    await sleep(1200); // let reveals finish
  };
  await sleep(Number(process.env.SETTLE || 2500)); // entrance animations finish
  await phase("idle, top", () => sleep(2000));
  await phase("scrolling", () => evaluate(`new Promise(done => {
    document.documentElement.style.scrollBehavior = "auto";
    const end = document.body.scrollHeight - innerHeight, t0 = performance.now();
    let n = 0;
    (function f() {
      n++;
      const k = Math.min(1, (performance.now() - t0) / 2500);
      scrollTo(0, end * k);
      k < 1 ? requestAnimationFrame(f) : done(n);
    })();
  })`));
  await show("#contact");
  await phase("idle, contact", () => sleep(1500));
  await show("#work");
  await phase("mouse, gallery", async () => {
    await evaluate(`__b.n = 0; (function f() { __b.n++; __b.raf = requestAnimationFrame(f); })()`);
    for (let i = 0; i < 90; i++) {
      s("Input.dispatchMouseEvent", { type: "mouseMoved", x: 200 + i * 11, y: 500 + Math.sin(i / 9) * 150 }).catch(() => {});
      await sleep(16);
    }
    return evaluate(`cancelAnimationFrame(__b.raf); __b.n`);
  });
  await close();
  return out;
}

const results = {};
try {
  const servers = [];
  for (const [name, dir] of builds) {
    servers.push([name, await serve(dir)]);
    results[name] = [];
  }
  const began = Date.now();
  for (let r = 0; r < RUNS && Date.now() - began < BUDGET; r++) {
    for (const [name, server] of r % 2 ? [...servers].reverse() : servers) {
      const url = `http://127.0.0.1:${server.address().port}/${PAGE}`;
      try {
        results[name].push(await (mode === "load" ? measureLoad : measureRun)(url));
      } catch (e) {
        console.log(`dropped a run of ${name}: ${e.message}`);
      }
    }
  }
  const table = {};
  const f = x => x < 10 ? x.toFixed(2) : x.toFixed(0);
  for (const key of Object.keys(results[builds[0][0]][0] || {})) {
    table[key] = Object.fromEntries(builds.map(([n]) => {
      const v = results[n].map(r => r[key]);
      return [n, `${f(median(v))} (${f(Math.min(...v))}-${f(Math.max(...v))})`];
    }));
  }
  console.log(`${mode}, runs: ${builds.map(([n]) => `${n} ${results[n].length}`).join(", ")}, median (min-max)`);
  console.table(table);
} finally {
  await send("Browser.close").catch(() => {});
  await sleep(500);
  chrome.kill();
  try { rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); } catch {}
}
process.exit(0);
