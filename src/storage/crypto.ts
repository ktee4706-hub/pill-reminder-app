import { gcm } from '@noble/ciphers/aes';
import { bytesToHex, bytesToUtf8, hexToBytes, utf8ToBytes } from '@noble/ciphers/utils';

const ENVELOPE_PREFIX = 'enc:v1:';
const KEY_BYTE_LENGTH = 32; // 256-bit AES key
const IV_BYTE_LENGTH = 12; // 96-bit GCM nonce

function getRandomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
    return bytes;
  }
  throw new Error('Secure random number generator (crypto.getRandomValues) is unavailable.');
}

/**
 * Generates a fresh 256-bit symmetric encryption key encoded as a 64-char hex string.
 */
export function generateHexKey(): string {
  return bytesToHex(getRandomBytes(KEY_BYTE_LENGTH));
}

/**
 * Encrypts a UTF-8 string using AES-256-GCM with a fresh random 96-bit nonce.
 */
export function encryptString(plaintext: string, hexKey: string): string {
  const keyBytes = hexToBytes(hexKey);
  if (keyBytes.length !== KEY_BYTE_LENGTH) {
    throw new Error(`Invalid encryption key length: expected ${KEY_BYTE_LENGTH} bytes.`);
  }
  const iv = getRandomBytes(IV_BYTE_LENGTH);
  const cipher = gcm(keyBytes, iv);
  const ciphertext = cipher.encrypt(utf8ToBytes(plaintext));
  return `${ENVELOPE_PREFIX}${bytesToHex(iv)}:${bytesToHex(ciphertext)}`;
}

/**
 * Decrypts an AES-256-GCM envelope produced by encryptString.
 */
export function decryptString(envelope: string, hexKey: string): string {
  if (!envelope.startsWith(ENVELOPE_PREFIX)) {
    throw new Error('Invalid encrypted payload format.');
  }
  const rest = envelope.slice(ENVELOPE_PREFIX.length);
  const parts = rest.split(':');
  if (parts.length !== 2) {
    throw new Error('Malformed encrypted payload envelope.');
  }
  const [ivHex, cipherHex] = parts;
  const keyBytes = hexToBytes(hexKey);
  if (keyBytes.length !== KEY_BYTE_LENGTH) {
    throw new Error(`Invalid encryption key length: expected ${KEY_BYTE_LENGTH} bytes.`);
  }
  const iv = hexToBytes(ivHex);
  const cipherBytes = hexToBytes(cipherHex);
  const cipher = gcm(keyBytes, iv);
  const plainBytes = cipher.decrypt(cipherBytes);
  return bytesToUtf8(plainBytes);
}

export function encryptJson<T>(value: T, hexKey: string): string {
  return encryptString(JSON.stringify(value), hexKey);
}

export function decryptJson<T>(envelope: string, hexKey: string): T {
  const json = decryptString(envelope, hexKey);
  return JSON.parse(json) as T;
}
