const SpoolIcon = ({ size = 24, className }) => (
  <svg
    className={className}
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <path d="M5 3h12M5 21h12M7 3v18M15 3v18M7 8l8 3M7 13l8 3" />
    <path d="M15 16c3 0 5 1.5 4 5" />
  </svg>
);

export default SpoolIcon;
