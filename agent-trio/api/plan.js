// Vercel serverless function: runs the three agents with Claude.
// Set ANTHROPIC_API_KEY in Vercel -> Project -> Settings -> Environment Variables.
// Without a key it answers 503 and the browser falls back to the built-in engine.

const API_URL = "https://api.anthropic.com/v1/messages";
const MODEL = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";
const MAX_REVISIONS = 1; // keeps total calls (and time) bounded

async function claude(system, user, maxTokens = 3000) {
  const r = await fetch(API_URL, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": process.env.ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: maxTokens,
      system,
      messages: [{ role: "user", content: user }],
    }),
  });
  if (!r.ok) throw new Error(`Anthropic API ${r.status}: ${(await r.text()).slice(0, 300)}`);
  const j = await r.json();
  return (j.content || []).map((c) => c.text || "").join("");
}

function parseJSON(text) {
  const a = text.indexOf("{");
  const b = text.lastIndexOf("}");
  if (a < 0 || b < a) throw new Error("Model did not return JSON");
  return JSON.parse(text.slice(a, b + 1));
}

const pad = (n) => String(n).padStart(2, "0");
const fmtTime = (m) => `${Math.floor(m / 60) % 12 || 12}:${pad(m % 60)} ${Math.floor(m / 60) % 24 >= 12 ? "PM" : "AM"}`;
const toMin = (s) => {
  const [h, m] = String(s).split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};
const prettyDate = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
};
const money = (n) => "₹" + Math.round(n).toLocaleString("en-IN");

const SCHEMA = `Return ONLY JSON of this shape:
{"schedule":[{"start":"HH:MM","end":"HH:MM","title":"","owner":""}],
 "budget":[{"category":"","amount":0}],
 "checklist":[{"title":"","due":"YYYY-MM-DD","priority":"High|Medium|Low","category":""}],
 "notes":"one sentence on what you did"}
Rules: 24-hour times; budget amounts are whole rupees that sum EXACTLY to the total budget; checklist due dates are between today and the event date (wrap-up tasks may fall after it).`;

function describe(e, today) {
  return `Event: ${e.name} (${e.type})
Date: ${e.date} (today is ${today})
Total budget: Rs ${e.budget}
Guests: ${e.guests}
Preferred start time: ${e.startTime || "choose a sensible one"}`;
}

function clean(plan, e) {
  const sched = (plan.schedule || []).map((s) => {
    const a = toMin(s.start), b = toMin(s.end);
    return { start: fmtTime(a), end: fmtTime(b), startMin: a, endMin: b, title: String(s.title || ""), owner: String(s.owner || ""), brk: /break|lunch|dinner|tea|snack/i.test(s.title || "") };
  }).sort((x, y) => x.startMin - y.startMin);
  let budget = (plan.budget || []).map((b) => ({ category: String(b.category || ""), amount: Math.max(0, Math.round(Number(b.amount) || 0)) }));
  const diff = e.budget - budget.reduce((s, b) => s + b.amount, 0);
  if (budget.length && diff !== 0) {
    const big = budget.reduce((m, b, i) => (b.amount > budget[m].amount ? i : m), 0);
    budget[big].amount += diff; // make the lines add up exactly
  }
  budget = budget.map((b) => ({ ...b, pct: Math.round((b.amount / e.budget) * 1000) / 10 }));
  const rank = { High: 0, Medium: 1, Low: 2 };
  const checklist = (plan.checklist || [])
    .filter((c) => /^\d{4}-\d{2}-\d{2}$/.test(c.due || ""))
    .map((c) => ({ title: String(c.title || ""), due: c.due, dueLabel: prettyDate(c.due), priority: rank[c.priority] !== undefined ? c.priority : "Medium", category: String(c.category || ""), note: "" }))
    .sort((a, b) => a.due.localeCompare(b.due) || rank[a.priority] - rank[b.priority]);
  return { schedule: sched, budget, checklist };
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  if (!process.env.ANTHROPIC_API_KEY) return res.status(503).json({ error: "no_key" });

  const b = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
  const e = {
    name: String(b.name || b.type || "Event").slice(0, 80),
    type: String(b.type || "Other").slice(0, 40),
    date: String(b.date || ""),
    budget: Math.round(Number(b.budget)),
    guests: Math.round(Number(b.guests)),
    startTime: /^\d{2}:\d{2}$/.test(b.startTime || "") ? b.startTime : "",
  };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date) || !(e.budget > 0 && e.budget < 1e10) || !(e.guests > 0 && e.guests < 1e6))
    return res.status(400).json({ error: "Invalid input" });

  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const log = [];
  const say = (agent, text, round = 0, kind = "msg") => log.push({ agent, text, round, kind });

  try {
    // 1) Mastermind
    const mm = parseJSON(await claude(
      `You are Mastermind, the planning agent in a three-agent event-planning team. Break the job into steps for the Workhorse agent. Be practical and India-aware (budget in rupees). Return ONLY JSON: {"summary":"2 sentences","steps":[{"title":"","instruction":""}],"constraints":["specific constraints the plan must respect, with numbers"]}. Always include steps for schedule, budget split and checklist.`,
      describe(e, today), 1200));
    say("Mastermind", mm.summary || "Planning the event.");
    (mm.steps || []).slice(0, 5).forEach((s, i) => say("Mastermind", `Step ${i + 1} -> Workhorse: ${s.title}. ${s.instruction || ""}`));

    // 2) Workhorse
    let plan = parseJSON(await claude(
      `You are Workhorse, the agent that completes each step. Follow Mastermind's steps and constraints exactly. ${SCHEMA}`,
      `${describe(e, today)}\n\nMastermind's steps:\n${JSON.stringify(mm.steps)}\nConstraints:\n${JSON.stringify(mm.constraints)}`, 3500));
    say("Workhorse", plan.notes || "Draft schedule, budget split and checklist complete.");

    // 3) Devil's Advocate <-> Workhorse loop
    let verdict;
    for (let round = 1; round <= MAX_REVISIONS + 1; round++) {
      verdict = parseJSON(await claude(
        `You are Devil's Advocate. Rigorously check the plan for mistakes and risks: budget lines not summing to the total, no contingency (<5%), unrealistic food cost per guest, overlapping or back-to-back sessions with no buffer, no meal breaks, day running too late, tasks due in the past or too close to the event, forgotten items (permissions, safety, venue capacity, backups). Return ONLY JSON: {"approved":true|false,"issues":[{"severity":"high|medium|low","area":"Schedule|Budget|Checklist","problem":"specific, with numbers","fix":"what to change"}]}. Approve only if no high-severity issues remain.`,
        `${describe(e, today)}\n\nPlan:\n${JSON.stringify(plan)}`, 1500));
      const issues = verdict.issues || [];
      if (verdict.approved || !issues.length) {
        say("Devil's Advocate", `Round ${round}: I tried to break it and couldn't. Approved.`, round, "approve");
        verdict.issues = verdict.approved ? [] : issues;
        break;
      }
      say("Devil's Advocate", `Round ${round}: I found ${issues.length} problem${issues.length > 1 ? "s" : ""}. ${round > MAX_REVISIONS ? "Out of revision rounds, so these are flagged as risks." : "Sending back."}`, round, "reject");
      issues.forEach((i) => say("Devil's Advocate", `[${i.area}] ${i.problem}`, round, "issue"));
      if (round > MAX_REVISIONS) break;
      say("Mastermind", `Reassigning the failed parts to Workhorse (round ${round}).`, round);
      plan = parseJSON(await claude(
        `You are Workhorse. Fix EVERY issue the Devil's Advocate raised while keeping what was fine. ${SCHEMA}`,
        `${describe(e, today)}\n\nCurrent plan:\n${JSON.stringify(plan)}\n\nIssues to fix:\n${JSON.stringify(issues)}`, 3500));
      say("Workhorse", plan.notes || "Revised the plan to address every issue.", round);
    }

    const out = clean(plan, e);
    const risks = (verdict.issues || []).map((i) => ({
      level: ["high", "medium", "low"].includes(String(i.severity).toLowerCase()) ? String(i.severity).toLowerCase() : "medium",
      area: i.area || "General",
      text: `${i.problem}${i.fix ? " Suggested: " + i.fix : ""}`,
    }));
    return res.status(200).json({
      mode: "ai",
      event: {
        name: e.name, type: e.type, date: e.date, dateLabel: prettyDate(e.date), budget: e.budget, guests: e.guests,
        daysLeft: Math.round((new Date(e.date) - new Date(today)) / 86400000),
        perGuest: Math.round(e.budget / e.guests), startTime: e.startTime,
      },
      ...out,
      dropped: [],
      risks,
      rounds: log.filter((l) => l.kind === "reject").length,
      log,
    });
  } catch (err) {
    console.error(err);
    return res.status(502).json({ error: "agent_failure", detail: String(err.message || err).slice(0, 200) });
  }
};
