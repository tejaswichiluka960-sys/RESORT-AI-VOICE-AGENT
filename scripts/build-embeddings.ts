import { readdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import {
  EMBEDDING_DIMENSION,
  embedText,
  type EmbeddingChunk,
  type EmbeddingIndex,
} from "../lib/rag/embeddings";

type MarkdownDocument = {
  source: string;
  text: string;
};

async function readMarkdownDocuments(directory: string): Promise<MarkdownDocument[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const documents: MarkdownDocument[] = [];

  for (const entry of entries) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) {
      documents.push(...(await readMarkdownDocuments(path)));
    } else if (entry.isFile() && entry.name.endsWith(".md") && entry.name !== "README.md") {
      documents.push({ source: entry.name, text: await readFile(path, "utf8") });
    }
  }

  return documents;
}

function chunkMarkdown(document: MarkdownDocument): EmbeddingChunk[] {
  const lines = document.text.split(/\r?\n/);
  const chunks: EmbeddingChunk[] = [];
  let heading = "General resort information";
  let body: string[] = [];
  let chunkNumber = 0;

  const flush = () => {
    const text = body.join(" ").replace(/\s+/g, " ").trim();
    if (!text) return;
    chunkNumber += 1;
    chunks.push({
      id: `${document.source.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-${chunkNumber}`,
      source: document.source,
      heading,
      text,
      vector: embedText(`${heading}\n${text}`),
    });
    body = [];
  };

  for (const line of lines) {
    const headingMatch = line.match(/^#{1,6}\s+(.+)$/);
    if (headingMatch) {
      flush();
      heading = headingMatch[1].trim();
    } else if (line.trim()) {
      body.push(line.trim().replace(/^[-*]\s+/, ""));
    }
  }
  flush();
  return chunks;
}

async function build(): Promise<void> {
  const contentDirectory = resolve(process.cwd(), "content");
  const documents = await readMarkdownDocuments(contentDirectory);
  const chunks = documents.flatMap(chunkMarkdown);
  const index: EmbeddingIndex = {
    version: 1,
    dimension: EMBEDDING_DIMENSION,
    generatedAt: new Date().toISOString(),
    chunks,
  };

  await writeFile(
    resolve(process.cwd(), "lib/rag/embeddings.json"),
    `${JSON.stringify(index, null, 2)}\n`,
    "utf8",
  );
  console.log(`Built ${chunks.length} chunks from ${documents.length} Markdown documents.`);
}

build().catch((error: unknown) => {
  console.error("Embedding build failed:", error);
  process.exitCode = 1;
});
