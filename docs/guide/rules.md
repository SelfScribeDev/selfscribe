# Invent a syntax

Markdown is one set of rules. When what you write has a shape of its own, such as a chat, a
script, a recipe or a contract, a few rules of your own make it read naturally as text and look
right on the page.

## A rule is one line

```
line   Ana: _     -> p.ana     { color: steelblue }
where  pattern    -> becomes   { how it looks }
```

Read it left to right:

- **Where to look.** `line` is a whole line, `inline` a piece of a line, `block` everything
  from an opening line to a closing line, and `word` a word or phrase anywhere.
- **The pattern.** The text to match, written the way it looks. `_` stands for any text, and
  that is the part that is kept.
- **What it becomes.** An HTML element such as `p`, `h2`, `strong`, `mark` or `div`, with
  classes after dots: `p.ana`. It can also be a plugin such as `chart`, or `hidden` to leave the
  text out.
- **How it looks.** CSS in braces, if you want any.

Spaces separate the parts. A `#` after two spaces starts a comment.

## The four kinds

```
word    SHALL           -> strong   { color: crimson }
line    // _            -> p.note   { opacity: 0.7 }
inline  ==_==           -> mark
block   ::: tip ... ::: -> aside.tip  { border-left: 3px solid teal; padding-left: 1em }
```

A `block` pattern has ` ... ` between its opening and closing lines. Everything in between
becomes the inside of the element, and the other rules still work there.

An `inline` pattern starts and ends with something you type, like `==_==` or `[[_]]`, so the
engine knows where it stops. There are no regular expressions.

A `word` pattern can hold a `_` that takes one word, so a mark needs no closing mark:

```
word  @_  -> span.mention  keep  { color: teal }
word  _%  -> span.pct
```

`@ana,` becomes a mention of `ana`, and the comma stays outside. `keep` shows the `@` as well.

## Colours and shared looks

Name a colour once in a palette and use it as `var(--name)`. Rules that should look alike share
a class, styled once:

```
palette  accent  #6741d9  dark #b197fc
class tag  { padding: .1em .5em; border-radius: 99px; font-size: .85em }
word  #idea   -> span.tag  { background: color-mix(in srgb, var(--accent) 15%, transparent) }
word  #later  -> span.tag  { background: #eee }
```

A rule's own CSS wins over its class. [Looks and colours](styling.md) has the details.

## Options

Words after what the rule becomes change how it behaves:

| Option | What it does | Example |
|---|---|---|
| `group X` | Wraps neighbouring matches in one X. | `line - _ -> li group ul` makes one list. |
| `nest` | Puts more-indented lines inside. | Outlines, replies. |
| `fold` | Lets the section fold away. | Headings. |
| `split "," td` | Cuts a line into pieces at a separator. | Table cells, chips. |
| `keep` | Keeps the marks in the output. | `INT. HOUSE` keeps its `INT.` |
| `bound` | Matches only at the edges of words. | `[Tenant]` but not `x[Tenant]y`. |
| `verbatim` | Applies no other rules inside. | Code blocks. |
| `as NAME` | Names the rule. | For `off NAME` and the Inspector. |
| `key Ctrl+B` | Applies the rule from the keyboard. | `inline ==_== -> mark key Ctrl+Shift+H` |

## Keyboard shortcuts

With `key` and a shortcut, the rule works from the keyboard while you write. An inline rule wraps
the selected words, and pressing it again unwraps them. A line or block rule turns the lines you
are on into it.

The Markdown rulebook has its own: **Ctrl+1** to **Ctrl+3** for headings, **Ctrl+B**,
**Ctrl+I** and **Ctrl+E** for bold, italic and code, and **Ctrl+Shift+8** and **Ctrl+Shift+7**
for lists. On a Mac, Ctrl means ⌘.

## Borrowing rules

```
use markdown              # the built-in Markdown rulebook
use ./house-style.self    # rules kept in a file next to this one
off inline **_**          # switch off one borrowed rule
```

Your own rules win over borrowed ones. To keep rules for other documents, save them as a
rulebook: the Inspector's **More › Save to a rulebook…**. Any document can then `use` it by name.

## Make your own notation

Some plugins have a language of their own: arrows for `flow`, TikZ commands for `tikz`, LaTeX for
`math`. You can write those blocks in a few words of your own instead, and let a rule spell out
the long form.

Say you draw ferry routes often. You would rather write this:

````
``` route
pier: Ferry pier
island: Island quay
pier > island
```
````

Add these lines to the rules block:

````
rewrite block ``` route ... ``` -> flow
  line   _1: _2    ->  node _1 "_2" :service
  line   _1 > _2   ->  _1 -> _2 moving
  first            ->  set direction=LR
````

The block is now drawn exactly as if you had written the flow language yourself:

````
``` flow
set direction=LR
node pier "Ferry pier" :service
node island "Island quay" :service
pier -> island moving
```
````

### How to read a rewrite

- The first line says which blocks it is for and which plugin draws them. It reads like any
  block rule.
- Each indented `line` is one shortcut. On the left of the arrow is the shape of a line you
  write. On the right is what that line stands for.
- `_1`, `_2` and so on are the gaps. Whatever you wrote in a gap on the left is put in the same
  numbered gap on the right. In `pier > island`, `_1` is `pier` and `_2` is `island`.
- `first` adds a line once, at the top of the block. `last` adds one at the bottom.

### What happens to the other lines

A line that fits no shortcut is passed on as you wrote it. So you only invent shortcuts for the
lines you write often. Everything else in the plugin's own language still works, comments
included.

When two shortcuts fit a line, the one with more fixed characters wins.

### Shorthand for LaTeX and TikZ

The right-hand side is copied exactly, backslashes and all. This shortcut turns `box pier at 0,0`
into a TikZ node:

````
rewrite block ``` chart ... ``` -> tikz
  line   box _1 at _2,_3   ->  \node[draw] (_1) at (_2,_3) {_1};
  line   _1 to _2          ->  \draw[->] (_1) -- (_2);
````

LaTeX writes `_` for subscripts, so a gap written `_1` would clash with `x_1`. Change the gap
mark first, and use `@1`, `@2` instead:

````
set slot @
rewrite block ``` sums ... ``` -> math
  line   @ over @   ->  \frac{@1}{@2}
  first             ->  \begin{aligned}
  last              ->  \end{aligned}
set slot _
````

A `_1` in a shortcut whose left side has no gap 1 stays as it is, and the editor says so.

### Share a notation

Put the rewrite in a rulebook and `use` it, as with any rule. Every document that uses the
rulebook can write the short form. A rule for the same block pattern in your own document
replaces the borrowed one.

### Good to know

- One line you write becomes one line of the long form. When the plugin reports a mistake, it is
  on the line you wrote.
- A rewritten block cannot be edited through the plugin's own editor, such as dragging boxes in a
  flow diagram. Edit its lines instead.
- A plugin that reads its block straight from the page, such as `data`, cannot take a rewrite.
  The editor tells you when you try.

## A block's size

A block can say how big it may be, at the end of its first line:

````
``` mermaid maxwidth:800px align:center
graph LR
  Idea --> Draft --> Book
```
````

`width`, `maxwidth`, `height` and `maxheight` take a size such as `800px`, `50%` or `40em`, or
`full`. `align` is `left`, `center` or `right`.

## A long rules block

Comments fold in the editor, so you can put parts of a long rules block away:

```
# ---- Headings ----
line  # _   -> h1  fold 1
line  ## _  -> h2  fold 2

# region Callouts
line  NOTE: _  -> aside.note
# endregion
```

A comment like `# ---- Headings ----` folds down to the next one. `# region NAME` folds down to
`# endregion`.

## Let the editor write the rule

Select an example of your mark, such as `!! careful !!`, and choose **Make a rule from the
selection…** in the Inspector or the palette. The wizard opens with your example and the part
that changes already marked as a slot. Its pattern step says how often the new rule matches in
this document, and shows the first few places.

Not sure which part is the slot? Choose **Add another example** and type a second one, such as
`!! a much longer warning !!`. What differs between the examples becomes the slot, and the rest
is the mark.

When you repeat a mark that no rule covers, the Inspector notices. "You write !!…!! 5 times.
Make it a rule?" opens the wizard with one of your uses as the example. The × hides that
suggestion for this document. **Make a rule from a repeated mark…** in the palette brings
suggestions back.

## Change a mark you already use

Put the caret on text a rule made and choose **More › Change this rule's mark…** in the
Inspector. Type the new pattern, for example `== _ ==` instead of `!! _ !!`. Saving rewrites
every use in this document with the same text inside, as one step that Ctrl+Z undoes.

When the rule lives in one of your rulebooks, or in a file of rules other documents use, the
Review step also offers to rewrite the documents of the folder that use it. It counts them
first.

The slots must stay the same. A new pattern that drops a slot would lose its text, so the wizard
says so and leaves the uses alone.

## When a rule does not work

- **Hybrid** shows the result as you type. **Show syntax** (Ctrl+Shift+M) keeps the marks
  visible.
- A problem shows on the rule's line and in the status bar, often with a fix.
- With the caret on a rule, the **Inspector** says what it matches and how often. On any text,
  it says which rule made it.
- **F1** on any word of the rules block opens its Help entry, with an example to try.

## Next

- [Recipes](cookbook.md): rules to copy.
- [Reference](reference.md): every word of a rule on one page.
