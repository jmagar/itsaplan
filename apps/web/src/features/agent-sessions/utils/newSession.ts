import type {
  IssueLabbySessions,
  LabbyMachine,
  LabbySessionStart,
  LabbySetting,
} from '@/lib/api/endpoints/labby';

const FIRST_START: LabbySessionStart = { provider: '', machine: '', folder: null, config: {} };

// A new session starts as the last one in the project did, unless its machine is gone.
export function startingPoint(
  { lastStart }: Pick<IssueLabbySessions, 'lastStart'>,
  machines: LabbyMachine[],
): LabbySessionStart {
  if (!lastStart) return FIRST_START;
  const there = machines.some(({ name, connected }) => connected && name === lastStart.machine);
  return there ? lastStart : { ...FIRST_START, provider: lastStart.provider };
}

// The model and the account are what people change. The rest is folded away.
const COMMON = ['model', 'account'];

export function splitSettings(settings: LabbySetting[]): {
  common: LabbySetting[];
  more: LabbySetting[];
} {
  const choosable = settings.filter(({ choices }) => choices.length > 0);
  const isCommon = ({ id }: LabbySetting) => COMMON.includes(id);
  return {
    common: choosable.filter(isCommon).sort((a, b) => COMMON.indexOf(a.id) - COMMON.indexOf(b.id)),
    more: choosable.filter((setting) => !isCommon(setting)),
  };
}

// The picked settings that the agent still offers, for a start from another day.
export function knownConfig(
  config: LabbySessionStart['config'],
  settings: LabbySetting[],
): LabbySessionStart['config'] {
  return Object.fromEntries(
    Object.entries(config).filter(([id, value]) =>
      settings.some(
        (setting) => setting.id === id && setting.choices.some((choice) => choice.value === value),
      ),
    ),
  );
}

// Where a session can move to. Only the Labby itself knows the other machines, so from one of
// them it goes back there first.
export function moveTargets(machines: LabbyMachine[], from: string): LabbyMachine[] {
  return machines.filter(
    ({ name, connected }) => connected && name !== from && (from === '' || name === ''),
  );
}
