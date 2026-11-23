import type { LucideIcon } from 'lucide-react';

export interface TabDef<T extends string = string> {
  key: T;
  label: string;
  icon?: LucideIcon;
  soon?: boolean;
}

/** Primary navigation tabs (icon + label) with a sliding underline. */
export function Tabs<T extends string>({
  tabs,
  active,
  onChange,
  accent = '#00973D',
}: {
  tabs: TabDef<T>[];
  active: T;
  onChange: (t: T) => void;
  accent?: string;
}) {
  return (
    <div className="bd-scroll flex gap-1 overflow-x-auto">
      {tabs.map((t) => {
        const isActive = t.key === active;
        const Icon = t.icon;
        return (
          <button
            key={t.key}
            onClick={() => onChange(t.key)}
            className={`group relative flex shrink-0 items-center gap-2 rounded-t-xl px-3.5 py-2.5 text-[13px] font-semibold transition ${
              isActive ? '' : 'text-fdc-grey hover:text-fdc-slate'
            }`}
            style={isActive ? { color: accent } : undefined}
          >
            {Icon && <Icon size={16} strokeWidth={2.3} className={isActive ? '' : 'opacity-70'} />}
            <span className="whitespace-nowrap">{t.label}</span>
            {t.soon && (
              <span className="rounded-full bg-fdc-gold/20 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-fdc-gold-dark">
                soon
              </span>
            )}
            <span
              className="absolute inset-x-2 bottom-0 h-[3px] rounded-full transition-all"
              style={{
                background: isActive ? accent : 'transparent',
                opacity: isActive ? 1 : 0,
              }}
            />
          </button>
        );
      })}
    </div>
  );
}
