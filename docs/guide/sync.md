# Use your documents on several computers

Selfscribe has no account and no cloud of its own. Your documents are plain files on your
computer. There are four kinds of sync.

## Which kind of sync?

| Kind | For | You need | Where your files live | Web or desktop |
|---|---|---|---|---|
| [Live together](together.md) | Writing in one document with other people, as they type | The others on your network, or anywhere through a relay of your own | On the computer of the person who shares. Nothing is stored on a server | Desktop app on a network. Through a relay, the browser too |
| [Your other devices](#sync-with-your-other-devices) | One folder the same on your phone and your other computers, directly | Both devices on, with Selfscribe open. On the same network, or a relay of your own when apart | On each device. Nothing is stored anywhere else | Desktop app and Android app |
| [Your own storage](#sync-with-your-own-storage) | A folder on several computers, kept in step by the app | A second disk, WebDAV or Nextcloud, S3 storage (Amazon S3, Cloudflare R2, Backblaze B2, MinIO), SFTP, a git repository or Google Drive | On each computer, and in the storage you chose | Desktop app |
| [A folder another app syncs](#keep-a-folder-in-a-synced-folder) | A folder on several computers, with a service you already use | Dropbox, OneDrive, iCloud Drive or Syncthing | On each computer, and wherever that service keeps them | Desktop app and browser |

Live together is for a document someone has open now. The other three keep a whole folder in
step. Your other devices need both devices on at the same time; the last two do not.

**A relay of your own.** A relay passes changes between your devices and stores no
documents. Run one free on Cloudflare or on a server you rent (its
[README](https://github.com/SelfScribeDev/relay#readme) takes you through it), and put its address in
**Settings › Sync › Relay**. It carries [live documents](together.md) to anyone you send the
link, and your folder between your own devices when they are apart. Everything is encrypted
so that the relay cannot read it.

**Coming later.** A free relay that we run, so there is nothing to set up, paid for by
donations. And a paid hosted service for online forms, documents and sync, for those who want
one. The app itself stays free.

## Sync with your other devices

Keep a folder the same on your phone and your other computers, with no storage in between
and no account. The two devices talk to each other: directly when they are on the same
network, and through your relay when they are apart. Both must be on, with Selfscribe open.

### Link a device

1. On the computer that has the folder, open the folder, then **Settings › Sync**. Under
   **Sync with your other devices**, press **Link a device…**. It shows a QR code and a short
   code.
2. On the other device, open Selfscribe and press **Join a device…** in the same place. On a
   phone, scanning the QR code with its camera opens the app at this step. Or copy the link
   across and paste it.
3. Type the short code, then choose the folder here: the open one, a new one, or another.
   - A new or empty folder fills with the other device's files.
   - A folder that has files is joined with the other's. Nothing is overwritten: a file that
     differs on the two keeps both copies, as `name (from DEVICE DATE).self`.
4. Press **Link and sync**. Both devices now list each other, and the first sync starts.

The short code is never sent anywhere: a photo of the QR code alone links nothing. The other
device shows this one by its name. To change it, press **Rename** under the list.

### When it syncs

Each linked device has a line in Settings › Sync. It says where the other device was last
reached (on this network, or through the relay), when, and when the folder last synced.

- It syncs when the app opens, every 5, 15 or 60 minutes (15 at first: change it on the
  line), about twenty seconds after you save, when the other device comes online, and when
  you press **Sync now**.
- It is quiet unless it needs you, as a sync location is: a conflict, or a sync that would
  remove more than half of the files, which stops and waits for you.
- When the other device is not on, its line says so ("Phone is not reachable: it syncs when
  both are open"), and it tries again later.
- A file removed on one device goes to the folder's trash on the other.

To stop, press **Unlink** on the line. Do it on both devices. The files stay where they are.

### Sync when the devices are apart

On the same network the devices find each other by themselves: each tells the other its
addresses whenever they talk, so the next sync goes straight there. With no relay set,
that is the only way, and the line says so.

The first time you link a computer, Windows asks whether Selfscribe may use the network.
Allow it. Otherwise your other devices reach this computer only through the relay.

To sync when the devices are apart, set the same relay on both, in **Settings › Sync ›
Relay**, before you link them. A device first tries the other on the network, for a moment,
then through the relay.

### What can others see?

Nothing of what you write. Everything the two devices say to each other is encrypted, on the
network and through a relay. The QR code holds a key made for this link alone, and every
conversation starts with fresh keys made from it, so a message recorded once cannot be played
back later. A relay sees that two devices talk, when, and how much. It cannot read a file name
or a word. The key is kept in the computer's keychain, and on a phone in the app's own storage.

### More

- One link is two devices. For three or more, link each to the computer that is on most: it
  keeps them all in step.
- One of the two does the syncing (the one that joined) and keeps the record of what both
  had. The other answers it, and asks it to sync after you save there. Either one's **Sync
  now** works.
- A phone answers only while Selfscribe is open on it, in front.

## Sync with your own storage

Open your folder, then **Settings › Sync** (or run **Sync…**). It starts with the kinds of
sync. Press **Choose storage…**, or **Add a sync location** once you have one. Its
first step lists the ways to sync, the easiest first, and each says what you need before you
start:

| Sync location | For | You need |
|---|---|---|
| Another folder | A second disk, a network share, a USB stick | A second disk, a share, or a folder another program already syncs. No account |
| Your own Cloudflare account | A private bucket, encrypted before upload; other computers linked with a QR code | A Cloudflare account (free); you will make an API token |
| WebDAV | Nextcloud, ownCloud, most NAS boxes | The folder's address, your user name and password |
| S3 storage | Amazon S3, Cloudflare R2, Backblaze B2, MinIO | A bucket, and an access key with its secret |
| SFTP | A server over SSH: a VPS, a hosting account | A server you already reach with `ssh`, and its SSH key on your computer |
| FTP | An FTP server | The server's address, your user name and password. Encrypted (FTPS) unless you say otherwise |
| Git repository | GitHub, GitLab, any git server | A repository you can push to, and git installed. Git signs in as it already does on your computer |
| Google Drive (advanced) | A folder of your Drive | A Google Cloud project of your own with a Desktop app client. For people who know Google Cloud |

The same first step has **Join from another device**, for a folder already set up on another
computer, and a field for a setup someone sent you.

Passwords, keys and passphrases go to your computer's keychain. They are never written to a
file, and the app does not show them again.

Then, on the sync location:

- **Look first** says what a sync would do, and does none of it.
- **Sync** does it, and lists each file: uploaded, downloaded, merged, removed, or
  "conflict: both copies kept".

Hold the pointer on one of those words to read it in a sentence: "to upload" is "3 files
changed here will be uploaded to the sync location", and "conflict: both copies kept" is
"changed on both sides in ways that cannot be put together: both copies are kept, nothing is
lost".

A sync carries each side's changes to the other:

- A file changed on one side is copied to the other.
- A file removed on one side is removed on the other. On your computer it goes to the
  folder's trash, so it can be put back.
- A file changed on one side and removed on the other is kept.
- **A document changed on both sides is merged**: your lines and the other computer's lines
  are put together. Two people changing different records of one table both keep their change.
- Where both sides changed the same lines, nothing is thrown away: your version stays, and
  the other is saved beside it as `name (from PLACE DATE).self`. Take what you need from it,
  then move it to the trash.
- A sync that would remove more than half of your files stops and asks first. That is what
  an unplugged disk or a wiped server looks like.

A sync location that cannot be reached is tried again a few times. A sync that is cut short
is finished by the next one. To sync with several sync locations, add each: the folder is the
middle.

### Two people, one folder

Each person has their own copy of the folder on their own computer, and both sync with the
same sync location. To set the second person up without typing it all again:

1. On the first computer, in Settings › Sync, press the share button on the sync location.
   Its setup is copied: a line that starts with `selfscribe-place:`.
2. Send that line to the other person, any way you like. It holds what the sync location is
   and where, and no password, key or passphrase: tell them those another way.
3. They open an empty folder (or their copy), press **Add a sync location**, paste the line into
   **Someone sent you a setup?**, give the password, and press Sync. The folder fills.

From then on each side's changes reach the other at the next sync. Two people changing
different lines or different records of one document both keep their change. It is not
live: you see the other's change after a sync, not as they type.

### Let it sync by itself

In a sync location's form, **Sync** says when: only when you press Sync, or every 5 minutes,
every 15 minutes or every hour. A sync location set to a time is synced when you open the folder, at
that interval, and about twenty seconds after you save. It runs while the folder is open
in the app.

By itself, a sync is quiet. While it goes, the sync location's line says how many files are
done and which one it is at. It speaks up only when you are needed:

- A conflict: a file was changed on both sides in the same lines, and both copies are kept.
- The sync location did not let the app in (a changed password).
- The sync would remove more than half of your files. By itself the app never goes past
  that stop: open Settings › Sync, look, and go ahead there if it is what you meant.

A sync location that cannot be reached is tried again later, with no message: its line in
Settings › Sync says so.

### Encrypt before upload

Tick **Encrypt before upload (only you, with your passphrase, can read it)** when you add a
sync location, and give a passphrase. Everything is encrypted on your computer before it
leaves, the names of files too. The sync location holds nothing it can read, and neither can
anyone who gets into it. Its line says **Encrypted**.

- Use it for storage you rent or do not fully trust.
- Do not use it for a sync location you also want to open with other programs: what is
  encrypted is readable only by Selfscribe with the passphrase.
- There is no way back in without the passphrase. On another computer, add the same sync
  location with the same passphrase.
- The sync location still shows how many files there are, about how long each is, and when
  each changed.
- A git repository cannot be encrypted: its history would be of files no one can read.

### A server of your own

A small server (a VPS) or a computer at home is a sync location like any other:

- **Over SSH**: add an SFTP sync location. Nothing to install on the server beyond SSH itself.
- **At home, from outside**: Tailscale gives your computers private addresses that reach
  each other anywhere; a Cloudflare tunnel gives a home server a public address. Either way,
  add the sync location by that address (a share, WebDAV or SFTP).

### A git repository

A repository on GitHub, GitLab, Codeberg, a server of your own, or a folder on a share: each
sync is **one commit**, so the repository's history keeps every version of every document.

1. Make an empty repository (on GitHub: **New repository**, nothing ticked), or use one you
   have.
2. In Settings › Sync, **Add a sync location**, choose **Git repository**, and give its address:
   `https://github.com/ana/notes.git`, or `git@github.com:ana/notes.git` for SSH.
3. Leave **Branch** empty to use the repository's own (`main` for a new one), or name
   another, such as `notes`.
4. Press **Look first**. It reaches the repository and says what a sync would do: if it
   says something is wrong, it says what.

The app has no password of its own for it. It runs **git**, which must be installed
([git-scm.com](https://git-scm.com)), and git signs in the way it already does on your
computer:

- **HTTPS**: Git for Windows signs you in to GitHub or GitLab in the browser, once (Git
  Credential Manager). On a Mac or Linux, use a credential helper or a personal access
  token, as you would for `git push`.
- **SSH**: your SSH key, added to the server. The app never asks for its passphrase: use
  `ssh-agent`, or a key without one.

What happens at each sync:

- The app fetches the branch, downloads what changed there, and merges what changed on both
  sides, as with any sync location.
- Then it makes one commit with what changed in your folder, such as
  `Sync from ANA-PC, 2026-11-21 14:05 UTC: 2 files changed, 1 file added`, and pushes it.
  Nothing is ever forced: history only grows.
- If someone pushed in the meantime, the app fetches again and syncs once more. If the
  branch moves on again, it stops and says so; nothing is lost, and the next sync sends it.
- Your name and email are git's own (`git config user.name`); without them, the commit is
  by your computer's name.

The app keeps its own copy of the repository in its data on your computer, not in your
folder. If **your folder is itself a git repository**, it is left alone: its `.git` is
never read or synced, its history is not touched, and what a sync downloads lands as
ordinary changes in your files, for you to commit or not. Point such a sync location at a
repository or branch of its own, or you will see the app's commits beside yours.

A git sync location is for the desktop app. On Android and in the browser it is not there
yet.

### Google Drive

Drive needs a sign-in the app cannot yet do for you. In the Google Cloud console, make a
project, switch on the Drive API, and make an OAuth client of the kind "Desktop app". Get a
refresh token for it with the scope `https://www.googleapis.com/auth/drive`. Give the client
id, its secret and the refresh token when you add the sync location, with the id of the Drive folder
(the last part of its address in the browser). Google's own documents (Docs, Sheets) are
left alone; files removed by a sync go to Drive's trash.

## Keep a folder in a synced folder

Dropbox, OneDrive, iCloud Drive and Syncthing each keep a folder in step between your
computers. Put your documents inside it and that app does the syncing. This works in the
browser too.

1. Put your folder of documents inside the synced folder, such as `Dropbox/Notes`.
2. On each computer, open it with **File › Open folder…**.
3. Write. The sync service copies each saved file to your other computers.

In the desktop app, a document changed on another computer reloads as soon as the file arrives.
If you have unsaved changes in it, your text stays, and a note says the file changed. In the
browser, reopen the document to see the other computer's changes.

Turn on **Settings › Editing › Autosave** if you switch computers often. Then your work reaches
the other computers without your saving it by hand.

## When two computers change the same document

Saving never overwrites a change you have not seen. When the file changed on disk since you
opened it, **Save** asks:

- **Keep mine** saves your text over the other one.
- **Take the disk's** replaces your text with the other one.
- **Cancel** saves nothing, so you can copy what you need first.

The dialog shows the lines that differ. While the question waits, autosave stops for that
document.

Some services keep both versions when two computers save at once, as a second file such as
`Trip (conflicted copy).self`. Open both, take what you need from the copy, then move the copy to
the trash.

## Keep a folder in git

To have the app commit and push for you, add a git repository as a sync location (see "A git
repository" above). To use git yourself instead: documents are text, so git shows each
change line by line. Add these lines to the folder's `.gitignore`:

```
.selfscribe/
.trash/
```

`.selfscribe/` holds what each computer had open, which differs from one computer to the next.
`.trash/` holds the files you moved to the trash.

## What stays on one computer

- **Drafts and earlier versions** live in the app on each computer, not in the folder. Save
  before you move to another computer.
- **Settings and your rulebook library** live in the app too. To share a rulebook, save it as a
  file in the folder and write `use ./name.self`.
- **A supporter key** is kept on each computer. Add the same key on every one.

## On Android

Open **File › Open folder…** to see your folders on the phone. **New folder…** makes one, and
**Open a .zip as a folder…** turns a `.zip` from your computer into one. The folder examples,
such as plant care, become folders there the first time you open them, so what you add stays.

These folders are kept inside the app. Uninstalling the app deletes them, so keep a copy
somewhere else:

- **Keep it in step with your computer.** Link the phone and the computer in **Settings › Sync**,
  and the folder stays the same on both ([your other devices](#sync-with-your-other-devices)):
  scan the computer's QR code with the phone's camera.
- **Send it as a .zip.** In **Open folder…**, open a folder's **⋯** menu. **Share as .zip…**
  sends it to email, a chat or a drive app. **Save a copy as .zip…** puts it in Downloads or on
  a drive.
- **Bring files in.** In the **Files** panel, the folder's menu has **Add files from the
  phone…**. To send one file out, hold it in the list and choose **Share…**.

A deleted folder waits under **Recently deleted** for 30 days, and **Put back** returns it.

A folder elsewhere on the phone, such as Downloads or a memory card, does not open as a folder.
Open a single file from there, or a `.zip`, which becomes a folder in the app.

## Next

- [Write in one document together](together.md): live, as you type.
- [Folders and workbooks](folders.md): many documents together.
- [Unsaved work and versions](unsaved-work.md): drafts and earlier versions.
