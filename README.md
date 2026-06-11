# Mute Narrador — Futebol

Extensão para o Google Chrome (Manifest V3) que **remove ou atenua a narração** de transmissões de futebol. Quando a página oferece múltiplas faixas de áudio, permite ligar/desligar cada faixa; quando há apenas o estéreo padrão, aplica **cancelamento de canal central** (modo karaokê) para reduzir a voz do narrador, que normalmente fica centralizada na mixagem.

## Como funciona

A extensão atua sobre os elementos `<video>`/`<audio>` da página de duas formas:

1. **Faixas de áudio nativas** — se o player expõe `audioTracks` com mais de uma faixa (raro no Chrome, mas possível em alguns players), elas aparecem no popup e podem ser ativadas/desativadas individualmente. Esse é o caminho ideal, sem perda de qualidade.
2. **Cancelamento de canal central** — para o caso comum de áudio estéreo único, a extensão usa a Web Audio API para calcular `L − R`. Como a narração costuma estar igualmente nos dois canais (centro), essa subtração a atenua, enquanto sons mais espalhados no estéreo (como a torcida) são preservados. Há um controle de intensidade (0–100%) e um botão de "Mutar tudo".

### Limitações honestas

- **Não é separação por IA.** O modo de cancelamento remove tudo que está centralizado — a narração diminui bastante, mas alguns efeitos centralizados (e às vezes o apito) também perdem volume. O áudio pode soar "mais fino"/mono.
- **CORS/DRM.** Se a mídia for cross-origin sem cabeçalhos CORS, o Chrome silencia o `createMediaElementSource` e o filtro não tem efeito. Conteúdo com DRM também bloqueia o processamento.
- **`audioTracks` é pouco suportada** no Chrome, então na maioria dos sites você usará o modo de cancelamento de centro.

## Instalação (modo desenvolvedor)

1. Baixe ou clone este repositório.
2. Abra `chrome://extensions`.
3. Ative o **Modo desenvolvedor** (canto superior direito).
4. Clique em **Carregar sem compactação** e selecione a pasta do projeto.
5. Abra a transmissão, clique no ícone da extensão e ligue **Processamento ativo**.

## Uso

1. Deixe o vídeo **tocando**.
2. No popup, ligue **Processamento ativo**.
3. Ajuste o slider **Remover narração (centro)** (comece em 100% e reduza se cortar demais).
4. Se o site oferecer múltiplas faixas, elas aparecem na lista — basta desligar a faixa do narrador.

## Privacidade

A extensão **não coleta, não armazena em servidores e não transmite** nenhum dado. A única informação salva são suas preferências (filtro ligado, intensidade, mudo), guardadas localmente via `chrome.storage.local`. Não há rastreadores, análise nem código remoto. Detalhes em [privacy-policy.html](privacy-policy.html).

## Estrutura

```
mute-narrador/
├── manifest.json        # Manifest V3, permissão única: storage
├── content.js           # engancha nos elementos de mídia e processa o áudio
├── popup.html           # interface do popup
├── popup.js             # controles e lista de faixas
├── privacy-policy.html  # política de privacidade
└── icons/               # ícones 16/48/128 px
```

## Licença

[MIT](LICENSE).
