import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ActionSheet, ConfirmDialog } from '@/components/ui/feedback';
import type { LobbyPlayer } from '@/lib/games';
import { blockPlayer, REPORT_REASONS, reportPlayer, reportWrittenDare } from '@/lib/safety';
import type { ReportReason } from '@/types/database';

type Step =
  | { kind: 'menu'; player: LobbyPlayer }
  | { kind: 'reasons'; player: LobbyPlayer }
  | { kind: 'block'; player: LobbyPlayer }
  | { kind: 'dare'; challengeId: string }
  | null;

type Options = {
  gameId: string;
  /** Runs a server action (busy state, error message, reload). */
  run: (action: () => Promise<void>) => Promise<boolean>;
  onNotice: (message: string) => void;
  busy: boolean;
};

/**
 * "Report or block" for a player, and "Report this dare" for a dare the admin wrote.
 * Returns the functions that open them and the sheets to put once in the screen.
 */
export function useSafetySheets({ gameId, run, onNotice, busy }: Options) {
  const { t } = useTranslation();
  const [step, setStep] = useState<Step>(null);

  const reasonActions = (onPick: (reason: ReportReason) => void) =>
    REPORT_REASONS.map((reason) => ({ key: `reason-${reason}`, label: t(`safety.reasons.${reason}`), onPress: () => onPick(reason) }));

  const sendPlayerReport = async (player: LobbyPlayer, reason: ReportReason) => {
    if (await run(() => reportPlayer(gameId, player.userId, reason))) {
      onNotice(t('safety.playerReported', { pseudo: player.pseudo }));
    }
  };
  const sendDareReport = async (challengeId: string, reason: ReportReason) => {
    if (await run(() => reportWrittenDare(challengeId, reason))) onNotice(t('safety.dareReported'));
  };
  const confirmBlock = async (player: LobbyPlayer) => {
    const done = await run(() => blockPlayer(player.userId));
    setStep(null);
    if (done) onNotice(t('safety.blocked', { pseudo: player.pseudo }));
  };

  const sheets = (
    <>
      <ActionSheet
        visible={step?.kind === 'menu'}
        title={step?.kind === 'menu' ? step.player.pseudo : undefined}
        actions={
          step?.kind === 'menu'
            ? [
                { key: 'report', label: t('safety.report'), onPress: () => setStep({ kind: 'reasons', player: step.player }) },
                {
                  key: 'block',
                  label: t('safety.block'),
                  destructive: true,
                  onPress: () => setStep({ kind: 'block', player: step.player }),
                },
              ]
            : []
        }
        onClose={() => setStep((s) => (s?.kind === 'menu' ? null : s))}
      />
      <ActionSheet
        visible={step?.kind === 'reasons' || step?.kind === 'dare'}
        title={step?.kind === 'reasons' ? t('safety.whyPlayer', { pseudo: step.player.pseudo }) : t('safety.whyDare')}
        actions={
          step?.kind === 'reasons'
            ? reasonActions((reason) => void sendPlayerReport(step.player, reason))
            : step?.kind === 'dare'
              ? reasonActions((reason) => void sendDareReport(step.challengeId, reason))
              : []
        }
        onClose={() => setStep((s) => (s?.kind === 'reasons' || s?.kind === 'dare' ? null : s))}
      />
      <ConfirmDialog
        visible={step?.kind === 'block'}
        title={step?.kind === 'block' ? t('safety.blockTitle', { pseudo: step.player.pseudo }) : ''}
        message={t('safety.blockBody')}
        confirmLabel={t('safety.blockConfirm')}
        destructive
        loading={busy}
        onConfirm={() => step?.kind === 'block' && void confirmBlock(step.player)}
        onCancel={() => setStep(null)}
      />
    </>
  );

  return {
    openPlayer: (player: LobbyPlayer) => setStep({ kind: 'menu', player }),
    openDare: (challengeId: string) => setStep({ kind: 'dare', challengeId }),
    sheets,
  };
}
