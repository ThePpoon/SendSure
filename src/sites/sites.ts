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

export const SITES = [chatgpt, claude, gemini, facebook, instagram, messenger];

export function adapterFor(host: string): SiteAdapter | null {
  return SITES.find((s) => s.matches(host)) ?? null;
}
