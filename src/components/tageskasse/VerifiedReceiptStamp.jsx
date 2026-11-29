import { BadgeCheck } from 'lucide-react';

export default function VerifiedReceiptStamp() {
  return <span aria-label="Einzahlungsbeleg verifiziert" className="pointer-events-none inline-flex -rotate-6 items-center gap-1 rounded-md border-[3px] border-emerald-700/70 px-2 py-1 text-[.66rem] font-black uppercase tracking-[.16em] text-emerald-800/80">
    <BadgeCheck size={14}/>Verifiziert
  </span>;
}
