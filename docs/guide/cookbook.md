# Recipes

Rules to copy into a rules block. Each says which example shows it at full size: open it
with **File › New from… › An example…**.

## Words and lines

**Colours with a dark-page shade**

```
palette  accent  #0b6e8a  dark #6cc8e0
word  NOTE:  -> strong  { color: var(--accent) }
```

**Highlight a word everywhere**

```
word  TODO   -> mark
word  FIXME  -> mark  { background: #ffd8a8 }
```

**Warning lines**

```
line  !! _  -> p.warn  { color: crimson; font-weight: 700 }
```

**Notes to yourself that never print**

```
line  // _  -> hidden
```

**Keyboard keys** (write `[[Ctrl]] + [[K]]`)

```
inline  [[_]]  -> kbd
```

**Defined terms** (write `("Tenant")` once, then `[Tenant]`), from *Contract that checks itself*

```
inline  ("_")  -> dfn.term   keep  { font-variant: small-caps }
inline  [_]    -> span.term  bound { font-variant: small-caps }
```

## Conversations and scripts

**Chat bubbles**, from *Group chat*

```
class chat  { display: flex; flex-direction: column; gap: 0.35em }
class msg   { border-radius: 14px; padding: 0.4em 0.8em; max-width: 75% }
line  Ana: _  -> div.msg  group div.chat  { background: #e7f0ff; align-self: flex-start }
line  Me: _   -> div.msg  group div.chat  { background: #1864ab; color: white; align-self: flex-end }
```

`group div.chat` wraps a run of messages in one `div.chat`, and `class chat` styles that
wrapper. `class msg` is the look both kinds of message share.

**Scene headings and characters**, from *Screenplay*

```
line  INT. _  -> div.scene      keep  { font-weight: 700; text-transform: uppercase }
line  @_      -> div.character        { margin-left: 40%; text-transform: uppercase }
line  (_)     -> div.paren      keep  { margin-left: 30%; font-style: italic }
```

**Chords over lyrics**, from *Song with chords*

```
inline  [_]  -> b.chord  { display: inline-block; width: 0; position: relative; top: -1.2em; font-size: 0.8em }
```

## Boxes and layout

**A callout box**

```
block  ::: tip ... :::  -> aside.tip  { border-left: 3px solid teal; padding: 0.2em 1em; background: #e6fcf5 }
```

**Chips from one line** (write `facts 40 min | Serves 6 | Easy`), from *Recipe card*

```
line  facts _   -> div.facts  split "|" span.fact  { display: flex; gap: 0.5em }
class fact  { padding: 0.3em 0.8em; border-radius: 999px; background: #fff4e6 }
```

`split` cuts the line into pieces, and `class fact` styles each piece.

**Two columns, numbered headings, a paper look**

```
set style  paper numbered columns
```

**Slides**: a new slide starts at each `---`, or at each heading when there are none

```
set layout  slides
```

## Lists, forms and data

**A checklist**: with `use markdown`, write `- [ ] Pack` and `- [x] Book the ferry`.

**A form**, from *Sign-up and feedback*

```
use form
```

then, in the document, `@scope form`, `? Your name`, `( ) Saturday`, `[ ] Vegetarian`, `@end`.

**A table you can view as a board**, from *Kanban board*

````
use data
````

````
```data tasks as board by status
title, status:choice(todo|doing|done), owner, due:date
Write the guide, doing, Ana, 2026-10-01
Print the maps, todo, Tom, 2026-10-04
```
````

**A chart**

````
block  ``` chart ... ```  -> chart  verbatim
````

````
```chart
type: bar
Month, Visitors
Jan, 120
Feb, 180
```
````

## Sharing rules

**One house style for many documents**: put the rules in `house-style.self` and start each
document with `use ./house-style.self`. In a folder, `selfscribe.css` at its root styles every
document in it.

**Colour-coded comments**: `use comments`, then `// ! critical`, `// ? question`,
`// ~ info`.
