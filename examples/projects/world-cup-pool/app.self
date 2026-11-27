~~~ selfscribe
# Lesson: Run a prediction pool as an app: picks, results and a table that scores itself.
# You learn: a table that reads another through a link, points worked out in a calculated column, helper columns kept hidden, totals per player over another file's rows, cards grouped by match, a button that ends a match, a bracket, a form of a file other people can fill in, a reminder each day.
# Try this: on the Results screen, type 1 and 1 in the Brazil v Spain row and press Full time. Nan's and Priya's 1–1 earn three points each, and Priya goes top of the Table.
# Try this: on the Picks screen, add Sam's pick for M13, 2 and 1. It shows under Brazil v Spain on the Matches screen.
# summary: Predict the World Cup with family and friends: everyone's picks, the scores, and a table that adds itself up.
# category: apps
# tags: mini app, advanced, social, home
# uses: table, form, buttons, reminders
#
# ---- set app, set screen, set accent: what makes this folder an app -------------------
set app World Cup pool
set screen Matches = matches.self | home
set screen Table = table.self | star
set screen Picks = picks.self | plus
set screen Results = results.self | check
set screen How it's made = setup.self | book
set accent #17804f
~~~
# World Cup pool

This file makes the folder an app. Each `set screen` line is a tab of the bar at the bottom:
a label, a document of this folder, and an icon word after the `|`. `set accent` is the
app's colour.

To see the app, choose **View › Open this folder as an app**. The pencil at the top right
brings you back here. The **How it's made** screen walks through every file of the folder.
