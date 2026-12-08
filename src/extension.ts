import * as vscode from 'vscode';
import { countLines } from './counter';
import { BetterCounterPanel } from './panel';
import { countDocument } from './scanner';
import { readSettings } from './settings';
import type { ProjectStats } from './types';

const CONFIG_SECTION = 'betterCounter';

function getConfiguration(): vscode.WorkspaceConfiguration {
  return vscode.workspace.getConfiguration(CONFIG_SECTION);
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat().format(value || 0);
}

export function activate(context: vscode.ExtensionContext): void {
  let statusBar: vscode.StatusBarItem | undefined;

  const updateStatusBar = (stats: ProjectStats): void => {
    if (!statusBar) {
      return;
    }
    const totals = stats.totals;
    statusBar.text = `$(symbol-number) ${formatNumber(totals.total)} lines`;
    statusBar.tooltip = new vscode.MarkdownString(
      [
        '**BetterCounter**',
        '',
        `${formatNumber(totals.code)} code · ${formatNumber(totals.comment)} comment · ${formatNumber(totals.blank)} blank`,
        `${formatNumber(totals.files)} files · ${formatNumber(totals.total)} lines`,
      ].join('  \n')
    );
  };

  const createStatusBar = (): vscode.StatusBarItem => {
    const item = vscode.window.createStatusBarItem(
      vscode.StatusBarAlignment.Right,
      90
    );
    item.name = 'BetterCounter';
    item.command = 'betterCounter.show';
    item.text = '$(symbol-number) BetterCounter';
    item.tooltip = 'Show file statistics (BetterCounter)';
    item.show();
    return item;
  };

  const syncStatusBar = (): void => {
    const show = getConfiguration().get<boolean>('showStatusBar', true);
    if (show && !statusBar) {
      statusBar = createStatusBar();
      context.subscriptions.push(statusBar);
      const data = BetterCounterPanel.existing?.getData();
      if (data) {
        updateStatusBar(data);
      }
    } else if (!show && statusBar) {
      statusBar.dispose();
      statusBar = undefined;
    }
  };

  syncStatusBar();

  const openPanel = (): BetterCounterPanel =>
    BetterCounterPanel.createOrShow(context.extensionUri, updateStatusBar);

  const showProjectOption = 'Show project statistics';

  const countCurrentFile = async (): Promise<void> => {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
      void vscode.window.showInformationMessage(
        'BetterCounter: open a file first.'
      );
      return;
    }

    const settings = readSettings();
    const maxLineLength = settings.maxLineLengthMB * 1024 * 1024;
    const document = editor.document;
    const name = document.fileName.split(/[\\/]/).pop() ?? document.fileName;

    // "Refresh on selection": when text is selected, count only that range.
    if (!editor.selection.isEmpty) {
      const selected = document.getText(editor.selection);
      const lines = countLines(selected, maxLineLength);
      const from = editor.selection.start.line + 1;
      const to = editor.selection.end.line + 1;
      const message =
        `${name} [${from}–${to}]: ${formatNumber(lines.total)} lines — ` +
        `${formatNumber(lines.code)} code, ${formatNumber(lines.comment)} comment, ` +
        `${formatNumber(lines.blank)} blank.`;
      const choice = await vscode.window.showInformationMessage(
        message,
        showProjectOption
      );
      if (choice === showProjectOption) {
        openPanel();
      }
      return;
    }

    const stats = countDocument(document);
    if (!stats) {
      void vscode.window.showInformationMessage(
        `BetterCounter: cannot determine a file type for ${name}.`
      );
      return;
    }

    const skipped = stats.skipped
      ? ` (file is larger than ${formatNumber(settings.maxFileSizeMB)} MB, not read)`
      : '';
    const message =
      `${stats.relativePath}: ${formatNumber(stats.total)} lines — ` +
      `${formatNumber(stats.code)} code, ${formatNumber(stats.comment)} comment, ` +
      `${formatNumber(stats.blank)} blank${skipped}.`;
    const choice = await vscode.window.showInformationMessage(
      message,
      showProjectOption
    );
    if (choice === showProjectOption) {
      openPanel();
    }
  };

  context.subscriptions.push(
    vscode.commands.registerCommand('betterCounter.show', () => {
      openPanel();
    }),

    vscode.commands.registerCommand('betterCounter.refresh', async () => {
      const panel = openPanel();
      await panel.refresh();
    }),

    vscode.commands.registerCommand('betterCounter.exportCsv', async () => {
      const panel = openPanel();
      await panel.exportCsv();
    }),

    vscode.commands.registerCommand(
      'betterCounter.countCurrentFile',
      () => void countCurrentFile()
    ),

    vscode.commands.registerCommand('betterCounter.openSettings', () => {
      void vscode.commands.executeCommand(
        'workbench.action.openSettings',
        CONFIG_SECTION
      );
    }),

    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration(`${CONFIG_SECTION}.showStatusBar`)) {
        syncStatusBar();
      }
    })
  );

  // Original "Activate when project opens": show the tool window on startup.
  if (
    getConfiguration().get<boolean>('activateWhenOpenProject', false) &&
    (vscode.workspace.workspaceFolders?.length ?? 0) > 0
  ) {
    openPanel();
  }
}

export function deactivate(): void {
  // Disposables are registered on the extension context.
}
