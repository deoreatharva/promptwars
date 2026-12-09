import { planEvent, EVENT_TYPES, money } from "./engine.js";

const $ = (id) => document.getElementById(id);
const ICON = { Mastermind: "🧠", Workhorse: "🛠️", "Devil's Advocate": "😈" };
const CLS = { Mastermind: "a-Mastermind", Workhorse: "a-Workhorse", "Devil's Advocate": "a-DA" };
let current = null;

// ---- form setup ----
const typeSel = $("type");
Object.keys(EVENT_TYPES).forEach((k) => typeSel.append(new Option(k, k)));
const pad = (n) => String(n).padStart(2, "0");
const now = new Date();
const todayISO = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
$("date").min = todayISO;
const syncStart = () => ($("startTime").value = EVENT_TYPES[typeSel.value].start);
typeSel.addEventListener("change", syncStart);
syncStart();

// ---- tiny DOM helper (textContent only, so AI output can never inject HTML) ----
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") el.className = v;
    else if (k === "text") el.textContent = v;
    else if (v !== false && v != null) el.setAttribute(k, v === true ? "" : v);
  }
  kids.flat().forEach((c) => c != null && el.append(c.nodeType ? c : document.createTextNode(c)));
  return el;
}

// ---- events ----
$("form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const input = {
    type: typeSel.value,
    name: $("name").value,
    date: $("date").value,
    startTime: $("startTime").value,
    budget: Number($("budget").value),
    guests: Number($("guests").value),
  };
  const err = validate(input);
  $("formError").hidden = !err;
  $("formError").textContent = err || "";
  if (err) return;

  $("go").disabled = true;
  $("go").textContent = "Agents are working…";
  $("empty").hidden = true;
  $("result").hidden = true;
  $("chat").hidden = false;
  $("log").replaceChildren(h("li", {}, h("span", { class: "ico" }, "⏳"), h("div", {}, h("span", { text: "Spinning up the agents…" }))));
  $("badge").textContent = "";

  const plan = await getPlan(input);
  current = plan;
  $("badge").textContent = plan.mode === "ai" ? "Claude agents" : "Built-in agents";
  $("modeHint").textContent =
    plan.mode === "ai"
      ? "Plan generated live by Claude."
      : "Running the built-in rule-based agents (no API key needed). Add ANTHROPIC_API_KEY on Vercel to switch to Claude.";
  await playLog(plan.log);
  renderPlan(plan);
  $("go").disabled = false;
  $("go").textContent = "Plan my event";
  $("result").scrollIntoView({ behavior: "smooth", block: "start" });
});

function validate(i) {
  if (!i.date) return "Pick the event date.";
  if (i.date < todayISO) return "The date is in the past.";
  if (!(i.budget >= 1000)) return "Enter a budget of at least ₹1,000.";
  if (!(i.guests >= 1)) return "Enter the number of guests.";
  return "";
}

async function getPlan(input) {
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 90000);
    const r = await fetch("/api/plan", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
      signal: ctl.signal,
    });
    clearTimeout(timer);
    if (r.ok) {
      const p = await r.json();
      if (p && p.schedule && p.budget && p.checklist && p.schedule.length) return p;
    }
  } catch (_) { /* fall through to built-in engine */ }
  return planEvent(input);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function playLog(log) {
  const ol = $("log");
  ol.replaceChildren();
  for (const m of log) {
    ol.append(
      h("li", { class: `${CLS[m.agent] || ""} ${m.kind || ""}` },
        h("span", { class: "ico" }, ICON[m.agent] || "•"),
        h("div", {}, h("b", { text: m.agent + (m.round ? ` · round ${m.round}` : "") }), h("span", { text: m.text }))));
    ol.scrollTop = ol.scrollHeight;
    await sleep(m.kind === "issue" ? 260 : 420);
  }
}

// ---- rendering ----
function renderPlan(p) {
  const ev = p.event;
  $("summary").replaceChildren(
    h("h2", { text: `${ev.name} · ${ev.dateLabel}` }),
    stat("Days to go", ev.daysLeft),
    stat("Budget", money(ev.budget)),
    stat("Per guest", money(ev.perGuest)),
    stat("Guests", ev.guests),
    stat("Review rounds", p.rounds + 1));

  // schedule
  const rows = p.schedule.map((s, i) => {
    const gap = i > 0 ? s.startMin - p.schedule[i - 1].endMin : 0;
    return h("tr", { class: s.brk ? "brk" : "" },
      h("td", { class: "num", text: `${s.start} – ${s.end}` }),
      h("td", {}, s.title, gap >= 5 ? h("small", { text: ` (+${gap} min buffer before)`, class: "rush" }) : null),
      h("td", { text: s.owner }));
  });
  const sched = h("table", {}, h("thead", {}, h("tr", {}, h("th", { text: "Time" }), h("th", { text: "Session" }), h("th", { text: "Owner" }))), h("tbody", {}, rows));
  $("tab-schedule").replaceChildren(sched,
    p.dropped && p.dropped.length ? h("p", { class: "hint", text: `Dropped to fit the day: ${p.dropped.join(", ")}.` }) : "");

  // budget
  const max = Math.max(...p.budget.map((b) => b.amount));
  const brows = p.budget.map((b) =>
    h("tr", { class: /contingency/i.test(b.category) ? "cont" : "" },
      h("td", {}, b.category, h("div", { class: "bar" }, h("i", { style: `width:${Math.max(2, (b.amount / max) * 100)}%` }))),
      h("td", { class: "num", text: money(b.amount) }),
      h("td", { class: "num", text: `${b.pct}%` })));
  const total = p.budget.reduce((s, b) => s + b.amount, 0);
  brows.push(h("tr", {}, h("td", {}, h("b", { text: "Total" })), h("td", { class: "num" }, h("b", { text: money(total) })), h("td", { class: "num", text: "100%" })));
  $("tab-budget").replaceChildren(h("table", {}, h("thead", {}, h("tr", {}, h("th", { text: "Category" }), h("th", { class: "num", text: "Amount" }), h("th", { class: "num", text: "Share" }))), h("tbody", {}, brows)));

  // checklist (ticks are remembered in this browser)
  const key = `trio:${ev.name}:${ev.date}`;
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(key) || "{}"); } catch (_) {}
  $("tab-checklist").replaceChildren(...p.checklist.map((c, i) => {
    const cb = h("input", { type: "checkbox", id: `c${i}` });
    cb.checked = !!saved[c.title];
    const row = h("label", { class: "task" + (cb.checked ? " done" : ""), for: `c${i}` },
      cb,
      h("div", {},
        h("span", { class: "t", text: c.title }), h("span", { class: `pri ${c.priority}`, text: c.priority }),
        h("small", {}, `Due ${c.dueLabel} · ${c.category}`, c.note ? h("span", { class: "rush", text: ` · ${c.note}` }) : null)));
    cb.addEventListener("change", () => {
      row.classList.toggle("done", cb.checked);
      saved[c.title] = cb.checked;
      try { localStorage.setItem(key, JSON.stringify(saved)); } catch (_) {}
    });
    return row;
  }));

  // risks
  $("riskCount").textContent = p.risks.length || "";
  $("tab-risks").replaceChildren(
    ...(p.risks.length
      ? p.risks.map((r) => h("div", { class: `risk ${r.level}` }, h("b", { text: `${r.level} · ${r.area}` }), h("div", { text: r.text })))
      : [h("p", { class: "hint", text: "The Devil's Advocate found nothing left to flag." })]));

  $("result").hidden = false;
  showTab("schedule");
}

const stat = (label, value) => h("div", { class: "stat" }, h("small", { text: label }), h("strong", { text: String(value) }));

function showTab(name) {
  document.querySelectorAll(".tabs button").forEach((b) => b.classList.toggle("on", b.dataset.tab === name));
  document.querySelectorAll(".panel").forEach((p) => (p.hidden = p.id !== `tab-${name}`));
}
document.querySelectorAll(".tabs button").forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab)));

// ---- export ----
function asText(p) {
  const ev = p.event;
  const L = [`${ev.name.toUpperCase()} - ${ev.dateLabel}`, `${ev.guests} guests, budget ${money(ev.budget)}`, "", "SCHEDULE"];
  p.schedule.forEach((s) => L.push(`${s.start} - ${s.end}  ${s.title} (${s.owner})`));
  L.push("", "BUDGET");
  p.budget.forEach((b) => L.push(`${b.category}: ${money(b.amount)} (${b.pct}%)`));
  L.push("", "CHECKLIST");
  p.checklist.forEach((c) => L.push(`[ ] ${c.dueLabel} - ${c.title} [${c.priority}]`));
  L.push("", "RISKS");
  (p.risks.length ? p.risks : [{ level: "-", text: "None flagged" }]).forEach((r) => L.push(`- (${r.level}) ${r.text}`));
  return L.join("\n");
}
$("copy").addEventListener("click", async () => {
  if (!current) return;
  try { await navigator.clipboard.writeText(asText(current)); $("copy").textContent = "Copied ✓"; }
  catch (_) { $("copy").textContent = "Copy failed"; }
  setTimeout(() => ($("copy").textContent = "Copy as text"), 1800);
});
$("print").addEventListener("click", () => window.print());
