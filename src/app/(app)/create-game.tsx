import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { ModeGrid } from '@/components/mode-grid';
import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { ChipGroup } from '@/components/ui/chip-group';
import { type Choice, ChoiceGroup } from '@/components/ui/choice-group';
import { Banner } from '@/components/ui/feedback';
import { Screen } from '@/components/ui/screen';
import { TopBar } from '@/components/ui/top-bar';
import { errorKey } from '@/lib/errors';
import { createGame, getMyPlan } from '@/lib/games';
import {
  ADMIN_ROLES,
  comingSoonNotes,
  COOLDOWN_CHOICES,
  cooldownApplies,
  DEFAULT_OPTIONS,
  DURATIONS,
  FREQUENCIES,
  GAME_MODES,
  type GameOptions,
  INTENSITIES,
  isRoleAllowedForMode,
  isTierEnough,
  tierForDuration,
  tierForFrequency,
  tierForIntensity,
  tierForCooldown,
  tierForMode,
  tierForRole,
} from '@/lib/plans';
import { catchUpServerPlan } from '@/lib/subscriptions';
import { spacing } from '@/theme/tokens';
import type { AdminRole, ChallengeFrequency, GameDuration, GameMode, PlanTier } from '@/types/database';

type Intensity = '1' | '2' | '3';
type Cooldown = `${(typeof COOLDOWN_CHOICES)[number]}`;

/** The admin picks the options, then gets the 4-digit code in the lobby. */
export default function CreateGame() {
  const { t } = useTranslation();
  // A mode tapped on the home screen.
  const { mode: modeParam } = useLocalSearchParams<{ mode?: string }>();
  const [tier, setTier] = useState<PlanTier>('free');
  // The mode tapped on the home screen is applied once, when the plan is known.
  const modeParamApplied = useRef(false);
  const [options, setOptions] = useState<GameOptions>(DEFAULT_OPTIONS);
  const [info, setInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  /** A mode tapped on the home screen: picked if the plan allows it, else explained. */
  const applyModeParam = useCallback(
    (plan: PlanTier) => {
      if (modeParamApplied.current) return;
      modeParamApplied.current = true;
      const mode = GAME_MODES.find((candidate) => candidate === modeParam);
      if (!mode) return;
      if (isTierEnough(tierForMode(mode), plan)) {
        setOptions((current) => ({ ...current, mode }));
      } else {
        setInfo(
          t('create.locked', {
            option: t(`game.modes.${mode}.name`),
            tier: t(`game.tiers.${tierForMode(mode)}`),
          }),
        );
      }
    },
    [modeParam, t],
  );

  // Each time the screen shows (also when coming back from the plans screen).
  useFocusEffect(
    useCallback(() => {
      let active = true;
      void (async () => {
        try {
          let value = await getMyPlan();
          if (active) {
            setTier(value);
            applyModeParam(value);
          }
          // The store may know about a purchase or renewal the server has not seen yet.
          if (await catchUpServerPlan(value)) {
            value = await getMyPlan();
            if (active) setTier(value);
          }
        } catch {
          // Stay on the last known plan for the display: the server checks it anyway.
          if (active) applyModeParam('free');
        }
      })();
      return () => {
        active = false;
      };
    }, [applyModeParam]),
  );

  const isLocked = (required: PlanTier) => !isTierEnough(required, tier);
  const badgeFor = (required: PlanTier) => (isLocked(required) ? t(`game.tiers.${required}`) : undefined);
  const explainLock = (label: string, required: PlanTier) =>
    setInfo(t('create.locked', { option: label, tier: t(`game.tiers.${required}`) }));
  const update = (patch: Partial<GameOptions>) => {
    setInfo(null);
    setError(null);
    setOptions((current) => {
      const next = { ...current, ...patch };
      // Couple mode: exactly two players, so the admin has to play.
      if (!isRoleAllowedForMode(next.adminRole, next.mode)) next.adminRole = 'plays';
      return next;
    });
  };

  const modeChoices: Choice<GameMode>[] = GAME_MODES.map((mode) => ({
    value: mode,
    label: t(`game.modes.${mode}.name`),
    description: t(`game.modes.${mode}.desc`),
    badge: badgeFor(tierForMode(mode)),
    locked: isLocked(tierForMode(mode)),
  }));
  const intensityChoices: Choice<Intensity>[] = INTENSITIES.map((level) => ({
    value: String(level) as Intensity,
    label: t(`game.intensity.${level}`),
    badge: badgeFor(tierForIntensity(level)),
    locked: isLocked(tierForIntensity(level)),
  }));
  const durationChoices: Choice<GameDuration>[] = DURATIONS.map((duration) => ({
    value: duration,
    label: t(`game.durations.${duration}`),
    badge: badgeFor(tierForDuration(duration)),
    locked: isLocked(tierForDuration(duration)),
  }));
  const frequencyChoices: Choice<ChallengeFrequency>[] = FREQUENCIES.map((frequency) => ({
    value: frequency,
    label: t(`game.frequencies.${frequency}`),
    badge: badgeFor(tierForFrequency(frequency)),
    locked: isLocked(tierForFrequency(frequency)),
  }));
  const roleChoices: Choice<AdminRole>[] = ADMIN_ROLES.map((role) => ({
    value: role,
    label: t(`game.roles.${role}`),
    badge: badgeFor(tierForRole(role)),
    locked: isLocked(tierForRole(role)),
    disabled: !isRoleAllowedForMode(role, options.mode),
  }));

  // Only when the admin both plays and buzzes players.
  const showCooldown = cooldownApplies(options.frequency, options.adminRole);
  const cooldownLabel = (minutes: number) =>
    minutes === 0 ? t('game.cooldownNone') : t('game.cooldownMinutes', { count: minutes });
  const cooldownChoices: Choice<Cooldown>[] = COOLDOWN_CHOICES.map((minutes) => ({
    value: String(minutes) as Cooldown,
    label: cooldownLabel(minutes),
    badge: badgeFor(tierForCooldown(minutes)),
    locked: isLocked(tierForCooldown(minutes)),
  }));

  const submit = async () => {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const id = await createGame(options);
      router.replace({ pathname: '/game/[id]', params: { id } });
    } catch (e) {
      setError(t(errorKey(e)));
      setSaving(false);
    }
  };

  // Options that are not fully ready yet: a note right under the option, where the user just tapped.
  const notes = comingSoonNotes(options);
  const soon = (note: 'mode' | 'frequency' | 'role') =>
    notes.includes(note) ? (
      <Banner
        tone="info"
        testID={`create-soon-${note}`}
        message={t(note === 'mode' ? `create.soon.mode.${options.mode}` : `create.soon.${note}`)}
      />
    ) : null;

  return (
    <Screen
      topBar={<TopBar title={t('create.title')} />}
      footer={
        <>
          {error ? <Banner message={error} testID="create-error" /> : null}
          <Button testID="create-submit" title={t('create.submit')} icon="flash" loading={saving} onPress={submit} />
          <AppText variant="caption" center>
            {tier === 'free' ? t('create.freePlan') : t('create.paidPlan', { tier: t(`game.tiers.${tier}`) })}
          </AppText>
        </>
      }
    >
      {info ? (
        <>
          <Banner tone="info" message={info} testID="create-info" />
          <Button
            testID="create-see-plans"
            title={t('create.seePlans')}
            icon="sparkles"
            variant="secondary"
            size="compact"
            onPress={() => router.push('/plans')}
          />
        </>
      ) : null}

      <View style={styles.section}>
        <AppText variant="label">{t('game.modeLabel')}</AppText>
        <ModeGrid
          label={t('game.modeLabel')}
          choices={modeChoices}
          value={options.mode}
          onChange={(mode) => update({ mode })}
          onLockedPress={(mode) => explainLock(t(`game.modes.${mode}.name`), tierForMode(mode))}
          testIDPrefix="mode"
        />
      </View>
      {soon('mode')}

      <ChipGroup<Intensity>
        label={t('game.intensity.label')}
        choices={intensityChoices}
        value={String(options.intensity) as Intensity}
        onChange={(value) => update({ intensity: Number(value) as 1 | 2 | 3 })}
        onLockedPress={(value) => explainLock(t(`game.intensity.${value}`), tierForIntensity(Number(value)))}
        testIDPrefix="intensity"
      />

      <ChipGroup<GameDuration>
        label={t('game.durationLabel')}
        choices={durationChoices}
        value={options.duration}
        onChange={(duration) => update({ duration })}
        onLockedPress={(duration) => explainLock(t(`game.durations.${duration}`), tierForDuration(duration))}
        testIDPrefix="duration"
      />

      <ChoiceGroup<ChallengeFrequency>
        label={t('game.frequencyLabel')}
        choices={frequencyChoices}
        value={options.frequency}
        onChange={(frequency) => update({ frequency })}
        onLockedPress={(frequency) => explainLock(t(`game.frequencies.${frequency}`), tierForFrequency(frequency))}
        testIDPrefix="frequency"
      />
      {soon('frequency')}

      <View style={styles.last}>
        <ChoiceGroup<AdminRole>
          label={t('game.roleLabel')}
          choices={roleChoices}
          value={options.adminRole}
          onChange={(adminRole) => update({ adminRole })}
          onLockedPress={(role) => explainLock(t(`game.roles.${role}`), tierForRole(role))}
          testIDPrefix="role"
        />
        {soon('role')}
        {showCooldown ? (
          <View style={styles.cooldown}>
            <ChipGroup<Cooldown>
              label={t('game.cooldownLabel')}
              choices={cooldownChoices}
              value={String(options.adminCooldown) as Cooldown}
              onChange={(value) => update({ adminCooldown: Number(value) })}
              onLockedPress={(value) => explainLock(cooldownLabel(Number(value)), tierForCooldown(Number(value)))}
              testIDPrefix="cooldown"
            />
            <AppText variant="caption">{t('game.cooldownHint')}</AppText>
          </View>
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  last: { marginBottom: spacing.lg },
  cooldown: { marginTop: spacing.lg, gap: spacing.xs },
});
