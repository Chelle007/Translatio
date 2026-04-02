# Translatio

A Chromium extension that translates the visible text on the current page using the [Google Gemini API](https://ai.google.dev/). You set **`VITE_GEMINI_API_KEY`** in a `.env` file before building; Vite injects it into the service worker. Other options (target language, model, display mode) still use `chrome.storage` from the popup.

## Features

- **Translate page** — Finds readable text in common elements (paragraphs, headings, list items, table cells, etc.), splits it into sentences, and translates in batches.
- **Display modes**
  - **Below each sentence** — Keeps the original and inserts the translation on a line under every sentence.
  - **Replace on page** — Replaces visible text with the translation.
- **Restore** — Brings back the original page content when possible.
- **Target language** — Any label you want the model to use (e.g. `English`, `日本語`).
- **Optional model ID** — Defaults to `gemini-2.5-flash`; override if your key uses another model (e.g. `gemini-1.5-flash`).

## Requirements

- Node.js 18+ (for building)
- A Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey)

## Development

Install dependencies:

```bash
npm install
```

Configure the API key (not committed — see `.gitignore`):

```bash
cp .env.example .env
# Edit .env and set VITE_GEMINI_API_KEY=your_key
```

Build the extension (output in `dist/`):

```bash
npm run build
```

The key is embedded in `dist/background.js`. Rebuild after changing `.env`.

Watch mode rebuilds on file changes:

```bash
npm run dev
```

## Install in Chrome (or another Chromium browser)

1. Run `npm run build`.
2. Open `chrome://extensions`.
3. Enable **Developer mode**.
4. Click **Load unpacked** and choose the project’s **`dist`** folder (not the repo root).

After code changes, run `npm run build` again (or use `npm run dev`) and use **Reload** on the extension card.

## Usage

1. Build with a valid `VITE_GEMINI_API_KEY` in `.env` (or `.env.local`).
2. Open any page you want to translate.
3. Click the Translatio toolbar icon to open the popup.
4. Set **Target language**, **Display mode**, and optional **model ID** as needed.
5. Click **Translate page**. If you see a message about the content script, reload the tab and try again.
6. Use **Restore** to revert the page when you are done.

## Project layout

| Path | Role |
|------|------|
| `src/popup/` | React popup UI |
| `src/content/` | Content script: DOM walking, sentence segmentation, apply/restore |
| `src/background/` | Service worker: calls Gemini for batched translations |
| `manifest.json` | Extension manifest (copied into `dist` on build) |
| `dist/` | Built extension — this is what you load as unpacked |

## Privacy

The Gemini API key is compiled into the extension bundle from your `.env` at build time (anyone with the `dist` folder can read it). Popup preferences use `chrome.storage`. Translation text is sent to Google’s Gemini API according to Google’s terms for that service.

## License

Private project (`"private": true` in `package.json`). Add a license file if you plan to distribute the code.
