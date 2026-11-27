# Write in one document together

Two or more people can have the same document open and write in it at the same time. Each
sees what the others type as they type it, and where their carets are. The document stays
a plain file on the computer of the person who shares it.

This is for a document someone has open now. To keep a whole folder in step between
computers, with no need to be there at the same time, see [Several computers](sync.md).

## Share a document

1. Open the document.
2. **File › Share live**, and choose what guests may do:
   - **Guests can change everything.**
   - **Guests fill in the tables only.** They can change and add records in the document's
     data blocks, and nothing else: not the columns, not the text around them. Where a
     table or a column names its `editors` (see [Data](data.md)), your computer keeps to
     it by the name each guest joined with: a table that is not theirs they cannot change,
     and in a column that is not theirs they cannot type. A guest who may change only some
     columns of a table fills in cells there and does not add records. A name is what the
     guest typed, not proven: share with people you know.
   - **Guests only read.** They watch it change.
3. A bar appears at the bottom with a code. Press it to copy it, and send it to the others.
   With a relay set (below), the bar also has **Link for anywhere**: press it to copy a link
   that anyone joins from, wherever they are.

In the desktop app the code has this computer's address before it, such as
`192.168.1.20:47420/K7M2QX`: that is what someone on another computer types. In the
browser the code is six characters, and works between windows of the same browser.

The first time you share from the desktop app, Windows may ask whether Selfscribe may
accept connections on your network. It has to, for another computer to reach it.

## Join

1. **File › Join a live document…**
2. Type or paste the code, with the address before it if there is one, or paste the link.
3. The document opens in a tab of its own, named after the original with "(live)".

Your copy is yours to keep: when the session ends, the tab stays open with the text as it
was, and you can save it.

## While you write

- Everyone's changes go in, whoever typed first. Two people typing in the same sentence
  both keep their letters.
- Each of the others has a colour. Their caret shows in the text with their name over it,
  and what they have selected is tinted.
- Undo takes back your own changes, not the others'.
- Views, forms and boards in the document write the same text, so a record changed in a
  table by one person changes for everyone.
- If you change something you may not (see above), the change is taken back and the bar
  says so.

**One person at a time.** As the person who shares, you see each guest in the bar. Press a
guest's name to say what that one may do from now on: everything, the tables only, or only
read. They are told at once. **Take … out** removes someone from the session; they keep
the copy they have and cannot come back into it.

To stop, press **Stop sharing** (or **Leave**) in the bar. When the person who shares
stops, or closes the document, the others are told.

## Who can reach it

- **The same network**: an office, a home. The address works as it is.
- **Anywhere, through a relay**: with a relay set, share as usual and send the link from
  **Link for anywhere**. It works in the web app too, for the one who shares and for the
  ones who join.
- **Somewhere else, without a relay**: both computers join one private network first, such
  as Tailscale; then the address Tailscale gives the sharing computer works the same way.

Without a relay, a guest's app only asks addresses on a private network, and what travels
there is not encrypted by Selfscribe itself (on Tailscale, Tailscale encrypts it).

Anyone who has the code, or the link, and can reach you can join while you share. Stop
sharing when you are done; a new share has a new code and a new link.

## Reach people anywhere through a relay

A relay is a small server that passes what you type between you and the people who join.
To set one:

1. Run your own, free on Cloudflare or on a server you rent. The guide is the relay's
   [README](https://github.com/SelfScribeDev/relay#readme): about ten minutes.
2. Open **Settings › Sync**, put its address under **Relay**, such as
   `https://relay.example.com`, press **Test**, then **Save**.

From then on, Share live gives a link as well as the code. The bar says "Opening a link
through …" for a moment; if the relay does not answer, it says so, and people on your
network can still join.

**What the relay sees.** Everything is encrypted on your computer before it leaves, with a
key that is in the link and never reaches the relay. The relay sees who connects and when,
and how much passes, but not the document, its title or anyone's name. It keeps nothing.

**More.** A web page served over https reaches only a relay at an `https://` address. A
relay on your own network at a plain `http://` address works from the desktop app. A
relay run by Selfscribe, with nothing to set up, comes later.

## What it does not do yet

- **Phones**: not built for the Android app.
- **A guest sees the document, not the folder.** The pictures and data files the document
  names are handed to the guest as they are needed (up to 2.5 MB each); nothing else in
  your folder is. A guest who may change things and changes a view of such a data file
  (`.csv`, `.tsv`, `.json`) changes your file; if two people change the same file in the
  same few seconds, the later change is the one kept. A table of a database that the
  document names is shown to the guest and changed only by you; the database file itself
  is never sent.
- **`editors` on a view's line** is kept to by each person's app, not by the session; on
  a table's opening line and on a column it is kept to by the session, for guests who fill
  in the tables only. A guest who can change everything can change those lines too.
- **A form anyone can fill in from a link** is not built.
- It has been tried between windows of one browser, over this computer's own address, and
  between two browser profiles through a relay on this computer. It has not yet been tried
  between two real computers.

## Next

- [Several computers](sync.md): a folder kept in step, at your own pace.
- [Data](data.md): tables, and who may change what.
