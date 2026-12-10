import type { SiteAdapter } from './adapter';

/** ChatGPT (primary target). Composer is a ProseMirror contenteditable with id prompt-textarea. */
export const chatgpt: SiteAdapter = {
  id: 'chatgpt',
  name: 'ChatGPT',
  matches: (h) => h === 'chatgpt.com' || h === 'chat.openai.com',
  composerSelectors: ['#prompt-textarea[contenteditable="true"]', '#prompt-textarea', 'textarea[data-testid="prompt-textarea"]'],
  sendButtonSelectors: ['button[data-testid="send-button"]', '#composer-submit-button', 'button[aria-label="Send prompt"]', 'button[aria-label*="Send"]'],
  messageSelectors: ['[data-message-author-role]'],
  userMessageSelectors: ['[data-message-author-role="user"]'],
  conversationId: (u) => /\/c\/([\w-]+)/.exec(u.pathname)?.[1] ?? null,
};

/** Claude — best effort, verify selectors on the day. */
export const claude: SiteAdapter = {
  id: 'claude',
  name: 'Claude',
  matches: (h) => h === 'claude.ai',
  composerSelectors: ['div.ProseMirror[contenteditable="true"]', '[contenteditable="true"][role="textbox"]'],
  sendButtonSelectors: ['button[aria-label="Send message"]', 'button[aria-label*="Send"]'],
  messageSelectors: ['[data-testid="user-message"]', '.font-claude-response', '.font-claude-message', '[data-is-streaming]'],
  userMessageSelectors: ['[data-testid="user-message"]'],
  conversationId: (u) => /\/chat\/([\w-]+)/.exec(u.pathname)?.[1] ?? null,
};

/** Gemini — best effort, verify selectors on the day. Composer is a Quill editor. */
export const gemini: SiteAdapter = {
  id: 'gemini',
  name: 'Gemini',
  matches: (h) => h === 'gemini.google.com',
  composerSelectors: ['rich-textarea .ql-editor[contenteditable="true"]', '.ql-editor[contenteditable="true"]'],
  sendButtonSelectors: ['button.send-button', 'button[aria-label="Send message"]', 'button[aria-label*="Send"]'],
  messageSelectors: ['user-query', 'message-content', 'model-response'],
  userMessageSelectors: ['user-query'],
  conversationId: (u) => /\/app\/([\w-]+)/.exec(u.pathname)?.[1] ?? null,
};

export const SITES = [chatgpt, claude, gemini];

export function adapterFor(host: string): SiteAdapter | null {
  return SITES.find((s) => s.matches(host)) ?? null;
}
