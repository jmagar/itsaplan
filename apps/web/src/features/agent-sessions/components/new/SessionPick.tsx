import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

// One choice of a new session: its name, what is picked, and a menu with the rest.
export default function SessionPick({
  label,
  value,
  children,
}: {
  label: string;
  value: string;
  children: ReactNode;
}) {
  return (
    <>
      <span className="text-muted-foreground">{label}</span>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={`${label}: ${value}`}
          className="flex h-8.5 min-w-0 items-center gap-2 rounded-[10px] px-2 text-start font-medium outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[state=open]:bg-accent max-md:h-11"
        >
          <span className="truncate">{value}</span>
          <ChevronDown aria-hidden className="ms-auto size-3.5 shrink-0 text-subtle-foreground" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="session-menu max-w-[90vw] min-w-56">
          {children}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
