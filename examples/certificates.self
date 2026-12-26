~~~ selfscribe
# Lesson: Make one certificate per row of a table with a mail merge.
# You learn: fields that a row fills in, the rows a merge reads, a framed page of your own rules, text that only the template shows, one PDF with a page per row.
# Try this: step through the rows with ‹ › over the page, then press Merge… for one PDF with a page each.
# Try this: change Dev Patel's hours from 24 to 30, and his certificate says 30 hours.
# Try this: change `gold` in the palette to #2b6cb0, and the frame, the rule and the seal turn blue.
# summary: Design one certificate and get one for every name on your list.
# category: forms
# tags: document, simple, school, work
# uses: mail merge, print
use data
set title Certificates
set page A4 landscape margins narrow
set style wide
set font EB Garamond
set heading-font Playfair Display

# ---- Mail merge: a name in double braces is a field, filled in from each row --------------
# `set merge graduates` takes the rows from the data block named graduates. A file works too
# (`set merge graduates.csv`), or a block of another document (`set merge school.self#graduates`).
set merge graduates
# What the fields show outside a merge, as in the gallery: the first row.
set name    Amara Okafor
set course  Sourdough and slow breads
set hours   18
set date    7 November 2026
set teacher Luca Ferrante
inline {{_}}                 -> var

# ---- Colours, each with its shade for dark pages ---------------------------------------
palette
  ink    #2a2118  dark #efe6d8
  gold   #8c6a24  dark #e2c27f
  cream  #fffdf7  dark #1f1b16

# ---- "::: certificate" ... ":::": the framed page, centred -------------------------------
# The double gold border has a fainter outline drawn inside it; outlines are CSS, after the words.
block  ::: certificate ... :::  -> section.certificate { centre  ink  background cream  border 3px double gold  shadow black  max-width 50em  pad 3em clamp(1.2em, 5vw, 3.2em) 2.6em  margin 0 auto 2.4em; outline: 1px solid color-mix(in srgb, var(--gold) 50%, transparent); outline-offset: -16px }  as ct-certificate
# A class styles the heading inside the frame only.
class  certificate h1       { ink  semibold  size clamp(1.7em, 4.5vw, 2.5em)  spaced 0.01em  margin 0.2em 0 0 }

# ---- Lines inside the frame, each by the word it starts with ------------------------------
line   kicker _             -> p.kicker     { label gold  spaced 0.3em  margin 0 }  as ct-kicker
line   to _                 -> p.to         { italic  size 1.1em  muted  margin 2em 0 0.1em }  as ct-to
line   == _ ==              -> p.name       { ink  font heading  italic  medium  size clamp(2.2em, 6vw, 3.1em)  line-height 1.15  margin 0.05em 0 0.15em }  as ct-name
# "~ ❦ ~" alone on a line: an ornament between two short gold rules.
line   ~ _ ~                -> p.flourish   { row  pack middle  gap 0.8em  gold  size 1.3em  margin 0.3em 0 0.9em }  as ct-flourish
class  flourish::before     { text ""  width 4em  line above gold }
class  flourish::after      { text ""  width 4em  line above gold }
line   for _                -> p.for        { size 1.2em  line-height 1.55  max-width 30em  margin 0 auto }  as ct-for
# "signs A | seal | B": a signature line each side of a round gold seal.
line   signs _              -> div.signs    split "|" span  { row  pack middle  align bottom  gap 1.2em 3em  size 0.95em  margin 2.4em 0 0 }  as ct-signs
class  signs > span         { min-width 13em  pad 0.4em 0 0  line above ink 45% }
# The seal: a one-cell grid holding its words in the middle of a gold circle.
class  signs > span:nth-child(2)  { grid 1  width 6.4em  height 6.4em  min-width 0  pad 0  circle  border 2px gold  label gold  size 0.62em  spaced 0.14em; place-items: center; outline: 1px solid var(--gold); outline-offset: 3px }
~~~
::: certificate
kicker The Old Mill Cookery School · Ludlow
# Certificate of Completion
to This is to certify that
== {{name}} ==
~ ❦ ~
for has completed **{{course}}**, a course of {{hours}} hours in our kitchens, on {{date}}.
signs {{teacher}}, tutor | Since 1998 | Helen Marsh, head of school
:::

{{#unless email}}
## The list

One row is one certificate. A column's name is the field it fills: the `name` column fills `{{name}}`. The table is the merge's list, so no certificate prints it.
{{/unless}}

```data graduates as table title "Who gets a certificate"
name, course, hours:number, date, teacher, email:url
Amara Okafor, Sourdough and slow breads, 18, 7 November 2026, Luca Ferrante, mailto:amara.okafor@example.com
Björn Lindqvist, Knife skills, 6, 7 November 2026, Priya Raman, mailto:bjorn.l@example.com
Chloé Martin, Patisserie foundations, 30, 14 November 2026, Luca Ferrante, mailto:chloe.martin@example.com
Dev Patel, The Italian kitchen, 24, 14 November 2026, Priya Raman, mailto:dev.patel@example.com
Emma O'Neill, Sourdough and slow breads, 18, 21 November 2026, Luca Ferrante, mailto:emma.oneill@example.com
Kenji Watanabe, Knife skills, 6, 21 November 2026, Priya Raman, mailto:kenji.w@example.com
```

{{#unless email}}
## How it's made

- The frame is a `::: certificate` block, and each line inside it is a rule of your own: `kicker`, `to`, `== … ==` for the name, `for` and `signs`.
- Each `{{name}}`, `{{course}}` or `{{hours}}` is a field. `set merge graduates` fills the fields from one row of the table, and ‹ › over the page steps from row to row.
- Merge… makes one PDF with a page for every row. It leaves the list out, and this part too: it sits between `#unless email` and `/unless` markers in double braces, and every row has an email.
- The `set name …` lines in the rules block are what the fields show outside a merge, as in the gallery.

## Try it yourself

1. Step to Dev Patel's row with ‹ ›, then change his hours from 24 to 30. His certificate says 30 hours.
2. Add a line `Farah Haddad, The Italian kitchen, 24, 28 November 2026, Priya Raman, mailto:farah.h@example.com`. The merge has one more page.
3. Change `kicker The Old Mill Cookery School · Ludlow` to the name of your own school or club. Every certificate follows.
4. Change `gold` in the palette to #2b6cb0. The frame, the rule and the seal turn blue.

Next: *Letter to a list* writes one letter per person. *Client statements* merges totals instead of rows.
{{/unless}}
