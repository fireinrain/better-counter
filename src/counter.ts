import type { LineStats } from './types';

/**
 * Splits a file into lines the same way the original `readLineSafe` does:
 * line terminators are LF (`\n`), CRLF (`\r\n`) and lone CR (`\r`). A trailing
 * terminator does not produce an extra empty line, and an empty file has zero
 * lines.
 */
export function splitLines(text: string): string[] {
  if (text.length === 0) {
    return [];
  }
  const lines = text.split(/\r\n|\r|\n/);
  if (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop();
  }
  return lines;
}

/**
 * Classifies every line as blank, comment or code.
 *
 * This is a faithful port of `StatisticCalculationService.getLOCBean`
 * (Statistic 5.4.1). It is deliberately language-agnostic and does not parse
 * string literals: the original simply inspects trimmed lines for the known
 * comment markers.
 */
export function countLines(text: string, maxLineLength: number): LineStats {
  let total = 0;
  let blank = 0;
  let comment = 0;
  let code = 0;
  let isInComment = false;

  for (let raw of splitLines(text)) {
    if (maxLineLength > 0 && raw.length > maxLineLength) {
      raw = raw.slice(0, maxLineLength);
    }

    total += 1;
    const line = raw.trim();

    // Empty line.
    if (line.length === 0) {
      blank += 1;
      continue;
    }

    // Line comment. Note this happens before the block-comment check, exactly
    // like the original implementation.
    if (line.startsWith('//') || line.startsWith('#')) {
      comment += 1;
      continue;
    }

    // Inside a block comment: ends when the line contains one of the markers.
    if (isInComment) {
      comment += 1;
      if (
        !line.includes('*/') &&
        !line.includes('"""') &&
        !line.includes("'''") &&
        !line.includes('-->')
      ) {
        continue;
      }
      isInComment = false;
      continue;
    }

    // A line that is exactly a triple-quote delimiter opens a block comment.
    if (line === '"""' || line === "'''") {
      comment += 1;
      isInComment = true;
      continue;
    }

    // Single-line block comment such as `/* ... */`, `""" ... """`, `<!-- -->`.
    if (
      (line.startsWith('/*') && line.endsWith('*/')) ||
      (line.startsWith('"""') && line.endsWith('"""')) ||
      (line.startsWith('<!--') && line.endsWith('-->'))
    ) {
      comment += 1;
      continue;
    }

    // Opening marker of a multi-line block comment.
    if (
      line.startsWith('/*') ||
      line.startsWith('"""') ||
      line.startsWith('<!--')
    ) {
      comment += 1;
      if (
        line.includes('*/') &&
        line.includes('"""') &&
        line.includes('-->')
      ) {
        continue;
      }
      isInComment = true;
      continue;
    }

    code += 1;
  }

  return { total, blank, comment, code };
}

/** Returns true when the file should be counted as "skipped" (too large). */
export function isSkipped(size: number, maxFileSize: number): boolean {
  return size > maxFileSize;
}
