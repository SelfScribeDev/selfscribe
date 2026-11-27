~~~ selfscribe
# Lesson: Show one CSV file three ways: a table, a map and a chart.
# Every view on this page reads one file, data/sightings.csv. Edit a cell in the table, or
# drag a pin on the map, and the file changes; the chart follows.
# Try this: add a line to data/sightings.csv and watch it appear in all three views.
use data
set title Sightings
~~~
# Sightings

What members have seen along the River Wren this year. The records live in `data/sightings.csv`, one line each.

## Latest sightings

view: ./data/sightings.csv as table sort date desc columns date, species, place, count, who page 6

## Where they were seen

Each pin is a record, coloured by species. Drag a pin to correct where it was.

view: ./data/sightings.csv as map by species

## Sightings each month

view: ./data/sightings.csv as chart bar by date month count

## The spring walk

The walk the group takes on the first Sunday of each month, from the car park at the mill to the meadow gate and back along the far bank.

```map
# The spring walk
Mill car park @ 52.0752, -2.7245  green -- meet here at 8
Millbrook weir @ 52.0712, -2.7184  blue -- herons most mornings
Footbridge @ 52.0690, -2.7150
Meadow gate @ 52.0674, -2.7133  orange -- demoiselles in June
route Walk: Mill car park -> Millbrook weir -> Footbridge -> Meadow gate  green
circle Nest bank, keep off @ 52.0730, -2.7207 60m  red -- March to July
```

## How to record a sighting

!include parts/how-to-record.self
