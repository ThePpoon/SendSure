import type { ComponentType } from 'react';
import { POSTS, postPath } from './blog/posts';
import type { Lang } from './i18n';

/**
 * Every public page. Each one is pre-rendered to static HTML in both languages (site/prerender.ts) and
 * listed in sitemap.xml; the client loads only the code of the page it is on, then hydrates it.
 */
export interface Meta {
  title: string;
  description: string;
}

export interface Route {
  path: string;
  meta: Record<Lang, Meta>;
  load: () => Promise<{ default: ComponentType }>;
  /** Sitemap hints. */
  priority?: number;
  /** Not for search engines: noindex, left out of sitemap.xml (the console). */
  noindex?: boolean;
}

export const ROUTES: Route[] = [
  {
    path: '/',
    priority: 1,
    meta: {
      th: {
        title: 'SendSure — ปิดข้อมูลส่วนตัวก่อนถึง AI',
        description:
          'SendSure ปิดเลขบัตรประชาชน ชื่อ เบอร์โทร และที่อยู่ ก่อนข้อความหรือไฟล์ถึง ChatGPT, Claude และ Gemini ตรวจในเครื่องทั้งหมด ฟรีสำหรับทุกคน ไม่ต้องสมัคร',
      },
      en: {
        title: 'SendSure — Hide personal data before it reaches AI',
        description:
          'SendSure hides Thai ID numbers, names, phone numbers and addresses before your messages and files reach ChatGPT, Claude or Gemini. Runs entirely in your browser. Free, no sign-up.',
      },
    },
    load: () => import('./pages/Home'),
  },
  {
    path: '/pricing/',
    priority: 0.9,
    meta: {
      th: { title: 'ราคา — SendSure', description: 'ใช้ฟรีสำหรับทุกคนโดยไม่ต้องสมัคร แผน Team เพิ่มคอนโซลกลางสำหรับกฎขององค์กร และ Enterprise สำหรับองค์กรขนาดใหญ่' },
      en: { title: 'Pricing — SendSure', description: 'Free for everyone, no sign-up. Team adds a central console for organisation rules; Enterprise adds deployment help, quotes and support.' },
    },
    load: () => import('./pages/Pricing'),
  },
  {
    path: '/business/',
    priority: 0.9,
    meta: {
      th: { title: 'สำหรับองค์กร — SendSure', description: 'ให้ทีมใช้ AI ได้โดยข้อมูลลูกค้า ผู้ป่วย และพนักงานไม่หลุดออกไป ตรวจในเครื่องของพนักงาน ไม่ต้องส่งข้อมูลผ่าน server ของใคร' },
      en: { title: 'For business — SendSure', description: 'Let your team use AI without customer, patient or staff data leaving. Checked on each employee’s device; nothing passes through anyone’s server.' },
    },
    load: () => import('./pages/Business'),
  },
  {
    path: '/security/',
    priority: 0.8,
    meta: {
      th: { title: 'ความปลอดภัยและความเป็นส่วนตัว — SendSure', description: 'SendSure ป้องกันอะไร ไม่ป้องกันอะไร ช่องโหว่ที่ตรวจพบและสถานะการแก้ไข และวิธีแจ้งช่องโหว่' },
      en: { title: 'Security & privacy — SendSure', description: 'What SendSure protects against and what it doesn’t, the issues we found and how each was fixed, and how to report a vulnerability.' },
    },
    load: () => import('./pages/Security'),
  },
  {
    path: '/docs/',
    priority: 0.7,
    meta: {
      th: { title: 'คู่มือ — SendSure', description: 'คู่มือการติดตั้ง การใช้งาน และการตั้งค่ากฎขององค์กรผ่าน Chrome policy' },
      en: { title: 'Docs — SendSure', description: 'Install guide, how to use SendSure, and the admin guide for rolling out organisation rules with Chrome policy.' },
    },
    load: () => import('./pages/docs/DocsIndex'),
  },
  {
    path: '/docs/install/',
    priority: 0.7,
    meta: {
      th: { title: 'ติดตั้ง — คู่มือ SendSure', description: 'ติดตั้ง SendSure บน Google Chrome และตรวจว่าทำงานบนเว็บ AI ที่คุณใช้' },
      en: { title: 'Install — SendSure docs', description: 'Install SendSure in Google Chrome and check that it works on the AI sites you use.' },
    },
    load: () => import('./pages/docs/Install'),
  },
  {
    path: '/docs/usage/',
    priority: 0.7,
    meta: {
      th: { title: 'วิธีใช้ — คู่มือ SendSure', description: 'การพิมพ์ วาง ส่ง แนบไฟล์ ดูค่าจริงในคำตอบ ใช้บน Facebook และ Instagram และการตั้งค่าโมเดล AI' },
      en: { title: 'Using SendSure — docs', description: 'Typing, pasting, sending, attaching files, seeing real values in replies, Facebook and Instagram, and the optional AI model.' },
    },
    load: () => import('./pages/docs/Usage'),
  },
  {
    path: '/docs/admin/',
    priority: 0.7,
    meta: {
      th: { title: 'คู่มือผู้ดูแลระบบ — SendSure', description: 'เพิ่มกฎขององค์กร และแจกให้ทั้งองค์กรผ่าน Chrome enterprise policy (Google Admin, Windows, macOS, Linux)' },
      en: { title: 'Admin guide — SendSure docs', description: 'Write organisation rules and roll them out to everyone with Chrome enterprise policy (Google Admin, Windows, macOS, Linux).' },
    },
    load: () => import('./pages/docs/Admin'),
  },
  {
    path: '/uninstall/',
    noindex: true,
    meta: {
      th: { title: 'เสียดายที่คุณไป — SendSure', description: 'ถอนการติดตั้ง SendSure แล้ว บอกเหตุผลให้เราได้ถ้าต้องการ ไม่ระบุตัวตน' },
      en: { title: 'Sorry to see you go — SendSure', description: 'SendSure was uninstalled. Tell us why if you like: anonymous and optional.' },
    },
    load: () => import('./pages/Uninstall'),
  },
  {
    path: '/sites/',
    priority: 0.7,
    meta: {
      th: { title: 'เว็บไซต์ที่รองรับ — SendSure', description: 'SendSure ใช้ได้กับ ChatGPT, Claude, Gemini, Facebook, Instagram และ Messenger หรือไม่ พร้อมสถานะและวันที่ตรวจล่าสุด' },
      en: { title: 'Supported sites — SendSure', description: 'Whether SendSure works on ChatGPT, Claude, Gemini, Facebook, Instagram and Messenger, with the status and date of the last check.' },
    },
    load: () => import('./pages/Sites'),
  },
  {
    path: '/templates/',
    priority: 0.7,
    meta: {
      th: { title: 'แม่แบบกฎสำหรับองค์กรไทย — SendSure', description: 'แม่แบบกฎสำหรับโรงพยาบาล ธนาคาร โรงเรียน ฝ่ายบุคคล สำนักงานกฎหมาย และหน่วยงานราชการ ดูตัวอย่างว่ากฎปิดข้อมูลอะไรบ้าง' },
      en: { title: 'Rule templates for Thai organisations — SendSure', description: 'Starter rules for hospitals, banks, schools, HR, law firms and government agencies. Preview exactly what each rule hides.' },
    },
    load: () => import('./pages/Templates'),
  },
  {
    path: '/changelog/',
    priority: 0.5,
    meta: {
      th: { title: 'มีอะไรใหม่ — SendSure', description: 'บันทึกการเปลี่ยนแปลงของ SendSure ในแต่ละรุ่น' },
      en: { title: 'Changelog — SendSure', description: 'What changed in each SendSure release: new features, security improvements and fixes, newest first.' },
    },
    load: () => import('./pages/Changelog'),
  },
  {
    path: '/contact/',
    priority: 0.6,
    meta: {
      th: { title: 'ติดต่อเรา / ขอเดโม — SendSure', description: 'ขอเดโมสำหรับองค์กร สอบถามแผน Team หรือ Enterprise หรือติดต่อทีม SendSure' },
      en: { title: 'Contact / request a demo — SendSure', description: 'Request a demo for your organisation, ask about Team or Enterprise, or get in touch with the SendSure team.' },
    },
    load: () => import('./pages/Contact'),
  },
  {
    path: '/legal/privacy/',
    priority: 0.4,
    meta: {
      th: { title: 'นโยบายความเป็นส่วนตัว — SendSure', description: 'SendSure เก็บ ใช้ และไม่เก็บข้อมูลอะไรบ้าง ตาม พ.ร.บ. คุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562' },
      en: { title: 'Privacy policy — SendSure', description: 'What SendSure collects, uses and never collects, under Thailand’s Personal Data Protection Act B.E. 2562 (PDPA).' },
    },
    load: () => import('./pages/legal/PrivacyPolicy'),
  },
  {
    path: '/legal/terms/',
    priority: 0.3,
    meta: {
      th: { title: 'ข้อตกลงการใช้งาน — SendSure', description: 'ข้อตกลงการใช้งาน SendSure ทั้งแบบใช้ฟรีและแผนที่ชำระเงิน' },
      en: { title: 'Terms of service — SendSure', description: 'The terms for using SendSure, free and paid.' },
    },
    load: () => import('./pages/legal/Terms'),
  },
  {
    path: '/legal/refund/',
    priority: 0.3,
    meta: {
      th: { title: 'นโยบายการคืนเงิน — SendSure', description: 'การยกเลิก การคืนเงิน และการเปลี่ยนจำนวนผู้ใช้ของแผน Team และ Enterprise' },
      en: { title: 'Refund policy — SendSure', description: 'Cancellations, refunds and seat changes for Team and Enterprise plans.' },
    },
    load: () => import('./pages/legal/Refund'),
  },
  {
    path: '/app/',
    noindex: true,
    meta: {
      th: { title: 'คอนโซล — SendSure', description: 'คอนโซลสำหรับผู้ดูแลแผน Team และ Enterprise' },
      en: { title: 'Console — SendSure', description: 'The console for Team and Enterprise admins.' },
    },
    load: () => import('./pages/app/Console'),
  },
  {
    path: '/blog/',
    priority: 0.7,
    meta: {
      th: { title: 'บล็อก: ใช้ AI อย่างปลอดภัยและเรื่อง PDPA — SendSure', description: 'บทความสั้นเรื่อง PDPA การใช้ AI ที่ทำงาน และสิ่งที่ไม่ควรวางลงแชตบอต พร้อมตัวอย่างสมมติ' },
      en: { title: 'Blog: using AI safely and the PDPA — SendSure', description: 'Short articles on the PDPA, using AI at work, and what not to paste into a chatbot, with fabricated examples.' },
    },
    load: () => import('./pages/Blog'),
  },
  ...POSTS.map(
    (p): Route => ({
      path: postPath(p.slug),
      priority: 0.6,
      meta: { th: { title: `${p.th.title} — SendSure`, description: p.th.summary }, en: { title: `${p.en.title} — SendSure`, description: p.en.summary } },
      load: () => import('./pages/BlogPost'),
    }),
  ),
];

export const NOT_FOUND: Omit<Route, 'path'> = {
  meta: {
    th: { title: 'ไม่พบหน้านี้ — SendSure', description: 'ไม่พบหน้าที่คุณต้องการ' },
    en: { title: 'Page not found — SendSure', description: 'This page doesn’t exist.' },
  },
  load: () => import('./pages/NotFound'),
};

export const findRoute = (path: string) => ROUTES.find((r) => r.path === path);
