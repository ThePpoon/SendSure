import darkSvg from '../../assets/brand/logo.svg?raw';
import lightSvg from '../../assets/brand/logo-light.svg?raw';
import wordDarkSvg from '../../assets/brand/wordmark.svg?raw';
import wordLightSvg from '../../assets/brand/wordmark-light.svg?raw';

/**
 * SendSure brand (assets/brand, traced by scripts/trace-logo.mjs). `light` is the variant for dark grounds
 * (popup hero, toasts). The SVGs are our own static files, so injecting them as markup is safe.
 */

/** The S-arrow mark alone: small spots (review panel, toasts, icons). */
export function Logo({ size = 20, light = false }: { size?: number; light?: boolean }) {
  const svg = (light ? lightSvg : darkSvg).replace('<svg', `<svg width="${size}" height="${size}" aria-hidden="true" focusable="false"`);
  return <span className="tg-logo" style={{ display: 'inline-flex', width: size, height: size, flex: 'none' }} dangerouslySetInnerHTML={{ __html: svg }} />;
}

/** The full "SendSure." wordmark: headers. */
export function Wordmark({ height = 28, light = false }: { height?: number; light?: boolean }) {
  const svg = (light ? wordLightSvg : wordDarkSvg).replace('<svg', `<svg height="${height}" style="width:auto;display:block" focusable="false"`);
  return <span className="tg-wordmark" role="img" aria-label="SendSure" style={{ display: 'inline-flex', height, flex: 'none' }} dangerouslySetInnerHTML={{ __html: svg }} />;
}
