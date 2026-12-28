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
}

const LINE_X_BY_DEPTH = [8, 20, 30];
const PAD_LEFT_BY_DEPTH = [22, 34, 44];

function getLineX(depth: number): number {
  return LINE_X_BY_DEPTH[Math.min(Math.max(depth, 0), LINE_X_BY_DEPTH.length - 1)] + 0.5;
}

function getPadLeft(depth: number): number {
  return PAD_LEFT_BY_DEPTH[Math.min(Math.max(depth, 0), PAD_LEFT_BY_DEPTH.length - 1)];
}

/**
 * 构建带平滑圆角阶梯转折的连续 SVG 轨道路径（复刻文档站 Clerk 阶梯目录风格）。
 */
function buildSteppedTrackPath(geoms: ItemGeom[]): string {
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
        // 阶梯缩进/回退过渡：两段圆角拐弯，形成精致柔和的 S 形阶梯折线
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

  const [geoms, setGeoms] = useState<ItemGeom[]>([]);
  const [svgSize, setSvgSize] = useState<{ w: number; h: number }>({ w: 36, h: 0 });
  const [activeIds, setActiveIds] = useState<string[]>([]);
  const [scrollPct, setScrollPct] = useState<number>(0);

  // 测量每个目录按钮位置，实时生成阶梯 SVG 轨道
  const measureGeometry = useCallback(() => {
    const inner = listInnerRef.current;
    if (!inner || items.length === 0) {
      setGeoms([]);
      setSvgSize({ w: 36, h: 0 });
      return;
    }

    const next: ItemGeom[] = [];
    let maxW = 32;
    let maxH = 0;

    for (const item of items) {
      const btn = itemBtnRefs.current[item.id];
      if (!btn) continue;
      const st = window.getComputedStyle(btn);
      const pt = parseFloat(st.paddingTop) || 0;
      const pb = parseFloat(st.paddingBottom) || 0;
      const x = getLineX(item.depth);
      const top = btn.offsetTop + Math.max(2, pt - 2);
      const bottom = Math.max(top + 8, btn.offsetTop + btn.offsetHeight - Math.max(2, pb - 2));
      next.push({ id: item.id, x, top, bottom });
      if (x + 10 > maxW) maxW = x + 10;
      if (bottom + 4 > maxH) maxH = bottom + 4;
    }

    setGeoms(next);
    setSvgSize({ w: maxW, h: maxH });
  }, [items]);

  useLayoutEffect(() => {
    measureGeometry();
    const inner = listInnerRef.current;
    if (!inner || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measureGeometry());
    ro.observe(inner);
    return () => ro.disconnect();
  }, [measureGeometry]);

  // 监听 <main> 滚动容器，高亮当前可视区间对应的所有分组并计算进度百分比
  useEffect(() => {
    if (items.length === 0) {
      setActiveIds([]);
      setScrollPct(0);
      return;
    }

    const scrollEl =
      (asideRef.current?.closest(scrollContainerSelector) as HTMLElement | null) ||
      (document.querySelector(scrollContainerSelector) as HTMLElement | null);

    let rafId = 0;

    const computeActive = () => {
      rafId = 0;
      if (!scrollEl) {
        setActiveIds(items[0] ? [items[0].id] : []);
        return;
      }

      const containerRect = scrollEl.getBoundingClientRect();
      const maxScroll = Math.max(0, scrollEl.scrollHeight - scrollEl.clientHeight);
      const pct = maxScroll > 0 ? Math.min(100, Math.max(0, Math.round((scrollEl.scrollTop / maxScroll) * 100))) : 100;
      setScrollPct(pct);

      const headerOffset = getHeaderOffset ? getHeaderOffset() : 96; // 顶部吸顶操作栏实时高度缓冲
      const bandTop = containerRect.top + headerOffset;
      const bandBottom = containerRect.top + Math.min(containerRect.height * 0.62, headerOffset + 340);

      const visible: string[] = [];
      let lastPassedId = items[0].id;

      // 到达最底部时直接点亮末尾可见项
      const atBottom = maxScroll > 20 && scrollEl.scrollTop >= maxScroll - 10;

      for (const item of items) {
        const el = document.getElementById(item.id);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.top <= bandTop + 28) {
          lastPassedId = item.id;
        }
        // 避免父级大容器整屏覆盖时把所有子项掩盖：仅用区块顶部锚点或短项判断
        const anchorBottom = Math.min(rect.bottom, rect.top + (item.depth === 0 ? 180 : 120));
        if (anchorBottom >= bandTop && rect.top <= bandBottom) {
          visible.push(item.id);
        }
      }

      if (atBottom) {
        const tailVisible: string[] = [];
        for (const item of items) {
          const el = document.getElementById(item.id);
          if (!el) continue;
          const rect = el.getBoundingClientRect();
          if (rect.top >= containerRect.top + headerOffset - 40 && rect.top <= containerRect.bottom - 16) {
            tailVisible.push(item.id);
          }
        }
        if (tailVisible.length > 0) {
          setActiveIds(tailVisible.slice(-2));
          return;
        }
        setActiveIds([items[items.length - 1].id]);
        return;
      }

      if (visible.length > 0) {
        // 最多高亮连续的 1~2 项，视觉更克制利落
        setActiveIds(visible.slice(0, 2));
      } else {
        setActiveIds([lastPassedId]);
      }
    };

    const schedule = () => {
      if (!rafId) rafId = window.requestAnimationFrame(computeActive);
    };

    computeActive();
    scrollEl?.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    const t = window.setTimeout(computeActive, 180);

    return () => {
      window.clearTimeout(t);
      if (rafId) window.cancelAnimationFrame(rafId);
      scrollEl?.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [items, scrollContainerSelector, getHeaderOffset]);

  // 滚动长配置文件时，自动把右侧目录高亮项平滑带入目录可视区域
  useEffect(() => {
    const firstActive = activeIds[0];
    if (!firstActive || !scrollListRef.current) return;
    const btn = itemBtnRefs.current[firstActive];
    if (!btn) return;
    const box = scrollListRef.current;
    const top = btn.offsetTop;
    const bottom = top + btn.offsetHeight;
    if (top < box.scrollTop + 28) {
      box.scrollTo({ top: Math.max(0, top - 36), behavior: 'smooth' });
    } else if (bottom > box.scrollTop + box.clientHeight - 28) {
      box.scrollTo({ top: bottom - box.clientHeight + 40, behavior: 'smooth' });
    }
  }, [activeIds]);

  if (items.length === 0) return null;

  const trackPath = buildSteppedTrackPath(geoms);
  const activeSet = new Set(activeIds);

  let thumbTop = -1;
  let thumbBottom = -1;
  let dotX = getLineX(0);

  for (const g of geoms) {
    if (!activeSet.has(g.id)) continue;
    if (thumbTop === -1) {
      thumbTop = g.top;
      dotX = g.x;
    }
    thumbBottom = g.bottom;
  }

  const hasThumb = thumbTop >= 0 && thumbBottom > thumbTop;

  return (
    <aside
      ref={asideRef}
      aria-label={title}
      className="hidden lg:flex flex-col sticky top-6 self-start w-52 xl:w-60 shrink-0 max-h-[calc(100vh-6.25rem)] select-none"
    >
      {/* Clean Transparent Header (matches Fumadocs On this page aesthetic) */}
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
          {/* Background Stepped Rail + Active Clipped Segment + Top Indicator Dot */}
          {trackPath && svgSize.h > 0 && (
            <svg
              width={svgSize.w}
              height={svgSize.h}
              viewBox={`0 0 ${svgSize.w} ${svgSize.h}`}
              className="pointer-events-none absolute top-0 left-0 overflow-visible"
              aria-hidden="true"
            >
              {/* Base Hairline Track */}
              <path
                d={trackPath}
                fill="none"
                stroke="var(--border-hi)"
                strokeOpacity={0.5}
                strokeWidth="1.25"
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              {/* Active Highlight Segment along the exact stepped path */}
              <path
                d={trackPath}
                fill="none"
                stroke="var(--ink)"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                style={{
                  clipPath: hasThumb
                    ? `polygon(0px ${Math.max(0, thumbTop - 1)}px, 100% ${Math.max(0, thumbTop - 1)}px, 100% ${thumbBottom + 1}px, 0px ${thumbBottom + 1}px)`
                    : 'polygon(0 0, 100% 0, 100% 0, 0 0)',
                  transition: 'clip-path 180ms cubic-bezier(0.22, 1, 0.36, 1)',
                }}
              />

              {/* Signature Dot at Top of Active Segment */}
              {hasThumb && (
                <circle
                  cx={0}
                  cy={0}
                  r="2.75"
                  fill="var(--ink)"
                  style={{
                    transform: `translate(${dotX}px, ${thumbTop}px)`,
                    transition: 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                />
              )}
            </svg>
          )}

          {/* Directory Buttons */}
          <div className="flex flex-col">
            {items.map((item) => {
              const isActive = activeSet.has(item.id);
              return (
                <button
                  key={item.id}
                  ref={(el) => {
                    itemBtnRefs.current[item.id] = el;
                  }}
                  type="button"
                  onClick={() => {
                    setActiveIds([item.id]);
                    onSelect(item);
                  }}
                  title={item.hint ? `${item.path} — ${item.hint}` : item.path}
                  className="group relative text-left py-1.5 pr-2 transition-colors cursor-pointer leading-snug break-words"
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
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </aside>
  );
};
