import type { PublicPlayer } from '../types/domain.js';
import { createId } from '../utils/id.js';

export interface PlayerOptions {
  id: string;
  name: string;
  socketId: string;
  isHost: boolean;
  resumeToken?: string;
}

export class Player {
  readonly id: string;
  readonly name: string;
  socketId: string;
  isHost: boolean;
  resumeToken: string;
  isConnected = true;
  score = 0;
  hasGuessed = false;

  constructor({ id, name, socketId, isHost, resumeToken }: PlayerOptions) {
    this.id = id;
    this.name = name;
    this.socketId = socketId;
    this.isHost = isHost;
    this.resumeToken = resumeToken ?? createId();
  }

  toPublic(): PublicPlayer {
    return {
      id: this.id,
      name: this.name,
      isHost: this.isHost,
      score: this.score,
      hasGuessed: this.hasGuessed,
    };
  }
}
