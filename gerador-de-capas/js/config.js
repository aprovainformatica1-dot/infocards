/**
 * CONFIGURAÇÃO DO GERADOR DE CAPAS
 * Tudo que costuma mudar fica aqui: paletas, fontes, textos fixos e medidas.
 * As posições de cada formato estão em "unidades base" (a largura/altura base do formato);
 * o canvas final é base × scale.
 */
window.CapasConfig = {

  /* ---------- Paletas ----------
     Para adicionar uma combinação, copie um bloco e troque os valores.
     main      = selo "SIMULADO DE" e palavra INFORMÁTICA
     secondary = caixa de questões
     accent    = nome da banca
     band      = fundo da faixa central
     bandText  = texto da faixa central (use sempre uma cor com bom contraste sobre "band")
     O texto sobre o selo e sobre a caixa é escolhido sozinho (preto ou branco).        */
  palettes: [
    { id: 'vermelho-laranja', name: 'Vermelho e laranja',     main: '#E30F0F', secondary: '#F59A07', accent: '#E30F0F', band: '#000000', bandText: '#FFFFFF' },
    { id: 'azul-laranja',     name: 'Azul e laranja',         main: '#00009A', secondary: '#1A50A0', accent: '#F59A07', band: '#000000', bandText: '#FFFFFF' },
    { id: 'azul-dourado',     name: 'Azul-marinho e dourado', main: '#0B2E6B', secondary: '#E0A526', accent: '#1F5FBF', band: '#0B2E6B', bandText: '#FFD451' },
    { id: 'verde-amarelo',    name: 'Verde e amarelo',        main: '#0A6B3A', secondary: '#F2C200', accent: '#B87400', band: '#0A3D26', bandText: '#FFFFFF' },
    { id: 'roxo-lilas',       name: 'Roxo e lilás',           main: '#5B21B6', secondary: '#A78BFA', accent: '#7C3AED', band: '#2E1065', bandText: '#FFFFFF' },
    { id: 'vinho-dourado',    name: 'Vinho e dourado',        main: '#7A1230', secondary: '#D4A017', accent: '#9B1B3F', band: '#3F0A1A', bandText: '#F5D77A' },
    { id: 'bordo-creme',      name: 'Bordô e creme',          main: '#6D0F24', secondary: '#EBCFA8', accent: '#A31D3C', band: '#6D0F24', bandText: '#FFFFFF' },
    { id: 'turquesa-marinho', name: 'Turquesa e marinho',     main: '#087986', secondary: '#0B2545', accent: '#D4630F', band: '#0B2545', bandText: '#FFFFFF' },
    { id: 'laranja-marinho',  name: 'Laranja e marinho',      main: '#C2410C', secondary: '#12355B', accent: '#C2410C', band: '#12355B', bandText: '#FFFFFF' },
    { id: 'preto-amarelo',    name: 'Grafite e amarelo',      main: '#1C1C1C', secondary: '#FFC800', accent: '#B07F00', band: '#FFC400', bandText: '#111111' },
    { id: 'azul-vermelho',    name: 'Azul royal e vermelho',  main: '#1747B5', secondary: '#D62828', accent: '#D62828', band: '#0A1F5C', bandText: '#FFFFFF' },
    { id: 'lilas-turquesa',   name: 'Lilás e turquesa',       main: '#6B3FA0', secondary: '#2EC4B6', accent: '#0E8F86', band: '#2B1A47', bandText: '#FFFFFF' }
  ],

  /* ---------- Fontes (equivalentes gratuitas do Google Fonts) ---------- */
  fonts: {
    display: '"Lilita One", "Arial Black", sans-serif',   // SIMULADO DE, INFORMÁTICA, +100, QUESTÕES COMENTADAS
    band:    '"Poppins", Arial, sans-serif',              // texto da faixa preta
    banca:   '"Alfa Slab One", Georgia, serif'            // BANCA: NOME
  },
  fontsToLoad: ['400 40px "Lilita One"', '700 40px "Poppins"', '800 40px "Poppins"', '400 40px "Alfa Slab One"'],

  /* ---------- Textos fixos ---------- */
  texts: { pill: 'SIMULADO DE', title: 'INFORMÁTICA', banca: 'BANCA:', box: 'QUESTÕES COMENTADAS', qtyRef: '+100' },

  /* ---------- Formatos ---------- */
  formats: {
    instagram: {
      id: 'instagram', label: 'Instagram / Kiwify', filePrefix: 'capa-instagram',
      width: 1080, height: 1350, scale: 1,
      layout: {
        bg:   { top: '#E3E3E3', bottom: '#FFFFFF', stop: 0.72 },
        logo: { x: 190, y: 40, w: 700, h: 280 },
        pill: { x: 218, y: 335, w: 630, h: 114, r: 32, textX: 248, baseline: 428, textW: 549 },
        title:{ x: 118, baseline: 572, w: 844 },
        band: { y: 631, h: 186 },
        banca:{ baseline: 918, labelW: 322, gap: 28, maxW: 860, cx: 513 },
        box:  {
          quad: [[238, 950], [1010, 940], [995, 1183], [222, 1185]],   // TL, TR, BR, BL
          radii: [36, 28, 48, 40],
          qty:   { x: 268, baseline: 1075, w: 317 },
          label: { right: 968, baseline: 1130, w: 635 }
        }
      }
    },
    pdf: {
      id: 'pdf', label: 'Capa do PDF (A4)', filePrefix: 'capa-pdf',
      width: 794, height: 1123, scale: 2,            // exporta 1588 × 2246
      layout: {
        bg:   { top: '#BFBFBF', bottom: '#FFFFFF', stop: 0.68 },
        logo: { x: 117, y: 95, w: 560, h: 175 },
        pill: { x: 140, y: 280, w: 499, h: 90, r: 24, textX: 164, baseline: 351, textW: 436 },
        title:{ x: 61, baseline: 466, w: 669 },
        band: { y: 484, h: 159 },
        banca:{ baseline: 737, labelW: 235, gap: 20, maxW: 700, cx: 374 },
        box:  {
          quad: [[149, 765], [768, 759], [755, 952], [143, 955]],
          radii: [39, 22, 45, 22],
          qty:   { x: 179, baseline: 868, w: 252 },
          label: { right: 736, baseline: 910, w: 505 }
        }
      }
    }
  }
};
