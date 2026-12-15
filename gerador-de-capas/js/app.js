/** Interface: formulário, envio/recorte da imagem, geração e download. */
(function () {
  const C = window.CapasConfig, U = window.CapasUtils, B = window.CapasBackground, R = window.CapasRender;
  const $ = id => document.getElementById(id);
  const state = { file: null, cut: null, previewUrl: null, busy: false };

  /* ---------- Paletas ---------- */
  function buildPalettes() {
    $('palettes').innerHTML = C.palettes.map((p, i) => `
      <label class="pal">
        <input type="radio" name="pal" value="${p.id}" ${i === 0 ? 'checked' : ''}>
        <span class="sw"><i style="background:${p.main}"></i><i style="background:${p.secondary}"></i><i style="background:${p.accent}"></i></span>
        <span>${p.name}</span>
      </label>`).join('');
  }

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
    state.file = file; state.busy = true; setCut(null); validate();
    setProc(true, 'Preparando a imagem…');
    try {
      setCut(await B.remove(file, onProgress));
    } catch (e) {
      console.error(e);
      showErr('Não foi possível remover o fundo. Confira a conexão com a internet e tente de novo, ou use a imagem original.', true);
    } finally {
      state.busy = false; setProc(false); validate();
      $('f-img').value = '';
    }
  }

  async function useOriginal() {
    if (!state.file) return;
    hideErr(); state.busy = true; setProc(true, 'Preparando a imagem…');
    try { setCut(await B.useOriginal(state.file)); }
    catch (e) { console.error(e); showErr('Não foi possível ler essa imagem.'); }
    finally { state.busy = false; setProc(false); validate(); }
  }

  /* ---------- Formulário ---------- */
  function readForm() {
    return {
      concurso: $('f-concurso').value.trim(),
      faixa: $('f-faixa').value.trim().replace(/\s+/g, ' '),
      sub: $('f-sub').value.trim().replace(/\s+/g, ' '),
      banca: $('f-banca').value.trim().replace(/\s+/g, ' '),
      qty: parseInt($('f-qtd').value, 10),
      pal: (document.querySelector('input[name=pal]:checked') || {}).value
    };
  }
  function validate() {
    const d = readForm();
    $('btn-gerar').disabled = state.busy || !(state.cut && d.concurso && d.faixa && d.banca && d.qty > 0);
  }

  /* ---------- Geração ---------- */
  async function gerar() {
    hideErr();
    const d = readForm();
    const pal = C.palettes.find(p => p.id === d.pal) || C.palettes[0];
    const btn = $('btn-gerar');
    btn.disabled = true; btn.textContent = 'Gerando…';
    try {
      const box = $('results');
      box.innerHTML = '';
      for (const fmt of Object.values(C.formats)) {
        const canvas = await R.render(fmt, d, pal, state.cut);
        const card = document.createElement('article');
        card.className = 'rcard';
        card.innerHTML = `<h3>${fmt.label}<small>${canvas.width} × ${canvas.height} px</small></h3><div class="rprev"></div><button type="button" class="primary">Baixar PNG</button>`;
        card.querySelector('.rprev').appendChild(canvas);
        card.querySelector('button').addEventListener('click', () =>
          U.download(canvas, `${fmt.filePrefix}-${U.slug(d.concurso)}.png`).catch(() => showErr('Não foi possível baixar o arquivo.')));
        box.appendChild(card);
      }
      $('view-form').hidden = true; $('view-result').hidden = false;
      window.scrollTo(0, 0);
    } catch (e) {
      console.error(e);
      showErr('Não foi possível gerar as capas. Tente novamente.');
    } finally {
      btn.textContent = 'Gerar capas'; validate();
    }
  }

  function voltar() {
    $('view-result').hidden = true; $('view-form').hidden = false;
    $('results').innerHTML = '';           // libera os canvas; nada fica guardado
  }

  /* ---------- Eventos ---------- */
  function init() {
    buildPalettes();
    ['f-concurso', 'f-faixa', 'f-sub', 'f-banca', 'f-qtd'].forEach(id => $(id).addEventListener('input', validate));
    $('f-img').addEventListener('change', e => handleFile(e.target.files[0]));
    $('btn-trocar').addEventListener('click', () => $('f-img').click());
    $('btn-original').addEventListener('click', useOriginal);
    $('btn-gerar').addEventListener('click', gerar);
    $('btn-voltar').addEventListener('click', voltar);
    const drop = $('drop');
    ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
    drop.addEventListener('drop', e => handleFile(e.dataTransfer.files[0]));
    validate();
  }
  init();
})();
