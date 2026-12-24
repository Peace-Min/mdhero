/**
 * A <textarea> only ever holds `\n`, whatever the file uses. These two keep a
 * Windows file's `\r\n` from being lost on the way through the editor.
 */

/** `text` as a <textarea> would hold it. */
export function toEditorText(text: string): string {
  return text.includes("\r") ? text.replace(/\r\n?/g, "\n") : text;
}

/**
 * The editor's `text` with the line endings of `original`, the file as saved.
 * Text that matches the file gives back the file exactly; otherwise a file with
 * mixed endings gets the one it uses most.
 */
export function withLineEndingsOf(original: string, text: string): string {
  if (text === toEditorText(original)) return original;
  const windows = original.split("\r\n").length - 1;
  const all = original.split("\n").length - 1;
  return windows * 2 >= all ? text.replace(/\n/g, "\r\n") : text;
}
