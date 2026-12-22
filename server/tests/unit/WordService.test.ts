import { describe, expect, it } from 'vitest';
import { WordService } from '../../src/services/WordService.js';

describe('WordService', () => {
  const wordData = {
    animals: ['cat', 'dog'],
    objects: ['chair', 'table'],
  };

  it('returns the requested number of unique options', () => {
    const service = new WordService(wordData);

    const options = service.getOptions(2);

    expect(options).toHaveLength(2);
    expect(new Set(options).size).toBe(2);
    expect(options.every((word) => ['cat', 'dog', 'chair', 'table'].includes(word))).toBe(
      true,
    );
  });

  it('limits options to the selected category', () => {
    const service = new WordService(wordData);

    const options = service.getOptions(5, 'animals');

    expect(options).toHaveLength(2);
    expect(options).toEqual(expect.arrayContaining(['cat', 'dog']));
  });
});
