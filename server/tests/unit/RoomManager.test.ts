import { describe, expect, it } from 'vitest';
import { RoomManager } from '../../src/services/RoomManager.js';

describe('RoomManager', () => {
  it('creates a room and joins a second player', () => {
    const manager = new RoomManager();
    const host = manager.createRoom({
      hostName: 'Host',
      settings: {},
      socketId: 'socket-host',
    });
    const guest = manager.joinRoom({
      roomId: host.room.id,
      playerName: 'Guest',
      socketId: 'socket-guest',
    });

    expect(host.room.players.size).toBe(2);
    expect(host.player.isHost).toBe(true);
    expect(guest.player.isHost).toBe(false);
    expect(manager.listPublicRooms()).toHaveLength(1);
  });

  it('only lists and admits spectators to opted-in public games', () => {
    const manager = new RoomManager();
    const openRoom = manager.createRoom({
      hostName: 'Open Host',
      settings: { allowSpectators: true },
      socketId: 'socket-open-host',
    });
    const openGuest = manager.joinRoom({
      roomId: openRoom.room.id,
      playerName: 'Open Guest',
      socketId: 'socket-open-guest',
    });
    const closedRoom = manager.createRoom({
      hostName: 'Closed Host',
      socketId: 'socket-closed-host',
    });
    expect(() => manager.getSpectatableRoom(openRoom.room.id)).toThrow(
      'Spectators can only join after the game starts.',
    );
    manager.joinRoom({
      roomId: closedRoom.room.id,
      playerName: 'Closed Guest',
      socketId: 'socket-closed-guest',
    });

    openRoom.room.startGame();
    closedRoom.room.startGame();

    expect(manager.listPublicRooms()).toEqual([
      expect.objectContaining({
        id: openRoom.room.id,
        canSpectate: true,
      }),
    ]);
    expect(manager.getSpectatableRoom(openRoom.room.id)).toBe(openRoom.room);
    expect(() => manager.getSpectatableRoom(closedRoom.room.id)).toThrow(
      'This room does not allow spectators.',
    );
    expect(openGuest.room.players.size).toBe(2);
  });

  it('rejects an unknown room code', () => {
    const manager = new RoomManager();

    expect(() =>
      manager.joinRoom({
        roomId: 'NOPE',
        playerName: 'Guest',
        socketId: 'socket-guest',
      }),
    ).toThrow('Room was not found.');
  });

  it('rebinds a disconnected player with a one-time resume token', () => {
    const manager = new RoomManager();
    const host = manager.createRoom({
      hostName: 'Host',
      settings: {},
      socketId: 'socket-host',
    });
    const originalToken = host.player.resumeToken;

    expect(manager.markDisconnected('socket-host')?.player).toBe(host.player);
    const resumed = manager.resumePlayer(originalToken, 'socket-reconnected');

    expect(resumed?.player).toBe(host.player);
    expect(resumed?.player.isConnected).toBe(true);
    expect(resumed?.player.socketId).toBe('socket-reconnected');
    expect(resumed?.player.resumeToken).not.toBe(originalToken);
    expect(manager.findRoomByResumeToken(originalToken)).toBeNull();
    expect(manager.findRoomBySocket('socket-reconnected')?.player).toBe(host.player);
  });

  it('opens the VS screen for the host and reports the selected avatar', () => {
    const manager = new RoomManager();
    const host = manager.createRoom({
      hostName: 'Host',
      avatarId: 'robot',
      socketId: 'socket-host',
    });
    const guest = manager.joinRoom({
      roomId: host.room.id,
      playerName: 'Guest',
      avatarId: 'fox',
      socketId: 'socket-guest',
    });

    expect(() => manager.openVsScreen(host.room, guest.player)).toThrow(
      'Only the host can do this.',
    );
    manager.openVsScreen(host.room, host.player);

    expect(host.room.toPublic().vsScreenOpen).toBe(true);
    expect(host.player.toPublic().avatarId).toBe('robot');
    expect(guest.player.toPublic().avatarId).toBe('fox');
  });

  it('kicks a player only when the host opens the VS screen', () => {
    const manager = new RoomManager();
    const host = manager.createRoom({
      hostName: 'Host',
      socketId: 'socket-host',
    });
    const guest = manager.joinRoom({
      roomId: host.room.id,
      playerName: 'Guest',
      socketId: 'socket-guest',
    });
    manager.openVsScreen(host.room, host.player);

    expect(() =>
      manager.kickPlayer(host.room, guest.player, host.player.id),
    ).toThrow('Only the host can do this.');
    expect(manager.kickPlayer(host.room, host.player, guest.player.id)).toBe(
      guest.player,
    );
    expect(host.room.getPlayer(guest.player.id)).toBeNull();
  });

  it('blocks a banned player name from rejoining the room', () => {
    const manager = new RoomManager();
    const host = manager.createRoom({
      hostName: 'Host',
      socketId: 'socket-host',
    });
    const guest = manager.joinRoom({
      roomId: host.room.id,
      playerName: 'Guest',
      socketId: 'socket-guest',
    });
    manager.openVsScreen(host.room, host.player);

    manager.banPlayer(host.room, host.player, guest.player.id);

    expect(() =>
      manager.joinRoom({
        roomId: host.room.id,
        playerName: '  guest ',
        socketId: 'socket-returning-guest',
      }),
    ).toThrow('You are banned from this room.');
    expect(
      manager.joinRoom({
        roomId: host.room.id,
        playerName: 'Another Guest',
        socketId: 'socket-new-guest',
      }).player.name,
    ).toBe('Another Guest');
  });

  it('keeps reports private to the host and prevents duplicate reports', () => {
    const manager = new RoomManager();
    const host = manager.createRoom({
      hostName: 'Host',
      socketId: 'socket-host',
    });
    const reporter = manager.joinRoom({
      roomId: host.room.id,
      playerName: 'Reporter',
      socketId: 'socket-reporter',
    });
    const target = manager.joinRoom({
      roomId: host.room.id,
      playerName: 'Target',
      socketId: 'socket-target',
    });
    manager.openVsScreen(host.room, host.player);

    const report = manager.reportPlayer(
      host.room,
      reporter.player,
      target.player.id,
      'spam',
    );

    expect(report).toMatchObject({
      reporterName: 'Reporter',
      targetPlayerName: 'Target',
      reason: 'spam',
    });
    expect(manager.getRoomReports(host.room, host.player)).toEqual([report]);
    expect(() =>
      manager.getRoomReports(host.room, reporter.player),
    ).toThrow('Only the host can do this.');
    expect(() =>
      manager.reportPlayer(
        host.room,
        reporter.player,
        target.player.id,
        'spam',
      ),
    ).toThrow('You have already reported this player.');
  });

  it('removes a non-host after a majority vote-kick', () => {
    const manager = new RoomManager();
    const host = manager.createRoom({
      hostName: 'Host',
      socketId: 'socket-host',
    });
    const firstVoter = manager.joinRoom({
      roomId: host.room.id,
      playerName: 'First voter',
      socketId: 'socket-first',
    });
    const target = manager.joinRoom({
      roomId: host.room.id,
      playerName: 'Target',
      socketId: 'socket-target',
    });
    const secondVoter = manager.joinRoom({
      roomId: host.room.id,
      playerName: 'Second voter',
      socketId: 'socket-second',
    });
    manager.openVsScreen(host.room, host.player);

    expect(
      manager.voteKick(host.room, host.player, target.player.id),
    ).toMatchObject({
      votes: 1,
      votesNeeded: 2,
      removedPlayer: null,
    });
    const result = manager.voteKick(
      host.room,
      firstVoter.player,
      target.player.id,
    );

    expect(result).toMatchObject({
      votes: 2,
      votesNeeded: 2,
      removedPlayer: target.player,
    });
    expect(host.room.getPlayer(target.player.id)).toBeNull();
    expect(() =>
      manager.voteKick(host.room, secondVoter.player, host.player.id),
    ).toThrow('The room host cannot be voted out.');
  });
});
