import { useTranslations } from 'next-intl';
import { Table, TableBody, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { LabbyMachine } from '@/lib/api/endpoints/labby';
import AccountLabbyMachineRow from './AccountLabbyMachineRow';

const HEAD = 'text-xs font-medium text-muted-foreground';

// The machines agents can be started on.
export default function AccountLabbyMachines({ machines }: { machines: LabbyMachine[] }) {
  const t = useTranslations('labby.connection');
  return (
    <>
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className={HEAD}>{t('columns.machine')}</TableHead>
            <TableHead className={HEAD}>{t('columns.agents')}</TableHead>
            <TableHead className={`text-end ${HEAD}`}>{t('columns.state')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {machines.map((machine) => (
            <AccountLabbyMachineRow key={machine.name} machine={machine} />
          ))}
        </TableBody>
      </Table>
      <p className="text-xs text-muted-foreground">{t('ready')}</p>
    </>
  );
}
