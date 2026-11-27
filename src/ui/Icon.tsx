import React from 'react';

export type IconName =
  | 'cursor'
  | 'wire'
  | 'text'
  | 'hand'
  | 'play'
  | 'pause'
  | 'step'
  | 'reset'
  | 'zoomIn'
  | 'zoomOut'
  | 'fit'
  | 'grid'
  | 'save'
  | 'open'
  | 'new'
  | 'undo'
  | 'redo'
  | 'help'
  | 'chevronDown'
  | 'chevronRight'
  | 'search'
  | 'trash'
  | 'rotate'
  | 'mirror'
  | 'download'
  | 'upload'
  | 'image'
  | 'chip'
  | 'close'
  | 'check'
  | 'clock'
  | 'wave'
  | 'settings'
  | 'import';

const paths: Record<IconName, React.ReactNode> = {
  cursor: <path d="M5 3l14 8-6 1.6L10 19z" />,
  wire: <path d="M4 6h6a3 3 0 013 3v6a3 3 0 003 3h4M4 18h4M16 6h4" />,
  text: <path d="M5 5h14M12 5v14M8 19h8" />,
  hand: <path d="M8 11V6.5a1.5 1.5 0 013 0V11m0-1V5.5a1.5 1.5 0 013 0V11m0-.5V7a1.5 1.5 0 013 0v6.5c0 4-2.6 6.5-6.5 6.5S5 17.6 5 14v-3a1.5 1.5 0 013 0v1.5" />,
  play: <path d="M7 4l13 8-13 8z" fill="currentColor" stroke="none" />,
  pause: <path d="M7 4h4v16H7zM13 4h4v16h-4z" fill="currentColor" stroke="none" />,
  step: <path d="M6 4l9 8-9 8zM17 4v16" />,
  reset: <path d="M4 10a8 8 0 1114 5M4 10V5m0 5h5" />,
  zoomIn: <path d="M11 4a7 7 0 100 14 7 7 0 000-14zM20 20l-4-4M11 8v6M8 11h6" />,
  zoomOut: <path d="M11 4a7 7 0 100 14 7 7 0 000-14zM20 20l-4-4M8 11h6" />,
  fit: <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />,
  grid: <path d="M4 4h16v16H4zM4 10h16M4 15h16M10 4v16M15 4v16" />,
  save: <path d="M5 4h11l3 3v13H5zM8 4v6h8V4M8 20v-6h8v6" />,
  open: <path d="M4 7h6l2 2h8v11H4zM4 7V4h6l2 3" />,
  new: <path d="M6 3h8l4 4v14H6zM14 3v5h5M11 12v6M8 15h6" />,
  undo: <path d="M9 7L4 12l5 5M4 12h9a7 7 0 017 7" />,
  redo: <path d="M15 7l5 5-5 5M20 12h-9a7 7 0 00-7 7" />,
  help: <path d="M12 3a9 9 0 100 18 9 9 0 000-18zM9.5 9a2.5 2.5 0 114 2c-.8.6-1.5 1.1-1.5 2.5M12 17h.01" />,
  chevronDown: <path d="M6 9l6 6 6-6" />,
  chevronRight: <path d="M9 6l6 6-6 6" />,
  search: <path d="M10.5 4a6.5 6.5 0 100 13 6.5 6.5 0 000-13zM20 20l-4.5-4.5" />,
  trash: <path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6" />,
  rotate: <path d="M20 12a8 8 0 11-2.3-5.6M20 4v5h-5" />,
  mirror: <path d="M12 3v18M8 7L3 12l5 5zM16 7l5 5-5 5z" />,
  download: <path d="M12 4v11M7 11l5 5 5-5M5 20h14" />,
  upload: <path d="M12 20V9M7 13l5-5 5 5M5 4h14" />,
  image: <path d="M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M9 9h.01" />,
  chip: <path d="M7 7h10v10H7zM9 3v4M15 3v4M9 17v4M15 17v4M3 9h4M3 15h4M17 9h4M17 15h4" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  check: <path d="M5 13l4 4L19 7" />,
  clock: <path d="M12 3a9 9 0 100 18 9 9 0 000-18zM12 7v5l3 2" />,
  wave: <path d="M3 12h3l2-6 4 12 3-8 2 2h4" />,
  settings: <path d="M12 9a3 3 0 100 6 3 3 0 000-6zM19 12a7 7 0 00-.2-1.6l2-1.6-2-3.4-2.4 1a7 7 0 00-2.7-1.5L13.5 2h-3l-.4 2.9a7 7 0 00-2.7 1.5l-2.4-1-2 3.4 2 1.6a7 7 0 000 3.2l-2 1.6 2 3.4 2.4-1a7 7 0 002.7 1.5l.4 2.9h3l.4-2.9a7 7 0 002.7-1.5l2.4 1 2-3.4-2-1.6c.1-.5.2-1 .2-1.6z" />,
  import: <path d="M12 3v11M7 10l5 5 5-5M5 20h14" />,
};

export function Icon({ name, size = 18, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}
