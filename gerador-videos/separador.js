/* separador.js
 * Separa UM áudio com até 4 questões ("Questão 1. enunciado… Questão 2. enunciado…")
 * em um trecho por questão, sem a fala do marcador "Questão N".
 *
 * Como funciona (tudo local, sem IA externa, sem serviço pago, sem baixar modelos):
 *  1. O áudio vira uma sequência de "impressões digitais" da voz (MFCC) a cada 10 ms.
 *  2. A voz sintética diz a palavra "Questão" sempre do mesmo jeito. O sistema pega o
 *     começo do áudio (que, pelo padrão, é "Questão 1") como modelo e procura onde
 *     essa mesma palavra se repete, apenas nos pontos em que a fala recomeça depois
 *     de uma pausa (comparação com DTW, que tolera pequenas variações de ritmo).
 *  3. Em cada marcador, o fim de "Questão N" é a primeira pausa depois dele; o enunciado
 *     começa na fala seguinte e vai até a pausa antes do próximo marcador.
 *  4. Os cortes são feitos SEMPRE dentro de pausas, copiando as amostras originais:
 *     nada é regravado, acelerado ou convertido, então a qualidade não muda.
 *
 * Funciona no navegador (window.Separador) e no Node (module.exports), para testes.
 */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.Separador = fabrica();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MAX_QUESTOES = 4;
  const TAXA = 16000;          // taxa usada só na análise
  const HOP = 160;             // 10 ms
  const JANELA = 400;          // 25 ms
  const NFFT = 512;
  const N_MEL = 26;
  const N_CEP = 12;
  const PASSO = HOP / TAXA;    // segundos por quadro

  const CFG = {
    pausaMinima: 0.10,         // s: pausa que separa blocos de fala
    pausaMarcador: 0.16,       // s: pausa mínima entre "Questão N" e o enunciado
    modeloDur: 0.30,           // s: trecho inicial usado como modelo da palavra "Questão"
    distanciaMinima: 1.5,      // s: dois marcadores nunca ficam mais perto que isso
    margemInicio: 0.10,        // s de folga antes da primeira palavra do enunciado
    margemFim: 0.15,           // s de folga depois da última palavra do enunciado
    marcadorMin: 0.45,         // s: "Questão N" é sempre mais longo que isso
    marcadorMax: 1.6           // s: "Questão N" nunca passa disso; mais = marcador colado no enunciado
  };

  // ---------- sinal ----------

  function mono(canais) {
    if (canais.length === 1) return canais[0];
    const n = canais[0].length;
    const x = new Float32Array(n);
    for (let c = 0; c < canais.length; c++) {
      const d = canais[c];
      for (let i = 0; i < n; i++) x[i] += d[i] / canais.length;
    }
    return x;
  }

  function paraAnalise(x, taxa) {
    if (taxa === TAXA) return x;
    const razao = taxa / TAXA;
    // média móvel (passa-baixa simples) antes de reduzir a taxa
    const k = Math.max(1, Math.round(razao));
    const acum = new Float64Array(x.length + 1);
    for (let i = 0; i < x.length; i++) acum[i + 1] = acum[i] + x[i];
    const n = Math.floor(x.length / razao);
    const y = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const centro = i * razao;
      let a = Math.round(centro - k / 2), b = Math.round(centro + k / 2);
      a = Math.max(0, a); b = Math.min(x.length, Math.max(a + 1, b));
      y[i] = (acum[b] - acum[a]) / (b - a);
    }
    return y;
  }

  // ---------- características (energia + MFCC) ----------

  function fft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = -2 * Math.PI / len;
      const wr = Math.cos(ang), wi = Math.sin(ang);
      for (let i = 0; i < n; i += len) {
        let cr = 1, ci = 0;
        for (let k = 0; k < len / 2; k++) {
          const a = i + k, b = i + k + len / 2;
          const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
          re[b] = re[a] - tr; im[b] = im[a] - ti;
          re[a] += tr; im[a] += ti;
          const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
        }
      }
    }
  }

  function hz2mel(f) { return 2595 * Math.log10(1 + f / 700); }
  function mel2hz(m) { return 700 * (Math.pow(10, m / 2595) - 1); }

  function filtrosMel() {
    const baixo = hz2mel(80), alto = hz2mel(7600);
    const pontos = [];
    for (let i = 0; i < N_MEL + 2; i++) pontos.push(Math.floor((NFFT + 1) * mel2hz(baixo + (alto - baixo) * i / (N_MEL + 1)) / TAXA));
    const bancos = [];
    for (let m = 1; m <= N_MEL; m++) {
      const f = new Float32Array(NFFT / 2 + 1);
      for (let k = pontos[m - 1]; k < pontos[m]; k++) f[k] = (k - pontos[m - 1]) / Math.max(1, pontos[m] - pontos[m - 1]);
      for (let k = pontos[m]; k < pontos[m + 1]; k++) f[k] = (pontos[m + 1] - k) / Math.max(1, pontos[m + 1] - pontos[m]);
      bancos.push(f);
    }
    return bancos;
  }

  function caracteristicas(x) {
    const nq = Math.max(0, Math.floor((x.length - JANELA) / HOP) + 1);
    const energia = new Float32Array(nq);
    const cep = new Array(nq);
    const bancos = filtrosMel();
    const hamming = new Float32Array(JANELA);
    for (let i = 0; i < JANELA; i++) hamming[i] = 0.54 - 0.46 * Math.cos(2 * Math.PI * i / (JANELA - 1));
    const dct = [];
    for (let c = 1; c <= N_CEP; c++) {
      const linha = new Float32Array(N_MEL);
      for (let m = 0; m < N_MEL; m++) linha[m] = Math.cos(Math.PI * c * (m + 0.5) / N_MEL);
      dct.push(linha);
    }
    const re = new Float64Array(NFFT), im = new Float64Array(NFFT), logs = new Float64Array(N_MEL);

    for (let q = 0; q < nq; q++) {
      const ini = q * HOP;
      let soma = 0;
      re.fill(0); im.fill(0);
      for (let i = 0; i < JANELA; i++) { const v = x[ini + i]; soma += v * v; re[i] = v * hamming[i]; }
      energia[q] = 10 * Math.log10(soma / JANELA + 1e-12);
      fft(re, im);
      for (let m = 0; m < N_MEL; m++) {
        let e = 0; const f = bancos[m];
        for (let k = 0; k <= NFFT / 2; k++) if (f[k]) e += f[k] * (re[k] * re[k] + im[k] * im[k]);
        logs[m] = Math.log(e + 1e-9);
      }
      const v = new Float32Array(N_CEP);
      for (let c = 0; c < N_CEP; c++) { let s = 0; for (let m = 0; m < N_MEL; m++) s += dct[c][m] * logs[m]; v[c] = s; }
      cep[q] = v;
    }
    return { energia: energia, cep: cep, n: nq };
  }

  // ---------- fala x pausa ----------

  function percentil(arr, p) {
    const o = Array.from(arr).sort(function (a, b) { return a - b; });
    return o[Math.min(o.length - 1, Math.max(0, Math.floor(p * (o.length - 1))))];
  }

  function detectarFala(energia) {
    const n = energia.length;
    const topo = percentil(energia, 0.95);
    const base = percentil(energia, 0.05);
    const limiar = Math.max(base + 10, topo - 34);
    const fala = new Uint8Array(n);
    for (let i = 0; i < n; i++) fala[i] = energia[i] > limiar ? 1 : 0;
    // fecha buracos curtos (< 60 ms) dentro da fala: consoantes oclusivas não são pausa
    preencher(fala, 1, 6);
    // remove estalos isolados (< 40 ms)
    preencher(fala, 0, 4);
    return { fala: fala, limiar: limiar };
  }

  function preencher(v, valor, maxLen) {
    let i = 0;
    while (i < v.length) {
      if (v[i] === valor) {
        let j = i;
        while (j < v.length && v[j] === valor) j++;
        const bordas = (i === 0 || j === v.length);
        if (j - i < maxLen && !bordas) for (let k = i; k < j; k++) v[k] = 1 - valor;
        i = j;
      } else i++;
    }
  }

  // blocos de fala separados por pausas >= pausaMinima
  function blocos(fala) {
    const lista = [];
    const minQ = Math.round(CFG.pausaMinima / PASSO);
    let i = 0;
    while (i < fala.length) {
      if (!fala[i]) { i++; continue; }
      let ini = i, fim = i, j = i;
      while (j < fala.length) {
        if (fala[j]) { fim = j; j++; continue; }
        let k = j;
        while (k < fala.length && !fala[k]) k++;
        if (k >= fala.length || k - j >= minQ) break;
        j = k;
      }
      lista.push({ ini: ini, fim: fim });
      i = fim + 1;
    }
    return lista;
  }

  // ---------- comparação (DTW com fim aberto) ----------

  function dtw(modelo, cep, ini, tam) {
    const n = modelo.length;
    const m = Math.min(tam, cep.length - ini);
    if (m < n * 0.6) return Infinity;
    const INF = 1e30;
    let ant = new Float64Array(m).fill(INF), atu = new Float64Array(m).fill(INF);
    const dist = function (a, b) { let s = 0; for (let k = 0; k < N_CEP; k++) { const d = a[k] - b[k]; s += d * d; } return Math.sqrt(s); };
    for (let i = 0; i < n; i++) {
      atu.fill(INF);
      const a = Math.max(0, Math.floor(i * 0.55) - 4), b = Math.min(m - 1, Math.ceil(i * 1.8) + 4);
      for (let j = a; j <= b; j++) {
        const d = dist(modelo[i], cep[ini + j]);
        let melhor;
        if (i === 0 && j === 0) melhor = 2 * d;
        else {
          melhor = INF;
          if (i > 0 && j > 0 && ant[j - 1] < INF) melhor = ant[j - 1] + 2 * d;
          if (i > 0 && ant[j] < INF && ant[j] + d < melhor) melhor = ant[j] + d;
          if (j > 0 && atu[j - 1] < INF && atu[j - 1] + d < melhor) melhor = atu[j - 1] + d;
        }
        atu[j] = melhor;
      }
      const t = ant; ant = atu; atu = t;
    }
    let menor = Infinity;
    for (let j = 0; j < m; j++) if (ant[j] < INF) { const c = ant[j] / (n + j + 1); if (c < menor) menor = c; }
    return menor;
  }

  // ---------- análise principal ----------

  /* canais: [Float32Array…]; taxa: Hz.
   * opcoes: { esperado: n (nº de questões esperado, opcional), tolerante: bool }
   * Devolve { ok, trechos: [{ indice, inicio, fim, marcadorInicio, marcadorFim }], avisos: [], diag } */
  function analisar(canais, taxa, opcoes) {
    opcoes = opcoes || {};
    const avisos = [];
    const x = paraAnalise(mono(canais), taxa);
    const f = caracteristicas(x);
    const duracaoTotal = canais[0].length / taxa;
    if (f.n < 50) return { ok: false, trechos: [], avisos: ['O áudio é curto demais para conter questões.'], diag: {} };

    const v = detectarFala(f.energia);
    const bl = blocos(v.fala);
    if (!bl.length) return { ok: false, trechos: [], avisos: ['Não foi encontrada fala neste áudio.'], diag: {} };

    // média/variância dos coeficientes só nos quadros de fala (normaliza o timbre do arquivo)
    const media = new Float64Array(N_CEP); let cont = 0;
    for (let q = 0; q < f.n; q++) if (v.fala[q]) { for (let k = 0; k < N_CEP; k++) media[k] += f.cep[q][k]; cont++; }
    for (let k = 0; k < N_CEP; k++) media[k] /= Math.max(1, cont);
    const dp = new Float64Array(N_CEP);
    for (let q = 0; q < f.n; q++) if (v.fala[q]) for (let k = 0; k < N_CEP; k++) { const d = f.cep[q][k] - media[k]; dp[k] += d * d; }
    for (let k = 0; k < N_CEP; k++) dp[k] = Math.sqrt(dp[k] / Math.max(1, cont)) || 1;
    const cep = f.cep.map(function (c) { const o = new Float32Array(N_CEP); for (let k = 0; k < N_CEP; k++) o[k] = (c[k] - media[k]) / dp[k]; return o; });

    // modelo da palavra "Questão": início do primeiro bloco de fala
    const primeiro = bl[0];
    const tolerante = !!opcoes.tolerante;
    const durPrimeiro = (primeiro.fim - primeiro.ini + 1) * PASSO;
    if (!tolerante && durPrimeiro > CFG.marcadorMax) {
      return { ok: false, trechos: [], diag: { durPrimeiro: durPrimeiro }, avisos: [
        'O áudio não parece começar com “Questão 1” seguido de uma pausa (o primeiro trecho falado tem ' + durPrimeiro.toFixed(1).replace('.', ',') +
        ' s sem pausa). Confira se a narração segue o padrão “Questão 1. enunciado…” com pausa depois do número.'] };
    }
    const nModelo = Math.min(Math.round(CFG.modeloDur / PASSO), primeiro.fim - primeiro.ini + 1);
    const modelo = cep.slice(primeiro.ini, primeiro.ini + nModelo);
    const janelaBusca = Math.round(nModelo * 1.7);

    // candidatos: começo de cada bloco de fala (depois de uma pausa)
    const candidatos = [];
    for (let b = 1; b < bl.length; b++) {
      if ((bl[b].ini - primeiro.ini) * PASSO < CFG.distanciaMinima) continue;
      const durBloco = (bl[b].fim - bl[b].ini + 1) * PASSO;
      // "Questão N" é curto e vem seguido de pausa. Bloco longo = frase que apenas contém a palavra "questão".
      const elegivel = tolerante || durBloco <= CFG.marcadorMax;
      let melhor = Infinity;
      [-3, 0, 3].forEach(function (desl) {
        const ini = Math.max(0, bl[b].ini + desl);
        const c = dtw(modelo, cep, ini, janelaBusca);
        if (c < melhor) melhor = c;
      });
      candidatos.push({ bloco: b, score: melhor, t: bl[b].ini * PASSO, dur: durBloco, elegivel: elegivel });
    }
    const mediana = candidatos.length ? percentil(candidatos.map(function (c) { return c.score; }), 0.5) : 0;   // referência: todos os blocos
    const ordenados = candidatos.filter(function (c) { return c.elegivel; }).sort(function (a, b) { return a.score - b.score; });

    // quantos marcadores procurar
    const esperado = opcoes.esperado ? Math.min(MAX_QUESTOES, opcoes.esperado) : null;
    const escolhidos = [{ bloco: 0, score: 0, t: primeiro.ini * PASSO }];
    const razao = tolerante ? 0.70 : 0.50;     // quão parecido com o modelo precisa ser (em relação à mediana dos demais)
    const alvo = esperado || MAX_QUESTOES;

    for (let i = 0; i < ordenados.length && escolhidos.length < alvo; i++) {
      const c = ordenados[i];
      if (escolhidos.some(function (e) { return Math.abs(e.t - c.t) < CFG.distanciaMinima; })) continue;
      if (c.score > razao * mediana) {
        if (esperado) avisos.push('A palavra “Questão” aparece com pouca clareza no áudio.');
        break;
      }
      escolhidos.push(c);
    }
    // os escolhidos precisam se destacar do melhor candidato descartado
    if (escolhidos.length > 1) {
      const sobra = ordenados.filter(function (c) { return !escolhidos.some(function (e) { return Math.abs(e.t - c.t) < CFG.distanciaMinima; }); })[0];
      const pior = Math.max.apply(null, escolhidos.slice(1).map(function (e) { return e.score; }));
      if (sobra && pior > (tolerante ? 0.9 : 0.7) * sobra.score) {
        avisos.push('Há mais pontos parecidos com “Questão N” no áudio do que o esperado. O áudio pode ter mais questões do que as lidas, ou algum enunciado pode começar com a palavra “questão”.');
        if (!tolerante) { escolhidos.length = 1; }
      }
    }
    escolhidos.sort(function (a, b) { return a.t - b.t; });

    const diag = {
      limiarDb: v.limiar, blocos: bl.length, mediana: mediana,
      escolhidos: escolhidos.map(function (e) { return { t: +e.t.toFixed(2), score: +e.score.toFixed(3) }; }),
      proximos: ordenados.filter(function (c) { return !escolhidos.some(function (e) { return e.bloco === c.bloco; }); }).slice(0, 3)
        .map(function (c) { return { t: +c.t.toFixed(2), score: +c.score.toFixed(3) }; })
    };

    // ----- cortes -----
    const indiceBlocoMarcador = escolhidos.map(function (e) { return e.bloco; });
    function fimDoMarcador(b, ref) {
      let fim = b;
      let dur = (bl[b].fim - bl[b].ini + 1) * PASSO;
      while (fim + 1 < bl.length && indiceBlocoMarcador.indexOf(fim + 1) < 0) {
        const prox = bl[fim + 1];
        const pausa = (prox.ini - bl[fim].fim - 1) * PASSO;
        const durProx = (prox.fim - prox.ini + 1) * PASSO;
        const curto = ref ? dur < ref - 0.20 : dur < 0.65;     // só "Questão", faltando o número
        // fragmento minúsculo colado no marcador (fecho de consoante, ex.: "quatro") também faz parte dele
        const fragmento = pausa < CFG.pausaMarcador && durProx <= 0.35;
        if (fragmento || (curto && pausa < 0.5 && durProx <= (ref ? 0.8 : 0.6))) { fim++; dur = (bl[fim].fim - bl[b].ini + 1) * PASSO; }
        else break;
      }
      return { fim: fim, dur: dur };
    }
    // estrutura do primeiro marcador (o modelo) serve de referência para os demais
    const durRef = fimDoMarcador(0, null).dur;
    const trechos = [];
    escolhidos.forEach(function (e, k) {
      const b = e.bloco;
      // o marcador pode vir em dois blocos ("Questão" … pausa curta … "um"): junta-os
      const m = fimDoMarcador(b, durRef);
      const fimMarcadorBloco = m.fim, dur = m.dur;
      const marcIni = bl[b].ini * PASSO;
      let marcFim, enunIni, aviso = null;
      const proximoBloco = fimMarcadorBloco + 1;
      const limiteBloco = k + 1 < escolhidos.length ? escolhidos[k + 1].bloco : bl.length;

      if (dur <= CFG.marcadorMax && proximoBloco < limiteBloco) {
        // caso normal: "Questão N." termina e há pausa antes do enunciado
        marcFim = (bl[fimMarcadorBloco].fim + 1) * PASSO;
        const gapIni = marcFim, gapFim = bl[proximoBloco].ini * PASSO;
        enunIni = Math.max(gapFim - CFG.margemInicio, (gapIni + gapFim) / 2);
      } else {
        // sem pausa clara: usa o ponto de menor energia logo depois do marcador
        const a = Math.round((marcIni + 0.55) / PASSO), z = Math.min(bl[b].fim, Math.round((marcIni + 1.4) / PASSO));
        let pior = a, menor = Infinity;
        for (let q = a; q <= z && q < f.n; q++) if (f.energia[q] < menor) { menor = f.energia[q]; pior = q; }
        marcFim = pior * PASSO;
        enunIni = marcFim;
        aviso = 'Na questão ' + (k + 1) + ', não há pausa entre “Questão ' + (k + 1) + '” e o enunciado. O corte foi feito no ponto de menor volume; ouça o trecho para conferir.';
      }

      // fim do enunciado: última fala antes do próximo marcador (ou do fim do arquivo)
      const ultimoBloco = limiteBloco - 1;
      let fimFala = (bl[ultimoBloco].fim + 1) * PASSO;
      let fimTrecho;
      if (k + 1 < escolhidos.length) {
        const proxIni = bl[escolhidos[k + 1].bloco].ini * PASSO;
        fimTrecho = Math.min(fimFala + CFG.margemFim, (fimFala + proxIni) / 2);
      } else {
        fimTrecho = Math.min(fimFala + CFG.margemFim, duracaoTotal);
      }
      if (aviso) avisos.push(aviso);
      trechos.push({
        indice: k, inicio: Math.max(0, enunIni), fim: fimTrecho,
        marcadorInicio: marcIni, marcadorFim: marcFim,
        duracaoMarcador: marcFim - marcIni, semPausa: !!aviso
      });
    });

    trechos.forEach(function (t) {
      if (t.duracaoMarcador < CFG.marcadorMin && !t.semPausa) {
        avisos.push('O marcador da questão ' + (t.indice + 1) + ' ficou muito curto (' + t.duracaoMarcador.toFixed(2).replace('.', ',') + ' s). Ouça o trecho para conferir.');
      }
      if (t.fim - t.inicio < 0.8) avisos.push('O trecho da questão ' + (t.indice + 1) + ' ficou muito curto. Confira ouvindo.');
    });

    const ok = trechos.length >= 1 && (!esperado || trechos.length === esperado) && (esperado || trechos.length >= 2);
    return { ok: ok, trechos: trechos, avisos: avisos, diag: diag };
  }

  function analisarBuffer(buffer, opcoes) {
    const canais = [];
    for (let c = 0; c < buffer.numberOfChannels; c++) canais.push(buffer.getChannelData(c));
    return analisar(canais, buffer.sampleRate, opcoes);
  }

  /* Copia as amostras originais de [inicio, fim) para um AudioBuffer novo (sem reamostrar). */
  function cortar(ctx, buffer, inicio, fim) {
    const sr = buffer.sampleRate;
    const i0 = Math.max(0, Math.round(inicio * sr));
    const i1 = Math.min(buffer.length, Math.round(fim * sr));
    const saida = ctx.createBuffer(buffer.numberOfChannels, Math.max(1, i1 - i0), sr);
    for (let c = 0; c < buffer.numberOfChannels; c++) saida.copyToChannel(buffer.getChannelData(c).slice(i0, i1), c);
    return saida;
  }

  return { MAX_QUESTOES: MAX_QUESTOES, CFG: CFG, analisar: analisar, analisarBuffer: analisarBuffer, cortar: cortar };
});
