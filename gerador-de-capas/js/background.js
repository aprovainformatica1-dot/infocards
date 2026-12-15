/**
 * Remoção de fundo no navegador (biblioteca @imgly/background-removal).
 * Gratuita, sem chave de API, nada é enviado para servidor próprio.
 * Na primeira vez baixa o modelo de IA (algumas dezenas de MB); depois fica em cache do navegador.
 */
window.CapasBackground = (function () {
  const LIB_URL = 'https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.5.5/+esm';
  const MAX_SIDE = 2000;
  let libPromise = null;

  function loadLib() {
    if (!libPromise) libPromise = import(LIB_URL).catch(e => { libPromise = null; throw e; });
    return libPromise;
  }

  /** Lê o arquivo e reduz se for muito grande (acelera e economiza memória). */
  async function toBlobLimited(file) {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    const ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close && bmp.close();
    return window.CapasUtils.canvasToBlob(c);
  }

  /** Corta as bordas totalmente transparentes. */
  async function trim(blob) {
    const bmp = await createImageBitmap(blob);
    const c = document.createElement('canvas');
    c.width = bmp.width; c.height = bmp.height;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(bmp, 0, 0);
    const { data, width, height } = ctx.getImageData(0, 0, c.width, c.height);
    let x0 = width, y0 = height, x1 = -1, y1 = -1;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (data[(y * width + x) * 4 + 3] > 10) {
          if (x < x0) x0 = x; if (x > x1) x1 = x;
          if (y < y0) y0 = y; if (y > y1) y1 = y;
        }
      }
    }
    if (x1 < 0) throw new Error('A imagem ficou vazia depois de remover o fundo.');
    const out = document.createElement('canvas');
    out.width = x1 - x0 + 1; out.height = y1 - y0 + 1;
    out.getContext('2d').drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
    return out;
  }

  /** Remove o fundo. onProgress(key, atual, total) é opcional. Retorna um canvas com transparência real. */
  async function remove(file, onProgress) {
    const lib = await loadLib();
    const input = await toBlobLimited(file);
    const out = await lib.removeBackground(input, {
      output: { format: 'image/png' },
      progress: (key, cur, tot) => onProgress && onProgress(key, cur, tot)
    });
    return trim(out);
  }

  /** Alternativa: usa a imagem como enviada (só reduz e corta as bordas transparentes, se houver). */
  async function useOriginal(file) {
    return trim(await toBlobLimited(file));
  }

  return { remove, useOriginal };
})();
