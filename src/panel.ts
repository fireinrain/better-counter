import { randomBytes } from 'crypto';
import * as vscode from 'vscode';
import { exportStatsToCsv } from './export';
import { collectProjectStats } from './scanner';
import type { ProjectStats } from './types';

interface WebviewMessage {
  type:
    | 'ready'
    | 'refresh'
    | 'export'
    | 'selection'
    | 'settings'
    | 'open'
    | 'openExtension';
  fsPath?: string;
  extension?: string;
}

export class BetterCounterPanel {
  private static instance: BetterCounterPanel | undefined;

  private readonly panel: vscode.WebviewPanel;
  private readonly disposables: vscode.Disposable[] = [];
  private data: ProjectStats | undefined;
  private cancellation: vscode.CancellationTokenSource | undefined;
  private currentRun: Promise<void> | undefined;
  private disposed = false;

  private constructor(
    extensionUri: vscode.Uri,
    private readonly onStats: (stats: ProjectStats) => void
  ) {
    this.panel = vscode.window.createWebviewPanel(
      'betterCounter.panel',
      'BetterCounter',
      vscode.ViewColumn.Active,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [vscode.Uri.joinPath(extensionUri, 'media')],
      }
    );

    this.panel.webview.html = getWebviewHtml(this.panel.webview, extensionUri);

    this.panel.onDidDispose(() => this.dispose(), null, this.disposables);
    this.panel.webview.onDidReceiveMessage(
      (message: WebviewMessage) => {
        void this.handleMessage(message);
      },
      null,
      this.disposables
    );
  }

  static get existing(): BetterCounterPanel | undefined {
    return BetterCounterPanel.instance;
  }

  static createOrShow(
    extensionUri: vscode.Uri,
    onStats: (stats: ProjectStats) => void
  ): BetterCounterPanel {
    if (BetterCounterPanel.instance) {
      BetterCounterPanel.instance.panel.reveal();
      return BetterCounterPanel.instance;
    }
    const created = new BetterCounterPanel(extensionUri, onStats);
    BetterCounterPanel.instance = created;
    void created.refresh();
    return created;
  }

  getData(): ProjectStats | undefined {
    return this.data;
  }

  reveal(): void {
    this.panel.reveal();
  }

  /** Recomputes the statistics. Concurrent calls share the in-flight run. */
  refresh(): Promise<void> {
    if (this.currentRun) {
      return this.currentRun;
    }
    this.currentRun = this.doRefresh().finally(() => {
      this.currentRun = undefined;
    });
    return this.currentRun;
  }

  async exportCsv(): Promise<void> {
    if (!this.data) {
      await this.refresh();
    }
    if (this.data) {
      await exportStatsToCsv(this.data);
    }
  }

  private async doRefresh(): Promise<void> {
    this.cancellation?.cancel();
    this.cancellation = new vscode.CancellationTokenSource();
    const token = this.cancellation.token;

    this.post({ type: 'busy', busy: true });

    let lastReport = 0;
    try {
      const stats = await vscode.window.withProgress<ProjectStats>(
        {
          location: vscode.ProgressLocation.Notification,
          title: 'Calculating BetterCounter...',
          cancellable: true,
        },
        async (progress, progressToken) => {
          const subscription = progressToken.onCancellationRequested(() =>
            this.cancellation?.cancel()
          );
          try {
            return await collectProjectStats(token, (done, total) => {
              const now = Date.now();
              if (now - lastReport > 120 || done === total) {
                lastReport = now;
                progress.report({
                  message:
                    total > 0 ? `${done} / ${total} files` : 'collecting files…',
                });
              }
            });
          } finally {
            subscription.dispose();
          }
        }
      );

      this.data = stats;
      this.post({ type: 'data', data: stats });
      this.onStats(stats);
    } catch (error) {
      if (error instanceof vscode.CancellationError) {
        return;
      }
      const message = error instanceof Error ? error.message : String(error);
      this.post({ type: 'error', message });
      void vscode.window.showErrorMessage(`BetterCounter: ${message}`);
    } finally {
      this.post({ type: 'busy', busy: false });
      this.cancellation?.dispose();
      this.cancellation = undefined;
    }
  }

  private async handleMessage(message: WebviewMessage): Promise<void> {
    switch (message.type) {
      case 'ready':
        this.post({ type: 'busy', busy: Boolean(this.currentRun) });
        if (this.data) {
          this.post({ type: 'data', data: this.data });
        } else {
          void this.refresh();
        }
        break;
      case 'refresh':
        void this.refresh();
        break;
      case 'export':
        void this.exportCsv();
        break;
      case 'selection':
        void vscode.commands.executeCommand('betterCounter.countCurrentFile');
        break;
      case 'settings':
        void vscode.commands.executeCommand(
          'workbench.action.openSettings',
          'betterCounter'
        );
        break;
      case 'open':
        if (message.fsPath) {
          await this.openFile(message.fsPath);
        }
        break;
      case 'openExtension':
        if (message.extension) {
          await this.openExtensionFile(message.extension);
        }
        break;
      default:
        break;
    }
  }

  private async openFile(fsPath: string): Promise<void> {
    try {
      await vscode.window.showTextDocument(vscode.Uri.file(fsPath), {
        preview: true,
      });
    } catch {
      void vscode.window.showWarningMessage(`BetterCounter: cannot open ${fsPath}`);
    }
  }

  /** Ask which file of an extension to open, like the original input dialog. */
  private async openExtensionFile(extension: string): Promise<void> {
    const row = this.data?.rows.find((item) => item.extension === extension);
    if (!row || row.files.length === 0) {
      return;
    }
    const pick = await vscode.window.showQuickPick(
      row.files.map((file) => ({
        label: file.name,
        description: file.relativePath,
        fsPath: file.fsPath,
      })),
      { title: 'Select a File', placeHolder: 'Which file would you like to open?' }
    );
    if (pick) {
      await this.openFile(pick.fsPath);
    }
  }

  private post(message: unknown): void {
    if (this.disposed) {
      return;
    }
    void this.panel.webview.postMessage(message);
  }

  private dispose(): void {
    this.disposed = true;
    BetterCounterPanel.instance = undefined;
    this.cancellation?.cancel();
    this.cancellation?.dispose();
    this.cancellation = undefined;
    while (this.disposables.length > 0) {
      this.disposables.pop()?.dispose();
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Webview HTML                                                               */
/* -------------------------------------------------------------------------- */

function getNonce(): string {
  return randomBytes(16).toString('hex');
}

function getWebviewHtml(
  webview: vscode.Webview,
  extensionUri: vscode.Uri
): string {
  const nonce = getNonce();
  const styleUri = webview.asWebviewUri(
    vscode.Uri.joinPath(extensionUri, 'media', 'main.css')
  );
  const scriptUri = webview.asWebviewUri(
    vscode.Uri.joinPath(extensionUri, 'media', 'main.js')
  );

  const csp = [
    "default-src 'none'",
    `img-src ${webview.cspSource} data:`,
    `style-src ${webview.cspSource} 'unsafe-inline'`,
    `font-src ${webview.cspSource}`,
    `script-src 'nonce-${nonce}'`,
  ].join('; ');

  return /* html */ `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="${csp}" />
  <link rel="stylesheet" href="${styleUri}" />
  <title>BetterCounter</title>
</head>
<body>
  <div class="app">
    <div class="progress-bar" id="progress" hidden></div>

    <div class="toolbar">
      <button id="refresh" class="tool" type="button" title="Recalculate statistics">
        <span class="ico">⟳</span> Refresh
      </button>
      <span class="divider"></span>
      <button id="export" class="tool" type="button" title="Export statistics to CSV file">
        <span class="ico">⭳</span> Export CSV
      </button>
      <span class="divider"></span>
      <button id="selection" class="tool" type="button" title="Count the current file / selection">
        <span class="ico">⌖</span> Refresh on selection
      </button>
      <span class="divider"></span>
      <button id="settings" class="tool" type="button" title="Configure BetterCounter...">
        <span class="ico">⚙</span> Settings
      </button>
      <span class="scope" id="scope"></span>
    </div>

    <div class="tabs" id="tabs" role="tablist"></div>

    <div class="table-wrap">
      <table id="overviewTable" class="stat-table hidden">
        <thead></thead>
        <tbody></tbody>
      </table>
      <table id="fileTypeTable" class="stat-table hidden">
        <thead></thead>
        <tbody></tbody>
      </table>
      <div id="empty" class="empty hidden">
        <div class="empty-title">No files found</div>
        <div class="empty-hint">Adjust the BetterCounter settings to include more file types.</div>
      </div>
      <div id="error" class="error-banner hidden"></div>
    </div>

    <div class="statusbar">
      <span id="statusLeft"></span>
      <span id="statusRight"></span>
    </div>
  </div>

  <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
}
