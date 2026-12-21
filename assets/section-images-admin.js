/* ==========================================================================
   Arquivo Silvino Jacques — Gerenciador Dinâmico "Imagens das Seções"
   - Hidrata os 3 retratos full-bleed a partir de public.site_secoes_imagens
   - Mantém fallback automático para ./images/silvino-*-horizontal.jpg
   - Painel Admin com pré-visualização instantânea, dimensão em pixels,
     seletor de foco vertical (object-position), upload WebP HD (até 2560px)
     no bucket 'acervo' (prefixo secoes/) e botão Restaurar Padrão.
   ========================================================================== */
(function () {
    'use strict';

    const SECTION_SLOTS = [
        {
            chave: 'pos_biografia',
            imgId: 'section-img-pos-biografia',
            titulo: '1. Após Breve Biografia',
            legenda: 'Legenda: "O Gaudério da Fronteira"',
            fallback: './images/silvino-biografia-horizontal.jpg'
        },
        {
            chave: 'pos_documentos',
            imgId: 'section-img-pos-documentos',
            titulo: '2. Após Sala de Documentos',
            legenda: 'Legenda: "O Capitão"',
            fallback: './images/silvino-documentos-horizontal.jpg'
        },
        {
            chave: 'pos_glossario',
            imgId: 'section-img-pos-glossario',
            titulo: '3. Após Glossário da Fronteira',
            legenda: 'Legenda: "O Afilhado de Getúlio"',
            fallback: './images/silvino-glossario-horizontal.jpg'
        }
    ];

    const FOCUS_OPTIONS = [
        { value: '50% 0%', label: 'Topo Máximo — Mostrar topo sem corte (50% 0%)' },
        { value: '50% 20%', label: 'Topo — Priorizar chapéu e rosto (50% 20%)' },
        { value: '50% 35%', label: 'Alto-Centro — Recomendado (50% 35%)' },
        { value: '50% 50%', label: 'Centro exato (50% 50%)' },
        { value: '50% 75%', label: 'Base — Priorizar parte inferior (50% 75%)' },
        { value: 'contain|50% 50%', label: 'Exibir imagem inteira (sem corte)' }
    ];

    const state = {
        records: {},
        pendingFiles: {},
        previewUrls: {}
    };

    function getSupabase() {
        if (typeof supabaseClient !== 'undefined' && supabaseClient) return supabaseClient;
        if (typeof window.supabaseClient !== 'undefined' && window.supabaseClient) return window.supabaseClient;
        return null;
    }

    function isAdminActive() {
        return Boolean(window.AppState && typeof window.AppState.checkIsAdmin === 'function' && window.AppState.checkIsAdmin());
    }

    // ------------------------------------------------------------------
    // 1. Conversão WebP de Alta Nitidez (até 2560px, qualidade 0.90)
    // ------------------------------------------------------------------
    function convertToHdWebp(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (ev) => {
                const img = new Image();
                img.onload = () => {
                    let width = img.naturalWidth || img.width;
                    let height = img.naturalHeight || img.height;
                    const MAX_WIDTH = 2560;
                    if (width > MAX_WIDTH) {
                        height = Math.round((height * MAX_WIDTH) / width);
                        width = MAX_WIDTH;
                    }
                    const canvas = document.createElement('canvas');
                    canvas.width = width;
                    canvas.height = height;
                    const ctx = canvas.getContext('2d');
                    ctx.imageSmoothingEnabled = true;
                    ctx.imageSmoothingQuality = 'high';
                    ctx.drawImage(img, 0, 0, width, height);
                    canvas.toBlob(
                        (blob) => {
                            if (blob) resolve({ blob, width, height });
                            else reject(new Error('Falha ao converter imagem para WebP.'));
                        },
                        'image/webp',
                        0.90
                    );
                };
                img.onerror = () => reject(new Error('Arquivo de imagem inválido.'));
                img.src = ev.target.result;
            };
            reader.onerror = () => reject(new Error('Falha ao ler o arquivo selecionado.'));
            reader.readAsDataURL(file);
        });
    }

    function readImageDimensions(objectUrl) {
        return new Promise((resolve) => {
            const img = new Image();
            img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
            img.onerror = () => resolve(null);
            img.src = objectUrl;
        });
    }

    // ------------------------------------------------------------------
    // 2. Aplicação das imagens na página pública (com fallback seguro)
    // ------------------------------------------------------------------
    function applySlotToDom(slot) {
        const imgEl = document.getElementById(slot.imgId);
        if (!imgEl) return;

        const rec = state.records[slot.chave] || {};
        const customUrl = rec.url_imagem && String(rec.url_imagem).trim() ? String(rec.url_imagem).trim() : '';
        const rawFocus = rec.posicao_foco && String(rec.posicao_foco).trim() ? String(rec.posicao_foco).trim() : '50% 35%';
        const isContain = rawFocus.startsWith('contain|');
        const focus = isContain ? rawFocus.slice('contain|'.length) : rawFocus;

        imgEl.classList.toggle('is-contain', isContain);
        imgEl.style.objectPosition = focus;

        imgEl.onerror = () => {
            if (imgEl.getAttribute('src') !== slot.fallback) {
                imgEl.setAttribute('src', slot.fallback);
            }
        };

        const targetSrc = customUrl || slot.fallback;
        if (imgEl.getAttribute('src') !== targetSrc) {
            imgEl.setAttribute('src', targetSrc);
        }
    }

    function applyAllSlotsToDom() {
        SECTION_SLOTS.forEach(applySlotToDom);
    }

    async function fetchSectionImagesConfig() {
        const client = getSupabase();
        if (!client) {
            applyAllSlotsToDom();
            return;
        }
        try {
            const { data, error } = await client
                .from('site_secoes_imagens')
                .select('chave, titulo_secao, url_imagem, posicao_foco, updated_at');

            if (error) throw error;
            if (Array.isArray(data)) {
                data.forEach((row) => {
                    if (row && row.chave) {
                        state.records[row.chave] = row;
                    }
                });
            }
        } catch (err) {
            console.warn('Usando imagens locais de fallback nas seções:', err && err.message ? err.message : err);
        }
        applyAllSlotsToDom();
    }

    // ------------------------------------------------------------------
    // 3. Renderização e lógica do Modal Admin "Imagens das Seções"
    // ------------------------------------------------------------------
    function revokePreview(chave) {
        if (state.previewUrls[chave]) {
            URL.revokeObjectURL(state.previewUrls[chave]);
            delete state.previewUrls[chave];
        }
    }

    function renderModalCards() {
        const container = document.getElementById('section-images-cards');
        if (!container) return;

        container.innerHTML = SECTION_SLOTS.map((slot) => {
            const rec = state.records[slot.chave] || {};
            const hasCustom = Boolean(rec.url_imagem && String(rec.url_imagem).trim());
            const activeSrc = state.previewUrls[slot.chave] || (hasCustom ? rec.url_imagem : slot.fallback);
            const rawFocus = rec.posicao_foco || '50% 35%';
            const isContain = rawFocus.startsWith('contain|');
            const activeFocus = isContain ? rawFocus.slice('contain|'.length) : rawFocus;

            const optionsHtml = FOCUS_OPTIONS.map((opt) => {
                const selected = opt.value === rawFocus ? 'selected' : '';
                return `<option value="${opt.value}" ${selected}>${opt.label}</option>`;
            }).join('');

            return `
                <div id="sec-img-card-${slot.chave}" class="bg-[#FDFBF7] border border-[#E6DABB] border-t-4 border-t-[#5C1B1B] p-5 shadow-md flex flex-col gap-4">
                    <div class="flex flex-wrap items-start justify-between gap-2 border-b border-[#E6DABB] pb-3">
                        <div>
                            <h4 class="font-display font-black text-lg text-[#1A1A1A] leading-tight">${slot.titulo}</h4>
                            <p class="text-xs italic text-[#5C1B1B] font-body mt-0.5">${slot.legenda}</p>
                        </div>
                        <span id="sec-img-badge-${slot.chave}" class="px-2.5 py-1 text-[10px] font-black uppercase tracking-widest rounded-sm ${hasCustom ? 'bg-[#5C1B1B] text-[#F4ECD8]' : 'bg-[#EFE6D0] text-[#6B5E4F] border border-[#C5A059]/40'}">
                            ${hasCustom ? 'Personalizada (Supabase)' : 'Padrão Local'}
                        </span>
                    </div>

                    <!-- Pré-visualização com proporção 16:10 e filtro idêntico à seção -->
                    <div class="relative w-full h-44 sm:h-52 bg-[#1A1A1A] border border-[#C5A059]/40 overflow-hidden rounded-sm">
                        <img id="sec-img-preview-${slot.chave}"
                             src="${activeSrc}"
                             alt="Pré-visualização ${slot.titulo}"
                             style="object-position: ${activeFocus};"
                             onerror="this.src='${slot.fallback}'"
                             class="w-full h-full ${isContain ? 'object-contain' : 'object-cover'} grayscale sepia-[0.2] transition-all duration-300">
                        <div class="absolute bottom-0 inset-x-0 bg-black/65 backdrop-blur-sm py-2 px-3 text-center border-t border-[#C5A059]/25">
                            <span class="text-[10px] font-display italic tracking-[0.18em] uppercase text-[#C5A059]">${slot.legenda.replace('Legenda: ', '')}</span>
                        </div>
                    </div>

                    <div class="text-[11px] text-gray-600 flex flex-wrap items-center justify-between gap-2">
                        <span>Ideal: <strong>2560 × 1600 px</strong> ou <strong>2560 × 1440 px</strong></span>
                        <span id="sec-img-dims-${slot.chave}" class="font-bold text-[#5C1B1B]"></span>
                    </div>

                    <div class="grid sm:grid-cols-2 gap-3">
                        <div>
                            <label for="sec-img-file-${slot.chave}" class="block text-[10px] font-black uppercase tracking-widest text-gray-700 mb-1">Nova Imagem (JPG, PNG, WebP)</label>
                            <input type="file"
                                   id="sec-img-file-${slot.chave}"
                                   accept="image/jpeg,image/png,image/webp"
                                   data-slot-file="${slot.chave}"
                                   class="block w-full text-xs text-gray-700 file:mr-3 file:py-2 file:px-3 file:border-0 file:text-[10px] file:font-black file:uppercase file:tracking-wider file:bg-[#5C1B1B] file:text-white hover:file:bg-black cursor-pointer bg-white border border-[#E6DABB] p-1">
                        </div>
                        <div>
                            <label for="sec-img-focus-${slot.chave}" class="block text-[10px] font-black uppercase tracking-widest text-gray-700 mb-1">Enquadramento Vertical</label>
                            <select id="sec-img-focus-${slot.chave}"
                                    data-slot-focus="${slot.chave}"
                                    class="w-full min-h-[38px] bg-white border border-[#E6DABB] px-3 py-2 text-xs font-bold text-[#1A1A1A] focus:border-[#5C1B1B] outline-none">
                                ${optionsHtml}
                            </select>
                        </div>
                    </div>

                    <div class="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E6DABB]">
                        <span id="sec-img-status-${slot.chave}" class="text-xs font-bold text-[#5C1B1B]" role="status" aria-live="polite"></span>
                        <div class="flex flex-wrap items-center gap-2 ml-auto">
                            <button type="button"
                                    data-slot-reset="${slot.chave}"
                                    class="px-3 py-2 text-[10px] font-black uppercase tracking-widest border border-gray-300 text-gray-600 hover:border-[#5C1B1B] hover:text-[#5C1B1B] transition-colors">
                                Restaurar Padrão
                            </button>
                            <button type="button"
                                    id="sec-img-save-${slot.chave}"
                                    data-slot-save="${slot.chave}"
                                    class="px-4 py-2 text-[10px] font-black uppercase tracking-widest bg-[#5C1B1B] text-white hover:bg-black transition-colors shadow-sm">
                                Salvar Imagem
                            </button>
                        </div>
                    </div>
                </div>
            `;
        }).join('');

        wireCardEvents();
    }

    function wireCardEvents() {
        document.querySelectorAll('[data-slot-file]').forEach((input) => {
            input.addEventListener('change', async () => {
                const chave = input.getAttribute('data-slot-file');
                const file = input.files && input.files[0];
                const previewImg = document.getElementById(`sec-img-preview-${chave}`);
                const dimsEl = document.getElementById(`sec-img-dims-${chave}`);
                const statusEl = document.getElementById(`sec-img-status-${chave}`);

                revokePreview(chave);
                delete state.pendingFiles[chave];

                if (!file) {
                    if (dimsEl) dimsEl.textContent = '';
                    return;
                }

                const objUrl = URL.createObjectURL(file);
                state.previewUrls[chave] = objUrl;
                state.pendingFiles[chave] = file;

                if (previewImg) previewImg.src = objUrl;
                if (statusEl) statusEl.textContent = 'Pré-visualização pronta — clique em Salvar Imagem.';

                const dims = await readImageDimensions(objUrl);
                if (dims && dimsEl) {
                    dimsEl.textContent = `Arquivo selecionado: ${dims.width} × ${dims.height} px`;
                }
            });
        });

        document.querySelectorAll('[data-slot-focus]').forEach((sel) => {
            sel.addEventListener('change', () => {
                const chave = sel.getAttribute('data-slot-focus');
                const previewImg = document.getElementById(`sec-img-preview-${chave}`);
                if (previewImg) {
                    const isContain = sel.value.startsWith('contain|');
                    const pos = isContain ? sel.value.slice('contain|'.length) : sel.value;
                    previewImg.classList.toggle('object-contain', isContain);
                    previewImg.classList.toggle('object-cover', !isContain);
                    previewImg.style.objectPosition = pos;
                }
            });
        });

        document.querySelectorAll('[data-slot-save]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const chave = btn.getAttribute('data-slot-save');
                handleSaveSlot(chave);
            });
        });

        document.querySelectorAll('[data-slot-reset]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const chave = btn.getAttribute('data-slot-reset');
                handleResetSlot(chave);
            });
        });
    }

    async function handleSaveSlot(chave) {
        const client = getSupabase();
        const slot = SECTION_SLOTS.find((s) => s.chave === chave);
        const saveBtn = document.getElementById(`sec-img-save-${chave}`);
        const statusEl = document.getElementById(`sec-img-status-${chave}`);
        const focusEl = document.getElementById(`sec-img-focus-${chave}`);
        const badgeEl = document.getElementById(`sec-img-badge-${chave}`);

        if (!client || !slot) return;

        const focusValue = focusEl ? focusEl.value : '50% 35%';
        const pendingFile = state.pendingFiles[chave];
        const existingRec = state.records[chave] || {};
        let finalUrl = existingRec.url_imagem || null;

        if (saveBtn) saveBtn.disabled = true;

        try {
            if (pendingFile) {
                if (statusEl) statusEl.textContent = 'Otimizando imagem em alta definição (WebP)...';
                const { blob, width, height } = await convertToHdWebp(pendingFile);

                const filePath = `secoes/${chave}_${Date.now()}.webp`;
                if (statusEl) statusEl.textContent = `Enviando ao acervo (${width}×${height} px)...`;

                const { error: upErr } = await client.storage
                    .from('acervo')
                    .upload(filePath, blob, {
                        contentType: 'image/webp',
                        cacheControl: '3600',
                        upsert: false
                    });

                if (upErr) throw upErr;

                const { data: pubData } = client.storage.from('acervo').getPublicUrl(filePath);
                finalUrl = pubData && pubData.publicUrl ? pubData.publicUrl : null;
            }

            if (statusEl) statusEl.textContent = 'Gravando configuração...';

            const payload = {
                chave: slot.chave,
                titulo_secao: `${slot.titulo.replace(/^\d+\.\s*/, '')} — ${slot.legenda.replace('Legenda: ', '').replace(/"/g, '')}`,
                url_imagem: finalUrl,
                posicao_foco: focusValue,
                updated_at: new Date().toISOString()
            };

            const { error: dbErr } = await client
                .from('site_secoes_imagens')
                .upsert(payload, { onConflict: 'chave' });

            if (dbErr) throw dbErr;

            state.records[chave] = payload;
            delete state.pendingFiles[chave];
            revokePreview(chave);

            applySlotToDom(slot);

            if (badgeEl) {
                const hasCustom = Boolean(finalUrl);
                badgeEl.textContent = hasCustom ? 'Personalizada (Supabase)' : 'Padrão Local';
                badgeEl.className = `px-2.5 py-1 text-[10px] font-black uppercase tracking-widest rounded-sm ${hasCustom ? 'bg-[#5C1B1B] text-[#F4ECD8]' : 'bg-[#EFE6D0] text-[#6B5E4F] border border-[#C5A059]/40'}`;
            }

            if (statusEl) statusEl.textContent = '✓ Salvo e atualizado na página!';
        } catch (err) {
            console.error('Erro ao salvar imagem da seção:', err);
            if (statusEl) {
                statusEl.textContent = 'Erro: ' + (err && err.message ? err.message : 'Verifique sua sessão de Admin.');
            }
        } finally {
            if (saveBtn) saveBtn.disabled = false;
        }
    }

    async function handleResetSlot(chave) {
        const client = getSupabase();
        const slot = SECTION_SLOTS.find((s) => s.chave === chave);
        const statusEl = document.getElementById(`sec-img-status-${chave}`);
        if (!client || !slot) return;

        if (!window.confirm('Restaurar a imagem local original desta seção?')) return;

        try {
            if (statusEl) statusEl.textContent = 'Restaurando imagem padrão...';

            const payload = {
                chave: slot.chave,
                titulo_secao: `${slot.titulo.replace(/^\d+\.\s*/, '')} — ${slot.legenda.replace('Legenda: ', '').replace(/"/g, '')}`,
                url_imagem: null,
                posicao_foco: '50% 35%',
                updated_at: new Date().toISOString()
            };

            const { error } = await client
                .from('site_secoes_imagens')
                .upsert(payload, { onConflict: 'chave' });

            if (error) throw error;

            state.records[chave] = payload;
            delete state.pendingFiles[chave];
            revokePreview(chave);

            applySlotToDom(slot);
            renderModalCards();

            const refreshedStatus = document.getElementById(`sec-img-status-${chave}`);
            if (refreshedStatus) refreshedStatus.textContent = '✓ Imagem local original restaurada.';
        } catch (err) {
            console.error('Erro ao restaurar imagem padrão:', err);
            if (statusEl) {
                statusEl.textContent = 'Erro: ' + (err && err.message ? err.message : 'Verifique sua sessão de Admin.');
            }
        }
    }

    // ------------------------------------------------------------------
    // 4. Abertura / Fechamento do Modal Admin
    // ------------------------------------------------------------------
    window.openSectionImagesModal = function (focusChave) {
        const modal = document.getElementById('section-images-modal');
        if (!modal) return;

        renderModalCards();
        modal.classList.remove('hidden');
        modal.classList.add('flex');

        if (focusChave) {
            window.setTimeout(() => {
                const targetCard = document.getElementById(`sec-img-card-${focusChave}`);
                if (targetCard) {
                    targetCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                }
            }, 80);
        }
    };

    window.closeSectionImagesModal = function () {
        const modal = document.getElementById('section-images-modal');
        if (!modal) return;
        SECTION_SLOTS.forEach((s) => {
            delete state.pendingFiles[s.chave];
            revokePreview(s.chave);
        });
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    };

    function syncFloatingAdminButton() {
        const fab = document.getElementById('admin-section-images-fab');
        if (fab) {
            fab.classList.toggle('hidden', !isAdminActive());
        }
    }

    function boot() {
        fetchSectionImagesConfig();
        syncFloatingAdminButton();

        window.addEventListener('adminStateChanged', () => {
            syncFloatingAdminButton();
            if (typeof window.checkAdminUI === 'function') {
                window.checkAdminUI();
            }
        });

        document.addEventListener('keydown', (ev) => {
            if (ev.key === 'Escape') {
                const modal = document.getElementById('section-images-modal');
                if (modal && !modal.classList.contains('hidden')) {
                    window.closeSectionImagesModal();
                }
            }
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})();
