import {
  DEFAULT_ROOM_SETTINGS,
  MAX_PLAYER_NAME_LENGTH,
  ROOM_LIMITS,
} from '../config/constants.js';
import type {
  PlayerAvatarId,
  ReportReason,
  RoomSettings,
  WordMode,
} from '../types/domain.js';
import { AppError } from './errors.js';

const PLAYER_AVATARS = new Set<PlayerAvatarId>([
  'frog',
  'cat',
  'fox',
  'robot',
  'ghost',
]);
const REPORT_REASONS = new Set<ReportReason>([
  'harassment',
  'offensive-name',
  'spam',
  'cheating',
  'other',
]);

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function validatePlayerAvatar(value: unknown): PlayerAvatarId {
  if (value === undefined) {
    return 'frog';
  }
  if (typeof value !== 'string' || !PLAYER_AVATARS.has(value as PlayerAvatarId)) {
    throw new AppError('Choose a valid player avatar.', 'VALIDATION_ERROR', 400);
  }
  return value as PlayerAvatarId;
}

export function validateReportReason(value: unknown): ReportReason {
  if (typeof value !== 'string' || !REPORT_REASONS.has(value as ReportReason)) {
    throw new AppError('Choose a valid report reason.', 'VALIDATION_ERROR', 400);
  }
  return value as ReportReason;
}

export function normalizeWord(value: unknown): string {
  if (typeof value !== 'string') {
    throw new AppError('A word is required.', 'VALIDATION_ERROR', 400);
  }

  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function validatePlayerName(value: unknown): string {
  if (typeof value !== 'string') {
    throw new AppError('A player name is required.', 'VALIDATION_ERROR', 400);
  }

  const name = value.trim().replace(/\s+/g, ' ');
  if (!name) {
    throw new AppError('A player name is required.', 'VALIDATION_ERROR', 400);
  }
  if (name.length > MAX_PLAYER_NAME_LENGTH) {
    throw new AppError(
      `Player name must be ${MAX_PLAYER_NAME_LENGTH} characters or fewer.`,
      'VALIDATION_ERROR',
      400,
    );
  }

  return name;
}

function validateInteger(
  value: unknown,
  field: string,
  minimum: number,
  maximum: number,
): number {
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < minimum ||
    value > maximum
  ) {
    throw new AppError(
      `${field} must be an integer from ${minimum} to ${maximum}.`,
      'VALIDATION_ERROR',
      400,
    );
  }

  return value;
}

function validateWordMode(value: unknown): WordMode {
  if (value === 'normal' || value === 'hidden' || value === 'combination') {
    return value;
  }

  throw new AppError(
    'Word mode must be normal, hidden, or combination.',
    'VALIDATION_ERROR',
    400,
  );
}

export function validateSettings(value: unknown): RoomSettings {
  const input = isPlainObject(value) ? value : {};
  const settings = {
    maxPlayers: input.maxPlayers ?? DEFAULT_ROOM_SETTINGS.maxPlayers,
    rounds: input.rounds ?? DEFAULT_ROOM_SETTINGS.rounds,
    drawTime: input.drawTime ?? DEFAULT_ROOM_SETTINGS.drawTime,
    wordCount: input.wordCount ?? DEFAULT_ROOM_SETTINGS.wordCount,
    hints: input.hints ?? DEFAULT_ROOM_SETTINGS.hints,
    wordMode: input.wordMode ?? DEFAULT_ROOM_SETTINGS.wordMode,
    isPrivate: input.isPrivate ?? DEFAULT_ROOM_SETTINGS.isPrivate,
    allowSpectators:
      input.allowSpectators ?? DEFAULT_ROOM_SETTINGS.allowSpectators,
  };

  if (typeof settings.isPrivate !== 'boolean') {
    throw new AppError('isPrivate must be a boolean.', 'VALIDATION_ERROR', 400);
  }
  if (typeof settings.allowSpectators !== 'boolean') {
    throw new AppError(
      'allowSpectators must be a boolean.',
      'VALIDATION_ERROR',
      400,
    );
  }
  if (settings.isPrivate && settings.allowSpectators) {
    throw new AppError(
      'Private rooms cannot allow spectators.',
      'VALIDATION_ERROR',
      400,
    );
  }

  return {
    maxPlayers: validateInteger(
      settings.maxPlayers,
      'maxPlayers',
      ROOM_LIMITS.minPlayers,
      ROOM_LIMITS.maxPlayers,
    ),
    rounds: validateInteger(
      settings.rounds,
      'rounds',
      ROOM_LIMITS.minRounds,
      ROOM_LIMITS.maxRounds,
    ),
    drawTime: validateInteger(
      settings.drawTime,
      'drawTime',
      ROOM_LIMITS.minDrawTime,
      ROOM_LIMITS.maxDrawTime,
    ),
    wordCount: validateInteger(
      settings.wordCount,
      'wordCount',
      ROOM_LIMITS.minWordCount,
      ROOM_LIMITS.maxWordCount,
    ),
    hints: validateInteger(
      settings.hints,
      'hints',
      ROOM_LIMITS.minHints,
      ROOM_LIMITS.maxHints,
    ),
    wordMode: validateWordMode(settings.wordMode),
    isPrivate: settings.isPrivate,
    allowSpectators: settings.allowSpectators,
  };
}
