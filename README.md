# Aetheria

<p align="center">
  <img src="src-tauri/icons/128x128.png" alt="Aetheria Logo" width="128" />
</p>

<p align="center">
  <strong>Professional Writing Environment for Fiction Authors</strong>
</p>

<p align="center">
  <a href="https://github.com/sayghteight/Aetheris/releases/latest">
    <img src="https://img.shields.io/github/v/release/sayghteight/Aetheris?style=flat" alt="Latest Release">
  </a>
  <img src="https://img.shields.io/github/languages/code-size/sayghteight/Aetheris" alt="Code Size">
</p>

---

Aetheria is a powerful, cross-platform desktop application designed specifically for fiction writers. It provides a complete environment for managing novels, short stories, and any narrative project — from the first draft to the final export.

## ✨ Features

### 📚 Library & Sagas
- **Novels and sagas in one library** — every project is a novel on its own, or a saga that gathers several of them under the same narrative universe
- **A saga is a container** — it is not a novel with many chapters: each novel inside keeps its own manuscript, scenes and writing tools
- **A shared world** — the universe, the timeline and the calendars belong to the saga, so a character, a place, an event or a calendar written in one novel is seen from all of them
- **Saga overview** — all the novels of the saga on one screen, with the progress of each one, the shared world they live in, and one click to open any of them
- **Manage the novels** — create, rename, reorder and remove them from the saga, keeping the file or deleting it
- **Clear identification** — sagas carry their own emblem and badge, in the library and in the header of the novels that belong to them

### 📝 Manuscript Editor
- **Rich Text Editing** — Powered by TipTap (ProseMirror) with support for headings, bold, italic, underline, lists, blockquotes, and code
- **Scene Management** — Organize your manuscript with Parts, Chapters, and Scenes
- **Status Tracking** — Mark scenes as Draft, Review, or Final
- **Metadata** — Add synopses, author notes, and writing goals to each scene
- **Word Count & Stats** — Real-time word count and estimated reading time
- **Spell Check** — Built-in spell checking support
- **Split & Merge Scenes** — Divide long scenes or merge multiple scenes into one
- **Find & Replace** — Search and replace text across your manuscript

### 🌌 Universe Management
Keep all your worldbuilding organized in one place:
- **Characters** — Create and manage character profiles
- **Locations** — Track places in your story world
- **Items** — Objects and artifacts
- **Races** — Species and peoples
- **Organizations** — Groups, factions, and institutions
- **Notes & Research** — Freeform notes and research materials

### 🎙 Voice Dictation
- **Write with your voice** — on Android, the microphone button appears next to the text fields of the manuscript, the timeline and the universe, and what you say is written where the cursor is
- **Live transcript** — while you dictate, a panel at the bottom of the screen shows what is being heard
- **Spoken commands** — "new paragraph", "comma", "delete word" and the like are understood in English and Spanish, so the hands stay on the phone
- **Uses the system engine** — the recognition is the one of Android, with no model to download and no data leaving the device unless the system's own service sends it
- The interface is ready for a desktop engine: the voice module talks to an engine, not to a specific one

### ⏱️ Timeline
- Create events with precise timestamps (year, month, day, hour, minute)
- Link events to calendar systems
- Associate events with manuscript scenes

### 📅 Custom Calendars
- Define your own calendar systems with custom months, days per week, and era names
- Perfect for fantasy and science fiction worlds with non-standard time systems

### 📤 Export System
Export your manuscript in multiple formats:
- **PDF** — Print-ready documents
- **DOCX** — Microsoft Word compatible
- **HTML** — For web publishing
- **Markdown** — For use with other writing tools
- **TXT** — Plain text

Export options include:
- Include/exclude scene titles, chapter titles, part titles
- Include synopses and author notes
- Select specific scenes or export everything

### ✍️ Style Analysis
Read how you write, scene by scene:
- **Repeated Phrases** — the sentences that have been copied from one scene to another, and where they appear
- **Filler Words** — the expressions that repeat without saying anything
- **Repeated Words** — the word that piles up inside the same scene
- **Narration Verbs** — the verbs that tell the story over and over (*said*, *looked*…), with alternatives
- **Suggestions** — alternatives for the filler words and the verbs, from a curated dictionary
- **Manuscript Summary** — sentences, average sentence length, share of dialogue and adverbs

### 🧩 Corkboard
See the whole story at a glance, one card per scene:
- **Cards** — synopsis, tags, characters, locations, plotlines, word count and share of the manuscript
- **Grouping** — by part, by chapter, by tag or by status
- **Filters** — by character, location, tag, plotline or status, plus a search over titles and synopses
- **Warnings** — scenes without a synopsis, empty scenes, very short scenes and scenes where nobody appears
- **Editable** — the synopsis is written on the card and saved by itself, in the same field the manuscript view edits
- **Reorder** — a card is dragged by its handle and dropped on another one: the scene takes its place in the manuscript, not in a copy of it, and the move is undone with the button in the header or with `Ctrl+Z`

### 📊 Metrics per Novel
- **Writing dashboard** — words written, sessions, time spent and daily average, over 7, 30, 90 days or a year
- **Writing calendar** — one column per week, in the style of GitHub, with the daily goal marked
- **Breakdown** — by chapter and by scene, plus a CSV export of the whole history
- **Daily goal** — stored with the settings of the novel

### 📥 Word Import
Import existing `.docx` documents directly into your manuscript structure

### 🔄 Update Channels
- **Stable and Beta** — choose in the application settings which channel the application looks for versions in
- **Beta releases** — the versions marked as *Pre-release* on GitHub, announced from the stable channel

### 🎨 Themes & Appearance
Multiple themes to suit your preference:
- **Midnight** — Dark theme (default)
- **Aurora** — Warm dark theme with amber accents
- **Noir** — Deep dark theme
- **Light** — Clean paper theme

Focus modes:
- **Standard** — Normal interface
- **Focus** — Reduced distractions
- **Distraction-Free** — Clean black background

### ⚙️ Application Settings
A dedicated settings section for the whole application, reachable from the library and from the
header of every novel:

- **Window** — fullscreen, resolution, maximize, center, always on top, resizable and restoring
  the window size on startup
- **Appearance** — theme, interface language and interface zoom
- **Writing** — font family, font size, line height, text alignment, word count and centered
  writing mode
- **Keyboard shortcuts** — remap any shortcut and restore the defaults
- **Behaviour** — autosave interval, open the last project on startup, confirm before closing

### 💾 Backups & Snapshots
- **One automatic backup per project**, updated silently and written atomically
- **Manual snapshots** to keep historical restore points, listed and restorable from the app
- Stored in `AppData/Roaming/aetheria/backups/`, one folder per project

### 🖱️ Context Menu
A native context menu of your own, with editing actions and a dedicated scope inside the editor.
The operating system spell checker is disabled.

### 🌐 Internationalization
Available in English and Spanish

## 📋 Requirements

- **Windows 10/11** (x64)
- **macOS 10.15+** (Apple Silicon or Intel)
- **Linux** (Ubuntu 18.04+, Fedora 30+)

## 📥 Downloads

### Latest Release: v0.1.9 (November 20, 2026)

📋 [Full changelog for v0.1.9](CHANGELOG.md#019--november-20-2026)

#### Windows
- [Aetheria_0.1.9_x64-setup.exe](https://github.com/sayghteight/Aetheris/releases/download/app-v0.1.9/Aetheria_0.1.9_x64-setup.exe) — Windows Installer

#### macOS
- [Aetheria_0.1.9_aarch64.dmg](https://github.com/sayghteight/Aetheris/releases/download/app-v0.1.9/Aetheria_0.1.9_aarch64.dmg) — Apple Silicon
- [Aetheria_0.1.9_aarch64.app.tar.gz](https://github.com/sayghteight/Aetheris/releases/download/app-v0.1.9/Aetheria_0.1.9_aarch64.app.tar.gz) — Apple Silicon (tarball)

#### Linux
- [Aetheria_0.1.9_amd64.AppImage](https://github.com/sayghteight/Aetheris/releases/download/app-v0.1.9/Aetheria_0.1.9_amd64.AppImage) — Universal Linux executable
- [Aetheria_0.1.9_amd64.deb](https://github.com/sayghteight/Aetheris/releases/download/app-v0.1.9/Aetheria_0.1.9_amd64.deb) — Debian/Ubuntu
- [Aetheria-0.1.9-1.x86_64.rpm](https://github.com/sayghteight/Aetheris/releases/download/app-v0.1.9/Aetheria-0.1.9-1.x86_64.rpm) — Fedora/RHEL

#### Source Code
- [app-v0.1.9.tar.gz](https://github.com/sayghteight/Aetheris/archive/refs/tags/app-v0.1.9.tar.gz) — Source archive (tar.gz)
- [app-v0.1.9.zip](https://github.com/sayghteight/Aetheris/archive/refs/tags/app-v0.1.9.zip) — ZIP archive

---

### Previous Releases

| Version | Release Date | Windows | macOS | Linux |
|---------|--------------|---------|-------|-------|
| [v0.1.8](https://github.com/sayghteight/Aetheris/releases/tag/app-v0.1.8) | Nov 5, 2026 | [.exe](https://github.com/sayghteight/Aetheris/releases/download/app-v0.1.8/Aetheria_0.1.8_x64-setup.exe) | [.dmg](https://github.com/sayghteight/Aetheris/releases/download/app-v0.1.8/Aetheria_0.1.8_aarch64.dmg) | [.AppImage](https://github.com/sayghteight/Aetheris/releases/download/app-v0.1.8/Aetheria_0.1.8_amd64.AppImage) |
| [v0.1.7](https://github.com/sayghteight/Aetheris/releases/tag/app-v0.1.7) | Sep 20, 2026 | [.exe](https://github.com/sayghteight/Aetheris/releases/download/app-v0.1.7/Aetheria_0.1.7_x64-setup.exe) | [.dmg](https://github.com/sayghteight/Aetheris/releases/download/app-v0.1.7/Aetheria_0.1.7_aarch64.dmg) | [.AppImage](https://github.com/sayghteight/Aetheris/releases/download/app-v0.1.7/Aetheria_0.1.7_amd64.AppImage) |
| [v0.1.6](https://github.com/sayghteight/Aetheris/releases/tag/app-v0.1.6) | Sep 5, 2026 | [.exe](https://github.com/sayghteight/Aetheris/releases/download/app-v0.1.6/Aetheria_0.1.6_x64-setup.exe) | [.dmg](https://github.com/sayghteight/Aetheris/releases/download/app-v0.1.6/Aetheria_0.1.6_aarch64.dmg) | [.AppImage](https://github.com/sayghteight/Aetheris/releases/download/app-v0.1.6/Aetheria_0.1.6_amd64.AppImage) |
| [v0.1.5](https://github.com/sayghteight/Aetheris/releases/tag/app-v0.1.5) | Aug 25, 2026 | [.exe](https://github.com/sayghteight/Aetheris/releases/download/app-v0.1.5/Aetheria_0.1.5_x64-setup.exe) | [.dmg](https://github.com/sayghteight/Aetheris/releases/download/app-v0.1.5/Aetheria_0.1.5_aarch64.dmg) | [.AppImage](https://github.com/sayghteight/Aetheris/releases/download/app-v0.1.5/Aetheria_0.1.5_amd64.AppImage) |
| [v0.1.4](https://github.com/sayghteight/Aetheris/releases/tag/app-v0.1.4) | Aug 8, 2026 | [.exe](https://github.com/sayghteight/Aetheris/releases/download/app-v0.1.4/Aetheria_0.1.4_x64-setup.exe) | [.dmg](https://github.com/sayghteight/Aetheris/releases/download/app-v0.1.4/Aetheria_0.1.4_aarch64.dmg) | [.AppImage](https://github.com/sayghteight/Aetheris/releases/download/app-v0.1.4/Aetheria_0.1.4_amd64.AppImage) |
| [v0.1.3](https://github.com/sayghteight/Aetheris/releases/tag/app-v0.1.3) | Aug 3, 2026 | [.exe](https://github.com/sayghteight/Aetheris/releases/download/app-v0.1.3/Aetheria_0.1.3_x64-setup.exe) | [.dmg](https://github.com/sayghteight/Aetheris/releases/download/app-v0.1.3/Aetheria_0.1.3_aarch64.dmg) | [.AppImage](https://github.com/sayghteight/Aetheris/releases/download/app-v0.1.3/Aetheria_0.1.3_amd64.AppImage) |
| [v0.1.2](https://github.com/sayghteight/Aetheris/releases/tag/app-v0.1.2) | Jul 28, 2026 | [.exe](https://github.com/sayghteight/Aetheris/releases/download/app-v0.1.2/Aetheria_0.1.2_x64-setup.exe) | [.dmg](https://github.com/sayghteight/Aetheris/releases/download/app-v0.1.2/Aetheria_0.1.2_aarch64.dmg) | [.AppImage](https://github.com/sayghteight/Aetheris/releases/download/app-v0.1.2/Aetheria_0.1.2_amd64.AppImage) |
| [v0.1.1](https://github.com/sayghteight/Aetheris/releases/tag/app-v0.1.1) | Jul 25, 2026 | [.exe](https://github.com/sayghteight/Aetheris/releases/download/app-v0.1.1/Aetheria_0.1.1_x64-setup.exe) | [.dmg](https://github.com/sayghteight/Aetheris/releases/download/app-v0.1.1/Aetheria_0.1.1_aarch64.dmg) | [.AppImage](https://github.com/sayghteight/Aetheris/releases/download/app-v0.1.1/Aetheria_0.1.1_amd64.AppImage) |
| [v0.1.0](https://github.com/sayghteight/Aetheris/releases/tag/app-v0.1.0) | Jul 25, 2026 | [.exe](https://github.com/sayghteight/Aetheris/releases/download/app-v0.1.0/Aetheria_0.1.0_x64-setup.exe) | [.dmg](https://github.com/sayghteight/Aetheris/releases/download/app-v0.1.0/Aetheria_0.1.0_aarch64.dmg) | [.AppImage](https://github.com/sayghteight/Aetheris/releases/download/app-v0.1.0/Aetheria_0.1.0_amd64.AppImage) |

All releases are available on the [GitHub Releases page](https://github.com/sayghteight/Aetheris/releases).

## 🛠️ Development

### Tech Stack

- **Frontend**: React 19, TypeScript, Tailwind CSS 4
- **Backend**: Tauri 2 (Rust)
- **Editor**: TipTap (ProseMirror-based)
- **State Management**: Zustand
- **Database**: SQLite (via rusqlite)
- **Export**: PrintPDF (PDF), mammoth (DOCX), marked (HTML/Markdown)

### Prerequisites

- Node.js 18+
- Rust 1.70+
- npm or pnpm

### Setup

```bash
# Clone the repository
git clone https://github.com/sayghteight/culto-guieditor.git
cd culto-guieditor

# Install dependencies
npm install

# Run in development mode
npm run tauri dev
```

### Building

```bash
# Build for production
npm run tauri build
```

The built executables will be in `src-tauri/target/release/` (or `debug/` for debug builds).

### Building for Android

Aetheria also runs on Android as a native app. The Android project lives in
`src-tauri/gen/android/` and is versioned, so there is nothing to generate
before the first build.

```bash
# Debug APK for ARM64 devices (current phones)
npx tauri android build --debug --apk --target aarch64

# Install it on a phone connected over USB
adb install -r src-tauri/gen/android/app/build/outputs/apk/universal/debug/app-universal-debug.apk
```

See **[ANDROID.md](ANDROID.md)** for the full guide: prerequisites, how to test
on a phone, where the data lives, and what behaves differently on mobile.

### Branches

| Branch | What lives there |
|---|---|
| `main` | The trunk. Everything that is already published. |
| `dev` | The work of the next version. Beta releases are cut from here. |
| `0.2.2`, `0.2.1`… | One branch per published version, kept as a snapshot of that release. |

There is no branch that triggers a publication: releases go out by tag, and
the tag keeps the history of every published version.

### Publishing a release

Publishing is triggered by the **tag**, not by a push to a branch. The
workflow builds the four platforms, leaves a draft release and signs the
updater artefacts; the draft is then published from the GitHub releases page.

```bash
# 1. Raise the version in every file that carries it
#    (package.json, package-lock.json, Cargo.toml, Cargo.lock,
#     tauri.conf.json and src/utils/version.ts)

# 2. Commit and tag that exact version
git commit -am "feat: update version to 0.2.3"
git tag app-v0.2.3
git push origin 0.2.2 --tags
```

The workflow refuses to run if the tag does not match the version in the
files, so the application can never be published announcing a different
version.

### Beta releases

A version with a suffix (`0.2.3-beta.1`) is published as a GitHub
**pre-release**, which is what puts it in the **beta** update channel of the
application (*Settings → Updates*). The stable channel ignores pre-releases.

```bash
git tag app-v0.2.3-beta.1
git push origin dev --tags
```

On Windows a beta is published with the **NSIS installer only**
(`Aetheria_..._x64-setup.exe`). Windows Installer only accepts a numeric
version, so the MSI cannot be built from a version with a suffix; the stable
versions keep both installers. The workflow works it out from the version on
its own, so there is nothing to remember when cutting a beta.

Building a beta by hand on Windows needs the same thing:

```bash
npm run tauri -- build --bundles nsis
```

On Windows the application always updates through the NSIS installer, in both
channels, so moving from the beta channel to a stable one never leaves two
copies of the application installed. The MSI of the stable versions is meant
for manual installs and managed deployments.

### Project Structure

```
culto-guieditor/
├── src/                          # React frontend
│   ├── components/               # Shared UI components
│   ├── features/                 # Feature modules
│   │   ├── editor/              # TipTap manuscript editor
│   │   ├── export/              # Export panel
│   │   ├── import/              # Word import
│   │   ├── manuscript/          # Manuscript tree view
│   │   ├── project/             # Project setup, settings, universe, timeline, calendars
│   │   ├── saga/                # Saga overview: the container that groups several novels
│   │   └── voice/               # Voice dictation: the engine, the commands, the targets
│   ├── hooks/                    # Custom React hooks
│   ├── i18n/                    # Internationalization (English & Spanish)
│   ├── store/                   # Zustand state stores
│   └── utils/                   # Utility functions
├── src-tauri/                    # Rust backend
│   ├── src/
│   │   ├── backup.rs             # Centralized backups and snapshots
│   │   ├── commands/            # Tauri commands (IPC)
│   │   ├── database/             # SQLite database operations
│   │   ├── domain/              # Domain models
│   │   ├── export/              # Export modules (PDF, DOCX, HTML, Markdown, TXT)
│   │   └── state.rs             # Application state
│   └── icons/                   # Application icons
├── CHANGELOG.md                 # Release notes
└── package.json
```

## 📄 License

This project is licensed under the MIT License.

The application is also distributed with an **End User Licence** that users accept on first
launch. It covers the conditions of use of the distributed application — it is free of charge,
it keeps your manuscripts on your own computer and it comes without warranty — and it does not
replace or limit the MIT License. The full text is available in
[Spanish](src/content/eula.es.md) and [English](src/content/eula.en.md).

## 🙏 Acknowledgments

Built with:
- [Tauri](https://tauri.app/) — Build smaller, faster, more secure desktop applications
- [React](https://react.dev/) — The library for web and native user interfaces
- [TipTap](https://tiptap.dev/) — The headless editor for the web
- [Tailwind CSS](https://tailwindcss.com/) — A utility-first CSS framework

## 📬 Contact

- **GitHub Issues**: [Report bugs or request features](https://github.com/sayghteight/Aetheris/issues)
- **Repository**: https://github.com/sayghteight/Aetheris

---

<p align="center">
  Made with ❤️ for fiction writers everywhere
</p>
