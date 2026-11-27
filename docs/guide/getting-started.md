# Start here

A Selfscribe document is a plain text file. A few lines at its top, the **rules block**, say
what its marks mean, and Selfscribe draws the page from them. This page takes five minutes.

Everything here works in the browser and in the desktop app. Sync, a live database and a few
other things need the desktop app: see
[The web app and the desktop app](faq.md#the-web-app-and-the-desktop-app).

## 1. Make a document

Press **Ctrl+N**, or **New document** on Home. The new page starts like this:

```
~~~ selfscribe
use markdown
~~~
```

That is the rules block. `use markdown` borrows the built-in Markdown rules, so the usual marks
work straight away. In the editor the block folds into a small **Rules** chip. Click it to open
it. Type something under it:

```
# Shopping

- **bread**
- milk
- eggs
```

## 2. See it five ways

![Split mode: the text and its rules block on the left, the finished page on the right](../images/guide-split.png)

The buttons at the top right change how you see the same text. **Alt+M** steps through them.

| Mode | What you see |
|---|---|
| **Source** | The plain text, every mark showing. |
| **Hybrid** | The text drawn as you type. Marks show only where the caret is. |
| **Write** | The finished page, and you type straight onto it. |
| **Preview** | The finished page, to read. |
| **Split** | The text and the page side by side. |

## 3. Add a rule of your own

Open the rules block and add one line under `use markdown`:

```
~~~ selfscribe
use markdown
word  eggs  -> mark
~~~
```

Every *eggs* is now highlighted. A rule says where to look (`word`), what to look for (`eggs`)
and what it becomes (`mark`). Add CSS in braces to change how it looks:

```
word  eggs  -> mark  { background: gold; border-radius: 4px }
```

A `line` rule matches a whole line. The `_` stands for whatever text is there:

```
line  !! _  -> p  { color: crimson; font-weight: 700 }
```

Now write `!! The shop closes at six` in the document.

## 4. Name your colours

Write a colour once in a **palette**, with a shade for dark pages if you like, and use it
anywhere as `var(--name)`:

```
palette  alert  #c92a2a  dark #ff8787
line  !! _  -> p  { color: var(--alert); font-weight: 700 }
```

Change the palette line and everything that uses it follows. Click the small swatch beside a
colour to choose another one.

## 5. Ask what anything is

Open the **Inspector** from the strip of buttons at the edge of the window. Put the caret on
anything, or click it in the preview, and the Inspector says what it is, which rule made it and
how it looks. On a line of the rules block, it shows that rule and everything it matches. Press
**F1** on any word of the rules block to read about it.

![The Inspector on a line made by a rule of the document: what it is, how it looks, where it comes from](../images/guide-inspector.png)

## Next

- [How to…](how-to.md): a list of things you can do, each with the steps.
- [Recipes](cookbook.md): rules to copy, for chats, checklists, clauses and more.
- **File › New from… › An example…** opens any example as a copy you can change.
