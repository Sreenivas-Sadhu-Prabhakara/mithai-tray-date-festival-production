"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../assets/planner.js");
const D = require("../assets/data.js");

const UNITS = D.SHELF_UNITS;
const R = (n, d) => P.rat(n, d === undefined ? 1 : d);
const q = (r, dp) => P.formatQty(r, dp === undefined ? 3 : dp).text;

/* ===========================================================================
   1. Exact arithmetic. Never binary floats.
   =========================================================================== */

test("parseQty is exact decimal string surgery, not a float", () => {
  const a = P.parseQty("0.1").value;
  const b = P.parseQty("0.2").value;
  assert.equal(q(P.ratAdd(a, b), 6), "0.3");           // 0.1 + 0.2 === 0.3 exactly
  assert.deepEqual(P.parseQty("2.345").value, R(469, 200));
  assert.equal(q(P.parseQty("1,25,000.5").value, 1), "125000.5"); // Indian grouping tolerated
});

test("parseQty refuses rubbish instead of defaulting to zero", () => {
  assert.equal(P.parseQty("").empty, true);
  assert.equal(P.parseQty("").ok, false);
  assert.equal(P.parseQty("   ").empty, true);
  assert.equal(P.parseQty("2kg").ok, false);
  assert.equal(P.parseQty("-5").ok, false);
  assert.match(P.parseQty("-5").error, /negative/);
  assert.equal(P.parseQty("1.1234567").ok, false);     // beyond MAX_DP: refused, not truncated
});

test("formatQty rounds half-up and flags when it had to round", () => {
  assert.equal(P.formatQty(R(1, 2), 3).text, "0.5");
  assert.equal(P.formatQty(R(1, 2), 3).exact, true);
  assert.equal(P.formatQty(R(1, 3), 3).text, "0.333");
  assert.equal(P.formatQty(R(1, 3), 3).exact, false);  // UI must not print a tidy lie
  assert.equal(P.formatQty(R(1, 8), 2).text, "0.13");  // 0.125 -> half-up
  assert.equal(P.formatQty(R(1, 8), 2).exact, false);
  assert.equal(P.formatQty(R(2000, 1), 3).text, "2000");
});

/* ===========================================================================
   2. Best before. The sharpest rule in this tool: no shelf life -> no date.
   =========================================================================== */

test("no shelf life set prints no date at all", () => {
  const r = P.bestBefore({ madeOnDate: "2026-10-18", shelfValue: "", shelfUnit: "days" }, UNITS);
  assert.equal(r.state, "no-shelf");
  assert.equal(r.bestBeforeLabel, "shelf life not set");
  assert.equal(r.basisLabel, "shelf life not set");
  assert.equal(r.bestBeforeISO, "");                      // nothing a card could print as a date
  assert.doesNotMatch(r.bestBeforeLabel, /\d{4}/);        // no year anywhere in the stamp
  assert.doesNotMatch(r.bestBeforeLabel, /Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec/);
});

test("whitespace-only and missing shelf life are also no date", () => {
  for (const v of ["   ", null, undefined]) {
    const r = P.bestBefore({ madeOnDate: "2026-10-18", shelfValue: v, shelfUnit: "days" }, UNITS);
    assert.equal(r.state, "no-shelf");
    assert.equal(r.bestBeforeISO, "");
  }
});

test("a shelf life the maker DID set gives the date", () => {
  const r = P.bestBefore({ madeOnDate: "2026-10-18", shelfValue: "2", shelfUnit: "days" }, UNITS);
  assert.equal(r.state, "ok");
  assert.equal(r.bestBeforeISO, "2026-10-20");
  assert.equal(r.bestBeforeLabel, "20 Oct 2026");
  assert.match(r.basisLabel, /2 days from making \(maker's own figure\)/);
});

test("hours-grained shelf life carries the clock and crosses midnight", () => {
  const r = P.bestBefore({ madeOnDate: "2026-10-18", madeOnTime: "19:30", shelfValue: "12", shelfUnit: "hours" }, UNITS);
  assert.equal(r.state, "ok");
  assert.equal(r.bestBeforeISO, "2026-10-19T07:30");
  assert.equal(r.madeOnLabel, "18 Oct 2026 19:30");
});

test("a part-day shelf life without a made-on time is refused, not rounded", () => {
  const r = P.bestBefore({ madeOnDate: "2026-10-18", shelfValue: "36", shelfUnit: "hours" }, UNITS);
  assert.equal(r.state, "need-time");
  assert.equal(r.bestBeforeISO, "");
  assert.match(r.problem, /time the batch was made/);
});

test("48 hours with no clock is a whole day count, so it is allowed", () => {
  const r = P.bestBefore({ madeOnDate: "2026-02-27", shelfValue: "48", shelfUnit: "hours" }, UNITS);
  assert.equal(r.state, "ok");
  assert.equal(r.bestBeforeISO, "2026-03-01");            // 2026 is not a leap year
  assert.equal(P.bestBefore({ madeOnDate: "2024-02-27", shelfValue: "48", shelfUnit: "hours" }, UNITS).bestBeforeISO, "2024-02-29");
});

test("fractional shelf life truncates downwards - never later than the maker's figure", () => {
  const r = P.bestBefore({ madeOnDate: "2026-10-18", madeOnTime: "08:00", shelfValue: "1.51", shelfUnit: "hours" }, UNITS);
  assert.equal(r.bestBeforeISO, "2026-10-18T09:30");       // 90.6 min -> 90 min, rounded down
});

test("a broken made-on date or unknown unit shouts, it does not print a card date", () => {
  const bad = P.bestBefore({ madeOnDate: "2026-02-30", shelfValue: "2", shelfUnit: "days" }, UNITS);
  assert.equal(bad.state, "bad-made-on");
  assert.equal(bad.bestBeforeISO, "");
  assert.match(bad.bestBeforeLabel, /CANNOT DATE/);

  const unit = P.bestBefore({ madeOnDate: "2026-10-18", shelfValue: "2", shelfUnit: "weeks" }, UNITS);
  assert.equal(unit.state, "bad-shelf");
  assert.equal(unit.bestBeforeISO, "");

  const zero = P.bestBefore({ madeOnDate: "2026-10-18", shelfValue: "0", shelfUnit: "days" }, UNITS);
  assert.equal(zero.state, "bad-shelf");
  assert.equal(zero.bestBeforeISO, "");
});

test("the data file seeds no shelf life for anything", () => {
  const blob = JSON.stringify(D);
  assert.doesNotMatch(blob, /shelfValue|shelfDays|shelfHours|defaultShelf/i);
  // units carry a conversion factor only, never a duration for a sweet
  assert.deepEqual(D.SHELF_UNITS.map((u) => u.id), ["hours", "days"]);
  assert.equal(D.CARD_LAYOUT.lines.filter((l) => l.id === "bestBefore")[0].blank, "shelf life not set");
});

/* ===========================================================================
   3. Festival alignment. Lunar dates move; calendar dates lie.
   =========================================================================== */

const WINDOWS = [
  // Diwali moved roughly three weeks earlier between these two years (operator-recorded).
  { festival: "Diwali", year: 2025, from: "2025-11-15", to: "2025-11-21" },
  { festival: "Diwali", year: 2026, from: "2026-10-25", to: "2026-10-31" },
  // Raksha Bandhan spanning a month boundary.
  { festival: "Raksha Bandhan", year: 2025, from: "2025-08-28", to: "2025-09-03" },
  { festival: "Raksha Bandhan", year: 2026, from: "2026-08-17", to: "2026-08-23" }
];

test("a festival shifting three weeks between years aligns by festival, not by date", () => {
  const a = P.alignFestival(WINDOWS, "Diwali", 2025, 2026);
  assert.equal(a.ok, true);
  assert.equal(a.base.label, "15 Nov 2025 – 21 Nov 2025");
  assert.equal(a.plan.label, "25 Oct 2026 – 31 Oct 2026");
  assert.equal(a.driftDays, -21);                        // exactly three weeks earlier
  assert.equal(a.sameLength, true);
  // the same calendar dates in the base year are NOT the festival week
  const naive = P.salesInWindow(
    [{ sweetId: "s", date: "2025-10-28", qty: "40" }], a.base, "s");
  assert.equal(naive.counted, 0);                        // an ordinary week, correctly excluded
});

test("a festival window spanning a month boundary counts both sides", () => {
  const a = P.alignFestival(WINDOWS, "Raksha Bandhan", 2025, 2026);
  assert.equal(a.ok, true);
  assert.equal(a.base.days, 7);
  const s = P.salesInWindow([
    { sweetId: "s", date: "2025-08-30", qty: "12" },      // August side
    { sweetId: "s", date: "2025-09-02", qty: "8.5" },     // September side
    { sweetId: "s", date: "2025-09-04", qty: "99" }       // one day after the window
  ], a.base, "s");
  assert.equal(s.counted, 2);
  assert.equal(q(s.total, 3), "20.5");
});

test("a year with no recorded window fails loudly and names the year", () => {
  const a = P.alignFestival(WINDOWS, "Diwali", 2024, 2026);
  assert.equal(a.ok, false);
  assert.equal(a.reason, "window-missing");
  assert.equal(a.missing.length, 1);
  assert.match(a.missing[0], /no festival window recorded for this year \(2024\)/);
  assert.equal(a.base, null);
  assert.equal(P.findWindow(WINDOWS, "Diwali", 2024).reason, "not-recorded");
});

test("an unusable or reversed window is a failure, not an empty week", () => {
  const w = [
    { festival: "Holi", year: 2025, from: "2025-13-01", to: "2025-03-20" },
    { festival: "Holi", year: 2026, from: "2026-03-10", to: "2026-03-04" }
  ];
  const a = P.alignFestival(w, "Holi", 2025, 2026);
  assert.equal(a.ok, false);
  assert.match(a.missing[0], /start date is not a real date/);
  assert.match(a.missing[1], /ends before it starts/);
});

test("festival names match case- and space-insensitively", () => {
  assert.equal(P.findWindow(WINDOWS, "  diwali ", 2026).ok, true);
});

test("sales rows with a broken date or quantity are reported, never silently dropped", () => {
  const a = P.findWindow(WINDOWS, "Diwali", 2025).window;
  const s = P.salesInWindow([
    { sweetId: "s", date: "2025-11-16", qty: "10" },
    { sweetId: "s", date: "16-11-2025", qty: "10" },      // wrong format
    { sweetId: "s", date: "2025-11-17", qty: "" }         // blank quantity
  ], a, "s");
  assert.equal(s.counted, 1);
  assert.equal(s.rejected.length, 2);
  assert.match(s.rejected[0].why, /not a real date/);
  assert.match(s.rejected[1].why, /blank/);
});

/* ===========================================================================
   4. Forecast: an estimate with its basis, or nothing at all.
   =========================================================================== */

const SALES = [
  { sweetId: "kaju", date: "2025-11-15", qty: "18.5" },
  { sweetId: "kaju", date: "2025-11-19", qty: "21.5" },
  { sweetId: "kaju", date: "2025-12-25", qty: "100" },    // outside the festival window
  { sweetId: "peda", date: "2025-11-16", qty: "9" }
];

test("forecast shows last year, the operator's growth and the estimate", () => {
  const f = P.forecast({ windows: WINDOWS, sales: SALES, festival: "Diwali", baseYear: 2025, planYear: 2026, sweetId: "kaju", growthPct: "20" });
  assert.equal(f.ok, true);
  assert.equal(q(f.lastYear, 3), "40");                   // 18.5 + 21.5, December excluded
  assert.equal(f.lastYearRows, 2);
  assert.equal(q(f.growthPct, 3), "20");
  assert.equal(q(f.estimate, 3), "48");                   // exact, 40 x 1.2
  assert.equal(f.align.base.year, 2025);
  assert.equal(f.align.driftDays, -21);
});

test("no history in the festival window means no forecast", () => {
  const f = P.forecast({ windows: WINDOWS, sales: SALES, festival: "Diwali", baseYear: 2025, planYear: 2026, sweetId: "barfi", growthPct: "20" });
  assert.equal(f.ok, false);
  assert.equal(f.reason, "no-history");
  assert.equal(f.estimate, undefined);
  assert.match(f.problems[0], /no sales recorded inside the Diwali 2025 window/);
});

test("no growth figure means no forecast - the tool has none to lend", () => {
  const f = P.forecast({ windows: WINDOWS, sales: SALES, festival: "Diwali", baseYear: 2025, planYear: 2026, sweetId: "kaju", growthPct: "" });
  assert.equal(f.ok, false);
  assert.equal(f.reason, "no-growth");
  assert.equal(f.estimate, undefined);
  assert.equal(q(f.lastYear, 3), "40");                   // history still shown as fact
});

test("a missing window stops the forecast before any arithmetic", () => {
  const f = P.forecast({ windows: WINDOWS, sales: SALES, festival: "Diwali", baseYear: 2024, planYear: 2026, sweetId: "kaju", growthPct: "20" });
  assert.equal(f.ok, false);
  assert.equal(f.reason, "window-missing");
  assert.equal(f.estimate, undefined);
});

test("growth may be negative, and nonsense growth is refused", () => {
  const down = P.forecast({ windows: WINDOWS, sales: SALES, festival: "Diwali", baseYear: 2025, planYear: 2026, sweetId: "kaju", growthPct: "-25" });
  assert.equal(q(down.estimate, 3), "30");
  for (const g of ["20%", "abc", "-200"]) {
    const bad = P.forecast({ windows: WINDOWS, sales: SALES, festival: "Diwali", baseYear: 2025, planYear: 2026, sweetId: "kaju", growthPct: g });
    assert.equal(bad.ok, false, g);
    assert.equal(bad.estimate, undefined);
  }
});

test("windows of different lengths are flagged, not silently pro-rated", () => {
  const w = WINDOWS.concat([{ festival: "Navratri", year: 2025, from: "2025-09-22", to: "2025-09-30" },
    { festival: "Navratri", year: 2026, from: "2026-10-11", to: "2026-10-15" }]);
  const f = P.forecast({ windows: w, sales: [{ sweetId: "kaju", date: "2025-09-25", qty: "10" }], festival: "Navratri", baseYear: 2025, planYear: 2026, sweetId: "kaju", growthPct: "0" });
  assert.equal(f.ok, true);
  assert.equal(q(f.estimate, 3), "10");                   // 0% growth does not pro-rate 9 days -> 5
  assert.match(f.note, /different lengths \(9 vs 5 days\)/);
});

/* ===========================================================================
   5. Batch scaling: exact, reversible, and refused when incomplete.
   =========================================================================== */

const RECIPE = {
  name: "Kaju katli",
  outputQty: "3",
  outputUnit: "kg",
  ingredients: [
    { name: "Cashew", qty: "1.75", unit: "kg" },
    { name: "Sugar", qty: "1.2", unit: "kg" },
    { name: "Ghee", qty: "60", unit: "g" },
    { name: "Water", qty: "0.45", unit: "l" }
  ]
};

test("scaling a recipe to a target output is exact", () => {
  const s = P.scaleRecipe(RECIPE, "7.5");
  assert.equal(s.ok, true);
  assert.equal(q(s.batches, 3), "2.5");
  assert.deepEqual(s.ingredients.map((i) => q(i.qty, 3)), ["4.375", "3", "150", "1.125"]);
  assert.deepEqual(s.ingredients.map((i) => i.unit), ["kg", "kg", "g", "l"]);
  s.ingredients.forEach((i) => assert.equal(P.formatQty(i.qty, 3).exact, true));
});

test("scaling to a target and back reproduces the original exactly", () => {
  for (const target of ["7.5", "0.001", "1000", "3", "11.111"]) {
    const up = P.scaleRecipe(RECIPE, target);
    assert.equal(up.ok, true, target);
    const back = P.scaleRecipe({
      name: up.recipe, outputQty: up.targetOutput, outputUnit: up.outputUnit,
      ingredients: up.ingredients.map((i) => ({ name: i.name, qty: i.qty, unit: i.unit }))
    }, RECIPE.outputQty);
    assert.equal(back.ok, true, target);
    back.ingredients.forEach((i, n) => {
      assert.equal(P.ratEq(i.qty, P.parseQty(RECIPE.ingredients[n].qty).value), true,
        "round trip at target " + target + " for " + i.name);
    });
  }
});

test("a thirds-scaled batch stays exact through the round trip even though it cannot print exactly", () => {
  const up = P.scaleRecipe(RECIPE, "1");                  // factor 1/3
  assert.equal(P.formatQty(up.ingredients[0].qty, 3).exact, false); // 0.583333... is flagged
  const back = P.scaleRecipe({ outputQty: up.targetOutput, ingredients: up.ingredients.map((i) => ({ name: i.name, qty: i.qty, unit: i.unit })) }, "3");
  assert.equal(P.ratEq(back.ingredients[0].qty, P.parseQty("1.75").value), true);
});

test("a recipe with a missing ingredient quantity is refused, never scaled from zero", () => {
  const holed = { ...RECIPE, ingredients: RECIPE.ingredients.map((i, n) => (n === 2 ? { ...i, qty: "" } : i)) };
  const s = P.scaleRecipe(holed, "7.5");
  assert.equal(s.ok, false);
  assert.equal(s.reason, "refused");
  assert.equal(s.ingredients, undefined);                 // nothing partial comes back
  assert.match(s.problems.join(" | "), /Ghee.*blank.*refused rather than scaled from zero/);
});

test("a zero, blank or rubbish batch output is refused", () => {
  assert.match(P.scaleRecipe({ ...RECIPE, outputQty: "0" }, "7.5").problems.join(), /batch output is zero/);
  assert.match(P.scaleRecipe({ ...RECIPE, outputQty: "" }, "7.5").problems.join(), /batch output: not set/);
  assert.match(P.scaleRecipe(RECIPE, "").problems.join(), /target output: not set/);
  assert.match(P.scaleRecipe({ ...RECIPE, ingredients: [] }, "5").problems.join(), /no ingredients/);
  assert.match(P.scaleRecipe({ ...RECIPE, ingredients: [{ name: "Milk", qty: "2", unit: "" }] }, "5").problems.join(), /has no unit/);
});

test("the buy list adds like units and refuses to add unlike ones", () => {
  const a = P.scaleRecipe(RECIPE, "6");
  const b = P.scaleRecipe({ name: "Besan ladoo", outputQty: "2", outputUnit: "kg", ingredients: [
    { name: "Sugar", qty: "0.8", unit: "kg" }, { name: "Ghee", qty: "0.3", unit: "kg" }
  ] }, "4");
  const list = P.buyList([a, b]);
  const sugar = list.items.filter((i) => i.name === "Sugar")[0];
  assert.equal(q(sugar.qty, 3), "4");                     // 2.4 + 1.6, both kg
  assert.equal(list.conflicts.length, 1);
  assert.match(list.conflicts[0], /ghee.*more than one unit/i);
  assert.equal(list.items.filter((i) => i.name.toLowerCase() === "ghee").length, 2); // kept apart
  assert.deepEqual(P.buyList([P.scaleRecipe({ ...RECIPE, outputQty: "" }, "5")]).items, []);
});

/* ===========================================================================
   6. Calendar helpers.
   =========================================================================== */

test("dates round-trip and impossible ones are rejected", () => {
  for (const iso of ["1970-01-01", "2000-02-29", "2026-12-31", "2100-03-01"]) {
    assert.equal(P.isoFromDay(P.parseDate(iso)), iso);
  }
  for (const bad of ["2026-02-30", "2025-02-29", "2026-13-01", "2026-1-1", "", "today"]) {
    assert.equal(P.parseDate(bad), null, bad);
  }
  assert.equal(P.parseDate("1970-01-01"), 0);
  assert.equal(P.parseTime("23:59"), 1439);
  for (const bad of ["24:00", "7:60", "0730", ""]) assert.equal(P.parseTime(bad), null, bad);
});
