import type { LucideIcon } from 'lucide-react';
import { Card, PageHeader } from '../components/ui/Card';

/** Styled empty state for the tabs arriving in later build phases. */
export default function ComingSoon({
  icon: Icon,
  title,
  subtitle,
  blurb,
  bullets,
  accent = '#00973D',
}: {
  icon: LucideIcon;
  title: string;
  subtitle: string;
  blurb: string;
  bullets: string[];
  accent?: string;
}) {
  return (
    <div className="animate-fade-up">
      <PageHeader icon={Icon} title={title} subtitle={subtitle} accent={accent} />
      <Card className="overflow-hidden">
        <div className="flex flex-col items-center gap-4 px-4 py-12 text-center sm:py-16">
          <span className="grid h-16 w-16 place-items-center rounded-2xl" style={{ background: `${accent}14`, color: accent }}>
            <Icon size={30} strokeWidth={2.1} />
          </span>
          <div>
            <h3 className="text-[17px] font-extrabold text-fdc-ink">Coming in the next build phase</h3>
            <p className="mx-auto mt-1.5 max-w-md text-[13px] leading-snug text-fdc-grey">{blurb}</p>
          </div>
          <ul className="mx-auto flex max-w-md flex-wrap justify-center gap-2 pt-1">
            {bullets.map((b) => (
              <li
                key={b}
                className="rounded-full border px-3 py-1 text-[11.5px] font-semibold"
                style={{ borderColor: `${accent}30`, color: accent, background: `${accent}0D` }}
              >
                {b}
              </li>
            ))}
          </ul>
        </div>
      </Card>
    </div>
  );
}
