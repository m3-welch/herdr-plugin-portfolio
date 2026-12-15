// Shared plumbing for the simulated herdr panes.
//
// A sim is an object with:
//   reset()            build fresh state
//   render(ctx)        -> { plugin: html, agent: html, bar: html }
//   key(k, ctx)        handle one key ("j", "Enter", "ArrowUp", ...); return true if used
//   tick(ctx)          advance the scripted demo (called every sim.tickMs while visible)
//   ctrl (optional)    true to also receive Ctrl+letter keys, as "C-s", "C-c", ...
//   click(el, ctx)     (optional) a click on an element with data-click in either pane
// ctx gives the sim { narrow, toast(msg), flashAgent() }.
// mountSim returns { draw } so a page can redraw after changing the sim.

export const esc = (s) =>
  String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

/** Wrap text in a span with classes. Text is escaped. */
export const sp = (cls, text) => `<span class="${cls}">${esc(text)}</span>`;

/** One terminal row (no wrapping, ellipsis on overflow). `html` is trusted. */
export const row = (html, cls = "") => `<div class="t-row ${cls}">${html || "&nbsp;"}</div>`;

export function mountSim(root, sim) {
  const term = root.querySelector(".term");
  const agentBody = root.querySelector(".agent-pane .hpane-body");
  const agentPane = root.querySelector(".agent-pane");
  const pluginPane = root.querySelector(".plugin-pane");
  const bar = root.querySelector(".herdr-bar");
  const section = root.closest("section") || document;
  let toastTimer = null;

  const ctx = {
    narrow: false,
    toast(msg) {
      clearTimeout(toastTimer);
      ctx._toast = msg;
      draw();
      toastTimer = setTimeout(() => { ctx._toast = null; draw(); }, 2400);
    },
    flashAgent() {
      if (!agentPane) return;
      agentPane.classList.add("focused", "flash");
      pluginPane.classList.remove("focused");
      setTimeout(() => {
        agentPane.classList.remove("focused", "flash");
        pluginPane.classList.add("focused");
      }, 1400);
    },
  };

  function draw() {
    const out = sim.render(ctx);
    // Re-rendering replaces the panels, so carry their scroll positions over
    // (keyed by panel title) and then keep the selected item in view.
    const keyOf = (el) => el.parentElement.querySelector(".box-title")?.textContent.replace(/[\d()]+/g, "") || "";
    const saved = new Map([...term.querySelectorAll(".scroll")].map((el) => [keyOf(el), el.scrollTop]));
    term.innerHTML = out.plugin + (ctx._toast ? `<div class="toast">${esc(ctx._toast)}</div>` : "");
    term.querySelectorAll(".scroll").forEach((el) => {
      el.scrollTop = saved.get(keyOf(el)) || 0;
      const sel = el.querySelector("[data-sel]");
      if (!sel) return;
      const top = sel.offsetTop - el.offsetTop;
      if (top < el.scrollTop) el.scrollTop = top - 4;
      else if (top + sel.offsetHeight > el.scrollTop + el.clientHeight) el.scrollTop = top + sel.offsetHeight - el.clientHeight + 4;
    });
    if (agentBody && out.agent != null) agentBody.innerHTML = out.agent;
    if (bar && out.bar != null) bar.innerHTML = out.bar;
  }

  const keyNames = { " ": "Space" };
  term.addEventListener("keydown", (e) => {
    if (sim.ctrl && e.ctrlKey && !e.metaKey && !e.altKey && e.key.length === 1) {
      if (sim.key("C-" + e.key.toLowerCase(), ctx)) { e.preventDefault(); draw(); }
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Tab" && e.shiftKey) return; // let Shift+Tab leave the demo
    const k = keyNames[e.key] || e.key;
    if (sim.key(k, ctx)) {
      e.preventDefault();
      draw();
    }
  });
  root.addEventListener("mousedown", (e) => {
    if (!e.target.closest("button")) setTimeout(() => term.focus({ preventScroll: true }), 0);
  });

  root.addEventListener("click", (e) => {
    const el = e.target.closest("[data-click]");
    if (el && sim.click && sim.click(el, ctx)) draw();
  });

  section.querySelectorAll("[data-key]").forEach((b) =>
    b.addEventListener("click", () => {
      term.focus({ preventScroll: true });
      if (sim.key(b.dataset.key, ctx)) draw();
    })
  );
  section.querySelectorAll("[data-reset]").forEach((b) =>
    b.addEventListener("click", () => {
      sim.reset();
      draw();
      term.focus({ preventScroll: true });
    })
  );

  new ResizeObserver(() => {
    const n = pluginPane.clientWidth < 620;
    if (n !== ctx.narrow) { ctx.narrow = n; draw(); }
  }).observe(pluginPane);

  // Only animate while the demo is on screen.
  let timer = null;
  new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting && !timer) {
      timer = setInterval(() => { sim.tick(ctx); draw(); }, sim.tickMs || 1000);
    } else if (!entry.isIntersecting && timer) {
      clearInterval(timer);
      timer = null;
    }
  }).observe(root);

  sim.reset();
  ctx.narrow = pluginPane.clientWidth < 620;
  draw();
  return { draw };
}
