import React, { useId } from 'react';

export type AvatarEntityKind = 'individual' | 'group' | 'official_org';

interface EntityAvatarProps {
  entityKind: AvatarEntityKind;
  src?: string | null;
  alt: string;
  initials: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  ring?: boolean;
  className?: string;
}

/**
 * Material 3 Expressive 8-pointed star with smooth rounded corners (Shamseh)
 * in a 0..100 viewBox — defined per `tokens.json -> avatar-shape.official-organization`.
 */
export const OFFICIAL_ORG_STAR8_PATH =
  'M 45.25 7.18 Q 50.00 2.50 54.75 7.18 L 60.06 12.42 Q 63.97 16.28 69.46 16.32 L 76.92 16.37 Q 83.59 16.41 83.63 23.08 L 83.68 30.54 Q 83.72 36.03 87.58 39.94 L 92.82 45.25 Q 97.50 50.00 92.82 54.75 L 87.58 60.06 Q 83.72 63.97 83.68 69.46 L 83.63 76.92 Q 83.59 83.59 76.92 83.63 L 69.46 83.68 Q 63.97 83.72 60.06 87.58 L 54.75 92.82 Q 50.00 97.50 45.25 92.82 L 39.94 87.58 Q 36.03 83.72 30.54 83.68 L 23.08 83.63 Q 16.41 83.59 16.37 76.92 L 16.32 69.46 Q 16.28 63.97 12.42 60.06 L 7.18 54.75 Q 2.50 50.00 7.18 45.25 L 12.42 39.94 Q 16.28 36.03 16.32 30.54 L 16.37 23.08 Q 16.41 16.41 23.08 16.37 L 30.54 16.32 Q 36.03 16.28 39.94 12.42 L 45.25 7.18 Z';

/**
 * Distinct 8-pointed rounded star emblem icon for Official Organizations
 * (visually differentiates official organizations from regular groups).
 */
export const OfficialOrgIcon: React.FC<{ className?: string }> = ({
  className = 'h-3.5 w-3.5',
}) => (
  <svg
    viewBox="0 0 100 100"
    fill="none"
    aria-hidden="true"
    className={className}
  >
    <path d={OFFICIAL_ORG_STAR8_PATH} fill="currentColor" />
    <path
      d="M 35 51 L 46 62 L 67 40"
      stroke="var(--color-surface)"
      strokeWidth="10"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const SIZE_CLASSES: Record<
  NonNullable<EntityAvatarProps['size']>,
  { box: string; text: string; svgFontSize: number }
> = {
  sm: { box: 'h-9 w-9', text: 'text-xs', svgFontSize: 30 },
  md: { box: 'h-10 w-10', text: 'text-xs', svgFontSize: 28 },
  lg: { box: 'h-16 w-16', text: 'text-lg', svgFontSize: 27 },
  xl: { box: 'h-[84px] w-[84px]', text: 'text-xl', svgFontSize: 26 },
};

/**
 * Material Design Entity Avatar:
 * - individual   -> Circle (`--avatar-radius-individual: 9999px`)
 * - group        -> Rounded Square (`--avatar-radius-group: 22%`)
 * - official_org -> 8-Point Rounded Star (`OFFICIAL_ORG_STAR8_PATH`)
 */
export const EntityAvatar: React.FC<EntityAvatarProps> = ({
  entityKind,
  src,
  alt,
  initials,
  size = 'md',
  ring = false,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const dims = SIZE_CLASSES[size];

  if (entityKind === 'official_org') {
    const clipId = `star8-clip-${uid}`;
    const gradId = `star8-grad-${uid}`;
    const innerScale = ring ? 0.87 : 0.96;

    return (
      <div
        role="img"
        aria-label={alt}
        className={`relative shrink-0 select-none avatar-shape-official-org ${dims.box} ${className}`}
      >
        <svg viewBox="0 0 100 100" className="h-full w-full overflow-visible">
          <defs>
            <linearGradient id={gradId} x1="100%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="var(--color-tertiary)" />
              <stop offset="100%" stopColor="#393C97" />
            </linearGradient>
            <clipPath id={clipId}>
              <path d={OFFICIAL_ORG_STAR8_PATH} />
            </clipPath>
          </defs>

          {/* Outer surface ring following the exact 8-point rounded star contour */}
          {ring && <path d={OFFICIAL_ORG_STAR8_PATH} fill="var(--color-surface)" />}

          <g
            transform={`translate(50 50) scale(${innerScale}) translate(-50 -50)`}
            clipPath={`url(#${clipId})`}
          >
            {src ? (
              <image
                href={src}
                x="0"
                y="0"
                width="100"
                height="100"
                preserveAspectRatio="xMidYMid slice"
              />
            ) : (
              <>
                <rect x="0" y="0" width="100" height="100" fill={`url(#${gradId})`} />
                <text
                  x="50"
                  y="54"
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fill="var(--color-surface)"
                  fontSize={dims.svgFontSize}
                  fontWeight="700"
                  fontFamily="var(--font-primary)"
                >
                  {initials}
                </text>
              </>
            )}
          </g>
        </svg>
      </div>
    );
  }

  const shapeClass =
    entityKind === 'group' ? 'avatar-shape-group' : 'avatar-shape-individual';
  const ringClass = ring
    ? 'border-4 border-brand-surface shadow-sm'
    : 'border border-ui-border';

  if (src) {
    return (
      <img
        src={src}
        alt={alt}
        className={`shrink-0 bg-brand-surface object-cover ${dims.box} ${shapeClass} ${ringClass} ${className}`}
      />
    );
  }

  return (
    <div
      role="img"
      aria-label={alt}
      className={`flex shrink-0 items-center justify-center bg-brand-gradient font-bold text-brand-surface select-none ${dims.box} ${dims.text} ${shapeClass} ${ringClass} ${className}`}
    >
      {initials}
    </div>
  );
};
