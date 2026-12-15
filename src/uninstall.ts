import { DEFAULT_API_BASE } from './team/store';

/**
 * Where Chrome sends the person after SendSure is uninstalled (chrome.runtime.setUninstallURL): a page on our
 * site with an optional, anonymous feedback form. The address carries nothing: no version, no install id, no
 * licence, so opening it tells us nothing about who uninstalled. Setting it makes no network request.
 */
export const UNINSTALL_PATH = '/uninstall/';
export const uninstallUrl = (base = DEFAULT_API_BASE) => `${base}${UNINSTALL_PATH}`;
