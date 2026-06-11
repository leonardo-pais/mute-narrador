/* Mute Narrador - content script
 * Roda em todos os frames. Faz duas coisas:
 *  1) Se o elemento de mídia expõe múltiplas faixas de áudio (audioTracks),
 *     permite ligar/desligar cada faixa.
 *  2) Caso contrário, aplica cancelamento de canal central ("modo karaokê")
 *     via Web Audio API para atenuar a narração, que normalmente está
 *     centralizada no estéreo.
 */
(() => {
  "use strict";

  const DEFAULTS = {
    enabled: false,
    strength: 1.0, // 0 = original, 1 = remoção total do centro
    muted: false,
  };

  let settings = { ...DEFAULTS };
  // Map<HTMLMediaElement, NodeGraph>
  const graphs = new Map();

  // ---- Web Audio: monta o grafo de cancelamento de centro para um elemento ----
  function buildGraph(el) {
    if (graphs.has(el)) return graphs.get(el);

    let ctx;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch (e) {
      return null;
    }

    let source;
    try {
      // Pode falhar (ou silenciar) se a mídia for cross-origin sem CORS.
      source = ctx.createMediaElementSource(el);
    } catch (e) {
      try { ctx.close(); } catch (_) {}
      return null;
    }

    const splitter = ctx.createChannelSplitter(2);
    const merger = ctx.createChannelMerger(2);

    // Caminho "seco" (original): L->out0, R->out1
    const dryL = ctx.createGain();
    const dryR = ctx.createGain();
    // Caminho invertido: -R->out0, -L->out1  (gera o sinal "side" = L-R)
    const invRtoL = ctx.createGain();
    const invLtoR = ctx.createGain();

    source.connect(splitter);

    // L (canal 0)
    splitter.connect(dryL, 0);
    splitter.connect(invLtoR, 0);
    // R (canal 1)
    splitter.connect(dryR, 1);
    splitter.connect(invRtoL, 1);

    dryL.connect(merger, 0, 0);
    invRtoL.connect(merger, 0, 0);
    dryR.connect(merger, 0, 1);
    invLtoR.connect(merger, 0, 1);

    const master = ctx.createGain();
    merger.connect(master);
    master.connect(ctx.destination);

    const graph = { ctx, source, splitter, merger, dryL, dryR, invRtoL, invLtoR, master };
    graphs.set(el, graph);
    apply(graph);
    return graph;
  }

  function apply(graph) {
    if (!graph) return;
    const { ctx } = graph;
    // Retoma o contexto se o navegador suspendeu (autoplay policy).
    if (ctx.state === "suspended") ctx.resume().catch(() => {});

    const s = settings.enabled ? Math.max(0, Math.min(1, settings.strength)) : 0;
    // dry mantém o sinal original; inv subtrai o canal oposto escalado por s.
    const t = ctx.currentTime;
    graph.dryL.gain.setTargetAtTime(1, t, 0.01);
    graph.dryR.gain.setTargetAtTime(1, t, 0.01);
    graph.invRtoL.gain.setTargetAtTime(-s, t, 0.01);
    graph.invLtoR.gain.setTargetAtTime(-s, t, 0.01);
    graph.master.gain.setTargetAtTime(settings.muted ? 0 : 1, t, 0.01);
  }

  function applyAll() {
    for (const g of graphs.values()) apply(g);
  }

  // Libera o AudioContext quando o elemento sai do DOM (ex.: navegação SPA).
  // Adia a checagem: alguns sites apenas remanejam o elemento no DOM, e nesse
  // caso ele volta a ficar conectado — só liberamos se continuar desconectado.
  function scheduleDispose(el) {
    if (!graphs.has(el)) return;
    setTimeout(() => {
      if (!el.isConnected) disposeGraph(el);
    }, 1000);
  }

  function disposeGraph(el) {
    const graph = graphs.get(el);
    if (!graph) return;
    try {
      graph.source.disconnect();
      graph.splitter.disconnect();
      graph.merger.disconnect();
      graph.master.disconnect();
    } catch (_) {}
    try { graph.ctx.close(); } catch (_) {}
    graphs.delete(el);
  }

  // ---- Descoberta de elementos de mídia ----
  function hookMedia(el) {
    if (!(el instanceof HTMLMediaElement)) return;
    if (graphs.has(el)) return;
    // Só monta o grafo de Web Audio se o processamento estiver ligado,
    // para não "tocar" no áudio de páginas onde o usuário não quer.
    if (settings.enabled) buildGraph(el);
  }

  function scan() {
    document.querySelectorAll("video, audio").forEach(hookMedia);
  }

  // Quando o usuário ativa, precisamos enganchar a mídia que já existe.
  function ensureGraphsIfEnabled() {
    if (!settings.enabled) return;
    scan();
  }

  const mo = new MutationObserver((muts) => {
    for (const m of muts) {
      m.addedNodes && m.addedNodes.forEach((n) => {
        if (n instanceof HTMLMediaElement) hookMedia(n);
        else if (n.querySelectorAll) n.querySelectorAll("video, audio").forEach(hookMedia);
      });
      m.removedNodes && m.removedNodes.forEach((n) => {
        if (n instanceof HTMLMediaElement) scheduleDispose(n);
        else if (n.querySelectorAll) n.querySelectorAll("video, audio").forEach(scheduleDispose);
      });
    }
  });

  function startObserving() {
    if (document.documentElement) {
      mo.observe(document.documentElement, { childList: true, subtree: true });
    }
    document.addEventListener("play", (e) => hookMedia(e.target), true);
  }

  // ---- Faixas de áudio nativas (quando disponíveis) ----
  function listTracks() {
    const out = [];
    document.querySelectorAll("video, audio").forEach((el, i) => {
      const at = el.audioTracks;
      if (at && at.length > 1) {
        for (let j = 0; j < at.length; j++) {
          const tr = at[j];
          out.push({
            elIndex: i,
            id: tr.id || String(j),
            index: j,
            label: tr.label || tr.language || ("Faixa " + (j + 1)),
            language: tr.language || "",
            enabled: !!tr.enabled,
          });
        }
      }
    });
    return out;
  }

  function setTrackEnabled(elIndex, index, enabled) {
    const els = document.querySelectorAll("video, audio");
    const el = els[elIndex];
    if (el && el.audioTracks && el.audioTracks[index]) {
      el.audioTracks[index].enabled = enabled;
      return true;
    }
    return false;
  }

  // ---- Mensagens do popup ----
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || !msg.type) return;
    if (msg.type === "getState") {
      sendResponse({
        hasMedia: document.querySelectorAll("video, audio").length > 0,
        tracks: listTracks(),
        graphActive: graphs.size > 0,
      });
    } else if (msg.type === "setTrack") {
      sendResponse({ ok: setTrackEnabled(msg.elIndex, msg.index, msg.enabled) });
    }
    return true; // resposta síncrona, mas mantém o canal por segurança
  });

  // ---- Settings persistidos ----
  chrome.storage.local.get("settings", (data) => {
    if (data && data.settings) settings = { ...DEFAULTS, ...data.settings };
    ensureGraphsIfEnabled();
    applyAll();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.settings) {
      const wasEnabled = settings.enabled;
      settings = { ...DEFAULTS, ...changes.settings.newValue };
      if (settings.enabled && !wasEnabled) ensureGraphsIfEnabled();
      applyAll();
    }
  });

  startObserving();
})();
