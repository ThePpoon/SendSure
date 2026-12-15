# AI check timing (before / after)

Measured with `scripts/perf-ml.mjs` on the real extension, the real model, the CPU (WASM) path, an 8-core laptop, headless Chromium,
fabricated text. "Wall time" is from pressing Enter (or paste / attach) to the review window. Raw numbers: `before.json`, `after.json`.
Reproduce: `npx wxt build --mode e2e && node scripts/perf-ml.mjs <label>` (needs `npm run eval:ml` once). Timing lines
(`[sendsure:perf]`, enable with `chrome.storage.local.perfDebug = true`) carry numbers only, never content (`src/perf.ts`, tested).

| Scenario | Before | After |
|---|---|---|
| first send, short (160c) | 1,869 ms | 879 ms |
| second send, short (160c) | 1,297 ms | 816 ms |
| send, 600 chars | 3,321 ms | 1,832 ms |
| send, 2000 chars | 3,324 ms — **"AI ตรวจไม่ทัน"** | 3,338 ms |
| typed 600c, pause 2s, Enter | 3,329 ms — **"AI ตรวจไม่ทัน"** | 36 ms |
| typed 2000c, pause 6s, Enter | 3,325 ms — **"AI ตรวจไม่ทัน"** | 59 ms |
| paste, 2000 chars | 3,339 ms | 3,867 ms |
| send, 8000 chars | 3,324 ms — **"AI ตรวจไม่ทัน"** | 12,933 ms |
| send, 20000 chars | 3,342 ms — **"AI ตรวจไม่ทัน"** | 31,700 ms |
| fresh page, first send 160c | 114 ms | 884 ms |
| PDF attach while a 6000c scan runs | no review window in 90 s | 2,393 ms |
| PDF attach (patient-th.pdf) | 280 ms | 2,853 ms |

## Causes found

1. **Inference time grows with the text** (~3.5 ms per character on one WASM thread: 1.2 s for 160 characters, 2.2 s for 600, ~7 s for 2000),
   and the wait was a fixed 3 s, so anything over ~800 characters ended in "AI ตรวจไม่ทัน".
2. **The model ran on one thread** because the offscreen page was not cross-origin isolated. The manifest now sets COOP/COEP for extension
   pages, ONNX Runtime uses up to 4 threads, and the same inference is ~2.7x faster (8 threads were no faster than 4).
3. **A scan blocked the whole offscreen page and kept running after the caller gave up.** Status checks and PDF reads waited behind it (a PDF
   attached during a long scan: no review window in 90 s), and a fresh page saw the model as "not ready" and silently skipped the AI layer.
   Scans are now cut into 1,500-character chunks, check for cancellation and let other messages run between chunks, PDF requests take priority, and
   the content script cancels a scan it stopped waiting for.
4. **Nothing was scanned before Enter.** Now typing that pauses (250 ms) pre-scans text up to 6,000 characters and caches the answer, so Enter
   finds it ready (59 ms for 2000 characters). The same text asked twice shares one scan.

The wait is estimated from the text length and from the speed this device measured (3-40 s), and the "กำลังตรวจก่อนส่ง…" pill shows while it waits. The
rule layers never wait for the model: they run first, synchronously (1-35 ms even for 20,000 characters).

## Not fixed / to know

- Very long texts still take a while: 8,000 characters ~13 s, 20,000 ~32 s (on 4 threads). The pill shows; the rules findings are not delayed.
  A machine with fewer cores, or without cross-origin isolation, is slower in proportion.
- A Worker for the model (so even one chunk never blocks the page) and WebGPU were not changed here; WebGPU is untested on this machine.
- An earlier probe with the model off showed no review window for 20,000 dense characters (880 findings); it did not reproduce (2.7 s), so no
  cause is claimed.
