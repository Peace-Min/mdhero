const POLICY = "img-src 'self' data: blob: asset: http://asset.localhost";

/**
 * Stop documents from loading images off the internet, which happens without a
 * click and tells the image's server the document was opened.
 *
 * A second Content-Security-Policy can only narrow the app's own, so this
 * covers every way a document can name an image (<img>, srcset, CSS, SVG,
 * Mermaid) without listing them. A policy cannot be lifted once added: turning
 * web images back on takes effect at the next launch.
 */
export function blockWebImages(): void {
  if (document.head.querySelector("meta[data-web-images]")) return;
  const meta = document.createElement("meta");
  meta.httpEquiv = "Content-Security-Policy";
  meta.content = POLICY;
  meta.dataset.webImages = "blocked";
  document.head.append(meta);
}
