import { z } from 'zod';

export const offerFileSchema = z.object({
  fileId: z.string().min(1).max(64),
  name: z.string().min(1).max(255),
  relativePath: z.string().max(1024),
  sizeBytes: z.number().int().min(0),
  mimeType: z.string().max(160),
  totalChunks: z.number().int().min(0),
});

export const controlMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('hello'),
    protocolVersion: z.literal(1),
    peerLabel: z.string().max(64),
    publicKey: z.string().min(32).max(256),
  }),
  z.object({
    type: z.literal('sas-confirm'),
    verified: z.boolean(),
  }),
  z.object({
    type: z.literal('file-offer'),
    transferId: z.string().min(4).max(64),
    chunkSizeBytes: z.number().int().min(16_384).max(1_048_576),
    totalBytes: z.number().int().min(0),
    files: z.array(offerFileSchema).min(1).max(500),
  }),
  z.object({
    type: z.literal('offer-accept'),
    transferId: z.string().min(4).max(64),
  }),
  z.object({
    type: z.literal('offer-reject'),
    transferId: z.string().min(4).max(64),
  }),
  z.object({
    type: z.literal('file-start'),
    transferId: z.string().min(4).max(64),
    fileId: z.string().min(1).max(64),
  }),
  z.object({
    type: z.literal('file-complete'),
    transferId: z.string().min(4).max(64),
    fileId: z.string().min(1).max(64),
    sha256: z.string().length(64),
  }),
  z.object({
    type: z.literal('file-ack'),
    transferId: z.string().min(4).max(64),
    fileId: z.string().min(1).max(64),
    verified: z.boolean(),
    error: z.string().max(256).optional(),
  }),
  z.object({
    type: z.literal('transfer-pause'),
    transferId: z.string().min(4).max(64),
  }),
  z.object({
    type: z.literal('transfer-resume'),
    transferId: z.string().min(4).max(64),
  }),
  z.object({
    type: z.literal('transfer-cancel'),
    transferId: z.string().min(4).max(64),
  }),
  z.object({
    type: z.literal('peer-ping'),
    ts: z.number(),
  }),
  z.object({
    type: z.literal('peer-pong'),
    ts: z.number(),
  }),
]);

export type TransferControlMessage = z.infer<typeof controlMessageSchema>;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/**
 * Unencrypted control packet is strictly used for 'hello' key exchange only.
 * All subsequent control messages and binary chunks are wrapped in AES-256-GCM.
 *
 * Inner plaintext frame format:
 *   [1 byte kind: 1 = JSON control, 2 = Binary chunk]
 *   For kind 1: [UTF-8 JSON bytes]
 *   For kind 2: [2 bytes fileIdLen] [fileId UTF-8] [4 bytes chunkIndex BE] [chunk bytes]
 */
export function encodeControlFrame(message: TransferControlMessage): Uint8Array {
  const jsonBytes = encoder.encode(JSON.stringify(message));
  const frame = new Uint8Array(1 + jsonBytes.byteLength);
  frame[0] = 1;
  frame.set(jsonBytes, 1);
  return frame;
}

export function encodeChunkFrame(fileId: string, chunkIndex: number, data: Uint8Array): Uint8Array {
  const idBytes = encoder.encode(fileId);
  const frame = new Uint8Array(1 + 2 + idBytes.byteLength + 4 + data.byteLength);
  const view = new DataView(frame.buffer);
  frame[0] = 2;
  view.setUint16(1, idBytes.byteLength, false);
  frame.set(idBytes, 3);
  view.setUint32(3 + idBytes.byteLength, chunkIndex, false);
  frame.set(data, 7 + idBytes.byteLength);
  return frame;
}

export type DecodedFrame =
  | { kind: 'control'; message: TransferControlMessage }
  | { kind: 'chunk'; fileId: string; chunkIndex: number; data: Uint8Array };

export function decodeFrame(plaintext: Uint8Array): DecodedFrame | null {
  if (plaintext.byteLength < 2) return null;
  const kind = plaintext[0];
  if (kind === 1) {
    try {
      const json = decoder.decode(plaintext.subarray(1));
      const parsed = controlMessageSchema.safeParse(JSON.parse(json));
      if (!parsed.success) return null;
      return { kind: 'control', message: parsed.data };
    } catch {
      return null;
    }
  }
  if (kind === 2) {
    if (plaintext.byteLength < 7) return null;
    const view = new DataView(plaintext.buffer, plaintext.byteOffset, plaintext.byteLength);
    const idLen = view.getUint16(1, false);
    if (plaintext.byteLength < 7 + idLen) return null;
    const fileId = decoder.decode(plaintext.subarray(3, 3 + idLen));
    const chunkIndex = view.getUint32(3 + idLen, false);
    const data = plaintext.subarray(7 + idLen);
    return { kind: 'chunk', fileId, chunkIndex, data };
  }
  return null;
}
