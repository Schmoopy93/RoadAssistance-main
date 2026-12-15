import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dataDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../data");
const dataFile = path.join(dataDir, "provider-avatars.json");

const memory = new Map<string, string>();
let loaded = false;

async function ensureLoaded(): Promise<void> {
  if (loaded) return;
  loaded = true;
  try {
    const raw = await readFile(dataFile, "utf8");
    const parsed = JSON.parse(raw) as Record<string, string>;
    for (const [providerId, avatarUrl] of Object.entries(parsed)) {
      if (typeof avatarUrl === "string" && avatarUrl.startsWith("data:image/")) {
        memory.set(providerId, avatarUrl);
      }
    }
  } catch {
    // Missing file is fine on first run.
  }
}

async function persist(): Promise<void> {
  await mkdir(dataDir, { recursive: true });
  const payload = Object.fromEntries(memory.entries());
  await writeFile(dataFile, JSON.stringify(payload), "utf8");
}

export async function getProviderAvatar(providerId: string): Promise<string | null> {
  await ensureLoaded();
  return memory.get(providerId) ?? null;
}

export async function setProviderAvatar(providerId: string, avatarUrl: string | null): Promise<string | null> {
  await ensureLoaded();
  if (!avatarUrl) {
    memory.delete(providerId);
  } else {
    memory.set(providerId, avatarUrl);
  }
  await persist();
  return avatarUrl;
}
