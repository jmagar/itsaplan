import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { vmlSessionLink } from '@/utils/vmlLinks';
import VmlLink from './VmlLink';

// Goes on with the same session in VML. VML is an app for computers, so a phone has no button.
export default function SessionVmlButton({ uri }: { uri: string }) {
  const t = useTranslations('labby.openIn');
  const link = vmlSessionLink(uri);
  if (!link) return null;
  return (
    <Button
      asChild
      variant="ghost"
      size="sm"
      className="h-7 px-2 text-muted-foreground hover:text-foreground max-md:hidden"
    >
      <VmlLink href={link} aria-label={t('sessionVml')} title={t('sessionVml')}>
        {t('vml')}
      </VmlLink>
    </Button>
  );
}
