~~~ selfscribe
# Cover: keys, passwords and spoilers hidden until you point at them. Use it with:  use cover
# Lesson: Share your screen without sharing your passwords.
# You learn: a word rule with a slot, `keep` for a mark that stays, a look that changes under the pointer.
# Try this: change `cover` in the palette to #1d4ed8, and the covers turn blue.
# summary: Draws a cover over API keys, passwords and ||spoilers||. Point at one to read it.
# category: syntax
set title Cover secrets

# A cover is only drawn: the text is still in the file, and a copy or an export has it too.
palette
  cover  #1f2328  dark #d7dade
class covered         { on cover; color: transparent; pad 0 0.25em; round 4px }
class covered:hover   { background: none; color: inherit }

# ---- Spoilers ------------------------------------------------------------------------
inline  ||_||          -> span.covered

# ---- Keys, by how they begin -----------------------------------------------------------
word    sk-_           -> span.covered  keep
word    pk-_           -> span.covered  keep
word    ghp\__         -> span.covered  keep
word    github\_pat\__  -> span.covered  keep
word    glpat-_        -> span.covered  keep
word    xoxb-_         -> span.covered  keep
word    AKIA_          -> span.covered  keep

~~~
The butler did it: ||it was the gardener||.

The key is sk-live-a1B2c3D4e5F6 and the old one was ghp_9f8e7d6c5b4a.
