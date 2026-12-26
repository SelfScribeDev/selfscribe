~~~ selfscribe
# Lesson: Write in BBCode, and add the tags your forum needs as rules of your own.
# You learn: borrowing a rulebook with use, blocks that hold other tags, a line split into cells, a tag that takes a value, a [style] block for the page's own CSS.
# Try this: mention someone with [user]name[/user], or change `forum` to recolour the thread.
# summary: Use a forum's BBCode, and add the tags your community needs.
# category: syntax
# tags: document, simple, social
# uses: markup
#
# ---- "use bbcode": [b], [i], [u], [quote], [list] and [*], [url=…], [color=…], borrowed whole ----
use bbcode
set title Forum post

# ---- The forum's colour, with its shade for dark pages ---------------------------------
palette
  forum  #b4530f  dark #ff9a57
  ok     #2b8a3e  dark #51cf66

# ---- Forum chrome: the trail of forums, the thread title, its tags ------------------------
# "split" cuts the line at each > and puts every part in its own span.
line   [crumbs]_[/crumbs]     -> nav.crumbs      split ">" span  { row  font ui  size 0.78em  line-height 1  muted  below 0.7em }  as bb-crumbs
line   [title]_[/title]       -> div.thread      { font ui  bold  size 1.75em  snug  tight  below 0.5em }  as bb-thread
# "[solved]" anywhere: a green badge the forum gives a question that got its answer.
# The tag has no words of its own, so the badge's word is drawn in front of it.
# `raise` lifts the badge to the middle of the title.
inline [solved]               -> span.solved     { inline  nowrap  label  size 0.42em  line-height 1  spaced 0.1em  pill  on ok  pad 0.5em 0.8em  indent 0.6em  raise 0.5em }  as bb-solved
class solved::before  { text "✓ Solved" }
line   [tags]_[/tags]         -> div.tags        split "," span.bb-tag  { row  gap 0.4em  below 1.4em }  as bb-tags
class bb-tag  { pill  forum  tint forum 7%  pad 0.5em 0.8em  font ui  semibold  size 0.74em  line-height 1 }

# ---- One [post] block per reply: an [author] column, a [body], then a [sig] if there is one ----
block  [post] ... [/post]     -> article.post    { grid  gap 0  below 1em  round 14px  clip  border; grid-template-columns: min(10em, 37%) 1fr }  as bb-post
# The author column is split at each | into name, rank and time, one under the other.
line   [author]_[/author]     -> header.author   split "|" span  { column  align middle  gap 0.3em  pad 1.1em 0.3em  centre  font ui  size 0.78em  line-height 1.35  tint forum 7%  line right; grid-row: span 2 }  as bb-author
class author > span:first-child  { large }
class author > span:last-child  { muted }
# "[avatar=#2f7d3a]OO[/avatar]": a round badge with someone's initials, in their colour
# (walnut brown until a colour is given).
inline [avatar=_]_[/avatar]   -> span.avatar     style="background: _1"  { row  pack middle  width 3.2em  height 3.2em  middle  below 0.5em  circle  background #6b4a2e  white  bold  spaced 0.04em }  as bb-avatar
block  [body] ... [/body]     -> div.body        { pad 0.9em 1.2em 0.3em  min-width 0 }  as bb-body
# "[quote=name]" keeps the name in its cite, and the quote says who wrote it.
class body blockquote::before  { block  font ui  bold  size 0.8em  line-height 1.6  upright  text attr(cite) " wrote:" }
line   [sig]_[/sig]           -> footer.sig      { margin 0 1.2em  pad 0.5em 0 0.8em  line above dashed  size 0.8em  italic  muted; grid-column: 2 }  as bb-sig

# ---- Tags this forum adds: [h] headings, [spoiler=…] folds, [user] mentions, numbered lists, [kbd] keys ----
line   [h]_[/h]               -> div.bb-h        { font ui  bold  size 1.05em  line-height 1.3  margin 0.9em 0 0.4em }  as bb-h
# A spoiler folds away. Its [reveal] line is the part you click to open it.
block  [spoiler=_] ... [/spoiler]  -> details.spoiler  { margin 0.8em 0  pad 0.5em 0.9em  round 8px  tint 5% }  as bb-spoiler
line   [reveal]_[/reveal]     -> summary         { semibold; cursor: pointer }  as bb-summary
inline [user]_[/user]         -> b.mention       { forum }  as bb-mention
# "[list=1]" … "[/list]": the same [*] items, numbered.
block  [list=1] ... [/list]   -> ol
# A key cap: a faded outline, thicker along the bottom.
inline [kbd]_[/kbd]           -> kbd            { mono  small  pad 0.1em 0.4em  round 4px  border ink 25%  line below 2px ink 25% }  as bb-kbd

# ---- A [style] block at the end: CSS for this page only, here the crumbs' separators ------
block  [style] ... [/style]   -> style           verbatim
~~~
[crumbs]Forums > Hand tools > Joinery[/crumbs]
[title]First dovetail box: feedback welcome [solved][/title]
[tags]dovetails, walnut, hand saws, beginner[/tags]

[post]
[author][avatar=#9c5a2c]PP[/avatar] [b]pinewood_pete[/b] | Apprentice · 38 posts | 14 Sep 2026, 21:04[/author]
[body]
After three months of practice joints I finally made a whole box. Walnut sides, a [i]maple[/i] bottom, cut by hand with a 15° dovetail saw. 😄

[h]What went well[/h]
[list]
[*] The tails are tight on three corners out of four
[*] Marking with a knife instead of a pencil made a [b]huge[/b] difference
[*] Finish is three coats of [color=#b5651d]hard wax oil[/color]
[/list]

[h]What didn't[/h]
The fourth corner has a gap you could post a letter through. I think I sawed on the wrong side of the line.

[spoiler=Photo of the bad corner]
[reveal]Photo of the bad corner (brace yourselves)[/reveal]
Imagine a gap about 1 mm wide, all the way down. I filled it with glue and walnut dust and it mostly disappears.
[/spoiler]

Any tips for keeping the saw on the waste side?
[/body]
[sig]Measure twice, cut once, fix the third time.[/sig]
[/post]

[post]
[author][avatar=#2f7d3a]OO[/avatar] [b]old_oak[/b] | Moderator · 6,211 posts | 14 Sep 2026, 21:37[/author]
[body]
[quote=pinewood_pete]
I think I sawed on the wrong side of the line.
[/quote]
Happens to everyone, [user]pinewood_pete[/user]. Two things helped me:

[list]
[*] Put a small pencil tick on the waste side of [u]every[/u] line before you start. Your eye follows it.
[*] Start the cut with the saw tilted, on the far corner, and let the kerf guide the rest.
[/list]

Also: that's a lovely box for a first one. Post it in the [url=https://example.com/forum/show-and-tell]show and tell[/url] thread. 🙂
[/body]
[sig]Sharp tools, slow hands.[/sig]
[/post]

[post]
[author][avatar=#9c5a2c]PP[/avatar] [b]pinewood_pete[/b] | Apprentice · 39 posts | 15 Sep 2026, 07:52[/author]
[body]
Thanks! I tried the pencil ticks on an offcut before work, and the saw stayed on the waste side all the way down. Marking this one solved. The box is in show and tell now: you can paste a photo straight into the reply box with [kbd]Ctrl[/kbd] + [kbd]V[/kbd], no upload needed.
[/body]
[/post]

[h]How it's made[/h]
[list]
[*] Bold, italics, quotes, lists, links and colours come from the borrowed BBCode rules: one line, [b]use bbcode[/b], at the top of the rules block.
[*] The forum's own tags are rules this page adds. Each reply is a post block with an author column, a body and a signature. The author line is split at each bar into name, rank and time.
[*] Tags that take a value, like the avatar's colour, pass it on: [b]\[avatar=#2f7d3a]OO\[/avatar][/b] puts the colour in the badge's style.
[/list]

[h]Try it yourself[/h]
[list=1]
[*] Write [b]\[user]old_oak\[/user][/b] in the last post. The name turns orange, like the mention in the second post.
[*] Change [b]forum[/b] in the palette to #1864ab. The author columns, the tags and the mentions turn blue.
[*] Copy the last post block, change the name and initials in its author line, and write a reply. A new post appears with its own column.
[*] Add the rule [b]line [hr] -> hr[/b] to the rules block, then put [b][hr][/b] on a line of its own in a post. A rule divides the post there.
[/list]

Next: [i]Org-mode notes[/i] writes Org files the same way; [i]Wiki article[/i] reads MediaWiki.

[style]
/* "split" drops the > between crumbs: draw a quieter › in its place. */
.bb-crumbs > span + span::before { content: "›"; margin-right: 0.5em; opacity: 0.7; }
[/style]
