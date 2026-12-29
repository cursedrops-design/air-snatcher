/* AIR SNATCHER premium interactions — presentation-only, no API or storage dependencies. */
(function () {
  "use strict";
  if (window.AirSnatcherInteractions) return;

  const reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const clamp = (n, min, max) => Math.max(min, Math.min(max, n));

  function initSearch(root) {
    (root || document).querySelectorAll('input[type="search"], input[aria-label*="search" i], input[placeholder*="search" i]').forEach(input => {
      if (input.dataset.asSearchReady) return;
      input.dataset.asSearchReady = "1";
      const wrap = input.closest("[data-search-wrap], .search-wrap, .search-container") || input.parentElement;
      if (wrap) wrap.classList.add("as-search-expand");
      input.addEventListener("focus", () => wrap && wrap.classList.add("as-search-expanded"));
      input.addEventListener("blur", () => {
        if (wrap && !input.value.trim()) wrap.classList.remove("as-search-expanded");
      });
    });
  }

  function initTabs(root) {
    (root || document).querySelectorAll('[role="tablist"]').forEach(list => {
      if (list.dataset.asTabsReady) return;
      const tabs = [...list.querySelectorAll('[role="tab"]')];
      if (tabs.length < 2) return;
      list.dataset.asTabsReady = "1";
      list.classList.add("as-tab-glide");
      let indicator = document.createElement("span");
      indicator.className = "as-tab-indicator";
      indicator.setAttribute("aria-hidden", "true");
      list.append(indicator);
      const move = () => {
        const active = list.querySelector('[role="tab"][aria-selected="true"], [role="tab"].active, [role="tab"][aria-current="true"]');
        if (!active) { indicator.style.opacity = "0"; return; }
        const a = active.getBoundingClientRect(), b = list.getBoundingClientRect();
        indicator.style.width = a.width + "px";
        indicator.style.transform = "translateX(" + (a.left - b.left + list.scrollLeft) + "px)";
        indicator.style.opacity = "1";
      };
      list.addEventListener("click", () => requestAnimationFrame(move));
      const observer = new MutationObserver(move);
      tabs.forEach(tab => observer.observe(tab, { attributes: true, attributeFilter: ["aria-selected", "class", "aria-current"] }));
      window.addEventListener("resize", move, { passive: true });
      move();
    });
  }

  function initToggles(root) {
    (root || document).querySelectorAll('input[type="checkbox"], [role="switch"]').forEach(el => {
      const wrap = el.closest("label") || el.parentElement;
      if (wrap && !wrap.classList.contains("as-toggle-ready")) wrap.classList.add("as-toggle-ready");
    });
  }

  function magnetic(button) {
    if (!button || button.dataset.asMagneticReady || reducedMotion || matchMedia("(pointer: coarse)").matches) return;
    button.dataset.asMagneticReady = "1";
    button.classList.add("as-magnetic");
    button.addEventListener("pointermove", e => {
      const r = button.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2;
      button.style.setProperty("--as-mx", clamp(x * .12, -7, 7) + "px");
      button.style.setProperty("--as-my", clamp(y * .16, -7, 7) + "px");
    });
    button.addEventListener("pointerleave", () => { button.style.setProperty("--as-mx", "0px"); button.style.setProperty("--as-my", "0px"); });
  }

  function tilt(card) {
    if (!card || card.dataset.asTiltReady || reducedMotion || matchMedia("(pointer: coarse)").matches) return;
    card.dataset.asTiltReady = "1";
    card.classList.add("as-velocity-tilt");
    let lastX = 0, lastY = 0, lastT = 0;
    card.addEventListener("pointermove", e => {
      const r = card.getBoundingClientRect(), now = performance.now(), dt = Math.max(8, now - (lastT || now));
      const vx = (e.clientX - lastX) / dt, vy = (e.clientY - lastY) / dt;
      lastX = e.clientX; lastY = e.clientY; lastT = now;
      card.style.setProperty("--as-tilt-x", clamp(-vy * 3, -4, 4) + "deg");
      card.style.setProperty("--as-tilt-y", clamp(vx * 3, -4, 4) + "deg");
    });
    card.addEventListener("pointerleave", () => { card.style.setProperty("--as-tilt-x", "0deg"); card.style.setProperty("--as-tilt-y", "0deg"); });
  }

  function holdToConfirm(button, callback, duration) {
    if (!button || typeof callback !== "function") return () => {};
    const ms = Math.max(500, Number(duration) || 1200);
    let timer = 0, start = 0, frame = 0;
    const cancel = () => { clearTimeout(timer); cancelAnimationFrame(frame); button.style.setProperty("--as-hold-progress", "0"); button.classList.remove("as-holding"); };
    const begin = () => {
      cancel(); start = performance.now(); button.classList.add("as-holding");
      const tick = () => {
        const p = clamp((performance.now() - start) / ms, 0, 1);
        button.style.setProperty("--as-hold-progress", String(p));
        if (p < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
      timer = setTimeout(() => { cancel(); callback(); }, ms);
    };
    button.addEventListener("pointerdown", begin);
    ["pointerup", "pointerleave", "pointercancel", "blur"].forEach(name => button.addEventListener(name, cancel));
    button.addEventListener("keydown", e => { if (e.key === " " || e.key === "Enter") begin(); });
    button.addEventListener("keyup", cancel);
    button.classList.add("as-hold-confirm");
    return cancel;
  }

  function liquidHeart(button) {
    if (!button || button.dataset.asHeartReady) return;
    button.dataset.asHeartReady = "1"; button.classList.add("as-liquid-heart");
    button.addEventListener("click", () => {
      const active = button.getAttribute("aria-pressed") !== "true";
      button.setAttribute("aria-pressed", String(active));
      button.classList.toggle("is-liked", active);
    });
  }

  function setProgress(button, state, label) {
    if (!button) return;
    if (state === "loading") {
      if (!button.dataset.asOriginalHtml) button.dataset.asOriginalHtml = button.innerHTML;
      button.disabled = true; button.setAttribute("aria-busy", "true");
      button.classList.add("as-button-loading");
      button.insertAdjacentHTML("beforeend", '<span class="as-button-spinner" aria-hidden="true"></span>');
    } else {
      button.disabled = false; button.removeAttribute("aria-busy"); button.classList.remove("as-button-loading");
      button.querySelector(".as-button-spinner")?.remove();
      if (button.dataset.asOriginalHtml) { button.innerHTML = button.dataset.asOriginalHtml; delete button.dataset.asOriginalHtml; }
      if (label) button.setAttribute("aria-label", label);
    }
  }

  function placeMenu(menu, origin) {
    if (!menu || !origin) return;
    const r = origin.getBoundingClientRect(), gap = 8;
    menu.style.position = "fixed";
    menu.style.zIndex = "10050";
    menu.style.maxWidth = "min( min(360px, calc(100vw - 24px)), 100vw)";
    const width = Math.min(menu.offsetWidth || 280, window.innerWidth - 24);
    const left = clamp(r.left, 12, window.innerWidth - width - 12);
    menu.style.left = left + "px";
    menu.style.top = (r.bottom + gap + menu.offsetHeight < window.innerHeight ? r.bottom + gap : Math.max(12, r.top - menu.offsetHeight - gap)) + "px";
  }

  function init() {
    initSearch(document); initTabs(document); initToggles(document);
    document.querySelectorAll("[data-as-magnetic]").forEach(magnetic);
    document.querySelectorAll("[data-as-tilt]").forEach(tilt);
    document.querySelectorAll("[data-as-liquid-heart]").forEach(liquidHeart);
    document.querySelectorAll("[data-as-origin-menu]").forEach(menu => {
      const selector = menu.getAttribute("data-as-origin-menu");
      const origin = selector && document.querySelector(selector);
      if (origin) { placeMenu(menu, origin); window.addEventListener("resize", () => placeMenu(menu, origin), { passive: true }); }
    });
  }

  window.AirSnatcherInteractions = { init, magnetic, tilt, holdToConfirm, liquidHeart, setProgress, placeMenu };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true }); else init();
})();