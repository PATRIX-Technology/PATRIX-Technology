'use client';

import { useEffect, useRef, type ReactNode } from 'react';

export function Modal({
  open,
  onClose,
  title,
  children,
  maxWidthClassName = 'max-w-lg',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** Defaults to the original max-w-lg -- pass a wider class (e.g.
   * max-w-3xl) for content that needs more room, like a data table. */
  maxWidthClassName?: string;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onCancel={onClose}
      aria-labelledby="modal-title"
      className={`w-full ${maxWidthClassName} max-h-[85vh] overflow-y-auto rounded-xl2 border border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface-raised))] p-0 shadow-card backdrop:bg-black/40`}
    >
      <div className="flex items-center justify-between border-b border-[rgb(var(--color-border))] p-5">
        <h2 id="modal-title" className="font-display text-lg text-ink-900">
          {title}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="focus-ring rounded-full p-1 text-ink-500 hover:bg-ink-100"
        >
          ✕
        </button>
      </div>
      <div className="p-5">{children}</div>
    </dialog>
  );
}
