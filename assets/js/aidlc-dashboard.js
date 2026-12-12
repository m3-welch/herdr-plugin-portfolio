// Simulated AI-DLC dashboard: the "widget cart" example project from the
// plugin's V2 fixture, with live stages, questions and approval gates.
import { esc, sp, row, mountSim } from "./term.js";

const PROJECT = "Widget cart for the storefront";
const INTENT = "default/widget-cart-1a2b3c4d";
const UNITS = ["widget-cart", "widget-checkout"];
const AGENT_FOR = { cart: "claude w1:p1", checkout: "claude w1:p3" };

const STAGE_INFO = {
  "requirements-analysis": { desc: "Turn the intent into requirements: what the feature must do, and how we will know it does.", agent: "aidlc-analyst-agent", docs: [1, 2] },
  "user-stories": { desc: "Write user stories and personas. Skipped for this feature-sized intent.", agent: "aidlc-analyst-agent", docs: [] },
  "domain-design": { desc: "Model the domain: entities, their rules and the events between them.", agent: "aidlc-architect-agent", docs: [] },
  "units-generation": { desc: "Split the work into units that can be designed, built and tested on their own.", agent: "aidlc-architect-agent", docs: [3] },
  "delivery-planning": { desc: "Order the units and decide what ships together.", agent: "aidlc-architect-agent", docs: [] },
  "functional-design": { desc: "Per unit: the business logic model, rules and data the unit owns.", agent: "aidlc-architect-agent", docs: [4] },
  "nfr-requirements": { desc: "Per unit: non-functional requirements (performance, security, scale) and tech stack choices.", agent: "aidlc-architect-agent", docs: [5, 6], gate: true },
  "code-generation": { desc: "Per unit: write the code from the design, a plan first and then the code.", agent: "aidlc-developer-agent", docs: [] },
  "build-and-test": { desc: "Per unit: build, run the tests and record the results.", agent: "aidlc-qa-agent", docs: [] },
  "deployment-pipeline": { desc: "Set up the pipeline that ships the units to production.", agent: "aidlc-ops-agent", docs: [], gate: true },
  "observability-setup": { desc: "Dashboards, alerts and the SLOs from the NFR requirements.", agent: "aidlc-ops-agent", docs: [] },
};
const PHASES = [
  { name: "INCEPTION", stages: ["requirements-analysis", "user-stories", "domain-design", "units-generation", "delivery-planning"] },
  { name: "CONSTRUCTION", perUnit: true, stages: ["functional-design", "nfr-requirements", "code-generation", "build-and-test"] },
  { name: "OPERATION", stages: ["deployment-pipeline", "observability-setup"] },
];
const FLAT = PHASES.flatMap((p) => p.stages.map((id) => ({ id, phase: p })));
const ST = {
  pending: ["○", "dim", "pending"], running: ["●", "c-cyan", "running"], awaiting: ["◆", "c-yellow", "awaiting approval"],
  revising: ["↻", "c-yellow", "revising"], done: ["✓", "c-green", "done"], skipped: ["⊘", "dim", "skipped"],
};
const glyph = (st) => sp(ST[st][1], ST[st][0]);
const word = (st) => sp(ST[st][1] + (st === "awaiting" || st === "running" ? " bold" : ""), ST[st][2]);
const BORDER = { pending: "var(--t-line)", running: "var(--t-cyan)", awaiting: "var(--t-yellow)", revising: "var(--t-yellow)", done: "var(--t-green)", skipped: "var(--t-line)" };

// ---------- state ----------
function initial() {
  return {
    view: "w", sel: FLAT.findIndex((f) => f.id === "nfr-requirements"), lane: 0,
    docSel: 0, qSel: 0, agentSel: 0, help: false, closed: false, modal: null, input: null,
    clock: 16 * 3600 + 58 * 60, updated: 16 * 3600 + 58 * 60,
    stages: {
      "requirements-analysis": "done", "user-stories": "skipped", "domain-design": "done", "units-generation": "done", "delivery-planning": "done",
      "deployment-pipeline": "pending", "observability-setup": "pending",
    },
    units: {
      "widget-cart": { "functional-design": "done", "nfr-requirements": "awaiting", "code-generation": "pending", "build-and-test": "pending" },
      "widget-checkout": { "functional-design": "done", "nfr-requirements": "running", "code-generation": "pending", "build-and-test": "pending" },
    },
    work: { "widget-checkout": 15 }, // ticks left on the running stage, per lane ("ops" for operation)
    gates: [{ who: "cart", unit: "widget-cart", stage: "nfr-requirements", q: "Approve the NFR requirements for widget-cart?" }],
    log: {
      cart: ["⏺ NFR requirements for widget-cart are written to", "  construction/widget-cart/nfr-requirements/nfr-requirements.md"],
      checkout: ["⏺ Reading construction/widget-checkout/functional-design/…", "⏺ Drafting NFR requirements for widget-checkout"],
    },
    questions: [
      { id: 1, title: "Question 1", stage: "nfr-requirements", unit: "widget-cart", file: "construction/widget-cart/nfr-requirements/nfr-requirements-questions.md", text: "What availability target should the cart service meet?", opts: [["A", "99.5%"], ["B", "99.9%"], ["C", "99.99%"], ["X", "Other (please describe after [Answer]: tag below)"]], lettered: true, answer: "", pick: null },
      { id: 2, title: "Consolidated Summary Confirmation", stage: "nfr-requirements", unit: "widget-cart", file: "construction/widget-cart/nfr-requirements/nfr-requirements-questions.md", text: "Does this all look correct before I generate the artifact?", opts: [["", "Looks correct"], ["", "Request changes"]], lettered: false, answer: "", pick: null },
      { id: 3, title: "Question 1", stage: "requirements-analysis", file: "inception/requirements-analysis/requirements-analysis-questions.md", text: "Where should the cart be stored for signed-out visitors?", opts: [["A", "Browser local storage"], ["B", "Server session keyed by a cookie"], ["X", "Other (please describe after [Answer]: tag below)"]], lettered: true, answer: "B", pick: null },
    ],
  };
}
let s = initial();

const statusOf = (id, unit) => (s.units[unit] && id in s.units[unit] ? s.units[unit][id] : s.stages[id]);
const laneUnit = () => UNITS[s.lane];
const pad = (n) => String(n).padStart(2, "0");
const hhmmss = (t) => `${pad(Math.floor(t / 3600) % 24)}:${pad(Math.floor(t / 60) % 60)}:${pad(t % 60)}`;

function current() {
  const g = s.gates[0];
  if (g) return { stage: g.stage, unit: g.unit, status: "Awaiting approval" };
  for (const u of UNITS) for (const id of PHASES[1].stages) if (["running", "revising"].includes(s.units[u][id])) return { stage: id, unit: u, status: s.units[u][id] === "revising" ? "Revising" : "In progress" };
  for (const id of PHASES[2].stages) if (["running", "revising"].includes(s.stages[id])) return { stage: id, status: "In progress" };
  if (PHASES[2].stages.every((id) => s.stages[id] === "done")) return { stage: "observability-setup", status: "Complete" };
  return { stage: "code-generation", status: "In progress" };
}
const phaseOf = (id) => FLAT.find((f) => f.id === id).phase.name;

// ---------- documents ----------
const answerFor = (q) => q.answer ? q.answer : "";
const DOCS = [
  { path: "aidlc-state.md", body: stateFile },
  { path: "inception/requirements-analysis/requirements.md", body: () => "# Requirements\n\nThe cart keeps line items between visits and applies promotions at checkout.\n\n## Acceptance\n- [x] Items persist for 30 days\n- [x] Signed-out carts merge into the account on sign-in\n- [ ] Promotions stack in a fixed order" },
  { path: "inception/requirements-analysis/requirements-analysis-questions.md", body: () => qFile([s.questions[2]], "Requirements Analysis Questions") },
  { path: "inception/units-generation/unit-of-work.md", body: () => "# Units of Work\n\n| Unit            | Purpose                |\n| --------------- | ---------------------- |\n| widget-cart     | Cart state and pricing |\n| widget-checkout | Checkout flow          |" },
  { path: "construction/widget-cart/functional-design/business-logic-model.md", body: () => "# Business logic model: widget-cart\n\n## Entities\n- **Cart**: owner, line items, `updated_at`\n- **LineItem**: sku, quantity, unit price\n\n## Rules\n- Quantity is 1 to 99 per line\n- Prices are re-read at checkout, never trusted from the cart" },
  { path: "construction/widget-cart/nfr-requirements/nfr-requirements-questions.md", body: () => qFile(s.questions.slice(0, 2), "NFR Requirements Questions") },
  { path: "construction/widget-cart/nfr-requirements/nfr-requirements.md", body: () => `# NFR Requirements: widget-cart\n\n## Performance\n- p95 add-to-cart under 150 ms\n- p99 cart read under 80 ms\n\n## Availability\n- Target: ${{ A: "99.5%", B: "99.9%", C: "99.99%" }[s.questions[0].answer[0]] || "to be decided (Question 1)"}\n\n## Security\n- Cart id is an opaque, signed token` },
];

function qFile(qs, title) {
  return `# ${title}\n\n` + qs.map((q) => `## ${q.title}\n${q.text}\n\n${q.opts.map(([l, t]) => (l ? `${l}) ${t}` : `- ${t}`)).join("\n")}\n\n[Answer]: ${answerFor(q)}`).join("\n\n");
}

function stateFile() {
  const box = (st) => ({ done: "[x]", skipped: "[S]", running: "[-]", awaiting: "[?]", revising: "[R]", pending: "[ ]" }[st]);
  const c = current();
  let t = `# AI-DLC State Tracking\n\n## Project Information\n- **Project**: ${PROJECT}\n- **Scope**: feature\n- **Active Agent**: ${STAGE_INFO[c.stage].agent}\n\n## Stage Progress\n\n### INCEPTION PHASE\n`;
  t += PHASES[0].stages.map((id) => `- ${box(s.stages[id])} ${id}`).join("\n");
  t += "\n\n### CONSTRUCTION PHASE\n";
  for (const u of UNITS) t += `Per unit: ${u}\n` + PHASES[1].stages.map((id) => `- ${box(s.units[u][id])} ${id}`).join("\n") + "\n";
  t += "\n### OPERATION PHASE\n" + PHASES[2].stages.map((id) => `- ${box(s.stages[id])} ${id}`).join("\n");
  t += `\n\n## Current Status\n- **Lifecycle Phase**: ${phaseOf(c.stage)}\n- **Current Stage**: ${c.stage}\n- **Status**: ${c.status}\n- **Last Updated**: 2026-12-12T${hhmmss(s.updated)}Z`;
  return t;
}

function md(text) {
  const inline = (t) => esc(t)
    .replace(/\*\*(.+?)\*\*/g, '<span class="bold">$1</span>')
    .replace(/`(.+?)`/g, '<span class="c-mag">$1</span>')
    .replace(/\[Answer\]:(.*)$/, (_, a) => `<span class="dim">[Answer]:</span>${a.trim() ? `<span class="c-green bold">${a}</span>` : '<span class="c-yellow"> (blank)</span>'}`);
  return text.split("\n").map((l) => {
    if (/^# /.test(l)) return row(sp("c-cyan bold", l.slice(2)));
    if (/^##+ /.test(l)) return row(sp("c-blue bold", l.replace(/^#+ /, "")));
    let m;
    if ((m = l.match(/^- \[(.)\] (.*)$/))) {
      const g = { x: sp("c-green", "✓"), S: sp("dim", "⊘"), "-": sp("c-cyan", "●"), "?": sp("c-yellow", "◆"), R: sp("c-yellow", "↻"), " ": sp("dim", "○") }[m[1]];
      return row(`  ${g} ${inline(m[2])}`);
    }
    if (/^- /.test(l)) return row(`  • ${inline(l.slice(2))}`);
    return `<div class="t-wrap">${inline(l) || "&nbsp;"}</div>`;
  }).join("");
}

// ---------- the simulated workflow moving on ----------
function touch() { s.updated = s.clock; }

function stageDone(lane, unit, id, ctx) {
  const stages = unit ? PHASES[1].stages : PHASES[2].stages;
  const set = (sid, st) => (unit ? (s.units[unit][sid] = st) : (s.stages[sid] = st));
  const who = unit === "widget-checkout" ? "checkout" : "cart";
  if (STAGE_INFO[id].gate) {
    set(id, "awaiting");
    const q = unit ? `Approve the NFR requirements for ${unit}?` : "Approve the deployment pipeline for widget-cart and widget-checkout?";
    s.gates.push({ who, unit, stage: id, q });
    s.log[who].push(`⏺ ${unit ? `NFR requirements for ${unit}` : "The deployment pipeline"} is ready for review.`);
    delete s.work[lane];
    ctx?.toast(`◆ ${AGENT_FOR[who]} is waiting at an approval gate`);
    return;
  }
  set(id, "done");
  startNext(lane, unit, stages.indexOf(id) + 1);
}

function startNext(lane, unit, idx) {
  const stages = unit ? PHASES[1].stages : PHASES[2].stages;
  const who = unit === "widget-checkout" ? "checkout" : "cart";
  if (idx < stages.length) {
    const id = stages[idx];
    if (unit) s.units[unit][id] = "running"; else s.stages[id] = "running";
    s.work[lane] = id === "code-generation" ? 8 : 6;
    s.log[who].push(`⏺ ${id}${unit ? ` for ${unit}` : ""}: started`);
    return;
  }
  delete s.work[lane];
  s.log[who].push(`⏺ ${unit || "operation"}: all stages done ✓`);
  // When both units are built, operation starts.
  if (unit && UNITS.every((u) => PHASES[1].stages.every((id) => s.units[u][id] === "done"))) startNext("ops", null, 0);
}

function answerGate(g, choice, text, ctx) {
  const who = g.who;
  s.gates = s.gates.filter((x) => x !== g);
  const set = (st) => (g.unit ? (s.units[g.unit][g.stage] = st) : (s.stages[g.stage] = st));
  const lane = g.unit || "ops";
  touch();
  if (choice === 1) {
    s.log[who].push("❯ 1. Approve and continue", "⏺ Approved. Moving on.");
    set("done");
    startNext(lane, g.unit, (g.unit ? PHASES[1].stages : PHASES[2].stages).indexOf(g.stage) + 1);
    ctx.toast(`sent “Approve and continue” to ${AGENT_FOR[who]}`);
  } else {
    const msg = choice === 2 ? "Request changes" : `“${text}”`;
    s.log[who].push(choice === 2 ? "❯ 2. Request changes" : `❯ ${text}`, "⏺ Revising based on your feedback…");
    set("revising");
    s.work[lane] = 5;
    s.revising = s.revising || {};
    s.revising[lane] = g;
    ctx.toast(`sent ${msg} to ${AGENT_FOR[who]}`);
  }
}

function tick(ctx) {
  s.clock += 1;
  // Once the whole workflow is done, linger a while and then replay it.
  if (current().status === "Complete" && (s.doneFor = (s.doneFor || 0) + 1) > 20) {
    const view = s.view;
    s = initial();
    s.view = view;
    ctx.toast("workflow complete: demo restarted");
    return;
  }
  for (const lane of Object.keys(s.work)) {
    if (--s.work[lane] > 0) continue;
    touch();
    const unit = lane === "ops" ? null : lane;
    const stages = unit ? PHASES[1].stages : PHASES[2].stages;
    const id = stages.find((x) => ["running", "revising"].includes(statusOf(x, unit)));
    if (!id) { delete s.work[lane]; continue; }
    if (statusOf(id, unit) === "revising") {
      // revised: back to the gate with the same question
      const g = s.revising[lane];
      if (unit) s.units[unit][id] = "awaiting"; else s.stages[id] = "awaiting";
      s.gates.push(g);
      s.log[g.who].push("⏺ Revised. Please review again.");
      delete s.work[lane];
      ctx.toast(`◆ ${AGENT_FOR[g.who]} is waiting at an approval gate`);
    } else stageDone(lane, unit, id, ctx);
  }
}

// ---------- rendering ----------
function header(ctx) {
  const c = current();
  const gate = s.gates[0];
  const openQ = s.questions.filter((q) => !q.answer).length;
  let h = row(`<span class="inv-cyan bold"> AI-DLC </span> ${sp("bold", PROJECT)}  ${sp("dim", `V2  ${INTENT}  scope: feature  depth: Standard`)}`);
  const sep = sp("dim", " │ ");
  h += row(`${sp("dim", "phase")} ${sp("c-cyan", phaseOf(c.stage))}${sep}${sp("dim", "stage")} ${sp("c-cyan bold", c.stage)}${sep}${sp("dim", "status")} ${esc(c.status)}${ctx.narrow ? "" : `${sep}${sp("dim", "agent")} ${sp("c-mag", STAGE_INFO[c.stage].agent)}${sep}${sp("dim", `updated ${hhmmss(s.updated)}Z`)}`}`);
  const tab = (k, label, extra, cls = "") => {
    const on = s.view === k;
    return on ? `<span class="inv-cyan"> ${k} ${esc(label)}${esc(extra)} </span>` : `<span class="${cls || "dim"}"> ${k} ${esc(label)}${esc(extra)} </span>`;
  };
  h += `<div class="t-wrap">${
    tab("w", "Workflow", "") + " " + tab("d", "Documents", ` (${DOCS.length})`) + " " +
    tab("a", "Questions", ` (${openQ} open)`, openQ ? "c-yellow" : "dim") + " " +
    tab("g", "Approval gate", ` (${s.gates.length} waiting)`, s.gates.length ? "c-yellow" : "dim")
  }</div>`;
  if (gate) h += row(`<span class="inv-yellow bold"> ◆ APPROVAL GATE  ${esc(AGENT_FOR[gate.who])} : ${esc(gate.q)}  (press g) </span>`);
  return h;
}

function box(title, body, flex = 1, extra = "") {
  return `<div class="box col" style="flex:${flex};${extra}"><div class="box-title c-cyan">${esc(title)}</div><div class="scroll">${body}</div></div>`;
}

function stageBox(id, idx, unitLane) {
  const unit = unitLane ? laneUnit() : null;
  const st = statusOf(id, unit);
  const sel = idx === s.sel;
  const c = current();
  const isCur = c.stage === id && (!unitLane || c.unit === unit) && c.status !== "Complete";
  const style = `border:1px ${st === "skipped" || st === "revising" ? "dashed" : "solid"} ${BORDER[st]};${st === "awaiting" ? "border-width:2px;" : ""}padding:3px 6px;width:23ch;min-height:4.6em;${sel ? "background:var(--t-sel);" : ""}`;
  let h = row(`${glyph(st)} ${st === "pending" || st === "skipped" ? sp("dim", id) : sp(sel ? "bold" : "", id)}`);
  if (unitLane) {
    h += row(UNITS.map((u, i) => {
      const g = glyph(s.units[u][id]);
      return i === s.lane ? `<span class="sel" style="outline:1px solid var(--t-dim)">${g}</span>` : g;
    }).join(" "));
  } else h += row(st === "skipped" ? sp("dim", "skipped") : "");
  if (isCur) h += row(`${sp("c-mag", "⚙ " + STAGE_INFO[id].agent)}`);
  else if (st === "awaiting" || st === "revising") h += row(word(st));
  return `<div style="${style}"${sel ? " data-sel" : ""}>${h}</div>`;
}

function workflowPanel() {
  let h = "";
  let idx = 0;
  PHASES.forEach((p, pi) => {
    const lane = p.perUnit;
    const sts = p.stages.map((id) => statusOf(id, lane ? laneUnit() : null));
    const done = sts.filter((x) => x === "done" || x === "skipped").length;
    const active = sts.some((x) => x !== "done" && x !== "skipped" && x !== "pending");
    const g = done === sts.length ? sp("c-green", "✓") : active ? sp("c-cyan", "●") : sp("dim", "○");
    h += `<div style="display:flex;align-items:center;gap:6px;margin:${pi ? 10 : 2}px 0 4px">${g} ${sp(active ? "c-cyan bold" : "bold", p.name)}<span style="flex:1;border-top:1px solid var(--t-line)"></span>${sp("dim", `${done}/${sts.length}`)}</div>`;
    if (lane) {
      h += row(`${sp("dim", "units")} ${UNITS.map((u, i) => {
        const st = PHASES[1].stages.map((id) => s.units[u][id]).find((x) => x !== "done") || "done";
        const label = `${ST[st][0]} ${u}`;
        return i === s.lane ? `<span class="inv-yellow">${esc(label)}</span>` : sp(ST[st][1], label);
      }).join("  ")}`);
      h += row(sp("dim", "showing one unit · h/l: lane"));
    }
    h += `<div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px 4px;margin:4px 0">`;
    h += p.stages.map((id, i) => (i ? sp("dim", "→") : "") + stageBox(id, idx++, lane)).join("");
    h += `</div>`;
  });
  return h;
}

function stagePanel() {
  const f = FLAT[s.sel];
  const lane = f.phase.perUnit;
  const unit = lane ? laneUnit() : null;
  const st = statusOf(f.id, unit);
  const info = STAGE_INFO[f.id];
  let h = row(`${sp("bold", f.id)}${unit ? `  ${sp("c-blue", "unit " + unit)}` : ""}`);
  h += row(`${glyph(st)} ${word(st)}   ${sp("dim", f.phase.name)}`);
  h += row("") + `<div class="t-wrap">${esc(info.desc)}</div>` + row("");
  h += row(sp("c-blue bold", "Agents"));
  h += row(`  ${sp("c-mag", "⚙")} ${esc(info.agent)}  ${sp("dim", "(state file)")}`);
  const live = s.gates.find((g) => g.stage === f.id && g.unit === unit);
  if (live) h += row(`  ${sp("c-yellow bold", "blocked")} ${esc(AGENT_FOR[live.who])}`);
  else if (st === "running" || st === "revising") h += row(`  ${sp("c-cyan", "working")} ${esc(AGENT_FOR[unit === "widget-checkout" ? "checkout" : "cart"])}`);
  if (lane) {
    h += row("") + row(sp("c-blue bold", "Units"));
    UNITS.forEach((u) => (h += row(`  ${glyph(s.units[u][f.id])} ${esc(u.padEnd(17))} ${word(s.units[u][f.id])}`)));
  }
  const docs = lane && unit !== "widget-cart" ? [] : info.docs;
  h += row("") + row(`${sp("c-blue bold", "Documents")}  ${sp("dim", "enter: browse · o: open")}`);
  h += docs.length ? docs.map((d) => row(`  ${DOCS[d].path.endsWith("questions.md") ? sp("c-yellow", "?") : " "} ${esc(DOCS[d].path.split("/").pop())}`)).join("") : row(sp("dim", "  none yet"));
  const qs = s.questions.filter((q) => q.stage === f.id && (!q.unit || q.unit === unit));
  if (qs.length) {
    const open = qs.filter((q) => !q.answer).length;
    h += row("") + row(`${sp("c-blue bold", "Questions")}  ${sp("c-yellow", `${open} open of ${qs.length}`)}  ${sp("dim", "a: answer")}`);
    qs.forEach((q) => (h += `<div class="t-wrap">  ${q.answer ? sp("c-green", "✓") : sp("c-yellow", "○")} ${esc(q.text)}</div>`));
  }
  return h;
}

function docsView(ctx) {
  const list = DOCS.map((d, i) => {
    const name = d.path;
    const q = name.endsWith("questions.md") ? sp("c-yellow", "? ") : "  ";
    return row(`${q}${i === s.docSel ? `<span class="sel" data-sel>${esc(name)}</span>` : esc(name)}`);
  }).join("");
  return box(`Documents (${DOCS.length})`, list, ctx.narrow ? 0.7 : 0.9) + box(DOCS[s.docSel].path.split("/").pop(), md(DOCS[s.docSel].body()), 1.3);
}

function questionsView(ctx) {
  const open = s.questions.filter((q) => !q.answer).length;
  const list = s.questions.map((q, i) => {
    const sel = i === s.qSel;
    const g = q.answer ? sp("c-green", "✓") : sp("c-yellow", "○");
    const where = q.unit ? `${q.stage} / ${q.unit}` : q.stage;
    return `<div class="${sel ? "sel" : ""}"${sel ? " data-sel" : ""}>${row(`${g} ${sp("bold", q.title)} ${sp("dim", where)}`)}${row(`  ${esc(q.text)}`)}</div>`;
  }).join("");
  const q = s.questions[s.qSel];
  let d = row(sp("c-cyan bold", q.title)) + row(sp("dim", q.file)) + row("") + `<div class="t-wrap">${esc(q.text)}</div>` + row("");
  const pickLetter = (i) => (q.lettered ? q.opts[i][0] : q.opts[i][1]);
  q.opts.forEach(([l, t], i) => {
    const on = q.pick && q.pick.i === i;
    const label = `${on ? "(•)" : "( )"} ${l ? l + ") " : ""}${t}`;
    d += row(`<span class="sel"> ${i + 1} </span> ${on ? sp("c-cyan bold", label) : esc(label)}`);
  });
  d += row("");
  d += row(`${sp("dim", "In file:    [Answer]:")} ${q.answer ? sp("c-green bold", q.answer) : sp("c-yellow", "(blank)")}`);
  if (q.pick) {
    const v = q.pick.text ? `${pickLetter(q.pick.i)} - ${q.pick.text}` : pickLetter(q.pick.i);
    d += row(`${sp("dim", "To write:   [Answer]:")} ${sp("c-cyan bold", v)}   ${sp("dim", "(enter)")}`);
  }
  return box(`Questions (${open} open of ${s.questions.length})`, list, 1) + box("Question", d, 1.3);
}

function agentsList() {
  const rows = [
    { who: "cart", note: "AI-DLC conductor" },
    { who: "checkout", note: "checkout" },
  ];
  return rows.map((r, i) => {
    const blocked = s.gates.some((g) => g.who === r.who);
    const busy = Object.keys(s.work).some((l) => (r.who === "checkout" ? l === "widget-checkout" : l !== "widget-checkout"));
    const st = blocked ? sp("inv-yellow bold", "◆ blocked") : busy ? sp("c-cyan", "  working") : sp("c-green", "  idle");
    const line = `${st} ${esc(AGENT_FOR[r.who])}`;
    return `<div class="${i === s.agentSel ? "sel" : ""}">${row(line)}${row(sp("dim", `    ${r.note}`))}</div>`;
  }).join("");
}

function gateView() {
  const who = s.agentSel === 0 ? "cart" : "checkout";
  const g = s.gates.find((x) => x.who === who);
  let d = "";
  if (!g) {
    d += row(`${sp("c-cyan", "●")} ${sp("bold", AGENT_FOR[who])} is not waiting for you.`);
    d += row("") + row(sp("dim", "When an agent stops at an approval or a question, its choices show up here."));
    d += row("") + row(sp("dim", "── agent screen ──")) + s.log[who].slice(-6).map((l) => row(sp("dim", l))).join("");
  } else {
    const where = g.unit ? `${g.stage} (${g.unit})` : g.stage;
    d += row(`${sp("dim", "State file:")} ${sp("c-yellow bold", `◆ awaiting approval: ${where}`)}`);
    d += row(`${sp("dim", "Next action:")} ${esc(g.q.replace("?", "").replace("Approve the", "Approve"))}`);
    d += row("") + row(`${sp("c-yellow", "◆")} ${sp("bold", AGENT_FOR[who])} ${sp("c-yellow", "is waiting for you")}`) + row("");
    d += row(sp("bold", g.q)) + row("");
    ["Approve and continue", "Request changes", "Type something."].forEach((o, i) =>
      (d += row(`<span class="${i === 0 ? "inv-cyan" : "sel"}"> ${i + 1} </span> ${i === 0 ? sp("c-cyan bold", o) : esc(o)}`)));
    d += row("") + `<div class="t-wrap dim">Press the option's number to choose it in the agent. t: type a reply instead.</div>`;
    d += row("") + row(sp("dim", "── agent screen ──")) + agentPrompt(g, true);
  }
  return box("Agents on this project", agentsList(), 0.8) + box("Gate", d, 1.5);
}

function agentPrompt(g, dim) {
  const c = dim ? "dim" : "";
  return `<div class="box ${c}" style="padding:6px 8px">${row(sp(c, "□ " + (g.unit ? "NFR approval" : "Deployment approval")))}${row("")}<div class="t-wrap ${c}">${esc(g.q)}</div>${row("")}${["Approve and continue", "Request changes", "Type something."].map((o, i) => row(`${i === 0 ? sp(dim ? "dim" : "c-cyan", "❯") : " "} ${sp(i === 0 && !dim ? "c-cyan" : c, `${i + 1}. ${o}`)}`)).join("")}${row("")}${row(sp("dim", "enter to select · esc to cancel"))}</div>`;
}

const FOOT = {
  w: [["j/k", "stage"], ["h/l", "unit"], ["enter", "documents"], ["o", "open"], ["s", "state file"], ["c", "current"], ["?", "help"], ["q", "quit"]],
  d: [["j/k", "document"], ["o", "open"], ["w", "workflow"], ["q", "quit"]],
  a: [["j/k", "question"], ["1-9", "choose"], ["t", "type"], ["enter", "write answer"], ["u", "clear"], ["q", "quit"]],
  g: [["j/k", "agent"], ["1-9", "choose option"], ["t", "type reply"], ["f", "focus agent"], ["q", "quit"]],
};
const HELP = [
  ["w d a g, tab", "Workflow, Documents, Questions, Gate"], ["j k / arrows", "move"], ["h l", "move between unit lanes"],
  ["enter", "browse stage documents / write answer"], ["o", "open a document"], ["s", "open aidlc-state.md"], ["c", "jump to current stage"],
  ["1-9", "choose an option"], ["t", "type an answer / reply"], ["u", "clear a written answer"], ["f", "focus the agent's pane"],
  ["i", "next intent"], ["r", "reload"], ["q", "quit"],
];

function renderPlugin(ctx) {
  if (s.closed) return `<div class="screen" style="justify-content:center;align-items:center;text-align:center">${row(sp("dim", "[pane closed]"))}${row("Press any key to reopen the AI-DLC dashboard")}</div>`;
  let h = `<div class="screen">${header(ctx)}<div class="screen-main" style="flex-direction:${ctx.narrow ? "column" : "row"}">`;
  if (s.view === "w") h += box("Workflow", workflowPanel(), ctx.narrow ? 1.4 : 1.35) + box("Stage", stagePanel(), 1);
  else if (s.view === "d") h += docsView(ctx);
  else if (s.view === "a") h += questionsView(ctx);
  else h += gateView();
  h += `</div><div class="screen-foot">${FOOT[s.view].map(([k, v]) => `<b>${esc(k)}</b> ${esc(v)}`).join(" · ")}</div>`;
  if (s.modal) {
    h += `<div class="modal"><div class="t-row c-yellow bold">${esc(s.modal.title)}</div>${s.modal.lines.map((l) => `<div class="t-wrap">${l}</div>`).join("")}${row("")}${row(`${sp("bold", "y")} ${esc(s.modal.yes)} · ${sp("bold", "n")} cancel`)}</div>`;
  } else if (s.input) {
    h += `<div class="modal"><div class="t-row c-cyan bold">${esc(s.input.label)}</div>${row(`&gt; ${esc(s.input.text)}<span class="cursor">&nbsp;</span>`)}${row("")}${row(`${sp("bold", "enter")} done · ${sp("bold", "esc")} cancel`)}</div>`;
  } else if (s.help) {
    h += `<div class="modal"><div class="t-row c-cyan bold">Keys</div>${HELP.map(([k, v]) => row(`${sp("bold", k.padEnd(14))} ${esc(v)}`)).join("")}${row("")}${row(sp("dim", "any key to close"))}</div>`;
  }
  return h + "</div>";
}

function renderAgentPane() {
  const g = s.gates.find((x) => x.who === "cart");
  const log = s.log.cart.slice(-12).map((l) => row(l.startsWith("❯") ? sp("c-cyan", l) : esc(l), "t-wrap")).join("");
  const busy = Object.keys(s.work).some((l) => l !== "widget-checkout");
  return `<div class="screen"><div class="col" style="flex:1;justify-content:flex-end;overflow:hidden">${log}${g ? agentPrompt(g, false) : ""}</div>${!g && busy ? row(sp("c-yellow", "✻ Working… (esc to interrupt)")) : ""}${g ? "" : `<div class="box" style="margin-top:6px;padding:2px 6px">${row(`&gt; <span class="cursor">&nbsp;</span>`)}</div>`}</div>`;
}

function busyCount() {
  const lanes = Object.keys(s.work);
  return (lanes.some((l) => l !== "widget-checkout") ? 1 : 0) + (lanes.includes("widget-checkout") ? 1 : 0);
}

function renderBar() {
  const n = s.gates.length;
  return `<span class="h-name">herdr</span><span class="h-ws on">1 storefront</span><span class="h-ws">2 notes</span><span class="h-right">${n ? `<b>◆ ${n} blocked</b> · ` : ""}${busyCount()} working</span>`;
}

// ---------- keys ----------
function openQuestionWrite(q, ctx) {
  if (!q.pick) { ctx.toast("choose an option first (1-9)"); return; }
  const v = q.lettered ? q.opts[q.pick.i][0] : q.opts[q.pick.i][1];
  const value = q.pick.text ? `${v} - ${q.pick.text}` : v;
  s.modal = {
    title: "Write this answer?", yes: "write",
    lines: [sp("dim", q.file), "", `${sp("dim", "[Answer]:")} ${sp("c-cyan bold", value)}`],
    run: () => { q.answer = value; q.pick = null; touch(); ctx.toast(`wrote [Answer]: ${value}`); },
  };
}

function chooseGate(g, n, ctx) {
  const opts = ["Approve and continue", "Request changes", "Type something."];
  if (n === 3) { typeGate(g, ctx); return; }
  const keys = n === 1 ? "Enter" : `${"↓ ".repeat(n - 1)}Enter`;
  s.modal = {
    title: `Send to ${AGENT_FOR[g.who]}?`, yes: "send",
    lines: [`${sp("dim", "choose")} ${sp("c-cyan bold", `${n}. ${opts[n - 1]}`)}`, `${sp("dim", "keys")}   ${esc(keys)}`],
    run: () => answerGate(g, n, null, ctx),
  };
}
function typeGate(g, ctx) {
  s.input = { label: `Reply to ${AGENT_FOR[g.who]}`, text: "", submit: (t) => t && answerGate(g, 3, t, ctx) };
}

function key(k, ctx) {
  if (s.closed) { s.closed = false; return true; }
  if (s.modal) {
    if (k === "y" || k === "Enter") { const m = s.modal; s.modal = null; m.run(); }
    else if (k === "n" || k === "Escape") s.modal = null;
    return true;
  }
  if (s.input) {
    if (k === "Escape") s.input = null;
    else if (k === "Enter") { const i = s.input; s.input = null; i.submit(i.text.trim()); }
    else if (k === "Backspace") s.input.text = s.input.text.slice(0, -1);
    else if (k === "Space") s.input.text += " ";
    else if (k.length === 1 && s.input.text.length < 60) s.input.text += k;
    return true;
  }
  if (s.help) { s.help = false; return true; }

  const views = ["w", "d", "a", "g"];
  if (views.includes(k)) { s.view = k; return true; }
  if (k === "Tab") { s.view = views[(views.indexOf(s.view) + 1) % 4]; return true; }
  if (k === "?") { s.help = true; return true; }
  if (k === "q") { s.closed = true; return true; }
  if (k === "r") { ctx.toast("reloaded"); return true; }
  if (k === "i") { ctx.toast("only one intent in this space: widget-cart-1a2b3c4d"); return true; }
  if (k === "s") { s.view = "d"; s.docSel = 0; return true; }
  const down = k === "j" || k === "ArrowDown";
  const up = k === "k" || k === "ArrowUp";

  if (s.view === "w") {
    if (down) s.sel = Math.min(FLAT.length - 1, s.sel + 1);
    else if (up) s.sel = Math.max(0, s.sel - 1);
    else if (k === "l" || k === "ArrowRight") s.lane = Math.min(UNITS.length - 1, s.lane + 1);
    else if (k === "h" || k === "ArrowLeft") s.lane = Math.max(0, s.lane - 1);
    else if (k === "c") {
      const c = current();
      s.sel = FLAT.findIndex((f) => f.id === c.stage);
      if (c.unit) s.lane = UNITS.indexOf(c.unit);
    } else if (k === "Enter" || k === "o") {
      const d = STAGE_INFO[FLAT[s.sel].id].docs;
      if (!d.length) { ctx.toast("this stage has no documents yet"); return true; }
      s.docSel = d[0];
      if (k === "Enter") s.view = "d"; else ctx.toast(`opening ${DOCS[d[0]].path.split("/").pop()} in a new pane`);
    } else return false;
    return true;
  }
  if (s.view === "d") {
    if (down) s.docSel = Math.min(DOCS.length - 1, s.docSel + 1);
    else if (up) s.docSel = Math.max(0, s.docSel - 1);
    else if (k === "o" || k === "Enter") ctx.toast(`opening ${DOCS[s.docSel].path.split("/").pop()} in a new pane`);
    else return false;
    return true;
  }
  if (s.view === "a") {
    const q = s.questions[s.qSel];
    if (down) s.qSel = Math.min(s.questions.length - 1, s.qSel + 1);
    else if (up) s.qSel = Math.max(0, s.qSel - 1);
    else if (/^[1-9]$/.test(k) && +k <= q.opts.length) {
      const i = +k - 1;
      if (q.opts[i][0] === "X") s.input = { label: "Other: describe your answer", text: "", submit: (t) => t && (q.pick = { i, text: t }) };
      else q.pick = { i };
    } else if (k === "t") {
      const xi = q.opts.findIndex((o) => o[0] === "X");
      if (xi < 0) ctx.toast("this question has no free-text option");
      else s.input = { label: "Other: describe your answer", text: "", submit: (t) => t && (q.pick = { i: xi, text: t }) };
    } else if (k === "Enter") openQuestionWrite(q, ctx);
    else if (k === "u") {
      if (!q.answer) ctx.toast("nothing written yet");
      else s.modal = { title: "Clear this answer?", yes: "clear", lines: [sp("dim", q.file), "", `${sp("dim", "[Answer]:")} ${sp("c-red", q.answer)} → ${sp("dim", "(blank)")}`], run: () => { q.answer = ""; touch(); } };
    } else if (k === "o") ctx.toast(`opening ${q.file.split("/").pop()} in a new pane`);
    else return false;
    return true;
  }
  if (s.view === "g") {
    const who = s.agentSel === 0 ? "cart" : "checkout";
    const g = s.gates.find((x) => x.who === who);
    if (down) s.agentSel = 1;
    else if (up) s.agentSel = 0;
    else if (k === "f") { ctx.flashAgent(); ctx.toast(`focused ${AGENT_FOR[who]}`); }
    else if (/^[1-3]$/.test(k)) { if (g) chooseGate(g, +k, ctx); else ctx.toast(`${AGENT_FOR[who]} is not waiting`); }
    else if (k === "t") { if (g) typeGate(g, ctx); else ctx.toast(`${AGENT_FOR[who]} is not waiting`); }
    else return false;
    return true;
  }
  return false;
}

const sim = {
  tickMs: 1000,
  reset() { s = initial(); },
  render(ctx) { return { plugin: renderPlugin(ctx), agent: renderAgentPane(), bar: renderBar() }; },
  key,
  tick,
};

const root = document.querySelector("#demo-aidlc-dashboard");
if (root) mountSim(root, sim);
