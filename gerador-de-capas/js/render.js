/**
 * Desenho das capas em <canvas>. Lê todas as medidas de CapasConfig.formats[x].layout.
 * Textos fixos têm o tamanho calibrado pela largura que ocupam nas referências;
 * textos variáveis (faixa, banca, quantidade) reduzem sozinhos se ficarem longos.
 */
window.CapasRender = (function () {
  const C = window.CapasConfig, U = window.CapasUtils;
  const F = C.fonts, T = C.texts;
  let fontsReady = null;

  function loadFonts() {
    if (!fontsReady) {
      fontsReady = Promise.all(C.fontsToLoad.map(f => document.fonts.load(f, 'ÁÃÇÉÕ+0123456789 ABCabc')))
        .catch(() => {});
    }
    return fontsReady;
  }

  const font = (weight, size, family) => `${weight} ${size}px ${family}`;

  /** Tamanho de fonte para que "text" ocupe exatamente targetW. */
  function sizeForWidth(ctx, text, weight, family, targetW) {
    ctx.font = font(weight, 100, family);
    return (targetW * 100) / ctx.measureText(text).width;
  }
  function widthAt(ctx, text, weight, family, size) {
    ctx.font = font(weight, size, family);
    return ctx.measureText(text).width;
  }

  /* ---------- Blocos da capa ---------- */

  function drawBackground(ctx, L, W, H) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, L.bg.top);
    g.addColorStop(L.bg.stop, L.bg.bottom);
    g.addColorStop(1, L.bg.bottom);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  function drawLogo(ctx, L, logo) {
    if (!logo) return;                         // prévia sem imagem ainda
    const b = L.logo;
    const k = Math.min(b.w / logo.width, b.h / logo.height);
    const w = logo.width * k, h = logo.height * k;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(logo, b.x + (b.w - w) / 2, b.y + (b.h - h) / 2, w, h);
  }

  function drawPill(ctx, L, pal) {
    const p = L.pill;
    ctx.fillStyle = pal.main;
    ctx.beginPath(); ctx.roundRect(p.x, p.y, p.w, p.h, p.r); ctx.fill();
    const size = sizeForWidth(ctx, T.pill, 400, F.display, p.textW);
    ctx.font = font(400, size, F.display);
    ctx.fillStyle = U.textOn(pal.main);
    ctx.textAlign = 'left';
    ctx.fillText(T.pill, p.textX, p.baseline);
  }

  function drawTitle(ctx, L, pal) {
    const t = L.title;
    const size = sizeForWidth(ctx, T.title, 400, F.display, t.w);
    ctx.font = font(400, size, F.display);
    ctx.fillStyle = pal.main;
    ctx.textAlign = 'left';
    ctx.fillText(T.title, t.x, t.baseline);
  }

  /** Quebra gulosa: preenche a linha até o limite e passa para a próxima. */
  function wrapWords(ctx, text, maxW) {
    const words = text.split(/\s+/).filter(Boolean);
    const lines = [];
    let cur = '';
    for (const w of words) {
      const test = cur ? cur + ' ' + w : w;
      if (cur && ctx.measureText(test).width > maxW) { lines.push(cur); cur = w; } else cur = test;
    }
    if (cur) lines.push(cur);
    return lines;
  }

  function drawBand(ctx, L, W, d) {
    const { y, h } = L.band;
    const maxW = W * 0.93;
    ctx.fillStyle = d.bandColor;
    ctx.fillRect(0, y, W, h);
    ctx.fillStyle = d.bandText;
    ctx.textAlign = 'center';

    // shrink: reduz o tamanho até a linha caber em maxW
    const shrink = (text, weight, size) => {
      const w = widthAt(ctx, text, weight, F.band, size);
      return w > maxW ? size * maxW / w : size;
    };
    const line = (text, weight, size, baseline) => {
      ctx.font = font(weight, size, F.band);
      ctx.fillText(text, W / 2, baseline);
    };

    const title = d.faixa, sub = d.sub;

    if (sub) {                                   // título grande + subtítulo
      line(title, 800, shrink(title, 800, 0.656 * h), y + 0.532 * h);
      line(sub, 700, shrink(sub, 700, 0.39 * h), y + 0.952 * h);
      return;
    }

    const one = shrink(title, 800, 0.656 * h);   // só título: uma linha grande, se couber confortável
    if (one >= 0.45 * h) {
      line(title, 800, one, y + h / 2 + 0.35 * one);
      return;
    }

    let s = 0.478 * h, lines;                    // senão, até 2 linhas, reduzindo se preciso
    for (;;) {
      ctx.font = font(800, s, F.band);
      lines = wrapWords(ctx, title, maxW);
      const widest = Math.max(...lines.map(l => ctx.measureText(l).width));
      if ((lines.length <= 2 && widest <= maxW) || s < 8) break;
      s *= 0.96;
    }
    const lh = 0.92 * s;
    const first = y + h / 2 - (lh * (lines.length - 1) + 0.7 * s) / 2 + 0.7 * s;
    lines.forEach((l, i) => line(l, 800, s, first + i * lh));
  }

  function drawBanca(ctx, L, pal, name) {
    const b = L.banca;
    let size = sizeForWidth(ctx, T.banca, 400, F.banca, b.labelW);
    let labW = widthAt(ctx, T.banca, 400, F.banca, size);
    let nameW = widthAt(ctx, name, 400, F.banca, size);
    let gap = b.gap;
    const total = labW + gap + nameW;
    if (total > b.maxW) {
      const k = b.maxW / total;
      size *= k; labW *= k; nameW *= k; gap *= k;
    }
    const x = b.cx - (labW + gap + nameW) / 2;
    ctx.font = font(400, size, F.banca);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#000000';
    ctx.fillText(T.banca, x, b.baseline);
    ctx.fillStyle = pal.accent;
    ctx.fillText(name, x + labW + gap, b.baseline);
  }

  /** Quadrilátero com cantos arredondados (cada canto com seu raio). */
  function roundedQuad(ctx, p, r) {
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const m = mid(p[0], p[1]);
    ctx.beginPath();
    ctx.moveTo(m[0], m[1]);
    ctx.arcTo(p[1][0], p[1][1], p[2][0], p[2][1], r[1]);
    ctx.arcTo(p[2][0], p[2][1], p[3][0], p[3][1], r[2]);
    ctx.arcTo(p[3][0], p[3][1], p[0][0], p[0][1], r[3]);
    ctx.arcTo(p[0][0], p[0][1], p[1][0], p[1][1], r[0]);
    ctx.closePath();
  }

  function drawBox(ctx, L, pal, qty) {
    const B = L.box;
    ctx.fillStyle = pal.secondary;
    roundedQuad(ctx, B.quad, B.radii);
    ctx.fill();
    ctx.fillStyle = U.textOn(pal.secondary);

    // quantidade: calibrada pela largura de "+100"; cresce pouco se tiver mais dígitos
    let size = sizeForWidth(ctx, T.qtyRef, 400, F.display, B.qty.w);
    const txt = '+' + qty;
    const w = widthAt(ctx, txt, 400, F.display, size);
    if (w > B.qty.w * 1.45) size *= (B.qty.w * 1.45) / w;
    ctx.font = font(400, size, F.display);
    ctx.textAlign = 'left';
    ctx.fillText(txt, B.qty.x, B.qty.baseline);

    const ls = sizeForWidth(ctx, T.box, 400, F.display, B.label.w);
    ctx.font = font(400, ls, F.display);
    ctx.textAlign = 'right';
    ctx.fillText(T.box, B.label.right, B.label.baseline);
  }

  /* ---------- API ---------- */

  /**
   * @param fmt     item de CapasConfig.formats
   * @param d       { faixa, sub, banca, qty }
   * @param pal     item de CapasConfig.palettes
   * @param logo    canvas da imagem sem fundo
   * @returns canvas já no tamanho final (width×scale, height×scale)
   */
  async function render(fmt, d, pal, logo) {
    await loadFonts();
    const L = fmt.layout, W = fmt.width, H = fmt.height;
    const cv = document.createElement('canvas');
    cv.width = W * fmt.scale; cv.height = H * fmt.scale;
    const ctx = cv.getContext('2d');
    ctx.scale(fmt.scale, fmt.scale);
    ctx.textBaseline = 'alphabetic';

    // Faixa: usa a cor da paleta (com o texto definido nela). Se a cor foi personalizada,
    // o texto passa a ser preto ou branco automaticamente, conforme o contraste.
    const bandColor = d.bandColor || pal.band;
    const bandText = bandColor.toLowerCase() === pal.band.toLowerCase() ? pal.bandText : U.textOn(bandColor);

    const data = {
      bandColor, bandText,
      faixa: d.faixa.toLocaleUpperCase('pt-BR'),
      sub: (d.sub || '').toLocaleUpperCase('pt-BR'),
      banca: d.banca.toLocaleUpperCase('pt-BR'),
      qty: d.qty
    };

    drawBackground(ctx, L, W, H);
    drawLogo(ctx, L, logo);
    drawPill(ctx, L, pal);
    drawTitle(ctx, L, pal);
    drawBand(ctx, L, W, data);
    drawBanca(ctx, L, pal, data.banca);
    drawBox(ctx, L, pal, data.qty);
    return cv;
  }

  return { render };
})();
