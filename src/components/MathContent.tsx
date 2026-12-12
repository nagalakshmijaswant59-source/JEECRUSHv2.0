import React, {useMemo} from 'react';
import {renderRichMath} from '../lib/richMath';

interface MathContentProps {
  html: string;
  compact?: boolean;
  className?: string;
}

export const MathContent: React.FC<MathContentProps> = React.memo(
  ({html, compact = false, className = ''}) => {
    const rendered = useMemo(() => renderRichMath(html, compact), [html, compact]);
    return (
      <div
        className={`pyq-rich ${compact ? 'pyq-rich-compact' : ''} ${className}`}
        dangerouslySetInnerHTML={{__html: rendered}}
      />
    );
  },
);

MathContent.displayName = 'MathContent';

interface ProgressRingProps {
  total: number;
  attempted: number;
  correct: number;
  size?: number;
  strokeWidth?: number;
}

export const ProgressRing: React.FC<ProgressRingProps> = ({
  total,
  attempted,
  correct,
  size = 40,
  strokeWidth = 3.5,
}) => {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const correctRatio = total > 0 ? Math.min(1, correct / total) : 0;
  const attemptedRatio = total > 0 ? Math.min(1, attempted / total) : 0;
  const wrongRatio = Math.max(0, attemptedRatio - correctRatio);

  const correctLen = circumference * correctRatio;
  const wrongLen = circumference * wrongRatio;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      className="shrink-0 -rotate-90"
      aria-hidden="true"
    >
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        className="text-slate-200 dark:text-slate-800"
      />
      {wrongLen > 0 && (
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          strokeDasharray={`${wrongLen} ${circumference}`}
          strokeDashoffset={-correctLen}
          strokeLinecap="butt"
          className="text-rose-500 dark:text-rose-400 transition-all duration-300"
        />
      )}
      {correctLen > 0 && (
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          strokeDasharray={`${correctLen} ${circumference}`}
          strokeLinecap="butt"
          className="text-emerald-600 dark:text-emerald-400 transition-all duration-300"
        />
      )}
    </svg>
  );
};
