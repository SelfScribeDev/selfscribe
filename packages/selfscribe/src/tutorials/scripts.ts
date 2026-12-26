// The tutorials themselves: six short tours that climb from something you would use every day
// to a whole trip in one file, played on the app's Home and the website's front page. Each
// starts from a plain-text version of the thing and builds the finished document, which is worth
// keeping. Every step's text parses with no problems (the editor's tutorials test checks each
// one against the engine), so a reader who takes over at any point has a document that works.

import type { Tutorial } from './player.js';

const FENCE = '```';

export const TUTORIALS: readonly Tutorial[] = [
  {
    id: 'today',
    level: 'Everyday',
    title: 'Today',
    promise: 'A to-do list in your own shorthand.',
    icon: 'list-checks',
    start: `~~~ selfscribe
~~~
progress: Today
[] call the dentist @9:30
[x] water the plants
[] ! renew the ferry pass
[x] reply to Ana
[] pick up bread @12:00
`,
    steps: [
      {
        caption: 'A to-do list, the way you jot it down. No rules yet.',
        page: 'p',
        pause: 1300,
      },
      {
        caption: 'Two rules turn [] and [x] into boxes you can tick.',
        do: {
          type: 'type',
          after: '~~~ selfscribe',
          text: `
class   today  { no-bullets }
line    [] _     -> li.todo  group ul.today  input=checkbox
line    [x] _    -> li.todo.done  group ul.today  input=checkbox checked  { faint  strike }`,
          draw: 'line',
        },
        page: 'ul',
        pause: 1200,
      },
      {
        caption: 'A ! makes a line urgent, and @ with a time becomes a chip.',
        do: {
          type: 'type',
          after: 'line    [x] _',
          text: `
line    [] ! _   -> li.todo  group ul.today  input=checkbox  { urgent  semibold }
palette  urgent  #e03131  dark #ff8787
word    @_   -> time  { chip }`,
          draw: 'end',
        },
        page: 'ul',
        pause: 1700,
      },
      {
        caption: 'One more line counts what is done.',
        do: { type: 'type', after: 'word    @_', text: '\nline    progress: _  -> progress', draw: 'end' },
        page: '.self-progress',
        pause: 1200,
      },
      {
        caption: 'Tick one off, here or on the page, and the count follows.',
        do: { type: 'replace', find: '[] pick up bread', with: '[x] pick up bread', draw: 'end' },
        page: '.self-progress',
        pause: 2000,
      },
    ],
  },
  {
    id: 'bills',
    level: 'Useful',
    title: 'Split the bills',
    promise: 'Who paid what on a trip, added up per person.',
    icon: 'receipt',
    start: `~~~ selfscribe
use markdown
~~~
## Lisbon, four of us

${FENCE}data trip
who, what, amount:number
Ana, dinner, 42
Tom, ferry, 18
Ana, museum, 12
Sam, groceries, 31.50
Lea, taxi, 16
${FENCE}
`,
    steps: [
      {
        caption: 'Who paid for what, written down as it happens.',
        page: 'pre',
        pause: 2600,
      },
      {
        caption: 'One line, and it is a table.',
        do: { type: 'type', after: 'use markdown', text: '\nuse data', draw: 'end' },
        page: 'table',
        pause: 2800,
      },
      {
        caption: 'Group it by person, in euros, with a total for each.',
        do: [
          { type: 'type', after: `${FENCE}data trip`, text: ' as table group who sum amount', draw: 'end' },
          { type: 'type', after: 'use data', text: '\nset currency €', draw: 'end' },
        ],
        page: 'table',
        pause: 3400,
      },
      {
        caption: 'Add a line when someone pays again. Every total follows.',
        do: { type: 'type', after: 'Lea, taxi, 16', text: '\nTom, wine, 24', draw: 'end' },
        page: 'table',
        pause: 3800,
      },
    ],
  },
  {
    id: 'board',
    level: 'Unlock',
    title: 'A board in a text file',
    promise: 'Plain lines with a status, shown as cards you can move.',
    icon: 'kanban',
    start: `~~~ selfscribe
use data
~~~
## Getting the boat ready

${FENCE}data jobs
task, status:choice(todo|doing|done), who
Sand the hull, done, Ana
Paint the hull, doing, Ana
Fix the tiller, todo, Tom
Buy new rope, todo, Sam
Sail cover, doing, Tom
${FENCE}
`,
    steps: [
      {
        caption: 'Jobs, one per line, each with a status.',
        page: 'table',
        pause: 2700,
      },
      {
        caption: 'Show the same lines as a board.',
        do: { type: 'type', after: `${FENCE}data jobs`, text: ' as board by status', draw: 'end' },
        page: '.v-board',
        pause: 3200,
      },
      {
        caption: 'Change a word in the text, and the card moves.',
        do: { type: 'replace', find: 'Fix the tiller, todo', with: 'Fix the tiller, doing', draw: 'end' },
        page: '.v-board',
        pause: 3200,
      },
      {
        caption: 'It works the other way too: drag a card, and its line is rewritten.',
        page: '.v-board',
        pause: 3800,
      },
    ],
  },
  {
    id: 'invoice',
    level: 'Professional',
    title: 'An invoice that adds itself up',
    promise: 'Hours and rates in, totals, VAT and a due date out.',
    icon: 'file-text',
    start: `~~~ selfscribe
use markdown
use data
~~~
INVOICE 2026-014

**From** Harbour Design Co., 4 Quay Street, Porto

**To** The Ferry Café, Lisbon

${FENCE}data work
item, hours:number, rate:number
Menu design, 12, 60
Website, 20, 65
Photographs, 6, 50
${FENCE}

Payment due ((2026-10-25))
`,
    steps: [
      {
        caption: 'An invoice as text: who, for whom, and the hours.',
        page: 'table',
        pause: 1900,
      },
      {
        caption: 'Add a column that works itself out, and a total.',
        do: [
          { type: 'type', after: 'item, hours:number', text: ', total = hours * rate', draw: 'end' },
          { type: 'type', after: `${FENCE}data work`, text: ' as table plain sum total', draw: 'end' },
        ],
        page: 'table',
        pause: 1900,
      },
      {
        caption: 'VAT and the amount due, the same way.',
        do: [
          { type: 'type', after: 'item, hours:number', text: ', vat = total * 0.23, due = total + vat', draw: 'end' },
          { type: 'replace', find: 'sum total', with: 'columns item, hours, total, vat, due sum total, vat, due', draw: 'end' },
        ],
        page: 'table',
        pause: 2200,
      },
      {
        // `with rate`: a rate is often not money, so the document says this one is, and the
        // columns worked out from it (total, then VAT and due) follow.
        caption: 'One line puts the money in euros: the rate, the totals, VAT and due.',
        do: { type: 'type', after: 'use data', text: '\nset currency € with rate', draw: 'end' },
        page: 'table',
        pause: 2000,
      },
      {
        caption: 'Your colour for the header, on a paper look.',
        do: {
          type: 'type',
          after: 'use data',
          text: `
set style paper
palette  brand  #0b7285  dark #66d9e8
line  INVOICE _  -> h1.band  keep  { on brand  pad  round  big  spaced }`,
          draw: 'end',
        },
        page: '.band',
        pause: 2000,
      },
      {
        caption: 'The due date counts itself down.',
        do: { type: 'type', after: 'line  INVOICE _', text: '\ninline  ((_))  -> until  verbatim', draw: 'end' },
        page: '.selfp-until-when',
        pause: 1700,
      },
      {
        caption: 'In the app, File › Export › PDF… makes it ready to send.',
        page: '.band',
        pause: 2600,
      },
    ],
  },
  {
    id: 'plants',
    level: 'Fun',
    title: 'Plant shelf',
    promise: 'Your plants as little cards that say when to water.',
    icon: 'sprout',
    start: `~~~ selfscribe
~~~
🌿 Basil · kitchen window · water ((2026-09-27))
🌸 Orchid · bathroom · water ((2026-09-30))
🌵 Cactus · sunny sill · water ((2026-10-12))
🪴 Monstera · living room · thirsty
`,
    steps: [
      {
        caption: 'My plants, one per line.',
        page: 'p',
        pause: 2200,
      },
      {
        caption: 'Give each kind a soft colour and a card of its own.',
        do: {
          type: 'type',
          after: '~~~ selfscribe',
          text: `
palette
  leaf   #d3f9d8  dark #1f3b29
  bloom  #ffdeeb  dark #45202f
  sand   #fff3bf  dark #3e3517
  pot    #e5dbff  dark #2f2550
class shelf  { grid 2  gap 10px }
class plant  { margin 0  pad 0.8em 1em  round 18px  line-height 1.45 }
line  🌿 _  -> div.plant  group div.shelf  keep  { on leaf }
line  🌸 _  -> div.plant  group div.shelf  keep  { on bloom }
line  🌵 _  -> div.plant  group div.shelf  keep  { on sand }
line  🪴 _  -> div.plant  group div.shelf  keep  { on pot }
word  ·  -> br`,
          draw: 'end',
        },
        page: '.shelf',
        pause: 2600,
      },
      {
        caption: 'Each date becomes a countdown to the next watering.',
        do: { type: 'type', after: 'word  ·', text: '\ninline  ((_))  -> until  verbatim', draw: 'end' },
        page: '.selfp-until-when',
        pause: 2400,
      },
      {
        caption: 'And a gentle nudge for the thirsty one.',
        do: { type: 'type', after: 'inline  ((_))', text: '\npalette  thirsty  #ff8787  dark #c92a2a\nword  thirsty  -> mark.thirsty  { on thirsty  pill  pad 0.1em 0.6em  semibold }', draw: 'end' },
        page: '.thirsty',
        pause: 3200,
      },
    ],
  },
  {
    id: 'trip',
    level: 'Boss',
    title: 'Plan a whole trip',
    promise: 'Packing, route, nights, budget and dinner, in one file.',
    icon: 'map',
    start: `~~~ selfscribe
use markdown
~~~
# Portugal in October

Leaving ((2026-10-17 09:40))
`,
    steps: [
      {
        caption: 'A trip, from one heading and a date.',
        page: 'h1',
        pause: 2000,
      },
      {
        caption: 'First the rules: colours, dates, data, drawings, and an A5 page.',
        do: {
          type: 'type',
          after: 'use markdown',
          text: `
use data
set page A5 margins narrow
palette
  sea   #1971c2  dark #74c0fc
  sun   #f08c00  dark #ffc078
line    Leaving _  -> p.leaving  keep  { semibold  sea  line left 4px sun  pad left 0.6em }
inline  ((_))  -> until  verbatim
line    progress: _  -> progress
block   ${FENCE} flow ... ${FENCE}   -> flow   verbatim
block   ${FENCE} chart ... ${FENCE}  -> chart  verbatim
block   ${FENCE} poll ... ${FENCE}   -> poll   verbatim`,
          draw: 'end',
        },
        page: '.leaving',
        pause: 2400,
      },
      {
        caption: 'What to pack, counted as you tick.',
        do: {
          type: 'type',
          after: 'Leaving ((',
          text: `

## Pack

progress: Packed
- [x] Passports
- [x] Rail tickets
- [ ] Walking shoes
- [ ] Charger`,
          draw: 'end',
        },
        page: '.self-progress',
        pause: 2400,
      },
      {
        caption: 'The route, as boxes and arrows.',
        do: {
          type: 'type',
          after: '- [ ] Charger',
          text: `

## Route

${FENCE}flow
set direction=LR
node lis "Lisbon" :start
node por "Porto"
node dou "Douro valley"
node home "Home" :end
link lis -> por "train"
link por -> dou "boat"
link dou -> home "plane"
${FENCE}`,
          draw: 'end',
        },
        page: '.selfp-fl-svg',
        pause: 2600,
      },
      {
        caption: 'Where we sleep, night by night.',
        do: {
          type: 'type',
          after: 'link dou -> home',
          text: `
${FENCE}

## Nights

${FENCE}data stays as gantt by arrive to leave
place, arrive:date, leave:date
Lisbon, 2026-10-17, 2026-10-19
Porto, 2026-10-19, 2026-10-22
Douro valley, 2026-10-22, 2026-10-24`,
          draw: 'end',
        },
        page: '.v-gantt',
        pause: 2400,
      },
      {
        caption: 'What it costs.',
        do: {
          type: 'type',
          after: 'Douro valley, 2026-10-22',
          text: `
${FENCE}

## Budget

${FENCE}chart
type: hbar
values: yes
prefix: €
Item, Cost
Rooms, 540
Food, 300
Boat, 90
Trains, 64`,
          draw: 'end',
        },
        page: '.selfp-chart-svg',
        pause: 2400,
      },
      {
        caption: 'And a vote on the last dinner.',
        do: {
          type: 'type',
          after: 'Trains, 64',
          text: `
${FENCE}

## Last night

${FENCE}poll
Where shall we eat in Porto?
- Fish by the river (3)
- The tasca on the hill (5)
- Picnic on the bridge (1)`,
          draw: 'end',
        },
        page: '.selfp-poll-root',
        pause: 2600,
      },
      {
        caption: 'One file to keep planning in, and to print as a booklet.',
        page: 'h1',
        pause: 3400,
      },
    ],
  },
];

export function tutorial(id: string): Tutorial | undefined {
  return TUTORIALS.find((t) => t.id === id);
}
