import { prefs as kv } from '@/lib/storage';

// Senders whose remote images load without asking ("Sempre deste remetente"). Kept on this device only.
const KEY = 'images.senders';
const MAX = 500;

// "Name <a@b.com>" or "a@b.com" → "a@b.com".
export function senderAddress(from: string | null | undefined): string | null {
  if (!from) return null;
  const m = from.match(/<([^<>\s]+@[^<>\s]+)>/) ?? from.match(/([^\s<>"]+@[^\s<>"]+)/);
  return m ? m[1].toLowerCase() : null;
}

function read(): string[] {
  try {
    const v = JSON.parse(kv.get(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export const imagesTrusted = (address: string | null) => !!address && read().includes(address);

export function trustImages(address: string) {
  kv.set(KEY, JSON.stringify([...read().filter((a) => a !== address), address].slice(-MAX)));
}

// An <img>, a CSS url() or a background attribute that points at the network.
export const hasRemoteContent = (html: string) =>
  /<img\b[^>]*\bsrc\s*=\s*["']?\s*(https?:)?\/\//i.test(html) ||
  /url\(\s*["']?\s*(https?:)?\/\//i.test(html) ||
  /\bbackground\s*=\s*["']?\s*(https?:)?\/\//i.test(html);
