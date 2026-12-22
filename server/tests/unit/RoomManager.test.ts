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
});
