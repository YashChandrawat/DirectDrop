import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { DirectDropError } from '../../utils/errors';

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function toArrayBuffer(view: Uint8Array): ArrayBuffer {
  const copy = new ArrayBuffer(view.byteLength);
  new Uint8Array(copy).set(view);
  return copy;
}

export class EncryptionService {
  private keyPair: CryptoKeyPair | null = null;
  private localPublicKeyRaw: Uint8Array<ArrayBuffer> | null = null;
  private sendKey: CryptoKey | null = null;
  private recvKey: CryptoKey | null = null;
  private role: 'host' | 'guest' = 'host';
  private sendCounter = 0;
  private fingerprint = '';
  private sessionId = '';
  private initPromise: Promise<string> | null = null;
  private localPublicKeyBase64 = '';

  async initialize(role: 'host' | 'guest', sessionId: string): Promise<string> {
    if (this.initPromise && this.role === role && this.sessionId === sessionId) {
      return this.initPromise;
    }

    if (typeof crypto === 'undefined' || !crypto.subtle) {
      throw new DirectDropError(
        'CRYPTO_UNAVAILABLE',
        'Web Crypto API is unavailable. Serve DirectDrop over HTTPS or localhost.'
      );
    }

    this.role = role;
    this.sessionId = sessionId;
    this.sendCounter = 0;
    this.sendKey = null;
    this.recvKey = null;
    this.fingerprint = '';
    this.localPublicKeyBase64 = '';

    this.initPromise = (async () => {
      // Non-extractable private key keeps key material strictly inside browser crypto subsystem
      this.keyPair = await crypto.subtle.generateKey(
        { name: 'ECDH', namedCurve: 'P-256' },
        false,
        ['deriveBits']
      );

      const exported = await crypto.subtle.exportKey('raw', this.keyPair.publicKey);
      this.localPublicKeyRaw = new Uint8Array(exported);
      this.localPublicKeyBase64 = toBase64(this.localPublicKeyRaw);
      return this.localPublicKeyBase64;
    })();

    return this.initPromise;
  }

  async deriveSessionKeys(remotePublicKeyBase64: string): Promise<string> {
    if (this.initPromise) {
      await this.initPromise;
    }
    if (!this.keyPair || !this.localPublicKeyRaw) {
      throw new DirectDropError('CRYPTO_HANDSHAKE_FAILED', 'Encryption session not initialized.');
    }

    const remoteRaw = fromBase64(remotePublicKeyBase64);
    const remotePubKey = await crypto.subtle.importKey(
      'raw',
      remoteRaw,
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      []
    );

    const sharedBits = await crypto.subtle.deriveBits(
      { name: 'ECDH', public: remotePubKey },
      this.keyPair.privateKey,
      256
    );

    const hkdfKey = await crypto.subtle.importKey('raw', sharedBits, 'HKDF', false, ['deriveKey']);
    const encoder = new TextEncoder();
    const salt = encoder.encode(`directdrop-v1:${this.sessionId}`);

    const hostToGuestKey = await crypto.subtle.deriveKey(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt,
        info: encoder.encode('dd-h2g-aes256gcm'),
      },
      hkdfKey,
      { name: 'AES-GCM', length: 256 },
      false,
      this.role === 'host' ? ['encrypt'] : ['decrypt']
    );

    const guestToHostKey = await crypto.subtle.deriveKey(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt,
        info: encoder.encode('dd-g2h-aes256gcm'),
      },
      hkdfKey,
      { name: 'AES-GCM', length: 256 },
      false,
      this.role === 'guest' ? ['encrypt'] : ['decrypt']
    );

    if (this.role === 'host') {
      this.sendKey = hostToGuestKey;
      this.recvKey = guestToHostKey;
    } else {
      this.sendKey = guestToHostKey;
      this.recvKey = hostToGuestKey;
    }

    // Order-independent Short Authentication String (SAS) fingerprint
    const aHex = bytesToHex(this.localPublicKeyRaw);
    const bHex = bytesToHex(remoteRaw);
    const [first, second] = aHex < bHex ? [aHex, bHex] : [bHex, aHex];
    const sasDigest = sha256(encoder.encode(`directdrop-sas:${this.sessionId}:${first}:${second}`));
    const sasHex = bytesToHex(sasDigest).slice(0, 16).toUpperCase();
    this.fingerprint = `${sasHex.slice(0, 4)}-${sasHex.slice(4, 8)}-${sasHex.slice(8, 12)}-${sasHex.slice(12, 16)}`;

    return this.fingerprint;
  }

  isReady(): boolean {
    return this.sendKey !== null && this.recvKey !== null;
  }

  getFingerprint(): string {
    return this.fingerprint;
  }

  /**
   * Wire format: [1 byte direction (0=h2g, 1=g2h)] [8 bytes uint64 counter BE] [ciphertext + 16B tag]
   * Deterministic 96-bit IV = [direction, 0, 0, 0, 8-byte counter BE]
   */
  async encryptBinary(plaintext: Uint8Array, aad: Uint8Array = new Uint8Array()): Promise<ArrayBuffer> {
    if (!this.sendKey) {
      throw new DirectDropError('CRYPTO_HANDSHAKE_FAILED', 'Encryption key is not ready.');
    }
    const directionByte = this.role === 'host' ? 0 : 1;
    const counter = this.sendCounter;
    this.sendCounter += 1;

    const ivBuffer = new ArrayBuffer(12);
    const iv = new Uint8Array(ivBuffer);
    const ivView = new DataView(ivBuffer);
    iv[0] = directionByte;
    ivView.setBigUint64(4, BigInt(counter), false);

    const header = new Uint8Array(9);
    header[0] = directionByte;
    new DataView(header.buffer).setBigUint64(1, BigInt(counter), false);

    const encrypted = await crypto.subtle.encrypt(
      {
        name: 'AES-GCM',
        iv: ivBuffer,
        additionalData: toArrayBuffer(aad),
      },
      this.sendKey,
      toArrayBuffer(plaintext)
    );

    const cipherBytes = new Uint8Array(encrypted);
    const output = new Uint8Array(header.byteLength + cipherBytes.byteLength);
    output.set(header, 0);
    output.set(cipherBytes, header.byteLength);
    return output.buffer;
  }

  async decryptBinary(packet: ArrayBuffer, aad: Uint8Array = new Uint8Array()): Promise<Uint8Array> {
    if (!this.recvKey) {
      throw new DirectDropError('CRYPTO_HANDSHAKE_FAILED', 'Decryption key is not ready.');
    }
    if (packet.byteLength < 9 + 16) {
      throw new DirectDropError('CRYPTO_HANDSHAKE_FAILED', 'Encrypted frame is truncated.');
    }

    const bytes = new Uint8Array(packet);
    const headerView = new DataView(packet);
    const directionByte = bytes[0];
    const expectedDirection = this.role === 'host' ? 1 : 0;
    if (directionByte !== expectedDirection) {
      throw new DirectDropError('CRYPTO_HANDSHAKE_FAILED', 'Unexpected encryption direction header.');
    }

    const counter = headerView.getBigUint64(1, false);
    const ivBuffer = new ArrayBuffer(12);
    const iv = new Uint8Array(ivBuffer);
    iv[0] = directionByte;
    new DataView(ivBuffer).setBigUint64(4, counter, false);

    const ciphertext = bytes.subarray(9);
    const decrypted = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: ivBuffer,
        additionalData: toArrayBuffer(aad),
      },
      this.recvKey,
      toArrayBuffer(ciphertext)
    );

    return new Uint8Array(decrypted);
  }

  reset(): void {
    this.keyPair = null;
    this.localPublicKeyRaw = null;
    this.sendKey = null;
    this.recvKey = null;
    this.sendCounter = 0;
    this.fingerprint = '';
    this.sessionId = '';
    this.initPromise = null;
    this.localPublicKeyBase64 = '';
  }
}
