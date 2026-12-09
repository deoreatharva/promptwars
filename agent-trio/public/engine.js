// Built-in "Agent Trio" engine (no API key needed).
// Mastermind  -> breaks the job into steps and assigns them
// Workhorse   -> completes each step (schedule, budget split, checklist)
// Devil's Advocate -> checks for mistakes and risks, sends work back to be fixed
// The loop runs until the Devil's Advocate has nothing fixable left to flag.

const BUF = 10; // minutes of buffer between non-break sessions
const pad = (n) => String(n).padStart(2, "0");

export const fmtTime = (m) => {
  const h = Math.floor(m / 60) % 24;
  const mm = m % 60;
  return `${h % 12 || 12}:${pad(mm)} ${h >= 12 ? "PM" : "AM"}`;
};
export const money = (n) => "₹" + Math.round(n).toLocaleString("en-IN");

const parseTime = (s) => {
  const [h, m] = s.split(":").map(Number);
  return h * 60 + m;
};
const parseDate = (s) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d, n) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};
const dayDiff = (a, b) => Math.round((a - b) / 86400000);
export const prettyDate = (d) =>
  d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });

// Split an integer total by weights so the parts add up exactly.
function allocate(total, weights) {
  const sum = weights.reduce((a, b) => a + b, 0);
  const raw = weights.map((w) => (total * w) / sum);
  const base = raw.map(Math.floor);
  let rem = total - base.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => [r - base[i], i]).sort((a, b) => b[0] - a[0]);
  for (let k = 0; rem > 0; k++, rem--) base[order[k % order.length][1]]++;
  return base;
}

// cats: [name, weight, flexible?, "food"?]   blocks: [title, minutes, owner, flags("o"=optional,"b"=break)]
// checklist: [title, daysBefore (negative = after event), priority, category]
export const EVENT_TYPES = {
  "College Fest": {
    start: "09:00", endLimit: "19:00", minFood: 120, leadDays: 28,
    cats: [
      ["Venue & Infrastructure", 20], ["Food & Beverages", 25, false, "food"],
      ["Stage, Sound & Lighting", 18], ["Marketing & Printing", 10, true],
      ["Prizes & Gifts", 10], ["Decor", 7, true], ["Logistics & Volunteers", 5],
      ["Photography & Media", 5, true],
    ],
    blocks: [
      ["Registration & Welcome", 45, "Registration desk"], ["Inauguration", 45, "Anchors & faculty"],
      ["Event Round 1", 120, "Event leads"], ["Lunch Break", 60, "Food team", "b"],
      ["Event Round 2", 120, "Event leads"], ["Cultural Performances", 60, "Cultural team"],
      ["Open Mic (optional)", 45, "Cultural team", "o"], ["Prize Distribution", 45, "Core committee"],
      ["Vote of Thanks & Wrap-up", 30, "Core committee"],
    ],
    checklist: [
      ["Get permission from college administration", 30, "High", "Admin"],
      ["Book venue & seminar halls", 28, "High", "Venue"],
      ["Finalise sponsors & budget approval", 25, "High", "Finance"],
      ["Open registrations & publish poster", 21, "High", "Marketing"],
      ["Confirm sound, light & stage vendor", 18, "High", "Vendors"],
      ["Order food & beverages (confirm headcount)", 10, "High", "Food"],
      ["Print banners, passes & certificates", 7, "Medium", "Marketing"],
      ["Brief volunteers & assign duties", 5, "Medium", "People"],
      ["Arrange prizes & certificates", 5, "Medium", "Prizes"],
      ["Full venue walkthrough & tech rehearsal", 2, "High", "Venue"],
      ["Pack emergency kit (first aid, extension boards, tape)", 1, "Medium", "Logistics"],
      ["Collect feedback & settle vendor payments", -3, "Medium", "Wrap-up"],
    ],
  },
  Workshop: {
    start: "10:00", endLimit: "18:00", minFood: 150, leadDays: 14,
    cats: [
      ["Venue & AV Setup", 25], ["Speaker Honorarium & Travel", 25],
      ["Food & Refreshments", 20, false, "food"], ["Materials & Kits", 12],
      ["Marketing", 8, true], ["Certificates & Printing", 4, true],
      ["Photography & Documentation", 3, true], ["Miscellaneous", 3, true],
    ],
    blocks: [
      ["Registration & Welcome", 30, "Registration desk"], ["Introduction & Objectives", 15, "Host"],
      ["Session 1", 75, "Speaker"], ["Tea Break", 15, "Food team", "b"],
      ["Hands-on Session", 90, "Speaker & volunteers"], ["Lunch Break", 60, "Food team", "b"],
      ["Session 2 / Project Work", 75, "Speaker"], ["Q&A and Feedback", 30, "Host"],
      ["Certificates", 15, "Core team"], ["Networking & Group Photo (optional)", 30, "Core team", "o"],
    ],
    checklist: [
      ["Fix topic, speaker & learning outcomes", 14, "High", "Content"],
      ["Book venue / lab with projector & power", 12, "High", "Venue"],
      ["Open registrations & share poster", 10, "High", "Marketing"],
      ["Confirm speaker travel, stay & honorarium", 8, "High", "Speaker"],
      ["Prepare materials, kits & slides", 5, "Medium", "Materials"],
      ["Confirm refreshments & lunch headcount", 4, "High", "Food"],
      ["Test projector, mic, Wi-Fi & demo setup", 2, "High", "Venue"],
      ["Print attendance sheets, certificates & feedback forms", 2, "Medium", "Printing"],
      ["Send reminder to registered participants", 1, "Medium", "Marketing"],
      ["Share slides, collect feedback & issue certificates", -2, "Medium", "Wrap-up"],
    ],
  },
  "Birthday Party": {
    start: "17:00", endLimit: "22:00", minFood: 250, leadDays: 10,
    cats: [
      ["Venue / Space", 20], ["Food & Cake", 35, false, "food"],
      ["Decor & Balloons", 12, true], ["Entertainment & Games", 15],
      ["Return Gifts & Favours", 8], ["Photography", 5, true],
      ["Invitations", 2, true], ["Miscellaneous", 3, true],
    ],
    blocks: [
      ["Guests Arrive & Welcome", 30, "Host"], ["Games & Activities", 45, "Games lead"],
      ["Snacks & Drinks", 30, "Food helper", "b"], ["Cake Cutting", 20, "Host", "b"],
      ["Dinner", 60, "Food helper", "b"], ["Music & Dance (optional)", 60, "DJ / playlist", "o"],
      ["Return Gifts & Goodbyes", 20, "Host"],
    ],
    checklist: [
      ["Fix guest list & send invitations", 9, "High", "Invites"],
      ["Book venue / arrange space", 9, "High", "Venue"],
      ["Order cake", 5, "High", "Food"],
      ["Plan menu & confirm caterer", 5, "High", "Food"],
      ["Buy decor & balloons", 4, "Medium", "Decor"],
      ["Plan games & prepare playlist", 4, "Medium", "Entertainment"],
      ["Buy return gifts", 3, "Medium", "Gifts"],
      ["Confirm RSVPs & final headcount", 2, "High", "Invites"],
      ["Set up decor, music & seating", 0, "Medium", "Venue"],
      ["Send thank-you messages & share photos", -1, "Low", "Wrap-up"],
    ],
  },
  Conference: {
    start: "09:00", endLimit: "18:00", minFood: 400, leadDays: 45,
    cats: [
      ["Venue & AV", 30], ["Speakers & Travel", 20], ["Food & Coffee", 20, false, "food"],
      ["Registration & Badges", 5], ["Marketing", 10, true], ["Swag", 5, true],
      ["Photo & Video", 5, true], ["Miscellaneous", 5, true],
    ],
    blocks: [
      ["Registration & Coffee", 45, "Registration desk"], ["Opening Keynote", 45, "Chair"],
      ["Talk Track 1", 60, "Session chairs"], ["Coffee Break", 20, "Food team", "b"],
      ["Talk Track 2", 60, "Session chairs"], ["Panel Discussion", 45, "Moderator"],
      ["Lunch Break", 60, "Food team", "b"], ["Workshops / Breakouts", 90, "Track leads"],
      ["Networking Tea", 20, "Food team", "b"], ["Sponsor Showcase (optional)", 30, "Sponsor lead", "o"],
      ["Closing Keynote", 30, "Chair"],
    ],
    checklist: [
      ["Define theme, tracks & target audience", 45, "High", "Content"],
      ["Lock venue & dates", 42, "High", "Venue"],
      ["Secure sponsors & confirm budget", 35, "High", "Finance"],
      ["Invite keynote speakers & open call for talks", 30, "High", "Speakers"],
      ["Launch website & registrations", 28, "High", "Marketing"],
      ["Book AV, streaming & Wi-Fi vendors", 21, "High", "Vendors"],
      ["Finalise agenda & publish schedule", 14, "High", "Content"],
      ["Order badges, signage & swag", 10, "Medium", "Registration"],
      ["Confirm catering headcount", 7, "High", "Food"],
      ["Brief volunteers & session chairs", 3, "Medium", "People"],
      ["Full tech rehearsal & venue walkthrough", 1, "High", "Venue"],
      ["Send thank-you, slides & feedback survey", -3, "Medium", "Wrap-up"],
    ],
  },
  Hackathon: {
    start: "09:00", endLimit: "23:00", minFood: 250, leadDays: 21,
    cats: [
      ["Venue, Wi-Fi & Power", 25], ["Food & Snacks", 25, false, "food"], ["Prizes", 20],
      ["Swag & Kits", 8, true], ["Mentors & Judges", 6], ["Marketing", 8, true],
      ["Photo & Media", 4, true], ["Miscellaneous", 4, true],
    ],
    blocks: [
      ["Registration & Check-in", 45, "Registration desk"], ["Opening & Problem Statements", 30, "Organisers"],
      ["Build Sprint 1", 150, "Teams"], ["Lunch Break", 60, "Food team", "b"],
      ["Build Sprint 2", 150, "Teams"], ["Mentor Round & Checkpoint", 45, "Mentors"],
      ["Snacks Break", 20, "Food team", "b"], ["Final Build Sprint", 90, "Teams"],
      ["Submission Freeze", 15, "Tech team"], ["Judging & Demos", 90, "Judges"],
      ["Results & Prize Distribution", 30, "Organisers"], ["Photo & Networking (optional)", 30, "Media team", "o"],
    ],
    checklist: [
      ["Finalise problem statements & judging criteria", 21, "High", "Content"],
      ["Book venue with power strips & Wi-Fi", 21, "High", "Venue"],
      ["Open registrations & publish rules", 18, "High", "Marketing"],
      ["Invite mentors & judges", 14, "High", "People"],
      ["Confirm sponsors, prizes & swag", 12, "High", "Finance"],
      ["Set up submission platform", 7, "High", "Tech"],
      ["Confirm food & snacks headcount", 5, "High", "Food"],
      ["Brief volunteers & mentors", 2, "Medium", "People"],
      ["Test Wi-Fi bandwidth & extension boards", 1, "High", "Venue"],
      ["Announce results, share certificates & feedback form", -2, "Medium", "Wrap-up"],
    ],
  },
  Other: {
    start: "10:00", endLimit: "20:00", minFood: 150, leadDays: 14,
    cats: [
      ["Venue", 25], ["Food & Beverages", 30, false, "food"], ["Equipment & Tech", 15],
      ["Marketing", 10, true], ["Decor", 8, true], ["Staff & Volunteers", 7],
      ["Miscellaneous", 5, true],
    ],
    blocks: [
      ["Setup & Registration", 30, "Core team"], ["Welcome", 15, "Host"],
      ["Main Activity 1", 120, "Event lead"], ["Break", 30, "Food team", "b"],
      ["Main Activity 2", 90, "Event lead"], ["Closing", 20, "Host"],
    ],
    checklist: [
      ["Define goal, audience & success measure", 14, "High", "Planning"],
      ["Book venue", 12, "High", "Venue"],
      ["Invite guests / open registrations", 10, "High", "Marketing"],
      ["Confirm vendors & equipment", 7, "High", "Vendors"],
      ["Confirm food & headcount", 4, "High", "Food"],
      ["Assign roles to helpers", 3, "Medium", "People"],
      ["Final venue walkthrough", 1, "High", "Venue"],
      ["Follow up & settle payments", -2, "Medium", "Wrap-up"],
    ],
  },
};

function sizeExtras(guests) {
  const x = [];
  if (guests >= 50) x.push(["Confirm venue capacity & fire-safety limit", 14, "High", "Venue"]);
  if (guests > 100) x.push(["Security & crowd-management plan", 7, "High", "Safety"]);
  if (guests > 250) x.push(["First-aid desk & ambulance on call", 5, "High", "Safety"]);
  return x;
}

// ---------- Workhorse tools ----------

function buildSchedule(ctx, f) {
  const blocks = ctx.t.blocks.map(([title, mins, owner, flags = ""]) => ({
    title, mins, owner, opt: flags.includes("o"), brk: flags.includes("b"),
  }));
  const start = parseTime(ctx.startTime);
  const limit = parseTime(ctx.t.endLimit);
  const layout = (bl) => {
    let t = start;
    return bl.map((b, i) => {
      if (i > 0 && f.buffers && !b.brk && !bl[i - 1].brk) t += BUF;
      const s = t;
      t += b.mins;
      return { title: b.title, owner: b.owner, brk: b.brk, startMin: s, endMin: t };
    });
  };
  let rows = layout(blocks);
  const dropped = [];
  if (f.buffers) {
    while (rows[rows.length - 1].endMin > limit) {
      let idx = -1;
      for (let i = blocks.length - 1; i >= 0; i--) if (blocks[i].opt) { idx = i; break; }
      if (idx < 0) break;
      dropped.push(blocks[idx].title.replace(" (optional)", ""));
      blocks.splice(idx, 1);
      rows = layout(blocks);
    }
  }
  return { rows, dropped };
}

function buildBudget(ctx, f) {
  let items = ctx.t.cats.map(([category, w, flex, key]) => ({ category, w, flex: !!flex, food: key === "food" }));
  if (f.contingency) {
    items = items.map((i) => ({ ...i, w: i.w * 0.92 }));
    items.push({ category: "Contingency Reserve", w: 8, flex: false, food: false });
  }
  const amts = allocate(ctx.budget, items.map((i) => i.w));
  let moved = 0;
  if (f.food) {
    const fi = items.findIndex((i) => i.food);
    const need = Math.ceil(ctx.t.minFood * ctx.guests);
    const deficit = need - amts[fi];
    const donors = items.map((i, k) => k).filter((k) => items[k].flex);
    const cap = donors.reduce((s, k) => s + Math.floor(amts[k] * 0.5), 0);
    if (deficit > 0 && cap > 0) {
      const take = Math.min(deficit, cap);
      let left = take;
      donors.forEach((k, idx) => {
        const room = Math.floor(amts[k] * 0.5);
        let g = idx === donors.length - 1 ? left : Math.round((take * room) / cap);
        g = Math.max(0, Math.min(g, room, left));
        amts[k] -= g; amts[fi] += g; left -= g; moved += g;
      });
    }
  }
  return {
    rows: items.map((i, k) => ({
      category: i.category,
      amount: amts[k],
      pct: Math.round((amts[k] / ctx.budget) * 1000) / 10,
    })),
    moved,
  };
}

function buildChecklist(ctx, f) {
  const today = ctx.today;
  const ev = ctx.eventDate;
  const src = [...ctx.t.checklist, ...sizeExtras(ctx.guests)];
  let items = src.map(([title, days, priority, category]) => ({
    title, days, priority, category, due: addDays(ev, -days), note: "",
  }));
  let compressed = 0;
  if (f.compress) {
    const late = items.filter((i) => i.days > 0 && i.due < today).sort((a, b) => b.days - a.days);
    const window = Math.max(ctx.daysLeft - 1, 0);
    late.forEach((i, k) => {
      const off = late.length > 1 ? Math.floor((k * window) / late.length) : 0;
      i.note = `Rushed: normally needed ${i.days} days before`;
      i.due = addDays(today, Math.min(off, window));
      compressed++;
    });
  }
  const rank = { High: 0, Medium: 1, Low: 2 };
  items.sort((a, b) => a.due - b.due || rank[a.priority] - rank[b.priority]);
  return { rows: items, compressed };
}

// ---------- Devil's Advocate ----------

function devilReview(ctx, plan) {
  const issues = [];
  const rows = plan.schedule;
  let tight = 0;
  for (let i = 1; i < rows.length; i++) {
    const gap = rows[i].startMin - rows[i - 1].endMin;
    if (gap < BUF && !rows[i].brk && !rows[i - 1].brk) tight++;
  }
  if (tight)
    issues.push({ sev: "medium", area: "Schedule", fix: "buffers",
      text: `${tight} back-to-back transitions have no buffer. One overrun will cascade through the whole day.` });
  const end = rows[rows.length - 1].endMin;
  const limit = parseTime(ctx.t.endLimit);
  if (end > limit)
    issues.push({ sev: "high", area: "Schedule", fix: "buffers",
      text: `Programme ends at ${fmtTime(end)}, past the sensible ${fmtTime(limit)} cut-off. Consider an earlier start or a shorter agenda.` });

  const total = plan.budget.reduce((s, r) => s + r.amount, 0);
  if (total !== ctx.budget)
    issues.push({ sev: "high", area: "Budget", fix: "contingency",
      text: `Budget lines add up to ${money(total)}, not ${money(ctx.budget)}.` });
  const cont = plan.budget.find((r) => /contingency/i.test(r.category));
  if (!cont || cont.pct < 5)
    issues.push({ sev: "high", area: "Budget", fix: "contingency",
      text: "No contingency reserve. Real events overshoot, so hold back at least 5%." });
  const food = plan.budget.find((r) => /food/i.test(r.category));
  const perHead = food ? food.amount / ctx.guests : 0;
  if (food && perHead < ctx.t.minFood)
    issues.push({ sev: "high", area: "Budget", fix: "food",
      text: `Food works out to ${money(perHead)} per guest, below the ${money(ctx.t.minFood)} floor for a ${ctx.type.toLowerCase()}.` });

  const overdue = plan.checklist.filter((i) => i.days > 0 && i.due < ctx.today);
  if (overdue.length)
    issues.push({ sev: "high", area: "Checklist", fix: "compress",
      text: `${overdue.length} task${overdue.length > 1 ? "s are" : " is"} already overdue (e.g. "${overdue[0].title}" was due ${prettyDate(overdue[0].due)}).` });

  const warnings = [];
  if (ctx.daysLeft < ctx.t.leadDays)
    warnings.push({ sev: "medium", area: "Timeline",
      text: `Only ${ctx.daysLeft} day${ctx.daysLeft === 1 ? "" : "s"} to go; a ${ctx.type.toLowerCase()} ideally needs ${ctx.t.leadDays}. Vendor and venue availability is not guaranteed, so book first and negotiate later.` });
  if (ctx.perGuest < ctx.t.minFood * 2.5)
    warnings.push({ sev: "medium", area: "Budget",
      text: `${money(ctx.perGuest)} per guest is tight overall. Expect to cut scope (fewer rounds, simpler decor) or seek sponsors.` });
  if (ctx.guests >= 50)
    warnings.push({ sev: "low", area: "Venue", text: `Confirm the venue legally holds ${ctx.guests} people plus volunteers and staff.` });
  return { issues, warnings };
}

// ---------- The loop ----------

export function planEvent(input, now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const t = EVENT_TYPES[input.type] || EVENT_TYPES.Other;
  const eventDate = parseDate(input.date);
  const ctx = {
    type: input.type in EVENT_TYPES ? input.type : "Other",
    name: (input.name || "").trim() || input.type,
    t, today, eventDate,
    daysLeft: dayDiff(eventDate, today),
    budget: Math.round(input.budget),
    guests: Math.round(input.guests),
    startTime: input.startTime || t.start,
  };
  ctx.perGuest = ctx.budget / ctx.guests;

  const log = [];
  const say = (agent, text, round = 0, kind = "msg") => log.push({ agent, text, round, kind });

  say("Mastermind",
    `${ctx.name}: ${ctx.guests} guests, ${money(ctx.budget)} (${money(ctx.perGuest)}/guest), ${ctx.daysLeft} day${ctx.daysLeft === 1 ? "" : "s"} to go. I'm splitting this into three jobs.`);
  say("Mastermind", `Step 1 -> Workhorse: draft the day schedule starting ${fmtTime(parseTime(ctx.startTime))}, hard stop ${fmtTime(parseTime(t.endLimit))}.`);
  say("Mastermind", `Step 2 -> Workhorse: split ${money(ctx.budget)} across categories, keeping food at or above ${money(t.minFood)}/guest.`);
  say("Mastermind", `Step 3 -> Workhorse: build a dated checklist (ideal lead time ${t.leadDays} days, ${ctx.daysLeft} available).`);

  const flags = { buffers: false, contingency: false, food: false, compress: false };
  let sched = buildSchedule(ctx, flags);
  let bud = buildBudget(ctx, flags);
  let chk = buildChecklist(ctx, flags);
  say("Workhorse", `Step 1 done: ${sched.rows.length} sessions from ${fmtTime(sched.rows[0].startMin)} to ${fmtTime(sched.rows.at(-1).endMin)}.`, 0);
  say("Workhorse", `Step 2 done: ${bud.rows.length} budget lines totalling ${money(ctx.budget)}.`, 0);
  say("Workhorse", `Step 3 done: ${chk.rows.length} checklist tasks.`, 0);

  let rounds = 0;
  let residual = [];
  let warnings = [];
  for (let round = 1; round <= 4; round++) {
    const review = devilReview(ctx, { schedule: sched.rows, budget: bud.rows, checklist: chk.rows });
    warnings = review.warnings;
    const fixable = review.issues.filter((i) => !flags[i.fix]);
    residual = review.issues.filter((i) => flags[i.fix]);
    if (!fixable.length) {
      say("Devil's Advocate",
        residual.length || warnings.length
          ? `Round ${round}: nothing more I can send back. ${residual.length + warnings.length} risk(s) remain, listed below, for a human to decide.`
          : `Round ${round}: I tried to break it and couldn't. Approved.`,
        round, "approve");
      break;
    }
    rounds = round;
    say("Devil's Advocate", `Round ${round}: I found ${fixable.length} problem${fixable.length > 1 ? "s" : ""}. Sending back.`, round, "reject");
    fixable.forEach((i) => say("Devil's Advocate", `[${i.area}] ${i.text}`, round, "issue"));
    say("Mastermind", `Reassigning the failed parts to Workhorse (round ${round}).`, round);
    const keys = [...new Set(fixable.map((i) => i.fix))];
    keys.forEach((k) => (flags[k] = true));
    if (keys.includes("buffers")) {
      sched = buildSchedule(ctx, flags);
      say("Workhorse", `Added ${BUF}-minute transitions between sessions${sched.dropped.length ? ` and dropped "${sched.dropped.join('", "')}" to pull the end time in` : ""}. Now ends ${fmtTime(sched.rows.at(-1).endMin)}.`, round);
    }
    if (keys.includes("contingency") || keys.includes("food")) {
      bud = buildBudget(ctx, flags);
      const food = bud.rows.find((r) => /food/i.test(r.category));
      say("Workhorse",
        `Re-split the budget with an 8% contingency reserve${bud.moved ? `; moved ${money(bud.moved)} from flexible lines into food (${money(food.amount / ctx.guests)}/guest)` : ""}.`, round);
    }
    if (keys.includes("compress")) {
      chk = buildChecklist(ctx, flags);
      say("Workhorse", `Re-dated ${chk.compressed} overdue task${chk.compressed === 1 ? "" : "s"} into the time left, today through the event.`, round);
    }
  }

  const risks = [...residual, ...warnings].map((r) => ({ level: r.sev, area: r.area, text: r.text }));
  const lvl = { high: 0, medium: 1, low: 2 };
  risks.sort((a, b) => lvl[a.level] - lvl[b.level]);

  return {
    mode: "local",
    event: {
      name: ctx.name, type: ctx.type, date: input.date, dateLabel: prettyDate(eventDate),
      budget: ctx.budget, guests: ctx.guests, daysLeft: ctx.daysLeft,
      perGuest: Math.round(ctx.perGuest), startTime: ctx.startTime,
    },
    schedule: sched.rows.map((r) => ({
      start: fmtTime(r.startMin), end: fmtTime(r.endMin),
      startMin: r.startMin, endMin: r.endMin, title: r.title, owner: r.owner, brk: r.brk,
    })),
    dropped: sched.dropped,
    budget: bud.rows,
    checklist: chk.rows.map((c) => ({
      title: c.title, due: iso(c.due), dueLabel: prettyDate(c.due),
      priority: c.priority, category: c.category, note: c.note,
    })),
    risks, rounds, log,
  };
}
