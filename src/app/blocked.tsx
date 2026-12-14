import Ionicons from '@expo/vector-icons/Ionicons';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { useAuth } from '@/providers/auth-provider';
import { colors } from '@/theme/tokens';

/** Shown on this phone after an under-18 date of birth. There is no way back in the app. */
export default function Blocked() {
  const { t } = useTranslation();
  const { unblockForDevelopment } = useAuth();

  return (
    <Screen
      centered
      footer={
        __DEV__ ? (
          <Button
            testID="blocked-dev-reset"
            title={t('blocked.devReset')}
            variant="ghost"
            onPress={() => void unblockForDevelopment()}
          />
        ) : undefined
      }
    >
      <View style={{ alignItems: 'center', gap: 24 }}>
        <Ionicons name="hand-right" size={72} color={colors.primary} />
        <AppText variant="title" center accessibilityRole="header">
          {t('blocked.title')}
        </AppText>
        <AppText variant="muted" center>
          {t('blocked.body')}
        </AppText>
      </View>
    </Screen>
  );
}
