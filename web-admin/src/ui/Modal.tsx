import { X } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useId, useRef, type PropsWithChildren, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button } from './controls';
import { useConfirm } from './Confirm';

const CloseContext = createContext<(() => void) | undefined>(undefined);

/** Cancel button for forms inside a Modal: goes through the same "unsaved changes" check as Esc / X. */
export function ModalCancel({ children = 'Hủy' }: PropsWithChildren) {
  const requestClose = useContext(CloseContext);
  return <Button variant="ghost" onClick={() => requestClose?.()}>{children}</Button>;
}

// Sizes follow the spec: C = confirmation / short form, L = sheet, F = full screen. XL = a whole
// detail or edit screen (what used to be a separate page).
export type ModalSize = 'C' | 'L' | 'XL' | 'F';

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/**
 * Dialog with focus trap, Escape / backdrop to close and an optional "unsaved changes" guard.
 * Rendered only while open; the parent owns the open state. Modals may be stacked: each one is a
 * portal at the end of <body>, so the last one opened is on top. `footer` stays visible while the
 * body scrolls; a submit button there targets its form with `form="id"`.
 */
export function Modal({
  title, description, size = 'C', onClose, dirty = false, footer, children, confirmOverlay = false,
}: PropsWithChildren<{
  title: string;
  description?: ReactNode;
  footer?: ReactNode;
  size?: ModalSize;
  onClose: () => void;
  // When true, closing by Escape / backdrop / X first asks "Rời khỏi form?".
  dirty?: boolean;
  confirmOverlay?: boolean;
}>) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const confirm = useConfirm();
  // Keep the latest values readable from the key handler without re-subscribing every render.
  const live = useRef({ dirty, onClose, confirm });
  live.current = { dirty, onClose, confirm };

  const requestClose = useCallback(async () => {
    const { dirty: isDirty, onClose: close, confirm: ask } = live.current;
    if (!isDirty || (await ask({ title: 'Rời khỏi form?', message: 'Thay đổi chưa lưu sẽ bị mất.', confirmLabel: 'Rời đi', destructive: true }))) {
      close();
    }
  }, []);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const first = panel.current?.querySelector<HTMLElement>('[data-autofocus],input,select,textarea') ?? panel.current;
    first?.focus();
    return () => previous?.focus?.();
  }, []);

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      void requestClose();
      return;
    }
    if (event.key !== 'Tab' || !panel.current) return;
    event.stopPropagation(); // a modal underneath must not move the focus too
    const items = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    if (items.length === 0) return;
    const firstItem = items[0];
    const lastItem = items[items.length - 1];
    if (event.shiftKey && document.activeElement === firstItem) {
      event.preventDefault();
      lastItem.focus();
    } else if (!event.shiftKey && document.activeElement === lastItem) {
      event.preventDefault();
      firstItem.focus();
    }
  };

  return createPortal(
    <div
      className={`overlay${confirmOverlay ? ' overlay-confirm' : ''}`}
      onMouseDown={event => {
        if (event.target === event.currentTarget) void requestClose();
      }}
      onKeyDown={onKeyDown}
      onSubmit={event => event.stopPropagation()} // React events cross portals: keep forms separate
    >
      <div ref={panel} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} className={`modal modal-${size}`}>
        <div className="modal-head">
          <div className="modal-title">
            <h2 id={titleId}>{title}</h2>
            {description && <p className="muted">{description}</p>}
          </div>
          <button type="button" className="icon-btn" aria-label="Đóng" onClick={() => void requestClose()}>
            <X size={20} aria-hidden />
          </button>
        </div>
        <CloseContext.Provider value={() => void requestClose()}>
          <div className="modal-body">{children}</div>
          {footer && <div className="modal-foot">{footer}</div>}
        </CloseContext.Provider>
      </div>
    </div>,
    document.body,
  );
}
