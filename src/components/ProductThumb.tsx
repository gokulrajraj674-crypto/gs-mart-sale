import React, { useEffect, useState } from 'react';
import { Package } from 'lucide-react';
import { getSafeProductImage } from '../i18n';

interface ProductThumbProps {
  imageUrl?: string | null;
  category?: string;
  alt: string;
  size?: 'sm' | 'md' | 'lg';
}

export const ProductThumb: React.FC<ProductThumbProps> = ({
  imageUrl,
  category,
  alt,
  size = 'md',
}) => {
  const src = getSafeProductImage(imageUrl, category);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const sizeClass =
    size === 'sm'
      ? 'w-9 h-9 rounded-lg'
      : size === 'lg'
        ? 'w-20 h-20 rounded-xl'
        : 'w-11 h-11 rounded-lg';

  if (!src || failed) {
    return (
      <div
        className={`${sizeClass} bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0`}
        aria-label={alt}
      >
        <Package className={size === 'lg' ? 'w-7 h-7' : 'w-4 h-4'} />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${sizeClass} object-cover border border-slate-200 bg-white shrink-0`}
    />
  );
};
