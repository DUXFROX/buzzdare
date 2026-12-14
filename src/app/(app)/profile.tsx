import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Keyboard, View } from 'react-native';

import { AvatarPicker } from '@/components/avatar-picker';
import { ProfileFields } from '@/components/profile-fields';
import { Button } from '@/components/ui/button';
import { Banner } from '@/components/ui/feedback';
import { Screen } from '@/components/ui/screen';
import { TopBar } from '@/components/ui/top-bar';
import { PermissionDeniedError, type PickedImage, removeAvatar, uploadAvatar } from '@/lib/avatar';
import { errorKey } from '@/lib/errors';
import { normalizePseudo, validatePseudo } from '@/lib/pseudo';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/auth-provider';
import type { Gender } from '@/types/database';

export default function Profile() {
  const { t } = useTranslation();
  const { profile, updateLocalProfile } = useAuth();
  const [pseudo, setPseudo] = useState(profile?.pseudo ?? '');
  const [gender, setGender] = useState<Gender | null>(profile?.gender ?? null);
  const [saving, setSaving] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);

  if (!profile) return null;

  const showError = (e: unknown) =>
    setMessage({
      tone: 'error',
      text: e instanceof PermissionDeniedError ? t('errors.permissionDenied') : t(errorKey(e)),
    });

  const changed = normalizePseudo(pseudo) !== profile.pseudo || gender !== profile.gender;
  const canSave = changed && !validatePseudo(pseudo) && gender !== null;

  const save = async () => {
    if (!canSave || !gender) return;
    Keyboard.dismiss();
    setSaving(true);
    setMessage(null);
    const { error } = await supabase.rpc('update_my_profile', {
      p_pseudo: normalizePseudo(pseudo),
      p_gender: gender,
    });
    if (error) showError(error);
    else {
      updateLocalProfile({ pseudo: normalizePseudo(pseudo), gender });
      setMessage({ tone: 'success', text: t('profile.saved') });
    }
    setSaving(false);
  };

  const changePhoto = async (image: PickedImage) => {
    setPhotoBusy(true);
    setMessage(null);
    try {
      const path = await uploadAvatar(profile.id, image);
      updateLocalProfile({ avatarPath: path });
    } catch (e) {
      showError(e);
    } finally {
      setPhotoBusy(false);
    }
  };

  const deletePhoto = async () => {
    setPhotoBusy(true);
    setMessage(null);
    try {
      await removeAvatar();
      updateLocalProfile({ avatarPath: null });
    } catch (e) {
      showError(e);
    } finally {
      setPhotoBusy(false);
    }
  };

  return (
    <Screen
      topBar={<TopBar title={t('profile.title')} />}
      footer={
        <Button testID="profile-save" title={t('common.save')} disabled={!canSave} loading={saving} onPress={() => void save()} />
      }
    >
      {message ? <Banner tone={message.tone} message={message.text} /> : null}
      <View style={{ alignItems: 'center' }}>
        <AvatarPicker
          pseudo={profile.pseudo}
          path={profile.avatarPath}
          busy={photoBusy}
          onPicked={(image) => void changePhoto(image)}
          onRemove={() => void deletePhoto()}
          onError={showError}
        />
      </View>
      <ProfileFields
        pseudo={pseudo}
        onPseudoChange={setPseudo}
        gender={gender}
        onGenderChange={setGender}
        showErrors={changed}
      />
    </Screen>
  );
}
