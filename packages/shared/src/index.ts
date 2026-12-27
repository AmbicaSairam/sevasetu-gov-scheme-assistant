import { z } from 'zod';
import { SUPPORTED_LANGUAGES } from './types.js';

export const ChatTurnRequestSchema = z.object({
  sessionId: z.string().min(1).max(128).optional(),
  message: z.string().trim().min(1).max(2000),
  language: z.enum(SUPPORTED_LANGUAGES).optional(),
  inputModality: z.enum(['text', 'voice']).optional().default('text'),
  profilePatch: z.record(z.union([z.string(), z.number(), z.boolean()])).optional(),
  confirmations: z
    .array(
      z.object({
        field: z.string().min(1),
        accepted: z.boolean(),
        correctedValue: z.union([z.string(), z.number(), z.boolean()]).optional(),
      })
    )
    .optional(),
});

export const ProfileUpdateRequestSchema = z.object({
  profile: z.record(z.union([z.string(), z.number(), z.boolean(), z.null()])),
  language: z.enum(SUPPORTED_LANGUAGES).optional(),
});

export const VoiceSynthesizeRequestSchema = z.object({
  text: z.string().trim().min(1).max(3000),
  language: z.enum(SUPPORTED_LANGUAGES),
});

export * from './types.js';
