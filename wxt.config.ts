import react from '@vitejs/plugin-react';
import { defineConfig } from 'wxt';

// https://wxt.dev/api/config.html
export default defineConfig({
  vite: () => ({ plugins: [react()] }),
  // Chrome 137+ ignores --load-extension in branded builds, so we don't auto-launch a browser.
  // Load .output/chrome-mv3-dev via chrome://extensions → "Load unpacked" (HMR still works).
  webExt: { disabled: true },
  manifest: {
    name: 'SendSure — AI Privacy Shield',
    description:
      'ปิดบังข้อมูลส่วนตัว (ไทย/อังกฤษ) ก่อนส่งเข้า ChatGPT, Claude, Gemini และก่อนโพสต์บน Facebook, Instagram — ทำงานในเครื่องทั้งหมด',
    // alarms: the Team plan's periodic rule sync (src/team). No permission warning.
    // contextMenus: the right-click "check selected text" item. No install warning.
    permissions: ['storage', 'offscreen', 'alarms', 'contextMenus'],
    host_permissions: [
      'https://chatgpt.com/*',
      'https://chat.openai.com/*',
      'https://claude.ai/*',
      'https://gemini.google.com/*',
      // Copilot, Perplexity, DeepSeek: mock-tested only, see src/sites/sites.ts
      'https://copilot.microsoft.com/*',
      'https://www.perplexity.ai/*',
      'https://perplexity.ai/*',
      'https://chat.deepseek.com/*',
      // social sites: checked before posting (src/sites/sites.ts, kind 'social')
      'https://www.facebook.com/*',
      'https://web.facebook.com/*',
      'https://m.facebook.com/*',
      'https://www.instagram.com/*',
      'https://www.messenger.com/*',
      // model weights are downloaded once from Hugging Face, then cached
      'https://huggingface.co/*',
      'https://*.huggingface.co/*',
      'https://*.hf.co/*',
    ],
    content_security_policy: {
      // ONNX Runtime Web needs WebAssembly compilation; all scripts stay local.
      extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self'",
    },
    // Cross-origin isolation for the extension's own pages (the offscreen document runs the model): it makes
    // SharedArrayBuffer available, so ONNX Runtime can use several WASM threads instead of one. Content scripts
    // and the websites are not affected: this applies to chrome-extension:// pages only.
    cross_origin_embedder_policy: { value: 'require-corp' },
    cross_origin_opener_policy: { value: 'same-origin' },
    action: { default_title: 'SendSure' },
    // Pause / resume from the keyboard: 10 minutes, press again to resume. Changeable at chrome://extensions/shortcuts.
    commands: {
      'toggle-protection': {
        suggested_key: { default: 'Alt+Shift+S', mac: 'Alt+Shift+S' },
        description: 'Pause SendSure for 10 minutes, or resume',
      },
    },
    // Organisation rules and the Team licence pushed by Chrome enterprise policy (chrome.storage.managed). See README, "องค์กร".
    storage: { managed_schema: 'managed_schema.json' },
    // UI fonts (Inter Tight + Anuphan) for the overlay, served from the extension instead of the network.
    web_accessible_resources: [
      {
        resources: ['fonts/*.woff2'],
        matches: ['https://chatgpt.com/*', 'https://chat.openai.com/*', 'https://claude.ai/*', 'https://gemini.google.com/*', 'https://copilot.microsoft.com/*', 'https://www.perplexity.ai/*', 'https://perplexity.ai/*', 'https://chat.deepseek.com/*', 'https://www.facebook.com/*', 'https://web.facebook.com/*', 'https://m.facebook.com/*', 'https://www.instagram.com/*', 'https://www.messenger.com/*'],
        use_dynamic_url: true,
      },
    ],
  },
});
