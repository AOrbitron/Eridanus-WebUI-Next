import React, { useEffect, useRef } from 'react';
import type { AmbientBackdrop, ThemeMode } from '@/store/useAppStore';

/* ============================================================================
 * 1. Monochrome ASCII-Mosaic Jellyfish School (Boids Flocking + 2D Ocean Curl
 *    Noise + Per-Visit Random Spawn + Multi-Scale Big/Medium/Baby Jellyfish)
 * ============================================================================ */

const JELLY_CHARS = ' .:-=+*#%@';

interface Jellyfish {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number; // underlying 2D ocean travel direction (Boids + curl flow)
  angVel: number;
  bellTilt: number; // real visual bell pitch from straight-up (-PI/2), strictly within [-0.86, +0.86]
  pulsePhase: number; // phase-continuous contraction cycle
  pulseAmp: number; // contraction amplitude: ~1.0 when climbing, ~0.42 relaxed parachute when sinking
  tentacleDrift: number; // smoothed lateral fluid drag curving tentacles behind sideways drift
  baseSpeed: number;
  size: number;
  depthAlpha: number;
  pulseRate: number;
  indivSeed: number;
  tint: 'cool' | 'warm';
  tentacleCount: number;
}

/**
 * Smooth multi-octave 2D ocean streamfunction ψ(x, y).
 * Taking its curl (∂ψ/∂y, -∂ψ/∂x) yields a divergence-free ocean current field
 * with organic meandering streams and zero artificial sinks/traps.
 */
function oceanStreamPotential(x: number, y: number): number {
  return (
    Math.sin(x * 1.15 + y * 0.45) * 0.5 +
    Math.cos(x * 0.55 - y * 1.25 + 1.7) * 0.38 +
    Math.sin(x * 1.95 - y * 1.6 + 3.1) * 0.18
  );
}

function evalOceanCurlFlow(x: number, y: number, sec: number, seedOff: number): { fx: number; fy: number } {
  const sx = x * 1.25 + seedOff * 0.37 + sec * 0.045;
  const sy = y * 1.25 + seedOff * 0.61 - sec * 0.032;
  const e = 0.05;
  const dPsiDy = (oceanStreamPotential(sx, sy + e) - oceanStreamPotential(sx, sy - e)) / (2 * e);
  const dPsiDx = (oceanStreamPotential(sx + e, sy) - oceanStreamPotential(sx - e, sy)) / (2 * e);
  const mag = Math.hypot(dPsiDy, -dPsiDx) || 1;
  return { fx: dPsiDy / mag, fy: -dPsiDx / mag };
}

/**
 * Evaluate jellyfish density [0..1] in local upright-bell coordinates:
 *   +ly = upward umbrella bell apex (always broadly upward/diagonally upward!)
 *   -ly = trailing oral arms & slender tentacles drifting naturally below in the current
 */
function evalJellyfishMask(
  lx: number,
  ly: number,
  pulsePhase: number,
  tentacleDrift: number,
  tentacleCount: number,
  pulseAmp: number,
): number {
  const rawSin = 0.5 + 0.5 * Math.sin(pulsePhase);
  const contract = Math.pow(rawSin, 2.0) * pulseAmp;
  // When sinking gently (low pulseAmp), bell relaxes wider like a soft open parachute
  const parachuteOpen = (1 - pulseAmp) * 0.055;

  // 1. Translucent Umbrella Bell Dome
  const bellH = 0.44 + 0.06 * contract - parachuteOpen * 0.45;
  const bellW = 0.44 - 0.09 * contract + parachuteOpen;
  if (ly >= -0.07 && ly <= bellH + 0.04) {
    const ny = (ly + 0.04) / (bellH + 0.04);
    if (ny >= 0 && ny <= 1.02) {
      const rimScallop = Math.sin(lx * 22.0 + pulsePhase * 0.35) * 0.016 * (1 - ny);
      const halfW = bellW * Math.pow(Math.max(0, 1 - Math.pow(ny, 1.85)), 0.52) + rimScallop;
      const ax = Math.abs(lx);
      if (ax < halfW) {
        const edgeRatio = ax / Math.max(halfW, 0.001);
        const wall = Math.pow(edgeRatio, 1.55) * 0.62;
        const rim = Math.exp(-Math.pow((ny - 0.08) * 8.0, 2)) * 0.65;
        const apex = Math.exp(-Math.pow((ny - 0.84) * 4.5, 2)) * 0.38;
        const radial = Math.pow(0.5 + 0.5 * Math.cos(lx * 20.0), 6.0) * (0.24 + 0.32 * (1 - ny));
        return Math.min(1, 0.22 + wall + rim + apex + radial);
      }
    }
  }

  // 2. Trailing Oral Arms & Slender Tentacles billowing organically beneath the bell
  if (ly < 0.02 && ly > -1.32) {
    const dist = -ly;
    const curveOffset = tentacleDrift * dist * dist * 0.52;
    const spread = 1 + (1 - pulseAmp) * 0.16;
    let maxT = 0;

    // Central frilled oral arms (only for medium/large jellyfish)
    if (tentacleCount >= 4) {
      for (let a = -1; a <= 1; a += 2) {
        const len = 0.74;
        if (dist < len) {
          const prog = dist / len;
          const sway =
            curveOffset +
            a * 0.06 * spread * (1 - prog * 0.45) +
            Math.sin(pulsePhase * 0.9 - dist * 5.6 + a * 0.9) * (0.05 + prog * 0.14);
          const armW = (0.048 + 0.016 * Math.sin(dist * 24.0)) * (1 - prog * 0.72);
          const d = Math.abs(lx - sway);
          if (d < armW) {
            const val = (1 - d / armW) * (1 - prog * 0.65) * 0.78;
            if (val > maxT) maxT = val;
          }
        }
      }
    }

    // Slender trailing tentacles distributed across bell rim
    for (let i = 0; i < tentacleCount; i++) {
      const frac = tentacleCount === 1 ? 0 : (i / (tentacleCount - 1)) * 2 - 1; // -1..+1
      const anchor = frac * 0.31 * spread;
      const len = 0.78 + (i % 2 === 0 ? 0.34 : 0.14);
      if (dist >= len) continue;
      const prog = dist / len;
      const baseAnchor = anchor * (1 - 0.18 * contract) * (1 - prog * 0.22);
      const sway =
        curveOffset +
        baseAnchor +
        Math.sin(pulsePhase * 0.85 - dist * 4.8 + i * 1.25) * (0.04 + prog * 0.17) +
        Math.cos(pulsePhase * 0.42 - dist * 2.2 + i * 0.7) * 0.028 * prog;
      const tWidth = (tentacleCount <= 3 ? 0.062 : 0.032) * (1 - prog * 0.52);
      const d = Math.abs(lx - sway);
      if (d < tWidth) {
        const val = (1 - d / tWidth) * (1 - prog * 0.64) * (tentacleCount <= 3 ? 0.78 : 0.74);
        if (val > maxT) maxT = val;
      }
    }

    return maxT;
  }

  return 0;
}

export const AsciiJellyfishCanvas: React.FC<{
  theme: ThemeMode;
  className?: string;
}> = ({ theme, className = '' }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  const themeRef = useRef<ThemeMode>(theme);
  themeRef.current = theme;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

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

    // Multi-scale jellyfish specs: 2 large hero + 3 medium + 5 nimble baby jellyfish
    const specs: Array<{
      size: number;
      depthAlpha: number;
      baseSpeed: number;
      pulseRate: number;
      tint: 'cool' | 'warm';
      tentacleCount: number;
    }> = [
      { size: 1.00, depthAlpha: 1.00, baseSpeed: 0.034, pulseRate: 1.32, tint: 'cool', tentacleCount: 6 },
      { size: 0.88, depthAlpha: 0.94, baseSpeed: 0.031, pulseRate: 1.24, tint: 'warm', tentacleCount: 6 },
      { size: 0.62, depthAlpha: 0.84, baseSpeed: 0.039, pulseRate: 1.56, tint: 'cool', tentacleCount: 4 },
      { size: 0.56, depthAlpha: 0.80, baseSpeed: 0.037, pulseRate: 1.68, tint: 'warm', tentacleCount: 4 },
      { size: 0.52, depthAlpha: 0.76, baseSpeed: 0.038, pulseRate: 1.62, tint: 'cool', tentacleCount: 4 },
      { size: 0.34, depthAlpha: 0.68, baseSpeed: 0.045, pulseRate: 2.12, tint: 'cool', tentacleCount: 3 },
      { size: 0.30, depthAlpha: 0.62, baseSpeed: 0.044, pulseRate: 2.28, tint: 'warm', tentacleCount: 3 },
      { size: 0.32, depthAlpha: 0.64, baseSpeed: 0.042, pulseRate: 2.04, tint: 'cool', tentacleCount: 3 },
      { size: 0.27, depthAlpha: 0.58, baseSpeed: 0.047, pulseRate: 2.42, tint: 'warm', tentacleCount: 3 },
      { size: 0.29, depthAlpha: 0.60, baseSpeed: 0.044, pulseRate: 2.22, tint: 'cool', tentacleCount: 3 },
    ];

    // True per-visit randomness: fresh Poisson-disc well-spaced spawn + diverse headings + random ocean current seed
    const initAspect = canvas.width / Math.max(canvas.height, 1);
    const initInvAspect = canvas.height / Math.max(canvas.width, 1);
    const globalFlowSeed = Math.random() * 600;
    const jellies: Jellyfish[] = [];

    for (const sp of specs) {
      let bx = 0.5;
      let by = 0.5;
      let bestMinD = -1;
      for (let k = 0; k < 28; k++) {
        const cx = 0.14 + Math.random() * 0.72;
        const cy = 0.16 + Math.random() * 0.68;
        let md = 99;
        for (const o of jellies) {
          md = Math.min(md, Math.hypot((cx - o.x) * initAspect, cy - o.y));
        }
        if (md > bestMinD) {
          bestMinD = md;
          bx = cx;
          by = cy;
        }
      }
      // Random tangential/varied opening heading so they never rush the center on load
      const away = Math.atan2(by - 0.5, (bx - 0.5) * initAspect);
      const angle = away + (Math.random() < 0.5 ? 1 : -1) * (0.75 + Math.random() * 1.05);
      const speedJitter = sp.baseSpeed * (0.9 + Math.random() * 0.2);
      const initVx = Math.cos(angle) * speedJitter * initInvAspect;
      const initVy = Math.sin(angle) * speedJitter;
      // Realistic initial bell tilt: always broadly upright (within +/-45 deg), leaning into horizontal drift
      const initTilt = Math.max(-0.78, Math.min(0.78, Math.cos(angle) * 0.62));
      const initClimbing = initVy < 0;

      jellies.push({
        x: bx,
        y: by,
        vx: initVx,
        vy: initVy,
        angle,
        angVel: 0,
        bellTilt: initTilt,
        pulsePhase: Math.random() * Math.PI * 2,
        pulseAmp: initClimbing ? 0.92 : 0.46,
        tentacleDrift: -Math.cos(angle) * 0.22,
        baseSpeed: speedJitter,
        size: sp.size,
        depthAlpha: sp.depthAlpha,
        pulseRate: sp.pulseRate * (0.92 + Math.random() * 0.16),
        indivSeed: globalFlowSeed + (Math.random() - 0.5) * 1.8,
        tint: sp.tint,
        tentacleCount: sp.tentacleCount,
      });
    }

    let raf = 0;
    let last = performance.now();
    let lastDraw = 0;

    const draw = (now: number) => {
      if (document.hidden) {
        last = now;
        raf = requestAnimationFrame(draw);
        return;
      }
      if (now - lastDraw < 33 && lastDraw !== 0) {
        raf = requestAnimationFrame(draw);
        return;
      }
      lastDraw = now;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const sec = now * 0.001;
      const w = canvas.width;
      const h = canvas.height;
      const dark = themeRef.current === 'dark';

      ctx.clearRect(0, 0, w, h);
      const cell = 11;
      const cols = Math.ceil(w / cell);
      const rows = Math.ceil(h / cell);
      ctx.font = "9.5px 'LXGW WenKai Mono', Consolas, monospace";
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      if (!reduced) {
        const aspect = w / Math.max(h, 1);
        const invAspect = h / Math.max(w, 1);

        // Snapshot positions/angles so Boids forces evaluate symmetrically across all jellyfish
        const snap = jellies.map((j) => ({
          x: j.x,
          y: j.y,
          angle: j.angle,
          size: j.size,
        }));

        for (let i = 0; i < jellies.length; i++) {
          const jf = jellies[i];
          const fwdX = Math.cos(jf.angle);
          const fwdY = Math.sin(jf.angle);

          // Biological climb vs relaxed parachute-sink ratio:
          // climbFactor = 1.0 when moving upward (vy < 0), -> 0.0 when gently parachuting downward (vy > 0)
          const climbFactor = Math.max(0, Math.min(1, 0.5 - fwdY * 0.72));

          // Phase-continuous bell contraction: livelier rhythm while climbing, leisurely open-umbrella beat while sinking
          const effectivePulseRate = jf.pulseRate * (0.54 + 0.52 * climbFactor);
          jf.pulsePhase += dt * effectivePulseRate;
          const targetPulseAmp = 0.40 + 0.60 * climbFactor;
          jf.pulseAmp += (targetPulseAmp - jf.pulseAmp) * Math.min(1, dt * 2.2);

          // Real jellyfish thrust peaks right after contraction when climbing; parachutes gently & slower when descending
          const thrust = Math.pow(0.5 + 0.5 * Math.sin(jf.pulsePhase - 0.45), 2.0);
          const climbSpeed = jf.baseSpeed * (0.44 + 1.12 * thrust);
          const sinkSpeed = jf.baseSpeed * (0.56 + 0.24 * thrust);
          const speed = sinkSpeed + (climbSpeed - sinkSpeed) * climbFactor;

          // 1. Divergence-free 2D ocean curl-noise current (unique every visit + slowly evolving)
          const flow = evalOceanCurlFlow(jf.x * aspect, jf.y, sec, jf.indivSeed);

          // 2. Reynolds Boids Flocking tailored for a loose organic jellyfish smack:
          //    Separation (strong, prevents overlap) + Alignment (soft, natural peer drift) + Cohesion (very faint)
          let sepX = 0;
          let sepY = 0;
          let aliX = 0;
          let aliY = 0;
          let aliW = 0;
          let cohX = 0;
          let cohY = 0;
          let cohN = 0;
          const sepRadius = 0.22 + jf.size * 0.14;
          const flockRadius = 0.54;

          for (let j = 0; j < snap.length; j++) {
            if (i === j) continue;
            const o = snap[j];
            const dx = (jf.x - o.x) * aspect;
            const dy = jf.y - o.y;
            const d = Math.hypot(dx, dy);
            if (d < 1e-5) continue;
            if (d < sepRadius) {
              const wSep = Math.pow(1 - d / sepRadius, 1.5);
              sepX += (dx / d) * wSep;
              sepY += (dy / d) * wSep;
            } else if (d < flockRadius) {
              const sim = 1 - Math.min(0.7, Math.abs(jf.size - o.size));
              aliX += Math.cos(o.angle) * sim;
              aliY += Math.sin(o.angle) * sim;
              aliW += sim;
              if (d > sepRadius * 1.35) {
                cohX += -dx / d;
                cohY += -dy / d;
                cohN++;
              }
            }
          }
          if (aliW > 0) {
            aliX /= aliW;
            aliY /= aliW;
          }
          if (cohN > 0) {
            cohX /= cohN;
            cohY /= cohN;
          }

          // 3. Outward-aware soft boundary return current (graceful wide bank back inside, never vanishes)
          let wallX = 0;
          let wallY = 0;
          const mX = 0.19;
          const mY = 0.23;
          if (jf.x < mX) {
            const p = (mX - jf.x) / mX;
            wallX += p * 3.0 + Math.max(0, -fwdX) * (1.8 + p * 4.0);
          } else if (jf.x > 1 - mX) {
            const p = (jf.x - (1 - mX)) / mX;
            wallX -= p * 3.0 + Math.max(0, fwdX) * (1.8 + p * 4.0);
          }
          if (jf.y < mY) {
            const p = (mY - jf.y) / mY;
            wallY += p * 3.0 + Math.max(0, -fwdY) * (1.8 + p * 4.0);
          } else if (jf.y > 1 - mY) {
            const p = (jf.y - (1 - mY)) / mY;
            wallY -= p * 3.0 + Math.max(0, fwdY) * (1.8 + p * 4.0);
          }
          const wallUrgency = Math.min(1, Math.hypot(wallX, wallY) * 0.45);
          const interiorScale = 1 - wallUrgency * 0.9;

          // 4. Blend forward persistence + ocean curl flow + Boids forces + soft wall return
          const dirX =
            fwdX * (0.6 * interiorScale) +
            (flow.fx * 0.56 + sepX * 1.1 + aliX * 0.28 + cohX * 0.1) * interiorScale +
            wallX;
          const dirY =
            fwdY * (0.6 * interiorScale) +
            (flow.fy * 0.56 + sepY * 1.1 + aliY * 0.28 + cohY * 0.1) * interiorScale +
            wallY;

          const desiredAngle = Math.atan2(dirY, dirX);
          let diff = Math.atan2(
            Math.sin(desiredAngle - jf.angle),
            Math.cos(desiredAngle - jf.angle),
          );
          // Near walls/corners, always bank toward open interior side (never turn into a corner)
          if (Math.abs(diff) > 2.35) {
            const cross = fwdX * (0.5 - jf.y) - fwdY * ((0.5 - jf.x) * aspect);
            diff = (cross >= 0 ? 1 : -1) * Math.abs(diff);
          }

          // 5. Speed-coupled minimum turning radius prevents spinning in place
          const minR = (0.14 + jf.size * 0.03) * (1 - wallUrgency * 0.35);
          const maxAngVel = speed / minR;
          const targetAngVel = Math.max(-maxAngVel, Math.min(maxAngVel, diff * 1.45));
          jf.angVel += (targetAngVel - jf.angVel) * Math.min(1, dt * 4.2);
          jf.angle += jf.angVel * dt;

          // Aspect-correct motion across the tank
          jf.vx += (Math.cos(jf.angle) * speed * invAspect - jf.vx) * Math.min(1, dt * 4.8);
          jf.vy += (Math.sin(jf.angle) * speed - jf.vy) * Math.min(1, dt * 4.8);
          jf.x += jf.vx * dt;
          jf.y += jf.vy * dt;

          // Real-world upright bell orientation:
          // - Climbing / diagonal upward: bell leans naturally into swim direction (max +/-50 deg)
          // - Parachuting / gently descending: bell stays gracefully upright with soft lateral drift lean (max +/-26 deg)
          const vxNorm = jf.vx * aspect;
          const vyNorm = jf.vy;
          const spdNorm = Math.max(0.008, Math.hypot(vxNorm, vyNorm));
          const climbTilt = Math.max(-0.86, Math.min(0.86, Math.atan2(vxNorm, Math.max(0.008, -vyNorm)) * 0.85));
          const sinkTilt = Math.max(-0.45, Math.min(0.45, (vxNorm / spdNorm) * 0.42));
          const desiredTilt = sinkTilt + (climbTilt - sinkTilt) * climbFactor;
          jf.bellTilt += (desiredTilt - jf.bellTilt) * Math.min(1, dt * 2.4);

          // Physical fluid drag curves trailing tentacles naturally opposite to sideways drift
          const bellAngle = -Math.PI / 2 + jf.bellTilt;
          const bFx = Math.cos(bellAngle);
          const bFy = Math.sin(bellAngle);
          const lateralSlip = (-vxNorm * bFy + vyNorm * bFx) / spdNorm;
          const targetDrift = Math.max(-0.78, Math.min(0.78, -lateralSlip * 0.55 - (desiredTilt - jf.bellTilt) * 0.45));
          jf.tentacleDrift += (targetDrift - jf.tentacleDrift) * Math.min(1, dt * 3.0);

          // Safety clamp for extreme tab-sleep resume
          if (jf.x < 0.03) jf.x = 0.03;
          else if (jf.x > 0.97) jf.x = 0.97;
          if (jf.y < 0.04) jf.y = 0.04;
          else if (jf.y > 0.96) jf.y = 0.96;
        }
      }

      const scaleUnit = Math.min(w, h) * 0.30;

      for (let r = 0; r < rows; r++) {
        const py = r * cell + cell * 0.5;
        for (let c = 0; c < cols; c++) {
          const px = c * cell + cell * 0.5;
          let best = 0;
          let bestAlpha = 0;
          let tint: 'cool' | 'warm' = 'cool';

          for (const jf of jellies) {
            const jx = jf.x * w;
            const jy = jf.y * h;
            const dx = px - jx;
            const dy = py - jy;
            const rad = scaleUnit * jf.size;
            if (dx * dx + dy * dy > rad * rad * 1.95) continue;

            const bellAngle = -Math.PI / 2 + jf.bellTilt;
            const fx = Math.cos(bellAngle);
            const fy = Math.sin(bellAngle);
            const ly = (dx * fx + dy * fy) / rad;
            const lx = (-dx * fy + dy * fx) / rad;
            const m = evalJellyfishMask(
              lx,
              ly,
              jf.pulsePhase,
              jf.tentacleDrift,
              jf.tentacleCount,
              jf.pulseAmp,
            );
            const weighted = m * jf.depthAlpha;
            if (weighted > bestAlpha) {
              bestAlpha = weighted;
              best = m;
              tint = jf.tint;
            }
          }

          if (bestAlpha < 0.06) {
            let hInt = Math.imul(c + 37, 374761393) ^ Math.imul(r + 91, 668265263);
            hInt = Math.imul(hInt ^ (hInt >>> 13), 1274126177);
            const hv = ((hInt ^ (hInt >>> 16)) >>> 0) / 4294967295;
            if (hv > 0.9965) {
              const tw = 0.4 + 0.6 * Math.sin(sec * 1.4 + hv * 60);
              ctx.fillStyle = dark
                ? `rgba(180, 190, 210, ${0.20 * tw})`
                : `rgba(32, 34, 38, ${0.22 * tw})`;
              ctx.fillRect(c * cell + 4, r * cell + 4, 2, 2);
            }
            continue;
          }

          // Dark mode: crisp monochrome silver/slate; Light mode: pure monochrome black & graphite grey (zero foreign hues!)
          if (dark) {
            ctx.fillStyle =
              tint === 'cool'
                ? `rgba(148, 168, 198, ${bestAlpha * 0.28})`
                : `rgba(186, 174, 158, ${bestAlpha * 0.24})`;
          } else {
            ctx.fillStyle =
              tint === 'cool'
                ? `rgba(20, 21, 24, ${bestAlpha * 0.22})`
                : `rgba(64, 66, 72, ${bestAlpha * 0.18})`;
          }
          ctx.fillRect(c * cell + 0.5, r * cell + 0.5, cell - 1, cell - 1);

          const chIdx = Math.min(
            JELLY_CHARS.length - 1,
            Math.max(1, Math.floor(best * (JELLY_CHARS.length - 1))),
          );
          const ch = JELLY_CHARS[chIdx];
          ctx.fillStyle = dark
            ? `rgba(235, 240, 248, ${bestAlpha * 0.76})`
            : tint === 'cool'
              ? `rgba(14, 15, 18, ${bestAlpha * 0.88})`
              : `rgba(42, 44, 49, ${bestAlpha * 0.80})`;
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
  }, []);

  return <canvas ref={ref} className={`pointer-events-none ${className}`} />;
};

/* ============================================================================
 * 2. Unified Global Full-Viewport Ambient Backdrop
 * ============================================================================ */

export const GlobalAmbientBackdrop: React.FC<{
  backdrop: AmbientBackdrop;
  theme: ThemeMode;
}> = ({ backdrop, theme }) => {
  if (backdrop === 'clean') {
    return (
      <div
        className="fixed inset-0 z-0 pointer-events-none m-microgrid"
        style={{ background: 'var(--bg)' }}
        aria-hidden="true"
      />
    );
  }
  return (
    <div
      className="fixed inset-0 z-0 pointer-events-none m-microgrid"
      style={{ background: 'var(--bg)' }}
      aria-hidden="true"
    >
      <AsciiJellyfishCanvas theme={theme} className="absolute inset-0 w-full h-full" />
    </div>
  );
};

/* ============================================================================
 * 3. Theme-Toggle Glitch Sweep Overlay
 * ============================================================================ */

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
        const rowH = 4;
        const rows = Math.ceil(canvas.height / rowH);
        for (let i = 0; i < rows; i++) {
          const jitter = ((Math.sin(i * 19.7 + progress * 11) + 1) * 0.5) * 95;
          ctx.fillStyle = theme === 'dark' ? 'rgba(8,10,16,0.58)' : 'rgba(244,246,250,0.58)';
          ctx.fillRect(bandX - jitter, i * rowH, 42 + jitter * 0.55, rowH);
          if (i % 6 === 0) {
            ctx.fillStyle = 'rgba(180,192,210,0.32)';
            ctx.fillRect(bandX - jitter - 12, i * rowH, 12, rowH);
          }
        }
        raf = requestAnimationFrame(step);
      }
    };

    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      ro_noop();
    };
  }, [pulse, theme]);

  return (
    <canvas
      ref={ref}
      className="fixed inset-0 w-full h-full pointer-events-none z-50"
      aria-hidden="true"
    />
  );
};

function ro_noop() {
  // no-op cleanup marker
}
