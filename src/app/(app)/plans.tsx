import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Platform, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { Banner, LoadingView } from '@/components/ui/feedback';
import { Screen } from '@/components/ui/screen';
import { TopBar } from '@/components/ui/top-bar';
import { getMyPlanDetails, type MyPlan } from '@/lib/games';
import { isTierEnough } from '@/lib/plans';
import {
  buy,
  loadOffers,
  managementUrl,
  type PaidTier,
  type PlanOffer,
  purchasesAvailable,
  restore,
  startPurchases,
} from '@/lib/subscriptions';
import { useAuth } from '@/providers/auth-provider';
import { colors, fonts, radius, spacing } from '@/theme/tokens';
import type { PlanTier } from '@/types/database';

const TIERS: readonly PlanTier[] = ['free', 'standard', 'premium'];

type Notice = { tone: 'info' | 'success' | 'error'; text: string };

/** Plans and subscriptions: only the admin of a game needs one. */
export default function Plans() {
  const { t, i18n } = useTranslation();
  const { session } = useAuth();
  const userId = session?.user.id;
  const [plan, setPlan] = useState<MyPlan | null>(null);
  const [offers, setOffers] = useState<PlanOffer[]>([]);
  const [storeReady, setStoreReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<PaidTier | 'restore' | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [manageUrl, setManageUrl] = useState<string | null>(null);

  const refreshPlan = useCallback(async () => {
    try {
      setPlan(await getMyPlanDetails());
    } catch {
      // Keep the last known plan: the server checks it again when a game is created.
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      let live = true;
      void (async () => {
        await refreshPlan();
        if (userId && purchasesAvailable() && (await startPurchases(userId))) {
          try {
            const [list, url] = await Promise.all([loadOffers(), managementUrl()]);
            if (!live) return;
            setOffers(list);
            setManageUrl(url);
            setStoreReady(list.length > 0);
          } catch {
            if (live) setStoreReady(false);
          }
        }
        if (live) setLoading(false);
      })();
      return () => {
        live = false;
      };
    }, [refreshPlan, userId]),
  );

  const current = plan?.tier ?? 'free';

  const onBuy = async (offer: PlanOffer) => {
    setBusy(offer.tier);
    setNotice(null);
    try {
      const outcome = await buy(offer);
      if (outcome === 'pending') setNotice({ tone: 'info', text: t('plans.pending') });
      if (outcome === 'done') {
        await refreshPlan();
        setNotice({ tone: 'success', text: t('plans.welcome', { tier: t(`game.tiers.${offer.tier}`) }) });
      }
    } catch (e) {
      setNotice({ tone: 'error', text: purchaseErrorText(e, t) });
    } finally {
      setBusy(null);
    }
  };

  const onRestore = async () => {
    setBusy('restore');
    setNotice(null);
    try {
      await restore();
      await refreshPlan();
      setNotice({ tone: 'success', text: t('plans.restored') });
    } catch (e) {
      setNotice({ tone: 'error', text: purchaseErrorText(e, t) });
    } finally {
      setBusy(null);
    }
  };

  if (loading && !plan) {
    return (
      <Screen topBar={<TopBar title={t('plans.title')} onLeftPress={() => router.back()} />}>
        <LoadingView />
      </Screen>
    );
  }

  const ends = plan?.expiresAt
    ? new Date(plan.expiresAt).toLocaleDateString(i18n.language, { day: 'numeric', month: 'long', year: 'numeric' })
    : null;

  return (
    <Screen topBar={<TopBar title={t('plans.title')} onLeftPress={() => router.back()} />}>
      <View style={styles.current} testID="plans-current">
        <AppText variant="label">{t('plans.yourPlan')}</AppText>
        <AppText style={styles.currentTier}>{t(`game.tiers.${current}`)}</AppText>
        {plan?.source === 'manual' ? <AppText variant="caption">{t('plans.manual')}</AppText> : null}
        {plan?.source === 'revenuecat' && ends ? (
          <AppText variant="caption">{t('plans.until', { date: ends })}</AppText>
        ) : null}
      </View>

      <AppText variant="muted">{t('plans.adminOnly')}</AppText>

      {notice ? <Banner tone={notice.tone} message={notice.text} testID="plans-notice" /> : null}
      {!storeReady && !loading ? (
        <Banner
          tone="info"
          message={Platform.OS === 'web' ? t('plans.webOnly') : t('plans.storeUnavailable')}
          testID="plans-unavailable"
        />
      ) : null}

      {TIERS.map((tier) => {
        const offer = offers.find((o) => o.tier === tier);
        const isCurrent = tier === current;
        const included = !isCurrent && tier !== 'free' && isTierEnough(tier, current);
        return (
          <View key={tier} style={[styles.card, isCurrent && styles.cardCurrent]} testID={`plan-${tier}`}>
            <View style={styles.cardHeader}>
              <AppText style={styles.tierName}>{t(`game.tiers.${tier}`)}</AppText>
              {isCurrent ? (
                <View style={styles.badge}>
                  <AppText style={styles.badgeText}>{t('plans.currentBadge')}</AppText>
                </View>
              ) : null}
            </View>
            <AppText style={styles.price}>
              {tier === 'free'
                ? t('plans.freePrice')
                : t('plans.perMonth', { price: offer?.price ?? t(`plans.fallbackPrice.${tier}`) })}
            </AppText>
            {offer?.trialDays ? (
              <AppText variant="label" style={styles.trial}>
                {t('plans.trial', { count: offer.trialDays })}
              </AppText>
            ) : null}
            {(t(`plans.features.${tier}`, { returnObjects: true }) as string[]).map((line) => (
              <View key={line} style={styles.feature}>
                <Ionicons name="checkmark" size={18} color={colors.success} />
                <AppText variant="small" style={styles.featureText}>
                  {line}
                </AppText>
              </View>
            ))}
            {tier !== 'free' && !isCurrent && !included && offer ? (
              <Button
                testID={`plan-buy-${tier}`}
                title={
                  offer.trialDays
                    ? t('plans.startTrial', { count: offer.trialDays })
                    : t('plans.choose', { tier: t(`game.tiers.${tier}`) })
                }
                icon="sparkles"
                loading={busy === tier}
                disabled={busy !== null && busy !== tier}
                onPress={() => void onBuy(offer)}
              />
            ) : null}
            {included ? (
              <AppText variant="caption">{t('plans.included', { tier: t(`game.tiers.${current}`) })}</AppText>
            ) : null}
          </View>
        );
      })}

      {storeReady ? (
        <Button
          testID="plans-restore"
          title={t('plans.restore')}
          variant="ghost"
          loading={busy === 'restore'}
          disabled={busy !== null && busy !== 'restore'}
          onPress={() => void onRestore()}
        />
      ) : null}
      {manageUrl && plan?.source === 'revenuecat' ? (
        <Button
          testID="plans-manage"
          title={t('plans.manage')}
          variant="secondary"
          onPress={() => void Linking.openURL(manageUrl)}
        />
      ) : null}

      <AppText variant="caption">{t('plans.legal')}</AppText>
      <View style={styles.links}>
        <Button
          title={t('settings.terms')}
          variant="ghost"
          size="compact"
          onPress={() => router.push('/legal/terms')}
        />
        <Button
          title={t('settings.privacy')}
          variant="ghost"
          size="compact"
          onPress={() => router.push('/legal/privacy')}
        />
      </View>
    </Screen>
  );
}

function purchaseErrorText(e: unknown, t: (key: string) => string): string {
  const code = e && typeof e === 'object' && 'code' in e ? String((e as { code: unknown }).code) : '';
  // RevenueCat codes: 3 purchases not allowed on this phone, 10 network.
  if (code === '3') return t('plans.errors.notAllowed');
  if (code === '10') return t('errors.network');
  // The store took the payment but the server could not be reached yet.
  if (e && typeof e === 'object' && 'name' in e && String((e as { name: unknown }).name).startsWith('Functions')) {
    return t('plans.errors.syncLater');
  }
  return t('plans.errors.failed');
}

const styles = StyleSheet.create({
  current: {
    alignItems: 'center',
    gap: spacing.xs,
    padding: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  currentTier: { fontFamily: fonts.black, fontSize: 32, lineHeight: 38, color: colors.primary },
  card: {
    gap: spacing.sm,
    padding: spacing.xl,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  cardCurrent: { borderColor: colors.primary },
  cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  tierName: { fontFamily: fonts.black, fontSize: 26, lineHeight: 30, letterSpacing: -0.4 },
  badge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
  },
  badgeText: { color: colors.onPrimary, fontFamily: fonts.bold, fontSize: 12, lineHeight: 16 },
  price: { fontFamily: fonts.bold, fontSize: 19, lineHeight: 24 },
  trial: { color: colors.accent },
  feature: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  featureText: { flex: 1 },
  links: { flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap' },
});
