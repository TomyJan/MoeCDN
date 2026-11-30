import type { Digest, HashAlgorithm } from './types.ts';

export type FileHashes = Partial<Record<HashAlgorithm, Digest>>;
type HashShard = Record<string, FileHashes>;

const loadedShards = new Map<string, Promise<HashShard>>();

export function hashShardName(filePath: string) {
  const separator = filePath.lastIndexOf('/');
  if (separator < 0) return 'root.json';

  const directory = filePath.slice(0, separator);
  let hash = 14695981039346656037n;
  for (const byte of new TextEncoder().encode(directory)) {
    hash ^= BigInt(byte);
    hash = BigInt.asUintN(64, hash * 1099511628211n);
  }
  return `dir-${hash.toString(16).padStart(16, '0')}.json`;
}

export async function loadFileHashes(filePath: string): Promise<FileHashes> {
  const shardName = hashShardName(filePath);
  let shard = loadedShards.get(shardName);
  if (!shard) {
    shard = fetch(`/_moecdn/hashes/${shardName}`)
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return (await response.json()) as HashShard;
      })
      .catch((error: unknown) => {
        loadedShards.delete(shardName);
        throw error;
      });
    loadedShards.set(shardName, shard);
  }

  const hashes = (await shard)[filePath];
  if (!hashes) throw new Error(`Missing hash entry: ${filePath}`);
  return hashes;
}
