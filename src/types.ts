/**
 * Shared data model between the statistics engine and the webview UI.
 *
 * The shape mirrors the original JetBrains Statistic plugin:
 *   - LOCBean              -> LineStats { total, blank, comment, code }
 *   - StatisticBeanValues  -> StatisticValues { total, min, max, avg }
 *   - StatisticRowBeanOverview -> ExtensionRow
 *   - StatisticRowBeanFileType -> FileStats
 */

export interface LineStats {
  /** Total number of lines read from the file. */
  total: number;
  /** Empty or whitespace-only lines. */
  blank: number;
  /** Comment-only lines. */
  comment: number;
  /** Lines classified as source code. */
  code: number;
}

export interface StatisticValues {
  total: number;
  min: number;
  max: number;
  avg: number;
}

export interface LineValues extends StatisticValues {
  /** Total number of source-code lines (the "Lines CODE" column). */
  code: number;
}

export interface FileStats extends LineStats {
  /** Absolute path on disk. */
  fsPath: string;
  /** Workspace-relative path using forward slashes. */
  relativePath: string;
  /** File name including the extension, e.g. "main.ts". */
  name: string;
  /** Lower-cased extension used to group the file, e.g. "ts" or "dockerfile". */
  extension: string;
  /** File size in bytes. */
  size: number;
  /** True when the file was too large to read (LOC left at zero). */
  skipped: boolean;
}

/** One row of the Overview table (one per file extension). */
export interface ExtensionRow {
  /** Extension label, or "Total:" for the summary row. */
  extension: string;
  count: number;
  size: StatisticValues;
  lines: LineValues;
  files: FileStats[];
}

export interface ProjectStats {
  /** Epoch milliseconds when the scan finished. */
  generatedAt: number;
  /** Wall clock duration of the scan in milliseconds. */
  durationMs: number;
  /** First workspace folder, for display. */
  root: string;
  /** All workspace folders that were scanned. */
  roots: string[];
  /** Files larger than this many bytes are counted as skipped. */
  maxFileSize: number;
  /** Overview rows, sorted by extension ascending. */
  rows: ExtensionRow[];
  /** Aggregated "Total:" row. */
  summary: ExtensionRow;
  /** Extensions that get their own tab, sorted ascending. */
  separateTabsFileTypes: string[];
  /** Global totals used by the status bar. */
  totals: {
    files: number;
    total: number;
    code: number;
    comment: number;
    blank: number;
    size: number;
  };
}
