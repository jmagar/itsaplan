import { Badge } from '@/components/ui/badge';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { useSourceMark } from '@/hooks/useSourceMark';

// The mark of a source with its name in a tooltip: a repository host, or a source an edition
// adds. It follows the name of someone without an account here, such as the author of a synced
// comment, and precedes the identifier of an issue that came from there. A source with no icon
// shows nothing. A comment that its member wrote in Roam gets a badge instead.
export default function ActorSourceIcon({
  source,
  className,
}: {
  source: string;
  className?: string;
}) {
  const { label, mark } = useSourceMark(source, className);
  if (source === 'roam')
    return (
      <Badge variant="outline" className={cn('px-1.5 py-0 text-muted-foreground', className)}>
        Roam
      </Badge>
    );
  if (!mark) return null;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{mark}</TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
