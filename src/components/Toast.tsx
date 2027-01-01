import { Check, AlertCircle } from 'lucide-react';

export interface ToastMessage {
  id: number;
  text: string;
  tone?: 'default' | 'error';
}

interface ToastProps {
  toast: ToastMessage | null;
}

export function Toast({ toast }: ToastProps) {
  if (!toast) return null;

  return (
    <div
      className="fixed bottom-5 right-5 z-[70] pointer-events-none"
      role="status"
      aria-live="polite"
    >
      <div
        className={`flex items-center gap-2 px-4 py-2.5 rounded-lg border shadow-lg text-xs font-medium transition-all ${
          toast.tone === 'error'
            ? 'bg-[#2A191B] border-[#5E2D32] text-[#F7D7D7]'
            : 'bg-[#1F1C26] border-[#383344] text-[#F4F2F8] dark:bg-[#EFEBF5] dark:border-[#D7CEE8] dark:text-[#1D1B22]'
        }`}
      >
        {toast.tone === 'error' ? (
          <AlertCircle className="w-3.5 h-3.5 text-[#E58A8A] shrink-0" />
        ) : (
          <Check className="w-3.5 h-3.5 text-[#A796CC] dark:text-[#705E97] shrink-0" />
        )}
        <span className="whitespace-nowrap">{toast.text}</span>
      </div>
    </div>
  );
}
