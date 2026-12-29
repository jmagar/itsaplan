import type { LabbyMachine } from '@/lib/api/endpoints/labby';
import { useLabbyAgentsQuery } from '@/services/labby.service';

// The agents of a machine, and whether it answers: Labby lists one it can no longer reach too.
export function useLabbyMachine({ name, connected }: LabbyMachine) {
  const agents = useLabbyAgentsQuery(name, connected);
  return { agents: agents.data ?? [], online: connected && !agents.isError };
}
