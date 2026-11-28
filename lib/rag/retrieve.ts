import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import {
  cosineSimilarity,
  embedText,
  keywordScore,
  type EmbeddingChunk,
  type EmbeddingIndex,
} from "./embeddings";

export type RetrievalResult = EmbeddingChunk & {
  score: number;
  keyword: number;
  semantic: number;
};

let indexPromise: Promise<EmbeddingIndex> | undefined;

async function loadIndex(): Promise<EmbeddingIndex> {
  if (!indexPromise) {
    indexPromise = readFile(resolve(process.cwd(), "lib/rag/embeddings.json"), "utf8")
      .then((value) => JSON.parse(value) as EmbeddingIndex)
      .catch((error) => {
        indexPromise = undefined;
        throw new Error(
          `RAG index is missing. Run pnpm rag:build before using resort search. ${String(error)}`,
        );
      });
  }

  return indexPromise;
}

export function rankChunks(
  query: string,
  chunks: EmbeddingChunk[],
  dimension: number,
  limit = 4,
): RetrievalResult[] {
  const queryVector = embedText(query, dimension);
  const scored = chunks.map((chunk) => {
    const semantic = Math.max(0, cosineSimilarity(queryVector, chunk.vector));
    const keyword = keywordScore(query, `${chunk.heading} ${chunk.text}`);
    const score = keyword > 0 ? semantic * 0.5 + keyword * 0.5 : semantic;
    return { ...chunk, score, keyword, semantic };
  });

  return scored
    .filter((chunk) => chunk.keyword > 0 || chunk.semantic >= 0.2)
    .sort((left, right) => right.score - left.score)
    .slice(0, limit);
}

export async function retrieveResortInfo(
  query: string,
  limit = 4,
): Promise<{
  found: boolean;
  query: string;
  chunks: Array<Pick<RetrievalResult, "id" | "source" | "heading" | "text" | "score">>;
  text: string;
}> {
  const index = await loadIndex();
  const results = rankChunks(query, index.chunks, index.dimension, limit);
  const chunks = results.map(({ id, source, heading, text, score }) => ({
    id,
    source,
    heading,
    text,
    score: Number(score.toFixed(4)),
  }));

  return {
    found: chunks.length > 0,
    query,
    chunks,
    text: chunks
      .map((chunk, index) => `[${index + 1}] ${chunk.heading}\n${chunk.text}`)
      .join("\n\n"),
  };
}
