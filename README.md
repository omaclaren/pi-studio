# pi-studio

A browser workspace for [Pi](https://pi.dev). Write and run prompts, read responses with rendered math and diagrams, edit and annotate documents, and follow what Pi is doing, side by side.

## Screenshots

The Prompt, with a section added from the Document:

![The Prompt and its preview](./assets/screenshots/dark-workspace.png)

The Document:

![The Document and its preview](./assets/screenshots/light-workspace.png)

Zen mode, in rose-pine-dawn:

![Zen mode on the code](./assets/screenshots/theme-zen-code.png)

Watch the [demo](https://github.com/omaclaren/pi-studio/releases/download/demo-studio/pi-studio-demo.mp4) (68s, real time, no audio, automated typing). It shows a prompt and its rendered answer, a linked note and a PDF figure in the Document, and a selection brought into the Prompt for a follow-up.

The screenshots and both demos are also on the [project page](https://omaclaren.github.io/pi-studio/).

## Features

- **Prompt and Document** — the default, dual editor mode. The Prompt holds what you send to Pi; the Document holds the file you're working on. Each keeps its own edits, preview and place. See [Single and dual editor mode](#single-and-dual-editor-mode).
- **Run, critique, annotate** — run the Prompt, ask for a critique, or annotate a response with `[an: ...]` markers and send it back.
- **Response history and Working** — step back through earlier responses and the prompts behind them, and follow Pi's thinking and tool use as it happens.
- **Rendering** — Markdown and LaTeX with math, syntax highlighting, Mermaid diagrams, CSV tables, interactive HTML and embedded PDFs, themed to match Pi.
- **Files and Changes** — browse folders you've allowed, open or preview files, and see the current git diff.
- **Comments and scratchpad** — comments anchored to lines or selections, and a scratchpad per document.
- **Side questions and quizzes** — ask about the text, a folder or the repository in a separate thread that stays out of the main conversation, or quiz yourself on it.
- **REPL** — send code to tmux-backed Shell, Python, IPython, Julia, R, GHCi, Clojure, Ruby, Java, Octave, MATLAB, gnuplot or C++ (Cling) sessions, shared with [pi-repl](https://github.com/omaclaren/pi-repl).
- **Export** — PDF (Pandoc and LaTeX) or standalone HTML, from the preview, a file or the last response.

## Requirements

- [Pi](https://pi.dev)
- [Pandoc](https://pandoc.org/installing.html) for full previews and exports (`brew install pandoc` on macOS), and LaTeX (TeX Live or MacTeX) for PDF export
- Optional:
  - `tmux` for the REPL;
  - a JDK with `jshell` for the Java REPL, and `matlab` for MATLAB, on the PATH Pi runs with, since Studio doesn't start them through a login shell (or give the full path in the REPL pane's **Start cmd**);
  - `quarto` for Quarto previews;
  - Mermaid CLI 11.12+ for diagrams in exported PDFs;
  - `pdftotext` so side questions can read PDFs;
  - `BRAVE_API_KEY` for side-question web search.

Studio is developed on macOS. It should work on Linux, which has had less testing.

## Install

```bash
pi install npm:pi-studio
```

Or from GitHub, `pi install https://github.com/omaclaren/pi-studio`, or once without installing, `pi -e https://github.com/omaclaren/pi-studio`.

## Usage

| Command | Description |
|---|---|
| `/studio` | Open Studio with the last response. In dual editor mode, reopen your last workspace if its tab is gone |
| `/studio <file>` | Open a text file, or a PDF in a read-only preview |
| `/studio --watch <file>` | Open a read-only preview that follows changes on disk |
| `/studio --blank`, `--last` | Start with a blank editor, or the last response |
| `/studio --single`, `--dual` | Switch editor mode, and remember it |
| `/studio --no-browser` | Print the URL without opening a browser |
| `/studio --port <port>` | Use a fixed port |
| `/studio --listen-all` | Listen on all interfaces, for containers ([see below](#network-and-ssh)) |
| `/studio --status`, `--stop` | Show the server's status, or stop it |
| `/studio --copy-url` | Copy the running Studio's URL, for a terminal too narrow to show it whole. Over SSH, Pi also sends it to your terminal's clipboard (OSC 52), which works if the terminal allows it; set `PI_CLIPBOARD_OSC52=1` where Pi can't tell it's remote, as in some tmux sessions |
| `/studio --no-browser --copy-url` | Start Studio without a browser and copy its URL, to paste into a browser that's already open, such as a Muxy browser pane |
| `/studio-replace` | Replace the open Studio view. In dual editor mode, move it to a new tab here |
| `/studio-editor-only [file]` | Open an extra editor tab (single editor mode) |
| `/studio-current <file>` | Load a file into the open Studio tab (single editor mode) |
| `/studio-pdf [file]` | Export a file, or the last response, to PDF |
| `/studio-html [file]` | Export a file, or the last response, to HTML |

Studio opens in Muxy's or cmux's built-in browser when Pi runs there, and otherwise in the system browser. Press `?` in Studio for keyboard shortcuts.

Pi's agent can also use these tools:

| Tool | Description |
|---|---|
| `studio_export_pdf`, `studio_export_html` | Export Markdown/LaTeX, a file or the last response |
| `studio_repl_status` | List REPL sessions |
| `studio_repl_send` | Send code to a REPL and record its output |

## Single and dual editor mode

**Dual editor mode** is the default. The left pane has a **Prompt**, which is what Run sends to Pi, and a **Document**, the file you're working on. Switch with the tabs or Cmd/Ctrl+Shift+1 and 2. Selecting the Document never changes what Run sends.

- **Add to Prompt** copies the Document's selection, or all of it, into the Prompt as a labelled snapshot, with Undo.
- **File** opens a file in the Document, or in a new Document window. Each file has one editor; opening a file that's already open finds that editor.
- Unsaved Prompt and Document text survives reloads and dropped connections. If you close the tab, `/studio` reopens the same workspace, asking first if the tab didn't close cleanly. This isn't a backup: save work you want to keep.
- If Studio opened somewhere you can't find, such as another browser, `/studio-replace` moves it here, or open its URL and choose **Move it here**.
- `/studio-current`, editable `/studio-editor-only` and Office-to-Markdown conversion aren't available in dual editor mode.

**Single editor mode** is the one-editor Studio of earlier versions, where Run sends the editor's text.

To switch, use the footer button or `/studio --single` and `--dual`. Studio restarts and reopens the tab with the Prompt's text, and remembers the choice. If switching would lose anything, it says so first.

## Details

### Local files

Studio reads files in the opened document's folder and in folders you allow from **Files**. A link or image elsewhere asks first, offering that file or its folder, for the rest of the session.

Embed a PDF in a Markdown preview with a `studio-pdf` block. `path` is relative to the document; the other fields are optional:

````md
```studio-pdf
path: attachments/paper.pdf
title: A title
page: 3
height: 760
watch: true
```
````

To view a PDF, run `/studio report.pdf`; it opens read-only, and `#page=N` picks the page. `/studio --watch report.pdf` also reloads it when the file changes; it waits until the file stops changing, so it doesn't reload half-written LaTeX output. (`/studio-pdf` is different: it exports to a new PDF.)

### Mermaid icons

Diagrams can use `lucide:*` and `logos:*` icons; the icon packs load only when a diagram uses them.

````md
```mermaid
flowchart LR
  source@{ icon: "lucide:file-code-2", form: "rounded", label: "Source", pos: "b", h: 56 }
  github@{ icon: "logos:github-icon", form: "rounded", label: "GitHub", pos: "b", h: 56 }
  source -->|publish| github
```
````

Icons in exported PDFs need Mermaid CLI 11.12+ (`npm install -g @mermaid-js/mermaid-cli`, or set `MERMAID_CLI_PATH`).

### Pi's input editor

**Load from pi editor** (Cmd/Ctrl+Shift+L) copies the draft in Pi's terminal input into Studio, which suits tools like [pi-nvim-context](https://github.com/omaclaren/pi-nvim-context) that build that draft up. When Studio runs that text, it clears the terminal draft only if the draft hasn't changed since.

### REPL

The REPL pane runs code in tmux sessions. It can start its own, and it shares a record of submissions and output with [pi-repl](https://github.com/omaclaren/pi-repl) when both use the same session. Pane echo sets how much submitted code goes into the raw tmux history, as in pi-repl: up to 20 lines with Summary, the default, up to 40 with Full, and none with Off. Your sends and notes are recorded under your name (**Sending as**, under Quick send). An image or PDF an entry's code saved while it ran, such as a plot, shows under it when the code or output names it. The agent is told of record entries it hasn't seen, such as your sends, other clients' sends and late output, when a run starts and with its REPL tools' results. With pi-repl 0.12.1 or later loaded too, pi-repl tells it about its own `pi-repl-*` sessions, also in Studio's tool results, and Studio about the rest, so nothing is told twice. The record format is in [`shared/REPL_SESSION_RECORD_PROTOCOL.md`](./shared/REPL_SESSION_RECORD_PROTOCOL.md).

Watch a [short demo](https://github.com/omaclaren/pi-studio/releases/download/demo-repl/pi-studio-repl-demo.mp4) of Pi, Quick send and Claude Code, through [agent-repl](https://github.com/omaclaren/agent-repl), sharing one Python session (50s, real time, no audio, automated typing).

### Side questions

**Review → Side question**, or Cmd/Ctrl+Option/Alt+Q, opens a separate thread. It starts from the selection, the section at the cursor or the whole text, and can read the document's folder, the repository or another folder you allow, including PDF, DOCX, ODT and EPUB text. Its tools are read-only. With `BRAVE_API_KEY` set, it can also search the web; queries go to Brave Search. Nothing enters the main conversation unless you choose **Bring to main conversation**.

### Network and SSH

Studio listens on `127.0.0.1` only, and every URL carries a token. Over SSH, forward the port and open the printed URL with its token; `/studio --no-browser --port <port>` gives a stable port to forward.

For a container, `/studio --no-browser --listen-all --port 4321` listens on all interfaces. Anyone with the full URL can control Studio, including running prompts and reading or writing files, and there's no TLS. Treat the URL like a password, never expose the port to the internet, and bind the host side to loopback (`-p 127.0.0.1:4321:4321`). Quarto previews use a second port, which must be forwarded too.

For a script, an editor or a container that opens Studio itself, set `PI_STUDIO_URL_FILE` to an absolute path when you start Pi. Studio writes the last URL it printed for its main view to that file, creating it readable only by you, and removes it when Studio stops; `/studio --status` writes it again and names the file. Studio replaces a file already at that path (though not a link or a folder), so use a file of its own, in a private folder that isn't synced, and give each Pi process its own path. The file holds the same credential as the printed URL. If Pi crashes, or Studio can't remove the file, it's left behind, but its token no longer works. On Windows, who can read it follows its folder's permissions.

### Environment variables

| Variable | Effect |
|---|---|
| `PANDOC_PATH`, `PANDOC_PDF_ENGINE` | Pandoc binary, and the LaTeX engine for PDFs (default `xelatex`) |
| `MERMAID_CLI_PATH` | Mermaid CLI for diagrams in PDFs |
| `BRAVE_API_KEY` | Enables web search in side questions |
| `PI_STUDIO_FONT_MONO`, `PI_STUDIO_FONT_UI`, `PI_STUDIO_FONT_PROSE` | CSS font stacks for code, interface and previews |
| `PI_STUDIO_REPL_ECHO_MODE` | Default pane echo for `studio_repl_send`: `summary` (the default), `off` or `full` |
| `PI_REPL_PYTHON`, `PI_REPL_JULIA` | The command that starts Python or Julia in a session Studio starts, such as `.venv/bin/python`, `uv run python` or `julia --project=@.`, as in pi-repl; IPython starts as `PI_REPL_PYTHON`'s command with `-m IPython`. A **Start cmd** typed in the REPL pane comes first. Not run through a login shell |
| `PI_REPL_USER_NAME` | The name your REPL sends and notes are recorded under, ahead of the name saved with pi-repl |
| `PI_REPL_RECORD_ACTIVITY` | Whether the agent is told of new REPL record entries: `on` (the default: at a run's start and in REPL tool results), `send` (in results only) or `off`; unset, it follows `PI_REPL_PANE_ACTIVITY` |
| `PI_STUDIO_URL_FILE` | An absolute path where Studio writes the last URL it printed for its main view, for a program to read ([see above](#network-and-ssh)); a file of its own for each Pi process |
| `PI_STUDIO_PANDOC_TIMEOUT_MS`, `PI_STUDIO_LATEX_TIMEOUT_MS`, `PI_STUDIO_MERMAID_TIMEOUT_MS` | Export time limits |

Installing pi-studio also adds `pi-studio-dark` and `pi-studio-light` to Pi's themes, without changing your current theme.

## Acknowledgements

Thanks to [Hal Gumbert / CampSoftware](https://github.com/campsoftware) for [Pi Studio Activity](https://campsoftware.com/blog/post.php?post=20260507-ai-ollama-pi-studio-activity), which inspired **Follow activity** and the stacked layouts.

## License

MIT
