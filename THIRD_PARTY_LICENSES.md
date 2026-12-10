# Third-party software and models

SendSure (code name ThaiGuard) is built on the following. Versions are those in `package-lock.json` at the time of writing.

| Component | Version | License | Used for |
|---|---|---|---|
| [openai/privacy-filter](https://huggingface.co/openai/privacy-filter) (model weights) | main | Apache-2.0 | ML detection layer (downloaded at runtime, not bundled) |
| [@huggingface/transformers](https://github.com/huggingface/transformers.js) | 4.3.2 | Apache-2.0 | Runs the model in the offscreen document and in the Node eval |
| [onnxruntime-web](https://github.com/microsoft/onnxruntime) | 1.31.0-dev | MIT | WASM/WebGPU runtime; `ort-wasm-simd-threaded.asyncify.*` copied into the extension |
| [React](https://react.dev) / react-dom | 19.3.1 | MIT | Review panel, toasts, popup |
| [pdf.js](https://github.com/mozilla/pdf.js) (pdfjs-dist) | 6.5.438 | Apache-2.0 | Reads and renders PDF attachments in the offscreen document (bundled with its worker, cmaps, standard fonts, wasm decoders) |
| [pdf-lib](https://github.com/Hopding/pdf-lib) | 1.17.1 | MIT | Builds the redacted copy of a PDF attachment |
| [@pdf-lib/fontkit](https://github.com/Hopding/fontkit) | 1.1.1 | MIT | Embeds the fonts of the redacted PDF's invisible text layer |
| [ProseMirror](https://prosemirror.net) (state, view, model, schema-basic, keymap, commands) | 1.x | MIT | E2E mock pages only (dev only, not bundled) |
| [Quill](https://quilljs.com) | 2.0.3 | BSD-3-Clause | E2E mock page only (dev only, not bundled) |
| [WXT](https://wxt.dev) | 0.20.27 | MIT | Extension build tooling (dev only) |
| [Inter Tight](https://fonts.google.com/specimen/Inter+Tight) via @fontsource | 5.x | SIL OFL 1.1 | Latin UI font (bundled woff2) |
| [Anuphan](https://fonts.google.com/specimen/Anuphan) via @fontsource | 5.x | SIL OFL 1.1 | Thai UI font (bundled woff2) |

## Design references (no code copied)

- **Rescriber** — PEACH Research Lab, Northeastern University. CHI 2025. MIT License.
  https://github.com/PEACH-Research-Lab/Rescriber · https://arxiv.org/abs/2410.11876
  We studied its deployment model: openai/privacy-filter in an MV3 offscreen document, with chunking and
  merging of adjacent spans. ThaiGuard's TypeScript implementation was written from scratch. If code from
  Rescriber is ported later, keep its copyright notice here:

  > MIT License — Copyright (c) PEACH Research Lab. Permission is hereby granted, free of charge, to any person
  > obtaining a copy of this software … (full text in the Rescriber repository's LICENSE file).

- **LogosGuard** (550 Ventures, Inc.) — a proprietary commercial extension. We examined its public package
  only to understand the architecture. **None of its code is used in ThaiGuard.**

- **gitleaks** (MIT): the secret-pattern families in `src/detectors/rules/secrets.ts` follow its public rule
  categories. The patterns were written independently.
