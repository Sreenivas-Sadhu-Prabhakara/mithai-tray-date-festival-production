/* mithai-tray-date-festival-production — the UI layer. All arithmetic lives in planner.js
 * and all card layout in data.js; this file only moves values between the DOM and those two.
 * Everything is kept in this browser's local storage. No network call is made from anywhere.
 */
(function () {
  "use strict";

  var P = window.Planner, D = window.MithaiData;
  var KEY = "mithai-tray-date-v1";
  var MAX_CARDS = 60; /* shortcut: cards per tray capped so a typo cannot hang the browser; raise if a shop really prints more in one go */

  /* ---- state ------------------------------------------------------------------------ */

  function blank() {
    return {
      v: 1,
      shop: { name: "", licence: "", inst: { ref: "", dated: "", authority: "" } },
      sweets: [row({ name: "", shelfValue: "", shelfUnit: "days", storage: "" })],
      trays: [row({ sweetId: "", date: "", time: "", copies: "1" })],
      windows: [row({ festival: "", year: "", from: "", to: "" })],
      sales: [],
      recipes: [],
      plan: { festival: "", baseYear: "", planYear: "", growth: "", overrides: {} },
      cardSize: D.CARD_LAYOUT.sizes[0].id
    };
  }
  var seq = 0;
  function row(o) { o.id = "r" + (++seq) + "-" + Math.random().toString(36).slice(2, 7); return o; }

  var S = blank();
  try {
    var raw = localStorage.getItem(KEY);
    if (raw) {
      var got = JSON.parse(raw);
      if (got && got.v === 1) {
        S = got;
        ["sweets", "trays", "windows", "sales", "recipes"].forEach(function (k) { if (!Array.isArray(S[k])) S[k] = []; });
        S.shop = S.shop || blank().shop; S.shop.inst = S.shop.inst || {};
        S.plan = S.plan || blank().plan; S.plan.overrides = S.plan.overrides || {};
      }
    }
  } catch (e) { /* unreadable storage: start clean rather than half-loaded */ }

  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }

  /* ---- small DOM helpers ------------------------------------------------------------- */

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }
  function $(sel) { return document.querySelector(sel); }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }

  function bindInput(node, obj, key, after) {
    node.value = obj[key] == null ? "" : obj[key];
    node.addEventListener("input", function () { obj[key] = node.value; save(); (after || refresh)(); });
    return node;
  }
  function textInput(obj, key, attrs) {
    var i = el("input");
    i.type = (attrs && attrs.type) || "text";
    Object.keys(attrs || {}).forEach(function (k) { if (k !== "type") i.setAttribute(k, attrs[k]); });
    return bindInput(i, obj, key);
  }
  function cell(child) { var td = el("td"); td.appendChild(child); return td; }

  /* Every <option> gets an explicit value, placeholder included: an option without one
     submits its own label text, and a label like "— pick a sweet —" then becomes the value. */
  function option(value, label) {
    var o = el("option", null, label);
    o.value = value;
    return o;
  }
  function sweetSig() {
    return S.sweets.map(function (s) { return s.id + ":" + (s.name || ""); }).join("|");
  }
  function sweetSelect(obj, key) {
    var sel = el("select");
    sel.setAttribute("data-sweet-select", "1");
    fillSweetSelect(sel, obj[key]);
    sel.addEventListener("change", function () { obj[key] = sel.value; save(); refresh(); });
    return sel;
  }
  function fillSweetSelect(sel, value) {
    clear(sel);
    sel.appendChild(option("", "— pick a sweet —"));
    S.sweets.forEach(function (s) { sel.appendChild(option(s.id, s.name || "(unnamed sweet)")); });
    /* A stored id whose sweet was deleted must not vanish silently - it shows as unknown. */
    if (value && !sweetById(value)) sel.appendChild(option(value, "⚠ unknown sweet — pick again"));
    sel.value = value || "";
    sel.setAttribute("data-sig", sweetSig());
  }
  function sweetById(id) {
    for (var i = 0; i < S.sweets.length; i++) if (S.sweets[i].id === id) return S.sweets[i];
    return null;
  }
  function unitById(id) {
    for (var i = 0; i < D.SHELF_UNITS.length; i++) if (D.SHELF_UNITS[i].id === id) return D.SHELF_UNITS[i];
    return null;
  }
  /* Exact rational -> display text; "~" marks a value that had to be rounded to be shown. */
  function qty(r, dp) {
    var f = P.formatQty(r, dp === undefined ? 3 : dp);
    return (f.exact ? "" : "≈ ") + f.text;
  }
  function emptyRow(table, cols, msg) {
    var tr = el("tr"), td = el("td", "empty", msg);
    td.colSpan = cols; tr.appendChild(td); table.appendChild(tr);
  }
  function chip(kind, text) { return el("span", "chip " + kind, text); }
  function delBtn(list, item) {
    var b = el("button", "del", "×");
    b.type = "button";
    b.title = "Remove this row";
    b.setAttribute("aria-label", "Remove this row");
    b.addEventListener("click", function () {
      var i = list.indexOf(item);
      if (i >= 0) list.splice(i, 1);
      save(); renderAll();
    });
    return b;
  }

  /* ---- 1. shop + instrument ----------------------------------------------------------- */

  function renderShop() {
    ["name", "licence"].forEach(function (k) {
      var n = $("[data-shop=\"" + k + "\"]");
      if (n && !n.dataset.bound) { n.dataset.bound = "1"; bindInput(n, S.shop, k); }
    });
    var box = $("#instrument-fields");
    if (box.dataset.bound) return;
    box.dataset.bound = "1";
    D.INSTRUMENT.fields.forEach(function (f) {
      var wrap = el("div", "field");
      var lab = el("label", null, f.label);
      lab.htmlFor = "inst-" + f.id;
      var hint = el("span", "hint", " — " + f.hint);
      lab.appendChild(hint);
      var holder = el("div", "inp");
      var i = el("input"); i.type = "text"; i.id = "inst-" + f.id; i.placeholder = "from the current text";
      bindInput(i, S.shop.inst, f.id);
      holder.appendChild(i);
      wrap.appendChild(lab); wrap.appendChild(holder);
      box.appendChild(wrap);
    });
    $("#instrument-src").textContent =
      "Instrument: " + D.INSTRUMENT.name + ", issued under the " + D.INSTRUMENT.madeUnder +
      ". " + D.INSTRUMENT.caveat;
  }

  /* ---- 2. sweets ---------------------------------------------------------------------- */

  function renderSweets() {
    var tb = $("#sweets-table tbody");
    clear(tb);
    if (!S.sweets.length) { emptyRow(tb, 6, "No sweets yet — add the ones you sell loose."); return; }
    S.sweets.forEach(function (s) {
      var tr = el("tr");
      tr.appendChild(cell(textInput(s, "name", { placeholder: "e.g. Kaju katli", autocomplete: "off" })));

      var shelf = textInput(s, "shelfValue", { type: "number", min: "0", step: "any", inputmode: "decimal", placeholder: "your figure", "class": "num", "aria-label": "Shelf life for this sweet" });
      tr.appendChild(cell(shelf));

      var unit = el("select");
      D.SHELF_UNITS.forEach(function (u) { unit.appendChild(option(u.id, u.label)); });
      unit.value = unitById(s.shelfUnit) ? s.shelfUnit : "days";
      s.shelfUnit = unit.value;
      unit.setAttribute("aria-label", "Shelf life unit");
      unit.addEventListener("change", function () { s.shelfUnit = unit.value; save(); refresh(); });
      tr.appendChild(cell(unit));

      tr.appendChild(cell(textInput(s, "storage", { placeholder: "e.g. keep refrigerated", autocomplete: "off" })));

      var st = el("td", "state");
      st.setAttribute("data-state-for", s.id);
      tr.appendChild(st);
      tr.appendChild(cell(delBtn(S.sweets, s)));
      tb.appendChild(tr);
    });
  }

  function refreshSweetStates() {
    S.sweets.forEach(function (s) {
      var td = document.querySelector("[data-state-for=\"" + s.id + "\"]");
      if (!td) return;
      clear(td);
      var v = String(s.shelfValue == null ? "" : s.shelfValue).trim();
      if (v === "") { td.appendChild(chip("bad", "shelf life not set")); return; }
      var probe = P.bestBefore({ madeOnDate: "2000-01-01", madeOnTime: "00:00", shelfValue: v, shelfUnit: s.shelfUnit }, D.SHELF_UNITS);
      if (probe.state === "ok") td.appendChild(chip("ok", "your figure: " + v + " " + (unitById(s.shelfUnit) || {}).label));
      else td.appendChild(chip("bad", probe.problem || "shelf life not usable"));
    });
  }

  /* ---- 3. tray cards -------------------------------------------------------------------- */

  function renderTrays() {
    var tb = $("#trays-table tbody");
    clear(tb);
    if (!S.trays.length) { emptyRow(tb, 6, "No trays yet — add one per tray going on the counter."); return; }
    S.trays.forEach(function (t) {
      var tr = el("tr");
      tr.appendChild(cell(sweetSelect(t, "sweetId")));
      tr.appendChild(cell(textInput(t, "date", { type: "date", "aria-label": "Made on date" })));
      tr.appendChild(cell(textInput(t, "time", { type: "time", "aria-label": "Made at time" })));
      tr.appendChild(cell(textInput(t, "copies", { type: "number", min: "1", max: String(MAX_CARDS), step: "1", inputmode: "numeric", "class": "num", "aria-label": "Number of cards" })));
      var st = el("td", "state");
      st.setAttribute("data-tray-state", t.id);
      tr.appendChild(st);
      tr.appendChild(cell(delBtn(S.trays, t)));
      tb.appendChild(tr);
    });
  }

  /* One tray -> {sweet, bb} or {problem}. The only place the card gets its values. */
  function trayView(t) {
    var sweet = sweetById(t.sweetId);
    if (!t.sweetId) return { problem: "no sweet picked" };
    if (!sweet) return { problem: "that sweet no longer exists — pick again" };
    var bb = P.bestBefore({ madeOnDate: t.date, madeOnTime: t.time, shelfValue: sweet.shelfValue, shelfUnit: sweet.shelfUnit }, D.SHELF_UNITS);
    return { sweet: sweet, bb: bb };
  }

  function refreshTrayStates() {
    S.trays.forEach(function (t) {
      var td = document.querySelector("[data-tray-state=\"" + t.id + "\"]");
      if (!td) return;
      clear(td);
      var v = trayView(t);
      if (v.problem) { td.appendChild(chip("warn", v.problem)); return; }
      if (v.bb.state === "ok") td.appendChild(chip("ok", v.bb.bestBeforeLabel));
      else if (v.bb.state === "no-shelf") td.appendChild(chip("bad", "shelf life not set"));
      else td.appendChild(chip("bad", v.bb.problem || v.bb.bestBeforeLabel));
    });
  }

  /* Build one card strictly from CARD_LAYOUT - the single definition of what a card shows. */
  function buildCard(sweet, bb, size) {
    var card = el("div", "tcard");
    card.style.setProperty("--cw", size.w + "mm");
    card.style.setProperty("--ch", size.h + "mm");
    var dated = bb.state === "ok";
    if (!dated) card.classList.add("unset");

    D.CARD_LAYOUT.lines.forEach(function (line) {
      var value = "";
      if (line.from === "sweet") value = sweet[line.key];
      else if (line.from === "shop") value = S.shop[line.key];
      else if (line.from === "computed") value = bb[line.key];
      value = String(value == null ? "" : value).trim();

      if (!value) {
        if (!line.required) return;
        value = line.blank;
      }
      if (line.role === "stamp") {
        var stamp = el("div", "l-stamp" + (dated ? "" : " unset"));
        stamp.appendChild(el("span", "lbl", line.label));
        stamp.appendChild(document.createTextNode(value));
        card.appendChild(stamp);
        return;
      }
      if (line.role === "headline") { card.appendChild(el("div", "l-sweet", value)); return; }
      if (line.role === "sub") { card.appendChild(el("div", "l-sub", line.id === "licence" ? line.label + " " + value : value)); return; }
      var n = el("div", line.role === "foot" ? "l-foot" : "l-body");
      n.appendChild(el("span", "k", line.label + " "));
      n.appendChild(document.createTextNode(value));
      card.appendChild(n);
    });
    return card;
  }

  function renderSheet() {
    var sheet = $("#card-sheet");
    clear(sheet);
    var size = null;
    D.CARD_LAYOUT.sizes.forEach(function (z) { if (z.id === S.cardSize) size = z; });
    if (!size) { size = D.CARD_LAYOUT.sizes[0]; S.cardSize = size.id; } /* unknown selection: fall back and say so below */

    var made = 0, blocked = 0;
    S.trays.forEach(function (t) {
      var v = trayView(t);
      if (v.problem) { blocked++; return; }
      var copies = parseInt(t.copies, 10);
      if (!(copies >= 1)) copies = 1;
      if (copies > MAX_CARDS) copies = MAX_CARDS;
      for (var i = 0; i < copies; i++) { sheet.appendChild(buildCard(v.sweet, v.bb, size)); made++; }
    });

    var note = $("#sheet-note");
    if (!made) {
      sheet.appendChild(el("p", "empty", "No cards yet — add a tray above, with the sweet and the date that batch was made."));
      note.textContent = "";
      return;
    }
    var undated = 0, cannot = 0;
    S.trays.forEach(function (t) {
      var v = trayView(t);
      if (v.problem) return;
      if (v.bb.state === "no-shelf") undated++;
      else if (v.bb.state !== "ok") cannot++;
    });
    var bits = [made + " card" + (made === 1 ? "" : "s") + " at " + size.label + ". " + D.INSTRUMENT.caveat];
    if (undated) bits.push(undated + " tray" + (undated === 1 ? " has" : "s have") + " no shelf life recorded, so " + (undated === 1 ? "its card carries" : "their cards carry") + " no date — set your own figure in section 2 before displaying " + (undated === 1 ? "it" : "them") + ".");
    if (cannot) bits.push(cannot + " tray" + (cannot === 1 ? "" : "s") + " cannot be dated at all — see the status column above.");
    if (blocked) bits.push(blocked + " tray row" + (blocked === 1 ? " was" : "s were") + " skipped because no valid sweet is picked.");
    note.textContent = bits.join(" ");
  }

  /* ---- 4. festival windows ---------------------------------------------------------------- */

  function renderWindows() {
    var dl = $("#festival-names");
    if (!dl.dataset.bound) {
      dl.dataset.bound = "1";
      D.FESTIVAL_SUGGESTIONS.forEach(function (f) { dl.appendChild(option(f, f)); });
    }
    var tb = $("#windows-table tbody");
    clear(tb);
    if (!S.windows.length) { emptyRow(tb, 6, "No windows yet — record the festival's dates for each year you want to compare."); return; }
    S.windows.forEach(function (w) {
      var tr = el("tr");
      tr.appendChild(cell(textInput(w, "festival", { list: "festival-names", placeholder: "e.g. Diwali", autocomplete: "off" })));
      tr.appendChild(cell(textInput(w, "year", { type: "number", step: "1", min: "1970", max: "2200", inputmode: "numeric", "class": "num", placeholder: "2025" })));
      tr.appendChild(cell(textInput(w, "from", { type: "date", "aria-label": "Window start" })));
      tr.appendChild(cell(textInput(w, "to", { type: "date", "aria-label": "Window end" })));
      var st = el("td", "state");
      st.setAttribute("data-window-state", w.id);
      tr.appendChild(st);
      tr.appendChild(cell(delBtn(S.windows, w)));
      tb.appendChild(tr);
    });
  }

  function refreshWindowStates() {
    S.windows.forEach(function (w) {
      var td = document.querySelector("[data-window-state=\"" + w.id + "\"]");
      if (!td) return;
      clear(td);
      if (!String(w.festival || "").trim() || !String(w.year || "").trim()) { td.appendChild(chip("warn", "name and year needed")); return; }
      var r = P.findWindow([w], w.festival, w.year);
      if (r.ok) td.appendChild(chip("ok", r.window.days + " day" + (r.window.days === 1 ? "" : "s")));
      else td.appendChild(chip("bad", r.reason === "reversed" ? "ends before it starts" : "dates not set"));
    });
  }

  /* ---- 5. sales history --------------------------------------------------------------------- */

  function renderSales() {
    var tb = $("#sales-table tbody");
    clear(tb);
    if (!S.sales.length) { emptyRow(tb, 5, "No sales recorded — without last year's festival-week actuals there is no forecast."); return; }
    S.sales.forEach(function (s) {
      var tr = el("tr");
      tr.appendChild(cell(sweetSelect(s, "sweetId")));
      tr.appendChild(cell(textInput(s, "date", { type: "date", "aria-label": "Date sold" })));
      tr.appendChild(cell(textInput(s, "qty", { type: "number", min: "0", step: "any", inputmode: "decimal", "class": "num", placeholder: "qty" })));
      var st = el("td", "state");
      st.setAttribute("data-sale-state", s.id);
      tr.appendChild(st);
      tr.appendChild(cell(delBtn(S.sales, s)));
      tb.appendChild(tr);
    });
  }

  function refreshSaleStates() {
    var base = planBaseWindow();
    S.sales.forEach(function (s) {
      var td = document.querySelector("[data-sale-state=\"" + s.id + "\"]");
      if (!td) return;
      clear(td);
      /* A row with no sweet is counted for nobody - say so here rather than let it vanish. */
      if (!s.sweetId || !sweetById(s.sweetId)) { td.appendChild(chip("bad", "no sweet picked — not counted")); return; }
      var day = P.parseDate(s.date);
      if (day === null) { td.appendChild(chip("warn", "date not set")); return; }
      if (!base) { td.appendChild(chip("warn", "no base window yet")); return; }
      var inWin = day >= base.fromDay && day <= base.toDay;
      td.appendChild(chip(inWin ? "ok" : "", inWin ? base.festival + " " + base.year : "outside the window"));
    });
  }

  function planBaseWindow() {
    if (!String(S.plan.festival || "").trim() || !String(S.plan.baseYear || "").trim()) return null;
    var r = P.findWindow(S.windows, S.plan.festival, S.plan.baseYear);
    return r.ok ? r.window : null;
  }

  /* ---- 6. recipes ------------------------------------------------------------------------------ */

  function renderRecipes() {
    var box = $("#recipe-list");
    clear(box);
    if (!S.recipes.length) {
      box.appendChild(el("p", "empty", "No recipes yet — add one batch per sweet to turn the forecast into a batch count and a buy list."));
      return;
    }
    S.recipes.forEach(function (r) {
      if (!Array.isArray(r.ingredients)) r.ingredients = [];
      var wrap = el("div", "recipe");
      var head = el("div", "recipe-head");

      var f1 = el("div", "field");
      f1.appendChild(el("label", null, "Sweet this batch makes"));
      var h1 = el("div", "inp"); h1.appendChild(sweetSelect(r, "sweetId")); f1.appendChild(h1);

      var f2 = el("div", "field");
      f2.appendChild(el("label", null, "One batch yields"));
      var h2 = el("div", "inp");
      h2.appendChild(textInput(r, "outputQty", { type: "number", min: "0", step: "any", inputmode: "decimal", "class": "num", placeholder: "e.g. 3" }));
      f2.appendChild(h2);

      var f3 = el("div", "field");
      f3.appendChild(el("label", null, "Output unit"));
      var h3 = el("div", "inp");
      h3.appendChild(textInput(r, "outputUnit", { placeholder: "kg / pieces / trays", autocomplete: "off" }));
      f3.appendChild(h3);

      head.appendChild(f1); head.appendChild(f2); head.appendChild(f3);
      head.appendChild(delBtn(S.recipes, r));
      wrap.appendChild(head);

      var tbl = el("table", "grid");
      var thead = el("thead");
      var htr = el("tr");
      ["Ingredient", "Qty per batch", "Unit", ""].forEach(function (h, i) {
        var th = el("th", i === 1 ? "num" : null, h); htr.appendChild(th);
      });
      thead.appendChild(htr); tbl.appendChild(thead);
      var tb = el("tbody");
      if (!r.ingredients.length) emptyRow(tb, 4, "No ingredients — a recipe with none cannot be scaled.");
      r.ingredients.forEach(function (ing) {
        var tr = el("tr");
        tr.appendChild(cell(textInput(ing, "name", { placeholder: "e.g. Khoya", autocomplete: "off" })));
        tr.appendChild(cell(textInput(ing, "qty", { type: "number", min: "0", step: "any", inputmode: "decimal", "class": "num", placeholder: "required" })));
        tr.appendChild(cell(textInput(ing, "unit", { placeholder: "kg / g / l", autocomplete: "off" })));
        tr.appendChild(cell(delBtn(r.ingredients, ing)));
        tb.appendChild(tr);
      });
      tbl.appendChild(tb);
      var tw = el("div", "tablewrap"); tw.appendChild(tbl);
      wrap.appendChild(tw);

      var add = el("button", "btn ghost", "+ Add ingredient");
      add.type = "button";
      add.addEventListener("click", function () {
        r.ingredients.push(row({ name: "", qty: "", unit: "" }));
        save(); renderAll();
      });
      var br = el("div", "btnrow"); br.appendChild(add);
      wrap.appendChild(br);
      box.appendChild(wrap);
    });
  }

  function recipeFor(sweetId) {
    for (var i = 0; i < S.recipes.length; i++) if (S.recipes[i].sweetId === sweetId) return S.recipes[i];
    return null;
  }

  /* ---- 7. the plan --------------------------------------------------------------------------- */

  function renderPlan() {
    var out = $("#plan-out");
    clear(out);

    var missing = [];
    if (!String(S.plan.festival || "").trim()) missing.push("the festival name, as you recorded it in section 4");
    if (!String(S.plan.baseYear || "").trim()) missing.push("the base year to compare against");
    if (!String(S.plan.planYear || "").trim()) missing.push("the year you are planning for");
    if (!S.sweets.filter(function (s) { return String(s.name || "").trim(); }).length) missing.push("at least one named sweet");
    if (missing.length) {
      var b = el("div", "plan-block blocked");
      b.appendChild(el("h3", null, "No plan yet"));
      b.appendChild(el("p", "why", "A forecast needs these first — nothing is assumed on your behalf:"));
      var ul = el("ul", "problems");
      missing.forEach(function (m) { ul.appendChild(el("li", null, m)); });
      b.appendChild(ul);
      out.appendChild(b);
      return;
    }

    var orphan = S.sales.filter(function (s) { return !s.sweetId || !sweetById(s.sweetId); }).length;
    if (orphan) {
      var ob = el("div", "plan-block blocked");
      ob.appendChild(el("h3", null, orphan + " sales row" + (orphan === 1 ? "" : "s") + " counted for nobody"));
      ob.appendChild(el("p", "why", "Those rows have no sweet picked (or point at a sweet you deleted), so they are in no sweet's history and no estimate below includes them. Fix them in section 5."));
      out.appendChild(ob);
    }

    var scaled = [], any = false;
    S.sweets.forEach(function (s) {
      if (!String(s.name || "").trim()) return;
      var f = P.forecast({
        windows: S.windows, sales: S.sales, festival: S.plan.festival,
        baseYear: S.plan.baseYear, planYear: S.plan.planYear, sweetId: s.id, growthPct: S.plan.growth
      });
      var block = el("div", "plan-block" + (f.ok ? "" : " blocked"));
      block.appendChild(el("h3", null, s.name));
      any = true;

      if (f.align && f.align.ok) {
        block.appendChild(el("p", "why",
          f.align.festival + ": " + f.align.base.year + " window " + f.align.base.label +
          " → " + f.align.plan.year + " window " + f.align.plan.label +
          " (the festival moved " + Math.abs(f.align.driftDays) + " day" + (Math.abs(f.align.driftDays) === 1 ? "" : "s") +
          " " + (f.align.driftDays < 0 ? "earlier" : f.align.driftDays > 0 ? "later" : "") +
          " in the calendar, which is why these are compared festival-to-festival and not date-to-date)."));
      }

      if (!f.ok) {
        var why = el("ul", "problems");
        (f.problems || ["no plan"]).forEach(function (p) { why.appendChild(el("li", null, p)); });
        block.appendChild(why);
        if (f.lastYear) {
          block.appendChild(el("p", "why", "Last year's actuals in that window: " + qty(f.lastYear) + " — shown as a fact; no estimate is produced."));
        }
        out.appendChild(block);
        return;
      }

      var basis = el("div", "basis");
      var factB = el("div", "fact");
      factB.appendChild(el("div", "k", "Last year · actual"));
      factB.appendChild(el("div", "v", qty(f.lastYear)));
      factB.appendChild(el("div", "n", f.lastYearRows + " recorded sale" + (f.lastYearRows === 1 ? "" : "s") + " inside the " + f.align.base.year + " window"));
      var asB = el("div", "assume");
      asB.appendChild(el("div", "k", "Your assumption"));
      asB.appendChild(el("div", "v", qty(f.growthPct, 2) + "%"));
      asB.appendChild(el("div", "n", "growth you set — not this tool's"));
      var esB = el("div", "est");
      esB.appendChild(el("div", "k", "Estimate · " + f.align.plan.year));
      esB.appendChild(el("div", "v", qty(f.estimate)));
      esB.appendChild(el("div", "n", "last year × (1 + your growth) — an estimate, override it below"));
      basis.appendChild(factB); basis.appendChild(asB); basis.appendChild(esB);
      block.appendChild(basis);

      if (f.note) block.appendChild(el("p", "why", f.note));
      if (f.rejected && f.rejected.length) {
        var rej = el("ul", "problems");
        f.rejected.forEach(function (r) { rej.appendChild(el("li", null, "sales row " + (r.row + 1) + " ignored: " + r.why)); });
        block.appendChild(rej);
      }

      /* Operator override: their number beats the estimate, and is labelled as theirs. */
      var ov = el("div", "override");
      var lab = el("label", null, "Plan instead for ");
      lab.htmlFor = "ov-" + s.id;
      var ovIn = el("input");
      ovIn.type = "number"; ovIn.min = "0"; ovIn.step = "any"; ovIn.inputMode = "decimal";
      ovIn.id = "ov-" + s.id;
      ovIn.placeholder = "your own number";
      ovIn.value = S.plan.overrides[s.id] == null ? "" : S.plan.overrides[s.id];
      ovIn.addEventListener("input", function () { S.plan.overrides[s.id] = ovIn.value; save(); refresh(); });
      ov.appendChild(lab); ov.appendChild(ovIn);
      block.appendChild(ov);

      var overrideRaw = String(S.plan.overrides[s.id] == null ? "" : S.plan.overrides[s.id]).trim();
      var target = f.estimate, targetWhose = "this tool's estimate";
      if (overrideRaw !== "") {
        var o = P.parseQty(overrideRaw);
        if (!o.ok) {
          block.appendChild(el("p", "problems", "Your override (" + overrideRaw + ") is not a usable quantity: " + (o.error || "blank") + " — the estimate is used instead."));
        } else { target = o.value; targetWhose = "your own figure"; }
      }
      block.appendChild(el("p", "why", "Scaling the batch to " + qty(target) + " (" + targetWhose + ")."));

      var rec = recipeFor(s.id);
      if (!rec) {
        block.appendChild(el("p", "why", "No batch recipe for this sweet yet — add one in section 6 to get a batch count and a buy list."));
      } else {
        var sc = P.scaleRecipe({ name: s.name, outputQty: rec.outputQty, outputUnit: rec.outputUnit, ingredients: rec.ingredients }, target);
        if (!sc.ok) {
          var pl = el("ul", "problems");
          sc.problems.forEach(function (p) { pl.appendChild(el("li", null, p)); });
          block.appendChild(el("p", "why", "This recipe is refused rather than scaled:"));
          block.appendChild(pl);
        } else {
          scaled.push(sc);
          var t = el("table", "mini");
          var th = el("thead"), htr = el("tr");
          htr.appendChild(el("th", null, "Ingredient"));
          htr.appendChild(el("th", "num", "Per batch"));
          htr.appendChild(el("th", "num", "For " + qty(target) + " " + (sc.outputUnit || "")));
          htr.appendChild(el("th", null, "Unit"));
          th.appendChild(htr); t.appendChild(th);
          var tbo = el("tbody");
          sc.ingredients.forEach(function (i) {
            var tr = el("tr");
            tr.appendChild(el("td", null, i.name));
            tr.appendChild(el("td", "num", qty(i.perBatch)));
            tr.appendChild(el("td", "num", qty(i.qty)));
            tr.appendChild(el("td", null, i.unit));
            tbo.appendChild(tr);
          });
          var btr = el("tr", "total");
          btr.appendChild(el("td", null, "Batches to run"));
          btr.appendChild(el("td", "num", "1"));
          btr.appendChild(el("td", "num", qty(sc.batches)));
          btr.appendChild(el("td", null, "batch"));
          tbo.appendChild(btr);
          t.appendChild(tbo);
          block.appendChild(t);
        }
      }
      out.appendChild(block);
    });

    if (!any) out.appendChild(el("p", "empty", "Name a sweet in section 2 to plan for it."));

    /* Raw-material buy list across every sweet that produced a scaled recipe. */
    var list = P.buyList(scaled);
    if (list.items.length) {
      var buy = el("div", "plan-block");
      buy.appendChild(el("h3", null, "Raw material to buy"));
      buy.appendChild(el("p", "why", "Summed across the scaled recipes above. This is an estimate built on your growth assumption — not an order."));
      var bt = el("table", "mini");
      var bth = el("thead"), bhtr = el("tr");
      bhtr.appendChild(el("th", null, "Ingredient"));
      bhtr.appendChild(el("th", "num", "Quantity"));
      bhtr.appendChild(el("th", null, "Unit"));
      bhtr.appendChild(el("th", null, "For"));
      bth.appendChild(bhtr); bt.appendChild(bth);
      var btb = el("tbody");
      list.items.forEach(function (i) {
        var tr = el("tr");
        tr.appendChild(el("td", null, i.name));
        tr.appendChild(el("td", "num", qty(i.qty)));
        tr.appendChild(el("td", null, i.unit));
        tr.appendChild(el("td", null, i.from.join(", ")));
        btb.appendChild(tr);
      });
      bt.appendChild(btb);
      buy.appendChild(bt);
      if (list.conflicts.length) {
        var cf = el("ul", "problems");
        list.conflicts.forEach(function (c) { cf.appendChild(el("li", null, c)); });
        buy.appendChild(cf);
      }
      out.appendChild(buy);
    }
  }

  /* ---- wiring ---------------------------------------------------------------------------------- */

  function syncSweetSelects() {
    var sig = sweetSig();
    var sels = document.querySelectorAll("[data-sweet-select]");
    for (var i = 0; i < sels.length; i++) {
      if (sels[i].getAttribute("data-sig") !== sig) fillSweetSelect(sels[i], sels[i].value);
    }
  }

  /* Re-render only what is DERIVED, so typing in a grid never loses the caret. */
  function refresh() {
    syncSweetSelects();
    refreshSweetStates();
    refreshTrayStates();
    refreshWindowStates();
    refreshSaleStates();
    renderSheet();
    renderPlan();
  }

  function renderAll() {
    renderShop();
    renderSweets();
    renderTrays();
    renderWindows();
    renderSales();
    renderRecipes();
    refresh();
  }

  var ADDERS = {
    sweets: function () { return row({ name: "", shelfValue: "", shelfUnit: "days", storage: "" }); },
    trays: function () { return row({ sweetId: "", date: "", time: "", copies: "1" }); },
    windows: function () { return row({ festival: S.plan.festival || "", year: "", from: "", to: "" }); },
    sales: function () { return row({ sweetId: "", date: "", qty: "" }); },
    recipes: function () { return row({ sweetId: "", name: "", outputQty: "", outputUnit: "", ingredients: [row({ name: "", qty: "", unit: "" })] }); }
  };
  document.querySelectorAll("[data-add]").forEach(function (b) {
    b.addEventListener("click", function () {
      var k = b.getAttribute("data-add");
      if (!ADDERS[k]) return;
      S[k].push(ADDERS[k]());
      save(); renderAll();
    });
  });

  var sizeSel = $("#card-size");
  D.CARD_LAYOUT.sizes.forEach(function (z) { sizeSel.appendChild(option(z.id, z.label)); });
  sizeSel.value = S.cardSize;
  sizeSel.addEventListener("change", function () { S.cardSize = sizeSel.value; save(); renderSheet(); });

  ["festival", "baseYear", "planYear", "growth"].forEach(function (k) {
    var id = { festival: "#plan-festival", baseYear: "#plan-base", planYear: "#plan-year", growth: "#plan-growth" }[k];
    bindInput($(id), S.plan, k);
  });

  $("#print-cards").addEventListener("click", function () {
    document.body.classList.add("printing-cards");
    window.print();
  });
  window.addEventListener("afterprint", function () { document.body.classList.remove("printing-cards"); });

  renderAll();
})();
