# Reference

Every word of the rules block on one page. In the app, **F1** on any of them opens its full
entry, with an example to try.

## A rule

```
WHERE  PATTERN  -> BECOMES  [attributes] [options] [{ css }] [as NAME]
```

| Where | Matches |
|---|---|
| `line` | A whole line, after its indentation. |
| `inline` | A piece of a line, between two things you type (`==_==`). |
| `block` | An opening line, the lines after it, and a closing line (`::: tip ... :::`). |
| `word` | A word or phrase anywhere, outside code, or a mark and one word (`@_`). |

## Patterns

| Write | Means |
|---|---|
| `_` | Any text. It becomes the content. |
| `_1` … `_9` | Numbered text, to use in an attribute (`href=_2`). |
| `_#` | One or more digits, not kept (`_#. _` matches `1.`, `2.`, `10.`). |
| `_` in a `word` rule | One word: letters, digits and `_`, with `-` `.` `:` `/` inside (`@_` matches `@9:30`, not the comma after it). One or two per rule. |
| ` ... ` | In a block pattern, between the opening and the closing line. |
| `\` | The next character is literal: `\_` is an underscore. |
| `set slot $` | Use `$` instead of `_` in the rules that follow. |

When two rules could match, the longer pattern wins, then the later rule. `_` counts nothing,
so `word @ana` wins over `word @_`.

## What a rule becomes

- **An HTML element**, with classes after dots: `p`, `h2`, `strong`, `mark`, `div.note`.
- **A plugin**: `chart`, `mermaid`, `math`, `csv`, `emoji`, `var` and the others turned on in
  **Tools › Manage plugins…**.
- **`hidden`**: nothing, the text is left out. **`text`**: the words alone, with no element.
- **Attributes**: `name=value`, `href=_2`, `title="was _1"`.

## Options

| Option | Effect |
|---|---|
| `group X` | Neighbouring matches are wrapped in one X. |
| `nest` | More-indented lines go inside. |
| `fold N`, `fold` | The section can fold. |
| `split "S" T` | The line is cut at S into pieces, each a T. |
| `keep` | The marks stay in the output. |
| `bound` | Only at the edges of words. |
| `verbatim` | No other rules inside, and spacing kept. |
| `input=checkbox [checked]` | A tick box, radio button or text field in front. |
| `key SHORTCUT` | The shortcut applies the rule while you write. |
| `as NAME` | A name for `off NAME` and the Inspector. |

## Lines of the rules block

| Line | Does |
|---|---|
| `use NAME`, `use ./file.self` | Borrows a rulebook's rules, right here. |
| `off PATTERN`, `off NAME` | Switches off an earlier rule. |
| `palette NAME COLOUR [dark COLOUR]` | Names a colour, with an optional version for dark pages. Rules use it as `var(--NAME)`. `palette` alone takes indented entries. |
| `class NAME { css }` | Styles every element with class NAME. A rule's own CSS wins over it. |
| `set KEY VALUE` | A setting (below), or a variable the `var` plugin shows. |
| `scope NAME` … `scope` | Rules that apply only between `@scope NAME` and `@end` in the text. |
| `rule NAME` | A rule written as indented key lines: `where`, `match`, `out`, `style`, `doc`, `editor`. |
| `# …` | A comment. `# ---- Part ----` and `# region` … `# endregion` fold. |

## Settings

| Setting | Values |
|---|---|
| `set title` | The document's title. |
| `set style` | Look words that add up: `paper` `newspaper` `academic` · `dark` `light` · `wide` `compact` · `serif` `sans` `mono` `justified` · `numbered` `dropcap` `columns` · `none`. |
| `set font`, `set heading-font` | A typeface: `Literata`, `Inter`, or any installed font. |
| `set page` | `A4` `A5` `A3` `Letter` `Legal`, `landscape`, `margins narrow` / `normal` / `wide`. |
| `set width` | The reading column: `40em`, `70ch`, `full`. |
| `set layout` | `scroll`, `pages` or `slides`. |
| `set lang` | The language: `en-GB`, `fr`, `de`… |
| `set theme` | A theme for the whole app while this document is open, and for its exports: `cyber-dark`, `sepia`, `nord`… |
| `set author` | Who wrote it, in every export. Without it, Settings › Your name. |
| `set description` | One or two sentences about it: an e-book's blurb, a web page's description and link preview. |
| `set cover` | A picture in the folder, as a path from the document: an e-book's cover. |
| `set date` | `2026-10-28`, `2026-10`, `2026` or `today`: the date of e-books, Word files, sitemaps and `{date}`. |
| `set source-width` | How wide Source shows the text: `full`, `reading`, `80ch`. |
| `set line-numbers` | `on` or `off`. Source shows them unless `off`, Hybrid only when `on`. |
| `set linebreaks` | `keep`: each line ends where you wrote it. |
| `set blanklines` | `keep`: blank lines make space. |
| `set indent` | Spaces per level of nesting: `2`, `4`. |
| `set rules` | `hide`: the rules block starts folded. |
| `set project` | `off`: ignore the folder's default rules. |
| `set holidays` | A table or file of days that working days skip. |
| `set merge` | Rows to fill `{{column}}` fields, a copy per row: a data block (`guests`), a file (`guests.csv`) or another document's block (`people.self#guests`). |

## In preferences.self

Your own settings are `set` lines too, in `preferences.self`. **Settings** writes them, and a
few have no place in a document:

| Setting | Values |
|---|---|
| `set key-COMMAND` | New keys for a command: `set key-view.wrap Alt+Shift+Z`, or `none`. |
| `set vim` | `on`: Vim keys in the editor. |
| `set autocorrect` | `off`: no corrections as you type. |
| `set auto-pair` | `off`: brackets and quotes do not close as you type. |
| `set smart-typography` | `on`: curly quotes, dashes and the ellipsis as you type. |
| `set style-check` | `on`: quiet hints on filler words, wordy phrases, worn phrases and very long sentences. English only. |
| `set typewriter-always` | `on`: the caret's line stays in the middle of the window, in and out of focus mode. |
| `set rule-bar` | `off`: no rule bar over the editor. |
| `set collapse-blocks` | `off`: long blocks never fold. |
| `set collapse-lines` | How many lines make a block long: `20`. |
| `set document-themes` | `off`: a document's `set theme` never changes the app. |

## In the text

| Write | Means |
|---|---|
| `\` before a mark | The mark is plain text: `\*not italic\*`. |
| `@scope NAME` … `@end` | The lines between use that scope's rules. |
| ```` ``` js maxwidth:800px ```` | A block's size: `width`, `maxwidth`, `height`, `maxheight`, `align`. |

## Palettes and classes

| | Palette entry | Class |
|---|---|---|
| Name | A lower-case letter, then lower-case letters, digits and `-`. | A letter, then letters, digits, `-` and `_`. |
| Refused names | Starting `ui-`, `syn-`, `font-`, `ed-`, `cm-`, `pg-`, `self-`, `selfp-`. | Starting `self-`, `cm-`, `ed-`, `pg-`. |
| Value | A CSS colour, or any CSS value. It may use earlier entries: `var(--NAME)`. | CSS declarations, checked like a rule's. |
| `dark` | A colour for dark pages. Not for gradients. | — |
| Same name again | The later entry replaces the whole earlier one, `dark` included. | The later class replaces the earlier one. |

Both come in with `use`, like rules. [Looks and colours](styling.md#name-your-colours-once)

## The page's colours and fonts

Rules may read the page's colours and fonts: `--doc-bg`, `--doc-fg`, `--doc-muted`,
`--doc-heading`, `--doc-link`, `--doc-accent`, `--doc-border`, `--doc-code-bg`, `--doc-mark-bg`,
`--doc-font`, `--doc-font-heading`, `--doc-font-ui` for labels and badges, and
`--doc-font-mono` for code.

## More

- [Data and views](data.md): column types, views, filters, dates and sums.
- [Words](glossary.md): what Selfscribe calls things.
- The [specification](../../spec/02-rules.md): the exact rules, for people building on the engine.
