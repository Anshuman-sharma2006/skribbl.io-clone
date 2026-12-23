import { Room } from '../models/Room.js';
import { Player } from '../models/Player.js';
import type { PublicRoom } from '../types/events.js';
import type {
  PlayerReport,
  ReportReason,
  RoomSettings,
  VoteKickState,
} from '../types/domain.js';
import { AppError } from '../utils/errors.js';
import { createId, createRoomCode } from '../utils/id.js';
import {
  validatePlayerName,
  validatePlayerAvatar,
  validateSettings,
  validateReportReason,
} from '../utils/validation.js';

export interface CreateRoomInput {
  hostName: unknown;
  avatarId?: unknown;
  settings?: unknown;
  socketId: string;
}

export interface JoinRoomInput {
  roomId: unknown;
  playerName: unknown;
  avatarId?: unknown;
  socketId: string;
}

export interface VoteKickResult {
  targetPlayerId: string;
  votes: number;
  votesNeeded: number;
  removedPlayer: Player | null;
}

export interface RoomMembership {
  room: Room;
  player: Player;
}

export class RoomManager {
  private readonly rooms = new Map<string, Room>();
  private readonly bannedNamesByRoom = new Map<string, Set<string>>();
  private readonly reportsByRoom = new Map<string, PlayerReport[]>();
  private readonly voteKickVotesByRoom = new Map<
    string,
    Map<string, Set<string>>
  >();

  createRoom({
    hostName,
    avatarId,
    settings,
    socketId,
  }: CreateRoomInput): RoomMembership {
    const roomId = this.createUniqueRoomCode();
    const host = new Player({
      id: createId(),
      name: validatePlayerName(hostName),
      avatarId: validatePlayerAvatar(avatarId),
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

  joinRoom({
    roomId,
    playerName,
    avatarId,
    socketId,
  }: JoinRoomInput): RoomMembership {
    const room = this.getRoom(roomId);
    if (room.game && room.game.phase !== 'lobby') {
      throw new AppError('Game has already started.', 'GAME_STARTED', 409);
    }

    const name = validatePlayerName(playerName);
    if (this.bannedNamesByRoom.get(room.id)?.has(name.toLowerCase())) {
      throw new AppError('You are banned from this room.', 'PLAYER_BANNED', 403);
    }

    const player = new Player({
      id: createId(),
      name,
      avatarId: validatePlayerAvatar(avatarId),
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

  getSpectatableRoom(roomId: unknown): Room {
    const room = this.getRoom(roomId);
    if (room.settings.isPrivate || !room.settings.allowSpectators) {
      throw new AppError(
        'This room does not allow spectators.',
        'SPECTATING_DISABLED',
        403,
      );
    }
    if (!room.game || room.game.phase === 'lobby') {
      throw new AppError(
        'Spectators can only join after the game starts.',
        'GAME_NOT_STARTED',
        409,
      );
    }
    return room;
  }

  removeRoom(roomId: string): void {
    this.rooms.delete(roomId);
    this.bannedNamesByRoom.delete(roomId);
    this.reportsByRoom.delete(roomId);
    this.voteKickVotesByRoom.delete(roomId);
  }

  openVsScreen(room: Room, player: Player): void {
    this.assertHost(player, room);
    this.assertLobby(room);
    if (room.players.size < 2) {
      throw new AppError(
        'At least two players are required to open the lineup.',
        'NOT_ENOUGH_PLAYERS',
        409,
      );
    }
    room.vsScreenOpen = true;
  }

  closeVsScreen(room: Room, player: Player): void {
    this.assertHost(player, room);
    this.assertLobby(room);
    room.vsScreenOpen = false;
  }

  kickPlayer(room: Room, actor: Player, targetPlayerId: unknown): Player {
    this.assertHost(actor, room);
    this.assertVsScreen(room);
    return this.removeTargetPlayer(room, actor, targetPlayerId);
  }

  banPlayer(room: Room, actor: Player, targetPlayerId: unknown): Player {
    this.assertHost(actor, room);
    this.assertVsScreen(room);
    const target = this.getTargetPlayer(room, actor, targetPlayerId);
    let bannedNames = this.bannedNamesByRoom.get(room.id);
    if (!bannedNames) {
      bannedNames = new Set<string>();
      this.bannedNamesByRoom.set(room.id, bannedNames);
    }
    bannedNames.add(target.name.toLowerCase());
    return this.removeTargetPlayer(room, actor, target.id);
  }

  reportPlayer(
    room: Room,
    reporter: Player,
    targetPlayerId: unknown,
    reasonValue: unknown,
  ): PlayerReport {
    this.assertVsScreen(room);
    const target = this.getTargetPlayer(room, reporter, targetPlayerId);
    const reason = validateReportReason(reasonValue);
    const reports = this.reportsByRoom.get(room.id) ?? [];
    if (
      reports.some(
        (report) =>
          report.reporterPlayerId === reporter.id &&
          report.targetPlayerId === target.id,
      )
    ) {
      throw new AppError(
        'You have already reported this player.',
        'DUPLICATE_REPORT',
        409,
      );
    }

    const report: PlayerReport = {
      id: createId(),
      reporterPlayerId: reporter.id,
      reporterName: reporter.name,
      targetPlayerId: target.id,
      targetPlayerName: target.name,
      reason,
      createdAt: new Date().toISOString(),
    };
    reports.push(report);
    this.reportsByRoom.set(room.id, reports);
    return report;
  }

  getRoomReports(room: Room, player: Player): PlayerReport[] {
    this.assertHost(player, room);
    this.assertVsScreen(room);
    return [...(this.reportsByRoom.get(room.id) ?? [])];
  }

  voteKick(
    room: Room,
    voter: Player,
    targetPlayerId: unknown,
  ): VoteKickResult {
    this.assertVsScreen(room);
    const target = this.getTargetPlayer(room, voter, targetPlayerId);
    if (target.isHost) {
      throw new AppError('The room host cannot be voted out.', 'HOST_PROTECTED', 403);
    }
    const votesByTarget = this.voteKickVotesByRoom.get(room.id) ?? new Map();
    const votes = votesByTarget.get(target.id) ?? new Set<string>();
    if (votes.has(voter.id)) {
      throw new AppError(
        'You have already voted to remove this player.',
        'DUPLICATE_VOTE',
        409,
      );
    }

    votes.add(voter.id);
    votesByTarget.set(target.id, votes);
    this.voteKickVotesByRoom.set(room.id, votesByTarget);

    const votesNeeded = this.getVotesNeeded(room);
    const removedPlayer =
      votes.size >= votesNeeded
        ? this.removeTargetPlayer(room, voter, target.id)
        : null;
    return {
      targetPlayerId: target.id,
      votes: votes.size,
      votesNeeded,
      removedPlayer,
    };
  }

  getVoteKickStates(room: Room): VoteKickState[] {
    const votesByTarget = this.voteKickVotesByRoom.get(room.id);
    return room
      .getPlayers()
      .filter((player) => !player.isHost)
      .map((player) => ({
        targetPlayerId: player.id,
        votes:
          votesByTarget
            ?.get(player.id)
            ?.size ?? 0,
        votesNeeded: this.getVotesNeeded(room),
      }));
  }

  listPublicRooms(): PublicRoom[] {
    return [...this.rooms.values()]
      .filter(
        (room) =>
          !room.settings.isPrivate &&
          (!room.game || room.settings.allowSpectators),
      )
      .map((room) => ({
        id: room.id,
        playerCount: room.players.size,
        maxPlayers: room.settings.maxPlayers,
        settings: { ...room.settings },
        canSpectate: Boolean(
          room.game &&
            room.game.phase !== 'lobby' &&
            room.settings.allowSpectators,
        ),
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
    this.removePlayerVotes(room, player.id);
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

  private assertHost(actor: Player, room: Room): void {
    if (room.hostId !== actor.id) {
      throw new AppError('Only the host can do this.', 'HOST_ONLY', 403);
    }
  }

  private assertLobby(room: Room): void {
    if (room.game) {
      throw new AppError('This action is only available in the lobby.', 'GAME_STARTED', 409);
    }
  }

  private assertVsScreen(room: Room): void {
    this.assertLobby(room);
    if (!room.vsScreenOpen) {
      throw new AppError('Open the player lineup first.', 'VS_SCREEN_CLOSED', 409);
    }
  }

  private getTargetPlayer(
    room: Room,
    actor: Player,
    targetPlayerId: unknown,
  ): Player {
    if (typeof targetPlayerId !== 'string' || targetPlayerId === actor.id) {
      throw new AppError('Choose another player.', 'INVALID_TARGET', 400);
    }
    const target = room.getPlayer(targetPlayerId);
    if (!target) {
      throw new AppError('That player is no longer in the room.', 'PLAYER_NOT_FOUND', 404);
    }
    return target;
  }

  private removeTargetPlayer(
    room: Room,
    actor: Player,
    targetPlayerId: unknown,
  ): Player {
    const target = this.getTargetPlayer(room, actor, targetPlayerId);
    if (target.isHost) {
      throw new AppError('The room host cannot be removed.', 'HOST_PROTECTED', 403);
    }

    room.removePlayer(target.id);
    this.removePlayerVotes(room, target.id);
    return target;
  }

  private removePlayerVotes(room: Room, playerId: string): void {
    const votesByTarget = this.voteKickVotesByRoom.get(room.id);
    votesByTarget?.delete(playerId);
    for (const votes of votesByTarget?.values() ?? []) {
      votes.delete(playerId);
    }
  }

  private getVotesNeeded(room: Room): number {
    const eligibleVoters = Math.max(1, room.players.size - 1);
    return Math.floor(eligibleVoters / 2) + 1;
  }
}
