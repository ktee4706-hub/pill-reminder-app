import { bytesToHex, utf8ToBytes } from '@noble/ciphers/utils';
import { sha256 } from '@noble/hashes/sha256';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUuid(value: string | null | undefined): boolean {
  return typeof value === 'string' && UUID_REGEX.test(value.trim());
}

/**
 * Generates a fresh RFC 4122 v4 UUID using crypto.randomUUID or crypto.getRandomValues.
 */
export function generateUuidV4(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID().toLowerCase();
  }
  const bytes = new Uint8Array(16);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    throw new Error('Secure random number generator is unavailable for UUID generation.');
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40; // Version 4
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // RFC 4122 variant 1
  return formatUuidBytes(bytes);
}

/**
 * Deterministically converts any legacy local ID (e.g. "med_1797613390156_l05b7")
 * into a valid RFC 4122 v5-formatted UUID so repeated syncs map to the exact same row.
 */
export function toDeterministicUuid(rawId: string): string {
  const hash = sha256(utf8ToBytes(`pill-reminder:${rawId}`));
  const bytes = hash.slice(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50; // Version 5 shape
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // RFC 4122 variant 1
  return formatUuidBytes(bytes);
}

/**
 * Returns `id` normalized to lowercase if it is already a valid RFC 4122 UUID,
 * or maps a legacy non-UUID local ID deterministically to a valid UUID.
 */
export function ensureUuid(id: string): string {
  const trimmed = id.trim();
  if (isValidUuid(trimmed)) {
    return trimmed.toLowerCase();
  }
  return toDeterministicUuid(trimmed);
}

function formatUuidBytes(bytes: Uint8Array): string {
  const hex = bytesToHex(bytes);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}
