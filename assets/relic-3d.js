/* ==========================================================================
   Arquivo Silvino Jacques — Vitrine 3D Sob Demanda (Three.js)
   Relíquias: O Medalhão da Fronteira (SJ • 1906–1939) & O Lenço Vermelho
   - Geometria e texturas PBR 100% procedurais (zero modelos externos)
   - Foco interativo: Conjunto | Medalhão | Lenço (camera & cross-fade suaves)
   - Seda carmesim lisa com trama sarjada diagonal e reflexo sheen âmbar-dourado
   - Carregado apenas quando #vitrine-3d se aproxima do viewport
   - Reação suave à rolagem, cursor e arraste (touch-action: pan-y)
   - Pausa automática fora da tela / aba oculta + botão WCAG 2.2.2
   - Fallback silencioso para SVG estático em caso de erro/sem WebGL
   ========================================================================== */

const THREE_CDN = 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';

function canUseWebGL() {
    try {
        const probe = document.createElement('canvas');
        return Boolean(
            window.WebGLRenderingContext &&
            (probe.getContext('webgl2') || probe.getContext('webgl'))
        );
    } catch (_) {
        return false;
    }
}

function drawArcText(ctx, text, cx, cy, radius, startAngle, endAngle, isBottom) {
    const chars = text.split('');
    const totalSpan = endAngle - startAngle;
    const step = chars.length > 1 ? totalSpan / (chars.length - 1) : 0;

    ctx.save();
    for (let i = 0; i < chars.length; i++) {
        const angle = isBottom
            ? endAngle - i * step
            : startAngle + i * step;
        ctx.save();
        ctx.translate(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius);
        ctx.rotate(angle + (isBottom ? -Math.PI / 2 : Math.PI / 2));
        ctx.fillText(chars[i], 0, 0);
        ctx.restore();
    }
    ctx.restore();
}

function drawStar(ctx, cx, cy, spikes, outerR, innerR) {
    let rot = (Math.PI / 2) * 3;
    const step = Math.PI / spikes;
    ctx.beginPath();
    ctx.moveTo(cx, cy - outerR);
    for (let i = 0; i < spikes; i++) {
        ctx.lineTo(cx + Math.cos(rot) * outerR, cy + Math.sin(rot) * outerR);
        rot += step;
        ctx.lineTo(cx + Math.cos(rot) * innerR, cy + Math.sin(rot) * innerR);
        rot += step;
    }
    ctx.closePath();
    ctx.fill();
}

function createMedallionTextures(THREE, variant) {
    const size = 1024;
    const cx = size / 2;
    const cy = size / 2;

    const colorCanvas = document.createElement('canvas');
    const bumpCanvas = document.createElement('canvas');
    const roughCanvas = document.createElement('canvas');
    colorCanvas.width = bumpCanvas.width = roughCanvas.width = size;
    colorCanvas.height = bumpCanvas.height = roughCanvas.height = size;

    const c = colorCanvas.getContext('2d');
    const b = bumpCanvas.getContext('2d');
    const r = roughCanvas.getContext('2d');

    // --- 1. Base metálica escovada radial (albedo, bump, roughness) ---
    const goldGrad = c.createRadialGradient(cx * 0.85, cy * 0.78, 40, cx, cy, size * 0.5);
    goldGrad.addColorStop(0, '#E8C87A');
    goldGrad.addColorStop(0.38, '#C8A152');
    goldGrad.addColorStop(0.75, '#9A722A');
    goldGrad.addColorStop(1, '#5D4014');
    c.fillStyle = goldGrad;
    c.fillRect(0, 0, size, size);

    b.fillStyle = '#585858';
    b.fillRect(0, 0, size, size);

    r.fillStyle = '#929292'; // base escovada acetinada
    r.fillRect(0, 0, size, size);

    // Linhas circulares de torno (micro-brilho realista)
    for (let rad = 24; rad < size * 0.5; rad += 3) {
        const alpha = 0.025 + Math.random() * 0.04;
        const bright = Math.random() > 0.5;
        c.strokeStyle = bright ? `rgba(255, 240, 195, ${alpha})` : `rgba(55, 34, 8, ${alpha})`;
        c.lineWidth = 1 + Math.random() * 1.2;
        c.beginPath();
        c.arc(cx, cy, rad, 0, Math.PI * 2);
        c.stroke();

        b.strokeStyle = bright ? 'rgba(120,120,120,0.22)' : 'rgba(65,65,65,0.22)';
        b.lineWidth = 1;
        b.beginPath();
        b.arc(cx, cy, rad, 0, Math.PI * 2);
        b.stroke();
    }

    // --- 2. Anel esmaltado carmesim (#5C1B1B) ---
    c.save();
    c.strokeStyle = '#541414';
    c.lineWidth = 96;
    c.beginPath();
    c.arc(cx, cy, 356, 0, Math.PI * 2);
    c.stroke();
    c.restore();

    b.strokeStyle = '#404040';
    b.lineWidth = 96;
    b.beginPath();
    b.arc(cx, cy, 356, 0, Math.PI * 2);
    b.stroke();

    r.strokeStyle = '#565656'; // esmalte levemente mais polido
    r.lineWidth = 94;
    r.beginPath();
    r.arc(cx, cy, 356, 0, Math.PI * 2);
    r.stroke();

    // Frisos dourados que emolduram o esmalte
    [304, 408, 466].forEach((rad, i) => {
        const w = i === 2 ? 20 : 12;
        c.strokeStyle = i === 2 ? '#E1BF6E' : '#D5AE5D';
        c.lineWidth = w;
        c.beginPath();
        c.arc(cx, cy, rad, 0, Math.PI * 2);
        c.stroke();

        b.strokeStyle = '#EBEBEB';
        b.lineWidth = w;
        b.beginPath();
        b.arc(cx, cy, rad, 0, Math.PI * 2);
        b.stroke();

        r.strokeStyle = '#383838'; // relevo dourado mais reflexivo
        r.lineWidth = w;
        r.beginPath();
        r.arc(cx, cy, rad, 0, Math.PI * 2);
        r.stroke();
    });

    // --- 3. Contas / grânulos de cunhagem ao redor ---
    const beadCount = 60;
    const beadRadius = 436;
    for (let i = 0; i < beadCount; i++) {
        const a = (i / beadCount) * Math.PI * 2;
        const bx = cx + Math.cos(a) * beadRadius;
        const by = cy + Math.sin(a) * beadRadius;

        c.fillStyle = '#E5C474';
        c.beginPath();
        c.arc(bx, by, 7.5, 0, Math.PI * 2);
        c.fill();

        b.fillStyle = '#FFFFFF';
        b.beginPath();
        b.arc(bx, by, 7.5, 0, Math.PI * 2);
        b.fill();

        r.fillStyle = '#2E2E2E';
        r.beginPath();
        r.arc(bx, by, 7.5, 0, Math.PI * 2);
        r.fill();
    }

    // --- 4. Raios sutis de rosa-dos-ventos da fronteira no disco interno ---
    c.save();
    b.save();
    r.save();
    const rayCount = 16;
    for (let i = 0; i < rayCount; i++) {
        const a = (i / rayCount) * Math.PI * 2;
        const isMain = i % 4 === 0;
        const outer = isMain ? 278 : 230;
        c.strokeStyle = isMain ? 'rgba(235, 204, 126, 0.5)' : 'rgba(120, 82, 22, 0.35)';
        c.lineWidth = isMain ? 7 : 3;
        c.beginPath();
        c.moveTo(cx + Math.cos(a) * 145, cy + Math.sin(a) * 145);
        c.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
        c.stroke();

        b.strokeStyle = isMain ? '#D2D2D2' : '#8A8A8A';
        b.lineWidth = isMain ? 7 : 3;
        b.beginPath();
        b.moveTo(cx + Math.cos(a) * 145, cy + Math.sin(a) * 145);
        b.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
        b.stroke();

        r.strokeStyle = isMain ? '#3A3A3A' : '#707070';
        r.lineWidth = isMain ? 7 : 3;
        r.beginPath();
        r.moveTo(cx + Math.cos(a) * 145, cy + Math.sin(a) * 145);
        r.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
        r.stroke();
    }
    c.restore();
    b.restore();
    r.restore();

    // --- 5. Texto em relevo no anel esmaltado ---
    const topLabel = variant === 'back' ? 'ARQUIVO HISTÓRICO' : 'SILVINO JACQUES';
    const bottomLabel = variant === 'back' ? 'SÃO BORJA · FRONTEIRA' : 'BELA VISTA · FRONTEIRA';

    [
        { ctx: c, fill: '#F1D487' },
        { ctx: b, fill: '#FFFFFF' },
        { ctx: r, fill: '#2B2B2B' }
    ].forEach(({ ctx, fill }) => {
        ctx.fillStyle = fill;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '700 44px "Cinzel", "Playfair Display", Georgia, serif';
        drawArcText(ctx, topLabel, cx, cy, 355, -Math.PI * 0.82, -Math.PI * 0.18, false);
        ctx.font = '700 33px "Cinzel", "Playfair Display", Georgia, serif';
        drawArcText(ctx, bottomLabel, cx, cy, 358, Math.PI * 0.21, Math.PI * 0.79, true);
    });

    // Estrelas laterais (oeste / leste) separando as inscrições
    [-Math.PI, 0].forEach((angle) => {
        const sx = cx + Math.cos(angle) * 356;
        const sy = cy + Math.sin(angle) * 356;
        c.fillStyle = '#F2D68A';
        drawStar(c, sx, sy, 5, 22, 9);
        b.fillStyle = '#FFFFFF';
        drawStar(b, sx, sy, 5, 22, 9);
        r.fillStyle = '#252525';
        drawStar(r, sx, sy, 5, 22, 9);
    });

    // --- 6. Centro em alto-relevo: Monograma SJ (frente) ou Rosa dos Ventos (verso) ---
    if (variant === 'front') {
        // Sombra suave de relevo sob o monograma
        c.save();
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.font = '900 228px "Playfair Display", Georgia, serif';
        c.fillStyle = 'rgba(58, 36, 10, 0.55)';
        c.fillText('SJ', cx + 4, cy + 12);
        c.fillStyle = '#F3D68B';
        c.fillText('SJ', cx, cy + 6);
        c.restore();

        b.save();
        b.textAlign = 'center';
        b.textBaseline = 'middle';
        b.font = '900 228px "Playfair Display", Georgia, serif';
        b.fillStyle = '#FFFFFF';
        b.fillText('SJ', cx, cy + 6);
        b.restore();

        r.save();
        r.textAlign = 'center';
        r.textBaseline = 'middle';
        r.font = '900 228px "Playfair Display", Georgia, serif';
        r.fillStyle = '#262626';
        r.fillText('SJ', cx, cy + 6);
        r.restore();

        // Pequena estrela de capitão acima do SJ e barra abaixo
        c.fillStyle = '#F3D68B';
        drawStar(c, cx, cy - 140, 5, 22, 9);
        b.fillStyle = '#FFFFFF';
        drawStar(b, cx, cy - 140, 5, 22, 9);
        r.fillStyle = '#242424';
        drawStar(r, cx, cy - 140, 5, 22, 9);

        c.fillStyle = '#E8C56E';
        c.fillRect(cx - 72, cy + 120, 144, 8);
        b.fillStyle = '#FFFFFF';
        b.fillRect(cx - 72, cy + 120, 144, 8);
        r.fillStyle = '#2C2C2C';
        r.fillRect(cx - 72, cy + 120, 144, 8);
    } else {
        // Verso: Estrela de 8 pontas + centro "1906 — 1939" em relevo
        c.fillStyle = '#F3D68B';
        drawStar(c, cx, cy, 8, 178, 72);
        b.fillStyle = '#FFFFFF';
        drawStar(b, cx, cy, 8, 178, 72);
        r.fillStyle = '#2A2A2A';
        drawStar(r, cx, cy, 8, 178, 72);

        // Disco central carmesim esmaltado com friso dourado
        c.fillStyle = '#541414';
        c.beginPath();
        c.arc(cx, cy, 92, 0, Math.PI * 2);
        c.fill();
        c.strokeStyle = '#E8C675';
        c.lineWidth = 4;
        c.stroke();

        b.fillStyle = '#404040';
        b.beginPath();
        b.arc(cx, cy, 92, 0, Math.PI * 2);
        b.fill();
        b.strokeStyle = '#EBEBEB';
        b.lineWidth = 4;
        b.stroke();

        r.fillStyle = '#565656';
        r.beginPath();
        r.arc(cx, cy, 92, 0, Math.PI * 2);
        r.fill();
        r.strokeStyle = '#363636';
        r.lineWidth = 4;
        r.stroke();

        // Gravação central "1906 — 1939" em relevo (albedo, bump e roughness)
        [
            { ctx: c, fill: '#F1D487' },
            { ctx: b, fill: '#FFFFFF' },
            { ctx: r, fill: '#262626' }
        ].forEach(({ ctx, fill }) => {
            ctx.save();
            ctx.fillStyle = fill;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.font = '700 22px "Cinzel", "Playfair Display", Georgia, serif';
            ctx.fillText('1906 — 1939', cx, cy + 1);
            ctx.restore();
        });
    }

    const albedoMap = new THREE.CanvasTexture(colorCanvas);
    const bumpMap = new THREE.CanvasTexture(bumpCanvas);
    const roughMap = new THREE.CanvasTexture(roughCanvas);
    albedoMap.colorSpace = THREE.SRGBColorSpace;
    albedoMap.anisotropy = 4;
    bumpMap.anisotropy = 4;
    roughMap.anisotropy = 4;

    return { albedoMap, bumpMap, roughMap };
}

function createEnvironmentMap(THREE, renderer) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x16110e);

    const warmPanel = new THREE.Mesh(
        new THREE.PlaneGeometry(18, 10),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffe7ad).multiplyScalar(1.9) })
    );
    warmPanel.position.set(6, 6, 8);
    warmPanel.lookAt(0, 0, 0);
    envScene.add(warmPanel);

    const creamPanel = new THREE.Mesh(
        new THREE.PlaneGeometry(14, 8),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff5dc).multiplyScalar(1.3) })
    );
    creamPanel.position.set(-7, 4, 6);
    creamPanel.lookAt(0, 0, 0);
    envScene.add(creamPanel);

    const wineBounce = new THREE.Mesh(
        new THREE.PlaneGeometry(18, 10),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(0x7c1f1f).multiplyScalar(1.1) })
    );
    wineBounce.position.set(0, -6, -5);
    wineBounce.lookAt(0, 0, 0);
    envScene.add(wineBounce);

    const blueFill = new THREE.Mesh(
        new THREE.PlaneGeometry(12, 10),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(0x2a5fa8).multiplyScalar(0.85) })
    );
    blueFill.position.set(-8, 1, -6);
    blueFill.lookAt(0, 0, 0);
    envScene.add(blueFill);

    const envRT = pmrem.fromScene(envScene, 0.04);
    pmrem.dispose();
    return envRT.texture;
}

function createReededEdgeTexture(THREE) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#8b6826';
    ctx.fillRect(0, 0, 512, 64);
    for (let x = 0; x < 512; x += 8) {
        ctx.fillStyle = '#f0cf7b';
        ctx.fillRect(x, 0, 4, 64);
        ctx.fillStyle = '#4f360f';
        ctx.fillRect(x + 4, 0, 2, 64);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.repeat.set(3, 1);
    return tex;
}

function createScarfTextures(THREE) {
    // Seda/lã leve tecida carmesim profunda fiel à foto real + alphaMap de franjas curtas rústicas
    const w = 1024;
    const h = 512;

    const colorCanvas = document.createElement('canvas');
    const bumpCanvas = document.createElement('canvas');
    const roughCanvas = document.createElement('canvas');
    const alphaCanvas = document.createElement('canvas');
    colorCanvas.width = bumpCanvas.width = roughCanvas.width = alphaCanvas.width = w;
    colorCanvas.height = bumpCanvas.height = roughCanvas.height = alphaCanvas.height = h;

    const c = colorCanvas.getContext('2d');
    const b = bumpCanvas.getContext('2d');
    const r = roughCanvas.getContext('2d');
    const a = alphaCanvas.getContext('2d');

    // 1. Base carmesim profunda fosca fiel à referência real (#8F1116 -> #680D12)
    const baseGrad = c.createLinearGradient(0, 0, w, h);
    baseGrad.addColorStop(0, '#720E13');
    baseGrad.addColorStop(0.24, '#8E1217');
    baseGrad.addColorStop(0.55, '#9F171D');
    baseGrad.addColorStop(0.82, '#821016');
    baseGrad.addColorStop(1, '#680D12');
    c.fillStyle = baseGrad;
    c.fillRect(0, 0, w, h);

    // Sombreamento sutil nas bordas superior/inferior (peso de pano real)
    const edgeShade = c.createLinearGradient(0, 0, 0, h);
    edgeShade.addColorStop(0, 'rgba(28, 2, 4, 0.42)');
    edgeShade.addColorStop(0.1, 'rgba(28, 2, 4, 0)');
    edgeShade.addColorStop(0.5, 'rgba(218, 128, 86, 0.04)');
    edgeShade.addColorStop(0.9, 'rgba(28, 2, 4, 0)');
    edgeShade.addColorStop(1, 'rgba(28, 2, 4, 0.46)');
    c.fillStyle = edgeShade;
    c.fillRect(0, 0, w, h);

    // Base neutra para relevo e rugosidade têxtil fosca (~0.88)
    b.fillStyle = '#787878';
    b.fillRect(0, 0, w, h);

    r.fillStyle = '#DBDBDB'; // bem fosco/têxtil (evita aspecto plástico!)
    r.fillRect(0, 0, w, h);

    // 2. Trama entrelaçada rústica-fina (urdume + trama cruzada visível no close)
    for (let x = 0; x < w; x += 4) {
        const light = (x % 8 === 0);
        c.fillStyle = light ? 'rgba(255, 165, 130, 0.045)' : 'rgba(22, 2, 4, 0.07)';
        c.fillRect(x, 0, 1.5, h);

        b.fillStyle = light ? 'rgba(210, 210, 210, 0.34)' : 'rgba(55, 55, 55, 0.3)';
        b.fillRect(x, 0, 1.6, h);

        r.fillStyle = light ? 'rgba(200, 200, 200, 0.35)' : 'rgba(240, 240, 240, 0.3)';
        r.fillRect(x, 0, 1.5, h);
    }

    for (let y = 0; y < h; y += 4) {
        const light = (y % 8 === 0);
        c.fillStyle = light ? 'rgba(255, 155, 120, 0.04)' : 'rgba(18, 2, 4, 0.065)';
        c.fillRect(0, y, w, 1.5);

        b.fillStyle = light ? 'rgba(198, 198, 198, 0.28)' : 'rgba(60, 60, 60, 0.28)';
        b.fillRect(0, y, w, 1.5);
    }

    // Nuance orgânica de tingimento artesanal em lã/algodão fino
    for (let i = 0; i < 26; i++) {
        const gx = Math.random() * w;
        const gy = Math.random() * h;
        const gr = 48 + Math.random() * 140;
        const wash = c.createRadialGradient(gx, gy, 0, gx, gy, gr);
        const darker = i % 3 !== 0;
        wash.addColorStop(0, darker ? 'rgba(28, 2, 4, 0.14)' : 'rgba(210, 65, 52, 0.08)');
        wash.addColorStop(1, 'rgba(0, 0, 0, 0)');
        c.fillStyle = wash;
        c.fillRect(gx - gr, gy - gr, gr * 2, gr * 2);
    }

    // Costura/arremate sutil na base das franjas (mesmo tom carmesim escuro, sem dourado)
    c.fillStyle = 'rgba(32, 3, 5, 0.38)';
    c.fillRect(42, 0, 4, h);
    c.fillRect(w - 58, 0, 4, h);
    b.fillStyle = 'rgba(220, 220, 220, 0.4)';
    b.fillRect(42, 0, 4, h);
    b.fillRect(w - 58, 0, 4, h);

    // 3. AlphaMap procedural: corpo sólido + franjas curtas rústicas nas duas pontas
    a.fillStyle = '#000000';
    a.fillRect(0, 0, w, h);

    const leftBody = 44;
    const rightBody = w - 56;
    a.fillStyle = '#FFFFFF';
    a.fillRect(leftBody, 0, rightBody - leftBody, h);

    // Desenha fios de franja curtos e levemente irregulares (fiel à ponta da foto)
    const drawFringe = (startX, dir, maxLen) => {
        const strandCount = 68;
        for (let i = 0; i < strandCount; i++) {
            const baseY = (i + 0.5) * (h / strandCount);
            const seed = Math.sin(i * 12.9898 + dir * 78.233) * 43758.5453;
            const frac = seed - Math.floor(seed);
            const seed2 = Math.sin(i * 45.123 + dir * 19.31) * 19283.42;
            const frac2 = seed2 - Math.floor(seed2);

            const len = maxLen * (0.64 + frac * 0.36);
            const thickness = 2.6 + frac2 * 2.1;
            const curveY = (frac - 0.5) * 9;

            a.strokeStyle = '#FFFFFF';
            a.lineWidth = thickness;
            a.lineCap = 'round';
            a.beginPath();
            a.moveTo(startX, baseY);
            a.quadraticCurveTo(startX + dir * len * 0.55, baseY + curveY * 0.5, startX + dir * len, baseY + curveY);
            a.stroke();

            // Mantém o tom carmesim vivo também nas pontas das franjas (sem escurecer para preto)
            c.strokeStyle = frac2 > 0.45 ? '#96161C' : '#780F14';
            c.lineWidth = thickness * 0.85;
            c.lineCap = 'round';
            c.beginPath();
            c.moveTo(startX, baseY);
            c.quadraticCurveTo(startX + dir * len * 0.55, baseY + curveY * 0.5, startX + dir * len, baseY + curveY);
            c.stroke();
        }
    };

    drawFringe(leftBody + 2, -1, 42);
    drawFringe(rightBody - 2, 1, 54);

    const albedoMap = new THREE.CanvasTexture(colorCanvas);
    const bumpMap = new THREE.CanvasTexture(bumpCanvas);
    const roughMap = new THREE.CanvasTexture(roughCanvas);
    const alphaMap = new THREE.CanvasTexture(alphaCanvas);
    albedoMap.colorSpace = THREE.SRGBColorSpace;
    albedoMap.anisotropy = 4;
    bumpMap.anisotropy = 4;
    roughMap.anisotropy = 4;
    alphaMap.anisotropy = 4;

    return { albedoMap, bumpMap, roughMap, alphaMap };
}

function createRedScarf(THREE, isCompact) {
    // Faixa longa retangular flamejante ao vento (estilo bandeira / echarpe real de Silvino)
    const segX = isCompact ? 56 : 84;
    const segY = isCompact ? 20 : 28;
    const length = 5.4;
    const height = 1.68;
    const geo = new THREE.PlaneGeometry(length, height, segX, segY);
    const pos = geo.attributes.position;
    const count = pos.count;
    const uvs = new Float32Array(count * 2);
    const basePos = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
        const bx = pos.getX(i);
        const by = pos.getY(i);
        // u: 0 (ponta esquerda ancorada) -> 1 (ponta direita livre com franjas flamejantes)
        const u = (bx + length * 0.5) / length;
        const v = (by + height * 0.5) / height; // 0..1
        uvs[i * 2] = u;
        uvs[i * 2 + 1] = v;

        // Leve drapeado/aperto orgânico no ponto de ancoragem (esquerda) e expansão livre à direita
        const gather = 0.68 + 0.34 * Math.pow(u, 0.75);
        const y = by * gather - Math.sin(u * Math.PI * 0.85) * 0.14;
        const x = bx;

        // Dobras suaves de tecido real (sem quinas artificiais)
        const z = Math.sin(u * 3.1 + v * 2.2) * 0.08 * gather;

        basePos[i * 3] = x;
        basePos[i * 3 + 1] = y;
        basePos[i * 3 + 2] = z;
        pos.setXYZ(i, x, y, z);
    }

    geo.computeVertexNormals();

    const scarfTex = createScarfTextures(THREE);
    const mat = new THREE.MeshPhysicalMaterial({
        map: scarfTex.albedoMap,
        bumpMap: scarfTex.bumpMap,
        bumpScale: 0.036,
        roughnessMap: scarfTex.roughMap,
        roughness: 0.9,
        metalness: 0.0,
        alphaMap: scarfTex.alphaMap,
        alphaTest: 0.42,
        sheen: 0.48,
        sheenRoughness: 0.66,
        sheenColor: new THREE.Color(0xDC915A), // reflexo âmbar discreto harmonizando com o medalhão
        side: THREE.DoubleSide,
        transparent: false,
        opacity: 1,
        depthWrite: true
    });

    const mesh = new THREE.Mesh(geo, mat);

    const updateWave = (elapsed, breezeX, breezeY, focusAmount) => {
        const p = geo.attributes.position;
        // Rajada de vento dos pampas modulada (sobe e respira naturalmente em ~5.4s)
        const gust = 0.82 + 0.3 * Math.sin(elapsed * 1.15) + 0.12 * Math.cos(elapsed * 2.35);
        const speedBoost = 1 + Math.abs(breezeX) * 0.28;
        const amp = (0.9 + focusAmount * 0.28) * gust;

        for (let i = 0; i < count; i++) {
            const u = uvs[i * 2];
            const v = uvs[i * 2 + 1];
            const bx = basePos[i * 3];
            const by = basePos[i * 3 + 1];
            const bz = basePos[i * 3 + 2];

            // Ancoragem suave na esquerda; amplitude progressiva forte na direita (bandeira!)
            const pin = Math.pow(u, 1.25);

            // 1. Onda principal rápida viajando da ancoragem até as franjas
            const waveMain = Math.sin(u * 5.2 - elapsed * 3.1 * speedBoost) * 0.38;
            // 2. Onda diagonal cruzada (torção natural de tecido real ao vento)
            const waveCross = Math.cos(u * 7.8 + v * 3.2 - elapsed * 4.0 * speedBoost) * 0.16;
            // 3. Chicoteamento rápido nas pontas e franjas
            const whip = Math.sin(u * 12.2 - elapsed * 5.8 + v * 2.5) * 0.085 * Math.pow(u, 1.9);

            const dz = (waveMain + waveCross + whip) * pin * amp;
            const dy =
                Math.sin(u * 4.6 - elapsed * 2.75 + v * 1.1) * 0.22 * pin * amp +
                Math.cos(u * 8.8 - elapsed * 4.2 + v * 2.0) * 0.05 * Math.pow(u, 1.8) -
                breezeY * 0.22 * u;

            // Encurtamento realista leve no eixo X quando o tecido dobra em ondas grandes
            const foreshorten = -Math.abs(waveMain) * 0.14 * u;

            // Respiração sutil na própria ancoragem para parecer vivo
            const anchorSway = Math.sin(elapsed * 1.4 + v * 1.8) * 0.04 * (1 - u);

            p.setXYZ(i, bx + foreshorten, by + dy + anchorSway, bz + dz);
        }

        p.needsUpdate = true;
        geo.computeVertexNormals();
    };

    return { mesh, material: mat, updateWave };
}

export function initFrontierRelic(section) {
    const stage = section ? section.querySelector('.relic-stage') : null;
    const toggleBtn = document.getElementById('relic-toggle-btn');
    if (!stage || !canUseWebGL()) {
        if (section) section.dataset.relicMode = 'fallback';
        if (toggleBtn) toggleBtn.hidden = true;
        return null;
    }

    let disposed = false;
    let paused = false;
    let visible = true;
    let rafId = 0;
    let cleanupFns = [];

    const controller = {
        pause() {
            paused = true;
            updateToggleButton();
        },
        resume() {
            paused = false;
            updateToggleButton();
            scheduleFrame();
        },
        dispose() {
            disposed = true;
            if (rafId) cancelAnimationFrame(rafId);
            cleanupFns.forEach((fn) => fn());
            cleanupFns = [];
        }
    };

    function updateToggleButton() {
        if (!toggleBtn) return;
        const lang = (localStorage.getItem('lang') || 'pt').toLowerCase();
        const labelEl = toggleBtn.querySelector('[data-relic-toggle-label]');
        const pauseTxt = lang === 'en' ? 'Pause rotation' : (lang === 'es' ? 'Pausar rotación' : 'Pausar rotação');
        const playTxt = lang === 'en' ? 'Resume rotation' : (lang === 'es' ? 'Reanudar rotación' : 'Retomar rotação');
        const text = paused ? playTxt : pauseTxt;
        if (labelEl) {
            labelEl.textContent = text;
        }
        toggleBtn.setAttribute('aria-label', text);
    }

    let scheduleFrame = () => {};

    import(THREE_CDN)
        .then((THREE) => {
            if (disposed) return;

            const canvas = document.createElement('canvas');
            canvas.className = 'relic-canvas';
            canvas.setAttribute('aria-hidden', 'true');
            stage.appendChild(canvas);

            const renderer = new THREE.WebGLRenderer({
                canvas,
                antialias: true,
                alpha: true,
                powerPreference: 'high-performance'
            });
            renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
            renderer.toneMapping = THREE.ACESFilmicToneMapping;
            renderer.toneMappingExposure = 1.15;
            renderer.outputColorSpace = THREE.SRGBColorSpace;
            renderer.autoClear = false;

            // Duas camadas de renderização separadas (clearDepth entre elas):
            // garante matematicamente ZERO colisão/atravessamento entre Lenço e Medalhão em 360°!
            const envTex = createEnvironmentMap(THREE, renderer);

            const bgScene = new THREE.Scene();
            bgScene.environment = envTex;

            const fgScene = new THREE.Scene();
            fgScene.environment = envTex;

            const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 40);
            camera.position.set(0, 0.08, 6.4);

            const addStudioLights = (targetScene, isScarfLayer) => {
                targetScene.add(new THREE.HemisphereLight(0xffeec4, 0x3b1212, isScarfLayer ? 0.85 : 0.72));

                const keyLight = new THREE.DirectionalLight(0xffe4a0, isScarfLayer ? 2.1 : 2.3);
                keyLight.position.set(4.5, 5.2, 6);
                targetScene.add(keyLight);

                const rimLight = new THREE.DirectionalLight(0x9e2424, 1.5);
                rimLight.position.set(-5.5, -2.5, -4);
                targetScene.add(rimLight);

                const coolFill = new THREE.DirectionalLight(0x3a70bd, 0.82);
                coolFill.position.set(-4.5, 3, 2.5);
                targetScene.add(coolFill);

                if (isScarfLayer) {
                    // Luz rasante quente suave para acender apenas as cristas das ondas tecidas
                    const silkGlint = new THREE.DirectionalLight(0xf3c376, 0.95);
                    silkGlint.position.set(1.8, 2.6, 5.6);
                    targetScene.add(silkGlint);
                }
            };

            addStudioLights(bgScene, true);
            addStudioLights(fgScene, false);

            // Grupo do Lenço Vermelho (camada de fundo isolada — nunca corta o medalhão!)
            const scarfGroup = new THREE.Group();
            const isCompact = (stage.getBoundingClientRect().width || window.innerWidth) < 480;
            const scarf = createRedScarf(THREE, isCompact);
            scarfGroup.add(scarf.mesh);
            bgScene.add(scarfGroup);

            // Grupo principal do Medalhão (camada de primeiro plano com giro 360° livre)
            const pivot = new THREE.Group();
            fgScene.add(pivot);

            const frontTex = createMedallionTextures(THREE, 'front');
            const backTex = createMedallionTextures(THREE, 'back');
            backTex.albedoMap.center.set(0.5, 0.5);
            backTex.bumpMap.center.set(0.5, 0.5);
            backTex.roughMap.center.set(0.5, 0.5);
            backTex.albedoMap.rotation = Math.PI;
            backTex.bumpMap.rotation = Math.PI;
            backTex.roughMap.rotation = Math.PI;
            const reededBump = createReededEdgeTexture(THREE);

            const goldEdgeMat = new THREE.MeshStandardMaterial({
                color: 0xd0a856,
                metalness: 0.94,
                roughness: 0.28,
                bumpMap: reededBump,
                bumpScale: 0.055
            });

            const frontMat = new THREE.MeshStandardMaterial({
                map: frontTex.albedoMap,
                bumpMap: frontTex.bumpMap,
                bumpScale: 0.075,
                roughnessMap: frontTex.roughMap,
                metalness: 0.86,
                roughness: 0.9
            });

            const backMat = new THREE.MeshStandardMaterial({
                map: backTex.albedoMap,
                bumpMap: backTex.bumpMap,
                bumpScale: 0.075,
                roughnessMap: backTex.roughMap,
                metalness: 0.86,
                roughness: 0.9
            });

            // Disco principal orientado para o espectador (frente e verso em pé)
            const coinGeo = new THREE.CylinderGeometry(1.75, 1.75, 0.24, 96, 1);
            const coinMesh = new THREE.Mesh(coinGeo, [goldEdgeMat, frontMat, backMat]);
            coinMesh.rotation.order = 'XYZ';
            coinMesh.rotation.set(Math.PI / 2, Math.PI / 2, 0);
            pivot.add(coinMesh);

            // Moldura/anel externo chanfrado em ouro polido
            const rimMat = new THREE.MeshStandardMaterial({
                color: 0xe2c06f,
                metalness: 0.96,
                roughness: 0.2
            });
            const outerRimGeo = new THREE.TorusGeometry(1.76, 0.095, 24, 96);
            const outerRim = new THREE.Mesh(outerRimGeo, rimMat);
            pivot.add(outerRim);

            // Anéis sutis de relevo frontal e traseiro
            const bezelGeo = new THREE.TorusGeometry(1.57, 0.036, 16, 96);
            const frontBezel = new THREE.Mesh(bezelGeo, rimMat);
            frontBezel.position.z = 0.125;
            pivot.add(frontBezel);
            const backBezel = new THREE.Mesh(bezelGeo, rimMat);
            backBezel.position.z = -0.125;
            pivot.add(backBezel);

            // 4 pequenos diamantes/cravos cardeais da fronteira
            const studGeo = new THREE.OctahedronGeometry(0.085, 0);
            [0, Math.PI / 2, Math.PI, Math.PI * 1.5].forEach((a) => {
                const stud = new THREE.Mesh(studGeo, rimMat);
                stud.position.set(Math.cos(a) * 1.84, Math.sin(a) * 1.84, 0);
                stud.scale.set(1, 1, 0.72);
                pivot.add(stud);
            });

            // Argola de medalhão no topo
            const bailGeo = new THREE.TorusGeometry(0.24, 0.055, 16, 48);
            const bail = new THREE.Mesh(bailGeo, rimMat);
            bail.position.set(0, 2.02, 0);
            pivot.add(bail);

            // Poeira dourada discreta ao fundo
            const moteCount = 56;
            const motePositions = new Float32Array(moteCount * 3);
            for (let i = 0; i < moteCount; i++) {
                motePositions[i * 3] = (Math.random() - 0.5) * 9.5;
                motePositions[i * 3 + 1] = (Math.random() - 0.5) * 5.2;
                motePositions[i * 3 + 2] = -1.6 + Math.random() * 2.4;
            }
            const moteGeo = new THREE.BufferGeometry();
            moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));

            const moteCanvas = document.createElement('canvas');
            moteCanvas.width = moteCanvas.height = 32;
            const mctx = moteCanvas.getContext('2d');
            const mgrad = mctx.createRadialGradient(16, 16, 0, 16, 16, 16);
            mgrad.addColorStop(0, 'rgba(245, 214, 134, 0.95)');
            mgrad.addColorStop(1, 'rgba(245, 214, 134, 0)');
            mctx.fillStyle = mgrad;
            mctx.fillRect(0, 0, 32, 32);

            const moteMat = new THREE.PointsMaterial({
                map: new THREE.CanvasTexture(moteCanvas),
                size: 0.14,
                transparent: true,
                opacity: 0.5,
                depthWrite: false,
                blending: THREE.AdditiveBlending
            });
            const motes = new THREE.Points(moteGeo, moteMat);
            bgScene.add(motes);

            // Estado interativo (scroll + cursor + arraste leve + foco Lenço/Medalhão/Conjunto)
            let focusMode = section.dataset.relicFocus || 'scarf';
            if (focusMode !== 'medallion' && focusMode !== 'both') focusMode = 'scarf';

            let medOpacity = focusMode === 'scarf' ? 0 : 1;
            let scarfOpacity = focusMode === 'medallion' ? 0 : 1;
            let scarfFocusAmount = focusMode === 'scarf' ? 1 : 0;
            let curCamZ = 7.45;
            let curMedScale = focusMode === 'both' ? 0.84 : 0.96;
            let curScarfZ = focusMode === 'scarf' ? 0.0 : -0.6;
            let curScarfScale = focusMode === 'scarf' ? 0.98 : 0.94;
            let curScarfRotZ = focusMode === 'scarf' ? -0.05 : -0.14;
            let curScarfY = focusMode === 'scarf' ? 0.06 : -0.52;
            let curScarfX = focusMode === 'scarf' ? 0.0 : 0.12;
            let curScarfTone = focusMode === 'scarf' ? 1.0 : 0.78;

            const renderLayered = () => {
                renderer.clear();
                renderer.render(bgScene, camera);
                if (pivot.visible) {
                    renderer.clearDepth();
                    renderer.render(fgScene, camera);
                }
            };

            const setMaterialOpacity = (mat, op) => {
                const clamped = Math.max(0, Math.min(1, op));
                const needTransparent = clamped < 0.992;
                if (mat.transparent !== needTransparent) {
                    mat.transparent = needTransparent;
                    mat.needsUpdate = true;
                }
                mat.opacity = clamped;
                mat.depthWrite = clamped > 0.45;
            };

            const applyRelicOpacities = () => {
                [goldEdgeMat, frontMat, backMat, rimMat].forEach((m) => setMaterialOpacity(m, medOpacity));
                pivot.visible = medOpacity > 0.02;

                setMaterialOpacity(scarf.material, scarfOpacity);
                scarfGroup.visible = scarfOpacity > 0.02;
            };

            const onFocusChange = (ev) => {
                const next = ev && ev.detail && ev.detail.focus;
                if (next === 'both' || next === 'medallion' || next === 'scarf') {
                    focusMode = next;
                    if (visible) scheduleFrame();
                }
            };

            let pointerX = 0;
            let pointerY = 0;
            let dragRotY = 0;
            let dragRotX = 0;
            let isDragging = false;
            let lastX = 0;
            let lastY = 0;
            let scrollOffset = 0;
            let curRotX = 0.08;
            let curRotY = -0.22;
            let elapsed = 0;
            let lastTs = performance.now();
            let firstFrameRendered = false;

            const getBaseCamZ = () => {
                const isMobile = window.innerWidth <= 768;
                if (focusMode === 'scarf') return isMobile ? 7.4 : 8.15;
                if (focusMode === 'medallion') return isMobile ? 7.85 : 7.05;
                return isMobile ? 9.0 : 7.65;
            };

            const resize = () => {
                const rect = stage.getBoundingClientRect();
                const w = Math.max(rect.width, 1);
                const h = Math.max(rect.height, 1);
                renderer.setSize(w, h, false);
                camera.aspect = w / h;
                curCamZ = getBaseCamZ();
                camera.position.z = curCamZ;
                camera.position.y = 0.14;
                camera.updateProjectionMatrix();
                if (firstFrameRendered) {
                    renderLayered();
                }
            };

            resize();
            scarf.updateWave(0, 0, 0, scarfFocusAmount);
            applyRelicOpacities();

            const updateScrollFactor = () => {
                const rect = section.getBoundingClientRect();
                const vh = window.innerHeight || 1;
                const progress = (vh * 0.5 - (rect.top + rect.height * 0.5)) / Math.max(vh, 1);
                scrollOffset = Math.max(-1.2, Math.min(1.2, progress));
            };
            updateScrollFactor();

            const onPointerMove = (ev) => {
                const rect = stage.getBoundingClientRect();
                if (isDragging) {
                    const dx = ev.clientX - lastX;
                    const dy = ev.clientY - lastY;
                    dragRotY += dx * 0.0085;
                    dragRotX = Math.max(-0.55, Math.min(0.55, dragRotX + dy * 0.0055));
                    lastX = ev.clientX;
                    lastY = ev.clientY;
                } else if (rect.width > 0 && rect.height > 0) {
                    pointerX = Math.max(-1, Math.min(1, ((ev.clientX - rect.left) / rect.width - 0.5) * 2));
                    pointerY = Math.max(-1, Math.min(1, ((ev.clientY - rect.top) / rect.height - 0.5) * 2));
                }
            };

            const onPointerDown = (ev) => {
                isDragging = true;
                lastX = ev.clientX;
                lastY = ev.clientY;
            };

            const onPointerUp = () => {
                isDragging = false;
            };

            const onScroll = () => {
                updateScrollFactor();
                if (visible && !paused && !document.hidden) {
                    scheduleFrame();
                } else if (visible && firstFrameRendered) {
                    renderLayered();
                }
            };

            const onVisibility = () => {
                if (!document.hidden && visible && !paused) {
                    lastTs = performance.now();
                    scheduleFrame();
                }
            };

            const onContextLost = (ev) => {
                ev.preventDefault();
                stage.classList.remove('is-webgl-ready');
                section.dataset.relicMode = 'fallback';
                if (toggleBtn) toggleBtn.hidden = true;
                controller.dispose();
            };

            const onToggleClick = () => {
                paused = !paused;
                updateToggleButton();
                if (!paused) {
                    lastTs = performance.now();
                    scheduleFrame();
                }
            };

            stage.addEventListener('pointermove', onPointerMove, { passive: true });
            stage.addEventListener('pointerdown', onPointerDown, { passive: true });
            section.addEventListener('relic:focus-change', onFocusChange);
            window.addEventListener('pointerup', onPointerUp, { passive: true });
            window.addEventListener('scroll', onScroll, { passive: true });
            document.addEventListener('visibilitychange', onVisibility);
            canvas.addEventListener('webglcontextlost', onContextLost);
            if (toggleBtn) {
                toggleBtn.hidden = false;
                toggleBtn.addEventListener('click', onToggleClick);
                updateToggleButton();
                const lbl = toggleBtn.querySelector('[data-relic-toggle-label]');
                if (lbl && 'MutationObserver' in window) {
                    const lblObs = new MutationObserver(() => {
                        const txt = (lbl.textContent || '').trim();
                        if (txt) toggleBtn.setAttribute('aria-label', txt);
                    });
                    lblObs.observe(lbl, { childList: true, characterData: true, subtree: true });
                    cleanupFns.push(() => lblObs.disconnect());
                }
            }

            let ro = null;
            if ('ResizeObserver' in window) {
                ro = new ResizeObserver(resize);
                ro.observe(stage);
            } else {
                window.addEventListener('resize', resize, { passive: true });
            }

            let visObs = null;
            if ('IntersectionObserver' in window) {
                visObs = new IntersectionObserver((entries) => {
                    visible = entries.some((e) => e.isIntersecting);
                    if (visible && !paused && !document.hidden) {
                        lastTs = performance.now();
                        scheduleFrame();
                    }
                }, { threshold: 0.01 });
                visObs.observe(section);
            }

            const renderFrame = (ts) => {
                rafId = 0;
                if (disposed) return;

                const dt = Math.min((ts - lastTs) / 1000, 0.05);
                lastTs = ts;

                if (!paused) {
                    elapsed += dt;
                }

                // Transições suaves entre Conjunto | Medalhão | Lenço (sem atravessamento)
                const tMedOp = focusMode === 'scarf' ? 0 : 1;
                const tScarfOp = focusMode === 'medallion' ? 0 : 1;
                const tScarfFocus = focusMode === 'scarf' ? 1 : 0;
                const isMobileView = window.innerWidth <= 768;
                const tMedScale = focusMode === 'both' ? (isMobileView ? 0.88 : 0.84) : 0.96;
                const tScarfZ = focusMode === 'scarf' ? 0.0 : -0.6;
                const tScarfScale = focusMode === 'scarf' ? 0.98 : 0.94;
                const tScarfRotZ = focusMode === 'scarf' ? -0.05 : -0.14;
                const tScarfY = focusMode === 'scarf' ? 0.06 : -0.52;
                const tScarfX = focusMode === 'scarf' ? 0.0 : 0.12;
                const tScarfTone = focusMode === 'scarf' ? 1.0 : 0.78;
                const tCamZ = getBaseCamZ();

                medOpacity += (tMedOp - medOpacity) * 0.16;
                scarfOpacity += (tScarfOp - scarfOpacity) * 0.16;
                scarfFocusAmount += (tScarfFocus - scarfFocusAmount) * 0.12;
                curMedScale += (tMedScale - curMedScale) * 0.11;
                curScarfZ += (tScarfZ - curScarfZ) * 0.11;
                curScarfScale += (tScarfScale - curScarfScale) * 0.11;
                curScarfRotZ += (tScarfRotZ - curScarfRotZ) * 0.11;
                curScarfY += (tScarfY - curScarfY) * 0.11;
                curScarfX += (tScarfX - curScarfX) * 0.11;
                curScarfTone += (tScarfTone - curScarfTone) * 0.1;
                curCamZ += (tCamZ - curCamZ) * 0.1;

                if (Math.abs(tMedOp - medOpacity) < 0.015) medOpacity = tMedOp;
                if (Math.abs(tScarfOp - scarfOpacity) < 0.015) scarfOpacity = tScarfOp;
                scarf.material.color.setScalar(curScarfTone);
                applyRelicOpacities();

                camera.position.z = curCamZ;

                const swayY = paused ? 0 : Math.sin(elapsed * 0.55) * 0.16;
                const swayFloat = paused ? 0 : Math.sin(elapsed * 0.9) * 0.07;
                const targetRotY = -0.22 + dragRotY + pointerX * 0.34 + scrollOffset * 0.68 + swayY;
                const targetRotX = 0.06 + dragRotX + pointerY * 0.2 + scrollOffset * 0.12;

                curRotY += (targetRotY - curRotY) * 0.08;
                curRotX += (targetRotX - curRotX) * 0.08;

                pivot.rotation.y = curRotY;
                pivot.rotation.x = curRotX;
                pivot.position.y = swayFloat + (focusMode === 'both' ? 0.2 : -0.08);
                pivot.scale.setScalar(curMedScale);

                // Lenço longo flamejante na camada de fundo (isolada via clearDepth)
                scarfGroup.position.set(curScarfX, curScarfY + swayFloat * 0.35, curScarfZ);
                scarfGroup.scale.setScalar(curScarfScale);
                scarfGroup.rotation.z = curScarfRotZ;
                scarfGroup.rotation.y = focusMode === 'scarf'
                    ? (curRotY * 0.35 + scrollOffset * 0.1)
                    : (-0.12 + pointerX * 0.08);
                scarfGroup.rotation.x = focusMode === 'scarf'
                    ? (curRotX * 0.28 + 0.04)
                    : (0.08 + pointerY * 0.06);

                if (scarfGroup.visible) {
                    scarf.updateWave(elapsed, pointerX, pointerY, scarfFocusAmount);
                }

                if (!paused) {
                    motes.rotation.y = elapsed * 0.03;
                    motes.position.y = Math.sin(elapsed * 0.35) * 0.08;
                }

                renderLayered();

                if (!firstFrameRendered) {
                    firstFrameRendered = true;
                    section.dataset.relicMode = 'webgl';
                    stage.classList.add('is-webgl-ready');
                }

                const stillTransitioning =
                    Math.abs(tMedOp - medOpacity) > 0.005 ||
                    Math.abs(tScarfOp - scarfOpacity) > 0.005 ||
                    Math.abs(tCamZ - curCamZ) > 0.01;

                if (visible && !document.hidden && (!paused || stillTransitioning)) {
                    rafId = requestAnimationFrame(renderFrame);
                }
            };

            scheduleFrame = () => {
                if (!rafId && !disposed && visible && !document.hidden) {
                    rafId = requestAnimationFrame(renderFrame);
                }
            };

            // Renderiza o primeiro frame imediatamente e só continua se visível
            renderFrame(performance.now());
            if (visible && !paused) scheduleFrame();

            cleanupFns.push(() => {
                stage.removeEventListener('pointermove', onPointerMove);
                stage.removeEventListener('pointerdown', onPointerDown);
                section.removeEventListener('relic:focus-change', onFocusChange);
                window.removeEventListener('pointerup', onPointerUp);
                window.removeEventListener('scroll', onScroll);
                document.removeEventListener('visibilitychange', onVisibility);
                canvas.removeEventListener('webglcontextlost', onContextLost);
                if (toggleBtn) toggleBtn.removeEventListener('click', onToggleClick);
                if (ro) ro.disconnect();
                if (visObs) visObs.disconnect();
                renderer.dispose();
                canvas.remove();
            });
        })
        .catch((err) => {
            section.dataset.relicMode = 'fallback';
            if (toggleBtn) toggleBtn.hidden = true;
            console.warn('Falha ao carregar Three.js sob demanda; fallback SVG mantido.', err);
        });

    return controller;
}
