import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { countLines } from './counter';
import {
  COMPILER_OUTPUT_DIRECTORIES,
  KNOWN_EXTENSIONLESS_FILE_NAMES,
  readSettings,
  type Settings,
} from './settings';
import type {
  ExtensionRow,
  FileStats,
  LineStats,
  ProjectStats,
} from './types';

const READ_CONCURRENCY = 16;

const GENERATED_FILE_PATTERNS: RegExp[] = [
  /.*\.g\.dart$/,
  /.*\.freezed\.dart$/,
  /.*gr\.dart$/,
];

const EMPTY_LINES: LineStats = { total: 0, blank: 0, comment: 0, code: 0 };

export type ProgressReporter = (processed: number, total: number) => void;

interface RawFile {
  fsPath: string;
  relativePath: string;
  name: string;
  extension: string;
  size: number;
}

interface WalkContext {
  root: string;
  settings: Settings;
  excludedFileTypes: Set<string>;
  includedFileTypes: Set<string>;
  directoryPatterns: RegExp[];
  excludedDirectoryPaths: string[];
  token: vscode.CancellationToken;
  files: RawFile[];
}

/** Mirrors `VirtualFile.getExtension()` plus the original extensionless rules. */
export function extensionOf(name: string): string | undefined {
  const index = name.lastIndexOf('.');
  let extension: string | null = index < 0 ? null : name.slice(index + 1);

  if (
    (extension === null || extension.trim().length === 0) &&
    KNOWN_EXTENSIONLESS_FILE_NAMES.has(name.toLowerCase())
  ) {
    extension = name.toLowerCase();
  }

  if (extension === null || extension.trim().length === 0) {
    return undefined;
  }
  return extension.toLowerCase();
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Port of `StatisticFileService.globToPattern`: `*` wildcard, full match. */
function compileDirectoryPatterns(names: string[]): RegExp[] {
  return names.map((glob) => {
    const regex = glob
      .split('*')
      .map((part) => escapeRegex(part))
      .join('.*');
    return new RegExp(`^${regex}$`);
  });
}

function normalisePath(value: string): string {
  return path.resolve(value);
}

function resolveExcludedDirectories(values: string[], root: string): string[] {
  const result: string[] = [];
  for (const value of values) {
    const resolved = path.isAbsolute(value) ? value : path.resolve(root, value);
    result.push(normalisePath(resolved));
  }
  return result;
}

function shouldSkipDirectory(
  name: string,
  absolute: string,
  context: WalkContext
): boolean {
  const settings = context.settings;

  if (settings.excludeNPMDirectory && name === 'node_modules') {
    return true;
  }
  if (settings.excludeGitArtifactDirectory && name === '.git') {
    return true;
  }
  if (settings.excludeSubversionArtifactDirectory && name === '.svn') {
    return true;
  }
  if (settings.excludeIdea9ArtifactDirectory && name === '.idea') {
    return true;
  }
  if (settings.excludePyCacheDirectory && name === '__pycache__') {
    return true;
  }
  if (settings.excludeTargetDirectories && name === 'target') {
    return true;
  }
  if (settings.excludeCompilerOutput && COMPILER_OUTPUT_DIRECTORIES.has(name)) {
    return true;
  }
  if (settings.excludeDotArtifactDirectory && name.startsWith('.')) {
    return true;
  }
  if (context.directoryPatterns.some((pattern) => pattern.test(name))) {
    return true;
  }
  if (
    context.excludedDirectoryPaths.some(
      (directory) =>
        absolute === directory || absolute.startsWith(directory + path.sep)
    )
  ) {
    return true;
  }
  return false;
}

function isCountedFile(
  name: string,
  extension: string,
  context: WalkContext
): boolean {
  const settings = context.settings;

  if (context.includedFileTypes.size > 0) {
    if (!context.includedFileTypes.has(extension)) {
      return false;
    }
  } else if (context.excludedFileTypes.has(extension)) {
    return false;
  }

  for (const pattern of GENERATED_FILE_PATTERNS) {
    if (pattern.test(name)) {
      return false;
    }
  }

  if (
    extension === 'java' &&
    settings.excludeAndroidRJavaFile &&
    name === 'R.java'
  ) {
    return false;
  }
  if (
    extension === 'json' &&
    settings.excludePackageJsonPackage &&
    (name === 'package.json' || name === 'package-lock.json')
  ) {
    return false;
  }
  if (
    extension === 'js' &&
    settings.excludeMinifiedJavascript &&
    name.endsWith('.min.js')
  ) {
    return false;
  }
  if (
    extension === 'css' &&
    settings.excludeMinifiedStyleSheet &&
    name.endsWith('.min.css')
  ) {
    return false;
  }

  return true;
}

async function walkDirectory(
  directory: string,
  context: WalkContext
): Promise<void> {
  if (context.token.isCancellationRequested) {
    return;
  }

  let entries: fs.Dirent[];
  try {
    entries = await fs.promises.readdir(directory, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    if (context.token.isCancellationRequested) {
      return;
    }

    // Never follow symlinks: they can form cycles.
    if (entry.isSymbolicLink()) {
      continue;
    }

    const absolute = path.join(directory, entry.name);

    if (entry.isDirectory()) {
      if (shouldSkipDirectory(entry.name, absolute, context)) {
        continue;
      }
      await walkDirectory(absolute, context);
      continue;
    }

    if (!entry.isFile()) {
      continue;
    }

    const extension = extensionOf(entry.name);
    if (!extension) {
      continue;
    }
    if (!isCountedFile(entry.name, extension, context)) {
      continue;
    }

    let size = 0;
    try {
      size = (await fs.promises.stat(absolute)).size;
    } catch {
      continue;
    }

    const relative = path.relative(context.root, absolute).split(path.sep).join('/');
    context.files.push({
      fsPath: absolute,
      relativePath: relative,
      name: entry.name,
      extension,
      size,
    });
  }
}

async function runPool<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>
): Promise<void> {
  let next = 0;
  const run = async (): Promise<void> => {
    for (;;) {
      const index = next;
      next += 1;
      if (index >= items.length) {
        return;
      }
      await worker(items[index]);
    }
  };
  const workers = Math.max(1, Math.min(limit, items.length));
  await Promise.all(Array.from({ length: workers }, () => run()));
}

function compareCodeUnits(a: string, b: string): number {
  if (a < b) {
    return -1;
  }
  if (a > b) {
    return 1;
  }
  return 0;
}

function buildRow(extension: string, files: FileStats[]): ExtensionRow {
  files.sort(
    (first, second) =>
      first.name.localeCompare(second.name) ||
      compareCodeUnits(first.relativePath, second.relativePath)
  );

  let totalSize = 0;
  let minSize = Number.POSITIVE_INFINITY;
  let maxSize = Number.NEGATIVE_INFINITY;
  let totalLines = 0;
  let minLines = Number.POSITIVE_INFINITY;
  let maxLines = Number.NEGATIVE_INFINITY;
  let totalCode = 0;

  for (const file of files) {
    totalSize += file.size;
    minSize = Math.min(minSize, file.size);
    maxSize = Math.max(maxSize, file.size);
    totalLines += file.total;
    minLines = Math.min(minLines, file.total);
    maxLines = Math.max(maxLines, file.total);
    totalCode += file.code;
  }

  const count = files.length;
  return {
    extension,
    count,
    files,
    size: {
      total: totalSize,
      min: count > 0 ? minSize : 0,
      max: count > 0 ? maxSize : 0,
      avg: count > 0 ? Math.trunc(totalSize / count) : 0,
    },
    lines: {
      total: totalLines,
      min: count > 0 ? minLines : 0,
      max: count > 0 ? maxLines : 0,
      avg: count > 0 ? Math.trunc(totalLines / count) : 0,
      code: totalCode,
    },
  };
}

/** Aggregates the overview rows into the "Total:" row (same as the original). */
function buildSummary(rows: ExtensionRow[]): ExtensionRow {
  const summary: ExtensionRow = {
    extension: 'Total:',
    count: 0,
    files: [],
    size: { total: 0, min: 0, max: 0, avg: 0 },
    lines: { total: 0, min: 0, max: 0, avg: 0, code: 0 },
  };

  for (const row of rows) {
    summary.count += row.count;
    summary.size.total += row.size.total;
    summary.size.min += row.size.min;
    summary.size.max += row.size.max;
    summary.size.avg += row.size.avg;
    summary.lines.total += row.lines.total;
    summary.lines.min += row.lines.min;
    summary.lines.max += row.lines.max;
    summary.lines.avg += row.lines.avg;
    summary.lines.code += row.lines.code;
  }

  return summary;
}

/**
 * Walks every workspace folder, reads the supported files and produces the
 * aggregated statistics (one row per extension, like the original plugin).
 */
export async function collectProjectStats(
  token: vscode.CancellationToken,
  onProgress: ProgressReporter
): Promise<ProjectStats> {
  const startedAt = Date.now();
  const folders = vscode.workspace.workspaceFolders;
  if (!folders || folders.length === 0) {
    throw new Error('Open a folder or workspace first.');
  }

  const settings = readSettings();
  const directoryPatterns = compileDirectoryPatterns(settings.excludedDirectoryNames);
  const excludedFileTypes = new Set(settings.excludedFileTypes);
  const includedFileTypes = new Set(settings.includedFileTypes);

  const candidates: RawFile[] = [];
  const roots: string[] = [];

  for (const folder of folders) {
    if (token.isCancellationRequested) {
      throw new vscode.CancellationError();
    }
    const root = folder.uri.fsPath;
    roots.push(root);
    await walkDirectory(root, {
      root,
      settings,
      excludedFileTypes,
      includedFileTypes,
      directoryPatterns,
      excludedDirectoryPaths: resolveExcludedDirectories(settings.excludedDirectories, root),
      token,
      files: candidates,
    });
  }

  const total = candidates.length;
  const maxFileSize = Math.max(0, settings.maxFileSizeMB) * 1024 * 1024;
  const maxLineLength = Math.max(0, settings.maxLineLengthMB) * 1024 * 1024;

  const stats: FileStats[] = [];
  let processed = 0;

  onProgress(0, total);

  await runPool(candidates, READ_CONCURRENCY, async (candidate) => {
    try {
      if (token.isCancellationRequested) {
        return;
      }

      const skipped = candidate.size > maxFileSize;
      let lines: LineStats = EMPTY_LINES;

      if (!skipped) {
        try {
          const content = await fs.promises.readFile(candidate.fsPath, 'utf8');
          lines = countLines(content, maxLineLength);
        } catch {
          lines = EMPTY_LINES;
        }
      }

      stats.push({
        fsPath: candidate.fsPath,
        relativePath: candidate.relativePath,
        name: candidate.name,
        extension: candidate.extension,
        size: candidate.size,
        skipped,
        ...lines,
      });
    } finally {
      processed += 1;
      onProgress(processed, total);
    }
  });

  if (token.isCancellationRequested) {
    throw new vscode.CancellationError();
  }

  // Group files by extension.
  const byExtension = new Map<string, FileStats[]>();
  for (const file of stats) {
    const list = byExtension.get(file.extension);
    if (list) {
      list.push(file);
    } else {
      byExtension.set(file.extension, [file]);
    }
  }

  const rows: ExtensionRow[] = [];
  for (const [extension, files] of byExtension) {
    rows.push(buildRow(extension, files));
  }
  rows.sort((first, second) => compareCodeUnits(first.extension, second.extension));

  const summary = buildSummary(rows);

  const separateSet = new Set(settings.separateTabsFileTypes);
  const separateTabsFileTypes = rows
    .map((row) => row.extension)
    .filter((extension) => separateSet.has(extension))
    .sort(compareCodeUnits);

  return {
    generatedAt: Date.now(),
    durationMs: Date.now() - startedAt,
    root: roots[0],
    roots,
    maxFileSize,
    rows,
    summary,
    separateTabsFileTypes,
    totals: {
      files: stats.length,
      total: summary.lines.total,
      code: summary.lines.code,
      comment: stats.reduce((sum, file) => sum + file.comment, 0),
      blank: stats.reduce((sum, file) => sum + file.blank, 0),
      size: summary.size.total,
    },
  };
}

/**
 * Counts a document that is already open in the editor (used by the
 * "Count Current File" command). Unsaved changes are included.
 */
export function countDocument(document: vscode.TextDocument): FileStats | undefined {
  const name = path.basename(document.fileName);
  const extension = extensionOf(name);
  if (!extension) {
    return undefined;
  }

  const settings = readSettings();
  const content = document.getText();
  const size = Buffer.byteLength(content, 'utf8');
  const skipped = size > settings.maxFileSizeMB * 1024 * 1024;
  const lines = skipped
    ? EMPTY_LINES
    : countLines(content, settings.maxLineLengthMB * 1024 * 1024);

  const workspaceFolder = vscode.workspace.getWorkspaceFolder(document.uri);
  const root = workspaceFolder?.uri.fsPath;
  const relativePath = root
    ? path.relative(root, document.fileName).split(path.sep).join('/')
    : name;

  return {
    fsPath: document.fileName,
    relativePath,
    name,
    extension,
    size,
    skipped,
    ...lines,
  };
}
