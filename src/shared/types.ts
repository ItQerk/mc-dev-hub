export type Engine = 'paper' | 'purpur' | 'folia' | 'velocity' | 'bungeecord';

/** Server or proxy instance stored in instances.json. */
export interface Instance {
  id: string;
  /** Instance directory name */
  name: string;
  type: Engine;
  version: string;
  proxy: boolean;
  port: number;
  /** Manual path to Java */
  java: string;
  /** Automatic Java selection (enabled by default) */
  javaAuto?: boolean;
  xms: string;
  xmx: string;
  preset: 'aikar' | 'none';
  customFlags: string;
  debug: boolean;
  debugPort: number;
  pluginJar: string;
  autoDeploy: boolean;
  /** SHA-256 of the downloaded server.jar */
  jarSha256?: string;
  /** Whether the download was verified against a checksum published by the provider */
  jarVerified?: boolean;
  /** Build number of the installed engine jar, when known */
  build?: string;
  /** The previous jar kept as server.jar.bak after an engine update */
  /** Id of the sidebar group the instance belongs to */
  group?: string;
  /** For proxies: ids of the servers chosen the last time they were linked */
  linked?: string[];
  prev?: { version?: string; build?: string; sha256?: string; verified?: boolean };
}

export interface InstanceGroup {
  id: string;
  name: string;
  collapsed?: boolean;
}

export interface InstanceInfo extends Instance {
  running: boolean;
  /** Number of recorded errors attributed to the plugin under test */
  pluginErrors: number;
}

export interface AppSettings {
  lang?: string;
  autoUpdate: boolean;
  strictChecksums: boolean;
  /** Show engine logos (loaded from the projects' own servers) */
  engineLogos: boolean;
  /** Show plugin icons from Modrinth's CDN in the Plugins tab */
  pluginIcons: boolean;
  /** Sidebar groups, in display order */
  groups: InstanceGroup[];
  /** App version the "What's new" dialog was last shown for */
  lastSeenVersion?: string;
}

export interface ErrorEntry {
  id: string;
  time: string;
  instanceId: string;
  level: 'ERROR' | 'SEVERE' | 'FATAL';
  /** Name of the plugin the error was attributed to, if any */
  plugin: string | null;
  /** plugin = the plugin under test, other = another installed plugin, server = not attributed */
  source: 'plugin' | 'other' | 'server';
  message: string;
  lines: string[];
}

export interface Contributor {
  login: string;
  url: string;
  avatar: string;
  contributions: number;
}

export interface ContributorsResult {
  ok: boolean;
  list: Contributor[];
}

export interface EngineCheck {
  current: string | null;
  latest: string;
  /** Release channel reported by the provider (e.g. STABLE, BETA) */
  channel?: string;
  available: boolean;
  /** The installed build is not known (instance created by an older app version) */
  unknown: boolean;
  canRollback: boolean;
}

export interface JavaInfo {
  home: string;
  bin: string;
  major: number;
  jdk: boolean;
}

export interface BackupInfo {
  name: string;
  size: number;
  mtime: number;
}

export interface JarInfo {
  file: string;
  name: string | null;
  version: string | null;
  size: number;
  mtime: number;
  sha256: string;
}

export interface PluginStatus {
  state: 'none' | 'missing-build' | 'not-deployed' | 'up-to-date' | 'different';
  path: string;
  build: JarInfo | null;
  deployed: JarInfo | null;
}

export interface ModrinthHit {
  projectId: string;
  slug: string;
  title: string;
  description: string;
  author: string;
  downloads: number;
  license: string | null;
  url: string;
  iconUrl: string | null;
  categories: string[];
  follows: number;
  /** ISO date of the last change */
  updated: string;
}

export interface ModrinthSearch {
  hits: ModrinthHit[];
  total: number;
}

/** One file of an install plan: the requested plugin first, then its required dependencies. */
export interface PluginVersionRef {
  versionId: string;
  projectId: string;
  title: string;
  versionNumber: string;
  filename: string;
  size: number;
  required: boolean;
  iconUrl: string | null;
}

export interface InstallResult {
  file: string;
  how: 'present' | 'copied' | 'downloaded';
  /** Instance (or "cache") the file was copied from */
  from?: string;
}

export interface InstalledPlugin {
  file: string;
  name: string | null;
  version: string | null;
  size: number;
  match: { projectId: string; slug: string; title: string; versionId: string; versionNumber: string; iconUrl: string | null } | null;
  update: { versionId: string; versionNumber: string } | null;
  canRollback: boolean;
}

export interface FileEntry {
  name: string;
  dir: boolean;
  size: number;
  mtime: number;
}

export interface LangEntry {
  code: string;
  name: string;
}

export interface LangInfo {
  code: string;
  strings: Record<string, string>;
  list: LangEntry[];
}

export interface CreateOptions {
  /** Empty means: use "<Engine>-<version>" */
  name: string;
  type: Engine;
  version: string;
}

export type UpdateState =
  | { state: 'checking' | 'none' | 'dev' | 'verifying' }
  | { state: 'available' | 'ready'; version: string }
  | { state: 'downloading'; percent: number }
  | { state: 'error'; message: string; verify?: boolean };

/** Request/response contract of every ipcMain.handle channel: [arguments, result]. */
export interface InvokeMap {
  'lang:load': [[code?: string], LangInfo];
  'lang:new': [[code: string], string];
  'lang:folder': [[], void];
  versions: [[type: Engine], string[]];
  list: [[], InstanceInfo[]];
  create: [[options: CreateOptions], Instance];
  update: [[id: string, patch: Partial<Instance>], void];
  remove: [[id: string], void];
  'java:list': [[force?: boolean], JavaInfo[]];
  'java:install': [[major: number], string];
  'java:needed': [[id: string], number];
  start: [[id: string], void];
  stop: [[id: string], void];
  restart: [[id: string], void];
  cmd: [[id: string, command: string], void];
  getlog: [[id: string], string];
  deploy: [[id: string], void];
  pickjar: [[], string | null];
  ls: [[id: string, rel: string], FileEntry[]];
  read: [[id: string, rel: string], string];
  write: [[id: string, rel: string, text: string], void];
  rm: [[id: string, rel: string], void];
  rename: [[id: string, rel: string, newName: string], void];
  mkdir: [[id: string, rel: string], void];
  touch: [[id: string, rel: string], void];
  import: [[id: string, rel: string, paths: string[]], { ok: string[]; bad: string[] }];
  zip: [[id: string, rel: string], void];
  reveal: [[id: string, rel: string], void];
  backup: [[id: string], string];
  openbackups: [[id: string], void];
  link: [[proxyId: string, serverIds: string[]], string[]];
  'app:version': [[], { version: string; packaged: boolean }];
  'update:check': [[], void];
  'update:download': [[], void];
  'update:install': [[], void];
  'settings:get': [[], AppSettings];
  'settings:set': [[patch: Partial<AppSettings>], AppSettings];
  'about:contributors': [[], ContributorsResult];
  'open:external': [[url: string], void];
  'data:open': [[], void];
  'engine:check': [[id: string], EngineCheck];
  'engine:update': [[id: string], string];
  'engine:rollback': [[id: string], void];
  'instances:move': [[id: string, group: string | null, before: string | null], void];
  'groups:set': [[groups: InstanceGroup[]], void];
  'group:start': [[groupId: string], void];
  'group:stop': [[groupId: string], void];
  'engine:switch': [[id: string, version: string], string];
  'plugin:status': [[id: string], PluginStatus];
  'modrinth:search': [[id: string, query: string, offset: number], ModrinthSearch];
  'modrinth:plan': [[id: string, projectId: string], PluginVersionRef[]];
  'modrinth:install': [[id: string, versionIds: string[]], InstallResult[]];
  'modrinth:installed': [[id: string, checkUpdates: boolean], InstalledPlugin[]];
  'modrinth:update': [[id: string, file: string], InstallResult];
  'modrinth:rollback': [[id: string, file: string], void];
  'backups:list': [[id: string], BackupInfo[]];
  'backups:restore': [[id: string, file: string], void];
  'backups:delete': [[id: string, file: string], void];
  'changelog:get': [[], string];
  'errors:list': [[id: string], ErrorEntry[]];
  'errors:clear': [[id: string], void];
  'errors:open': [[id: string], void];
}

/** Events pushed from the main process to the window: argument tuples. */
export interface EventMap {
  log: [id: string, text: string];
  status: [id: string, running: boolean];
  progress: [fraction: number];
  update: [state: UpdateState];
  'plugin-error': [id: string, entry: ErrorEntry];
}

export interface McApi {
  invoke<K extends keyof InvokeMap>(channel: K, ...args: InvokeMap[K][0]): Promise<InvokeMap[K][1]>;
  on<K extends keyof EventMap>(channel: K, listener: (...args: EventMap[K]) => void): void;
  pathFor(file: File): string;
}
