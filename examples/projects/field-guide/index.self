~~~ selfscribe
# Lesson: Keep a guide as a folder of pages that share their rules.
# You learn: folder rules every page reads first, a rulebook beside the pages that use it, a CSV file shown as cards, a grid of other pages, a part written once and included twice, pictures and sounds from the folder.
# Try this: change `columns 3fr 2fr` to `columns 1fr 1fr`, and the two columns of the grid become equal.
# Try this: change `moss` in selfscribe.self to #2b8a3e, and the green of every page in the folder follows.
# summary: A small website of pages that share their rules, with a map and a grid.
# category: apps
# tags: document, advanced, school
# uses: map, cards, pictures
#
# Open the whole folder (File › Open folder…). The folder's rules come from selfscribe.self,
# so this rules block only adds the data views and the banner.

# ---- view: lines that show a CSV file of the folder as cards or a table ----------------
use data
set title Nature field guide

# ---- A picture on a line of its own: a banner across the page, cut to fit --------------
line   ![_](_)  -> img.banner  alt=_1  src=_2  { display: block; width: 100%; height: 13em; object-fit: cover; border-radius: 14px; margin: 0.2em 0 1.6em }  as banner
~~~
# Wren Valley field guide

Six miles of the River Wren, from the mill pond to the estuary, and what lives along it. Kept by the people who walk it.

![The estuary at dusk](images/estuary.png)

## Every species in the guide

view: ./data/species.csv as cards sort name columns name, latin, status, season plain

## What to look for this season

```grid
title Summer on the river
columns 3fr 2fr
gap 18
species/grey-heron.self        | sightings.self#Latest sightings
species/kingfisher.self        | species/banded-demoiselle.self
```

## How to record a sighting

!include parts/how-to-record.self

## Pages in this folder

- [Sightings](sightings.self): the table, the map and the monthly chart
- [Grey heron](species/grey-heron.self), [Kingfisher](species/kingfisher.self) and [Banded demoiselle](species/banded-demoiselle.self)
- [Autumn walk](trips/autumn.self): notes from a walk, with questions for the group
- [Species card](species/species-card.self): the rules every species page uses
- [Folder rules](selfscribe.self): the rules every page reads first

## How it's made

- This page is one file of a folder. Its headings, notes and colours come from the folder rules in `selfscribe.self`, so its own rules block only adds the data views and the banner.
- The cards under "Every species" are `data/species.csv`, one line a species, shown with a `view:` line.
- The grid under "What to look for" shows other pages of the folder, each in its own look.
- The steps under "How to record" are a file of their own, `parts/how-to-record.self`, included here and on the sightings page.

## Try it yourself

1. In the grid, change `columns 3fr 2fr` to `columns 1fr 1fr`. The two columns become equal.
2. Open `data/species.csv` and add `Little egret,Egretta garzetta,bird,scarce,autumn and winter`. A new card appears with the others.
3. Open `parts/how-to-record.self` and change a step. This page and the sightings page both follow.
4. Open `selfscribe.self` and change `moss` to `#2b8a3e`. The green of every page in the folder follows.

Next: *Sightings* shows one CSV file as a table, a map and a chart; *Species card* is a rulebook every species page shares.
