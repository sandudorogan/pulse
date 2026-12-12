// Small JSON files in the app's documents folder.
import { File, Paths } from 'expo-file-system';

export function readJson<T>(name: string, fallback: T): T {
  try {
    const f = new File(Paths.document, name);
    if (!f.exists) return fallback;
    return { ...fallback, ...JSON.parse(f.textSync()) };
  } catch {
    return fallback;
  }
}

export function readJsonArray<T>(name: string): T[] {
  try {
    const f = new File(Paths.document, name);
    if (!f.exists) return [];
    const v = JSON.parse(f.textSync());
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export function writeJson(name: string, value: unknown): void {
  try {
    const f = new File(Paths.document, name);
    if (!f.exists) f.create();
    f.write(JSON.stringify(value));
  } catch (e) {
    console.warn('writeJson failed', name, e);
  }
}
