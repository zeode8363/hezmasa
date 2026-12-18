export interface HezmaLoaderProps {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  variant?: 'inline' | 'section' | 'overlay' | 'button' | 'page';
  inline?: boolean;
  label?: string;
  className?: string;
}

const ICON_SIZES: Record<NonNullable<HezmaLoaderProps['size']>, string> = {
  xs: 'w-4 h-4',
  sm: 'w-7 h-7',
  md: 'w-12 h-12',
  lg: 'w-16 h-16',
};

/**
 * Unified official Hezma animated brand loader.
 * Renders the brand-colored path-drawing SVG (`#791C2E` in Light Mode,
 * `#E56783` in Dark Mode) on a completely transparent background, with
 * reduced-motion handled cleanly inside the SVG stylesheet.
 */
export function HezmaLoader({
  size = 'md',
  variant,
  inline = false,
  label,
  className = '',
}: HezmaLoaderProps) {
  const effectiveVariant = variant ?? (inline ? 'inline' : 'section');
  const icon = (
    <span className={`inline-flex items-center justify-center shrink-0 ${ICON_SIZES[size]}`}>
      <img
        src="/brand/icon-animation-light.svg"
        alt=""
        aria-hidden="true"
        width={64}
        height={60}
        className="w-full h-full object-contain block dark:hidden"
        decoding="async"
      />
      <img
        src="/brand/icon-animation-dark.svg"
        alt=""
        aria-hidden="true"
        width={64}
        height={60}
        className="w-full h-full object-contain hidden dark:block"
        decoding="async"
      />
    </span>
  );

  if (effectiveVariant === 'button') {
    return (
      <span className={`inline-flex items-center gap-2 ${className}`} role="status">
        {icon}
        {label ? <span>{label}</span> : null}
      </span>
    );
  }

  if (effectiveVariant === 'inline') {
    return (
      <span className={`inline-flex items-center gap-2 ${className}`} role="status" aria-live="polite">
        {icon}
        {label ? (
          <span className="text-xs font-medium text-[#6E4F55] dark:text-[#D6C9C4]">{label}</span>
        ) : null}
      </span>
    );
  }

  if (effectiveVariant === 'overlay') {
    return (
      <div
        role="status"
        aria-live="polite"
        className={`fixed inset-0 z-50 bg-[#F8F6EF]/75 dark:bg-[#181213]/75 backdrop-blur-safari flex flex-col items-center justify-center gap-3 ${className}`}
      >
        {icon}
        {label && (
          <p className="text-sm font-semibold text-[#791C2E] dark:text-[#EDE8D0]">{label}</p>
        )}
      </div>
    );
  }

  if (effectiveVariant === 'page') {
    return (
      <div
        role="status"
        aria-live="polite"
        className={`min-h-[60dvh] flex flex-col items-center justify-center gap-3 px-4 ${className}`}
      >
        {icon}
        {label && (
          <p className="text-sm font-medium text-[#6E4F55] dark:text-[#D6C9C4]">{label}</p>
        )}
      </div>
    );
  }

  return (
    <div
      className={`flex flex-col items-center justify-center gap-2.5 ${className}`}
      role="status"
      aria-live="polite"
    >
      {icon}
      {label && (
        <p className="text-xs font-medium text-[#6E4F55] dark:text-[#D6C9C4]">{label}</p>
      )}
    </div>
  );
}

// Alias for existing imports
export const BrandLoader = HezmaLoader;
