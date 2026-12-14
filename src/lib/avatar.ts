import * as Crypto from 'expo-crypto';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { supabase } from './supabase';

const BUCKET = 'avatars';
const AVATAR_SIZE = 512;
const SIGNED_URL_SECONDS = 60 * 60;

export type PickedImage = { uri: string; width: number; height: number };

export class PermissionDeniedError extends Error {
  constructor() {
    super('PERMISSION_DENIED');
  }
}

/** Opens the photo library or the camera, with a square crop. Returns null if cancelled. */
export async function pickAvatarImage(source: 'library' | 'camera'): Promise<PickedImage | null> {
  if (source === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) throw new PermissionDeniedError();
  }
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 1,
  };
  const result =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled || !result.assets?.[0]) return null;
  const asset = result.assets[0];
  return { uri: asset.uri, width: asset.width, height: asset.height };
}

/** Crops to a centered square, resizes to 512 px and compresses to JPEG (small upload, fast loading). */
async function toSquareJpeg(image: PickedImage): Promise<string> {
  const context = ImageManipulator.manipulate(image.uri);
  const side = Math.min(image.width, image.height);
  if (side > 0 && image.width !== image.height) {
    context.crop({
      originX: Math.floor((image.width - side) / 2),
      originY: Math.floor((image.height - side) / 2),
      width: side,
      height: side,
    });
  }
  context.resize({ width: AVATAR_SIZE, height: AVATAR_SIZE });
  const rendered = await context.renderAsync();
  const saved = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
  return saved.uri;
}

/**
 * Uploads a new profile photo and points the profile at it.
 * The previous photo file is deleted afterwards.
 */
export async function uploadAvatar(userId: string, image: PickedImage): Promise<string> {
  const jpegUri = await toSquareJpeg(image);
  const body = await fetch(jpegUri).then((response) => response.arrayBuffer());
  const path = `${userId}/${Crypto.randomUUID()}.jpg`;

  const { error: uploadError } = await supabase.storage
    .from(BUCKET)
    .upload(path, body, { contentType: 'image/jpeg', upsert: false });
  if (uploadError) throw uploadError;

  const { data: previousPath, error: rpcError } = await supabase.rpc('set_my_avatar', { p_path: path });
  if (rpcError) {
    await supabase.storage.from(BUCKET).remove([path]);
    throw rpcError;
  }
  if (previousPath) {
    forgetAvatarUrl(previousPath);
    await supabase.storage.from(BUCKET).remove([previousPath]);
  }
  return path;
}

/** Removes the profile photo (the profile falls back to the letter avatar). */
export async function removeAvatar(): Promise<void> {
  const { data: previousPath, error } = await supabase.rpc('clear_my_avatar');
  if (error) throw error;
  if (previousPath) {
    forgetAvatarUrl(previousPath);
    await supabase.storage.from(BUCKET).remove([previousPath]);
  }
}

// Photos live in a private bucket: we ask for short-lived signed URLs and reuse them.
const urlCache = new Map<string, { url: string; expiresAt: number }>();

export async function getAvatarUrl(path: string): Promise<string | null> {
  const cached = urlCache.get(path);
  if (cached && cached.expiresAt - Date.now() > 5 * 60 * 1000) return cached.url;
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, SIGNED_URL_SECONDS);
  if (error || !data?.signedUrl) return null;
  urlCache.set(path, { url: data.signedUrl, expiresAt: Date.now() + SIGNED_URL_SECONDS * 1000 });
  return data.signedUrl;
}

export function forgetAvatarUrl(path?: string) {
  if (path) urlCache.delete(path);
  else urlCache.clear();
}
