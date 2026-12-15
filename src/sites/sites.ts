import type { SiteAdapter } from './adapter';

/** ChatGPT (primary target). Composer is a ProseMirror contenteditable with id prompt-textarea. */
export const chatgpt: SiteAdapter = {
  id: 'chatgpt',
  name: 'ChatGPT',
  kind: 'ai',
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
  kind: 'ai',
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
  kind: 'ai',
  matches: (h) => h === 'gemini.google.com',
  composerSelectors: ['rich-textarea .ql-editor[contenteditable="true"]', '.ql-editor[contenteditable="true"]'],
  sendButtonSelectors: ['button.send-button', 'button[aria-label="Send message"]', 'button[aria-label*="Send"]'],
  messageSelectors: ['user-query', 'message-content', 'model-response'],
  userMessageSelectors: ['user-query'],
  conversationId: (u) => /\/app\/([\w-]+)/.exec(u.pathname)?.[1] ?? null,
};

/*
 * Microsoft Copilot, Perplexity and DeepSeek. Written from what these sites are known to render, and tested on mock pages
 * with the same kind of editor (a plain textarea, or a contenteditable); NOT yet checked on the live sites, which change
 * often: press "Test" in the popup on each real page. Each list has several selectors, the most stable first, and the
 * prompt box is also found by focus, so a changed class name alone does not switch the site off.
 */
export const copilot: SiteAdapter = {
  id: 'copilot',
  name: 'Microsoft Copilot',
  kind: 'ai',
  matches: (h) => h === 'copilot.microsoft.com',
  composerSelectors: ['textarea#userInput', 'textarea[data-testid="composer-input"]', 'textarea[placeholder*="Copilot"]', 'textarea[placeholder*="Message"]'],
  sendButtonSelectors: ['button[data-testid="submit-button"]', 'button[aria-label="Submit message"]', 'button[aria-label*="Send"]'],
  messageSelectors: ['[data-content="user-message"]', '[data-content="ai-message"]'],
  userMessageSelectors: ['[data-content="user-message"]'],
  conversationId: (u) => /\/chats\/([\w-]+)/.exec(u.pathname)?.[1] ?? null,
};

export const perplexity: SiteAdapter = {
  id: 'perplexity',
  name: 'Perplexity',
  kind: 'ai',
  matches: (h) => h === 'perplexity.ai' || h === 'www.perplexity.ai',
  composerSelectors: ['#ask-input', 'div[contenteditable="true"][role="textbox"]', 'textarea[placeholder*="Ask"]', 'textarea'],
  sendButtonSelectors: ['button[aria-label="Submit"]', 'button[data-testid="submit-button"]', 'button[aria-label*="Send"]'],
  messageSelectors: ['[id^="markdown-content"]', '[data-testid="user-message"]', '.prose'],
  userMessageSelectors: ['[data-testid="user-message"]'],
  conversationId: (u) => /\/search\/([\w-]+)/.exec(u.pathname)?.[1] ?? null,
};

export const deepseek: SiteAdapter = {
  id: 'deepseek',
  name: 'DeepSeek',
  kind: 'ai',
  matches: (h) => h === 'chat.deepseek.com',
  composerSelectors: ['textarea#chat-input', 'textarea[placeholder*="DeepSeek"]', 'textarea[placeholder*="Message"]', 'textarea'],
  sendButtonSelectors: ['div[role="button"][aria-label*="Send"]', '[data-testid*="send"]', 'button[aria-label*="Send"]'],
  messageSelectors: ['.ds-markdown', '[data-testid="user-message"]'],
  userMessageSelectors: ['[data-testid="user-message"]'],
  conversationId: (u) => /\/a\/chat\/s\/([\w-]+)/.exec(u.pathname)?.[1] ?? null,
};

/*
 * Social sites. Facebook, Instagram and Messenger use Lexical editors (contenteditable, role="textbox") in
 * many places at once: posts, comments, chats. There is no single main composer and their class names
 * are generated, so nothing here relies on classes: any box the user types in is checked when they press
 * Enter or a Post/Send/Comment button next to it (found by its label, see SUBMIT_WORDS).
 */
const SOCIAL_BOX = ['[contenteditable="true"][role="textbox"]', 'textarea'];

export const facebook: SiteAdapter = {
  id: 'facebook',
  name: 'Facebook',
  kind: 'social',
  matches: (h) => h === 'facebook.com' || h.endsWith('.facebook.com'),
  composerSelectors: [],
  sendButtonSelectors: [],
  messageSelectors: [],
  userMessageSelectors: [],
  conversationId: (u) => u.pathname.split('/').filter(Boolean)[0] ?? null,
  fallbackComposerSelectors: SOCIAL_BOX,
};

export const instagram: SiteAdapter = {
  id: 'instagram',
  name: 'Instagram',
  kind: 'social',
  matches: (h) => h === 'instagram.com' || h.endsWith('.instagram.com'),
  composerSelectors: [],
  sendButtonSelectors: [],
  messageSelectors: [],
  userMessageSelectors: [],
  conversationId: (u) => u.pathname.split('/').filter(Boolean).slice(0, 3).join('/') || null,
  fallbackComposerSelectors: SOCIAL_BOX,
};

export const messenger: SiteAdapter = {
  ...facebook,
  id: 'messenger',
  name: 'Messenger',
  matches: (h) => h === 'messenger.com' || h.endsWith('.messenger.com'),
  conversationId: (u) => /\/t\/([\w.-]+)/.exec(u.pathname)?.[1] ?? null,
};

export const SITES = [chatgpt, claude, gemini, copilot, perplexity, deepseek, facebook, instagram, messenger];

export function adapterFor(host: string): SiteAdapter | null {
  return SITES.find((s) => s.matches(host)) ?? null;
}
