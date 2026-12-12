// Simulated Agent Monitor: a scripted, made-up Claude Code session with
// subagents, driven by the same keys as the real plugin.
import { esc, sp, row, mountSim } from "./term.js";

const pad = (n) => String(n).padStart(2, "0");
const clock = (s) => `${pad(Math.floor(s / 3600) % 24)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
const dur = (s) => (s < 60 ? `${s}s` : `${Math.floor(s / 60)}m${pad(s % 60)}s`);
const tok = (n) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));
const T = (h, m, s) => h * 3600 + m * 60 + s;
const GLYPH = { working: "●", blocked: "◐", idle: "○", done: "✓", failed: "✗" };
const COLOR = { working: "c-cyan", blocked: "c-yellow", idle: "dim", done: "c-green", failed: "c-red" };
const status = (s) => sp(COLOR[s], `${GLYPH[s]} ${s}`);

// ---------- the made-up session ----------
function ev(t, mark, kind, tool, arg, err) { return { t, mark, kind, tool, arg, err }; }

function freshAgents() {
  const main = {
    pane: "w1:p1", harness: "Claude Code", cli: "claude", cwd: "/home/dev/src/acme-api", short: "acme-api",
    title: "Move sessions to signed cookies", model: "claude-opus-5-5", status: "working", tokens: 62200,
    prompt: "Move user sessions from the server-side store to signed cookies. Keep the login and logout routes working, add a key-rotation story, and make sure the auth tests still pass.",
    events: [
      ev(T(14, 54, 50), "", "spawn", "Explore", "Find every session read"),
      ev(T(14, 55, 10), "✓", "tool", "Read", "src/auth/session.rs"),
      ev(T(14, 55, 30), "✓", "tool", "Grep", "SessionStore"),
      ev(T(14, 55, 50), "✓", "tool", "Read", "src/auth/middleware.rs"),
      ev(T(14, 57, 50), "", "spawn", "web-fetch", "Read the RFC 6265 notes"),
      ev(T(14, 59, 30), "✓", "tool", "Edit", "src/auth/session.rs"),
      ev(T(14, 59, 50), "✗", "tool", "Bash", "cargo check", "error[E0425]: cannot find value `key` in this scope"),
      ev(T(15, 0, 30), "", "spawn", "test-writer", "Cover cookie expiry"),
      ev(T(15, 1, 10), "✓", "tool", "Edit", "src/auth/cookie.rs"),
      ev(T(15, 2, 0), "✓", "tool", "Bash", "cargo clippy -- -D warnings"),
      ev(T(15, 2, 40), "", "spawn", "code-reviewer", "Review the cookie change"),
      ev(T(15, 3, 0), "✓", "tool", "Read", "migrations/0042_sessions.sql"),
      ev(T(15, 3, 50), "✓", "tool", "Edit", "src/routes/login.rs"),
      ev(T(15, 4, 0), "", "msg", "msg", "Cookie signing is in; running the auth tests while the reviewer looks at the diff."),
      ev(T(15, 4, 18), "…", "tool", "Bash", "cargo test auth::"),
    ],
    subs: [
      {
        id: "a1", type: "Explore", desc: "Find every session read", status: "done", start: T(14, 54, 50), end: T(14, 55, 38),
        tools: 9, tokens: 21800, model: "claude-haiku-5-5", from: "main",
        prompt: "Find every place the code reads or writes a session. List file, function and what it reads.",
        result: "Sessions are read in 4 places: auth/middleware.rs (verify), routes/login.rs (create), routes/logout.rs (destroy) and admin/impersonate.rs (swap user).",
        timeline: [ev(T(14, 54, 52), "✓", "tool", "Grep", "session"), ev(T(14, 55, 0), "✓", "tool", "Read", "src/auth/middleware.rs"), ev(T(14, 55, 9), "✓", "tool", "Read", "src/routes/login.rs"), ev(T(14, 55, 20), "✓", "tool", "Read", "src/admin/impersonate.rs"), ev(T(14, 55, 37), "", "msg", "msg", "Found 4 call sites.")],
      },
      {
        id: "a2", type: "web-fetch", desc: "Read the RFC 6265 notes", status: "failed", start: T(14, 57, 50), end: T(14, 57, 59),
        tools: 1, tokens: 900, model: "claude-haiku-5-5", from: "main",
        prompt: "Fetch RFC 6265 and summarise what it says about cookie size limits and the Secure/HttpOnly attributes.",
        error: "WebFetch failed: host not on the allowlist",
        timeline: [ev(T(14, 57, 58), "✗", "tool", "WebFetch", "https://www.rfc-editor.org/rfc/rfc6265", "host not on the allowlist")],
      },
      {
        id: "a3", type: "test-writer", desc: "Cover cookie expiry", status: "working", start: T(15, 0, 20),
        tools: 7, tokens: 18400, model: "claude-sonnet-5-5", from: "main",
        prompt: "Write tests for signed-cookie sessions in src/auth/cookie.rs.\n\nCover: expiry at the boundary, a tampered signature, key rotation (old key still verifies for 24h), and a missing cookie. Use the existing test helpers in tests/common/mod.rs; don't add new dependencies.\n\nRun the tests and report which pass.",
        timeline: [
          ev(T(15, 0, 35), "✓", "tool", "Read", "src/auth/cookie.rs"), ev(T(15, 0, 42), "✓", "tool", "Read", "tests/common/mod.rs"),
          ev(T(15, 1, 30), "✓", "tool", "Write", "tests/cookie_expiry.rs"),
          ev(T(15, 2, 0), "✗", "tool", "Bash", "cargo test --test cookie_expiry", "test tampered_signature_is_rejected ... FAILED (expected Err, got Ok)"),
          ev(T(15, 2, 30), "✓", "tool", "Read", "src/auth/cookie.rs"), ev(T(15, 2, 55), "✓", "tool", "Edit", "tests/cookie_expiry.rs"),
          ev(T(15, 3, 20), "✓", "tool", "Bash", "cargo test --test cookie_expiry"), ev(T(15, 3, 30), "", "msg", "msg", "4/4 pass. Checking fixtures for key rotation."),
          ev(T(15, 3, 35), "", "spawn", "Explore", "Find key-rotation fixtures"),
        ],
      },
      {
        id: "a4", type: "Explore", desc: "Find key-rotation fixtures", status: "working", start: T(15, 3, 25), nested: true,
        tools: 3, tokens: 6100, model: "claude-haiku-5-5", from: "test-writer", current: ["Grep", "SIGNING_KEY tests/"],
        prompt: "Find any test fixtures that hold signing keys, old or new.",
        timeline: [ev(T(15, 3, 30), "✓", "tool", "Glob", "tests/**/*.toml"), ev(T(15, 3, 50), "✓", "tool", "Read", "tests/fixtures/app.toml")],
      },
      {
        id: "a5", type: "code-reviewer", desc: "Review the cookie change", status: "working", start: T(15, 2, 30), bg: true,
        tools: 4, tokens: 15200, model: "claude-sonnet-5-5", from: "main", current: ["Read", "src/auth/cookie.rs"],
        prompt: "Review the diff on this branch for the cookie-session change. Look for panics, timing-unsafe comparisons and anything that would log a cookie value.",
        timeline: [ev(T(15, 2, 45), "✓", "tool", "Bash", "git diff main --stat"), ev(T(15, 3, 10), "✓", "tool", "Read", "src/auth/session.rs"), ev(T(15, 3, 40), "✓", "tool", "Read", "src/routes/login.rs")],
      },
    ],
  };
  const other = {
    pane: "w2:p1", harness: "Copilot CLI", cli: "copilot", cwd: "/home/dev/src/docs-site", short: "docs-site",
    title: "Fix broken links in the docs", model: "claude-sonnet-5-5", status: "idle", tokens: 18300,
    prompt: "The link checker fails on main. Fix every broken link under docs/ and make the checker pass.",
    events: [
      ev(T(14, 41, 2), "✓", "tool", "Bash", "npm run check-links"),
      ev(T(14, 41, 30), "", "spawn", "general-purpose", "Check every link in docs/"),
      ev(T(14, 44, 10), "✓", "tool", "Edit", "docs/install.md"),
      ev(T(14, 44, 40), "✓", "tool", "Edit", "docs/plugins/index.md"),
      ev(T(14, 45, 5), "✓", "tool", "Bash", "npm run check-links"),
      ev(T(14, 45, 20), "", "msg", "msg", "All 212 links resolve now. Fixed 6 links in 2 files."),
    ],
    subs: [{
      id: "b1", type: "general-purpose", desc: "Check every link in docs/", status: "done", start: T(14, 41, 30), end: T(14, 43, 52),
      tools: 14, tokens: 9400, model: "claude-haiku-5-5", from: "main",
      prompt: "Run through docs/ and list every link that 404s, with the file and line.",
      result: "6 broken links: 4 in docs/install.md (old /guide/ paths), 2 in docs/plugins/index.md (renamed anchors).",
      timeline: [ev(T(14, 41, 40), "✓", "tool", "Glob", "docs/**/*.md"), ev(T(14, 42, 30), "✓", "tool", "Bash", "npx lychee docs/"), ev(T(14, 43, 50), "", "msg", "msg", "6 broken links found.")],
    }],
  };
  return [main, other];
}

// ---------- the script that plays out over time ----------
const STEPS = [
  (s, m) => { finishNow(s, m, "✓"); addMain(s, m, "", "msg", "msg", "Auth tests pass (12/12). Waiting on the reviewer and the new tests."); },
  (s, m) => { subEv(s, sub(m, "a4"), "✓", "Grep", "SIGNING_KEY tests/"); cur(sub(m, "a4"), "Read", "tests/fixtures/keys.toml"); },
  (s, m) => {
    subEv(s, sub(m, "a4"), "✓", "Read", "tests/fixtures/keys.toml");
    finish(s, sub(m, "a4"), "done", "tests/fixtures/keys.toml holds old_key and new_key; nothing else signs cookies.");
    subEv(s, sub(m, "a3"), "", "msg", "Using tests/fixtures/keys.toml for rotation.", null, "msg");
    cur(sub(m, "a3"), "Edit", "tests/cookie_expiry.rs");
  },
  (s, m) => { subEv(s, sub(m, "a5"), "✓", "Read", "src/auth/cookie.rs"); cur(sub(m, "a5"), "Grep", "unwrap( src/auth/"); },
  (s, m) => { subEv(s, sub(m, "a3"), "✓", "Edit", "tests/cookie_expiry.rs"); cur(sub(m, "a3"), "Bash", "cargo test --test cookie_expiry"); },
  (s, m) => {
    subEv(s, sub(m, "a5"), "✓", "Grep", "unwrap( src/auth/");
    finish(s, sub(m, "a5"), "done", "Looks good. Two nits: an unwrap() at cookie.rs:88 and a stale comment at session.rs:12. Signature check uses constant-time compare.");
  },
  (s, m) => {
    addMain(s, m, "", "spawn", "docs-writer", "Update the session docs");
    m.subs.push({ id: "a6", type: "docs-writer", desc: "Update the session docs", status: "working", start: s.now, tools: 0, tokens: 1200, model: "claude-haiku-5-5", from: "main", current: ["Read", "docs/sessions.md"], prompt: "Update docs/sessions.md for signed-cookie sessions: the cookie format, key rotation and expiry.", timeline: [] });
    addMain(s, m, "…", "tool", "Edit", "src/auth/cookie.rs");
  },
  (s, m) => {
    finishNow(s, m, "✓");
    subEv(s, sub(m, "a3"), "✓", "Bash", "cargo test --test cookie_expiry");
    finish(s, sub(m, "a3"), "done", "5/5 pass: expiry at the boundary, tampered signature, key rotation (old and new key), missing cookie.");
    addMain(s, m, "…", "tool", "Edit", "src/auth/session.rs");
  },
  (s, m) => { finishNow(s, m, "✓"); subEv(s, sub(m, "a6"), "✓", "Read", "docs/sessions.md"); cur(sub(m, "a6"), "Edit", "docs/sessions.md"); },
  (s, m) => { addMain(s, m, "…", "tool", "Bash", "cargo test"); },
  (s, m) => { subEv(s, sub(m, "a6"), "✓", "Edit", "docs/sessions.md"); finish(s, sub(m, "a6"), "done", "Updated docs/sessions.md: cookie format, rotation window and expiry."); },
  (s, m) => {
    finishNow(s, m, "✓");
    addMain(s, m, "", "msg", "msg", "Done. Sessions are signed cookies now, the reviewer's nits are fixed and all 58 tests pass.");
    m.status = "idle";
  },
];
const IDLE_STEPS = 5; // pause on the finished state, then replay

function sub(m, id) { return m.subs.find((x) => x.id === id); }
function addMain(s, m, mark, kind, tool, arg) { m.events.push(ev(s.now, mark, kind, tool, arg)); m.tokens += 1400; m.status = "working"; }
function finishNow(s, m, mark) { const e = [...m.events].reverse().find((x) => x.mark === "…"); if (e) e.mark = mark; m.tokens += 900; }
function subEv(s, x, mark, tool, arg, err, kind = "tool") {
  x.timeline.push(ev(s.now, mark, kind, tool, arg, err));
  if (kind === "tool") x.tools += 1;
  x.tokens += 700;
  x.current = null;
}
function cur(x, tool, arg) { x.current = [tool, arg]; }
function finish(s, x, st, result) { x.status = st; x.end = s.now; x.current = null; x.result = result; }

// ---------- state ----------
function initial() {
  return {
    now: T(15, 4, 30), agents: freshAgents(), mainIdx: 0,
    view: "dash", focus: "subs", sel: 2, hideDone: false, follow: false,
    help: false, closed: false, detail: null, top: null, promptOpen: true, resultOpen: true,
    agentSel: 0, step: 0, beat: 0,
  };
}

let s = initial();
const main = () => s.agents[s.mainIdx];
const visibleSubs = () => main().subs.filter((x) => !(s.hideDone && x.status === "done"));
const elapsed = (x) => (x.end ?? s.now) - x.start;

// ---------- rendering ----------
function mainStats(m) {
  const tools = m.events.filter((e) => e.kind === "tool");
  const failed = tools.filter((e) => e.mark === "✗").length;
  const running = m.subs.filter((x) => x.status === "working").length;
  return `tools ${tools.length}${failed ? ` (${failed} failed)` : ""}  tokens ${tok(m.tokens)}  subagents ${m.subs.length}${running ? ` (${running} running)` : ""}`;
}

function evRow(e, showTime = true) {
  const t = showTime ? sp("dim", clock(e.t)) + " " : "";
  if (e.kind === "spawn") return row(`${t}  ${sp("c-mag", "↳ " + e.tool)} ${esc(e.arg)}`);
  if (e.kind === "msg") return row(`${t}  ${sp("dim", "msg ")}  ${esc(e.arg)}`);
  const mk = e.mark === "✗" ? sp("c-red", "✗") : e.mark === "…" ? sp("c-cyan", "…") : sp("c-green", e.mark || " ");
  const tool = e.mark === "✗" ? sp("c-red", e.tool.padEnd(5)) : e.mark === "…" ? sp("c-cyan", e.tool.padEnd(5)) : esc(e.tool.padEnd(5));
  let out = row(`${t}${mk} ${tool}  ${esc(e.arg)}`);
  if (e.err) out += row(`${" ".repeat(showTime ? 11 : 2)}${sp("c-red", e.err)}`);
  return out;
}

function mainBody(m) {
  const running = [...m.events].reverse().find((e) => e.mark === "…");
  const last = m.events[m.events.length - 1];
  let h = "";
  h += row(`${status(m.status)}  ${sp("dim", `updated ${Math.max(1, s.now - last.t)}s ago`)}`);
  h += row(sp("dim", mainStats(m)));
  h += row("");
  if (running) h += row(`${sp("bold", "Now")}  ${sp("c-cyan", running.tool)} ${esc(running.arg)}`);
  else if (m.subs.some((x) => x.status === "working")) h += row(`${sp("bold", "Now")}  ${sp("dim", "waiting on subagents")}`);
  else h += row(`${sp("bold", "Now")}  ${sp("dim", "idle — waiting for you")}`);
  h += row("");
  h += row(sp("bold", "Recent"));
  h += [...m.events].reverse().map((e) => evRow(e)).join("");
  return h;
}

function card(x, selected, narrow) {
  const g = sp(COLOR[x.status], GLYPH[x.status]);
  const ind = x.nested ? "  " : "";
  const arrow = selected ? sp("c-cyan", "▸") : " ";
  const head = `${sp("bold", x.type)}  ${sp("dim", dur(elapsed(x)))}`;
  const tail = x.status === "done" || x.status === "failed" ? `  ${sp(x.status === "failed" ? "c-red" : "dim", x.status)}` : x.bg ? `  ${sp("dim", "bg")}` : "";
  if (narrow) {
    return row(`${arrow}${ind}${g} ${selected ? `<span class="rev" data-sel>${esc(x.type)} ${esc(dur(elapsed(x)))}</span>` : head}${tail}  ${sp("dim", x.desc)}`);
  }
  let h = row(`${arrow}${ind}${g} ${selected ? `<span class="sel">${head}</span>` : head}${tail}`);
  h += row(`${ind}  "${esc(x.desc)}"`);
  if (x.status === "failed") h += row(`${ind}  ${sp("c-red", x.error)}`);
  else if (x.current) h += row(`${ind}  ${sp("c-cyan", x.current[0])} ${esc(x.current[1])}`);
  else h += row(`${ind}  ${sp("dim", `tools ${x.tools} · tokens ${tok(x.tokens)} · ${x.model}`)}`);
  return `<div style="padding:2px 0 6px;border-bottom:1px solid var(--t-line);margin-bottom:4px"${selected ? " data-sel" : ""}>${h}</div>`;
}

function subsPanel(narrow) {
  const list = visibleSubs();
  const hidden = main().subs.length - list.length;
  const on = s.focus === "subs";
  const title = `Subagents ${main().subs.length}${hidden ? ` (${hidden} done hidden)` : ""}${s.follow ? " · following" : ""}`;
  const body = list.length
    ? list.map((x, i) => card(x, on && i === s.sel, narrow)).join("")
    : row(sp("dim", "No subagents yet."));
  return `<div class="box col ${on ? "on" : ""}" style="flex:1"><div class="box-title ${on ? "c-cyan" : ""}">${esc(title)}</div><div class="scroll">${body}</div></div>`;
}

function mainPanel(m, flex) {
  const on = s.focus === "main" && s.view === "dash";
  return `<div class="box col ${s.view === "dash" && !on ? "" : "on"}" style="flex:${flex}"><div class="box-title c-cyan">${esc(`${m.title} (${m.harness} · ${m.model})`)}</div><div class="scroll">${mainBody(m)}</div></div>`;
}

function detailEntity() {
  const m = main();
  if (s.detail === "main") return { type: "main", desc: m.title, status: m.status, model: m.model, from: m.harness, tools: m.events.filter((e) => e.kind === "tool").length, start: m.events[0].t, prompt: m.prompt, timeline: m.events, isMain: true };
  return m.subs.find((x) => x.id === s.detail);
}

function detailPanel() {
  const x = detailEntity();
  if (!x) { s.view = "dash"; return ""; }
  const fails = x.timeline.filter((e) => e.mark === "✗").length;
  let h = "";
  h += row(sp("dim", `from ${x.from} · ${x.model} · tools ${x.tools}${fails ? ` (${fails} failed)` : ""} · ${dur(elapsed(x))}`));
  h += row(sp("dim", `log /home/dev/.claude/projects/-home-dev-src-${main().short}…/${x.isMain ? "session" : "agent-" + x.id}.jsonl`));
  h += row(`${s.promptOpen ? "▾" : "▸"} ${sp("bold", "Prompt")} ${sp("dim", "(p)")}`);
  if (s.promptOpen) h += `<div class="t-wrap" style="padding-left:2ch">${esc(x.prompt)}</div>`;
  if (x.result || x.error) {
    h += row(`${s.resultOpen ? "▾" : "▸"} ${sp("bold", x.error ? "Error" : "Result")} ${sp("dim", "(r)")}`);
    if (s.resultOpen) h += `<div class="t-wrap ${x.error ? "c-red" : ""}" style="padding-left:2ch">${esc(x.result || x.error)}</div>`;
  }
  const following = s.top === null;
  h += row(`${sp("bold", "Timeline")}<span style="float:right" class="dim">${following ? "following" : "paused · G to follow"}</span>`);
  const rows = (following ? x.timeline : x.timeline.slice(s.top)).map((e) => evRow(e)).join("") || row(sp("dim", "Nothing yet."));
  h += `<div class="col scroll" style="flex:1;justify-content:${following ? "flex-end" : "flex-start"}">${rows}</div>`;
  const title = x.isMain ? `main — ${x.desc}` : `${x.type} — ${x.desc}`;
  return `<div class="box col on" style="flex:1"><div class="box-title c-cyan">${esc(title)}</div><div class="box-right">${status(x.status)}</div>${h}</div>`;
}

function agentsPanel() {
  let h = row(sp("dim", "Every agent herdr knows about. Enter makes one the main agent."));
  h += row("");
  s.agents.forEach((a, i) => {
    const sel = i === s.agentSel;
    const line = `${sp(COLOR[a.status], `${GLYPH[a.status]} ${a.status.padEnd(7)}`)} ${esc(a.cli.padEnd(8))} ${sp("dim", a.pane.padEnd(6))} ${esc(a.short.padEnd(10))} ${esc(a.title)}${i === s.mainIdx ? sp("dim", "  (main)") : ""}`;
    h += row(`${sel ? sp("c-cyan", "▸") : " "}${sel ? `<span class="sel">${line}</span>` : line}`);
  });
  return `<div class="box col on" style="flex:1"><div class="box-title c-cyan">Agents ${s.agents.length}</div>${h}</div>`;
}

const HELP = [
  ["↑ ↓ / j k", "select subagent"], ["g / G", "first / last"], ["Enter", "details"], ["Tab", "focus main / subagents"],
  ["h", "hide / show finished"], ["f", "follow newest running"], ["a / m", "all agents"], ["[ / ]", "previous / next main agent"],
  ["o", "focus the agent's herdr pane"], ["p / r", "detail: prompt / result"], ["Esc", "back"], ["q", "quit"],
];

function foot(pairs) {
  return `<div class="screen-foot">${pairs.map(([k, v]) => `<b>${esc(k)}</b> ${esc(v)}`).join("   ")}</div>`;
}

function renderPlugin(ctx) {
  if (s.closed) {
    return `<div class="screen" style="justify-content:center;align-items:center;text-align:center">${row(sp("dim", "[pane closed]"))}${row("Press any key to reopen Agent Monitor")}</div>`;
  }
  const m = main();
  let h = `<div class="screen">`;
  h += row(`${sp("bold", "Agent Monitor")} ${sp("dim", `· ${m.harness} · ${ctx.narrow ? m.short : m.cwd}`)}<span style="float:right">${status(m.status)}</span>`);
  h += `<div class="screen-main" style="flex-direction:${ctx.narrow ? "column" : "row"}">`;
  if (s.view === "agents") {
    h += agentsPanel();
  } else if (s.view === "detail") {
    if (!ctx.narrow) h += mainPanel(m, 1.1);
    h += detailPanel();
  } else if (ctx.narrow) {
    h += `<div class="col" style="flex:1.2;min-height:0">${mainPanel(m, 1)}</div><div class="col" style="flex:1;min-height:0">${subsPanel(true)}</div>`;
  } else {
    h += mainPanel(m, 1.6) + `<div class="col" style="flex:1">${subsPanel(false)}</div>`;
  }
  h += `</div>`;
  if (s.view === "detail") h += foot([["↑↓", "scroll"], ["g/G", "top/bottom"], ["p", "prompt"], ["r", "result"], ["esc", "back"], ["q", "quit"]]);
  else if (s.view === "agents") h += foot([["↑↓", "select"], ["⏎", "make main"], ["esc", "back"], ["q", "quit"]]);
  else h += foot([["↑↓", "select"], ["⏎", "details"], ["tab", "focus"], ["h", "hide done"], ["f", "follow"], ["a", "agents"], ["?", "help"], ["q", "quit"]]);
  if (s.help) {
    h += `<div class="modal"><div class="t-row bold c-cyan">Keys</div>${HELP.map(([k, v]) => row(`${sp("bold", k.padEnd(12))} ${esc(v)}`)).join("")}${row("")}${row(sp("dim", "any key to close"))}</div>`;
  }
  return h + `</div>`;
}

function renderAgentPane() {
  // A rough impression of the agent's own terminal in the neighbouring pane.
  const m = s.agents[0];
  const lines = m.events.slice(-11).map((e) => {
    if (e.kind === "msg") return row(`${sp("bold", "⏺")} ${esc(e.arg)}`, "t-wrap");
    if (e.kind === "spawn") return row(`${sp("c-mag", "⏺")} ${sp("bold", "Task")}(${esc(e.tool)}: ${esc(e.arg)})`);
    const c = e.mark === "✗" ? "c-red" : e.mark === "…" ? "c-cyan" : "c-green";
    let r = row(`${sp(c, "⏺")} ${sp("bold", e.tool)}(${esc(e.arg)})`);
    if (e.mark === "✗") r += row(sp("c-red", `  ⎿ ${e.err || "failed"}`));
    else if (e.mark === "✓") r += row(sp("dim", "  ⎿ ok"));
    return r;
  });
  const busy = m.status === "working";
  return `<div class="screen"><div class="col" style="flex:1;justify-content:flex-end;overflow:hidden">${lines.join("")}</div>${row(busy ? sp("c-yellow", "✻ Working… (esc to interrupt)") : "")}<div class="box" style="margin-top:6px;padding:2px 6px">${row(`&gt; <span class="cursor">&nbsp;</span>`)}</div></div>`;
}

function renderBar() {
  const w = s.agents.filter((a) => a.status === "working").length;
  return `<span class="h-name">herdr</span><span class="h-ws on">1 acme-api</span><span class="h-ws">2 docs-site</span><span class="h-right">${w ? `<b>●</b> ${w} working · ` : ""}○ ${s.agents.length - w} idle</span>`;
}

// ---------- keys ----------
function clampSel() { s.sel = Math.max(0, Math.min(s.sel, visibleSubs().length - 1)); }
function followNewest() {
  const list = visibleSubs();
  for (let i = list.length - 1; i >= 0; i--) if (list[i].status === "working") { s.sel = i; return; }
}

function key(k, ctx) {
  if (s.closed) { s.closed = false; return true; }
  if (s.help) { s.help = false; return true; }
  if (k === "?") { s.help = true; return true; }
  if (k === "q") { s.closed = true; return true; }
  if (k === "o") { ctx.flashAgent(); ctx.toast(`focused herdr pane ${main().pane}`); return true; }

  if (s.view === "agents") {
    if (k === "ArrowDown" || k === "j") s.agentSel = Math.min(s.agents.length - 1, s.agentSel + 1);
    else if (k === "ArrowUp" || k === "k") s.agentSel = Math.max(0, s.agentSel - 1);
    else if (k === "Enter") { s.mainIdx = s.agentSel; s.view = "dash"; s.sel = 0; ctx.toast(`main agent: ${main().cli} ${main().pane}`); }
    else if (k === "Escape" || k === "Backspace" || k === "a" || k === "m") s.view = "dash";
    else return false;
    return true;
  }

  if (s.view === "detail") {
    const x = detailEntity();
    if (k === "Escape" || k === "Backspace") { s.view = "dash"; s.top = null; }
    else if (k === "p") s.promptOpen = !s.promptOpen;
    else if (k === "r") s.resultOpen = !s.resultOpen;
    else if (k === "g") s.top = 0;
    else if (k === "G") s.top = null;
    else if (k === "ArrowUp" || k === "k" || k === "PageUp") {
      const step = k === "PageUp" ? 6 : 1;
      const base = s.top === null ? Math.max(0, x.timeline.length - 8) : s.top;
      s.top = Math.max(0, base - step);
    } else if (k === "ArrowDown" || k === "j" || k === "PageDown") {
      if (s.top !== null) {
        s.top += k === "PageDown" ? 6 : 1;
        if (s.top >= x.timeline.length - 4) s.top = null;
      }
    } else return false;
    return true;
  }

  // dashboard
  const list = visibleSubs();
  if (k === "ArrowDown" || k === "j") { s.focus = "subs"; s.sel = Math.min(list.length - 1, s.sel + 1); s.follow = false; }
  else if (k === "ArrowUp" || k === "k") { s.focus = "subs"; s.sel = Math.max(0, s.sel - 1); s.follow = false; }
  else if (k === "g") { s.sel = 0; s.follow = false; }
  else if (k === "G") { s.sel = list.length - 1; s.follow = false; }
  else if (k === "Tab") s.focus = s.focus === "subs" ? "main" : "subs";
  else if (k === "h") { s.hideDone = !s.hideDone; clampSel(); ctx.toast(s.hideDone ? "hiding finished subagents" : "showing finished subagents"); }
  else if (k === "f") { s.follow = !s.follow; if (s.follow) followNewest(); }
  else if (k === "a" || k === "m") { s.view = "agents"; s.agentSel = s.mainIdx; }
  else if (k === "]" || k === "[") { s.mainIdx = (s.mainIdx + (k === "]" ? 1 : s.agents.length - 1)) % s.agents.length; s.sel = 0; ctx.toast(`main agent: ${main().cli} ${main().pane}`); }
  else if (k === "Enter") {
    if (s.focus === "main") s.detail = "main";
    else if (list[s.sel]) s.detail = list[s.sel].id;
    else return true;
    s.view = "detail"; s.top = null; s.promptOpen = true; s.resultOpen = true;
  } else if (k === "Escape") { s.closed = true; }
  else return false;
  return true;
}

// ---------- time ----------
function tick(ctx) {
  s.now += 1;
  if (++s.beat < 3) return;
  s.beat = 0;
  const m = s.agents[0];
  if (s.step < STEPS.length) {
    const before = visibleSubs().map((x) => x.id)[s.sel];
    STEPS[s.step](s, m);
    s.step++;
    // keep the same subagent selected when the list changes under us
    const idx = visibleSubs().findIndex((x) => x.id === before);
    if (idx >= 0) s.sel = idx;
    clampSel();
    if (s.follow) followNewest();
  } else if (++s.step > STEPS.length + IDLE_STEPS) {
    const keep = { view: s.view === "detail" ? "dash" : s.view, hideDone: s.hideDone, follow: s.follow, mainIdx: s.mainIdx };
    s = Object.assign(initial(), keep);
    ctx.toast("demo session restarted");
  }
}

const sim = {
  tickMs: 1000,
  reset() { s = initial(); },
  render(ctx) { return { plugin: renderPlugin(ctx), agent: renderAgentPane(), bar: renderBar() }; },
  key,
  tick,
};

const root = document.querySelector("#demo-agent-monitor");
if (root) mountSim(root, sim);
