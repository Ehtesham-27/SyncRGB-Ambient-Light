import React from 'react';

export const PageHeader: React.FC<{
  title: string;
  subtitle: string;
  actions?: React.ReactNode;
}> = ({ title, subtitle, actions }) => (
  <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
    <div>
      <h1 className="text-2xl font-bold tracking-tight text-white">{title}</h1>
      <p className="mt-1 text-sm text-[var(--text-secondary)]">{subtitle}</p>
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
  </div>
);

export const SectionCard: React.FC<{
  title?: string;
  description?: string;
  headerRight?: React.ReactNode;
  glow?: boolean;
  className?: string;
  children: React.ReactNode;
}> = React.memo(({ title, description, headerRight, glow = false, className = '', children }) => (
  <section
    className={`sakuga-card ${glow ? 'sakuga-card-glow' : ''} p-5 ${className}`}
  >
    {(title || headerRight) && (
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          {title && <h2 className="text-base font-semibold text-white">{title}</h2>}
          {description && (
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{description}</p>
          )}
        </div>
        {headerRight}
      </div>
    )}
    {children}
  </section>
));
SectionCard.displayName = 'SectionCard';

export const SettingRow: React.FC<{
  label: string;
  description?: string;
  control: React.ReactNode;
  className?: string;
}> = ({ label, description, control, className = '' }) => (
  <div
    className={`flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/[0.06] bg-white/[0.02] px-4 py-3 transition hover:border-violet-500/25 ${className}`}
  >
    <div className="min-w-[200px] flex-1">
      <div className="text-sm font-medium text-[var(--text-primary)]">{label}</div>
      {description && (
        <div className="mt-0.5 text-xs text-[var(--text-secondary)]">{description}</div>
      )}
    </div>
    <div className="flex shrink-0 items-center gap-3">{control}</div>
  </div>
);

export const StatusBadge: React.FC<{
  status: 'running' | 'starting' | 'stopping' | 'stopped' | 'error' | 'ok' | 'warn';
  label?: string;
}> = React.memo(({ status, label }) => {
  const styles: Record<string, string> = {
    running: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
    ok: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
    starting: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
    stopping: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
    warn: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
    error: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
    stopped: 'border-slate-500/35 bg-slate-500/10 text-slate-300',
  };
  const dotColors: Record<string, string> = {
    running: 'bg-emerald-400',
    ok: 'bg-emerald-400',
    starting: 'bg-amber-400',
    stopping: 'bg-amber-400',
    warn: 'bg-amber-400',
    error: 'bg-rose-400',
    stopped: 'bg-slate-400',
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold capitalize ${
        styles[status] || styles.stopped
      }`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dotColors[status] || dotColors.stopped}`} />
      {label ?? status}
    </span>
  );
});
StatusBadge.displayName = 'StatusBadge';
