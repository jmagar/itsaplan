import { useTranslations } from 'next-intl';
import { TableCell, TableRow } from '@/components/ui/table';
import type { LabbyMachine } from '@/lib/api/endpoints/labby';
import { useLabbyAgentsQuery } from '@/services/labby.service';

export default function AccountLabbyMachineRow({
  machine: { name, label, connected },
}: {
  machine: LabbyMachine;
}) {
  const t = useTranslations('labby.new');
  const agents = useLabbyAgentsQuery(name, connected);
  return (
    <TableRow>
      <TableCell className="font-medium">
        <bdi>{label}</bdi>
      </TableCell>
      <TableCell className="text-muted-foreground">
        {agents.data?.map((agent) => agent.name).join(', ')}
      </TableCell>
      <TableCell className="text-end text-muted-foreground">
        {t(connected && !agents.isError ? 'online' : 'offline')}
      </TableCell>
    </TableRow>
  );
}
