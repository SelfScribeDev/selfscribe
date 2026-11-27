~~~ selfscribe
use ./guide.self
~~~
# Reference

Every word of the rules block on one page. In the app, [[F1]] on any of them opens its entry,
with an example to try.

## A rule

```
WHERE  PATTERN  -> BECOMES  [attributes] [options] [{ css }] [as NAME]
```

| Where | Matches |
|---|---|
| `line` | A whole line, after its indentation. |
| `inline` | A piece of a line between two marks you type: `==_==`. |
| `block` | An opening line, the lines after it, and a closing line: `::: tip ... :::`. |
| `word` | A word or phrase anywhere outside code, or a sign and one word: `@_`. |

## Patterns

| Write | Means |
|---|---|
| `_` | Any text. It becomes the content. |
| `_1` … `_9` | Numbered text, to use in an attribute: `href=_2`. |
| `_#` | One or more digits, not kept: `_#. _` matches `1.` and `10.` |
| `_` in a `word` rule | One word: letters, digits and `_`, with `-` `.` `:` `/` inside. |
| ` ... ` | In a block pattern, the lines between the opening and the closing line. |
| `\_` | A backslash makes the next character literal: this is an underscore. |
| `set slot $` | `$` stands for text instead of `_` in the rules that follow. |

The longer pattern wins, then the later rule. `_` counts nothing, so `word @ana` wins over
`word @_`.

## What a rule becomes

- **An element**, with classes after dots: `p`, `h2`, `strong`, `mark`, `kbd`, `div.note`.
- **A plugin**: `chart`, `mermaid`, `math`, `view` and the others in the Dictionary.
- **`hidden`** leaves the text out. **`text`** keeps the words alone, with no element.
- **Attributes**: `name=value`, `href=_2`, `title="was _1"`.

## Options

| Option | Effect |
|---|---|
| `group X` | Wraps neighbouring matches in one X. |
| `nest` | Puts more-indented lines inside. |
| `fold`, `fold N` | Lets the section fold. |
| `split "S" T` | Cuts the line at S into pieces, each a T. |
| `keep` | Keeps the marks in the output. |
| `bound` | Matches only at the edges of words. |
| `verbatim` | Applies no other rules inside, and keeps the spacing. |
| `input=checkbox [checked]` | Puts a tick box in front. |
| `key SHORTCUT` | Applies the rule from the keyboard while you write. |
| `as NAME` | Names the rule, for `off NAME` and the Inspector. |

## Lines of the rules block

| Line | Does |
|---|---|
| `use NAME`, `use ./file.self` | Borrows a rulebook's rules, right there. |
| `off PATTERN`, `off NAME` | Switches off an earlier rule. |
| `palette NAME COLOUR [dark COLOUR]` | Names a colour. Rules use it as `var(--NAME)`. `palette` alone takes indented entries. |
| `class NAME { css }` | Styles every element with that class. A rule's own CSS wins over it. |
| `set KEY VALUE` | A setting, below, or a value the `var` plugin shows. |
| `scope NAME` … `scope` | Rules that apply only between `@scope NAME` and `@end` in the text. |
| `rewrite block PATTERN -> PLUGIN` | A short notation for a plugin's language, with indented `line` shortcuts. |
| `rule NAME` | A rule written as indented key lines: `where`, `match`, `out`, `style`. |
| `# …` | A comment. `# ---- Part ----` and `# region` … `# endregion` fold. |

## Settings

| Setting | Values |
|---|---|
| `set title` | The document's title. |
| `set style` | Look words that add up: `paper` `newspaper` `academic`, `dark` `light`, `wide` `compact`, `serif` `sans` `mono` `justified`, `numbered` `dropcap` `columns`. |
| `set font`, `set heading-font` | A typeface: `Literata`, `Inter`, or any installed font. |
| `set page` | `A4` `A5` `A3` `Letter` `Legal`, `landscape`, `margins narrow`, `normal` or `wide`. |
| `set width` | The reading column: `40em`, `70ch` or `full`. |
| `set layout` | `scroll`, `pages` or `slides`. |
| `set lang` | The language: `en-GB`, `fr`, `de`. |
| `set theme` | A theme for the whole app while the document is open: `sepia`, `nord`. |
| `set author`, `set description`, `set cover`, `set date` | What every export says about the document. |
| `set linebreaks keep` | Each line ends where you wrote it. |
| `set blanklines keep` | Blank lines make space. |
| `set rules hide` | The rules block starts folded. |
| `set project off` | Leaves out the folder's rules. |
| `set currency £` | Money columns show the sign. |
| `set holidays NAME` | A table of days that working days skip. |
| `set merge NAME` | The rows of a mail merge. |

## In preferences.self

Your own settings are `set` lines in `preferences.self`. **Settings** writes them.

| Setting | Values |
|---|---|
| `set key-COMMAND` | New keys for a command: `set key-view.wrap Alt+Shift+Z`, or `none`. |
| `set vim on` | Vim keys in the editor. |
| `set autocorrect off` | No corrections as you type. |
| `set smart-typography on` | Curly quotes, dashes and the ellipsis as you type. |
| `set style-check on` | Quiet hints on wordy phrases and long sentences. |
| `set document-themes off` | A document's `set theme` never changes the app. |

## In the text

| Write | Means |
|---|---|
| `\*not italic\*` | A backslash before a mark makes it plain text. |
| `@scope NAME` … `@end` | The lines between use that scope's rules. |
| `maxwidth:800px` after a block's name | The block's size: `width`, `maxwidth`, `height`, `maxheight`, `align`. |

## Palettes and classes

| | Palette entry | Class |
|---|---|---|
| Name | A lower-case letter, then lower-case letters, digits and `-`. | A letter, then letters, digits, `-` and `_`. |
| Value | A CSS colour or value. It may use earlier entries. | CSS declarations. |
| `dark` | A colour for dark pages. Not for gradients. | None. |
| Same name again | The later entry replaces the whole earlier one. | The later class replaces the earlier one. |

Both come in with `use`, like rules. Each hex colour also gets `--on-NAME`, a text colour that
reads on it.

## The page's colours and fonts

Rules may read the page's tokens: `--doc-bg`, `--doc-fg`, `--doc-muted`, `--doc-heading`,
`--doc-link`, `--doc-accent`, `--doc-border`, `--doc-code-bg`, `--doc-mark-bg`, `--doc-font`,
`--doc-font-heading`, `--doc-font-ui` for labels and badges, and `--doc-font-mono` for code.

From weakest to strongest, the page is styled by the built-in page, the look and page settings,
classes, rules, the folder's `selfscribe.css`, then the document's style block.

## Words

| Word | Means |
|---|---|
| **Rules block** | The lines between `~~~ selfscribe` and `~~~` at the top of a document. |
| **Rule** | One line of it: where to look, the pattern, what it becomes, how it looks. |
| **Rulebook** | Rules saved under a name, such as `markdown` or your own, borrowed with `use`. |
| **Look** | The overall style of the page: `set style paper`. |
| **Appearance** | The app's theme. It never travels with a document. |
| **Plugin** | A part of the app that draws something richer from text. |
| **Problem** | Something Selfscribe could not read as you meant it, said on its line. |
| **Folder** | A folder of documents, open in the **Files** panel. |
| **Folder rules** | A `selfscribe.self` at the top of a folder, used by every document in it. |
| **Workbook** | Documents bound in reading order by a `workbook.self`. |
| **Side panel** | The panel beside the text: Files, Outline, Inspector, Help. The rail is the strip of buttons that opens them. |
| **Reading column** | The width of the text on screen: `set width 40em`. |
| **Draft** | Text you had not saved when the window closed. |
| **Version** | A copy kept each time you save. |
| **Engine** | The part that reads a document and draws it, the same in the app, on the web and on the command line. |

The [specification](../../spec/02-rules.md) has the exact rules, for people who build on the
engine.

=> [Rules](rules.self) Marks of your own, step by step.
=> [Data](data.self) Column types, views, filters and sums.
=> [Questions](faq.self) What people ask first.
