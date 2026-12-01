import { useEffect, useState } from 'react';
import { Maximize, Minimize } from 'lucide-react';

function isAppFullscreen() {
  return document.fullscreenElement === document.documentElement;
}

export default function FullscreenToggle() {
  const [active, setActive] = useState(isAppFullscreen);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const sync = () => {
      setActive(isAppFullscreen());
      setError('');
    };
    document.addEventListener('fullscreenchange', sync);
    sync();
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);

  if (!active && !document.fullscreenEnabled) return null;

  const label = active ? 'Vollbild beenden' : 'Vollbild starten';
  const Icon = active ? Minimize : Maximize;

  async function toggle() {
    setPending(true);
    setError('');
    try {
      if (isAppFullscreen()) {
        await document.exitFullscreen();
      } else {
        await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      }
    } catch {
      setError(active ? 'Vollbild konnte nicht beendet werden.' : 'Vollbild konnte nicht gestartet werden.');
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        aria-label={label}
        title={label}
        disabled={pending}
        onClick={toggle}
        className="grid h-11 w-11 place-items-center rounded-xl hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-50"
      >
        <Icon size={20} aria-hidden="true" />
      </button>
      {error && (
        <p role="alert" className="absolute right-0 top-full z-50 mt-1 w-48 rounded-lg bg-[#f3eee5] p-2 text-sm font-bold text-[#242020] shadow-lg">
          {error}
        </p>
      )}
    </div>
  );
}
