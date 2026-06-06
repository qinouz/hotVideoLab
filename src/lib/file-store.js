import fs from "node:fs/promises";
import path from "node:path";

export const projectRoot = process.cwd();

export function resolveFromRoot(...parts) {
  return path.resolve(projectRoot, ...parts);
}

export async function ensureDir(dirPath) {
  await fs.mkdir(dirPath, { recursive: true });
}

export async function readJson(filePath) {
  const absolutePath = path.resolve(filePath);
  const raw = await fs.readFile(absolutePath, "utf8");
  try {
    return JSON.parse(raw);
  } catch (error) {
    throw new Error(`Invalid JSON in ${absolutePath}: ${error.message}`);
  }
}

export async function writeJson(filePath, data) {
  const absolutePath = path.resolve(filePath);
  await ensureDir(path.dirname(absolutePath));
  await fs.writeFile(absolutePath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
  return absolutePath;
}

export async function assertReadableFile(filePath, label = "file") {
  const absolutePath = path.resolve(filePath);
  try {
    const stat = await fs.stat(absolutePath);
    if (!stat.isFile()) {
      throw new Error(`${label} is not a file: ${absolutePath}`);
    }
  } catch (error) {
    if (error.code === "ENOENT") {
      throw new Error(`${label} does not exist: ${absolutePath}`);
    }
    throw error;
  }
  return absolutePath;
}

export function outputPathForId(kind, id, extension) {
  return resolveFromRoot("data", kind, `${id}${extension}`);
}

export function basenameWithoutExt(filePath) {
  return path.basename(filePath, path.extname(filePath));
}
