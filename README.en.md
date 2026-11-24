# Image Workbench

A browser-only AI image workbench for text-to-image, image-to-image, batch generation, prompt templates, and manga storyboards. Images, history, settings, and API keys stay in local IndexedDB; bring your own OpenAI-compatible key (BYOK).

Local demo: run `npm run dev` and open `http://localhost:5173/?demo=1`. After GitHub Pages is enabled, the same demo is available at `https://mxy2316868975javascript.github.io/workbench-image/?demo=1`.

[中文](README.md) · [Quick start](#quick-start) · [Third-party notices](THIRD_PARTY_NOTICES.md)

> Independent open-source project. Not affiliated with or endorsed by OpenAI.

## Features

- Streaming generation over the OpenAI-compatible image API, with SSE parsing and a progress estimator.
- Batch generation (1–10 images) with configurable concurrency and cancellation/retry.
- Image-to-image via `/images/edits` with up to 4 reference images.
- Local history grouped by task, batch delete, prompt reuse, and a zoomable lightbox.
- Draft autosave and submit preflight (endpoint, key, model, reference images, storage).
- Built-in prompt templates and runtime-loaded style libraries; see the notices for sources and licenses.
- Manga workspace: character sheets, AI script, storyboard, per-panel generation.
- Standalone **image reverse** workspace: upload one or more images, reverse each prompt, copy it or send it to the image composer. The last draft persists locally; it does not create a group plan or redraw automatically.
- Reverse-prompt workspace with two explicit modes: **group planning** (default) and **per-image reverse**.
- Group planning flow: import a note, extract a style-only visual prompt, and choose an original IP from a local IP library (AI-generated character sheets only). Generate the complete article first, then a group series title plus per-section Chinese short copy, visual hints and English single-panel prompts from the final article, the IP, and the style. The model draws the series title and short copy into each illustration; both stay editable. Each section gets one illustration; the IP sheet is passed as the character reference by default. The first image is generated as a sample, and the rest can be batched after approval.
- Group image lightbox aggregates every generated section in section order, with arrow-key/button navigation. Imported source images open in a full-screen Blob preview with left/right navigation and download; the per-image mode keeps its original/result compare dialog.
- Existing v2 group plans can be upgraded in place: the article is preserved, and regenerating the visual plan adds the series title, short copy and new single-panel prompts.
- Original IP library: AI-generated six-view character sheets stored in IndexedDB, reusable across projects, with JSON export/import. IPs are visual protagonists only; the article keeps the source copy style and never names the IP.
- Old style summaries and group plans are flagged for regeneration so prompts containing the source characters/scenes are not reused.
- Per-image mode keeps the original flow: upload images, reverse each prompt, and redraw with each source image as the reference.
- Xiaohongshu link import: paste a share link and the local dev/preview server opens the note in ego lite, extracts its images, and imports the selected ones into the reverse-prompt project (dev/preview only); the source note title and author are recorded.
- Backup/restore of tasks, images, custom templates, manga projects, and settings (API keys excluded).
- Dark/light themes, collapsible sidebars, narrow-screen layout.

## Quick start

Requires Node.js >= 20.19 (22 LTS recommended).

```bash
npm ci
cp .env.example .env.local   # optional: endpoint/model; do not put real keys here
npm run dev                  # http://localhost:5173
```

Open `?demo=1` for a read-only demo with sample images; it never calls a real endpoint. The GitHub Pages URL becomes available after Pages is enabled and the workflow runs.

## Configuration

- `VITE_DEFAULT_BASE_URL`, `VITE_DEFAULT_MODEL`, `VITE_TEXT_BASE_URL`, `VITE_TEXT_MODEL`: defaults for the generation and manga text endpoints.
- `VITE_VISION_BASE_URL`, `VITE_VISION_MODEL`: vision endpoint used by the reverse-prompt module; the model must accept image input.
- `VITE_DEFAULT_API_KEY`, `VITE_TEXT_API_KEY`, `VITE_VISION_API_KEY`: **development only**. `VITE_*` values are inlined into the frontend bundle, so production builds fail if a secret-like `VITE_*` is non-empty. Put real keys in the in-app Settings panel instead.
- `RELAY_TARGET`: upstream for the local HTTP/2 image relay used by dev/preview. The relay only accepts loopback requests and never stores data.
- `RELAY_TARGET_TEXT`: optional second upstream for the text relay (`/api/relay-text`). Use it when the image and manga text endpoints are different; both upstreams must support HTTP/2.
- `RELAY_TARGET_VISION`: optional third upstream for the vision relay (`/api/relay-vision`) used by reverse-prompt.
- `EGO_BROWSER`: optional path to the `ego-browser` executable for Xiaohongshu import. Defaults to PATH or `~/.local/bin`.

## Xiaohongshu import

The reverse-prompt workspace can import images from a Xiaohongshu share link. The local dev/preview middleware runs `ego-browser nodejs` to open the note in your ego lite browser, reads the note's image list from the page state or the `.media-container` DOM, and proxies the selected images from `*.xhscdn.com` / `*.rednotecdn.com`. No third-party parser is used and the note link never leaves your machine.

Requirements: ego lite installed with `ego-browser` available; run the app with `npm run dev` or `npm run preview`. If Xiaohongshu asks for login or verification, complete it in the ego browser and retry. Video notes, expired links, and static deployments are not supported. The image proxy only accepts Xiaohongshu CDN hosts, caps responses at 25MB, and validates the image signature. After import, the workflow moves to the style-and-IP step: extract a style-only prompt, pick or create an original IP, write the article, generate per-section single-panel prompts, then generate images through the main image endpoint with the IP sheet as reference. Sample first.

Reverse analysis prefers the vision endpoint configured in Reverse settings. If no vision model is configured, or the vision endpoint is still the local `/api/relay-vision` while `RELAY_TARGET_VISION` is unset, it uses the text endpoint/model configured under Manga settings (`VITE_TEXT_BASE_URL` / `RELAY_TARGET_TEXT`) directly, without sending a request that is guaranteed to 404. A real 404 from the vision endpoint also falls back. That text model must accept `image_url` input. Article and per-section visual-prompt generation always use the text endpoint; IP sheets and group images use the main image endpoint.

## Data & privacy

No account, backend database, or telemetry. Prompts and reference images are sent only to the model endpoint you configure. Xiaohongshu links are opened only by the local ego lite browser; extracted images are downloaded from the XHS CDN through the local proxy, not a third-party parser. Some template libraries fetch text from GitHub Raw / jsDelivr on first use; they do not upload your prompts or images. API keys are stored unencrypted in IndexedDB; use scoped, revocable keys.

## Development

```bash
npm run lint
npm test
npm run typecheck
npm run build
```

## Keywords

AI image generation, text-to-image, image-to-image, gpt-image, prompt templates, prompt engineering, local-first, privacy-first, browser-only, bring your own key (BYOK), IndexedDB, manga; AI 生图, 文生图, 图生图, 提示词模板, 本地优先, 数据隐私.

## License

[MIT](LICENSE) © 2026 Lemon. Third-party content is covered by [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md), not the MIT license.
