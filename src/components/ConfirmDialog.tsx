import { X } from 'lucide-react';

interface ConfirmDialogProps {
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  title,
  description,
  confirmLabel,
  cancelLabel = 'キャンセル',
  destructive = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-4"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="confirm-title"
      aria-describedby="confirm-desc"
    >
      <div className="w-full max-w-sm rounded-xl border border-[#E4E1EA] dark:border-[#2C2836] bg-white dark:bg-[#191720] shadow-xl overflow-hidden">
        <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-2">
          <h3 id="confirm-title" className="text-[15px] font-semibold text-[#1D1B22] dark:text-[#F1EFF6]">
            {title}
          </h3>
          <button
            type="button"
            onClick={onCancel}
            className="p-1 rounded-md text-[#6B6678] hover:text-[#1D1B22] dark:text-[#9892A8] dark:hover:text-white transition-colors"
            aria-label="閉じる"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <p id="confirm-desc" className="px-5 pb-5 text-sm leading-relaxed text-[#5C5768] dark:text-[#A8A2B8]">
          {description}
        </p>
        <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-[#EAE7F0] dark:border-[#262330] bg-[#FAF9FC] dark:bg-[#15131B]">
          <button
            type="button"
            onClick={onCancel}
            className="px-3.5 py-2 text-xs font-medium rounded-lg text-[#555061] dark:text-[#BDB7CC] hover:bg-[#ECE9F2] dark:hover:bg-[#24212D] transition-colors whitespace-nowrap shrink-0"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`px-3.5 py-2 text-xs font-medium rounded-lg text-white transition-colors whitespace-nowrap shrink-0 ${
              destructive
                ? 'bg-[#A64242] hover:bg-[#8E3636]'
                : 'bg-[#705E97] hover:bg-[#5F4E84]'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
