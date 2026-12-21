/* ==========================================================================
   Arquivo Silvino Jacques — Fase 2: Orquestrador de Motion & Microinterações
   - GSAP + ScrollTrigger sob demanda (fallback automático em IntersectionObserver)
   - Parallax fallback para navegadores sem CSS Scroll-Driven Animations
   - Entradas escalonadas para seções e cartões hidratados pelo Supabase
   - Transições suaves de modais e troca de artigos em Pesquisa & Academia
   - Lazy-load da vitrine 3D (assets/relic-3d.js)
   - Respeito estrito a prefers-reduced-motion
   ========================================================================== */
(function () {
    'use strict';

    const reducedMotionQuery = window.matchMedia
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : { matches: false, addEventListener: null, removeEventListener: null };

    const isReducedMotion = () => Boolean(reducedMotionQuery && reducedMotionQuery.matches);
    const hasNativeScrollTimeline = () =>
        Boolean(
            window.CSS &&
            typeof window.CSS.supports === 'function' &&
            window.CSS.supports('(animation-timeline: view()) and (animation-range: entry)')
        );

    const GSAP_CORE_URL = 'https://cdn.jsdelivr.net/npm/gsap@3.12.7/dist/gsap.min.js';
    const GSAP_ST_URL = 'https://cdn.jsdelivr.net/npm/gsap@3.12.7/dist/ScrollTrigger.min.js';

    const STAGGER_CONTAINERS = [
        { id: 'timeline-container', itemSelector: ':scope > div' },
        { id: 'docs-container', itemSelector: ':scope > div' },
        { id: 'characters-container', itemSelector: ':scope > div' },
        { id: 'gallery-container', itemSelector: ':scope > div' },
        { id: 'academic-list', itemSelector: ':scope > button' }
    ];

    let gsapReady = false;
    let gsapLoadingPromise = null;
    let relicLoaded = false;
    let relicLoading = false;
    let relicInstance = null;

    // ------------------------------------------------------------------
    // Utilitário para carregar scripts externos (CSP já permite jsdelivr)
    // ------------------------------------------------------------------
    function loadScript(src) {
        return new Promise((resolve, reject) => {
            const existing = document.querySelector(`script[data-p2-src="${src}"]`);
            if (existing) {
                if (existing.dataset.p2Loaded === 'true') {
                    resolve();
                } else {
                    existing.addEventListener('load', () => resolve(), { once: true });
                    existing.addEventListener('error', () => reject(new Error(`Failed to load ${src}`)), { once: true });
                }
                return;
            }
            const script = document.createElement('script');
            script.src = src;
            script.async = true;
            script.defer = true;
            script.crossOrigin = 'anonymous';
            script.dataset.p2Src = src;
            script.addEventListener('load', () => {
                script.dataset.p2Loaded = 'true';
                resolve();
            }, { once: true });
            script.addEventListener('error', () => reject(new Error(`Failed to load ${src}`)), { once: true });
            document.head.appendChild(script);
        });
    }

    function ensureGsap() {
        if (gsapReady) return Promise.resolve(true);
        if (isReducedMotion()) return Promise.resolve(false);
        if (gsapLoadingPromise) return gsapLoadingPromise;

        gsapLoadingPromise = loadScript(GSAP_CORE_URL)
            .then(() => loadScript(GSAP_ST_URL))
            .then(() => {
                if (window.gsap && window.ScrollTrigger) {
                    window.gsap.registerPlugin(window.ScrollTrigger);
                    gsapReady = true;
                    return true;
                }
                return false;
            })
            .catch(() => false);

        return gsapLoadingPromise;
    }

    // ------------------------------------------------------------------
    // 1. Visibilidade imediata do LCP (Capa) e modo reduced-motion
    // ------------------------------------------------------------------
    function revealHeroImmediately() {
        const hero = document.getElementById('home');
        if (!hero) return;
        hero.classList.add('is-visible');
        hero.querySelectorAll('.reveal-item').forEach((el) => {
            el.classList.add('is-visible');
        });
    }

    function revealAllImmediately() {
        document.querySelectorAll('.reveal-section, .reveal-item').forEach((el) => {
            el.classList.add('is-visible');
            el.style.opacity = '';
            el.style.transform = '';
            el.style.willChange = '';
        });
        document.querySelectorAll('.p2-stagger-pending').forEach((el) => {
            el.classList.remove('p2-stagger-pending');
            el.classList.add('p2-stagger-ready');
            el.style.opacity = '';
            el.style.transform = '';
            el.style.willChange = '';
        });
    }

    // ------------------------------------------------------------------
    // 2. Header editorial com estado de rolagem
    // ------------------------------------------------------------------
    function initHeaderScrollState() {
        const header = document.querySelector('header');
        if (!header) return;
        let ticking = false;
        const update = () => {
            header.classList.toggle('is-scrolled', window.scrollY > 36);
            ticking = false;
        };
        window.addEventListener('scroll', () => {
            if (!ticking) {
                ticking = true;
                requestAnimationFrame(update);
            }
        }, { passive: true });
        update();
    }

    // ------------------------------------------------------------------
    // 3. Micro-inclinação 3D no card da Capa (apenas desktop com ponteiro fino)
    // ------------------------------------------------------------------
    function initHeroCardTilt() {
        const card = document.querySelector('.hero-map-card');
        if (!card || isReducedMotion()) return;
        if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;

        let rafId = 0;
        let targetX = 0;
        let targetY = 0;

        const apply = () => {
            card.style.setProperty('--tilt-x', `${targetX.toFixed(2)}deg`);
            card.style.setProperty('--tilt-y', `${targetY.toFixed(2)}deg`);
            rafId = 0;
        };

        card.addEventListener('pointermove', (ev) => {
            if (isReducedMotion()) return;
            const rect = card.getBoundingClientRect();
            const nx = (ev.clientX - rect.left) / Math.max(rect.width, 1) - 0.5;
            const ny = (ev.clientY - rect.top) / Math.max(rect.height, 1) - 0.5;
            targetY = nx * 5.2;
            targetX = -ny * 4.4;
            if (!rafId) rafId = requestAnimationFrame(apply);
        }, { passive: true });

        card.addEventListener('pointerleave', () => {
            targetX = 0;
            targetY = 0;
            if (!rafId) rafId = requestAnimationFrame(apply);
        }, { passive: true });
    }

    // ------------------------------------------------------------------
    // 4. Fallback de Parallax (apenas quando CSS view-timeline não existe)
    // ------------------------------------------------------------------
    function initParallaxFallback() {
        if (hasNativeScrollTimeline() || isReducedMotion()) return;

        const bands = Array.from(document.querySelectorAll('.museum-parallax-band')).map((band) => ({
            band,
            img: band.querySelector('.museum-parallax-img'),
            active: false
        })).filter((entry) => entry.img);

        const heroBg = document.querySelector('#home .hero-parallax-bg');
        if (!bands.length && !heroBg) return;

        let rafId = 0;
        const update = () => {
            rafId = 0;
            if (isReducedMotion()) return;

            const vh = window.innerHeight || 1;
            const sy = window.scrollY || 0;

            if (heroBg && sy < vh * 1.4) {
                const progress = Math.min(Math.max(sy / Math.max(vh, 1), 0), 1);
                heroBg.style.transform = `translate3d(0, ${(progress * 12).toFixed(2)}%, 0) scale(${(1.06 + progress * 0.04).toFixed(3)})`;
            }

            bands.forEach((entry) => {
                if (!entry.active) return;
                const rect = entry.band.getBoundingClientRect();
                const total = vh + rect.height;
                const progress = Math.min(Math.max((vh - rect.top) / Math.max(total, 1), 0), 1);
                const yPct = (progress - 0.5) * 12;
                entry.img.style.transform = `translate3d(0, ${yPct.toFixed(2)}%, 0) scale(1.04)`;
            });
        };

        const requestUpdate = () => {
            if (!rafId) rafId = requestAnimationFrame(update);
        };

        if ('IntersectionObserver' in window) {
            const obs = new IntersectionObserver((entries) => {
                entries.forEach((ev) => {
                    const match = bands.find((b) => b.band === ev.target);
                    if (match) match.active = ev.isIntersecting;
                });
                requestUpdate();
            }, { rootMargin: '120px 0px' });

            bands.forEach((entry) => obs.observe(entry.band));
        } else {
            bands.forEach((entry) => { entry.active = true; });
        }

        window.addEventListener('scroll', requestUpdate, { passive: true });
        window.addEventListener('resize', requestUpdate, { passive: true });
        requestUpdate();
    }

    // ------------------------------------------------------------------
    // 5. Revelação base + Entradas escalonadas (GSAP + Fallback IO)
    // ------------------------------------------------------------------
    let sectionObserver = null;
    const containerTimers = new WeakMap();

    function initSectionReveals() {
        revealHeroImmediately();

        if (isReducedMotion() || !('IntersectionObserver' in window)) {
            revealAllImmediately();
            return;
        }

        sectionObserver = new IntersectionObserver((entries) => {
            entries.forEach((entry) => {
                if (entry.isIntersecting) {
                    entry.target.classList.add('is-visible');
                    sectionObserver.unobserve(entry.target);
                }
            });
        }, { threshold: 0.08, rootMargin: '0px 0px -40px 0px' });

        document.querySelectorAll('.reveal-section, .reveal-item').forEach((el) => {
            if (el.id === 'home' || el.closest('#home')) return;
            if (!el.classList.contains('is-visible')) {
                sectionObserver.observe(el);
            }
        });
    }

    function animateItemsWithFallback(items) {
        if (!items.length) return;
        items.forEach((el, idx) => {
            el.dataset.p2Animated = 'true';
            el.style.willChange = 'transform, opacity';
            const delayMs = Math.min(idx, 6) * 75;
            window.setTimeout(() => {
                el.classList.remove('p2-stagger-pending');
                el.classList.add('p2-stagger-ready');
                window.setTimeout(() => {
                    el.style.willChange = '';
                }, 720);
            }, delayMs);
        });
    }

    function animateContainerChildren(container, itemSelector) {
        const allItems = Array.from(container.querySelectorAll(itemSelector));
        if (!allItems.length) return;

        // Não re-oculta itens em containers já visíveis após troca de idioma/filtro
        if (isReducedMotion()) {
            allItems.forEach((el) => {
                el.dataset.p2Animated = 'true';
                el.classList.remove('p2-stagger-pending');
                el.classList.add('p2-stagger-ready');
            });
            return;
        }

        const freshItems = allItems.filter((el) => el.dataset.p2Animated !== 'true');
        if (!freshItems.length) return;

        // Evita flash se o usuário já está olhando para o container
        const rect = container.getBoundingClientRect();
        const isAlreadyInView = rect.top < window.innerHeight * 0.95 && rect.bottom > 0;

        if (container.dataset.p2Hydrated === 'true' && isAlreadyInView) {
            // Troca de idioma / filtro: entrada rápida e discreta sem esconder nada
            freshItems.forEach((el) => {
                el.dataset.p2Animated = 'true';
            });
            if (gsapReady && window.gsap) {
                window.gsap.fromTo(
                    freshItems.slice(0, 8),
                    { opacity: 0.35, y: 12 },
                    {
                        opacity: 1,
                        y: 0,
                        duration: 0.42,
                        stagger: 0.045,
                        ease: 'power2.out',
                        clearProps: 'transform,opacity,willChange'
                    }
                );
            }
            return;
        }

        container.dataset.p2Hydrated = 'true';

        if (gsapReady && window.gsap && window.ScrollTrigger) {
            freshItems.forEach((el) => {
                el.dataset.p2Animated = 'true';
                el.style.willChange = 'transform, opacity';
            });

            window.gsap.fromTo(
                freshItems.slice(0, 12),
                { opacity: 0, y: 24, rotate: container.id === 'docs-container' ? 0 : -0.45 },
                {
                    opacity: 1,
                    y: 0,
                    rotate: 0,
                    duration: 0.68,
                    stagger: 0.085,
                    ease: 'power3.out',
                    clearProps: 'transform,opacity,willChange',
                    scrollTrigger: {
                        trigger: container,
                        start: 'top 86%',
                        once: true
                    }
                }
            );
            // Garante que itens além do 12º nunca fiquem ocultos
            freshItems.slice(12).forEach((el) => {
                el.style.willChange = '';
                el.style.opacity = '';
                el.style.transform = '';
            });
            window.ScrollTrigger.refresh();
            return;
        }

        // Fallback leve via IntersectionObserver caso GSAP ainda não tenha carregado
        if (!('IntersectionObserver' in window)) {
            animateItemsWithFallback(freshItems);
            return;
        }

        freshItems.forEach((el) => {
            el.classList.add('p2-stagger-pending');
        });

        const obs = new IntersectionObserver((entries) => {
            entries.forEach((entry) => {
                if (entry.isIntersecting) {
                    obs.unobserve(entry.target);
                    animateItemsWithFallback(freshItems.slice(0, 12));
                    freshItems.slice(12).forEach((el) => {
                        el.dataset.p2Animated = 'true';
                        el.classList.remove('p2-stagger-pending');
                        el.classList.add('p2-stagger-ready');
                    });
                }
            });
        }, { threshold: 0.05, rootMargin: '0px 0px -24px 0px' });

        obs.observe(container);
    }

    function initDynamicStaggers() {
        STAGGER_CONTAINERS.forEach(({ id, itemSelector }) => {
            const container = document.getElementById(id);
            if (!container) return;

            animateContainerChildren(container, itemSelector);

            if ('MutationObserver' in window) {
                const mo = new MutationObserver(() => {
                    const prev = containerTimers.get(container);
                    if (prev) clearTimeout(prev);
                    const timer = setTimeout(() => {
                        animateContainerChildren(container, itemSelector);
                    }, 60);
                    containerTimers.set(container, timer);
                });
                mo.observe(container, { childList: true });
            }
        });
    }

    // ------------------------------------------------------------------
    // 6. Transições suaves para modais (preserva handlers existentes)
    // ------------------------------------------------------------------
    const MODAL_IDS = ['image-modal', 'auth-modal', 'crud-modal', 'vozes-admin-modal', 'section-images-modal'];

    function openModalSmooth(modal) {
        if (!modal) return;
        modal.dataset.p2Closing = '';
        modal.classList.remove('p2-modal-visible');
        modal.classList.add('p2-modal-enter');
        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                modal.classList.remove('p2-modal-enter');
                modal.classList.add('p2-modal-visible');
            });
        });
    }

    function closeModalSmooth(modal, originalCloseFn, args) {
        if (!modal) {
            return originalCloseFn.apply(window, args);
        }
        if (isReducedMotion() || modal.classList.contains('hidden')) {
            modal.classList.remove('p2-modal-enter', 'p2-modal-visible');
            return originalCloseFn.apply(window, args);
        }
        if (modal.dataset.p2Closing === 'true') return;
        modal.dataset.p2Closing = 'true';
        modal.classList.remove('p2-modal-visible');
        modal.classList.add('p2-modal-enter');
        window.setTimeout(() => {
            modal.dataset.p2Closing = '';
            modal.classList.remove('p2-modal-enter', 'p2-modal-visible');
            originalCloseFn.apply(window, args);
        }, 230);
    }

    function initModalTransitions() {
        // Observa abertura (hidden -> visível) em todos os modais sem alterar os scripts Admin
        if ('MutationObserver' in window) {
            MODAL_IDS.forEach((id) => {
                const modal = document.getElementById(id);
                if (!modal) return;
                let wasHidden = modal.classList.contains('hidden');
                const mo = new MutationObserver(() => {
                    const isHidden = modal.classList.contains('hidden');
                    if (wasHidden && !isHidden) {
                        openModalSmooth(modal);
                    } else if (!wasHidden && isHidden) {
                        modal.classList.remove('p2-modal-enter', 'p2-modal-visible');
                    }
                    wasHidden = isHidden;
                });
                mo.observe(modal, { attributes: true, attributeFilter: ['class'] });
            });
        }

        // Envolve funções de fechamento para animar a saída com segurança
        const closeMap = [
            { name: 'closeModal', modalId: 'image-modal' },
            { name: 'closeAuthModal', modalId: 'auth-modal' },
            { name: 'closeCrudModal', modalId: 'crud-modal' },
            { name: 'closeVozesModal', modalId: 'vozes-admin-modal' },
            { name: 'closeSectionImagesModal', modalId: 'section-images-modal' }
        ];

        closeMap.forEach(({ name, modalId }) => {
            const original = window[name];
            if (typeof original === 'function' && !original._p2Wrapped) {
                const wrapped = function () {
                    const modal = document.getElementById(modalId);
                    return closeModalSmooth(modal, original, arguments);
                };
                wrapped._p2Wrapped = true;
                window[name] = wrapped;
            }
        });

        // Fecha o modal de ampliação com Escape sem interferir nos outros
        document.addEventListener('keydown', (ev) => {
            if (ev.key !== 'Escape') return;
            const imgModal = document.getElementById('image-modal');
            if (imgModal && !imgModal.classList.contains('hidden') && typeof window.closeModal === 'function') {
                window.closeModal();
            }
        });
    }

    // ------------------------------------------------------------------
    // 7. Transição editorial suave ao trocar artigo em Pesquisa & Academia
    // ------------------------------------------------------------------
    function initAcademicSwapAnimation() {
        const originalSetAcademic = window.setAcademic;
        if (typeof originalSetAcademic !== 'function' || originalSetAcademic._p2Wrapped) return;

        const wrapped = function () {
            const res = originalSetAcademic.apply(this, arguments);
            if (!isReducedMotion()) {
                const inner = document.querySelector('#academic-detail .academic-reader-inner');
                if (inner) {
                    inner.style.willChange = 'transform, opacity';
                    inner.classList.remove('is-entering');
                    void inner.offsetWidth;
                    inner.classList.add('is-entering');
                    inner.addEventListener('animationend', () => {
                        inner.style.willChange = '';
                    }, { once: true });
                }
            }
            return res;
        };
        wrapped._p2Wrapped = true;
        window.setAcademic = wrapped;
    }

    // ------------------------------------------------------------------
    // 8. Lazy-load da Vitrine 3D (Three.js sob demanda)
    // ------------------------------------------------------------------
    function loadRelicModule() {
        if (relicLoaded || relicLoading) return;
        const section = document.getElementById('vitrine-3d');
        if (!section) return;

        const toggleBtn = document.getElementById('relic-toggle-btn');

        if (isReducedMotion()) {
            section.dataset.relicMode = 'reduced-motion';
            if (toggleBtn) toggleBtn.hidden = true;
            return;
        }

        relicLoading = true;
        import('./relic-3d.js')
            .then((mod) => {
                if (mod && typeof mod.initFrontierRelic === 'function') {
                    relicInstance = mod.initFrontierRelic(section);
                    relicLoaded = true;
                }
            })
            .catch((err) => {
                section.dataset.relicMode = 'fallback';
                console.warn('Vitrine 3D indisponível; mantendo fallback estático.', err);
            })
            .finally(() => {
                relicLoading = false;
            });
    }

    function initRelicLazyLoader() {
        const section = document.getElementById('vitrine-3d');
        if (!section) return;

        if (isReducedMotion()) {
            section.dataset.relicMode = 'reduced-motion';
            const toggleBtn = document.getElementById('relic-toggle-btn');
            if (toggleBtn) toggleBtn.hidden = true;
            return;
        }

        if (!('IntersectionObserver' in window)) {
            loadRelicModule();
            return;
        }

        const obs = new IntersectionObserver((entries) => {
            if (entries.some((e) => e.isIntersecting)) {
                obs.disconnect();
                loadRelicModule();
            }
        }, { rootMargin: '280px 0px', threshold: 0.01 });

        obs.observe(section);
    }

    // ------------------------------------------------------------------
    // Inicialização coordenada
    // ------------------------------------------------------------------
    function boot() {
        initHeaderScrollState();
        initSectionReveals();
        initHeroCardTilt();
        initParallaxFallback();
        initModalTransitions();
        initAcademicSwapAnimation();
        initDynamicStaggers();
        initRelicLazyLoader();

        // Carrega GSAP + ScrollTrigger em segundo plano sem bloquear render inicial
        if (!isReducedMotion()) {
            const triggerGsap = () => {
                ensureGsap().then((ok) => {
                    if (ok && window.ScrollTrigger) {
                        window.ScrollTrigger.refresh();
                    }
                });
            };
            if ('requestIdleCallback' in window) {
                window.requestIdleCallback(triggerGsap, { timeout: 1200 });
            } else {
                window.setTimeout(triggerGsap, 250);
            }
        }

        // Reage a mudança dinâmica da preferência prefers-reduced-motion
        if (reducedMotionQuery && typeof reducedMotionQuery.addEventListener === 'function') {
            reducedMotionQuery.addEventListener('change', (ev) => {
                if (ev.matches) {
                    revealAllImmediately();
                    if (relicInstance && typeof relicInstance.pause === 'function') {
                        relicInstance.pause();
                    }
                }
            });
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }

    window.Phase2Motion = {
        loadRelic: loadRelicModule,
        revealAll: revealAllImmediately,
        isReducedMotion
    };
})();
