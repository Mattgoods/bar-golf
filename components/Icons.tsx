/** Line icons for navigation. 24px grid, stroke follows currentColor, same stroke weight at any size. */

type P = { size?: number };

function Svg({ size = 22, children }: P & { children: React.ReactNode }) {
  return (
    <svg
      className="ico"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

export const BoardIcon = (p: P) => (
  <Svg {...p}>
    <path d="M3.5 20h17" />
    <path d="M5 20v-7h4.5v7" />
    <path d="M9.5 20V6.5h5V20" />
    <path d="M14.5 20v-4.5H19V20" />
  </Svg>
);

export const HoleIcon = (p: P) => (
  <Svg {...p}>
    <path d="M7 21V3.5" />
    <path d="M7 4l10 3.75L7 11.5" />
    <path d="M3.5 21h7" />
  </Svg>
);

export const VotesIcon = (p: P) => (
  <Svg {...p}>
    <path d="M4 11.5h16v8.5H4z" />
    <path d="M7.5 11.5V4h9v7.5" />
    <path d="M9.75 7.75l1.6 1.6 3-3.1" />
  </Svg>
);

export const PhotosIcon = (p: P) => (
  <Svg {...p}>
    <path d="M3.5 8h3.25L8.5 5.25h7L17.25 8h3.25v11.5h-17z" />
    <circle cx="12" cy="13.5" r="3.5" />
  </Svg>
);

export const MoreIcon = (p: P) => (
  <Svg {...p}>
    <circle cx="5.5" cy="12" r="1.25" fill="currentColor" />
    <circle cx="12" cy="12" r="1.25" fill="currentColor" />
    <circle cx="18.5" cy="12" r="1.25" fill="currentColor" />
  </Svg>
);

export const RulesIcon = (p: P) => (
  <Svg {...p}>
    <path d="M5 18V5.5A2.5 2.5 0 0 1 7.5 3H19v14H7.5A2.5 2.5 0 0 0 5 19.5 2.5 2.5 0 0 0 7.5 22H19v-5" />
  </Svg>
);

export const AdminIcon = (p: P) => (
  <Svg {...p}>
    <path d="M12 3l7 2.75V11c0 4.6-2.9 8-7 10-4.1-2-7-5.4-7-10V5.75z" />
    <path d="M9 12l2.1 2.1L15.2 10" />
  </Svg>
);

export const ChevronIcon = (p: P) => (
  <Svg size={16} {...p}>
    <path d="M9 6l6 6-6 6" />
  </Svg>
);
