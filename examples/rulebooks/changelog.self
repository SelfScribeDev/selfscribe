~~~ selfscribe
# Changelog: one line per change, the first character says what kind. Use it with:  use changelog
# Lesson: Turn a line's first character into the kind of change it is.
# You learn: borrowing Markdown and replacing some of its rules, a colour and a label per kind, one class for every change line, neighbouring lines gathered into a box, small marks for dates and areas.
# Try this: change the ~ before "Opens large notebooks" to !, and the line turns orange and says Breaking.
# summary: A release log where added, removed, changed and breaking lines colour and label themselves, one box per version.
# category: syntax
set title Changelog

# ---- Markdown for everything else; the rules below change some of it -----------------
use markdown

# ---- Colours: one per kind of change, each with its shade for dark pages ---------------
palette
  added     #2b8a3e  dark #69db7c
  removed   #c92a2a  dark #ff8787
  changed   #1c64d8  dark #74a7ff
  breaking  #d9480f  dark #ffa94d

# ---- "## 2.1.0 [3 Mar 2026]": a release, with its date as a pill ------------------------
line   ## _          -> h2.release      fold 2  { font-variant-numeric: tabular-nums }  as cl-release
inline [_]           -> span.date       { font: 500 0.5em/1 var(--doc-font-ui); vertical-align: 0.35em; margin-left: 0.7em; padding: 0.45em 0.8em; border-radius: 999px; background: color-mix(in srgb, currentColor 8%, transparent) }  as cl-date

# ---- "+ ", "- ", "~ " or "! " at the start of a line: one change, coloured and labelled --
# The class is the look every change shares; each rule only sets --kind and --label.
# group: neighbouring change lines are gathered into one cl-changes box.
class change  { position: relative; padding: 0.5em 0.9em 0.5em 6.4em; border-left: 3px solid var(--kind); background: color-mix(in srgb, var(--kind) 8%, transparent) }
class change::before  { content: var(--label); position: absolute; left: 0.9em; top: 0.5em; font-weight: 700; font-variant-caps: all-small-caps; letter-spacing: 0.06em; color: var(--kind) }
class cl-changes  { display: flex; flex-direction: column; gap: 2px; margin: 0 0 1.4em; border-radius: 10px; overflow: hidden; font: 0.93em/1.5 var(--doc-font-ui) }
line   + _           -> div.change  group div.cl-changes  { --kind: var(--added); --label: "Added" }  as cl-added
line   - _           -> div.change  group div.cl-changes  { --kind: var(--removed); --label: "Removed" }  as cl-removed
line   ~ _           -> div.change  group div.cl-changes  { --kind: var(--changed); --label: "Changed" }  as cl-changed
line   ! _           -> div.change  group div.cl-changes  { --kind: var(--breaking); --label: "Breaking"; font-weight: 600 }  as cl-breaking

# ---- "(search)" at the start of a change: the part of the app it touches, as a small tag -
inline (_)           -> span.area       { font: 600 0.72em/1 var(--doc-font-ui); text-transform: uppercase; letter-spacing: 0.08em; padding: 0.3em 0.5em; margin-right: 0.3em; border-radius: 4px; background: color-mix(in srgb, currentColor 9%, transparent) }  as cl-area
~~~
# Quire changelog

Every release of Quire, the notes app, newest first.

## 2.1.0 [3 Mar 2026]
+ (search) Search inside PDF and image attachments
+ (sync) Sync between your own devices over the home network, with no account
~ (editor) Opens large notebooks in under a second
- (export) The old PDF exporter. The new one keeps links and headings.
! (plugins) `open()` now returns a promise, so plugins must wait for it

## 2.0.2 [12 Feb 2026]
~ (sync) Retries a failed upload after 30 seconds, not 5 minutes
~ (ui) The date picker starts the week on Monday in the UK and Europe

## 2.0.0 [20 Jan 2026]
+ (notes) Pictures and voice memos inside a note
+ (search) Search by day: "last Tuesday" works
- (ui) The two-column layout on phones
! (storage) Notebooks are folders of plain files. Version 1 notebooks are converted the first time you open them.

---

## How it's made

* Each change is one line, and its first character says what kind: `+` added, `-` removed, `~` changed and `!` breaking.
* Each kind's rule sets two things, a colour (`--kind`) and a label (`--label`). The class `change` draws every line with them.
* `group div.cl-changes` gathers the lines next to each other into one box, so each release gets its own.
* The date in square brackets after a version and the word in round brackets at the start of a change are small rules of their own.

## Try it yourself

1. Change the `~` before "Opens large notebooks" to `!`. The line turns orange and says Breaking.
2. Add `+ (tags) Tags you can colour` under 2.1.0. It joins that release's box.
3. Change `added` in the palette to `#0c7c7b`. Every added line turns teal.
4. Write a heading for 2.1.1 with today's date in square brackets after it, and a change under it.

**Next:** *Changelog* in the examples writes a whole product history with these rules.
