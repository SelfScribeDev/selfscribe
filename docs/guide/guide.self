~~~ selfscribe
# The guide's rulebook. Every page of the guide starts with:  use ./guide.self
# It adds to Markdown what a guide needs: boxes for tips, notes and warnings, keys to press,
# steps, cards that lead to other pages, and examples drawn beside their text.
set title Guide rules
use markdown

# ---- Colours: one per kind of box, each with its shade for dark pages ----------------------
palette
  tip      #2b8a3e  dark #69db7c
  note     #2f6fd6  dark #7fa8ff
  warning  #c2410c  dark #ff922b

# ---- "::: tip", the text, then ":::" on its own line: a box with its kind as a label ------
# Each box sets its colour as --kind and its label as --label; the class draws them, with a
# faded line around and a thick one on the left; `text var(--label)` shows the label.
class box  { tint var(--kind) 7%  border var(--kind) 30%  line left 4px var(--kind)  round 10px  pad 0.8em 1.1em  margin 1.3em 0 }
class box::before  { block  label var(--kind)  spaced  line-height 1.4  below 0.2em  text var(--label) }
class box > p:last-child  { below 0 }
block  ::: tip ... :::      -> aside.box  { --kind: var(--tip); --label: "Tip" }          as tip-box
block  ::: note ... :::     -> aside.box  { --kind: var(--note); --label: "Note" }        as note-box
block  ::: warning ... :::  -> aside.box  { --kind: var(--warning); --label: "Careful" }  as warning-box

# ---- [[Ctrl+K]]: a key, or keys pressed together ------------------------------------------
# A thicker line below makes it look like a key you could press.
class keycap  { inline  pad 0 0.45em  mono  semibold  size 0.8em  line-height 1.6  nowrap  tint 4%  border doc-border  line below 2px doc-border  round 5px }
inline  [[_]]  -> kbd.keycap  as key

# ---- "1. Do this": numbered lines are steps, each number in a circle ----------------------
# Counting the steps and placing each number are CSS, after the words.
class step-list  { no-bullets; counter-reset: step }
class step-list > li  { margin 0.6em 0  pad 0 0 0 2.3em; position: relative; counter-increment: step }
class step-list > li::before  { text counter(step)  circle  tint doc-accent 14%  doc-accent  width 1.6em  height 1.6em  centre  font ui  bold  size 0.78em  line-height 1.6em; position: absolute; left: 0; top: 0.15em }
line  _#. _  -> li  group ol.step-list  nest  as step

# ---- "=> [Title](page.self) what it is": cards side by side, each a way on ----------------
# The cards share the width out, as many to a row as are 12em wide.
class page-cards  { grid fit 12em  gap 0.7em  margin 2em 0 1.4em }
class page-card  { doc-muted  size 0.92em  line-height 1.45  pad 0.75em 1em  border doc-border  round 10px; position: relative }
class page-card:hover  { border doc-accent }
class page-card a  { block  semibold  size 1.05em  no-underline  below 0.15em }
line  => _  -> div.page-card  group nav.page-cards  as card

# ---- ```demo: a whole document, shown as code here; the site draws it beside its text ----
block  ```` demo ... ````  -> code.demo  lang=selfscribe  verbatim  as demo-long
block  ``` demo ... ```    -> code.demo  lang=selfscribe  verbatim  as demo
~~~
# Guide rules

Every page of the guide starts with `use ./guide.self` and writes these:

::: tip
Press [[Ctrl+K]] to find any command.
:::

1. A numbered line is a step.
2. The next one follows.

=> [Start here](getting-started.self) A first document in five minutes.
=> [Rules](rules.self) Marks of your own.
