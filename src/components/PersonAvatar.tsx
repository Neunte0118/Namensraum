import { useState } from 'react';
import { User } from 'lucide-react';

interface PersonAvatarProps {
  photoDataUrl: string | null;
  lastName: string;
  firstName: string;
  sizeClass?: string;
  roundedClass?: string;
  textClass?: string;
}

export function PersonAvatar({
  photoDataUrl,
  lastName,
  firstName,
  sizeClass = 'w-10 h-10',
  roundedClass = 'rounded-lg',
  textClass = 'text-sm',
}: PersonAvatarProps) {
  const [imgError, setImgError] = useState(false);

  const initials = (lastName.trim().slice(0, 1) || firstName.trim().slice(0, 1)).toUpperCase();

  if (photoDataUrl && !imgError) {
    return (
      <img
        src={photoDataUrl}
        alt={`${lastName} ${firstName}`.trim() || '顔写真'}
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        className={`${sizeClass} ${roundedClass} object-cover shrink-0 border border-[#E5E1EC] dark:border-[#2E2A38] bg-[#F1EFF6] dark:bg-[#211E2A]`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} ${roundedClass} shrink-0 border border-[#E5E1EC] dark:border-[#2E2A38] bg-[#EFEBF5] dark:bg-[#242030] text-[#59487E] dark:text-[#BFB1DC] flex items-center justify-center font-medium select-none`}
      aria-hidden="true"
    >
      {initials ? (
        <span className={textClass}>{initials}</span>
      ) : (
        <User className="w-1/2 h-1/2 opacity-70" />
      )}
    </div>
  );
}
