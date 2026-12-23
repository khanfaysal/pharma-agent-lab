/**
 * The capsule: MedIndex's own mark and hero artwork. Drawn rather than
 * photographed, so nothing on the page implies a patient, a clinic or a product
 * that is not ours.
 */

function Capsule({ x, y, w, h, top, bottom }: {
  x: number; y: number; w: number; h: number; top: string; bottom: string;
}) {
  const r = w / 2;
  const mid = y + h / 2;
  return (
    <>
      <path d={`M${x} ${mid}V${y + r}a${r} ${r} 0 0 1 ${w} 0V${mid}Z`} fill={top} />
      <path d={`M${x} ${mid}V${y + h - r}a${r} ${r} 0 0 0 ${w} 0V${mid}Z`} fill={bottom} />
    </>
  );
}

export function LogoMark({ className = 'h-8 w-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <g transform="rotate(38 16 16)">
        <Capsule x={9.5} y={2} w={13} h={28} top="var(--color-navy-600)" bottom="var(--color-apricot)" />
      </g>
    </svg>
  );
}

const NAVY = 'var(--color-navy-800)';
const BLUE = 'var(--color-navy-400)';
const PALE = 'var(--color-navy-200)';
const MIST = 'var(--color-navy-50)';
const WARM = 'var(--color-apricot)';

/** Columns of capsules running past every edge, like stock on a shelf. */
export function CapsuleField({ className = '' }: { className?: string }) {
  const columns: Array<{ x: number; from: number; pairs: Array<[string, string]> }> = [
    { x: 24, from: -120, pairs: [[BLUE, PALE], [MIST, BLUE], [WARM, MIST]] },
    { x: 128, from: -30, pairs: [[MIST, WARM], [BLUE, NAVY], [PALE, BLUE]] },
    { x: 232, from: -170, pairs: [[PALE, MIST], [WARM, PALE], [BLUE, MIST]] },
    { x: 336, from: -70, pairs: [[BLUE, NAVY], [MIST, PALE], [WARM, BLUE]] },
    { x: 440, from: -140, pairs: [[WARM, MIST], [PALE, BLUE], [MIST, NAVY]] },
  ];
  return (
    <svg
      viewBox="0 0 544 480" preserveAspectRatio="xMidYMid slice"
      className={`block bg-navy-600 ${className}`} aria-hidden="true"
    >
      {columns.map(({ x, from, pairs }) => pairs.map(([top, bottom], i) => (
        <Capsule key={`${x}-${i}`} x={x} y={from + i * 224} w={80} h={204} top={top} bottom={bottom} />
      )))}
    </svg>
  );
}
