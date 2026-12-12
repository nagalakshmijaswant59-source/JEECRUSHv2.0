import React, {useState} from 'react';

interface VisualBannerProps {
  src: string;
  alt: string;
  fallbackGradient?: string;
  className?: string;
  children: React.ReactNode;
}

export const VisualBanner: React.FC<VisualBannerProps> = ({
  src,
  alt,
  fallbackGradient = 'from-slate-900 via-indigo-950 to-slate-900',
  className = '',
  children,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div
      className={`relative overflow-hidden rounded-2xl border border-slate-200/80 dark:border-white/10 bg-gradient-to-br ${fallbackGradient} ${className}`}
    >
      {!imgFailed && (
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          loading="eager"
          onError={() => setImgFailed(true)}
          className="absolute inset-0 w-full h-full object-cover object-center opacity-55 dark:opacity-50 scale-[1.01] select-none pointer-events-none"
        />
      )}
      <div className="absolute inset-0 bg-gradient-to-r from-[#090E1A]/90 via-[#090E1A]/72 to-[#090E1A]/45" />
      <div className="relative z-10">{children}</div>
    </div>
  );
};
