import { useTranslations } from 'next-intl';
import SettingsSection from '@/components/common/page/SettingsSection';
import { useLabbyConnectionQuery } from '@/services/labby.service';
import AccountLabbyConnected from './AccountLabbyConnected';
import AccountLabbyForm from './AccountLabbyForm';

// The person's own Labby, which runs agents on their machines. It belongs to the person and not
// to the team, whatever they may do with the team's integrations.
export default function AccountLabby() {
  const t = useTranslations('labby.connection');
  const { data: connection } = useLabbyConnectionQuery();
  if (connection === undefined) return null;
  return (
    <SettingsSection title={t('title')} description={t('description')}>
      {connection ? <AccountLabbyConnected connection={connection} /> : <AccountLabbyForm />}
    </SettingsSection>
  );
}
