import { decryptJson, decryptString, encryptJson, encryptString, generateHexKey } from '../src/storage/crypto';

describe('AES-256-GCM local encryption', () => {
  it('generates a 64-character hex key (256 bits)', () => {
    const key = generateHexKey();
    expect(key).toMatch(/^[0-9a-f]{64}$/);
  });

  it('encrypts and decrypts strings and JSON objects without leaking plaintext', () => {
    const key = generateHexKey();
    const secretMed = { name: 'Metformin', dosage: '500 mg', notes: 'Take with dinner' };
    const envelope = encryptJson(secretMed, key);

    expect(envelope.startsWith('enc:v1:')).toBe(true);
    expect(envelope).not.toContain('Metformin');
    expect(envelope).not.toContain('500 mg');

    const restored = decryptJson<typeof secretMed>(envelope, key);
    expect(restored).toEqual(secretMed);
  });

  it('uses a fresh random IV on every encryption call', () => {
    const key = generateHexKey();
    const a = encryptString('Lisinopril', key);
    const b = encryptString('Lisinopril', key);
    expect(a).not.toEqual(b);
    expect(decryptString(a, key)).toBe('Lisinopril');
    expect(decryptString(b, key)).toBe('Lisinopril');
  });

  it('rejects decryption with the wrong key or tampered ciphertext', () => {
    const key1 = generateHexKey();
    const key2 = generateHexKey();
    const envelope = encryptString('Sensitive patient record', key1);

    expect(() => decryptString(envelope, key2)).toThrow();

    const tampered = envelope.slice(0, -2) + (envelope.endsWith('aa') ? 'bb' : 'aa');
    expect(() => decryptString(tampered, key1)).toThrow();
  });
});
