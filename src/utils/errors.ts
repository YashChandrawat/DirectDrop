export class DirectDropError extends Error {
  public readonly code: string;
  public readonly userMessage: string;

  constructor(code: string, userMessage: string, cause?: unknown) {
    super(userMessage);
    this.name = 'DirectDropError';
    this.code = code;
    this.userMessage = userMessage;
    if (cause !== undefined) {
      this.cause = cause;
    }
  }
}

export const ERROR_CATALOG: Record<string, string> = {
  SESSION_EXPIRED_OR_NOT_FOUND: 'No active session found for that pairing code.',
  SESSION_LOCKED: 'This session was locked after too many incorrect attempts.',
  SESSION_ALREADY_PAIRED: 'Two devices are already paired on this session.',
  INVALID_PAIRING_CODE: 'Incorrect pairing code. Check the digits and try again.',
  INVALID_SDP_BUNDLE: 'That connection bundle could not be parsed. Copy the full JSON block.',
  SIGNALING_UNREACHABLE: 'Could not reach the signaling server. Check your connection.',
  SIGNALING_CLOSED: 'The signaling channel closed unexpectedly.',
  PEER_DISCONNECTED: 'The other device disconnected before the transfer finished.',
  ICE_FAILED: 'Direct peer-to-peer connection failed. A TURN relay may be required on strict networks.',
  CRYPTO_UNAVAILABLE: 'Web Crypto API is unavailable. Use HTTPS or localhost.',
  CRYPTO_HANDSHAKE_FAILED: 'End-to-end encryption handshake failed.',
  CHECKSUM_MISMATCH: 'Integrity check failed. The received file was discarded for safety.',
  TRANSFER_REJECTED: 'The receiving device declined this transfer.',
  TRANSFER_CANCELLED: 'Transfer was cancelled.',
  PERMISSION_DENIED: 'This action could not be completed due to missing permissions.',
  RATE_LIMITED: 'Too many requests. Please wait a moment and try again.',
  DUPLICATE_SOCKET: 'This device session is already open in another tab.',
  WEBRTC_UNSUPPORTED: 'Your browser does not support WebRTC DataChannels.',
};

export function toUserFacingError(err: unknown): DirectDropError {
  if (err instanceof DirectDropError) return err;
  if (err instanceof Error) {
    const mapped = ERROR_CATALOG[err.message];
    if (mapped) return new DirectDropError(err.message, mapped, err);
    return new DirectDropError('UNKNOWN_ERROR', err.message || 'An unexpected error occurred.', err);
  }
  return new DirectDropError('UNKNOWN_ERROR', 'An unexpected error occurred.', err);
}
