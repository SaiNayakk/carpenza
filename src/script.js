// Portfolio photos: assets/work/photos.json is written by scripts/media.py
// from the raw photos, with a small (-s) and full (-l) webp of each.
const LABELS = { kitchen: "Modular Kitchen", wardrobe: "Wardrobe", living: "Living & TV", ceiling: "False Ceiling", bedroom: "Bedroom & Study", office: "Office" };
const FIRST = 15; // shown before "Show all projects" in the All view
let projects = [];

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ---------- Background photos ---------- */
// url() inside a custom property resolves against the stylesheet that uses it
// (assets/), not the page, so make the inline --img paths absolute first.
const setBgImg = (el, path) => {
  if (path) el.style.setProperty("--img", `url("${new URL(path, location.href).href}")`);
};
$$("[style*='--img']").forEach(el => {
  const m = el.style.getPropertyValue("--img").match(/url\(['"]?([^'")]+)['"]?\)/);
  if (m) setBgImg(el, m[1]);
});
const bgIo = new IntersectionObserver(entries => entries.forEach(e => {
  if (!e.isIntersecting) return;
  setBgImg(e.target, e.target.dataset.img);
  delete e.target.dataset.img;
  bgIo.unobserve(e.target);
}), { rootMargin: "300px 0px" });
$$("[data-img]").forEach(el => bgIo.observe(el));

/* ---------- Loader ---------- */
let loadDone = false;
const finishLoad = () => {
  if (loadDone) return;
  loadDone = true;
  const loader = $("#loader");
  if (loader) loader.classList.add("is-done");
  document.body.classList.remove("is-loading");
  document.body.classList.add("is-ready");
};
if (reducedMotion) {
  finishLoad();
} else {
  document.body.classList.add("is-loading");
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", finishLoad, { once: true });
  } else {
    finishLoad();
  }
  // Hard cap so the loader never waits on images or videos
  setTimeout(finishLoad, 1000);
}

$("#year").textContent = new Date().getFullYear();

/* ---------- Nav ---------- */
const nav = $("#nav");
const onScroll = () => nav.classList.toggle("is-scrolled", window.scrollY > 40);
window.addEventListener("scroll", onScroll, { passive: true });
onScroll();

const toggle = $("#navToggle");
const links = $("#navLinks");
const isMobileNav = () => matchMedia("(max-width: 900px)").matches;
const setMenuOpen = (open, restoreFocus = false) => {
  toggle.setAttribute("aria-expanded", String(open));
  toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
  links.classList.toggle("is-open", open);
  document.body.style.overflow = open ? "hidden" : "";
  if (open) {
    const first = $("a, button", links);
    if (first) first.focus();
  } else if (restoreFocus) {
    toggle.focus();
  }
};
toggle.addEventListener("click", () => {
  setMenuOpen(toggle.getAttribute("aria-expanded") !== "true");
});
$$("a", links).forEach(a => a.addEventListener("click", () => {
  if (toggle.getAttribute("aria-expanded") === "true") setMenuOpen(false);
}));
links.addEventListener("click", e => {
  if (e.target === links && toggle.getAttribute("aria-expanded") === "true") setMenuOpen(false, true);
});
document.addEventListener("click", e => {
  if (toggle.getAttribute("aria-expanded") === "true" && !nav.contains(e.target)) setMenuOpen(false);
});
window.addEventListener("resize", () => {
  if (toggle.getAttribute("aria-expanded") === "true" && !isMobileNav()) setMenuOpen(false);
});

/* ---------- Edge-filling hero wordmark (Monolith style) ---------- */
const wordmark = $(".hero__wordmark");
if (wordmark) {
  wordmark.innerHTML = `<span style="display:inline-block">${wordmark.textContent}</span>`;
  const fitWordmark = () => {
    const span = wordmark.firstElementChild;
    if (!span || wordmark.clientWidth <= 0) return;
    wordmark.style.fontSize = "100px";
    if (span.offsetWidth > 0) {
      wordmark.style.fontSize = (100 * wordmark.clientWidth / span.offsetWidth * 0.99) + "px";
    }
  };
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitWordmark);
  else fitWordmark();
  window.addEventListener("resize", fitWordmark);
}

/* ---------- Hero slideshow ---------- */
const slides = $$(".hero__slide");
const dots = $$("#heroDots button");
let current = 0, timer;
const loadSlide = slide => {
  if (slide && slide.dataset.src && !slide.getAttribute("src")) {
    slide.src = slide.dataset.src;
    delete slide.dataset.src;
  }
};
const show = i => {
  slides[current].classList.remove("is-active");
  dots[current].classList.remove("is-active");
  dots[current].setAttribute("aria-selected", "false");
  current = (i + slides.length) % slides.length;
  loadSlide(slides[current]);
  loadSlide(slides[(current + 1) % slides.length]);
  slides[current].classList.add("is-active");
  dots[current].setAttribute("aria-selected", "true");
  void dots[current].offsetWidth; // restart progress animation
  dots[current].classList.add("is-active");
};
const play = () => {
  clearInterval(timer);
  if (!reducedMotion) {
    setTimeout(() => loadSlide(slides[1]), 2500);
    timer = setInterval(() => show(current + 1), 6000);
  }
};
dots.forEach((d, i) => {
  d.addEventListener("pointerenter", () => loadSlide(slides[i]), { once: true });
  d.addEventListener("click", () => { show(i); play(); });
  d.addEventListener("keydown", e => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const next = (i + (e.key === "ArrowRight" ? 1 : -1) + dots.length) % dots.length;
      show(next);
      play();
      dots[next].focus();
    }
  });
});

/* ---------- Pause what nobody can see ---------- */
// Endless animations keep the browser producing frames even when scrolled away
const pauseIo = new IntersectionObserver(entries => entries.forEach(e => {
  e.target.classList.toggle("is-offscreen", !e.isIntersecting);
  if (!e.target.matches(".hero")) return;
  if (e.isIntersecting) play();
  else clearInterval(timer);
}));
$$(".hero, .marquee").forEach(el => pauseIo.observe(el));

/* ---------- Scroll reveal ---------- */
const io = new IntersectionObserver(entries => {
  entries.forEach(e => {
    if (e.isIntersecting) { e.target.classList.add("is-in"); io.unobserve(e.target); }
  });
}, { threshold: 0.12, rootMargin: "0px 0px -40px 0px" });
const observeReveals = root => $$(".reveal:not(.is-in)", root).forEach((el, i) => {
  el.style.transitionDelay = `${Math.min(i % 4, 3) * 90}ms`;
  io.observe(el);
});

/* ---------- Portfolio ---------- */
const grid = $("#grid");
const gridStatus = $("#gridStatus");
const moreBtn = $("#moreBtn");
let showAll = false, filter = "all";
const img = (p, size) => `assets/work/${p.slug}-${size}.webp`;
const showStatus = (message, withRetry = false) => {
  gridStatus.textContent = message;
  if (withRetry) {
    const retry = document.createElement("button");
    retry.type = "button";
    retry.className = "btn btn--ghost";
    retry.textContent = "Retry";
    retry.addEventListener("click", loadProjects);
    gridStatus.appendChild(retry);
  }
  gridStatus.hidden = false;
};
const applyFilter = () => {
  let n = 0;
  let matches = 0;
  $$(".card", grid).forEach(c => {
    const match = filter === "all" || c.dataset.cat === filter;
    if (match) matches++;
    const shown = match && (filter !== "all" || showAll || n < FIRST);
    if (match) n++;
    c.classList.toggle("is-hidden", !shown);
  });
  moreBtn.hidden = !projects.length || filter !== "all" || showAll;
  if (projects.length && !matches) showStatus("No projects found in this category.");
  else if (projects.length) gridStatus.hidden = true;
  observeReveals(grid);
};
function loadProjects() {
  showStatus("Loading projects...");
  grid.innerHTML = "";
  moreBtn.hidden = true;
  fetch("assets/work/photos.json")
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(list => {
      if (!Array.isArray(list) || !list.length) {
        projects = [];
        showStatus("No projects to display right now.");
        return;
      }
      projects = list;
      grid.innerHTML = projects.map((p, i) => `
  <figure class="card reveal" data-cat="${p.cat}" data-i="${i}" tabindex="0" role="button" aria-label="Open ${p.title}" style="aspect-ratio:${p.w}/${p.h}">
    <img src="${img(p, "s")}" width="${Math.round(p.w / 2)}" height="${Math.round(p.h / 2)}" alt="${p.title}" loading="lazy" decoding="async">
    <figcaption class="card__cap"><small>${LABELS[p.cat] || p.cat}</small><h3>${p.title}</h3></figcaption>
  </figure>`).join("");
      moreBtn.textContent = `Show all ${projects.length} projects`;
      applyFilter();
    })
    .catch(() => {
      projects = [];
      showStatus("Unable to load projects right now. Call 87223 04278 or retry.", true);
    });
}
loadProjects();
observeReveals(document);

$$("#filters button").forEach(btn => btn.addEventListener("click", () => {
  $$("#filters button").forEach(b => {
    const active = b === btn;
    b.classList.toggle("is-active", active);
    b.setAttribute("aria-selected", String(active));
  });
  filter = btn.dataset.filter;
  applyFilter();
}));
moreBtn.addEventListener("click", () => { showAll = true; applyFilter(); });

/* ---------- Lightbox ---------- */
const lb = $("#lightbox"), lbImg = $("#lbImg"), lbCap = $("#lbCap");
let lbIndex = 0, lbOpener = null;
const visible = () => $$(".card:not(.is-hidden)", grid).map(c => +c.dataset.i);
const openLb = i => {
  const wasHidden = lb.hidden;
  if (wasHidden) lbOpener = document.activeElement;
  lbIndex = i;
  const p = projects[i];
  if (!p) return;
  lbImg.width = p.w;
  lbImg.height = p.h;
  lbImg.src = img(p, "l");
  lbImg.alt = p.title;
  lbCap.textContent = `${p.title} · ${LABELS[p.cat] || p.cat}`;
  lb.hidden = false;
  document.body.style.overflow = "hidden";
  const peekEl = $("#projPeek");
  if (peekEl) peekEl.classList.remove("is-on");
  if (wasHidden) $("#lbClose").focus();
};
const closeLb = () => {
  lb.hidden = true;
  document.body.style.overflow = "";
  if (lbOpener && typeof lbOpener.focus === "function") lbOpener.focus();
  lbOpener = null;
};
const step = d => {
  const v = visible();
  if (!v.length) return;
  openLb(v[(v.indexOf(lbIndex) + d + v.length) % v.length]);
};
const trapFocus = (e, els) => {
  const list = els.filter(el => el && !el.disabled && el.getClientRects().length > 0);
  if (!list.length) return;
  const first = list[0], last = list[list.length - 1];
  if (!list.includes(document.activeElement)) { e.preventDefault(); first.focus(); return; }
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
};
grid.addEventListener("click", e => { const c = e.target.closest(".card"); if (c) openLb(+c.dataset.i); });
grid.addEventListener("keydown", e => {
  const c = e.target.closest(".card");
  if (c && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); openLb(+c.dataset.i); }
});
$("#lbClose").addEventListener("click", closeLb);
$("#lbPrev").addEventListener("click", () => step(-1));
$("#lbNext").addEventListener("click", () => step(1));
lb.addEventListener("click", e => { if (e.target === lb) closeLb(); });
document.addEventListener("keydown", e => {
  if (!lb.hidden) {
    if (e.key === "Escape") { closeLb(); return; }
    if (e.key === "ArrowLeft") { step(-1); return; }
    if (e.key === "ArrowRight") { step(1); return; }
    if (e.key === "Tab") { trapFocus(e, [$("#lbClose"), $("#lbPrev"), $("#lbNext")]); }
    return;
  }
  if (toggle.getAttribute("aria-expanded") === "true" && isMobileNav()) {
    if (e.key === "Escape") { setMenuOpen(false, true); return; }
    if (e.key === "Tab") { trapFocus(e, [...$$("a, button", links), toggle]); }
  }
});

/* ---------- Walkthrough videos: play only while on screen + play icon ---------- */
const vio = new IntersectionObserver(entries => entries.forEach(e => {
  if (e.isIntersecting && !reducedMotion) {
    e.target.play().catch(() => {});
  } else {
    e.target.pause();
  }
}), { threshold: 0.4 });
$$(".walk__clip video").forEach(v => {
  const wrap = v.closest(".walk__video-wrap");
  if (wrap) {
    const toggleVideo = () => { if (v.paused) v.play().catch(() => {}); else v.pause(); };
    v.addEventListener("play", () => { wrap.classList.add("is-playing"); wrap.setAttribute("aria-pressed", "true"); });
    v.addEventListener("pause", () => { wrap.classList.remove("is-playing"); wrap.setAttribute("aria-pressed", "false"); });
    v.addEventListener("ended", () => { wrap.classList.remove("is-playing"); wrap.setAttribute("aria-pressed", "false"); });
    wrap.addEventListener("click", toggleVideo);
    wrap.addEventListener("keydown", e => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggleVideo(); }
    });
  }
  vio.observe(v);
});

/* ---------- Parallax band ---------- */
const bandBg = $(".band__bg");
const parallax = () => {
  if (reducedMotion) { bandBg.style.transform = ""; return; }
  const r = bandBg.parentElement.getBoundingClientRect();
  if (r.bottom < 0 || r.top > innerHeight) return;
  const p = (r.top + r.height / 2 - innerHeight / 2) / innerHeight;
  bandBg.style.transform = `translateY(${p * -60}px)`;
};
if (!reducedMotion) {
  window.addEventListener("scroll", parallax, { passive: true });
  parallax();
}

/* ---------- Cursor ---------- */
const cursor = $("#cursor");
if (matchMedia("(hover: hover) and (pointer: fine)").matches && !reducedMotion) {
  let x = 0, y = 0, cx = 0, cy = 0, moving = false;
  // Runs only until the ring catches up with the pointer, so a still mouse costs nothing
  const follow = () => {
    cx += (x - cx) * 0.18; cy += (y - cy) * 0.18;
    moving = Math.abs(x - cx) > 0.1 || Math.abs(y - cy) > 0.1;
    if (!moving) { cx = x; cy = y; }
    cursor.style.transform = `translate(${cx}px, ${cy}px)`;
    if (moving) requestAnimationFrame(follow);
  };
  addEventListener("mousemove", e => {
    x = e.clientX; y = e.clientY;
    cursor.classList.add("is-on");
    if (!moving) { moving = true; requestAnimationFrame(follow); }
  }, { passive: true });
  document.addEventListener("mouseleave", () => cursor.classList.remove("is-on"));
  document.addEventListener("mouseover", e => {
    cursor.classList.toggle("is-hover", !!e.target.closest("a, button, .card, .service, video"));
  });
}

/* ---------- Cursor-following image preview on project cards (Noir) ---------- */
(function () {
  const peek = $("#projPeek");
  if (!peek) return;
  const isTouch = !matchMedia("(hover: hover) and (pointer: fine)").matches;
  if (isTouch) { peek.style.display = "none"; return; }

  let curImg = "", queued = null;
  const show = (p, x, y) => {
    const imgSrc = img(p, "s");
    if (imgSrc !== curImg) {
      curImg = imgSrc;
      peek.firstElementChild.width = Math.round(p.w / 2);
      peek.firstElementChild.height = Math.round(p.h / 2);
      peek.firstElementChild.src = imgSrc;
    }
    const clampedX = Math.max(110, Math.min(window.innerWidth - 110, x));
    const clampedY = Math.max(220, y);
    peek.style.translate = `${clampedX}px ${clampedY}px`;
    peek.classList.add("is-on");
  };
  const hide = () => { peek.classList.remove("is-on"); };

  const gridEl = $("#grid");
  if (gridEl) {
    // At most one update per frame, however often the mouse reports
    const update = () => {
      const { target, clientX, clientY } = queued;
      queued = null;
      const card = target.closest(".card");
      const p = card && lb.hidden && projects[+card.dataset.i];
      if (p) show(p, clientX, clientY); else hide();
    };
    gridEl.addEventListener("mousemove", e => {
      if (!queued) requestAnimationFrame(update);
      queued = e;
    }, { passive: true });
    gridEl.addEventListener("mouseleave", () => { if (queued) requestAnimationFrame(hide); else hide(); });
    gridEl.addEventListener("focusin", e => {
      const card = e.target.closest(".card");
      if (!card || !card.matches(":focus-within")) return;
      const p = projects[+card.dataset.i];
      if (!p) return;
      const r = card.getBoundingClientRect();
      show(p, r.left + r.width / 2, r.top);
    });
    gridEl.addEventListener("focusout", e => {
      if (!gridEl.contains(e.relatedTarget)) hide();
    });
  }
})();

/* ---------- Quote form ---------- */
const form = $("#quoteForm");
const requiredFields = {
  name: "Please enter your name.",
  phone: "Please enter your phone number.",
  service: "Please choose a service."
};
const setFieldError = (k, message) => {
  const el = form.elements[k];
  const err = $(`#${el.id}-err`);
  el.closest(".field").classList.toggle("is-invalid", !!message);
  if (message) el.setAttribute("aria-invalid", "true");
  else el.removeAttribute("aria-invalid");
  if (err) {
    err.textContent = message;
    err.hidden = !message;
  }
};
Object.keys(requiredFields).forEach(k => {
  const el = form.elements[k];
  const ev = el.tagName === "SELECT" ? "change" : "input";
  el.addEventListener(ev, () => {
    if (String(el.value || "").trim()) setFieldError(k, "");
  });
});
form.addEventListener("submit", e => {
  e.preventDefault();
  const d = Object.fromEntries(new FormData(form));
  let firstBad = null;
  Object.entries(requiredFields).forEach(([k, errText]) => {
    const bad = !String(d[k] || "").trim();
    setFieldError(k, bad ? errText : "");
    if (bad && !firstBad) firstBad = form.elements[k];
  });
  const msg = $("#formMsg");
  if (firstBad) {
    msg.textContent = "Please fill in your name, phone and the service you need.";
    firstBad.focus();
    return;
  }

  const text = `Hi Carpenza Interiors, I'd like a quote.\n\nName: ${d.name}\nPhone: ${d.phone}\nService: ${d.service}${d.message ? `\nDetails: ${d.message}` : ""}`;
  window.open(`https://wa.me/918722304278?text=${encodeURIComponent(text)}`, "_blank", "noopener");
  msg.textContent = "Thank you! Your message is ready to send. We'll get back to you shortly.";
});
