import React from 'react';
import {Award, BookOpen, GraduationCap, Heart, School, Sparkles} from 'lucide-react';
import {AnimatedLogo} from './AnimatedLogo';

interface CreatorCardProps {
  compact?: boolean;
}

export const CreatorCard: React.FC<CreatorCardProps> = ({compact = false}) => {
  return (
    <section
      data-testid="creator-card"
      className={`rounded-2xl border border-[#E2DFD6] dark:border-slate-800 bg-white dark:bg-[#121826] shadow-xs overflow-hidden ${
        compact ? 'p-5' : 'p-6 sm:p-7'
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div className="space-y-3 min-w-0">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-[#0F4C81] dark:text-sky-400">
            <Sparkles className="w-3.5 h-3.5" />
            About the Creator
          </div>

          <div className="flex items-center gap-3.5">
            <AnimatedLogo size="md" showText={false} />
            <div className="min-w-0">
              <h3 className="font-display text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                Jaswant P
              </h3>
              <p className="text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-300">
                Creator &amp; Student Developer of{' '}
                <span className="font-bold text-[#0F4C81] dark:text-sky-300">JEE CRUSH ♥️</span>
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-[#F8F7F3] dark:bg-[#0D1320] border border-[#E7E4DC] dark:border-slate-800">
              <div className="w-8 h-8 rounded-lg bg-blue-600/10 text-[#0F4C81] dark:text-sky-300 flex items-center justify-center shrink-0">
                <GraduationCap className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Qualification
                </div>
                <div className="text-sm font-bold text-slate-900 dark:text-white">12th STD</div>
              </div>
            </div>

            <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-[#F8F7F3] dark:bg-[#0D1320] border border-[#E7E4DC] dark:border-slate-800">
              <div className="w-8 h-8 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-300 flex items-center justify-center shrink-0">
                <School className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  School
                </div>
                <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  JEE CENTRE SIVAGANGAI
                </div>
              </div>
            </div>
          </div>

          {!compact && (
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
              Crafted for IIT-JEE aspirants — combining 4,294+ real chapter-wise PYQs, all-3-subject
              ExamPrepKaro non-PYQ mocks, Tom the study creature &amp; animated faculty with voice
              mentoring, and a zero-lag split-screen rough pad.
            </p>
          )}
        </div>

        <div className="flex sm:flex-col items-start sm:items-end gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 shrink-0">
          <div className="inline-flex items-center gap-1.5 text-rose-600 dark:text-rose-400 font-bold">
            <Heart className="w-3.5 h-3.5 fill-current" />
            Built for IIT-JEE Aspirants
          </div>
          <div className="inline-flex items-center gap-1.5">
            <Award className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            Sivagangai · India
          </div>
          <div className="inline-flex items-center gap-1.5">
            <BookOpen className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            4,294+ Real PYQs · Non-PYQ Mocks
          </div>
        </div>
      </div>
    </section>
  );
};
