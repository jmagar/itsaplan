import type { LabbyPart } from '@/lib/api/endpoints/labby';

export type LabbyStep = Extract<LabbyPart, { kind: 'tool' }>;
export type TurnBlock =
  { kind: 'steps'; steps: LabbyStep[] } | Exclude<LabbyPart, { kind: 'tool' }>;

// A turn's parts in their order, with the steps that follow one another together.
export function turnBlocks(parts: LabbyPart[]): TurnBlock[] {
  const blocks: TurnBlock[] = [];
  for (const part of parts) {
    const last = blocks.at(-1);
    if (part.kind !== 'tool') blocks.push(part);
    else if (last?.kind === 'steps') last.steps.push(part);
    else blocks.push({ kind: 'steps', steps: [part] });
  }
  return blocks;
}

const isText = (value: unknown): value is string => typeof value === 'string';

// What a tool was given, as a person would write it: the command of a shell, else the input laid
// out. A person decides by it, so a command stands alone only when nothing else came with it.
export function readableInput(input: string): string {
  let value: unknown;
  try {
    value = JSON.parse(input);
  } catch {
    return input;
  }
  if (typeof value !== 'object' || value === null) return input;
  const { command, description: _, ...rest } = value as Record<string, unknown>;
  if (Object.keys(rest).length === 0) {
    if (isText(command)) return command;
    if (Array.isArray(command) && command.every(isText)) return command.join(' ');
  }
  return JSON.stringify(value, null, 2);
}
