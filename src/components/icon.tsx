import type { CSSProperties } from "react";

const shapes = {
  grip: (
    <path
      strokeWidth="3"
      d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01"
    />
  ),
  up: <path d="M12 20V4M5 11l7-7 7 7" />,
  down: <path d="M12 4v16M5 13l7 7 7-7" />,
  chart: <path d="M4 4v16h16M7 15l4-5 4 3 5-7" />,
  bar: <path d="M6 5v14M3 8v8M18 5v14M21 8v8M6 12h12" />,
  train: <path d="M5 5v14M2 8v8M19 5v14M22 8v8M5 12h14" />,
  plan: (
    <>
      <rect x="4" y="3" width="16" height="18" rx="2" />
      <path d="M8 8h8M8 12h8M8 16h5" />
    </>
  ),
  history: <path d="M3 11a9 9 0 1 1 2.8 7M3 4v7h7M12 7v5l3 2" />,
  arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
  check: <path d="m5 12 4 4L19 6" />,
  plus: <path d="M12 5v14M5 12h14" />,
  close: <path d="m6 6 12 12M6 18 18 6" />,
  settings: (
    <>
      <path d="M4 7h16M4 17h16" />
      <circle cx="8" cy="7" r="3" />
      <circle cx="16" cy="17" r="3" />
    </>
  ),
  back: <path d="M19 12H5M11 6l-6 6 6 6" />,
  logout: <path d="M9 4H4v16h5M14 8l4 4-4 4M8 12h10" />,
  user: (
    <>
      <circle cx="12" cy="8" r="3" />
      <path d="M5 20v-2a7 7 0 0 1 14 0v2Z" />
    </>
  ),
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  more: (
    <>
      <circle cx="5" cy="12" r="1" />
      <circle cx="12" cy="12" r="1" />
      <circle cx="19" cy="12" r="1" />
    </>
  ),
  edit: <path d="m15 4 5 5M4 20l5-1L20 8a2 2 0 0 0-5-5L4 14Z" />,
  folder: <path d="M3 7V4h6l3 3h9v13H3Z" />,
  reverse: <path d="M5 8h14m-4-4 4 4-4 4M19 16H5m4-4-4 4 4 4" />,
  lock: (
    <>
      <rect x="5" y="10" width="14" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </>
  ),
  rest: <path d="M17 3a9 9 0 1 0 4 13A9 9 0 0 1 17 3Z" />,
} as const;

export function Icon({
  name,
  style,
}: {
  name: keyof typeof shapes;
  style?: CSSProperties;
}) {
  return (
    <svg
      style={style}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {shapes[name]}
    </svg>
  );
}
