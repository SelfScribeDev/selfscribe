~~~ selfscribe
use ./guide.self
~~~
# Rules

When what you write has a shape of its own, such as a chat, a script or a contract, a few
rules of your own make it read naturally as text and look right on the page.

## Read a rule

```
line   Ana: _   -> p.ana   { steelblue  bold }
```

Read it left to right. `line` says where to look, `Ana: _` is the pattern, `p.ana` is what it
becomes, and the braces say how it looks, in plain words. In the pattern, `_` stands for the
text that varies, and that text is kept. Separate the parts with spaces, and start a comment
with `#`.

In the braces, a colour on its own is the colour of the text, and the other words say the rest:
`bold`, `italic`, `small`, `pad 0.4em 1em`, `line below`, `round`, `on gold` for a background,
`card` or `chip` for a ready-made look. [Reference](reference.self#style-words) lists them all.
For what no word says, write CSS after a `;`: `{ card; position: sticky; top: 0 }`.

## Choose where a rule looks

```demo
~~~ selfscribe
use markdown
word    SHALL            -> strong  { crimson }
line    // _             -> p       { faint }
inline  ==_==            -> mark
block   ::: tip ... :::  -> aside   { line left 3px teal  pad left 1em }
~~~
The tenant SHALL keep the ==garden== tidy.

// Check the lease dates.

::: tip
Mow before the inspection.
:::
```

| Where | Matches |
|---|---|
| `word` | A word or phrase anywhere outside code. |
| `line` | A whole line. A trailing `_` takes the rest of it. |
| `inline` | A piece of a line between two marks you type, such as `==_==` or `[[_]]`. |
| `block` | An opening line, the lines after it, and a closing line. ` ... ` stands for the lines. |

There are no regular expressions. When two rules could match, the longer pattern wins.

## Mark a word that follows a sign

In a `word` rule, `_` takes one word, so a sign needs no closing mark:

```demo
~~~ selfscribe
use markdown
word  @_  -> span  keep  { teal  semibold }
word  #_  -> span  keep  { on #e6fcf5  pad 0 0.3em  round 4px }
~~~
@ana, the boat leaves from #pier-4 at nine.
```

The comma after `@ana` stays outside, and `keep` shows the sign as well as the word.

## Change how a rule behaves

Words after what the rule becomes change how it works:

| Option | What it does |
|---|---|
| `group ul` | Wraps neighbouring matches in one element: `line - _ -> li group ul` makes one list. |
| `nest` | Puts more-indented lines inside, for outlines and replies. |
| `fold` | Lets the section fold away, like a heading. |
| `split "," td` | Cuts the line into pieces at each comma, each piece a `td`. |
| `keep` | Keeps the marks in the output. |
| `bound` | Matches only at the edges of words. |
| `verbatim` | Applies no other rules inside, as in code. |
| `key Ctrl+Shift+H` | Applies the rule from the keyboard: it wraps the selection, or turns the line into it. |
| `as NAME` | Names the rule, for `off NAME` and the Inspector. |

## Give the page a look

Click **Look** in the status bar, or write one line:

```demo
~~~ selfscribe
use markdown
set style paper numbered
~~~
# The harbour

## The market
Fish from six, bread from seven.

## The ferry
Every hour, on the hour.
```

Look words add up. `paper`, `newspaper` and `academic` are whole looks. `dark` and `light` set
the page colour, `wide` and `compact` the spacing, and `serif`, `sans`, `mono` and `justified`
the type. `numbered`, `dropcap` and `columns` change the structure.

**File › Page setup…** writes the other lines for you: `set font Literata`,
`set heading-font Inter`, `set width 40em` for the reading column, and `set lang en-GB` for
spelling and hyphenation. `set theme sepia` colours the whole app while the document is open.

## Name your colours once

Write each colour once in a **palette** and use it by its name. The colour after `dark` is for
dark pages. `tint harbour 14%` is a faint background of it and `harbour 40%` the colour faded,
and both follow the dark shade by themselves:

```demo
~~~ selfscribe
use markdown
palette  harbour  #0b6e8a  dark #6cc8e0
word  NOTE:  -> strong  { harbour }
line  !! _   -> p  { tint harbour 14%  line left 3px harbour  pad 0.3em 0.8em }
~~~
NOTE: the ferry leaves at six.

!! The last boat is at nine.
```

Each colour also gets a text colour that reads on it, near-black or white: `{ on harbour }`
puts the text on the colour. In CSS the colour is `var(--harbour)` and its text colour
`var(--on-harbour)`.

::: tip
**Make a palette from repeated colours**, in the palette, names each colour your rules repeat
and writes `var(--name)` in its place.
:::

## Style several rules alike

Rules that should look alike share a **class**, styled once. Each rule adds only what differs:

```demo
~~~ selfscribe
use markdown
class badge  { sans  bold  size 0.72em  line-height 1.6  pad 0 0.5em  round 5px }
word  TODO  -> span.badge  { on #c2410c }
word  DONE  -> span.badge  { on #0b6e8a }
~~~
TODO book the ferry. DONE pay the harbour fee.
```

A rule's own style wins over its class. A class also styles what `group` wraps and the pieces
of `split`. After the name, a class may take a pseudo-element and one element inside:
`class crumb::after { text " › " }`, `class card h3 { margin 0 }`.

## Add CSS of your own

**View › Custom CSS…** adds a style block at the end of the document, and the rule that makes
it work:

````
block  ``` style ... ```  -> style  verbatim
````

**View › Style every document of the folder** edits `selfscribe.css` at the top of the folder.
The page's own colours are tokens such as `--doc-bg` and `--doc-link`, listed in
[Reference](reference.self#the-pages-colours-and-fonts).

## Let the text draw itself

`draw` turns what is typed into a picture of it: a bar, stars, a small chart, a switch, a sum with
its answer. `show` puts other words in place of the ones typed.

```demo
~~~ selfscribe
use markdown
inline  bar[_]   -> span.bar    { draw bar teal }
line    steps: _ -> p.steps     { draw track teal }
word    asap     -> span.soon   { show "as soon as possible" }
~~~
The hull is bar[70%] done. Reply asap.

steps: plan > [glue] > paint
```

Drag a bar, tap a star or a switch, pull a number of a chart: the text changes with it. It is
still text, so copying, searching and undo work as always.

`use drawings` brings a mark for each of the thirty: `{bar 70%}`, `{stars 4/5}`, `{line 3 5 4 8}`,
`{switch on}`, `{sum 12 + 30 =}`. The [fonts page](https://selfscribe.dev/fonts.html) shows them all.

`use wording` underlines worn phrases and long ways round as you write, and names the shorter
way when you point at one. `off just` leaves one word alone.

Three more are under **Start › Examples**: *Grammar slips* marks "could of" and "the the",
*AI phrases* marks "let that sink in" and its kind, and *Cover secrets* hides keys and spoilers
until you point at them.

## Say what goes first when the page gets shorter

**View › Make the page shorter** has one slider. It takes out filler, then asides, then sentences
that only add detail, until the main points are left. Your file stays as it is. `drop` says when
the text of a rule goes: `drop 1` first, `drop 5` last, `drop never` not at all.

```
inline  ((_))  -> span.aside   { muted  drop 2 }
line    !! _   -> p.alarm      { crimson bold  drop never }
```

The words it takes out are English. In another language, only what your rules `drop` goes.

## Borrow rules

```
use markdown              # a built-in rulebook
use ./house-style.self    # rules kept in a file beside this one
off inline **_**          # switch off one borrowed rule
```

Your own rules win over borrowed ones. To keep rules for other documents, choose
**More › Save to a rulebook…** in the Inspector, then `use` it by name. A palette line after a `use` line
recolours what it borrowed.

## Make your own notation

A plugin's language can be long. A `rewrite` lets you write a short form and spells out the
long one:

````
rewrite block ``` route ... ``` -> flow
  line   _1: _2    ->  node _1 "_2" :service
  line   _1 > _2   ->  _1 -> _2 moving
  first            ->  set direction=LR
````

With this rule, a `route` block of `pier: Ferry pier` and `pier > island` is drawn as a flow
diagram.
Each indented `line` is a shortcut: its left side is what you write, its right side what it
stands for, and `_1`, `_2` carry the text across. `first` and `last` add a line at the top or
the end. Lines that fit no shortcut pass through as written.

## Let the editor write the rule

Select an example of your mark, such as `!! careful !!`, and choose
**Make a rule from the selection…** in the Inspector. The wizard marks the part that varies,
and **Add another example** helps it tell the mark from the text. When you repeat a mark no
rule covers, the Inspector offers to make the rule.

To change a mark you already use, put the caret on it and choose
**More › Change this rule's mark…**. Every use in the document is rewritten as one step.

## Rules to copy

**Chat bubbles.** `group div.chat` wraps each run of messages in one element, and `class chat`
styles it.

```demo
~~~ selfscribe
use markdown
class chat  { column  gap 0.35em }
class msg   { round 14px  pad 0.35em 0.8em  max-width 75% }
line  Ana: _  -> div.msg  group div.chat  { on #e7f0ff  sit left }
line  Me: _   -> div.msg  group div.chat  { white on #1864ab  sit right }
~~~
Ana: Are you on the 9:40?
Me: Running. Hold the gangway!
Ana: Too late, see you on the next one.
```

**Chips, keys and notes to yourself.** `split` cuts one line into chips, and `hidden` keeps a
line in the file and off the page.

```demo
~~~ selfscribe
use markdown
line    facts _  -> div  split "|" span.fact  { row }
class   fact     { pill  on #fff4e6  pad 0.2em 0.8em }
inline  [[_]]    -> kbd
line    // _     -> hidden
~~~
facts 40 min | Serves 6 | Easy

Press [[Ctrl]] + [[P]] to print the recipe.

// Check the oven temperature.
```

The examples, under **File › New from… › An example…**, show many more at full size.

## Find out why a rule does nothing

- A problem shows on the rule's line and in the status bar, often with a fix.
- With the caret on a rule, the **Inspector** says what it matches and how often. On any text,
  it says which rule made it and which rules it won over.
- An inline pattern needs a mark at both ends: `==_==` works, `_!` does not.
- The longer pattern wins: `**_**` beats `*_*`, whichever comes first.

=> [Data](data.self) Tables, views, sums and forms.
=> [Reference](reference.self) Every word of the rules block.
=> [Pages and export](pages-and-export.self) Paper, slides and exports.
