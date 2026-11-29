# Image Workbench

A browser-only AI image workbench for text-to-image, image-to-image, batch generation, prompt templates, and article illustrations. Images, history, settings, and API keys stay in local IndexedDB; bring your own OpenAI-compatible key (BYOK).

Local demo: run `npm run dev` and open `http://localhost:5173/?demo=1`. After GitHub Pages is enabled, the same demo is available at `https://mxy2316868975javascript.github.io/workbench-image/?demo=1`.

[中文](README.md) · [Quick start](#quick-start) · [Third-party notices](THIRD_PARTY_NOTICES.md)

> Independent open-source project. Not affiliated with or endorsed by OpenAI.

## Features

- Streaming generation over the OpenAI-compatible image API, with SSE parsing and a progress estimator.
- Batch generation (1–10 images) with configurable concurrency and cancellation/retry.
- Image-to-image via `/images/edits` with up to 4 reference images.
- Local history grouped by task, batch delete, prompt reuse, and a zoomable lightbox.
- Draft autosave; the composer shows the current model and estimated duration, disables the button for an empty prompt, and leaves endpoint testing to the manual action in Settings.
- Built-in prompt templates and runtime-loaded style libraries; see the notices for sources and licenses.
- **Article illustrations** workspace, adapted from `helloianneo/ian-xiaohei-illustrations`: digest the article → produce a 4–8 shot shot list → generate one **text-free** 16:9 line illustration per shot (top 12% and bottom 20% reserved) → draw the title, core idea and labels with a Canvas master at fixed positions → run the text-free QA checklist → export `<slug>-illustrations/01-topic.png`. Legacy projects keep the upstream prompt and raw-image export.
- **ADHD action cards** mode in the same project: turn an article or a vague goal into 3/5/8/10 action cards. Each card follows the i-have-adhd (MIT) output rules: the next action comes first, a concrete time estimate, at most 5 bullets, a visible done signal, and a "3 / 5" progress header. Text-only by default at zero image cost; each card can optionally generate one text-free line illustration for the lower-right corner. Export `pages/01.png…` and `action-list.md`.
- Standalone **image reverse** workspace: upload one or more images, reverse each prompt, copy it or send it to the image composer. The last draft persists locally; it does not create a group plan or redraw automatically.
- **Garment breakdown** workspace for tops and outerwear: upload up to 8 front/back/detail photos, extract a structured spec (silhouette, collar, sleeves, placket, pockets, hem, fabric candidates, crafts, trims, colors) with a `visible / inferred / assumed` evidence level per part, generate isolated part images on white, compose an A4 breakdown sheet (PNG/ZIP), then create a variant redraw (color, fabric, detail or fit) with at least one explicit change. The sheet is labeled as an inference, not a production pattern; the vision/text model must accept `image_url` input while part and variant renders use the main image endpoint.
- Reverse-prompt workspace with two explicit modes: **group planning** (default) and **per-image reverse**.
- Xiaohongshu → Xiaohei illustrations flow: import a note, read its title/author/caption, and summarize the copy style from the real caption (image OCR is fallback only). The note's visual style is shown as a topic/structure reference and never overrides the Xiaohei visual DNA. Choose an approved IP Studio `approved_anchor`, write a new article from the note's tone, then hand off the article + IP snapshot + source metadata to the Article Illustrations workspace. That workspace generates a 4–8 shot shot list, uses the custom IP only in the IP block, runs the Xiaohei QA checklist, and exports the ZIP. Legacy group plans without `outputMode: xiaohei` keep the old per-section flow.
- Group image lightbox aggregates every generated section in section order, with arrow-key/button navigation. Imported source images open in a full-screen Blob preview with left/right navigation and download; the per-image mode keeps its original/result compare dialog.
- Existing v2 group plans can be upgraded in place: the article is preserved, and regenerating the visual plan adds the series title, short copy and new single-panel prompts.
- Original IP library: AI-generated six-view character sheets stored in IndexedDB, reusable across projects, with JSON export/import. IPs are visual protagonists only; the article keeps the source copy style and never names the IP.
- Old style summaries and group plans are flagged for regeneration so prompts containing the source characters/scenes are not reused.
- Per-image mode keeps the original flow: upload images, reverse each prompt, and redraw with each source image as the reference.
- Xiaohongshu link import: paste a share link and the local dev/preview server opens the note in ego lite, extracts its images plus title/author/caption, and imports the selected images into the reverse-prompt project (dev/preview only); the caption is kept as a copy-style reference.
- Backup/restore of tasks, images, custom templates, illustration projects, and settings (API keys excluded). v1 backups skip the removed manga projects and still restore tasks/images/templates/text settings.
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

- `VITE_DEFAULT_BASE_URL`, `VITE_DEFAULT_MODEL`, `VITE_TEXT_BASE_URL`, `VITE_TEXT_MODEL`: defaults for the generation and illustration text endpoints.
- `VITE_VISION_BASE_URL`, `VITE_VISION_MODEL`: vision endpoint used by the reverse-prompt module; the model must accept image input.
- `VITE_GARMENT_BASE_URL`, `VITE_GARMENT_MODEL`: garment breakdown endpoint used for spec extraction and variant planning; it must accept `image_url` input and is never used for image generation.
- `VITE_DEFAULT_API_KEY`, `VITE_TEXT_API_KEY`, `VITE_VISION_API_KEY`, `VITE_GARMENT_API_KEY`: **development only**. `VITE_*` values are inlined into the frontend bundle, so production builds fail if a secret-like `VITE_*` is non-empty. Put real keys in the in-app Settings panel instead.
- `RELAY_TARGET`: upstream for the local HTTP/2 image relay used by dev/preview. The relay only accepts loopback requests and never stores data.
- `RELAY_TARGET_TEXT`: optional second upstream for the text relay (`/api/relay-text`). Use it when the image and illustration text endpoints are different; both upstreams must support HTTP/2.
- `RELAY_TARGET_VISION`: optional third upstream for the vision relay (`/api/relay-vision`) used by reverse-prompt.
- `RELAY_TARGET_GARMENT`: optional fourth upstream for the garment relay (`/api/relay-garment`) used by garment breakdown; all upstreams must support HTTP/2.
- `EGO_BROWSER`: optional path to the `ego-browser` executable for Xiaohongshu import. Defaults to PATH or `~/.local/bin`.

## Xiaohongshu import

The reverse-prompt workspace can import images from a Xiaohongshu share link. The local dev/preview middleware runs `ego-browser nodejs` to open the note in your ego lite browser, reads the note's image list from the page state or the `.media-container` DOM, and proxies the selected images from `*.xhscdn.com` / `*.rednotecdn.com`. No third-party parser is used and the note link never leaves your machine.

Requirements: ego lite installed with `ego-browser` available; run the app with `npm run dev` or `npm run preview`. If Xiaohongshu asks for login or verification, complete it in the ego browser and retry. Video notes, expired links, and static deployments are not supported. The image proxy only accepts Xiaohongshu CDN hosts, caps responses at 25MB, and validates the image signature. After import, the workflow moves to the style-and-IP step: summarize the caption's copy style, keep the note's visual style as a structure reference, pick or create an IP Studio character, write a new article, then hand off to the Article Illustrations workspace for the Xiaohei shot list, generation and QA. The final prompt keeps the Xiaohei visual DNA; the custom IP only replaces the IP block and is passed as the identity reference.

Reverse analysis prefers the vision endpoint configured in Reverse settings. If no vision model is configured, or the vision endpoint is still the local `/api/relay-vision` while `RELAY_TARGET_VISION` is unset, it uses the text endpoint/model configured under Illustration settings (`VITE_TEXT_BASE_URL` / `RELAY_TARGET_TEXT`) directly, without sending a request that is guaranteed to 404. A real 404 from the vision endpoint also falls back. That text model must accept `image_url` input. Article and per-section visual-prompt generation always use the text endpoint; IP sheets and group images use the main image endpoint.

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

AI image generation, text-to-image, image-to-image, gpt-image, prompt templates, prompt engineering, local-first, privacy-first, browser-only, bring your own key (BYOK), IndexedDB, article illustrations; AI 生图, 文生图, 图生图, 提示词模板, 正文配图, 本地优先, 数据隐私.

## License

[MIT](LICENSE) © 2026 Lemon. Third-party content is covered by [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md), not the MIT license.
