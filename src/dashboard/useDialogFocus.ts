import { useEffect, useRef } from 'react';

const dialogs: HTMLDivElement[] = [];

/** Keep keyboard navigation in the topmost dialog, including open Shadow DOM controls. */
export function useDialogFocus(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open || !ref.current) return;
    const dialog = ref.current;
    dialogs.push(dialog);
    const previous = document.activeElement;
    const selector = 'button:not(:disabled), a[href], input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [tabindex="0"]';
    const collect = (root: ParentNode): HTMLElement[] => Array.from(root.querySelectorAll<HTMLElement>('*')).flatMap((element) => [
      ...(element.matches(selector) ? [element] : []),
      ...(element.shadowRoot ? collect(element.shadowRoot) : []),
    ]);
    const focusable = () => [
      ...collect(dialog),
      ...Array.from(document.querySelectorAll<HTMLElement>('[data-guided-tour]')).flatMap((tour) => Array.from(tour.querySelectorAll<HTMLElement>(selector))),
    ].filter((element) => element.getClientRects().length > 0);
    (focusable()[0] ?? dialog).focus();

    const onKey = (event: KeyboardEvent) => {
      if (dialogs[dialogs.length - 1] !== dialog) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        closeRef.current();
      }
      if (event.key !== 'Tab') return;
      const elements = focusable();
      const first = elements[0] ?? dialog;
      const last = elements[elements.length - 1] ?? dialog;
      let current = document.activeElement;
      while (current?.shadowRoot?.activeElement) current = current.shadowRoot.activeElement;
      if (!elements.includes(current as HTMLElement) || (event.shiftKey ? current === first : current === last)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      dialogs.splice(dialogs.indexOf(dialog), 1);
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, [open]);

  return ref;
}
