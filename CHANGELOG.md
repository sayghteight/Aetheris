# Changelog

All notable changes to Aetheria are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [Unreleased] — Android

### Added

- **The manuscript can be written with the voice.** On Android a microphone
  button appears next to the text fields of the manuscript, the timeline and
  the universe, and what is said is written where the cursor is. While the
  author dictates, a panel at the bottom of the screen shows what is being
  heard. The recognition uses Android's own engine (`SpeechRecognizer`),
  reached through a small Kotlin plugin, because the WebView does not expose
  the browser's speech API. The microphone permission is requested the first
  time it is used.

- **Spoken commands.** Besides the text itself, the dictation understands
  "new paragraph", "new line", "comma", "period", "question mark", "quote",
  "delete", "delete word" and "delete all", in English and Spanish. A command
  only counts when it makes up a whole sentence, so "the point of the
  meeting" is still written as plain text.

- **The microphone permission is asked for in the open.** Android never asks
  for permissions when an application is installed, so the microphone is
  requested the first time the author dictates, and Aetheria explains what it
  is going to do with the audio before Android shows its own dialog. If the
  author refuses twice and Android stops asking, the panel takes them to the
  application settings, which is the only place where it can be granted
  again.

- **Aetheria runs on Android.** The application is built as a native APK from
  the same code: the same editor, the same universe, the same corkboard, the
  same metrics and the same export. The interface adapts to the phone: the
  navigation column folds into a drawer, the buttons are sized for a finger,
  the contextual menu opens with a long press, and the formatting bar gains a
  save button so the manuscript can be saved without a physical keyboard.

- **The sagas work on Android.** Android has no file-picker for folders, so a
  saga is created inside the application's own folder, with its manifest and
  its `novels/` directory, exactly as on the desktop. Its novels can be added
  from the saga overview.

- **Existing novels can be opened from the phone.** The native file picker
  returns an Android `content://` URI rather than a path; the backend resolves
  it through the system content provider, copies the novel into the
  application's folder and opens the copy, leaving the original untouched.

- **The guide for building, installing and testing on a phone is in
  [ANDROID.md](ANDROID.md).**

### Changed

- **The application's data folder is now resolved by Tauri.** On the desktop
  nothing changes: the settings, the recent projects and the backups stay in
  the user's configuration folder. On Android they move to the application's
  private directory, which is the only place the sandbox allows.

- **The auto-updater is hidden on Android.** It downloads a desktop installer
  and restarts the application, which does not apply to an APK: on Android the
  update comes from the store or from reinstalling the APK.

- **The spell checker of the system is used on Android.** With a finger there
  are no Ctrl shortcuts, and the suggestions of the keyboard are one of the
  few things that make up for them. The desktop keeps its own engine.

- **The layout now follows the width of the screen, not the platform.** A
  window of 720 px or less is treated as narrow, whatever it is: the navigation
  column becomes a drawer, the side panels open on top of the content, the
  grids of three columns are stacked, and the tables that do not fit scroll
  on their own. On the desktop nothing changes; a narrow desktop window now
  behaves like a phone.

- **Everything fits on a phone.** The licence that opens on the first launch
  used to overflow the screen by 144 px and cut off the text: it is now a
  sheet that opens from the bottom and can be read whole. The dialogs —the
  settings, the export preview, the migration notice, the saga, the entry
  wizard, merging and splitting scenes— follow the same pattern. The
  formatting bar and the tab bar slide sideways with the finger without
  moving the page, and the controls that only appeared when the mouse passed
  over them are always visible.

- **The mobile preview harness.** `npm run mobile:check` opens the
  application in a headless browser at four phone widths, walks through
  every view, saves the screenshots and reports what does not fit. It is how
  the layout was checked without a phone in hand.

### Fixed

- **The link and the underline are no longer registered twice in the editor.**
  Tiptap's starter kit already includes both, and Aetheria added them again,
  so the editor was working with two copies of each.

- **On Android the application opens in immersive mode.** The status bar of
  the phone (the clock and the battery) was sitting on top of the content and
  took a strip of the screen away. Now the whole screen belongs to the
  text: the system bars are hidden and a swipe from the edge shows them for a
  moment.

---

## [0.2.4] — December 24, 2026

### Added

- **The names of the universe are linked while they are written.** Every name of the universe that
  appears in the text —a character, a place, an object, a plotline— is now marked as it is typed,
  the way a word processor marks a spelling mistake. The text is not changed: the name keeps the
  letters it had and can still be edited, selected and deleted like any other word. Clicking a
  linked name opens the card of that entity in the Lore Master, so the world of the novel is one
  click away from the sentence that is being written.

- **Any entry of the universe can be mentioned, not only the characters.** A location, an object,
  a faction or a plotline is now looked up in the text the same way a character is, and the
  decision of what counts as a mention is the same everywhere: the name and its aliases are
  looked up without case and without accents, and only whole words count. Each entry can also say
  whether it wants to be mentioned in the narrative lines, and the ones that turn it off are left
  out of the text.

- **The "@" menu tells everything that is known about an entity.** Writing "@" and the name of
  something now opens a list with the entity and all its data under it: its description, the
  aliases it answers to, the values of its key information blocks, the items of its lists and the
  milestones of its arcs. Choosing one of them puts its value in the text, linked to the entity,
  so "La Espada Rota" can be written without having to remember which entity it belongs to. The
  menu also finds the entity when what is written is the value of one of its data and not only
  when it is its name, and the name can have spaces in it: "@La Sombra" works.

- **The scenes that were written before are linked too.** When a scene is saved, the names of the
  universe that are written in plain text are turned into links, so the old text gets the same
  treatment as the new one without having to be written again. Only the markup changes: the
  words are exactly the ones that were there.

### Fixed

- **The editor keeps the line breaks between paragraphs.** The paragraphs of a scene used to be
  drawn one after the other, without the space that separates them, and the text looked like one
  long block. The spacing and the typography of the manuscript were missing, and with them the
  blank lines, the lists and the quotes. They are back, in the four themes of the application.

- **The scene break no longer runs the lines together.** The button that cuts a scene in two
  wrote the divider with a line break that the editor hid, so the two halves of the scene ended
  up glued to each other. The divider is now a block of its own.

- **The card of a linked entity no longer hides when the mouse goes for the button.** The card
  that appears when the mouse is over a linked name closed as soon as the mouse left the text, so
  it was impossible to reach the buttons that open the entity in the Lore Master or in
  Worldbuilding. The card now stays open while the mouse is on it, and the space between the
  text and the card is part of it.

### Internal

- The version is now **0.2.4** in `package.json`, `package-lock.json`, `Cargo.toml`,
  `Cargo.lock`, `tauri.conf.json` and `src/utils/version.ts`.

---

## [0.2.3] — December 23, 2026

### Added

- **A novel can now be the first of a saga.** The new project form has an "Is a Saga" switch: when it is on, what gets created is a saga instead of a standalone novel. A saga is not a novel with many chapters, it is a container that gathers several complete novels under the same narrative universe. Each one of them keeps its own manuscript, its scenes and its writing tools, and is opened and worked on exactly as a standalone novel.

- **The saga has its own screen.** Opening a saga shows all the novels that belong to it, each one with its cover and how much of it has been written, and every novel opens from there with a single click. From that screen the novels can be created, renamed, reordered and removed: a novel can be taken out of the saga keeping its file, or deleted from disk together with its backups. The saga itself can also be renamed, edited and deleted.

- **Sagas are told apart from novels at a glance.** They carry their own emblem and badge in the library, and the novels that belong to one show the name of their saga in the header, with a button to go back to it. A standalone novel works exactly as before, and the novels of a saga are managed from the saga instead of piling up in the library.

- **The novels of a saga share the world they are set in.** The universe, the timeline and the calendars belong to the saga, not to each novel: a character, a place, an event or a calendar written in one of them is seen from all of them, and the mentions in the text are looked up in that shared world. Each novel keeps what is only hers: the manuscript, the scenes, the revisions, the tags and the writing metrics. The saga screen shows that shared world at a glance, with the entities of its universe, its calendars and the events of its timeline, and the header of a novel says that what it shows comes from the saga.

- **A novel that joins a saga brings its universe with it.** The entries, the relations, the timeline and the calendars of a standalone novel pass to the saga when it becomes part of one, and the novel keeps on being opened and written as it was. A novel that leaves the saga keeping its file takes the shared world with it, so it never ends up empty.

- **The blocks of an entry can have a title.** Every block of a universe entry —text, image, list, table, quote—now has a title of its own that is written above its content, so a long entry can be read by sections. The title is optional: the blocks that already existed stay without one, and the title travels with the entry when it is saved.

- **A quote block can hold several quotes, and a reference block several references.** Both used to be limited to one, which meant adding a second quote meant adding a second block. Now the quotes of a block are written one after another, each with its own attribution and source, and the references of a block are listed one after another, each pointing to an entry of the universe or to a chapter of the manuscript, with its own note. The blocks that already existed keep their quote and their reference.

- **Every appearance of the universe lives in one place.** The characters, the locations and the plotlines
  that appear in a scene are now stored in a single record, and the same rules decide what counts as an
  appearance everywhere: the Corkboard, the Lore Master and the manuscript agree on the same number. The
  lookup ignores case and accents, requires whole words, tries every appearance of the name and accepts
  the aliases of the entity, so "Cáceres" and "caceres" are the same mention. An entity can also be added
  to a scene by hand, or taken out of it, and the text does not bring it back. The storylines are not
  looked up in the text: which line a scene belongs to is decided by the writer.

- **Entities of the universe have aliases.** An entry can carry other ways of writing its name, and they
  count as mentions of that entity when the scene is saved.

- **The application asks before it migrates a novel.** When a novel was saved with an older version of
  the database, a dialog explains what is going to change and how much data is at stake: the entities,
  the scenes and the appearances that are there. The novel is only migrated when the writer accepts it,
  and a full copy of the novel is saved in its backup folder before anything is touched.

- **The blocks of an entry are a single list.** The page of an entry does not have columns any more:
  every block takes the width it is given (the whole width, half or a third) and the list is rearranged
  by dragging a block from its handle. The blocks can also be moved with the keyboard: focus the handle,
  press the space bar and then the arrow keys. The wizard does not ask how the page should be
  distributed any more, because the blocks themselves decide it.

- **The Corkboard puts every scene of the novel on a card.** The new section shows each scene with its
  synopsis, its tags, the entities of the universe that belong to it, the number of words it holds and
  the share of the manuscript it represents. Cards can be grouped by part, by chapter, by tag or by
  status, and filtered by entity, tag or status. The
  synopsis is edited on the card and saved on its own: it is the same field that the manuscript view
  edits, not a copy of it. The section is reachable from the sidebar and from a button in the tree of
  the manuscript.

- **The manuscript tree can be read by status.** The tree now has two modes: the structure of parts,
  chapters and scenes, and a flat list of the scenes grouped by draft, review and final. The coloured
  dot next to every node changes its status with a click.

- **Tags have a colour of their own.** A tag is no longer a free text field: it has a name and a
  colour, and that colour is what paints the card in the Corkboard. Tags are created from the board.

- **Plotlines are entries of the universe.** A plotline is a new kind of entry with a category of its
  own, and the scenes that belong to it are marked from the board.

- **Scenes can be moved from the board.** A card can be dragged by its handle and dropped on another
  card: the scene then takes the place of the card it was dropped on, in the manuscript itself and not
  in a copy of it. The move is undone with the button in the header of the board or with `Ctrl+Z`, and
  the undo puts the tree back exactly as it was, down to the database. Dragging is only offered when
  the board shows the real order of the manuscript: with a search or a filter on, or when the cards
  are grouped by tag or by status, the handle is disabled and the board says why.

- **You can go back to the stable version from a beta.** The update settings now show the latest
  stable release next to the beta you are on, with a button that installs it and brings the
  application back to the stable channel. The updater is told to accept a version older than the
  one installed, which it refuses by default, and the button only appears when the manifest of
  that stable release exists and can really be installed.

- **A section that reads how you write.** The new **Style** section, next to Metrics in the
  sidebar of the novel, reads the text of every scene and tells you what repeats: the
  phrases that have been copied from one scene to another, with the scenes where each one
  appears; the filler words that say nothing without being noticed; and the words that pile
  up inside the same scene.

- **A summary of the manuscript.** The same section counts the sentences, the average
  length of a sentence, the share of the text that is dialogue and the number of adverbs.

- **You can see where each repetition falls.** Every repeated phrase and every filler word
  can be opened to see the scenes where it appears, how many times it appears in each one
  and the text around the appearance, with a button that takes you straight to that scene
  in the manuscript.

- **Suggestions to change what repeats.** Every finding comes with alternatives the writer
  can use: the filler words carry the expressions that could replace them, and the verbs
  that count the story carry the verbs that usually take their place. The alternatives come
  from a curated dictionary, not from a model, so they are candidates to choose from and
  not rewrites of the sentence.

- **The verbs that tell the story are counted on their own.** A manuscript can be free of
  repeated phrases and still be monotonous because everything is told with *dijo* and
  *miró*. The section lists those verbs, with how many times each one appears.

- The analysis lives in the backend, over the plain text of the scenes, so it does not slow
  down the editor and can be run again whenever the manuscript changes.

### Changed

- **The manuscript has two levels: chapter and scene.** The tree no longer has parts or folders: a chapter
  sits at the root and its scenes hang from it. Novels written with the old hierarchy are migrated when they
  are opened, and the dialog says what is going to change before anything is touched. A folder that only
  held scenes becomes a chapter; a folder that held chapters is removed and its chapters take its place,
  in the same reading order. The parts of the novel are treated the same way: the ones that grouped
  chapters are removed and their chapters move up. Nothing of the text is touched: the scenes keep their
  content, their revisions and their tags.

- **The export follows the manuscript.** The files leave out the layer of parts: the chapter title is the
  top heading of the document, in HTML, Markdown, plain text, Word and PDF. The Corkboard can also no
  longer group the cards by part, because there are no parts left; the chapters are the first way to
  group them.

- **The import from Word reads the document with two levels.** The title of level 1 is a chapter, the one
  of level 2 is a scene, and the titles of level 3 and beyond are part of the text of the scene they are
  in.

- The project file has a new table for the appearances and two new columns: the tags of the manuscript,
  the aliases of the entities and the appearances of any entity in a scene. They are created when the
  project is opened, and a novel with an older version of the database is migrated after the writer
  accepts it.

- The blocks of an entry are no longer split into columns: they have one order for the whole entry and
  a width each. The page keeps the order it had, and the width of the page it had becomes the width of
  its blocks: a page of two columns becomes blocks of half width, a page of three columns blocks of a
  third.

- **The renderer of Markdown is up to date and its output is cleaned.** `marked` moves to 18.4.2,
  which closes a published advisory about a document that could freeze the renderer, and the
  HTML it produces is now cleaned before it is shown, in the end user license and in the change
  log panel of the application.

- **Dependencies are up to date.** The parser of the XML documents behind the `.docx` importer moves
  to 0.8.15, `postcss` to 8.5.35, `source-map-js` to 1.3.0, the view layer of the editor
  (`prosemirror-view`) to 1.44.4 and the bundler (`vite`) to 7.3.8.

- **The database and the libraries behind the exports are up to date.** `rusqlite` moves to 0.44,
  the ZIP writer behind the Word export to 9.9, the HTTP client of the update check to 0.13 and
  the directory helper to 7. Six of the advisories on the ZIP library affected only the extraction
  of archives, which Aetheria never does, and they are closed as well.

- **Tauri is up to date.** The project was three versions behind on the Rust side and two on the
  JavaScript one. Everything moves to the latest published versions: tauri 2.13.1, tauri-utils
  2.11.1, tauri-build 2.8.1, wry 0.58.2, the updater plugin 2.14.1 and the CLI 2.13.1, with the
  whole dependency tree refreshed alongside them. The updater plugin comes with fixes: updates
  through the NSIS installer no longer fail when the application was started with arguments
  containing spaces, and a declined UAC prompt is now reported as such instead of an unrelated
  error.

- **The 0.2.3 is the first stable release of the line.** It carries the metrics of every novel, the update channels, the new style section and the sagas, and the application offers it on the stable channel.

- **On Windows the application always updates through the NSIS installer**, in both channels.
  The updater manifest points to the `.exe` installer, so moving from the beta channel to a
  stable one does not leave two copies of the application installed (one from the MSI and one
  from the NSIS). The MSI is still published in the stable versions, for manual installs and
  managed deployments.

### Fixed

- **The width of a block is kept.** Giving a block "Half width" or "One third" was undone as soon as the novel was opened again: the migration that turns the old columns into a width ran every time a project was opened and put every block back to "Full width", so the choice only lasted until the novel was closed. The width is now written when it is chosen, and opening the novel no longer touches it.

- **The order of the blocks of an entry is kept.** Moving a block to another position only changed it on screen: the new order was written when the entry was saved with the button, so leaving the entry without pressing it lost the change and the entry went back to the order it had before. The order is now written as soon as the block is dropped, and the entry looks the same when it is opened again.

- **A save that fails is no longer silent.** When a change could not be written to the file, the universe said nothing: the screen went on showing the change as if it had been saved, and the loss was only noticed when the entry was opened again. The panel now says that the change could not be saved, so it can be tried again.

- **Rebuilding the appearances did nothing.** The button that recalculates the appearances of the
  novel read a column that does not exist, so it always failed quietly. The appearances are now
  recalculated from the text of the scenes, and the decisions of the writer are kept.

- **Opening a project could empty its scenes.** The table of the nodes of the manuscript was rebuilt to
  add its metadata columns, and that rebuild also removed the text of the scenes, the history of their
  revisions and their tags, because those hang from that table. The columns are now added without
  touching the table, and no novel loses its text.

- **Eight texts of the interface were shown as the key of the translation.** The attribution and the
  source of a quotation, the name of the parts of the manuscript, the name of a calendar and two
  buttons of the workspace had no translation and were written as they were stored.

- **Opening a Word document could hang the application.** The XML parser behind the `.docx` importer
  was updated to 0.8.15, which fixes eight published advisories. Four of them are denial-of-service
  problems that a crafted document could trigger while it was being parsed: the namespace map of a
  deeply namespaced document grew quadratically, the deduplication of repeated attributes was
  quadratic as well, the trimming of the whitespace at the end of a closing tag could backtrack
  quadratically, and the recovery from a malformed tag name was quadratic. The remaining four stop
  an XML document from injecting a name of its own into the output.

- **Opening a crafted project file could disclose memory from the application.** Every project is
  a SQLite database, and opening one also reads the write-ahead log that sits next to it. SQLite
  versions before 3.54.0 returned uninitialized page-cache memory when the database and its log
  disagreed on the page size, so a matching pair of files written by someone else could make an
  ordinary query hand back bytes that belonged to the process. The bundled SQLite is now 3.54.1,
  which fixes CVE-2026-119375.

- **The editor no longer carries two published advisories.** The editor runs on Tiptap, which
  moves to 3.35.2. One of them made a Markdown document with deeply nested attributes take
  quadratic time to parse; the other turned an attribute named `__proto__` into inherited
  attributes of the document. The editor does not parse Markdown today, so neither was
  reachable, but both are closed now.

- **The PDF export no longer depends on a library with a published advisory.** The writer of the
  PDF export moves from `printpdf` 0.7 to 0.13, which brings a PDF parser that is no longer
  affected by a stack overflow on deeply nested objects. The export was rewritten on the new
  API; the page size, the margins, the fonts and the line breaking stay the same.

- **The first heading of a page is no longer lost in the PDF export.** A page break used to
  restart the text at the very edge of the sheet, which put the first heading of the new page
  outside the printable area. Pages now start at the top margin, like the first page does.

- **The daily goal in the status bar was a fixed number.** The bar at the bottom of the window
  showed `words / 1000` with a progress bar that never moved: the goal was a literal and the
  figure was the total word count of the manuscript, not what had been written that day. It now
  shows the words written today against the goal of the novel, which is the same one that can be
  changed in the Metrics section, and the bar fills as the day goes. A light command reads only
  the goal and today's row, so the bar can be refreshed every thirty seconds without recounting
  the whole manuscript.

- **The stable channel no longer offers a beta that is older than the one installed.** The notice
  compared the latest published beta with the version of the channel instead of with the version
  installed, so a machine already running a newer beta was told that an older beta was available.
  The comparison now happens against the installed version, in the backend, where the versions are
  already compared.

- **The update check no longer fails with a bare "403 (Forbidden)".** GitHub's API allows only sixty
  requests per hour and IP without signing in, and answers with a 403 that says nothing when that
  quota runs out. The check now falls back to the releases feed, which is served without a limit,
  and works out the channel from the tag the same way the release script does. When even the feed
  cannot be read, the error says that GitHub has limited the queries and when the quota comes back.

- **The Windows build of a beta no longer breaks.** Windows Installer only accepts a numeric
  version (`major.minor.patch.build`), so a version with a suffix such as `0.2.3-beta.1` could
  not be packaged as an MSI and the whole Windows job failed after compiling the program. The
  betas are now published on Windows with the NSIS installer only, and the stable versions keep
  both installers. The workflow works it out from the version on its own.

- **The changelog panel understands a version with a suffix.** The heading of a beta
  (`## [0.2.3-beta.1] — December 15, 2026`) was read as version `0.2.3` with the date
  `beta.1] — December 15, 2026`, so the panel showed a wrong version and a garbled date.

### Security

- **A project file written by someone else can no longer run code inside Aetheria.** The content
  of the scenes, of the entries of the universe and of the lore is HTML that the author writes,
  and it is stored in the project database. Until now that HTML was put into the page exactly as
  it was, so a project file could carry a script that ran as soon as the project was opened, with
  the same powers as the application itself. That content is now cleaned with a list of allowed
  tags and attributes before it is shown, the application runs under a content security policy
  that forbids any script that does not come with it, and the global object that handed out the
  bridge to the backend is no longer published to the page. Opening a project that somebody else
  wrote is now as harmless as reading it.

- **The export can no longer be pointed at any file of the disk.** The save dialog is now opened
  by the backend, in the native dialog of the operating system, and the path is the one you choose
  there. Before, the page could ask for any path and the application wrote the manuscript on it,
  including in the Startup folder of Windows.

- **The settings can no longer read or write files outside the settings folder.** Only the two
  settings files the application uses are accepted by name now. A key that carries a relative
  path is refused before any path is built.

- **The window no longer has permission to read your user folders.** The permission that let the
  application read `%APPDATA%` and `%LOCALAPPDATA%` recursively is gone. The images that you add
  to the universe are read by the backend now, which only accepts image files and refuses
  anything over 32 MB.

- **The page can no longer ask whether a file exists.** The button that opens the data folder or
  the folder of the backups in the file explorer now goes through the backend, which opens only
  those two folders. Before, the permission that reveals a file in the explorer could be used to
  ask about any path of the system, and the plugin does not check any scope for that operation.

- **The exported HTML no longer carries executable markup.** The exported file kept the markup
  of the scenes as it was. The tags that can run code, and the ones that load files from the
  Internet, are removed before the file is written.

- **Splitting a scene with an accented letter no longer closes the application.** The position of
  the cut was counted in bytes on one side and in characters on the other, so the first accented
  letter of the text was enough to bring the application down. Both sides count in characters
  now, and the two halves of the scene keep their tags balanced.

- **A reversed selection no longer duplicates the manuscript.** The length of the selection was
  subtracted without checking its order, and in a release build the result wrapped around and
  copied the whole manuscript into the new scene.

- **The search no longer treats `%` and `_` as wildcards.** Writing a `%` in the search box
  matched everything; now it looks for the character `%`.

### Internal

- **The database of a novel is now version 9.** The appearances of the universe and the events of the
  timeline used to point with a foreign key to the entities and to the scenes. Now that the universe
  of a saga lives in the file of the saga and the scenes live in the file of the novel, that key
  would have to cross two databases, which SQLite cannot do, so the two keys are dropped and the
  links are checked by the code instead: a mention that points to an entity that no longer exists is
  discarded when it is read, and the events of a scene that is deleted stay in the timeline without
  a scene. The blocks of an entry also get a column of their own for the title, which is added when
  the novel is opened. The data of the novels is not touched by the change.

- **The saga has its own file for the shared world.** The universe, the timeline, the calendars and
  the images of a saga live in `saga.aer`, inside the folder of the saga, with its own backup folder
  like every other project. The novels keep their own file for everything that is only theirs.

- **The blocks of an entry keep their identifier when they are saved.** A saved block used to be
  given a new identifier every time, and the copies of the universe between a novel and its saga
  compare by identifier: every trip left an old row behind and the blocks of the entry ended up
  duplicated. The blocks are also written in a single transaction now, so a save that fails leaves
  the entry with the blocks it had instead of without any.

- **The migration of the old columns only runs when there is something to migrate.** It used to run
  every time a project was opened, which meant it also ran on the projects that had been migrated
  long ago and rewrote the width and the order of their blocks. It now only touches the projects
  that still have the old columns.

- **Six commands that nobody used are gone.** They stayed registered in the bridge to the backend,
  reachable from the page, without giving anything back: the greeting left over from the template
  of Tauri, a second search that the global one already covered, the listing of every attachment
  of the project with its bytes, the deletion of an attachment, the lore of a scene and the export
  that returned the manuscript as bytes.

- **The release workflow checks the dependencies before it publishes.** The frontend is installed
  from the lockfile (`npm ci`) and without the scripts of the packages, the token of GitHub is no
  longer left written on the runner, and the workflow fails if `cargo audit` or `npm audit` find
  a vulnerability.

- The version is now **0.2.3** in `package.json`, `package-lock.json`, `Cargo.toml`,
  `Cargo.lock`, `tauri.conf.json` and `src/utils/version.ts`.

---

## [0.2.2] — December 13, 2026

### Added

- **Metrics per novel.** A new **Metrics** section, the first one in the sidebar and the screen that
  opens when you enter a novel. It is a dashboard of your work: four cards with the words written,
  the writing sessions, the time spent writing and the daily average, each one with its own mini
  chart and the change against the previous period.
- **A period that changes everything.** The section can be looked at over the last 7 days, 30 days,
  90 days or a year: the cards, the calendar and the comparisons follow the period that is selected.
- **A writing calendar, in the style of GitHub.** One column per week and one row per day of the
  week, with a colour scale that goes darker the more you wrote that day, and a border on the days
  that reached the daily goal. Hovering over a day shows the date and how many words it was.
- **Key insights.** The panel reads the numbers and tells you what they mean: how many days in a
  row you have beaten the goal, how your writing compares with the previous period, how long your
  streak is and what your best day was.
- **Writing streak.** The days you have written in a row, and the best streak you have ever had,
  next to the number of days written and the average per writing day.
- **Sessions and time.** How many sessions of writing the novel has, and an estimate of how long
  you have been writing: a session closes after half an hour without writing, and the minutes
  between saves count as time writing.
- **Breakdown by chapter and by scene.** Every chapter with the words it holds, the share of the
  manuscript that it is and how much was written in it over the last 30 days, next to the longest
  scenes of the manuscript.
- **A daily goal you can set.** The goal is stored with the settings of the novel, and the panel
  shows how much of it today's words cover.
- **The metrics can be exported.** The button next to the period downloads the whole daily history
  as a CSV file.
- **Update channels in the application settings.** The **Updates** section of the application
  settings (not the novel settings) lets you choose the channel the application looks for versions
  in: **Stable**, which only takes the published releases that are not pre-releases, and **Beta**,
  which takes the releases marked as *Pre-release* on GitHub. The section shows the version that is
  installed, what the chosen channel has published, and installs it from there.
- **The beta is announced from the stable channel.** While you are on the stable channel, the
  settings warn you when there is a beta available and offer to move to the beta channel.
- **The update notice follows the chosen channel.** The window that appears when the application
  starts only offers the versions of the selected channel, and marks the pre-release ones as beta.

### Changed

- The version is now **0.2.2** in `package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock`,
  `tauri.conf.json` and `src/utils/version.ts`.
- The novel opens in **Metrics** instead of the manuscript. The manuscript is still the first
  click away, in the sidebar and in the arrow at the top left.

### Internal

- New tables in the project database: `daily_writing_stats` (one row per day with the new words,
  the sessions, the minutes and the scenes touched), `daily_scene_writes` (which scenes were
  written each day, and in which chapter) and `project_stats` (the totals of the manuscript and
  the moment of the last save).
- The activity is recorded in `save_scene_content`, so every way of writing counts the same: the
  autosave, the Ctrl+S shortcut and the restoration of a revision.
- New commands: `get_writing_metrics` and `set_daily_goal`. The metrics logic lives in
  `src-tauri/src/commands/metrics.rs` and the types in `src-tauri/src/domain/metrics.rs`.
- The metrics panel is made of three pieces: `MetricsPanel.tsx` (the dashboard), `HeatmapCalendar.tsx`
  (the calendar and its legend) and `Sparkline.tsx` (the mini charts of the cards). The period,
  the comparisons against the previous period and the CSV export are computed in the frontend from
  the daily history that the backend returns.
- The history before this version is **deduced from the saved revisions**: the difference between
  two consecutive revisions of a scene is what was written between them, and it is attributed to
  the day of the most recent one. The days that already had real activity are never overwritten,
  and the panel says which days are estimated.
- The total of the manuscript is recounted when the manuscript changes by a path that is not
  writing: importing, merging, splitting or deleting a scene.
- New regression tests: the words written in a day are recorded, the streak counts the days
  written in a row, and the daily goal is saved in the settings of the novel.
- New commands: `check_app_update` and `install_app_update`. The versions published on each channel
  are read from the GitHub releases API, and the installation goes through the Tauri updater with
  the manifest (`latest.json`) of the exact release that is going to be installed, so the signature
  is verified as usual. The logic lives in `src-tauri/src/commands/updater.rs` and the types in
  `src-tauri/src/domain/updater.rs`.
- The CI is triggered by the tag (`app-v0.2.2`) instead of by a push to a branch, and it
  refuses to run if the tag does not match the version of the files. It publishes the release as
  a *pre-release* when the version carries a suffix (`0.2.3-beta.1`), which is what turns it
  into a beta version for the application. The notes of the release are the section of the
  changelog that belongs to that version, so whoever updates reads the changes.
- The `release` branch is gone: publishing by tag means that no branch is needed to trigger it,
  and every commit it held is kept by `main` or by the tag of its version.

---

## [0.2.1] — December 7, 2026

### Added

- **Deleting a project from the application.** The project settings panel now has a **Delete
  project** button, next to the one that resets it. It closes the project, deletes its file
  together with all of its backups and snapshots, and removes it from the list of recent
  projects. Because it cannot be undone, the button asks to type the name of the project before
  deleting it.
- **The Lore Master, rebuilt as a reference panel.** The panel on the right of the manuscript used to
  list only the entities found in the scene being edited, with a couple of tabs and a summary card.
  It is now a full reference of the Universe, in the spirit of Penpoint's Minipen: a search box, one
  tab per kind of entity (characters, places, objects, events…) with the number of each, the list of
  entities, and a card per entity with its real description —the rich text of its Universe entry—,
  its relationships with their descriptor, the timeline events that mention it and the scenes where
  it appears. The card has a **Back** button to return to the list, and another one to open the
  entity in the Universe.
- **Character arcs.** A new **Character arc** block for the entries of the Universe, edited in the
  same place as the other blocks. It is a list of beats, each one with a title, a note that explains
  it and a direction (up, down or plateau), and the Lore Master shows them as the *Character arc*
  section of the card. The beats can be reordered, and their titles and notes are written in
  Spanish or English depending on the language of the application.
- **The `@` shortcut in the scene editor.** Typing `@` in a scene now opens a list of the entities
  of the Universe, with their type and category, so a character can be mentioned without leaving the
  keyboard: the arrows move through the list and Enter or Tab inserts the mention. Escape closes it.
  The list is drawn next to the cursor and its shortcuts are shown at the footer.
- **Entity tags in the manuscript tree.** Every scene of the manuscript tree now carries the tags of
  the entities that appear in it: one small coloured square per entity, coloured by its kind.
  Hovering over a square says which entity it is, and no more than four tags are shown so that the
  tree stays readable.

### Changed

- The Lore Master is fully translated now. Every string it shows —the tabs, the sections of the card,
  the empty states and the footer— comes from the translation files, in Spanish and English.
- The Lore Master finds the entities of a scene by name, so an entity shows up as soon as it is
  written, whether it is a mention or plain text. The `@` shortcut is a quicker way of writing the
  mention, not a condition for the panel to work.

### Fixed

- **Character mentions kept the `@` when exporting.** A mention is written as `@Name` in the
  editor, and that is exactly what the exported manuscript contained. The exported file —and
  the preview— now shows only the name, so a draft that goes to editorial does not carry the
  editor's marks with it. The same applies to every format: HTML, Markdown, Word, PDF and TXT.

### Internal

- **The backend is now organised by area.** `src-tauri/src/commands/mod.rs` was a single file of
  more than 5,000 lines with 74 commands, 33 data types and the whole test suite mixed together.
  It has been split into one module per area —project, manuscript, scenes, revisions, universe,
  lore, timeline, characters, assets, export, search, settings, backups and the personal
  dictionary—, and the helpers shared by several of them live in `commands/common.rs`. No command
  changed its name or its behaviour: the frontend calls exactly the same commands as before, and
  the command registry in `lib.rs` is now grouped by area.
- **The data types have their own place.** The structs that travel to the frontend live in
  `src-tauri/src/domain/`, one file per area, and are re-exported from `domain/mod.rs`, so
  `crate::domain::ProjectMetadata` works the same no matter which file defines it.
- **The database layer is split in three.** `src-tauri/src/database/` now has `schema.rs` (the
  tables and indexes), `migrations.rs` (the column upgrades) and `seed.rs` (the initial data),
  with `initialize_database` only orchestrating them in the same order as before. The SQL
  statements themselves are unchanged.
- New tests for the database layer: the schema creates every table, the Universe starts with its
  entry types and its categories, and the two migrations that rebuild a table keep the data they
  already had.

---

## [0.2.0] — November 22, 2026

### Added

- **End User Licence (EULA).** The application now asks for acceptance of the terms of use the
  first time it is opened, in Spanish or English, and it cannot be used until they are accepted.
  The acceptance is stored with the application settings, together with the version of the
  document, so a new version of the licence is accepted again. The text can be read at any
  time from the application settings, in the new **Legal** section.
- The licence lives in `src/content/eula.es.md` and `src/content/eula.en.md` and is packaged with
  the application, exactly like the changelog: what the user reads is the same document that
  is published in the repository.
- **Text alignment in TipTap**. Added text alignment options to the TipTap editor, allowing users to justify text or align it to the left, right, or centre.

### Changed

- The version is now **0.2.0** in `package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock`,
  `tauri.conf.json` and `src/utils/version.ts`.
- The **About** panel has a new **Dedication** section for the people whose ideas became features
  of Aetheria, and for the whole community of CultoDePapel.com, with a link to the site. Each
  person has their own card with a personal dedication. The credits now link to the end user
  licence as well, and they mention TipTap instead of the editor the application no longer uses.
- **Text revisions in Manuscripts.** A scene can now save as many revisions as the writer needs.
  Each revision is an independent copy of the text at the moment it was saved, so creating a new
  one never overwrites the previous ones. Revisions are numbered per scene, can be given an
  optional name to tell them apart, and are kept in the project database, so they survive
  closing and reopening the application.
- The revision history is available from the editor itself: **Save revision** stores the current
  text (the pending changes are saved first, so the copy is exactly what is on screen) and
  **History** lists the saved revisions, which can be opened in read-only mode.
- **Differences between revisions, like in git.** A revision can now be viewed as a diff: what was
  removed is shown in red and struck through, what was added or changed in blue, word by word. The
  diff can be taken against the current text of the scene —what has changed since that revision—
  or against the previous revision —what that revision changed—. A summary shows how many words
  were added and removed.
- Revisions can also be **restored** and **deleted** from the history. Restoring a revision brings
  its text back as the working text, so the writer can continue from that approach; the text that
  is being replaced can optionally be saved as a new revision first, so nothing is lost. Deleting a
  revision removes it from the history without renumbering the remaining ones, and the revision
  whose content matches the text currently in the scene is marked as the current text.
- **Exporting with the revision you want.** In the export panel, each scene that has revisions can
  be exported from a specific one instead of its current text, and the choice can be made for a
  whole chapter at once. This is useful to export a draft where everything is current except the
  chapter you are still rewriting. The preview uses the same selection, so what you see is what
  gets saved.

### Fixed

- **Content cut off on low resolutions.** On a 1280×800 window the new entry wizard and the
  project settings panel had no scrollbar, so the bottom of their content could not be reached:
  in the wizard the category selector and the last step were out of sight, and in the settings
  panel the final section was simply cut off. Both panels now bring their own scroll area. In the
  wizard the header, the progress bar and the buttons stay fixed while only the content moves;
  the settings panel scrolls as a whole. The export panel and the Word import panel were cut in
  the same way and have been fixed too.
- **The tab bar disappeared when editing a universe entry.** Opening an entry of the Universe in
  edit mode pushed the tab bar out of sight: the workspace gave its whole height to the entry and
  the bar was squeezed down to nothing, so you could not go back to another tab without using the
  sidebar. The tab bar now keeps its height and the content of the tab scrolls inside its own
  area, in every panel and at any window size.
- **The text of the universe entries could not be formatted.** The text blocks of an entry were
  plain editable areas with no formatting at all. They now use the same editor as the scenes of
  Manuscripts: bold, italic, underline, strikethrough, dialogue dash, angle quotes, ellipsis,
  scene break, character mentions, undo and redo, plus the keyboard shortcuts and the spell
  checker. The formatting bar appears when the cursor is inside a block, so an entry with several
  blocks does not turn into a list of toolbars.
- **Clicking a button of the formatting bar threw away the selection.** The buttons took the
  focus from the editor and the selected text was forgotten, so the format was applied to nothing.
  Now the buttons keep the focus in the editor and the format is applied to the text you had
  chosen.

### Internal

- New `scene_revisions` table in the project database: each row is an immutable copy of the
  content of a scene, with its own numbering per scene, an optional label, the word count and
  the plain-text version of the text. The live text of the scene stays in `scene_contents`:
  the revisions are history, not a checkpoint.
- New commands: `create_scene_revision`, `list_scene_revisions`, `get_scene_revision`,
  `restore_scene_revision` and `delete_scene_revision`.
- New command `list_project_scene_revisions`, which returns the history of every scene of the
  project at once, so the export panel can offer the revision of each scene without asking for
  them one by one. The export commands `export_manuscript` and `export_preview` now accept that
  choice, which they already knew how to resolve through `resolve_scene_content`.
- New `revisionStore` (Zustand) for the state of the history, and the `RevisionsControl` component
  in the editor of Manuscripts, with its translations in English and Spanish.
- The export pipeline resolves the content of a scene through a single entry point
  (`resolve_scene_content`) that already accepts a revision, so choosing which revision of each
  chapter is used when exporting will not require rewriting the exporter.
- The main area of the workspace does not scroll on its own: every panel that can grow has to
  provide its own scroll area, and that is what the wizard and the panels that were cut now do.
- `TiptapEditor` gained an `inline` variant, used by the text blocks of the universe entries: the
  same editor, extensions and spell checker as the scenes, but without the card, without its own
  scroll area and with the formatting bar only while the cursor is inside the block.
- The titles of the formatting bar of the editor are now translated instead of being fixed in
  Spanish, so the bar reads correctly in both languages.

---

## [0.1.9] — November 5, 2026

### Added

- **Own spell checker for the editor.** Aetheria now checks spelling while you
  write, with its own Hunspell engine (`typo-js`) and Spanish and English
  dictionaries. The mistakes are underlined directly on the text —as real editor
  decorations, not as a duplicated layer— and the context menu offers the
  suggested corrections, plus the option of adding the word to your personal
  dictionary.
- The dictionaries are loaded on demand in a separate chunk (~1.4 MB), so they
  cost nothing until the spell checker is actually used.

### Changed

- The version is now **0.1.9** in `package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock`,
  `tauri.conf.json` and `src/utils/version.ts`.

### Fixed

- The changelog next to the version number now works in the distributed app. It
  used to run `git log` against the repository path embedded in the binary,
  which only existed on the development machine, so the panel came up empty
  for users. It now reads the bundled `CHANGELOG.md` and lets you browse the
  previous versions.
- The version selector only lists versions that actually document changes. The
  older releases that only pointed to GitHub are no longer shown, because
  there was nothing to read in them.
- Links inside the changelog open in the user's browser. Clicking one used to
  navigate the application window instead of leaving the app.
- The repository links now point to the renamed repository, `sayghteight/Aetheris`.
- The changelog panel was tidied up: it now has its own scrollbar (the content was
  being cut off), the header stays fixed while reading, the version selector is
  a segmented control, the current version is marked as such, and the scroll
  returns to the top when you switch versions.

### Internal

- **All 28 compiler warnings are gone.** `cargo check` now finishes with zero warnings and zero
  errors.
- The wiki structs (`WikiCategory`, `WikiEntryType`, `WikiEntry`, `WikiBlock`, `WikiRelation` and
  `WikiData`) now use `snake_case` field names, like the rest of the codebase. **The JSON sent to
  the frontend does not change**: the conversion to `camelCase` is done by
  `#[serde(rename_all = "camelCase")]`, which was already in place.
- New regression test `el_wiki_se_sigue_serializando_en_camel_case` asserts the exact JSON keys of
  the wiki payloads, so a future rename cannot break the contract silently.
- The lore relations query no longer builds an unused list of SQL placeholders.
- The legacy universe migration still parses `parentId` (now `_parent_id`), even though the old
  folder hierarchy is flattened during the migration.
- Removed dead code: the `SceneContent` and `CharacterAppearance` structs and the `get_current_tag`
  git helper.
- 12 automated tests.

---

## [0.1.8] — November 5, 2026

### Added

#### ⚙️ Application settings
A new **application-level** settings section (not per novel), reachable from the library and
from the header of every novel:

- **Window** — fullscreen, resolution (presets, monitor size or a custom size), maximize/restore,
  center, always on top, resizable, and restoring the window size on startup.
- **Appearance** — the four themes (Midnight, Aurora, Noir and the new **Light**), interface
  language and interface zoom.
- **Writing** — font family, font size, line height, text alignment, word count visibility and
  centered writing mode with an adjustable cursor position. All of it persists between sessions.
- **Keyboard shortcuts** — shortcut recorder, conflict detection and restoring the defaults.
- **Behaviour** — autosave with a configurable interval, opening the last project on startup and
  confirming before closing.
- **Data** — open the data folder and reset the settings.

The window remembers its size and restores it on startup, and closing can ask for confirmation.

#### 💾 Centralized backups and snapshots
The old per-project `.bak` files are gone, replaced by a single backup system:

- **One main backup per project**, kept up to date automatically and written atomically. It lives
  in `AppData/Roaming/aetheria/backups/<project-id>/` and never creates extra copies.
- **Manual snapshots**, created only when you ask for them, each in its own folder, numbered and
  never overwritten.
- **Restoration** of any snapshot, with the previous state saved first so you can go back.
- **Automatic migration**: the `.bak` files left by the old system are migrated to the new one and
  then removed.
- Backups are written with `VACUUM INTO`, so the copy is always consistent, and the destination is
  replaced atomically so a failed write never destroys the last valid copy.

#### 🖱️ Custom context menu
The native WebView2 context menu is disabled at the native layer and replaced by an Aetheria
context menu with editing actions and a dedicated scope inside the editor. The operating system
spell checker is disabled as well.

#### 💬 Interactive mentions
Tooltips showing the entity card on hover, an insertion panel for mentions, and automatic
conversion of entity names into mention nodes when saving.

#### 🗂️ Library
- New **"Your library"** screen with a sticky header, live search, a shelf with 2:3 generated
  covers and a "Continue where you left off" card.
- **Project progress**: last edited scene and scenes written over the total.

#### 🎛️ Scrollbars
A single custom scrollbar for the whole application — thin, rounded, without arrows and following
the theme.

#### ⌨️ Shortcuts
- **Ctrl+S** now saves the active scene.
- **Ctrl+B / Ctrl+I / Ctrl+U** work as expected.
- Shortcuts are configurable and the configured ones actually fire.

### Fixed

- Configurable keyboard shortcuts **never ran**: the hook looked for `save` and `bold` instead of
  `onSave` and `onBold`.
- The **Aurora and Noir themes were never applied**: the `data-theme` attribute was removed instead
  of being set.
- Resolution, fullscreen, always on top, resizable, center, maximize and interface zoom were
  **blocked by the Tauri ACL** (the `core:window:allow-*` permissions were missing).
- The editor typography settings **were never saved**: the fields did not exist in the
  `project_settings` table and were silently discarded.
- On Windows, a maximized or fullscreen window ignored size changes.
- Opening the application settings used to freeze the app (a hook placed after a conditional
  return broke React's hook order).
- Opening a project could freeze the whole application (a re-entrant lock on the database mutex).

### Changed

- The editor writes with the default serif stack and honours the configured typography.
- The word count in the status bar and in the editor footer can be hidden.
- Autosave interval is configurable, from 700 ms to 1 minute.
- Theme and language moved from the novel settings to the application settings.

### Removed

- The Android project scaffolding, the obsolete permission schemas and the mobile entry point.
  **11.3 GB** freed in the build folder.

### Internal

- `AppSettings` struct in Rust with `camelCase` serialization, persisted in `app_settings.json`.
- `ProjectSettings` accepts missing fields (`#[serde(default)]`).
- New commands: `get_project_progress`, `get_app_data_dir`, `close_window`, `create_snapshot`,
  `list_snapshots`, `restore_snapshot` and `get_backup_status`.
- 11 automated tests covering the backup and snapshot system.

---

## [0.1.7] — September 20, 2026

No changes are documented for this version. See the
[list of published versions](https://github.com/sayghteight/Aetheris/tags)
for the full history.
