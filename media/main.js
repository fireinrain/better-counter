(function () {
  'use strict';

  const vscode = acquireVsCodeApi();

  /* ---------------------------------------------------------------------- */
  /* Column definitions (mirrors StatisticTableModelOverview / FileType)     */
  /* ---------------------------------------------------------------------- */

  const OVERVIEW_COLUMNS = [
    { key: 'extension', label: 'Extension', numeric: false },
    { key: 'count', label: 'Count', numeric: true },
    { key: 'sizeTotal', label: 'Size SUM', numeric: true },
    { key: 'sizeMin', label: 'Size MIN', numeric: true },
    { key: 'sizeMax', label: 'Size MAX', numeric: true },
    { key: 'sizeAvg', label: 'Size AVG', numeric: true },
    { key: 'linesTotal', label: 'Lines', numeric: true },
    { key: 'linesMin', label: 'Lines MIN', numeric: true },
    { key: 'linesMax', label: 'Lines MAX', numeric: true },
    { key: 'linesAvg', label: 'Lines AVG', numeric: true },
    { key: 'linesCode', label: 'Lines CODE', numeric: true },
  ];

  const FILE_COLUMNS = [
    { key: 'name', label: 'Source File', numeric: false },
    { key: 'total', label: 'Total Lines', numeric: true },
    { key: 'code', label: 'Source Code Lines', numeric: true },
    { key: 'codePct', label: 'Source Code Lines [%]', numeric: true },
    { key: 'comment', label: 'Comment Lines', numeric: true },
    { key: 'commentPct', label: 'Comment Lines [%]', numeric: true },
    { key: 'blank', label: 'Blank Lines', numeric: true },
    { key: 'blankPct', label: 'Blank Lines [%]', numeric: true },
  ];

  const OVERVIEW_TAB = '__overview__';

  /** Renderer messages from StatisticBundle.properties (ExtensionRenderer). */
  const EXTENSION_DESCRIPTIONS = {
    java: 'Java classes',
    xml: 'XML configuration file',
    properties: 'Java properties files',
    txt: 'Text files',
    png: 'PNG images',
    jpg: 'JPG images',
    gif: 'GIF images',
    jpeg: 'JPEG images',
    bmp: 'BMP images',
    ipr: 'IDEA project file',
    iml: 'IDEA module file',
    iws: 'IDEA workspace file',
  };

  const els = {
    progress: document.getElementById('progress'),
    refresh: document.getElementById('refresh'),
    export: document.getElementById('export'),
    selection: document.getElementById('selection'),
    settings: document.getElementById('settings'),
    scope: document.getElementById('scope'),
    tabs: document.getElementById('tabs'),
    overviewTable: document.getElementById('overviewTable'),
    fileTypeTable: document.getElementById('fileTypeTable'),
    empty: document.getElementById('empty'),
    error: document.getElementById('error'),
    statusLeft: document.getElementById('statusLeft'),
    statusRight: document.getElementById('statusRight'),
  };

  const state = {
    data: null,
    busy: false,
    activeTab: OVERVIEW_TAB,
    sort: {
      overview: { key: 'extension', dir: 'asc' },
      file: { key: 'name', dir: 'asc' },
    },
  };

  /* ---------------------------------------------------------------------- */
  /* Formatting helpers (same output as the original renderers)              */
  /* ---------------------------------------------------------------------- */

  const numberFormatter = new Intl.NumberFormat();

  function formatInteger(value) {
    return numberFormatter.format(value || 0);
  }

  /** CountRenderer: `<count>x`. */
  function formatCount(value) {
    return `${formatInteger(value)}x`;
  }

  /**
   * SizeRenderer: Java performs `value / 1000L`, i.e. integer division, and
   * then formats the long. UI values are therefore whole kilobytes.
   * e.g. 999 -> "0kB", 1536 -> "1kB".
   */
  function formatKilobytes(bytes) {
    return `${Math.trunc((bytes || 0) / 1000)}kB`;
  }

  /** Java `DecimalFormat("0%")` rounds to the nearest integer percent. */
  function roundHalfEven(value) {
    const floor = Math.floor(value);
    const fraction = value - floor;
    if (fraction > 0.5) {
      return floor + 1;
    }
    if (fraction < 0.5) {
      return floor;
    }
    return floor % 2 === 0 ? floor : floor + 1;
  }

  function formatPercent(ratio) {
    const safe = Number.isFinite(ratio) ? ratio : 0;
    return `${roundHalfEven(safe * 100)}%`;
  }

  function percentOf(part, total) {
    return total > 0 ? part / total : 0;
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function extensionDescription(extension) {
    return EXTENSION_DESCRIPTIONS[extension] || `${extension.toUpperCase()} files`;
  }

  /* ---------------------------------------------------------------------- */
  /* Persistence                                                             */
  /* ---------------------------------------------------------------------- */

  function restoreState() {
    const saved = vscode.getState();
    if (saved && typeof saved === 'object') {
      if (typeof saved.activeTab === 'string') {
        state.activeTab = saved.activeTab;
      }
      if (saved.sort && saved.sort.overview) {
        state.sort.overview = saved.sort.overview;
      }
      if (saved.sort && saved.sort.file) {
        state.sort.file = saved.sort.file;
      }
    }
  }

  function persist() {
    vscode.setState({
      activeTab: state.activeTab,
      sort: state.sort,
    });
  }

  /* ---------------------------------------------------------------------- */
  /* Sorting                                                                 */
  /* ---------------------------------------------------------------------- */

  function compareText(a, b) {
    return a.localeCompare(b, undefined, { sensitivity: 'base' });
  }

  function compareValues(a, b, dir) {
    if (typeof a === 'string' || typeof b === 'string') {
      return compareText(String(a), String(b)) * dir;
    }
    if (a === b) {
      return 0;
    }
    return (a < b ? -1 : 1) * dir;
  }

  function overviewValue(row, key) {
    switch (key) {
      case 'extension':
        return row.extension;
      case 'count':
        return row.count;
      case 'sizeTotal':
        return row.size.total;
      case 'sizeMin':
        return row.size.min;
      case 'sizeMax':
        return row.size.max;
      case 'sizeAvg':
        return row.size.avg;
      case 'linesTotal':
        return row.lines.total;
      case 'linesMin':
        return row.lines.min;
      case 'linesMax':
        return row.lines.max;
      case 'linesAvg':
        return row.lines.avg;
      case 'linesCode':
        return row.lines.code;
      default:
        return 0;
    }
  }

  function sortedOverviewRows() {
    const rows = (state.data ? state.data.rows : []).slice();
    const { key, dir } = state.sort.overview;
    const direction = dir === 'asc' ? 1 : -1;
    rows.sort((first, second) => {
      const result = compareValues(
        overviewValue(first, key),
        overviewValue(second, key),
        direction
      );
      return result !== 0
        ? result
        : compareText(first.extension, second.extension);
    });
    return rows;
  }

  function fileValue(row, key) {
    switch (key) {
      case 'name':
        return row.name;
      case 'total':
        return row.total;
      case 'code':
        return row.code;
      case 'codePct':
        return percentOf(row.code, row.total);
      case 'comment':
        return row.comment;
      case 'commentPct':
        return percentOf(row.comment, row.total);
      case 'blank':
        return row.blank;
      case 'blankPct':
        return percentOf(row.blank, row.total);
      default:
        return 0;
    }
  }

  function sortedFiles(row) {
    const files = row ? row.files.slice() : [];
    const { key, dir } = state.sort.file;
    const direction = dir === 'asc' ? 1 : -1;
    files.sort((first, second) => {
      const result = compareValues(
        fileValue(first, key),
        fileValue(second, key),
        direction
      );
      return result !== 0
        ? result
        : compareText(first.relativePath, second.relativePath);
    });
    return files;
  }

  /* ---------------------------------------------------------------------- */
  /* Tab selection                                                           */
  /* ---------------------------------------------------------------------- */

  function availableTabs() {
    const tabs = [OVERVIEW_TAB];
    if (state.data) {
      for (const extension of state.data.separateTabsFileTypes) {
        tabs.push(extension);
      }
    }
    return tabs;
  }

  function currentRow() {
    if (!state.data || state.activeTab === OVERVIEW_TAB) {
      return undefined;
    }
    return state.data.rows.find((row) => row.extension === state.activeTab);
  }

  function ensureActiveTab() {
    if (!availableTabs().includes(state.activeTab)) {
      state.activeTab = OVERVIEW_TAB;
    }
  }

  /* ---------------------------------------------------------------------- */
  /* Rendering                                                               */
  /* ---------------------------------------------------------------------- */

  function renderTabs() {
    ensureActiveTab();
    els.tabs.innerHTML = availableTabs()
      .map((tab) => {
        const label = tab === OVERVIEW_TAB ? 'Overview' : tab;
        const active = tab === state.activeTab ? ' active' : '';
        return (
          `<button type="button" class="tab${active}" role="tab" ` +
          `aria-selected="${tab === state.activeTab}" data-tab="${escapeHtml(tab)}">` +
          `${escapeHtml(label)}</button>`
        );
      })
      .join('');
  }

  function renderTableHeader(table, columns, section) {
    const { key, dir } = state.sort[section];
    const cells = columns
      .map((column) => {
        const classes = ['sortable'];
        if (column.numeric) {
          classes.push('num');
        }
        if (column.key === key) {
          classes.push(dir === 'asc' ? 'sort-asc' : 'sort-desc');
        }
        return (
          `<th class="${classes.join(' ')}" data-sort="${column.key}" ` +
          `title="Sort by ${escapeHtml(column.label)}">${escapeHtml(column.label)}</th>`
        );
      })
      .join('');
    table.querySelector('thead').innerHTML = `<tr>${cells}</tr>`;
  }

  function renderOverviewRow(row, isSummary) {
    const skipped = !isSummary && row.files.some((file) => file.skipped);
    const classes = [];
    if (isSummary) {
      classes.push('summary');
    }
    if (skipped) {
      classes.push('skipped-files');
    }
    const extension = isSummary
      ? `<span class="summary-label">${escapeHtml(row.extension)}</span>`
      : `<span class="ext-name">${escapeHtml(row.extension)}</span> ` +
        `<span class="ext-desc">(${escapeHtml(
          extensionDescription(row.extension)
        )})</span>`;

    const cells = [
      `<td class="name-cell" title="${escapeHtml(row.extension)}">${extension}</td>`,
      `<td class="num">${formatCount(row.count)}</td>`,
      `<td class="num">${formatKilobytes(row.size.total)}</td>`,
      `<td class="num">${formatKilobytes(row.size.min)}</td>`,
      `<td class="num">${formatKilobytes(row.size.max)}</td>`,
      `<td class="num">${formatKilobytes(row.size.avg)}</td>`,
      `<td class="num">${formatInteger(row.lines.total)}</td>`,
      `<td class="num">${formatInteger(row.lines.min)}</td>`,
      `<td class="num">${formatInteger(row.lines.max)}</td>`,
      `<td class="num">${formatInteger(row.lines.avg)}</td>`,
      `<td class="num">${formatInteger(row.lines.code)}</td>`,
    ].join('');

    return (
      `<tr class="${classes.join(' ')}" data-extension="${escapeHtml(
        row.extension
      )}" ${isSummary ? 'data-summary="true"' : ''}>${cells}</tr>`
    );
  }

  function renderOverview() {
    const table = els.overviewTable;
    renderTableHeader(table, OVERVIEW_COLUMNS, 'overview');
    const rows = [];
    for (const row of sortedOverviewRows()) {
      rows.push(renderOverviewRow(row, false));
    }
    if (state.data) {
      // The original keeps the summary row pinned at the end, whatever the sort.
      rows.push(renderOverviewRow(state.data.summary, true));
    }
    table.querySelector('tbody').innerHTML = rows.join('');
  }

  function renderFileType() {
    const table = els.fileTypeTable;
    renderTableHeader(table, FILE_COLUMNS, 'file');
    const row = currentRow();
    if (!row) {
      table.querySelector('tbody').innerHTML = '';
      return;
    }

    const body = [];
    for (const file of sortedFiles(row)) {
      const skipped = file.skipped ? ' skipped' : '';
      const name = file.skipped
        ? `<s>${escapeHtml(file.name)}</s>`
        : escapeHtml(file.name);
      const strike = (text) => (file.skipped ? `<s>${text}</s>` : text);
      const cells = [
        `<td class="name-cell" title="${escapeHtml(file.relativePath)}">${name}</td>`,
        `<td class="num">${strike(formatInteger(file.total))}</td>`,
        `<td class="num">${strike(formatInteger(file.code))}</td>`,
        `<td class="num">${strike(formatPercent(percentOf(file.code, file.total)))}</td>`,
        `<td class="num">${strike(formatInteger(file.comment))}</td>`,
        `<td class="num">${strike(
          formatPercent(percentOf(file.comment, file.total))
        )}</td>`,
        `<td class="num">${strike(formatInteger(file.blank))}</td>`,
        `<td class="num">${strike(formatPercent(percentOf(file.blank, file.total)))}</td>`,
      ].join('');
      body.push(
        `<tr class="file-row${skipped}" data-path="${escapeHtml(file.fsPath)}" ` +
          `title="${escapeHtml(file.fsPath)}">${cells}</tr>`
      );
    }

    // Summary row ("Total:") computed from all files of the extension, the
    // same way StatisticRowBeanFileType.addLOC aggregates them.
    const summary = row.files.reduce(
      (accumulator, file) => {
        accumulator.total += file.total;
        accumulator.code += file.code;
        accumulator.comment += file.comment;
        accumulator.blank += file.blank;
        return accumulator;
      },
      { total: 0, code: 0, comment: 0, blank: 0 }
    );

    const summaryCells = [
      '<td class="name-cell summary-label">Total:</td>',
      `<td class="num">${formatInteger(summary.total)}</td>`,
      `<td class="num">${formatInteger(summary.code)}</td>`,
      `<td class="num">${formatPercent(percentOf(summary.code, summary.total))}</td>`,
      `<td class="num">${formatInteger(summary.comment)}</td>`,
      `<td class="num">${formatPercent(percentOf(summary.comment, summary.total))}</td>`,
      `<td class="num">${formatInteger(summary.blank)}</td>`,
      `<td class="num">${formatPercent(percentOf(summary.blank, summary.total))}</td>`,
    ].join('');
    body.push(`<tr class="summary" data-summary="true">${summaryCells}</tr>`);

    table.querySelector('tbody').innerHTML = body.join('');
  }

  function renderBody() {
    ensureActiveTab();

    const hasData = Boolean(state.data);
    const hasRows = Boolean(state.data && state.data.rows.length > 0);
    const isOverview = state.activeTab === OVERVIEW_TAB;
    const hasTabRow = !isOverview && Boolean(currentRow());

    els.overviewTable.classList.toggle('hidden', !isOverview);
    els.fileTypeTable.classList.toggle('hidden', isOverview);
    els.overviewTable.classList.toggle('hidden-empty', !hasRows);
    els.fileTypeTable.classList.toggle('hidden-empty', !hasTabRow);
    els.empty.classList.toggle('hidden', !hasData || hasRows);

    if (isOverview) {
      renderOverview();
    } else {
      renderFileType();
    }
  }

  function renderStatus() {
    const data = state.data;
    if (!data) {
      els.scope.textContent = '';
      els.statusLeft.textContent = state.busy ? 'Calculating…' : '';
      els.statusRight.textContent = '';
      return;
    }

    const totals = data.totals;
    const skipped = data.rows.reduce(
      (sum, row) => sum + row.files.filter((file) => file.skipped).length,
      0
    );
    const time = new Date(data.generatedAt).toLocaleTimeString();

    let scope = data.root;
    if (data.roots.length > 1) {
      scope = `${data.roots.length} workspace folders`;
    }
    els.scope.textContent = scope;
    els.scope.title = data.roots.join('\n');

    const parts = [
      `${formatInteger(totals.files)} files`,
      `${formatInteger(totals.total)} lines`,
      `${formatInteger(totals.code)} code`,
      `${formatInteger(totals.comment)} comment`,
      `${formatInteger(totals.blank)} blank`,
    ];
    if (skipped > 0) {
      parts.push(`${formatInteger(skipped)} skipped`);
    }
    els.statusLeft.textContent = parts.join(' · ');
    els.statusRight.textContent = `scanned in ${formatInteger(
      data.durationMs
    )} ms · ${time}`;
    els.statusRight.title = `Files larger than ${formatKilobytes(
      data.maxFileSize
    )} are skipped.`;
  }

  function updateBusy() {
    els.progress.hidden = !state.busy;
    els.refresh.disabled = state.busy;
    els.export.disabled = state.busy;
    els.selection.disabled = state.busy;
  }

  function render() {
    renderTabs();
    renderBody();
    renderStatus();
    updateBusy();
  }

  function showError(message) {
    els.error.textContent = message;
    els.error.classList.remove('hidden');
  }

  function hideError() {
    els.error.classList.add('hidden');
  }

  /* ---------------------------------------------------------------------- */
  /* Events                                                                  */
  /* ---------------------------------------------------------------------- */

  els.tabs.addEventListener('click', (event) => {
    const tab = event.target.closest('.tab');
    if (!tab) {
      return;
    }
    state.activeTab = tab.dataset.tab;
    persist();
    render();
  });

  function bindSorting(table, section) {
    table.querySelector('thead').addEventListener('click', (event) => {
      const header = event.target.closest('th[data-sort]');
      if (!header) {
        return;
      }
      const key = header.dataset.sort;
      const current = state.sort[section];
      if (current.key === key) {
        current.dir = current.dir === 'asc' ? 'desc' : 'asc';
      } else {
        current.key = key;
        current.dir = key === 'extension' || key === 'name' ? 'asc' : 'desc';
      }
      persist();
      renderBody();
    });
  }

  bindSorting(els.overviewTable, 'overview');
  bindSorting(els.fileTypeTable, 'file');

  els.overviewTable.addEventListener('dblclick', (event) => {
    const row = event.target.closest('tr[data-extension]');
    if (!row || row.dataset.summary === 'true') {
      return;
    }
    const extension = row.dataset.extension;
    if (availableTabs().includes(extension)) {
      state.activeTab = extension;
      persist();
      render();
    } else {
      vscode.postMessage({ type: 'openExtension', extension });
    }
  });

  els.fileTypeTable.addEventListener('dblclick', (event) => {
    const row = event.target.closest('tr[data-path]');
    if (row && row.dataset.path) {
      vscode.postMessage({ type: 'open', fsPath: row.dataset.path });
    }
  });

  els.refresh.addEventListener('click', () => {
    vscode.postMessage({ type: 'refresh' });
  });

  els.export.addEventListener('click', () => {
    vscode.postMessage({ type: 'export' });
  });

  els.selection.addEventListener('click', () => {
    vscode.postMessage({ type: 'selection' });
  });

  els.settings.addEventListener('click', () => {
    vscode.postMessage({ type: 'settings' });
  });

  window.addEventListener('message', (event) => {
    const message = event.data || {};
    switch (message.type) {
      case 'data':
        hideError();
        state.data = message.data;
        ensureActiveTab();
        render();
        break;
      case 'busy':
        state.busy = Boolean(message.busy);
        renderStatus();
        updateBusy();
        break;
      case 'error':
        showError(message.message || 'Unknown error');
        break;
      default:
        break;
    }
  });

  /* ---------------------------------------------------------------------- */
  /* Init                                                                    */
  /* ---------------------------------------------------------------------- */

  restoreState();
  render();
  vscode.postMessage({ type: 'ready' });
})();
