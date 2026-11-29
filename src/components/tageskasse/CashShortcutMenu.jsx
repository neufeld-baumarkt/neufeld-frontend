import { useEffect, useRef, useState } from 'react';
import { EllipsisVertical } from 'lucide-react';

const actions = [
  { id: 'coin-pickup', label: 'Kleingeldbestellung' },
  { id: 'count', label: 'Kassensturz' },
  { id: 'safe-bag', label: 'SafeBag nachzählen' },
  { id: 'safe', label: 'Tresor überprüfen' },
];

export default function CashShortcutMenu({ onSelect }) {
  const [open, setOpen] = useState(false);
  const groupRef = useRef(null);
  const buttonRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    function dismiss(event) {
      if (!groupRef.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [open]);

  function closeAndFocus() {
    setOpen(false);
    buttonRef.current?.focus();
  }

  return <div ref={groupRef} className="relative shrink-0"
    onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}
    onKeyDown={(event) => {
      if (open && event.key === 'Escape') {
        event.preventDefault();
        closeAndFocus();
      }
    }}>
    <button ref={buttonRef} type="button" aria-label="Weitere Kassenaktionen"
      aria-expanded={open} aria-controls="cash-shortcut-actions"
      onClick={() => setOpen((current) => !current)}
      className="grid min-h-11 min-w-11 place-items-center rounded-xl text-white/75 hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-white">
      <EllipsisVertical size={22} aria-hidden="true"/>
    </button>
    <ul id="cash-shortcut-actions" hidden={!open}
      className="absolute right-0 top-full z-50 mt-2 w-52 rounded-xl border border-white/15 bg-[#353232] p-1 shadow-xl">
      {actions.map(({ id, label }) => <li key={id}>
        <button type="button" onClick={() => { closeAndFocus(); onSelect(id); }}
          className="min-h-11 w-full rounded-lg px-3 text-left text-sm font-bold text-white hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white">
          {label}
        </button>
      </li>)}
    </ul>
  </div>;
}
