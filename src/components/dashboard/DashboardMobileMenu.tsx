'use client';

import { useEffect, useRef, type ReactNode, type RefObject, type KeyboardEvent } from 'react';
import { X } from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';

export function DashboardMobileMenu({ children, onClose, trigger }: {
  children: ReactNode;
  onClose: () => void;
  trigger: RefObject<HTMLButtonElement | null>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    const previousOverflow = document.body.style.overflow;
    element.showModal();
    closeButton.current?.focus();
    document.body.style.overflow = 'hidden';
    const desktop = window.matchMedia('(min-width: 1024px)');
    const handleResize = () => { if (desktop.matches) onClose(); };
    desktop.addEventListener('change', handleResize);
    handleResize();
    return () => {
      desktop.removeEventListener('change', handleResize);
      document.body.style.overflow = previousOverflow;
      if (element.open) element.close();
      trigger.current?.focus();
    };
  }, [onClose, trigger]);

  function containTab(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key !== 'Tab') return;
    const focusable = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    )).filter(element => element.getClientRects().length > 0);
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first || !last) { event.preventDefault(); return; }
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }

  return <dialog ref={dialog} onKeyDown={containTab} aria-label="Menú principal"
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === event.currentTarget) onClose(); }}
    className="fixed inset-y-0 left-0 m-0 h-dvh max-h-dvh w-[85%] max-w-sm overflow-y-auto border-0 bg-[#101315] p-4 text-white shadow-2xl backdrop:bg-black/70">
    <div className="flex items-center justify-between">
      <BrandLogo compact />
      <button ref={closeButton} type="button" onClick={onClose} aria-label="Cerrar menú"
        className="grid h-11 w-11 place-items-center rounded-xl text-white/80 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-[#e3b653]"><X aria-hidden="true" /></button>
    </div>
    <nav aria-label="Menú de cuenta" className="mt-5 flex flex-col gap-1">{children}</nav>
  </dialog>;
}
