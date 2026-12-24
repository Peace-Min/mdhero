/**
 * Markdown formatting shortcuts for the editor (#208): Cmd/Ctrl+B, I, K and
 * Shift+X. Each one turns the document and selection into a single
 * replacement, so the editor can apply it as one undoable edit.
 */

import type { TextSelection } from "./edit-history";

/** Replace `start`..`end` with `text`, then select `selection`. */
export interface FormatEdit {
  start: number;
  end: number;
  text: string;
  selection: TextSelection;
}

type Format = (doc: string, selection: TextSelection) => FormatEdit;

/** The selection without the whitespace at its ends. */
function trimmed(doc: string, { start, end }: TextSelection): TextSelection {
  while (start < end && /\s/.test(doc[start]!)) start++;
  while (end > start && /\s/.test(doc[end - 1]!)) end--;
  return { start, end };
}

/** Wraps the selection in `marker`, or removes the marker if the selection already has it. */
export function toggleEmphasis(doc: string, selection: TextSelection, marker: string): FormatEdit {
  // A double-click on Windows selects a word with its trailing space, and `**word **` is not bold.
  const { start, end } = trimmed(doc, selection);
  const length = marker.length;
  const selected = doc.slice(start, end);

  if (start >= length && doc.slice(start - length, start) === marker && doc.slice(end, end + length) === marker) {
    return { start: start - length, end: end + length, text: selected, selection: { start: start - length, end: end - length } };
  }
  if (selected.length >= 2 * length && selected.startsWith(marker) && selected.endsWith(marker)) {
    const inner = selected.slice(length, -length);
    return { start, end, text: inner, selection: { start, end: start + inner.length } };
  }
  return { start, end, text: marker + selected + marker, selection: { start: start + length, end: end + length } };
}

/** Makes the selection the text of a link and selects the url placeholder, ready to type over. */
export function insertLink(doc: string, selection: TextSelection): FormatEdit {
  const { start, end } = trimmed(doc, selection);
  const label = doc.slice(start, end);
  if (!label) return { start, end, text: "[](url)", selection: { start: start + 1, end: start + 1 } };
  const urlAt = start + label.length + "[](".length;
  return { start, end, text: `[${label}](url)`, selection: { start: urlAt, end: urlAt + "url".length } };
}

/** The formatting a Cmd/Ctrl shortcut applies, by the letter it was typed with. */
export function formatForShortcut(letter: string, shift: boolean): Format | undefined {
  if (shift) return letter === "x" ? (doc, selection) => toggleEmphasis(doc, selection, "~~") : undefined;
  if (letter === "b") return (doc, selection) => toggleEmphasis(doc, selection, "**");
  if (letter === "i") return (doc, selection) => toggleEmphasis(doc, selection, "_");
  if (letter === "k") return insertLink;
  return undefined;
}

// --- Format toolbar ---------------------------------------------------------
// The buttons above the editor, for people who don't know the Markdown syntax.
// Same contract as the shortcuts: one replacement per click.

/** The whole lines the selection touches. A selection that ends right after a
 *  newline (a triple-click) does not reach into the next line. */
function selectedLines(doc: string, { start, end }: TextSelection): TextSelection {
  if (end > start && doc[end - 1] === "\n") end--;
  const from = doc.lastIndexOf("\n", start - 1) + 1;
  const to = doc.indexOf("\n", end);
  return { start: start === 0 ? 0 : from, end: to === -1 ? doc.length : to };
}

/** Rewrites the selected lines. A caret keeps its place in the text; a
 *  selection grows to the lines, so the next button acts on the same ones. */
function rewriteLines(doc: string, selection: TextSelection, rewrite: (lines: string[]) => string[]): FormatEdit {
  const { start, end } = selectedLines(doc, selection);
  const text = rewrite(doc.slice(start, end).split("\n")).join("\n");
  const newEnd = start + text.length;
  if (selection.start !== selection.end) return { start, end, text, selection: { start, end: newEnd } };
  const caret = Math.max(start, newEnd - (end - selection.start));
  return { start, end, text, selection: { start: caret, end: caret } };
}

/** Blank lines inside a selection of several lines are left alone. */
const isSkipped = (line: string, lines: string[]) => lines.length > 1 && !line.trim();

const HEADING = /^ {0,3}(#{1,6})(?:[ \t]+|$)/;

/** Makes the lines headings of `level`, or plain text if they already are. */
export function toggleHeading(doc: string, selection: TextSelection, level: number): FormatEdit {
  return rewriteLines(doc, selection, (lines) => {
    const used = lines.filter((line) => !isSkipped(line, lines));
    const remove = used.every((line) => HEADING.exec(line)?.[1]!.length === level);
    return lines.map((line) => {
      if (isSkipped(line, lines)) return line;
      const text = line.replace(HEADING, "");
      return remove ? text : `${"#".repeat(level)} ${text}`;
    });
  });
}

export type ListKind = "bullet" | "numbered" | "task";

const LIST_ITEM = /^(\s*)(?:([-*+])|\d{1,9}[.)])[ \t]+(\[[ xX]\][ \t]+)?/;

function listKind(line: string): ListKind | null {
  const match = LIST_ITEM.exec(line);
  if (!match) return null;
  return match[3] ? "task" : match[2] ? "bullet" : "numbered";
}

/** Makes the lines a list of `kind`, converts another kind to it, or removes it. */
export function toggleList(doc: string, selection: TextSelection, kind: ListKind): FormatEdit {
  return rewriteLines(doc, selection, (lines) => {
    const remove = lines.filter((line) => !isSkipped(line, lines)).every((line) => listKind(line) === kind);
    let number = 0;
    return lines.map((line) => {
      if (isSkipped(line, lines)) return line;
      const indent = /^\s*/.exec(line)![0];
      const text = LIST_ITEM.test(line) ? line.replace(LIST_ITEM, "") : line.slice(indent.length);
      if (remove) return indent + text;
      const marker = kind === "bullet" ? "- " : kind === "task" ? "- [ ] " : `${++number}. `;
      return indent + marker + text;
    });
  });
}

/** Quotes the lines, blank ones included so they stay one quote, or unquotes them. */
export function toggleQuote(doc: string, selection: TextSelection): FormatEdit {
  return rewriteLines(doc, selection, (lines) => {
    const remove = lines.every((line) => line.startsWith(">"));
    return lines.map((line) => (remove ? line.replace(/^> ?/, "") : `> ${line}`));
  });
}

/** Like insertLink, with the selection as the image's description. */
export function insertImage(doc: string, selection: TextSelection): FormatEdit {
  const { start, end, text, selection: placed } = insertLink(doc, selection);
  return { start, end, text: `!${text}`, selection: { start: placed.start + 1, end: placed.end + 1 } };
}

/** Fences the selected lines, with a longer fence than any they contain. */
export function insertCodeBlock(doc: string, selection: TextSelection): FormatEdit {
  const { start, end } = selectedLines(doc, selection);
  const code = doc.slice(start, end);
  const longest = Math.max(2, ...(code.match(/`{3,}/g) ?? []).map((run) => run.length));
  const fence = "`".repeat(longest + 1);
  const codeAt = start + fence.length + 1;
  return { start, end, text: `${fence}\n${code}\n${fence}`, selection: { start: codeAt, end: codeAt + code.length } };
}

/** Puts `block` after the current line with a blank line on both sides: a table
 *  needs one to be a table, and `---` under text would make it a heading. */
function insertBlock(doc: string, selection: TextSelection, block: string, select?: TextSelection): FormatEdit {
  const line = selectedLines(doc, { start: selection.end, end: selection.end });
  const onBlankLine = !doc.slice(line.start, line.end).trim();
  const start = onBlankLine ? line.start : line.end;
  const above = doc.slice(0, start);
  const below = doc.slice(line.end);
  const before = onBlankLine ? (!above || /(?:^|\n)[ \t]*\n$/.test(above) ? "" : "\n") : "\n\n";
  const after = !below ? "\n" : /^\n[ \t]*(?:\n|$)/.test(below) ? "" : "\n";
  const blockAt = start + before.length;
  const caret = blockAt + block.length + 1;
  return {
    start,
    end: line.end,
    text: before + block + after,
    selection: select ? { start: blockAt + select.start, end: blockAt + select.end } : { start: caret, end: caret },
  };
}

export function insertRule(doc: string, selection: TextSelection): FormatEdit {
  return insertBlock(doc, selection, "---");
}

/** A 2x2 table with its first header selected, ready to type over. */
export function insertTable(doc: string, selection: TextSelection, header: string): FormatEdit {
  const block = `| ${header} 1 | ${header} 2 |\n| --- | --- |\n|  |  |\n|  |  |`;
  return insertBlock(doc, selection, block, { start: 2, end: 2 + `${header} 1`.length });
}
