import { Room } from '../models/Room.js';
import { Player } from '../models/Player.js';
import type { PublicRoom } from '../types/events.js';
import type { RoomSettings } from '../types/domain.js';
import { AppError } from '../utils/errors.js';
import { createId, createRoomCode } from '../utils/id.js';
import {
  validatePlayerName,
  validateSettings,
} from '../utils/validation.js';

export interface CreateRoomInput {
  hostName: unknown;
  settings?: unknown;
  socketId: string;
}

export interface JoinRoomInput {
  roomId: unknown;
  playerName: unknown;
  socketId: string;
}

export interface RoomMembership {
  room: Room;
  player: Player;
}

export class RoomManager {
  private readonly rooms = new Map<string, Room>();

  createRoom({ hostName, settings, socketId }: CreateRoomInput): RoomMembership {
    const roomId = this.createUniqueRoomCode();
    const host = new Player({
      id: createId(),
      name: validatePlayerName(hostName),
      socketId,
      isHost: true,
    });
    const room = new Room({
      id: roomId,
      hostId: host.id,
      settings: validateSettings(settings),
    });
    room.addPlayer(host);
    this.rooms.set(roomId, room);
    return { room, player: host };
  }

  joinRoom({ roomId, playerName, socketId }: JoinRoomInput): RoomMembership {
    const room = this.getRoom(roomId);
    if (room.game && room.game.phase !== 'lobby') {
      throw new AppError('Game has already started.', 'GAME_STARTED', 409);
    }

    const player = new Player({
      id: createId(),
      name: validatePlayerName(playerName),
      socketId,
      isHost: false,
    });
    room.addPlayer(player);
    return { room, player };
  }

  getRoom(roomId: unknown): Room {
    const normalizedId =
      typeof roomId === 'string' ? roomId.trim().toUpperCase() : '';
    const room = this.rooms.get(normalizedId);
    if (!room) {
      throw new AppError('Room was not found.', 'ROOM_NOT_FOUND', 404);
    }
    return room;
  }

  removeRoom(roomId: string): void {
    this.rooms.delete(roomId);
  }

  listPublicRooms(): PublicRoom[] {
    return [...this.rooms.values()]
      .filter((room) => !room.settings.isPrivate && !room.game)
      .map((room) => ({
        id: room.id,
        playerCount: room.players.size,
        maxPlayers: room.settings.maxPlayers,
        settings: { ...room.settings },
      }));
  }

  findRoomBySocket(socketId: string): RoomMembership | null {
    for (const room of this.rooms.values()) {
      const player = room
        .getPlayers()
        .find((entry) => entry.socketId === socketId);
      if (player) {
        return { room, player };
      }
    }

    return null;
  }

  findRoomByResumeToken(resumeToken: string): RoomMembership | null {
    for (const room of this.rooms.values()) {
      const player = room
        .getPlayers()
        .find((entry) => entry.resumeToken === resumeToken);
      if (player) {
        return { room, player };
      }
    }

    return null;
  }

  markDisconnected(socketId: string): RoomMembership | null {
    const membership = this.findRoomBySocket(socketId);
    if (!membership || !membership.player.isConnected) {
      return null;
    }

    membership.player.isConnected = false;
    return membership;
  }

  resumePlayer(resumeToken: string, socketId: string): RoomMembership | null {
    const membership = this.findRoomByResumeToken(resumeToken);
    if (!membership) {
      return null;
    }

    membership.player.socketId = socketId;
    membership.player.resumeToken = createId();
    membership.player.isConnected = true;
    return membership;
  }

  disconnect(socketId: string): {
    room: Room;
    player: Player;
    roomDeleted: boolean;
  } | null {
    const membership = this.findRoomBySocket(socketId);
    if (!membership) {
      return null;
    }

    const { room, player } = membership;
    player.isConnected = false;
    room.removePlayer(player.id);
    const roomDeleted = room.players.size === 0;
    if (roomDeleted) {
      this.removeRoom(room.id);
    }

    return { room, player, roomDeleted };
  }

  private createUniqueRoomCode(): string {
    let code: string;
    do {
      code = createRoomCode();
    } while (this.rooms.has(code));
    return code;
  }
}
