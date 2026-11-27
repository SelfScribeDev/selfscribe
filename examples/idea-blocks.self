~~~ selfscribe
# Lesson: Turn a few plain lines into a picture of an idea, and pick the right picture for it.
# You learn: a fenced block sent to a plugin by one rule, the lines most blocks share ("# Title", "Name: amount", "> " to light a line, " | " for a note), pictures set side by side in a grid, and a picture for each kind of idea: shares, flows, judgements, time, reasoning, a field's own diagrams, a report's numbers, plans and paperwork.
# Try this: in the split at the top, change "Wages: £1.42" to "Wages: £1.62", and every share and percentage follows.
# Try this: in the formula, change the conversion in the field on the page itself, and the revenue is worked out again.
# Try this: put > before another line of the split, and that share lights up instead.
# summary: Small pictures for ideas (parts, amounts, before and after), each from a few plain lines.
# category: diagrams
# tags: document, advanced, ideas
# uses: diagram, chart
use markdown
set title Picture an idea
set style sans wide
set heading-font Manrope

# ---- Colours, each with its shade for dark pages ----------------------------------------
palette
  crust   #9a5b13  dark #f5c97a
  tint    color-mix(in srgb, var(--crust) 10%, transparent)
  edge    color-mix(in srgb, currentColor 12%, transparent)
  card    color-mix(in srgb, currentColor 2.5%, transparent)

# ---- "> a line": the line under the title, in the page's own voice -----------------------
line  > _       -> p.lede    { margin: -0.3em 0 1.2em; font-size: 1.15em; line-height: 1.5; opacity: 0.82 }  as lede

# ---- "::: grid" ... ":::": the pictures inside sit side by side, each on a card ----------
# The first picture spans the whole row; the others take half of it each.
# ":nth-child(n)" is every picture; it is there so the card's margin wins over a picture's own.
block  ::: grid ... :::  -> div.grid  { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1.1em; margin: 0 0 2.4em }  as grid
class grid > div:nth-child(n)  { margin: 0; padding: 1em 1.2em 0.6em; border: 1px solid var(--edge); border-radius: 14px; background: var(--card) }
class grid > div:first-child  { grid-column: 1 / -1 }

# ---- "--- kind ---": a line that starts the catalogue, small and spaced ---------------------
line  --- _ ---  -> p.kicker  { margin: 2.6em 0 0.2em; font: 700 0.78em/1.4 var(--doc-font-ui); letter-spacing: 0.14em; text-transform: uppercase; color: var(--crust) }  as kicker

# Every rule below has the same shape: "```name" ... "```" becomes the picture called name.
# verbatim hands the lines to the plugin as they are, so no other rule of the page changes them.
# Most blocks read the same kinds of line: "# Title" first is a caption, "Name: amount" is one
# item, "> " before a line lights it, and " | " adds a small note.

# ---- Parts of a whole: what something is made of, and how much of each ---------------
# bits: fields and their widths. split: shares of one whole. budget: parts against a limit.
# range: values against their bands. ledger: entries posted to accounts.
block  ``` bits ... ```  -> bits  verbatim
block  ``` split ... ```  -> split  verbatim
block  ``` budget ... ```  -> budget  verbatim
block  ``` range ... ```  -> range  verbatim
block  ``` ledger ... ```  -> ledger  verbatim

# ---- Amounts that move: where an amount starts, what changes it, where it goes --------
# waterfall: steps up and down. funnel: stages that narrow. through: bands from where an
# amount comes from to where it goes. arc: one curve that rises and falls.
block  ``` waterfall ... ```  -> waterfall  verbatim
block  ``` funnel ... ```  -> funnel  verbatim
block  ``` through ... ```  -> through  verbatim
block  ``` arc ... ```  -> arc  verbatim

# ---- Placing and judging: where things stand against each other ---------------------
# quadrant: two axes, four corners. rubric: criteria against levels. who: who does what.
# cases: which conditions lead to which outcome. cross: a Punnett square of two parents.
block  ``` quadrant ... ```  -> quadrant  verbatim
block  ``` rubric ... ```  -> rubric  verbatim
block  ``` who ... ```  -> who  verbatim
block  ``` cases ... ```  -> cases  verbatim
block  ``` cross ... ```  -> cross  verbatim

# ---- Time and cycles: spans on a line, the months of a year, the hours of a day, loops -
# timezones: one moment read in several places.
block  ``` spans ... ```  -> spans  verbatim
block  ``` seasons ... ```  -> seasons  verbatim
block  ``` hours ... ```  -> hours  verbatim
block  ``` timezones ... ```  -> timezones  verbatim
block  ``` loop ... ```  -> loop  verbatim

# ---- Reasoning: a sum that works itself out, a choice weighed, a case argued ----------
# formula: values you can change on the page. odds: choices and their chances. argument:
# reasons for and against. causes: a fishbone of causes. truth: a truth table.
block  ``` formula ... ```  -> formula  verbatim
block  ``` odds ... ```  -> odds  verbatim
block  ``` argument ... ```  -> argument  verbatim
block  ``` causes ... ```  -> causes  verbatim
block  ``` truth ... ```  -> truth  verbatim

# ---- Pictures a field has of its own: a draw, a family tree, a grammar, a team sheet ---
# league: the table a set of results works out to, beside the bracket's knockout draw.
block  ``` bracket ... ```  -> bracket  verbatim
block  ``` league ... ```  -> league  verbatim
block  ``` family ... ```  -> family  verbatim
block  ``` railroad ... ```  -> railroad  verbatim
block  ``` formation ... ```  -> formation  verbatim

# ---- A report and its numbers: a cover, key facts, figures, status and scores ---------
block  ``` cover ... ```  -> cover  verbatim
block  ``` facts ... ```  -> facts  verbatim
block  ``` stats ... ```  -> stats  verbatim
block  ``` status ... ```  -> status  verbatim
block  ``` okr ... ```  -> okr  verbatim
block  ``` score ... ```  -> score  verbatim

# ---- Risks and plans: what could go wrong, and what comes next -----------------------
block  ``` risks ... ```  -> risks  verbatim
block  ``` swot ... ```  -> swot  verbatim
block  ``` horizons ... ```  -> horizons  verbatim
block  ``` steps ... ```  -> steps  verbatim

# ---- People and paperwork: a chart of who reports to whom, prices, a meeting, sign-offs
block  ``` org ... ```  -> org  verbatim
block  ``` pricing ... ```  -> pricing  verbatim
block  ``` agenda ... ```  -> agenda  verbatim
block  ``` approvals ... ```  -> approvals  verbatim

# ---- For paper: boxes and ruled tables to fill in with a pen --------------------------
block  ``` fill ... ```  -> fill  verbatim
block  ``` sheet ... ```  -> sheet  verbatim
~~~
# The Little Oven's year

> Five pictures for the bakery's year-end meeting, each from a few plain lines.

::: grid
```stats
# 2026 in four numbers
Takings: £312,400 | +9% | against 2025 | 268 281 290 312
Loaves a day: 410 | +35
Waste: 4.1% | -1.2 good | lower is better
> Regulars with a stamp card: 1,180 | up from 760 in January
```

```split
# Where each £3.80 sourdough loaf goes
Flour, salt and starter: £0.58
Wages: £1.42
Rent and power: £0.66
Paper bag: £0.09
Everything else: £0.44
> Profit: £0.61 | saved for a second oven
of £3.80
```

```hours
# A baker's day
Sleep: 19:00 to 02:45
Mixing and shaping: 03:00 to 05:00
> Ovens on: 04:30 to 09:30
Shop open: 07:00 to 15:00
```

```arc
# A Saturday at the counter
7am: 2
8am: 5
9am: 8
> 10am: 10 | the queue reaches the door
11am: 7
Noon: 6
1pm: 4
2pm: 2
```

```quadrant
# What to bake next
across: Effort | low | high
up: Demand | low | high
corners: Quick wins | Big bets | Fill-ins | Not worth it
Cinnamon buns: 3, 8
Wedding cakes: 9, 7
> Focaccia: 2, 6
Rye loaf: 4, 3
Macarons: 8, 2
```
:::

--- The catalogue ---

Every kind of picture, grouped by the idea it shows. Each one is a fenced block with a name, such as `funnel`, and a few plain lines.

## Parts of a whole

What something is made of, and how much of each.

### `bits`

The fields of a packet header, file format or record, drawn as a ruled strip with the bit or byte numbers above.

```bits
# IPv4 header
Version: 4
IHL: 4 | header length in words
Type of service: 8
Total length: 16
Identification: 16
Flags: 3
Fragment offset: 13
> Time to live: 8
Protocol: 8
Header checksum: 16
Source address: 32
Destination address: 32
```

### `split`

One whole divided into named shares, drawn as a single bar with a legend of amounts and percentages.

```split
# Where the pay goes
Rent: £900
Food: £320
> Travel: £140 | season ticket
Bills: £180
Savings: £400
of £2,400
```

### `budget`

Parts laid end to end against a limit, with what is left, or what is over and by how much.

```budget
# Loading the page on a phone
limit: 1 s
DNS lookup: 60 ms
Connect and TLS: 180 ms
> Server: 320 ms
Download: 240 ms
Render: 150 ms
```

### `range`

Values against their bands, such as a blood test against the normal range, with the band each falls in named and coloured.

```range
# Blood test, 3 March
Potassium: 5.9 mmol/L | low < 3.5 | normal 3.5 to 5.1 | high > 5.1
Sodium: 139 mmol/L | low < 135 | normal 135 to 145 | high > 145
> Glucose, fasting: 6.4 mmol/L | normal 3.9 to 5.5 | ~ raised 5.6 to 6.9 | - diabetic > 7 | before breakfast
```

### `ledger`

Double-entry bookkeeping: journal entries posted to T-accounts, with totals, balances and a check that the books balance.

```ledger
# The bakery's first week
Owner puts in cash: Cash £5,000 / Capital £5,000
Buy an oven: Equipment 2,400 / Cash 2,400
Buy flour on credit: Stock 300 / Suppliers 300 | invoice 117
> Sell bread for cash: Cash 450 / Sales 450
Pay the flour bill: Suppliers 300 / Cash 300
```

## Amounts that move

Where an amount starts, what changes it, and where it goes.

### `waterfall`

Where an amount starts, the steps that raise or lower it, and where it ends, each step floating from the last.

```waterfall
# From salary to take-home
Salary: £4,200
Income tax: -640
National insurance: -310
Pension: -210 | 5% of pay
Bonus: +150
= Take-home
```

### `funnel`

How many are left at each stage, drawn as centred bars narrowing down, with the share that went on from one stage to the next.

```funnel
# From visit to paying customer
Visited the site: 12,000
Signed up: 1,800
> Started a trial: 950 | the week we changed the welcome email
Paid: 240
=> Most people leave before signing up, so the front page comes first.
```

### `through`

Where an amount comes from and where it goes, drawn as bands as wide as the amount that joins one thing to the next.

```through
# Where the month's money goes
Salary -> Rent: £900
Salary -> Food: 320
Salary -> Savings: 300
Freelance -> Savings: 400
> Savings -> Holiday: 250
```

### `arc`

One smooth curve over named beats, for the shape of something that rises and falls: a story, a season, a week of training.

```arc
# The shape of the story
Ordinary world: 2
The call: 4
Trials: 6
> The ordeal: 9 | the darkest hour
The road back: 5
Home, changed: 3
```

## Placing and judging

Where things stand against each other, and who decides what.

### `quadrant`

Things placed on two axes in a square split into four named corners, such as effort against impact.

```quadrant
# What to build next
across: Effort | low | high
up: Impact | low | high
corners: Quick wins | Big bets | Fill-ins | Money pits
Dark mode: 2, 8
Offline sync: 9, 9
> New onboarding: 4, 7
Export to PDF: 3, 4
A new billing system: 8, 2
```

### `rubric`

Criteria against levels in a grid, with the level that applies lit in each row and a count or score under it.

```rubric
# Year 9 essay: Sam
| Starting | Getting there | Secure | Beyond
Argument: no clear point | a point, stated once | * a point carried through | answers the other side
Evidence: none | one example | * quotes that fit | quotes weighed against each other
Writing: hard to follow | * clear in places | clear throughout | a voice of its own
```

### `who`

Tasks against people with each person's part as a lettered badge, flagging tasks no one does or two people sign off.

```who
# Launching the spring menu
| Ana | Ben | Chloe | Dev
Write the dishes: does | signs off | asked | told
Price the menu: asked | does, signs off | - | told
Order the produce: told | signs off | does | -
> Print the menu cards: - | signs off | told | does
Train the floor staff: does | told | asked | does
```

### `cases`

Which conditions lead to which outcome, one numbered case a row, with yes and no drawn as ticks and crosses.

```cases
# Who gets free delivery
| Member | Order over £40 | => Delivery
yes | any | free
no | yes | free
no | no | £3.50
```

### `cross`

Two parents' genes crossed in a Punnett square, with each child's genes and the share that shows each trait.

```cross
# Eye colour
Mother: Bb
Father: Bb
B: brown eyes
b: blue eyes
```

## Time and cycles

What lasts how long, what happens when, and what comes round again.

### `spans`

Things that last, such as reigns, lifetimes, leases or project phases, laid over one time line so overlaps show.

```spans
# Who was on the throne
Victoria: 1837 to 1901
Edward VII: 1901 to 1910
George V: 1910 to 1936
Edward VIII: 1936
George VI: 1936 to 1952
> Elizabeth II: 1952 to 2022
Charles III: 2022 to now
```

### `seasons`

What happens in which months: sowing and harvest, a financial calendar, a busy season, as rows across twelve months.

```seasons
# Tomatoes
Sow indoors: Feb to Apr
Plant out: May to Jun
> Harvest: Jul to Oct | earlier under glass
Feed weekly: Jun to Sep
Clear the beds: Nov
```

### `hours`

A day as a ring: shifts, sleep, medicine or a routine as arcs on a 24-hour dial, with how long each lasts.

```hours
# A nurse on days
Sleep: 22:30 to 06:30
> Shift: 07:00 to 19:30
Break: 12:00 to 12:45
Pills: 8am, 8pm | with food
Walk the dog: 20:00 to 20:30
```

### `timezones`

One moment in several places, for a meeting or a handover: each place's local time, its day, and whether it is working hours, evening or night.

```timezones
# The quarterly call
Tuesday 3 March 2026, 15:00 London
New York, São Paulo, Lagos, Delhi, Sydney
```

### `loop`

A cycle that comes back to its start, such as the water cycle or plan, do, check, act, or a cause loop that grows or settles.

```loop
# The water cycle
Evaporation | the sun lifts water from the sea
Condensation | it cools into cloud
> Rain | it falls on the hills
Run-off | rivers carry it back to the sea
```

## Reasoning

A sum that works itself out, a choice weighed, a case argued, a cause traced.

### `formula`

A formula with each name given a value, worked out on the page, with a field for each value to try others.

```formula
# What the shop takes in a month
revenue = visitors × conversion × price
visitors: 12,000 | people a month
conversion: 2.5% | of visitors buy
price: £40 | the average order
```

### `odds`

Choices, what may happen on each with its chance and payoff, and what each choice is worth on average.

```odds
# Launch the cider now, or wait a year
Launch now
  Sells well 30%: +400k
  Sells poorly 70%: -100k
Wait a year
  Sells well 60%: +250k
  Sells poorly: -50k
```

### `argument`

A claim with the reasons for it and against it, the answers to each, and what follows, in two columns.

```argument
# Should the launch move?
We should move the launch to May
because: The payments work will not be done in April | two engineers are out
because: May has the trade fair
but: Marketing has booked April
  however: the booking can be moved for £2k
so: Move it, and pay the fee
```

### `causes`

One effect and its causes in groups, drawn as a fishbone with a bone for each group.

```causes
# Why orders ship late
Orders ship late
People: new starters not trained, one packer on Mondays
Process: orders printed twice a day
Supplier: boxes arrive Thursday
Systems: stock count wrong
```

### `truth`

A truth table worked out from a logic expression, with a row for every way its inputs can be.

```truth
# When the alarm sounds
alarm = door and not key
siren = alarm or test
```

## Pictures a field has of its own

A draw, a league, a family, a grammar, a team.

### `bracket`

A knockout tournament drawn round by round, each match joined to the next, with the champion at the end.

```bracket
# Spring cup
Quarter-finals
Ravens 3 - 1 Otters
Herons 0 - 2 Foxes
Swifts 1 - 1 Badgers | Swifts on penalties
Stoats 2 - 0 Wrens
Semi-finals
Ravens 1 - 2 > Foxes
Swifts v Stoats
Final
```

### `league`

A league or group table worked out from the results: points, goals and form for each team, and the matches still to play.

```league
# Thursday five-a-side
Ravens 3 - 1 Otters
Foxes 2 - 2 Herons
Ravens 1 - 0 Foxes
Otters 4 - 2 > Herons
Herons - Ravens | 4 Dec
Otters - Foxes | 4 Dec
top 2
```

### `family`

A family tree drawn top down: couples side by side, each generation in a row under its parents.

```family
# The Hendersons
Margaret (1921 to 2004) + Arthur (1919 to 1988)
  Jean (1946) + Tom
    Sarah (1972)
    > David (1975) + Priya
      Anil (2003)
  Robert (1949)
```

### `railroad`

A command's syntax or a grammar drawn as a track: follow it from left to right, taking any branch or loop.

```railroad
git commit [-a] [-m <message>] [<file>...]
```

### `formation`

Players placed on a pitch or court, line by line from the goal to the front, numbered and named.

```formation
# How we line up
football 4-3-3
1 Okafor
2 Lindqvist | 3 Marsh | 5 Adeyemi | 6 Barros
8 Nakata | 4 Silva | 10 Rowe
7 Ito | > 9 Hartmann | 11 Diallo
```

## A report and its numbers

The head of a document, its facts, and the figures a board reads first.

### `cover`

The title block at the head of a report or proposal: title, subtitle, details such as author, date and version, and a marking.

```cover
Reopening Millbrook Pool
A proposal for Millbrook Town Council
Prepared by: Okafor & Lind
Date: 3 March 2026
Version: 1.2 | draft for comment
Reference: MTC-2026-014
Confidential
```

### `facts`

A panel of key facts, labels beside values, like the box at the side of an encyclopaedia page or atop a proposal.

```facts
# Millbrook Pool
Client: Millbrook Town Council
Location: Station Road, Millbrook
> Value: £1.8M
Start: March 2026
Finish: November 2026 | before the winter swimming club returns
Team
Engineer: Okafor & Lind
Contractor: Bexley Civil
Project lead: Sara Quinn, sara.quinn@millbrook.example
```

### `stats`

A few headline numbers as tiles, each with how it moved since last time and a small line of where it has been.

```stats
# The quarter in four numbers
Revenue: £1.24M | +12% | against last quarter | 0.98 1.05 1.11 1.24
New customers: 318 | +41
Churn: 2.1% | -0.4 good | lower is better
> Cash in the bank: £860k | 14 months of runway
```

### `status`

Workstreams marked red, amber or green, with a trend, what is going on and who owns each, under a bar counting each state.

```status
# Programme status, week 12
Payments: green | on track for the March release | Ana
Mobile app: amber, slipping | two weeks behind after the design change | Ben
Data migration: red | blocked on the supplier's export | Chloe
Training: green, improving | first sessions done
Website: done
```

### `okr`

Objectives with the key results that measure them, each with a bar showing how far along it is, and the average for each objective.

```okr
# Goals for the spring quarter
Make sign-up effortless
  Time to sign up: from 3 min to 1 min, now 1.4 min
  Completion rate: 61% of 75%
  Support tickets about sign-up: from 40 to 10, now 12
Grow in Germany
  Paying customers: 140 of 300
  German help pages: 22/30
  Local payment methods: not started | waiting on the bank
```

### `score`

Options scored against criteria that matter differently, with each option's weighted total and the top one marked.

```score
# Which supplier
| Northgate | Harrow & Co | Bexley
Price (weight 3): 4 | 3 | 5
Quality (weight 5): 5 | 4 | 3
Delivery time (weight 2): 3 | 5 | 4
Support: 4 | 4 | 2
=> Northgate: the best quality, at a fair price.
```

## Risks and plans

What could go wrong, where things stand, and what comes next.

### `risks`

A risk register with its heat map: how likely each risk is, how bad it would be, what is being done and who owns it.

```risks
# Risks to the pool works
Groundwater in the deep end: likely, severe | pumps on site from February | Ana
Tiles arrive late: possible, major -> unlikely, major | second supplier agreed | Ben
Crane failure: rare, severe | weekly inspection | Ben
Complaints about the road closure: likely, minor | a letter to every house on the route | Chloe
A cable struck while digging: possible, major -> rare, major | ground scan before each dig | Ana
```

### `swot`

Strengths, weaknesses, opportunities and threats in the usual two by two, with a conclusion under it if you give one.

```swot
# The bakery on Mill Street
Strengths
A loyal local customer base
The only bakery open before seven
Weaknesses
One oven, no spare
No parking outside
Opportunities
> The new estate, 400 homes | first families move in this spring
Wholesale to the two cafés on the square
Threats
A supermarket bakery counter | opening in June
Flour prices up a fifth this year
=> Open the second oven before the estate fills, and sell on mornings the supermarket cannot match.
```

### `horizons`

A roadmap in columns, such as now, next and later, or quarters, or phases, with a card for each piece of work.

```horizons
# Where the product is going
Now
[>] Faster search | Ana
[x] New sign-up flow
> [>] Invoices in the app | Ben
Next
Offline mode | needs the sync work first
Team accounts
Later
A phone app
Open data export
```

### `steps`

A process in a few numbered stages drawn across the page, with what happens at each and how far along it is.

```steps
# How we work with you
[x] Brief | we agree what is wanted and what it costs | 1 week
[x] Design | two directions, one round of changes | 2 weeks
> Build | weekly previews | 6 weeks
Launch | we stay for a month after | 1 month
```

## People and paperwork

Who reports to whom, what is on offer, what the meeting covers, and who signed.

### `org`

An organisation chart drawn top down from an indented list: a card a person, lines from each head to their reports.

```org
# Who reports to whom
Maria Okafor | Chief executive
  James Lindqvist | Finance
    Accounts | 3 people
    Payroll
  > Priya Nair | Operations
    Warehouse | Leeds
    Delivery
  Tom Hale | Sales
  (Head of marketing)
```

### `pricing`

Plans side by side as cards: each with its price, who it is for and what it includes, the recommended one raised.

```pricing
# Plans for Tally, a bookkeeping app
| Starter | *Team | Company
Price: Free | £8 a user a month | Talk to us
For: one person | a team of up to 50 | everyone
Projects: 3 | unlimited | unlimited
Storage: 1 GB | 50 GB | as much as you need
Single sign-on: no | no | yes
Priority support: no | yes | yes
=> Every plan starts with a month free.
```

### `agenda`

A meeting's items with who leads each and how long, the start of every item worked out, and the end time and total.

```agenda
# Board meeting, 12 March
starts 09:30
Welcome and apologies | Chair | 5 min
Minutes of the last meeting | Chair | 10 min
> Finance report | Ana Ruiz | 25 min | paper 3
Break | 15 min
Strategy for next year | Ben Marsh | 45 min | paper 4
Any other business | 10 min
```

### `approvals`

Who prepared, reviewed and approved a document: signed with a date, awaiting with a line to sign on, or an open slot.

```approvals
Prepared by: Ana Ruiz | Finance lead | 3 March 2026
Reviewed by: Ben Marsh | Operations | 5 March 2026
Approved by: Chloe Adeyemi | Managing director
Approved by: | Chair of the board
```

## For paper

Records that are printed and filled in with a pen.

### `fill`

Labelled boxes to write in by hand, some already filled, with tick boxes: the head of a printed record or form.

```fill
# Visit details
Record no.: THJ-IVR-01
> Date of visit: | dd / mm / yyyy
Last examination: | dd / mm / yyyy
Client and site:: Northgate Storage, Mill Road
Serial no.:
Rated load: 3,500 kg
Notes:: | 3 lines
Outcome: [ ] Fine to keep using  [ ] Fine to use, with actions  [ ] Not to be used until fixed
```

### `sheet`

A ruled table to fill in by hand: a log, a checklist or a set of readings, with blanks, hints, tick boxes and rows to carry on.

```sheet
# Key readings
| Reading | From | Value | OK
widths: 50% 10% 25% 15%
== Empty
Smallest gap at the top | 2.1 | (mm) | [ ]
> Platform level, worst corner | 2.2 | (mm) | [ ]
== With the car loaded
Smallest gap at the top | 2.1 | (mm) | [ ]
Touched in the forced test? | 3.13 | [ ] No  [ ] Yes |
== Safety stops
Stop button at the top landing | 4.1 | [ ] Works  [ ] Faulty |
Stop button in the car | 4.2 | [ ] Works  [ ] Faulty |
```

## How it's made

Each picture is a fenced block: three backticks and a name such as `funnel`, a few plain lines, three backticks. The name picks the picture, through one rule per name in the rules block, such as ``block  ``` funnel ... ```  -> funnel  verbatim``.

- Most blocks share their kinds of line: `# Title` first is a caption, `Name: amount` is an item, `>` before a line lights it, and ` | ` adds a note.
- The five pictures at the top sit inside `::: grid` and `:::`. That rule makes a grid of two columns, and the `class grid` lines under it put each picture on a card and let the first one span the row.
- Without the plugins, every block is still a list you can read.

## Try it yourself

1. In the bakery's split, change `Wages: £1.42` to `Wages: £1.62`. The wages share widens and every percentage follows.
2. In the budget, change `Server: 320 ms` to `Server: 520 ms`. The parts come to more than the limit, and what is over is struck through in red.
3. In the bakery's split, move the `>` from `Profit` to `Wages`. Wages lights up instead.
4. In the formula, type a new conversion in the field under it. The revenue is worked out again, and the text in the file stays as it was.
5. Copy any block into a document of your own, with its one rule from the rules block. It draws the same picture there.

**Next:** *How a system works* uses a handful of these blocks to explain one system; *Step-by-step explainer* draws a process one step a line.
