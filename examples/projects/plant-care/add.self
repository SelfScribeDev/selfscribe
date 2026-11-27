~~~ selfscribe
use markdown
use data
~~~
# Add a plant

view: data/plants.csv as form plain title "A new plant"

Not sure how often? Most leafy plants want water when the top two centimetres of soil are
dry: about once a week in a warm room, less in winter. Succulents and cacti go two or three
weeks.

---

## How this screen works

The form is a view of `data/plants.csv`. Saving it adds a line to the file, and the plant shows on the Plants screen at once. `last watered` starts as today and `water every` as 7, from the `default` words in the file's first line.
