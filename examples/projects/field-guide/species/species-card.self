~~~ selfscribe
# Lesson: Write a rulebook for one kind of page, and let every page of that kind use it.
# A rulebook for one kind of page: a species card. Each species page in this folder starts
# with `use ./species-card.self`, so every card has the same marks and the same look.
# The folder's colours (moss, water, bark, muted) come from selfscribe.self.
set title Species card

# ---- Shared looks
# Columns at least 13em wide, as many as fit, and the facts share out the width.
class facts { grid fit 13em  gap 0.4em 1.2em  margin 0.6em 0 1em  pad 0.6em 0.8em  background leaf  round 8px }
class fact { margin 0 }
class status { inline  pill  pad 0.1em 0.7em  font ui  semibold  size 0.8em  margin -0.3em 0 0.6em }

# ---- The scientific name, under the heading
# muted is a style word too, so "colour muted" says it is the folder's colour.
line   Latin: _  -> p.latin  { italic  colour muted  above -0.4em }  as latin

# ---- Quick facts, gathered into one box: Size: 90 to 98 cm
line   Size: _        -> p.fact  group div.facts  keep  as size
line   Where: _       -> p.fact  group div.facts  keep  as where
line   When: _        -> p.fact  group div.facts  keep  as when
line   Listen for: _  -> p.fact  group div.facts  keep  as listen

# ---- How often you will see it, as a coloured badge: Status: common
line   Status: common     -> p.status  keep  { on moss }   as common
line   Status: scarce     -> p.status  keep  { on bark }   as scarce
line   Status: protected  -> p.status  keep  { on water }  as protected

# ---- Things to tell it apart from: vs Little egret: smaller, white, yellow feet
line   vs _  -> p.lookalike  keep  { line left 3px bark  pad 0 0 0 0.6em }  as lookalike
~~~
# Species card

Start a species page with this rules block, then write the page as you would say it.

```
~~~ selfscribe
use ./species-card.self
set title Grey heron
~~~
# Grey heron
Latin: Ardea cinerea
Status: common

Size: 90 to 98 cm, wings 1.8 m across
Where: shallow water anywhere along the river
When: all year
Listen for: a harsh, falling "fraank"

vs Little egret: smaller and white, with yellow feet
```
