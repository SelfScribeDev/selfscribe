~~~ selfscribe
# Lesson: Give every page of a folder the same rules from one file.
# Folder rules. Every document in this folder and its subfolders reads these rules first,
# then its own. A document that wants none of them writes `set project off`.
# summary: The rules every page of the Wren Valley field guide shares: Markdown, the valley's colours, notes, maps, calls, grids and shared parts.
use markdown
set lang en-GB

# ---- The valley's colours, each with its shade for dark pages
palette
  moss    #3f6b3a  dark #9ccc8f
  water   #1f6f8b  dark #7cc4dd
  bark    #7a5230  dark #d8b48a
  muted   #5b6660  dark #a9b4ad
  leaf    color-mix(in srgb, var(--moss) 10%, transparent)

# ---- A field note in the margin's colour: ~ Seen from the bridge, 7 April
# `colour muted` is the palette's grey; `muted` on its own is the word that fades a line.
line   ~ _  -> p.fieldnote  { colour muted  italic  line left 3px moss  pad 0 0 0 0.6em }  as fieldnote

# ---- Notes and tips set apart: ::: tip Title … :::
block  ::: _ ... :::  -> callout kind=_1

# ---- A bird call or a recording from media/: audio: media/file.wav | Caption
line   audio: _  -> media kind=audio

# ---- Places and walks on a map you can draw on
block  ``` map ... ```  -> map  verbatim

# ---- Steps, down the page, with branches for a question
block  ``` trail ... ```  -> trail  verbatim

# ---- Other documents of the folder side by side
block  ``` grid ... ```  -> grid  verbatim

# ---- Another file's text, written once and shown wherever it is needed
line   !include _  -> include
~~~
# Folder rules for the field guide

This file gives every page of the guide the same rules, so each page's own rules block stays short. Change a colour here and every page follows.

- **Markdown** for headings, lists, pictures and links.
- **The valley's colours**: moss green, river blue and bark brown.
- **Field notes**: a line that starts with `~ ` is set in italics with a green bar.
- **Notes**: `::: tip Title` starts one and `:::` ends it.
- **Calls**: `audio: media/heron-call.wav | Caption` plays a recording from the folder.
- **Maps**: a ```` ```map ```` block of places and walks.
- **Steps**: a ```` ```trail ```` block, one step a line, indented for a branch.
- **Grids**: a ```` ```grid ```` block of other pages, side by side.
- **Shared parts**: `!include parts/how-to-record.self` shows that file's text in place.
