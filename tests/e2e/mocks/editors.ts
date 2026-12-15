/**
 * Mock chat pages built on the real editor libraries the sites use: ProseMirror (ChatGPT, Claude) and Quill
 * (Gemini). Bundled by esbuild in sites.spec.ts and served on the real hostnames.
 *
 * What matters: "send" reads the editor's own state (ProseMirror doc / Quill delta), not the DOM — exactly
 * like the real sites. If ThaiGuard's rewrite only changed the DOM, the original text would be sent and
 * the tests would catch it.
 */
import { EditorState } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { schema } from 'prosemirror-schema-basic';
import { keymap } from 'prosemirror-keymap';
import { baseKeymap, splitBlock } from 'prosemirror-commands';
import Quill from 'quill/core';
import { $getRoot, COMMAND_PRIORITY_HIGH, createEditor, KEY_ENTER_COMMAND } from 'lexical';
import { registerPlainText } from '@lexical/plain-text';

type Site = 'chatgpt' | 'claude' | 'gemini' | 'copilot' | 'perplexity' | 'deepseek' | 'facebook' | 'instagram';

declare global {
  interface Window {
    __sent: string[];
    __editorText: () => string;
  }
}

const thread = () => document.getElementById('thread')!;

function addMessages(site: Site, text: string) {
  if (site === 'facebook' || site === 'instagram') {
    // People read it: no AI reply.
    const post = document.createElement('div');
    post.className = 'posted';
    post.textContent = text;
    thread().appendChild(post);
    return;
  }
  const user = document.createElement(site === 'gemini' ? 'user-query' : 'div');
  if (site === 'chatgpt') user.dataset.messageAuthorRole = 'user';
  if (site === 'claude' || site === 'perplexity' || site === 'deepseek') user.dataset.testid = 'user-message';
  if (site === 'copilot') user.dataset.content = 'user-message';
  user.textContent = text;
  thread().appendChild(user);
  // The "model" echoes what it received, so placeholders show up in the reply.
  setTimeout(() => {
    let bot: HTMLElement;
    if (site === 'gemini') {
      bot = document.createElement('model-response');
      const content = document.createElement('message-content');
      content.textContent = 'รับทราบ: ' + text;
      bot.appendChild(content);
    } else {
      bot = document.createElement('div');
      if (site === 'chatgpt') bot.dataset.messageAuthorRole = 'assistant';
      else if (site === 'copilot') bot.dataset.content = 'ai-message';
      else if (site === 'perplexity') bot.id = 'markdown-content-1';
      else if (site === 'deepseek') bot.className = 'ds-markdown';
      else bot.className = 'font-claude-response';
      bot.textContent = 'รับทราบ: ' + text;
    }
    thread().appendChild(bot);
  }, 50);
}

function proseMirror(site: 'chatgpt' | 'claude') {
  const mount = document.getElementById('editor')!;
  let view: EditorView;
  const text = () => view.state.doc.textBetween(0, view.state.doc.content.size, '\n', '\n').trim();
  const send = () => {
    const t = text();
    if (!t) return false;
    window.__sent.push(t);
    view.dispatch(view.state.tr.delete(0, view.state.doc.content.size));
    addMessages(site, t);
    return true;
  };
  view = new EditorView(mount, {
    state: EditorState.create({
      schema,
      plugins: [keymap({ Enter: () => (send(), true), 'Shift-Enter': splitBlock }), keymap(baseKeymap)],
    }),
    attributes: site === 'chatgpt' ? { id: 'prompt-textarea' } : { role: 'textbox' },
  });
  window.__editorText = text;
  document.getElementById('send')!.addEventListener('click', send);
}

function quill() {
  const q = new Quill('#editor', {
    modules: {
      keyboard: {
        bindings: {
          send: { key: 'Enter', shiftKey: false, handler: () => (send(), false) },
        },
      },
    },
  });
  const text = () => q.getText().trim();
  const send = () => {
    const t = text();
    if (!t) return;
    window.__sent.push(t);
    q.setText('');
    addMessages('gemini', t);
  };
  window.__editorText = text;
  document.getElementById('send')!.addEventListener('click', send);
}

/**
 * Lexical, as Facebook and Instagram use it: a contenteditable role="textbox", plain text, Enter submits
 * (comments, chats) and so does the Post/Send button next to it. Sending reads Lexical's own state.
 */
function lexical(site: 'facebook' | 'instagram' | 'perplexity') {
  const root = (document.getElementById('editor') ?? document.querySelector('[contenteditable="true"]')) as HTMLElement;
  const editor = createEditor({ namespace: 'mock', onError: (e) => console.error(e) });
  editor.setRootElement(root);
  registerPlainText(editor);
  const text = () => editor.getEditorState().read(() => $getRoot().getTextContent()).trim();
  const send = () => {
    const t = text();
    if (!t) return;
    window.__sent.push(t);
    editor.update(() => $getRoot().clear());
    addMessages(site, t);
  };
  editor.registerCommand(
    KEY_ENTER_COMMAND,
    (e: KeyboardEvent | null) => {
      if (e?.shiftKey) return false;
      e?.preventDefault();
      send();
      return true;
    },
    COMMAND_PRIORITY_HIGH,
  );
  window.__editorText = text;
  document.getElementById('send')!.addEventListener('click', send);
}

/**
 * A plain <textarea> driven like a React app drives it: the app keeps its own state, updated only by input events, and
 * sends that state, not the element's value. A rewrite that set `.value` without an input event would leak here.
 */
function textareaApp(site: 'copilot' | 'deepseek') {
  const ta = document.querySelector('textarea') as HTMLTextAreaElement;
  let state = '';
  ta.addEventListener('input', () => (state = ta.value));
  const text = () => state.trim();
  const send = () => {
    const t = text();
    if (!t) return;
    window.__sent.push(t);
    state = '';
    ta.value = '';
    addMessages(site, t);
  };
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  });
  window.__editorText = text;
  document.getElementById('send')!.addEventListener('click', send);
}

export function setup(site: Site) {
  window.__sent = [];
  if (site === 'gemini') quill();
  else if (site === 'facebook' || site === 'instagram' || site === 'perplexity') lexical(site);
  else if (site === 'copilot' || site === 'deepseek') textareaApp(site);
  else proseMirror(site);
}
