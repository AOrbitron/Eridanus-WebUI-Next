import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AlignLeft } from 'lucide-react';

export interface TocRailItem {
  id: string;
  path: string;
  label: string;
  depth: number; // 0 = root section, 1 = nested object subgroup
  hint?: string;
}

export interface SteppedTocRailProps {
  items: TocRailItem[];
  scrollContainerSelector?: string;
  getHeaderOffset?: () => number;
  onSelect: (item: TocRailItem) => void;
  title?: string;
}

interface ItemGeom {
  id: string;
  x: number;
  top: number;
  bottom: number;
  arcTop: number;
  arcBottom: number;
}

const LINE_X_BY_DEPTH = [8, 20, 30];
const PAD_LEFT_BY_DEPTH = [22, 34, 44];

function getLineX(depth: number): number {
  return LINE_X_BY_DEPTH[Math.min(Math.max(depth, 0), LINE_X_BY_DEPTH.length - 1)] + 0.5;
}

function getPadLeft(depth: number): number {
  return PAD_LEFT_BY_DEPTH[Math.min(Math.max(depth, 0), PAD_LEFT_BY_DEPTH.length - 1)];
}

/** 提炼顶层配置项的简洁单行中文注释，用于右侧目录副标题展示。 */
function formatShortComment(raw?: string): string {
  if (!raw) return '';
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.replace(/^#+\s*/, '').trim())
    .filter(Boolean);
  if (lines.length === 0) return '';
  // 去掉纯 URL 尾缀，保留主体中文说明
  const cleaned = lines[0].replace(/https?:\/\/\S+/g, '').replace(/[（(]\s*[)）]/g, '').trim();
  return cleaned || lines[0];
}

/**
 * 构建带平滑圆角阶梯转折的连续 SVG 轨道路径（保证 y 严格单调递增）。
 */
function buildSteppedTrackPath(geoms: Array<{ x: number; top: number; bottom: number }>): string {
  if (geoms.length === 0) return '';
  const parts: string[] = [];

  for (let i = 0; i < geoms.length; i++) {
    const cur = geoms[i];
    if (i === 0) {
      parts.push(`M ${cur.x} ${cur.top}`);
    } else {
      const prev = geoms[i - 1];
      if (prev.x === cur.x) {
        parts.push(`L ${cur.x} ${cur.top}`);
      } else {
        const dy = Math.max(4, cur.top - prev.bottom);
        const dx = cur.x - prev.x;
        const midY = prev.bottom + dy * 0.5;
        const r = Math.min(4.5, Math.abs(dx) * 0.45, dy * 0.45);
        const dir = dx > 0 ? 1 : -1;
        parts.push(`L ${prev.x} ${midY - r}`);
        parts.push(`Q ${prev.x} ${midY} ${prev.x + dir * r} ${midY}`);
        parts.push(`L ${cur.x - dir * r} ${midY}`);
        parts.push(`Q ${cur.x} ${midY} ${cur.x} ${midY + r}`);
        parts.push(`L ${cur.x} ${cur.top}`);
      }
    }
    parts.push(`L ${cur.x} ${cur.bottom}`);
  }
  return parts.join(' ');
}

/** 在 y 单调递增的 SVG 路径上通过二分查找精确求解 y 坐标对应的弧长。 */
function findArcLengthAtY(pathEl: SVGPathElement, totalLen: number, targetY: number): number {
  let lo = 0;
  let hi = totalLen;
  for (let iter = 0; iter < 15; iter++) {
    const mid = (lo + hi) * 0.5;
    if (pathEl.getPointAtLength(mid).y < targetY) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return (lo + hi) * 0.5;
}

export const SteppedTocRail: React.FC<SteppedTocRailProps> = ({
  items,
  scrollContainerSelector = 'main',
  getHeaderOffset,
  onSelect,
  title = '本页目录',
}) => {
  const asideRef = useRef<HTMLElement>(null);
  const scrollListRef = useRef<HTMLDivElement>(null);
  const listInnerRef = useRef<HTMLDivElement>(null);
  const itemBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  // 直接驱动 SVG 高亮路径和圆点，避免滚动期间高频 React 重渲染造成卡顿
  const basePathRef = useRef<SVGPathElement>(null);
  const activePathRef = useRef<SVGPathElement>(null);
  const dotRef = useRef<SVGCircleElement>(null);

  const [trackPath, setTrackPath] = useState<string>('');
  const [svgSize, setSvgSize] = useState<{ w: number; h: number }>({ w: 36, h: 0 });
  const [activeId, setActiveId] = useState<string>('');
  const [scrollPct, setScrollPct] = useState<number>(0);

  // 动画与几何缓存（跨帧持久化）
  const geomsRef = useRef<ItemGeom[]>([]);
  const totalLenRef = useRef<number>(0);
  const animRef = useRef<{
    curStart: number;
    curEnd: number;
    targetStart: number;
    targetEnd: number;
    initialized: boolean;
    rafId: number;
    lastTs: number;
  }>({
    curStart: 0,
    curEnd: 24,
    targetStart: 0,
    targetEnd: 24,
    initialized: false,
    rafId: 0,
    lastTs: 0,
  });

  // 瞬时将当前弧长区间渲染到 SVG 高亮段及跟随圆点（圆点严格贴合阶梯曲线运动）
  const paintSvgThumb = useCallback((startLen: number, endLen: number) => {
    const basePath = basePathRef.current;
    const activePath = activePathRef.current;
    const dot = dotRef.current;
    const totalLen = totalLenRef.current;
    if (!basePath || !activePath || !dot || totalLen <= 0) return;

    const s = Math.max(0, Math.min(totalLen, startLen));
    const e = Math.max(s + 2, Math.min(totalLen, endLen));
    const segLen = Math.max(2, e - s);

    activePath.style.strokeDasharray = `${segLen} ${totalLen + 120}`;
    activePath.style.strokeDashoffset = `${-s}`;
    activePath.style.opacity = '1';

    const pt = basePath.getPointAtLength(s);
    dot.setAttribute('transform', `translate(${pt.x.toFixed(2)}, ${pt.y.toFixed(2)})`);
    dot.style.opacity = '1';
  }, []);

  // 启动/续跑 60fps 阻尼缓动动画循环
  const kickAnimation = useCallback(() => {
    const st = animRef.current;
    if (st.rafId) return;

    const step = (ts: number) => {
      st.rafId = 0;
      const dt = st.lastTs ? Math.min(0.05, (ts - st.lastTs) / 1000) : 0.016;
      st.lastTs = ts;

      // 指数阻尼：丝滑跟手、绝不过冲、绝不突兀跳变
      const alpha = 1 - Math.exp(-dt * 20);
      st.curStart += (st.targetStart - st.curStart) * alpha;
      st.curEnd += (st.targetEnd - st.curEnd) * alpha;

      const done =
        Math.abs(st.targetStart - st.curStart) < 0.25 &&
        Math.abs(st.targetEnd - st.curEnd) < 0.25;

      if (done) {
        st.curStart = st.targetStart;
        st.curEnd = st.targetEnd;
        st.lastTs = 0;
        paintSvgThumb(st.curStart, st.curEnd);
      } else {
        paintSvgThumb(st.curStart, st.curEnd);
        st.rafId = window.requestAnimationFrame(step);
      }
    };

    st.lastTs = 0;
    st.rafId = window.requestAnimationFrame(step);
  }, [paintSvgThumb]);

  // 根据当前 <main> 滚动位置，计算完全连续单调的目标弧长区间 [targetStart, targetEnd]
  const updateTargetFromScroll = useCallback(
    (snapImmediately = false) => {
      const geoms = geomsRef.current;
      const totalLen = totalLenRef.current;
      if (geoms.length === 0 || totalLen <= 0) return;

      const scrollEl =
        (asideRef.current?.closest(scrollContainerSelector) as HTMLElement | null) ||
        (document.querySelector(scrollContainerSelector) as HTMLElement | null);

      if (!scrollEl) {
        const g0 = geoms[0];
        animRef.current.targetStart = g0.arcTop;
        animRef.current.targetEnd = g0.arcBottom;
        setActiveId(g0.id);
        setScrollPct(0);
        paintSvgThumb(g0.arcTop, g0.arcBottom);
        return;
      }

      const mainRect = scrollEl.getBoundingClientRect();
      const scrollTop = scrollEl.scrollTop;
      const clientH = scrollEl.clientHeight;
      const maxScroll = Math.max(0, scrollEl.scrollHeight - clientH);
      const pct = maxScroll > 0 ? Math.min(100, Math.max(0, Math.round((scrollTop / maxScroll) * 100))) : 100;
      setScrollPct(pct);

      const headerOffset = getHeaderOffset ? getHeaderOffset() : 96;

      // 收集当前真实挂载在 DOM 中的锚点及其相对于 scrollEl 内容顶部的绝对 Y
      const anchors: Array<{ geom: ItemGeom; domY: number }> = [];
      for (const g of geoms) {
        const el = document.getElementById(g.id);
        if (!el) continue;
        const domY = scrollTop + (el.getBoundingClientRect().top - mainRect.top);
        anchors.push({ geom: g, domY });
      }
      if (anchors.length === 0) return;

      // 保证锚点 Y 严格单调递增（防止极端折叠态引起抖动）
      for (let i = 1; i < anchors.length; i++) {
        if (anchors[i].domY <= anchors[i - 1].domY + 1) {
          anchors[i].domY = anchors[i - 1].domY + 1;
        }
      }

      const contentBottom = Math.max(
        scrollEl.scrollHeight,
        anchors[anchors.length - 1].domY + 120,
      );

      // 连续分段线性映射：任意文档绝对坐标 y -> SVG 轨道上的精确弧长
      const mapDocYToArc = (docY: number): number => {
        if (docY <= anchors[0].domY) return anchors[0].geom.arcTop;
        for (let i = 0; i < anchors.length - 1; i++) {
          const cur = anchors[i];
          const nxt = anchors[i + 1];
          if (docY <= nxt.domY) {
            const t = (docY - cur.domY) / Math.max(1, nxt.domY - cur.domY);
            return cur.geom.arcTop + (nxt.geom.arcTop - cur.geom.arcTop) * t;
          }
        }
        const last = anchors[anchors.length - 1];
        const t = Math.min(1, (docY - last.domY) / Math.max(1, contentBottom - last.domY));
        return last.geom.arcTop + (last.geom.arcBottom - last.geom.arcTop) * t;
      };

      // 自然阅读基准线（吸顶控制栏正下方），接近页面底部时用 smoothstep 平滑过渡至末项，绝不突然跳底
      const naturalTopY = scrollTop + headerOffset + 20;
      const lastAnchorY = anchors[anchors.length - 1].domY;
      let cursorY = naturalTopY;
      if (maxScroll > 20) {
        const bottomZone = Math.min(clientH * 0.55, maxScroll * 0.45, 360);
        const remaining = Math.max(0, maxScroll - scrollTop);
        if (bottomZone > 1 && remaining < bottomZone && lastAnchorY > naturalTopY) {
          const u = 1 - remaining / bottomZone;
          const ease = u * u * (3 - 2 * u);
          cursorY = naturalTopY + (lastAnchorY - naturalTopY) * ease;
        }
      }

      const headArc = mapDocYToArc(cursorY);
      const windowSpanY = Math.min(clientH * 0.36, 300);
      const rawTailArc = mapDocYToArc(cursorY + windowSpanY);

      // 亮条长度顺滑有界（18px ~ 48px），在单行项与带注释双行项之间平滑伸缩，不忽长忽短
      const desiredLen = Math.max(18, Math.min(48, rawTailArc - headArc));
      const maxStart = Math.max(0, totalLen - 12);
      const clampedStart = Math.max(0, Math.min(maxStart, headArc));
      const clampedEnd = Math.min(totalLen, clampedStart + desiredLen);

      // 判定主高亮文字项（以圆点中心略下偏移为准，避免边界抖动）
      const probeArc = Math.min(totalLen, clampedStart + 6);
      let primaryId = anchors[0].geom.id;
      for (const a of anchors) {
        if (probeArc >= a.geom.arcTop - 3) {
          primaryId = a.geom.id;
        } else {
          break;
        }
      }
      setActiveId((prev) => (prev === primaryId ? prev : primaryId));

      const st = animRef.current;
      st.targetStart = clampedStart;
      st.targetEnd = clampedEnd;

      if (!st.initialized || snapImmediately) {
        st.initialized = true;
        st.curStart = clampedStart;
        st.curEnd = clampedEnd;
        paintSvgThumb(clampedStart, clampedEnd);
      } else {
        kickAnimation();
      }
    },
    [scrollContainerSelector, getHeaderOffset, paintSvgThumb, kickAnimation],
  );

  // 测量每个目录按钮尺寸，生成阶梯 SVG 路径并缓存精确弧长
  const measureGeometry = useCallback(() => {
    const inner = listInnerRef.current;
    if (!inner || items.length === 0) {
      geomsRef.current = [];
      totalLenRef.current = 0;
      setTrackPath('');
      setSvgSize({ w: 36, h: 0 });
      return;
    }

    const raw: Array<{ id: string; x: number; top: number; bottom: number }> = [];
    let maxW = 32;
    let maxH = 0;

    for (const item of items) {
      const btn = itemBtnRefs.current[item.id];
      if (!btn) continue;
      const st = window.getComputedStyle(btn);
      const pt = parseFloat(st.paddingTop) || 0;
      const pb = parseFloat(st.paddingBottom) || 0;
      const x = getLineX(item.depth);
      const top = btn.offsetTop + Math.max(2, pt - 1);
      const bottom = Math.max(top + 10, btn.offsetTop + btn.offsetHeight - Math.max(2, pb - 1));
      raw.push({ id: item.id, x, top, bottom });
      if (x + 10 > maxW) maxW = x + 10;
      if (bottom + 6 > maxH) maxH = bottom + 6;
    }

    const d = buildSteppedTrackPath(raw);
    setTrackPath(d);
    setSvgSize({ w: maxW, h: maxH });

    // 同步通过离屏 SVGPathElement 预计算每项的精确弧长区间（避免等下一帧）
    if (d && typeof document !== 'undefined') {
      const probePath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      probePath.setAttribute('d', d);
      const totalLen = probePath.getTotalLength();
      totalLenRef.current = totalLen;
      geomsRef.current = raw.map((r) => ({
        ...r,
        arcTop: findArcLengthAtY(probePath, totalLen, r.top),
        arcBottom: findArcLengthAtY(probePath, totalLen, r.bottom),
      }));
    } else {
      geomsRef.current = [];
      totalLenRef.current = 0;
    }
  }, [items]);

  // 切换配置文件时重置初始化标志，确保首帧无残影直达顶部
  useEffect(() => {
    animRef.current.initialized = false;
  }, [items]);

  useLayoutEffect(() => {
    measureGeometry();
    const inner = listInnerRef.current;
    if (!inner || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      measureGeometry();
      updateTargetFromScroll(true);
    });
    ro.observe(inner);
    return () => ro.disconnect();
  }, [measureGeometry, updateTargetFromScroll]);

  // 路径就绪后首帧同步绘制，并挂载滚动监听
  useEffect(() => {
    if (!trackPath) return;

    const scrollEl =
      (asideRef.current?.closest(scrollContainerSelector) as HTMLElement | null) ||
      (document.querySelector(scrollContainerSelector) as HTMLElement | null);

    let scrollRaf = 0;
    const onScroll = () => {
      if (!scrollRaf) {
        scrollRaf = window.requestAnimationFrame(() => {
          scrollRaf = 0;
          updateTargetFromScroll(false);
        });
      }
    };

    const onResize = () => {
      measureGeometry();
      updateTargetFromScroll(true);
    };

    // 首帧立即定位，避免空白延迟
    updateTargetFromScroll(true);
    const t = window.setTimeout(() => updateTargetFromScroll(true), 120);

    scrollEl?.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });

    // 监听主编辑区内容高度变化（例如用户折叠/展开配置分组时平滑同步进度）
    let contentRo: ResizeObserver | null = null;
    if (scrollEl?.firstElementChild && typeof ResizeObserver !== 'undefined') {
      contentRo = new ResizeObserver(onScroll);
      contentRo.observe(scrollEl.firstElementChild);
    }

    return () => {
      window.clearTimeout(t);
      if (scrollRaf) window.cancelAnimationFrame(scrollRaf);
      if (animRef.current.rafId) {
        window.cancelAnimationFrame(animRef.current.rafId);
        animRef.current.rafId = 0;
      }
      contentRo?.disconnect();
      scrollEl?.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
    };
  }, [trackPath, scrollContainerSelector, measureGeometry, updateTargetFromScroll]);

  // 长配置滚动时，右侧目录框温和跟随把当前激活项卷入可视区域
  useEffect(() => {
    if (!activeId || !scrollListRef.current) return;
    const btn = itemBtnRefs.current[activeId];
    if (!btn) return;
    const box = scrollListRef.current;
    const top = btn.offsetTop;
    const bottom = top + btn.offsetHeight;
    if (top < box.scrollTop + 32) {
      box.scrollTo({ top: Math.max(0, top - 40), behavior: 'smooth' });
    } else if (bottom > box.scrollTop + box.clientHeight - 32) {
      box.scrollTo({ top: bottom - box.clientHeight + 44, behavior: 'smooth' });
    }
  }, [activeId]);

  if (items.length === 0) return null;

  return (
    <aside
      ref={asideRef}
      aria-label={title}
      className="hidden lg:flex flex-col sticky top-6 self-start xl:justify-self-start w-52 min-[1760px]:w-60 shrink-0 max-h-[calc(100vh-6.25rem)] select-none"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 pb-2.5 pl-1.5 pr-1">
        <div className="flex items-center gap-2 text-xs font-medium" style={{ color: 'var(--muted)' }}>
          <AlignLeft className="w-3.5 h-3.5 shrink-0" />
          <span>{title}</span>
        </div>
        <span className="text-[11px] m-mono tabular-nums opacity-75" style={{ color: 'var(--muted)' }}>
          {scrollPct}%
        </span>
      </div>

      {/* Scrollable Stepped Track + Items */}
      <div
        ref={scrollListRef}
        className="relative overflow-y-auto overflow-x-hidden pr-1"
        style={{
          maskImage:
            'linear-gradient(to bottom, transparent 0px, black 4px, black calc(100% - 14px), transparent 100%)',
          WebkitMaskImage:
            'linear-gradient(to bottom, transparent 0px, black 4px, black calc(100% - 14px), transparent 100%)',
        }}
      >
        <div ref={listInnerRef} className="relative pt-2.5 pb-4">
          {trackPath && svgSize.h > 0 && (
            <svg
              width={svgSize.w}
              height={svgSize.h}
              viewBox={`0 0 ${svgSize.w} ${svgSize.h}`}
              className="pointer-events-none absolute top-0 left-0 overflow-visible"
              aria-hidden="true"
            >
              {/* Base Hairline Stepped Track */}
              <path
                ref={basePathRef}
                d={trackPath}
                fill="none"
                stroke="var(--border-hi)"
                strokeOpacity={0.5}
                strokeWidth="1.25"
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              {/* Active Smooth-Gliding Segment along the exact SVG path */}
              <path
                ref={activePathRef}
                d={trackPath}
                fill="none"
                stroke="var(--ink)"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                style={{ opacity: 0 }}
              />

              {/* Smooth-Gliding Bead Dot riding directly along the stepped curve */}
              <circle
                ref={dotRef}
                cx={0}
                cy={0}
                r="2.75"
                fill="var(--ink)"
                style={{ opacity: 0 }}
              />
            </svg>
          )}

          {/* Directory Buttons */}
          <div className="flex flex-col">
            {items.map((item) => {
              const isActive = item.id === activeId;
              const shortComment = item.depth === 0 ? formatShortComment(item.hint) : '';
              return (
                <button
                  key={item.id}
                  ref={(el) => {
                    itemBtnRefs.current[item.id] = el;
                  }}
                  type="button"
                  onClick={() => onSelect(item)}
                  title={item.hint ? `${item.path} — ${item.hint}` : item.path}
                  className="group relative text-left py-1.5 pr-2 transition-colors duration-200 cursor-pointer leading-snug"
                  style={{
                    paddingLeft: `${getPadLeft(item.depth)}px`,
                    color: isActive ? 'var(--ink)' : 'var(--muted)',
                    fontWeight: isActive ? 600 : 400,
                    fontSize: item.depth === 0 ? '12.5px' : '12px',
                    textShadow: '0 0 10px var(--bg), 0 0 4px var(--bg)',
                  }}
                >
                  <span className="m-mono block truncate group-hover:text-[var(--ink)] transition-colors">
                    {item.label}
                  </span>
                  {shortComment && (
                    <span
                      className="block truncate text-[11px] font-normal mt-0.5 leading-snug transition-opacity duration-200"
                      style={{
                        color: 'var(--muted)',
                        opacity: isActive ? 0.92 : 0.65,
                      }}
                    >
                      {shortComment}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </aside>
  );
};
