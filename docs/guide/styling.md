# Looks and colours

Three things change how a document looks. Each lives in a different place.

| | What it changes | Where you change it | Saved in the file? |
|---|---|---|---|
| **The app** | The editor's theme, text size, focus mode. | **Settings** (Ctrl+,) | No. It follows you. |
| **The page** | The overall look, fonts, paper, width, language. | **Look** in the status bar, **File › Page setup…** | Yes, as `set` lines. |
| **The marks** | What `**bold**`, `SHALL` or `Ana: hi` looks like. | The Inspector, or CSS in a rule. | Yes, in the rules. |

The page and the marks go with the file into every export. The app's theme stays in the app.

## Pick a look

Click **Look** in the status bar and pick one. The menu shows each look on your own document, and
a click writes one line in the rules block:

```
set style paper numbered
```

Looks add up. `paper`, `newspaper` and `academic` are whole looks. `dark` and `light` set the
page colour. `wide` and `compact` change the spacing. `serif`, `sans`, `mono` and `justified`
change the type. `numbered`, `dropcap` and `columns` change the structure. A look never changes
your rules' own CSS, only the page around it.

The other page settings are one line each too. **File › Page setup…** writes them for you:

```
set font   Literata                # the text's typeface
set page   A4 portrait margins normal
set width  40em                    # the reading column
set lang   en-GB                   # spelling, hyphenation, screen readers
```

### The width on screen

The width follows what you are doing. **Source** uses the whole window, like a code editor.
**Hybrid**, **Write** and **Preview** keep a reading column. A document that is wide by nature,
such as a board or a wide table, uses the whole window by itself.

**View › Full width** switches it for you alone, and remembers your choice for each document and
mode. A document decides for everyone with `set width 40em` or `set width full`.

## Colour a mark

Put the caret on the text, open the **Inspector** and press **Change how it looks…**. Pick
colours, weight and spacing, and the Inspector writes the CSS into the rule.

Or write the CSS yourself, in braces at the end of the rule:

```
line  !! _   -> p       { color: crimson; font-weight: 700 }
word  SHALL  -> strong  { color: #c92a2a }
```

It is plain CSS for everything the rule makes. A small swatch sits beside each colour in the
rules block. Click it to pick another colour.

## Name your colours once

When the same colour appears in several rules, give it a name in a **palette** and use the name
instead. Here one blue is written three times:

```
~~~ selfscribe
use markdown
word    NOTE:  -> strong  { color: #0b6e8a }
line    !! _   -> p       { border-left: 3px solid #0b6e8a; padding-left: .8em }
inline  ==_==  -> mark    { background: color-mix(in srgb, #0b6e8a 15%, transparent) }
~~~
NOTE: the ferry leaves at six.

!! The last boat is at nine.

Bring ==cash== for the market.
```

With a palette it is written once, and each rule says `var(--harbour)`:

```
~~~ selfscribe
use markdown
palette  harbour  #0b6e8a
word    NOTE:  -> strong  { color: var(--harbour) }
line    !! _   -> p       { border-left: 3px solid var(--harbour); padding-left: .8em }
inline  ==_==  -> mark    { background: color-mix(in srgb, var(--harbour) 15%, transparent) }
~~~
NOTE: the ferry leaves at six.

!! The last boat is at nine.

Bring ==cash== for the market.
```

To change the blue, change one line.

- A name starts with a lower-case letter, then lower-case letters, digits and `-`.
- Write one `palette` line per colour, or `palette` alone with the entries indented under it.
- A value is any CSS colour: `#0b6e8a`, `teal`, `rgb(11 110 138)`, `color-mix(…)`.

### Give a colour a dark version

Add `dark` and a second colour. It is used whenever the page is dark:

```
palette  harbour  #0b6e8a  dark #6cc8e0
```

The page is dark in a dark theme, with `set style dark`, and in an export with dark colours.
A dark page prints light, with the first colour.

You do not have to pick the shade yourself. Click the swatch beside the colour and choose
**Add a shade for dark pages**: it writes a readable one for you.

### Put text on a colour

Every hex or `rgb()` colour in the palette also gets `--on-NAME`: near-black or white,
whichever reads better on it, worked out for each shade. Use it for badges and bubbles:

```
palette  todo  #c2410c  dark #ff922b
word  TODO  -> span.todo  { background: var(--todo); color: var(--on-todo); padding: 0 0.4em }
```

White reads on the dark orange and near-black on the light one, so the badge stays readable
in both. Write an `on-todo` entry yourself to choose a different text colour.

### Make tints and gradients from a colour

An entry can use an earlier one. `color-mix()` makes a paler or deeper version of it:

```
~~~ selfscribe
use markdown
palette
  harbour  #0b6e8a  dark #6cc8e0
  tint     color-mix(in srgb, var(--harbour) 15%, transparent)
  deep     color-mix(in srgb, var(--harbour) 70%, black)
  band     linear-gradient(90deg, var(--tint), transparent)
line  !! _  -> p  { color: var(--deep); background: var(--band); border-left: 3px solid var(--harbour); padding: .3em .8em }
~~~
!! The last boat is at nine.
```

`tint` is 15% harbour and the rest transparent, a pale wash that lets the page show through.
`deep` is harbour darkened with black. Both follow harbour's dark version by themselves, so
they need no `dark` of their own.

Gradients are entries too. A gradient cannot take `dark`, so build it from palette colours, as
`band` is, and it follows them.

### Let the editor help

- **Swatches.** Each colour in the rules block has a swatch. The swatch beside `var(--harbour)`
  changes the palette entry, so every rule that uses it follows.
- **The picker.** It has a colour square, hue and transparency, a hex field, the document's own
  colours, and **Add a shade for dark pages** on a palette entry.
- **Completion.** Type `var(--` and the palette's names are offered.
- **Tidying.** **Make a palette from repeated colours**, in the command palette (Ctrl+K), names
  each hex colour your rules use more than once and writes `var(--name)` in its place.
- **Contrast.** The rules block warns when a colour is hard to read on a light or a dark page,
  and offers a fix.

### Recolour a rulebook

Palette entries come in with `use`, like rules. A later entry with the same name replaces the
earlier one, so one line after the `use` recolours a rulebook:

```
use ./house-style.self
palette  brand  #c92a2a  dark #ff8787
```

The new entry replaces all of the old one, so give it its own `dark` again. The editor says
so when it drops one, and when a rulebook `use`d below your own entry replaces it (write your
entry after the `use` line).

## Share styling between rules

Rules that should look alike share a **class**, styled once with `class NAME { css }`. Each
rule adds only what differs:

```
~~~ selfscribe
use markdown
palette
  rust     #c2410c  dark #ff8a4c
  harbour  #0b6e8a  dark #6cc8e0
class badge  { font-size: .75em; font-weight: 700; padding: .15em .45em; border-radius: 5px; color: white }
word  TODO  -> span.badge  { background: var(--rust) }
word  DONE  -> span.badge  { background: var(--harbour) }
~~~
TODO book the ferry. DONE pay the harbour fee.
```

A rule's own CSS wins over its class. A class also styles what `group` and `split` make: the
wrapper around a group, or the pieces of a split line.

```
line   - _  -> li  group ul.stops
class  stops  { list-style: square }
```

A name starts with a letter, then letters, digits, `-` and `_`. A later `class` with the same
name replaces the earlier one.

### Add a separator, or style what is inside

```
line   > _  -> nav  split "/" span.crumb
class  crumb::after  { content: " › "; opacity: .5 }
class  crumb:last-child::after  { content: none }
class  card h3  { margin-top: 0 }
```

After the name you can write `::before`, `::after`, `::marker`, `:hover`, `:first-child`,
`:last-child` or `:nth-child(2n+1)`, and one element inside the class (`card h3`, or
`card > p` for a direct child). Write the character itself in `content`: backslash escapes
such as `"\203A"` are left out, and so is `>`.

## Choose fonts

For the whole document, pick fonts in **File › Page setup…**. It writes `set font` for the text
and `set heading-font` for headings:

```
set font          Literata
set heading-font  Inter
```

Any font from the gallery or installed on your computer works. Where the font is missing, the
look's own font is used.

In a rule, use the page's fonts rather than naming one. `var(--doc-font-ui)` is a sans-serif for
labels and badges, and `var(--doc-font-mono)` is for code:

```
class badge  { font-family: var(--doc-font-ui); font-size: .75em }
```

`var(--doc-font)` and `var(--doc-font-heading)` are the text's and the headings' fonts.

## Give a document its own theme

A document can colour the whole app while it is open:

```
set theme cyber-dark
```

The app takes that theme while you look at the document. Go to another tab or Home and your own
theme comes back. The name is one of the themes in the theme picker, such as `sepia`, `nord`
or `dracula`.

- The theme picker in the status bar says when a document is choosing.
- **File › Export…** exports the document in its theme. **Colours** in the export dialog chooses
  another.
- To keep your own theme always, turn off **Settings › Appearance › Documents choose the theme**.

## Add your own CSS

For one document, choose **View › Custom CSS…**. It adds a style block at the end of the
document, with a live preview:

````
```style
h1 { text-align: center; }
blockquote { border-left-color: var(--harbour); }
```
````

It also adds the rule that makes the block work: `block  ``` style ... ```  -> style  verbatim`.

For every document of a folder, choose **View › Style every document of the folder
(selfscribe.css)…**. It edits `selfscribe.css` at the top of the folder.

To change the page's own colours, set its tokens: `--doc-bg`, `--doc-fg`, `--doc-heading`,
`--doc-link` and the others in [Reference](reference.md#the-pages-colours-and-fonts).

## Which wins

From weakest to strongest:

1. The built-in page.
2. The look (`set style`) and the page settings (`set font`, `set width`).
3. Classes.
4. Rules: a rulebook's first, then the document's own. A rule's CSS always shows, whatever the
   look.
5. The folder's `selfscribe.css`, then the document's style block.

Within one kind, the later line wins. That holds for palette entries too.

## Next

- [Pages and export](pages-and-export.md): paper, slides, print and PDF.
- [Reference](reference.md): every `set` line and look word.
- [Recipes](cookbook.md): rules to copy.
