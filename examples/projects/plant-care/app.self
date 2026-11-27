~~~ selfscribe
# Lesson: Turn a folder of documents into an app with screens, reminders and buttons.
# You learn: app.self and its screens, icons and an accent colour, a CSV file shown as a filtered list, a board and a form, a button that runs an action for one record, a calendar and a chart of a log, a countdown that reminds, an automation each morning.
# Try this: change the accent to #8a5a2b, and the buttons and the tab you are on turn brown.
# Try this: on the Today screen, press Watered in the row of Calathea orbifolia. Its next watering moves on four days, and the History calendar gets a new entry.
# summary: A folder of documents that works as an app: screens, buttons, reminders.
# category: apps
# tags: mini app, advanced, home
# uses: buttons, reminders, form, calendar
#
# ---- set app, set screen, set accent: what makes this folder an app -------------------
set app Plant care app
set screen Today = today.self | home
set screen Plants = plants.self | list
set screen Add = add.self | plus
set screen History = history.self | calendar
set screen How it's made = setup.self | book
set accent #3f7d4e
~~~
# Plant care app

This file makes the folder an app. Each `set screen` line is a tab of the bar at the bottom:
a label, a document of this folder, and an icon word after the `|`. `set accent` is the
app's colour.

To see the app, choose **View › Open this folder as an app**. The pencil at the top right
brings you back here. The **How it's made** screen walks through every file of the folder.
