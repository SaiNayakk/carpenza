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
  assert.doesNotMatch(html + js, /hash\s*interior|unsplash|(?<!\bcarpenzainteriors@)gmail/i);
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
    ["404", readFileSync("dist/404.html", "utf8")],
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
    ["404", readFileSync("dist/404.html", "utf8")],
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

  for (const [name, doc] of docs.filter(([n]) => n !== "designs" && n !== "404")) {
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
  assert.match(html, /family=Carlito[^"]*&family=Cinzel[^"]*&family=Poppins[^"]*&display=swap/);
  const css = readFileSync("src/styles.css", "utf8");
  assert.match(css, /--sans: Calibri, Carlito,/, "Calibri with its web-safe twin");
  assert.match(css, /\.nav__name \{[^}]*var\(--brand\)/, "Carpenza in Cinzel");
  assert.match(css, /\.nav__name em \{[^}]*var\(--brand-2\)/, "Interiors in Poppins");
  for (const doc of [atelier, monolith]) {
    assert.match(doc, /family=Carlito[^"]*&family=Cinzel[^"]*&display=swap/);
    assert.match(doc, /--brand: Cinzel,[^;]*; --sans: Calibri, Carlito,/);
  }
});

test("skip link, mobile menu aria-expanded, landmarks, and reduced motion across designs", () => {
  const css = readFileSync("src/styles.css", "utf8");
  const atelier = readFileSync("dist/designs/atelier/index.html", "utf8");
  const monolith = readFileSync("dist/designs/monolith/index.html", "utf8");

  for (const [name, doc, styleAndScript] of [
    ["noir", html, css + js],
    ["atelier", atelier, atelier],
    ["monolith", monolith, monolith],
  ]) {
    // Skip link appears before header and targets <main id="main">
    const skipIdx = doc.indexOf('class="skip-link"');
    const headerIdx = doc.indexOf("<header");
    assert.ok(skipIdx > -1 && skipIdx < headerIdx, `${name} skip link must precede header`);
    assert.match(doc, /<a class="skip-link" href="#main">Skip to content<\/a>/, `${name} skip link markup`);
    assert.match(doc, /<main id="main"/, `${name} main landmark target`);

    // Landmarks and single h1
    assert.match(doc, /<header\b/, `${name} header landmark`);
    assert.match(doc, /<nav\b/, `${name} nav landmark`);
    assert.match(doc, /<footer\b/, `${name} footer landmark`);
    assert.equal((doc.match(/<h1\b/g) || []).length, 1, `${name} single h1`);

    // Mobile menu toggle aria-expanded and Escape/focus restoration
    assert.match(doc, /id="navToggle"[^>]*aria-expanded="false"/, `${name} toggle aria-expanded`);
    assert.match(styleAndScript, /aria-expanded/, `${name} toggles aria-expanded`);
    assert.match(styleAndScript, /e\.key === "Escape"/, `${name} Escape closes menu/lightbox`);

    // Focus-visible and reduced-motion styles
    assert.match(styleAndScript, /:focus-visible/, `${name} missing :focus-visible`);
    assert.match(styleAndScript, /@media \(prefers-reduced-motion: reduce\)/, `${name} missing prefers-reduced-motion`);
  }

  // Custom cursor hidden under pointer: coarse and prefers-reduced-motion
  assert.match(css, /\(pointer: coarse\),\s*\(prefers-reduced-motion: reduce\)\s*\{\s*\.cursor\s*\{\s*display:\s*none;/, "noir cursor hidden for coarse pointer and reduced motion");
  assert.match(js, /pointer: fine\)"\)\.matches && !reducedMotion/, "noir cursor loop skips reduced motion");
  assert.doesNotMatch(js, /<h4>/, "noir gallery cards should not skip h3 to h4");
});

test("quote form has programmatic labels, required cues, aria-describedby errors, and status announcement", () => {
  for (const id of ["f-name", "f-phone", "f-service", "f-msg"]) {
    assert.match(html, new RegExp(`id="${id}"`), `missing field #${id}`);
    assert.match(html, new RegExp(`<label for="${id}">`), `missing <label for="${id}">`);
  }
  for (const id of ["f-name", "f-phone", "f-service"]) {
    assert.match(html, new RegExp(`id="${id}"[^>]*required[^>]*aria-required="true"[^>]*aria-describedby="${id}-err"`), `missing required/aria-describedby on #${id}`);
    assert.match(html, new RegExp(`id="${id}-err"`), `missing error container #${id}-err`);
  }
  assert.match(html, /id="formMsg"[^>]*role="status"[^>]*aria-live="polite"/, "formMsg missing polite live region");
  assert.match(js, /aria-invalid/, "script missing aria-invalid handling");
  assert.match(js, /firstBad\.focus\(\)/, "script missing focus move to first invalid field");
});

test("SEO metadata, og:image, JSON-LD, sitemap.xml and 404.html are built into dist", () => {
  const origin = "https://sainayakk.github.io/carpenza/";
  assert.match(html, new RegExp(`<link rel="canonical" href="${origin}">`));
  assert.match(html, /<meta property="og:type" content="website">/);
  assert.match(html, new RegExp(`<meta property="og:url" content="${origin}">`));
  assert.match(html, /<meta property="og:site_name" content="Carpenza Interiors">/);
  assert.match(html, /<meta property="og:locale" content="en_IN">/);
  assert.match(html, /<meta property="og:image:width" content="1200">/);
  assert.match(html, /<meta property="og:image:height" content="630">/);
  assert.match(html, /<meta property="og:image:alt" content="[^"]+">/);
  assert.match(html, /<meta name="twitter:card" content="summary_large_image">/);
  assert.match(html, /<meta name="twitter:title" content="[^"]+">/);
  assert.match(html, /<meta name="twitter:description" content="[^"]+">/);

  const ogImage = html.match(/<meta property="og:image" content="([^"]+)">/)?.[1];
  assert.ok(ogImage && ogImage.startsWith(origin), "og:image absolute URL");
  assert.equal(html.match(/<meta name="twitter:image" content="([^"]+)">/)?.[1], ogImage);
  assert.ok(existsSync("dist/" + ogImage.slice(origin.length)), "og:image exists in dist");

  const ldRaw = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1];
  assert.ok(ldRaw, "JSON-LD script missing");
  const ld = JSON.parse(ldRaw);
  assert.equal(ld["@type"], "HomeAndConstructionBusiness");
  assert.equal(ld.name, "Carpenza Interiors");
  assert.equal(ld.url, origin);
  assert.deepEqual(ld.telephone, ["+91 87229 32746", "+91 87223 04278"]);
  assert.equal(ld.email, "carpenzainteriors@gmail.com");
  assert.match(html, /href="mailto:carpenzainteriors@gmail\.com"/, "email link");
  assert.equal(ld.areaServed, undefined, "areaServed should not be invented");
  for (const field of ["logo", "image"]) {
    assert.ok(ld[field] && ld[field].startsWith(origin), `JSON-LD ${field} under origin`);
    assert.ok(existsSync("dist/" + ld[field].slice(origin.length)), `JSON-LD ${field} exists in dist`);
  }

  assert.ok(existsSync("dist/sitemap.xml"), "dist/sitemap.xml missing");
  const sitemap = readFileSync("dist/sitemap.xml", "utf8");
  assert.match(sitemap, new RegExp(`<loc>${origin}</loc>`));
  const robots = readFileSync("dist/robots.txt", "utf8");
  assert.match(robots, new RegExp(`Sitemap:\\s*${origin}sitemap\\.xml`));

  assert.ok(existsSync("dist/404.html"), "dist/404.html missing");
  const notFound = readFileSync("dist/404.html", "utf8");
  const cssRef = notFound.match(/href="(assets\/styles\.[0-9a-f]{10}\.css)"/)?.[1];
  assert.ok(cssRef && existsSync("dist/" + cssRef), "404.html hashed stylesheet exists in dist");
  assert.match(notFound, /href="\.\/"/, "404.html links back home");
  // Pages serves 404.html at the missing URL, so relative links need a fixed base
  assert.match(notFound, /<base href="\/carpenza\/">/, "404.html pins relative links to the site root");
  assert.match(notFound, /tel:\+918722304278/, "404.html includes phone number");
  assert.doesNotMatch(notFound, /[–—]/, "404.html has an em/en dash");
});

test("nothing keeps the page busy while it sits idle", () => {
  const css = readFileSync("src/styles.css", "utf8");
  // endless animations may only move things on the compositor, never trigger layout
  for (const [, name] of css.matchAll(/animation:\s*(\w+)[^;}]*\binfinite\b/g)) {
    const frames = css.match(new RegExp(`@keyframes ${name}\\s*\\{((?:[^{}]*\\{[^{}]*\\})*)`))?.[1];
    assert.ok(frames, `@keyframes ${name} missing`);
    for (const [, prop] of frames.matchAll(/([\w-]+)\s*:/g)) {
      assert.ok(["transform", "opacity"].includes(prop), `endless animation ${name} animates ${prop}`);
    }
  }
  assert.match(js, /if \(moving\) requestAnimationFrame\(follow\)/, "cursor loop must stop when the ring catches up");
  assert.match(js, /classList\.toggle\("is-offscreen", !e\.isIntersecting\)/);
  assert.match(css, /\.is-offscreen \*[^{]*\{ animation-play-state: paused/);
});
