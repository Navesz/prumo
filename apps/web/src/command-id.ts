/**
 * Every mutation carries a client-generated idempotency key.
 *
 * If the server generated it, a retry from a phone on bad mobile data would
 * create a new command and duplicate the effect. Today that duplicates an
 * account; from M3 it duplicates a paid image.
 *
 * Built by hand because browsers only offer `crypto.randomUUID` over HTTPS and on
 * localhost, and an operator may have chosen plain HTTP for a private network.
 * `getRandomValues` is the same generator and is there in both cases.
 */
export function newCommandId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40 // version 4
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80 // variant 10

  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-')
}
