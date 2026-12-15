/** Funções utilitárias (sem dependência de tela). */
window.CapasUtils = (function () {
  function hexToRgb(hex) {
    const h = hex.replace('#', '');
    const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function luminance(hex) {
    const [r, g, b] = hexToRgb(hex).map(v => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  /** Escolhe preto ou branco, o que tiver maior contraste sobre a cor de fundo. */
  function textOn(bgHex) {
    const L = luminance(bgHex);
    const contrastBlack = (L + 0.05) / 0.05;
    const contrastWhite = 1.05 / (L + 0.05);
    return contrastBlack >= contrastWhite ? '#000000' : '#FFFFFF';
  }
  function slug(text) {
    const s = (text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    return s || 'concurso';
  }
  function canvasToBlob(canvas, type = 'image/png') {
    return new Promise((res, rej) => canvas.toBlob(b => (b ? res(b) : rej(new Error('Falha ao gerar o PNG'))), type));
  }
  async function download(canvas, filename) {
    const blob = await canvasToBlob(canvas);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  return { textOn, slug, canvasToBlob, download };
})();
