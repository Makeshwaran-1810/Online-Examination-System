import React, { type ReactNode } from 'react';

export interface ModalProps {
  title: ReactNode;
  children: ReactNode;
  onClose?: () => void;
  width?: number;
}

export default function Modal({ title, children, onClose, width = 530 }: ModalProps) {
  return (
    <div className="fixed inset-0 bg-[rgba(52,48,57,0.45)] z-500 flex items-center justify-center p-4">
      <div className="bg-surface border border-line-strong rounded-xl p-6 max-h-[88vh] max-w-full overflow-y-auto shadow-card-xl" style={{ width }}>
        <div className="flex items-center justify-between gap-2 mb-4">
          <div className="font-display text-[16px] font-bold text-secondary">{title}</div>
          <button
            className="w-7 h-7 rounded-md bg-surface-2 border border-line text-muted cursor-pointer text-sm flex items-center justify-center transition-colors duration-150 hover:bg-surface-3 hover:text-foreground"
            onClick={onClose}
            aria-label="Close"
          >
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
