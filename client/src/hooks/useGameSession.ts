import { useCallback, useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import { createGameSocket, SERVER_URL } from '../services/socket';
import type {
  AckResponse,
  ChatMessage,
  ClientToServerEvents,
  DrawingAction,
  GameOverData,
  PlayerAvatarId,
  PlayerReport,
  PublicGameState,
  PublicRoom,
  ReportReason,
  RoomSettings,
  RoomData,
  RoundEndData,
  ServerToClientEvents,
  SpectatorJoinedData,
  VoteKickState,
} from '../types/game';

type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
type ConnectionState = 'connecting' | 'connected' | 'reconnecting' | 'offline';
const RESUME_TOKEN_KEY = 'doodle-resume-token';

function readAcknowledgement<T>(
  response: AckResponse<T>,
): T | undefined {
  if (!response.ok) {
    throw new Error(response.error?.message ?? 'The request failed.');
  }
  return response.data;
}

function createMessage(
  message: Omit<ChatMessage, 'id'>,
): ChatMessage {
  return { ...message, id: crypto.randomUUID() };
}

function saveResumeToken(socket: GameSocket, token: string): void {
  socket.auth = { resumeToken: token };
  try {
    window.sessionStorage.setItem(RESUME_TOKEN_KEY, token);
  } catch (error) {
    console.warn('[client] Could not save the reconnect token to session storage.', error);
  }
}

function clearResumeToken(socket: GameSocket | null): void {
  if (socket) {
    socket.auth = {};
  }
  try {
    window.sessionStorage.removeItem(RESUME_TOKEN_KEY);
  } catch (error) {
    console.warn('[client] Could not clear the reconnect token from session storage.', error);
  }
}

export function useGameSession() {
  const socketRef = useRef<GameSocket | null>(null);
  const settingsRef = useRef<RoomSettings | null>(null);
  const [connection, setConnection] = useState<ConnectionState>('connecting');
  const [room, setRoom] = useState<RoomData | null>(null);
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [isSpectator, setIsSpectator] = useState(false);
  const [gameState, setGameState] = useState<PublicGameState | null>(null);
  const [wordOptions, setWordOptions] = useState<string[]>([]);
  const [secretWord, setSecretWord] = useState<string | null>(null);
  const [roundEnd, setRoundEnd] = useState<RoundEndData | null>(null);
  const [gameOver, setGameOver] = useState<GameOverData | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [drawingActions, setDrawingActions] = useState<DrawingAction[]>([]);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [reports, setReports] = useState<PlayerReport[]>([]);
  const [voteKickStates, setVoteKickStates] = useState<VoteKickState[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    settingsRef.current = room?.settings ?? null;
  }, [room]);

  useEffect(() => {
    const socket = createGameSocket();
    socketRef.current = socket;

    socket.on('connect', () => setConnection('connected'));
    socket.on('disconnect', () => setConnection('reconnecting'));
    socket.on('connect_error', () => setConnection('offline'));
    socket.on('error', (payload) => setError(payload.message));
    socket.on('resume_rejected', () => {
      clearResumeToken(socket);
      setRoom(null);
      setPlayerId(null);
      setIsSpectator(false);
      setGameState(null);
      setWordOptions([]);
      setSecretWord(null);
      setRoundEnd(null);
      setGameOver(null);
      setDrawingActions([]);
      setError('Your previous room session expired. Join or create a room again.');
    });
    socket.on('room_joined', (payload) => {
      saveResumeToken(socket, payload.resumeToken);
      setRoom(payload.room);
      setPlayerId(payload.playerId);
      setIsSpectator(false);
      setError(null);
      setGameState(null);
      setWordOptions([]);
      setSecretWord(null);
      setRoundEnd(null);
      setGameOver(null);
      setMessages([]);
      setDrawingActions([]);
      setReports([]);
      setVoteKickStates([]);
    });
    socket.on('spectator_joined', (payload: SpectatorJoinedData) => {
      setRoom(payload.room);
      setPlayerId(null);
      setIsSpectator(true);
      setError(null);
      setGameState(null);
      setWordOptions([]);
      setSecretWord(null);
      setRoundEnd(null);
      setGameOver(null);
      setMessages([]);
      setDrawingActions([]);
      setReports([]);
      setVoteKickStates([]);
    });
    socket.on('player_joined', (payload) => {
      setRoom((current) =>
        current ? { ...current, players: payload.players } : current,
      );
    });
    socket.on('player_left', (payload) => {
      setRoom((current) =>
        current ? { ...current, players: payload.players } : current,
      );
      setMessages((current) => [
        ...current,
        createMessage({
          kind: 'system',
          text: 'A player left the room.',
        }),
      ]);
    });
    socket.on('room_state', (payload) => setRoom(payload));
    socket.on('reports_updated', setReports);
    socket.on('vote_kick_states', setVoteKickStates);
    socket.on('removed_from_room', (payload) => {
      clearResumeToken(socket);
      setRoom(null);
      setPlayerId(null);
      setIsSpectator(false);
      setGameState(null);
      setWordOptions([]);
      setSecretWord(null);
      setRoundEnd(null);
      setGameOver(null);
      setMessages([]);
      setDrawingActions([]);
      setRemainingSeconds(null);
      setReports([]);
      setVoteKickStates([]);
      setError(payload.message);
      window.history.replaceState({}, '', window.location.pathname);
    });
    socket.on('game_state', (payload) => {
      setGameState(payload);
      setRemainingSeconds(
        payload.phase === 'drawing' ? payload.remainingSeconds : null,
      );
      setRoom((current) =>
        current ? { ...current, players: payload.scores } : current,
      );
    });
    socket.on('round_start', () => {
      setWordOptions([]);
      setSecretWord(null);
      setRoundEnd(null);
      setGameOver(null);
      setRemainingSeconds(null);
      setDrawingActions([]);
    });
    socket.on('word_options', (payload) => setWordOptions(payload.wordOptions));
    socket.on('drawer_word', (payload) => setSecretWord(payload.word));
    socket.on('word_chosen', () => {
      setWordOptions([]);
      setRemainingSeconds(settingsRef.current?.drawTime ?? 80);
    });
    socket.on('round_end', (payload) => {
      setRoundEnd(payload);
      setSecretWord(null);
      setRemainingSeconds(null);
    });
    socket.on('game_over', (payload) => setGameOver(payload));
    socket.on('chat_message', (payload) => {
      setMessages((current) => [
        ...current,
        createMessage({
          kind: payload.type,
          playerId: payload.playerId,
          playerName: payload.playerName,
          text: payload.text,
        }),
      ]);
    });
    socket.on('guess_result', (payload) => {
      setMessages((current) => [
        ...current,
        createMessage({
          kind: payload.correct ? 'correct' : 'system',
          playerId: payload.playerId,
          playerName: payload.playerName,
          text: payload.correct
            ? `${payload.playerName} guessed it!`
            : 'Not quite — try another guess.',
          points: payload.correct ? payload.points : undefined,
        }),
      ]);
    });
    socket.on('draw_data', (payload) => {
      let action: DrawingAction | null = null;
      if (
        payload.action === 'start' &&
        payload.x !== undefined &&
        payload.y !== undefined &&
        payload.color !== undefined &&
        payload.size !== undefined
      ) {
        action = {
          action: 'start',
          strokeId: payload.strokeId,
          playerId: payload.playerId,
          x: payload.x,
          y: payload.y,
          color: payload.color,
          size: payload.size,
        };
      } else if (
        payload.action === 'move' &&
        payload.x !== undefined &&
        payload.y !== undefined
      ) {
        action = {
          action: 'move',
          strokeId: payload.strokeId,
          playerId: payload.playerId,
          x: payload.x,
          y: payload.y,
        };
      } else if (payload.action === 'end') {
        action = {
          action: 'end',
          strokeId: payload.strokeId,
          playerId: payload.playerId,
        };
      }

      if (action) {
        setDrawingActions((current) => [...current, action]);
      }
    });
    socket.on('canvas_clear', () => setDrawingActions([]));
    socket.on('draw_undo', (payload) => {
      setDrawingActions((current) =>
        current.filter((action) => action.strokeId !== payload.strokeId),
      );
    });
    socket.on('canvas_state', (payload) =>
      setDrawingActions(payload.actions),
    );

    socket.connect();
    return () => {
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (remainingSeconds === null || remainingSeconds <= 0) return;
    const timerId = window.setTimeout(() => {
      setRemainingSeconds((current) =>
        current === null ? null : Math.max(0, current - 1),
      );
    }, 1_000);
    return () => window.clearTimeout(timerId);
  }, [remainingSeconds]);

  const requireSocket = useCallback((): GameSocket => {
    const socket = socketRef.current;
    if (!socket?.connected) {
      throw new Error('You are offline. Reconnecting to the game server…');
    }
    return socket;
  }, []);

  const createRoom = useCallback(
    async (
      hostName: string,
      avatarId: PlayerAvatarId,
      settings: Partial<RoomSettings>,
    ) => {
      const socket = requireSocket();
      const response = await socket
        .timeout(10_000)
        .emitWithAck('create_room', { hostName, avatarId, settings });
      const data = readAcknowledgement(response);
      if (!data) throw new Error('The server did not return the new room.');
      return data;
    },
    [requireSocket],
  );

  const joinRoom = useCallback(
    async (
      roomId: string,
      playerName: string,
      avatarId: PlayerAvatarId,
    ) => {
      const socket = requireSocket();
      const response = await socket
        .timeout(10_000)
        .emitWithAck('join_room', { roomId, playerName, avatarId });
      const data = readAcknowledgement(response);
      if (!data) throw new Error('The server did not return the joined room.');
      return data;
    },
    [requireSocket],
  );

  const spectateRoom = useCallback(
    async (roomId: string) => {
      const socket = requireSocket();
      const response = await socket
        .timeout(10_000)
        .emitWithAck('spectate_room', { roomId });
      const data = readAcknowledgement(response);
      if (!data) throw new Error('The server did not start spectator mode.');
    },
    [requireSocket],
  );

  const startGame = useCallback(async () => {
    const socket = requireSocket();
    const response = await socket
      .timeout(10_000)
      .emitWithAck('start_game', {});
    readAcknowledgement(response);
  }, [requireSocket]);

  const openVsScreen = useCallback(async () => {
    const socket = requireSocket();
    const response = await socket
      .timeout(10_000)
      .emitWithAck('open_vs_screen', {});
    readAcknowledgement(response);
  }, [requireSocket]);

  const closeVsScreen = useCallback(async () => {
    const socket = requireSocket();
    const response = await socket
      .timeout(10_000)
      .emitWithAck('close_vs_screen', {});
    readAcknowledgement(response);
  }, [requireSocket]);

  const kickPlayer = useCallback(
    async (targetPlayerId: string) => {
      const socket = requireSocket();
      const response = await socket
        .timeout(10_000)
        .emitWithAck('kick_player', { targetPlayerId });
      readAcknowledgement(response);
    },
    [requireSocket],
  );

  const banPlayer = useCallback(
    async (targetPlayerId: string) => {
      const socket = requireSocket();
      const response = await socket
        .timeout(10_000)
        .emitWithAck('ban_player', { targetPlayerId });
      readAcknowledgement(response);
    },
    [requireSocket],
  );

  const reportPlayer = useCallback(
    async (targetPlayerId: string, reason: ReportReason) => {
      const socket = requireSocket();
      const response = await socket
        .timeout(10_000)
        .emitWithAck('report_player', { targetPlayerId, reason });
      readAcknowledgement(response);
    },
    [requireSocket],
  );

  const getRoomReports = useCallback(async (): Promise<PlayerReport[]> => {
    const socket = requireSocket();
    const response = await socket
      .timeout(10_000)
      .emitWithAck('get_room_reports', {});
    return readAcknowledgement(response) ?? [];
  }, [requireSocket]);

  const voteKickPlayer = useCallback(
    async (targetPlayerId: string) => {
      const socket = requireSocket();
      const response = await socket
        .timeout(10_000)
        .emitWithAck('vote_kick_player', { targetPlayerId });
      return readAcknowledgement(response);
    },
    [requireSocket],
  );

  const chooseWord = useCallback(
    async (word: string) => {
      const socket = requireSocket();
      const response = await socket
        .timeout(10_000)
        .emitWithAck('word_chosen', { word });
      readAcknowledgement(response);
    },
    [requireSocket],
  );

  const sendGuess = useCallback(
    async (text: string) => {
      const socket = requireSocket();
      const response = await socket
        .timeout(10_000)
        .emitWithAck('guess', { text });
      readAcknowledgement(response);
    },
    [requireSocket],
  );

  const sendChat = useCallback(
    async (text: string) => {
      const socket = requireSocket();
      const response = await socket
        .timeout(10_000)
        .emitWithAck('chat', { text });
      readAcknowledgement(response);
    },
    [requireSocket],
  );

  const sendDrawStart = useCallback(
    (payload: {
      x: number;
      y: number;
      color: string;
      size: number;
      strokeId: string;
    }) => socketRef.current?.emit('draw_start', payload),
    [],
  );

  const sendDrawMove = useCallback(
    (payload: { x: number; y: number; strokeId: string }) =>
      socketRef.current?.emit('draw_move', payload),
    [],
  );

  const sendDrawEnd = useCallback(
    (strokeId: string) =>
      socketRef.current?.emit('draw_end', { strokeId }),
    [],
  );

  const clearCanvas = useCallback(
    () => socketRef.current?.emit('canvas_clear', {}),
    [],
  );

  const undoStroke = useCallback(
    () => socketRef.current?.emit('draw_undo', {}),
    [],
  );

  const requestCanvasState = useCallback(
    () => socketRef.current?.emit('get_canvas_state', {}),
    [],
  );

  const getPublicRooms = useCallback(async (): Promise<PublicRoom[]> => {
    const response = await fetch(`${SERVER_URL}/api/rooms`);
    if (!response.ok) {
      throw new Error('Could not load open rooms. Please try again.');
    }
    const data = (await response.json()) as { rooms?: PublicRoom[] };
    return data.rooms ?? [];
  }, []);

  const leaveRoom = useCallback(() => {
    const socket = socketRef.current;
    clearResumeToken(socket);
    socket?.disconnect();
    setRoom(null);
    setPlayerId(null);
    setIsSpectator(false);
    setGameState(null);
    setWordOptions([]);
    setSecretWord(null);
    setRoundEnd(null);
    setGameOver(null);
    setMessages([]);
    setDrawingActions([]);
    setRemainingSeconds(null);
    setReports([]);
    setVoteKickStates([]);
    setError(null);
    window.history.replaceState({}, '', window.location.pathname);
    window.setTimeout(() => socket?.connect(), 250);
  }, []);

  const clearError = useCallback(() => setError(null), []);

  return {
    connection,
    room,
    playerId,
    isSpectator,
    gameState,
    wordOptions,
    secretWord,
    roundEnd,
    gameOver,
    messages,
    drawingActions,
    remainingSeconds,
    reports,
    voteKickStates,
    error,
    clearError,
    createRoom,
    joinRoom,
    spectateRoom,
    startGame,
    openVsScreen,
    closeVsScreen,
    kickPlayer,
    banPlayer,
    reportPlayer,
    getRoomReports,
    voteKickPlayer,
    chooseWord,
    sendGuess,
    sendChat,
    sendDrawStart,
    sendDrawMove,
    sendDrawEnd,
    clearCanvas,
    undoStroke,
    requestCanvasState,
    getPublicRooms,
    leaveRoom,
  };
}
