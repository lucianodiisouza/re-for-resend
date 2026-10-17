import * as Crypto from 'expo-crypto';

// RFC 7636 unreserved characters. 64 symbols, so `byte & 63` maps without bias.
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

export function randomString(length: number) {
  const bytes = Crypto.getRandomBytes(length);
  let out = '';
  for (const b of bytes) out += ALPHABET[b & 63];
  return out;
}

export async function createPkce() {
  const verifier = randomString(64); // 43–128 chars required
  const b64 = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, {
    encoding: Crypto.CryptoEncoding.BASE64,
  });
  const challenge = b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return { verifier, challenge, state: randomString(32) };
}
