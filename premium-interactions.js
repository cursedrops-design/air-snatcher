/* AIR SNATCHER premium interactions v2 — progressive enhancement only. */
(function () {
  "use strict";
  if (window.AirSnatcherInteractions?.version === 2) return;

  const reducedMotion = !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const finePointer = !!window.matchMedia?.("(hover: hover) and (pointer: fine)").matches;
  const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
  const timers = new WeakMap();

  function initSearch(root = document) {
    root.querySelectorAll('input[type="search"],input[aria-label*="search" i],input[placeholder*="search" i]').forEach(input => {
      if (input.dataset.asSearchReady) return;
      input.dataset.asSearchReady = "1";
      const wrap = input.closest("[data-search-wrap],.search-wrap,.search-container") || input;
      if (!wrap) return;
      wrap.classList.add("as-search-expand");
      input.addEventListener("focus", () => wrap.classList.add("as-search-expanded"));
      input.addEventListener("blur", () => {
        if (!input.value.trim()) wrap.classList.remove("as-search-expanded");
      });
    });
  }

  function initTabs(root = document) {
    const lists = new Set(root.querySelectorAll('[role="tablist"]'));
    root.querySelectorAll("[data-tab]").forEach(tab => {
      const parent = tab.parentElement;
      if (parent && parent.querySelectorAll(":scope > [data-tab]").length > 1) lists.add(parent);
    });
    lists.forEach(list => {
      if (list.dataset.asTabsReady) return;
      const tabs = [...list.querySelectorAll(':scope > [role="tab"],:scope > [data-tab]')];
      if (tabs.length < 2) return;
      list.dataset.asTabsReady = "1";
      list.classList.add("as-tab-glide");
      const indicator = document.createElement("span");
      indicator.className = "as-tab-indicator";
      indicator.setAttribute("aria-hidden", "true");
      list.append(indicator);
      const move = () => {
        const active = tabs.find(tab => tab.getAttribute("aria-selected") === "true" || tab.classList.contains("active") || tab.getAttribute("aria-current") === "true");
        if (!active) { indicator.style.opacity = "0"; return; }
        const a = active.getBoundingClientRect(), b = list.getBoundingClientRect();
        indicator.style.width = a.width + "px";
        indicator.style.height = a.height + "px";
        indicator.style.transform = "translate(" + (a.left - b.left + list.scrollLeft) + "px," + (a.top - b.top + list.scrollTop) + "px)";
        indicator.style.opacity = "1";
      };
      list.addEventListener("click", () => requestAnimationFrame(move));
      list.addEventListener("keydown", () => requestAnimationFrame(move));
      const observer = new MutationObserver(move);
      tabs.forEach(tab => observer.observe(tab, { attributes: true, attributeFilter: ["aria-selected", "class", "aria-current"] }));
      window.addEventListener("resize", move, { passive: true });
      list.addEventListener("scroll", move, { passive: true });
      requestAnimationFrame(move);
    });
  }

  function initToggles(root = document) {
    root.querySelectorAll('input[type="checkbox"],[role="switch"]').forEach(control => {
      const wrap = control.closest("label") || control.parentElement;
      if (!wrap) return;
      wrap.classList.add("as-toggle-ready");
      const sync = () => wrap.classList.toggle("as-toggle-on", !!control.checked || control.getAttribute("aria-checked") === "true");
      if (!control.dataset.asToggleReady) {
        control.dataset.asToggleReady = "1";
        control.addEventListener("change", sync);
        const observer = new MutationObserver(sync);
        observer.observe(control, { attributes: true, attributeFilter: ["checked", "aria-checked"] });
      }
      sync();
    });
  }

  function magnetic(button) {
    if (!button || button.dataset.asMagneticReady || reducedMotion || !finePointer) return;
    button.dataset.asMagneticReady = "1";
    button.classList.add("as-magnetic");
    button.addEventListener("pointermove", e => {
      const r = button.getBoundingClientRect();
      button.style.setProperty("--as-mx", clamp((e.clientX - r.left - r.width / 2) * .10, -6, 6) + "px");
      button.style.setProperty("--as-my", clamp((e.clientY - r.top - r.height / 2) * .12, -6, 6) + "px");
    });
    button.addEventListener("pointerleave", () => {
      button.style.setProperty("--as-mx", "0px");
      button.style.setProperty("--as-my", "0px");
    });
  }

  function tilt(card) {
    if (!card || card.dataset.asTiltReady || reducedMotion || !finePointer) return;
    card.dataset.asTiltReady = "1";
    card.classList.add("as-velocity-tilt");
    let lastX = 0, lastY = 0, lastT = 0;
    card.addEventListener("pointermove", e => {
      const now = performance.now(), dt = Math.max(8, now - (lastT || now));
      const vx = (e.clientX - lastX) / dt, vy = (e.clientY - lastY) / dt;
      lastX = e.clientX; lastY = e.clientY; lastT = now;
      card.style.setProperty("--as-tilt-x", clamp(-vy * 2.5, -3.5, 3.5) + "deg");
      card.style.setProperty("--as-tilt-y", clamp(vx * 2.5, -3.5, 3.5) + "deg");
    });
    card.addEventListener("pointerleave", () => {
      card.style.setProperty("--as-tilt-x", "0deg");
      card.style.setProperty("--as-tilt-y", "0deg");
    });
  }

  function holdToConfirm(button, callback, duration = 1200) {
    if (!button || typeof callback !== "function") return () => {};
    const ms = Math.max(500, Number(duration) || 1200);
    let timer = 0, frame = 0, started = 0, fired = false;
    const cancel = () => {
      clearTimeout(timer); cancelAnimationFrame(frame);
      button.style.setProperty("--as-hold-progress", "0");
      button.classList.remove("as-holding");
    };
    const tick = () => {
      const p = clamp((performance.now() - started) / ms, 0, 1);
      button.style.setProperty("--as-hold-progress", String(p));
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    const begin = e => {
      if (e.type === "keydown" && e.repeat) return;
      fired = false; cancel(); started = performance.now();
      button.classList.add("as-holding"); frame = requestAnimationFrame(tick);
      timer = setTimeout(() => {
        fired = true; cancel();
        button.setAttribute("aria-pressed", "true");
        callback();
      }, ms);
    };
    const end = () => cancel();
    const blockClick = e => {
      if (fired) { e.preventDefault(); e.stopImmediatePropagation(); fired = false; }
    };
    button.addEventListener("pointerdown", begin);
    ["pointerup", "pointerleave", "pointercancel", "blur"].forEach(name => button.addEventListener(name, end));
    button.addEventListener("keydown", e => { if (e.key === " " || e.key === "Enter") begin(e); });
    button.addEventListener("keyup", end);
    button.addEventListener("click", blockClick, true);
    button.classList.add("as-hold-confirm");
    return () => {
      cancel();
      button.removeEventListener("pointerdown", begin);
      button.removeEventListener("click", blockClick, true);
    };
  }

  function liquidHeart(button, onChange) {
    if (!button || button.dataset.asHeartReady) return;
    button.dataset.asHeartReady = "1";
    button.classList.add("as-liquid-heart");
    if (!button.hasAttribute("aria-pressed")) button.setAttribute("aria-pressed", "false");
    button.addEventListener("click", () => {
      const active = button.getAttribute("aria-pressed") !== "true";
      button.setAttribute("aria-pressed", String(active));
      button.classList.toggle("is-liked", active);
      if (typeof onChange === "function") onChange(active);
    });
  }

  function setProgress(button, state, label) {
    if (!button) return;
    if (state === "loading") {
      button.dataset.asProgress = "1";
      button.setAttribute("aria-busy", "true");
      button.classList.add("as-button-loading");
      clearTimeout(timers.get(button));
      return;
    }
    delete button.dataset.asProgress;
    button.removeAttribute("aria-busy");
    button.classList.remove("as-button-loading");
    if (label) button.setAttribute("aria-label", label);
    clearTimeout(timers.get(button));
  }

  function placeMenu(menu, origin) {
    if (!menu || !origin || menu.hidden || menu.classList.contains("hidden")) return;
    const r = origin.getBoundingClientRect(), gap = 8;
    menu.style.position = "fixed";
    menu.style.zIndex = "10050";
    menu.style.maxWidth = "min(360px,calc(100vw - 24px))";
    const width = Math.min(menu.offsetWidth || 280, window.innerWidth - 24);
    const left = clamp(r.left, 12, Math.max(12, window.innerWidth - width - 12));
    const height = menu.offsetHeight || 180;
    const below = r.bottom + gap + height <= window.innerHeight;
    menu.style.left = left + "px";
    menu.style.top = (below ? r.bottom + gap : Math.max(12, r.top - height - gap)) + "px";
  }

  function initOriginMenus(root = document) {
    root.querySelectorAll('button[aria-controls],[aria-haspopup][aria-controls]').forEach(trigger => {
      if (trigger.dataset.asOriginReady) return;
      trigger.dataset.asOriginReady = "1";
      const sync = () => {
        const menu = document.getElementById(trigger.getAttribute("aria-controls"));
        if (menu && !menu.hidden && !menu.classList.contains("hidden")) {
          placeMenu(menu, trigger);
          requestAnimationFrame(() => placeMenu(menu, trigger));
        }
      };
      trigger.addEventListener("click", () => setTimeout(sync, 0));
      trigger.addEventListener("keydown", e => {
        if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown") setTimeout(sync, 0);
      });
      window.addEventListener("resize", sync, { passive: true });
      window.addEventListener("scroll", sync, { passive: true, capture: true });
    });
  }

  function initProgress() {
    if (document.documentElement.dataset.asProgressReady) return;
    document.documentElement.dataset.asProgressReady = "1";
    document.addEventListener("submit", event => {
      const form = event.target;
      if (!(form instanceof HTMLFormElement)) return;
      queueMicrotask(() => {
        if (!event.defaultPrevented) return;
        const button = event.submitter || form.querySelector('button[type="submit"],input[type="submit"]');
        if (!button) return;
        setProgress(button, "loading");
        const old = timers.get(button);
        clearTimeout(old);
        timers.set(button, setTimeout(() => setProgress(button, "done"), 30000));
      });
    });
    document.addEventListener("reset", event => {
      const form = event.target;
      if (form instanceof HTMLFormElement) form.querySelectorAll("[data-as-progress]").forEach(button => setProgress(button, "done"));
    });
    window.addEventListener("pageshow", () => document.querySelectorAll("[data-as-progress]").forEach(button => setProgress(button, "done")));
  }


  function initSkeleton(root = document) {
    const sync = el => {
      if (!(el instanceof Element)) return;
      el.classList.toggle("as-skeleton-handoff", el.getAttribute("aria-busy") === "true");
    };
    if (root instanceof Element) sync(root);
    root.querySelectorAll?.('[aria-busy="true"],[aria-busy="false"]').forEach(sync);
  }

  function protectHold(button, duration = 1300) {
    if (!button || button.dataset.asHoldReady) return;
    button.dataset.asHoldReady = "1";
    const ms = Math.max(800, Number(duration) || 1300);
    let timer = 0, frame = 0, started = 0, allowClick = false, suppressNative = false;
    const cancel = () => {
      clearTimeout(timer); cancelAnimationFrame(frame);
      button.style.setProperty("--as-hold-progress", "0");
      button.classList.remove("as-holding");
    };
    const tick = () => {
      const p = clamp((performance.now() - started) / ms, 0, 1);
      button.style.setProperty("--as-hold-progress", String(p));
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    const begin = e => {
      if (e.type === "keydown" && e.repeat) return;
      cancel(); started = performance.now(); button.classList.add("as-holding");
      frame = requestAnimationFrame(tick);
      timer = setTimeout(() => {
        cancel(); allowClick = true; suppressNative = true;
        button.click();
        allowClick = false;
        setTimeout(() => { suppressNative = false; }, 900);
      }, ms);
    };
    const end = () => { cancel(); if (suppressNative) setTimeout(() => { suppressNative = false; }, 0); };
    const guard = e => {
      if (allowClick) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (suppressNative) suppressNative = false;
    };
    button.addEventListener("pointerdown", begin);
    ["pointerup","pointerleave","pointercancel","blur"].forEach(name => button.addEventListener(name, end));
    button.addEventListener("keydown", e => { if (e.key === " " || e.key === "Enter") begin(e); });
    button.addEventListener("keyup", end);
    button.addEventListener("click", guard, true);
    button.classList.add("as-hold-confirm");
    button.title = button.title || "Press and hold to confirm";
  }

  function init(root = document) {
    initSearch(root);
    initTabs(root);
    initToggles(root);
    initOriginMenus(root);
    initSkeleton(root);
    root.querySelectorAll('button[data-delete-profile],button[data-remove-staff],button[data-as-hold-confirm]').forEach(button => protectHold(button));
    root.querySelectorAll("[data-as-magnetic],button.primary,button.vip-select").forEach(magnetic);
    root.querySelectorAll("[data-as-tilt]").forEach(tilt);
    root.querySelectorAll(".panel:not([data-no-tilt])").forEach(card => {
      if (!card.querySelector("form,button,a,input,select,textarea,[role=button]")) tilt(card);
    });
    root.querySelectorAll("[data-as-liquid-heart]").forEach(liquidHeart);
    initProgress();
  }

  window.AirSnatcherInteractions = { version: 2, init, magnetic, tilt, holdToConfirm, liquidHeart, setProgress, placeMenu };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => init(), { once: true });
  else init();

  let scheduled = false;
  const observer = new MutationObserver(records => {
    if (scheduled || !records.some(record => record.addedNodes.length || (record.type === "attributes" && record.attributeName === "aria-busy"))) return;
    scheduled = true;
    requestAnimationFrame(() => { scheduled = false; init(document); });
  });
  if (document.documentElement) observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-busy"] });
})();