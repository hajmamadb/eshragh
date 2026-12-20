import React from 'react';

interface AssessmentIconProps {
  className?: string;
  strokeWidth?: number;
}

/**
 * Custom outline SVG icon for Evaluation / Assessment (based on assessment_28234):
 * document with checklist dashes + magnifying glass with checkmark.
 */
export const AssessmentIcon: React.FC<AssessmentIconProps> = ({
  className = 'h-4 w-4',
  strokeWidth = 1.9,
}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    {/* Document outline (open on bottom-right for the magnifier) */}
    <path d="M12.5 21.5H5a2.5 2.5 0 0 1-2.5-2.5V5A2.5 2.5 0 0 1 5 2.5h11.5A2.5 2.5 0 0 1 19 5v3.5" />
    {/* List dashes */}
    <line x1="6" y1="7.5" x2="8.2" y2="7.5" />
    <line x1="10.8" y1="7.5" x2="15.5" y2="7.5" />
    <line x1="6" y1="11.5" x2="8.2" y2="11.5" />
    <line x1="6" y1="15.5" x2="8.2" y2="15.5" />
    {/* Magnifying glass */}
    <circle cx="15.2" cy="15.2" r="5" />
    <line x1="18.9" y1="18.9" x2="22" y2="22" />
    {/* Checkmark inside lens */}
    <path d="M13 15.3l1.5 1.5 3-3.1" />
  </svg>
);
