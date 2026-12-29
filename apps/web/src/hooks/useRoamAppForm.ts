'use client';

import { useState } from 'react';
import type { RoamApp, RoamAppPatch } from '@/lib/api/endpoints/roam';

export interface RoamAppForm {
  apiKey: string;
  setApiKey: (v: string) => void;
  // The key is either stored or typed in, so the app can be turned on.
  complete: boolean;
  dirty: boolean;
  // The key goes only when typed in, so a masked field keeps its value.
  patch: RoamAppPatch;
  reset: () => void;
}

// The field of a Roam API client, shared by the instance's in god mode and a workspace's own.
export function useRoamAppForm(app: RoamApp): RoamAppForm {
  const [apiKey, setApiKey] = useState('');
  const typed = apiKey.trim();
  return {
    apiKey,
    setApiKey,
    complete: app.hasApiKey || typed !== '',
    dirty: typed !== '',
    patch: typed ? { apiKey: typed } : {},
    reset: () => setApiKey(''),
  };
}
