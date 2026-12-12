import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  LayoutDashboard,
  MessageCircle,
  PlusCircle,
  Search,
  UserCircle2,
} from 'lucide-react';
import { toPersianDigits } from '../../lib/normalization';
import type { MobileNavTab } from './MobileAppShell';

interface SmartFooterMenuProps {
  activeTab: MobileNavTab;
  unreadDirectCount?: number;
  onSelectTab: (tab: MobileNavTab) => void;
}

interface NavTabItem {
  id: MobileNavTab;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}

const NAV_TABS: NavTabItem[] = [
  { id: 'my-page', label: 'صفحه من', icon: UserCircle2 },
  { id: 'explore', label: 'اکسپلور', icon: Search },
  { id: 'direct', label: 'دایرکت', icon: MessageCircle },
  { id: 'dashboard', label: 'داشبورد', icon: LayoutDashboard },
  { id: 'activity', label: 'ثبت فعالیت', icon: PlusCircle },
];

const SMART_SPRING = {
  type: 'spring' as const,
  stiffness: 360,
  damping: 30,
  mass: 0.82,
};

const BAR_HEIGHT = 66;
const TOP_SHADOW_PAD = 14;
const SVG_HEIGHT = BAR_HEIGHT + TOP_SHADOW_PAD;
const CIRCLE_SIZE = 52;

export const SmartFooterMenu: React.FC<SmartFooterMenuProps> = ({
  activeTab,
  unreadDirectCount = 0,
  onSelectTab,
}) => {
  const navRef = useRef<HTMLElement | null>(null);
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const [metrics, setMetrics] = useState<{
    barWidth: number;
    activeCenterX: number;
    ready: boolean;
  }>({
    barWidth: 450,
    activeCenterX: 225,
    ready: false,
  });

  const measure = useCallback(() => {
    const navEl = navRef.current;
    const activeBtn = btnRefs.current[activeTab];
    if (!navEl || !activeBtn) return;

    const navRect = navEl.getBoundingClientRect();
    const btnRect = activeBtn.getBoundingClientRect();
    const barWidth = Math.max(280, navRect.width);
    const activeCenterX = btnRect.left - navRect.left + btnRect.width / 2;

    setMetrics((prev) => {
      if (
        prev.ready &&
        Math.abs(prev.barWidth - barWidth) < 0.5 &&
        Math.abs(prev.activeCenterX - activeCenterX) < 0.5
      ) {
        return prev;
      }
      return { barWidth, activeCenterX, ready: true };
    });
  }, [activeTab]);

  useLayoutEffect(() => {
    measure();
  }, [measure]);

  useEffect(() => {
    const navEl = navRef.current;
    if (!navEl) return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(navEl);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [measure]);

  const W = metrics.barWidth;
  const cx = W;
  const yTop = TOP_SHADOW_PAD;
  const notchDepthY = yTop + 37; // 51 -> 7px concentric cradle below circle bottom (44)

  // Smooth concave U-notch centered at cx = W on a 2*W wide strip
  const notchContourPath = [
    `M 0,${yTop}`,
    `L ${cx - 48},${yTop}`,
    `C ${cx - 37},${yTop} ${cx - 34},${yTop + 4} ${cx - 32.5},${yTop + 11}`,
    `C ${cx - 29},${yTop + 27} ${cx - 17},${notchDepthY} ${cx},${notchDepthY}`,
    `C ${cx + 17},${notchDepthY} ${cx + 29},${yTop + 27} ${cx + 32.5},${yTop + 11}`,
    `C ${cx + 34},${yTop + 4} ${cx + 37},${yTop} ${cx + 48},${yTop}`,
    `L ${W * 2},${yTop}`,
  ].join(' ');

  const notchFillPath = `${notchContourPath} L ${W * 2},${SVG_HEIGHT} L 0,${SVG_HEIGHT} Z`;

  return (
    <nav
      ref={navRef}
      data-eshragh-module="SmartFooterMenu"
      data-eshragh-section="bottom-navigation"
      aria-label="ناوبری اصلی سامانه"
      className="fixed bottom-0 inset-x-0 z-40 mx-auto w-full max-w-[450px] select-none pointer-events-none"
      style={{ height: `${BAR_HEIGHT}px` }}
    >
      {/* Curved Concave Notch Surface (Slides smoothly in any direction) */}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 overflow-hidden pointer-events-none"
        style={{ height: `${SVG_HEIGHT}px` }}
      >
        <motion.div
          initial={false}
          animate={{ x: metrics.activeCenterX - W }}
          transition={metrics.ready ? SMART_SPRING : { duration: 0 }}
          className="absolute left-0 top-0 will-change-transform"
          style={{ width: `${W * 2}px`, height: `${SVG_HEIGHT}px` }}
        >
          <svg
            width={W * 2}
            height={SVG_HEIGHT}
            viewBox={`0 0 ${W * 2} ${SVG_HEIGHT}`}
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="block"
          >
            <defs>
              <filter id="eshragh-notch-shadow" x="-5%" y="-30%" width="110%" height="160%">
                <feDropShadow
                  dx="0"
                  dy="-2"
                  stdDeviation="4.5"
                  floodColor="#080A4F"
                  floodOpacity="0.10"
                />
              </filter>
            </defs>
            <path
              d={notchFillPath}
              fill="var(--color-surface, #FFFFFF)"
              filter="url(#eshragh-notch-shadow)"
            />
            <path
              d={notchContourPath}
              stroke="rgba(8, 10, 79, 0.10)"
              strokeWidth="1"
              fill="none"
            />
          </svg>
        </motion.div>
      </div>

      {/* Floating Raised Active Circle (Cradled concentrically inside the notch) */}
      <motion.div
        aria-hidden="true"
        initial={false}
        animate={{
          x: metrics.activeCenterX - CIRCLE_SIZE / 2,
          scale: 1,
        }}
        transition={metrics.ready ? SMART_SPRING : { duration: 0 }}
        className="pointer-events-none absolute left-0 z-10 rounded-full bg-brand-gradient will-change-transform"
        style={{
          top: '-22px',
          width: `${CIRCLE_SIZE}px`,
          height: `${CIRCLE_SIZE}px`,
          boxShadow:
            '0 10px 22px -4px rgba(57, 60, 151, 0.44), 0 4px 10px -2px rgba(55, 190, 193, 0.34)',
        }}
      />

      {/* Interactive 5-Tab Bar (Exact same 5 icons & Persian labels, RTL-accurate) */}
      <div className="relative z-20 grid h-full grid-cols-5 items-center px-1 pointer-events-auto">
        {NAV_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          const showBadge = tab.id === 'direct' && unreadDirectCount > 0;

          return (
            <button
              key={tab.id}
              ref={(el) => {
                btnRefs.current[tab.id] = el;
              }}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              aria-label={tab.label}
              title={tab.label}
              aria-current={isActive ? 'page' : undefined}
              className="group relative flex h-full min-h-[48px] flex-col items-center justify-center focus:outline-none"
            >
              {/* Animated Icon: lifts into floating circle when active, settles down when inactive */}
              <motion.div
                initial={false}
                animate={{
                  y: isActive ? -22 : 0,
                  scale: isActive ? 1.12 : 1,
                }}
                transition={SMART_SPRING}
                className={`relative flex items-center justify-center transition-colors duration-200 ${
                  isActive
                    ? 'text-brand-surface'
                    : 'text-[#2B59C3] group-hover:text-brand-primary'
                }`}
              >
                <Icon
                  className="h-[22px] w-[22px]"
                  strokeWidth={isActive ? 2.25 : 1.9}
                />
                {showBadge && (
                  <span
                    className={`absolute -top-1.5 -end-2 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-status-red px-1 text-[9px] font-bold text-brand-surface tabular-nums ring-2 ${
                      isActive ? 'ring-brand-primary/30' : 'ring-brand-surface'
                    }`}
                  >
                    {toPersianDigits(unreadDirectCount > 9 ? '۹+' : unreadDirectCount)}
                  </span>
                )}
              </motion.div>

              {/* Label: visible for inactive tabs, smoothly tucks away under the floating active circle */}
              <motion.span
                initial={false}
                animate={{
                  opacity: isActive ? 0 : 1,
                  y: isActive ? 8 : 2,
                  scale: isActive ? 0.85 : 1,
                }}
                transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
                className="pointer-events-none mt-1 text-[10px] font-semibold leading-none text-status-gray whitespace-nowrap group-hover:text-brand-primary"
              >
                {tab.label}
              </motion.span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
