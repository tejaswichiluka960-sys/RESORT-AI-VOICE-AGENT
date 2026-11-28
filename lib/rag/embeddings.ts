export const EMBEDDING_DIMENSION = 256;

export type EmbeddingChunk = {
  id: string;
  source: string;
  heading: string;
  text: string;
  vector: number[];
};

export type EmbeddingIndex = {
  version: 1;
  dimension: number;
  generatedAt: string;
  chunks: EmbeddingChunk[];
};

export function tokenize(value: string): string[] {
  return value
    .toLocaleLowerCase()
    .match(/[a-z0-9\u0900-\u097f\u0c00-\u0c7f]+/gu) ?? [];
}

function hashToken(token: string): number {
  let hash = 2166136261;
  for (let index = 0; index < token.length; index += 1) {
    hash ^= token.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function embedText(text: string, dimension = EMBEDDING_DIMENSION): number[] {
  const vector = Array.from({ length: dimension }, () => 0);
  const tokens = tokenize(text);

  for (const token of tokens) {
    const hash = hashToken(token);
    const index = hash % dimension;
    const sign = hash & 1 ? 1 : -1;
    vector[index] += sign;
  }

  const magnitude = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
  return magnitude === 0 ? vector : vector.map((value) => value / magnitude);
}

export function cosineSimilarity(left: number[], right: number[]): number {
  const length = Math.min(left.length, right.length);
  let dot = 0;
  let leftMagnitude = 0;
  let rightMagnitude = 0;

  for (let index = 0; index < length; index += 1) {
    dot += left[index] * right[index];
    leftMagnitude += left[index] * left[index];
    rightMagnitude += right[index] * right[index];
  }

  if (leftMagnitude === 0 || rightMagnitude === 0) return 0;
  return dot / Math.sqrt(leftMagnitude * rightMagnitude);
}

export function keywordScore(query: string, text: string): number {
  const queryTokens = new Set(tokenize(query));
  const textTokens = new Set(tokenize(text));

  if (queryTokens.size === 0) return 0;

  let matches = 0;
  for (const token of queryTokens) {
    if (textTokens.has(token)) matches += 1;
  }

  const overlap = matches / queryTokens.size;
  const phraseBoost = text.toLocaleLowerCase().includes(query.toLocaleLowerCase().trim())
    ? 0.25
    : 0;
  return Math.min(1, overlap + phraseBoost);
}
