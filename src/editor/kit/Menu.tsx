import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from 'vernia-ui/experimental';
import { Icons } from './icons.tsx';

export type MenuItem = {
  id: string;
  label: string;
  hint?: string;
  disabled?: boolean;
  /** a longer explanation, shown on hover */
  title?: string;
  /** items in a row with the same section get its name as a heading */
  section?: string;
};

/** A button that opens a list over the page; arrow keys, Enter and Escape work in it. */
export function Menu({
  label,
  children,
  items,
  onSelect,
  value,
  variant = 'default',
  disabled,
}: {
  label: string;
  children: React.ReactNode;
  items: readonly MenuItem[];
  onSelect: (id: string) => void;
  /** the chosen item, for a menu that is a choice */
  value?: string;
  variant?: 'default' | 'ghost';
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [button, setButton] = useState<HTMLButtonElement | null>(null);
  const id = useId();
  const close = (focus = true) => {
    setOpen(false);
    if (focus) button?.focus();
  };
  return (
    <>
      <Button
        ref={setButton}
        variant={variant}
        className="menu-button"
        aria-label={label}
        aria-haspopup={value === undefined ? 'menu' : 'listbox'}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        disabled={disabled || items.length === 0}
        tip={label}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="menu-label">{children}</span>
        {Icons.down}
      </Button>
      {open && button && (
        <List
          id={id}
          anchor={button}
          label={label}
          items={items}
          value={value}
          onSelect={(item) => {
            close();
            onSelect(item);
          }}
          onClose={close}
        />
      )}
    </>
  );
}

function List(p: {
  id: string;
  anchor: HTMLElement;
  label: string;
  items: readonly MenuItem[];
  value: string | undefined;
  onSelect: (id: string) => void;
  onClose: (focus?: boolean) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  const { anchor, onClose } = p;
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const a = anchor.getBoundingClientRect();
    const below = a.bottom + 4 + el.offsetHeight <= innerHeight - 4;
    setAt({
      left: Math.max(4, Math.min(a.left, innerWidth - el.offsetWidth - 4)),
      top: below ? a.bottom + 4 : Math.max(4, a.top - 4 - el.offsetHeight),
    });
  }, [anchor]);
  const placed = at !== null;
  useLayoutEffect(() => {
    // only now: a hidden element cannot take the focus
    if (!placed) return;
    const chosen = box.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    (chosen ?? box.current?.querySelector<HTMLElement>('button:not(:disabled)'))?.focus();
  }, [placed]);
  useEffect(() => {
    const outside = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!box.current?.contains(t) && !anchor.contains(t)) onClose(false);
    };
    window.addEventListener('pointerdown', outside, true);
    return () => window.removeEventListener('pointerdown', outside, true);
  }, [anchor, onClose]);
  const move = (by: number) => {
    const all = [...(box.current?.querySelectorAll<HTMLElement>('button:not(:disabled)') ?? [])];
    const i = all.indexOf(document.activeElement as HTMLElement);
    all[(i + by + all.length) % all.length]?.focus();
  };
  const choice = p.value !== undefined;
  // inside a modal dialog the page's body is inert, so the list has to live in the dialog
  const root = anchor.closest('dialog') ?? document.body;
  return createPortal(
    <div
      ref={box}
      id={p.id}
      className="menu"
      data-columns={p.items.length > 20 || undefined}
      role={choice ? 'listbox' : 'menu'}
      aria-label={p.label}
      style={at ?? { visibility: 'hidden' }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowDown') move(1);
        else if (e.key === 'ArrowUp') move(-1);
        else if (e.key === 'Escape' || e.key === 'Tab') onClose();
        else return;
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      {p.items.map((item, i) => (
        <Fragment key={item.id}>
          {item.section && item.section !== p.items[i - 1]?.section && (
            <div className="menu-section" role="presentation">
              {item.section}
            </div>
          )}
          <button
            title={item.title}
            type="button"
            role={choice ? 'option' : 'menuitem'}
            aria-selected={choice ? item.id === p.value : undefined}
            disabled={item.disabled}
            onClick={() => p.onSelect(item.id)}
          >
            <span>{item.label}</span>
            {item.hint && <kbd>{item.hint}</kbd>}
          </button>
        </Fragment>
      ))}
    </div>,
    root,
  );
}

/** One choice of many. */
export function Select(p: {
  label: string;
  items: readonly MenuItem[];
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
}) {
  return (
    <Menu
      label={p.label}
      items={p.items}
      value={p.value}
      onSelect={p.onChange}
      {...(p.disabled ? { disabled: true } : {})}
    >
      {p.items.find((i) => i.id === p.value)?.label ?? '—'}
    </Menu>
  );
}
