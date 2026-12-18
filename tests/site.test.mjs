import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import vm from "node:vm";
import { build } from "../scripts/build.mjs";

const html = build();
const js = readFileSync("src/script.js", "utf8");
const photos = JSON.parse(readFileSync("src/assets/work/photos.json", "utf8"));

test("hashed assets exist, paths are relative and the page points at them", () => {
  const refs = [...html.matchAll(/(?:src|href|poster|data-src|data-img)="(assets\/[^"]+)"/g)].map(m => m[1]);
  assert.ok(refs.some(r => /^assets\/styles\.[0-9a-f]{10}\.css$/.test(r)), "stylesheet");
  assert.ok(refs.some(r => /^assets\/script\.[0-9a-f]{10}\.js$/.test(r)), "script");
  assert.doesNotMatch(html, /(?:src|href)="\/assets\//, "absolute asset paths break under /repo/");
  for (const r of refs) assert.ok(existsSync("dist/" + r), r);
  for (const [, u] of html.matchAll(/url\('([^']+)'\)/g)) assert.ok(existsSync("dist/" + u), u);
});

test("every phone and WhatsApp link uses a business number", () => {
  const src = html + js;
  const tel = [...src.matchAll(/tel:\+?(\d+)/g)].map(m => m[1]);
  const wa = [...src.matchAll(/wa\.me\/(\d+)/g)].map(m => m[1]);
  assert.ok(tel.length && wa.length);
  for (const n of tel) assert.ok(["918722304278", "918722932746"].includes(n), n);
  for (const n of wa) assert.equal(n, "918722304278");
});

test("no trace of the old brand or stock photos", () => {
  assert.doesNotMatch(html + js, /hash\s*interior|unsplash|gmail/i);
});

test("every gallery category has a filter button and every filter shows something", () => {
  assert.ok(photos.length >= 30, "at least thirty photos");
  const filters = [...html.matchAll(/data-filter="(\w+)"/g)].map(m => m[1]).filter(f => f !== "all");
  for (const p of photos) assert.ok(filters.includes(p.cat), `no filter button for ${p.cat}`);
  for (const f of filters) assert.ok(photos.some(p => p.cat === f), `filter ${f} would show nothing`);
  for (const p of photos) assert.match(js, new RegExp(`\\b${p.cat}: "`), `no label for ${p.cat}`);
});

test("design option pages only point at files that exist", () => {
  for (const page of ["designs/index.html", "designs/atelier/index.html", "designs/monolith/index.html"]) {
    const doc = readFileSync("dist/" + page, "utf8");
    const dir = "dist/" + page.replace(/index\.html$/, "");
    for (const [, ref] of doc.matchAll(/(?:src|href|poster)="(\.\.?\/[^"#]*)"/g)) {
      const target = ref.endsWith("/") ? ref + "index.html" : ref;
      assert.ok(existsSync(dir + target), `${page}: ${ref}`);
    }
    assert.doesNotMatch(doc, /[–—]/, `${page} has an em/en dash`);
    assert.match(doc, /noindex/);
  }
});

test("walkthrough videos ship with posters", () => {
  const vids = [...html.matchAll(/<video src="([^"]+)" poster="([^"]+)"/g)];
  assert.equal(vids.length, 3);
  for (const [, v, p] of vids) { assert.ok(existsSync("dist/" + v), v); assert.ok(existsSync("dist/" + p), p); }
});

test("variants handle photos.json failures, mobile menus, lightboxes, offices filter and style switcher", () => {
  const atelier = readFileSync("dist/designs/atelier/index.html", "utf8");
  const monolith = readFileSync("dist/designs/monolith/index.html", "utf8");

  for (const [name, doc, script] of [
    ["noir", html, js],
    ["atelier", atelier, atelier.match(/<script>([\s\S]*?)<\/script>/)?.[1] || ""],
    ["monolith", monolith, monolith.match(/<script>([\s\S]*?)<\/script>/)?.[1] || ""],
  ]) {
    assert.ok(script.length > 0, `${name} script missing`);
    execFileSync(process.execPath, ["--check"], { input: script, stdio: ["pipe", "pipe", "pipe"] });
    assert.match(script, /\.catch\(/, `${name} fetch missing .catch()`);
    assert.match(doc, /aria-expanded="false"/, `${name} mobile menu toggle missing aria-expanded`);
    assert.match(doc, /role="dialog"[^>]*aria-modal="true"[^>]*aria-labelledby="/, `${name} lightbox dialog ARIA`);
  }

  assert.match(atelier, /data-f="office"/, "atelier missing office filter");
  assert.match(monolith, /office:\s*"Offices?"/, "monolith missing office category");
  assert.match(monolith, /id="peek"[^>]*aria-hidden="true"/, "monolith peek missing aria-hidden");
  assert.match(atelier, /href="\.\.\/monolith\/"/, "atelier missing link to monolith");
  assert.match(monolith, /href="\.\.\/atelier\/"/, "monolith missing link to atelier");
});

test("edge-filling wordmark, row/card hover+focus preview, and walkthrough play affordance", () => {
  const css = readFileSync("src/styles.css", "utf8");
  const atelier = readFileSync("dist/designs/atelier/index.html", "utf8");
  const monolith = readFileSync("dist/designs/monolith/index.html", "utf8");

  // Wordmark carried from Monolith to Noir and Atelier
  assert.match(html, /class="hero__wordmark"[^>]*>Carpenza</, "noir hero wordmark missing");
  assert.match(js, /fitWordmark/, "noir edge-filling wordmark script missing");
  assert.match(atelier, /class="hero__wordmark[^"]*"[^>]*>Carpenza</, "atelier hero wordmark missing");
  assert.match(atelier, /fitWordmark/, "atelier edge-filling wordmark script missing");

  // Hover + :focus-within preview hidden on touch
  assert.match(html, /id="projPeek"[^>]*aria-hidden="true"/, "noir projPeek missing");
  assert.match(css, /@media \(hover: none\), \(pointer: coarse\) \{ \.proj-peek \{ display: none; \} \}/, "noir projPeek not hidden on touch");
  assert.match(js, /:focus-within/, "noir projPeek missing :focus-within support");
  assert.match(monolith, /@media \(hover: none\), \(pointer: coarse\) \{ \.peek \{ display: none; \} \}/, "monolith peek not hidden on touch");
  assert.match(monolith, /:focus-within/, "monolith missing :focus-within support");

  // Play-icon affordance on all 3 walkthrough videos across variants
  assert.equal((html.match(/class="walk__play"/g) || []).length, 3, "noir walkthrough play icons");
  assert.equal((atelier.match(/class="film__play"/g) || []).length, 3, "atelier walkthrough play icons");
  assert.equal((monolith.match(/class="film__play"/g) || []).length, 3, "monolith walkthrough play icons");
});

test("right-sized WebP logos and PNG favicons are shipped and referenced", () => {
  for (const f of ["mark.webp", "lockup.webp", "icon.png", "icon-32.png"]) {
    assert.ok(existsSync("dist/assets/" + f), "missing dist/assets/" + f);
  }
  assert.ok(!existsSync("dist/assets/mark.png"), "oversized mark.png should not ship");
  assert.ok(!existsSync("dist/assets/lockup.png"), "oversized lockup.png should not ship");

  const docs = [
    ["noir", html],
    ["designs", readFileSync("dist/designs/index.html", "utf8")],
    ["atelier", readFileSync("dist/designs/atelier/index.html", "utf8")],
    ["monolith", readFileSync("dist/designs/monolith/index.html", "utf8")],
  ];
  for (const [name, doc] of docs) {
    assert.doesNotMatch(doc, /(?:mark|lockup)\.png/, `${name} still references PNG logo`);
    assert.match(doc, /rel="icon"[^>]*icon-32\.png/, `${name} missing 32x32 PNG favicon`);
    assert.match(doc, /rel="apple-touch-icon"[^>]*icon\.png/, `${name} missing 180x180 apple-touch-icon`);
  }
});

test("images have explicit dimensions, lazy-loading below fold, and fetchpriority=high on hero LCP", () => {
  const docs = [
    ["noir", html],
    ["designs", readFileSync("dist/designs/index.html", "utf8")],
    ["atelier", readFileSync("dist/designs/atelier/index.html", "utf8")],
    ["monolith", readFileSync("dist/designs/monolith/index.html", "utf8")],
  ];
  for (const [name, doc] of docs) {
    const htmlOnly = doc.replace(/<script>[\s\S]*?<\/script>/g, "");
    for (const [tag] of htmlOnly.matchAll(/<img\b[^>]*>/g)) {
      assert.match(tag, /\bwidth="\d+"/, `${name} img missing width: ${tag}`);
      assert.match(tag, /\bheight="\d+"/, `${name} img missing height: ${tag}`);
    }
  }

  for (const [name, doc] of docs.filter(([n]) => n !== "designs")) {
    const heroImg = doc.match(/<img\b[^>]*fetchpriority="high"[^>]*>/);
    assert.ok(heroImg, `${name} missing hero fetchpriority="high" img`);
    assert.doesNotMatch(heroImg[0], /loading="lazy"/, `${name} hero LCP img must not be lazy`);
  }

  // Below-the-fold static images in Noir
  assert.match(html, /class="intro__media[\s\S]*?<img[^>]*loading="lazy"[^>]*decoding="async"/);
  assert.match(html, /class="footer__logo"[^>]*loading="lazy"[^>]*decoding="async"/);
  assert.doesNotMatch(html, /class="service[^"]*"[^>]*style="--img:/, "services should defer background images via data-img");
  assert.match(js, /bgIo\s*=\s*new IntersectionObserver/, "Noir should lazy-load data-img backgrounds");
});

test("gallery loads small images first and large only in lightbox", () => {
  const atelier = readFileSync("dist/designs/atelier/index.html", "utf8");
  const monolith = readFileSync("dist/designs/monolith/index.html", "utf8");

  // Noir gallery card template uses -s only, lazy + async decoding, and lightbox loads -l
  const noirCardMatch = js.match(/grid\.innerHTML\s*=\s*projects\.map\([\s\S]*?\.join\(""\)/);
  assert.ok(noirCardMatch, "noir gallery card template missing");
  assert.match(noirCardMatch[0], /img\(p,\s*"s"\)/);
  assert.doesNotMatch(noirCardMatch[0], /img\(p,\s*"l"\)/, "noir gallery cards must not reference -l images");
  assert.match(noirCardMatch[0], /loading="lazy"/);
  assert.match(noirCardMatch[0], /decoding="async"/);
  assert.match(js, /lbImg\.src\s*=\s*img\(p,\s*"l"\)/);

  // Atelier & Monolith
  assert.match(atelier, /<img src="\$\{src\(p,\s*"s"\)\}"[^>]*loading="lazy"[^>]*decoding="async"/);
  assert.match(atelier, /\$\("#lbi"\)\.src\s*=\s*src\(p,\s*"l"\)/);
  assert.match(monolith, /<img class="row__thumb" src="\$\{src\(p,\s*"s"\)\}"[^>]*width="56"[^>]*height="56"[^>]*loading="lazy"[^>]*decoding="async"/);
  assert.match(monolith, /\$\("#lbi"\)\.src\s*=\s*src\(p,\s*"l"\)/);
});

test("walkthrough videos lazy-load via IntersectionObserver and respect prefers-reduced-motion", () => {
  const atelier = readFileSync("dist/designs/atelier/index.html", "utf8");
  const monolith = readFileSync("dist/designs/monolith/index.html", "utf8");
  for (const [name, doc, script] of [
    ["noir", html, js],
    ["atelier", atelier, atelier.match(/<script>([\s\S]*?)<\/script>/)?.[1] || ""],
    ["monolith", monolith, monolith.match(/<script>([\s\S]*?)<\/script>/)?.[1] || ""],
  ]) {
    assert.equal((doc.match(/<video[^>]*preload="none"[^>]*>/g) || []).length, 3, `${name} videos must use preload="none"`);
    assert.match(script, /IntersectionObserver[\s\S]*!reducedMotion[\s\S]*\.play\(/, `${name} video observer must guard play with !reducedMotion`);
    assert.match(script, /\.pause\(\)/, `${name} video observer must pause out of view`);
  }
});

test("loader dismisses at DOMContentLoaded or short cap <= 1.2s and skips for reduced motion", () => {
  const css = readFileSync("src/styles.css", "utf8");
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)\s*\{[\s\S]*?\.loader\s*\{\s*display:\s*none;/);
  assert.doesNotMatch(js, /addEventListener\("load"/, "loader must not wait for window load");

  const loaderSection = js.match(/\/\* ---------- Loader ---------- \*\/[\s\S]*?(?=\$\("#year"\))/)?.[0];
  assert.ok(loaderSection, "loader section missing in script.js");

  const runLoader = ({ reduced, readyState }) => {
    const loaderClasses = new Set();
    const bodyClasses = new Set();
    const listeners = {};
    const timers = [];
    const ctx = {
      reducedMotion: reduced,
      $: sel => sel === "#loader" ? { classList: { add: c => loaderClasses.add(c) } } : null,
      document: {
        readyState,
        body: { classList: { add: c => bodyClasses.add(c), remove: c => bodyClasses.delete(c) } },
        addEventListener: (ev, fn) => { listeners[ev] = fn; },
      },
      setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    };
    vm.runInNewContext(loaderSection, ctx);
    return { loaderClasses, bodyClasses, listeners, timers };
  };

  // Reduced motion skips loader immediately
  const r1 = runLoader({ reduced: true, readyState: "loading" });
  assert.ok(r1.loaderClasses.has("is-done"));
  assert.ok(r1.bodyClasses.has("is-ready"));
  assert.ok(!r1.bodyClasses.has("is-loading"));

  // Normal motion dismisses on DOMContentLoaded and caps at <= 1200ms
  const r2 = runLoader({ reduced: false, readyState: "loading" });
  assert.ok(r2.bodyClasses.has("is-loading"));
  assert.ok(!r2.loaderClasses.has("is-done"));
  assert.ok(typeof r2.listeners.DOMContentLoaded === "function", "must listen for DOMContentLoaded");
  assert.ok(r2.timers.length > 0 && r2.timers.every(t => t.ms <= 1200), "loader cap must be <= 1200ms");
  r2.listeners.DOMContentLoaded();
  assert.ok(r2.loaderClasses.has("is-done"));
  assert.ok(r2.bodyClasses.has("is-ready"));
  assert.ok(!r2.bodyClasses.has("is-loading"));
});

test("Google Fonts links use display=swap and trim unused weights", () => {
  const atelier = readFileSync("dist/designs/atelier/index.html", "utf8");
  const monolith = readFileSync("dist/designs/monolith/index.html", "utf8");
  assert.match(html, /Cormorant\+Garamond:ital,wght@0,300;0,400;1,300&family=Montserrat:wght@300;400;500&display=swap/);
  assert.match(atelier, /Instrument\+Serif:ital@0;1&family=Inter:wght@300;500&display=swap/);
  assert.match(monolith, /Archivo:wght@400;700&family=Barlow\+Condensed:wght@600;700;800&family=IBM\+Plex\+Mono:wght@400;500&display=swap/);
});
