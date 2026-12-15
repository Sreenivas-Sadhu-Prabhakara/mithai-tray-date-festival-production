/* mithai-tray-date-festival-production — the engine. Pure functions: no DOM, no storage,
 * no network, no clock. Everything here is a function of its arguments.
 *
 * Three jobs, and the rules they must never break:
 *
 *  1. Best-before. The shelf life is the maker's own figure for that sweet. With no figure
 *     there is NO date: bestBefore() returns a "shelf life not set" state and no timestamp.
 *     It never falls back to a default, and the caller cannot coax a date out of it.
 *  2. Festival alignment. Diwali and Raksha Bandhan move against the Gregorian calendar, so
 *     last year's festival week is a different set of dates. History is read from the
 *     window the operator recorded FOR THAT YEAR. A year with no recorded window is an
 *     explicit failure, never a silent fall-back to the same calendar dates.
 *  3. Exact arithmetic. Quantities are rationals over BigInt - never binary floats. Scaling
 *     a batch to a target output and back reproduces the original exactly.
 *
 * Loaded as a browser global (window.Planner) and as a CommonJS module for node --test.
 */
(function (root) {
  "use strict";

  /* ---- exact rational arithmetic ---------------------------------------------------- */

  function gcd(a, b) { while (b) { var t = a % b; a = b; b = t; } return a < 0n ? -a : a; }

  /* A quantity is {n, d}: n/d exactly, d > 0, always reduced. Never a float. */
  function rat(n, d) {
    n = BigInt(n); d = BigInt(d === undefined ? 1 : d);
    if (d === 0n) throw new Error("rational with zero denominator");
    if (d < 0n) { n = -n; d = -d; }
    var g = gcd(n, d) || 1n;
    return { n: n / g, d: d / g };
  }
  function ratAdd(a, b) { return rat(a.n * b.d + b.n * a.d, a.d * b.d); }
  function ratMul(a, b) { return rat(a.n * b.n, a.d * b.d); }
  function ratDiv(a, b) {
    if (b.n === 0n) throw new Error("rational divide by zero");
    return rat(a.n * b.d, a.d * b.n);
  }
  function ratEq(a, b) { return a.n === b.n && a.d === b.d; }
  function ratCmp(a, b) { var l = a.n * b.d, r = b.n * a.d; return l < r ? -1 : (l > r ? 1 : 0); }
  function ratIsZero(a) { return a.n === 0n; }

  var MAX_DP = 6; /* typed decimals beyond this are refused rather than quietly truncated */

  /* Text -> exact rational. String surgery only: "2.345" is 2345/1000 exactly, never the
     nearest double. Returns {ok, value} | {ok:false, empty:true} | {ok:false, error}. */
  function parseQty(text) {
    var raw = String(text == null ? "" : text).trim();
    if (raw === "") return { ok: false, empty: true };
    var m = /^(-?)(\d*)(?:\.(\d*))?$/.exec(raw.replace(/,/g, ""));
    if (!m || (m[2] === "" && (m[3] === undefined || m[3] === ""))) {
      return { ok: false, error: "not a number: “" + raw + "”" };
    }
    if (m[1] === "-") return { ok: false, error: "negative quantity" };
    var frac = m[3] || "";
    if (frac.length > MAX_DP) return { ok: false, error: "more than " + MAX_DP + " decimal places" };
    var digits = (m[2] || "0") + frac;
    return { ok: true, value: rat(BigInt(digits), BigInt("1" + new Array(frac.length + 1).join("0"))) };
  }

  /* Exact rational -> text. Rounding mode: HALF-UP (0.0005 -> 0.001) and only ever applied
     for display. `exact` is false when the value does not terminate within dp places, and
     the UI must show that it rounded rather than print a tidy lie. */
  function formatQty(r, dp) {
    if (dp === undefined) dp = 3;
    var scale = BigInt("1" + new Array(dp + 1).join("0"));
    var neg = r.n < 0n;
    var n = neg ? -r.n : r.n;
    var scaled = n * scale;
    var q = scaled / r.d, rem = scaled % r.d;
    var exact = rem === 0n;
    if (rem * 2n >= r.d) q += 1n; /* half-up */
    var s = q.toString().padStart(dp + 1, "0");
    var whole = s.slice(0, s.length - dp);
    var frac = dp ? s.slice(s.length - dp).replace(/0+$/, "") : "";
    return { text: (neg ? "-" : "") + whole + (frac ? "." + frac : ""), exact: exact };
  }

  /* ---- civil dates (no Date object, no timezone, no DST) ----------------------------- */

  /* Days since 1970-01-01, Howard Hinnant's days_from_civil. */
  function daysFromCivil(y, m, d) {
    y -= m <= 2 ? 1 : 0;
    var era = Math.floor(y / 400);
    var yoe = y - era * 400;
    var doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
    var doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
    return era * 146097 + doe - 719468;
  }
  function civilFromDays(z) {
    z += 719468;
    var era = Math.floor(z / 146097);
    var doe = z - era * 146097;
    var yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
    var y = yoe + era * 400;
    var doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
    var mp = Math.floor((5 * doy + 2) / 153);
    var d = doy - Math.floor((153 * mp + 2) / 5) + 1;
    var m = mp + (mp < 10 ? 3 : -9);
    return { y: y + (m <= 2 ? 1 : 0), m: m, d: d };
  }

  /* "YYYY-MM-DD" -> day number. Rejects 2026-02-30 by round-tripping the parse. */
  function parseDate(text) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(text == null ? "" : text).trim());
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3];
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    var day = daysFromCivil(y, mo, d);
    var back = civilFromDays(day);
    if (back.y !== y || back.m !== mo || back.d !== d) return null;
    return day;
  }
  /* "HH:MM" -> minutes past midnight. */
  function parseTime(text) {
    var raw = String(text == null ? "" : text).trim();
    if (raw === "") return null;
    var m = /^(\d{1,2}):(\d{2})$/.exec(raw);
    if (!m) return null;
    var h = +m[1], mi = +m[2];
    if (h > 23 || mi > 59) return null;
    return h * 60 + mi;
  }

  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  /* Display format is THIS TOOL'S choice (DD Mon YYYY). No date format is prescribed by
     this tool and none is asserted to be prescribed anywhere. */
  function formatDay(day) {
    var c = civilFromDays(day);
    return String(c.d).padStart(2, "0") + " " + MONTHS[c.m - 1] + " " + c.y;
  }
  function formatMinutes(min) {
    return String(Math.floor(min / 60)).padStart(2, "0") + ":" + String(min % 60).padStart(2, "0");
  }
  function isoFromDay(day) {
    var c = civilFromDays(day);
    return c.y + "-" + String(c.m).padStart(2, "0") + "-" + String(c.d).padStart(2, "0");
  }
  function dayOfYear(day, year) { return day - daysFromCivil(year, 1, 1); }

  /* ---- 1. best before ----------------------------------------------------------------
     opts: {madeOnDate, madeOnTime, shelfValue, shelfUnit, units}
     Returns a state the card renderer reads directly. The ONLY state carrying a date is
     "ok". "no-shelf" is not an error the caller may paper over: there is no date in it. */
  function bestBefore(opts, units) {
    opts = opts || {};
    var out = {
      state: "",
      madeOnLabel: "",
      bestBeforeLabel: "",
      basisLabel: "",
      bestBeforeISO: "",
      problem: ""
    };

    var shelfRaw = String(opts.shelfValue == null ? "" : opts.shelfValue).trim();
    var unit = null;
    if (shelfRaw !== "") {
      var list = units || [];
      for (var i = 0; i < list.length; i++) if (list[i].id === opts.shelfUnit) unit = list[i];
      if (!unit) {
        out.state = "bad-shelf";
        out.problem = "Shelf-life unit “" + String(opts.shelfUnit) + "” is not one this tool knows.";
        out.bestBeforeLabel = "CANNOT DATE — see shop copy";
        out.basisLabel = "shelf life not usable";
        return out;
      }
    }

    var day = parseDate(opts.madeOnDate);
    var min = parseTime(opts.madeOnTime);
    if (opts.madeOnDate != null && String(opts.madeOnDate).trim() !== "" && day === null) {
      out.state = "bad-made-on";
      out.problem = "Made-on date “" + String(opts.madeOnDate) + "” is not a real date (YYYY-MM-DD).";
      out.bestBeforeLabel = "CANNOT DATE — see shop copy";
      out.basisLabel = "made-on date not usable";
      return out;
    }
    if (opts.madeOnTime != null && String(opts.madeOnTime).trim() !== "" && min === null) {
      out.state = "bad-made-on";
      out.problem = "Made-on time “" + String(opts.madeOnTime) + "” is not a real time (HH:MM).";
      out.bestBeforeLabel = "CANNOT DATE — see shop copy";
      out.basisLabel = "made-on time not usable";
      return out;
    }

    out.madeOnLabel = day === null ? "" : formatDay(day) + (min === null ? "" : " " + formatMinutes(min));

    /* No shelf life -> no date. Not a default, not a guess, not a blank that reads as fine. */
    if (shelfRaw === "") {
      out.state = "no-shelf";
      out.bestBeforeLabel = "shelf life not set";
      out.basisLabel = "shelf life not set";
      return out;
    }
    if (day === null) {
      out.state = "no-made-on";
      out.bestBeforeLabel = "made-on date not set";
      out.basisLabel = shelfRaw + " " + unit.label + " (maker's own figure)";
      return out;
    }

    var parsed = parseQty(shelfRaw);
    if (!parsed.ok) {
      out.state = "bad-shelf";
      out.problem = "Shelf life: " + (parsed.error || "not set");
      out.bestBeforeLabel = "CANNOT DATE — see shop copy";
      out.basisLabel = "shelf life not usable";
      return out;
    }
    if (ratIsZero(parsed.value)) {
      out.state = "bad-shelf";
      out.problem = "A shelf life of zero cannot produce a best-before date.";
      out.bestBeforeLabel = "CANNOT DATE — see shop copy";
      out.basisLabel = "shelf life recorded as zero";
      return out;
    }

    /* Hours-grained shelf life against an unknown made-on time would be out by up to a day.
       Refuse rather than round, because the sweet is the one that pays for the rounding. */
    var minutesPerUnit = rat(unit.hours * 60);
    var totalMinutes = ratMul(parsed.value, minutesPerUnit);
    var wholeDays = totalMinutes.n % (totalMinutes.d * 1440n) === 0n;
    if (min === null && !wholeDays) {
      out.state = "need-time";
      out.problem = "This shelf life is not a whole number of days, so the card needs the time the batch was made.";
      out.bestBeforeLabel = "made-on time needed";
      out.basisLabel = shelfRaw + " " + unit.label + " (maker's own figure)";
      return out;
    }

    /* Round DOWN to the minute: a best-before must never be later than the maker's figure. */
    var addMin = totalMinutes.n / totalMinutes.d;
    var startMin = BigInt(day) * 1440n + BigInt(min === null ? 0 : min);
    var endMin = startMin + addMin;
    var endDay = Number(endMin / 1440n);
    var endOfDayMin = Number(endMin % 1440n);
    if (endOfDayMin < 0) { endDay -= 1; endOfDayMin += 1440; }

    out.state = "ok";
    out.bestBeforeISO = isoFromDay(endDay) + (min === null ? "" : "T" + formatMinutes(endOfDayMin));
    out.bestBeforeLabel = formatDay(endDay) + (min === null ? "" : " " + formatMinutes(endOfDayMin));
    out.basisLabel = shelfRaw + " " + unit.label + " from making (maker's own figure)";
    return out;
  }

  /* ---- 2. festival windows ------------------------------------------------------------
     windows: [{festival, year, from, to}] - the operator's own record, one per festival
     per year, because the dates move. */

  function sameFestival(a, b) {
    return String(a == null ? "" : a).trim().toLowerCase() === String(b == null ? "" : b).trim().toLowerCase();
  }

  /* Returns {ok:true, window:{festival, year, fromDay, toDay, days, label}}
          or {ok:false, reason:"not-recorded"|"bad-from"|"bad-to"|"reversed", year} */
  function findWindow(windows, festival, year) {
    var list = windows || [];
    for (var i = 0; i < list.length; i++) {
      var w = list[i];
      if (!sameFestival(w.festival, festival) || Number(w.year) !== Number(year)) continue;
      var from = parseDate(w.from), to = parseDate(w.to);
      if (from === null) return { ok: false, reason: "bad-from", year: Number(year), raw: w.from };
      if (to === null) return { ok: false, reason: "bad-to", year: Number(year), raw: w.to };
      if (to < from) return { ok: false, reason: "reversed", year: Number(year) };
      return {
        ok: true,
        window: {
          festival: String(w.festival).trim(), year: Number(year),
          fromDay: from, toDay: to, days: to - from + 1,
          label: formatDay(from) + " – " + formatDay(to)
        }
      };
    }
    return { ok: false, reason: "not-recorded", year: Number(year) };
  }

  var WINDOW_PROBLEM = {
    "not-recorded": "no festival window recorded for this year",
    "bad-from": "the window's start date is not a real date",
    "bad-to": "the window's end date is not a real date",
    "reversed": "the window ends before it starts"
  };
  function windowProblem(res) {
    return (WINDOW_PROBLEM[res.reason] || "window unusable") + " (" + res.year + ")";
  }

  /* Align two years of the SAME festival. Never aligns by calendar date: if either year's
     window is missing, it fails and names the year, so the caller cannot compare a festival
     week against an ordinary week. `driftDays` is how far the festival moved in the
     Gregorian year - the whole reason date-to-date comparison is wrong. */
  function alignFestival(windows, festival, baseYear, planYear) {
    var base = findWindow(windows, festival, baseYear);
    var plan = findWindow(windows, festival, planYear);
    if (!base.ok || !plan.ok) {
      var missing = [];
      if (!base.ok) missing.push(windowProblem(base));
      if (!plan.ok) missing.push(windowProblem(plan));
      return { ok: false, reason: "window-missing", missing: missing, base: base.ok ? base.window : null, plan: plan.ok ? plan.window : null };
    }
    var driftDays = dayOfYear(plan.window.fromDay, Number(planYear)) - dayOfYear(base.window.fromDay, Number(baseYear));
    return {
      ok: true,
      festival: base.window.festival,
      base: base.window,
      plan: plan.window,
      driftDays: driftDays,
      sameLength: base.window.days === plan.window.days
    };
  }

  /* Sum the sales that fall inside one festival window. Rows with an unusable date are
     NOT dropped quietly - they come back in `rejected`, because a silently-skipped sale
     is a forecast that looks fine and is wrong. */
  function salesInWindow(sales, window, sweetId) {
    var total = rat(0), counted = 0, rejected = [];
    var list = sales || [];
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      if (sweetId != null && s.sweetId !== sweetId) continue;
      var day = parseDate(s.date);
      if (day === null) { rejected.push({ row: i, why: "date “" + String(s.date) + "” is not a real date", sweetId: s.sweetId }); continue; }
      if (day < window.fromDay || day > window.toDay) continue;
      var q = parseQty(s.qty);
      if (!q.ok) { rejected.push({ row: i, why: "quantity " + (q.empty ? "is blank" : q.error), sweetId: s.sweetId }); continue; }
      total = ratAdd(total, q.value);
      counted++;
    }
    return { total: total, counted: counted, rejected: rejected };
  }

  /* ---- 3. forecast ---------------------------------------------------------------------
     An estimate, and it says so. No history -> no forecast. No growth figure -> no
     forecast; this tool does not have a growth rate of its own to lend you. */
  function forecast(opts) {
    opts = opts || {};
    var align = alignFestival(opts.windows, opts.festival, opts.baseYear, opts.planYear);
    if (!align.ok) return { ok: false, reason: "window-missing", problems: align.missing };

    var hist = salesInWindow(opts.sales, align.base, opts.sweetId);
    if (hist.counted === 0) {
      return {
        ok: false, reason: "no-history", align: align, rejected: hist.rejected,
        problems: ["no sales recorded inside the " + align.festival + " " + align.base.year +
          " window (" + align.base.label + ")"]
      };
    }

    var growthRaw = String(opts.growthPct == null ? "" : opts.growthPct).trim();
    if (growthRaw === "") {
      return {
        ok: false, reason: "no-growth", align: align, lastYear: hist.total, rejected: hist.rejected,
        problems: ["set your own growth assumption — this tool has no growth rate to offer"]
      };
    }
    var g = /^-?\d*(?:\.\d*)?$/.test(growthRaw) ? parseQty(growthRaw.replace(/^-/, "")) : { ok: false, error: "not a number" };
    if (!g.ok) return { ok: false, reason: "bad-growth", align: align, lastYear: hist.total, problems: ["growth %: " + (g.error || "not set")] };
    var growth = growthRaw.charAt(0) === "-" ? rat(-g.value.n, g.value.d) : g.value;
    if (ratCmp(growth, rat(-100)) < 0) return { ok: false, reason: "bad-growth", align: align, lastYear: hist.total, problems: ["growth below -100% would be a negative plan"] };

    var factor = ratAdd(rat(1), ratDiv(growth, rat(100)));
    return {
      ok: true,
      align: align,
      lastYear: hist.total,
      lastYearRows: hist.counted,
      rejected: hist.rejected,
      growthPct: growth,
      factor: factor,
      estimate: ratMul(hist.total, factor),
      note: align.sameLength ? "" :
        "The two windows are different lengths (" + align.base.days + " vs " + align.plan.days +
        " days). This estimate does not pro-rate for that — adjust your growth % if you want to."
    };
  }

  /* ---- 4. batch scaling ----------------------------------------------------------------
     recipe: {name, outputQty, outputUnit, ingredients:[{name, qty, unit}]}
     Quantities may be text (parsed exactly) or an already-exact rational, which is what
     makes the scale-and-scale-back round trip exact.
     A missing ingredient quantity REFUSES the whole recipe. It is never scaled from zero:
     a batch sheet that quietly drops the khoya is worse than no batch sheet. */
  function asRat(v) {
    if (v && typeof v === "object" && typeof v.n === "bigint") return { ok: true, value: v };
    return parseQty(v);
  }

  function scaleRecipe(recipe, targetOutput) {
    recipe = recipe || {};
    var problems = [];
    var out = asRat(recipe.outputQty);
    if (!out.ok) problems.push("batch output: " + (out.empty ? "not set" : out.error));
    else if (ratIsZero(out.value)) problems.push("batch output is zero — nothing can be scaled from it");

    var target = asRat(targetOutput);
    if (!target.ok) problems.push("target output: " + (target.empty ? "not set" : target.error));

    var ing = recipe.ingredients || [];
    if (!ing.length) problems.push("the recipe has no ingredients");
    var parsed = [];
    for (var i = 0; i < ing.length; i++) {
      var name = String(ing[i].name == null ? "" : ing[i].name).trim();
      var q = asRat(ing[i].qty);
      if (!name) problems.push("ingredient " + (i + 1) + " has no name");
      if (!q.ok) {
        problems.push("“" + (name || "ingredient " + (i + 1)) + "” has no usable quantity (" +
          (q.empty ? "blank" : q.error) + ") — the recipe is refused rather than scaled from zero");
        continue;
      }
      if (!String(ing[i].unit == null ? "" : ing[i].unit).trim()) problems.push("“" + (name || "ingredient " + (i + 1)) + "” has no unit");
      parsed.push({ name: name, qty: q.value, unit: String(ing[i].unit).trim() });
    }
    if (problems.length) return { ok: false, reason: "refused", problems: problems };

    var factor = ratDiv(target.value, out.value);
    var scaled = parsed.map(function (p) {
      return { name: p.name, unit: p.unit, qty: ratMul(p.qty, factor), perBatch: p.qty };
    });
    return {
      ok: true,
      recipe: String(recipe.name == null ? "" : recipe.name).trim(),
      outputUnit: String(recipe.outputUnit == null ? "" : recipe.outputUnit).trim(),
      batchOutput: out.value,
      targetOutput: target.value,
      batches: factor,
      ingredients: scaled
    };
  }

  /* Merge scaled ingredient lists into one buy list. The same name under two different
     units is a CONFLICT, reported - never added together as if kg and litres were alike. */
  function buyList(scaledList) {
    var byKey = {}, order = [], unitsByName = {};
    (scaledList || []).forEach(function (s) {
      if (!s || !s.ok) return;
      s.ingredients.forEach(function (it) {
        var name = it.name.toLowerCase();
        var key = name + "\u0000" + it.unit.toLowerCase();
        if (!byKey[key]) { byKey[key] = { name: it.name, unit: it.unit, qty: rat(0), from: [] }; order.push(key); }
        byKey[key].qty = ratAdd(byKey[key].qty, it.qty);
        byKey[key].from.push(s.recipe);
        (unitsByName[name] = unitsByName[name] || {})[it.unit.toLowerCase()] = it.unit;
      });
    });
    var conflicts = [];
    Object.keys(unitsByName).forEach(function (name) {
      var us = Object.keys(unitsByName[name]);
      if (us.length > 1) {
        conflicts.push("“" + name + "” appears with more than one unit (" +
          us.map(function (u) { return unitsByName[name][u]; }).join(", ") + ") — these are listed separately, not added up");
      }
    });
    return { items: order.map(function (k) { return byKey[k]; }), conflicts: conflicts };
  }

  var api = {
    rat: rat, ratAdd: ratAdd, ratMul: ratMul, ratDiv: ratDiv, ratEq: ratEq, ratCmp: ratCmp, ratIsZero: ratIsZero,
    parseQty: parseQty, formatQty: formatQty, MAX_DP: MAX_DP,
    daysFromCivil: daysFromCivil, civilFromDays: civilFromDays,
    parseDate: parseDate, parseTime: parseTime, formatDay: formatDay, formatMinutes: formatMinutes,
    isoFromDay: isoFromDay, dayOfYear: dayOfYear,
    bestBefore: bestBefore,
    findWindow: findWindow, alignFestival: alignFestival, salesInWindow: salesInWindow,
    forecast: forecast, scaleRecipe: scaleRecipe, buyList: buyList
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.Planner = api;
})(typeof self !== "undefined" ? self : this);
