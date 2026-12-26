# Download Selfscribe

## The web app and the desktop app

Writing, reading, views and export work the same in both. The desktop app also does these:

| To | Web app | Desktop app |
|---|---|---|
| Save into your folders | Chrome and Edge, after the browser asks | Yes |
| Keep a folder in sync over SFTP, WebDAV, S3, git or Google Drive | No | Yes |
| Write into a table file or a SQLite database | A copy only | Yes |
| Write in one document with other computers | No | Yes, on your network |
| Share a form on your network, or publish to Cloudflare | No | Yes |
| Compile real LaTeX with your own TeX | No | Yes |
| Let automations reach any server and sign in | Only servers that allow it | Yes |
| Open files on a double-click, capture from any app | No | Yes |

A browser keeps a web page away from your files and your network. An installed app can reach
them. The [guide](./guide-faq.html#the-web-app-and-the-desktop-app) has the full list.

## Which one to take

- **Windows**: take the installer, `setup.exe`. It installs for you alone, needs no
  administrator and keeps itself up to date. The `.msi` is for IT departments. The portable
  `.exe` runs from anywhere, a USB stick included. It tells you when a new version is out, and
  you replace the file yourself.
- **macOS**: take the `.dmg`. It runs on Apple silicon and Intel.[^1]
- **Linux**: the `.AppImage` runs anywhere and updates itself. The `.deb` and `.rpm` are for
  your package manager.
- **Android**: take the `.apk` and install it by hand for now.[^2]
- **In the browser**: open [app.selfscribe.dev](https://app.selfscribe.dev), with nothing to install.
  It works offline once opened, and you can install it as an app from the browser's menu.

## How updates arrive

An installed app looks for a new version when it starts and every few hours. It downloads the
update quietly and installs it when you close the app. To install only when you say so, choose
Settings › App and updates › Updates.

Every platform gets each release at the same time, built from the same source. Each release
lists what changed.

## Make pages and PDFs from the command line

`selfscribe-cli`, in the same release, has one zip for Windows, macOS and Linux. Unzip it
anywhere and run `self pdf report.self`. [The command line](./guide-command-line.html) shows
the rest.

## Use the engine in your own code

The engine alone, as WebAssembly with its JavaScript, is `selfscribe-wasm` in the same release.
[Embed the engine](./integrate.html) shows how to use it. The source is on
[GitHub](https://github.com/SelfScribeDev/selfscribe).

[^1]: Until the app is signed by Apple, open it the first time with right-click › Open.
[^2]: When Android asks, allow installs from your file manager or browser. The app is not in a store yet.
