// Simulated GitHub PR Viewer: the plugin's own demo pull request (acme/rocket#42),
// with working tabs, a diff you can comment on, threads you can reply to or
// resolve, and reviews. Nothing is sent anywhere: "writes" change this page only.
// Meanwhile, the agent in the left pane fixes the failing clippy check and
// pushes; press r in the viewer to pick that up.
import { esc, sp, row, mountSim } from "./term.js";

const REPO = "acme/rocket";
const PR_URL = "https://github.com/acme/rocket/pull/42";
const ME = "you";

// The plugin's test fixture (tests/fixtures/pr.diff).
const DIFF = "diff --git a/Cargo.toml b/Cargo.toml\nindex 3b18e51..a8c2f0d 100644\n--- a/Cargo.toml\n+++ b/Cargo.toml\n@@ -8,3 +8,4 @@ edition = \"2021\"\n [dependencies]\n reqwest = { version = \"0.12\", features = [\"json\"] }\n tokio = { version = \"1\", features = [\"full\"] }\n+rand = \"0.8\"\ndiff --git a/README.md b/README.md\nindex 9daeafb..5b7b2c1 100644\n--- a/README.md\n+++ b/README.md\n@@ -12,6 +12,12 @@ let client = Client::new(\"https://api.example.com\");\n let user = client.get_user(42).await?;\n ```\n \n+## Retries\n+\n+Requests that fail with a 5xx status or a connection error are retried up to\n+three times, waiting 100 ms, 200 ms and 400 ms (plus jitter). Use\n+`Client::with_retry(RetryPolicy::none())` to turn this off.\n+\n ## License\n \n MIT\ndiff --git a/src/client.rs b/src/client.rs\nindex 7c4d0aa..e21f9b3 100644\n--- a/src/client.rs\n+++ b/src/client.rs\n@@ -1,10 +1,12 @@\n use reqwest::{Response, StatusCode};\n \n+use crate::retry::RetryPolicy;\n use crate::Error;\n \n pub struct Client {\n     base: String,\n     http: reqwest::Client,\n+    retry: RetryPolicy,\n }\n \n impl Client {\n@@ -12,21 +14,30 @@ impl Client {\n         Client {\n             base: base.into(),\n             http: reqwest::Client::new(),\n+            retry: RetryPolicy::default(),\n         }\n     }\n \n+    pub fn with_retry(mut self, retry: RetryPolicy) -> Self {\n+        self.retry = retry;\n+        self\n+    }\n+\n     async fn send(&self, path: &str) -> Result<Response, Error> {\n         let url = format!(\"{}/{}\", self.base, path);\n-        let resp = self.http.get(&url).send().await?;\n-        if resp.status() == StatusCode::OK {\n-            Ok(resp)\n-        } else {\n-            Err(Error::Status(resp.status()))\n-        }\n+        self.retry\n+            .run(|| async {\n+                let resp = self.http.get(&url).send().await?;\n+                match resp.status() {\n+                    StatusCode::OK => Ok(resp),\n+                    s => Err(Error::Status(s)),\n+                }\n+            })\n+            .await\n     }\n \n     pub async fn get_user(&self, id: u64) -> Result<User, Error> {\n         let resp = self.send(&format!(\"users/{id}\")).await?;\n         Ok(resp.json().await?)\n     }\n }\ndiff --git a/src/retry.rs b/src/retry.rs\nnew file mode 100644\nindex 0000000..4f1d2e7\n--- /dev/null\n+++ b/src/retry.rs\n@@ -0,0 +1,39 @@\n+use std::future::Future;\n+use std::time::Duration;\n+\n+use crate::Error;\n+\n+#[derive(Debug, Clone)]\n+pub struct RetryPolicy {\n+    pub attempts: u32,\n+    pub base_delay: Duration,\n+}\n+\n+impl Default for RetryPolicy {\n+    fn default() -> Self {\n+        RetryPolicy { attempts: 3, base_delay: Duration::from_millis(100) }\n+    }\n+}\n+\n+impl RetryPolicy {\n+    pub fn none() -> Self {\n+        RetryPolicy { attempts: 0, ..Self::default() }\n+    }\n+\n+    pub async fn run<T, F, Fut>(&self, mut f: F) -> Result<T, Error>\n+    where\n+        F: FnMut() -> Fut,\n+        Fut: Future<Output = Result<T, Error>>,\n+    {\n+        let mut attempt = 0;\n+        loop {\n+            match f().await {\n+                Err(e) if attempt < self.attempts && e.is_retryable() => {\n+                    let delay = self.base_delay * 2u32.pow(attempt);\n+                    tokio::time::sleep(delay + jitter()).await;\n+                    attempt += 1;\n+                }\n+                other => return other,\n+            }\n+        }\n+    }\n+}\n";

// ---------- data ----------
function parseDiff(text) {
  const files = [];
  let f = null, oldN = 0, newN = 0, hunk = -1;
  for (const line of text.split("\n")) {
    if (line.startsWith("diff --git")) {
      f = { path: line.split(" b/")[1], status: "M", rows: [], hunks: [] };
      files.push(f);
      hunk = -1;
    } else if (!f || line.startsWith("index ") || line.startsWith("--- ") || line.startsWith("+++ ")) {
      continue;
    } else if (line.startsWith("new file")) {
      f.status = "A";
    } else if (line.startsWith("@@")) {
      const m = line.match(/-(\d+)(?:,\d+)? \+(\d+)/);
      oldN = +m[1]; newN = +m[2]; hunk++;
      f.hunks.push(f.rows.length);
      f.rows.push({ kind: "@", text: line, hunk });
    } else {
      const kind = line[0] || " ";
      const r = { kind, text: line.slice(1), hunk };
      if (kind === "+") r.n = newN++;
      else if (kind === "-") r.old = oldN++;
      else { r.n = newN++; r.old = oldN++; }
      f.rows.push(r);
    }
  }
  return files;
}
const FILES = parseDiff(DIFF);
const FILE_STATS = { "Cargo.toml": [1, 0], "README.md": [6, 0], "src/client.rs": [17, 6], "src/retry.rs": [39, 0] };

const DESC = [
  ["h", "Summary"], ["", ""],
  ["p", "Adds a `RetryPolicy` to the HTTP client so that transient failures (5xx responses and connection errors) are retried with exponential backoff and jitter."],
  ["", ""], ["h", "Changes"], ["", ""],
  ["li", "New `retry` module with `RetryPolicy::run`"],
  ["li", "`Client::send` goes through the policy"],
  ["li", "`Client::with_retry` to override or disable it"],
  ["", ""], ["h", "Checklist"], ["", ""],
  ["x", "Tests"], ["x", "README updated"], ["o", "Changelog entry"],
  ["", ""], ["p", "Closes #37"],
];

const COMMITS = [
  { sha: "1a2b3c4", msg: "Add RetryPolicy with exponential backoff", ago: "4d ago" },
  { sha: "2b3c4d5", msg: "Route Client::send through the retry policy", ago: "4d ago" },
  { sha: "3c4d5e6", msg: "Cap the backoff delay", ago: "20h ago" },
];

const CHECKS = [
  { name: "CI / test (ubuntu-latest)", st: "ok", dur: "4m 8s", url: "https://github.com/acme/rocket/actions/runs/1/job/11" },
  { name: "CI / test (macos-latest)", st: "ok", dur: "5m 38s", url: "https://github.com/acme/rocket/actions/runs/1/job/12" },
  { name: "CI / clippy", st: "fail", dur: "1m 29s", url: "https://github.com/acme/rocket/actions/runs/1/job/13" },
  { name: "Benchmarks / bench", st: "run", dur: "", url: "https://github.com/acme/rocket/actions/runs/2/job/21" },
  { name: "codecov/patch", st: "ok", dur: "", url: "https://codecov.example.com/acme/rocket/pull/42" },
];

// GitHub Copilot's automatic review, in the format it posts today (December
// 2026): a verdict heading, the open-issue count, a "What changed" summary, a
// per-file table and the review-effort footer, written as markdown with emoji.
// Modelled on Copilot reviews of public microsoft/vscode pull requests
// (#353742, #353744, #353745), with the content written for this demo PR.
// gh reports the reviewer under its app login.
const COPILOT = "copilot-pull-request-reviewer";
const COPILOT_REVIEW = [
  "### 🟡 Changes recommended",
  "",
  "**1 open issue**",
  "",
  "**What changed in this PR**",
  "",
  "Adds a `RetryPolicy` to the HTTP client so that 5xx responses and connection errors are retried with exponential backoff and jitter.",
  "",
  "**Changes:**",
  "- Adds a `retry` module with `RetryPolicy::run` and a default of three attempts.",
  "- Routes `Client::send` through the policy, with `Client::with_retry` to override or disable it.",
  "",
  "| File | Description |",
  "| ---- | ----------- |",
  "| src/retry.rs | New retry policy with exponential backoff. |",
  "| src/client.rs | Sends every request through the policy. |",
  "| README.md | Documents retries and how to turn them off. |",
  "| Cargo.toml | Adds the `rand` dependency for jitter. |",
  "",
  "Review effort: Balanced",
].join("\n");
const COPILOT_LINE = [
  "**Treat every 2xx status as success**",
  "",
  "Only `200 OK` counts as success here, so a `201 Created` or `204 No Content` response becomes `Error::Status`. Callers will see a failure for a request that worked, and if `is_retryable()` ever covers those statuses the request is sent again.",
  "```suggestion",
  "                    s if s.is_success() => Ok(resp),",
  "```",
].join("\n");

const THREADS = [
  {
    id: "t1", path: "src/retry.rs", line: 33, review: "bob",
    hunk: ["                Err(e) if attempt < self.attempts && e.is_retryable() => {", "                    let delay = self.base_delay * 2u32.pow(attempt);", "                    tokio::time::sleep(delay + jitter()).await;"],
    comments: [
      { who: "bob", ago: "3d ago", body: "`jitter()` isn't defined anywhere in this crate, so this won't compile." },
      { who: "alice", ago: "3d ago", body: "Good catch, it was in my stash. Added it in 3c4d5e6." },
    ],
  },
  {
    id: "t2", path: "src/retry.rs", line: 32, review: "bob", resolved: true,
    hunk: ["                    let delay = self.base_delay * 2u32.pow(attempt);"],
    comments: [
      { who: "bob", ago: "3d ago", body: "`2u32.pow(attempt)` panics in debug builds once `attempt` reaches 32." },
      { who: "alice", ago: "20h ago", body: "Switched to `checked_pow` with a cap." },
    ],
  },
  {
    id: "t4", path: "README.md", line: 16, review: "bob", outdated: true,
    hunk: ["## Retries", "", "Requests that fail are retried up to three times."],
    comments: [{ who: "bob", ago: "3d ago", body: "Worth saying that only idempotent requests are retried." }],
  },
  {
    id: "t5", path: "src/client.rs", line: 32, review: COPILOT,
    hunk: ["                match resp.status() {", "                    StatusCode::OK => Ok(resp),"],
    comments: [{ who: COPILOT, ago: "4d ago", md: true, body: COPILOT_LINE }],
  },
  {
    id: "t3", path: "src/client.rs", line: 21, review: "carol",
    hunk: ["    pub fn with_retry(mut self, retry: RetryPolicy) -> Self {"],
    comments: [{ who: "carol", ago: "3d ago", body: "Not blocking: a `RetryPolicy::builder()` might read better than `with_retry(RetryPolicy { .. })` once there are more knobs." }],
  },
];

const PRS = [
  { n: 42, title: "Retry failed requests with exponential backoff", by: "alice", upd: "19h ago", branch: "alice/retry-backoff", add: 63, del: 6, labels: ["enhancement"], state: "open", checks: "fail", review: "changes" },
  { n: 41, title: "Bump tokio from 1.41.1 to 1.42.0", by: "app/dependabot", upd: "2d ago", branch: "dependabot/cargo/tokio-1.42.0", add: 3, del: 3, labels: [], state: "open", checks: "ok", review: "ok" },
  { n: 39, title: "WIP: streaming response bodies", by: "carol", upd: "4d ago", branch: "carol/streaming", add: 210, del: 88, labels: [], state: "open", draft: true, checks: "run" },
  { n: 36, title: "Document the default request timeout", by: "dave", upd: "16d ago", branch: "dave/timeout-docs", add: 12, del: 1, labels: ["docs"], state: "open", checks: "none" },
  { n: 35, title: "Send a User-Agent header", by: "bob", upd: "3w ago", branch: "bob/user-agent", add: 9, del: 1, labels: [], state: "merged", checks: "ok", review: "ok" },
  { n: 33, title: "Switch the HTTP client to ureq", by: "erin", upd: "1mo ago", branch: "erin/ureq", add: 140, del: 162, labels: [], state: "closed", checks: "fail" },
];
const LIST_STATES = ["open", "merged", "closed", "all"];

const CANNED = {
  pr: "Thanks for the reviews! The clippy failure is fixed in the latest push.",
  reply: "Done, fixed in the latest push.",
  line: "Could this use `saturating_mul` instead?",
  COMMENTED: "A few small notes, nothing blocking.",
  REQUEST_CHANGES: "The cap needs a test before this goes in.",
};

// The agent in the left pane: fixes the clippy failure, then pushes.
const AGENT_STEPS = [
  { t: "tool", tool: "Bash", arg: "cargo clippy -- -D warnings", out: "error: manual saturating arithmetic (src/retry.rs:34)", bad: true },
  { t: "tool", tool: "Read", arg: "src/retry.rs" },
  { t: "tool", tool: "Edit", arg: "src/retry.rs" },
  { t: "tool", tool: "Bash", arg: "cargo clippy -- -D warnings" },
  { t: "tool", tool: "Bash", arg: "cargo test", out: "test result: ok. 14 passed" },
  { t: "tool", tool: "Bash", arg: 'git commit -am "Fix clippy lint" && git push' },
  { t: "msg", text: "Pushed 4d5e6f7 to alice/retry-backoff. CI is running again on ", link: true },
];

// ---------- state ----------
const clone = (x) => JSON.parse(JSON.stringify(x));
function initial() {
  return {
    view: "pr", tab: 0, diff: null, cursor: 1, range: null,
    sel: { conv: 0, commits: 0, checks: 0, files: 0, list: 0 },
    listState: 0, threads: clone(THREADS), commits: clone(COMMITS), checks: clone(CHECKS),
    extra: [], myReview: null, expanded: {}, drafts: {},
    modal: null, closed: false,
    agent: { step: 0, beat: 0, lines: [{ t: "tool", tool: "Bash", arg: "gh pr checks 42", out: "✗ CI / clippy  fail  1m29s", bad: true }], pushedAt: null },
    now: 0, ciStage: 0, // 0 before the push is seen, 1 re-running, 2 all green
  };
}
let s = initial();

// ---------- helpers ----------
const lr = (left, right, cls = "") => `<div class="t-row pr-lr ${cls}"><span>${left}</span><span>${right}</span></div>`;
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const thread = (id) => s.threads.find((t) => t.id === id);
const tLabel = (t) => `${t.path}:${t.start ? `${t.start}-` : ""}${t.line}`;
const openThreads = (path) => s.threads.filter((t) => !t.resolved && (!path || t.path === path)).length;
const CHECK_GLYPH = { ok: ["✓", "c-green"], fail: ["✗", "c-red"], run: ["●", "c-yellow"], none: ["○", "dim"] };

function checkSummary() {
  const c = { ok: 0, fail: 0, run: 0 };
  s.checks.forEach((x) => c[x.st]++);
  return c;
}
function checksGlyph() {
  const c = checkSummary();
  return c.fail ? CHECK_GLYPH.fail : c.run ? CHECK_GLYPH.run : CHECK_GLYPH.ok;
}
function reviewers() {
  const list = [
    { who: "carol", st: "APPROVED", ago: "3d ago" },
    { who: "bob", st: "CHANGES_REQUESTED", ago: "3d ago", rerequested: true },
    { who: COPILOT, st: "COMMENTED", ago: "4d ago" },
    { who: "@acme/core", st: "REQUESTED" },
  ];
  if (s.myReview) list.push({ who: ME, st: s.myReview, ago: "just now" });
  return list;
}
const REVIEW_GLYPH = { APPROVED: ["✓", "c-green"], CHANGES_REQUESTED: ["±", "c-red"], COMMENTED: ["◆", "dim"], REQUESTED: ["○", "c-yellow"] };
const REVIEW_VERB = { APPROVED: "approved these changes", CHANGES_REQUESTED: "requested changes", COMMENTED: "reviewed" };

// The Conversation tab, in order: one stop per item, and one per review thread.
function stops() {
  const base = [
    { k: "desc" },
    { k: "commits", who: "alice", shas: [0, 1], ago: "4d ago" },
    { k: "review", who: COPILOT, assoc: "Bot", st: "COMMENTED", ago: "4d ago", md: true, body: COPILOT_REVIEW, threads: ["t5"] },
    { k: "comment", who: "dave", assoc: "Contributor", ago: "4d ago", body: "This would fix the flaky `sync` job we see every Monday. Thanks for picking it up!", react: "♥ 2" },
    { k: "review", who: "bob", st: "CHANGES_REQUESTED", ago: "3d ago", body: "Nice approach. Two things before this goes in: `jitter()` isn't defined anywhere, and the delay can overflow for large attempt counts.", threads: ["t1", "t2", "t4"] },
    { k: "review", who: "carol", st: "APPROVED", ago: "3d ago", body: "", threads: ["t3"] },
    { k: "commits", who: "alice", shas: [2], ago: "20h ago" },
    { k: "comment", who: "alice", assoc: "Member", ago: "19h ago", body: "@bob pushed a fix for the overflow, and `jitter()` now lives in `retry.rs`. Could you take another look?" },
    ...s.extra,
    { k: "merge" },
  ];
  const out = [];
  for (const it of base) {
    out.push(it);
    for (const id of it.threads || []) out.push({ k: "thread", id });
  }
  return out;
}
const convCount = () => 2 + 3 + s.extra.filter((x) => x.k === "comment" || x.k === "review").length + s.threads.length;

// ---------- rendering: pieces ----------
function header(narrow) {
  const [g, c] = checksGlyph();
  const tabs = narrow
    ? [`Conv ${convCount()}`, `Commits ${s.commits.length}`, `Checks ${s.checks.length}`, `Files ${FILES.length}`]
    : [`Conversation ${convCount()}`, `Commits ${s.commits.length}`, `Checks ${s.checks.length}`, `Files changed ${FILES.length}`];
  let h = row(`${sp("bold", "Retry failed requests with exponential backoff")} ${sp("dim", `${REPO}#42`)}`);
  h += row(`<span class="pr-pill"> Open </span> ${sp("dim", `alice wants to merge ${plural(s.commits.length, "commit")} into main from alice/retry-backoff`)}  ${sp("c-green", "+63")} ${sp("c-red", "−6")}`);
  h += row(tabs.map((t, i) => (i === s.tab ? `<span class="pr-tab-on">${esc(t)}</span>` : sp("dim", t))).join(sp("dim", " │ ")) + `   ${sp(c, g)}`);
  return h;
}

function body(text) {
  return `<div class="t-wrap">${esc(text)}</div>`;
}

// The plugin renders comment bodies as markdown. Here only the Copilot bodies
// need it: headings and **bold** in bold, `code` as a pill, bullets as •,
// pipe tables as aligned columns, and a ```suggestion block as a suggested
// change.
function mdInline(t) {
  return esc(t)
    .replace(/`([^`]+)`/g, '<span class="md-code">$1</span>')
    .replace(/\*\*([^*]+)\*\*/g, '<span class="bold">$1</span>');
}
function md(text) {
  const lines = text.split("\n");
  let h = "";
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l.startsWith("```")) {
      const code = [];
      while (++i < lines.length && !lines[i].startsWith("```")) code.push(lines[i]);
      if (l.slice(3).trim() === "suggestion") h += row(sp("dim", "Suggested change:"));
      h += code.map((c) => row(`<span class="md-block">${esc(c)}</span>`)).join("");
    } else if (l.startsWith("|") && (lines[i + 1] || "").match(/^\|[\s|:-]+\|$/)) {
      const cells = (r) => r.slice(1, -1).split("|").map((c) => c.trim());
      const head = cells(l);
      i++;
      let g = head.map((c) => `<span class="bold">${mdInline(c)}</span>`).join("");
      while ((lines[i + 1] || "").startsWith("|")) g += cells(lines[++i]).map((c) => `<span>${mdInline(c)}</span>`).join("");
      h += `<div class="md-table" style="grid-template-columns:repeat(${head.length},auto)">${g}</div>`;
    } else if (/^#{1,6} /.test(l)) h += row(sp("bold", l.replace(/^#+ /, "")));
    else if (l.startsWith("- ")) h += `<div class="t-wrap">• ${mdInline(l.slice(2))}</div>`;
    else if (!l.trim()) h += row("");
    else h += `<div class="t-wrap">${mdInline(l)}</div>`;
  }
  return h;
}

function threadCard(t, { selected = false, inDiff = false } = {}) {
  const right = t.resolved ? "Resolved" : t.outdated ? "Outdated" : t.mine ? "New" : "";
  const cls = `box pr-thread ${selected ? "on" : ""}`;
  const title = `<div class="box-title c-blue">${esc(tLabel(t))}</div>${right ? `<div class="box-right dim">${right}</div>` : ""}`;
  if (t.resolved && !s.expanded[t.id]) {
    return `<div class="${cls}">${title}${row(sp("dim", `▸ ${plural(t.comments.length, "comment")}, resolved · Enter shows it · x unresolves`))}</div>`;
  }
  let h = "";
  if (!inDiff) h += t.hunk.map((l) => row(`${sp("c-green", "+")} <span class="pr-code">${esc(l)}</span>`)).join("") + `<div class="pr-sep"></div>`;
  h += t.comments.map((c, i) => `${i ? `<div class="pr-sep"></div>` : ""}${row(`${sp("bold", c.who)} ${sp("dim", `· ${c.ago}`)}`)}${c.md ? md(c.body) : body(c.body)}`).join("");
  h += row(sp("dim", `a reply · x ${t.resolved ? "unresolve" : "resolve"}${t.resolved ? " · Enter hides it" : ""}`));
  return `<div class="${cls}">${title}${h}</div>`;
}

function descLines() {
  return DESC.map(([k, t]) => {
    if (k === "h") return row(sp("bold", t));
    if (k === "li") return row(`• ${esc(t)}`);
    if (k === "x") return row(`☑ ${esc(t)}`);
    if (k === "o") return row(`☐ ${esc(t)}`);
    if (k === "p") return body(t);
    return row("");
  }).join("");
}

function mergeBox(selected) {
  const revs = reviewers();
  const changes = revs.some((r) => r.st === "CHANGES_REQUESTED");
  const approved = revs.some((r) => r.st === "APPROVED");
  const c = checkSummary();
  let h = "";
  if (changes) h += row(`${sp("c-red", "±")} ${sp("bold", "Changes requested")}`);
  else if (approved) h += row(`${sp("c-green", "✓")} ${sp("bold", "Approved")}`);
  else h += row(`${sp("c-yellow", "○")} ${sp("bold", "Review required")}`);
  for (const r of revs) {
    const [g, cl] = REVIEW_GLYPH[r.st];
    const what = r.st === "REQUESTED" ? "review requested" : `${REVIEW_VERB[r.st]} · ${r.ago}${r.rerequested ? " · re-requested" : ""}`;
    h += row(`  ${sp(cl, g)} ${esc(r.who)} ${sp("dim", what)}`);
  }
  if (c.fail) h += row(`${sp("c-red", "✗")} ${sp("bold", "Some checks were not successful")}`);
  else if (c.run) h += row(`${sp("c-yellow", "●")} ${sp("bold", "Some checks haven't completed yet")}`);
  else h += row(`${sp("c-green", "✓")} ${sp("bold", "All checks have passed")}`);
  h += row(sp("dim", `  ${[c.ok && `${c.ok} successful`, c.fail && `${c.fail} failing`, c.run && `${c.run} in progress`].filter(Boolean).join(", ")}`));
  h += changes ? row(`${sp("c-yellow", "○")} ${sp("bold", "Merging is blocked")}`) : row(`${sp("c-green", "✓")} ${sp("bold", "Ready to merge")}`);
  h += row(sp("c-blue", PR_URL));
  return `<div class="box pr-card ${selected ? "on" : ""}"><div class="box-title">Merge status</div>${h}</div>`;
}

function stopHtml(st, selected) {
  const card = (title, right, inner) =>
    `<div class="box pr-card ${selected ? "on" : ""}"><div class="box-title">${title}</div>${right ? `<div class="box-right dim">${esc(right)}</div>` : ""}${inner}</div>`;
  switch (st.k) {
    case "desc":
      return ["●", "c-fg", card(`${sp("bold", "alice")} ${sp("dim", "opened this pull request · 4d ago")}`, "Author", descLines())];
    case "commits": {
      const head = row(`${sp("bold", st.who)} ${sp("dim", `added ${plural(st.shas.length, "commit")} · ${st.ago}`)}`, selected ? "sel" : "");
      return ["○", "dim", `<div class="pr-commits">${head}${st.shas.map((i) => row(`    ${sp("c-cyan", s.commits[i].sha)} ${esc(s.commits[i].msg)}`)).join("")}</div>`];
    }
    case "comment":
      return ["●", "c-fg", card(`${sp("bold", st.who)} ${sp("dim", `commented · ${st.ago}`)}`, st.assoc, body(st.body) + (st.react ? row(sp("dim", st.react)) : ""))];
    case "review": {
      const [g, c] = REVIEW_GLYPH[st.st];
      const n = (st.threads || []).length;
      const title = `${sp("bold", st.who)} ${sp("dim", `${REVIEW_VERB[st.st]} · ${st.ago}${n && !st.body ? ` · ${plural(n, "conversation")}` : ""}`)}`;
      if (!st.body) return [g, c, `<div class="pr-commits">${row(title, selected ? "sel" : "")}</div>`];
      return [g, c, card(title, st.assoc || "", st.md ? md(st.body) : body(st.body))];
    }
    case "thread":
      return ["├────", "dim", threadCard(thread(st.id), { selected })];
    case "merge":
      return ["", "", mergeBox(selected)];
  }
}

function sidebar() {
  let h = row(sp("bold", "Reviewers"));
  for (const r of reviewers()) {
    const [g, c] = REVIEW_GLYPH[r.st];
    h += row(`${sp(c, g)} ${esc(r.who)}${r.rerequested ? ` ${sp("c-yellow", "↻")}` : ""}`);
  }
  h += row("") + row(sp("bold", "Assignees")) + row("alice") + row("");
  h += row(sp("bold", "Labels")) + row(`<span class="pr-label l-cyan">enhancement</span>`) + row(`<span class="pr-label l-mag">networking</span>`) + row("");
  const resolved = s.threads.filter((t) => t.resolved).length;
  h += row(sp("bold", "Conversations")) + row(`${openThreads()} open, ${sp("dim", `${resolved} resolved`)}`);
  return `<div class="pr-side">${h}</div>`;
}

// ---------- rendering: views ----------
function conversation(narrow) {
  const all = stops();
  const items = all.map((st, i) => {
    const sel = i === s.sel.conv;
    const [g, gc, html] = stopHtml(st, sel);
    return `<div class="tl tl-${st.k} ${sel ? "selected" : ""}"${sel ? " data-sel" : ""}><div class="tl-g"><span class="${gc}">${g}</span></div><div class="tl-b">${html}</div></div>`;
  });
  return `<div class="pr-main"><div class="scroll pr-conv">${items.join("")}</div>${narrow ? "" : sidebar()}</div>`;
}

function commitsView() {
  return `<div class="scroll pr-list">${s.commits.map((c, i) => {
    const on = i === s.sel.commits;
    return lr(`${on ? sp("c-cyan", "▌") : " "} ${sp("c-cyan", c.sha)}  ${esc(c.msg)}`, sp("dim", `alice · ${c.ago}`), on ? "sel" : "") .replace("<div", on ? "<div data-sel" : "<div");
  }).join("")}</div>`;
}

function checksView() {
  const c = checkSummary();
  let h = row(sp("dim", `${s.checks.length} checks · ${c.ok} successful, ${c.fail} failing, ${c.run} in progress, 0 skipped`));
  h += s.checks.map((x, i) => {
    const on = i === s.sel.checks;
    const [g, gc] = CHECK_GLYPH[x.st];
    return lr(`${on ? sp("c-cyan", "▌") : " "} ${sp(gc, g)} ${esc(x.name)}`, sp("dim", x.dur), on ? "sel" : "");
  }).join("");
  const cur = s.checks[s.sel.checks];
  return `<div class="col" style="flex:1;min-height:0"><div class="scroll pr-list" style="flex:1">${h}</div>${row(sp("c-blue", cur.url))}</div>`;
}

function filesView() {
  let h = row(`${sp("bold", `${FILES.length} files changed`)} ${sp("c-green", "+63")} ${sp("c-red", "−6")}   ${sp("dim", "Enter to view the diff and comment on lines")}`);
  h += FILES.map((f, i) => {
    const on = i === s.sel.files;
    const [a, d] = FILE_STATS[f.path];
    const n = openThreads(f.path);
    return lr(`${on ? sp("c-cyan", "▌") : " "} ${sp(f.status === "A" ? "c-green" : "c-yellow", f.status)} ${esc(f.path)}`, `${sp("c-green", `+${a}`)} ${sp("c-red", `−${d}`)}${n ? `  ${sp("c-yellow", `${n} open`)}` : ""}`, on ? "sel" : "");
  }).join("");
  return `<div class="scroll pr-list">${h}</div>`;
}

function diffView() {
  const f = FILES[s.diff];
  const [a, d] = FILE_STATS[f.path];
  let h = row(`${sp(f.status === "A" ? "c-green" : "c-yellow", f.status)} ${sp("bold", f.path)}  ${sp("c-green", `+${a}`)} ${sp("c-red", `−${d}`)}  ${sp("dim", `file ${s.diff + 1}/${FILES.length}`)}${s.range != null ? `  ${sp("c-yellow", "range: c to comment, v to cancel")}` : ""}`);
  const lo = s.range == null ? -1 : Math.min(s.range, s.cursor);
  const hi = s.range == null ? -1 : Math.max(s.range, s.cursor);
  let rows = "";
  f.rows.forEach((r, i) => {
    const cur = i === s.cursor;
    const cls = ["pr-dl", cur ? "pr-cur" : i >= lo && i <= hi ? "pr-range" : ""].join(" ");
    if (r.kind === "@") rows += `<div class="t-row ${cls}"${cur ? " data-sel" : ""}>${sp("c-cyan", r.text)}</div>`;
    else {
      const num = String(r.kind === "-" ? r.old : r.n).padStart(5);
      const c = r.kind === "+" ? "c-green" : r.kind === "-" ? "c-red" : "pr-code";
      rows += `<div class="t-row ${cls}"${cur ? " data-sel" : ""}>${sp("dim", num)} ${sp(c, `${r.kind} ${r.text}`)}</div>`;
      if (r.kind !== "-") {
        for (const t of s.threads.filter((t) => !t.outdated && t.path === f.path && t.line === r.n)) {
          rows += `<div class="pr-diff-thread">${threadCard(t, { inDiff: true, selected: cur })}</div>`;
        }
      }
    }
  });
  return `<div class="col" style="flex:1;min-height:0">${h}<div class="scroll pr-diff" style="flex:1">${rows}</div></div>`;
}

function listView(narrow) {
  const st = LIST_STATES[s.listState];
  const prs = PRS.filter((p) => st === "all" || p.state === st);
  let h = row(`${sp("bold", REPO)} ${sp("dim", `· Pull requests · ${st} (${prs.length})`)}`) + `<div class="pr-rule"></div>`;
  const items = prs.map((p, i) => {
    const on = i === s.sel.list;
    const icon = p.state === "merged" ? ["⇄", "c-mag"] : p.state === "closed" ? ["⊘", "c-red"] : p.draft ? ["◌", "dim"] : ["●", "c-green"];
    const [cg, cc] = CHECK_GLYPH[p.checks];
    const rv = p.review === "changes" ? sp("c-red", "±") : p.review === "ok" ? sp("c-green", "✓") : " ";
    const bar = on ? sp("c-cyan", "▌") : " ";
    const meta = `#${p.n} by ${p.by} · updated ${p.upd}${narrow ? "" : ` · ${p.branch}`} · `;
    return `<div class="pr-item ${on ? "sel" : ""}"${on ? " data-sel" : ""}>${lr(`${bar}${sp(icon[1], icon[0])} ${sp("bold", p.title)}`, `${sp(cc, cg)} ${rv}`)}${row(`${bar}  ${sp("dim", meta)}${sp("c-green", `+${p.add}`)} ${sp("c-red", `−${p.del}`)}${p.labels.map((l) => ` <span class="pr-label ${l === "docs" ? "l-blue" : "l-cyan"}">${esc(l)}</span>`).join("")}`)}</div>`;
  });
  return `<div class="col" style="flex:1;min-height:0">${h}<div class="scroll pr-list" style="flex:1">${items.join("") || row(sp("dim", `No ${st} pull requests.`))}</div></div>`;
}

const FOOTS = {
  list: "↑↓ select · Enter open · o open link · s state · r refresh · ? help · q quit",
  conv: "↑↓ items · c comment · R review · a reply · x resolve · Tab next · Esc back · ? help",
  commits: "↑↓ move · R review · r refresh · w browser · Tab next · Esc back · ? help",
  checks: "↑↓ move · R review · r refresh · w browser · Tab next · Esc back · ? help",
  files: "↑↓ files · Enter diff · R review · Tab next · Esc back · ? help",
  diff: "↑↓ lines · c comment · v range · a reply · x resolve · [ ] file · n/p hunk · Esc files",
};
const footKey = () => (s.view === "list" ? "list" : s.diff != null ? "diff" : ["conv", "commits", "checks", "files"][s.tab]);

const HELP = [
  ["Everywhere", null], ["↑↓ / j k", "move"], ["PgUp PgDn", "page"], ["g / G", "top / bottom"], ["r", "refresh from GitHub"],
  ["o", "open a pull request: paste a URL, OWNER/REPO#N or #N"], ["? / q", "help / quit"],
  ["Pull request list", null], ["Enter", "open the pull request"], ["s", "open → merged → closed → all"],
  ["Pull request", null], ["Tab, 1-4", "switch tab"], ["Esc", "back"], ["c", "comment (in a diff: on the line)"],
  ["R", "submit a review: approve, changes, comment"], ["a", "reply to the selected review thread"], ["x", "resolve or unresolve that thread"],
  ["Enter", "show/hide resolved threads; open a file's diff"], ["w", "open in the browser"],
  ["Diff", null], ["v", "start/stop a line range for a comment"], ["n / p", "next / previous hunk"], ["[ / ]", "previous / next file"],
  ["Composer", null], ["Ctrl+S", "finish, then y to send"], ["Esc", "nothing is lost; Ctrl+C discards"],
];

function modalHtml() {
  const m = s.modal;
  const box = (title, inner, cls = "") => `<div class="modal pr-modal ${cls}"><div class="t-row bold c-cyan">${esc(title)}</div>${inner}</div>`;
  if (m.type === "help") {
    return box("Keys", `<div class="scroll" style="max-height:440px">${HELP.map(([k, v]) => (v == null ? row(sp("bold", k)) : row(`  ${sp("c-cyan", k.padEnd(12))} ${esc(v)}`))).join("")}</div>${row(sp("dim", "any key to close"))}`);
  }
  if (m.type === "review") {
    return box("Submit review", `${row(`  ${sp("bold", "a")} ${sp("c-green", "✓")} Approve`)}${row(`  ${sp("bold", "r")} ${sp("c-red", "±")} Request changes`)}${row(`  ${sp("bold", "c")} ◆ Comment`)}${row("")}${row(sp("dim", "any other key cancels"))}`);
  }
  if (m.type === "compose") {
    const lines = m.text.split("\n");
    const text = lines.map((l, i) => row(`${esc(l)}${i === lines.length - 1 ? `<span class="cursor">&nbsp;</span>` : ""}`, "t-wrap")).join("");
    const hint = m.text ? "" : row(sp("dim", m.kind === "APPROVED" ? "(optional) type a comment, or Ctrl+S to approve without one" : "type here, or press Ctrl+S and the demo types for you"));
    return box(m.title, `<div class="pr-compose">${text}${hint}</div><div class="pr-sep"></div>${row(sp("dim", "Ctrl+S done  Ctrl+C discard  Enter new line  Esc keep for later"))}`);
  }
  if (m.type === "send") {
    return box("Confirm", `${row(esc(m.question))}${m.text ? `<div class="pr-quote">${body(m.text)}</div>` : ""}${row("")}${row(`${sp("bold", "y")} send   ${sp("bold", "n")} keep editing`)}`, "warn");
  }
  if (m.type === "confirm") {
    return box("Confirm", `${row(esc(m.question))}${row(sp("c-blue", m.detail))}${row("")}${row(`${sp("bold", "y")} yes   ${sp("dim", "any other key no")}`)}`, "warn");
  }
  if (m.type === "open") {
    return box("Open a pull request", `${row(`› ${esc(m.text)}<span class="cursor">&nbsp;</span>`)}${row(sp("dim", "A URL, OWNER/REPO#N or a number. Empty: the demo pastes a link."))}${row("")}${row(sp("dim", "Enter open · Esc cancel"))}`);
  }
  return "";
}

function renderPlugin(ctx) {
  if (s.closed) {
    return `<div class="screen" style="justify-content:center;align-items:center;text-align:center">${row(sp("dim", "[pane closed]"))}${row("Press any key to reopen the PR viewer")}</div>`;
  }
  let h = `<div class="screen ${ctx.narrow ? "pr-narrow" : ""}">`;
  if (s.view === "list") h += listView(ctx.narrow);
  else {
    h += header(ctx.narrow);
    h += `<div class="screen-main">`;
    if (s.diff != null) h += diffView();
    else h += [conversation, commitsView, checksView, filesView][s.tab](ctx.narrow);
    h += `</div>`;
  }
  h += `<div class="screen-foot">${esc(FOOTS[footKey()])}</div>`;
  if (s.modal) h += modalHtml();
  return h + `</div>`;
}

function renderAgentPane() {
  const link = `<span class="c-blue pr-link" data-click="open-pr" title="Ctrl+click in herdr opens it in the viewer">${PR_URL}</span>`;
  let h = row(`${sp("dim", ">")} fix the failing clippy check on`, "t-wrap") + row(`  ${link}`) + row("");
  for (const l of s.agent.lines) {
    if (l.t === "msg") { h += `<div class="t-wrap">${sp("bold", "⏺")} ${esc(l.text)}${l.link ? link : ""}</div>`; continue; }
    const c = l.bad ? "c-red" : "c-green";
    h += row(`${sp(c, "⏺")} ${sp("bold", l.tool)}(${esc(l.arg)})`);
    h += row(sp(l.bad ? "c-red" : "dim", `  ⎿ ${l.out || "ok"}`));
  }
  const busy = s.agent.step < AGENT_STEPS.length;
  return `<div class="screen"><div class="col" style="flex:1;overflow:hidden">${h}</div>${row(busy ? sp("c-yellow", "✻ Working… (esc to interrupt)") : sp("dim", "Click the link to open it in the viewer."))}<div class="box" style="margin-top:6px;padding:2px 6px">${row(`&gt; <span class="cursor">&nbsp;</span>`)}</div></div>`;
}

function renderBar() {
  const busy = s.agent.step < AGENT_STEPS.length;
  return `<span class="h-name">herdr</span><span class="h-ws on">1 rocket</span><span class="h-ws">2 notes</span><span class="h-right">${busy ? "<b>●</b> 1 working" : "○ 1 idle"}</span>`;
}

// ---------- actions ----------
function compose(kind, title, extra = {}) {
  const key = `${kind}:${extra.threadId || extra.at || ""}`;
  s.modal = { type: "compose", kind, title, text: s.drafts[key] || "", key, ...extra };
}

function send(ctx) {
  const m = s.modal.compose;
  delete s.drafts[m.key];
  s.modal = null;
  if (m.kind === "pr") {
    s.extra.push({ k: "comment", who: ME, assoc: "Member", ago: "just now", body: m.text });
    ctx.toast("Comment sent (simulated: nothing left this page)");
  } else if (m.kind === "reply") {
    thread(m.threadId).comments.push({ who: ME, ago: "just now", body: m.text });
    ctx.toast("Reply sent (simulated)");
  } else if (m.kind === "line") {
    const id = `n${s.threads.length + 1}`;
    s.threads.push({ id, path: m.path, line: m.line, start: m.start, mine: true, hunk: m.hunk, comments: [{ who: ME, ago: "just now", body: m.text }] });
    s.extra.push({ k: "review", who: ME, st: "COMMENTED", ago: "just now", body: "", threads: [id] });
    s.range = null;
    ctx.toast("Line comment posted (simulated)");
  } else {
    s.myReview = m.kind;
    s.extra.push({ k: "review", who: ME, st: m.kind, ago: "just now", body: m.text, threads: [] });
    ctx.toast(`Review submitted: ${REVIEW_VERB[m.kind]} (simulated)`);
  }
}

function refresh(ctx) {
  if (s.agent.pushedAt == null) { ctx.toast("Refreshed: no changes"); return; }
  if (s.ciStage === 0) {
    s.ciStage = 1;
    s.commits.push({ sha: "4d5e6f7", msg: "Fix clippy lint", ago: "just now" });
    s.extra.push({ k: "commits", who: "alice", shas: [s.commits.length - 1], ago: "just now" });
    s.checks = s.checks.map((c) => ({ ...c, st: c.name === "codecov/patch" ? "ok" : "run", dur: "", url: c.url.replace("runs/1", "runs/3").replace("runs/2", "runs/4") }));
    ctx.toast("Refreshed: 1 new commit, checks running again");
  } else if (s.ciStage === 1 && s.now - s.agent.pushedAt >= 12) {
    s.ciStage = 2;
    const durs = ["4m 2s", "5m 21s", "1m 31s", "6m 40s", ""];
    s.checks = s.checks.map((c, i) => ({ ...c, st: "ok", dur: durs[i] }));
    ctx.toast("Refreshed: all checks have passed");
  } else ctx.toast(s.ciStage === 1 ? "Refreshed: checks still running" : "Refreshed: no changes");
}

function openPr(ctx, how) {
  Object.assign(s, { view: "pr", tab: 0, diff: null, modal: null, closed: false });
  s.sel.conv = 0;
  ctx.toast(how);
}

// ---------- keys ----------
const isDown = (k) => k === "j" || k === "ArrowDown";
const isUp = (k) => k === "k" || k === "ArrowUp";
function move(k, cur, n) {
  if (isDown(k)) return Math.min(n - 1, cur + 1);
  if (isUp(k)) return Math.max(0, cur - 1);
  if (k === "PageDown") return Math.min(n - 1, cur + 8);
  if (k === "PageUp") return Math.max(0, cur - 8);
  if (k === "g" || k === "Home") return 0;
  if (k === "G" || k === "End") return n - 1;
  return null;
}

function typeInto(m, k) {
  if (k === "Space") m.text += " ";
  else if (k === "Backspace") m.text = m.text.slice(0, -1);
  else if (k.length === 1) m.text += k;
  else return false;
  return true;
}

function modalKey(k, ctx) {
  const m = s.modal;
  if (m.type === "help") { s.modal = null; return true; }
  if (m.type === "review") {
    const kind = { a: "APPROVED", r: "CHANGES_REQUESTED", c: "COMMENTED" }[k];
    s.modal = null;
    if (kind) compose(kind, { APPROVED: "Approve #42", CHANGES_REQUESTED: "Request changes on #42", COMMENTED: "Review comment on #42" }[kind]);
    return true;
  }
  if (m.type === "compose") {
    if (k === "C-s") {
      if (!m.text && m.kind !== "APPROVED") m.text = CANNED[m.kind];
      const q = { pr: `Send this comment to ${REPO}#42?`, reply: `Reply on ${m.title.replace("Reply to ", "")}?`, line: `Comment on ${m.title.replace("Comment on ", "")}?`, APPROVED: `Approve ${REPO}#42?`, CHANGES_REQUESTED: `Request changes on ${REPO}#42?`, COMMENTED: `Submit a review comment on ${REPO}#42?` }[m.kind];
      s.modal = { type: "send", question: q, text: m.text, compose: m };
    } else if (k === "C-c") { delete s.drafts[m.key]; s.modal = null; ctx.toast("Discarded"); }
    else if (k === "Escape") { s.drafts[m.key] = m.text; s.modal = null; if (m.text) ctx.toast("Kept: it's there when you come back"); }
    else if (k === "Enter") m.text += "\n";
    else if (k.startsWith("C-") || !typeInto(m, k)) return k.startsWith("C-") ? false : true;
    return true;
  }
  if (m.type === "send") {
    if (k === "y") send(ctx);
    else if (k === "n" || k === "Escape") s.modal = m.compose;
    return true;
  }
  if (m.type === "confirm") {
    if (k === "y") { m.run(); ctx.toast(m.done); }
    s.modal = null;
    return true;
  }
  if (m.type === "open") {
    if (k === "Escape") s.modal = null;
    else if (k === "Enter") {
      const t = m.text.trim() || PR_URL;
      const n = (t.match(/pull\/(\d+)/) || t.match(/#?(\d+)\s*$/) || [])[1];
      if (n === "42" && (!/\//.test(t) || /acme\/rocket/i.test(t))) openPr(ctx, `Opened ${REPO}#42`);
      else { s.modal = null; ctx.toast(n ? `Demo: only ${REPO}#42 has data` : "Not a pull request link"); }
    } else typeInto(m, k);
    return true;
  }
  return false;
}

function threadAtCursor() {
  const f = FILES[s.diff], r = f.rows[s.cursor];
  if (!r || r.kind === "-" || r.kind === "@") return null;
  return s.threads.find((t) => !t.outdated && t.path === f.path && t.line === r.n);
}

function askResolve(t) {
  if (!t) return false;
  s.modal = {
    type: "confirm", question: `${t.resolved ? "Unresolve" : "Resolve"} conversation in ${REPO}#42?`, detail: tLabel(t),
    done: t.resolved ? "Conversation unresolved (simulated)" : "Conversation resolved (simulated)",
    run: () => { t.resolved = !t.resolved; s.expanded[t.id] = false; },
  };
  return true;
}

function diffKey(k, ctx) {
  const f = FILES[s.diff];
  const m = move(k, s.cursor, f.rows.length);
  if (m != null) { s.cursor = m; return true; }
  if (k === "Escape" || k === "Backspace") { s.diff = null; s.range = null; return true; }
  if (k === "]" || k === "[") {
    s.diff = (s.diff + (k === "]" ? 1 : FILES.length - 1)) % FILES.length;
    s.sel.files = s.diff; s.cursor = 1; s.range = null;
    return true;
  }
  if (k === "n" || k === "p") {
    const hs = f.hunks;
    const next = k === "n" ? hs.find((h) => h > s.cursor) : [...hs].reverse().find((h) => h < s.cursor - 1);
    if (next == null) ctx.toast(k === "n" ? "Last hunk" : "First hunk");
    else s.cursor = next + 1;
    return true;
  }
  if (k === "v") {
    s.range = s.range == null ? s.cursor : null;
    return true;
  }
  if (k === "c") {
    const lo = Math.min(s.range ?? s.cursor, s.cursor), hi = Math.max(s.range ?? s.cursor, s.cursor);
    const rows = f.rows.slice(lo, hi + 1);
    if (rows.some((r) => r.kind === "@")) { ctx.toast(s.range == null ? "Pick a line, not the hunk header" : "A range must stay inside one hunk"); return true; }
    const last = rows[rows.length - 1], first = rows[0];
    const ln = (r) => r.n ?? r.old;
    const label = `${f.path}:${s.range != null && lo !== hi ? `${ln(first)}-` : ""}${ln(last)}`;
    compose("line", `Comment on ${label}`, { at: label, path: f.path, line: ln(last), start: s.range != null && lo !== hi ? ln(first) : null, hunk: rows.map((r) => r.text) });
    return true;
  }
  if (k === "a") {
    const t = threadAtCursor();
    if (t) compose("reply", `Reply to ${tLabel(t)}`, { threadId: t.id });
    else ctx.toast("No thread under the cursor");
    return true;
  }
  if (k === "x") { if (!askResolve(threadAtCursor())) ctx.toast("No thread under the cursor"); return true; }
  return false;
}

function key(k, ctx) {
  if (s.closed) { s.closed = false; return true; }
  if (s.modal) return modalKey(k, ctx);
  if (k === "?") { s.modal = { type: "help" }; return true; }
  if (k === "q") { s.closed = true; return true; }
  if (k === "o") { s.modal = { type: "open", text: "" }; return true; }
  if (k === "r") { refresh(ctx); return true; }

  if (s.view === "list") {
    const st = LIST_STATES[s.listState];
    const prs = PRS.filter((p) => st === "all" || p.state === st);
    const m = move(k, s.sel.list, prs.length);
    if (m != null) { s.sel.list = m; return true; }
    if (k === "s") { s.listState = (s.listState + 1) % LIST_STATES.length; s.sel.list = 0; return true; }
    if (k === "Enter") {
      const p = prs[s.sel.list];
      if (p && p.n === 42) openPr(ctx, `Opened ${REPO}#42`);
      else if (p) ctx.toast(`Demo: only #42 has data. The real thing opens #${p.n}.`);
      return true;
    }
    if (k === "Escape") { s.closed = true; return true; }
    return false;
  }

  if (s.diff != null && diffKey(k, ctx)) return true;
  if (s.diff == null) {
    if (k === "Tab") { s.tab = (s.tab + 1) % 4; return true; }
    if (["1", "2", "3", "4"].includes(k)) { s.tab = +k - 1; return true; }
    if (k === "Escape" || k === "Backspace") { s.view = "list"; s.sel.list = 0; return true; }
  }
  if (k === "R") { s.modal = { type: "review" }; return true; }
  if (k === "w") { ctx.toast(s.tab === 2 ? "Opened the check's details in the browser" : `Opened ${PR_URL} in the browser`); return true; }
  if (s.diff != null) return false;

  if (s.tab === 0) {
    const all = stops();
    const m = move(k, s.sel.conv, all.length);
    if (m != null) { s.sel.conv = m; return true; }
    const st = all[s.sel.conv];
    const t = st.k === "thread" ? thread(st.id) : null;
    if (k === "c") { compose("pr", "Comment on #42"); return true; }
    if (k === "a") {
      if (t) compose("reply", `Reply to ${tLabel(t)}`, { threadId: t.id });
      else ctx.toast("Select a review thread first (j/k)");
      return true;
    }
    if (k === "x") { if (!askResolve(t)) ctx.toast("Select a review thread first (j/k)"); return true; }
    if (k === "Enter") {
      if (t && t.resolved) s.expanded[t.id] = !s.expanded[t.id];
      return true;
    }
    return false;
  }
  if (s.tab === 1) {
    const m = move(k, s.sel.commits, s.commits.length);
    if (m != null) { s.sel.commits = m; return true; }
    return false;
  }
  if (s.tab === 2) {
    const m = move(k, s.sel.checks, s.checks.length);
    if (m != null) { s.sel.checks = m; return true; }
    if (k === "Enter") { ctx.toast("Opened the check's details in the browser"); return true; }
    return false;
  }
  if (s.tab === 3) {
    const m = move(k, s.sel.files, FILES.length);
    if (m != null) { s.sel.files = m; return true; }
    if (k === "Enter") { s.diff = s.sel.files; s.cursor = 1; s.range = null; return true; }
    if (k === "c") { compose("pr", "Comment on #42"); return true; }
    return false;
  }
  return false;
}

// ---------- time ----------
function tick(ctx) {
  s.now += 1;
  const a = s.agent;
  if (a.step >= AGENT_STEPS.length || s.now < 4) return;
  if (++a.beat < 3) return;
  a.beat = 0;
  a.lines.push(AGENT_STEPS[a.step++]);
  if (a.step === AGENT_STEPS.length) {
    a.pushedAt = s.now;
    ctx.toast("The agent pushed a fix: press r in the viewer");
  }
}

const sim = {
  tickMs: 1000,
  ctrl: true,
  reset() { s = initial(); },
  render(ctx) { return { plugin: renderPlugin(ctx), agent: renderAgentPane(), bar: renderBar() }; },
  key,
  tick,
  click(el, ctx) {
    if (el.dataset.click !== "open-pr") return false;
    openPr(ctx, `Link opened in the viewer (herdr: Ctrl+click)`);
    return true;
  },
};

const root = document.querySelector("#demo-github-pr-viewer");
if (root) mountSim(root, sim);
