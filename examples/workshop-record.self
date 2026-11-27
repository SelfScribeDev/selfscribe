~~~ selfscribe
# Lesson: Make a form to print and fill in with a pen.
# You learn: boxes to write in, ruled tables with tick boxes and blank rows, a grid for a month, a rough timetable, signature lines, a header and footer on every printed page.
# Try this: change `set bike` to `Brompton C Line, black`, and the Bicycle box follows.
# Try this: change `+ 5 rows` to `+ 9 rows` under Parts and labour, and print it (File › Print) to see the footer count the pages.
# Try this: in Write mode, click a tick box on the page, and its `[ ]` in the text becomes `[x]`.
# summary: A form to print and fill in with a pen, or tick on screen. The same file either way.
# category: forms
# tags: document, simple, work
# uses: print, form, table
use markdown
set title Printable checklist
set page A4 portrait margins normal
set style paper compact
set font Atkinson Hyperlegible Next
set heading-font Ruda
set code-font Atkinson Hyperlegible Mono

# ---- Values you set once and show anywhere as {{record}} or {{bike}} ---------------------
set record CW-0417
set bike Tern Link C8, blue
inline  {{_}}  -> var

# ---- On every printed page: left | centre | right, with {page} of {pages} ------------------
set header Canal Street Cycles | | Record {record}
set footer Keep with the bicycle’s papers | | Page {page} of {pages}

# ---- Colours, each with its shade for dark pages ----------------------------------------
palette
  shop   #c2410c  dark #fb923c
  line   color-mix(in srgb, currentColor 16%, transparent)

# ---- "shop Name | what" at the top: the workshop's name over a rule ---------------------
line   shop _               -> div.shop     split "|" span  { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 0.3em 1em; padding-bottom: 0.7em; border-bottom: 3px solid var(--shop); font: 700 1.15em/1.2 var(--doc-font-heading); letter-spacing: 0.02em }  as wr-shop
class  shop > span:last-child  { font: 600 0.7em/1.4 var(--doc-font-ui); letter-spacing: 0.08em; text-transform: uppercase; opacity: 0.7 }
class  shop > span:first-child::before  { content: "⚙ "; color: var(--shop) }
line   note _               -> p.note       { margin: -0.6em 0 1.2em; font-size: 0.95em; opacity: 0.7 }  as wr-note

# ---- ```fill … ```: boxes to write in. "Label:" leaves a blank box, "Label: value" prints the value,
# "::" makes the box full width, "| hint" puts a grey hint inside, and "[ ]" is a tick box.
block  ``` fill ... ```  -> fill  verbatim
# ---- ```sheet … ```: a ruled table to write in. The first "| a | b" line names the columns,
# each line after it is a row, "== Name" starts a group, and "+ 5 rows" adds blank rows.
block  ``` sheet ... ```  -> sheet  verbatim
# ---- ```agenda … ```: a timetable, one item a line: "time | what | who".
block  ``` agenda ... ```  -> agenda  verbatim
# ---- ```approvals … ```: signature lines, one a line: "Role: Name | title".
block  ``` approvals ... ```  -> approvals  verbatim
~~~
shop Canal Street Cycles | 14 Canal Street, Leeds LS11 5QR · 0113 496 0720
# Service record {{record}}

note Filled in at the bench, in pen. One record for each visit.

```fill
# The bicycle and its owner
Record no.: {{record}}
> Date in: | dd / mm / yyyy
Date out: | dd / mm / yyyy
Service: [ ] Safety check  [ ] Standard  [x] Full strip-down
Bicycle:: {{bike}}
Owner:
Telephone:
Frame number:
What the owner asked for:: | 2 lines
```

```sheet
# Bench checks
| Check | Looked at | Reading | Needs work
widths: 46% 14% 20% 20%
== Wheels and tyres
Tyre pressure, front | [ ] | (psi) | [ ] No  [ ] Yes
Tyre pressure, rear | [ ] | (psi) | [ ] No  [ ] Yes
Wheels run true | [ ] | | [ ] No  [ ] Yes
== Brakes
> **Pads** have at least 1.5 mm left // measure the thinnest pad | [ ] | (mm) | [ ] No  [ ] Yes
Levers stop short of the bar // pull hard, both sides | [ ] | | [ ] No  [ ] Yes
== Drive
Chain wear | [ ] | (%) | [ ] No  [ ] Yes
Gears change cleanly | [ ] | | [ ] No  [ ] Yes
Hub gear oil level // the C8 hub only | [ ] | | [ ] No  [ ] Yes
```

---page---

## Work done

```sheet
# Parts and labour
| No. | What was done or fitted | Part number | Minutes | Initials
widths: narrow 44% 20% 12% 14%
1 | | | |
2 | | | |
3 | | | |
+ 5 rows
```

```sheet
# Test rides
| Rider | Brakes | Gears | Anything felt or heard
widths: 22% 16% 16% 46%
(initials) | [ ] Fine  [ ] Not | [ ] Fine  [ ] Not |
+ 2 rows like above
```

```fill
Anything the owner should know:: | 4 lines
Next service due: | mm / yyyy
Outcome: [ ] Safe to ride  [ ] Safe to ride, with advice  [ ] Not to be ridden until fixed  [ ] Other: ___
```

```fill
right
Mechanic’s initials:
```

---page---

## The month’s loan bikes

One tick a day for each bike that went out and came back sound.

```sheet
# Loan bikes, checked on return
dense
| Bike | 1..31
**Blue Tern** // 3-speed
**Red Kite** // 7-speed
**Cargo** // electric
+ 2 rows
Initials
```

## The day

```agenda
# A full strip-down, roughly
times are approximate
no numbers
09:00 | Bicycle in, record opened | Front desk
09:30 | Strip, clean and inspect | [Bench] | covers: bearings, cables, both wheels
Lunch | 45 min
13:30 | Rebuild and adjust
15:30 | Test ride and sign-off | Workshop lead
```

## Sign-off

```approvals
Work done by: | Mechanic
Checked by: | Workshop lead
Collected by: | The owner
```

---page---

## How it's made

- Every box and table is a few lines of text, drawn by a block named in the rules: `fill` for the boxes, `sheet` for the ruled tables, `agenda` for the timetable and `approvals` for the signatures.
- In a `fill` block, `Owner:` leaves a blank box and `Owner: Dev Okonkwo` prints the name in it. `::` makes a box full width, and `[ ]` is a tick box. In Write mode you can tick it on screen, and the text says `[x]`.
- In a `sheet`, `== Brakes` starts a group, `>` before a row lights it, and `+ 5 rows` adds blank rows to write in.
- The record number is set once, with `set record CW-0417`, and shows in the title, the first box and the printed header. `set header` and `set footer` put a line on every printed page, with `{page}` of `{pages}`.

## Try it yourself

1. In the first box, write `Owner: Dev Okonkwo`. The name is printed in the box instead of a blank.
2. Add a row `Saddle height set | [ ] | (cm) | [ ] No  [ ] Yes` under `== Drive`. The bench checks grow by one ruled row.
3. Put `>` before `Gears change cleanly`. That row is lit, to show it matters most.
4. Change `09:30` in the timetable to `10:00`. The time in the strip-down's second line follows.
5. Write `Checked by: Sam Hale | Workshop lead | 25 November 2026` in the sign-off. That slot shows as signed.

Next: *Sign-up and feedback* is a form you fill in on screen. *Certificates* prints one page for every name on a list.
