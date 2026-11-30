import type { ReactElement } from 'react';
// Generated embroidery-style patterns inspired by Amazigh motifs (diamond lattice,
// cross stitch, zigzag bands). Deterministic per seed, so a piece always gets the same art.

const C = { indigo: '#1f2b5e', deep: '#121733', saffron: '#e6a417', madder: '#a8323e', ivory: '#f3eee4', henna: '#6b3f22' };

const rand = (seed: number) => {
  let s = (Math.abs(Math.floor(seed)) * 7919) % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
};

export const seedFrom = (text: string) => {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
  return Math.abs(h) + 1;
};

type Variant = 'lattice' | 'bands';

export const HeritageMotif = ({ seed = 7, variant = 'lattice', className = '', label }: { seed?: number; variant?: Variant; className?: string; label?: string }) => {
  const r = rand(seed);
  const W = 400, H = 500;
  const shapes: ReactElement[] = [];
  let bg = C.indigo;

  if (variant === 'lattice') {
    bg = [C.madder, C.indigo, C.deep][Math.floor(r() * 3)];
    const thread = bg === C.madder ? [C.ivory, C.saffron, C.indigo] : [C.saffron, C.madder, C.ivory];
    const s = 34 + Math.floor(r() * 14);
    let k = 0;
    for (let y = -s; y < H + s; y += s) {
      const offset = Math.round(y / s) % 2 ? s / 2 : 0;
      for (let x = offset - s; x < W + s; x += s) {
        const c = thread[Math.abs(Math.round((x + y) / s)) % 3];
        const d = s / 2.4;
        shapes.push(<path key={k++} d={`M${x} ${y - d}L${x + d} ${y}L${x} ${y + d}L${x - d} ${y}Z`} fill="none" stroke={c} strokeWidth={3} />);
        shapes.push(<path key={k++} d={`M${x - 5} ${y - 5}l10 10M${x + 5} ${y - 5}l-10 10`} stroke={c} strokeWidth={2} />);
      }
    }
    shapes.push(<rect key={k++} x={0} y={H * 0.42} width={W} height={H * 0.16} fill={bg} opacity={0.88} />);
    for (let x = 10; x < W; x += 26) shapes.push(<path key={k++} d={`M${x} ${H * 0.5}l9-14 9 14-9 14z`} fill={thread[1]} />);
  } else {
    bg = C.ivory;
    const cols = [C.madder, C.indigo, C.saffron, C.henna];
    let y = 0, k = 0;
    while (y < H) {
      const h = 20 + Math.floor(r() * 60);
      const c = cols[Math.floor(r() * cols.length)];
      shapes.push(<rect key={k++} x={0} y={y} width={W} height={h} fill={c} />);
      if (h > 34) {
        const c2 = c === C.saffron ? C.indigo : C.ivory;
        const st = h * 0.9;
        let d = `M0 ${y + h * 0.75}`;
        for (let x = 0; x <= W + st; x += st) d += `L${x + st / 2} ${y + h * 0.25}L${x + st} ${y + h * 0.75}`;
        shapes.push(<path key={k++} d={d} fill="none" stroke={c2} strokeWidth={4} />);
      }
      y += h + 6 + Math.floor(r() * 10);
    }
  }

  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" className={className} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <rect width={W} height={H} fill={bg} />
      {shapes}
    </svg>
  );
};

export const BrandMark = ({ className = 'h-7 w-7' }: { className?: string }) => (
  <svg viewBox="0 0 28 28" className={className} aria-hidden>
    <path d="M14 2 26 14 14 26 2 14Z" fill="none" stroke={C.saffron} strokeWidth={2.5} />
    <path d="M14 9 19 14 14 19 9 14Z" fill={C.madder} />
  </svg>
);
