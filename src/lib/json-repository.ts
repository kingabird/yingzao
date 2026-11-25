import { randomUUID } from "node:crypto";
import { copyFile, mkdir, open, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

export interface JsonRepository<T> {
  read(): Promise<T>;
  update<R>(operation: (current: T) => Promise<{ value: T; result: R }> | { value: T; result: R }): Promise<R>;
  /** Commit inside the lock, so media operations can roll back before the next writer enters. */
  transaction<R>(operation: (current: T, commit: (value: T) => Promise<void>) => Promise<R>): Promise<R>;
}

type RepositoryMigration = (value: unknown) => unknown;

type RepositoryLockOptions = {
  timeoutMs?: number;
  retryMs?: number;
  staleMs?: number;
};

export type BackupRetentionOptions = {
  recent?: number;
  dailyDays?: number;
  weeklyWeeks?: number;
};

export type JsonRepositoryOptions<T> = {
  storagePath: string;
  schemaVersion: number;
  defaultValue: () => T;
  migrations?: Record<number, RepositoryMigration>;
  validate: (value: unknown) => T;
  persistDefaultOnRead?: boolean;
  persistMigrationsOnRead?: boolean;
  lock?: RepositoryLockOptions;
  backupRetention?: BackupRetentionOptions | false;
};

type LoadedDocument<T> = {
  value: T;
  revision: number;
  sourceVersion: number;
};

export class JsonRepositoryError extends Error {}
export class JsonRepositoryFutureVersionError extends JsonRepositoryError {}
export class JsonRepositoryLockError extends JsonRepositoryError {}
export class JsonRepositoryCorruptionError extends JsonRepositoryError {
  constructor(message: string, readonly cause?: unknown) {
    super(message);
  }
}

const queues = new Map<string, Promise<void>>();
const dayMilliseconds = 24 * 60 * 60 * 1_000;
const weekMilliseconds = 7 * dayMilliseconds;
const defaultBackupRetention = { recent: 20, dailyDays: 14, weeklyWeeks: 8 };

function backupTimestamp(name: string) {
  const match = /^r\d{12}-(\d+)-.+\.json$/.exec(name);
  if (!match) return null;
  const timestamp = Number(match[1]);
  return Number.isSafeInteger(timestamp) && timestamp >= 0 ? timestamp : null;
}

function utcWeek(timestamp: number) {
  const firstMonday = Date.UTC(1970, 0, 5);
  return Math.floor((timestamp - firstMonday) / weekMilliseconds);
}

function normalizedBackupRetention(options: BackupRetentionOptions = {}) {
  const retention = { ...defaultBackupRetention, ...options };
  for (const [name, value] of Object.entries(retention)) {
    if (!Number.isInteger(value) || value < 0) throw new JsonRepositoryError(`${name} 必须是非负整数`);
  }
  if (retention.recent + retention.dailyDays + retention.weeklyWeeks < 1) {
    throw new JsonRepositoryError("备份保留策略至少需要保留一种恢复点");
  }
  return retention;
}

export function backupNamesForRetention(names: readonly string[], options: Required<BackupRetentionOptions>) {
  const recognized = names.flatMap((name) => {
    const timestamp = backupTimestamp(name);
    return timestamp === null ? [] : [{ name, timestamp }];
  }).sort((left, right) => right.timestamp - left.timestamp || right.name.localeCompare(left.name));
  const keep = new Set(names.filter((name) => backupTimestamp(name) === null));
  for (const entry of recognized.slice(0, options.recent)) keep.add(entry.name);
  const newestTimestamp = recognized[0]?.timestamp;
  if (newestTimestamp === undefined) return keep;

  const dailyBuckets = new Set<string>();
  const weeklyBuckets = new Set<number>();
  for (const entry of recognized) {
    const age = newestTimestamp - entry.timestamp;
    if (options.dailyDays > 0 && age >= 0 && age < options.dailyDays * dayMilliseconds) {
      const day = new Date(entry.timestamp).toISOString().slice(0, 10);
      if (!dailyBuckets.has(day)) {
        dailyBuckets.add(day);
        keep.add(entry.name);
      }
    }
    if (options.weeklyWeeks > 0 && age >= 0 && age < options.weeklyWeeks * weekMilliseconds) {
      const week = utcWeek(entry.timestamp);
      if (!weeklyBuckets.has(week)) {
        weeklyBuckets.add(week);
        keep.add(entry.name);
      }
    }
  }
  return keep;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isErrno(error: unknown, code: string) {
  return error instanceof Error && "code" in error && error.code === code;
}

function enqueue<T>(storagePath: string, operation: () => Promise<T>) {
  const previous = queues.get(storagePath) || Promise.resolve();
  const result = previous.then(operation, operation);
  queues.set(storagePath, result.then(() => undefined, () => undefined));
  return result;
}

function sleep(milliseconds: number) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function lockPath(storagePath: string) {
  return `${storagePath}.lock`;
}

function backupDirectory(storagePath: string) {
  return `${storagePath}.backups`;
}

async function acquireLock(storagePath: string, options: RepositoryLockOptions) {
  const path = lockPath(storagePath);
  const timeoutMs = options.timeoutMs ?? 5_000;
  const retryMs = options.retryMs ?? 20;
  const staleMs = options.staleMs ?? 30_000;
  const startedAt = Date.now();
  const token = randomUUID();
  await mkdir(dirname(storagePath), { recursive: true });

  while (true) {
    try {
      const handle = await open(path, "wx");
      try {
        await handle.writeFile(`${JSON.stringify({ token, pid: process.pid, createdAt: new Date().toISOString() })}\n`, "utf8");
      } finally {
        await handle.close();
      }
      return async () => {
        try {
          const current = JSON.parse(await readFile(path, "utf8")) as { token?: unknown };
          if (current.token === token) await rm(path, { force: true });
        } catch (error) {
          if (!isErrno(error, "ENOENT")) throw error;
        }
      };
    } catch (error) {
      if (!isErrno(error, "EEXIST")) throw error;
      try {
        const info = await stat(path);
        if (Date.now() - info.mtimeMs > staleMs) {
          let owner: { pid?: number } = {};
          try {
            const value: unknown = JSON.parse(await readFile(path, "utf8"));
            if (isRecord(value) && typeof value.pid === "number") owner = { pid: value.pid };
          }
          catch (error) { if (!(error instanceof SyntaxError)) throw error; }
          let alive = false;
          if (Number.isInteger(owner.pid) && owner.pid! > 0) {
            try { process.kill(owner.pid!, 0); alive = true; }
            catch (error) { if (!isErrno(error, "ESRCH")) alive = true; }
          }
          if (alive) {
            if (Date.now() - startedAt >= timeoutMs) throw new JsonRepositoryLockError(`等待数据文件锁超时：${storagePath}`);
            await sleep(retryMs);
            continue;
          }
          await rm(path, { force: true });
          continue;
        }
      } catch (statError) {
        if (isErrno(statError, "ENOENT")) continue;
        throw statError;
      }
      if (Date.now() - startedAt >= timeoutMs) {
        throw new JsonRepositoryLockError(`等待数据文件锁超时：${storagePath}`);
      }
      await sleep(retryMs);
    }
  }
}

async function withLock<T>(storagePath: string, options: RepositoryLockOptions, operation: () => Promise<T>) {
  const release = await acquireLock(storagePath, options);
  try {
    return await operation();
  } finally {
    await release();
  }
}

function withoutMetadata(value: Record<string, unknown>) {
  const payload = { ...value };
  delete payload.schemaVersion;
  delete payload.revision;
  return payload;
}

function serialized<T>(value: T, schemaVersion: number, revision: number) {
  if (!isRecord(value)) throw new JsonRepositoryError("JSON 仓储根值必须是对象");
  return `${JSON.stringify({ schemaVersion, revision, ...value }, null, 2)}\n`;
}

export function createJsonRepository<T>(options: JsonRepositoryOptions<T>): JsonRepository<T> {
  const {
    storagePath,
    schemaVersion,
    defaultValue,
    migrations = {},
    validate,
    persistDefaultOnRead = false,
    persistMigrationsOnRead = false,
    lock = {},
    backupRetention = defaultBackupRetention,
  } = options;
  if (!Number.isInteger(schemaVersion) || schemaVersion < 1) throw new JsonRepositoryError("schemaVersion 必须是正整数");
  const retention = backupRetention === false ? null : normalizedBackupRetention(backupRetention);

  function normalize(raw: unknown): LoadedDocument<T> {
    if (!isRecord(raw)) throw new JsonRepositoryCorruptionError("JSON 仓储文件格式无效");
    const hasVersion = raw.schemaVersion !== undefined;
    const sourceVersion = hasVersion ? raw.schemaVersion : 0;
    if (!Number.isInteger(sourceVersion) || Number(sourceVersion) < 0) {
      throw new JsonRepositoryCorruptionError("JSON 仓储 schemaVersion 无效");
    }
    if (Number(sourceVersion) > schemaVersion) {
      throw new JsonRepositoryFutureVersionError("JSON 仓储来自更新版本，当前应用无法安全读取");
    }
    const revision = hasVersion ? raw.revision : 0;
    if (!Number.isInteger(revision) || Number(revision) < 0) {
      throw new JsonRepositoryCorruptionError("JSON 仓储 revision 无效");
    }

    let value: unknown = withoutMetadata(raw);
    for (let version = Number(sourceVersion); version < schemaVersion; version += 1) {
      const migrate = migrations[version];
      if (!migrate) throw new JsonRepositoryCorruptionError(`缺少 schema ${version} 到 ${version + 1} 的迁移`);
      value = migrate(value);
    }
    try {
      return { value: validate(value), revision: Number(revision), sourceVersion: Number(sourceVersion) };
    } catch (error) {
      throw new JsonRepositoryCorruptionError("JSON 仓储内容格式无效", error);
    }
  }

  async function loadExisting() {
    const text = await readFile(storagePath, "utf8");
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch (error) {
      throw new JsonRepositoryCorruptionError("JSON 仓储文件无法解析", error);
    }
    return normalize(raw);
  }

  async function writeAtomic(value: T, revision: number) {
    await mkdir(dirname(storagePath), { recursive: true });
    const pendingPath = `${storagePath}.${randomUUID()}.pending`;
    try {
      await writeFile(pendingPath, serialized(value, schemaVersion, revision), "utf8");
      await rename(pendingPath, storagePath);
    } finally {
      await rm(pendingPath, { force: true });
    }
  }

  async function backupCurrent(revision: number) {
    const directory = backupDirectory(storagePath);
    await mkdir(directory, { recursive: true });
    const name = `r${String(revision).padStart(12, "0")}-${Date.now()}-${randomUUID()}.json`;
    await copyFile(storagePath, join(directory, name));
  }

  async function pruneBackups() {
    if (!retention) return;
    const directory = backupDirectory(storagePath);
    const names = await readdir(directory).catch((error) => {
      if (isErrno(error, "ENOENT")) return [] as string[];
      throw error;
    });
    const keep = backupNamesForRetention(names, retention);
    await Promise.all(names.filter((name) => !keep.has(name)).map((name) => rm(join(directory, name), { force: true })));
  }

  async function recoverFromBackup(cause: unknown) {
    let names: string[];
    try {
      names = (await readdir(backupDirectory(storagePath))).filter((name) => name.endsWith(".json")).sort().reverse();
    } catch (error) {
      if (isErrno(error, "ENOENT")) throw new JsonRepositoryCorruptionError("JSON 仓储损坏且没有可用备份", cause);
      throw error;
    }

    for (const name of names) {
      try {
        const backupRaw = JSON.parse(await readFile(join(backupDirectory(storagePath), name), "utf8"));
        const recovered = normalize(backupRaw);
        const corruptPath = `${storagePath}.corrupt-${Date.now()}-${randomUUID()}`;
        await rename(storagePath, corruptPath);
        try {
          await writeAtomic(recovered.value, recovered.revision + 1);
        } catch (error) {
          await rename(corruptPath, storagePath).catch(() => undefined);
          throw error;
        }
        return { ...recovered, revision: recovered.revision + 1, sourceVersion: schemaVersion };
      } catch (error) {
        if (!(error instanceof SyntaxError) && !(error instanceof JsonRepositoryError)) throw error;
      }
    }
    throw new JsonRepositoryCorruptionError("JSON 仓储损坏且所有备份均不可用", cause);
  }

  async function loadOrRecover() {
    try {
      return await loadExisting();
    } catch (error) {
      if (isErrno(error, "ENOENT")) return undefined;
      if (error instanceof JsonRepositoryFutureVersionError) throw error;
      if (!(error instanceof JsonRepositoryCorruptionError)) throw error;
      return recoverFromBackup(error);
    }
  }

  async function persistLoadedMigration(loaded: LoadedDocument<T>) {
    await backupCurrent(loaded.revision);
    await pruneBackups();
    await writeAtomic(loaded.value, loaded.revision + 1);
    return loaded.value;
  }

  function transaction<R>(operation: (current: T, commit: (value: T) => Promise<void>) => Promise<R>) {
    return enqueue(storagePath, () => withLock(storagePath, lock, async () => {
      const loaded = await loadOrRecover();
      const current = loaded?.value ?? validate(defaultValue());
      const currentJson = JSON.stringify(current);
      let committed = false;
      return operation(current, async (next) => {
        if (committed) throw new JsonRepositoryError("一次事务只能提交一次");
        const value = validate(next);
        const unchanged = loaded && loaded.sourceVersion === schemaVersion && currentJson === JSON.stringify(value);
        if (!unchanged) {
          if (loaded) {
            await backupCurrent(loaded.revision);
            await pruneBackups();
          }
          await writeAtomic(value, (loaded?.revision ?? 0) + 1);
        }
        committed = true;
      });
    }));
  }

  return {
    async read() {
      try {
        const loaded = await loadExisting();
        if (loaded.sourceVersion === schemaVersion || !persistMigrationsOnRead) return loaded.value;
      } catch (error) {
        if (error instanceof JsonRepositoryFutureVersionError) throw error;
        if (!isErrno(error, "ENOENT") && !(error instanceof JsonRepositoryCorruptionError)) throw error;
      }

      return enqueue(storagePath, () => withLock(storagePath, lock, async () => {
        const loaded = await loadOrRecover();
        if (!loaded) {
          const value = validate(defaultValue());
          if (persistDefaultOnRead) await writeAtomic(value, 1);
          return value;
        }
        if (loaded.sourceVersion < schemaVersion && persistMigrationsOnRead) return persistLoadedMigration(loaded);
        return loaded.value;
      }));
    },

    update<R>(operation: (current: T) => Promise<{ value: T; result: R }> | { value: T; result: R }) {
      return transaction(async (current, commit) => {
        const next = await operation(current);
        await commit(next.value);
        return next.result;
      });
    },
    transaction,
  };
}
