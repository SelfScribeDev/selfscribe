~~~ selfscribe
# Lesson: Give a whole document a look with one line, then add marks of your own.
# You learn: set style newspaper, a strip cut into parts, a block across both columns, a shared class for small capitals, section labels, bylines, a pull quote, a word that is always red.
# Try this: change the style line to `set style newspaper sans`, then `set style paper dropcap`. The words add up.
# Try this: click the look in the status bar, and it writes the line for you.
# summary: Columns, a masthead and pull quotes from plain paragraphs and one style line.
# category: writing
# tags: document, simple, creative
# uses: print
use markdown
set title Newspaper front page
# ---- One line gives the masthead, the serif type, two justified columns and the drop cap --
set style newspaper
set heading-font Playfair Display

# ---- Colours, each with its shade for dark pages -----------------------------------------
palette
  ink     #1b1f24  dark #e6e8eb
  quiet   #5b6470  dark #a3adb8
  flash   #b3261e  dark #ff8a80
  rule    color-mix(in srgb, var(--ink) 25%, transparent)
  wash    color-mix(in srgb, var(--flash) 6%, transparent)

# ---- A class: small capitals, shared by the strip, the section labels and the bylines -----
class  smallcaps  { font-family: var(--doc-font-ui); font-variant: small-caps; letter-spacing: 0.07em }

# ---- "edition a | b | c": the strip under the masthead, cut at each bar, across both columns
line   edition _      -> div.edition.smallcaps  split "|" span  { column-span: all; display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.2em 1.5em; margin: -0.3em 0 1.3em; padding: 0 0 0.45em; border-bottom: 3px solid var(--ink); font-size: 0.86em; color: var(--quiet) }  as edition

# ---- "+++ lead … +++": the lead story's headline and standfirst, across both columns ------
# The block's own size makes everything in it larger; the two classes set the parts back.
block  +++ lead ... +++   -> header.lead    { column-span: all; margin: 0 0 0.5em; font-size: 1.7em }  as lead
class  lead h2  { margin: 0 0 0.3em; font-weight: 800; text-wrap: balance }
class  lead p   { margin: 0; max-width: 42em; font-size: 0.6em; font-style: italic; line-height: 1.45; text-align: start; color: var(--quiet) }

# ---- "== Town ==": a section label; "by …": a byline --------------------------------------
line   == _ ==        -> div.kicker.smallcaps   { break-after: avoid; margin: 1.4em 0 0.35em; padding-bottom: 0.2em; border-bottom: 1px solid var(--rule); font-size: 0.8em; font-weight: 700; color: var(--flash) }  as kicker
line   by _           -> div.byline.smallcaps   { margin: 0.1em 0 0.7em; font-size: 0.8em; color: var(--quiet) }  as byline

# ---- ">> …": a pull quote between two rules -----------------------------------------------
line   >> _           -> div.pull               { margin: 0.9em 0; padding: 0.55em 0.2em; border-top: 2px solid var(--ink); border-bottom: 1px solid var(--rule); font: italic 1.32em/1.3 var(--doc-font-heading); text-align: center }  as pull

# ---- "::: briefs … :::": a ruled box of short items -----------------------------------------
block  ::: briefs ... :::  -> aside.briefs      { break-inside: avoid; margin: 1.4em 0 0.6em; padding: 0.7em 0.9em 0.2em; border-top: 3px solid var(--ink); background: var(--wash); text-align: start }  as briefs

# ---- "::: notes … :::": notes under the page, across both columns, set flush left ----------
block  ::: notes ... :::   -> section.notes     { column-span: all; margin-top: 2.4em; padding-top: 1em; border-top: 3px double var(--ink); text-align: start }  as notes

# ---- A word rule: these words are red wherever they are written -------------------------------
word   STOP PRESS:    -> strong.flash           { color: var(--flash); letter-spacing: 0.06em }  as flash
~~~
# The Ashcombe Herald

edition Thursday 26 November 2026 | No. 7,412 | Serving the town since 1871 | £1.60

+++ lead
## Car-free Saturdays bring a third more shoppers to the high street

Ten weeks into the trial, the footfall counters, the market and most of the shops tell the same story. The council votes on making it permanent in January.
+++

by Maya Okonjo, local affairs

The high street closed to cars on Saturdays at the start of September. Ten weeks on, the counters at both ends of the street recorded 34% more people on a Saturday than in the same weeks last year, and the busiest hour has moved from eleven in the morning to two in the afternoon.

Most traders have come round. Of the 41 shops on the street, 29 told the Herald their Saturday takings are up, eight said they were about the same and four said they were down, three of them near the car park at the top of the hill.

>> "I sold more bread in October than in any month since we opened."

Hollis Baker, whose bakery stands by the old market cross, says the change has brought back families who used to drive to the retail park. "They stay longer. The children have room to walk, and nobody is watching the clock on a parking ticket."

Not everyone is convinced. Residents of Tanner's Row say delivery vans now arrive before seven to beat the closure, and the Ashcombe Business Group wants the street to reopen at four rather than six. The transport committee votes on 14 January. Until then the trial goes on, and the bus to the station still runs every twenty minutes.

== Town ==

## The library stays open until eight on Wednesdays

by Tom Reyes

From next week the library on Station Road stays open until eight every Wednesday. The reading room keeps its long tables and green lamps, and the children's corner gets a new shelf of picture books chosen by pupils from the two primary schools.

>> "People asked for an evening they could count on. Wednesday is it."

Membership is free with proof of address. The homework club meets in the reading room from four.

== Gardens ==

## Allotment show: the marrows win again

Forty-two growers entered this year's show in the parish hall. The heaviest marrow weighed eleven kilos, and the prize for the best jar of chutney went to a first-time entrant from the Elm Street plots.

The waiting list for a plot is down to eight months. Half plots are free now for anyone willing to clear the brambles.

::: briefs
### In brief

STOP PRESS: Saturday's farmers' market moves into the Corn Exchange because of the forecast storm. Stalls open at nine as usual.

- **Roadworks.** Mill Lane closes between the school and the bridge from Monday, for three weeks, while the water main is replaced.
- **Carols.** The Ashcombe Primary choir sings at the lighting of the tree on Market Square, Saturday 5 December at 4.30 pm.
- **Found.** A blue umbrella with a duck-head handle, left at the bus shelter on Station Road. Ask at the library desk.
:::

== Weather ==

## Bright today, then a wet weekend

| | Thu | Fri | Sat | Sun |
|---|---|---|---|---|
| Sky | Bright | Cloud | Storm | Showers |
| High | 9° | 8° | 7° | 10° |
| Low | 2° | 4° | 5° | 3° |

Frost is likely tonight, so bring in the geraniums.

== Market ==

## This week's prices

| Produce | Price |
|---|---|
| Apples, per kilo | 2.40 |
| Leeks, per bunch | 1.80 |
| Free-range eggs, per dozen | 3.90 |
| Sourdough loaf | 4.20 |

::: notes
## How it's made

The masthead, the serif type, the two justified columns and the drop cap all come from one line in the rules block, `set style newspaper`. `set heading-font Playfair Display` sets the masthead and the headlines.

The rest are the paper's own marks. `edition a | b | c` is the strip under the masthead. The `+++ lead` block holds the lead story's headline and standfirst, and `column-span: all` in its rule lays it across both columns.

`== Town ==` is a section label, a line starting with `by` is a byline, and `>>` makes a pull quote. The labels, bylines and strip share one class, `smallcaps`. The word rule for `STOP PRESS:` turns those words red wherever they are written.

## Try it yourself

1. Change `set style newspaper` to `set style newspaper sans`. The type changes, and the columns stay.
2. Change it to `set style paper dropcap`. The two columns become one sheet, and the lead paragraph keeps its large first letter.
3. Add `by Ruth Penhale, gardens correspondent` under the allotment headline. A byline appears.
4. Write `>> "Eleven kilos, and not a crack in it."` under the allotment story. A second pull quote appears.
5. Change `flash` in the palette to #1d4e89. The section labels and the red words turn blue.

Next: *Printed report* lays out pages like a booklet; *Slide deck* turns a document into slides.
:::
