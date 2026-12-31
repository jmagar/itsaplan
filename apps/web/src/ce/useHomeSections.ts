'use client';

import type { HomeMenu, HomeSections } from '@/utils/homeSections';
import RequestsPage from '@/features/requests/RequestsPage';

// This instance lists the core's menu, with the page of the agents' requests. The hosted build
// can return it with spaces, groups and places of its own.
export default function useHomeSections(core: HomeMenu): HomeSections {
  const sections = core.sections.map((one) =>
    one.slug === 'requests' ? { ...one, Component: RequestsPage } : one,
  );
  return { ...core, sections, pending: false };
}
