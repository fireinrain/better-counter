import * as vscode from 'vscode';
import type { ExtensionRow, ProjectStats } from './types';

function csvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function kilobytes(bytes: number): string {
  return (bytes / 1000).toFixed(2);
}

/**
 * Builds a CSV that mirrors the original `StatisticPanel.exportToCsv` output:
 * the same header, one row per extension, then a "Total Statistics:" block.
 */
export function buildCsv(stats: ProjectStats): string {
  const lines: string[] = [];
  lines.push(
    'Extension,Files Count,Total Size (KB),Min Size (KB),Max Size (KB),Avg Size (KB),Total Lines,Min Lines,Max Lines,Avg Lines,Code Lines'
  );

  const formatRow = (label: string, row: ExtensionRow): string =>
    [
      csvCell(label),
      row.count,
      kilobytes(row.size.total),
      kilobytes(row.size.min),
      kilobytes(row.size.max),
      kilobytes(row.size.avg),
      row.lines.total,
      row.lines.min,
      row.lines.max,
      row.lines.avg,
      row.lines.code,
    ].join(',');

  for (const row of stats.rows) {
    lines.push(formatRow(row.extension, row));
  }

  lines.push('');
  lines.push('Total Statistics:');
  lines.push(formatRow('Total', stats.summary));

  return lines.join('\r\n');
}

function timestamp(): string {
  const now = new Date();
  const pad = (value: number): string => String(value).padStart(2, '0');
  return (
    `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}` +
    `-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
  );
}

export async function exportStatsToCsv(stats: ProjectStats): Promise<void> {
  const defaultUri = vscode.Uri.file(
    `${stats.root}/bettercounter-${timestamp()}.csv`
  );

  const target = await vscode.window.showSaveDialog({
    title: 'Export Statistics to CSV',
    defaultUri,
    filters: { 'CSV files (*.csv)': ['csv'] },
    saveLabel: 'Export',
  });

  if (!target) {
    return;
  }

  await vscode.workspace.fs.writeFile(target, Buffer.from(buildCsv(stats), 'utf8'));
  const action = await vscode.window.showInformationMessage(
    `Statistics exported to: ${target.fsPath}`,
    'Open'
  );
  if (action === 'Open') {
    await vscode.window.showTextDocument(target);
  }
}
