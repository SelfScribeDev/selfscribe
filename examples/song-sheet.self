~~~ selfscribe
# Lesson: Put chords above the words they fall on, and move a whole song to another key with one line.
# You learn: directives in {braces}, a block for the chorus, a rule that takes every other line, a chord lifted above its syllable, bars split into cells, scopes that swap one set of chords for another.
# Try this: change `@scope key-of-g` above the title to `@scope key-of-a`, and every chord moves up a tone.
# Try this: move a [chord] to another word, and it floats above that one instead.
# summary: Chords sit above the right words, and the whole song moves key with one line.
# category: fun
# tags: document, simple, creative
# uses: music
#
# No `use markdown`: the sheet has its own marks, all of them below.
set title Song with chords
set heading-font Fraunces

# ---- Colours, each with its shade for dark pages -------------------------------------
# Washes and hairlines are faded in the words below: `tint song 7%` and `line below`.
palette
  song   #b5402a  dark #ff9e87

# ---- Directives: "{title: …}", "{subtitle: …}", "{meta: a · b}", "{c: Verse 1}" --------
line   {title: _}        -> div.song-title   { font heading  semibold  size 2.9em  line-height 1.05  tight  margin 0.1em 0 0.15em }  as sg-title
line   {subtitle: _}     -> div.song-sub     { italic  muted  below 1em }  as sg-sub
# The meta line is split at each · into chips.
line   {meta: _}         -> div.song-meta    split "·" span.sg-chip  { row  gap 0.45em  pad 0 0 1.6em  below 0.4em  line below }  as sg-meta
class sg-chip  { song  pill  tint song 7%  pad 0.55em 0.85em  font ui  semibold  tiny  line-height 1 }
# "{c: Verse 1}": a small label with a hairline running to the right edge.
line   {c: _}            -> div.section      { row  gap 0.8em  label  size 0.7em  line-height 1  spaced 0.18em  muted  margin 2em 0 0.1em }  as sg-section
class section::after  { text ""  grow  line above }
# Everything between {soc} and {eoc} is the chorus.
block  {soc} ... {eoc}   -> div.chorus       { line left 3px song  round 0 14px 14px 0  tint song 7%  pad 0.2em 1.2em 0.9em  margin 1em 0 0.4em  semibold }  as sg-chorus

# ---- Lyrics: every other line is one sung line, with room above it for chords ----------
# A lone slot matches any line, and every longer pattern wins over it.
line   _                 -> div.lyric        { size 1.1em  line-height 1.3  pad 1.15em 0 0 }  as sg-lyric
# "[G]": the chord takes no width and is lifted above the letter after it. Lifting it is
# CSS, after the words.
inline [_]               -> b.chord
class chord  { song  inline  width 0  nowrap  font ui  bold  tiny  line-height 1; position: relative; top: -1.3em }

# ---- "| [G] | [Em] |": a row of bars, one cell per bar ----------------------------------
line   | _ |             -> div.bars         split "|" span.sg-bar  { row  gap 0.35em  margin 0.7em 0 0.2em }  as sg-bars
class sg-bar  { width 4.4em  pad 0.75em 0.8em  line-height 1  round 8px  tint song 7%  border song 16% }
# In a bar or a chip the chord sits in the box instead of above a word.
class sg-bar b  { width auto  size 0.9em; position: static }
class sg-chip b  { width auto  size 1em  colour inherit; position: static }

# ---- One line moves the key: "@scope key-of-a" above the title ---------------------------
# Each scope shows every written chord as another. The chord has no text of its own there:
# its --to value is drawn in its place. The key chip holds a chord too, so it follows.
class moved::before  { text var(--to) }
# key-of-g is the song as written: each chord shows as it is typed.
scope key-of-g
inline [_]               -> b.chord
scope key-of-a
inline [G]               -> b.chord.moved    { --to: "A" }
inline [Em]              -> b.chord.moved    { --to: "F♯m" }
inline [C]               -> b.chord.moved    { --to: "D" }
inline [D]               -> b.chord.moved    { --to: "E" }
inline [Am]              -> b.chord.moved    { --to: "Bm" }
scope key-of-e
inline [G]               -> b.chord.moved    { --to: "E" }
inline [Em]              -> b.chord.moved    { --to: "C♯m" }
inline [C]               -> b.chord.moved    { --to: "A" }
inline [D]               -> b.chord.moved    { --to: "B" }
inline [Am]              -> b.chord.moved    { --to: "F♯m" }
scope

# ---- After the song: "{h: …}" headings, "- point", "1. step", "`code`" and "# a note" ------
# A heading takes its space above from a value the page reads, so the rule sets that value.
line   {h: _}            -> h2.sg-h          { --doc-heading-gap: 2.6em }  as sg-h
line   - _               -> li               group ul
line   _#. _             -> li               group ol
inline `_`               -> code             verbatim
line   # _               -> div.song-note    { size 0.88em  italic  muted  above 1.4em }  as sg-note
~~~
@scope key-of-g
{title: Apple Tree Hill}
{subtitle: Words and music by Marta Kowalczyk}
{meta: Key of [G] · 4/4 · 92 bpm · Down, down-up, up-down-up}

{c: Intro}
| [G] | [Em] | [C] | [D] |

{c: Verse 1}
We [G]cut our names in the [Em]apple bark
the [C]summer I turned [D]nine.
You [G]said a tree for[Em]gets nothing,
it just [C]grows a[D]round the [G]line.

{soc}
So [C]meet me up on [G]Apple Tree Hill
when the [C]light is [G]going [D]slow.
The [G]town has changed its [Em]mind a lot,
but the [C]old tree [D]doesn't [G]know.
{eoc}

{c: Verse 2}
They [G]built the road where the [Em]orchard grew,
and the [C]farmhouse came down [D]too,
but [G]one tree stands at the [Em]top of the hill,
still [C]keeping [D]me and [G]you.

{c: Bridge}
[Am]Numbers change and [C]letters get lost,
[Am]people move [C]out of [D]town.
[Am]Bark keeps growing [C]over the cut,
but it [C]never [D]wears it [G]down.

{c: Outro}
| [C] | [Am] | [D] | [G] |

# Sing the last chorus twice, the second time with only the guitar.
@end

{h: How it's made}
- Each sung line is a line of text. A chord in brackets, such as `[G]`, floats above the letter after it. One inline rule does it, and the chord takes no width, so the words keep their spacing.
- The title, the chips and the labels are directives in braces: `{title: …}`, `{meta: …}` and `{c: Verse 1}`. The chorus is everything between `{soc}` and `{eoc}`.
- `@scope key-of-g` above the title picks a set of chords. In the scopes `key-of-a` and `key-of-e`, each written chord shows as the one a tone up or a minor third down, and the key chip follows.

{h: Try it yourself}
1. Change `@scope key-of-g` above the title to `@scope key-of-a`. Every chord moves up a tone, and the first chip says Key of A.
2. In the first line of the chorus, move `[C]` from "So" to "meet". The chord moves with it.
3. Add `{c: Coda}` and a sung line under the outro's bars. A new label appears, and the line has room for chords.
4. In the palette, change `song` to `#1971c2`. The chords, the chips and the chorus bar turn blue.

# Next: Sheet music engraves a tune as a score; Group chat turns lines of text into a conversation.
