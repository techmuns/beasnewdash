import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

/** The one tab-level page header — a consistent opener for every tab. */
export function PageHeader({
  icon: Icon,
  title,
  subtitle,
  right,
  accent = '#00973D',
}: {
  icon?: LucideIcon;
  title: ReactNode;
  subtitle?: ReactNode;
  right?: ReactNode;
  accent?: string;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-2.5">
      <div className="min-w-0">
        <h2 className="flex items-center gap-1.5 text-[16px] font-bold leading-tight text-fdc-ink">
          {Icon && <Icon size={17} strokeWidth={2.3} className="shrink-0" style={{ color: accent }} />}
          <span>{title}</span>
        </h2>
        {subtitle && <p className="mt-1 max-w-3xl text-[12.5px] leading-snug text-fdc-grey">{subtitle}</p>}
      </div>
      {right && <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">{right}</div>}
    </div>
  );
}

export function Card({
  children,
  className = '',
  pad = true,
  onClick,
}: {
  children: ReactNode;
  className?: string;
  pad?: boolean;
  onClick?: () => void;
}) {
  return (
    <section
      onClick={onClick}
      className={`min-w-0 rounded-2xl border border-black/[0.06] bg-white shadow-card ${pad ? 'p-4 sm:p-5' : ''} ${className}`}
    >
      {children}
    </section>
  );
}

export function CardHeader({
  icon: Icon,
  title,
  subtitle,
  right,
  accent = '#00973D',
}: {
  icon?: LucideIcon;
  title: ReactNode;
  subtitle?: ReactNode;
  right?: ReactNode;
  accent?: string;
}) {
  return (
    <div className="mb-3 flex items-start justify-between gap-3">
      <div className="flex items-start gap-2.5">
        {Icon && (
          <span
            className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg"
            style={{ background: `${accent}14`, color: accent }}
          >
            <Icon size={17} strokeWidth={2.2} />
          </span>
        )}
        <div>
          <h3 className="text-[15px] font-bold leading-tight text-fdc-ink">{title}</h3>
          {subtitle && <p className="mt-0.5 text-[12.5px] leading-snug text-fdc-grey">{subtitle}</p>}
        </div>
      </div>
      {right && <div className="shrink-0">{right}</div>}
    </div>
  );
}

export function Badge({
  children,
  color = '#707070',
  soft = true,
  className = '',
}: {
  children: ReactNode;
  color?: string;
  soft?: boolean;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold leading-none ${className}`}
      style={soft ? { background: `${color}18`, color } : { background: color, color: '#fff' }}
    >
      {children}
    </span>
  );
}

export function Pill({
  children,
  className = '',
  color = '#343434',
}: {
  children: ReactNode;
  className?: string;
  color?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10.5px] font-medium ${className}`}
      style={{ borderColor: `${color}30`, color }}
    >
      {children}
    </span>
  );
}
