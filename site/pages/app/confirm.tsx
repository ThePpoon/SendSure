import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useT } from '../../i18n';

/**
 * A proper confirmation dialog for actions that can't be taken back easily (replaces window.confirm: it is
 * styled, translated, keyboard- and screen-reader-friendly, and Escape or "Cancel" answers no).
 *   const confirm = useConfirm();   if (await confirm({ title, body, action, danger: true })) …
 */
export interface ConfirmOptions {
  title: string;
  body: ReactNode;
  /** The button that does it, named for the action ("Remove member"), never just "OK". */
  action: string;
  danger?: boolean;
}

type Ask = (o: ConfirmOptions) => Promise<boolean>;
const ConfirmContext = createContext<Ask>(async () => false);
export const useConfirm = () => useContext(ConfirmContext);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const t = useT();
  const [state, setState] = useState<{ o: ConfirmOptions; done: (v: boolean) => void } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const ask = useCallback<Ask>((o) => new Promise((done) => setState({ o, done })), []);

  useEffect(() => {
    if (state) dialog.current?.showModal();
    else dialog.current?.close();
  }, [state]);

  const answer = (v: boolean) => {
    state?.done(v);
    setState(null);
  };

  return (
    <ConfirmContext.Provider value={ask}>
      {children}
      <dialog ref={dialog} className="reauth confirm" aria-labelledby="confirm-title" aria-describedby="confirm-body" onCancel={(e) => (e.preventDefault(), answer(false))}>
        {state && (
          <div className="form one">
            <h2 id="confirm-title">{state.o.title}</h2>
            <div id="confirm-body">{state.o.body}</div>
            <div className="row">
              <button className="btn btn-ghost" type="button" autoFocus onClick={() => answer(false)}>
                {t('ยกเลิก', 'Cancel')}
              </button>
              <button className={`btn ${state.o.danger ? 'btn-danger' : 'btn-primary'}`} type="button" onClick={() => answer(true)}>
                {state.o.action}
              </button>
            </div>
          </div>
        )}
      </dialog>
    </ConfirmContext.Provider>
  );
}
