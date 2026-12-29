import React from 'react';
import { useAppStore } from '@/store/useAppStore';

export type BrandMarkVariant = 'starwing' | 'choker' | 'choker-smooth' | 'orbital';

interface BrandMarkProps {
  variant?: BrandMarkVariant;
  className?: string;
  framed?: boolean;
  alt?: string;
}

export const BrandMark: React.FC<BrandMarkProps> = ({
  variant = 'starwing',
  className = 'w-8 h-8',
  framed = true,
  alt = 'Eridanus',
}) => {
  const theme = useAppStore((s) => s.theme);
  const suffix = theme === 'dark' ? 'dark' : 'light';
  const src = `/brand/eridanus-${variant}-${suffix}.svg`;

  if (!framed) {
    return <img src={src} alt={alt} className={`object-contain select-none ${className}`} />;
  }

  return (
    <span
      className={`inline-flex items-center justify-center rounded-xl shrink-0 p-1 border select-none ${className}`}
      style={{ borderColor: 'var(--border)', background: 'var(--tile)' }}
    >
      <img src={src} alt={alt} className="w-full h-full object-contain" />
    </span>
  );
};
