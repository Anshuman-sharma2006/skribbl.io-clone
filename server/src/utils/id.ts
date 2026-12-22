import { randomBytes, randomUUID } from 'node:crypto';
import { ROOM_CODE_LENGTH } from '../config/constants.js';

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function createId(): string {
  return randomUUID();
}

export function createRoomCode(): string {
  const bytes = randomBytes(ROOM_CODE_LENGTH);
  let code = '';

  for (let index = 0; index < ROOM_CODE_LENGTH; index += 1) {
    const byte = bytes[index] ?? 0;
    code += ROOM_CODE_ALPHABET[byte % ROOM_CODE_ALPHABET.length];
  }

  return code;
}
