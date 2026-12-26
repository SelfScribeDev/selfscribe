~~~ selfscribe
# Lesson: Write a recipe card with marks a cook would type anyway.
# You learn: blocks inside blocks for a two-column card, a line split into pills, a mark for quantities, a mark for timers, numbered steps drawn with a counter, a tip box.
# Try this: change `warm` in the palette to #6741d9, and the band, the quantities, the step numbers and the pills turn purple.
# Try this: add a line `- [1 tsp] vanilla extract` under the milk, and a new ruled line appears with its amount in colour.
# summary: Ingredients beside the method, with quantities and timers picked out of what you would type anyway.
# category: writing
# tags: document, simple, home
# uses: markup
use markdown
set title Recipe card

# ---- Colours, each with its shade for dark pages -------------------------------------------
palette
  warm   #c2410c  dark #ff8a4c
  timer  #0c7c7b  dark #3cc7c6
  honey  #f59f00

# ---- The card, with ingredients and method side by side ------------------------------------
# Blocks inside blocks need different fences (+++, ::::, :::), so each closing line is clear.
# Styles are words: `card warm` is a card tinted warm, `middle` puts it in the middle.
block  +++ card ... +++       -> article.card    { card warm  max-width 46em  middle  pad 2.1em 2.3em 1.5em  round 18px  shadow warm  clip }  as rc-card
# A band across the top of the card: a gradient from warm to honey.
class  card::before  { text ""  block  height 7px  margin -2.1em -2.3em 1.9em  on warm to honey }
block  :::: columns ... ::::  -> div.columns     { row  align top  gap 1.4em 2.2em  above 1.6em  pad 1.5em 0 0  line above }  as rc-columns
# grow shares the row out; the width is where a column wraps under the other.
block  ::: side ... :::       -> div.side        { grow  width 13em  size 0.92em }  as rc-side
block  ::: main ... :::       -> div.main        { grow 2.3  width 19em }  as rc-main

# ---- The header: "kicker …", "= Dish", "> a line about it", "facts a | b | c" --------------
line   kicker _       -> div.kicker     { label warm  spaced 0.18em }  as rc-kicker
line   = _            -> div.dish       { size 2.5em  semibold  tight  line-height 1.05  margin 0.3em 0 0.35em }  as rc-dish
line   > _            -> div.blurb      { italic  muted  max-width 34em  line-height 1.5 }  as rc-blurb
# split cuts the facts line at each bar, and the class styles each piece as a pill.
line   facts _        -> div.facts      split "|" span.rc-fact  { row  above 1.3em }  as rc-facts
class  rc-fact  { pill  tint warm 11%  pad 0.55em 0.95em  font ui  semibold  size 0.78em }

# ---- Labels and ingredients ---------------------------------------------------------------
line   ## _           -> div.label      { label  spaced 0.16em  faint  below 0.8em }  as rc-label
# "- [120 g] butter": a ruled line, with the amount in square brackets set in colour.
line   - _            -> div.ingredient { grid 4.2em 1fr  gap 0  align baseline  pad 0.45em 0  line below }  as rc-ingredient
inline [_]            -> b.qty          { warm  font ui  semibold  size 0.88em }  as rc-qty

# ---- "1. Melt …": a numbered step, its number drawn in a disc ------------------------------
# _# matches the number, and group gathers the steps in one list that counts them.
line   _#. _          -> li.rc-step     group ol.rc-steps  { pad 0.1em 0 0.75em 2.5em; position: relative }  as rc-step
class  rc-steps  { margin 0  no-bullets; counter-reset: step }
# The disc shows the step's count. Counting and placing it are CSS, after the words.
class  rc-step::before  { text counter(step)  circle  on warm  width 1.75em  height 1.75em  centre  font ui  bold  size 0.8em  line-height 1.75em; counter-increment: step; position: absolute; left: 0; top: 0.1em }
# "[[5 min]]" in a step: a timer pill with a faded outline.
inline [[_]]          -> span.timer     { timer  pill  border timer 50%  pad 0.25em 0.6em  font ui  semibold  size 0.78em  nowrap }  as rc-timer

# ---- "::: tip … :::" with "Tip:" at its start: the cook's tip ------------------------------
block  ::: tip ... :::        -> aside.tip       { tint honey 13%  round 12px  pad 0.9em 1.1em 0.1em  above 1.1em }  as rc-tip
word   Tip:           -> strong.tip-head { warm }  as rc-tip-head
~~~
+++ card
kicker Autumn baking · Serves 8
= Brown butter pear cake
> A soft, nutty sponge with pears sunk into the top. Better on the second day, if it lasts that long.
facts ⏱ 20 min prep | 🔥 45 min bake | 🍐 3 ripe pears | 🌡 180 °C, fan 160 °C

:::: columns
::: side
## Ingredients
- [120 g] butter
- [150 g] light brown sugar
- [3] eggs, at room temperature
- [180 g] plain flour
- [1½ tsp] baking powder
- [½ tsp] ground cardamom
- [80 ml] whole milk
- [3] ripe pears, halved and cored
- [2 tbsp] demerara sugar
:::
::: main
## Method
1. Melt the butter in a light pan and keep it moving until it smells of toasted nuts and flecks of brown appear [[5 min]]. Tip it into a bowl and let it cool a little.
2. Heat the oven to 180 °C and line a 23 cm tin with baking paper.
3. Whisk the sugar and eggs until pale and thick [[3 min]], then pour in the brown butter in a thin stream.
4. Fold in the flour, baking powder and cardamom, then the milk, until just combined.
5. Scrape into the tin, press the pear halves in cut side down, and scatter over the demerara.
6. Bake until golden and a skewer comes out clean [[45 min]]. Cool in the tin [[15 min]].
:::
::::

::: tip
Tip: Pears that are still slightly firm keep their shape; very ripe ones melt into the sponge. Both are good. The cake keeps for three days in a tin.
:::
+++

## How it's made

Nothing on this card is built in. Each ingredient is a line that starts with a dash, `- [120 g] butter`, and the amount in square brackets is set in colour on the left.

Each step starts with its number, `1. Melt …`, and a counter draws it in a disc. A time in double square brackets, `[[5 min]]`, becomes a timer pill.

The two columns are a `:::: columns` block holding a `::: side` and a `::: main`, all inside the `+++ card` block. The band across the top is the card's `::before`, in a gradient of two palette colours.

## Try it yourself

1. Add a line `- [1 tsp] vanilla extract` under the milk. A new ruled line appears, with its amount in orange.
2. Add a timer to step 5 by writing `[[2 min]]` after "demerara". A teal pill appears in the step.
3. Add `| 🥄 one bowl` at the end of the facts line. A fifth pill appears under the title.
4. Delete the line `:::: columns` and the line `::::` under the method. Ingredients and method stack one above the other.

Next: *Travel journal* makes a card for each day of a trip; *Group chat* turns a chat into bubbles.
