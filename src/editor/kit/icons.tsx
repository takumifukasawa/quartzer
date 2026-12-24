/** 12 px icons in the current text colour. */
const icon = (d: string, fill = false) => (
  <svg
    width="12"
    height="12"
    viewBox="0 0 12 12"
    fill={fill ? 'currentColor' : 'none'}
    stroke={fill ? 'none' : 'currentColor'}
    strokeWidth="1.4"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d={d} />
  </svg>
);
export const Icons = {
  play: icon('M3 1.5v9l7.5-4.5z', true),
  stop: icon('M2.5 2.5h7v7h-7z', true),
  undo: icon('M4 2 1.5 4.5 4 7M1.5 4.5h6a3 3 0 0 1 0 6H5'),
  redo: icon('M8 2l2.5 2.5L8 7M10.5 4.5h-6a3 3 0 0 0 0 6H7'),
  loop: icon(
    'M8.5 1 10.5 3l-2 2M10.5 3H4a2.5 2.5 0 0 0-2.5 2.5M3.5 11l-2-2 2-2M1.5 9H8a2.5 2.5 0 0 0 2.5-2.5',
  ),
  add: icon('M6 2v8M2 6h8'),
  close: icon('M2.5 2.5l7 7M9.5 2.5l-7 7'),
  left: icon('M7.5 2.5 4 6l3.5 3.5'),
  right: icon('M4.5 2.5 8 6 4.5 9.5'),
  down: icon('M2.5 4.5 6 8l3.5-3.5'),
  lock: icon('M3 5.5h6v5H3zM4.2 5.5V3.8a1.8 1.8 0 0 1 3.6 0v1.7'),
  unlock: icon('M3 5.5h6v5H3zM4.2 5.5V3.8A1.8 1.8 0 0 1 7.6 3'),
  pencil: icon('M2 10l.6-2.4L8.2 2l1.8 1.8-5.6 5.6z'),
  dice: icon('M2 2h8v8H2zM4.3 4.3h.01M7.7 7.7h.01M7.7 4.3h.01M4.3 7.7h.01'),
  save: icon('M6 1.5v6M3.5 5 6 7.5 8.5 5M2 10.5h8'),
  vary: icon('M1 6c1.2-4 2.6-4 5 0s3.8 4 5 0'),
  power: icon('M6 1.5v4M3.4 3.2a3.8 3.8 0 1 0 5.2 0'),
  record: icon('M6 2a4 4 0 1 0 0 8 4 4 0 0 0 0-8z', true),
  metronome: icon('M4.2 1.5h3.6l2 9H2.2zM6 7.5l3.5-5'),
  countIn: icon('M1.5 8.5v2M4.5 8.5v2M7.5 8.5v2M10.5 1.5v9'),
  keys: icon('M1.5 2h9v8h-9zM4.5 2v4.5M7.5 2v4.5M4.5 6.5V10M7.5 6.5V10'),
  midi: icon(
    'M6 1.2a4.8 4.8 0 1 0 0 9.6 4.8 4.8 0 0 0 0-9.6zM3.4 6h.01M4.2 7.9h.01M6 8.6h.01M7.8 7.9h.01M8.6 6h.01',
  ),
  check: icon('M2 6.5 4.8 9 10 3'),
} as const;
