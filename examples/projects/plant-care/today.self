~~~ selfscribe
use markdown
use data
# ---- ((date name)): how far away a date is, and a reminder when it comes ---------------
inline  ((_))  -> until  verbatim
~~~
# Today

## Due for water

view: data/plants.csv as table filter "next due" <= today sort "next due" columns name, room, "next due" when "next due" < today -> red button Watered runs watered plain

## Feed day

The next feed day is ((2026-12-01 feed day)). In winter, feed only the plants that are still
growing: the Calathea, the Peace lily and the Boston fern, at half strength.

---

## How this screen works

The table reads `data/plants.csv` and keeps the plants whose `next due` is today or earlier,
the late ones first and in red. Press **Watered** in a row when you have watered that plant.
The action `actions/watered.self` writes today's date into its record and adds a line to the
watering log, and the plant leaves the table until it is due again.

The first time you press **Watered**, the app shows what the action will change and asks you
to allow it.

To be told on feed day, turn on **Settings › Editing › Reminders**. The countdown above then
sends a notification at nine that morning, while the app is open.
