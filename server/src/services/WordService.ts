import wordsData from '../data/words.json' with { type: 'json' };

type WordData = Record<string, string[]>;

export class WordService {
  private readonly wordData: WordData;

  constructor(wordData: WordData = wordsData) {
    this.wordData = wordData;
  }

  getOptions(count = 3, category?: string): string[] {
    const categories =
      category && this.wordData[category]
        ? [this.wordData[category] ?? []]
        : Object.values(this.wordData);
    const pool = [...new Set(categories.flat())];

    for (let index = pool.length - 1; index > 0; index -= 1) {
      const randomIndex = Math.floor(Math.random() * (index + 1));
      const current = pool[index];
      const random = pool[randomIndex];
      if (current !== undefined && random !== undefined) {
        [pool[index], pool[randomIndex]] = [random, current];
      }
    }

    return pool.slice(0, Math.max(1, count));
  }
}
