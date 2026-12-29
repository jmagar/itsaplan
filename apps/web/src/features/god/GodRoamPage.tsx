'use client';

import GodSettingsGate from './components/GodSettingsGate';
import GodRoamForm from './components/roam/GodRoamForm';
import { useInstanceRoamSettingsQuery } from './services/god.service';

export default function GodRoamPage() {
  const query = useInstanceRoamSettingsQuery();

  return (
    <GodSettingsGate slug="roam" data={query.data}>
      {(settings) => <GodRoamForm settings={settings} />}
    </GodSettingsGate>
  );
}
