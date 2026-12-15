(function () {
  const SUPABASE_URL = 'https://hdntegflksofsbksrwlo.supabase.co';
  const SUPABASE_ANON_KEY =
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhkbnRlZ2Zsa3NvZnNia3Nyd2xvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzI0NzkzMjEsImV4cCI6MjA4ODA1NTMyMX0.mN71wANSbJ_ycfqsa0QQeS1_Zb2lxCyOrj--c_yCuyg';

  const root = document.getElementById('livro-player');
  if (!root) return;

  const slug =
    root.getAttribute('data-slug') ||
    window.location.pathname.replace(/^\/+|\/+$/g, '').split('/').pop() ||
    'capitulo-1';

  const chapterNum = parseInt(slug.replace('capitulo-', ''), 10) || 1;
  const urlParams = new URLSearchParams(window.location.search);
  if (urlParams.get('autor') === '1') {
    try {
      sessionStorage.setItem('livro_autor', '1');
    } catch (_) {}
  }
  let isAuthorMode = urlParams.get('autor') === '1';
  if (!isAuthorMode) {
    try {
      isAuthorMode = sessionStorage.getItem('livro_autor') === '1';
    } catch (_) {}
  }
  const speeds = [1, 1.25, 1.5];

  let tracks = [];
  let currentIndex = 0;
  let speedIndex = 0;
  const audio = new Audio();
  audio.preload = 'metadata';

  function formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderLayout(firstTrack) {
    const prevHref = chapterNum > 1 ? `../capitulo-${chapterNum - 1}/?autor=1` : '#';
    const nextHref = chapterNum < 8 ? `../capitulo-${chapterNum + 1}/?autor=1` : '#';
    const footerNav = isAuthorMode
      ? `<nav class="lp-nav" aria-label="Navegação entre capítulos">
          <a href="${prevHref}" class="${chapterNum <= 1 ? 'is-disabled' : ''}">← Capítulo ${chapterNum - 1}</a>
          <a href="${nextHref}" class="${chapterNum >= 8 ? 'is-disabled' : ''}">Capítulo ${chapterNum + 1} →</a>
        </nav>`
      : `<div class="lp-reader-next" aria-label="Próximo passo de leitura">
          Leia o capítulo ${chapterNum + 1}
        </div>`;

    root.innerHTML = `
      <div class="lp-topbar">
        <a class="lp-back" href="../">← Arquivo Silvino Jacques</a>
        <span class="lp-badge">Audiolivro • QR</span>
      </div>

      <header class="lp-header">
        <p class="lp-decimas">Décimas ${escapeHtml(firstTrack.decimas_capitulo)}</p>
        <h1 class="lp-title">${escapeHtml(firstTrack.titulo_pagina)}</h1>
      </header>

      <section class="lp-player-card" aria-label="Player de áudio">
        <p class="lp-now-label" id="lp-now-label">Faixa 1 de ${tracks.length}</p>
        <h2 class="lp-now-title" id="lp-now-title">${escapeHtml(firstTrack.faixa_titulo)}</h2>

        <div class="lp-progress-wrap">
          <input id="lp-seek" class="lp-range" type="range" min="0" max="100" value="0" aria-label="Progresso do áudio" />
          <div class="lp-times">
            <span id="lp-current-time">0:00</span>
            <span id="lp-duration">0:00</span>
          </div>
        </div>

        <div class="lp-controls">
          <div class="lp-btn-group">
            <button type="button" class="lp-btn" id="lp-prev" aria-label="Faixa anterior">⏮</button>
            <button type="button" class="lp-btn lp-btn-play" id="lp-play" aria-label="Reproduzir ou pausar">▶</button>
            <button type="button" class="lp-btn" id="lp-next" aria-label="Próxima faixa">⏭</button>
          </div>
          <button type="button" class="lp-speed" id="lp-speed" aria-label="Velocidade de reprodução">1x</button>
        </div>
      </section>

      <section aria-label="Lista de faixas">
        <h3 class="lp-playlist-title">Faixas do capítulo</h3>
        <ul class="lp-list" id="lp-list"></ul>
      </section>

      ${footerNav}
    `;

    bindEvents();
    renderPlaylist();
    loadTrack(0, false);
  }

  function renderPlaylist() {
    const list = document.getElementById('lp-list');
    if (!list) return;

    list.innerHTML = tracks
      .map((t, idx) => {
        const active = idx === currentIndex;
        const stateText = active ? (audio.paused ? 'Selecionada' : 'Tocando') : '';
        return `
          <li>
            <button type="button" class="lp-track ${active ? 'is-active' : ''}" data-index="${idx}">
              <span class="lp-track-num">${t.ordem}</span>
              <span class="lp-track-name">${escapeHtml(t.faixa_titulo)}</span>
              <span class="lp-track-state">${stateText}</span>
            </button>
          </li>
        `;
      })
      .join('');

    list.querySelectorAll('.lp-track').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-index'));
        if (idx === currentIndex) {
          togglePlay();
        } else {
          loadTrack(idx, true);
        }
      });
    });
  }

  function loadTrack(index, autoplay) {
    currentIndex = index;
    const track = tracks[index];
    if (!track) return;

    audio.src = track.url_mp3;
    audio.playbackRate = speeds[speedIndex];

    const label = document.getElementById('lp-now-label');
    const title = document.getElementById('lp-now-title');
    const seek = document.getElementById('lp-seek');
    const cur = document.getElementById('lp-current-time');
    const dur = document.getElementById('lp-duration');
    const prevBtn = document.getElementById('lp-prev');
    const nextBtn = document.getElementById('lp-next');

    if (label) label.textContent = `Faixa ${index + 1} de ${tracks.length}`;
    if (title) title.textContent = track.faixa_titulo;
    if (seek) seek.value = 0;
    if (cur) cur.textContent = '0:00';
    if (dur) dur.textContent = '0:00';
    if (prevBtn) prevBtn.disabled = index === 0;
    if (nextBtn) nextBtn.disabled = index === tracks.length - 1;

    renderPlaylist();
    updatePlayButton();

    if (autoplay) {
      audio.play().catch(() => {});
    }
  }

  function togglePlay() {
    if (audio.paused) {
      audio.play().catch(() => {});
    } else {
      audio.pause();
    }
  }

  function updatePlayButton() {
    const playBtn = document.getElementById('lp-play');
    if (playBtn) {
      playBtn.textContent = audio.paused ? '▶' : '⏸';
    }
    renderPlaylist();
  }

  function bindEvents() {
    const playBtn = document.getElementById('lp-play');
    const prevBtn = document.getElementById('lp-prev');
    const nextBtn = document.getElementById('lp-next');
    const speedBtn = document.getElementById('lp-speed');
    const seek = document.getElementById('lp-seek');
    const cur = document.getElementById('lp-current-time');
    const dur = document.getElementById('lp-duration');

    if (playBtn) playBtn.addEventListener('click', togglePlay);
    if (prevBtn) {
      prevBtn.addEventListener('click', () => {
        if (currentIndex > 0) loadTrack(currentIndex - 1, true);
      });
    }
    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
        if (currentIndex < tracks.length - 1) loadTrack(currentIndex + 1, true);
      });
    }
    if (speedBtn) {
      speedBtn.addEventListener('click', () => {
        speedIndex = (speedIndex + 1) % speeds.length;
        const rate = speeds[speedIndex];
        audio.playbackRate = rate;
        speedBtn.textContent = `${rate}x`;
      });
    }
    if (seek) {
      seek.addEventListener('input', () => {
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          audio.currentTime = (Number(seek.value) / 100) * audio.duration;
        }
      });
    }

    audio.addEventListener('play', updatePlayButton);
    audio.addEventListener('pause', updatePlayButton);
    audio.addEventListener('loadedmetadata', () => {
      if (dur) dur.textContent = formatTime(audio.duration);
    });
    audio.addEventListener('timeupdate', () => {
      if (cur) cur.textContent = formatTime(audio.currentTime);
      if (seek && Number.isFinite(audio.duration) && audio.duration > 0) {
        seek.value = String((audio.currentTime / audio.duration) * 100);
      }
    });
    audio.addEventListener('ended', () => {
      if (currentIndex < tracks.length - 1) {
        loadTrack(currentIndex + 1, true);
      } else {
        updatePlayButton();
      }
    });
  }

  async function init() {
    root.innerHTML = '<div class="lp-status">Carregando áudios do capítulo...</div>';

    try {
      const url = `${SUPABASE_URL}/rest/v1/livro_audios?slug=eq.${encodeURIComponent(
        slug
      )}&order=ordem.asc`;

      const res = await fetch(url, {
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        },
      });

      if (!res.ok) throw new Error(`Erro HTTP ${res.status}`);
      tracks = await res.json();

      if (!Array.isArray(tracks) || tracks.length === 0) {
        root.innerHTML = '<div class="lp-status">Nenhum áudio encontrado para este capítulo.</div>';
        return;
      }

      renderLayout(tracks[0]);
    } catch (err) {
      root.innerHTML =
        '<div class="lp-status">Não foi possível carregar os áudios agora. Tente novamente em instantes.</div>';
    }
  }

  init();
})();
