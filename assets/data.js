/* mithai-tray-date-festival-production — THE data file.
 *
 * This is the ONLY file that defines what a tray card shows and in what order, and the only
 * file that names the instrument behind it. Change a card here and every card in the tool
 * changes; there is no second copy of the layout anywhere in the UI code.
 *
 * Nothing about a sweet is shipped. No shelf life, no example sweet, no sample card, no
 * festival date. A khoya-based mithai can be unsafe in a day while a dry besan sweet keeps
 * for weeks, and the real figure depends on the halwai's own recipe, process, ambient
 * conditions and storage. A seeded figure that is too long puts a reassuring "best before"
 * date on a sweet that has already gone off, and somebody eats it. So shelf life is the
 * maker's own determination per sweet, entered by the maker, and this file seeds none —
 * not even as an example, because examples get copied.
 *
 * Loaded as a browser global (window.MithaiData) and as a CommonJS module for node --test.
 */
(function (root) {
  "use strict";

  var DATA_VERSION = "mithai-data-v1";

  /* ---- the instrument ---------------------------------------------------------------
     The catalog entry for this tool names an FSSAI direction of 2020 on display of the
     "Best Before Date" for non-packaged / loose sweets. FSSAI issues such directions under
     the Food Safety and Standards Act, 2006. That is the whole of what this tool asserts.
     It does NOT state the direction's number, its date, its commencement, any prescribed
     card size, any prescribed wording, any date format, any penalty and any deadline —
     those are fields the operator fills in from the current text, below. */
  var INSTRUMENT = {
    name: "FSSAI direction on mandatory display of the “Best Before Date” for " +
      "non-packaged (loose) sweets, 2020",
    madeUnder: "Food Safety and Standards Act, 2006",
    /* Operator-editable, blank on purpose. "check current rules". */
    fields: [
      { id: "ref", label: "Direction / order reference as printed on the current text", hint: "e.g. the file or order number on the FSSAI circular you are working from" },
      { id: "dated", label: "Date of the text you are working from", hint: "as printed on it" },
      { id: "authority", label: "Licensing authority you file with", hint: "State or Central, and the office name" }
    ],
    caveat:
      "The layout of the card below is THIS TOOL'S OWN working layout. It is not a " +
      "reproduction of a prescribed form, and no prescribed card size, wording, font size " +
      "or date format is asserted anywhere in this tool. Check the card against the current " +
      "direction, as it reads today, before you print and display it."
  };

  /* ---- the tray card layout — the single source of truth ----------------------------
     Each line is rendered in this order. `from` names where the value comes from:
       sweet   - a field of the sweet record
       computed- produced by planner.js (best-before)
       shop    - a field of the shop record
     `required` lines are printed even when blank, with their blank state spelled out, so a
     missing value is visible on the card instead of silently vanishing. */
  var CARD_LAYOUT = {
    id: "tray-card-v1",
    title: "Tray card (this tool's own working layout)",
    /* Physical size of one printed card. The operator sets this; it is a stationery
       choice, not a regulatory one, and the tool says so. */
    sizes: [
      { id: "70x50", label: "70 × 50 mm", w: 70, h: 50 },
      { id: "90x55", label: "90 × 55 mm (visiting-card stock)", w: 90, h: 55 },
      { id: "100x70", label: "100 × 70 mm", w: 100, h: 70 }
    ],
    lines: [
      { id: "sweet", from: "sweet", key: "name", label: "Sweet", role: "headline", required: true, blank: "NAME NOT SET" },
      { id: "shop", from: "shop", key: "name", label: "Food business", role: "sub", required: false },
      { id: "licence", from: "shop", key: "licence", label: "FSSAI licence / registration no.", role: "sub", required: false },
      { id: "madeOn", from: "computed", key: "madeOnLabel", label: "Made on", role: "body", required: true, blank: "MADE-ON NOT SET" },
      { id: "bestBefore", from: "computed", key: "bestBeforeLabel", label: "Best before", role: "stamp", required: true, blank: "shelf life not set" },
      { id: "storage", from: "sweet", key: "storage", label: "Store", role: "body", required: false },
      { id: "basis", from: "computed", key: "basisLabel", label: "Shelf life", role: "foot", required: true, blank: "shelf life not set" }
    ]
  };

  /* ---- shelf-life units -------------------------------------------------------------
     Units only. No durations. `hours` exists because a khoya sweet's own figure is often
     a number of hours, and rounding that up to a day is the error this tool must not make. */
  var SHELF_UNITS = [
    { id: "hours", label: "hours", hours: 1 },
    { id: "days", label: "days", hours: 24 }
  ];

  /* ---- festivals ---------------------------------------------------------------------
     Names only, and even these are just suggestions for the operator's own list. Diwali and
     Raksha Bandhan follow the lunar calendar, so their Gregorian dates move year to year.
     This tool ships NO festival date: the operator records the window for each year, and all
     history is aligned festival-to-festival, never date-to-date. */
  var FESTIVAL_SUGGESTIONS = ["Diwali", "Raksha Bandhan", "Ganesh Chaturthi", "Holi", "Navratri", "Eid", "Christmas", "Wedding season"];

  var api = {
    DATA_VERSION: DATA_VERSION,
    INSTRUMENT: INSTRUMENT,
    CARD_LAYOUT: CARD_LAYOUT,
    SHELF_UNITS: SHELF_UNITS,
    FESTIVAL_SUGGESTIONS: FESTIVAL_SUGGESTIONS
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MithaiData = api;
})(typeof self !== "undefined" ? self : this);
