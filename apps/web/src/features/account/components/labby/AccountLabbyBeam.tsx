import type { LabbyMachine } from '@/lib/api/endpoints/labby';
import { cn } from '@/lib/utils';
import { useLabbyMachine } from '../../hooks/useLabbyMachine';

// The line to a machine, `to` percent down: solid with a spark while it answers, else dotted.
export default function AccountLabbyBeam({ machine, to }: { machine: LabbyMachine; to: number }) {
  const { online } = useLabbyMachine(machine);
  const path = { d: `M0 50 C55 50 45 ${to} 100 ${to}`, vectorEffect: 'non-scaling-stroke' };
  return (
    <g>
      <path {...path} className={cn('session-beam', online && 'session-beam-online')} />
      {online && <path {...path} className="session-spark" />}
    </g>
  );
}
