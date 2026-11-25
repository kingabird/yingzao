import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import test from "node:test";
import * as JsonRepository from "./json-repository";

const { createJsonRepository } = JsonRepository;

type ItemStore = { items: string[] };

function validateItemStore(value: unknown): ItemStore {
  if (!value || typeof value !== "object" || !Array.isArray((value as { items?: unknown }).items)) {
    throw new Error("item store is invalid");
  }
  const items = (value as { items: unknown[] }).items;
  if (items.some((item) => typeof item !== "string")) throw new Error("item store is invalid");
  return { items: [...items] as string[] };
}

async function makeFixture(initial: unknown = { items: [] }) {
  const directory = await mkdtemp(join(tmpdir(), "yingzao-json-repository-"));
  const storagePath = join(directory, "nested", "store.json");
  await mkdir(dirname(storagePath), { recursive: true });
  await writeFile(storagePath, `${JSON.stringify(initial)}\n`, "utf8");
  return { directory, storagePath };
}

function makeRepository(storagePath: string, backupRetention?: { recent: number; dailyDays: number; weeklyWeeks: number }) {
  return createJsonRepository<ItemStore>({
    storagePath,
    schemaVersion: 1,
    defaultValue: () => ({ items: [] }),
    migrations: { 0: (value) => value },
    validate: validateItemStore,
    lock: { timeoutMs: 1_000, retryMs: 5, staleMs: 10_000 },
    backupRetention,
  });
}

function backupName(revision: number, timestamp: number, suffix: string) {
  return `r${String(revision).padStart(12, "0")}-${timestamp}-${suffix}.json`;
}

test("backup retention keeps recent revisions plus daily and weekly restore points", () => {
  const select = (JsonRepository as typeof JsonRepository & {
    backupNamesForRetention?: (
      names: readonly string[],
      options: { recent: number; dailyDays: number; weeklyWeeks: number },
    ) => Set<string>;
  }).backupNamesForRetention;
  assert.equal(typeof select, "function");
  if (!select) return;

  const at = (iso: string) => Date.parse(iso);
  const names = [
    backupName(9, at("2026-08-31T12:00:00.000Z"), "newest"),
    backupName(8, at("2026-08-31T11:00:00.000Z"), "recent"),
    backupName(7, at("2026-08-30T10:00:00.000Z"), "daily"),
    backupName(6, at("2026-08-30T09:00:00.000Z"), "same-day"),
    backupName(5, at("2026-08-29T15:00:00.000Z"), "daily"),
    backupName(4, at("2026-08-28T10:00:00.000Z"), "same-week"),
    backupName(3, at("2026-08-23T10:00:00.000Z"), "weekly"),
    backupName(2, at("2026-08-22T10:00:00.000Z"), "same-week"),
    backupName(1, at("2026-08-01T10:00:00.000Z"), "expired"),
    "legacy-backup.json",
  ];

  assert.deepEqual(
    [...select(names, { recent: 2, dailyDays: 3, weeklyWeeks: 2 })].sort(),
    [names[0], names[1], names[2], names[4], names[6], "legacy-backup.json"].sort(),
  );
});

test("repository prunes recognized backups after a write", async () => {
  const fixture = await makeFixture({ schemaVersion: 1, revision: 4, items: ["seed"] });
  try {
    const directory = `${fixture.storagePath}.backups`;
    await mkdir(directory, { recursive: true });
    const now = Date.now();
    for (let index = 0; index < 4; index += 1) {
      await writeFile(join(directory, backupName(index, now - ((index + 1) * 1_000), `old-${index}`)), "{}\n", "utf8");
    }

    await makeRepository(fixture.storagePath, { recent: 2, dailyDays: 0, weeklyWeeks: 0 }).update((current) => ({
      value: { items: [...current.items, "next"] },
      result: undefined,
    }));

    assert.equal((await readdir(directory)).length, 2);
    assert.deepEqual((await makeRepository(fixture.storagePath).read()).items, ["seed", "next"]);
  } finally {
    await rm(fixture.directory, { recursive: true, force: true });
  }
});

test("concurrent updates retain every value and persist version metadata with backups", async () => {
  const fixture = await makeFixture();
  try {
    const repository = makeRepository(fixture.storagePath);
    await Promise.all(["one", "two", "three"].map((item) => repository.update(async (current) => {
      await new Promise((resolve) => setTimeout(resolve, item === "one" ? 15 : 1));
      return { value: { items: [...current.items, item] }, result: item };
    })));

    assert.deepEqual((await repository.read()).items, ["one", "two", "three"]);
    const persisted = JSON.parse(await readFile(fixture.storagePath, "utf8"));
    assert.equal(persisted.schemaVersion, 1);
    assert.equal(persisted.revision, 3);
    assert.deepEqual(persisted.items, ["one", "two", "three"]);
    assert.equal((await readdir(`${fixture.storagePath}.backups`)).length, 3);
  } finally {
    await rm(fixture.directory, { recursive: true, force: true });
  }
});

test("an active repository lock delays a writer instead of allowing an overlapping update", async () => {
  const fixture = await makeFixture();
  try {
    const lockPath = `${fixture.storagePath}.lock`;
    await writeFile(lockPath, JSON.stringify({ token: "foreign", createdAt: new Date().toISOString() }), "utf8");
    const release = setTimeout(() => void rm(lockPath, { force: true }), 40);
    const startedAt = Date.now();

    await makeRepository(fixture.storagePath).update((current) => ({
      value: { items: [...current.items, "after-lock"] },
      result: undefined,
    }));

    clearTimeout(release);
    assert.ok(Date.now() - startedAt >= 30);
    assert.deepEqual((await makeRepository(fixture.storagePath).read()).items, ["after-lock"]);
  } finally {
    await rm(fixture.directory, { recursive: true, force: true });
  }
});

test("schema migrations run in order and persist the current schema on read", async () => {
  const fixture = await makeFixture({ schemaVersion: 0, revision: 4, values: ["legacy"] });
  try {
    const repository = createJsonRepository<ItemStore>({
      storagePath: fixture.storagePath,
      schemaVersion: 2,
      defaultValue: () => ({ items: [] }),
      migrations: {
        0: (value) => ({ items: [...((value as { values: string[] }).values || [])] }),
        1: (value) => ({ items: [...(value as ItemStore).items, "migrated"] }),
      },
      validate: validateItemStore,
      persistMigrationsOnRead: true,
    });

    assert.deepEqual(await repository.read(), { items: ["legacy", "migrated"] });
    const persisted = JSON.parse(await readFile(fixture.storagePath, "utf8"));
    assert.equal(persisted.schemaVersion, 2);
    assert.equal(persisted.revision, 5);
    assert.deepEqual(persisted.items, ["legacy", "migrated"]);
  } finally {
    await rm(fixture.directory, { recursive: true, force: true });
  }
});

test("a failed update leaves the primary document unchanged and publishes no pending file", async () => {
  const fixture = await makeFixture({ schemaVersion: 1, revision: 7, items: ["stable"] });
  try {
    const before = await readFile(fixture.storagePath, "utf8");
    await assert.rejects(
      makeRepository(fixture.storagePath).update(() => {
        throw new Error("injected operation failure");
      }),
      /injected operation failure/,
    );

    assert.equal(await readFile(fixture.storagePath, "utf8"), before);
    assert.deepEqual((await readdir(dirname(fixture.storagePath))).filter((file) => file.includes(".pending")), []);
  } finally {
    await rm(fixture.directory, { recursive: true, force: true });
  }
});

test("a corrupt primary is preserved and restored from the latest valid backup", async () => {
  const fixture = await makeFixture({ schemaVersion: 1, revision: 0, items: ["seed"] });
  try {
    const repository = makeRepository(fixture.storagePath);
    await repository.update((current) => ({ value: { items: [...current.items, "one"] }, result: undefined }));
    await repository.update((current) => ({ value: { items: [...current.items, "two"] }, result: undefined }));
    await writeFile(fixture.storagePath, "{broken-json", "utf8");

    assert.deepEqual(await repository.read(), { items: ["seed", "one"] });
    const files = await readdir(dirname(fixture.storagePath));
    assert.ok(files.some((file) => file.startsWith(`${basename(fixture.storagePath)}.corrupt-`)));
    const restored = JSON.parse(await readFile(fixture.storagePath, "utf8"));
    assert.equal(restored.schemaVersion, 1);
    assert.equal(restored.revision, 2);
    assert.deepEqual(restored.items, ["seed", "one"]);
  } finally {
    await rm(fixture.directory, { recursive: true, force: true });
  }
});

test("a future schema version is rejected without rewriting the file", async () => {
  const fixture = await makeFixture({ schemaVersion: 9, revision: 1, items: [] });
  try {
    await assert.rejects(makeRepository(fixture.storagePath).read(), /更新版本/);
    const persisted = JSON.parse(await readFile(fixture.storagePath, "utf8"));
    assert.equal(persisted.schemaVersion, 9);
  } finally {
    await rm(fixture.directory, { recursive: true, force: true });
  }
});

test("an old lock owned by a live process cannot be stolen", async t => {
  const fixture = await makeFixture();
  t.after(() => rm(fixture.directory, { recursive: true, force: true }));
  const path = `${fixture.storagePath}.lock`;
  await writeFile(path, JSON.stringify({ token: "live", pid: process.pid }));
  await utimes(path, new Date(0), new Date(0));
  const repository = createJsonRepository<ItemStore>({ storagePath: fixture.storagePath, schemaVersion: 1,
    defaultValue: () => ({ items: [] }), validate: validateItemStore, migrations: { 0: value => value },
    lock: { timeoutMs: 30, retryMs: 5, staleMs: 10 },
  });
  await assert.rejects(repository.update(() => ({ value: { items: ["lost"] }, result: null })), JsonRepository.JsonRepositoryLockError);
  assert.equal(JSON.parse(await readFile(path, "utf8")).token, "live");
  assert.deepEqual((await repository.read()).items, []);
});

test("expired malformed lock files can be reclaimed", async t => {
  const fixture = await makeFixture();
  t.after(() => rm(fixture.directory, { recursive: true, force: true }));
  for (const content of ["null", "{unfinished"]) {
    const path = `${fixture.storagePath}.lock`;
    await writeFile(path, content);
    await utimes(path, new Date(0), new Date(0));
    await makeRepository(fixture.storagePath).update(current => ({ value: { items: [...current.items, content] }, result: null }));
  }
  assert.deepEqual((await makeRepository(fixture.storagePath).read()).items, ["null", "{unfinished"]);
});
