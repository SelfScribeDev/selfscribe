~~~ selfscribe
# Lesson: Let the text draw itself, from a bar to a sum.
# You learn: `draw` on rules of your own, `show` for your shorthand, `use drawings` for thirty ready marks.
# Try this: drag the bar of "Caulk the hull", and its number in the text follows.
# Try this: tap "paint" at the top, and the work moves on a stage.
# summary: Type a percentage, get a bar. Drag it, tap a star, flip a switch, and the text follows.
# category: plans
# tags: interactive, simple, home
# uses: chart, totals
#
# ---- "{bar 70%}", "{stars 3/5}", "{line 3 5 4}": a ready mark for each drawing ------------
use markdown
use drawings
set title Boat refit
set style sans

palette  sea    #0b7a75  dark #5fd0c5
palette  brass  #9a6410  dark #e6b450

# ---- "stage a > [b] > c": where the work is, the stage in brackets being now --------------
line    stage _  -> p.stage   { draw track sea  size 1.1em  above 0.4em  below 1.4em }

# ---- "job Caulk the hull 70%": the number of a job is a bar as well -----------------------
line    job _    -> p.job     { draw bar sea  above 0  below 0.3em }

# ---- "spent 120 + 45 =": the font adds it up; no total is written in the text -------------
line    spent _  -> p.spent   { draw sum }

# ---- Shorthand that reads as words --------------------------------------------------------
word    asap     -> span.soon { show "as soon as possible"  brass }
word    tbc      -> span.tbc  { show "to be confirmed"  muted }
~~~
# Boat refit, week 12

stage survey > strip > [hull] > paint > launch

## Jobs

job Sand the deck 100%

job Caulk the hull 70%

job Rewire the lights 35%

job Varnish the mast 5%

## This week

- Weather {stars 3/5}, and the wind from Monday on {line 3 5 4 8 6 9 4}
- Hours put in each day {bars 2 4 1 3 6 8 2}
- Dehumidifier {switch on}, shore power {switch off}
- The yard is open {hours 8:00-17:30}, high water at {clock 14:20}

## Money

spent 347 + 120 + 89 =

Larch is {change +12%} on last year, and copper nails {change -4%}.

## To settle

- Ask the yard about the crane asap. Launch day tbc.
- Topsides in {swatch #0b7a75}, or {swatch #f2ead8} if Marta gets her way
- Her new name stays under wraps: {cover Second Thoughts}
