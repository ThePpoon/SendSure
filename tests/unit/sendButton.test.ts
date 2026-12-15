import { describe, expect, it } from 'vitest';
import { looksLikeSend, SUBMIT_WORDS } from '../../src/sites/send';

describe('labels that say "send" (the DOM side is covered by tests/e2e/send-button.spec.ts)', () => {
  it('recognises Thai and English send labels, so a Thai browser UI is covered', () => {
    for (const label of ['ส่งพรอมต์', 'ส่งข้อความ', 'ส่ง', 'ถาม', 'Send message', 'Send prompt', 'Submit', 'Ask', 'ยืนยัน', 'ค้นหา', ' ส่ง  ']) expect(looksLikeSend(label), label).toBe(true);
  });

  it('does not take the microphone, attach, model or save buttons for send', () => {
    for (const label of ['เริ่มการสนทนาด้วยเสียง', 'Start voice mode', 'แนบไฟล์', 'Attach files', 'Choose model', 'Save draft', 'Share', 'Comment', 'เปิดโมเดล', 'GPT-5', '+', '']) expect(looksLikeSend(label), label).toBe(false);
  });

  it('the broader submit words (edit forms, social comment boxes) still include save, post, share and comment', () => {
    for (const label of ['Save', 'Post', 'Share', 'Comment', 'บันทึก', 'โพสต์', 'แชร์', 'ส่ง']) expect(SUBMIT_WORDS.test(label), label).toBe(true);
  });
});
