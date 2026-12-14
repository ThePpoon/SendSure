import { SITE, isPlaceholder } from '../../config';
import { useT } from '../../i18n';
import { Todo } from '../../ui';

const show = (v: string) => (isPlaceholder(v) ? <Todo>{v}</Todo> : v);

/** "Effective from …" line shared by the legal pages. */
export function LegalHeader() {
  const t = useT();
  return (
    <p className="meta-line">
      {t('มีผลตั้งแต่', 'Effective from')} {show(SITE.legalEffectiveDate)}
    </p>
  );
}

/** The seller / data controller, from site/config.ts. */
export function Seller() {
  const t = useT();
  const s = SITE.seller;
  return (
    <div className="callout">
      <p>
        <b>{show(t(s.legalNameTh, s.legalNameEn))}</b>
        <br />
        {show(t(s.addressTh, s.addressEn))}
        <br />
        {t('เลขประจำตัวผู้เสียภาษี', 'Tax ID')} {show(s.taxId)}
        <br />
        {t('อีเมล', 'Email')} <a href={`mailto:${SITE.contactEmail}`}>{SITE.contactEmail}</a>
      </p>
    </div>
  );
}
