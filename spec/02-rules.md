# 02 The rule language

A rule says **where** something can match, **what** it looks like, and **what it becomes**.
Optional words after that say how neighbours combine and how it is styled.

## 1. Short form (one line)

```
WHERE  PATTERN  ->  TARGET [attr=value ...] [slot ...] [modifiers ...] [{ css }] [as NAME]
```

```
~~~ selfscribe
inline  **_**             -> strong
inline  *_*               -> em
inline  `_`               -> code            verbatim
inline  [_](_)            -> a href=_2
inline  ![_](_)           -> img alt=_1 src=_2
inline  :_:               -> emoji
inline  ~~_~~             -> del
inline  ==_==             -> mark
line    # _               -> h1              fold 1
line    ## _              -> h2              fold 2
line    ### _             -> h3              fold 3
line    - _               -> li              group ul   nest
line    * _               -> li              group ul   nest
line    _#. _             -> li              group ol   nest
line    > _               -> p               group blockquote
line    | _ |             -> tr              group table  split "|" td
line    ---               -> hr
line    - [ ] _           -> li.task         group ul   input=checkbox
line    - [x] _           -> li.task.done    group ul   input=checkbox checked
line    // ! _            -> p.critical      { color: crimson; font-weight: 600 }
line    // ~ _            -> p.note          { color: steelblue }
block   ``` _ ... ```     -> code lang=_1    verbatim
block   ``` mermaid ... ``` -> mermaid       verbatim
block   ::: spoiler _ ... ::: -> details summary=_1
block   <!-- ... -->      -> hidden          verbatim
block   $$ ... $$         -> math            verbatim
word    TODO:             -> span.todo       { color: orange; font-weight: 600 }
~~~
```

Columns are separated by one or more spaces. `->` is the only required separator (the first
whitespace-delimited `->`; write `\->` for a literal arrow), so the pattern may contain single
spaces (`// ! _`). Runs of spaces inside a pattern collapse to one; two literal spaces are
written `\ \ `. After the target, attributes, slot tokens, modifiers, the `{ css }` block and
`as NAME` may come in any order.

A `#` preceded by two or more spaces and followed by a space or end of line starts a trailing
comment, unless it is the first token after the keyword (so `line  # _  -> h1` is a heading
rule) or inside quotes or braces.

## 2. WHERE

| WHERE | Matches | Notes |
|---|---|---|
| `inline` | a span inside a line's text | must start and end with a literal; slots are non-greedy up to the next literal and never empty |
| `line` | a whole line, after indentation | anchored at both ends; a trailing `_` captures the rest of the line |
| `block` | an opening line, a multi-line body, a closing line | pattern must contain ` ... ` |
| `word` | a literal token, or a mark and one word, anywhere in text, outside verbatim | at most two slots, each one word (§3); needs a literal; respects word boundaries on alphanumeric edges |

Matching happens in that priority: block, then line, then inline and word inside the
resulting text nodes. Inline never crosses a line boundary. Consecutive lines that no rule
matches merge into one paragraph `p`.

## 3. PATTERN

- Everything is literal except slots, the digit slot, `...`, and `\`.
- The slot character is `_` by default. `_` is a capture slot, `_1`..`_9` a numbered one.
  Slots are numbered left to right; `_` alone means "the next number". At most 9 slots; two
  slots with no literal between them are an error.
- `_#` is a **digit slot**: one or more ASCII digits. It is never content (`_#. _` matches
  `1.`, `2.`, `10.`), but an attribute may read the first one as `_#` (`value=_#`,
  `group-start=_#`, D141).
- `set slot CHAR` changes the slot character for the rules that follow it in the same
  file, so a Markdown-heavy file can write `set slot $` and then `**$**`, `\_\_$\_\_`
  becomes `__$__`. Attribute references use the same character (`href=$2`). The choice
  is per file; imports keep their own.
- In a `word` pattern a slot matches **one word** (D133): letters, digits and `_` (Unicode
  ones too), with `-`, `.`, `:` and `/` allowed between them, starting and ending with a
  letter, digit or `_`. A trailing `.`, `,`, `;`, `:`, `!`, `?` or `)` stays outside, so
  `word @_ -> span.mention` turns `@9:30,` into a mention of `9:30`. A slot followed by a
  literal stops at the first place in the word where that literal matches (`#_/_`, `_%`).
  A word pattern has one or two slots and at least one literal, and no digit slot. It never
  starts right after a letter, digit or `_` (`email@host` is not a mention), and the word is
  content that is not scanned for further rules.
- `...` in a `block` pattern separates the opening line, the body, and the closing line.
  Each space in the opening or closing segment matches zero or more spaces, so a pattern of
  three backticks, `_`, `...`, three backticks means: the opening line is three backticks
  followed by slot 1 (may be empty, with or without a space), the body is every line up to a
  line that is exactly three backticks. An all-literal opening segment also allows the
  one-line form `<!-- note -->`.
- `\` escapes the next character in the pattern (so `\_` matches a literal underscore).
- A pattern with no slots on a `line` rule matches a whole line exactly (`---`).
- **Longest pattern wins** when two rules could match at the same position (length = count of
  literal characters). `**_**` beats `*_*`. Ties go to the rule defined last (so a document
  overrides an import). For inline rules the leftmost start wins first. Word rules take part
  on the same terms, so `word @ana` beats `word @_` on `@ana`.
- A closing literal made of one repeated character (`**`) slides to the end of a run of that
  character, so `***c***` is `<strong><em>c</em></strong>`.
- No regular expressions in short form. See full form for the escape hatch.

## 4. TARGET, attributes, modifiers

**TARGET** is one word, optionally with classes: `p`, `p.note`, `li.task.done`.

- If it is an allowlisted HTML element name, the HTML renderer emits that element.
- Otherwise it is a **plugin target** looked up in the host registry (`emoji`, `mermaid`,
  `math`, `csv`, `tsv`, `var`, `include`). Unknown targets render as
  `<div class="self-unknown" data-target="x">` around the content and add a diagnostic.
- Two reserved targets: `hidden` (emit nothing) and `text` (emit the content unwrapped).

**Attributes** are `name=value`. A value may be a slot (`href=_2`), a quoted string
(`class="x y"`, `style="color: _1"` where `_1` inside quotes is replaced by the slot text), or
a bare word. A slot referenced by an attribute is consumed and not rendered as content.
Unnamed slots become the node's content in order, unless bare slot tokens after the target
list the content explicitly: `[url]_[/url] -> a href=_1 _1` shows the URL as the link text.

**Modifiers** (bare words, any order, after the target):

| Modifier | Effect |
|---|---|
| `verbatim` | content is not scanned for further rules; whitespace preserved |
| `group X` | consecutive siblings from this rule (or rules sharing group X) are wrapped in one X; a `group-NAME=` attribute goes on the wrapper, from its first member (D141) |
| `nest` | more-indented following lines become children of this node (lists) |
| `split "S" T` | split the content on literal S, wrap each trimmed piece in T (table cells) |
| `fold N` | this node starts a foldable section that ends at the next `fold` node with level <= N |
| `fold` | foldable section is the node's indented children (line rule) or body (block rule) |
| `keep` | keep the matched delimiters in the output (default is to drop them) |
| `bound` | the match may not start right after, or end right before, a letter, digit or `_` |
| `url` | on a `word` rule with a slot: the slot takes a whole URL, not one word (D141) |
| `input=KIND [checked]` | prepend an input control (checkbox, text, radio) |
| `key SHORTCUT` | editor only: the shortcut applies the rule (`key Ctrl+B`, `key Ctrl+Shift+8`, D122); no effect on output |
| `as NAME` | give the rule a name for `off NAME`, inspector display, style class, and full form |

**Style** is a `{ ... }` block containing plain CSS declarations. The renderer
generates a class per rule (its `as` name, else `self-r12` for rule 12) and emits one `<style>`
block with an origin comment per rule. A rule's style is for its own elements: when another
rule writes its `as` name as a class (`-> div.box`, `group ul.box`, `class=box`), its class is
`self-r12` beside the name, with an `info` note (D264); `class NAME { … }` styles every element
with a class. The block holds style words (§4.1), CSS declarations, or both, separated by `;`.
Declarations that could fetch or escape (`url(`, `@import`, `<` ...) are dropped with a
diagnostic.

### 4.1 Style words (D275)

A part of a `{ }` block with no `:` (outside quotes and brackets) is style words: plain words
that stand for CSS. Words are separated by spaces or commas; a word's value follows it.

```
line   ## _      -> div.kicker  { label warm }
word   TODO      -> span        { chip crimson }
block  ::: tip ... :::  -> aside  { callout honey; transform: rotate(-0.5deg) }
class  facts     { row gap 0.5em above 1.3em }
```

**Colours.** A colour is a palette name (`var(--NAME)`), a CSS colour name, `#hex`, or a colour
function (`rgb()`, `color-mix()`, `var()`). A palette name wins over a CSS colour of the same
name; the words are read after the whole rules block, imports included, so the palette may
come later. `doc-NAME` and `on-NAME` name the host's and the palette's own variables, and `ink`
is the text colour (`currentColor`) unless the palette has an `ink`. After a
colour, a percentage fades it (`warm 40%` is
`color-mix(in srgb, var(--warm) 40%, transparent)`), and `dark COLOUR` gives its value on dark
pages, as in a palette (`#333 dark #eee` is `light-dark(#333, #eee)`).

| Words | CSS |
|---|---|
| a colour on its own, `colour C`, `color C` | `color: C` |
| `on C` | `background: C`, and the text colour that reads on it: `var(--on-NAME)` for a palette name, near-black or white for a CSS colour name, a hex or `rgb()` |
| `on C to C … [down\|across\|diagonal]` | `background: linear-gradient(…)`, across by default |
| `background C` | `background: C` (a gradient as for `on`) |
| `tint [C] [N%]` | `background: color-mix(in srgb, C N%, transparent)`; C defaults to the text colour at 7%, a named C to 12% |
| `bold` `semibold` `medium` `heavy` `light` `regular` | `font-weight` 700, 600, 500, 800, 300, 400 |
| `italic` `upright` | `font-style: italic` / `normal` |
| `underline` `strike` `no-underline` | `text-decoration` underline, line-through, none |
| `caps` (`uppercase`) `no-caps` `lowercase` `capitalise` `small-caps` | `text-transform` / `font-variant` |
| `serif` `sans` `mono` | a serif, sans-serif or monospace face |
| `font ui\|heading\|body\|serif\|sans\|mono\|hand` or `font "Name" …` | `font-family`: the page's interface, heading or body face, a stock face, or the names given. `font body mono` (or another stock face after `body` or `heading`) is the page's face, or that face where a host sets none |
| `tiny` `small` `large` `big` `huge`, `size L` | `font-size` 0.75em, 0.85em, 1.15em, 1.4em, 2em, or L |
| `spaced [L]` `tight` | `letter-spacing` L (0.08em), -0.02em |
| `snug` `airy`, `line-height N` | `line-height` 1.2, 1.75, N |
| `left` `right` `centre` (`center`, `centred`) `justify` | `text-align` |
| `nowrap` `balanced` `tabular` | `white-space: nowrap`, `text-wrap: balance`, `font-variant-numeric: tabular-nums` |
| `muted` `faint`, `opacity N` | `opacity` 0.7, 0.5, N |
| `text "…"` | `content` (for `::before` and `::after`; quoted text, `counter(NAME)`, `attr(NAME)`, `var(--NAME)`) |
| `pad [L…]`, `pad SIDE L` | `padding`, 1 to 4 sizes (0.5em 0.8em); or one side: `left`, `right`, `above`, `below` |
| `margin L…`, `margin SIDE L`, `above L`, `below L` | `margin` (one side as for `pad`), `margin-top`, `margin-bottom` |
| `indent [L]`, `first-indent [L]`, `hang [L]` | `margin-left`, `text-indent`, a hanging indent (`padding-left: L; text-indent: -L`); 1.5em |
| `width L` `max-width L` `min-width L` `height L` `min-height L` `max-height L` | the same properties |
| `middle` | `margin-left: auto; margin-right: auto` (a box with a width, in the middle) |
| `gap L [L]` | `gap` |
| `border [L] [solid\|dashed\|dotted\|double] [C]`, `border none` | `border`; what is left out is 1px, solid and the text colour at 15%. A `var()` here is the colour |
| `line above\|below\|left\|right\|around … [L] [STYLE] [C]` | `border-top`, `-bottom`, `-left`, `-right` or `border`, as for `border` |
| `round [L…]` (`rounded`), `pill`, `circle` | `border-radius` L (0.4em), 999px, 50% |
| `shadow [C]` | a soft `box-shadow`, in C when given |
| `row`, `row nowrap` | `display: flex`, wrapping (or not), centred across, gap 0.5em |
| `column` (`stack`) | `display: flex; flex-direction: column`, gap 0.4em |
| `grid`, `grid fit L`, `grid N`, `grid L L …` | `display: grid`, gap 1em; as many 14em (or L) columns as fit, stretched to fill the row; N equal columns; or the widths given |
| `columns N` | `columns: N`, gap 2em (text flowing in N columns) |
| `spread`, `pack left\|middle\|right\|spread`, `align top\|middle\|bottom\|baseline\|stretch`, `grow [N]` | `justify-content: space-between`, `justify-content`, `align-items`, `flex-grow` |
| `sit left\|middle\|right\|stretch` | `align-self` start, center, end, stretch: where one thing sits in the row or column around it |
| `raise [L]` | `vertical-align: L` (0.15em; less than 0 lowers) |
| `inline` `block` `hide` | `display` inline-block, block, none |
| `float left\|right`, `clip`, `scroll` | `float`, `overflow` hidden, auto |
| `tilt N` | `transform: rotate(Ndeg)` |
| `no-bullets`, `bullet "→ "` | `list-style: none; padding-left: 0`, `list-style-type` |
| `keep-together`, `new-page` | `break-inside: avoid`, `break-before: page` |
| `draw NAME` | `--draw: NAME; font-family: var(--draw-NAME, "Selfscribe NAME"), …; letter-spacing: 0; font-feature-settings: "calt"`, and one line for those that are not words. The text draws itself (§4.2) |
| `show "…"` | `--show: "…"` and a `::before` that shows it in place of the text, which keeps no room and is still what is copied |
| `drop N`, `drop never` | `--drop: N`, N from 1 to 5: when a reader shortens the page this goes at step N (1 first), or never (§4.3) |
| `card [C]` | padding 1em 1.2em, corners 0.6em, a faint border and background in C (the text colour) |
| `chip [C]` | an inline pill: padding 0.1em 0.6em, 0.85em, a 13% background of C, text in C when given |
| `label [C]` | small bold capitals in the interface face, spaced, text in C when given |
| `callout [C]` | padding 0.7em 1em, a 4px line on the left in C and an 8% background of it |

L is a size: a number with a unit (`1.2em`, `12px`, `50%`, `1fr`), `0`, `auto`,
`max-content`, `min-content`, `fit-content`, or `calc()`, `min()`, `max()`, `clamp()`, `var()`.
N is a number.

- **Later wins.** The defaults some words bring (a `row`'s gap, a `card`'s padding, the text
  colour `on` picks) come first, then every word and declaration in the order written. So
  `{ pad 2em card }` keeps 2em, `{ white on warm }` keeps white, and `{ row; gap: 2em }` has
  a 2em gap.
- **Mistakes are warnings** at the braces, and the word is skipped: an unknown word (with the
  closest word, "did you mean 'bold'?"), a word missing its value (with an example), or a CSS
  property written without its colon (with the declaration to write). A palette name that is
  also a style word is a colour only where a colour is expected (`border line`,
  `colour line`); on its own it is the word.
- **What was written is kept.** The rule table has the expanded CSS (`style`) and the parts as
  written (`style_src`); converting a rule between its forms writes the words back.

### 4.2 Drawings (D287)

`draw NAME` shows the text a rule holds as a picture made from it, while the text stays what was
typed: it is still selected, copied, searched and edited as text.

```
inline  bar[_]    -> span.bar     { draw bar harbour }
word    ETA _     -> span.eta     { draw clock }
```

A drawing is a font (`packages/selfscribe-font`), named `"Selfscribe NAME"`: the browser puts the
picture in place of the letters. A host names the fonts with that package's `assets/draw.css`,
and a browser fetches one only when a document uses it; `--draw-NAME` puts another font in its
place (the package has some with book letters: `"Selfscribe metric serif"`). A host without the
fonts still shows the text. The picture takes the text's colour. Text a drawing does not know
is shown as it is, and a sum it cannot be sure of has no answer.

| Name | Reads | Shows |
|---|---|---|
| `bar` | `#####---` | Marks, a percentage or a fraction as a bar: `#####---`, `40%`, `7/10`. |
| `slider` | `40%` | A percentage or a fraction on a track with a knob. |
| `pie` | `40%` | A percentage or a fraction as a slice of a pie. |
| `ring` | `3/4` | A percentage or a fraction as part of a ring. |
| `bars` | `7 6 8 5 7 4 9` | Numbers as bars, to the scale of the largest. |
| `line` | `3 5 4 8 6 9` | Numbers as a line, to the scale of the largest. |
| `heat` | `1 4 2 8 5 7` | Numbers as cells, darker for more. |
| `change` | `+12%` | Up is green with an arrow, down is red. |
| `stars` | `4/5` | A rating: `4/5`, `3.5/5`, or `***..`. |
| `dots` | `7/10` | A small fraction as dots: `7/10`, or a number alone. |
| `tick` | `[x] [ ] (o) ( )` | `[x]` and `[ ]` as boxes, `(o)` and `( )` as round ones. |
| `switch` | `on` | `on` and `off`, `yes` and `no`, `[x]` and `[ ]` as a switch. |
| `track` | `idea > [draft] > done` | Steps joined by a line, the one in brackets being where things are. |
| `tabs` | `[Day] Week Month` | A row of tabs, the one in brackets being open. |
| `keys` | `Ctrl+Shift+P` | Key names as keys of a keyboard. |
| `swatch` | `#0b7a75` | A colour code with its colour beside it. |
| `cover` | `the butler` | Covered up, but still there to copy. |
| `tally` | `13` | A number, or `\|\|\|\|\|\|\|`, as strokes in fives. |
| `beats` | `x--x--x-` | A drum pattern: `x` is a hit, `X` a hard one, `-` a rest. |
| `chords` | `Am C G` | Guitar chords with their shape beside them. |
| `knit` | `kkppkkoo` | A row of stitches: `k` knit, `p` purl, `o` a hole, `-` none. |
| `dice` | `5 3` | The numbers 1 to 6 as dice. |
| `clock` | `14:30` | A time with its clock face. |
| `hours` | `9:00-17:30` | From one time to another, on the bar of a day. |
| `sum` | `347 + 589 =` | Whole numbers added, taken away, multiplied or divided: the answer follows the `=`. |
| `metric` | `26.2 miles` | Miles, feet, pounds, gallons and °F shown in metric. |
| `imperial` | `42 km` | Kilometres, metres, kilos, litres and °C shown in imperial. |
| `roman` | `2 14 99` | Numbers up to 999 in Roman numerals. |
| `morse` | `sos` | Letters and digits in Morse code. |
| `sort` | `31415926` | The digits of a number put in order. |

### 4.3 A shorter page (D288)

A host may let the reader set how long a page is, from all of the text down to its core, in five
steps (`selfscribe/length`). `drop 1` to `drop 5` says at which step what a rule holds folds away,
and `drop never` that it stays, whatever is inside it.

```
inline  ((_))   -> span.aside   { muted  drop 1 }
line    more: _ -> p.more       { drop 3 }
word    Kestrel -> b.product    { drop never }
```

It is a wish, not a look: nothing changes until a reader asks for less, the source is untouched, and
a host without the feature shows all of the text. English prose also loses what says little: set
phrases and filler (1); asides and words of degree (2); sentences that only add detail (3); all but the first sentence of
a paragraph and what a reader has to do, must not do, is asked, or has a date for (4); and the small
words, such as articles (5). Never folded: negatives, the word of degree after one, numbers, names,
quotations, code, emphasis, headings, tables, and a word whose loss changes what is said (`was`, `some`,
`only`, `must`).

**Palettes and classes** (D129, D130) keep repeated values in one place, in plain CSS:

```
palette
  accent  #7c5cff  dark #b197fc
  soft    color-mix(in srgb, var(--accent) 12%, transparent)
class pill  { padding: 0.1em 0.5em; border-radius: 99px; background: var(--soft) }
word  TODO  -> span.pill  { color: var(--accent) }
```

- `palette NAME VALUE [dark VALUE]` names a value; rules use it as `var(--NAME)`. The `dark`
  value is used on dark pages (it must be a colour). The block form takes indented entries.
  A later entry with the same name replaces the earlier one, imports included. Names starting
  `ui-`, `syn-`, `font-`, `ed-`, `cm-`, `pg-`, `self-` or `selfp-` belong to the editor and are
  refused.
- `class NAME { css }` styles every element with that class inside the document: a `group`
  wrapper, a `split` piece, or a class several rules share. A rule's own `{ css }` wins over it.
  The name may be followed by pseudos (`::before`, `::after`, `::marker`, `:hover`,
  `:first-child`, `:last-child`, `:nth-child(2n+1)`, a pseudo-element last) and by one element
  inside it, a descendant or a child: `class crumb::after { content: "›" }`,
  `class card h3 { … }`, `class card > p:first-child { … }`. Nothing else may follow the name.
  A later class replaces an earlier one with the same name and ending.
  Names starting `self-`, `cm-`, `ed-` or `pg-` are refused.
- The CSS output is, in order: the palette as custom properties on
  `:where(.self-doc, .self-palette)` (the dark values through `light-dark()`), the classes,
  then the rules.

## 5. Full form

The same rule as a keyed block. Same AST, so an editor can toggle between the two.

```
rule critical
  where   line
  match   // ! _
  out     p.critical
  style   crimson semibold
  editor  colour crimson, icon "!"
  doc     Critical item, shows red in source and preview
```

`rule` may omit the name. Key lines are the indented lines that follow; a blank or unindented
line ends the rule. `out` holds the target, attributes and slot tokens; modifiers are keys.

Extra keys only available in full form:

| Key | Meaning |
|---|---|
| `re` | instead of `match`: a regular expression with numbered groups, `inline` or `line` only. Escape hatch, off unless the host enables it. |
| `editor` | hints for the source editor: `colour`, `icon`, `bold`, `italic`, `hide`, `key` |
| `doc` | human description, shown in the inspector and wizard |
| `group`, `nest`, `split`, `fold`, `verbatim`, `keep`, `bound`, `input`, `key` | same as modifiers (`input KIND [checked]`) |

Full-form and short-form rules may be mixed freely in one block.

## 6. Overrides

A rule with the same WHERE and PATTERN as an earlier one (including imported ones)
**replaces** it. Sameness is judged on the compiled pattern (literals plus slot positions),
not the raw text, so `**$**` written under `set slot $` replaces an imported `**_**`.
`off PATTERN`, `off WHERE PATTERN` or `off NAME` disables one. The compiled rule table
records, for every rule, which file and line defined it and which rule it replaced.
That table is what the inspector shows with the struck-through overridden rules.
Rule ids are 1-based positions in that single table, across imports and scopes.

## 7. What is deliberately not in v1

- Regex in short form. Never.
- Templates with named parameters (`template image <img src={url}>`). Planned as v1.1.
- Expressions, conditionals, loops. Never in documents; a host plugin may do them.
- Rules that rewrite other rules. (A rewrite rule, §8, rewrites a block's text, never a rule.)
- CommonMark flanking rules. Use `bound` where intraword matches hurt.

Exact matching, tokenising and serialisation rules are in `docs/01-DECISIONS.md` (D11 to D39).

## 8. Rewrite rules (D255)

A rewrite rule lets a document write a block in a short notation of its own and hands the
block's target the text that notation stands for, in the target's own language (`flow`,
`math`, a TikZ or LaTeX block, `chart`, `sketch`, `mermaid`, `pre`).

````
~~~ selfscribe
rewrite block ``` pipeline ... ``` -> flow
  line   _1 > _2    ->  _1 -> _2 moving
  line   _1: _2     ->  node _1 "_2" :service
  first             ->  set direction=LR
~~~

``` pipeline
api: Booking
db: Sailings
api > db
```
````

The block is read exactly as this flow block:

````
``` flow
set direction=LR
node api "Booking" :service
node db "Sailings" :service
api -> db moving
```
````

**The head.** `rewrite block PATTERN -> TARGET [attr=value ...] [modifiers] [{ css }] [as NAME]`
is a short-form `block` rule (§1) that is always `verbatim`. Everything a block rule may say
after its target it may say too; `keep` has no effect and warns. Only `block` may follow
`rewrite`; any other WHERE is an error and the line is skipped.

**Template lines.** The indented lines right under the head belong to it, like a full-form
rule's keys (§5); a blank or unindented line ends them. Indented `#` lines are comments.
Each template line is one of:

| Line | Meaning |
|---|---|
| `line PATTERN -> TEMPLATE` | a body line that PATTERN matches becomes TEMPLATE |
| `first -> TEMPLATE` | TEMPLATE is added once before the body (several stay in order) |
| `last -> TEMPLATE` | TEMPLATE is added once after the body |

- PATTERN is a `line` pattern (§3): slots, `_1`..`_9`, `_#`, `\` escapes, anchored at both
  ends of the body line after its indentation, trailing spaces ignored.
- TEMPLATE is everything after the first `->`, trimmed at both ends, a `#` included: the
  target's language may need any character. There are no escapes in a template. The slot
  character followed by `1`..`9` is replaced by that slot's text, trimmed of spaces and
  tabs; followed by `#` it is the digit slot's digits. A reference to a slot the pattern does
  not have warns and stays as written, so `x_3` in a LaTeX template is left alone when the
  pattern has two slots. When the target language uses the slot character itself (LaTeX's
  `_` for subscripts), write `set slot @` before the rewrite and use `@1`.
- A rewrite has at most 256 template lines; later ones warn once and are ignored.
- An unknown line word, a missing `->`, an empty or invalid pattern, or a pattern after
  `first`/`last` is an error on that template line, which is skipped.

**Applying it.** When the rule matches a block (as any block rule, §2, §3), each body line,
with the opening line's indentation removed as for every verbatim block:

1. A blank line stays blank.
2. Otherwise the templates are tried in priority order: longest pattern first (D27), a tie
   going to the template written later. The first that matches gives the line: the line's
   own indentation, then the filled template.
3. A line no template matches **stays as written**. The target's own language is never
   taken away: a person writes the lines they shortened in their notation and anything else
   in the target's syntax, comments included. A line that is wrong in both is reported by
   the target, as it would be in a plain block of the target, at the line written (below).

The output is the `first` lines, the body lines, then the `last` lines, each ended by `\n`.
The one-line form of an all-literal pattern (`<<< a to b >>>`, D33) rewrites its one line,
without the final `\n`.

**No loops, bounded size.** The output goes to the target only. It is never matched against
rules again, a rewrite cannot name another rewrite, and one line in gives one line out, so
the size is linear in the body. If the output would pass 1 MiB, the block is read as written
with a warning on its opening line.

**Spans and the line map.** The node's span is the block as written and its text child's span
is the body as written, as for any verbatim block; only the text differs. The node carries
`data-self-rewrite`: for each line of the output, the body line it came from (1 is the first
body line), or 0 for a `first` or `last` line (the opening line), space-separated. A target
that reports a problem on line N of its text points the person at body line `map[N-1]`. The
map is relative to the block, so the block's HTML does not change when lines above it do
(D101).

**Editing through a plugin.** A rewritten block is **read-only to plugin editors**: a host
refuses a write-back (D83) proposed from inside an element with `data-self-rewrite`, because
the text the plugin edits is not the text written. To change the block, the person edits its
lines. (Mapping a write back through the templates is not in v1.)

**Targets.** Any target may be named. An engine-half plugin receives the rewritten text as its
node's content; one that reads its block from the source by span (`data`, `bibliography` …)
would never see it, so naming such a plugin is an error and the rule is skipped. A plugin says
it reads its node's text (`reads_node_text`, 04 §2); `math` and `mermaid` do. Client-half
plugins (`flow`, `tikz`, `latex`, `chart`, `sketch` …) read the element's text, so they always
receive the rewritten text. A peer (D80) that is a rewritten block hands other plugins its
rewritten text, never its source.

**Sharing.** A rewrite is a block rule. It is imported with `use`, scoped, switched off with
`off` or `off NAME`, and a later rule with the same block pattern replaces it (§6), template
lines and all: to change one template, write the whole rewrite again. A notation kept in a
rulebook (`use notations/pipeline.self`) is shared by every document that uses it. Converting
between short and full form (§5) leaves a rewrite as written; it has no full form.

**Not in v1.** `rewrite inline` (a slot's text rewritten inside a line), one line becoming
several, rewriting inside a line by its operators (an expression grammar, which §7 keeps out
of documents), and writing a plugin's edits back through the templates.
