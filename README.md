# Mithai tray-date &amp; festival production planner

Print a dated **best-before** card for every tray of loose sweets — from *your* shelf-life
figure, never ours — and plan festival production from last year's **festival-week** sales,
aligned festival to festival because Diwali moves against the calendar.

Runs entirely in your browser. No account, no server, no network call of any kind. Part of
the **Open MSME** family of free tools for micro and small businesses in **India and the
Philippines**.

Live tool: <https://sreenivas-sadhu-prabhakara.github.io/mithai-tray-date-festival-production/>

## Read this first

**This tool ships no shelf life for any sweet — not even as an example.** A khoya-based
mithai can be unsafe within a day or two; a dry besan or sugar sweet keeps for weeks. The
real figure depends on your recipe, your process, your kitchen and how the tray is stored.
A seeded figure that is too long would put a reassuring date on a sweet that has already
gone off, and somebody eats it. So **every shelf life here is yours to determine and enter,
per sweet**. Where you have not set one, the card prints `shelf life not set` and **no date
at all** — never a computed date, never a default.

**The tray card is this tool's own working layout.** It is not a reproduction of a
prescribed form. No card size, wording, font size, date format, commencement date, fee,
deadline or penalty is asserted anywhere in this tool. The layout lives in exactly one file,
[`assets/data.js`](assets/data.js) — change it there and every card changes. **Check the
card against the current FSSAI direction, as it reads today, before you print and display
it.**

## What it does

**Tray cards.** You keep a list of the sweets you sell loose and, for each one, your own
shelf life (a number of hours or days). For each tray going on the counter you record which
sweet it is and when that batch was made. The card's best-before stamp is `made-on + your
shelf life`, and nothing else. Cards print at the physical size you choose.

**Festival production plan.** You record the festival's window for each year — because the
lunar calendar moves it — and last year's actual sales by date. The tool reads last year's
actuals from *last year's* festival window, applies the growth percentage *you* set, and
shows the three things separately: the actuals (a fact), your growth (an assumption) and the
plan (an estimate you can override). It then scales each batch recipe to that target and
sums the raw material to buy.

## Who it's for

Halwais and sweet shops, namkeen counters and dessert makers selling loose, non-packaged
sweets, who have to display a best-before date on every tray and who see demand swing five
to tenfold at Diwali and Raksha Bandhan.

## The named rules it implements

| Rule | What this tool does with it | Status |
|---|---|---|
| FSSAI direction on mandatory display of the "Best Before Date" for non-packaged (loose) sweets, 2020 | Produces a dated per-tray card, and refuses to print a date where you have not recorded a shelf life | Named as the instrument behind the card. **This tool does not reproduce the direction's text, number or any prescribed layout.** Its reference and date are fields you fill in from the current text |
| Food Safety and Standards Act, 2006 | Named as the Act under which FSSAI issues such directions | Named only — no section number, fee, penalty or deadline is stated |
| Shelf life per sweet | Your own determination, entered by you, per sweet | **Nothing is seeded.** No default, no example, no table |
| Festival dates | Your own record, per festival per year | **Nothing is seeded.** The tool ships festival *names* as suggestions and no dates |
| Growth assumption | Yours. The tool has none of its own and will not forecast without one | Shown beside the estimate, labelled as your assumption |

Every figure a regulator or a customer could rely on is one you entered. The tool states no
rate, threshold, slab, deadline or penalty of its own anywhere.

## Install and run

There is nothing to install. Open the live link above, or run it locally:

```sh
git clone https://github.com/Sreenivas-Sadhu-Prabhakara/mithai-tray-date-festival-production.git
cd mithai-tray-date-festival-production
python3 -m http.server 8000     # then open http://127.0.0.1:8000/
```

Tests (Node 18 or newer, no dependencies):

```sh
node --test
```

## How the arithmetic works

Quantities are exact fractions over whole numbers (`BigInt`), never binary floating-point:
`0.1 + 0.2` is exactly `0.3` here. Scaling a recipe to a target output and back reproduces
the original quantities exactly — that round trip is one of the tests. Where a scaled
quantity cannot be written exactly in three decimals the tool shows `≈` rather than printing
a tidy number that is not the real one. Display rounding is half-up; best-before times round
**down** to the minute, so a card never claims a longer life than your own figure.

Dates are computed without a `Date` object, time zone or DST: a civil date goes to a day
number, arithmetic happens there, and it comes back. `2026-02-30` is rejected rather than
rolled forward.

## Scope and accuracy — what it does **not** do

- **It does not determine shelf life** and has no table of shelf lives. It cannot tell you
  whether your figure is right, and it will not guess one for you.
- **It does not reproduce a prescribed card.** It asserts no card size, wording, font size or
  date format, and names no deadline, fee or penalty. Check the layout against the current
  direction before you display it.
- **It does not make you compliant**, certified or licensed. It prints a card and a plan; the
  display, the sweet and the licence are yours.
- **It does not forecast without history and a growth figure from you.** No recorded festival
  window for one of the two years, no sales inside the base window, or no growth percentage,
  and there is no estimate — the tool names what is missing and stops. It never falls back to
  "the same dates last year", because a festival week compared against an ordinary week gives
  a wildly wrong answer that looks perfectly reasonable.
- **It does not pro-rate** between festival windows of different lengths; it flags the
  mismatch and leaves the judgement to you.
- **It does not sync between devices.** Everything you type stays in this browser's local
  storage on this machine — only someone with access to that browser profile can read it.
  There is no server to sync through, so your phone and your counter machine each keep their
  own copy. Clearing site data clears your sweets, your windows and your shelf-life figures.
- **It sends nothing anywhere.** No analytics, no fonts, no CDN, no telemetry.

## Related Open MSME tools

- [FSSAI licence tier &amp; display kit](https://sreenivas-sadhu-prabhakara.github.io/fssai-licence-tier-display-kit/)
  — which licence tier a food business needs, the application checklist and the display board.
- [FSSAI annual return D1/D2 filer](https://sreenivas-sadhu-prabhakara.github.io/fssai-annual-return-d1-d2-filer/)
  — the annual return workings for a licensed food business.

This tool owns the tray dating and the festival production plan. They do not share data —
each keeps its own, in your browser.

## Layout

```
index.html            the tool
assets/data.js        THE data file: card layout, the instrument, shelf-life units. Seeds nothing
assets/planner.js     the engine: exact arithmetic, best-before, festival alignment, scaling
assets/app.js         DOM wiring and local storage only
test/planner.test.cjs node --test
```

Part of [Open MSME](https://sreenivas-sadhu-prabhakara.github.io/openmsme/). MIT licensed.
