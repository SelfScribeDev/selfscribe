# Questions

## Is a Selfscribe file just Markdown?

It can be. A document that starts with `use markdown`, or has no rules at all, reads like
Markdown. The difference is that a document can add rules of its own and change the ones it
borrows. So it can also read like a screenplay, a chat or a contract. When someone needs a `.md`
file, export one with **File › Export…**.

## Can someone without Selfscribe read my documents?

Yes. A `.self` file is plain text, so any text editor opens it. To show someone the finished
page, export a web page, a PDF or a Word file. The web page is one `.html` file with everything
inside.

## Does anything go to the internet?

Your documents never do. They stay on your computer, and exports are made there too. The app
goes online only for these:

- **Updates.** The desktop app asks for a new version when it starts and every few hours. Turn
  it off in **Settings › App and updates › Updates**.
- **What a document asks for.** A picture or an embed from a web address loads from there. A
  plugin that needs the network, such as a map, says so before you turn it on. An automation
  fetches only the addresses its connector names.

A supporter key is checked by the app itself, offline. The
[privacy page](https://selfscribe.dev/privacy.html) says exactly what is sent.

## The web app and the desktop app

Writing, reading, views and export work the same in both. These differ:

| To | Web app | Desktop app |
|---|---|---|
| Open a folder and save into it | Chrome and Edge, after the browser asks. Other browsers work on a copy | Yes |
| Keep a folder in sync over SFTP, WebDAV, S3, git or Google Drive | No | Yes |
| Change a table file you opened on its own | A copy, not saved to disk | Writes into the file |
| Open the folder a file is in | No | Offered when you open the file |
| Work on a SQLite database itself | Copy a table into the document | Views and mail merge read it, edits go into it |
| Write in one document together | Between windows of this browser | With other computers on your network |
| Share a table's form on your network, or through a tunnel | No | Yes |
| Publish a website or a form to Cloudflare | No. GitHub Pages works | Yes |
| Compile real LaTeX | Maths falls back to KaTeX | With your own TeX |
| Reach a server from an automation | Only servers that allow other sites | Any address |
| Sign in to Xero or Google from an automation | Save an access token instead | Yes |
| Keep an automation's secrets | Encrypted in this browser | In the system keychain |
| Choose which files open in Selfscribe | No | Settings › File types |
| Capture from any app with a shortcut | Alt+Q inside the page | Yes |
| Install plugins | Settings › Plugins | Settings › Plugins, or a plugins folder |
| Get a new version | Reload the page | Downloads and installs itself |

A browser keeps a web page away from your files, your network and the rest of your computer.
The desktop app is installed, so it can reach them. Your documents are the same files in both.
[Download the desktop app](https://selfscribe.dev/download.html) for Windows, macOS or Linux.
The Android app does some of these, not all. It keeps your folders inside the app, and sends
them out as a `.zip`: see [On Android](sync.md#on-android).

## Is Selfscribe free?

Yes, every feature of it, in the browser and the app. If it helps you,
[a donation](https://selfscribe.dev/pricing.html) keeps it going. Donors get a supporter key,
which stops the occasional note asking for support. It adds nothing else.

## Can a document run code?

No. Rules describe patterns and CSS, never programs. Charts, diagrams and data views come from
plugins that are part of the app. **Tools › Manage plugins…** adds one to a document.

A button in a document can run an *action* from the folder's `actions/` files, such as fetching
the weather into a data file. The action's steps are text you can read, and the app lists them
and asks before the first run.

A plugin you install yourself is different. It *is* code, and it runs with the app's rights in
every document that uses it. Install only plugins from people you trust. See
[Plugins](plugins.md).

## Where are my settings?

In `preferences.self`, a text file like any other. Open it with
**Tools › Edit preferences.self**. In **Settings** (Ctrl+,), each control shows the `set` line
it writes there.

## How do I print on A4 or Letter?

Open **File › Page setup…** and choose the paper and the margins. They are saved in the
document, so printing (Ctrl+P), PDF and Word all use them. See
[Pages and export](pages-and-export.md).

## Why does my text look different from what I typed?

Put the caret on it and open the **Inspector**. It says which rule made the text and which
rules it won over. To see the marks in Hybrid mode, press **Show syntax** (Ctrl+Shift+M).

## Why does my rule do nothing?

Look at the rule's line and at the problem count in the status bar. Selfscribe tells you when a
pattern can never match, or when another rule wins. Two things often catch people out:

- An inline pattern needs something you type at both ends. `==_==` works, `_!` does not.
- When two rules could match the same text, the longer pattern wins. `**_**` beats `*_*`,
  whichever comes first. The Inspector shows which rule won.

## How do I use the same colour in many rules?

Name it once in a **palette** and use it as `var(--name)`:

```
palette  accent  #6741d9  dark #b197fc
word  NOTE:  -> strong  { color: var(--accent) }
```

The `dark` colour is used on dark pages. Change the palette line and every rule follows. Rules
that should look alike can share a **class** instead: `class badge { … }`, then `-> span.badge`.
See [Looks and colours](styling.md).

## I closed the window without saving. Is my work lost?

No. Open Selfscribe again, and Home lists **Unsaved work from last time**.

- A new document comes back with **Open**.
- A document of a folder goes back into its file. Open the folder again and choose **Put back**.
  Or choose **Open as new** on Home to keep the changes apart.

Each save also keeps a version. **File › Earlier versions…** brings one back. See
[Unsaved work and versions](unsaved-work.md).

## Can I use my own fonts?

Yes. For the app, open **Settings › Text and fonts**. For a document, write `set font NAME` in
its rules block. The document's font is used on any computer where it is installed. Elsewhere,
the look's own font takes over.

## Can I use my Obsidian vault?

Yes. Open it with **File › Open folder…**. Its links, embeds, properties, callouts and tags work
as they are, and the **Graph** panel shows how the notes link. Selfscribe adds nothing to your
notes, so Obsidian can keep using them. See [Coming from Obsidian](folders.md#coming-from-obsidian).

## Can I keep part of a document private?

Yes. Select it and choose **Edit › Encrypt selection…**. The file then keeps that part as
ciphertext that only your passphrase opens, and search, drafts and exports never see the plain
text. There is no way back without the passphrase, so keep it somewhere safe. See
[Plugins](plugins.md#lock-part-of-a-document-with-a-passphrase).

## Next

- [How to…](how-to.md): short answers, each with the steps.
- [Words](glossary.md): what Selfscribe calls things.
