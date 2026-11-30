export type HashAlgorithm = 'sha256' | 'sha384' | 'sha512';
export type Digest = { hex: string; b64: string };
export interface Entry {
  name: string;
  path: string;
  parent: string;
  dir: boolean;
  size: number | null;
  modifiedAt: string;
  icon?: string;
  iconLight?: string;
  hashes?: Partial<Record<HashAlgorithm, Digest>>;
}
export type ManifestEntry = Omit<Entry, 'hashes'>;
export interface DirectoryManifest {
  path: string;
  entries: ManifestEntry[];
  readmes: ManifestEntry[];
  revision: string;
  searchIndexUrl: string;
}
export interface SearchIndex {
  entries: ManifestEntry[];
}
export interface Catalog {
  entries: Entry[];
  readmes?: Record<string, Entry[]>;
  revision: string;
  builtAt: string;
}
export type Language = 'zh-CN' | 'en';
export type Theme = 'system' | 'light' | 'dark';
export type Sort =
  'name' | 'name-desc' | 'date' | 'date-asc' | 'size' | 'size-asc';
