~~~ selfscribe
use ./guide.self
~~~
# Folders and sync

Keep documents together in a folder on your computer. They link to each other, share rules,
and stay the same on every device you use.

## Work with a folder

Open **File › Open folder…**. The **Files** panel shows what is in it, and its documents can do
more together:

- **Link to each other:** `[[The market]]`, or `[the market](market.self)`.
- **Share rules:** keep them in a file such as `house-style.self` and start each document with
  `use ./house-style.self`. Change the file and every document follows.
- **Share rules without asking:** a `selfscribe.self` at the top of the folder gives its rules
  to every document there. `set project off` leaves a document out.
- **Share a stylesheet:** `selfscribe.css` at the top of the folder styles every document.
- **Show pictures and data beside them:** `![A map](images/map.png)`, `view: expenses.csv`.

[[Ctrl+Shift+F]] finds and replaces in every document of the folder, and shows each change
before you make it.

## Rename, move or delete a file

Select it in the **Files** panel and press [[F2]] to rename it. Type a path, such as
`archive/Trip`, to move it. Links follow: `[[Trip]]` becomes `[[Trip plan]]` in the documents
that link to it, and so do Markdown links, pictures and `use` lines.

[[Delete]] moves a file to the folder's `.trash`, and the note offers **Undo**. The `.trash`
folder is the one Obsidian uses too.

## Link documents by name

```
Meet at the ferry, then follow [[Trip plan]].
The money is in [[Trip plan#Budget]], and the list is [[packing|what to bring]].
```

`[[Trip plan]]` finds `Trip plan.self`, or a document whose title is Trip plan. After `#` comes
a heading, and after `|` the words to show.

- [[Ctrl]]-click a link to open it. A link to a document that does not exist is dimmed: click
  it and choose **Create**.
- Type `[[` to pick a document from a list.
- The **Links** panel lists the documents that link here, and the lines that name this one
  without a link. **Link** turns such a name into `[[Name]]`.
- The **Graph** panel draws each note as a circle and each link as a line. Click a circle to
  open its note.

## Tag lines and mention people

Write `#` and a word to tag a line, and `@` and a name to mention someone:
`Plant the pears by the south wall. #garden @sam`. The **Tags** panel counts every tag in the
folder and lists the lines that carry it. `tag:garden` in the search filter finds only those
lines. `#garden/pears` is a part of `#garden`.

## List tasks from across the folder

````
```query
tasks open in:garden/ sort due
```
````

The block lists the open tasks of the notes in `garden/`. Tick one there and it is ticked in
its own note. A task is a line that starts with a box, `[] water the beds`, and `due:2026-11-02`
gives it a date.

| Write | To list |
|---|---|
| `tasks #garden` | open tasks tagged #garden |
| `tasks due:7d sort due` | tasks due in the next week, and any overdue |
| `notes #trip sort changed desc` | notes tagged #trip, the latest first |
| `notes links:"Trip plan"` | notes that link to Trip plan |

Add `as table`, `as board` or `as calendar` to show the results another way.

## Coming from Obsidian?

Open your vault with **File › Open folder…**. Its notes, `[[links]]`, embeds such as
`![[Ferry]]`, properties, callouts and nested tags work as they are. Selfscribe adds no rules
block to your notes and writes nothing into the vault but your edits, so Obsidian can keep
using it.

## Bind documents into a workbook

A `workbook.self` lists the documents of a folder in reading order:

````
~~~ selfscribe
use workbook
set title Harbour guide
~~~
# Guide
- index.self
- market.self
- getting-there.self
# Appendix
- glossary.self
````

The **Files** panel shows it as a contents list you can drag to reorder. Export then makes the
whole workbook one book, with a cover and chapters. To send it,
**File › Export › Export folder as workbook (.zip)** packs it into one file.

## Use your documents on several computers

Selfscribe has no account and no cloud of its own. Choose how a folder stays in step:

| Way | For | You need |
|---|---|---|
| **Your other devices** | A folder the same on your phone and computers, device to device | Both devices on, with Selfscribe open |
| **Your own storage** | A folder kept in step through storage you choose | A second disk, WebDAV, S3, SFTP, FTP, git or Google Drive |
| **A synced folder** | A folder another app already syncs | Dropbox, OneDrive, iCloud Drive or Syncthing |
| **Live together** | Several people in one document at once | A network, or a relay |

### Link your devices

1. On the computer that has the folder, open it, then **Settings › Sync**. Press
   **Link a device…**. It shows a QR code and a short code.
2. On the other device, press **Join a device…** in the same place, or scan the QR code with
   the phone's camera.
3. Type the short code, choose the folder there, and press **Link and sync**.

The devices sync when the app opens, a little after you save, and every quarter of an hour. A
file changed on both keeps both copies, as `name (from DEVICE DATE).self`. Everything between
the devices is encrypted.

### Sync through your own storage

In **Settings › Sync**, press **Choose storage…** and pick where: another folder or disk,
WebDAV or Nextcloud, S3 storage, SFTP, FTP, a git repository or Google Drive. Passwords and
keys go to your computer's keychain.

**Look first** says what a sync would do and does none of it. **Sync** does it:

- A file changed on one side is copied to the other. A removed file goes to the trash.
- A document changed on both sides is merged line by line. Where both changed the same lines,
  your version stays and the other is saved beside it.
- A sync that would remove more than half of your files stops and asks first.

**Encrypt before upload** encrypts every file, names too, before it leaves your computer. A git
repository gets one commit per sync, so its history keeps every version.

### Keep a folder in Dropbox, OneDrive or iCloud

Put the folder inside the synced folder and open it on each computer with
**File › Open folder…**. A document changed on another computer reloads when the file arrives. If you have
unsaved changes, **Save** asks whether to keep yours or take the disk's.

### Reach your devices from anywhere with a relay

A relay passes changes between your devices and stores no documents. It also carries live
documents to the people you invite. Run one on Cloudflare or a server you rent, following the
relay's [README](https://github.com/SelfScribeDev/relay#readme), and put its address in
**Settings › Sync › Relay**. Everything is encrypted, so the relay cannot read it.

## Write in one document together

1. Open the document and choose **File › Share live**.
2. Choose what guests may do: change everything, fill in the tables only, or only read.
3. Send the code from the bar at the bottom. With a relay, **Link for anywhere** copies a link
   that works from anywhere.

The others choose **File › Join a live document…** and paste the code or the link. Everyone
sees the others type, each with a colour and a name. Undo takes back your own changes. Without
a relay, the others must be on your network.

## Keep folders on Android

The Android app keeps your folders inside the app. **File › Open folder…** lists them, with
**New folder…**. Uninstalling the app deletes them, so keep a copy elsewhere:

- Link the phone to your computer in **Settings › Sync**, and the folder stays the same on both.
- **Share as .zip…**, in a folder's **⋯** menu, sends the folder to mail, a chat or a drive.
- **Add files from the phone…**, in the Files panel's menu, brings files in.

Drafts, earlier versions, your settings and your rulebook library stay on each device. To
share a rulebook, keep it as a file in the folder.

=> [Automations and apps](automations.self) Things that happen by themselves, and a folder as an app.
=> [Pages and export](pages-and-export.self) A workbook as a book, a website or an e-book.
=> [Questions](faq.self) The web app, the desktop app and your privacy.
