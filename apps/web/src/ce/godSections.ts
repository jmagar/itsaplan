import type { GodSection } from '@/utils/godSections';

// This instance lists the core's god mode sections as they are. The hosted build returns the
// core's with its own added, such as billing, or with one replaced or left out.
export default function godSections(core: GodSection[]): GodSection[] {
  return core;
}
