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
    // 1. Dicionário de Coordenadas dos 27 marcos reais (caminhos_historia)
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

    const REGION_SHORT_LABELS = {
        todas: () => t('map_vector.all_regions', 'Todas'),
        RS: () => 'RS',
        SC: () => 'SC',
        Argentina: () => 'Argentina',
        Paraguai: () => (getLang() === 'en' ? 'Paraguay' : (getLang() === 'es' ? 'Paraguay' : 'Paraguai')),
        MS: () => 'MS',
        SP: () => 'SP'
    };

    const mapState = {
        region: 'todas',
        selectedId: null,
        mobileTab: 'map',
        map: null,
        layerGroup: null,
        markersById: {},
        geoLoaded: false,
        loading: false,
        ready: false
    };

    const CLUSTER_RADIUS_PX = 34;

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

    function computeTargetZoomForPoint(point, allWithCoords) {
        if (!point || !Array.isArray(point.coords)) return 7;
        let minDistSq = Infinity;
        allWithCoords.forEach((other) => {
            if (other.id === point.id || !Array.isArray(other.coords)) return;
            const dLat = point.coords[0] - other.coords[0];
            const dLng = point.coords[1] - other.coords[1];
            const dSq = dLat * dLat + dLng * dLng;
            if (dSq < minDistSq) minDistSq = dSq;
        });
        // Pares muito próximos (ex.: Posadas/Encarnación, São Borja/Santo Tomé, Bonito/Fazenda Aurora)
        if (minDistSq < 0.015) return 10;
        if (minDistSq < 0.06) return 9;
        if (minDistSq < 0.2) return 8;
        return 7;
    }

    function computeClusters(points, map) {
        const zoom = map.getZoom();
        // Em zoom alto (>= 9), nunca agrupa para garantir acesso direto a cada marco
        if (zoom >= 9 || points.length <= 1) {
            return points.map((p) => ({ points: [p], latlng: p.coords }));
        }

        const projected = points.map((p) => ({
            point: p,
            px: map.latLngToContainerPoint(p.coords)
        }));

        const visited = new Set();
        const groups = [];

        for (let i = 0; i < projected.length; i += 1) {
            if (visited.has(i)) continue;
            visited.add(i);
            const seed = projected[i];
            const members = [seed];

            for (let j = i + 1; j < projected.length; j += 1) {
                if (visited.has(j)) continue;
                const candidate = projected[j];
                const dx = seed.px.x - candidate.px.x;
                const dy = seed.px.y - candidate.px.y;
                if (Math.hypot(dx, dy) <= CLUSTER_RADIUS_PX) {
                    visited.add(j);
                    members.push(candidate);
                }
            }

            const avgLat = members.reduce((sum, m) => sum + m.point.coords[0], 0) / members.length;
            const avgLng = members.reduce((sum, m) => sum + m.point.coords[1], 0) / members.length;
            groups.push({
                points: members.map((m) => m.point).sort((a, b) => a.ordem - b.ordem),
                latlng: members.length === 1 ? members[0].point.coords : [avgLat, avgLng]
            });
        }

        return groups;
    }

    function applyVisualSeparationOffsets(singleItems, map) {
        // Micro-deslocamento determinístico apenas visual quando pontos estão colados em zoom alto
        if (map.getZoom() < 9 || singleItems.length <= 1) return singleItems;
        const minPx = 28;
        const adjusted = singleItems.map((item) => {
            const px = map.latLngToContainerPoint(item.latlng);
            return { ...item, displayPx: { x: px.x, y: px.y }, shifted: false };
        });

        for (let i = 0; i < adjusted.length; i += 1) {
            for (let j = i + 1; j < adjusted.length; j += 1) {
                const a = adjusted[i];
                const b = adjusted[j];
                const dx = b.displayPx.x - a.displayPx.x;
                const dy = b.displayPx.y - a.displayPx.y;
                const dist = Math.hypot(dx, dy);
                if (dist < minPx) {
                    const angle = dist > 0.5 ? Math.atan2(dy, dx) : (j * 2.1);
                    const push = (minPx - dist) / 2 + 2;
                    a.displayPx.x -= Math.cos(angle) * push;
                    a.displayPx.y -= Math.sin(angle) * push;
                    b.displayPx.x += Math.cos(angle) * push;
                    b.displayPx.y += Math.sin(angle) * push;
                    a.shifted = true;
                    b.shifted = true;
                }
            }
        }

        return adjusted.map((item) => {
            if (!item.shifted) return item;
            const ll = map.containerPointToLatLng(window.L.point(item.displayPx.x, item.displayPx.y));
            return { ...item, latlng: [ll.lat, ll.lng] };
        });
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
                    maxZoom: 11,
                    scrollWheelZoom: false,
                    attributionControl: true
                });

                mapState.map.attributionControl.setPrefix(false);
                mapState.map.attributionControl.addAttribution(
                    t('map_vector.attribution', 'Fronteiras: Natural Earth 50m (domínio público)')
                );

                mapState.layerGroup = L.layerGroup().addTo(mapState.map);
                mapState.ready = true;

                mapState.map.on('zoomend', () => {
                    updateMapLayers(false);
                });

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

    function fitMapToPoints(points, maxZoomOverride) {
        if (!mapState.map || typeof window.L === 'undefined') return;
        const coords = points.filter((p) => Array.isArray(p.coords)).map((p) => p.coords);
        if (!coords.length) return;
        if (coords.length === 1) {
            mapState.map.flyTo(coords[0], 7, { animate: !isReducedMotion(), duration: 0.65 });
            return;
        }
        const bounds = window.L.latLngBounds(coords);
        mapState.map.flyToBounds(bounds, {
            padding: [40, 40],
            maxZoom: maxZoomOverride || 8,
            animate: !isReducedMotion(),
            duration: 0.7
        });
    }

    function updateMapLayers(shouldFit) {
        const allPoints = getMapPointsNormalized();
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

        // Camada 1: Rota de contexto (suave, reduzindo poluição visual)
        if (withCoords.length > 1) {
            L.polyline(withCoords.map((p) => p.coords), {
                color: '#8B7E66',
                weight: 1.5,
                opacity: mapState.region === 'todas' ? 0.3 : 0.45,
                interactive: false
            }).addTo(mapState.layerGroup);
        }

        // Camada 2: Trecho cronológico ativo (N-1 -> N -> N+1) em bordô
        const allWithCoords = allPoints.filter((p) => Array.isArray(p.coords));
        const activeIdx = allWithCoords.findIndex((p) => p.id === mapState.selectedId);
        if (activeIdx !== -1) {
            const activeCoords = [];
            if (activeIdx > 0) activeCoords.push(allWithCoords[activeIdx - 1].coords);
            activeCoords.push(allWithCoords[activeIdx].coords);
            if (activeIdx < allWithCoords.length - 1) activeCoords.push(allWithCoords[activeIdx + 1].coords);

            if (activeCoords.length > 1) {
                L.polyline(activeCoords, {
                    color: '#5C1B1B',
                    weight: 2.8,
                    dashArray: '6 5',
                    opacity: 0.94,
                    interactive: false
                }).addTo(mapState.layerGroup);
            }
        }

        // Camada 3: Clusterização inteligente dependente do zoom
        const rawGroups = computeClusters(withCoords, mapState.map);
        const singles = applyVisualSeparationOffsets(rawGroups.filter((g) => g.points.length === 1), mapState.map);
        const clusters = rawGroups.filter((g) => g.points.length > 1);
        const clusterHint = t('map_vector.cluster_tooltip_hint', 'Clique para aproximar');

        clusters.forEach((group) => {
            const containsSelected = group.points.some((p) => p.id === mapState.selectedId);
            const size = group.points.length >= 6 ? 36 : 30;
            const icon = L.divIcon({
                className: 'p3-leaflet-icon',
                html: `<div class="p3-cluster-pin${containsSelected ? ' has-selected' : ''}" style="width:${size}px;height:${size}px;">${group.points.length}</div>`,
                iconSize: [size, size],
                iconAnchor: [size / 2, size / 2]
            });

            const previewNames = group.points.slice(0, 4).map((p) => `#${p.ordem} ${escapeHtml(p.title)}`).join(', ');
            const more = group.points.length > 4 ? ` (+${group.points.length - 4})` : '';
            const marker = L.marker(group.latlng, {
                icon,
                zIndexOffset: containsSelected ? 500 : 120,
                keyboard: true
            });

            marker.bindTooltip(
                `<strong>${group.points.length} ${escapeHtml(t('map_vector.stop_plural', 'marcos'))}:</strong> ${previewNames}${more}<br><span style="color:#5C1B1B;font-size:10px;font-weight:700;">${escapeHtml(clusterHint)}</span>`,
                { direction: 'top', offset: [0, -(size / 2 + 2)], className: 'p3-map-tooltip' }
            );

            marker.on('click', () => {
                const bounds = L.latLngBounds(group.points.map((p) => p.coords));
                const nextZoom = Math.min(11, Math.max(mapState.map.getZoom() + 2, 8));
                mapState.map.flyToBounds(bounds, {
                    padding: [56, 56],
                    maxZoom: nextZoom,
                    animate: !isReducedMotion(),
                    duration: 0.65
                });
            });

            marker.addTo(mapState.layerGroup);
        });

        singles.forEach((group) => {
            const p = group.points[0];
            const isSel = p.id === mapState.selectedId;
            const size = isSel ? 32 : 24;
            const badgeNum = p.ordem < 999 ? p.ordem : '•';
            const icon = L.divIcon({
                className: 'p3-leaflet-icon',
                html: `<div class="p3-pin${isSel ? ' is-selected' : ''}">${badgeNum}</div>`,
                iconSize: [size, size],
                iconAnchor: [size / 2, size / 2]
            });

            const marker = L.marker(group.latlng, {
                icon,
                zIndexOffset: isSel ? 900 : 200,
                keyboard: true
            });

            const regionShort = REGION_SHORT_LABELS[p.canonicalRegion] ? REGION_SHORT_LABELS[p.canonicalRegion]() : (p.regionLabel || p.canonicalRegion);
            marker.bindTooltip(
                `<strong>#${p.ordem} · ${escapeHtml(p.title)}</strong> <span style="color:#6B5E4F;">(${escapeHtml(regionShort)})</span>`,
                { direction: 'top', offset: [0, -(size / 2 + 4)], className: 'p3-map-tooltip' }
            );

            marker.on('click', () => {
                selectMapPoint(p.id, false, true);
            });

            marker.addTo(mapState.layerGroup);
            mapState.markersById[p.id] = marker;
        });

        if (shouldFit) {
            fitMapToPoints(withCoords, mapState.region === 'todas' ? 6 : 8);
        }
    }

    function renderEnhancedMapUI(shouldFit) {
        const categoriesContainer = document.getElementById('map-categories');
        const pointsList = document.getElementById('map-points-list');
        const mobileStrip = document.getElementById('map-mobile-strip');
        if (!categoriesContainer || !pointsList) return;

        const regions = ['todas', 'RS', 'SC', 'Argentina', 'Paraguai', 'MS', 'SP'];
        const allPoints = getMapPointsNormalized();

        categoriesContainer.innerHTML = regions.map((r) => {
            const count = r === 'todas'
                ? allPoints.length
                : allPoints.filter((p) => normalizeText(p.canonicalRegion) === normalizeText(r)).length;
            const isActive = mapState.region === r;
            const label = REGION_SHORT_LABELS[r] ? REGION_SHORT_LABELS[r]() : r;
            return `
                <button type="button" onclick="window.setMapRegion('${r}')" aria-pressed="${isActive}" class="p3-region-chip" title="${escapeHtml(REGION_LABELS[r] ? REGION_LABELS[r]() : r)}">
                    <span>${escapeHtml(label)}</span>
                    <span class="p3-region-count">${count}</span>
                </button>
            `;
        }).join('');

        const filtered = getFilteredMapPoints();
        if (!filtered.length) {
            const emptyHtml = `<div class="p-5 text-gray-500 italic font-serif text-sm">${escapeHtml(t('map_vector.empty', 'Nenhum registro público nesta região ainda.'))}</div>`;
            pointsList.innerHTML = emptyHtml;
            if (mobileStrip) mobileStrip.innerHTML = '';
            updateMapLayers(false);
            return;
        }

        if (!mapState.selectedId || !filtered.some((p) => p.id === mapState.selectedId)) {
            mapState.selectedId = filtered[0].id;
        }

        if (mobileStrip) {
            mobileStrip.innerHTML = filtered.map((pt) => {
                const isSel = pt.id === mapState.selectedId;
                return `
                    <button type="button" data-map-strip="${escapeHtml(pt.id)}" onclick="window.setMapPoint('${escapeHtml(pt.id)}')" class="p3-strip-pill${isSel ? ' is-selected' : ''}">
                        <span class="p3-strip-pill-num">${pt.ordem < 999 ? pt.ordem : '•'}</span>
                        <span>${escapeHtml(pt.title)}</span>
                    </button>
                `;
            }).join('');
        }

        pointsList.innerHTML = filtered.map((pt) => {
            const isSel = pt.id === mapState.selectedId;
            const crudPayload = escapeHtml(JSON.stringify({
                id: pt.id,
                local: pt.rawLocal || pt.title,
                descricao: pt.description,
                regiao: pt.canonicalRegion,
                ordem: pt.ordem
            }));
            return `
                <div class="p3-map-point-card">
                    <button type="button" data-map-item="${escapeHtml(pt.id)}" onclick="window.setMapPointFromList('${escapeHtml(pt.id)}')" class="p3-map-point-btn ${isSel ? 'is-selected' : ''} w-full text-left flex items-center gap-3">
                        <span class="p3-map-order-badge">${pt.ordem < 999 ? pt.ordem : '•'}</span>
                        <span class="min-w-0 flex-1">
                            <span class="block font-display font-black text-sm uppercase text-black leading-tight truncate">${escapeHtml(pt.title)}</span>
                            <span class="block text-[9.5px] font-bold tracking-widest text-[#8B7E66] uppercase mt-0.5">${escapeHtml(pt.regionLabel || pt.canonicalRegion)}${pt.coords ? '' : ' · (sem pin)'}</span>
                        </span>
                    </button>
                    <div class="admin-only hidden px-3 pb-2.5 flex gap-2 border-t border-gray-100 pt-2">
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
        const all = getMapPointsNormalized();
        const idx = all.findIndex((p) => p.id === String(id));
        const pt = idx !== -1 ? all[idx] : all[0];
        const detail = document.getElementById('map-point-detail');
        if (!pt || !detail) return;

        const total = all.length;
        const step = idx !== -1 ? idx + 1 : 1;
        const pct = total > 0 ? Math.round((step / total) * 100) : 0;
        const prevPt = idx > 0 ? all[idx - 1] : null;
        const nextPt = idx !== -1 && idx < total - 1 ? all[idx + 1] : null;

        const prevLabel = t('map_vector.prev_btn', 'Marco anterior');
        const nextLabel = t('map_vector.next_btn', 'Próximo marco');
        const ofLabel = t('map_vector.of_label', 'de');
        const journeyLabel = t('map_vector.journey_label', 'Jornada cronológica');

        detail.innerHTML = `
            <span class="p3-detail-watermark" aria-hidden="true">SJ</span>
            <div class="p3-detail-badge">#${pt.ordem} · ${escapeHtml(pt.regionLabel || pt.canonicalRegion)}</div>
            <h3 class="p3-detail-title">${escapeHtml(pt.title)}</h3>
            <div class="p3-detail-divider" aria-hidden="true"></div>
            <p class="p3-detail-desc">"${escapeHtml(pt.description)}"</p>
            <div class="p3-journey-wrap">
                <div class="p3-journey-meta">
                    <span>${escapeHtml(journeyLabel)}</span>
                    <span class="p3-journey-counter">${step} ${escapeHtml(ofLabel)} ${total}</span>
                </div>
                <div class="p3-journey-track" aria-hidden="true">
                    <div class="p3-journey-fill" style="width:${pct}%"></div>
                </div>
                <div class="p3-journey-nav">
                    <button type="button" class="p3-journey-btn" ${prevPt ? `onclick="window.stepMapPoint(-1)"` : 'disabled'} aria-label="${escapeHtml(prevLabel)}">← ${escapeHtml(prevLabel)}</button>
                    <button type="button" class="p3-journey-btn" ${nextPt ? `onclick="window.stepMapPoint(1)"` : 'disabled'} aria-label="${escapeHtml(nextLabel)}">${escapeHtml(nextLabel)} →</button>
                </div>
            </div>
        `;
    }

    function setMapMobileTab(tab) {
        const next = tab === 'list' ? 'list' : 'map';
        mapState.mobileTab = next;
        const exp = document.getElementById('p3-map-experience');
        if (exp) exp.setAttribute('data-mobile-tab', next);

        document.querySelectorAll('[data-map-mobile-tab]').forEach((btn) => {
            const isAct = btn.getAttribute('data-map-mobile-tab') === next;
            btn.setAttribute('aria-selected', String(isAct));
        });

        if (next === 'map' && mapState.map) {
            window.setTimeout(() => {
                if (mapState.map) mapState.map.invalidateSize();
            }, 60);
        }
    }

    function selectMapPoint(id, panMap, scrollList) {
        const all = getMapPointsNormalized();
        const pt = all.find((p) => p.id === String(id));
        if (!pt) return;

        mapState.selectedId = pt.id;

        // Se estiver filtrado em outra região e o usuário navegou cronologicamente, sincroniza a região
        let regionChanged = false;
        if (mapState.region !== 'todas' && normalizeText(pt.canonicalRegion) !== normalizeText(mapState.region)) {
            mapState.region = pt.canonicalRegion;
            regionChanged = true;
        }

        if (regionChanged) {
            renderEnhancedMapUI(false);
        } else {
            renderMapDetail(mapState.selectedId);
            document.querySelectorAll('[data-map-item]').forEach((btn) => {
                const match = btn.getAttribute('data-map-item') === mapState.selectedId;
                btn.classList.toggle('is-selected', match);
                if (match && scrollList) {
                    btn.scrollIntoView({ behavior: isReducedMotion() ? 'auto' : 'smooth', block: 'nearest' });
                }
            });
            document.querySelectorAll('[data-map-strip]').forEach((pill) => {
                const match = pill.getAttribute('data-map-strip') === mapState.selectedId;
                pill.classList.toggle('is-selected', match);
                if (match) {
                    pill.scrollIntoView({ behavior: isReducedMotion() ? 'auto' : 'smooth', inline: 'center', block: 'nearest' });
                }
            });
            updateMapLayers(false);
        }

        if (pt.coords && mapState.map && panMap) {
            const allWithCoords = all.filter((p) => Array.isArray(p.coords));
            const targetZoom = Math.max(mapState.map.getZoom(), computeTargetZoomForPoint(pt, allWithCoords));
            mapState.map.flyTo(pt.coords, Math.min(11, targetZoom), {
                animate: !isReducedMotion(),
                duration: 0.7
            });
        }
    }

    function stepMapPoint(delta) {
        const all = getMapPointsNormalized();
        if (!all.length) return;
        const idx = all.findIndex((p) => p.id === String(mapState.selectedId));
        const nextIdx = Math.max(0, Math.min(all.length - 1, (idx === -1 ? 0 : idx) + delta));
        if (nextIdx === idx) return;
        selectMapPoint(all[nextIdx].id, true, true);
    }

    function initMapHooks() {
        window.renderMap = () => renderEnhancedMapUI(false);
        window.setMapRegion = (r) => {
            mapState.region = r || 'todas';
            mapState.selectedId = null;
            renderEnhancedMapUI(true);
        };
        window.setMapPoint = (id) => selectMapPoint(id, true, false);
        window.setMapPointFromList = (id) => {
            if (window.innerWidth < 1024 && mapState.mobileTab === 'list') {
                setMapMobileTab('map');
            }
            selectMapPoint(id, true, true);
        };
        window.stepMapPoint = stepMapPoint;
        window.setMapMobileTab = setMapMobileTab;
        window.p3FitFullRoute = () => {
            mapState.region = 'todas';
            if (window.innerWidth < 1024 && mapState.mobileTab === 'list') {
                setMapMobileTab('map');
            }
            renderEnhancedMapUI(true);
        };

        const detailEl = document.getElementById('map-point-detail');
        if (detailEl) {
            detailEl.addEventListener('keydown', (ev) => {
                if (ev.key === 'ArrowLeft') {
                    ev.preventDefault();
                    stepMapPoint(-1);
                } else if (ev.key === 'ArrowRight') {
                    ev.preventDefault();
                    stepMapPoint(1);
                }
            });
        }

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
            return res;
        };
        wrapped._p3Wrapped = true;
        window.setLanguage = wrapped;
    }

    function boot() {
        wrapSetLanguage();
        initMapHooks();
        initSearchAndTables();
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
        ensureMap: ensureVectorMapLoaded
    };
})();
