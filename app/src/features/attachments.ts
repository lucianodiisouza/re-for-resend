import * as Crypto from 'expo-crypto';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';

import type { OutgoingAttachment } from '@/api/resend';

// A file picked to attach to an email. Only its place on the device is kept until sending: the bytes
// are read (as Base64) when the email goes out, so a 20 MB PDF is not held in memory while typing.
export type Picked = { id: string; name: string; size: number; uri: string; type?: string };

// Resend accepts up to 40 MB per email after Base64 encoding, about 30 MB of files.
export const MAX_ENCODED = 40 * 1024 * 1024;
export const encodedSize = (bytes: number) => Math.ceil(bytes / 3) * 4;
export const totalEncoded = (list: Picked[]) => list.reduce((n, a) => n + encodedSize(a.size), 0);

const sizeOf = (uri: string, known?: number | null) => known ?? new File(uri).size ?? 0;

export async function pickFiles(): Promise<Picked[]> {
  const r = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true });
  if (r.canceled) return [];
  return r.assets.map((a) => ({
    id: Crypto.randomUUID(),
    name: a.name,
    size: sizeOf(a.uri, a.size),
    uri: a.uri,
    type: a.mimeType,
  }));
}

// The system photo picker: no access to the library is granted, only to the photos chosen.
export async function pickPhotos(): Promise<Picked[]> {
  const r = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: true,
    quality: 1,
    // HEIC from the camera becomes JPEG: many mail clients cannot open HEIC attachments.
    preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
  });
  if (r.canceled) return [];
  return r.assets.map((a, i) => ({
    id: Crypto.randomUUID(),
    name: photoName(a.fileName, a.uri, i),
    size: sizeOf(a.uri, a.fileSize),
    uri: a.uri,
    // No content type: the picker reports the original's (image/heic); Resend derives it from the name.
  }));
}

// The picker keeps the original name (IMG_0111.heic) even when it hands over a converted file, so the
// extension comes from the file itself.
function photoName(original: string | null | undefined, uri: string, i: number) {
  const ext = uri.split('?')[0].split('.').pop()?.toLowerCase() || 'jpg';
  const base = original ? original.replace(/\.[^.]+$/, '') : `foto-${i + 1}`;
  return `${base}.${ext === 'jpeg' ? 'jpg' : ext}`;
}

export async function encode(list: Picked[]): Promise<OutgoingAttachment[]> {
  return Promise.all(
    list.map(async (a) => ({
      filename: a.name,
      content: await new File(a.uri).base64(),
      ...(a.type ? { content_type: a.type } : {}),
    })),
  );
}
