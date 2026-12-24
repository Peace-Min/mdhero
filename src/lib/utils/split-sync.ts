import {
  blockAnchorsIn,
  clamp01,
  fractionalLineAtOffset,
  interpolate,
  lineAtOffset,
  measureLineOffsets,
  pixelAtLine,
} from "./scroll-sync";

/**
 * Two-way scroll sync between the split-mode editor and its live preview (#74).
 *
 * Both panes speak "editor scrollTop". The preview translates it through the
 * source line both show at the top (see `previewTopFor`), and back through the
 * same function, so the panes agree whichever one the user scrolls.
 *
 * The one thing that goes wrong with two-way sync is the echo: driving pane B
 * fires B's own scroll event, which would drive A back, which fires A's scroll
 * event… so after driving a pane its scroll events are ignored for a short
 * window. A user scroll on that pane inside the window is dropped, which is
 * invisible; a feedback loop is not.
 */

export interface SyncPane {
  /** Where this pane is, as the editor scrollTop that shows the same place. */
  readPosition(): number;
  /** Scroll this pane to the place the editor shows at `position`. */
  scrollToPosition(position: number): void;
}

export interface SplitSync {
  onEditorScroll(): void;
  onPreviewScroll(): void;
  /** Force preview to follow the editor, e.g. right after the preview re-rendered. */
  syncFromEditor(): void;
  dispose(): void;
}

/** How long a pane's own scroll events are ignored after it was driven. */
export const ECHO_WINDOW_MS = 150;

export function createSplitSync(
  editor: SyncPane,
  preview: SyncPane,
  now: () => number = () => performance.now()
): SplitSync {
  let muteEditorUntil = 0;
  let mutePreviewUntil = 0;
  let disposed = false;

  function drive(from: SyncPane, to: SyncPane, target: "editor" | "preview") {
    const position = from.readPosition();
    if (target === "preview") mutePreviewUntil = now() + ECHO_WINDOW_MS;
    else muteEditorUntil = now() + ECHO_WINDOW_MS;
    to.scrollToPosition(position);
  }

  return {
    onEditorScroll() {
      if (disposed || now() < muteEditorUntil) return;
      drive(editor, preview, "preview");
    },
    onPreviewScroll() {
      if (disposed || now() < mutePreviewUntil) return;
      drive(preview, editor, "editor");
    },
    syncFromEditor() {
      if (disposed) return;
      drive(editor, preview, "preview");
    },
    dispose() {
      disposed = true;
    },
  };
}

/**
 * The preview scrollTop that goes with an editor scrollTop: `byLine`, the place
 * where both show the same source line at the top. Over the editor's last
 * screenful it eases towards the preview's own end, so both reach the bottom
 * together. With the tops aligned all the way down, the end of the document
 * stayed below the preview's edge whenever it is taller there than the source.
 */
export function previewTopFor(
  editorTop: number,
  editorMax: number,
  editorHeight: number,
  previewMax: number,
  byLine: (editorTop: number) => number
): number {
  const top = Math.min(byLine(editorTop), previewMax);
  const zone = Math.min(editorHeight, editorMax);
  if (zone <= 0) return top;
  return top + clamp01((editorTop - (editorMax - zone)) / zone) * (previewMax - top);
}

/** The largest `x` in 0..max with `f(x) <= y`, for an `f` that never decreases. */
export function invert(f: (x: number) => number, y: number, max: number): number {
  if (y <= 0) return 0;
  if (f(max) <= y) return max;
  let lo = 0;
  let hi = max;
  while (hi - lo > 0.25) {
    const mid = (lo + hi) / 2;
    if (f(mid) <= y) lo = mid;
    else hi = mid;
  }
  return lo;
}

/**
 * Wire a textarea and a scrolling preview container together. Returns the
 * controller; call `dispose()` when leaving split mode.
 *
 * Line offsets for the textarea come from an off-screen mirror (see
 * `measureLineOffsets`) and are cached until the text or the pane width
 * changes, so a scroll costs a few binary searches, not a layout pass.
 */
export function attachSplitSync(textarea: HTMLTextAreaElement, preview: HTMLElement): SplitSync {
  let cachedText: string | null = null;
  let cachedWidth = -1;
  let cachedOffsets: number[] = [];
  const offsets = (): number[] => {
    const text = textarea.value;
    const width = textarea.clientWidth;
    if (text !== cachedText || width !== cachedWidth) {
      cachedText = text;
      cachedWidth = width;
      cachedOffsets = measureLineOffsets(textarea, text);
    }
    return cachedOffsets;
  };

  const maxTop = (el: HTMLElement) => Math.max(0, el.scrollHeight - el.clientHeight);
  /** editor scrollTop → preview scrollTop, as both panes are laid out now. */
  const mapping = () => {
    const lines = offsets();
    const anchors = blockAnchorsIn(preview, lines.length);
    const editorMax = maxTop(textarea);
    const previewMax = maxTop(preview);
    const height = textarea.clientHeight;
    const byLine = (top: number) => interpolate(anchors, "line", "y", fractionalLineAtOffset(lines, top));
    return {
      anchors,
      editorMax,
      previewTop: (top: number) => previewTopFor(top, editorMax, height, previewMax, byLine),
    };
  };

  const editorPane: SyncPane = {
    readPosition: () => textarea.scrollTop,
    scrollToPosition: (top) => {
      textarea.scrollTop = Math.round(top);
    },
  };
  const previewPane: SyncPane = {
    readPosition: () => {
      // scrollTop can stop a fraction of a pixel short of the end.
      const atEnd = preview.scrollTop >= maxTop(preview) - 1;
      const { editorMax, previewTop } = mapping();
      return atEnd ? editorMax : invert(previewTop, preview.scrollTop, editorMax);
    },
    scrollToPosition: (top) => {
      const { anchors, previewTop } = mapping();
      preview.scrollTop = withCaretInView(previewTop(top), top, anchors);
    },
  };

  /**
   * While typing, moves `previewTop` just enough to keep the line being typed
   * in view: a short source can fit the editor and still be a tall preview.
   * Only after a re-render; a scroll follows the scroll.
   */
  let typing = false;
  function withCaretInView(previewTop: number, editorTop: number, anchors: ReturnType<typeof blockAnchorsIn>): number {
    if (!typing || document.activeElement !== textarea) return previewTop;
    const lines = offsets();
    const line = textarea.value.slice(0, textarea.selectionEnd).split("\n").length - 1;
    const caretY = pixelAtLine(lines, line);
    if (caretY < lines[lineAtOffset(lines, editorTop)] || caretY > editorTop + textarea.clientHeight) return previewTop;
    const top = interpolate(anchors, "line", "y", line);
    const bottom = interpolate(anchors, "line", "y", line + 1);
    return Math.min(Math.max(previewTop, bottom - preview.clientHeight), top);
  }

  const sync = createSplitSync(editorPane, previewPane);
  const onEditor = () => sync.onEditorScroll();
  const onPreview = () => sync.onPreviewScroll();
  textarea.addEventListener("scroll", onEditor, { passive: true });
  preview.addEventListener("scroll", onPreview, { passive: true });

  return {
    ...sync,
    syncFromEditor() {
      typing = true;
      sync.syncFromEditor();
      typing = false;
    },
    dispose() {
      textarea.removeEventListener("scroll", onEditor);
      preview.removeEventListener("scroll", onPreview);
      sync.dispose();
    },
  };
}
