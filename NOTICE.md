# Attribution and redistribution

PaperShelf Translator 1.0.0, Windows x64. Distributed under the GNU Affero General Public License v3.0. See [LICENSE](LICENSE).

- The application overlay in `app/gui.py`, `app/const.py` and `app/translation_cache.py` is based on [PDFMathTranslate-next 2.10.2](https://github.com/PDFMathTranslate-next/PDFMathTranslate-next/tree/v2.10.2). Modifications include the reading interface, local library integration, translation workflow and portable data directories.
- `app/babeldoc_const.py` is derived from [BabelDOC 0.7.1](https://github.com/funstory-ai/BabelDOC). The asset cache is redirected to the application data directory. Upstream software retains its original copyright and license.
- The build bundles the browser components of [PDF.js](https://github.com/mozilla/pdf.js) 5.4.624 from pdfjs-dist. Its Apache 2.0 license and accompanying font and CMap notices ship with the reader. The build-only SVG renderer is @resvg/resvg-js.
- The upstream Windows runtime is obtained separately at first launch or supplied by the user as the exact ZIP identified in README.md. It retains all upstream license files. No runtime from a configured user installation is bundled.
- Modified source and build scripts for this release are available to repository users in the tagged source tree. When sharing a build, provide its corresponding sources and preserve license notices.
