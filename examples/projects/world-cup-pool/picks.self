~~~ selfscribe
use ./look.self
~~~
# Picks

Pick each match before it kicks off. The score after extra time counts, so a match settled
on penalties is a draw.

view: data/picks.csv as form plain title "Add a pick" layout player | match, "home goals" | "away goals"

## Paste picks

Each pick is a line of `data/picks.csv`: who, the match, then the goals, home side first.

```text
Jo,M13,0,2
Sam,M13,2,1
Sam,M14,3,1
```

Picks sent by message or read out at the table go in the same way. Type or paste the lines
at the end of the file, and the other screens count them. Spaces after the commas do not
matter.

## Picks from someone without the app

```data inbox plain
player:choice(Nan|Ana|Tom|Priya|Jo|Sam) required,match:choice(M13|M14) required help 'M13 is Brazil v Spain and M14 is Argentina v Uruguay',home goals:number min 0 required,away goals:number min 0 required
Jo,M14,1,2
```

This small table is the form for everyone else, and Jo's pick came in through it. Cut its
lines and paste them at the end of `data/picks.csv`, and they count. Before each round,
change `M13|M14` to the matches that are open.

- **A page to send.** Run **Save a table's form as a page…** from the command palette. It saves one file that opens in any browser, on a phone too. Its **Get the answers** button gives a .csv: paste its lines under this table.
- **A link at home.** In the desktop app, run **Share a table's form on your network…**. Anyone on your Wi-Fi opens the address, and each pick lands in this table as they send it.
- **From anywhere.** While the form is shared, **Reach the shared form from anywhere…** opens it through a Cloudflare Tunnel. **Put a table's form online…** keeps it on your own Cloudflare account, even while your computer is off.

There is one form for everyone, not a link per person. Anyone with the address can send a
pick under any name, so share it with the family only.

## Every pick

view: data/picks.csv as table sort match desc columns player, match, pick, points page 12

---

## How this screen works

The form is a view of `data/picks.csv`. Saving it adds a line to the file, and the pick shows
on the Matches screen at once. `match` picks from the matches in `data/matches.csv`, and a
pick's points stay empty until its match is over.
