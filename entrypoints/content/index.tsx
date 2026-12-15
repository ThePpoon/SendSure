import ReactDOM from 'react-dom/client';
import { Controller } from '../../src/content/controller';
import { adapterFor } from '../../src/sites/sites';
import { ensureFonts } from '../../src/ui/fonts';
import { Overlay } from '../../src/ui/Overlay';
import '../../src/ui/overlay.css';

export default defineContentScript({
  matches: ['https://chatgpt.com/*', 'https://chat.openai.com/*', 'https://claude.ai/*', 'https://gemini.google.com/*', 'https://copilot.microsoft.com/*', 'https://www.perplexity.ai/*', 'https://perplexity.ai/*', 'https://chat.deepseek.com/*', 'https://www.facebook.com/*', 'https://web.facebook.com/*', 'https://m.facebook.com/*', 'https://www.instagram.com/*', 'https://www.messenger.com/*'],
  runAt: 'document_idle',
  cssInjectionMode: 'ui',
  async main(ctx) {
    const site = adapterFor(location.hostname);
    if (!site) return;

    ensureFonts();
    const overlay = await createShadowRootUi(ctx, {
      name: 'thaiguard-ui',
      // Closed: the page's scripts cannot read the review panel or the real-value tooltip, nor click in it.
      // The E2E build (wxt build --mode e2e) opens it so Playwright can reach inside.
      mode: import.meta.env.MODE === 'e2e' ? 'open' : 'closed',
      position: 'inline',
      anchor: 'body',
      append: 'last',
      onMount(container) {
        const root = ReactDOM.createRoot(container);
        root.render(<Overlay />);
        return root;
      },
      onRemove(root) {
        root?.unmount();
      },
    });
    // The overlay appears only once the controller is listening, so its presence means "protected".
    await new Controller(site).start();
    overlay.mount();
  },
});
