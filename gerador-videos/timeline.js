/* timeline.js
 * Fonte única de verdade para os tempos do vídeo. A prévia e a exportação
 * usam exatamente estes números, então os dois seguem a mesma sequência.
 *
 * Tudo é contado em QUADROS (30 por segundo), para que imagem e som
 * fiquem alinhados sem arredondamentos escondidos.
 *
 * Sequência de cada questão:
 *   1. o enunciado sobe suavemente
 *   2. as alternativas entram uma depois da outra
 *   3. narração do enunciado (completa, sem cortes nem aceleração)
 *   4. o cronômetro aparece e só então começa a contar (com um "tic" por segundo)
 *   5. a resposta correta é destacada com o som de acerto
 *   6. pausa com a resposta na tela e transição para a próxima questão
 */
(function (global) {
  'use strict';

  const FPS = 30;
  const LARGURA = 1080;
  const ALTURA = 1920;

  const CFG = {
    entradaEnunciado: 18,   // 0,6 s
    narracaoInicio: 21,     // 0,7 s (com o enunciado já em cena)
    altInicio: 27,          // 0,9 s: primeira alternativa
    altPasso: 9,            // 0,3 s entre uma alternativa e a próxima
    altDuracao: 14,         // duração da entrada de cada alternativa
    folgaNarracao: 3,       // 0,1 s depois do fim do áudio, por segurança
    esperaAposAlternativas: 6,
    cronAparece: 12,        // 0,4 s: cronômetro entra antes de contar
    revelacaoAnim: 9,       // 0,3 s: destaque da resposta
    encerramento: 60,       // 2 s com a resposta na tela
    saida: 9                // 0,3 s: esmaece antes da próxima questão
  };

  function limitar(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function suavizar(p) { const q = 1 - limitar(p); return 1 - q * q * q; }

  function montarQuestao(duracaoAudio, contagem, ultima) {
    const c = CFG;
    const altFim = c.altInicio + c.altPasso * 3 + c.altDuracao;
    const narracaoFim = Math.ceil(c.narracaoInicio + duracaoAudio * FPS + c.folgaNarracao);
    const cronInicio = Math.max(narracaoFim, altFim + c.esperaAposAlternativas);
    const barraInicio = cronInicio + c.cronAparece;
    const revelacao = barraInicio + Math.round(contagem * FPS);
    const duracao = revelacao + c.encerramento;
    return {
      contagem: contagem,
      duracaoAudio: duracaoAudio,
      ultima: !!ultima,
      narracaoInicio: c.narracaoInicio,
      narracaoFim: narracaoFim,
      altFim: altFim,
      cronInicio: cronInicio,
      barraInicio: barraInicio,
      revelacao: revelacao,
      duracao: duracao
    };
  }

  /* questoes: [{ duracaoAudio }]; devolve o projeto completo, com os eventos de áudio */
  function montarProjeto(questoes, contagem) {
    const lista = [];
    const eventos = [];
    let inicio = 0;

    questoes.forEach(function (q, i) {
      const tq = montarQuestao(q.duracaoAudio, contagem, i === questoes.length - 1);
      tq.indice = i;
      tq.inicio = inicio;
      lista.push(tq);

      eventos.push({ tipo: 'narracao', q: i, t: (inicio + tq.narracaoInicio) / FPS });
      for (let k = 0; k < contagem; k++) {
        eventos.push({ tipo: 'tick', q: i, t: (inicio + tq.barraInicio + k * FPS) / FPS });
      }
      eventos.push({ tipo: 'ping', q: i, t: (inicio + tq.revelacao) / FPS });

      inicio += tq.duracao;
    });

    return {
      fps: FPS,
      contagem: contagem,
      questoes: lista,
      totalQuadros: inicio,
      total: inicio / FPS,
      eventos: eventos
    };
  }

  // Aparência da questão no quadro f (0 = primeiro quadro da questão)
  function estadoNoQuadro(tq, f) {
    const c = CFG;
    const alts = [0, 1, 2, 3].map(function (i) {
      return suavizar((f - (c.altInicio + i * c.altPasso)) / c.altDuracao);
    });

    let restante = 1;
    let segundos = tq.contagem;
    if (f >= tq.revelacao) {
      restante = 0;
      segundos = 0;
    } else if (f >= tq.barraInicio) {
      const i = f - tq.barraInicio;
      restante = 1 - i / (tq.contagem * FPS);
      segundos = tq.contagem - Math.floor(i / FPS);
    }

    return {
      enun: suavizar(f / c.entradaEnunciado),
      alts: alts,
      cron: suavizar((f - tq.cronInicio) / c.cronAparece),
      restante: restante,
      segundos: segundos,
      revel: suavizar((f - tq.revelacao) / c.revelacaoAnim),
      saida: tq.ultima ? 0 : limitar((f - (tq.duracao - c.saida)) / c.saida)
    };
  }

  // Estados fixos usados na conferência da prévia
  function estadoCompleto(contagem, mostrarResposta) {
    return {
      enun: 1, alts: [1, 1, 1, 1], cron: 1,
      restante: mostrarResposta ? 0 : 1,
      segundos: mostrarResposta ? 0 : contagem,
      revel: mostrarResposta ? 1 : 0,
      saida: 0
    };
  }

  function estadoVazio(contagem) {
    return { enun: 0, alts: [0, 0, 0, 0], cron: 0, restante: 1, segundos: contagem, revel: 0, saida: 0 };
  }

  // Identifica quadros visualmente idênticos (permite reaproveitar a mesma imagem)
  function chaveEstado(e) {
    return [
      e.enun.toFixed(3), e.alts.map(function (a) { return a.toFixed(3); }).join(','),
      e.cron.toFixed(3), e.restante.toFixed(4), e.segundos,
      e.revel.toFixed(3), e.saida.toFixed(3)
    ].join('|');
  }

  // Agrupa quadros consecutivos idênticos: [{ estado, n }]
  function agruparQuadros(tq) {
    const grupos = [];
    let anterior = null;
    for (let f = 0; f < tq.duracao; f++) {
      const est = estadoNoQuadro(tq, f);
      const chave = chaveEstado(est);
      if (chave === anterior) {
        grupos[grupos.length - 1].n += 1;
      } else {
        grupos.push({ estado: est, n: 1 });
        anterior = chave;
      }
    }
    return grupos;
  }

  // Descobre a questão e o quadro local para um quadro global
  function localizar(projeto, quadro) {
    const qs = projeto.questoes;
    for (let i = qs.length - 1; i >= 0; i--) {
      if (quadro >= qs[i].inicio) {
        return { q: i, f: Math.min(qs[i].duracao - 1, quadro - qs[i].inicio) };
      }
    }
    return { q: 0, f: 0 };
  }

  global.Timeline = {
    FPS: FPS, LARGURA: LARGURA, ALTURA: ALTURA, CFG: CFG,
    montarProjeto: montarProjeto, estadoNoQuadro: estadoNoQuadro,
    estadoCompleto: estadoCompleto, estadoVazio: estadoVazio,
    chaveEstado: chaveEstado, agruparQuadros: agruparQuadros, localizar: localizar
  };
})(window);
