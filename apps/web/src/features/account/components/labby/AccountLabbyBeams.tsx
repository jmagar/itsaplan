import type { LabbyMachine } from '@/lib/api/endpoints/labby';
import AccountLabbyBeam from './AccountLabbyBeam';

// Stand in for the machines that are not known yet, as AccountLabbyMachines has it.
const UNKNOWN = ['a', 'b', 'c'].map((name) => ({ name, label: '', connected: false }));

// The lines from Labby to the rows of the machines, which share the height evenly.
export default function AccountLabbyBeams({ machines }: { machines: LabbyMachine[] }) {
  const ends = machines.length > 0 ? machines : UNKNOWN;
  return (
    <div aria-hidden className="relative">
      {machines.length > 0 && (
        <span className="mx-auto mt-2 block h-5 w-0 border-s-2 border-dotted border-input @2xl:hidden" />
      )}
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="absolute inset-0 hidden size-full overflow-visible fill-none @2xl:block rtl:-scale-x-100"
      >
        {ends.map((machine, index) => (
          <AccountLabbyBeam
            key={machine.name}
            machine={machine}
            to={((index + 0.5) / ends.length) * 100}
          />
        ))}
      </svg>
    </div>
  );
}
