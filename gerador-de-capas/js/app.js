/** Interface: campos, envio/recorte da imagem, prévias ao vivo e downloads. */
(function () {
  const C = window.CapasConfig, U = window.CapasUtils, B = window.CapasBackground, R = window.CapasRender;
  const $ = id => document.getElementById(id);
  const FORMATS = Object.values(C.formats);
  const PLACEHOLDER = { faixa: 'NOME DO CONCURSO', banca: 'BANCA' };   // só na prévia, enquanto o campo está vazio
  const state = { file: null, cut: null, previewUrl: null, busy: false, bandCustom: null, timer: null, seq: 0 };

  /* ---------- Paletas ---------- */
  function buildPalettes() {
    $('palettes').innerHTML = C.palettes.map((p, i) => `
      <label class="pal" title="${p.name}">
        <input type="radio" name="pal" value="${p.id}" ${i === 0 ? 'checked' : ''}>
        <span class="mini" style="--m:${p.main};--s:${p.secondary};--a:${p.accent};--b:${p.band};--bt:${p.bandText}">
          <i class="m-pill"></i><i class="m-title"></i><i class="m-band"></i><i class="m-banca"></i><i class="m-box"></i>
        </span>
        <span>${p.name}</span>
      </label>`).join('');
  }
  const currentPal = () => {
    const id = (document.querySelector('input[name=pal]:checked') || {}).value;
    return C.palettes.find(p => p.id === id) || C.palettes[0];
  };

  /* ---------- Cor da faixa central ---------- */
  function syncBand() {
    const pal = currentPal();
    $('f-band').value = state.bandCustom || pal.band;
    $('btn-band-reset').hidden = !state.bandCustom;
    $('band-info').textContent = state.bandCustom ? 'Cor personalizada' : 'Cor da paleta';
  }
  function onBandInput() {
    const v = $('f-band').value;
    state.bandCustom = v.toLowerCase() === currentPal().band.toLowerCase() ? null : v;
    syncBand(); refresh();
  }
  function onPaletteChange() { state.bandCustom = null; syncBand(); refresh(); }

  /* ---------- Mensagens ---------- */
  function showErr(msg, offerOriginal) {
    $('err-text').textContent = msg;
    $('btn-original').hidden = !offerOriginal;
    $('err').hidden = false;
  }
  function hideErr() { $('err').hidden = true; $('btn-original').hidden = true; }
  function setProc(on, text) { $('proc').hidden = !on; if (text) $('proc-text').textContent = text; }

  /* ---------- Imagem ---------- */
  function setCut(canvas) {
    if (state.previewUrl) { URL.revokeObjectURL(state.previewUrl); state.previewUrl = null; }
    state.cut = canvas;
    $('preview').hidden = !canvas;
    if (!canvas) return;
    U.canvasToBlob(canvas).then(blob => {
      state.previewUrl = URL.createObjectURL(blob);
      $('preview-img').src = state.previewUrl;
    });
  }

  function onProgress(key, cur, tot) {
    const pct = tot ? Math.round((cur / tot) * 100) : 0;
    setProc(true, String(key).startsWith('fetch')
      ? `Baixando o modelo de IA (só na primeira vez)… ${pct}%`
      : 'Removendo o fundo…');
  }

  async function handleFile(file) {
    if (!file || state.busy) return;
    hideErr();
    if (!/^image\/(png|jpe?g|webp)$/i.test(file.type)) { showErr('Formato não suportado. Envie PNG, JPG ou WEBP.'); return; }
    if (file.size > 20 * 1024 * 1024) { showErr('A imagem é grande demais (máximo 20 MB).'); return; }
    state.file = file; state.busy = true; setCut(null); refresh();
    setProc(true, 'Preparando a imagem…');
    try {
      setCut(await B.remove(file, onProgress));
    } catch (e) {
      console.error(e);
      showErr('Não foi possível remover o fundo. Confira a conexão com a internet e tente de novo, ou use a imagem original.', true);
    } finally {
      state.busy = false; setProc(false); refresh();
      $('f-img').value = '';
    }
  }

  async function useOriginal() {
    if (!state.file) return;
    hideErr(); state.busy = true; setProc(true, 'Preparando a imagem…');
    try { setCut(await B.useOriginal(state.file)); }
    catch (e) { console.error(e); showErr('Não foi possível ler essa imagem.'); }
    finally { state.busy = false; setProc(false); refresh(); }
  }

  /* ---------- Formulário ---------- */
  function readForm() {
    const clean = id => $(id).value.trim().replace(/\s+/g, ' ');
    return {
      concurso: clean('f-concurso'), faixa: clean('f-faixa'), sub: clean('f-sub'), banca: clean('f-banca'),
      qty: parseInt($('f-qtd').value, 10),
      bandColor: state.bandCustom || null,
      pal: currentPal()
    };
  }
  function missing(d) {
    const m = [];
    if (!state.cut) m.push(state.busy ? 'aguardar a imagem' : 'enviar a imagem');
    if (!d.concurso) m.push('nome do concurso');
    if (!d.faixa) m.push('texto da faixa');
    if (!d.banca) m.push('banca');
    if (!(d.qty > 0)) m.push('quantidade de questões');
    return m;
  }

  /* ---------- Prévias ao vivo ---------- */
  /** Dados usados na prévia: campos vazios mostram um texto de exemplo (os downloads exigem tudo preenchido). */
  function previewData(d) {
    return { ...d, faixa: d.faixa || PLACEHOLDER.faixa, banca: d.banca || PLACEHOLDER.banca, qty: d.qty > 0 ? d.qty : 100 };
  }

  async function renderPreviews() {
    const my = ++state.seq;
    const d = previewData(readForm());
    try {
      const canvases = [];
      for (const fmt of FORMATS) canvases.push(await R.render(fmt, d, d.pal, state.cut));
      if (my !== state.seq) return;                      // chegou uma alteração mais nova: descarta esta
      FORMATS.forEach((fmt, i) => $('prev-' + fmt.id).replaceChildren(canvases[i]));
    } catch (e) {
      console.error(e);
      showErr('Não foi possível atualizar a prévia.');
    }
  }
  function schedule(delay) {
    clearTimeout(state.timer);
    state.timer = setTimeout(renderPreviews, delay);
  }

  function updateDownloads() {
    const miss = missing(readForm());
    const ok = miss.length === 0 && !state.dlBusy;
    ['btn-dl-instagram', 'btn-dl-pdf', 'btn-dl-both'].forEach(id => { $(id).disabled = !ok; });
    $('dl-hint').textContent = miss.length ? 'Para baixar, falta: ' + miss.join(', ') + '.' : '';
  }

  /** Chamado a cada alteração: atualiza os botões e redesenha as prévias. */
  function refresh(delay = 0) { updateDownloads(); schedule(delay); }
  function refreshTyping() { refresh(150); }

  /* ---------- Downloads (sempre renderizam de novo, em resolução total) ---------- */
  async function download(which) {
    const d = readForm();
    if (missing(d).length || state.dlBusy) return;
    state.dlBusy = true; updateDownloads();
    hideErr();
    const slug = U.slug(d.concurso);
    try {
      const fmts = which === 'both' ? FORMATS : [C.formats[which]];
      const items = [];
      for (const fmt of fmts) {
        items.push({ canvas: await R.render(fmt, d, d.pal, state.cut), filename: `${fmt.filePrefix}-${slug}.png` });
      }
      if (which === 'both') await U.downloadZip(items, `capas-${slug}.zip`);
      else await U.download(items[0].canvas, items[0].filename);
    } catch (e) {
      console.error(e);
      showErr('Não foi possível baixar o arquivo. Tente novamente.');
    } finally {
      state.dlBusy = false; updateDownloads();
    }
  }

  /* ---------- Eventos ---------- */
  function init() {
    buildPalettes(); syncBand();
    FORMATS.forEach(f => { $('dim-' + f.id).textContent = `${f.width * f.scale} × ${f.height * f.scale} px`; });
    ['f-concurso', 'f-faixa', 'f-sub', 'f-banca', 'f-qtd'].forEach(id => $(id).addEventListener('input', refreshTyping));
    $('palettes').addEventListener('change', onPaletteChange);
    $('f-band').addEventListener('input', onBandInput);
    $('btn-band-reset').addEventListener('click', () => { state.bandCustom = null; syncBand(); refresh(); });
    $('f-img').addEventListener('change', e => handleFile(e.target.files[0]));
    $('btn-trocar').addEventListener('click', () => $('f-img').click());
    $('btn-original').addEventListener('click', useOriginal);
    $('btn-dl-instagram').addEventListener('click', () => download('instagram'));
    $('btn-dl-pdf').addEventListener('click', () => download('pdf'));
    $('btn-dl-both').addEventListener('click', () => download('both'));
    const drop = $('drop');
    ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
    drop.addEventListener('drop', e => handleFile(e.dataTransfer.files[0]));
    refresh();
  }
  init();
})();
