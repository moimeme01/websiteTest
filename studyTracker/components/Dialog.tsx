"use client";
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";

/** A small window over the page. Esc and a click next to it close it, and Tab stays inside. */
export default function Dialog({ label, className = "", onClose, children }: { label: string; className?: string; onClose: () => void; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close.current();
      }
      if (e.key !== "Tab" || !box.current) return;
      const all = [...box.current.querySelectorAll<HTMLElement>("button:not(:disabled), a[href], input, select, textarea")];
      const [a, z] = [all[0], all[all.length - 1]];
      if (e.shiftKey ? document.activeElement === a || document.activeElement === box.current : document.activeElement === z) {
        e.preventDefault();
        (e.shiftKey ? z : a)?.focus();
      }
    };
    document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("keydown", key, true);
      before?.focus?.({ preventScroll: true });
    };
  }, []);
  return createPortal(
    <div className="overlay" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} className={`dialog ${className}`} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1}>
        {children}
      </div>
    </div>,
    document.body,
  );
}
