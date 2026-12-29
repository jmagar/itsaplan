import type { ReactNode, Ref } from 'react';
import { Direction } from 'radix-ui';
import { useTranslations } from 'next-intl';
import ResizeGrip from '@/components/common/ResizeGrip';
import { useIsMobile } from '@/hooks/use-mobile';
import type { SessionPlace } from '@/hooks/useAgentSessionWindow';
import { cn } from '@/lib/utils';
import { useFloatingBox } from '../hooks/useFloatingBox';

const EDGES: Record<string, string> = {
  n: 'inset-x-3 -top-1 h-2 cursor-ns-resize',
  s: 'inset-x-3 -bottom-1 h-2 cursor-ns-resize',
  e: 'inset-y-3 -right-1 w-2 cursor-ew-resize',
  w: 'inset-y-3 -left-1 w-2 cursor-ew-resize',
  ne: '-top-1 -right-1 size-4 cursor-nesw-resize',
  nw: '-top-1 -left-1 size-4 cursor-nwse-resize',
  se: '-right-1 -bottom-1 size-4 cursor-nwse-resize',
  sw: '-bottom-1 -left-1 size-4 cursor-nesw-resize',
};

// The frame of the open session: a column at the end edge of the page, a window the person
// moves, or on a phone the whole screen. Only its look changes between them.
export default function SessionWindow({
  ref,
  place,
  width,
  onWiden,
  children,
}: {
  ref: Ref<HTMLElement>;
  place: SessionPlace;
  width: string;
  // By how much, from where the drag began.
  onWiden: (by: number) => void;
  children: ReactNode;
}) {
  const t = useTranslations('labby.window');
  const direction = Direction.useDirection();
  const isMobile = useIsMobile();
  const floating = place === 'window' && !isMobile;
  const { box, held, onPointerDown, onKeyDown } = useFloatingBox(floating);

  let style = {};
  if (floating && box) style = { left: box.x, top: box.y, width: box.w, height: box.h };
  else if (!isMobile) style = { width };

  return (
    <section
      ref={ref}
      data-beside
      data-floating={floating || undefined}
      aria-label={t(floating ? 'windowLabel' : 'label')}
      tabIndex={floating ? 0 : -1}
      onPointerDown={onPointerDown}
      onKeyDown={(e) => {
        onKeyDown(e);
        // The Escape pressed here is not for the issue behind it.
        if (e.key === 'Escape' && !e.defaultPrevented) e.preventDefault();
      }}
      style={style}
      className={cn(
        'session-frame session-shape @container/session fixed z-50 flex flex-col bg-rail outline-none',
        floating
          ? 'rounded-[20px] shadow-[var(--modal-shadow)] focus-visible:ring-[3px] focus-visible:ring-ring/50'
          : 'inset-y-0 end-0 max-w-full border-s border-divider pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] max-md:inset-x-0 max-md:border-0 md:max-[1100px]:shadow-[var(--side-panel-shadow)]',
        held && 'select-none **:data-drag:cursor-grabbing',
      )}
    >
      {children}
      {floating &&
        Object.entries(EDGES).map(([edge, look]) => (
          <div key={edge} data-edge={edge} className={cn('absolute touch-none', look)} />
        ))}
      {!floating && !isMobile && (
        <ResizeGrip
          label={t('resize')}
          className="absolute inset-y-0 start-0 z-10"
          onDrag={(deltaX) => onWiden(direction === 'rtl' ? deltaX : -deltaX)}
        />
      )}
    </section>
  );
}
