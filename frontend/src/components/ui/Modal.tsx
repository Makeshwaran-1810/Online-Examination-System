import React, { type ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
  width?: number;
}

export function Modal({ open, onClose, title, children, width = 530 }: ModalProps) {
  if (!open) return null;
  return createPortal(
    <div
      className="fixed inset-0 z-[500] flex items-center justify-center p-4 bg-[rgba(52,48,57,0.45)]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="bg-surface border border-line-strong rounded-xl p-6 max-h-[88vh] max-w-full overflow-y-auto shadow-card-xl"
        style={{ width }}
        onClick={(e) => e.stopPropagation()}
      >
        {title && (
          <div className="flex items-center justify-between gap-2 mb-4">
            <div className="font-display text-[16px] font-bold text-secondary">{title}</div>
            <button
              onClick={onClose}
              aria-label="Close"
              className="w-7 h-7 rounded-md bg-surface-2 border border-line text-muted cursor-pointer flex items-center justify-center transition-colors hover:bg-surface-3 hover:text-foreground"
            >
              ✕
            </button>
          </div>
        )}
        {children}
      </div>
    </div>,
    document.body,
  );
}

export default Modal;
