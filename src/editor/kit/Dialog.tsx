import { useEffect, useRef } from 'react';
import { IconButton } from 'vernia-ui/experimental';
import { Icons } from './icons.tsx';

/** A modal window. Without `onClose` it can only be left through its own buttons. */
export function Dialog({
  title,
  onClose,
  width = 480,
  children,
  footer,
}: {
  title: string;
  onClose?: () => void;
  width?: number;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-label={title}
      style={{ width }}
      onCancel={(e) => {
        // file inputs inside send their own bubbling cancel
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        onClose?.();
      }}
      onKeyDown={(e) => {
        // Chrome closes a modal on the second Escape whatever onCancel says
        if (e.key === 'Escape' && !onClose) e.preventDefault();
      }}
    >
      <header>
        <h2>{title}</h2>
        {onClose && (
          <IconButton label="Close" variant="ghost" onClick={onClose}>
            {Icons.close}
          </IconButton>
        )}
      </header>
      <div className="dialog-body">{children}</div>
      {footer && <footer>{footer}</footer>}
    </dialog>
  );
}
