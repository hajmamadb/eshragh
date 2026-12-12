import React, { useMemo, useState } from 'react';
import { History, Minus, TrendingDown, TrendingUp } from 'lucide-react';
import { toPersianDigits } from '../../lib/normalization';
import { ChannelMetricsSnapshot } from '../../types/activity';

type MetricKey = 'membersCount' | 'avgViewsLast30Posts' | 'avgPostsLastWeek';

interface MetricsGrowthChartProps {
  history: ChannelMetricsSnapshot[];
  title?: string;
  compact?: boolean;
}

const METRIC_OPTIONS: Array<{
  key: MetricKey;
  label: string;
  shortLabel: string;
}> = [
  { key: 'membersCount', label: 'ممبرها', shortLabel: 'ممبر' },
  { key: 'avgViewsLast30Posts', label: 'بازدید ۳۰ پست', shortLabel: 'بازدید' },
  { key: 'avgPostsLastWeek', label: 'پست هفتگی', shortLabel: 'پست/هفته' },
];

function formatShortDate(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('fa-IR', { month: 'short', day: 'numeric' });
  } catch {
    return '—';
  }
}

function formatCompactNumber(n: number): string {
  if (n >= 1_000_000) return `${toPersianDigits((n / 1_000_000).toFixed(1))}M`;
  if (n >= 10_000) return `${toPersianDigits((n / 1_000).toFixed(1))}K`;
  return toPersianDigits(n.toLocaleString('en-US'));
}

export const MetricsGrowthChart: React.FC<MetricsGrowthChartProps> = ({
  history,
  title = 'روند رشد نسخه‌های آمار',
  compact = false,
}) => {
  const [activeKey, setActiveKey] = useState<MetricKey>('membersCount');
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  const sorted = useMemo(
    () => [...history].sort((a, b) => a.version - b.version),
    [history]
  );

  if (sorted.length === 0) return null;

  const values = sorted.map((s) => s[activeKey]);
  const latest = sorted[sorted.length - 1];
  const prev = sorted.length >= 2 ? sorted[sorted.length - 2] : null;
  const first = sorted[0];

  const latestVal = latest[activeKey];
  const prevVal = prev ? prev[activeKey] : latestVal;
  const stepDeltaPercent =
    prev && prevVal > 0 ? Number((((latestVal - prevVal) / prevVal) * 100).toFixed(1)) : 0;
  const totalDeltaPercent =
    sorted.length >= 2 && first[activeKey] > 0
      ? Number((((latestVal - first[activeKey]) / first[activeKey]) * 100).toFixed(1))
      : 0;

  const isPositive = stepDeltaPercent > 0;
  const isNegative = stepDeltaPercent < 0;

  // SVG Geometry
  const width = 320;
  const height = compact ? 92 : 112;
  const padX = 18;
  const padTop = 14;
  const padBottom = 18;
  const chartW = width - padX * 2;
  const chartH = height - padTop - padBottom;

  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const range = Math.max(1, maxVal - minVal);

  const points = sorted.map((snap, idx) => {
    const x =
      sorted.length === 1
        ? width / 2
        : padX + (idx / (sorted.length - 1)) * chartW;
    const normY =
      maxVal === minVal ? 0.5 : (snap[activeKey] - minVal) / range;
    const y = padTop + chartH - normY * chartH;
    return { x, y, snap, idx };
  });

  const polylineStr = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const areaStr =
    points.length >= 2
      ? `M ${points[0].x.toFixed(1)} ${(padTop + chartH).toFixed(1)} ` +
        points.map((p) => `L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ') +
        ` L ${points[points.length - 1].x.toFixed(1)} ${(padTop + chartH).toFixed(1)} Z`
      : '';

  const strokeColor = isNegative
    ? 'var(--color-status-red)'
    : isPositive
    ? 'var(--color-status-green)'
    : 'var(--color-tertiary)';

  const focusedPoint =
    selectedIdx !== null && points[selectedIdx]
      ? points[selectedIdx]
      : points[points.length - 1];

  return (
    <div className="rounded-[12px] border border-ui-border bg-brand-surface p-3 space-y-2.5">
      {/* Header: Title + Growth/Decline Badge */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-brand-primary">
          <History className="h-3.5 w-3.5 text-brand-tertiary" />
          <span>{title}</span>
          <span className="rounded-[6px] bg-ui-subtle px-1.5 py-0.5 text-[10px] font-medium text-status-gray tabular-nums">
            نسخه {toPersianDigits(latest.version)}
          </span>
        </div>

        <span
          className={`inline-flex items-center gap-1 rounded-[8px] border px-2 py-0.5 text-[10px] font-bold tabular-nums ${
            isPositive
              ? 'border-status-green/30 bg-ui-green-soft text-status-green'
              : isNegative
              ? 'border-status-red/30 bg-ui-red-soft text-status-red'
              : 'border-ui-border bg-ui-subtle text-status-gray'
          }`}
        >
          {isPositive ? (
            <TrendingUp className="h-3 w-3" />
          ) : isNegative ? (
            <TrendingDown className="h-3 w-3" />
          ) : (
            <Minus className="h-3 w-3" />
          )}
          <bdi dir="ltr">
            {isPositive ? '+' : ''}
            {toPersianDigits(stepDeltaPercent)}٪
          </bdi>
          <span>{isPositive ? 'رشد' : isNegative ? 'افت' : 'ثابت'}</span>
        </span>
      </div>

      {/* Metric Selector Pills */}
      <div className="flex items-center gap-1">
        {METRIC_OPTIONS.map((opt) => (
          <button
            key={opt.key}
            type="button"
            onClick={() => setActiveKey(opt.key)}
            className={`rounded-[7px] px-2 py-1 text-[10px] font-bold transition-colors ${
              activeKey === opt.key
                ? 'bg-brand-primary text-brand-surface'
                : 'bg-ui-subtle text-status-gray hover:text-brand-primary'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {/* Responsive SVG Area/Line Chart */}
      <div className="relative w-full" dir="ltr">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-auto w-full overflow-visible"
          role="img"
          aria-label={title}
        >
          {/* Subtle Horizontal Grid Lines */}
          {[0, 0.5, 1].map((frac) => {
            const gy = padTop + chartH * frac;
            return (
              <line
                key={frac}
                x1={padX}
                y1={gy}
                x2={width - padX}
                y2={gy}
                stroke="var(--color-border)"
                strokeDasharray="3 3"
                strokeWidth="1"
              />
            );
          })}

          {/* Shaded Area */}
          {areaStr && (
            <path d={areaStr} fill={strokeColor} fillOpacity="0.12" />
          )}

          {/* Trend Line */}
          {points.length >= 2 && (
            <polyline
              fill="none"
              stroke={strokeColor}
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={polylineStr}
            />
          )}

          {/* Data Points & Version Labels */}
          {points.map((pt) => {
            const isSelected = focusedPoint.idx === pt.idx;
            return (
              <g
                key={pt.snap.version}
                onClick={() => setSelectedIdx(pt.idx)}
                className="cursor-pointer"
              >
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isSelected ? 5 : 3.5}
                  fill="var(--color-surface)"
                  stroke={strokeColor}
                  strokeWidth={isSelected ? 2.5 : 2}
                />
                <text
                  x={pt.x}
                  y={height - 3}
                  textAnchor="middle"
                  fill="var(--color-status-gray)"
                  fontSize="9"
                  fontFamily="var(--font-primary)"
                >
                  v{pt.snap.version}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Selected Version Detail Footer */}
      <div className="flex items-center justify-between gap-2 rounded-[8px] bg-ui-subtle px-2.5 py-1.5 text-[10px]">
        <div className="flex items-center gap-1.5 text-brand-text font-medium">
          <span className="font-bold text-brand-primary tabular-nums">
            نسخه {toPersianDigits(focusedPoint.snap.version)}
          </span>
          <span className="text-status-gray">({formatShortDate(focusedPoint.snap.recordedAt)})</span>
          <span className="font-bold text-brand-primary tabular-nums">
            {formatCompactNumber(focusedPoint.snap[activeKey])}
          </span>
          {focusedPoint.snap.screenshotName && (
            <span className="text-brand-tertiary truncate max-w-[110px]">
              · اسکرین‌شات
            </span>
          )}
        </div>

        {sorted.length >= 2 && (
          <span className="text-status-gray tabular-nums shrink-0">
            رشد کل:{' '}
            <strong
              className={
                totalDeltaPercent > 0
                  ? 'text-status-green'
                  : totalDeltaPercent < 0
                  ? 'text-status-red'
                  : 'text-status-gray'
              }
            >
              <bdi dir="ltr">
                {totalDeltaPercent > 0 ? '+' : ''}
                {toPersianDigits(totalDeltaPercent)}٪
              </bdi>
            </strong>
          </span>
        )}
      </div>
    </div>
  );
};
