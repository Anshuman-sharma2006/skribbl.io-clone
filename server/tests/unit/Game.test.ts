import { describe, expect, it } from 'vitest';
import { Game } from '../../src/models/Game.js';
import { Player } from '../../src/models/Player.js';
import type { RoomSettings } from '../../src/types/domain.js';

function settings(overrides: Partial<RoomSettings> = {}): RoomSettings {
  return {
    maxPlayers: 8,
    rounds: 2,
    drawTime: 80,
    wordCount: 3,
    hints: 2,
    wordMode: 'normal',
    isPrivate: false,
    allowSpectators: false,
    ...overrides,
  };
}

function player(id: string, name: string): Player {
  return new Player({
    id,
    name,
    socketId: `socket-${id}`,
    isHost: id === 'a',
  });
}

describe('Game', () => {
  it('starts a round and lets the drawer choose a valid word', () => {
    const game = new Game(settings(), ['a', 'b']);
    game.start();
    game.setWordOptions(['cat', 'dog']);

    game.chooseWord('cat');

    expect(game.phase).toBe('drawing');
    expect(game.drawerId).toBe('a');
    expect(game.word).toBe('cat');
    expect(game.hint).toBe('_ _ _');
  });

  it('awards a guess once and prevents duplicate guesses', () => {
    const game = new Game(settings(), ['a', 'b']);
    const guesser = player('b', 'Guess');
    game.start();
    game.setWordOptions(['cat']);
    game.chooseWord('cat');

    const firstPoints = game.awardGuess(guesser);
    const secondPoints = game.awardGuess(guesser);

    expect(firstPoints).toBeGreaterThan(0);
    expect(secondPoints).toBeNull();
    expect(guesser.score).toBe(firstPoints);
    expect(guesser.hasGuessed).toBe(true);
  });

  it('moves through rounds and finishes after the configured round count', () => {
    const game = new Game(settings({ rounds: 2 }), ['a', 'b']);
    const players = [player('a', 'A'), player('b', 'B')];
    game.start();
    game.setWordOptions(['cat']);
    game.chooseWord('cat');
    game.endRound();

    expect(game.prepareNextRound(players)).toBe(true);
    expect(game.round).toBe(2);
    expect(game.drawerId).toBe('b');

    game.setWordOptions(['dog']);
    game.chooseWord('dog');
    game.endRound();

    expect(game.prepareNextRound(players)).toBe(false);
    expect(game.phase).toBe('game_over');
  });

  it('normalizes guesses and rejects words outside the drawer options', () => {
    const game = new Game(settings(), ['a', 'b']);
    game.start();
    game.setWordOptions(['cat', 'dog']);
    expect(() => game.chooseWord('horse')).toThrow(
      'Choose one of the available words.',
    );
    game.chooseWord('cat');
    expect(game.isCorrectGuess('  CAT  ')).toBe(true);
  });

  it('reveals one letter for normal mode and two for combination mode', () => {
    const normal = new Game(settings({ hints: 2 }), ['a', 'b']);
    normal.start();
    normal.setWordOptions(['cat']);
    normal.chooseWord('cat');
    normal.revealHint();
    expect(normal.hint.split(' ').filter((part) => part !== '_')).toHaveLength(1);

    const combination = new Game(
      settings({ hints: 2, wordMode: 'combination' }),
      ['a', 'b'],
    );
    combination.start();
    combination.setWordOptions(['cat']);
    combination.chooseWord('cat');
    combination.revealHint();
    expect(
      combination.hint.split(' ').filter((part) => part !== '_'),
    ).toHaveLength(2);
  });

  it('does not reveal letters in hidden word mode', () => {
    const game = new Game(
      settings({ hints: 2, wordMode: 'hidden' }),
      ['a', 'b'],
    );
    game.start();
    game.setWordOptions(['cat']);
    game.chooseWord('cat');
    game.revealHint();

    expect(game.hint).toBe('_ _ _');
  });
});
