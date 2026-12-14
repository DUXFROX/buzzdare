import { useTranslation } from 'react-i18next';

import { SafetyRules } from '@/components/safety-rules';
import { Screen } from '@/components/ui/screen';
import { TopBar } from '@/components/ui/top-bar';

export default function Safety() {
  const { t } = useTranslation();
  return (
    <Screen topBar={<TopBar kind="close" title={t('safety.title')} />}>
      <SafetyRules />
    </Screen>
  );
}
