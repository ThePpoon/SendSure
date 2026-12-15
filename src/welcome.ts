/** The welcome page opens once, on a first install: not on updates, browser restarts or reloads of the extension. */
export const shouldOpenWelcome = (reason: string): boolean => reason === 'install';

/** The page itself: its address inside the extension. */
export const WELCOME_PAGE = 'welcome.html';
