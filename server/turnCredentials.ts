import crypto from 'node:crypto';

export interface EphemeralTurnResponse {
  iceServers: Array<{
    urls: string[];
    username?: string;
    credential?: string;
  }>;
  expiresAt: number;
}

/**
 * Generates coturn REST API time-limited HMAC-SHA1 credentials.
 * Never returns the raw shared secret.
 */
export function generateTurnIceServers(params: {
  stunUrls: string[];
  turnUrls: string[];
  sharedSecret: string;
  ttlSeconds: number;
  peerId: string;
}): EphemeralTurnResponse {
  const iceServers: EphemeralTurnResponse['iceServers'] = [];

  if (params.stunUrls.length > 0) {
    iceServers.push({ urls: params.stunUrls });
  }

  const expiryEpochSec = Math.floor(Date.now() / 1000) + params.ttlSeconds;

  if (params.turnUrls.length > 0 && params.sharedSecret.length > 0) {
    const username = `${expiryEpochSec}:${params.peerId}`;
    const credential = crypto
      .createHmac('sha1', params.sharedSecret)
      .update(username)
      .digest('base64');

    iceServers.push({
      urls: params.turnUrls,
      username,
      credential,
    });
  }

  return {
    iceServers,
    expiresAt: expiryEpochSec * 1000,
  };
}
