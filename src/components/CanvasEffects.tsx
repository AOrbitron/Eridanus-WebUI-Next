import React, { useEffect, useRef } from 'react';
import type { ThemeMode } from '@/store/useAppStore';

const ASCII_CHARS = '018#@%&$*+=:-.';

interface Shark {
  x: number;
  y: number;
  angle: number;
  speed: number;
  size: number;
  phase: number;
  tint: 'cool' | 'warm';
}

function evalSharkMask(lx: number, ly: number, wavePhase: number): number {
  const tailFactor = Math.max(0, (0.35 - lx) / 1.35);
  const bend = Math.sin(wavePhase - lx * 4.2) * 0.19 * tailFactor * tailFactor;
  const y = ly - bend;

  // Hammerhead cephalofoil
  if (lx > 0.42 && lx < 0.66) {
    const t = (lx - 0.54) / 0.11;
    const headHalfW = 0.34 * Math.exp(-t * t * 1.4);
    if (Math.abs(y) < headHalfW) return 0.95 - (Math.abs(y) / (headHalfW + 0.05)) * 0.35;
  }

  // Main fuselage
  if (lx > -0.82 && lx < 0.56) {
    const u = (lx + 0.82) / 1.38;
    const bodyW = Math.sin(Math.pow(u, 0.72) * Math.PI) * 0.145 + (u > 0.7 ? 0.04 : 0);
    if (Math.abs(y) < bodyW) return 0.9 - (Math.abs(y) / (bodyW + 0.02)) * 0.3;
  }

  // Swept pectoral fins
  if (lx > -0.06 && lx < 0.28) {
    const finSpan = 0.36 * (1 - Math.abs(lx - 0.12) / 0.22);
    const finSweep = Math.abs(y) - (0.08 + (0.24 - lx) * 0.85);
    if (Math.abs(y) > 0.09 && Math.abs(y) < finSpan + 0.08 && Math.abs(finSweep) < 0.085) {
      return 0.72;
    }
  }

  // Crescent tail fin
  if (lx > -1.06 && lx < -0.72) {
    const tx = (-0.72 - lx) / 0.34;
    const lobe = Math.abs(Math.abs(y) - tx * 0.26);
    if (lobe < 0.075 && Math.abs(y) < 0.3) return 0.78;
  }

  return 0;
}

export const AsciiSharkCanvas: React.FC<{ theme: ThemeMode; className?: string }> = ({
  theme,
  className = '',
}) => {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const sharks: Shark[] = [
      { x: 0.72, y: 0.24, angle: 2.55, speed: 0.04, size: 1.05, phase: 0, tint: 'cool' },
      { x: 0.26, y: 0.78, angle: -0.72, speed: 0.034, size: 0.92, phase: 2.1, tint: 'warm' },
      { x: 0.14, y: 0.36, angle: 0.42, speed: 0.028, size: 0.76, phase: 4.3, tint: 'cool' },
    ];

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const r = parent.getBoundingClientRect();
      canvas.width = Math.max(1, Math.floor(r.width));
      canvas.height = Math.max(1, Math.floor(r.height));
    };
    resize();
    const ro = new ResizeObserver(resize);
    if (canvas.parentElement) ro.observe(canvas.parentElement);

    let raf = 0;
    let last = performance.now();
    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const sec = now * 0.001;
      const w = canvas.width;
      const h = canvas.height;
      const dark = theme === 'dark';

      ctx.clearRect(0, 0, w, h);
      const cell = 11;
      const cols = Math.ceil(w / cell);
      const rows = Math.ceil(h / cell);
      ctx.font = "9px 'JetBrains Mono', Consolas, monospace";
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      if (!reduced) {
        for (const sh of sharks) {
          sh.angle += Math.sin(sec * 0.35 + sh.phase) * 0.0045;
          sh.x += Math.cos(sh.angle) * sh.speed * dt;
          sh.y += Math.sin(sh.angle) * sh.speed * dt;
          if (sh.x < -0.22) sh.x = 1.22;
          if (sh.x > 1.22) sh.x = -0.22;
          if (sh.y < -0.22) sh.y = 1.22;
          if (sh.y > 1.22) sh.y = -0.22;
        }
      }

      const scaleUnit = Math.min(w, h) * 0.34;
      const tickStep = Math.floor(sec * 5);

      for (let r = 0; r < rows; r++) {
        const py = r * cell + cell * 0.5;
        for (let c = 0; c < cols; c++) {
          const px = c * cell + cell * 0.5;
          let best = 0;
          let tint: 'cool' | 'warm' = 'cool';
          for (const sh of sharks) {
            const sx = sh.x * w;
            const sy = sh.y * h;
            const dx = px - sx;
            const dy = py - sy;
            const rad = scaleUnit * sh.size;
            if (dx * dx + dy * dy > rad * rad * 1.45) continue;
            const ca = Math.cos(-sh.angle);
            const sa = Math.sin(-sh.angle);
            const lx = (dx * ca - dy * sa) / rad;
            const ly = (dx * sa + dy * ca) / rad;
            const m = evalSharkMask(lx, ly, sec * 3.4 + sh.phase);
            if (m > best) {
              best = m;
              tint = sh.tint;
            }
          }

          if (best < 0.08) {
            const hVal = Math.abs(Math.sin((c * 12.9898 + r * 78.233) * 43758.5453)) % 1;
            if (hVal > 0.992) {
              ctx.fillStyle = dark ? 'rgba(180,190,210,0.22)' : 'rgba(100,110,125,0.22)';
              ctx.fillRect(c * cell + 4, r * cell + 4, 2, 2);
            }
            continue;
          }

          const ncx = (px / w - 0.5) * 1.55;
          const ncy = (py / h - 0.5) * 1.85;
          const centerFade = Math.min(1, Math.max(0.18, (ncx * ncx + ncy * ncy) * 1.4));
          const alpha = best * centerFade;

          if (dark) {
            ctx.fillStyle =
              tint === 'cool'
                ? `rgba(148, 168, 198, ${alpha * 0.28})`
                : `rgba(186, 174, 158, ${alpha * 0.24})`;
          } else {
            ctx.fillStyle =
              tint === 'cool'
                ? `rgba(130, 146, 170, ${alpha * 0.4})`
                : `rgba(164, 150, 134, ${alpha * 0.36})`;
          }
          ctx.fillRect(c * cell + 0.5, r * cell + 0.5, cell - 1, cell - 1);

          const ch = ASCII_CHARS[Math.floor((c * 7 + r * 13 + tickStep) % ASCII_CHARS.length)];
          ctx.fillStyle = dark
            ? `rgba(235, 240, 248, ${alpha * 0.72})`
            : `rgba(28, 32, 40, ${alpha * 0.66})`;
          ctx.fillText(ch, px, py + 0.5);
        }
      }

      if (!reduced) raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [theme]);

  return <canvas ref={ref} className={`pointer-events-none ${className}`} />;
};

export const SpectralRibbonCanvas: React.FC<{
  theme: ThemeMode;
  strength?: number;
  erodeEdge?: 'right' | 'bottom';
  className?: string;
}> = ({ theme, strength = 0.78, erodeEdge = 'right', className = '' }) => {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const resize = () => {
      const p = canvas.parentElement;
      if (!p) return;
      const r = p.getBoundingClientRect();
      canvas.width = Math.max(1, Math.floor(r.width));
      canvas.height = Math.max(1, Math.floor(r.height));
    };
    resize();
    const ro = new ResizeObserver(resize);
    if (canvas.parentElement) ro.observe(canvas.parentElement);

    let raf = 0;
    const draw = (now: number) => {
      const t = now * 0.0008;
      const w = canvas.width;
      const h = canvas.height;
      const dark = theme === 'dark';

      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = dark ? '#111319' : '#F3F4F7';
      ctx.fillRect(0, 0, w, h);

      const bands = [
        { color: dark ? 'rgba(242,197,124,0.34)' : 'rgba(242,197,124,0.42)', amp: 0.22, freq: 1.6, off: 0, y: 0.36 },
        { color: dark ? 'rgba(124,212,230,0.34)' : 'rgba(124,212,230,0.42)', amp: 0.24, freq: 1.9, off: 1.3, y: 0.48 },
        { color: dark ? 'rgba(180,142,232,0.28)' : 'rgba(180,142,232,0.34)', amp: 0.2, freq: 1.4, off: 2.6, y: 0.6 },
        { color: dark ? 'rgba(125,226,199,0.28)' : 'rgba(125,226,199,0.34)', amp: 0.18, freq: 2.1, off: 3.9, y: 0.42 },
      ];
      ctx.save();
      ctx.filter = 'blur(18px)';
      for (const b of bands) {
        ctx.beginPath();
        for (let x = 0; x <= w; x += 18) {
          const nx = x / Math.max(w, 1);
          const y = h * b.y + Math.sin(nx * Math.PI * b.freq + t + b.off) * h * b.amp;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = b.color;
        ctx.lineWidth = Math.max(20, h * 0.24) * strength;
        ctx.stroke();
      }
      ctx.restore();

      // Parallel thin-film contour interference lines
      ctx.save();
      ctx.strokeStyle = dark ? 'rgba(255,255,255,0.08)' : 'rgba(20,24,32,0.06)';
      ctx.lineWidth = 1;
      for (let k = -2; k <= 2; k++) {
        ctx.beginPath();
        for (let x = 0; x <= w; x += 14) {
          const nx = x / Math.max(w, 1);
          const y = h * 0.48 + k * 7 + Math.sin(nx * 5.2 + t * 0.9) * h * 0.14;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ctx.restore();

      // Wave-like stepped pixel-glitch erosion
      ctx.fillStyle = dark ? 'rgba(14,16,20,0.92)' : 'rgba(255,255,255,0.9)';
      if (erodeEdge === 'right') {
        const rowH = 4;
        const rows = Math.ceil(h / rowH);
        for (let r = 0; r < rows; r++) {
          const ny = r / Math.max(rows, 1);
          const hash = Math.abs(Math.sin(r * 19.31 + Math.floor(t * 2.5) * 0.13)) % 1;
          const creep = 0.12 + Math.sin(ny * 7 + t * 1.1) * 0.06 + hash * 0.13;
          const bx = w * (1 - creep);
          ctx.fillRect(bx, r * rowH, w - bx, rowH);
        }
      } else {
        const colW = 6;
        const cols = Math.ceil(w / colW);
        for (let c = 0; c < cols; c++) {
          const nx = c / Math.max(cols, 1);
          const hash = Math.abs(Math.sin(c * 23.7 + Math.floor(t * 2.5) * 0.17)) % 1;
          const rise = 0.08 + Math.sin(nx * 10 + t * 1.3) * 0.025 + hash * 0.07;
          const bh = h * rise;
          ctx.fillRect(c * colW, h - bh, colW, bh);
        }
      }

      if (!reduced) raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [theme, strength, erodeEdge]);

  return <canvas ref={ref} className={`pointer-events-none ${className}`} />;
};

export const GlitchSweepOverlay: React.FC<{ pulse: number; theme: ThemeMode }> = ({
  pulse,
  theme,
}) => {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!pulse) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const r = canvas.parentElement?.getBoundingClientRect();
    if (!r) return;
    canvas.width = Math.max(1, Math.floor(r.width));
    canvas.height = Math.max(1, Math.floor(r.height));

    let progress = 1.0;
    let last = performance.now();
    let raf = 0;

    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      progress = Math.max(0, progress - dt * 2.8);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (progress > 0.01) {
        const bandX = canvas.width * progress;
        const rowH = 6;
        const rows = Math.ceil(canvas.height / rowH);
        for (let i = 0; i < rows; i++) {
          const jitter = ((Math.sin(i * 12.7 + progress * 9) + 1) * 0.5) * 90;
          ctx.fillStyle = theme === 'dark' ? 'rgba(14,16,20,0.62)' : 'rgba(255,255,255,0.62)';
          ctx.fillRect(bandX - jitter, i * rowH, 46 + jitter * 0.6, rowH);
          if (i % 5 === 0) {
            ctx.fillStyle = 'rgba(124,212,230,0.34)';
            ctx.fillRect(bandX - jitter - 14, i * rowH, 14, rowH);
          }
        }
        raf = requestAnimationFrame(step);
      }
    };

    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [pulse, theme]);

  return (
    <canvas
      ref={ref}
      className="fixed inset-0 w-full h-full pointer-events-none z-50"
      aria-hidden="true"
    />
  );
};
