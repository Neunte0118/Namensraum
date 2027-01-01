import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  onInstalled?: () => void;
}

export function PWAInstallButton({ onInstalled }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => {
          void install().then((accepted) => {
            if (accepted) onInstalled?.();
          });
        }}
        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium text-[#59487E] dark:text-[#C8BBE6] bg-[#705E97]/10 dark:bg-[#705E97]/20 hover:bg-[#705E97]/18 dark:hover:bg-[#705E97]/30 transition-colors"
      >
        <Download className="w-4 h-4 shrink-0" />
        <span className="truncate">アプリをインストール</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium text-[#59487E] dark:text-[#C8BBE6] bg-[#705E97]/10 dark:bg-[#705E97]/20 hover:bg-[#705E97]/18 dark:hover:bg-[#705E97]/30 transition-colors"
        >
          <Share className="w-4 h-4 shrink-0" />
          <span className="truncate">ホーム画面に追加</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
          >
            <div className="w-full max-w-sm rounded-xl border border-[#E4E1EB] dark:border-[#2C2836] bg-white dark:bg-[#191720] shadow-xl overflow-hidden">
              <div className="flex items-center justify-between px-5 py-4 border-b border-[#ECE9F2] dark:border-[#262330]">
                <h3
                  id="ios-install-title"
                  className="text-[15px] font-semibold text-[#1D1B22] dark:text-[#F2F0F7]"
                >
                  iPhone / iPad に追加
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1 rounded-md text-[#6B6678] dark:text-[#9892A8] hover:text-[#1D1B22] dark:hover:text-white"
                  aria-label="閉じる"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="px-5 py-4 space-y-2.5 text-[13px] leading-relaxed text-[#4D4858] dark:text-[#BDB7CC] list-decimal list-inside">
                <li>
                  Safari のツールバーにある <strong className="font-semibold text-[#1D1B22] dark:text-white">共有</strong> ボタンをタップします。
                </li>
                <li>
                  下にスクロールして <strong className="font-semibold text-[#1D1B22] dark:text-white">ホーム画面に追加</strong> を選択します。
                </li>
                <li>
                  右上の <strong className="font-semibold text-[#1D1B22] dark:text-white">追加</strong> をタップして完了です。
                </li>
              </ol>
              <div className="px-5 py-3.5 border-t border-[#ECE9F2] dark:border-[#262330] bg-[#FAF9FC] dark:bg-[#15131B] flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="px-4 py-2 rounded-lg bg-[#705E97] hover:bg-[#5F4E84] text-white text-xs font-medium transition-colors"
                >
                  閉じる
                </button>
              </div>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
