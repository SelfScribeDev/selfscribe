~~~ selfscribe
use markdown
use data
~~~
# Plants

view: data/plants.csv as board by room columns name, light, "water every", "next due", notes when "next due" < today -> red

## Every plant, by when it wants water

view: data/plants.csv as table sort "next due" columns name, room, "last watered", "water every", "next due" plain

---

## How this screen works

The board reads `data/plants.csv`, a column per room. Drag a card to another room, or open one to change its notes or how often it wants water, and the change is written into the file. `next due` is worked out from `last watered` and `water every`, so you never type it.
