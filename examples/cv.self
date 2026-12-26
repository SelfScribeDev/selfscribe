~~~ selfscribe
# Lesson: Write a one-page CV that prints well, with a line of text for each job.
# You learn: a paper size, a look and a heading font, two columns from blocks inside a block, a line cut into parts, a class that places each part, skills as pills.
# Try this: add `== Design intern | Penrose Studio | 2017` under the courses, and its dates line up with the others on the right.
# Try this: change `accent` in the palette to #2f6f4f, and the rule under the name, the labels and the employers turn green.
# Try this: change `set page A4` to `set page Letter`, and print it (File › Print). It still fits one page.
# summary: A one-page CV that prints cleanly, written as a few short lines per job.
# category: writing
# tags: document, simple, work
# uses: print
use markdown
set title CV
# ---- The paper, the look, the fonts and the language ------------------------------------
set page A4 portrait margins narrow
set style paper compact sans
set heading-font Instrument Serif
set lang en-GB

# ---- Colours, each with its shade for dark pages -----------------------------------------
palette
  accent  #b4462b  dark #f2a183

# ---- The header: "= Name", "> what you do", "contact a | b | c" ---------------------------
line   = _            -> div.cv-name      { font heading  regular  size 3.5em  line-height 0.95  spaced -0.01em }  as cv-name
line   > _            -> div.cv-role      { muted  size 1.06em  line-height 1.45  max-width 34em  margin 0.55em 0 1.2em }  as cv-role
# A thick accent line above the contact row, a hairline below it.
line   contact _      -> div.cv-contact   split "|" span.cv-item  { row  gap 0.3em 1.6em  pad 0.7em 0  below 0.4em  line above 2px accent  line below  font ui  medium  size 0.78em  line-height 1.5 }  as cv-contact

# ---- Two columns: a ":::: columns" block holding a "::: main" and a "::: side" -------------
# Blocks inside blocks need different fences (:::: and :::), so each closing line is clear.
block  :::: columns ... ::::  -> div.cv-columns   { row  align top  gap 0 2.8em }  as cv-columns
# grow shares the row out; the width is where a column wraps under the other.
block  ::: main ... :::       -> div.cv-main      { grow 2.3  width 22em  min-width 0 }  as cv-main
block  ::: side ... :::       -> div.cv-side      { grow  width 12em  min-width 0  size 0.92em }  as cv-side

# ---- "## Experience": a small label in the accent colour, with a hairline after it ---------
line   ## _           -> div.cv-label     { row  gap 0.8em  label accent  size 0.66em  line-height 1  spaced 0.2em  margin 1.7em 0 0.2em }  as cv-label
class  cv-label::after  { text ""  grow  line above }

# ---- "== Role | Employer | Dates": a job or a course on one line --------------------------
# split cuts the line at each bar. The classes place the pieces: the role and the dates on
# the first row, the employer under the role. Placing them in the grid is CSS, after the words.
line   == _           -> div.cv-entry     split "|" span.cv-part  { grid 1fr auto  gap 0 1em  align baseline  margin 1em 0 0.3em; break-after: avoid }  as cv-entry
class  cv-part:first-child  { semibold }
class  cv-part:nth-child(2)  { accent  size 0.9em; grid-row: 2 }
class  cv-part:last-child  { muted  font ui  medium  size 0.76em  line-height 1.4  tabular  nowrap; grid-column: 2; grid-row: 1 }

# ---- "**a result**": the numbers that matter, in bold ---------------------------------------
inline **_**          -> strong.cv-win    { semibold  accent }  as cv-win

# ---- "skills a, b, c": each skill a pill; "fact Label | text": a small row in the side ------
line   skills _       -> div.cv-skills    split "," span.cv-pill  { row  gap 0.35em  margin 0.8em 0 0.2em }  as cv-skills
class  cv-pill  { pill  tint accent 11%  pad 0.15em 0.65em  font ui  medium  size 0.74em  line-height 1.6 }
line   fact _         -> div.cv-fact      split "|" span.cv-bit  { grid 1fr auto  gap 0 0.8em  pad 0.42em 0  line below  size 0.88em }  as cv-fact
class  cv-bit:last-child  { muted  font ui  medium  size 0.86em  line-height 1.5  right }
~~~
= Priya Raman
> Senior product designer. I make public services that people use once a year and must get right the first time.

contact Bristol, UK | +44 7700 900 418 | priya.raman@example.com | priyaraman.example

:::: columns
::: main
## Profile

Eight years on tax returns, benefit claims and school admissions. I run research myself, turn it into prototypes within the week, and leave teams with components they keep using after I move on.

## Experience

== Lead product designer | Westmoor City Council | 2023 – now
- Redesigned school admissions for 14 000 families a year: incomplete applications fell from **11% to 3%**.
- Built the council's design system with two engineers: **46 components**, now used by nine teams.
- Ran 60 usability sessions a year, a third of them with people who use assistive technology.

== Senior product designer | Fernhill Digital | 2020 – 2023
- Led design on a benefits calculator for a national charity, used by **1.2 million people** in its first year.
- Mentored four junior designers; two now lead projects of their own.

== Interaction designer | Clearline Insurance | 2018 – 2020
- Rebuilt the claims form for phones: the time to finish it dropped from **19 to 8 minutes**.

## Education

== MSc Human–Computer Interaction | University of Bath | 2017 – 2018
== BA Graphic Communication | Falmouth University | 2014 – 2017
:::
::: side
## Skills

skills Research and testing, Prototyping, Accessibility (WCAG 2.2), Design systems, Service blueprints, Content design, Workshops, HTML and CSS

## Tools

fact Figma and FigJam | daily
fact Dovetail | research notes
fact Storybook | components
fact Miro | workshops

## Languages

fact English | native
fact Tamil | fluent
fact Spanish | conversational

## Speaking

fact Design in Government | 2025
fact UX Bristol meetup | 2024

## Right to work

fact United Kingdom | British citizen
:::
::::

---page---

## How it's made

The page is a few kinds of line. `= Priya Raman` is the name, `> …` the line under it, and `contact a | b | c` the row of details, cut at each bar.

Each job is one line, `== Role | Employer | Dates`. The rule `split "|"` cuts it into three parts, and three `class cv-part` lines place them: the role on the left, the dates on the right, the employer underneath.

The two columns are a `:::: columns` block holding a `::: main` and a `::: side`. On a narrow screen the side drops below the main column.

`set page A4 portrait margins narrow` chooses the paper. `set style paper compact sans` gives the sheet and the tight spacing, and `set heading-font Instrument Serif` sets the name.

## Try it yourself

1. Add `, Usability testing on phones` to the end of the skills line. A new pill appears.
2. Add `== Design intern | Penrose Studio | 2017` under the courses. A new line appears, with its dates on the right.
3. Change `accent` in the palette to #2f6f4f. The rule under the name, the labels and the employers turn green.
4. Change `set heading-font Instrument Serif` to `set heading-font Playfair Display`. The name changes typeface.

**Next:** *Letter to a list* prints a letter with a letterhead; *Printable checklist* prints a form to fill in by hand.
