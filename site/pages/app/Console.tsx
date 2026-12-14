import { useEffect, useState, type ComponentType } from 'react';
import { useT } from '../../i18n';
import { Footer, Nav } from '../../ui';

/**
 * /app/ — the customer console for Team and Enterprise admins. Pre-rendered only as an empty shell
 * (noindex); the app itself, with the Supabase client, loads in the browser after hydration so the
 * public pages never carry it. Individuals never need it: SendSure works without an account.
 */
export default function Console() {
  const t = useT();
  const [App, setApp] = useState<ComponentType | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    import('./ConsoleApp').then(
      (m) => setApp(() => m.default),
      () => setFailed(true),
    );
  }, []);

  return (
    <>
      <Nav />
      <main id="main" className="page console">
        <div className="wrap">
          {App ? (
            <App />
          ) : (
            <p className="console-loading">
              {failed ? t('โหลดคอนโซลไม่สำเร็จ ลองรีเฟรชหน้านี้', 'The console didn’t load. Try refreshing the page.') : t('กำลังโหลดคอนโซล…', 'Loading the console…')}
            </p>
          )}
          <noscript>
            <p>{t('คอนโซลต้องใช้ JavaScript', 'The console needs JavaScript.')}</p>
          </noscript>
        </div>
      </main>
      <Footer />
    </>
  );
}
