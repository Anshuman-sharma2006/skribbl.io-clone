import type { AddressInfo } from 'node:net';
import { io as createClient, type Socket } from 'socket.io-client';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { createRuntime, type Runtime } from '../../src/server.js';
import type {
  AckResponse,
  ClientToServerEvents,
  PublicGameState,
  PublicRoom,
  RoomJoinedData,
  ServerToClientEvents,
} from '../../src/types/events.js';

type TestSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
type AckData = AckResponse<unknown>;

const sockets = new Set<TestSocket>();
let runtime: Runtime;
let serverUrl: string;

beforeAll(async () => {
  runtime = createRuntime();
  await new Promise<void>((resolve, reject) => {
    runtime.httpServer.once('error', reject);
    runtime.httpServer.listen(0, '127.0.0.1', resolve);
  });

  const address = runtime.httpServer.address() as AddressInfo;
  serverUrl = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => runtime.io.close(() => resolve()));
});

afterEach(() => {
  for (const socket of sockets) {
    socket.disconnect();
  }
  sockets.clear();
});

function createSocket(auth?: Record<string, string>): TestSocket {
  const socket = createClient(serverUrl, {
    autoConnect: false,
    auth,
    transports: ['websocket'],
    reconnection: false,
    timeout: 2_000,
  }) as TestSocket;
  sockets.add(socket);
  return socket;
}

function connectSocket(auth?: Record<string, string>): Promise<TestSocket> {
  return new Promise((resolve, reject) => {
    const socket = createSocket(auth);

    const timeout = setTimeout(() => {
      reject(new Error('Socket connection timed out.'));
    }, 2_000);

    socket.once('connect', () => {
      clearTimeout(timeout);
      resolve(socket);
    });
    socket.once('connect_error', (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    socket.connect();
  });
}

async function emitAck(
  socket: TestSocket,
  event: keyof ClientToServerEvents,
  payload: unknown,
): Promise<AckData> {
  const response = await socket
    .timeout(2_000)
    .emitWithAck(event, payload as never);
  return response as AckData;
}

function waitForEvent<T>(
  socket: TestSocket,
  event: keyof ServerToClientEvents,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`Timed out waiting for ${event}.`));
    }, 2_000);
    const handler = (payload: T): void => {
      clearTimeout(timeout);
      socket.off(event, handler);
      resolve(payload);
    };
    socket.on(event, handler);
  });
}

function waitForEventSequence<T>(
  socket: TestSocket,
  event: keyof ServerToClientEvents,
  count: number,
): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const values: T[] = [];
    const timeout = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`Timed out waiting for ${count} ${event} events.`));
    }, 2_000);
    const handler = (payload: T): void => {
      values.push(payload);
      if (values.length === count) {
        clearTimeout(timeout);
        socket.off(event, handler);
        resolve(values);
      }
    };
    socket.on(event, handler);
  });
}

async function createRoom(
  socket: TestSocket,
  hostName: string,
  settings: Record<string, unknown> = {},
): Promise<RoomJoinedData> {
  const response = await emitAck(socket, 'create_room', {
    hostName,
    settings,
  });
  expect(response.ok).toBe(true);
  if (!response.data) {
    throw new Error('Room creation did not return room data.');
  }
  return response.data as RoomJoinedData;
}

async function joinRoom(
  socket: TestSocket,
  roomId: string,
  playerName: string,
): Promise<RoomJoinedData> {
  const response = await emitAck(socket, 'join_room', {
    roomId,
    playerName,
  });
  expect(response.ok).toBe(true);
  if (!response.data) {
    throw new Error('Room join did not return room data.');
  }
  return response.data as RoomJoinedData;
}

async function startGame(
  host: TestSocket,
  guest: TestSocket,
): Promise<{ wordOptions: string[]; round: number }> {
  const hostOptions = waitForEvent<{
    wordOptions: string[];
    drawTime: number;
  }>(host, 'word_options');
  const hostRound = waitForEvent<{ round: number }>(host, 'round_start');
  const guestRound = waitForEvent<{ round: number }>(guest, 'round_start');

  const response = await emitAck(host, 'start_game', {});
  expect(response.ok).toBe(true);

  const [options, hostRoundData, guestRoundData] = await Promise.all([
    hostOptions,
    hostRound,
    guestRound,
  ]);
  expect(hostRoundData.round).toBe(guestRoundData.round);

  return {
    wordOptions: options.wordOptions,
    round: hostRoundData.round,
  };
}

describe('server integration', () => {
  it('logs HTTP requests and Socket.IO event names without payloads', async () => {
    const logSpy = vi.spyOn(console, 'info').mockImplementation(() => {});

    try {
      await fetch(`${serverUrl}/api/health`);
      const socket = await connectSocket();
      await createRoom(socket, 'Logger Test');

      expect(logSpy).toHaveBeenCalledWith(
        expect.stringMatching(/^\[http\] GET \/api\/health 200 \d+ms$/),
      );
      expect(logSpy).toHaveBeenCalledWith(
        expect.stringMatching(/^\[socket\] .+ create_room$/),
      );
    } finally {
      logSpy.mockRestore();
    }
  });

  it('serves health and lists only public rooms', async () => {
    const publicHost = await connectSocket();
    const privateHost = await connectSocket();
    const publicRoom = await createRoom(publicHost, 'Public Host', {
      isPrivate: false,
    });
    const privateRoom = await createRoom(privateHost, 'Private Host', {
      isPrivate: true,
    });

    const healthResponse = await fetch(`${serverUrl}/api/health`);
    expect(healthResponse.status).toBe(200);
    await expect(healthResponse.json()).resolves.toMatchObject({ status: 'ok' });

    const roomsResponse = await fetch(`${serverUrl}/api/rooms`);
    expect(roomsResponse.status).toBe(200);
    const roomsBody = (await roomsResponse.json()) as { rooms: PublicRoom[] };
    expect(roomsBody.rooms.map((room) => room.id)).toContain(publicRoom.roomId);
    expect(roomsBody.rooms.map((room) => room.id)).not.toContain(
      privateRoom.roomId,
    );

    const publicRoomsResponse = await emitAck(
      publicHost,
      'get_public_rooms',
      {},
    );
    expect(publicRoomsResponse.ok).toBe(true);
    expect(
      (publicRoomsResponse.data as PublicRoom[]).map((room) => room.id),
    ).toContain(publicRoom.roomId);
  });

  it('validates room settings, permissions, capacity, and game-start state', async () => {
    const invalidHost = await connectSocket();
    const invalidResponse = await emitAck(invalidHost, 'create_room', {
      hostName: 'Invalid',
      settings: { maxPlayers: 1 },
    });
    expect(invalidResponse).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION_ERROR' },
    });

    const unknownResponse = await emitAck(invalidHost, 'join_room', {
      roomId: 'NOPE',
      playerName: 'Guest',
    });
    expect(unknownResponse).toMatchObject({
      ok: false,
      error: { code: 'ROOM_NOT_FOUND' },
    });

    const host = await connectSocket();
    const guest = await connectSocket();
    const third = await connectSocket();
    const room = await createRoom(host, 'Host', {
      maxPlayers: 2,
      rounds: 2,
      drawTime: 15,
      wordCount: 1,
      hints: 0,
    });
    const guestData = await joinRoom(guest, room.roomId, 'Guest');

    const fullResponse = await emitAck(third, 'join_room', {
      roomId: room.roomId,
      playerName: 'Third',
    });
    expect(fullResponse).toMatchObject({
      ok: false,
      error: { code: 'ROOM_FULL' },
    });

    const guestStartResponse = await emitAck(guest, 'start_game', {});
    expect(guestStartResponse).toMatchObject({
      ok: false,
      error: { code: 'HOST_ONLY' },
    });

    const hostOptions = waitForEvent(host, 'word_options');
    const hostRound = waitForEvent(host, 'round_start');
    const guestRound = waitForEvent(guest, 'round_start');
    const hostStartResponse = await emitAck(host, 'start_game', {});
    expect(hostStartResponse.ok).toBe(true);
    await Promise.all([hostOptions, hostRound, guestRound]);

    const startedResponse = await emitAck(third, 'join_room', {
      roomId: room.roomId,
      playerName: 'Late',
    });
    expect(startedResponse).toMatchObject({
      ok: false,
      error: { code: 'GAME_STARTED' },
    });
  });

  it('requires at least two players before starting a game', async () => {
    const host = await connectSocket();
    const room = await createRoom(host, 'Solo Host');

    const response = await emitAck(host, 'start_game', {});
    expect(response).toMatchObject({
      ok: false,
      error: { code: 'NOT_ENOUGH_PLAYERS' },
    });
    expect(room.room.players).toHaveLength(1);
  });

  it('runs a complete game with drawing, chat, guesses, scoring, and game over', async () => {
    const host = await connectSocket();
    const guest = await connectSocket();
    const room = await createRoom(host, 'Host', {
      rounds: 2,
      drawTime: 15,
      wordCount: 1,
      hints: 0,
    });
    await joinRoom(guest, room.roomId, 'Guest');

    const firstRound = await startGame(host, guest);
    expect(firstRound.round).toBe(1);
    expect(firstRound.wordOptions).toHaveLength(1);
    const firstWord = firstRound.wordOptions[0];
    expect(firstWord).toBeDefined();

    const hostDrawerWord = waitForEvent<{ word: string }>(
      host,
      'drawer_word',
    );
    const guestWordChosen = waitForEvent(guest, 'word_chosen');
    const chooseFirstWord = await emitAck(host, 'word_chosen', {
      word: firstWord,
    });
    expect(chooseFirstWord.ok).toBe(true);
    await Promise.all([hostDrawerWord, guestWordChosen]);

    const guestDrawData = waitForEventSequence<{
      action: 'start' | 'move' | 'end';
      strokeId: string;
    }>(guest, 'draw_data', 3);
    await emitAck(host, 'draw_start', {
      x: 0.1,
      y: 0.2,
      color: '#ff0000',
      size: 8,
      strokeId: 'stroke-one',
    });
    await emitAck(host, 'draw_move', {
      x: 0.4,
      y: 0.6,
      strokeId: 'stroke-one',
    });
    await emitAck(host, 'draw_end', { strokeId: 'stroke-one' });
    const drawData = await guestDrawData;
    expect(drawData.map((entry) => entry.action)).toEqual([
      'start',
      'move',
      'end',
    ]);

    const guestClear = waitForEvent(guest, 'canvas_clear');
    await emitAck(host, 'canvas_clear', {});
    await guestClear;

    const guestRedoData = waitForEventSequence(guest, 'draw_data', 3);
    await emitAck(host, 'draw_start', {
      x: 0.2,
      y: 0.3,
      color: '#00ff00',
      size: 5,
      strokeId: 'stroke-two',
    });
    await emitAck(host, 'draw_move', {
      x: 0.5,
      y: 0.7,
      strokeId: 'stroke-two',
    });
    await emitAck(host, 'draw_end', { strokeId: 'stroke-two' });
    await guestRedoData;

    const guestUndo = waitForEvent(guest, 'draw_undo');
    await emitAck(host, 'draw_undo', {});
    await guestUndo;

    const guestCanvasState = waitForEvent<{ actions: unknown[] }>(
      guest,
      'canvas_state',
    );
    await emitAck(guest, 'get_canvas_state', {});
    expect((await guestCanvasState).actions).toEqual([]);

    const hostChat = waitForEvent<{ text: string; type: string }>(
      host,
      'chat_message',
    );
    await emitAck(guest, 'chat', { text: '  Hello   everyone  ' });
    expect(await hostChat).toMatchObject({
      text: 'Hello everyone',
      type: 'chat',
    });

    const guestWrongResult = waitForEvent<{ correct: boolean }>(
      guest,
      'guess_result',
    );
    const hostWrongGuess = waitForEvent<{ text: string; type: string }>(
      host,
      'chat_message',
    );
    await emitAck(guest, 'guess', { text: 'wrong' });
    expect(await guestWrongResult).toMatchObject({ correct: false });
    expect(await hostWrongGuess).toMatchObject({
      text: 'wrong',
      type: 'guess',
    });

    const guestCorrectResult = waitForEvent<{
      correct: boolean;
      points: number;
    }>(guest, 'guess_result');
    const firstRoundEnd = waitForEvent<{ reason: string; word: string }>(
      host,
      'round_end',
    );
    const secondRoundStart = waitForEvent<{ round: number }>(
      host,
      'round_start',
    );
    const guestWordOptions = waitForEvent<{ wordOptions: string[] }>(
      guest,
      'word_options',
    );
    await emitAck(guest, 'guess', { text: `  ${firstWord?.toUpperCase()}  ` });

    const correctResult = await guestCorrectResult;
    expect(correctResult.correct).toBe(true);
    expect(correctResult.points).toBeGreaterThan(0);
    expect(await firstRoundEnd).toMatchObject({
      reason: 'everyone-guessed',
      word: firstWord,
    });
    expect((await secondRoundStart).round).toBe(2);
    const secondRoundOptions = await guestWordOptions;
    expect(secondRoundOptions.wordOptions).toHaveLength(1);
    const secondWord = secondRoundOptions.wordOptions[0];
    expect(secondWord).toBeDefined();

    const guestDrawerWord = waitForEvent<{ word: string }>(
      guest,
      'drawer_word',
    );
    const hostWordChosen = waitForEvent(host, 'word_chosen');
    await emitAck(guest, 'word_chosen', { word: secondWord });
    await Promise.all([guestDrawerWord, hostWordChosen]);

    const hostCorrectResult = waitForEvent<{
      correct: boolean;
      points: number;
    }>(host, 'guess_result');
    const finalRoundEnd = waitForEvent(host, 'round_end');
    const gameOver = waitForEvent<{
      winner: { playerId: string; score: number } | null;
      leaderboard: Array<{ playerId: string; score: number }>;
    }>(host, 'game_over');
    await emitAck(host, 'guess', { text: secondWord ?? '' });

    expect(await hostCorrectResult).toMatchObject({
      correct: true,
      points: expect.any(Number),
    });
    await finalRoundEnd;
    const finalState = await gameOver;
    expect(finalState.winner).not.toBeNull();
    expect(finalState.leaderboard).toHaveLength(2);
    expect(finalState.leaderboard.map((entry) => entry.score)).toEqual(
      expect.arrayContaining([correctResult.points, finalState.winner?.score]),
    );
  });

  it('restores a player session, game state, and drawing after a transport disconnect', async () => {
    const host = await connectSocket();
    const guest = await connectSocket();
    const hostRoom = await createRoom(host, 'Host', {
      drawTime: 30,
      wordCount: 1,
      hints: 0,
    });
    const guestRoom = await joinRoom(guest, hostRoom.roomId, 'Guest');

    const round = await startGame(host, guest);
    const word = round.wordOptions[0];
    if (!word) {
      throw new Error('The game did not provide a word option.');
    }

    await emitAck(host, 'word_chosen', { word });
    await emitAck(host, 'draw_start', {
      x: 0.1,
      y: 0.2,
      color: '#ff0000',
      size: 8,
      strokeId: 'resume-stroke',
    });
    await emitAck(host, 'draw_move', {
      x: 0.4,
      y: 0.6,
      strokeId: 'resume-stroke',
    });
    await emitAck(host, 'draw_end', { strokeId: 'resume-stroke' });

    const disconnected = waitForEvent<string>(guest, 'disconnect');
    guest.io.engine.close();
    await disconnected;

    const restoredSocket = createSocket({ resumeToken: guestRoom.resumeToken });
    const roomJoined = waitForEvent<RoomJoinedData>(restoredSocket, 'room_joined');
    const restoredState = waitForEvent<PublicGameState>(restoredSocket, 'game_state');
    const restoredCanvas = waitForEvent<{ actions: unknown[] }>(
      restoredSocket,
      'canvas_state',
    );
    const connected = new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(new Error('Restored socket connection timed out.')),
        2_000,
      );
      restoredSocket.once('connect', () => {
        clearTimeout(timeout);
        resolve();
      });
      restoredSocket.once('connect_error', (error) => {
        clearTimeout(timeout);
        reject(error);
      });
    });
    restoredSocket.connect();

    const [restoredRoom, gameState, canvasState] = await Promise.all([
      roomJoined,
      restoredState,
      restoredCanvas,
      connected,
    ]);

    expect(restoredRoom.playerId).toBe(guestRoom.playerId);
    expect(restoredRoom.resumeToken).not.toBe(guestRoom.resumeToken);
    expect(restoredRoom.room.players).toHaveLength(2);
    expect(gameState.phase).toBe('drawing');
    expect(canvasState.actions).toHaveLength(3);
  });

  it('promotes a host and starts a game after the original host disconnects', async () => {
    const host = await connectSocket();
    const guest = await connectSocket();
    const third = await connectSocket();
    const room = await createRoom(host, 'Host', {
      maxPlayers: 3,
      rounds: 2,
      drawTime: 15,
      wordCount: 1,
      hints: 0,
    });
    const guestData = await joinRoom(guest, room.roomId, 'Guest');
    await joinRoom(third, room.roomId, 'Third');

    const roomState = waitForEvent<{ hostId: string }>(guest, 'room_state');
    const playerLeft = waitForEvent<{ playerId: string }>(
      guest,
      'player_left',
    );
    host.disconnect();

    expect(await playerLeft).toMatchObject({ playerId: room.playerId });
    expect(await roomState).toMatchObject({ hostId: guestData.playerId });

    const guestOptions = waitForEvent(guest, 'word_options');
    const guestRound = waitForEvent(guest, 'round_start');
    const response = await emitAck(guest, 'start_game', {});
    expect(response.ok).toBe(true);
    await Promise.all([guestOptions, guestRound]);
  });

  it('moves drawing turn to the next player when the drawer disconnects', async () => {
    const host = await connectSocket();
    const guest = await connectSocket();
    const third = await connectSocket();
    const room = await createRoom(host, 'Host', {
      rounds: 2,
      drawTime: 15,
      wordCount: 1,
      hints: 0,
    });
    const guestData = await joinRoom(guest, room.roomId, 'Guest');
    await joinRoom(third, room.roomId, 'Third');

    await startGame(host, guest);
    const guestRound = waitForEvent<{ drawerId: string }>(
      guest,
      'round_start',
    );
    const guestOptions = waitForEvent(guest, 'word_options');
    host.disconnect();

    const nextRound = await guestRound;
    expect(nextRound.drawerId).toBe(guestData.playerId);
    await guestOptions;
  });
});
