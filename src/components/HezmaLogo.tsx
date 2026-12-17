export function HezmaLogo({ className = 'w-8 h-8' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect
        x="2"
        y="4"
        width="32"
        height="28"
        rx="7"
        className="fill-[#791C2E] dark:fill-[#B5334C]"
      />
      <path
        d="M7 11.5L18 19.5L29 11.5"
        stroke="#FFFFFF"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="18" cy="24.5" r="2.2" fill="#F5ECEE" />
    </svg>
  );
}
