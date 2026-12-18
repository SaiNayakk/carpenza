// Checks the source before it ships: the script parses, every local file the
// page points at exists, every in-page link has a target, and only the
// allowed external hosts are used.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const problems = [];
const html = readFileSync("src/index.html", "utf8");
const notFound = readFileSync("src/404.html", "utf8");
const css = readFileSync("src/styles.css", "utf8");
const js = readFileSync("src/script.js", "utf8");

try {
  execFileSync(process.execPath, ["--check", "src/script.js"], { stdio: "pipe" });
} catch (e) {
  problems.push(`script.js does not parse:\n${e.stderr}`);
}

for (const [name, doc] of [["index.html", html], ["404.html", notFound]]) {
  for (const [, ref] of [...doc.matchAll(/(?:src|href|poster|data-src|data-img)="([^"#:]+)"|url\('([^']+)'\)/g)].map(m => [m[0], m[1] || m[2]])) {
    if (ref === "./" || ref === "/carpenza/") continue; // home link and the 404 page's <base>
    if (!existsSync(join("src", ref))) problems.push(`${name}: missing file: ${ref}`);
  }
}

const SITE_ORIGIN = "https://sainayakk.github.io/carpenza/";
const checkSiteUrl = (label, url) => {
  if (!url) {
    problems.push(`index.html: missing ${label}`);
  } else if (url.startsWith(SITE_ORIGIN)) {
    const rel = url.slice(SITE_ORIGIN.length);
    if (rel && !existsSync(join("src", rel))) problems.push(`${label} file missing: ${rel}`);
  } else {
    problems.push(`${label} must be an absolute URL under ${SITE_ORIGIN}`);
  }
};

checkSiteUrl("og:image", html.match(/<meta\s+property="og:image"\s+content="([^"]+)"/)?.[1]);
checkSiteUrl("twitter:image", html.match(/<meta\s+name="twitter:image"\s+content="([^"]+)"/)?.[1]);

const ldMatches = [...html.matchAll(/<script\s+type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
if (!ldMatches.length) {
  problems.push("index.html: missing application/ld+json script");
} else {
  for (const [, raw] of ldMatches) {
    try {
      const ld = JSON.parse(raw);
      for (const field of ["logo", "image"]) {
        if (ld[field]) checkSiteUrl(`JSON-LD ${field}`, ld[field]);
      }
    } catch (e) {
      problems.push(`invalid JSON-LD: ${e.message}`);
    }
  }
}

if (!existsSync("src/sitemap.xml")) problems.push("missing file: src/sitemap.xml");

const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]));
for (const [, id] of html.matchAll(/href="#([^"]+)"/g)) {
  if (!ids.has(id)) problems.push(`link to #${id} has no target`);
}
for (const [, id] of js.matchAll(/\$\("#([\w-]+)"\)/g)) {
  if (!ids.has(id)) problems.push(`script.js looks up #${id}, which index.html doesn't have`);
}

// Visitors read em/en dashes as a sign of machine-written copy; keep them out.
for (const [name, text] of [["index.html", html], ["404.html", notFound], ["styles.css", css], ["script.js", js]]) {
  text.split("\n").forEach((line, i) => {
    if (/[–—]/.test(line)) problems.push(`${name}:${i + 1} has an em/en dash`);
  });
}

const allowed = ["fonts.googleapis.com", "fonts.gstatic.com", "wa.me", "www.w3.org", "sainayakk.github.io", "schema.org"];

// every photo the gallery lists has both sizes
const photos = JSON.parse(readFileSync("src/assets/work/photos.json", "utf8"));
for (const p of photos) for (const size of ["s", "l"]) {
  if (!existsSync(`src/assets/work/${p.slug}-${size}.webp`)) problems.push(`missing photo: ${p.slug}-${size}.webp`);
}
for (const [, host] of (html + notFound + css + js).matchAll(/https?:\/\/([^/"'`\s)]+)/g)) {
  if (!allowed.includes(host)) problems.push(`unexpected external host: ${host}`);
}

if (problems.length) {
  console.error(problems.map(p => `✗ ${p}`).join("\n"));
  process.exit(1);
}
console.log("lint: ok");
