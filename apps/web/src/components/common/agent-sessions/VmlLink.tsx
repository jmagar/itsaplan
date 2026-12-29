import type { ComponentProps } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { whenNoAppOpens } from '@/utils/desktopApp';

// A link to a page of VML, which says so when VML is not on this computer.
export default function VmlLink({ onClick, ...props }: ComponentProps<'a'>) {
  const t = useTranslations('labby.openIn');
  return (
    <a
      {...props}
      onClick={(e) => {
        onClick?.(e);
        whenNoAppOpens(() => toast.error(t('noVml')));
      }}
    />
  );
}
