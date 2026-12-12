import React from 'react';

interface AnimatedLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showText?: boolean;
  showCredit?: boolean;
  className?: string;
}

const ICON_DIMS: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'w-9 h-9',
  md: 'w-11 h-11',
  lg: 'w-16 h-16',
};

/**
 * Brand-new Hexagonal Sapphire & Gold Academic Prism Crest Logo for JEE CRUSH ♥️
 */
export const AnimatedLogo: React.FC<AnimatedLogoProps> = ({
  size = 'md',
  showText = true,
  showCredit = true,
  className = '',
}) => {
  return (
    <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <div
        className={`relative ${ICON_DIMS[size]} shrink-0 rounded-xl bg-gradient-to-br from-[#0F4C81] via-[#1D4ED8] to-[#0E7490] p-[2px] shadow-md shadow-blue-900/20 flex items-center justify-center`}
      >
        <div className="w-full h-full rounded-[10px] bg-[#0B1324] flex items-center justify-center relative overflow-hidden">
          <svg viewBox="0 0 64 64" className="w-full h-full" aria-hidden="true">
            <defs>
              <linearGradient id="jcHexRim" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#38BDF8" />
                <stop offset="50%" stopColor="#F59E0B" />
                <stop offset="100%" stopColor="#FB7185" />
              </linearGradient>
              <linearGradient id="jcShieldFill" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#1E3A8A" />
                <stop offset="100%" stopColor="#0F172A" />
              </linearGradient>
              <linearGradient id="jcRubyHeart" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#FB7185" />
                <stop offset="100%" stopColor="#E11D48" />
              </linearGradient>
            </defs>

            {/* Hexagonal Prism Shield */}
            <polygon
              points="32,5 55,18 55,46 32,59 9,46 9,18"
              fill="url(#jcShieldFill)"
              stroke="url(#jcHexRim)"
              strokeWidth="2.4"
              strokeLinejoin="round"
            />

            {/* Inner geometric prism facets */}
            <polygon
              points="32,12 48,21 48,43 32,52 16,43 16,21"
              fill="none"
              stroke="#38BDF8"
              strokeOpacity="0.28"
              strokeWidth="1.2"
            />

            {/* Orbiting golden spark around hexagon */}
            <g className="jc-prism-orbit">
              <circle
                cx="32"
                cy="32"
                r="23"
                fill="none"
                stroke="#F59E0B"
                strokeWidth="1.2"
                strokeDasharray="6 14"
                strokeOpacity="0.65"
              />
              <circle cx="32" cy="9" r="3.2" fill="#FBBF24" />
              <circle cx="52" cy="44" r="2.2" fill="#38BDF8" />
            </g>

            {/* Central glowing ruby heart + precision checkmark */}
            <g className="jc-heart-beat">
              <path
                d="M32 45.5C32 45.5 20.5 38.2 20.5 29.2C20.5 25.3 23.4 22.4 27 22.4C29.2 22.4 31 23.7 32 25.5C33 23.7 34.8 22.4 37 22.4C40.6 22.4 43.5 25.3 43.5 29.2C43.5 38.2 32 45.5 32 45.5Z"
                fill="url(#jcRubyHeart)"
              />
              <path
                d="M27.3 33L30.8 36.4L37.2 28.8"
                fill="none"
                stroke="#FFFFFF"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </g>
          </svg>
        </div>
      </div>

      {showText && (
        <div className="min-w-0">
          <div
            className={`font-display font-extrabold tracking-tight leading-none flex items-center gap-1 ${
              size === 'lg'
                ? 'text-2xl text-slate-900 dark:text-white'
                : size === 'sm'
                  ? 'text-[14.5px] text-slate-900 dark:text-white'
                  : 'text-[16px] text-slate-900 dark:text-white'
            }`}
          >
            <span className="bg-gradient-to-r from-[#0F4C81] via-[#1D4ED8] to-[#0E7490] dark:from-sky-300 dark:via-blue-300 dark:to-amber-300 bg-clip-text text-transparent">
              JEE CRUSH
            </span>
            <span className="text-rose-600 dark:text-rose-400 jc-heart-beat inline-block" aria-hidden="true">
              ♥️
            </span>
          </div>
          {showCredit && (
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate mt-0.5">
              by Jaswant P
            </div>
          )}
        </div>
      )}
    </div>
  );
};
