import React from 'react';
import { TrendingUp, TrendingDown, Minus } from 'lucide-react';

const TONE_MAP = {
  slate: {
    card: 'border-slate-200/90 hover:border-slate-300',
    activeCard: 'border-slate-400 bg-slate-50/70 ring-2 ring-slate-200',
    value: 'text-slate-900',
    iconBox: 'bg-slate-100 text-slate-600',
    accent: 'bg-slate-400'
  },
  indigo: {
    card: 'border-slate-200/90 hover:border-indigo-300',
    activeCard: 'border-indigo-400 bg-indigo-50/50 ring-2 ring-indigo-100',
    value: 'text-indigo-700',
    iconBox: 'bg-indigo-50 text-indigo-600',
    accent: 'bg-indigo-500'
  },
  sky: {
    card: 'border-slate-200/90 hover:border-sky-300',
    activeCard: 'border-sky-400 bg-sky-50/60 ring-2 ring-sky-100',
    value: 'text-sky-700',
    iconBox: 'bg-sky-50 text-sky-600',
    accent: 'bg-sky-500'
  },
  amber: {
    card: 'border-slate-200/90 hover:border-amber-300',
    activeCard: 'border-amber-400 bg-amber-50/60 ring-2 ring-amber-100',
    value: 'text-amber-600',
    iconBox: 'bg-amber-50 text-amber-600',
    accent: 'bg-amber-500'
  },
  emerald: {
    card: 'border-slate-200/90 hover:border-emerald-300',
    activeCard: 'border-emerald-400 bg-emerald-50/60 ring-2 ring-emerald-100',
    value: 'text-emerald-600',
    iconBox: 'bg-emerald-50 text-emerald-600',
    accent: 'bg-emerald-500'
  },
  rose: {
    card: 'border-slate-200/90 hover:border-rose-300',
    activeCard: 'border-rose-400 bg-rose-50/60 ring-2 ring-rose-100',
    value: 'text-rose-600',
    iconBox: 'bg-rose-50 text-rose-600',
    accent: 'bg-rose-500'
  },
  violet: {
    card: 'border-slate-200/90 hover:border-violet-300',
    activeCard: 'border-violet-400 bg-violet-50/60 ring-2 ring-violet-100',
    value: 'text-violet-600',
    iconBox: 'bg-violet-50 text-violet-600',
    accent: 'bg-violet-500'
  }
};

export function KpiDeltaBadge({ delta }) {
  if (!delta) return null;
  const toneCls =
    delta.tone === 'positive'
      ? 'text-emerald-700 bg-emerald-50 border-emerald-100'
      : delta.tone === 'negative'
      ? 'text-rose-700 bg-rose-50 border-rose-100'
      : 'text-slate-600 bg-slate-100/80 border-slate-200/70';

  const Icon = delta.dir === 'up' ? TrendingUp : delta.dir === 'down' ? TrendingDown : Minus;

  return (
    <div
      title={delta.text}
      className={`mt-2.5 flex w-full min-w-0 items-center gap-1.5 rounded-lg border px-2 py-1 text-[10.5px] font-medium leading-tight ${toneCls}`}
    >
      <Icon className="h-3 w-3 shrink-0" />
      <span className="min-w-0 truncate">{delta.text}</span>
    </div>
  );
}

/**
 * Unified KPI card across all operational views:
 * - Uniform flex-col justify-between height across grid rows (no vertical centering mismatch on buttons)
 * - Strict min-w-0 & overflow-hidden so trend badges never spill outside the card border
 */
export default function KpiCard({
  label,
  value,
  inlineHint,
  subtitle,
  subtitleAction,
  delta,
  icon: Icon,
  tone = 'slate',
  active = false,
  onClick,
  valueClassName = '',
  className = '',
  title
}) {
  const palette = TONE_MAP[tone] || TONE_MAP.slate;
  const isClickable = typeof onClick === 'function';
  const Wrapper = isClickable ? 'button' : 'div';

  return (
    <Wrapper
      type={isClickable ? 'button' : undefined}
      onClick={onClick}
      title={title}
      className={`group relative flex h-full w-full min-w-0 flex-col justify-between overflow-hidden rounded-xl border bg-white p-4 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all ${
        active
          ? palette.activeCard
          : `${palette.card} ${isClickable ? 'cursor-pointer hover:-translate-y-0.5 hover:shadow-sm' : ''}`
      } ${className}`}
    >
      {/* Subtle top status hairline */}
      <span className={`pointer-events-none absolute inset-x-0 top-0 h-[2.5px] opacity-80 ${palette.accent}`} />

      <div className="min-w-0 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <span className="text-[11px] font-semibold leading-snug text-slate-500">
            {label}
          </span>
          {Icon && (
            <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${palette.iconBox}`}>
              <Icon className="h-3.5 w-3.5" />
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0">
          <span className={`text-2xl font-bold tracking-tight tabular-nums leading-none ${palette.value} ${valueClassName}`}>
            {value}
          </span>
          {inlineHint && (
            <span className="text-[11px] font-medium text-slate-500 truncate">
              {inlineHint}
            </span>
          )}
        </div>
      </div>

      <div className="min-w-0 pt-1">
        {subtitleAction ? (
          subtitleAction
        ) : subtitle ? (
          <div className="mt-1.5 text-[11px] leading-snug text-slate-400 truncate" title={typeof subtitle === 'string' ? subtitle : undefined}>
            {subtitle}
          </div>
        ) : null}
        {delta && <KpiDeltaBadge delta={delta} />}
      </div>
    </Wrapper>
  );
}
