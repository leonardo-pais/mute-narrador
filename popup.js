"use strict";

const DEFAULTS = { enabled: false, strength: 1.0, muted: false };

const $ = (id) => document.getElementById(id);
const enabledEl = $("enabled");
const strengthEl = $("strength");
const strengthVal = $("strengthVal");
const mutedEl = $("muted");
const dot = $("statusDot");
const centerSection = $("centerSection");
const trackList = $("trackList");
const trackEmpty = $("trackEmpty");

let settings = { ...DEFAULTS };

function render() {
  enabledEl.checked = settings.enabled;
  strengthEl.value = Math.round(settings.strength * 100);
  strengthVal.textContent = Math.round(settings.strength * 100) + "%";
  mutedEl.checked = settings.muted;
  dot.classList.toggle("on", settings.enabled);
  centerSection.classList.toggle("disabled", !settings.enabled);
}

function save() {
  chrome.storage.local.set({ settings });
}

function loadSettings() {
  chrome.storage.local.get("settings", (data) => {
    if (data && data.settings) settings = { ...DEFAULTS, ...data.settings };
    render();
  });
}

enabledEl.addEventListener("change", () => {
  settings.enabled = enabledEl.checked;
  save();
  render();
});

strengthEl.addEventListener("input", () => {
  settings.strength = Number(strengthEl.value) / 100;
  strengthVal.textContent = strengthEl.value + "%";
});
strengthEl.addEventListener("change", save);

mutedEl.addEventListener("change", () => {
  settings.muted = mutedEl.checked;
  save();
});

// ---- Faixas de áudio da aba ativa ----
async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

function sendToTab(tabId, msg) {
  return new Promise((resolve) => {
    chrome.tabs.sendMessage(tabId, msg, (resp) => {
      if (chrome.runtime.lastError) resolve(null);
      else resolve(resp);
    });
  });
}

async function refreshTracks() {
  trackList.innerHTML = "";
  const tab = await activeTab();
  if (!tab) { trackEmpty.style.display = "block"; return; }
  const resp = await sendToTab(tab.id, { type: "getState" });
  const tracks = (resp && resp.tracks) || [];
  if (tracks.length === 0) {
    trackEmpty.style.display = "block";
    return;
  }
  trackEmpty.style.display = "none";
  tracks.forEach((tr) => {
    const li = document.createElement("li");
    const left = document.createElement("span");
    left.className = "tl";
    left.textContent = tr.label + (tr.language ? " (" + tr.language + ")" : "");

    const sw = document.createElement("label");
    sw.className = "switch";
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = tr.enabled;
    const sl = document.createElement("span");
    sl.className = "slider";
    sw.appendChild(cb);
    sw.appendChild(sl);

    cb.addEventListener("change", async () => {
      await sendToTab(tab.id, {
        type: "setTrack",
        elIndex: tr.elIndex,
        index: tr.index,
        enabled: cb.checked,
      });
    });

    li.appendChild(left);
    li.appendChild(sw);
    trackList.appendChild(li);
  });
}

$("rescan").addEventListener("click", refreshTracks);

loadSettings();
refreshTracks();
