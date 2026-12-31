'use client';

import { Lock } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { PRO_FEATURE_PLAN, type ProFeature, type ProPlan } from '@/utils/app';
import { cn } from '@/lib/utils';

// The mark on something of another edition that is stored here, such as a dashboard widget
// this instance cannot draw: where it works, with no link. `className` restyles the box, as a
// locked dashboard widget lays it over its drawing, and `text` replaces the words.
export default function SectionPreviewBanner({
  feature,
  plan = PRO_FEATURE_PLAN[feature],
  text,
  className,
}: {
  feature: ProFeature;
  plan?: ProPlan;
  text?: string;
  className?: string;
}) {
  const t = useTranslations('sections.previews');

  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed px-4 py-2',
        className,
      )}
    >
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Lock className="size-4 shrink-0" />
        {text ?? t(`availableOn.${plan}`)}
      </p>
    </div>
  );
}
