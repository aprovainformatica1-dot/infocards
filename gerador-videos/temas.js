/* temas.js
 * Cinco temas para o vídeo. O roxo/lilás é o padrão da DevMapas.
 * Cada tema define TODAS as cores usadas no quadro: fundo, caixas,
 * alternativas, destaques e cronômetro.
 */
(function (global) {
  'use strict';

  const TEMAS = {
    roxo: {
      id: 'roxo', nome: 'Roxo',
      fundoTopo: '#26095c', fundoBase: '#4b23a6',
      brilhoRgb: '185,160,255', brilhoClaro: '#e8deff',
      acento1: '#ffc933', acento2: '#ff8a1f', acentoRgb: '255,201,51',
      tinta: '#25095a'
    },
    azul: {
      id: 'azul', nome: 'Azul',
      fundoTopo: '#031c4d', fundoBase: '#0a58c4',
      brilhoRgb: '140,190,255', brilhoClaro: '#dcebff',
      acento1: '#5ee6ff', acento2: '#38a8ff', acentoRgb: '94,230,255',
      tinta: '#04224f'
    },
    verde: {
      id: 'verde', nome: 'Verde',
      fundoTopo: '#04301f', fundoBase: '#0e7a4c',
      brilhoRgb: '150,235,190', brilhoClaro: '#dcfaea',
      acento1: '#d4f35a', acento2: '#7bdc4a', acentoRgb: '212,243,90',
      tinta: '#05301f'
    },
    rosa: {
      id: 'rosa', nome: 'Rosa',
      fundoTopo: '#4a0632', fundoBase: '#b51f78',
      brilhoRgb: '255,170,220', brilhoClaro: '#ffe0f1',
      acento1: '#ffd36e', acento2: '#ff7fb0', acentoRgb: '255,211,110',
      tinta: '#4a0632'
    },
    laranja: {
      id: 'laranja', nome: 'Laranja',
      fundoTopo: '#4a1400', fundoBase: '#cf5a0c',
      brilhoRgb: '255,190,140', brilhoClaro: '#ffe8d6',
      acento1: '#ffe36b', acento2: '#ffae2e', acentoRgb: '255,227,107',
      tinta: '#4a1400'
    }
  };

  global.Temas = { TEMAS: TEMAS, ORDEM: ['roxo', 'azul', 'verde', 'rosa', 'laranja'], PADRAO: 'roxo' };
})(window);
