~~~ selfscribe
use ./guide.self
~~~
# Questions

## Is a Selfscribe file just Markdown?

It can be. A document that starts with `use markdown`, or has no rules at all, reads like
Markdown. A document can also add rules of its own and change the ones it borrows, so it can
read like a screenplay, a chat or a contract. **File › Export…** makes a `.md` file when
someone needs one.

## Can someone without Selfscribe read my documents?

Yes. A `.self` file is plain text, so any text editor opens it. To show the finished page,
export a web page, a PDF or a Word file. The web page is one `.html` file with everything
inside.

## Is Selfscribe free?

Yes, every feature of it, in the browser and in the app. If you want to help pay for it,
**Help › Donate…** opens the page for a donation.

## Does anything go to the internet?

Your documents stay on your computer, and exports are made there too. The app goes online only
for these:

- **Updates.** The desktop app looks for a new version when it starts.
  **Settings › App and updates** turns that off.
- **What a document asks for.** A picture from a web address loads from there. A plugin that
  needs the network, such as a map, says so before you turn it on. An automation reaches only
  the addresses its connectors name.

## The web app and the desktop app

Writing, reading, views and export work the same in both. These differ:

| To | Web app | Desktop app |
|---|---|---|
| Open a folder and save into it | Chrome and Edge, after the browser asks | Yes |
| Sync a folder through your own storage | No | Yes |
| Write in one document together | Through a relay | On your network, or through a relay |
| Work on a SQLite database itself | Copy a table into the document | Views read it and write into it |
| Publish a website to Cloudflare | No, GitHub Pages works | Yes |
| Reach any server from an automation | Only servers that allow other sites | Yes |
| Keep an automation's secrets | Encrypted in the browser | In the system keychain |
| Capture from any app with a shortcut | Inside the page only | Yes |
| Compile LaTeX | Maths falls back to KaTeX | With your own TeX |

A browser keeps a web page away from your files and your network. The desktop app is installed,
so it can reach them. Your documents are the same files in both.

## Can a document run code?

No. Rules describe patterns and how things look, never programs. Charts, diagrams and data views come from
plugins that are part of the app. A button in a document runs an action from the folder's
`actions/`, whose steps are text you can read, and the app asks before the first run.

A plugin you install yourself is code, and it runs with the app's rights. Install only plugins
from people you trust.

## Where are my settings?

In `preferences.self`, a text file like any other. **Tools › Edit preferences.self** opens it.
In **Settings** ([[Ctrl+,]]), each control shows the `set` line it writes.

## Why does my text look different from what I typed?

Put the caret on it and open the **Inspector**. It says which rule made the text and which
rules it won over. **Show syntax** ([[Ctrl+Shift+M]]) keeps the marks visible in Hybrid mode.

## I closed the window without saving. Is my work lost?

No. Open Selfscribe again, and Home lists **Unsaved work from last time**. A new document comes
back with **Open**, and a folder's document with **Put back**.

## Can I use my own fonts?

Yes. For the app, open **Settings › Text and fonts**. For a document, write `set font NAME` in
its rules block. Where the font is not installed, the look's own font is used.

## Can I use my Obsidian vault?

Yes. Open it with **File › Open folder…**. Its links, embeds, properties, callouts and tags work
as they are, and Selfscribe adds nothing to your notes.
[Folders and sync](folders.self#coming-from-obsidian) says more.

=> [Start here](getting-started.self) A first document in five minutes.
=> [Reference](reference.self) Every word of the rules block.
=> [Folders and sync](folders.self) Your documents on every device.
