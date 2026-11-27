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
class box  { margin: 1.3em 0; padding: 0.8em 1.1em; border-radius: 10px; border: 1px solid color-mix(in srgb, var(--kind) 30%, transparent); border-left: 4px solid var(--kind); background: color-mix(in srgb, var(--kind) 7%, transparent) }
class box::before  { content: var(--label); display: block; margin-bottom: 0.2em; font: 700 0.72em/1.4 var(--doc-font-ui); letter-spacing: 0.08em; text-transform: uppercase; color: var(--kind) }
class box > p:last-child  { margin-bottom: 0 }
block  ::: tip ... :::      -> aside.box  { --kind: var(--tip); --label: "Tip" }          as tip-box
block  ::: note ... :::     -> aside.box  { --kind: var(--note); --label: "Note" }        as note-box
block  ::: warning ... :::  -> aside.box  { --kind: var(--warning); --label: "Careful" }  as warning-box

# ---- [[Ctrl+K]]: a key, or keys pressed together ------------------------------------------
class keycap  { display: inline-block; padding: 0 0.45em; font: 600 0.8em/1.6 var(--doc-font-mono); white-space: nowrap; border: 1px solid var(--doc-border); border-bottom-width: 2px; border-radius: 5px; background: color-mix(in srgb, var(--doc-fg) 4%, transparent) }
inline  [[_]]  -> kbd.keycap  as key

# ---- "1. Do this": numbered lines are steps, each number in a circle ----------------------
class step-list  { list-style: none; padding-left: 0; counter-reset: step }
class step-list > li  { position: relative; margin: 0.6em 0; padding-left: 2.3em; counter-increment: step }
class step-list > li::before  { content: counter(step); position: absolute; left: 0; top: 0.15em; width: 1.6em; height: 1.6em; display: grid; place-items: center; border-radius: 50%; font: 700 0.78em/1 var(--doc-font-ui); color: var(--doc-accent); background: color-mix(in srgb, var(--doc-accent) 14%, transparent) }
line  _#. _  -> li  group ol.step-list  nest  as step

# ---- "=> [Title](page.self) what it is": cards side by side, each a way on ----------------
class page-cards  { display: grid; grid-template-columns: repeat(auto-fit, minmax(12em, 1fr)); gap: 0.7em; margin: 2em 0 1.4em }
class page-card  { position: relative; padding: 0.75em 1em; border: 1px solid var(--doc-border); border-radius: 10px; font-size: 0.92em; line-height: 1.45; color: var(--doc-muted) }
class page-card:hover  { border-color: var(--doc-accent) }
class page-card a  { display: block; margin-bottom: 0.15em; font-weight: 650; font-size: 1.05em; text-decoration: none }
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
