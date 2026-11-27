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

The form above is the form for everyone else too. Run one of these from the command palette,
and each pick that comes back is a line at the end of `data/picks.csv`, counted at once.

- **A page to send.** **Save a table's form as a page…** saves one file that opens in any browser, on a phone too. Its **Get the answers** button gives a .csv: paste its lines at the end of `data/picks.csv`.
- **A link at home.** In the desktop app, **Share a table's form on your network…** gives an address. Anyone on your Wi-Fi opens it, and each pick is added to the file as they send it.
- **From anywhere.** While the form is shared, **Collect answers: the shared form from anywhere…** opens it through a Cloudflare Tunnel. **Collect answers: always on, with Cloudflare…** keeps it on your own Cloudflare account, even while your computer is off.

On the page, the player and the match are lists to pick from: the names in `data/players.csv`
and the matches in `data/matches.csv`, as they are when the form is made.

There is one form for everyone, not a link per person. Anyone with the address can send a
pick under any name, so share it with the family only.

## Every pick

view: data/picks.csv as table sort match desc columns player, match, pick, points page 12

---

## How this screen works

The form is a view of `data/picks.csv`. Saving it adds a line to the file, and the pick shows
on the Matches screen at once. `player` picks from the names in `data/players.csv` and
`match` from the matches in `data/matches.csv`. A pick's points stay empty until its match is
over.
