/* script.js — interface do gerador (até 4 questões) */
(function () {
  'use strict';

  const $ = function (id) { return document.getElementById(id); };
  const LETRAS = ['A', 'B', 'C', 'D'];
  const MAX = window.Parser.MAX_QUESTOES;

  const el = {
    texto: $('textoQuestoes'), btnLer: $('btnLer'), btnExemplo: $('btnExemplo'), msgLeitura: $('msgLeitura'),
    inputAudios: $('inputAudios'), msgAudios: $('msgAudios'),
    painelSeparados: $('painelSeparados'), painelUnico: $('painelUnico'),
    inputAudioUnico: $('inputAudioUnico'), inputAudioUnico2: $('inputAudioUnico2'),
    tituloAudios: $('tituloAudios'),
    unicoInfo: $('unicoInfo'), unicoArquivo: $('unicoArquivo'), unicoTrechos: $('unicoTrechos'),
    btnUnicoRetry: $('btnUnicoRetry'), rotuloUnicoOutro: $('rotuloUnicoOutro'),
    lista: $('listaQuestoes'), vazio: $('vazioQuestoes'),
    temas: $('temas'),
    contagemSelect: $('contagemSelect'), contagemCustom: $('contagemCustom'), contagemCustomBox: $('contagemCustomBox'),
    resumo: $('resumoTempos'), areaEdicao: $('areaEdicao'),
    canvas: $('canvasPrevia'), rotuloPrevia: $('rotuloPrevia'),
    btnTocar: $('btnTocar'), btnParar: $('btnParar'), btnVerPergunta: $('btnVerPergunta'), btnVerResposta: $('btnVerResposta'),
    msgPrevia: $('msgPrevia'),
    btnGerar: $('btnGerar'), btnCancelar: $('btnCancelar'),
    blocoProgresso: $('blocoProgresso'), barra: $('barraProgresso'), barraPreenchida: $('barraPreenchida'),
    statusExport: $('statusExport'), erro: $('erro'),
    resultado: $('resultado'), videoFinal: $('videoFinal'), infoResultado: $('infoResultado'), btnBaixar: $('btnBaixar'),
    log: $('logFfmpeg'), avisoCelular: $('avisoCelular'), btnCompartilhar: $('btnCompartilhar'), btnAtalho: $('btnAtalho')
  };

  const ctxPrevia = el.canvas.getContext('2d');
  const rotuloVersao = $('versao');
  if (rotuloVersao) rotuloVersao.textContent = 'v3.4';

  let proximoId = 1;
  const estado = {
    questoes: [],        // { uid, pergunta, alternativas[4], correta, audio, avisos[] }
    poolAudios: [],      // últimos áudios selecionados (para reassociar ao reler as questões)
    modoAudio: 'separados', // 'separados' (um arquivo por questão) | 'unico' (um arquivo com todas)
    processando: false,  // true enquanto o áudio único está sendo lido/analisado
    seqUnico: 0,         // descarta resultados antigos se o modo mudar durante a análise
    unico: null,         // { nome, buffer, duracao, trechos[{indice,inicio,fim,buffer,duracao}], avisos[], ok, esperadoUsado, tolerante }
    tema: window.Temas.PADRAO,
    audioCtx: null,
    pingBuffer: null,
    tickBuffer: null,
    previaAtiva: false,
    fontesPrevia: [],
    rafId: 0,
    amostra: null,       // { uid, fonte, botao }
    indiceVisual: 0,
    exportando: false,
    urlVideo: null,
    nomeArquivo: 'quiz-devmapas.mp4'
  };

  // ---------- utilidades ----------

  function formatarSeg(n) { return n.toFixed(1).replace('.', ',') + ' s'; }

  function modoUnico() { return estado.modoAudio === 'unico'; }

  function formatarTempo(s) {
    const m = Math.floor(s / 60);
    return m + ':' + (s - m * 60).toFixed(1).replace('.', ',').padStart(4, '0');
  }

  function obterAudioCtx() {
    if (!estado.audioCtx) {
      const Classe = window.AudioContext || window.webkitAudioContext;
      estado.audioCtx = new Classe();
    }
    return estado.audioCtx;
  }

  function lerContagem() {
    if (el.contagemSelect.value === 'custom') {
      const v = Math.round(Number(el.contagemCustom.value));
      return Math.min(60, Math.max(1, isFinite(v) && v > 0 ? v : 5));
    }
    return Number(el.contagemSelect.value);
  }

  function temaAtual() { return window.Temas.TEMAS[estado.tema]; }

  function criar(tag, props, filhos) {
    const e = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) { e[k] = props[k]; });
    (filhos || []).forEach(function (f) { if (f) e.appendChild(f); });
    return e;
  }

  function mostrarMensagens(container, itens) {
    container.textContent = '';
    itens.forEach(function (it) {
      container.appendChild(criar('p', { className: it.tipo, textContent: it.texto }));
    });
  }

  function dadosDaQuestao(q) {
    return {
      pergunta: q.pergunta.trim(),
      alternativas: q.alternativas.map(function (a) { return a.trim(); }),
      correta: q.correta < 0 ? 0 : q.correta
    };
  }

  function problemasDaQuestao(q) {
    const p = [];
    if (!q.pergunta.trim()) p.push('enunciado');
    q.alternativas.forEach(function (a, i) { if (!a.trim()) p.push('alternativa ' + LETRAS[i]); });
    if (q.correta < 0) p.push('gabarito');
    if (!q.audio) p.push('áudio');
    return p;
  }

  function validarTudo() {
    if (!estado.questoes.length) return ['Cole e leia as questões primeiro.'];
    const erros = [];
    estado.questoes.forEach(function (q, i) {
      const p = problemasDaQuestao(q);
      if (p.length) erros.push('Questão ' + (i + 1) + ': falta ' + p.join(', ') + '.');
    });
    if (!estado.pingBuffer || !estado.tickBuffer) erros.push('Os sons (assets/ping.mp3 e assets/tick.mp3) não foram carregados. Confira se a pasta assets foi publicada.');
    return erros;
  }

  function projetoAtual() {
    return window.Timeline.montarProjeto(
      estado.questoes.map(function (q) { return { duracaoAudio: q.audio.buffer.duration }; }),
      lerContagem()
    );
  }

  function buffersAtuais() {
    return {
      narracoes: estado.questoes.map(function (q) { return q.audio ? q.audio.buffer : null; }),
      ping: estado.pingBuffer,
      tick: estado.tickBuffer
    };
  }

  // ---------- resumo de tempos ----------

  function atualizarResumo() {
    el.resumo.textContent = '';
    const qs = estado.questoes;
    if (!qs.length) { el.resumo.appendChild(criar('li', { textContent: modoUnico() ? 'A duração do vídeo aparece aqui depois de ler as questões e enviar o áudio único.' : 'A duração do vídeo aparece aqui depois de ler as questões e anexar os áudios.' })); return; }
    if (qs.some(function (q) { return !q.audio; })) {
      let msg = 'Anexe o áudio de todas as questões para ver a duração do vídeo.';
      if (modoUnico()) msg = estado.processando ? 'Processando o áudio único…' : (estado.unico ? 'Os trechos do áudio único ainda não foram associados às questões (veja o aviso acima).' : 'Envie o áudio único para ver a duração do vídeo.');
      el.resumo.appendChild(criar('li', { textContent: msg }));
      return;
    }
    const projeto = projetoAtual();
    projeto.questoes.forEach(function (tq, i) {
      el.resumo.appendChild(criar('li', {
        textContent: 'Questão ' + (i + 1) + ': ' + formatarSeg(tq.duracao / projeto.fps) + ' (narração ' + formatarSeg(tq.duracaoAudio) + ')'
      }));
    });
    el.resumo.appendChild(criar('li', { className: 'total', textContent: 'Duração total do vídeo: ' + formatarSeg(projeto.total) }));
  }

  // ---------- prévia estática ----------

  function desenharEstatico(fase) {
    const tema = temaAtual();
    const contagem = lerContagem();
    if (estado.indiceVisual >= estado.questoes.length) estado.indiceVisual = Math.max(0, estado.questoes.length - 1);
    const q = estado.questoes[estado.indiceVisual];
    if (!q) {
      window.Renderer.desenharQuadro(ctxPrevia, { pergunta: '', alternativas: ['', '', '', ''], correta: 0 }, tema, window.Timeline.estadoVazio(contagem));
      el.rotuloPrevia.textContent = '';
      return;
    }
    window.Renderer.desenharQuadro(ctxPrevia, dadosDaQuestao(q), tema, window.Timeline.estadoCompleto(contagem, fase === 'resposta'));
    el.rotuloPrevia.textContent = 'Mostrando a questão ' + (estado.indiceVisual + 1) + ' de ' + estado.questoes.length;
  }

  let temporizador = 0;
  function agendarRedesenho() {
    if (estado.previaAtiva) return;
    clearTimeout(temporizador);
    temporizador = setTimeout(function () { desenharEstatico('pergunta'); }, 120);
  }

  // ---------- leitura das questões ----------

  function lerTexto() {
    const resultado = window.Parser.lerQuestoes(el.texto.value);
    const msgs = [];

    if (!resultado.questoes.length) {
      mostrarMensagens(el.msgLeitura, [{ tipo: 'problema', texto: 'Nenhuma questão encontrada. Confira o padrão: alternativas A) B) C) D) e a linha GABARITO: letra no fim de cada questão.' }]);
      return;
    }
    if (estado.questoes.length && !window.confirm('Substituir as questões atuais (e as edições feitas) pelas do texto?')) return;

    pararPrevia();
    pararAmostra();
    estado.questoes = resultado.questoes.map(function (r) {
      return { uid: proximoId++, pergunta: r.pergunta, alternativas: r.alternativas, correta: r.correta, audio: null, avisos: r.avisos };
    });
    estado.indiceVisual = 0;

    msgs.push({ tipo: 'ok', texto: resultado.questoes.length + (resultado.questoes.length === 1 ? ' questão lida' : ' questões lidas') + '. Confira abaixo, ajuste o que precisar e anexe os áudios.' });
    resultado.avisosGerais.forEach(function (a) { msgs.push({ tipo: 'alerta', texto: a }); });
    estado.questoes.forEach(function (q, i) {
      if (q.avisos.length) msgs.push({ tipo: 'alerta', texto: 'Questão ' + (i + 1) + ': ' + q.avisos.join(' ') });
    });
    mostrarMensagens(el.msgLeitura, msgs);

    const info = aplicarAudios();
    renderizarQuestoes();
    atualizarTudo();
    if (info) mostrarMensagens(el.msgAudios, info);
  }

  // ---------- áudios ----------

  function numeroDoNome(nome) {
    const base = nome.replace(/\.[^.]+$/, '');
    const m = base.match(/\d+/);
    return m ? parseInt(m[0], 10) : null;
  }

  async function decodificar(arquivo) {
    const ab = await arquivo.arrayBuffer();
    const buffer = await obterAudioCtx().decodeAudioData(ab);
    return { nome: arquivo.name, buffer: buffer, duracao: buffer.duration, numero: numeroDoNome(arquivo.name) };
  }

  // Associa o conjunto de áudios selecionado às questões. Devolve mensagens.
  function aplicarPool() {
    if (modoUnico()) return null;   // o modo separado nunca mexe nos áudios do modo único
    const qs = estado.questoes;
    const pool = estado.poolAudios;
    qs.forEach(function (q) { q.audio = null; });
    if (!pool.length) return null;
    if (!qs.length) return [{ tipo: 'alerta', texto: 'Áudios recebidos. Eles serão associados quando você ler as questões.' }];

    const msgs = [];
    const numeros = pool.map(function (a) { return a.numero; });
    const porNumero = numeros.every(function (n) { return n !== null && n >= 1 && n <= MAX; }) &&
      new Set(numeros).size === pool.length;

    if (porNumero) {
      pool.forEach(function (a) {
        if (a.numero - 1 < qs.length) qs[a.numero - 1].audio = a;
        else msgs.push({ tipo: 'alerta', texto: '“' + a.nome + '” não foi usado: só existem ' + qs.length + ' questões.' });
      });
      msgs.unshift({ tipo: 'ok', texto: 'Áudios associados pela numeração dos arquivos.' });
    } else {
      pool.forEach(function (a, i) {
        if (i < qs.length) qs[i].audio = a;
        else msgs.push({ tipo: 'alerta', texto: '“' + a.nome + '” não foi usado: só existem ' + qs.length + ' questões.' });
      });
      msgs.unshift({ tipo: 'ok', texto: 'Áudios associados pela ordem de seleção (os nomes não têm numeração de 1 a ' + MAX + ' sem repetição). Confira abaixo e troque se precisar.' });
    }
    const faltam = qs.map(function (q, i) { return q.audio ? null : i + 1; }).filter(Boolean);
    if (faltam.length) msgs.push({ tipo: 'alerta', texto: 'Ainda sem áudio: questão ' + faltam.join(', ') + '.' });
    return msgs;
  }

  async function aoSelecionarAudios() {
    if (modoUnico()) { el.inputAudios.value = ''; return; }
    let arquivos = Array.from(el.inputAudios.files || []);
    if (!arquivos.length) return;
    const msgs = [];
    if (arquivos.length > MAX) {
      msgs.push({ tipo: 'alerta', texto: 'Foram selecionados ' + arquivos.length + ' arquivos; só os ' + MAX + ' primeiros foram usados.' });
      arquivos = arquivos.slice(0, MAX);
    }
    mostrarMensagens(el.msgAudios, [{ tipo: 'alerta', texto: 'Lendo os áudios…' }]);

    const lidos = [];
    for (const arq of arquivos) {
      try { lidos.push(await decodificar(arq)); }
      catch (e) {
        console.error(e);
        msgs.push({ tipo: 'problema', texto: 'Não foi possível ler “' + arq.name + '”. Tente MP3 ou WAV.' });
      }
    }
    el.inputAudios.value = '';
    if (!lidos.length) { mostrarMensagens(el.msgAudios, msgs); return; }

    estado.poolAudios = lidos;
    pararAmostra();
    const info = aplicarPool() || [];
    mostrarMensagens(el.msgAudios, info.concat(msgs));
    renderizarQuestoes();
    atualizarTudo();
  }

  async function trocarAudio(q, arquivo) {
    if (!arquivo || modoUnico()) return;
    try {
      pararAmostra();
      q.audio = await decodificar(arquivo);
      mostrarMensagens(el.msgAudios, [{ tipo: 'ok', texto: 'Áudio da questão ' + (estado.questoes.indexOf(q) + 1) + ' trocado por “' + arquivo.name + '”.' }]);
    } catch (e) {
      console.error(e);
      mostrarMensagens(el.msgAudios, [{ tipo: 'problema', texto: 'Não foi possível ler “' + arquivo.name + '”. Tente MP3 ou WAV.' }]);
    }
    renderizarQuestoes();
    atualizarTudo();
  }

  function pararAmostra() {
    const a = estado.amostra;
    if (!a) return;
    estado.amostra = null;
    a.fonte.onended = null;
    try { a.fonte.stop(); } catch (e) { /* já terminou */ }
    a.botao.textContent = '▶ Ouvir';
  }

  async function alternarAmostraBuffer(chave, buffer, botao) {
    if (estado.amostra && estado.amostra.uid === chave) { pararAmostra(); return; }
    pararAmostra();
    pararPrevia();
    const ctx = obterAudioCtx();
    await ctx.resume();
    const fonte = ctx.createBufferSource();
    fonte.buffer = buffer;
    fonte.connect(ctx.destination);
    fonte.onended = function () { if (estado.amostra && estado.amostra.fonte === fonte) pararAmostra(); };
    estado.amostra = { uid: chave, fonte: fonte, botao: botao };
    botao.textContent = '■ Parar';
    fonte.start();
  }

  function alternarAmostra(q, botao) { return alternarAmostraBuffer(q.uid, q.audio.buffer, botao); }

  // ---------- áudio único com várias questões ----------

  function pausaCurta() { return new Promise(function (r) { setTimeout(r, 40); }); }

  // Procura os marcadores "Questão N" e corta um trecho por questão (cópia exata das amostras).
  function analisarUnico(tolerante) {
    const u = estado.unico;
    const esperado = estado.questoes.length || null;
    const r = window.Separador.analisarBuffer(u.buffer, { esperado: esperado, tolerante: !!tolerante });
    const ctx = obterAudioCtx();
    u.trechos = r.trechos.map(function (t) {
      const buf = window.Separador.cortar(ctx, u.buffer, t.inicio, t.fim);
      return { indice: t.indice, inicio: t.inicio, fim: t.fim, buffer: buf, duracao: buf.duration };
    });
    u.avisos = r.avisos;
    u.analiseOk = r.ok;
    u.esperadoUsado = esperado;
    u.tolerante = !!tolerante;
  }

  // Associa o 1º trecho à 1ª questão, o 2º à 2ª… Só associa se TODOS os marcadores foram achados.
  function aplicarUnico() {
    const qs = estado.questoes;
    const u = estado.unico;
    qs.forEach(function (q) { q.audio = null; });
    if (!u) return null;
    if (qs.length && u.esperadoUsado !== qs.length) analisarUnico(u.tolerante);   // nº de questões mudou: refaz a busca

    const n = qs.length;
    const achados = u.trechos.length;
    u.ok = !!u.analiseOk && n > 0 && achados === n;
    const msgs = u.avisos.map(function (a) { return { tipo: 'alerta', texto: a }; });

    if (!achados) {
      msgs.unshift({ tipo: 'problema', texto: 'Nenhum marcador “Questão N” foi identificado neste áudio, então nada foi separado. Confira se a narração começa com “Questão 1.” e use “Escolher outro arquivo”.' });
    } else if (!n) {
      msgs.unshift({ tipo: 'alerta', texto: achados + (achados === 1 ? ' trecho identificado' : ' trechos identificados') + ' no áudio. Cole e leia as questões para associá-los.' });
    } else if (!u.ok) {
      msgs.unshift({ tipo: 'problema', texto: 'Foram identificados ' + achados + ' de ' + n + ' marcadores “Questão N”. Para evitar uma associação errada, nenhum trecho foi ligado às questões. ' + (u.tolerante ? 'Escolha outro arquivo ou use os áudios separados.' : 'Clique em “Tentar novamente” (análise mais tolerante) ou escolha outro arquivo.') });
    } else {
      u.trechos.forEach(function (t, i) {
        qs[i].audio = { nome: u.nome + ' (trecho ' + (i + 1) + ')', buffer: t.buffer, duracao: t.duracao, numero: i + 1 };
      });
      msgs.unshift({ tipo: 'ok', texto: achados + (achados === 1 ? ' trecho identificado e associado' : ' trechos identificados e associados') + ' às questões, na ordem do áudio. Ouça cada trecho abaixo para conferir antes de gerar o vídeo.' });
    }
    return msgs;
  }

  function aplicarAudios() {
    const info = estado.modoAudio === 'unico' ? aplicarUnico() : aplicarPool();
    renderizarUnico();
    return info;
  }

  function renderizarUnico() {
    pararAmostra();
    const u = estado.unico;
    const mostrar = estado.modoAudio === 'unico' && !!u;
    el.unicoInfo.hidden = !mostrar;
    el.unicoTrechos.textContent = '';
    if (!mostrar) return;

    el.unicoArquivo.textContent = 'Arquivo: ' + u.nome + ' · ' + formatarSeg(u.duracao);
    if (!u.trechos.length) {
      el.unicoTrechos.appendChild(criar('li', { className: 'solto', textContent: 'Nenhum trecho identificado.' }));
    }
    u.trechos.forEach(function (t, i) {
      const ouvir = criar('button', { type: 'button', className: 'secundario', textContent: '▶ Ouvir' });
      ouvir.setAttribute('aria-label', 'Ouvir o trecho da questão ' + (i + 1));
      ouvir.addEventListener('click', function () { alternarAmostraBuffer('trecho-' + i, t.buffer, ouvir); });
      const tempo = formatarTempo(t.inicio) + ' → ' + formatarTempo(t.fim) + ' · ' + formatarSeg(t.duracao) + (u.ok ? '' : ' · não associado');
      el.unicoTrechos.appendChild(criar('li', { className: u.ok ? '' : 'solto' }, [
        criar('span', { className: 'rotulo-trecho', textContent: 'Questão ' + (i + 1) + ' (no áudio)' }),
        criar('span', { className: 'tempo-trecho', textContent: tempo }),
        ouvir
      ]));
    });
    el.btnUnicoRetry.hidden = u.ok || u.tolerante;
    el.rotuloUnicoOutro.hidden = false;
  }

  async function aoSelecionarAudioUnico(arquivo) {
    if (!arquivo || !modoUnico()) return;
    const seq = ++estado.seqUnico;
    pararPrevia();
    pararAmostra();
    estado.processando = true;
    estado.questoes.forEach(function (q) { q.audio = null; });
    renderizarQuestoes();
    atualizarResumo();
    mostrarMensagens(el.msgAudios, [{ tipo: 'alerta', texto: 'Lendo e analisando o áudio único… aguarde.' }]);

    function encerrar(msgs) {
      estado.processando = false;
      renderizarUnico();
      renderizarQuestoes();
      atualizarTudo();
      mostrarMensagens(el.msgAudios, msgs || []);
    }

    let lido;
    try { lido = await decodificar(arquivo); }
    catch (e) {
      console.error(e);
      if (seq !== estado.seqUnico) return;
      encerrar([{ tipo: 'problema', texto: 'Não foi possível ler “' + arquivo.name + '”. Tente MP3 ou WAV.' }]);
      return;
    }
    await pausaCurta();   // deixa a mensagem aparecer antes da análise
    if (seq !== estado.seqUnico || !modoUnico()) return;
    estado.unico = { nome: arquivo.name, buffer: lido.buffer, duracao: lido.duracao, trechos: [], avisos: [], ok: false, analiseOk: false, esperadoUsado: null, tolerante: false };
    try { analisarUnico(false); }
    catch (e) {
      console.error(e);
      encerrar([{ tipo: 'problema', texto: 'Não foi possível analisar o áudio. Tente outro arquivo ou use os áudios separados.' }]);
      return;
    }
    estado.processando = false;
    const info = aplicarAudios();
    renderizarQuestoes();
    atualizarTudo();
    mostrarMensagens(el.msgAudios, info || []);
  }

  async function tentarNovamenteUnico() {
    if (!estado.unico) return;
    mostrarMensagens(el.msgAudios, [{ tipo: 'alerta', texto: 'Analisando de novo, com critério mais tolerante…' }]);
    await pausaCurta();
    try { analisarUnico(true); }
    catch (e) { console.error(e); mostrarMensagens(el.msgAudios, [{ tipo: 'problema', texto: 'Não foi possível analisar o áudio.' }]); return; }
    const info = aplicarAudios() || [];
    if (estado.unico.ok) info.splice(1, 0, { tipo: 'alerta', texto: 'Análise tolerante: ouça cada trecho para ter certeza de que nada foi cortado.' });
    renderizarQuestoes();
    atualizarTudo();
    mostrarMensagens(el.msgAudios, info);
  }

  // Mostra só o que pertence ao modo escolhido (painel, título e instruções).
  function aplicarVisualModo() {
    el.painelSeparados.hidden = modoUnico();
    el.painelUnico.hidden = !modoUnico();
    el.tituloAudios.textContent = modoUnico() ? ' Confira as questões e envie o áudio único' : ' Confira as questões e anexe os áudios';
    const marcado = document.querySelector('input[name="modoAudio"][value="' + estado.modoAudio + '"]');
    if (marcado) marcado.checked = true;
  }

  function definirModoAudio(modo, forcar) {
    if (estado.modoAudio === modo && !forcar) return;
    estado.modoAudio = modo;
    estado.seqUnico++;            // qualquer análise em andamento é descartada
    estado.processando = false;
    pararAmostra();
    pararPrevia();
    aplicarVisualModo();
    const info = aplicarAudios();
    renderizarQuestoes();
    atualizarTudo();
    mostrarMensagens(el.msgAudios, info || []);
  }

  // O navegador pode restaurar o botão marcado sem avisar (recarregar, voltar): o modo segue o botão.
  function sincronizarModoComTela() {
    const marcado = document.querySelector('input[name="modoAudio"]:checked');
    const modo = marcado ? marcado.value : 'separados';
    if (modo !== estado.modoAudio) definirModoAudio(modo);
    else aplicarVisualModo();
  }


  // ---------- cartões de conferência ----------

  function atualizarChip(q, chip) {
    const p = problemasDaQuestao(q);
    if (modoUnico() && p.length === 1 && p[0] === 'áudio') {
      // no modo áudio único o áudio não é "falta": ele vem do arquivo único
      chip.textContent = estado.processando ? 'Processando áudio…' : (estado.unico ? 'Sem trecho de áudio' : 'Aguardando áudio único');
      chip.className = 'chip pendente';
      return;
    }
    chip.textContent = p.length ? 'Falta: ' + p.join(', ') : 'Pronta';
    chip.className = 'chip ' + (p.length ? 'pendente' : 'ok');
  }

  function criarBotaoIcone(texto, rotulo, aoClicar, desativado, classe) {
    const b = criar('button', { type: 'button', textContent: texto, className: classe || '', disabled: !!desativado });
    b.setAttribute('aria-label', rotulo);
    b.title = rotulo;
    b.addEventListener('click', aoClicar);
    return b;
  }

  function criarCartao(q, i) {
    const art = criar('article', { className: 'questao' });
    const chip = criar('span');
    atualizarChip(q, chip);

    const acoes = criar('div', { className: 'acoes' }, [
      criarBotaoIcone('↑', 'Mover a questão ' + (i + 1) + ' para cima', function () { mover(i, -1); }, i === 0),
      criarBotaoIcone('↓', 'Mover a questão ' + (i + 1) + ' para baixo', function () { mover(i, 1); }, i === estado.questoes.length - 1),
      criarBotaoIcone('✕', 'Excluir a questão ' + (i + 1), function () { excluir(i); }, false, 'excluir')
    ]);
    art.appendChild(criar('div', { className: 'questao-topo' }, [criar('h3', { textContent: 'Questão ' + (i + 1) }), chip, acoes]));

    // enunciado
    const area = criar('textarea', { rows: 3, value: q.pergunta });
    area.setAttribute('aria-label', 'Enunciado da questão ' + (i + 1));
    area.addEventListener('input', function () { q.pergunta = area.value; atualizarChip(q, chip); atualizarResumoLeve(); agendarRedesenho(); });
    art.appendChild(criar('label', { className: 'campo' }, [criar('span', { textContent: 'Enunciado (é o que a narração lê)' }), area]));

    // alternativas + gabarito
    art.appendChild(criar('p', { className: 'legenda-gab', textContent: 'Marque o círculo da alternativa correta (gabarito):' }));
    const linhas = [];
    q.alternativas.forEach(function (texto, k) {
      const campo = criar('input', { type: 'text', value: texto });
      campo.setAttribute('aria-label', 'Alternativa ' + LETRAS[k] + ' da questão ' + (i + 1));
      campo.addEventListener('input', function () { q.alternativas[k] = campo.value; atualizarChip(q, chip); agendarRedesenho(); });
      const radio = criar('input', { type: 'radio', name: 'gab-' + q.uid, value: String(k), checked: q.correta === k });
      radio.setAttribute('aria-label', 'Alternativa ' + LETRAS[k] + ' é a correta');
      radio.addEventListener('change', function () {
        q.correta = k;
        linhas.forEach(function (l, idx) { l.classList.toggle('correta', idx === k); });
        atualizarChip(q, chip);
        agendarRedesenho();
      });
      const linha = criar('div', { className: 'alt' + (q.correta === k ? ' correta' : '') }, [criar('span', { className: 'letra', textContent: LETRAS[k] }), campo, criar('label', { className: 'alvo-radio' }, [radio])]);
      linhas.push(linha);
      art.appendChild(linha);
    });

    if (q.avisos.length) {
      art.appendChild(criar('div', { className: 'questao-avisos' }, q.avisos.map(function (a) { return criar('p', { textContent: a }); })));
    }

    // áudio (o conteúdo muda conforme o modo escolhido)
    if (modoUnico()) {
      let texto = 'Aguardando o envio do áudio único';
      if (q.audio) texto = 'Trecho ' + q.audio.numero + ' do áudio único · ' + formatarSeg(q.audio.duracao);
      else if (estado.processando) texto = 'Processando o áudio único…';
      else if (estado.unico) texto = 'Nenhum trecho associado a esta questão';
      const nomeU = criar('span', { className: 'audio-nome' + (q.audio || estado.processando || !estado.unico ? '' : ' sem'), textContent: texto });
      const ouvirU = criar('button', { type: 'button', className: 'secundario', textContent: '▶ Ouvir', disabled: !q.audio });
      ouvirU.addEventListener('click', function () { alternarAmostra(q, ouvirU); });
      art.appendChild(criar('div', { className: 'audio-linha' }, [nomeU, ouvirU]));
    } else {
      const nome = criar('span', {
        className: 'audio-nome' + (q.audio ? '' : ' sem'),
        textContent: q.audio ? 'Áudio: ' + q.audio.nome + ' · ' + formatarSeg(q.audio.duracao) : 'Sem áudio associado'
      });
      const ouvir = criar('button', { type: 'button', className: 'secundario', textContent: '▶ Ouvir', disabled: !q.audio });
      ouvir.addEventListener('click', function () { alternarAmostra(q, ouvir); });
      const entrada = criar('input', { type: 'file', accept: 'audio/*,.mp3,.wav,.m4a,.ogg', hidden: true });
      entrada.addEventListener('change', function () { trocarAudio(q, entrada.files[0]); });
      const trocar = criar('label', { className: 'botao-arquivo leve' }, [document.createTextNode(q.audio ? 'Trocar áudio' : 'Anexar áudio'), entrada]);
      art.appendChild(criar('div', { className: 'audio-linha' }, [nome, ouvir, trocar]));
    }

    // foco: a prévia passa a mostrar esta questão
    art.addEventListener('focusin', function () {
      const idx = estado.questoes.indexOf(q);
      if (idx < 0 || idx === estado.indiceVisual) return;
      estado.indiceVisual = idx;
      marcarFoco();
      agendarRedesenho();
    });
    return art;
  }

  function marcarFoco() {
    Array.from(el.lista.children).forEach(function (c, i) { c.classList.toggle('foco', i === estado.indiceVisual); });
  }

  function renderizarQuestoes() {
    pararAmostra();
    el.lista.textContent = '';
    estado.questoes.forEach(function (q, i) { el.lista.appendChild(criarCartao(q, i)); });
    el.vazio.hidden = estado.questoes.length > 0;
    marcarFoco();
  }

  function mover(i, delta) {
    const j = i + delta;
    if (j < 0 || j >= estado.questoes.length) return;
    const t = estado.questoes[i];
    estado.questoes[i] = estado.questoes[j];
    estado.questoes[j] = t;
    estado.indiceVisual = j;
    renderizarQuestoes();
    atualizarTudo();
  }

  function excluir(i) {
    estado.questoes.splice(i, 1);
    if (estado.indiceVisual >= estado.questoes.length) estado.indiceVisual = Math.max(0, estado.questoes.length - 1);
    renderizarQuestoes();
    atualizarTudo();
  }

  function atualizarResumoLeve() { atualizarResumo(); }

  function atualizarTudo() {
    atualizarResumo();
    desenharEstatico('pergunta');
  }

  // ---------- temas ----------

  function montarTemas() {
    el.temas.textContent = '';
    window.Temas.ORDEM.forEach(function (id) {
      const t = window.Temas.TEMAS[id];
      const amostra = criar('span', { className: 'amostra' });
      amostra.style.background = 'linear-gradient(135deg,' + t.fundoTopo + ',' + t.fundoBase + ' 60%,' + t.acento1 + ')';
      const b = criar('button', { type: 'button', className: 'tema' }, [amostra, document.createTextNode(t.nome)]);
      b.dataset.tema = id;
      b.setAttribute('aria-pressed', String(id === estado.tema));
      b.addEventListener('click', function () {
        estado.tema = id;
        Array.from(el.temas.children).forEach(function (c) { c.setAttribute('aria-pressed', String(c.dataset.tema === id)); });
        if (!estado.previaAtiva) desenharEstatico('pergunta');
      });
      el.temas.appendChild(b);
    });
  }

  // ---------- prévia animada ----------

  function mostrarMsgPrevia(texto) {
    el.msgPrevia.textContent = texto || '';
    el.msgPrevia.hidden = !texto;
  }

  function pararPrevia() {
    cancelAnimationFrame(estado.rafId);
    estado.fontesPrevia.forEach(function (f) { try { f.stop(); } catch (e) { /* já parou */ } });
    estado.fontesPrevia = [];
    if (!estado.previaAtiva) return;
    estado.previaAtiva = false;
    el.btnTocar.hidden = false;
    el.btnParar.hidden = true;
    desenharEstatico('pergunta');
  }

  async function tocarPrevia() {
    mostrarMsgPrevia('');
    const erros = validarTudo();
    if (erros.length) { mostrarMsgPrevia(erros[0] + (erros.length > 1 ? ' (e mais ' + (erros.length - 1) + ')' : '')); return; }
    if (estado.exportando) return;

    pararPrevia();
    pararAmostra();

    const projeto = projetoAtual();
    const tema = temaAtual();
    const dados = estado.questoes.map(dadosDaQuestao);
    const ctx = obterAudioCtx();
    await ctx.resume();

    const t0 = ctx.currentTime + 0.2;
    estado.fontesPrevia = window.AudioMix.agendar(ctx, projeto, buffersAtuais(), t0);
    estado.previaAtiva = true;
    el.btnTocar.hidden = true;
    el.btnParar.hidden = false;

    let ultima = '';
    function passo() {
      if (!estado.previaAtiva) return;
      const t = ctx.currentTime - t0;
      if (t >= projeto.total) { pararPrevia(); return; }
      const quadro = Math.max(0, Math.floor(t * projeto.fps));
      const loc = window.Timeline.localizar(projeto, quadro);
      const est = window.Timeline.estadoNoQuadro(projeto.questoes[loc.q], loc.f);
      const chave = loc.q + ':' + window.Timeline.chaveEstado(est);
      if (chave !== ultima) {
        ultima = chave;
        window.Renderer.desenharQuadro(ctxPrevia, dados[loc.q], tema, est);
        el.rotuloPrevia.textContent = 'Reproduzindo: questão ' + (loc.q + 1) + ' de ' + dados.length;
      }
      estado.rafId = requestAnimationFrame(passo);
    }
    estado.rafId = requestAnimationFrame(passo);
  }

  // ---------- exportação ----------

  function mostrarErro(texto) {
    el.erro.textContent = texto || '';
    el.erro.hidden = !texto;
  }

  function definirProgresso(v) {
    const pct = Math.round(Math.max(0, Math.min(1, v)) * 100);
    el.barraPreenchida.style.width = pct + '%';
    el.barra.setAttribute('aria-valuenow', String(pct));
  }

  function bloquearEdicao(bloquear) {
    el.areaEdicao.disabled = bloquear;
    el.btnTocar.disabled = bloquear;
  }

  function nomeDoArquivo() {
    const d = new Date();
    const p = function (n) { return String(n).padStart(2, '0'); };
    return 'quiz-devmapas-' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + '.mp4';
  }

  async function gerarMP4() {
    mostrarErro('');
    mostrarMsgPrevia('');
    const erros = validarTudo();
    if (erros.length) { mostrarErro(erros.join('\n')); return; }

    // celular sem o motor rápido: o método compatível gasta muita memória e pode derrubar a aba
    if (ehCelular() && estado.questoes.length > 1) {
      const escolhido = (document.getElementById('motorExport') || { value: 'auto' }).value;
      const rapido = escolhido !== 'legado' && window.Exportador.suportaRapido ? await window.Exportador.suportaRapido() : false;
      if (!rapido && !window.confirm('Neste celular a exportação usará o método compatível (FFmpeg), que gasta muita memória e pode travar o navegador com mais de 1 questão.\n\nContinuar mesmo assim?')) return;
    }

    pararPrevia();
    pararAmostra();
    const projeto = projetoAtual();

    el.resultado.hidden = true;
    el.btnBaixar.disabled = true;
    el.btnCompartilhar.hidden = true;
    estado.arquivoCompartilhar = null;
    el.videoFinal.removeAttribute('src');
    el.videoFinal.load();
    if (estado.urlVideo) { URL.revokeObjectURL(estado.urlVideo); estado.urlVideo = null; }
    el.log.textContent = '';

    estado.exportando = true;
    manterTelaLigada(true);
    bloquearEdicao(true);
    el.btnGerar.disabled = true;
    el.btnCancelar.hidden = false;
    el.blocoProgresso.hidden = false;
    definirProgresso(0);
    el.statusExport.textContent = 'Preparando…';

    let cancelado = false;
    el.btnCancelar.onclick = function () { cancelado = true; window.Exportador.cancelarExportacao(); };

    window.Exportador.motor = (document.getElementById('motorExport') || { value: 'auto' }).value;
    const inicioExport = performance.now();
    estado.motorExport = '';
    try {
      const blob = await window.Exportador.exportarMP4({
        questoes: estado.questoes.map(dadosDaQuestao),
        tema: temaAtual(),
        projeto: projeto,
        buffers: buffersAtuais(),
        aoMotor: function (nome) { estado.motorExport = nome; },
        aoStatus: function (t) { el.statusExport.textContent = t; },
        aoProgresso: definirProgresso,
        aoLog: function (linha) {
          el.log.textContent += linha + '\n';
          el.log.scrollTop = el.log.scrollHeight;
        }
      });

      estado.urlVideo = URL.createObjectURL(blob);
      estado.nomeArquivo = nomeDoArquivo();
      el.videoFinal.src = estado.urlVideo;
      el.resultado.hidden = false;
      el.btnBaixar.disabled = false;
      prepararCompartilhar(blob);
      el.statusExport.textContent = 'Pronto! O arquivo MP4 foi gerado.';
      definirProgresso(1);

      const mb = (blob.size / 1048576).toFixed(2).replace('.', ',');
      const gasto = (performance.now() - inicioExport) / 1000;
      const base = 'Arquivo: ' + estado.nomeArquivo + ' · ' + mb + ' MB · gerado em ' + gasto.toFixed(1).replace('.', ',') + ' s' + (estado.motorExport ? ' · motor: ' + estado.motorExport : '') + ' · ';
      el.infoResultado.textContent = base + 'duração prevista: ' + formatarSeg(projeto.total);
      el.videoFinal.onloadedmetadata = function () {
        el.infoResultado.textContent = base + el.videoFinal.videoWidth + '×' + el.videoFinal.videoHeight +
          ' · duração lida do arquivo: ' + formatarSeg(el.videoFinal.duration);
      };
    } catch (e) {
      console.error(e);
      if (cancelado) {
        el.statusExport.textContent = 'Exportação cancelada.';
      } else {
        mostrarErro('Não foi possível gerar o MP4.\n' + (e && e.message ? e.message : e) +
          '\n\nDica: feche outras abas, tente em um computador ou com menos questões.');
        el.statusExport.textContent = 'A exportação falhou.';
      }
    } finally {
      estado.exportando = false;
      manterTelaLigada(false);
      bloquearEdicao(false);
      el.btnGerar.disabled = false;
      el.btnCancelar.hidden = true;
      el.btnCancelar.onclick = null;
    }
  }

  // ---------- celular: tela ligada, compartilhar, avisos ----------

  // Se a tela apagar, o navegador do celular pausa a aba e a exportação trava.
  let travaTela = null;
  async function manterTelaLigada(ligar) {
    try {
      if (ligar) {
        if (navigator.wakeLock && navigator.wakeLock.request && !travaTela) travaTela = await navigator.wakeLock.request('screen');
      } else if (travaTela) {
        const t = travaTela; travaTela = null; await t.release();
      }
    } catch (e) { travaTela = null; /* sem permissão: segue sem a trava */ }
  }
  // a trava é solta quando a aba vai para segundo plano; pede de novo ao voltar
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && estado.exportando && !travaTela) manterTelaLigada(true);
    if (document.visibilityState === 'hidden' && estado.exportando) {
      estado.avisoSegundoPlano = true;
    } else if (document.visibilityState === 'visible' && estado.avisoSegundoPlano) {
      estado.avisoSegundoPlano = false;
      if (estado.exportando) el.statusExport.textContent = 'Você saiu da aba durante a exportação. Mantenha esta tela aberta até terminar; se travar, cancele e tente de novo.';
    }
  });

  // Compartilhar/Salvar: no celular é o jeito mais prático de levar o MP4 para a galeria ou o Instagram.
  function prepararCompartilhar(blob) {
    try {
      const arquivo = new File([blob], estado.nomeArquivo, { type: 'video/mp4' });
      if (navigator.canShare && navigator.canShare({ files: [arquivo] })) {
        estado.arquivoCompartilhar = arquivo;
        el.btnCompartilhar.hidden = false;
      }
    } catch (e) { /* sem suporte: fica só o botão Baixar */ }
  }
  async function compartilharMP4() {
    if (!estado.arquivoCompartilhar) return;
    try {
      await navigator.share({ files: [estado.arquivoCompartilhar], title: 'Quiz DevMapas' });
    } catch (e) {
      if (e && e.name !== 'AbortError') mostrarErro('Não foi possível abrir o compartilhamento. Use “Baixar MP4”.');
    }
  }

  function ehCelular() {
    const ua = navigator.userAgent || '';
    const ipadNovo = /Macintosh/i.test(ua) && navigator.maxTouchPoints > 1;   // iPad que se apresenta como Mac
    return /Android|iPhone|iPad|iPod|Mobi/i.test(ua) || ipadNovo;
  }
  async function avisarCelular() {
    if (!ehCelular()) return;
    const rapido = window.Exportador && window.Exportador.suportaRapido ? await window.Exportador.suportaRapido() : false;
    el.avisoCelular.textContent = rapido
      ? 'Celular detectado. O motor rápido está disponível neste aparelho. Mantenha a tela ligada e esta aba aberta durante a exportação; se o navegador fechar a aba, tente com menos questões.'
      : 'Celular detectado. Este navegador não oferece o motor rápido (H.264 por WebCodecs); a exportação usaria o método compatível, que gasta muita memória e pode travar. Prefira um computador ou, no celular, 1 questão por vez.';
    el.avisoCelular.hidden = false;
  }

  function baixarMP4() {
    if (!estado.urlVideo) return;
    const a = document.createElement('a');
    a.href = estado.urlVideo;
    a.download = estado.nomeArquivo;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  // ---------- sons de efeito ----------

  async function carregarEfeito(url) {
    const resp = await fetch(url);
    if (!resp.ok) throw new Error('HTTP ' + resp.status + ' em ' + url);
    return obterAudioCtx().decodeAudioData(await resp.arrayBuffer());
  }

  async function carregarEfeitos() {
    try { estado.pingBuffer = await carregarEfeito('assets/ping.mp3'); } catch (e) { console.error(e); }
    try { estado.tickBuffer = await carregarEfeito('assets/tick.mp3'); } catch (e) { console.error(e); }
  }

  // ---------- eventos ----------

  el.btnLer.addEventListener('click', lerTexto);
  el.btnExemplo.addEventListener('click', function () { el.texto.value = window.Parser.EXEMPLO; el.texto.focus(); });
  el.inputAudios.addEventListener('change', aoSelecionarAudios);
  Array.from(document.querySelectorAll('input[name="modoAudio"]')).forEach(function (r) {
    r.addEventListener('change', function () { if (r.checked) definirModoAudio(r.value); });
  });
  [el.inputAudioUnico, el.inputAudioUnico2].forEach(function (inp) {
    inp.addEventListener('change', function () {
      const arq = inp.files && inp.files[0];
      inp.value = '';
      aoSelecionarAudioUnico(arq);
    });
  });
  el.btnUnicoRetry.addEventListener('click', tentarNovamenteUnico);

  el.contagemSelect.addEventListener('change', function () {
    el.contagemCustomBox.hidden = el.contagemSelect.value !== 'custom';
    atualizarTudo();
  });
  el.contagemCustom.addEventListener('input', atualizarTudo);

  el.btnTocar.addEventListener('click', tocarPrevia);
  el.btnParar.addEventListener('click', pararPrevia);
  el.btnVerPergunta.addEventListener('click', function () { if (!estado.previaAtiva) desenharEstatico('pergunta'); });
  el.btnVerResposta.addEventListener('click', function () { if (!estado.previaAtiva) desenharEstatico('resposta'); });

  el.btnGerar.addEventListener('click', gerarMP4);
  el.btnBaixar.addEventListener('click', baixarMP4);
  el.btnCompartilhar.addEventListener('click', compartilharMP4);

  // ---------- atalho flutuante (celular): vai e volta entre a edição e a prévia ----------
  function configurarAtalho() {
    const previa = document.getElementById('previa');
    if (!previa || !el.btnAtalho) return;
    let previaVisivel = false;
    function rotular() { el.btnAtalho.textContent = previaVisivel ? '↑ Editar' : '▶ Prévia'; }
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (itens) { previaVisivel = itens[0].isIntersecting; rotular(); }, { threshold: 0.35 }).observe(previa);
    }
    el.btnAtalho.addEventListener('click', function () {
      if (previaVisivel) window.scrollTo({ top: 0, behavior: 'smooth' });
      else previa.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    rotular();
  }

  // ---------- início ----------

  avisarCelular();
  configurarAtalho();
  // fonte Poppins (local) carregada: redesenha a prévia, que pode ter saído com a fonte reserva
  if (window.Renderer.garantirFontes) window.Renderer.garantirFontes().then(function () { desenharEstatico('pergunta'); });
  montarTemas();
  sincronizarModoComTela();
  window.addEventListener('pageshow', sincronizarModoComTela);
  renderizarQuestoes();
  atualizarTudo();
  carregarEfeitos();
})();
