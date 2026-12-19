/* ==========================================================================
   Arquivo Silvino Jacques — Fase 3: Dossiê Histórico Interativo
   - Mapa Vetorial Leaflet + Natural Earth 50m (zero servidores de azulejos)
   - Sincronizado com os 26 marcos reais da tabela public.caminhos_historia
   - Busca sem acentos (NFD), filtros cruzados e alternância Cartões / Tabela
   - Gráficos comparativos Chart.js 4.5.1 (Cia. Matte Larangeira 1924 / 1916)
   - Preserva integralmente Admin CRUD, i18n (pt/en/es) e prefers-reduced-motion
   ========================================================================== */
(function () {
    'use strict';

    const LEAFLET_JS = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js';
    const TOPOJSON_JS = 'https://cdn.jsdelivr.net/npm/topojson-client@3.1.0/dist/topojson-client.min.js';
    const WORLD_ATLAS_URL = 'https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-50m.json';
    const CHART_JS = 'https://cdn.jsdelivr.net/npm/chart.js@4.5.1/dist/chart.umd.min.js';

    const reducedMotionQuery = window.matchMedia
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : { matches: false };
    const isReducedMotion = () => Boolean(reducedMotionQuery.matches);

    const normalizeText = (value) =>
        String(value || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .trim();

    const escapeHtml = (value) =>
        String(value || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');

    const getLang = () => (localStorage.getItem('lang') || 'pt').toLowerCase();

    function t(path, fallback) {
        const keys = path.split('.');
        let node = window.CURRENT_TRANSLATIONS;
        for (const k of keys) {
            if (node && Object.prototype.hasOwnProperty.call(node, k)) {
                node = node[k];
            } else {
                node = null;
                break;
            }
        }
        return typeof node === 'string' && node.trim() ? node : fallback;
    }

    function getLocalizedField(item, field) {
        if (!item) return '';
        const lang = getLang();
        if (lang === 'en' && item[`${field}_en`]) return item[`${field}_en`];
        if (lang === 'es' && item[`${field}_es`]) return item[`${field}_es`];
        return item[field] || '';
    }

    function highlightNormalized(text, query) {
        const raw = String(text || '');
        const normQuery = normalizeText(query);
        if (!normQuery) return escapeHtml(raw);
        const normText = normalizeText(raw);
        const idx = normText.indexOf(normQuery);
        if (idx === -1) return escapeHtml(raw);
        const before = raw.slice(0, idx);
        const match = raw.slice(idx, idx + normQuery.length);
        const after = raw.slice(idx + normQuery.length);
        return `${escapeHtml(before)}<mark class="p3-mark">${escapeHtml(match)}</mark>${escapeHtml(after)}`;
    }

    function loadScript(src) {
        return new Promise((resolve, reject) => {
            const existing = document.querySelector(`script[data-p3-src="${src}"]`);
            if (existing) {
                if (existing.dataset.p3Loaded === 'true') {
                    resolve();
                } else {
                    existing.addEventListener('load', () => resolve(), { once: true });
                    existing.addEventListener('error', () => reject(new Error(`Failed to load ${src}`)), { once: true });
                }
                return;
            }
            const s = document.createElement('script');
            s.src = src;
            s.async = true;
            s.crossOrigin = 'anonymous';
            s.dataset.p3Src = src;
            s.addEventListener('load', () => {
                s.dataset.p3Loaded = 'true';
                resolve();
            }, { once: true });
            s.addEventListener('error', () => reject(new Error(`Failed to load ${src}`)), { once: true });
            document.head.appendChild(s);
        });
    }

    function debounce(fn, waitMs) {
        let timer = 0;
        return function () {
            const args = arguments;
            clearTimeout(timer);
            timer = window.setTimeout(() => fn.apply(this, args), waitMs);
        };
    }

    // ------------------------------------------------------------------
    // 1. Dicionário de Coordenadas dos 26 marcos reais (caminhos_historia)
    // ------------------------------------------------------------------
    const PLACE_COORDS = {
        'sao borja': [-28.6606, -56.0044],
        'santo angelo': [-28.2992, -54.2631],
        'santa rosa': [-27.8708, -54.4814],
        'porto alegre': [-30.0346, -51.2177],
        'nonoai': [-27.3622, -52.7697],
        'uruguaiana': [-29.7547, -57.0883],
        'rio uruguai': [-28.05, -55.72],
        'chapeco': [-27.1004, -52.6152],
        'povoado cameiro': [-27.08, -53.15],
        'santo tome': [-28.5494, -56.0408],
        'posadas': [-27.3671, -55.8961],
        'corrientes': [-27.4692, -58.8306],
        'encarnacion': [-27.3306, -55.8667],
        'bela vista': [-22.1089, -56.5211],
        'porteiras': [-21.92, -56.34],
        'maracaju': [-21.6144, -55.1683],
        'bonito': [-21.1261, -56.4836],
        'porto murtinho': [-21.6989, -57.8825],
        'rio piripucu': [-22.02, -56.77],
        'rio perdido': [-21.48, -56.65],
        'campo grande': [-20.4697, -54.6201],
        'bolicho seco': [-20.92, -55.45],
        'passo ita': [-21.45, -56.05],
        'fazenda aurora': [-21.18, -56.62],
        'ponta pora': [-22.5361, -55.7256],
        'miranda': [-20.2406, -56.3783],
        'sao paulo': [-23.5505, -46.6333]
    };

    const REGION_LABELS = {
        todas: () => t('map_vector.all_regions', 'Todas'),
        RS: () => 'Rio Grande do Sul',
        SC: () => 'Santa Catarina',
        Argentina: () => 'Argentina',
        Paraguai: () => (getLang() === 'en' ? 'Paraguay' : (getLang() === 'es' ? 'Paraguay' : 'Paraguai')),
        MS: () => 'Mato Grosso do Sul',
        SP: () => 'São Paulo'
    };

    const mapState = {
        region: 'todas',
        selectedId: null,
        map: null,
        layerGroup: null,
        markersById: {},
        geoLoaded: false,
        loading: false,
        ready: false
    };

    function getMapPointsNormalized() {
        const rawSupabase = window.SUPABASE_DATA && Array.isArray(window.SUPABASE_DATA.caminhos_historia)
            ? window.SUPABASE_DATA.caminhos_historia
            : null;

        const source = rawSupabase && rawSupabase.length
            ? rawSupabase.map((item) => ({
                id: String(item.id),
                rawLocal: item.local || '',
                canonicalRegion: item.regiao || 'MS',
                title: getLocalizedField(item, 'local') || item.local || '',
                regionLabel: getLocalizedField(item, 'regiao') || item.regiao || '',
                description: getLocalizedField(item, 'descricao') || item.descricao || '',
                ordem: Number(item.ordem) || 999,
                coords: PLACE_COORDS[normalizeText(item.local)] || null
            }))
            : (Array.isArray(window.MAP_POINTS) ? window.MAP_POINTS : []).map((pt, idx) => ({
                id: String(pt.id || idx + 1),
                rawLocal: pt.title || '',
                canonicalRegion: pt.category || 'RS',
                title: pt.title || '',
                regionLabel: pt.category || '',
                description: pt.description || '',
                ordem: Number(pt.ordem) || idx + 1,
                coords: PLACE_COORDS[normalizeText(pt.title)] || null
            }));

        return source.sort((a, b) => a.ordem - b.ordem);
    }

    function getFilteredMapPoints() {
        const all = getMapPointsNormalized();
        if (mapState.region === 'todas') return all;
        return all.filter((p) => normalizeText(p.canonicalRegion) === normalizeText(mapState.region));
    }

    function ensureVectorMapLoaded() {
        const mapEl = document.getElementById('p3-vector-map');
        if (!mapEl || mapState.ready || mapState.loading) return;
        mapState.loading = true;

        Promise.all([loadScript(LEAFLET_JS), loadScript(TOPOJSON_JS)])
            .then(() => {
                if (typeof window.L === 'undefined') throw new Error('Leaflet unavailable');
                const L = window.L;

                mapState.map = L.map(mapEl, {
                    center: [-25.0, -54.8],
                    zoom: 5,
                    minZoom: 4,
                    maxZoom: 9,
                    scrollWheelZoom: false,
                    attributionControl: true
                });

                mapState.map.attributionControl.setPrefix(false);
                mapState.map.attributionControl.addAttribution(
                    t('map_vector.attribution', 'Fronteiras: Natural Earth 50m (domínio público)')
                );

                mapState.layerGroup = L.layerGroup().addTo(mapState.map);
                mapState.ready = true;

                // Baixa geometria vetorial leve Natural Earth 50m (sem servidores raster)
                fetch(WORLD_ATLAS_URL)
                    .then((res) => {
                        if (!res.ok) throw new Error(`HTTP ${res.status}`);
                        return res.json();
                    })
                    .then((topo) => {
                        if (typeof window.topojson === 'undefined' || !topo || !topo.objects || !topo.objects.countries) {
                            throw new Error('TopoJSON invalid');
                        }
                        const geo = window.topojson.feature(topo, topo.objects.countries);
                        L.geoJSON(geo, {
                            interactive: false,
                            style: (feat) => {
                                const code = String(feat.id || '');
                                const isTarget = code === '076' || code === '032' || code === '600' || code === '858';
                                return {
                                    fillColor: isTarget ? '#F8F2E4' : '#E7DCC4',
                                    fillOpacity: 1,
                                    color: '#8B7E66',
                                    weight: isTarget ? 1.25 : 0.75
                                };
                            }
                        }).addTo(mapState.map).bringToBack();
                        mapState.geoLoaded = true;
                        updateMapLayers(true);
                    })
                    .catch(() => {
                        updateMapLayers(true);
                    });

                window.setTimeout(() => {
                    if (mapState.map) mapState.map.invalidateSize();
                }, 180);
            })
            .catch(() => {
                const statusEl = document.getElementById('p3-map-status');
                if (statusEl) {
                    statusEl.textContent = t('map_vector.fallback_notice', 'Mapa offline — use a lista ao lado');
                }
            })
            .finally(() => {
                mapState.loading = false;
            });
    }

    function fitMapToPoints(points) {
        if (!mapState.map || typeof window.L === 'undefined') return;
        const coords = points.filter((p) => Array.isArray(p.coords)).map((p) => p.coords);
        if (!coords.length) return;
        if (coords.length === 1) {
            mapState.map.setView(coords[0], 6, { animate: !isReducedMotion() });
            return;
        }
        const bounds = window.L.latLngBounds(coords);
        mapState.map.fitBounds(bounds, {
            padding: [34, 34],
            maxZoom: 7,
            animate: !isReducedMotion()
        });
    }

    function updateMapLayers(shouldFit) {
        const filtered = getFilteredMapPoints();
        const statusEl = document.getElementById('p3-map-status');
        if (statusEl) {
            const label = REGION_LABELS[mapState.region] ? REGION_LABELS[mapState.region]() : mapState.region;
            statusEl.textContent = `${label} · ${filtered.length} ${filtered.length === 1 ? t('map_vector.stop_singular', 'marco') : t('map_vector.stop_plural', 'marcos')}`;
        }

        if (!mapState.ready || !mapState.layerGroup || typeof window.L === 'undefined') return;
        const L = window.L;
        mapState.layerGroup.clearLayers();
        mapState.markersById = {};

        const withCoords = filtered.filter((p) => Array.isArray(p.coords));
        if (!withCoords.length) return;

        if (!mapState.selectedId || !filtered.some((p) => p.id === mapState.selectedId)) {
            mapState.selectedId = filtered[0].id;
        }

        // Linha da travessia ordenada por `ordem`
        if (withCoords.length > 1) {
            L.polyline(withCoords.map((p) => p.coords), {
                color: '#5C1B1B',
                weight: 2.4,
                dashArray: '6 5',
                opacity: 0.85,
                interactive: false
            }).addTo(mapState.layerGroup);
        }

        withCoords.forEach((p) => {
            const isSel = p.id === mapState.selectedId;
            const marker = L.circleMarker(p.coords, {
                radius: isSel ? 9 : 6,
                color: '#1A1A1A',
                fillColor: isSel ? '#5C1B1B' : '#C5A059',
                fillOpacity: 0.96,
                weight: isSel ? 2.5 : 1.6
            });

            marker.bindPopup(
                `<div style="min-width:190px;max-width:240px;">` +
                `<div style="font-size:10px;font-weight:900;letter-spacing:0.14em;text-transform:uppercase;color:#5C1B1B;margin-bottom:4px;">#${p.ordem} · ${escapeHtml(p.regionLabel || p.canonicalRegion)}</div>` +
                `<strong style="font-family:'Playfair Display',Georgia,serif;font-size:15px;color:#1A1A1A;display:block;margin-bottom:4px;">${escapeHtml(p.title)}</strong>` +
                `<p style="font-size:12px;color:#3d352d;line-height:1.4;">${escapeHtml(p.description)}</p>` +
                `</div>`
            );

            marker.on('click', () => {
                selectMapPoint(p.id, false, true);
            });

            marker.addTo(mapState.layerGroup);
            mapState.markersById[p.id] = marker;
            if (isSel) marker.bringToFront();
        });

        if (shouldFit) {
            fitMapToPoints(withCoords);
        }
    }

    function renderEnhancedMapUI(shouldFit) {
        const categoriesContainer = document.getElementById('map-categories');
        const pointsList = document.getElementById('map-points-list');
        if (!categoriesContainer || !pointsList) return;

        const regions = ['todas', 'RS', 'SC', 'Argentina', 'Paraguai', 'MS', 'SP'];
        const allPoints = getMapPointsNormalized();

        categoriesContainer.innerHTML = regions.map((r) => {
            const count = r === 'todas'
                ? allPoints.length
                : allPoints.filter((p) => normalizeText(p.canonicalRegion) === normalizeText(r)).length;
            const isActive = mapState.region === r;
            const label = REGION_LABELS[r] ? REGION_LABELS[r]() : r;
            return `
                <button type="button" onclick="window.setMapRegion('${r}')" aria-pressed="${isActive}" class="map-cat-btn px-4 py-3.5 text-left border-l-4 transition-all font-black uppercase text-[11px] tracking-[0.2em] flex items-center justify-between gap-2 ${isActive ? 'bg-[#5C1B1B] text-white border-[#C5A059]' : 'bg-[#FDFBF7] text-[#6b5e4f] border-[#E6DABB] hover:bg-[#F4ECD8]'}">
                    <span>${escapeHtml(label)}</span>
                    <span class="text-[10px] opacity-80">${count}</span>
                </button>
            `;
        }).join('');

        const filtered = getFilteredMapPoints();
        if (!filtered.length) {
            pointsList.innerHTML = `<div class="p-6 text-gray-500 italic font-serif">${escapeHtml(t('map_vector.empty', 'Nenhum registro público nesta região ainda.'))}</div>`;
            updateMapLayers(false);
            return;
        }

        if (!mapState.selectedId || !filtered.some((p) => p.id === mapState.selectedId)) {
            mapState.selectedId = filtered[0].id;
        }

        pointsList.innerHTML = filtered.map((pt) => {
            const isSel = pt.id === mapState.selectedId;
            const crudPayload = escapeHtml(JSON.stringify({
                id: pt.id,
                titulo: pt.title,
                descricao: pt.description,
                categoria: pt.canonicalRegion,
                ordem: pt.ordem
            }));
            return `
                <div class="relative w-full border shadow-sm bg-white border-[#E6DABB] hover:bg-[#FDFBF7] flex flex-col justify-between">
                    <button type="button" data-map-item="${escapeHtml(pt.id)}" onclick="window.setMapPoint('${escapeHtml(pt.id)}')" class="p3-map-point-btn ${isSel ? 'is-selected' : ''} w-full text-left p-4 flex items-start gap-3">
                        <span class="p3-map-order-badge">${pt.ordem < 999 ? pt.ordem : '•'}</span>
                        <span class="min-w-0 flex-1">
                            <span class="block font-display font-black text-base uppercase text-black leading-snug">${escapeHtml(pt.title)}</span>
                            <span class="block text-[10px] font-bold tracking-widest text-[#8B7E66] uppercase mt-0.5">${escapeHtml(pt.regionLabel || pt.canonicalRegion)}${pt.coords ? '' : ' · (sem pin)'}</span>
                        </span>
                    </button>
                    <div class="admin-only hidden px-4 pb-3 flex gap-2 border-t border-gray-100 pt-2">
                        <button type="button" onclick='event.stopPropagation(); openCrudModal("caminhos_historia", ${crudPayload})' class="bg-[#C5A059] text-white px-3 py-1 text-[10px] font-bold uppercase hover:bg-black">Editar</button>
                        <button type="button" onclick="event.stopPropagation(); deleteCrudItem('caminhos_historia', '${escapeHtml(pt.id)}')" class="bg-red-600 text-white px-3 py-1 text-[10px] font-bold uppercase hover:bg-red-700">Excluir</button>
                    </div>
                </div>
            `;
        }).join('');

        if (typeof window.checkAdminUI === 'function') {
            window.checkAdminUI();
        }

        renderMapDetail(mapState.selectedId);
        updateMapLayers(Boolean(shouldFit));
    }

    function renderMapDetail(id) {
        const pt = getMapPointsNormalized().find((p) => p.id === String(id));
        const detail = document.getElementById('map-point-detail');
        if (!pt || !detail) return;
        detail.innerHTML = `
            <div class="absolute top-0 right-0 p-4 opacity-5 pointer-events-none"><span class="font-western text-8xl">SJ</span></div>
            <div class="bg-[#5C1B1B] text-white text-[10px] font-black uppercase px-4 py-1.5 inline-block mb-4 tracking-[0.28em] self-start">#${pt.ordem} · ${escapeHtml(pt.regionLabel || pt.canonicalRegion)}</div>
            <h3 class="font-display font-black text-[#5C1B1B] text-2xl md:text-3xl mb-3">${escapeHtml(pt.title)}</h3>
            <div class="w-12 h-1 bg-[#C5A059] mb-4"></div>
            <p class="font-body text-base md:text-lg leading-relaxed text-gray-800 italic opacity-95">"${escapeHtml(pt.description)}"</p>
        `;
    }

    function selectMapPoint(id, panMap, scrollList) {
        mapState.selectedId = String(id);
        renderMapDetail(mapState.selectedId);

        document.querySelectorAll('[data-map-item]').forEach((btn) => {
            const match = btn.getAttribute('data-map-item') === mapState.selectedId;
            btn.classList.toggle('is-selected', match);
            if (match && scrollList) {
                btn.scrollIntoView({ behavior: isReducedMotion() ? 'auto' : 'smooth', block: 'nearest' });
            }
        });

        updateMapLayers(false);

        const pt = getMapPointsNormalized().find((p) => p.id === mapState.selectedId);
        if (pt && pt.coords && mapState.map && panMap) {
            mapState.map.setView(pt.coords, Math.max(mapState.map.getZoom(), 6), { animate: !isReducedMotion() });
        }
        const marker = mapState.markersById[mapState.selectedId];
        if (marker && mapState.map) {
            marker.openPopup();
        }
    }

    function initMapHooks() {
        window.renderMap = () => renderEnhancedMapUI(false);
        window.setMapRegion = (r) => {
            mapState.region = r || 'todas';
            mapState.selectedId = null;
            renderEnhancedMapUI(true);
        };
        window.setMapPoint = (id) => selectMapPoint(id, true, false);
        window.p3FitFullRoute = () => {
            mapState.region = 'todas';
            renderEnhancedMapUI(true);
        };

        renderEnhancedMapUI(true);

        const mapSection = document.getElementById('mapa');
        if (!mapSection) return;
        if ('IntersectionObserver' in window) {
            const obs = new IntersectionObserver((entries) => {
                if (entries.some((e) => e.isIntersecting)) {
                    obs.disconnect();
                    ensureVectorMapLoaded();
                }
            }, { rootMargin: '260px 0px', threshold: 0.01 });
            obs.observe(mapSection);
        } else {
            ensureVectorMapLoaded();
        }
    }

    // ------------------------------------------------------------------
    // 2. Busca sem acentos, Filtros Cruzados & Modo Cartões/Tabela
    //    (Pesquisa & Academia + Sala de Documentos)
    // ------------------------------------------------------------------
    const searchState = {
        academiaQuery: '',
        academiaFilter: 'todos',
        academiaView: 'cards',
        docsQuery: '',
        docsView: 'cards'
    };

    const collator = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });

    function classifyAcademiaAuthor(authorRaw) {
        const a = normalizeText(authorRaw);
        if (a.includes('gerson')) return 'gerson';
        if (a.includes('silvino')) return 'silvino';
        if (a.includes('jornal') || a.includes('tribunal') || a.includes('processo') || a.includes('tenente')) return 'imprensa';
        return 'outros';
    }

    function getAcademiaData() {
        const raw = window.SUPABASE_DATA && Array.isArray(window.SUPABASE_DATA.academia)
            ? window.SUPABASE_DATA.academia
            : (Array.isArray(window.DYNAMIC_ACADEMIC) ? window.DYNAMIC_ACADEMIC : []);

        if (raw.length) {
            return raw.map((item) => ({
                id: String(item.id),
                title: getLocalizedField(item, 'titulo') || item.titulo || '',
                author: getLocalizedField(item, 'categoria') || item.categoria || t('search.unknown_author', 'Autor Desconhecido'),
                desc: getLocalizedField(item, 'descricao') || item.descricao || '',
                hasRef: Boolean((item.link_destino && item.link_destino.trim()) || (item.url_midia && item.url_midia.trim())),
                authorGroup: classifyAcademiaAuthor(item.categoria || '')
            }));
        }

        if (Array.isArray(window.ACADEMIC)) {
            return window.ACADEMIC.map((item) => ({
                id: String(item.id),
                title: item.title || '',
                author: item.author || '',
                desc: item.text || '',
                hasRef: false,
                authorGroup: classifyAcademiaAuthor(item.author || '')
            }));
        }
        return [];
    }

    function getDocsData() {
        const raw = window.SUPABASE_DATA && Array.isArray(window.SUPABASE_DATA.documentos)
            ? window.SUPABASE_DATA.documentos
            : [];
        return raw.map((item) => {
            let imgUrl = item.url_midia || 'placeholder.jpg';
            if (imgUrl && !imgUrl.startsWith('http') && !imgUrl.startsWith('./') && !imgUrl.startsWith('../')) {
                if (imgUrl.includes('upload_')) {
                    imgUrl = 'https://hdntegflksofsbksrwlo.supabase.co/storage/v1/object/public/acervo/' + imgUrl;
                } else {
                    const cleanName = imgUrl
                        .normalize('NFD')
                        .replace(/[\u0300-\u036f]/g, '')
                        .toLowerCase()
                        .replace(/\s+/g, '-')
                        .replace(/_/g, '-');
                    imgUrl = './images/' + cleanName;
                }
            }
            return {
                id: String(item.id),
                title: getLocalizedField(item, 'titulo') || item.titulo || '',
                category: item.categoria || t('search.doc_category_default', 'Arquivo Oficial'),
                desc: getLocalizedField(item, 'descricao') || item.descricao || '',
                imgUrl
            };
        });
    }

    const announceStatus = debounce((elementId, message) => {
        const el = document.getElementById(elementId);
        if (el) el.textContent = message;
    }, 220);

    function wireSortableTable(tableId, statusId) {
        const table = document.getElementById(tableId);
        if (!table || table.dataset.p3SortWired === 'true') return;
        table.dataset.p3SortWired = 'true';

        const sortByButton = (button) => {
            const th = button.closest('th');
            const tbody = table.tBodies[0];
            if (!th || !tbody) return;

            const direction = th.getAttribute('aria-sort') === 'ascending' ? 'descending' : 'ascending';
            Array.from(table.tHead.rows[0].cells).forEach((cell) => cell.removeAttribute('aria-sort'));
            th.setAttribute('aria-sort', direction);

            const colIdx = th.cellIndex;
            const factor = direction === 'ascending' ? 1 : -1;
            const rows = Array.from(tbody.rows);
            rows.sort((a, b) => {
                const va = (a.cells[colIdx] && (a.cells[colIdx].dataset.value || a.cells[colIdx].textContent.trim())) || '';
                const vb = (b.cells[colIdx] && (b.cells[colIdx].dataset.value || b.cells[colIdx].textContent.trim())) || '';
                return factor * collator.compare(va, vb);
            });

            rows.forEach((row) => {
                if (typeof tbody.moveBefore === 'function') {
                    tbody.moveBefore(row, null);
                } else {
                    tbody.appendChild(row);
                }
            });

            announceStatus(statusId, `${button.textContent.trim()} — ${direction === 'ascending' ? 'A–Z' : 'Z–A'} (${rows.length})`);
        };

        table.addEventListener('command', (ev) => {
            if (ev.command === '--sort' && ev.source) {
                sortByButton(ev.source);
            }
        });

        if (!('commandForElement' in HTMLButtonElement.prototype)) {
            table.tHead.querySelectorAll('button[data-p3-sort]').forEach((btn) => {
                btn.addEventListener('click', () => sortByButton(btn));
            });
        }
    }

    function applyAcademiaFilters() {
        const items = getAcademiaData();
        const qNorm = normalizeText(searchState.academiaQuery);

        const filtered = items.filter((item) => {
            const matchGroup = searchState.academiaFilter === 'todos' || item.authorGroup === searchState.academiaFilter;
            const matchQuery = !qNorm || normalizeText(`${item.title} ${item.author} ${item.desc}`).includes(qNorm);
            return matchGroup && matchQuery;
        });

        const matchIds = new Set(filtered.map((i) => i.id));

        // Atualiza contadores dos chips
        const counts = { todos: items.length, gerson: 0, silvino: 0, imprensa: 0, outros: 0 };
        items.forEach((it) => { counts[it.authorGroup] = (counts[it.authorGroup] || 0) + 1; });
        document.querySelectorAll('[data-academia-chip]').forEach((chip) => {
            const key = chip.getAttribute('data-academia-chip');
            chip.setAttribute('aria-pressed', String(key === searchState.academiaFilter));
            const countSpan = chip.querySelector('[data-chip-count]');
            if (countSpan) countSpan.textContent = `(${counts[key] || 0})`;
        });

        // Toggle Cartões / Tabela
        const gridEl = document.getElementById('academia-layout-grid');
        const tableWrap = document.getElementById('academia-table-wrap');
        const isTable = searchState.academiaView === 'table';

        if (gridEl) gridEl.style.display = isTable ? 'none' : '';
        if (tableWrap) tableWrap.hidden = !isTable;

        document.querySelectorAll('[data-academia-view]').forEach((btn) => {
            btn.setAttribute('aria-pressed', String(btn.getAttribute('data-academia-view') === searchState.academiaView));
        });

        // Filtra botões no modo Cartões sem destruir listeners ou botões Admin
        const listBtns = document.querySelectorAll('#academic-list .academia-btn');
        listBtns.forEach((btn) => {
            const id = String(btn.getAttribute('data-id') || '');
            btn.style.display = matchIds.has(id) ? '' : 'none';
        });

        // Mensagem de vazio no modo Cartões
        const listContainer = document.getElementById('academic-list');
        if (listContainer) {
            let emptyCard = listContainer.querySelector('[data-p3-empty]');
            if (!filtered.length && items.length) {
                if (!emptyCard) {
                    emptyCard = document.createElement('div');
                    emptyCard.setAttribute('data-p3-empty', 'true');
                    emptyCard.className = 'p3-empty-state';
                    emptyCard.textContent = t('search.empty_academia', 'Nenhum texto encontrado para esta busca.');
                    listContainer.appendChild(emptyCard);
                }
            } else if (emptyCard) {
                emptyCard.remove();
            }
        }

        // Renderiza linhas da tabela no modo Tabela
        const tbody = document.getElementById('academia-table-tbody');
        if (tbody) {
            if (!filtered.length) {
                tbody.innerHTML = `<tr><td colspan="4" class="p3-empty-state">${escapeHtml(t('search.empty_academia', 'Nenhum texto encontrado para esta busca.'))}</td></tr>`;
            } else {
                const lblTitle = t('search.col_title', 'Título');
                const lblAuthor = t('search.col_author', 'Autor / Fonte');
                const lblRef = t('search.col_ref', 'Referência');
                const lblRead = t('search.action_read', 'Ler texto');
                const yesLbl = t('search.ref_yes', 'Link/PDF disponível');
                const noLbl = t('search.ref_no', 'Texto integral/parcial');
                tbody.innerHTML = filtered.map((item) => `
                    <tr>
                        <th scope="row" data-value="${escapeHtml(item.title)}">${highlightNormalized(item.title, searchState.academiaQuery)}</th>
                        <td data-label="${escapeHtml(lblAuthor)}" data-value="${escapeHtml(item.author)}">${highlightNormalized(item.author, searchState.academiaQuery)}</td>
                        <td data-label="${escapeHtml(lblRef)}" data-value="${item.hasRef ? '1' : '0'}">${escapeHtml(item.hasRef ? yesLbl : noLbl)}</td>
                        <td data-label=""><button type="button" class="p3-table-action-btn" onclick="window.p3OpenAcademicFromTable('${escapeHtml(item.id)}')">${escapeHtml(lblRead)}</button></td>
                    </tr>
                `).join('');
            }
        }

        const countText = `${filtered.length} / ${items.length} ${t('search.results_word', 'resultados')}`;
        const counterEl = document.getElementById('academia-result-count');
        if (counterEl) counterEl.textContent = countText;
        announceStatus('academia-live-status', countText);
    }

    function applyDocsFilters() {
        const items = getDocsData();
        const qNorm = normalizeText(searchState.docsQuery);

        const filtered = items.filter((item) =>
            !qNorm || normalizeText(`${item.title} ${item.category} ${item.desc}`).includes(qNorm)
        );
        const matchIds = new Set(filtered.map((i) => i.id));

        const cardsWrap = document.getElementById('docs-cards-view');
        const tableWrap = document.getElementById('docs-table-wrap');
        const isTable = searchState.docsView === 'table';

        if (cardsWrap) cardsWrap.style.display = isTable ? 'none' : '';
        if (tableWrap) tableWrap.hidden = !isTable;

        document.querySelectorAll('[data-docs-view]').forEach((btn) => {
            btn.setAttribute('aria-pressed', String(btn.getAttribute('data-docs-view') === searchState.docsView));
        });

        // Filtra cartões no DOM mantendo a inclinação editorial e botões Admin
        const docCards = document.querySelectorAll('#docs-container > div');
        docCards.forEach((card, idx) => {
            const rawItem = window.SUPABASE_DATA && window.SUPABASE_DATA.documentos && window.SUPABASE_DATA.documentos[idx];
            if (!rawItem) return;
            card.style.display = matchIds.has(String(rawItem.id)) ? '' : 'none';
        });

        const tbody = document.getElementById('docs-table-tbody');
        if (tbody) {
            if (!filtered.length) {
                tbody.innerHTML = `<tr><td colspan="4" class="p3-empty-state">${escapeHtml(t('search.empty_docs', 'Nenhum documento encontrado para esta busca.'))}</td></tr>`;
            } else {
                const lblCat = t('search.col_category', 'Categoria');
                const lblDesc = t('search.col_desc', 'Descrição');
                const lblZoom = t('search.action_zoom', 'Ampliar');
                tbody.innerHTML = filtered.map((doc) => {
                    const safeUrl = escapeHtml(doc.imgUrl);
                    const safeTitle = escapeHtml(doc.title).replace(/&#39;/g, "\\'");
                    const safeDesc = escapeHtml(doc.desc).replace(/&#39;/g, "\\'");
                    const safeCat = escapeHtml(doc.category).replace(/&#39;/g, "\\'");
                    return `
                        <tr>
                            <th scope="row" data-value="${escapeHtml(doc.title)}">${highlightNormalized(doc.title, searchState.docsQuery)}</th>
                            <td data-label="${escapeHtml(lblCat)}" data-value="${escapeHtml(doc.category)}">${highlightNormalized(doc.category, searchState.docsQuery)}</td>
                            <td data-label="${escapeHtml(lblDesc)}" data-value="${escapeHtml(doc.desc)}">${highlightNormalized(doc.desc, searchState.docsQuery)}</td>
                            <td data-label=""><button type="button" class="p3-table-action-btn" onclick="openDynamicModal('${safeUrl}', '${safeTitle}', '${safeDesc}', '${safeCat}')">${escapeHtml(lblZoom)}</button></td>
                        </tr>
                    `;
                }).join('');
            }
        }

        const countText = `${filtered.length} / ${items.length} ${t('search.results_word', 'resultados')}`;
        const counterEl = document.getElementById('docs-result-count');
        if (counterEl) counterEl.textContent = countText;
        announceStatus('docs-live-status', countText);
    }

    window.p3OpenAcademicFromTable = (id) => {
        searchState.academiaView = 'cards';
        applyAcademiaFilters();
        if (typeof window.setAcademic === 'function') {
            window.setAcademic(id);
        }
        const reader = document.getElementById('area-de-leitura') || document.getElementById('academia');
        if (reader) {
            reader.scrollIntoView({ behavior: isReducedMotion() ? 'auto' : 'smooth', block: 'start' });
        }
    };

    function initSearchAndTables() {
        const acInput = document.getElementById('academia-search-input');
        const acClear = document.getElementById('academia-search-clear');
        if (acInput) {
            acInput.addEventListener('input', () => {
                searchState.academiaQuery = acInput.value || '';
                applyAcademiaFilters();
            });
        }
        if (acClear && acInput) {
            acClear.addEventListener('click', () => {
                acInput.value = '';
                searchState.academiaQuery = '';
                applyAcademiaFilters();
                acInput.focus();
            });
        }

        document.querySelectorAll('[data-academia-chip]').forEach((chip) => {
            chip.addEventListener('click', () => {
                searchState.academiaFilter = chip.getAttribute('data-academia-chip') || 'todos';
                applyAcademiaFilters();
            });
        });

        document.querySelectorAll('[data-academia-view]').forEach((btn) => {
            btn.addEventListener('click', () => {
                searchState.academiaView = btn.getAttribute('data-academia-view') || 'cards';
                applyAcademiaFilters();
            });
        });

        const docInput = document.getElementById('docs-search-input');
        const docClear = document.getElementById('docs-search-clear');
        if (docInput) {
            docInput.addEventListener('input', () => {
                searchState.docsQuery = docInput.value || '';
                applyDocsFilters();
            });
        }
        if (docClear && docInput) {
            docClear.addEventListener('click', () => {
                docInput.value = '';
                searchState.docsQuery = '';
                applyDocsFilters();
                docInput.focus();
            });
        }

        document.querySelectorAll('[data-docs-view]').forEach((btn) => {
            btn.addEventListener('click', () => {
                searchState.docsView = btn.getAttribute('data-docs-view') || 'cards';
                applyDocsFilters();
            });
        });

        wireSortableTable('academia-table', 'academia-live-status');
        wireSortableTable('docs-table', 'docs-live-status');

        // Reaplica filtros automaticamente após hidratação do Supabase ou troca de idioma
        ['academic-list', 'docs-container'].forEach((id) => {
            const el = document.getElementById(id);
            if (el && 'MutationObserver' in window) {
                const mo = new MutationObserver(debounce(() => {
                    if (id === 'academic-list') applyAcademiaFilters();
                    if (id === 'docs-container') applyDocsFilters();
                }, 90));
                mo.observe(el, { childList: true });
            }
        });

        applyAcademiaFilters();
        applyDocsFilters();
    }

    // ------------------------------------------------------------------
    // 3. Gráficos Comparativos Chart.js 4.5.1 (sob demanda em #contexto)
    // ------------------------------------------------------------------
    let chartRev = null;
    let chartLand = null;
    let chartsLoaded = false;
    let chartsLoading = false;

    function buildCharts() {
        if (typeof window.Chart === 'undefined') return;
        const revCanvas = document.getElementById('p3-chart-revenue');
        const landCanvas = document.getElementById('p3-chart-land');
        if (!revCanvas && !landCanvas) return;

        if (chartRev) { chartRev.destroy(); chartRev = null; }
        if (chartLand) { chartLand.destroy(); chartLand = null; }

        const anim = isReducedMotion() ? false : { duration: 700, easing: 'easeOutQuart' };
        const fontFam = "'Lora', Georgia, serif";

        if (revCanvas) {
            chartRev = new window.Chart(revCanvas.getContext('2d'), {
                type: 'bar',
                data: {
                    labels: [
                        t('charts.rev_label_1', 'Cia. Matte Larangeira (1924)'),
                        t('charts.rev_label_2', 'Orçamento de MT (1924)')
                    ],
                    datasets: [{
                        label: t('charts.rev_unit', 'Milhares de contos de réis'),
                        data: [30, 5],
                        backgroundColor: ['#5C1B1B', '#B8AC97'],
                        borderColor: ['#4A0E0E', '#8B7E66'],
                        borderWidth: 1,
                        borderRadius: 2,
                        maxBarThickness: 78
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    animation: anim,
                    plugins: {
                        legend: { display: false },
                        tooltip: {
                            backgroundColor: '#1A1A1A',
                            titleColor: '#F4ECD8',
                            bodyColor: '#E5C57B',
                            callbacks: {
                                label: (ctx) => `${ctx.parsed.y}.000 ${t('charts.rev_tooltip_unit', 'contos de réis')}`
                            }
                        }
                    },
                    scales: {
                        x: {
                            grid: { display: false },
                            border: { color: '#5C1B1B' },
                            ticks: { color: '#1A1A1A', font: { family: fontFam, size: 12, weight: '700' } }
                        },
                        y: {
                            beginAtZero: true,
                            suggestedMax: 35,
                            grid: { color: 'rgba(139, 126, 102, 0.25)' },
                            border: { display: false },
                            ticks: {
                                color: '#5A4D3E',
                                font: { family: fontFam, size: 12 },
                                callback: (v) => `${v} mil`
                            }
                        }
                    }
                }
            });
        }

        if (landCanvas) {
            chartLand = new window.Chart(landCanvas.getContext('2d'), {
                type: 'bar',
                data: {
                    labels: [
                        t('charts.land_label_1', 'Inicial (~1891–1916)'),
                        t('charts.land_label_2', 'Após redução (pós-1916)')
                    ],
                    datasets: [{
                        label: t('charts.land_unit', 'Milhões de hectares'),
                        data: [5.0, 2.0],
                        backgroundColor: ['#C5A059', '#285282'],
                        borderColor: ['#8B6523', '#1C3B5E'],
                        borderWidth: 1,
                        borderRadius: 2,
                        maxBarThickness: 78
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    animation: anim,
                    plugins: {
                        legend: { display: false },
                        tooltip: {
                            backgroundColor: '#1A1A1A',
                            titleColor: '#F4ECD8',
                            bodyColor: '#E5C57B',
                            callbacks: {
                                label: (ctx) => ctx.dataIndex === 1
                                    ? t('charts.land_tooltip_2', 'Menos de 2 milhões de hectares')
                                    : t('charts.land_tooltip_1', 'Cerca de 5 milhões de hectares')
                            }
                        }
                    },
                    scales: {
                        x: {
                            grid: { display: false },
                            border: { color: '#5C1B1B' },
                            ticks: { color: '#1A1A1A', font: { family: fontFam, size: 12, weight: '700' } }
                        },
                        y: {
                            beginAtZero: true,
                            suggestedMax: 6,
                            grid: { color: 'rgba(139, 126, 102, 0.25)' },
                            border: { display: false },
                            ticks: {
                                color: '#5A4D3E',
                                font: { family: fontFam, size: 12 },
                                callback: (v) => `${v} mi ha`
                            }
                        }
                    }
                }
            });
        }
    }

    function ensureChartsLoaded() {
        if (chartsLoaded) {
            buildCharts();
            return;
        }
        if (chartsLoading) return;
        chartsLoading = true;
        loadScript(CHART_JS)
            .then(() => {
                chartsLoaded = true;
                buildCharts();
            })
            .catch((err) => {
                console.warn('Chart.js indisponível; tabelas acessíveis mantidas.', err);
            })
            .finally(() => {
                chartsLoading = false;
            });
    }

    function initChartsLazy() {
        const panel = document.getElementById('p3-charts-panel');
        if (!panel) return;
        if ('IntersectionObserver' in window) {
            const obs = new IntersectionObserver((entries) => {
                if (entries.some((e) => e.isIntersecting)) {
                    obs.disconnect();
                    ensureChartsLoaded();
                }
            }, { rootMargin: '260px 0px', threshold: 0.01 });
            obs.observe(panel);
        } else {
            ensureChartsLoaded();
        }
    }

    // ------------------------------------------------------------------
    // Re-sincroniza idioma quando setLanguage concluir
    // ------------------------------------------------------------------
    function wrapSetLanguage() {
        const orig = window.setLanguage;
        if (typeof orig !== 'function' || orig._p3Wrapped) return;
        const wrapped = async function () {
            const res = await orig.apply(this, arguments);
            renderEnhancedMapUI(false);
            applyAcademiaFilters();
            applyDocsFilters();
            if (chartsLoaded) buildCharts();
            return res;
        };
        wrapped._p3Wrapped = true;
        window.setLanguage = wrapped;
    }

    function boot() {
        wrapSetLanguage();
        initMapHooks();
        initSearchAndTables();
        initChartsLazy();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }

    window.Phase3Dossie = {
        refreshMap: () => renderEnhancedMapUI(false),
        refreshFilters: () => {
            applyAcademiaFilters();
            applyDocsFilters();
        },
        ensureCharts: ensureChartsLoaded,
        ensureMap: ensureVectorMapLoaded
    };
})();
