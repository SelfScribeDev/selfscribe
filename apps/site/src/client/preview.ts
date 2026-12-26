// A rendered document in a shadow root: the document's CSS (rule styles, D41) cannot touch
// the site, and the site's CSS cannot touch the document. Typography comes from doc.css,
// linked inside the shadow root; colours inherit through CSS variables. The document's
// `set style` (D79) becomes the page's classes, drawn by the shared styles.css.

import { previewHtml, type EngineResult } from 'selfscribe-cm6';
import { styleClasses, styleValue, styleWords } from 'selfscribe/styles';
import { applyPageVars, pageVars } from '../shared/page-vars.ts';

export class ShadowPreview {
  /** The element that holds the rendered blocks (and scrolls, when the host is sized). */
  readonly content: HTMLElement;
  /** The page around it (`.self-page.self-s-WORD`). */
  readonly page: HTMLElement;

  constructor(host: HTMLElement, extraClass = '') {
    const root = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
    root.replaceChildren();
    const links = ['assets/doc.css', 'assets/styles.css'].map((href) => {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = new URL(href, document.baseURI).href;
      return link;
    });
    this.page = document.createElement('div');
    this.page.className = 'self-page';
    this.content = document.createElement('div');
    this.content.className = `self-doc self-preview ${extraClass}`.trim();
    this.page.append(this.content);
    root.append(...links, this.page);
  }

  update(result: EngineResult): void {
    const words = styleWords(styleValue(result.settings));
    const page = `self-page ${styleClasses(words)}`.trim();
    if (this.page.className !== page) this.page.className = page;
    // `set currency` and `set dates`, for the data views drawn over the engine's HTML.
    applyPageVars(this.page, pageVars(result.settings));
    // Engine HTML: text and attributes escaped, elements and URLs allowlisted (D39, D43).
    this.content.innerHTML = previewHtml(result);
  }
}
