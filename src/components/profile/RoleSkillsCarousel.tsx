import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Award, ChevronLeft, ChevronRight } from 'lucide-react';
import { findEvaluationForRoleSkill, getGradeShortFa } from '../../lib/skill-evaluation';
import {
  fetchSkillEvaluationsFromDb,
  getCachedSkillEvaluations,
} from '../../services/state-sync.service';
import { SkillEvaluationGrade, SkillEvaluationStore } from '../../types/admin';
import { ResolvedUserRoleSkill } from '../../types/role';

interface RoleSkillsCarouselProps {
  items: ResolvedUserRoleSkill[];
  onSelect: (item: ResolvedUserRoleSkill) => void;
  evaluations?: SkillEvaluationStore;
  intervalMs?: number;
}

const GRADE_PILL_STYLES: Record<'A' | 'B' | 'C' | 'D', string> = {
  A: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  B: 'bg-sky-100 text-sky-800 border-sky-200',
  C: 'bg-amber-100 text-amber-900 border-amber-200',
  D: 'bg-rose-100 text-rose-800 border-rose-200',
};

const RING_RADIUS = 12.5;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export const RoleSkillsCarousel: React.FC<RoleSkillsCarouselProps> = ({
  items,
  onSelect,
  evaluations,
  intervalMs = 3200,
}) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const copyARef = useRef<HTMLDivElement | null>(null);
  const [liveEvalTick, setLiveEvalTick] = useState(0);

  useEffect(() => {
    const onUpdated = () => setLiveEvalTick((t) => t + 1);
    window.addEventListener('eshragh:evaluations-updated', onUpdated);
    if (!evaluations && Object.keys(getCachedSkillEvaluations()).length === 0) {
      void fetchSkillEvaluationsFromDb().then(() => setLiveEvalTick((t) => t + 1));
    }
    return () => window.removeEventListener('eshragh:evaluations-updated', onUpdated);
  }, [evaluations]);

  const effectiveEvaluations = useMemo(
    () => evaluations || getCachedSkillEvaluations(),
    [evaluations, liveEvalTick]
  );

  const getGradeForSkill = useCallback(
    (rs: ResolvedUserRoleSkill): SkillEvaluationGrade | null => {
      const rec = findEvaluationForRoleSkill(rs, effectiveEvaluations);
      if (!rec || rec.grade === 'pending') return null;
      return rec.grade;
    },
    [effectiveEvaluations]
  );

  const [offsetPx, setOffsetPx] = useState(0);
  const [animate, setAnimate] = useState(false);
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(0); // 0 -> 1 circular timer fill

  const offsetRef = useRef(0);
  const halfWidthRef = useRef(0);
  const elapsedRef = useRef(0);
  const resetTimerRef = useRef<number | null>(null);

  // Ensure a single copy is comfortably wider than the mobile viewport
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

  const clearPendingReset = useCallback(() => {
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
  }, []);

  const getStepPx = useCallback(() => {
    const viewportW = viewportRef.current?.offsetWidth || 280;
    return Math.round(Math.min(175, Math.max(120, viewportW * 0.52)));
  }, []);

  // Slide from LEFT to RIGHT (rightward motion, default auto direction)
  const slideRight = useCallback(() => {
    const halfW = copyARef.current?.offsetWidth || halfWidthRef.current;
    if (halfW <= 0) return;
    halfWidthRef.current = halfW;

    clearPendingReset();
    const step = getStepPx();
    const current = offsetRef.current;
    const candidate = current + step;

    if (candidate >= 0) {
      offsetRef.current = 0;
      setAnimate(true);
      setOffsetPx(0);

      resetTimerRef.current = window.setTimeout(() => {
        offsetRef.current = -halfW;
        setAnimate(false);
        setOffsetPx(-halfW);
      }, 600);
    } else {
      offsetRef.current = candidate;
      setAnimate(true);
      setOffsetPx(candidate);
    }
  }, [clearPendingReset, getStepPx]);

  // Slide from RIGHT to LEFT (leftward motion on manual left-arrow click)
  const slideLeft = useCallback(() => {
    const halfW = copyARef.current?.offsetWidth || halfWidthRef.current;
    if (halfW <= 0) return;
    halfWidthRef.current = halfW;

    clearPendingReset();
    const step = getStepPx();
    const current = offsetRef.current;

    if (current <= -halfW + 1) {
      // Snap invisibly to 0 (identical clone frame), then glide smoothly to -step
      offsetRef.current = 0;
      setAnimate(false);
      setOffsetPx(0);

      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          const target = Math.max(-halfW, -step);
          offsetRef.current = target;
          setAnimate(true);
          setOffsetPx(target);
        });
      });
    } else {
      const target = Math.max(-halfW, current - step);
      offsetRef.current = target;
      setAnimate(true);
      setOffsetPx(target);
    }
  }, [clearPendingReset, getStepPx]);

  // Measure copyA width and start centered at -halfW so rightward glides work immediately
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

  // Smooth RAF circular blue timer on the right arrow; triggers slideRight when filled
  useEffect(() => {
    if (carouselUnit.length === 0 || paused) return;

    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(100, Math.max(0, now - lastTs));
      lastTs = now;
      elapsedRef.current += dt;

      if (elapsedRef.current >= intervalMs) {
        elapsedRef.current = 0;
        setProgress(0);
        slideRight();
      } else {
        setProgress(elapsedRef.current / intervalMs);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [carouselUnit.length, paused, intervalMs, slideRight]);

  useEffect(() => {
    return () => clearPendingReset();
  }, [clearPendingReset]);

  const handleManualLeft = () => {
    elapsedRef.current = 0;
    setProgress(0);
    slideLeft();
  };

  const handleManualRight = () => {
    elapsedRef.current = 0;
    setProgress(0);
    slideRight();
  };

  if (carouselUnit.length === 0) return null;

  const dashOffset = RING_CIRCUMFERENCE * (1 - Math.min(1, Math.max(0, progress)));

  return (
    <div
      dir="ltr"
      aria-label="کاروسل نقش مهارت"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={() => setPaused(true)}
      onTouchEnd={() => setPaused(false)}
      className="flex w-full items-center gap-1.5 select-none"
    >
      {/* Left Arrow Button (physically left) */}
      <button
        type="button"
        onClick={handleManualLeft}
        aria-label="حرکت به چپ"
        title="اسلاید به چپ"
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#DDE1EE] bg-white text-[#242760] shadow-2xs hover:bg-[#EEF1FA] active:scale-95 transition-all"
      >
        <ChevronLeft className="h-4 w-4" />
      </button>

      {/* Scrolling Track Viewport */}
      <div
        ref={viewportRef}
        className="skills-carousel-viewport min-w-0 flex-1 py-0.5"
      >
        <div
          className="flex w-max items-center will-change-transform"
          style={{
            transform: `translate3d(${offsetPx}px, 0, 0)`,
            transition: animate
              ? 'transform 560ms cubic-bezier(0.25, 0.8, 0.25, 1)'
              : 'none',
          }}
        >
          <div ref={copyARef} className="flex shrink-0 items-center gap-1.5 pe-1.5">
            {carouselUnit.map(({ rs, key }) => {
              const grade = getGradeForSkill(rs);
              return (
                <button
                  key={`a-${key}`}
                  type="button"
                  dir="rtl"
                  onClick={() => onSelect(rs)}
                  className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[8px] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#242760] shadow-2xs hover:bg-[#ECEEF6] transition-colors cursor-pointer"
                >
                  <Award className="h-3.5 w-3.5 shrink-0 text-brand-gold" />
                  <span>{rs.displayName}</span>
                  {grade && grade !== 'pending' && (
                    <span
                      className={`inline-flex items-center rounded-[5px] border px-1.5 py-0.5 text-[10px] font-extrabold leading-none ${GRADE_PILL_STYLES[grade]}`}
                    >
                      {grade === 'D' ? 'رد شده' : getGradeShortFa(grade)}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex shrink-0 items-center gap-1.5 pe-1.5" aria-hidden="true">
            {carouselUnit.map(({ rs, key }) => {
              const grade = getGradeForSkill(rs);
              return (
                <button
                  key={`b-${key}`}
                  type="button"
                  tabIndex={-1}
                  dir="rtl"
                  onClick={() => onSelect(rs)}
                  className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[8px] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#242760] shadow-2xs hover:bg-[#ECEEF6] transition-colors cursor-pointer"
                >
                  <Award className="h-3.5 w-3.5 shrink-0 text-brand-gold" />
                  <span>{rs.displayName}</span>
                  {grade && grade !== 'pending' && (
                    <span
                      className={`inline-flex items-center rounded-[5px] border px-1.5 py-0.5 text-[10px] font-extrabold leading-none ${GRADE_PILL_STYLES[grade]}`}
                    >
                      {grade === 'D' ? 'رد شده' : getGradeShortFa(grade)}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Right Arrow Button with Blue Circular Countdown Timer Ring */}
      <button
        type="button"
        onClick={handleManualRight}
        aria-label="حرکت به راست (اسلاید خودکار)"
        title="اسلاید به راست"
        className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white text-[#242760] shadow-2xs hover:bg-[#EEF1FA] active:scale-95 transition-all"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 28 28"
          className="pointer-events-none absolute inset-0 h-full w-full -rotate-90"
        >
          {/* Subtle light-blue background ring */}
          <circle
            cx="14"
            cy="14"
            r={RING_RADIUS}
            fill="none"
            stroke="#D9E6FF"
            strokeWidth="2.2"
          />
          {/* Blue filling timer ring */}
          <circle
            cx="14"
            cy="14"
            r={RING_RADIUS}
            fill="none"
            stroke="#2563EB"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeDasharray={RING_CIRCUMFERENCE}
            strokeDashoffset={dashOffset}
          />
        </svg>
        <ChevronRight className="relative z-10 h-4 w-4 text-[#2563EB]" />
      </button>
    </div>
  );
};
