~~~ selfscribe
# Lesson: Turn a document into a slide deck with one line.
# You learn: set layout slides, --- between slides, a title slide, bold words in the deck's colour, a chart from a few lines of CSV, a rule for one big number, a quote slide.
# Try this: add a line --- in the middle of a slide, and it splits into two slides.
# Try this: change `brand` in the palette to #c2410c, and the title, the big number and every bold word turn orange.
# summary: Turn a document into slides with one line, then press F5 to present.
# category: writing
# tags: slides, simple, work
# uses: chart
use markdown
set title Slide deck
# One line makes the deck: each --- starts a new slide. Press F5 to present, O to see every slide.
set layout slides
set style sans

# ---- The deck's colour, with its shade for dark pages --------------------------------------
palette  brand  #5b3fd1  dark #b4a5ff

# ---- "**words**": bold, in the deck's colour, so a slide's key words stand out ----------------
inline **_**    -> strong.key  { color: var(--brand) }  as key
# ---- "big 94%" on its own line: one huge number for a slide ------------------------------------
line   big _    -> div.big     { font-size: 4.2em; font-weight: 800; letter-spacing: -0.04em; line-height: 1; margin: 0 0 0.15em; color: var(--brand) }  as big-number
# ---- "by …" under the title: the speaker, in a quieter line -----------------------------------
line   by _     -> p.byline    as byline
# ---- ">> …" a quote in large type, and "-- …" who said it -------------------------------------
line   >> _     -> div.quote   { font-size: 1.55em; font-weight: 600; line-height: 1.25; letter-spacing: -0.01em; max-width: 24em }  as quote
line   -- _     -> div.who     { margin-top: 1em; font-size: 0.85em; opacity: 0.7 }  as who

# ---- ```chart … ```: a chart drawn from a few lines of CSV ------------------------------------
block  ``` chart ... ```  -> chart  verbatim
~~~
# Moving to a **four-day week**

by Lena Moreau, Tallis & Byrne Architects · Leeds, March 2026

---

## The deal we made

- **32 hours** a week, for the same pay and the same goals
- Fridays off for most teams, Mondays for interiors
- Client calls on the day off covered by a rota of three
- A six-month trial from 3 February 2025, then a vote

---

## Sick days fell by almost half

```chart
type: line
x: Month
y: Sick days, whole firm
Month, 2024, 2025
Jan, 31, 19
Feb, 28, 16
Mar, 26, 15
Apr, 22, 12
May, 19, 10
Jun, 17, 9
Jul, 15, 8
Aug, 18, 10
Sep, 24, 13
Oct, 27, 15
Nov, 30, 17
Dec, 33, 18
```

---

big 94%

of the staff who answered the survey want to keep it: 58 of 62, in January 2026.

---

## Team by team

| Team | Day off | Work on time | Overtime a month |
|---|---|---|---|
| Architecture | Friday | 81% → **84%** | 9 h → **6 h** |
| Structures | Friday | 77% → **80%** | 12 h → **7 h** |
| Interiors | Monday | 85% → **86%** | 6 h → **4 h** |
| Front desk | rota | no change | 4 h → 5 h |

---

>> "I used to spend Saturday on errands. Now Saturday is for my kids."

-- A structural engineer, six years at the firm

---

## What did not work

- Meetings crept into Thursday afternoons. We now cap them at two hours a day.
- Two clients wanted Friday calls. The rota covers them, and they no longer notice.
- The front desk rota took four tries to get right.

---

## If you try it

1. Measure for six months **before** you start.
2. Agree what counts as done, not how many hours it took.
3. Give it a year, not a summer.

---

# Thank you

Questions, and the full figures: lena.moreau@tallisbyrne.example

---

## How it's made

One line in the rules block, `set layout slides`, makes this a deck. Every `---` on its own line starts a new slide. Press F5 to present, and O to see every slide at once.

A slide with only a big heading and one short line is a title slide: it is set larger, with room around it. `big 94%` is a rule of this deck for one huge number, and `>>` sets a quote in large type.

---

## Try it yourself

1. In the chart, change `Dec, 33, 18` to `Dec, 33, 12`. The 2025 line drops at its end.
2. Change `big 94%` to `big 9 in 10`. The number on its slide follows.
3. Write `---` between the first two lines of *What did not work*. That slide splits in two.
4. Change `set layout slides` to `set layout pages`. The same text becomes the pages of a booklet.

Next: *Printed report* lays out a report as pages; *Newspaper front page* gets its whole look from one line.
