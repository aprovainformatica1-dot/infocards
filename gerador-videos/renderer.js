/* renderer.js
 * Desenha UM quadro do vídeo (1080x1920) com a identidade DevMapas.
 * Prévia e exportação chamam a mesma função: desenharQuadro().
 *
 * Para ser rápido, os elementos pesados (caixa do enunciado, alternativas,
 * fundo) são desenhados uma vez em "sprites" e depois só movidos/esmaecidos
 * a cada quadro.
 *
 * Zona segura do Reels: o conteúdo fica entre y=250 e y=1500.
 */
(function (global) {
  'use strict';

  const W = 1080;
  const H = 1920;
  const FONTE = '"Poppins","Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif';
  const LETRAS = ['A', 'B', 'C', 'D'];

  const POS = {
    cartaoX: 60, cartaoY: 370, cartaoW: 960, cartaoH: 400,
    altX: 60, altY: 810, altW: 960, altH: 118, altGap: 22,
    cronY: 1436
  };

  // Modo CPU (usado só na exportação): sprites e fundo ficam em canvases de CPU, o que torna a
  // leitura dos pixels de cada quadro muito mais rápida (sem transferir imagens da GPU a cada quadro).
  // A prévia continua usando canvases aceleradas, e cada modo tem o seu próprio cache.
  let modoCPU = false;
  function contexto2d(c) { return modoCPU ? c.getContext('2d', { willReadFrequently: true }) : c.getContext('2d'); }
  function usarCPU(ligado) { modoCPU = !!ligado; }

  // Fontes: o texto do vídeo é desenhado em canvas, que NÃO espera o carregamento da fonte sozinho.
  // garantirFontes() carrega a Poppins (arquivos locais) e descarta os sprites que tenham sido
  // desenhados antes disso com a fonte reserva.
  function limparCache() {
    Object.keys(cacheFundo).forEach(function (k) { delete cacheFundo[k]; });
    Object.keys(cacheSprites).forEach(function (k) { delete cacheSprites[k]; });
  }
  let promessaFontes = null;
  function garantirFontes() {
    if (promessaFontes) return promessaFontes;
    if (!global.document || !global.document.fonts || !global.document.fonts.load) return Promise.resolve(false);
    const amostra = 'AaÁáÀàÂâÃãÇçÉéÊêÍíÓóÔôÕõÚú0123456789';
    promessaFontes = Promise.all(['400', '600', '700', '800'].map(function (peso) {
      return global.document.fonts.load(peso + ' 32px "Poppins"', amostra);
    })).then(function () { limparCache(); return true; }, function () { promessaFontes = null; return false; });
    return promessaFontes;
  }

  // ---------- utilidades ----------

  function criarCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w || W;
    c.height = h || H;
    return c;
  }

  function caminho(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.arcTo(x + w, y, x + w, y + r, r);
    ctx.lineTo(x + w, y + h - r);
    ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
    ctx.lineTo(x + r, y + h);
    ctx.arcTo(x, y + h, x, y + h - r, r);
    ctx.lineTo(x, y + r);
    ctx.arcTo(x, y, x + r, y, r);
    ctx.closePath();
  }

  function quebrarLinhas(ctx, texto, larguraMax) {
    const linhas = [];
    String(texto).split('\n').forEach(function (par) {
      const palavras = par.split(/\s+/).filter(Boolean);
      let atual = '';
      palavras.forEach(function (palavra) {
        const tentativa = atual ? atual + ' ' + palavra : palavra;
        if (ctx.measureText(tentativa).width <= larguraMax || !atual) atual = tentativa;
        else { linhas.push(atual); atual = palavra; }
      });
      linhas.push(atual);
    });
    return linhas;
  }

  function ajustarTexto(ctx, texto, o) {
    let melhor = null;
    for (let tam = o.tamMax; tam >= o.tamMin; tam -= 2) {
      ctx.font = o.peso + ' ' + tam + 'px ' + FONTE;
      const linhas = quebrarLinhas(ctx, texto, o.largura);
      const lh = tam * o.altLinha;
      melhor = { tam: tam, linhas: linhas, lh: lh };
      if (linhas.length <= o.maxLinhas && linhas.length * lh <= o.alturaMax) break;
    }
    return melhor;
  }

  function desenharBloco(ctx, bloco, x, centroY) {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const n = bloco.linhas.length;
    bloco.linhas.forEach(function (linha, i) {
      ctx.fillText(linha, x, centroY + (i - (n - 1) / 2) * bloco.lh);
    });
  }

  function gradiente(ctx, x0, x1, t) {
    const g = ctx.createLinearGradient(x0, 0, x1, 0);
    g.addColorStop(0, t.acento1);
    g.addColorStop(1, t.acento2);
    return g;
  }

  // ---------- fundo (cabeçalho incluso) ----------

  const cacheFundo = {};

  function fundo(t) {
    const chaveFundo = t.id + (modoCPU ? '#cpu' : '');
    if (cacheFundo[chaveFundo]) return cacheFundo[chaveFundo];
    const c = criarCanvas();
    const ctx = contexto2d(c);

    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, t.fundoTopo);
    g.addColorStop(1, t.fundoBase);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = 'rgba(' + t.brilhoRgb + ',0.13)';
    ctx.beginPath(); ctx.arc(980, 230, 340, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(' + t.brilhoRgb + ',0.10)';
    ctx.beginPath(); ctx.arc(60, 1560, 280, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(' + t.acentoRgb + ',0.10)';
    ctx.beginPath(); ctx.arc(900, 1640, 150, 0, Math.PI * 2); ctx.fill();

    // cabeçalho
    const cy = 300;
    ctx.fillStyle = t.acento1;
    ctx.beginPath(); ctx.arc(92, cy, 32, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = t.tinta;
    ctx.beginPath(); ctx.arc(92, cy, 12, 0, Math.PI * 2); ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 50px ' + FONTE;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('DevMapas', 144, cy + 2);

    const txt = 'Quiz de Informática';
    ctx.font = '600 32px ' + FONTE;
    const largura = ctx.measureText(txt).width + 56;
    const x = W - 60 - largura;
    caminho(ctx, x, cy - 30, largura, 60, 30);
    ctx.strokeStyle = 'rgba(' + t.brilhoRgb + ',0.7)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = t.brilhoClaro;
    ctx.textAlign = 'center';
    ctx.fillText(txt, x + largura / 2, cy + 2);

    cacheFundo[chaveFundo] = c;
    return c;
  }

  // ---------- sprites ----------

  function criarSprite(w, h, pad, desenhar) {
    const c = criarCanvas(w + pad * 2, h + pad * 2);
    const ctx = contexto2d(c);
    ctx.translate(pad, pad);
    desenhar(ctx);
    return { c: c, pad: pad };
  }

  function spriteCartao(t, pergunta) {
    const P = POS;
    return criarSprite(P.cartaoW, P.cartaoH, 100, function (ctx) {
      ctx.save();
      ctx.shadowColor = 'rgba(10,0,40,0.40)';
      ctx.shadowBlur = 44;
      ctx.shadowOffsetY = 18;
      caminho(ctx, 0, 0, P.cartaoW, P.cartaoH, 48);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.restore();

      ctx.save();
      caminho(ctx, 0, 0, P.cartaoW, P.cartaoH, 48);
      ctx.clip();
      const faixa = ctx.createLinearGradient(0, 0, 0, P.cartaoH);
      faixa.addColorStop(0, t.acento1);
      faixa.addColorStop(1, t.acento2);
      ctx.fillStyle = faixa;
      ctx.fillRect(0, 0, 18, P.cartaoH);
      ctx.restore();

      const bloco = ajustarTexto(ctx, pergunta, {
        largura: P.cartaoW - 56 - 48 - 18, alturaMax: P.cartaoH - 80, maxLinhas: 7,
        tamMax: 64, tamMin: 34, peso: 800, altLinha: 1.22
      });
      ctx.font = '800 ' + bloco.tam + 'px ' + FONTE;
      ctx.fillStyle = t.tinta;
      desenharBloco(ctx, bloco, 18 + 48, P.cartaoH / 2);
    });
  }

  function spriteAlternativa(t, texto, indice, destaque) {
    const P = POS;
    return criarSprite(P.altW, P.altH, 60, function (ctx) {
      const cy = P.altH / 2;

      if (destaque) {
        ctx.save();
        ctx.shadowColor = 'rgba(' + t.acentoRgb + ',0.55)';
        ctx.shadowBlur = 36;
        caminho(ctx, 0, 0, P.altW, P.altH, 36);
        ctx.fillStyle = gradiente(ctx, 0, P.altW, t);
        ctx.fill();
        ctx.restore();
      } else {
        caminho(ctx, 0, 0, P.altW, P.altH, 36);
        ctx.fillStyle = 'rgba(255,255,255,0.10)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(' + t.brilhoRgb + ',0.55)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      ctx.fillStyle = destaque ? t.tinta : t.acento1;
      ctx.beginPath(); ctx.arc(66, cy, 38, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = destaque ? t.acento1 : t.tinta;
      ctx.font = '800 44px ' + FONTE;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(LETRAS[indice], 66, cy + 2);

      const bloco = ajustarTexto(ctx, texto, {
        largura: 740, alturaMax: P.altH - 22, maxLinhas: 2,
        tamMax: 42, tamMin: 26, peso: 700, altLinha: 1.15
      });
      ctx.font = '700 ' + bloco.tam + 'px ' + FONTE;
      ctx.fillStyle = destaque ? t.tinta : '#ffffff';
      desenharBloco(ctx, bloco, 66 + 38 + 26, cy + 1);

      if (destaque) {
        ctx.strokeStyle = t.tinta;
        ctx.lineWidth = 9;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(P.altW - 78, cy + 2);
        ctx.lineTo(P.altW - 58, cy + 22);
        ctx.lineTo(P.altW - 22, cy - 18);
        ctx.stroke();
      }
    });
  }

  const cacheSprites = {};

  function sprites(dados, t) {
    const chave = JSON.stringify([t.id, dados.pergunta, dados.alternativas, dados.correta, modoCPU]);
    if (!cacheSprites[chave]) {
      // guarda só alguns conjuntos recentes para não acumular memória
      const chaves = Object.keys(cacheSprites);
      if (chaves.length >= 6) delete cacheSprites[chaves[0]];
      cacheSprites[chave] = {
        cartao: spriteCartao(t, dados.pergunta),
        alts: dados.alternativas.map(function (a, i) { return spriteAlternativa(t, a, i, false); }),
        destaque: spriteAlternativa(t, dados.alternativas[dados.correta], dados.correta, true)
      };
    }
    return cacheSprites[chave];
  }

  function colar(ctx, s, x, y, alfa, dy) {
    if (alfa <= 0.001) return;
    ctx.globalAlpha = alfa > 1 ? 1 : alfa;
    ctx.drawImage(s.c, x - s.pad, y - s.pad + dy);
  }

  // ---------- cronômetro e resposta ----------

  function desenharCronometro(ctx, t, e, opacidade) {
    const alfa = e.cron * opacidade * (1 - e.revel);
    if (alfa <= 0.001) return;
    const cy = POS.cronY + (1 - e.cron) * 36;
    const x = 60, w = 800, h = 44, y = cy - h / 2;

    ctx.save();
    ctx.globalAlpha = alfa;
    caminho(ctx, x, y, w, h, h / 2);
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.fill();

    const larguraBarra = w * Math.max(0, Math.min(1, e.restante));
    if (larguraBarra > 1) {
      caminho(ctx, x, y, larguraBarra, h, h / 2);
      ctx.fillStyle = gradiente(ctx, x, x + w, t);
      ctx.fill();
    }

    ctx.fillStyle = t.acento1;
    ctx.font = '800 84px ' + FONTE;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(Math.max(1, e.segundos)), 960, cy + 2);
    ctx.restore();
  }

  function desenharRespostaTexto(ctx, t, dados, e, opacidade) {
    const alfa = e.revel * opacidade;
    if (alfa <= 0.001) return;
    ctx.save();
    ctx.globalAlpha = alfa;
    ctx.fillStyle = t.acento1;
    ctx.font = '800 54px ' + FONTE;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Resposta correta: ' + LETRAS[dados.correta], W / 2, POS.cronY + (1 - e.revel) * 24);
    ctx.restore();
  }

  /* dados:  { pergunta, alternativas[4], correta (0-3) }
   * tema:   objeto de temas.js
   * estado: de Timeline.estadoNoQuadro / estadoCompleto / estadoVazio */
  function desenharQuadro(ctx, dados, tema, e) {
    const s = sprites(dados, tema);
    const P = POS;
    const op = 1 - e.saida;

    ctx.save();
    ctx.globalAlpha = 1;
    ctx.drawImage(fundo(tema), 0, 0);

    colar(ctx, s.cartao, P.cartaoX, P.cartaoY, e.enun * op, (1 - e.enun) * 140);

    for (let i = 0; i < 4; i++) {
      const p = e.alts[i];
      const y = P.altY + i * (P.altH + P.altGap);
      const eCorreta = i === dados.correta;
      const apagar = eCorreta ? 1 : 1 - 0.68 * e.revel;
      const dy = (1 - p) * 60;
      colar(ctx, s.alts[i], P.altX, y, p * op * apagar, dy);
      if (eCorreta && e.revel > 0) colar(ctx, s.destaque, P.altX, y, p * op * e.revel, dy);
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    desenharCronometro(ctx, tema, e, op);
    desenharRespostaTexto(ctx, tema, dados, e, op);
  }

  global.Renderer = { W: W, H: H, criarCanvas: criarCanvas, desenharQuadro: desenharQuadro, usarCPU: usarCPU, garantirFontes: garantirFontes, limparCache: limparCache };
})(window);
