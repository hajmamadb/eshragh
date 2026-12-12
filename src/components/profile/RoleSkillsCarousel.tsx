import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Award } from 'lucide-react';
import { ResolvedUserRoleSkill } from '../../types/role';

interface RoleSkillsCarouselProps {
  items: ResolvedUserRoleSkill[];
  onSelect: (item: ResolvedUserRoleSkill) => void;
  intervalMs?: number;
}

export const RoleSkillsCarousel: React.FC<RoleSkillsCarouselProps> = ({
  items,
  onSelect,
  intervalMs = 2600,
}) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const copyARef = useRef<HTMLDivElement | null>(null);

  const [offsetPx, setOffsetPx] = useState(0);
  const [animate, setAnimate] = useState(false);
  const [paused, setPaused] = useState(false);

  const offsetRef = useRef(0);
  const halfWidthRef = useRef(0);
  const resetTimerRef = useRef<number | null>(null);

  // Ensure a single copy is comfortably wider than the 450px mobile viewport
  const carouselUnit = useMemo(() => {
    if (items.length === 0) return [];
    const repeatFactor = Math.max(2, Math.ceil(6 / items.length));
    return Array.from({ length: repeatFactor }).flatMap((_, repIdx) =>
      items.map((rs, idx) => ({
        rs,
        key: `${repIdx}-${idx}-${rs.id}`,
      }))
    );
  }, [items]);

  // Measure copyA width and initialize offset at -halfWidth so items glide left -> right
  useLayoutEffect(() => {
    const measure = () => {
      const w = copyARef.current?.offsetWidth || 0;
      if (w <= 0) return;
      halfWidthRef.current = w;
      if (offsetRef.current === 0 || offsetRef.current < -w || offsetRef.current > 0) {
        offsetRef.current = -w;
        setAnimate(false);
        setOffsetPx(-w);
      }
    };

    measure();
    const ro =
      typeof ResizeObserver !== 'undefined' && copyARef.current
        ? new ResizeObserver(measure)
        : null;
    if (ro && copyARef.current) {
      ro.observe(copyARef.current);
    }
    return () => ro?.disconnect();
  }, [carouselUnit]);

  // Step smoothly from LEFT to RIGHT every `intervalMs` ms
  useEffect(() => {
    if (carouselUnit.length === 0 || paused) return;

    const timer = window.setInterval(() => {
      const halfW = copyARef.current?.offsetWidth || halfWidthRef.current;
      if (halfW <= 0) return;
      halfWidthRef.current = halfW;

      const viewportW = viewportRef.current?.offsetWidth || 340;
      const step = Math.round(Math.min(180, Math.max(125, viewportW * 0.48)));
      const current = offsetRef.current;
      const candidate = current + step;

      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
        resetTimerRef.current = null;
      }

      if (candidate >= 0) {
        // Glide cleanly to 0, then snap seamlessly to -halfW (pixel-identical frame)
        offsetRef.current = 0;
        setAnimate(true);
        setOffsetPx(0);

        resetTimerRef.current = window.setTimeout(() => {
          offsetRef.current = -halfW;
          setAnimate(false);
          setOffsetPx(-halfW);
        }, 680);
      } else {
        offsetRef.current = candidate;
        setAnimate(true);
        setOffsetPx(candidate);
      }
    }, intervalMs);

    return () => {
      window.clearInterval(timer);
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
        resetTimerRef.current = null;
      }
    };
  }, [carouselUnit, paused, intervalMs]);

  if (carouselUnit.length === 0) return null;

  return (
    <div
      ref={viewportRef}
      dir="ltr"
      aria-label="کاروسل نقش مهارت"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={() => setPaused(true)}
      onTouchEnd={() => setPaused(false)}
      className="skills-carousel-viewport w-full py-0.5 select-none"
    >
      <div
        className="flex w-max items-center will-change-transform"
        style={{
          transform: `translate3d(${offsetPx}px, 0, 0)`,
          transition: animate
            ? 'transform 650ms cubic-bezier(0.25, 0.8, 0.25, 1)'
            : 'none',
        }}
      >
        <div ref={copyARef} className="flex shrink-0 items-center gap-1.5 pe-1.5">
          {carouselUnit.map(({ rs, key }) => (
            <button
              key={`a-${key}`}
              type="button"
              dir="rtl"
              onClick={() => onSelect(rs)}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-[8px] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#242760] shadow-2xs hover:bg-[#ECEEF6] transition-colors cursor-pointer"
            >
              <Award className="h-3.5 w-3.5 shrink-0 text-brand-gold" />
              <span>{rs.displayName}</span>
            </button>
          ))}
        </div>

        <div className="flex shrink-0 items-center gap-1.5 pe-1.5" aria-hidden="true">
          {carouselUnit.map(({ rs, key }) => (
            <button
              key={`b-${key}`}
              type="button"
              tabIndex={-1}
              dir="rtl"
              onClick={() => onSelect(rs)}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-[8px] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#242760] shadow-2xs hover:bg-[#ECEEF6] transition-colors cursor-pointer"
            >
              <Award className="h-3.5 w-3.5 shrink-0 text-brand-gold" />
              <span>{rs.displayName}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
