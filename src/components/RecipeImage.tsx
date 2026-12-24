import { useEffect, useState } from 'react';
import { UtensilsCrossed } from 'lucide-react';

interface RecipeImageProps {
  src?: string;
  alt: string;
  className?: string;
  iconSize?: string;
}

export function RecipeImage({
  src,
  alt,
  className = 'w-full h-full object-cover',
  iconSize = 'w-6 h-6',
}: RecipeImageProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className="w-full h-full flex flex-col items-center justify-center bg-[#EEF1EF] text-[#6E7872] select-none px-3 text-center"
        role="img"
        aria-label={alt}
      >
        <UtensilsCrossed className={`${iconSize} mb-1.5 opacity-60`} />
        <span className="text-[11px] font-medium leading-tight line-clamp-2 opacity-80">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
