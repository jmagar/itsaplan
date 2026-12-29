import { Minus, PanelRight, PictureInPicture2, X } from 'lucide-react';
import { useTranslations } from 'next-intl';

import type { SessionPlace } from '@/hooks/useAgentSessionWindow';
import SessionIconButton from './SessionIconButton';

// Moves the session between its places. A phone has one place only.
export default function SessionWindowControls({
  place,
  onPopOut,
  onDock,
  onClose,
}: {
  place: SessionPlace;
  onPopOut: () => void;
  onDock: () => void;
  onClose: () => void;
}) {
  const t = useTranslations('labby.window');
  const tCommon = useTranslations('common');
  const floating = place === 'window';
  return (
    <>
      <span className="contents max-md:hidden">
        {floating ? (
          <SessionIconButton label={t('dock')} icon={PanelRight} onClick={onDock} />
        ) : (
          <SessionIconButton label={t('popOut')} icon={PictureInPicture2} onClick={onPopOut} />
        )}
      </span>
      <SessionIconButton
        label={floating ? t('shrink') : tCommon('close')}
        icon={floating ? Minus : X}
        onClick={onClose}
      />
    </>
  );
}
