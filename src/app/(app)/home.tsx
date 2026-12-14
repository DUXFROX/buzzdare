import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { Logo } from '@/components/logo';
import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { IconButton } from '@/components/ui/top-bar';
import { useAuth } from '@/providers/auth-provider';
import { colors, radius, spacing } from '@/theme/tokens';

/** Signed-in home. Creating and joining games arrive in milestone 2. */
export default function Home() {
  const { t } = useTranslation();
  const { profile } = useAuth();
  if (!profile) return null;

  return (
    <Screen
      footer={
        <>
          <Button testID="home-create" title={t('home.createGame')} icon="add-circle" disabled />
          <Button testID="home-join" title={t('home.joinGame')} icon="keypad" variant="secondary" disabled />
          <AppText variant="caption" center>
            {t('home.comingSoon')}
          </AppText>
        </>
      }
    >
      <View style={styles.header}>
        <Pressable
          testID="home-profile"
          accessibilityRole="button"
          accessibilityLabel={t('home.openProfile')}
          onPress={() => router.push('/profile')}
          style={styles.identity}
        >
          <Avatar pseudo={profile.pseudo} path={profile.avatarPath} size={52} />
          <AppText variant="heading" numberOfLines={1} style={styles.greeting}>
            {t('home.greeting', { pseudo: profile.pseudo })}
          </AppText>
        </Pressable>
        <IconButton
          testID="home-settings"
          icon="settings-outline"
          accessibilityLabel={t('home.openSettings')}
          onPress={() => router.push('/settings')}
        />
      </View>

      <View style={styles.hero}>
        <Logo size="small" />
        <AppText variant="title">{t('home.readyTitle')}</AppText>
        <AppText variant="muted">{t('home.readyBody')}</AppText>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  identity: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, flex: 1 },
  greeting: { flex: 1 },
  hero: {
    marginTop: spacing.xl,
    padding: spacing.xl,
    gap: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
});
