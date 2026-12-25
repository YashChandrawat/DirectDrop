import { z } from 'zod';

export const joinSessionBodySchema = z.object({
  sessionId: z.string().min(8).max(64).optional(),
  pairingCode: z.string().regex(/^\d{6}$/, 'Pairing code must be 6 digits'),
});

export const turnCredentialsBodySchema = z.object({
  sessionId: z.string().min(8).max(64),
  peerId: z.string().min(4).max(64),
  authToken: z.string().min(16).max(128),
});

export const wsAuthMessageSchema = z.object({
  type: z.literal('auth'),
  sessionId: z.string().min(8).max(64),
  peerId: z.string().min(4).max(64),
  authToken: z.string().min(16).max(128),
});

export const wsOfferMessageSchema = z.object({
  type: z.literal('offer'),
  sdp: z.string().min(10).max(32_768),
});

export const wsAnswerMessageSchema = z.object({
  type: z.literal('answer'),
  sdp: z.string().min(10).max(32_768),
});

export const wsIceCandidateMessageSchema = z.object({
  type: z.literal('ice-candidate'),
  candidate: z.object({
    candidate: z.string().max(4096),
    sdpMid: z.string().max(64).nullable().optional(),
    sdpMLineIndex: z.number().int().min(0).max(32).nullable().optional(),
    usernameFragment: z.string().max(128).nullable().optional(),
  }),
});

export const wsIncomingMessageSchema = z.discriminatedUnion('type', [
  wsAuthMessageSchema,
  wsOfferMessageSchema,
  wsAnswerMessageSchema,
  wsIceCandidateMessageSchema,
  z.object({ type: z.literal('connection-request') }),
  z.object({ type: z.literal('connection-reject') }),
  z.object({ type: z.literal('reconnect-request') }),
  z.object({ type: z.literal('terminate') }),
  z.object({ type: z.literal('ping') }),
]);

export type WsIncomingMessage = z.infer<typeof wsIncomingMessageSchema>;
