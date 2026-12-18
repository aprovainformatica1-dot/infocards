/* parser.js
 * Reconhece as questões pelo padrão de texto (sem IA, sem serviços externos):
 *
 *   1) Enunciado da questão...
 *   A) alternativa
 *   B) alternativa
 *   C) alternativa
 *   D) alternativa
 *   GABARITO: B
 *
 * Cada questão termina na linha "GABARITO: X". A numeração é opcional.
 */
(function (global) {
  'use strict';

  const MAX_QUESTOES = 4;
  const LETRAS = ['A', 'B', 'C', 'D'];

  const RE_GABARITO = /^\s*gabarito\s*[:\-–—=]?\s*(?:letra\s*|alternativa\s*)?\(?\s*([A-Za-z])\s*\)?\s*[.)]?\s*$/i;
  const RE_ALTERNATIVA = /^\s*\(?([A-Ea-e])\s*[)\.\-–:]\s*(.*)$/;
  const RE_TITULO_QUESTAO = /^\s*quest[ãa]o\s*\d+\s*[:.\-–]?\s*$/i;
  const RE_NUMERO_INICIAL = /^\s*(?:quest[ãa]o\s*)?\d+\s*[)\.\-–:]\s*/i;
  const RE_ITEM_LISTA = /^\s*(?:[IVX]+\s*[-–.)]|\d+\s*[-–.)]|[•*\-])\s*/;

  // Junta as linhas de um trecho: quebra de linha vira espaço, exceto antes de itens de lista (I, II, •…)
  function juntarLinhas(linhas) {
    let saida = '';
    linhas.forEach(function (linha) {
      const l = linha.trim();
      if (!l) return;
      if (!saida) { saida = l; return; }
      saida += (RE_ITEM_LISTA.test(l) ? '\n' : ' ') + l;
    });
    return saida.trim();
  }

  function interpretarBloco(bloco) {
    const avisos = [];
    let enunciado = [];
    const alternativas = [];   // cada item: array de linhas
    let atual = null;          // null = enunciado

    bloco.linhas.forEach(function (linha, i) {
      if (RE_TITULO_QUESTAO.test(linha) && enunciado.length === 0 && alternativas.length === 0) return;
      const m = linha.match(RE_ALTERNATIVA);
      if (m) {
        const indice = m[1].toUpperCase().charCodeAt(0) - 65;
        if (indice === alternativas.length) {
          alternativas.push([m[2]]);
          atual = alternativas.length - 1;
          return;
        }
        if (indice > alternativas.length && indice <= 4) {
          while (alternativas.length < indice) {
            avisos.push('A alternativa ' + String.fromCharCode(65 + alternativas.length) + ' não foi encontrada.');
            alternativas.push(['']);
          }
          alternativas.push([m[2]]);
          atual = alternativas.length - 1;
          return;
        }
      }
      if (atual === null) enunciado.push(linha);
      else alternativas[atual].push(linha);
    });

    // remove a numeração do começo do enunciado ("1)", "Questão 1 -")
    const primeira = enunciado.findIndex(function (l) { return l.trim() !== ''; });
    if (primeira >= 0) enunciado[primeira] = enunciado[primeira].replace(RE_NUMERO_INICIAL, '');

    const textos = alternativas.map(juntarLinhas);
    if (textos.length > 4) {
      avisos.push('Esta questão tem mais de 4 alternativas; o vídeo comporta A, B, C e D (as demais foram ignoradas).');
    }
    while (textos.length < 4) {
      if (textos.length > 0 || alternativas.length === 0) {
        avisos.push('A alternativa ' + LETRAS[textos.length] + ' não foi encontrada.');
      }
      textos.push('');
    }

    let correta = -1;
    if (bloco.gabarito) {
      correta = LETRAS.indexOf(bloco.gabarito);
      if (correta < 0) avisos.push('Gabarito “' + bloco.gabarito + '” inválido: use A, B, C ou D.');
    } else {
      avisos.push('Esta questão está sem a linha “GABARITO: letra”.');
    }

    return {
      pergunta: juntarLinhas(enunciado),
      alternativas: textos.slice(0, 4),
      correta: correta,
      avisos: avisos
    };
  }

  function lerQuestoes(texto) {
    const linhas = String(texto || '').replace(/\r\n?/g, '\n').split('\n');
    const blocos = [];
    let atual = [];

    linhas.forEach(function (linha) {
      const m = linha.match(RE_GABARITO);
      if (m) {
        blocos.push({ linhas: atual, gabarito: m[1].toUpperCase() });
        atual = [];
      } else {
        atual.push(linha);
      }
    });
    if (atual.some(function (l) { return l.trim() !== ''; })) {
      blocos.push({ linhas: atual, gabarito: null });
    }

    const validos = blocos.filter(function (b) {
      return b.linhas.some(function (l) { return l.trim() !== ''; });
    });

    const avisosGerais = [];
    if (validos.length > MAX_QUESTOES) {
      avisosGerais.push('Foram encontradas ' + validos.length + ' questões; só as ' + MAX_QUESTOES + ' primeiras foram usadas (limite por vídeo).');
    }

    return {
      questoes: validos.slice(0, MAX_QUESTOES).map(interpretarBloco),
      avisosGerais: avisosGerais
    };
  }

  const EXEMPLO =
    '1) Qual protocolo é utilizado para o envio de e-mails entre servidores?\n' +
    'A) IMAP\n' +
    'B) SMTP\n' +
    'C) POP3\n' +
    'D) FTP\n' +
    'GABARITO: B\n' +
    '\n' +
    '2) No Excel, qual função soma apenas os valores que atendem a um critério?\n' +
    'A) SOMASE\n' +
    'B) PROCV\n' +
    'C) SE\n' +
    'D) CONT.SE\n' +
    'GABARITO: A';

  global.Parser = { MAX_QUESTOES: MAX_QUESTOES, lerQuestoes: lerQuestoes, EXEMPLO: EXEMPLO };
})(window);
