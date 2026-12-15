# Gerador de Capas — DevMapas

Módulo independente. Tudo está nesta pasta; não depende de nenhum outro gerador.

```
gerador-de-capas/
├── index.html
├── css/style.css
└── js/
    ├── config.js      ← paletas, fontes, textos fixos e medidas dos dois formatos
    ├── utils.js       ← contraste preto/branco, nome de arquivo, download
    ├── background.js  ← remoção de fundo no navegador (@imgly/background-removal)
    ├── render.js      ← desenho das capas no canvas
    └── app.js         ← tela, formulário, prévias e downloads
```

## Como publicar
Copie a pasta `gerador-de-capas` para a raiz do repositório e faça o deploy no Vercel.
Acesso: `https://seu-dominio/gerador-de-capas/`.

## Como alterar
- **Nova combinação de cores:** em `js/config.js`, copie um bloco de `palettes` e troque `main`, `secondary` e `accent`.
- **Posição/tamanho de um elemento:** em `js/config.js`, bloco `formats` → `layout` (medidas em pixels do formato base).
- **Dimensões de saída:** `width`, `height` e `scale` em cada formato (o PDF usa base 794×1123 com scale 2 = 1588×2246).
- **Fontes:** `fonts` em `js/config.js` e o link do Google Fonts no `index.html`.

## Observações
- A remoção de fundo roda no navegador. No primeiro uso baixa o modelo de IA (algumas dezenas de MB); depois fica em cache.
- Nenhuma imagem é enviada ou guardada: tudo existe só durante a sessão.
- O texto das capas sai sempre em maiúsculas.
