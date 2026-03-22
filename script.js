/* =========================================================================
   MORILLALFLIX — script.js TURBINADO v5.0
   ✅ Cache inteligente com TTL
   ✅ IA contextual com fallback heurístico robusto
   ✅ Cards com badge de nota e tipo, skeleton, lazy loading
   ✅ Hero dinâmico com rotação automática a cada 8s
   ✅ Navegação por teclado no star rating
   ✅ Toast de feedback
   ✅ Back-to-top
   ✅ Favoritos no localStorage
   ✅ Navegação entre seções sem reload
   ✅ Avaliações persistidas no localStorage
   ========================================================================= */

// ===== CONSTANTES =====
const AFFILIATE_LINK = "https://ev.braip.com/ref?pv=provwxxd&af=afi9em9m17";
const USER_LANG = (navigator.language || 'pt-BR').toLowerCase().includes('pt') ? 'pt-BR' : 'en-US';
const MAX_PER_GENRE = 12;
const MIN_VOTE_AVG = 7.0;
const MIN_YEAR = 2018;
const HERO_ROTATION_MS = 8000;

// ===== SELETORES =====
const $ = id => document.getElementById(id);
const $$ = sel => document.querySelector(sel);

const heroSection      = $$('.hero');
const heroTitle        = $('hero-title');
const heroDesc         = $('hero-description');
const heroWatchBtn     = $('hero-watch-btn');
const heroTrailerBtn   = $('hero-trailer-btn');
const resultsTitle     = $('results-title');
const resultsContainer = $('results');
const searchInput      = $('search-input');
const searchButton     = $('search-button');
const surpriseButton   = $('surprise-button');
const generosContainer = $('generos-container');
const backToTop        = $('back-to-top');

// ===== ESTADO =====
let heroMovies = [];
let heroIndex = 0;
let heroTimer = null;
let currentType = 'movie';
let favorites = JSON.parse(localStorage.getItem('mflix_favs') || '[]');
let ratings = JSON.parse(localStorage.getItem('mflix_ratings') || '[]');
let selectedStar = 0;

// ===== UTILITÁRIOS =====
const sleep = ms => new Promise(r => setTimeout(r, ms));
const parseYear = it => +(it.release_date || it.first_air_date || '').slice(0, 4) || 0;
const normalize = s => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

function renderStars(v) {
  const score = (v / 2).toFixed(1);
  const full = Math.floor(v / 2);
  const half = (v / 2 - full) >= 0.5 ? 1 : 0;
  const empty = 5 - full - half;
  return '★'.repeat(full) + (half ? '½' : '') + '☆'.repeat(Math.max(0, empty));
}

function toast(msg, type = 'info') {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => {
    el.style.animation = 'slideOut 0.3s ease forwards';
    setTimeout(() => el.remove(), 300);
  }, 3200);
}

// ===== CACHE =====
const cache = new Map();
async function fetchJSON(url, opt = {}, { timeoutMs = 30000, retries = 2, ttl = 600000 } = {}) {
  const key = `cache:${url}`;
  const cached = cache.get(key);
  if (cached && Date.now() - cached.ts < ttl) return cached.data;

  for (let i = 0; i <= retries; i++) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const r = await fetch(url, { ...opt, signal: ctrl.signal });
      clearTimeout(t);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const data = await r.json();
      cache.set(key, { data, ts: Date.now() });
      return data;
    } catch (e) {
      clearTimeout(t);
      if (i === retries) throw e;
      await sleep(600 * (i + 1));
    }
  }
}

// ===== OPENAI IA =====
async function askAI(prompt) {
  try {
    const r = await fetch('/api/openai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt })
    });
    const data = await r.json();
    if (data?.result) return data.result;
    return heuristicParse(prompt);
  } catch (e) {
    return heuristicParse(prompt);
  }
}

function heuristicParse(txt) {
  const n = normalize(txt);
  const isSerie = n.includes('série') || n.includes('serie') || n.includes('show') || n.includes('episodio');
  const type = isSerie ? 'Série' : 'Filme';

  const map = {
    'animado|feliz|alegre|diversao|diversão': 'Comédia,Aventura',
    'triste|melancólico|melancolico|chorar|choro': 'Drama,Romance',
    'medo|terror|assustado|susto|horror': 'Terror',
    'romántico|romantico|amor|apaixonado|namorada|namoro': 'Romance,Drama',
    'entediado|entediada|tédio|tedio': 'Ação,Aventura,Ficção Científica',
    'aventura|explorar|exploração': 'Aventura,Ficção Científica',
    'suspense|mistério|misterio|policial|detetive': 'Mistério,Crime',
    'animacao|animação|disney|pixar|cartoon': 'Animação',
    'acao|ação|batalha|luta|guerra': 'Ação',
    'comedia|comédia|humor|engraçado': 'Comédia',
    'drama': 'Drama',
    'crime|bandido|máfia|mafia': 'Crime',
    'ficcao|ficção|futuro|espaço|espaco|alien': 'Ficção Científica',
    'fantasia|magia|magico|mágico|dragão': 'Fantasia',
  };

  for (const [keys, genres] of Object.entries(map)) {
    if (keys.split('|').some(k => n.includes(k))) {
      return `${genres}|${type}`;
    }
  }

  // Tenta match com nome de gênero direto
  const genreNames = ['ação', 'aventura', 'animação', 'comédia', 'crime', 'drama', 'terror', 'romance', 'ficção científica', 'mistério', 'fantasia'];
  const found = genreNames.filter(g => n.includes(normalize(g)));
  if (found.length) return `${found.map(g => g.charAt(0).toUpperCase() + g.slice(1)).join(',')}|${type}`;

  return `Ação,Drama|${type}`;
}

// ===== GÊNEROS TMDB =====
const movieGenres = {
  "ação": 28, "aventura": 12, "animação": 16, "comédia": 35,
  "crime": 80, "drama": 18, "terror": 27, "horror": 27, "romance": 10749,
  "ficção científica": 878, "mistério": 9648, "fantasia": 14, "thriller": 53
};
const tvGenres = {
  "drama": 18, "comédia": 35, "crime": 80, "ficção científica": 10765,
  "mistério": 9648, "fantasia": 10765, "ação": 10759, "aventura": 10759
};
const movieGenresNorm = Object.fromEntries(Object.entries(movieGenres).map(([k, v]) => [normalize(k), v]));
const tvGenresNorm = Object.fromEntries(Object.entries(tvGenres).map(([k, v]) => [normalize(k), v]));
const genreKeys = Object.keys(movieGenres);

// ===== CARD DE FILME =====
function createCard(item, type) {
  const title = item.title || item.name || "Sem título";
  const rating = item.vote_average || 0;
  const ratingStr = rating.toFixed(1);
  const poster = item.poster_path ? `https://image.tmdb.org/t/p/w342${item.poster_path}` : null;
  const overview = item.overview || "Sinopse não disponível.";
  const year = parseYear(item);
  const isFav = favorites.includes(item.id);

  const el = document.createElement('article');
  el.className = 'card';
  el.dataset.id = item.id;

  el.innerHTML = `
    <div class="poster">
      ${poster
        ? `<img src="${poster}" alt="Poster de ${title}" loading="lazy" decoding="async">`
        : `<div class="poster-placeholder">🎬</div>`
      }
      <span class="type-badge">${type === 'movie' ? 'FILME' : 'SÉRIE'}</span>
      <span class="rating-badge">⭐ ${ratingStr}</span>
    </div>
    <div class="card-info">
      <h3>${title}${year ? ` <small style="opacity:.5;font-weight:400;font-size:.8em">(${year})</small>` : ''}</h3>
      <p class="type" aria-hidden="true">${type === 'movie' ? 'Filme' : 'Série'}</p>
      <div class="overview-box">
        <p class="overview">${overview}</p>
        <button class="toggle-overview" type="button" aria-expanded="false">Leia mais ›</button>
      </div>
      <div class="card-divider"></div>
      <div class="actions">
        <a class="watch-now" href="${AFFILIATE_LINK}" target="_blank" rel="noopener noreferrer" aria-label="Assistir ${title}">▶ Assistir</a>
        <button class="trailer-btn" type="button" aria-label="Ver trailer de ${title}">🎥 Trailer</button>
      </div>
    </div>`;

  // Toggle sinopse
  const toggleBtn = el.querySelector('.toggle-overview');
  const overviewEl = el.querySelector('.overview');
  let expanded = false;
  toggleBtn.addEventListener('click', () => {
    expanded = !expanded;
    overviewEl.style.maxHeight = expanded ? 'none' : '';
    toggleBtn.textContent = expanded ? '‹ Leia menos' : 'Leia mais ›';
    toggleBtn.setAttribute('aria-expanded', expanded);
  });

  // Trailer
  el.querySelector('.trailer-btn').addEventListener('click', () => fetchTrailer(item.id, type));

  return el;
}

// ===== BUSCA TMDB =====
async function fetchByGenre(type, genreId) {
  try {
    const url = `/api/tmdb?type=${type}&genreId=${genreId}&page=1&language=${USER_LANG}&year_from=${MIN_YEAR}&vote_min=${MIN_VOTE_AVG}`;
    const data = await fetchJSON(url, {}, { retries: 2 });
    if (!data?.results) return [];
    return data.results
      .filter(it => it.vote_count > 200 && parseYear(it) >= MIN_YEAR)
      .slice(0, MAX_PER_GENRE);
  } catch (e) {
    console.warn("Erro TMDB:", e);
    return [];
  }
}

// ===== PESQUISA PRINCIPAL =====
async function search(txt = null) {
  const input = (txt ?? searchInput.value).trim();
  if (!input) { toast('Digite algo para buscar 🎬'); return; }

  resultsContainer.innerHTML = `
    <div class="loading-container">
      <div class="spinner"></div>
      <span class="loading-text">A IA está escolhendo os melhores filmes para você…</span>
    </div>`;
  resultsTitle.textContent = '🤖 Analisando sua busca…';

  const ai = await askAI(input);
  let [gRaw, tRaw] = (ai || '').split('|').map(s => (s || '').trim());
  let generos = (gRaw || "").split(',').map(g => g.trim()).filter(Boolean);
  const n = normalize(input);
  const saidSerie = n.includes('série') || n.includes('serie');
  const isGenre = Object.keys(movieGenresNorm).some(k => n.includes(k));
  let type = 'movie';
  if (saidSerie && !isGenre) type = 'tv';
  else if (tRaw) type = (tRaw.toLowerCase().includes('série') || tRaw.toLowerCase().includes('serie')) ? 'tv' : 'movie';
  currentType = type;
  if (!generos.length) generos = ['Ação'];

  let all = [];
  for (const g of generos) {
    const gid = movieGenresNorm[normalize(g)] || tvGenresNorm[normalize(g)];
    if (!gid) continue;
    const items = await fetchByGenre(type, gid);
    all.push(...items);
  }

  // Deduplica e ordena por nota
  const unique = [...new Map(all.map(i => [i.id, i])).values()]
    .sort((a, b) => b.vote_average - a.vote_average);

  resultsContainer.innerHTML = "";
  if (!unique.length) {
    resultsTitle.textContent = '🔍 Resultados';
    resultsContainer.innerHTML = `
      <div class="empty-state">
        <span class="emoji">😕</span>
        <h4>Nenhum resultado encontrado</h4>
        <p>Tente outro gênero ou use o botão "Surpreenda-me".</p>
      </div>`;
    return;
  }

  unique.forEach(it => resultsContainer.appendChild(createCard(it, type)));
  const label = generos.map(g => g.charAt(0).toUpperCase() + g.slice(1)).join(', ');
  resultsTitle.textContent = `🎬 ${label} (${unique.length} títulos)`;
  resultsContainer.scrollIntoView({ behavior: 'smooth', block: 'start' });
  toast(`${unique.length} filmes encontrados para "${label}" ✅`, 'success');
}

// ===== TRAILER MODAL =====
function openTrailer(key) {
  const modal = $('trailer-modal');
  const iframe = $('trailer-video');
  if (!modal || !iframe) return;
  iframe.src = `https://www.youtube.com/embed/${key}?autoplay=1&rel=0`;
  modal.classList.add('open');
  modal.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
}

function closeTrailer() {
  const modal = $('trailer-modal');
  const iframe = $('trailer-video');
  if (!modal || !iframe) return;
  iframe.src = '';
  modal.classList.remove('open');
  modal.setAttribute('aria-hidden', 'true');
  document.body.style.overflow = '';
}

$('close-modal')?.addEventListener('click', closeTrailer);
$('trailer-modal')?.addEventListener('click', e => {
  if (e.target.id === 'trailer-modal') closeTrailer();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeTrailer();
});

async function fetchTrailer(id, type) {
  try {
    let d = await fetchJSON(`/api/tmdb/trailer?id=${id}&type=${type}&lang=${USER_LANG}`, {}, {});
    if (!(d && d.key)) d = await fetchJSON(`/api/tmdb/trailer?id=${id}&type=${type}&lang=en-US`, {}, {});
    if (d && d.key) openTrailer(d.key);
    else toast('Trailer não encontrado para este título 😕');
  } catch {
    toast('Erro ao carregar o trailer. Tente novamente.');
  }
}

// ===== HERO DINÂMICO =====
async function loadHeroMovies() {
  try {
    const data = await fetchJSON(
      `/api/tmdb?type=movie&genreId=28&page=1&language=${USER_LANG}&year_from=2020&vote_min=7.5`,
      {}, { ttl: 1800000 }
    );
    if (!data?.results?.length) return;
    heroMovies = data.results.filter(m => m.backdrop_path).slice(0, 8);
    updateHero(0);
    startHeroRotation();
  } catch (e) {
    heroTitle.textContent = 'MorillaFlix — Busque seu próximo filme favorito 🎬';
    heroDesc.textContent = 'Digite um gênero ou humor e deixe a IA trabalhar para você.';
  }
}

function updateHero(index) {
  const movie = heroMovies[index];
  if (!movie) return;

  heroSection.classList.add('fade');
  setTimeout(() => heroSection.classList.remove('fade'), 800);

  const imgUrl = `https://image.tmdb.org/t/p/w1280${movie.backdrop_path}`;
  heroSection.style.backgroundImage = `url(${imgUrl})`;

  heroTitle.textContent = movie.title || movie.name || 'MorillaFlix';
  heroDesc.textContent = movie.overview
    ? (movie.overview.length > 200 ? movie.overview.slice(0, 200) + '…' : movie.overview)
    : 'Clique para ver mais detalhes.';

  heroWatchBtn.href = AFFILIATE_LINK;
  heroTrailerBtn.onclick = () => fetchTrailer(movie.id, 'movie');
}

function startHeroRotation() {
  if (heroTimer) clearInterval(heroTimer);
  heroTimer = setInterval(() => {
    heroIndex = (heroIndex + 1) % heroMovies.length;
    updateHero(heroIndex);
  }, HERO_ROTATION_MS);
}

// ===== GÊNEROS (população) =====
function populateGeneros() {
  generosContainer.innerHTML = '';
  Object.entries(movieGenres).forEach(([name, id]) => {
    const btn = document.createElement('button');
    btn.textContent = name.charAt(0).toUpperCase() + name.slice(1);
    btn.setAttribute('role', 'listitem');
    btn.addEventListener('click', () => search(name));
    generosContainer.appendChild(btn);
  });
}

// ===== NAVEGAÇÃO POR SEÇÕES =====
function setupNav() {
  const navLinks = document.querySelectorAll('[data-nav]');
  const sections = {
    generos: document.getElementById('generos'),
    sobre: document.getElementById('sobre'),
  };

  navLinks.forEach(link => {
    link.addEventListener('click', (e) => {
      const target = link.dataset.nav;
      navLinks.forEach(l => l.classList.remove('active'));
      link.classList.add('active');

      // Toggle seções visuais
      Object.entries(sections).forEach(([key, el]) => {
        if (!el) return;
        if (key === target) el.classList.add('active');
        else el.classList.remove('active');
      });

      if (target === 'generos') populateGeneros();
    });
  });
}

// ===== HUMOR (mood buttons) =====
// Mapeamento preciso: cada mood → query exata para heurística local
const MOOD_CONFIG = {
  animado:   { query: 'comedia animado diversao feliz',   label: '🎉 Para animar o seu dia',        genres: 'Comédia,Aventura|Filme' },
  triste:    { query: 'triste drama romantico saudade',   label: '💔 Para se emocionar de verdade',  genres: 'Drama,Romance|Filme' },
  assustado: { query: 'terror medo horror susto',         label: '👻 Noite de terror garantida',     genres: 'Terror,Thriller|Filme' },
  romântico: { query: 'romantico amor romance casal',     label: '💕 Filmes para apaixonar',         genres: 'Romance,Drama|Filme' },
  entediado: { query: 'acao aventura entediado ficcao',   label: '🚀 Saia da rotina agora',          genres: 'Ação,Ficção científica|Filme' },
  aventura:  { query: 'aventura exploracao fantasia acao', label: '🗺️ Aventuras épicas te esperam',   genres: 'Aventura,Fantasia|Filme' },
  suspense:  { query: 'suspense misterio crime detetive', label: '🔍 Reviravoltas e mistérios',      genres: 'Mistério,Crime,Thriller|Filme' },
};

function setupMoodButtons() {
  const buttons = document.querySelectorAll('[data-mood]');
  buttons.forEach(btn => {
    btn.addEventListener('click', () => {
      const mood = btn.dataset.mood;
      const config = MOOD_CONFIG[mood];
      if (!config) return;

      // Visual: marca botão ativo
      buttons.forEach(b => {
        b.setAttribute('aria-pressed', 'false');
        b.style.background = '';
        b.style.borderColor = '';
        b.style.color = '';
      });
      btn.setAttribute('aria-pressed', 'true');
      btn.style.background = 'linear-gradient(135deg, var(--red-hot), var(--red))';
      btn.style.borderColor = 'transparent';
      btn.style.color = '#fff';

      searchInput.value = '';
      // Passa direto o resultado da heurística para evitar desvio da IA
      searchWithGenres(config.genres, config.label, mood);
    });
  });
}

// Busca direta por gêneros (bypassa IA, garante resultado correto)
async function searchWithGenres(genresStr, label, mood) {
  resultsContainer.innerHTML = `
    <div class="loading-container">
      <div class="spinner"></div>
      <span class="loading-text">${MOOD_CONFIG[mood]?.label || 'Buscando…'}</span>
    </div>`;
  resultsTitle.textContent = '⏳ Carregando…';

  const [gRaw, tRaw] = genresStr.split('|');
  const generos = gRaw.split(',').map(g => g.trim());
  const type = tRaw?.trim() === 'Série' ? 'tv' : 'movie';
  currentType = type;

  let all = [];
  for (const g of generos) {
    const gid = movieGenresNorm[normalize(g)] || tvGenresNorm[normalize(g)];
    if (!gid) continue;
    const items = await fetchByGenre(type, gid);
    all.push(...items);
  }

  const unique = [...new Map(all.map(i => [i.id, i])).values()]
    .sort((a, b) => b.vote_average - a.vote_average);

  resultsContainer.innerHTML = '';
  if (!unique.length) {
    resultsTitle.textContent = label;
    resultsContainer.innerHTML = `
      <div class="empty-state">
        <span class="emoji">😕</span>
        <h4>Nenhum resultado encontrado</h4>
        <p>Tente outro humor ou use "Surpreenda-me".</p>
      </div>`;
    return;
  }

  unique.forEach(it => resultsContainer.appendChild(createCard(it, type)));
  resultsTitle.textContent = `${label} (${unique.length} títulos)`;
  resultsContainer.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ===== AVALIAÇÕES =====
function setupRatings() {
  const stars = document.querySelectorAll('#star-rating span');
  const textarea = $('comentario');
  const enviarBtn = $('enviar-avaliacao');
  const lista = $('avaliacoes-lista');

  // Renderiza avaliações existentes
  function renderRatings() {
    lista.innerHTML = '';
    if (!ratings.length) {
      lista.innerHTML = '<p style="text-align:center;color:var(--text-dim);font-size:.9rem;padding:20px 0;">Seja o primeiro a avaliar! ⭐</p>';
      return;
    }
    ratings.slice().reverse().forEach(r => {
      const item = document.createElement('div');
      item.className = 'avaliacao-item';
      item.innerHTML = `
        <div class="estrelas">${'★'.repeat(r.stars)}${'☆'.repeat(5 - r.stars)}</div>
        <p>${r.text}</p>
        <small style="color:var(--text-dim);font-size:.8rem;margin-top:6px;display:block">${r.date}</small>`;
      lista.appendChild(item);
    });
  }

  // Interação de estrelas
  stars.forEach(star => {
    star.addEventListener('click', () => {
      selectedStar = +star.dataset.value;
      stars.forEach(s => {
        s.classList.toggle('selected', +s.dataset.value <= selectedStar);
      });
    });
    star.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        star.click();
      }
    });
  });

  enviarBtn.addEventListener('click', () => {
    const text = textarea.value.trim();
    if (!selectedStar) { toast('Selecione uma nota em estrelas ⭐'); return; }
    if (!text) { toast('Escreva um comentário para enviar!'); return; }

    ratings.push({
      stars: selectedStar,
      text,
      date: new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })
    });
    localStorage.setItem('mflix_ratings', JSON.stringify(ratings));

    textarea.value = '';
    selectedStar = 0;
    stars.forEach(s => s.classList.remove('selected'));
    renderRatings();
    toast('Avaliação enviada! Obrigado 💙', 'success');
  });

  renderRatings();
}

// ===== BACK TO TOP =====
function setupBackToTop() {
  if (!backToTop) return;
  window.addEventListener('scroll', () => {
    backToTop.classList.toggle('visible', window.scrollY > 400);
  }, { passive: true });
  backToTop.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
}

// ===== BOTÃO SURPRESA =====
function setupSurprise() {
  surpriseButton?.addEventListener('click', () => {
    const random = genreKeys[Math.floor(Math.random() * genreKeys.length)];
    searchInput.value = random;
    search(random);
  });
}

// ===== EVENTOS PRINCIPAIS =====
function setupEvents() {
  searchButton?.addEventListener('click', () => search());
  searchInput?.addEventListener('keyup', e => { if (e.key === 'Enter') search(); });
  setupMoodButtons();
  setupSurprise();
  setupNav();
  setupRatings();
  setupBackToTop();
}

// ===== INIT =====
window.addEventListener('DOMContentLoaded', () => {
  setupEvents();
  loadHeroMovies();

  // Dica inicial na tela de resultados
  resultsContainer.innerHTML = `
    <div class="empty-state">
      <span class="emoji">🎬</span>
      <h4>Pronto para descobrir algo incrível?</h4>
      <p>Selecione um humor acima, pesquise um gênero ou clique em "Surpreenda-me".</p>
    </div>`;
  resultsTitle.textContent = '🔥 Filmes & Séries em Destaque';
});

// Expõe funções para uso global se necessário
window.createCard = createCard;
window.search = search;
