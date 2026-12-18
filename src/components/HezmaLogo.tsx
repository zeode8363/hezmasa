interface HezmaLogoProps {
  className?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  variant?: 'auto' | 'light' | 'dark' | 'primary' | 'ruby';
}

const SIZE_CLASSES: Record<NonNullable<HezmaLogoProps['size']>, string> = {
  xs: 'h-6 w-[64px]',
  sm: 'h-8 w-[85px]',
  md: 'h-11 w-[116px]',
  lg: 'h-14 w-[148px]',
};

const VARIANT_CLASSES: Record<NonNullable<HezmaLogoProps['variant']>, string> = {
  auto: 'bg-[#791C2E] dark:bg-[#F8F6EF]',
  primary: 'bg-[#791C2E]',
  ruby: 'bg-[#C42348]',
  light: 'bg-[#F8F6EF]',
  dark: 'bg-[#36171D]',
};

/**
 * Official Hezma vector logo (`viewBox="0 0 1024 386"`, aspect ~2.65:1).
 * Uses a same-origin CSS mask-image on the official SVG so it renders on a
 * 100% transparent background with exact Royal Garnet / Bone White colors
 * and zero black tint or white pill box artifacts across Safari, Chrome, and Firefox.
 */
export function HezmaLogo({
  className = '',
  size = 'sm',
  variant = 'auto',
}: HezmaLogoProps) {
  return (
    <span
      role="img"
      aria-label="شعار حزمة"
      className={`hezma-logo-mask shrink-0 select-none ${SIZE_CLASSES[size]} ${VARIANT_CLASSES[variant]} ${className}`}
    />
  );
}
