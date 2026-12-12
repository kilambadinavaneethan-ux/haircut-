export async function validSignature(body: string, hex: string, secret: string) {
  if (!/^[a-f0-9]{64}$/i.test(hex) || !secret) return false;
  const bytes = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    bytes.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify']
  );
  return crypto.subtle.verify(
    'HMAC',
    key,
    Uint8Array.from(hex.match(/../g)!, pair => parseInt(pair, 16)),
    bytes.encode(body)
  );
}
