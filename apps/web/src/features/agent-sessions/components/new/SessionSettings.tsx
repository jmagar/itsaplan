import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { LabbySessionStart, LabbySetting } from '@/lib/api/endpoints/labby';
import { cn } from '@/lib/utils';
import { splitSettings } from '../../utils/newSession';
import SessionSettingPick from './SessionSettingPick';

// What the agent can be set to, as rows of the grid it stands in.
export default function SessionSettings({
  settings,
  config,
  onChange,
}: {
  settings: LabbySetting[];
  config: LabbySessionStart['config'];
  onChange: (config: LabbySessionStart['config']) => void;
}) {
  const t = useTranslations('labby.new');
  const [open, setOpen] = useState(false);
  const { common, more } = splitSettings(settings);
  return (
    <>
      {[...common, ...(open ? more : [])].map((setting) => (
        <SessionSettingPick
          key={setting.id}
          setting={setting}
          value={config[setting.id]}
          onChange={(value) => {
            const { [setting.id]: _, ...others } = config;
            onChange(value === undefined ? others : { ...others, [setting.id]: value });
          }}
        />
      ))}
      {more.length > 0 && (
        <button
          type="button"
          aria-expanded={open}
          className="col-span-2 flex h-8.5 w-fit items-center gap-1 rounded-md text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 max-md:h-11"
          onClick={() => setOpen(!open)}
        >
          <ChevronRight className={cn('size-3.5', open ? 'rotate-90' : 'rtl:rotate-180')} />
          {t('more')}
        </button>
      )}
    </>
  );
}
