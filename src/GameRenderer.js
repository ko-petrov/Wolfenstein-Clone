/**
 * Класс для отрисовки игры
 */
const ENEMY_SPRITE_W = 64;
const ENEMY_SPRITE_H = 128;
const WALL_TEXTURE_SIZE = 64;

// Ступени квантования тумана стен (меньше строк и fillRect-ов на кадр)
const FOG_STEPS = 24;
const WALL_SIDE_SHADE = 'rgba(0, 0, 0, 0.16)';
const FOG_MIN_DIST = 0.3;
const FOG_INV_RANGE = 1 / (5 - FOG_MIN_DIST);

const LEVEL_VISUAL_THEMES = [
    {
        ceiling: '#484137', floor: '#2b251d', fog: [61, 56, 47], minimap: '#a58f68',
        wall: { style: 'brick', base: '#948566', mortar: '#5a5141', dark: '#73674f', light: '#b3a17b', accent: '#63452c' }
    },
    {
        ceiling: '#303b35', floor: '#1d2723', fog: [38, 53, 46], minimap: '#658273',
        wall: { style: 'panels', base: '#52665a', mortar: '#26362f', dark: '#3c5045', light: '#738779', accent: '#9a8a52' }
    },
    {
        ceiling: '#29332f', floor: '#19221e', fog: [31, 42, 39], minimap: '#66766a',
        wall: { style: 'dungeon', base: '#59645b', mortar: '#303a34', dark: '#3e4c43', light: '#7b8678', accent: '#526b3c' }
    },
    {
        ceiling: '#342f2d', floor: '#211c1b', fog: [46, 40, 38], minimap: '#806c62',
        wall: { style: 'prison', base: '#75645b', mortar: '#393230', dark: '#51453f', light: '#958075', accent: '#363a3b' }
    },
    {
        ceiling: '#3d3027', floor: '#251b15', fog: [53, 40, 31], minimap: '#8a6c50',
        wall: { style: 'rock', base: '#765a43', mortar: '#3f3026', dark: '#503c2e', light: '#997759', accent: '#30241d' }
    },
    {
        ceiling: '#343a3d', floor: '#202629', fog: [43, 50, 54], minimap: '#74858d',
        wall: { style: 'metal', base: '#68777d', mortar: '#323b40', dark: '#48565c', light: '#94a1a4', accent: '#c39b45' }
    },
    {
        ceiling: '#402c26', floor: '#291814', fog: [62, 38, 29], minimap: '#9a5d43',
        wall: { style: 'furnace', base: '#815445', mortar: '#3e2924', dark: '#59382f', light: '#a87155', accent: '#f29a38' }
    },
    {
        ceiling: '#41413c', floor: '#292a26', fog: [52, 53, 49], minimap: '#85857a',
        wall: { style: 'concrete', base: '#85857a', mortar: '#4b4d47', dark: '#62645d', light: '#a5a598', accent: '#c6a43d' }
    },
    {
        ceiling: '#454038', floor: '#2b251e', fog: [57, 51, 43], minimap: '#97836a',
        wall: { style: 'damaged', base: '#96816a', mortar: '#51483d', dark: '#6c5b4b', light: '#b39c7e', accent: '#3b352e' }
    },
    {
        ceiling: '#2d252a', floor: '#1c151a', fog: [40, 30, 37], minimap: '#725361',
        wall: { style: 'final', base: '#594850', mortar: '#2a2228', dark: '#3c3139', light: '#75616a', accent: '#b58a45' }
    }
];

export class GameRenderer {
    constructor(canvas, width, height) {
        this.canvas = canvas;
        this.width = width;
        this.height = height;
        this.ctx = canvas.getContext('2d');
        
        this.bobbing = {
            phase: 0,
            isMoving: false
        };
        
        this.shootTimer = 0;
        this.recoil = 0;
        this.lastShotTime = 0;
        
        // Виньетки
        this.vignette = {
            hit: {
                active: false,
                intensity: 0,
                fadeSpeed: 0.1,
                maxIntensity: 0.7
            },
            lowHealth: {
                active: false,
                intensity: 0,
                minHealthThreshold: 5
            },
            directional: {
                active: false,
                intensity: 0,
                absoluteAngle: 0,
                fadeSpeed: 0.01,
                maxIntensity: 0.9
            }
        };

        // Тряска камеры при получении урона
        this.damageShake = {
            active: false,
            duration: 0,
            totalDuration: 0,
            offsetX: 0,
            offsetY: 0,
            maxOffsetX: 0,
            maxOffsetY: 0,
            maxOffset: 0,
            attackAngle: null,
            absoluteAttackAngle: null
        };
        
        // Тряска камеры при отдаче оружия (с использованием логики damageShake)
        this.weaponShake = {
            active: false,
            duration: 0,
            totalDuration: 0,
            maxOffset: 0
        };
        
        // Тряска камеры при перезарядке оружия
        this.reloadShake = {
            active: false,
            duration: 0,
            totalDuration: 0,
            maxOffset: 0,
            isFinishBurst: false,
            finishBurstDuration: 0,
            finishBurstTotalDuration: 0,
            finishBurstMaxOffset: 0,
            phase: 0
        };
        
        // Полноэкранная вспышка (выстрел из ракетницы)
        this.screenFlash = {
            active: false,
            remaining: 0,
            duration: 0,
            rgb: '255,150,50'
        };
    }
    
    reset() {
        this.bobbing = {
            phase: 0,
            isMoving: false
        };
        this.shootTimer = 0;
        this.recoil = 0;
        this.lastShotTime = 0;
        this.vignette.hit.active = false;
        this.vignette.hit.intensity = 0;
        this.vignette.lowHealth.active = false;
        this.vignette.lowHealth.intensity = 0;
        this.vignette.directional.active = false;
        this.vignette.directional.intensity = 0;
        this.damageShake.active = false;
        this.damageShake.duration = 0;
        this.damageShake.totalDuration = 0;
        this.damageShake.offsetX = 0;
        this.damageShake.offsetY = 0;
        this.damageShake.maxOffsetX = 0;
        this.damageShake.maxOffsetY = 0;
        this.damageShake.maxOffset = 0;
        this.damageShake.attackAngle = null;
        this.damageShake.absoluteAttackAngle = null;
        this.weaponShake.active = false;
        this.weaponShake.duration = 0;
        this.weaponShake.totalDuration = 0;
        this.weaponShake.maxOffset = 0;
        this.screenFlash.active = false;
        this.screenFlash.remaining = 0;
        this.screenFlash.duration = 0;
    }
    
    getLevelVisualTheme(level) {
        const normalizedLevel = Math.max(1, Math.floor(level) || 1);
        const index = (normalizedLevel - 1) % LEVEL_VISUAL_THEMES.length;
        return LEVEL_VISUAL_THEMES[index];
    }

    getWallTexture(level, dark = false) {
        if (!this._wallTextureCache) this._wallTextureCache = new Map();
        const theme = this.getLevelVisualTheme(level);
        const themeIndex = LEVEL_VISUAL_THEMES.indexOf(theme);
        const cacheKey = dark ? `${themeIndex}-dark` : themeIndex;
        if (!this._wallTextureCache.has(cacheKey)) {
            const texture = this.buildWallTexture(theme, themeIndex + 1);
            this._wallTextureCache.set(cacheKey, dark ? this.darkenWallTexture(texture) : texture);
        }
        return this._wallTextureCache.get(cacheKey);
    }

    darkenWallTexture(texture) {
        const canvas = document.createElement('canvas');
        canvas.width = texture.width;
        canvas.height = texture.height;
        const g = canvas.getContext('2d');
        g.imageSmoothingEnabled = false;
        g.drawImage(texture, 0, 0);
        g.fillStyle = WALL_SIDE_SHADE;
        g.fillRect(0, 0, canvas.width, canvas.height);
        return canvas;
    }

    getFogPalette(level) {
        if (!this._fogPaletteCache) this._fogPaletteCache = new Map();
        const theme = this.getLevelVisualTheme(level);
        const themeIndex = LEVEL_VISUAL_THEMES.indexOf(theme);
        if (!this._fogPaletteCache.has(themeIndex)) {
            const fogRgb = theme.fog.join(', ');
            const palette = new Array(FOG_STEPS);
            for (let s = 0; s < FOG_STEPS; s++) {
                palette[s] = `rgba(${fogRgb}, ${(s / (FOG_STEPS - 1)).toFixed(3)})`;
            }
            this._fogPaletteCache.set(themeIndex, palette);
        }
        return this._fogPaletteCache.get(themeIndex);
    }

    buildWallTexture(theme, level) {
        const p = theme.wall;
        const canvas = document.createElement('canvas');
        canvas.width = WALL_TEXTURE_SIZE;
        canvas.height = WALL_TEXTURE_SIZE;
        const g = canvas.getContext('2d');
        g.imageSmoothingEnabled = false;

        let seed = (level * 2654435761) >>> 0;
        const random = () => {
            seed = (seed + 0x6D2B79F5) | 0;
            let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
        const R = (x, y, w, h, color) => {
            g.fillStyle = color;
            g.fillRect(x, y, w, h);
        };
        const rivet = (x, y) => {
            R(x, y, 2, 2, p.mortar);
            R(x, y, 1, 1, p.light);
        };
        const drawBrick = (rowHeight = 8, brickWidth = 16) => {
            for (let y = 0, row = 0; y < WALL_TEXTURE_SIZE; y += rowHeight, row++) {
                R(0, y, WALL_TEXTURE_SIZE, 1, p.mortar);
                const offset = (row % 2) * brickWidth / 2;
                for (let x = -offset; x < WALL_TEXTURE_SIZE; x += brickWidth) {
                    R(x, y, 1, rowHeight, p.mortar);
                    if (x + 2 >= 0 && x + 2 < WALL_TEXTURE_SIZE) {
                        R(x + 2, y + 2, Math.min(brickWidth - 4, WALL_TEXTURE_SIZE - x - 2), 1, p.light);
                    }
                }
            }
        };
        const strokePath = (points, color, width = 1) => {
            g.strokeStyle = color;
            g.lineWidth = width;
            g.beginPath();
            g.moveTo(points[0][0], points[0][1]);
            for (let i = 1; i < points.length; i++) g.lineTo(points[i][0], points[i][1]);
            g.stroke();
        };

        R(0, 0, WALL_TEXTURE_SIZE, WALL_TEXTURE_SIZE, p.base);
        for (let i = 0; i < 220; i++) {
            const size = random() < 0.8 ? 1 : 2;
            R(
                Math.floor(random() * WALL_TEXTURE_SIZE),
                Math.floor(random() * WALL_TEXTURE_SIZE),
                size, size, random() < 0.5 ? p.dark : p.light
            );
        }

        switch (p.style) {
            case 'brick': {
                drawBrick();
                R(0, 49, 64, 15, p.accent);
                R(0, 49, 64, 2, p.mortar);
                R(0, 61, 64, 2, p.dark);
                for (let x = 0; x < 64; x += 8) {
                    R(x, 51, 1, 10, p.dark);
                    R(x + 2, 52, 1, 8, p.light);
                }
                for (let x = 4; x < 64; x += 16) rivet(x, 54);
                break;
            }
            case 'panels': {
                for (let y = 0; y < 64; y += 16) {
                    for (let x = 0; x < 64; x += 16) {
                        R(x, y, 16, 1, p.mortar);
                        R(x, y, 1, 16, p.mortar);
                        R(x + 2, y + 2, 12, 1, p.light);
                        R(x + 2, y + 14, 12, 1, p.dark);
                    }
                }
                R(0, 28, 64, 6, p.mortar);
                R(0, 29, 64, 3, p.dark);
                R(0, 29, 64, 1, p.light);
                for (let x = 4; x < 64; x += 16) rivet(x, 30);
                R(8, 40, 8, 2, p.accent);
                R(42, 8, 10, 2, p.accent);
                break;
            }
            case 'dungeon': {
                for (let y = 0, row = 0; y < 64; y += 12, row++) {
                    R(0, y, 64, 2, p.mortar);
                    const offset = row % 2 ? 10 : 0;
                    for (let x = -offset; x < 64; x += 20) {
                        R(x, y, 2, 12, p.mortar);
                        R(x + 3, y + 3, 13, 1, p.light);
                    }
                }
                for (let i = 0; i < 48; i++) {
                    const x = Math.floor(random() * 62);
                    const y = Math.floor(random() * 6) * 12;
                    R(x, y, 1 + Math.floor(random() * 3), 1 + Math.floor(random() * 2), p.accent);
                }
                R(13, 15, 1, 17, p.dark);
                R(46, 39, 2, 20, p.dark);
                R(47, 39, 1, 12, p.light);
                break;
            }
            case 'prison': {
                drawBrick();
                R(6, 0, 5, 64, p.accent);
                R(39, 0, 5, 64, p.accent);
                R(7, 0, 1, 64, p.light);
                R(40, 0, 1, 64, p.light);
                for (let y = 4; y < 64; y += 12) {
                    rivet(8, y);
                    rivet(41, y);
                }
                break;
            }
            case 'rock': {
                for (let i = 0; i < 24; i++) {
                    const x = Math.floor(random() * 60);
                    const y = Math.floor(random() * 60);
                    const w = 6 + Math.floor(random() * 13);
                    const h = 5 + Math.floor(random() * 10);
                    g.fillStyle = random() < 0.5 ? p.dark : p.base;
                    g.beginPath();
                    g.moveTo(x + 2, y);
                    g.lineTo(x + w - 2, y + 1);
                    g.lineTo(x + w, y + 3);
                    g.lineTo(x + w - 2, y + h);
                    g.lineTo(x + 2, y + h - 1);
                    g.lineTo(x, y + h - 3);
                    g.closePath();
                    g.fill();
                    R(x + 3, y + 2, Math.max(2, w - 7), 1, p.light);
                }
                strokePath([[7, 0], [10, 9], [7, 17], [12, 25], [10, 34]], p.accent, 2);
                strokePath([[50, 31], [45, 38], [49, 45], [43, 54], [45, 64]], p.accent, 2);
                break;
            }
            case 'metal': {
                for (let y = 0; y < 64; y += 32) {
                    for (let x = 0; x < 64; x += 32) {
                        R(x, y, 32, 2, p.mortar);
                        R(x, y, 2, 32, p.mortar);
                        R(x + 3, y + 3, 26, 1, p.light);
                        R(x + 3, y + 29, 26, 1, p.dark);
                        rivet(x + 5, y + 5);
                        rivet(x + 25, y + 5);
                        rivet(x + 5, y + 25);
                        rivet(x + 25, y + 25);
                    }
                }
                R(17, 19, 30, 18, p.mortar);
                for (let y = 22; y < 35; y += 4) {
                    R(20, y, 24, 2, p.dark);
                    R(20, y, 24, 1, p.light);
                }
                R(0, 52, 64, 6, p.mortar);
                for (let x = -8; x < 64; x += 16) {
                    g.fillStyle = p.accent;
                    g.beginPath();
                    g.moveTo(x, 58);
                    g.lineTo(x + 7, 58);
                    g.lineTo(x + 15, 52);
                    g.lineTo(x + 8, 52);
                    g.closePath();
                    g.fill();
                }
                break;
            }
            case 'furnace': {
                drawBrick();
                R(0, 28, 64, 5, p.mortar);
                R(0, 29, 64, 1, p.light);
                for (let x = 4; x < 64; x += 12) rivet(x, 30);
                const cracks = [
                    [[13, 2], [15, 9], [12, 16], [16, 23], [14, 28]],
                    [[51, 34], [47, 40], [50, 46], [45, 53], [46, 63]],
                    [[25, 43], [29, 47], [27, 54], [31, 60]]
                ];
                for (const points of cracks) {
                    strokePath(points, p.accent, 3);
                    strokePath(points, '#ffd36a', 1);
                }
                break;
            }
            case 'concrete': {
                R(0, 30, 64, 2, p.mortar);
                R(31, 0, 2, 64, p.mortar);
                R(0, 32, 64, 1, p.light);
                R(33, 0, 1, 52, p.light);
                for (const x of [8, 48]) {
                    for (const y of [8, 22, 40]) rivet(x, y);
                }
                strokePath([[18, 0], [20, 8], [17, 15], [21, 23]], p.dark, 1);
                R(0, 52, 64, 12, p.mortar);
                for (let x = -12; x < 64; x += 16) {
                    g.fillStyle = p.accent;
                    g.beginPath();
                    g.moveTo(x, 64);
                    g.lineTo(x + 7, 64);
                    g.lineTo(x + 19, 52);
                    g.lineTo(x + 12, 52);
                    g.closePath();
                    g.fill();
                }
                break;
            }
            case 'damaged': {
                drawBrick();
                for (let i = 0; i < 9; i++) {
                    const x = 4 + Math.floor(random() * 56);
                    const y = 4 + Math.floor(random() * 56);
                    R(x - 1, y - 1, 5, 5, p.dark);
                    R(x, y, 3, 3, p.accent);
                    R(x + 1, y + 1, 1, 1, '#171512');
                    R(x - 2, y - 2, 2, 1, p.light);
                }
                strokePath([[33, 0], [30, 9], [35, 16], [29, 25], [32, 34]], p.accent, 2);
                strokePath([[55, 43], [49, 47], [52, 54], [46, 64]], p.accent, 2);
                break;
            }
            case 'final': {
                drawBrick(16, 32);
                R(21, 5, 22, 37, p.mortar);
                R(23, 6, 18, 34, '#762f38');
                R(23, 6, 2, 34, p.accent);
                R(39, 6, 2, 34, p.accent);
                R(23, 6, 18, 2, p.accent);
                g.fillStyle = p.accent;
                g.beginPath();
                g.moveTo(32, 13);
                g.lineTo(38, 20);
                g.lineTo(32, 29);
                g.lineTo(26, 20);
                g.closePath();
                g.fill();
                g.fillStyle = '#762f38';
                g.beginPath();
                g.moveTo(32, 17);
                g.lineTo(35, 20);
                g.lineTo(32, 25);
                g.lineTo(29, 20);
                g.closePath();
                g.fill();
                R(23, 40, 9, 2, p.accent);
                R(32, 40, 9, 2, p.accent);
                break;
            }
        }

        return canvas;
    }

    setBobbing(bobbing) {
        this.bobbing = bobbing;
    }

    hudFont(size) {
        return `${size}px "Press Start 2P", monospace`;
    }

    measureHudText(ctx, text) {
        const m = ctx.measureText(text);
        const asc = m.actualBoundingBoxAscent || 13;
        const desc = m.actualBoundingBoxDescent || 3;
        return { width: m.width, asc, desc, height: asc + desc };
    }

    roundedRectPath(ctx, x, y, w, h, r) {
        r = Math.min(r, w / 2, h / 2);
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.arcTo(x + w, y, x + w, y + r, r);
        ctx.lineTo(x + w, y + h - r);
        ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
        ctx.lineTo(x + r, y + h);
        ctx.arcTo(x, y + h, x, y + h - r, r);
        ctx.lineTo(x, y + r);
        ctx.arcTo(x, y, x + r, y, r);
        ctx.closePath();
    }

    drawPanel(ctx, x, y, w, h) {
        ctx.save();
        const grad = ctx.createLinearGradient(0, y, 0, y + h);
        grad.addColorStop(0, 'rgba(48, 45, 38, 0.92)');
        grad.addColorStop(0.5, 'rgba(36, 33, 28, 0.92)');
        grad.addColorStop(1, 'rgba(24, 22, 18, 0.92)');
        this.roundedRectPath(ctx, x, y, w, h, 6);
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = 'rgba(146, 120, 62, 0.9)';
        ctx.stroke();
        this.roundedRectPath(ctx, x + 3, y + 3, w - 6, h - 6, 3);
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(255, 236, 190, 0.10)';
        ctx.stroke();
        const inset = Math.max(6, Math.min(9, Math.round(h * 0.18)));
        const spots = [
            [x + inset, y + inset],
            [x + w - inset, y + inset],
            [x + inset, y + h - inset],
            [x + w - inset, y + h - inset]
        ];
        for (const [rx, ry] of spots) {
            ctx.beginPath();
            ctx.arc(rx, ry, 2.2, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(176, 148, 84, 0.9)';
            ctx.fill();
            ctx.beginPath();
            ctx.arc(rx - 0.7, ry - 0.7, 0.9, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(255, 244, 214, 0.8)';
            ctx.fill();
        }
        ctx.restore();
    }
    
    setShootState(shootTimer, recoil) {
        this.shootTimer = shootTimer;
        this.recoil = recoil;
    }
    
    render(canvas, ctx, width, height, keys, player, weapon, map, TILE_SIZE, MAP_WIDTH, MAP_HEIGHT, enemies, loot, coins, weaponPickups, coinsCollected, score, health, isGameOver, gameOverTime, gameOverWin, enemiesKilled, currentLevel = 1, deltaTime = 5.56, effects = null) {
        // Вычисляем смещение камеры для эффекта покачивания (Bobbing)
        let cameraBobY = 0;
        let cameraBobX = 0;
        
        const totalSpeed = Math.sqrt(
            player.forwardSpeed * player.forwardSpeed +
            player.strafeSpeed * player.strafeSpeed
        );
        const isRunning = keys['ShiftLeft'] || keys['ShiftRight'];
        const currentMaxSpeed = isRunning ? player.runSpeed : player.walkSpeed;
        const speedRatio = totalSpeed / currentMaxSpeed;
        
        const maxBobbingAmplitude = 2;
        const minBobbingAmplitude = 1;
        const bobbingAmplitude = minBobbingAmplitude + (maxBobbingAmplitude - minBobbingAmplitude) * speedRatio;
        cameraBobY = Math.sin(player.bobbing.phase) * bobbingAmplitude;
        
        const bobValue = Math.sin(player.bobbing.phase);
        if (bobValue < -0.5 && speedRatio > 0.8) {
            const shakeIntensity = (bobValue + 0.5) * 2;
            const shakeFrequency = isRunning ? 2 : 5;
            const shakeAmplitude = isRunning ? 3 : 1;
            cameraBobX = Math.sin(player.bobbing.phase * shakeFrequency) * shakeAmplitude * shakeIntensity;
        }

        // Добавляем тряску от получения урона
        const damageShake = this.getDamageShakeOffset(player);
        cameraBobX += damageShake.x;
        cameraBobY += damageShake.y;
        
        // Добавляем тряску от отдачи оружия
        const weaponShake = this.getWeaponShakeOffset();
        cameraBobX += weaponShake.x;
        cameraBobY += weaponShake.y;
        
        // Добавляем тряску от перезарядки
        const reloadShake = this.getReloadShakeOffset();
        cameraBobX += reloadShake.x;
        cameraBobY += reloadShake.y;
        
        // console.log(`📷 Camera Shake X: ${cameraBobX.toFixed(2)}, Y: ${cameraBobY.toFixed(2)}`);

        // 1. Очистка и отрисовка пола/потолка
        const visualTheme = this.getLevelVisualTheme(currentLevel);
        const horizonY = height / 2 + cameraBobY;
        ctx.fillStyle = visualTheme.ceiling;
        ctx.fillRect(0, 0, width, horizonY);
        ctx.fillStyle = visualTheme.floor;
        ctx.fillRect(0, horizonY, width, height - horizonY);

        // 2. Raycasting
        const zBuffer = this.renderWalls(ctx, width, height, horizonY, player, map, TILE_SIZE, cameraBobX, currentLevel);

        // 3. Глобальный слой тумана
        const fogRgb = visualTheme.fog.join(', ');
        const fogGradient = ctx.createLinearGradient(0, 0, 0, height);
        fogGradient.addColorStop(0, `rgba(${fogRgb}, 0.3)`);
        fogGradient.addColorStop(0.5, `rgba(${fogRgb}, 0.7)`);
        fogGradient.addColorStop(1, `rgba(${fogRgb}, 0.3)`);
        ctx.fillStyle = fogGradient;
        ctx.fillRect(0, 0, width, height);

        // 4. Миникарта
        this.renderMinimap(ctx, width, height, player, map, loot, coins, weaponPickups, TILE_SIZE, MAP_WIDTH, MAP_HEIGHT, currentLevel);

        // 5. Враги
        this.renderEnemies(ctx, zBuffer, horizonY, cameraBobX, player, enemies);
        
        // 6. Лут
        this.renderLoot(ctx, zBuffer, horizonY, cameraBobX, player, loot);
        
        // 6.5. Монеты
        this.renderCoins(ctx, zBuffer, horizonY, cameraBobX, player, coins);
        
        // 6.6. Выпавшее оружие (автомат / ракетница)
        this.renderWeaponPickups(ctx, zBuffer, horizonY, cameraBobX, player, weaponPickups);

        // 6.7. Мировые частицы эффектов (искры/дым от попаданий)
        if (effects) {
            effects.renderWorld(ctx, player, zBuffer, horizonY, cameraBobX, width, height);
        }

        // 7. Оружие
        this.renderWeapon(ctx, width, height, keys, player, weapon);
        
        // 7.1. Экранно-пространственные частицы (дым от ствола)
        if (effects) {
            effects.renderScreen(ctx, width, height);
        }
        
        // 7.5. Обновляем тряску от урона
        this.updateDamageShake(deltaTime);
        
        // 7.55. Обновляем тряску от отдачи оружия
        this.updateWeaponShake(deltaTime);
        
        // 7.56. Обновляем тряску от перезарядки
        this.updateReloadShake(deltaTime);
        
        // 7.6. Виньетки
        this.drawVignettes(ctx, width, height, player, deltaTime);
        
        // 7.65. Полноэкранная вспышка (выстрел из ракетницы)
        this.updateScreenFlash(deltaTime);
        this.drawScreenFlash(ctx, width, height);
        
        // 8. Счётчик очков
        this.renderScore(ctx, width, coinsCollected);
        
        // 9. Здоровье
        this.renderHealth(ctx, height, health, player.maxHealth);
        
        // 10. Патроны
        this.renderAmmo(ctx, width, height, weapon);
    
        // 11. Уровень
        this.renderLevel(ctx, width, currentLevel);
        
        // 12. Game Over
        if (isGameOver) {
            this.renderGameOver(ctx, width, height, gameOverWin, coinsCollected, enemiesKilled, currentLevel);
        }
        
        return zBuffer;
    }
    
    renderWalls(ctx, width, height, horizonY, player, map, TILE_SIZE, cameraBobX = 0, currentLevel = 1) {
        const numRays = width;
        const rayStep = player.fov / numRays;
        const zBuffer = new Array(numRays).fill(0);
        const wallTexture = this.getWallTexture(currentLevel);
        const wallTextureDark = this.getWallTexture(currentLevel, true);
        const fogPalette = this.getFogPalette(currentLevel);

        ctx.save();
        ctx.imageSmoothingEnabled = false;

        // По одному лучу на каждый пиксель экрана — без пропусков (нет gap-артефактов)
        // Индекс луча смещён на cameraBobX: rayIndex = screenX - cameraBobX
        // Направление и величина совпадают со спрайтами, которые тоже делают +cameraBobX
        for (let screenX = 0; screenX < numRays; screenX++) {
            const rayIndex = screenX - cameraBobX;
            const rayAngle = (player.angle - player.fov / 2) + (rayIndex * rayStep);

            let rayDirX = Math.cos(rayAngle);
            let rayDirY = Math.sin(rayAngle);

            let mapX = Math.floor(player.x / TILE_SIZE);
            let mapY = Math.floor(player.y / TILE_SIZE);

            const deltaDistX = Math.abs(1 / rayDirX);
            const deltaDistY = Math.abs(1 / rayDirY);

            let stepX, stepY;
            let sideDistX, sideDistY;

            if (rayDirX < 0) {
                stepX = -1;
                sideDistX = (player.x / TILE_SIZE - mapX) * deltaDistX;
            } else {
                stepX = 1;
                sideDistX = (mapX + 1 - player.x / TILE_SIZE) * deltaDistX;
            }

            if (rayDirY < 0) {
                stepY = -1;
                sideDistY = (player.y / TILE_SIZE - mapY) * deltaDistY;
            } else {
                stepY = 1;
                sideDistY = (mapY + 1 - player.y / TILE_SIZE) * deltaDistY;
            }

            let hit = false;
            let side = 0;

            while (!hit) {
                if (sideDistX < sideDistY) {
                    sideDistX += deltaDistX;
                    mapX += stepX;
                    side = 0;
                } else {
                    sideDistY += deltaDistY;
                    mapY += stepY;
                    side = 1;
                }

                if (map[mapY] && map[mapX] && map[mapY][mapX] > 0) {
                    hit = true;
                } else if (mapY < 0 || mapY >= map.length || mapX < 0 || mapX >= map[0].length) {
                    hit = true;
                    side = 0;
                }
            }

            let perpWallDist;
            if (side === 0) {
                perpWallDist = (sideDistX - deltaDistX);
            } else {
                perpWallDist = (sideDistY - deltaDistY);
            }

            zBuffer[screenX] = perpWallDist;

            const lineHeight = height / perpWallDist;
            const drawStart = horizonY - lineHeight / 2;

            let wallX;
            if (side === 0) {
                wallX = player.y / TILE_SIZE + perpWallDist * rayDirY;
            } else {
                wallX = player.x / TILE_SIZE + perpWallDist * rayDirX;
            }
            wallX -= Math.floor(wallX);

            let textureX = Math.floor(wallX * WALL_TEXTURE_SIZE);
            if ((side === 0 && rayDirX > 0) || (side === 1 && rayDirY < 0)) {
                textureX = WALL_TEXTURE_SIZE - textureX - 1;
            }

            ctx.drawImage(
                side === 1 ? wallTextureDark : wallTexture,
                textureX, 0, 1, WALL_TEXTURE_SIZE,
                screenX, drawStart, 1, lineHeight
            );

            let fogFactor = (perpWallDist - FOG_MIN_DIST) * FOG_INV_RANGE;
            if (fogFactor > 0) {
                if (fogFactor > 1) fogFactor = 1;
                ctx.fillStyle = fogPalette[(fogFactor * (FOG_STEPS - 1) + 0.5) | 0];
                ctx.fillRect(screenX, drawStart, 1, lineHeight);
            }
        }

        ctx.restore();
        return zBuffer;
    }
    
    renderMinimap(ctx, width, height, player, map, loot, coins, weaponPickups, TILE_SIZE, MAP_WIDTH, MAP_HEIGHT, currentLevel = 1) {
        const aspectRatio = width > height ? width / height : height / width;
        const divisor = aspectRatio >= 2 ? 3 : 4;
        const minimapSize = width > height ? height / divisor : width / divisor;
        const margin = 20;
        const mapScale = minimapSize / Math.max(MAP_WIDTH, MAP_HEIGHT);
        const miniSize = TILE_SIZE * mapScale;
        
        const startX = margin;
        const startY = margin;

        this.drawPanel(ctx, startX, startY, minimapSize, minimapSize);

        ctx.fillStyle = this.getLevelVisualTheme(currentLevel).minimap;
        for (let y = 0; y < MAP_HEIGHT; y++) {
            for (let x = 0; x < MAP_WIDTH; x++) {
                if (map[y][x] === 1) {
                    ctx.fillRect(startX + x * mapScale, startY + y * mapScale, mapScale, mapScale);
                }
            }
        }

        const playerMiniX = startX + (player.x / TILE_SIZE) * mapScale;
        const playerMiniY = startY + (player.y / TILE_SIZE) * mapScale;

        ctx.fillStyle = '#e0342c';
        ctx.beginPath();
        ctx.arc(playerMiniX, playerMiniY, mapScale / 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.strokeStyle = '#e0342c';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(playerMiniX, playerMiniY);
        ctx.lineTo(playerMiniX + Math.cos(player.angle) * mapScale * 2, playerMiniY + Math.sin(player.angle) * mapScale * 2);
        ctx.stroke();

        for (let item of loot) {
            const itemMiniX = startX + (item.x / TILE_SIZE) * mapScale;
            const itemMiniY = startY + (item.y / TILE_SIZE) * mapScale;
            const s = Math.max(5, mapScale * 0.5);
            ctx.fillStyle = '#f5f0e0';
            ctx.fillRect(itemMiniX - s / 2, itemMiniY - s / 2, s, s);
            ctx.fillStyle = '#d63a30';
            ctx.fillRect(itemMiniX - s / 6, itemMiniY - s * 0.36, s / 3, s * 0.72);
            ctx.fillRect(itemMiniX - s * 0.36, itemMiniY - s / 6, s * 0.72, s / 3);
        }

        for (let coin of coins) {
            const coinMiniX = startX + (coin.x / TILE_SIZE) * mapScale;
            const coinMiniY = startY + (coin.y / TILE_SIZE) * mapScale;
            ctx.fillStyle = '#FFD700';
            ctx.beginPath();
            ctx.arc(coinMiniX, coinMiniY, mapScale / 3, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = 'rgba(122, 86, 15, 0.9)';
            ctx.lineWidth = 1;
            ctx.stroke();
        }

        for (let pickup of weaponPickups) {
            const pickupMiniX = startX + (pickup.x / TILE_SIZE) * mapScale;
            const pickupMiniY = startY + (pickup.y / TILE_SIZE) * mapScale;
            ctx.fillStyle = pickup.weaponId === 'rocketLauncher' ? '#ff8c42' : '#9ad1ff';
            ctx.beginPath();
            ctx.arc(pickupMiniX, pickupMiniY, Math.max(2, mapScale / 2), 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)';
            ctx.lineWidth = 1;
            ctx.stroke();
        }
    }
    
    renderEnemies(ctx, zBuffer, horizonY, cameraBobX, player, enemies) {
        // Сортировка по убыванию расстояния: дальние рисуются первыми,
        // ближние — поверх, чтобы ближний враг перекрывал дальний
        const sortedEnemies = enemies
            .filter(e => !e.isDead)
            .sort((a, b) => {
                const da = (a.x - player.x) ** 2 + (a.y - player.y) ** 2;
                const db = (b.x - player.x) ** 2 + (b.y - player.y) ** 2;
                return db - da;
            });

        ctx.imageSmoothingEnabled = false;

        for (let enemy of sortedEnemies) {

            const dx = enemy.x - player.x;
            const dy = enemy.y - player.y;
            const dist = Math.sqrt(dx * dx + dy * dy);

            const angleToEnemy = Math.atan2(dy, dx);
            let angleDiff = angleToEnemy - player.angle;

            while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
            while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;

            if (Math.abs(angleDiff) < player.fov / 2 && dist > 10) {
                const screenX = (0.5 * (angleDiff / (player.fov / 2)) + 0.5) * this.width + cameraBobX;
                const spriteHeight = this.height * (enemy.height || 100) / dist;
                const spriteWidth = spriteHeight * (ENEMY_SPRITE_W / ENEMY_SPRITE_H);

                const spriteLeft = Math.max(0, Math.floor(screenX - spriteWidth / 2));
                const spriteRight = Math.min(this.width, Math.ceil(screenX + spriteWidth / 2));

                // Стопы — точно на уровне пола на дистанции врага:
                // низ стены на расстоянии dist лежит в horizonY + (height / dist) * 32,
                // а spriteHeight = height * 50 / dist, т.е. 0.64 * spriteHeight
                const feetY = horizonY + spriteHeight * 0.64;
                const spriteTopY = feetY - spriteHeight;

                // Поза: выстрел (вспышка) / прицеливание (ствол поворачивается
                // на игрока) / боевая стойка (оружие вбок)
                let pose;
                if (enemy.shootFlashTime > 0) {
                    pose = 'shoot';
                } else if (enemy.isAiming) {
                    // Прогресс поворота (0..1) по таймеру прицеливания
                    const total = enemy.aimingDelay || 1;
                    const progress = Math.max(0, Math.min(1, 1 - enemy.aimingTimer / total));
                    pose = progress < 0.5 ? 'aim1' : 'aim2';
                } else {
                    pose = 'combat';
                }
                const sprite = this.getEnemySprite(enemy.enemyType, enemy.isHit, pose);

                // По одному 1-пиксельному срезу спрайта на столбец экрана,
                // с проверкой zBuffer — стены корректно перекрывают врага
                for (let screenXPos = spriteLeft; screenXPos < spriteRight; screenXPos++) {
                    if (dist >= zBuffer[screenXPos] * 64) continue;
                    const relativeX = (screenXPos - screenX + spriteWidth / 2) / spriteWidth;
                    if (relativeX < 0 || relativeX >= 1) continue;
                    const srcX = Math.min(ENEMY_SPRITE_W - 1, Math.floor(relativeX * ENEMY_SPRITE_W));
                    ctx.drawImage(sprite, srcX, 0, 1, ENEMY_SPRITE_H, screenXPos, spriteTopY, 1, spriteHeight);
                }
            }
        }

        ctx.imageSmoothingEnabled = true;
    }

    getEnemySprite(type, isHit, pose = 'combat') {
        if (!this._enemySpriteCache) this._enemySpriteCache = {};
        const safeType = type || 'normal';
        const key = safeType + '|' + (isHit ? 1 : 0) + '|' + pose;
        if (this._enemySpriteCache[key]) return this._enemySpriteCache[key];

        let sprite;
        if (isHit) {
            sprite = document.createElement('canvas');
            sprite.width = ENEMY_SPRITE_W;
            sprite.height = ENEMY_SPRITE_H;
            const g = sprite.getContext('2d');
            g.drawImage(this.getEnemySprite(safeType, false, pose), 0, 0);
            // Красная подсветка по контуру спрайта (только непустые пиксели)
            g.globalCompositeOperation = 'source-atop';
            g.fillStyle = 'rgba(255, 45, 40, 0.5)';
            g.fillRect(0, 0, ENEMY_SPRITE_W, ENEMY_SPRITE_H);
            g.globalCompositeOperation = 'source-over';
            // "X" на глазах
            g.fillStyle = '#ff2f2f';
            for (let i = 0; i <= 14; i++) {
                const x = 25 + i;
                const y1 = 27 + i * (10 / 14);
                const y2 = 37 - i * (10 / 14);
                g.fillRect(x, y1 - 1, 2, 3);
                g.fillRect(x, y2 - 1, 2, 3);
            }
        } else {
            sprite = this.buildEnemySprite(safeType, pose);
        }

        this._enemySpriteCache[key] = sprite;
        return sprite;
    }

    buildEnemySprite(type, pose = 'combat') {
        const palettes = {
            normal: {
                uniform: '#5c6b33', uniformDark: '#3c471f',
                helmet: '#4d5c2a', helmetDark: '#333f1c',
                skin: '#d9a06b', skinDark: '#a97a4d',
                boots: '#232323', bootLight: '#4a4a4a',
                belt: '#3b2d1c', buckle: '#9a8a52',
                gun: '#2a2a2a', wood: '#5c4023'
            },
            coward: {
                uniform: '#7a8155', uniformDark: '#565c39',
                helmet: '#8a7a52', helmetDark: '#66593a',
                skin: '#d9a06b', skinDark: '#a97a4d',
                boots: '#2a2a2a', bootLight: '#545454',
                belt: '#4a3a24', buckle: '#a8985f',
                gun: '#2f2f2f', wood: '#66492a'
            },
            assault: {
                uniform: '#46522c', uniformDark: '#2c351a',
                helmet: '#2f3a1e', helmetDark: '#1d2511',
                skin: '#d9a06b', skinDark: '#a97a4d',
                boots: '#1d1d1d', bootLight: '#424242',
                belt: '#2f2416', buckle: '#8f7f49',
                gun: '#1f1f1f', wood: '#4d341d'
            }
        };
        const p = palettes[type] || palettes.normal;

        const canvas = document.createElement('canvas');
        canvas.width = ENEMY_SPRITE_W;
        canvas.height = ENEMY_SPRITE_H;
        const g = canvas.getContext('2d');
        const R = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };

        // Шея (под воротником)
        R(28, 38, 8, 6, p.skinDark);

        // Ноги
        R(19, 82, 12, 34, p.uniform);
        R(19, 82, 2, 34, p.uniformDark);
        R(34, 82, 12, 34, p.uniform);
        R(44, 82, 2, 34, p.uniformDark);
        R(19, 108, 12, 4, p.uniformDark);
        R(34, 108, 12, 4, p.uniformDark);

        // Ботинки
        R(17, 112, 14, 14, p.boots);
        R(33, 112, 14, 14, p.boots);
        R(16, 120, 15, 6, p.boots);
        R(33, 120, 15, 6, p.boots);
        R(17, 112, 14, 2, p.bootLight);
        R(33, 112, 14, 2, p.bootLight);

        // Туловище
        R(17, 42, 30, 40, p.uniform);
        R(17, 42, 2, 40, p.uniformDark);
        R(45, 42, 2, 40, p.uniformDark);
        R(31, 46, 2, 34, p.uniformDark);
        R(30, 52, 4, 2, p.belt);
        R(30, 62, 4, 2, p.belt);
        R(30, 72, 4, 2, p.belt);
        R(24, 42, 16, 4, p.uniformDark);

        // Пояс с пряжкой
        R(17, 76, 30, 5, p.belt);
        R(29, 77, 6, 3, p.buckle);

        if (pose === 'shoot') {
            // Выстрел: винтовка направлена прямо на игрока (дуло к камере),
            // дуло крупнее — отдача на камеру.
            const s = 1;

            // Плечи
            R(9, 44, 8, 13, p.uniform);
            R(9, 44, 2, 13, p.uniformDark);
            R(47, 44, 8, 13, p.uniform);
            R(53, 44, 2, 13, p.uniformDark);
            if (type === 'assault') {
                R(47, 50, 8, 5, '#b3241f');
            }

            // Предплечья, вытянутые вперёд (к камере)
            R(12, 54, 11, 8, p.uniform);
            R(12, 54, 11, 2, p.uniformDark);
            R(41, 54, 11, 8, p.uniform);
            R(41, 54, 11, 2, p.uniformDark);

            // Ствольная коробка (видна вокруг ствола)
            R(24 - s, 51 - s, 16 + 2 * s, 16 + 2 * s, p.gun);
            R(24 - s, 51 - s, 16 + 2 * s, 2, 'rgba(0, 0, 0, 0.3)');
            R(24 - s, 65 + s, 16 + 2 * s, 2, 'rgba(0, 0, 0, 0.3)');

            // Дуло (смотрит прямо на нас)
            const C = (x, y, r, c) => {
                g.fillStyle = c;
                g.beginPath();
                g.arc(x, y, r, 0, Math.PI * 2);
                g.fill();
            };
            C(32, 59, 6 + s, p.gun);
            C(32, 59, 6 + s, 'rgba(255, 255, 255, 0.12)');
            C(32, 59, 4 + s, '#161616');
            C(32, 59, 2 + s, '#050505');
            R(28, 54, 2, 2, 'rgba(255, 255, 255, 0.35)');

            // Кисти рук по бокам от ствола
            R(21, 57, 5, 9, p.skin);
            R(21, 57, 5, 2, p.skinDark);
            R(38, 57, 5, 9, p.skin);
            R(38, 57, 5, 2, p.skinDark);

            // Вспышка выстрела — звезда из дула
            R(29, 38, 6, 42, 'rgba(255, 190, 50, 0.95)');
            R(12, 56, 40, 6, 'rgba(255, 190, 50, 0.95)');
            R(24, 48, 16, 22, 'rgba(255, 220, 120, 1)');
            R(28, 52, 8, 14, '#fff3c0');
            R(30, 55, 4, 8, '#fffbe8');
        } else if (pose === 'aim1' || pose === 'aim2') {
            // Промежуточные позы: ствол поворачивается к игроку
            this.drawAimingGun(g, p, type, pose === 'aim1' ? 0.35 : 0.7);
        } else {
            // Боевая стойка: винтовка горизонтально у груди, дуло вправо.
            // Плечи
            R(9, 44, 8, 17, p.uniform);
            R(9, 44, 2, 17, p.uniformDark);
            R(47, 44, 8, 17, p.uniform);
            R(53, 44, 2, 17, p.uniformDark);
            if (type === 'assault') {
                R(47, 52, 8, 5, '#b3241f');
            }

            // Предплечья, идущие к винтовке
            R(11, 56, 13, 8, p.uniform);
            R(11, 56, 13, 2, p.uniformDark);
            R(40, 56, 13, 8, p.uniform);
            R(40, 56, 13, 2, p.uniformDark);

            // Винтовка
            R(12, 55, 10, 11, p.wood);   // приклад
            R(22, 56, 27, 8, p.gun);      // ствольная коробка
            R(49, 57, 9, 6, p.gun);       // ствол
            R(58, 58, 3, 4, p.gun);       // дульная протрава
            R(44, 53, 4, 3, p.gun);       // прицел
            R(30, 64, 7, 8, p.wood);      // магазин

            // Кисти рук на винтовке
            R(21, 60, 7, 8, p.skin);
            R(21, 60, 7, 2, p.skinDark);
            R(41, 60, 7, 8, p.skin);
            R(41, 60, 7, 2, p.skinDark);
        }

        // Лицо
        R(23, 25, 18, 13, p.skin);
        R(37, 25, 4, 13, p.skinDark);
        R(26, 30, 3, 2, '#141414');
        R(35, 30, 3, 2, '#141414');
        R(29, 35, 6, 1, '#7a4a2a');

        // Головной убор
        if (type === 'coward') {
            R(24, 12, 16, 4, p.helmet);
            R(22, 16, 20, 5, p.helmet);
            R(21, 21, 22, 4, p.helmet);
            R(23, 24, 18, 1, p.helmetDark);
        } else {
            R(26, 8, 12, 4, p.helmet);
            R(23, 12, 18, 5, p.helmet);
            R(21, 17, 22, 5, p.helmet);
            R(19, 22, 26, 3, p.helmet);
            R(19, 24, 26, 1, p.helmetDark);
            R(26, 9, 4, 2, p.helmetDark);
        }

        return canvas;
    }

    /**
     * Промежуточная поза прицеливания: ствол поворачивается из положения
     * "вбок" (t = 0) в положение "прямо на игрока" (t = 1).
     * Чем ближе t к 1, тем короче выглядит ствол (уходит к камере),
     * а дуло — тем крупнее.
     */
    drawAimingGun(g, p, type, t) {
        const R = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
        const C = (x, y, r, c) => {
            g.fillStyle = c;
            g.beginPath();
            g.arc(x, y, r, 0, Math.PI * 2);
            g.fill();
        };
        const L = (a, b) => a + (b - a) * t;

        // Плечи
        R(9, 44, 8, 17, p.uniform);
        R(9, 44, 2, 17, p.uniformDark);
        R(47, 44, 8, 17, p.uniform);
        R(53, 44, 2, 17, p.uniformDark);
        if (type === 'assault') {
            R(47, L(52, 50), 8, 5, '#b3241f');
        }

        // Предплечья
        R(L(11, 12), L(56, 54), L(13, 11), 8, p.uniform);
        R(L(11, 12), L(56, 54), L(13, 11), 2, p.uniformDark);
        R(L(40, 41), L(56, 54), L(13, 11), 8, p.uniform);
        R(L(40, 41), L(56, 54), L(13, 11), 2, p.uniformDark);

        // Геометрия винтовки: ствол укорачивается к камере, дуло растёт
        const xL = L(12, 26);   // левый край (приклад)
        const xR = L(61, 38);   // правый край (дуло)
        const yT = L(56, 50);   // верх ствольной коробки
        const hB = L(8, 18);    // высота ствольной коробки
        const rM = L(2.5, 7);   // радиус дула
        const mx = L(59, 32);   // центр дула

        R(xL, 55, 10, 11, p.wood);                                    // приклад
        R(xL + 9, yT, Math.max(4, xR - xL - 9 - rM), hB, p.gun);      // ствольная коробка
        R(xR - 12, yT + 1, 8, 6, p.gun);                              // ствол
        if (t < 0.8) R(xR - 18, yT - 3, 4, 3, p.gun);                // прицел
        R(L(30, 28), 64, 7, 8, p.wood);                               // магазин
        C(mx, 59, rM, p.gun);
        C(mx, 59, rM * 0.65, '#161616');

        // Кисти рук
        R(21, L(60, 57), 7, 8, p.skin);
        R(21, L(60, 57), 7, 2, p.skinDark);
        R(L(41, 38), L(60, 57), L(7, 5), 8, p.skin);
        R(L(41, 38), L(60, 57), L(7, 5), 2, p.skinDark);
    }
    
    renderLoot(ctx, zBuffer, horizonY, cameraBobX, player, loot) {
        for (let item of loot) {
            const dx = item.x - player.x;
            const dy = item.y - player.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            
            const angleToItem = Math.atan2(dy, dx);
            let angleDiff = angleToItem - player.angle;
            
            while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
            while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
            
            if (Math.abs(angleDiff) < player.fov / 2 && dist > 10 && dist < 800) {
                const screenX = (0.5 * (angleDiff / (player.fov / 2)) + 0.5) * this.width + cameraBobX;
                
                let baseHeight = this.height * 8 / dist;
                let boxColor, crossColor, scale;
                if (item.type === 'big_medkit') {
                    scale = 1.3;
                    boxColor = '#87CEEB';
                    crossColor = '#FF0000';
                } else {
                    scale = 1.0;
                    boxColor = '#FFFFFF';
                    crossColor = '#FF0000';
                }
                
                const spriteHeight = baseHeight * scale;
                const spriteWidth = spriteHeight * 0.8;
                
                const spriteLeft = Math.max(0, Math.floor(screenX - spriteWidth / 2));
                const spriteRight = Math.min(this.width, Math.ceil(screenX + spriteWidth / 2));
                
                ctx.save();
                const spriteTopY = horizonY + spriteHeight * 1.3;
                ctx.translate(screenX, spriteTopY + spriteHeight / 2);
                
                ctx.fillStyle = boxColor;
                for (let screenXPos = spriteLeft; screenXPos < spriteRight; screenXPos++) {
                    if (dist >= zBuffer[screenXPos] * 64) continue;
                    const relativeX = (screenXPos - screenX) / spriteWidth * 2;
                    if (relativeX >= -1 && relativeX <= 1) {
                        ctx.fillRect(screenXPos - screenX, -spriteHeight / 2, 1, spriteHeight);
                    }
                }
                
                ctx.fillStyle = '#404040';
                for (let screenXPos = spriteLeft; screenXPos < spriteRight; screenXPos++) {
                    if (dist >= zBuffer[screenXPos] * 64) continue;
                    const relativeX = (screenXPos - screenX) / spriteWidth * 2;
                    if (relativeX >= -1.0 && relativeX <= -0.96) {
                        ctx.fillRect(screenXPos - screenX, -spriteHeight / 2, 1, spriteHeight);
                    }
                    if (relativeX >= 0.96 && relativeX <= 1.0) {
                        ctx.fillRect(screenXPos - screenX, -spriteHeight / 2, 1, spriteHeight);
                    }
                }
                
                ctx.fillStyle = crossColor;
                const crossSize = spriteHeight * 0.4;
                const crossWidth = crossSize * 0.3;
                
                for (let screenXPos = spriteLeft; screenXPos < spriteRight; screenXPos++) {
                    if (dist >= zBuffer[screenXPos] * 64) continue;
                    const relativeX = (screenXPos - screenX) / spriteWidth * 2;
                    
                    if (relativeX >= -0.15 && relativeX <= 0.15) {
                        ctx.fillRect(screenXPos - screenX, -crossSize / 2, 1, crossSize);
                    }
                    
                    if (relativeX >= -0.5 && relativeX <= 0.5) {
                        ctx.fillRect(screenXPos - screenX, -crossWidth / 2, 1, crossWidth);
                    }
                }
                
                ctx.restore();
            }
        }
    }
    
    renderCoins(ctx, zBuffer, horizonY, cameraBobX, player, coins) {
        for (let coin of coins) {
            const dx = coin.x - player.x;
            const dy = coin.y - player.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            
            const angleToCoin = Math.atan2(dy, dx);
            let angleDiff = angleToCoin - player.angle;
            
            while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
            while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
            
            if (Math.abs(angleDiff) < player.fov / 2 && dist > 10 && dist < 800) {
                const screenX = (0.5 * (angleDiff / (player.fov / 2)) + 0.5) * this.width + cameraBobX;
                
                const baseHeight = this.height * 6 / dist;
                const spriteHeight = baseHeight;
                const spriteWidth = spriteHeight;
                
                const spriteLeft = Math.max(0, Math.floor(screenX - spriteWidth / 2));
                const spriteRight = Math.min(this.width, Math.ceil(screenX + spriteWidth / 2));
            
                ctx.save();
                const spriteTopY = horizonY + spriteHeight * 1.3;
                ctx.translate(screenX, spriteTopY + spriteHeight / 2);
                            
                const radius = spriteHeight / 2;
                            
                for (let screenXPos = spriteLeft; screenXPos < spriteRight; screenXPos++) {
                    // 1. ПРОВЕРКА Z-БУФЕРА (возвращаем на место)
                    if (dist >= zBuffer[screenXPos] * 64) continue;
                
                    const relativeX = (screenXPos - screenX) / radius;
                
                    if (relativeX >= -1 && relativeX <= 1) {
                        const halfHeight = Math.sqrt(1 - relativeX * relativeX) * radius;
                        
                        // 2. РИСУЕМ ВЕРТИКАЛЬНУЮ ПОЛОСКУ С ГРАДИЕНТОМ
                        // Создаем линейный градиент сверху вниз для КАЖДОЙ полоски
                        const lineGrad = ctx.createLinearGradient(0, -halfHeight, 0, halfHeight);
                        
                        // Магия: меняем яркость в зависимости от X (горизонтальный объем)
                        // и добавляем блик в конкретной области
                        let brightness = 1 - Math.abs(relativeX + 0.3) * 0.5; // Базовое затенение по бокам
                        
                        if (relativeX > -0.6 && relativeX < -0.2) {
                            // Если мы в зоне блика, осветляем полоску сверху
                            lineGrad.addColorStop(0, '#FFFACD'); // Блик сверху
                            lineGrad.addColorStop(0.4, '#FFD700'); // Переход в золото
                            lineGrad.addColorStop(1, '#B8860B');   // Тень внизу
                        } else {
                            lineGrad.addColorStop(0, '#FFD700');   // Просто золото
                            lineGrad.addColorStop(1, '#B8860B');   // Тень внизу
                        }
                    
                        ctx.fillStyle = lineGrad;
                        ctx.fillRect(screenXPos - screenX, -halfHeight, 1, halfHeight * 2);
                    }
                }
                ctx.restore();
            }
        }
    }
    
    /**
     * Отрисовка оружия, выпавшего из врагов (пикап на земле)
     */
    renderWeaponPickups(ctx, zBuffer, horizonY, cameraBobX, player, weaponPickups) {
        for (let pickup of weaponPickups) {
            const dx = pickup.x - player.x;
            const dy = pickup.y - player.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            
            const angleToPickup = Math.atan2(dy, dx);
            let angleDiff = angleToPickup - player.angle;
            
            while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
            while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
            
            if (Math.abs(angleDiff) < player.fov / 2 && dist > 10 && dist < 800) {
                const screenX = (0.5 * (angleDiff / (player.fov / 2)) + 0.5) * this.width + cameraBobX;
                
                const spriteHeight = this.height * 10 / dist;
                const spriteWidth = spriteHeight * 1.6;
                
                const spriteLeft = Math.max(0, Math.floor(screenX - spriteWidth / 2));
                const spriteRight = Math.min(this.width, Math.ceil(screenX + spriteWidth / 2));
                
                const isRocket = pickup.weaponId === 'rocketLauncher';
                const bodyColor = isRocket ? '#5a6444' : '#3a3a3a';
                const stockColor = isRocket ? '#39402c' : '#3a2a1a';
                const accentColor = isRocket ? '#ff8c42' : '#9ad1ff';
                
                ctx.save();
                const spriteTopY = horizonY + spriteHeight * 1.3;
                ctx.translate(screenX, spriteTopY + spriteHeight / 2);
                
                // Подсветка под оружием
                ctx.fillStyle = isRocket ? 'rgba(255, 140, 66, 0.25)' : 'rgba(154, 209, 255, 0.25)';
                for (let screenXPos = spriteLeft; screenXPos < spriteRight; screenXPos++) {
                    if (dist >= zBuffer[screenXPos] * 64) continue;
                    const relativeX = (screenXPos - screenX) / (spriteWidth / 2);
                    if (relativeX >= -1 && relativeX <= 1) {
                        const glowHalf = Math.sqrt(Math.max(0, 1 - relativeX * relativeX)) * spriteHeight * 0.16;
                        ctx.fillRect(screenXPos - screenX, spriteHeight * 0.42 - glowHalf, 1, glowHalf * 2);
                    }
                }
                
                // Корпус (горизонтальная труба/ствол)
                for (let screenXPos = spriteLeft; screenXPos < spriteRight; screenXPos++) {
                    if (dist >= zBuffer[screenXPos] * 64) continue;
                    const relativeX = (screenXPos - screenX) / (spriteWidth / 2);
                    if (relativeX >= -0.85 && relativeX <= 0.85) {
                        ctx.fillStyle = bodyColor;
                        ctx.fillRect(screenXPos - screenX, -spriteHeight * 0.14, 1, spriteHeight * 0.28);
                    }
                }
                
                // Приклад / задняя часть
                for (let screenXPos = spriteLeft; screenXPos < spriteRight; screenXPos++) {
                    if (dist >= zBuffer[screenXPos] * 64) continue;
                    const relativeX = (screenXPos - screenX) / (spriteWidth / 2);
                    if (relativeX >= -0.95 && relativeX <= -0.7) {
                        ctx.fillStyle = stockColor;
                        ctx.fillRect(screenXPos - screenX, -spriteHeight * 0.28, 1, spriteHeight * 0.56);
                    }
                }
                
                // Акцент на дульной части (ракета / ствол автомата)
                for (let screenXPos = spriteLeft; screenXPos < spriteRight; screenXPos++) {
                    if (dist >= zBuffer[screenXPos] * 64) continue;
                    const relativeX = (screenXPos - screenX) / (spriteWidth / 2);
                    if (isRocket) {
                        if (relativeX >= 0.7 && relativeX <= 0.95) {
                            ctx.fillStyle = accentColor;
                            ctx.fillRect(screenXPos - screenX, -spriteHeight * 0.2, 1, spriteHeight * 0.4);
                        }
                    } else if (relativeX >= 0.85 && relativeX <= 0.95) {
                        ctx.fillStyle = '#1a1a1a';
                        ctx.fillRect(screenXPos - screenX, -spriteHeight * 0.1, 1, spriteHeight * 0.2);
                    }
                }
                
                ctx.restore();
            }
        }
    }
    
    /**
     * Отрисовка текущего оружия.
     * Диспетчер по weapon.def.id: для нового оружия добавьте ветку
     * и спрайт-функцию renderXxxSprite(ctx, weapon).
     */
    renderWeapon(ctx, width, height, keys, player, weapon) {
        const scale = Math.min(width, height) / 800;
        
        const weaponX = width / 2;
        const weaponY = height;
        
        let bobbingOffsetY = 0;
        let bobbingOffsetX = 0;
        
        const totalSpeed = Math.sqrt(
            player.forwardSpeed * player.forwardSpeed +
            player.strafeSpeed * player.strafeSpeed
        );
        const isRunning = keys['ShiftLeft'] || keys['ShiftRight'];
        const currentMaxSpeed = isRunning ? player.runSpeed : player.walkSpeed;
        const speedRatio = totalSpeed / currentMaxSpeed;
        
        const maxBobbingAmplitude = 6;
        const minBobbingAmplitude = 3;
        const bobbingAmplitude = minBobbingAmplitude + (maxBobbingAmplitude - minBobbingAmplitude) * speedRatio;
        bobbingOffsetY = Math.sin(player.bobbing.phase) * bobbingAmplitude;
        
        const bobValue = Math.sin(player.bobbing.phase);
        if (bobValue < -0.5 && speedRatio > 0.8) {
            const shakeIntensity = (bobValue + 0.5) * 2;
            const shakeFrequency = 20;
            const shakeAmplitude = 1.5;
            bobbingOffsetX = Math.sin(player.bobbing.phase * shakeFrequency) * shakeAmplitude * shakeIntensity;
        }
        
        ctx.save();
        ctx.translate(weaponX + bobbingOffsetX, weaponY + weapon.recoil + bobbingOffsetY);
        ctx.scale(scale, scale);
        
        const weaponId = weapon.def ? weapon.def.id : 'pistol';
        switch (weaponId) {
            case 'rifle':
                this.renderRifleSprite(ctx, weapon);
                break;
            case 'rocketLauncher':
                this.renderRocketLauncherSprite(ctx, weapon);
                break;
            case 'pistol':
            default:
                this.renderPistolSprite(ctx, weapon);
                break;
        }

        ctx.restore();
    }
    
    /**
     * Спрайт пистолета (локальные координаты: центр экрана снизу, ствол вверх)
     */
    renderPistolSprite(ctx, weapon) {
        // Рукоять
        ctx.fillStyle = '#1a1a1a';
        ctx.beginPath();
        ctx.moveTo(-35, 0);
        ctx.lineTo(-40, 110);
        ctx.lineTo(40, 110);
        ctx.lineTo(35, 0);
        ctx.closePath();
        ctx.fill();
        
        ctx.fillStyle = '#0d0d0d';
        ctx.fillRect(-30, 40, 60, 55);
        
        // Рама
        ctx.fillStyle = '#4a4a4a';
        ctx.beginPath();
        ctx.moveTo(-42, -15);
        ctx.lineTo(-42, 15);
        ctx.lineTo(42, 15);
        ctx.lineTo(42, -15);
        ctx.closePath();
        ctx.fill();
        
        ctx.fillStyle = '#5a5a5a';
        ctx.fillRect(-40, -20, 80, 12);
        
        // Ствол
        ctx.fillStyle = '#2a2a2a';
        ctx.fillRect(-18, -85, 36, 75);
        
        ctx.fillStyle = '#3a3a3a';
        ctx.fillRect(-14, -85, 28, 75);
        
        ctx.fillStyle = '#000';
        ctx.fillRect(-12, -88, 24, 6);
        
        // Спусковая скоба
        ctx.strokeStyle = '#3a3a3a';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(0, 35, 18, Math.PI, 0);
        ctx.stroke();
        
        ctx.fillStyle = '#000';
        ctx.beginPath();
        ctx.arc(0, 35, 6, Math.PI, 0);
        ctx.fill();
        
        // Затвор
        ctx.fillStyle = '#3d3d3d';
        ctx.fillRect(-45, -35, 90, 25);
        
        ctx.fillStyle = '#2a2a2a';
        ctx.fillRect(-42, -30, 12, 18);
        ctx.fillRect(30, -30, 12, 18);
        
        ctx.fillStyle = '#252525';
        ctx.fillRect(-48, -28, 8, 35);
        ctx.fillRect(40, -28, 8, 35);
        
        // Эффект выстрела
        if (weapon.isShooting && weapon.shootTimer > 5) {
            ctx.fillStyle = 'rgba(255, 200, 50, 0.8)';
            ctx.beginPath();
            ctx.moveTo(-30, -85);
            ctx.lineTo(0, -130);
            ctx.lineTo(30, -85);
            ctx.closePath();
            ctx.fill();
            
            ctx.fillStyle = 'rgba(255, 255, 100, 0.9)';
            ctx.beginPath();
            ctx.moveTo(-18, -85);
            ctx.lineTo(0, -110);
            ctx.lineTo(18, -85);
            ctx.closePath();
            ctx.fill();
            
            ctx.fillStyle = 'rgba(255, 255, 255, 1.0)';
            ctx.beginPath();
            ctx.arc(0, -90, 12, 0, Math.PI * 2);
            ctx.fill();
        }
    }
    
    /**
     * Спрайт автомата (локальные координаты: центр экрана снизу, ствол вверх)
     */
    renderRifleSprite(ctx, weapon) {
        // Приклад
        ctx.fillStyle = '#3a2a1a';
        ctx.beginPath();
        ctx.moveTo(-30, 10);
        ctx.lineTo(-38, 110);
        ctx.lineTo(38, 110);
        ctx.lineTo(30, 10);
        ctx.closePath();
        ctx.fill();
        
        ctx.fillStyle = '#2a1e12';
        ctx.fillRect(-34, 60, 68, 12);
        
        // Цевьё
        ctx.fillStyle = '#2f2f2f';
        ctx.fillRect(-32, -30, 64, 45);
        
        ctx.fillStyle = '#3d3d3d';
        ctx.fillRect(-32, -30, 64, 8);
        
        // Рукоять
        ctx.fillStyle = '#1a1a1a';
        ctx.beginPath();
        ctx.moveTo(-14, 15);
        ctx.lineTo(-22, 78);
        ctx.lineTo(6, 78);
        ctx.lineTo(2, 15);
        ctx.closePath();
        ctx.fill();
        
        // Магазин
        ctx.fillStyle = '#242424';
        ctx.beginPath();
        ctx.moveTo(16, 15);
        ctx.lineTo(28, 62);
        ctx.lineTo(46, 56);
        ctx.lineTo(32, 12);
        ctx.closePath();
        ctx.fill();
        
        // Ствольная коробка
        ctx.fillStyle = '#333333';
        ctx.fillRect(-26, -45, 52, 18);
        
        // Ствол
        ctx.fillStyle = '#2a2a2a';
        ctx.fillRect(-10, -120, 20, 80);
        
        ctx.fillStyle = '#3a3a3a';
        ctx.fillRect(-7, -120, 14, 80);
        
        // Мушка
        ctx.fillStyle = '#1a1a1a';
        ctx.fillRect(-3, -130, 6, 12);
        
        // Дульный срез
        ctx.fillStyle = '#000';
        ctx.fillRect(-8, -124, 16, 6);
        
        // Эффект выстрела
        if (weapon.isShooting && weapon.shootTimer > 3) {
            ctx.fillStyle = 'rgba(255, 200, 50, 0.8)';
            ctx.beginPath();
            ctx.moveTo(-22, -124);
            ctx.lineTo(0, -165);
            ctx.lineTo(22, -124);
            ctx.closePath();
            ctx.fill();
            
            ctx.fillStyle = 'rgba(255, 255, 100, 0.9)';
            ctx.beginPath();
            ctx.moveTo(-12, -124);
            ctx.lineTo(0, -145);
            ctx.lineTo(12, -124);
            ctx.closePath();
            ctx.fill();
            
            ctx.fillStyle = 'rgba(255, 255, 255, 1.0)';
            ctx.beginPath();
            ctx.arc(0, -126, 9, 0, Math.PI * 2);
            ctx.fill();
        }
    }
    
    /**
     * Спрайт ракетницы (локальные координаты: центр экрана снизу, ствол вверх)
     */
    renderRocketLauncherSprite(ctx, weapon) {
        // Задняя раструбная часть
        ctx.fillStyle = '#3a4230';
        ctx.beginPath();
        ctx.ellipse(0, 45, 34, 13, 0, 0, Math.PI * 2);
        ctx.fill();
        
        // Основная труба
        ctx.fillStyle = '#4a5238';
        ctx.fillRect(-28, -105, 56, 150);
        
        ctx.fillStyle = '#5a6444';
        ctx.fillRect(-20, -105, 40, 150);
        
        // Полосы-крепёж на трубе
        ctx.fillStyle = '#39402c';
        ctx.fillRect(-28, -60, 56, 6);
        ctx.fillRect(-28, 0, 56, 6);
        
        // Горловина трубы
        ctx.fillStyle = '#101010';
        ctx.beginPath();
        ctx.ellipse(0, -105, 28, 10, 0, 0, Math.PI * 2);
        ctx.fill();
        
        // Боеголовка ракеты в горловине
        ctx.fillStyle = '#c0392b';
        ctx.beginPath();
        ctx.ellipse(0, -103, 16, 6, 0, 0, Math.PI * 2);
        ctx.fill();
        
        ctx.fillStyle = '#e74c3c';
        ctx.beginPath();
        ctx.ellipse(0, -104, 10, 4, 0, 0, Math.PI * 2);
        ctx.fill();
        
        // Рукоять
        ctx.fillStyle = '#1a1a1a';
        ctx.fillRect(-10, 25, 20, 62);
        
        ctx.fillStyle = '#0d0d0d';
        ctx.fillRect(-8, 35, 16, 45);
        
        // Прицел
        ctx.fillStyle = '#222222';
        ctx.fillRect(-4, -128, 8, 24);
        
        ctx.fillStyle = '#333333';
        ctx.fillRect(-7, -132, 14, 6);
        
        // Эффект выстрела (мощная вспышка)
        if (weapon.isShooting && weapon.shootTimer > 10) {
            // Внешний слой свечения
            const glow = ctx.createRadialGradient(0, -110, 0, 0, -110, 95);
            glow.addColorStop(0, 'rgba(255, 160, 60, 0.5)');
            glow.addColorStop(1, 'rgba(255, 160, 60, 0)');
            ctx.fillStyle = glow;
            ctx.beginPath();
            ctx.arc(0, -110, 95, 0, Math.PI * 2);
            ctx.fill();
            
            ctx.fillStyle = 'rgba(255, 140, 40, 0.85)';
            ctx.beginPath();
            ctx.moveTo(-40, -105);
            ctx.lineTo(0, -185);
            ctx.lineTo(40, -105);
            ctx.closePath();
            ctx.fill();
            
            ctx.fillStyle = 'rgba(255, 200, 80, 0.9)';
            ctx.beginPath();
            ctx.moveTo(-24, -105);
            ctx.lineTo(0, -150);
            ctx.lineTo(24, -105);
            ctx.closePath();
            ctx.fill();
            
            ctx.fillStyle = 'rgba(255, 255, 255, 1.0)';
            ctx.beginPath();
            ctx.arc(0, -110, 16, 0, Math.PI * 2);
            ctx.fill();
        }
    }
    
    drawVignettes(ctx, width, height, player, deltaTime = 5.56) {
        const centerX = width / 2;
        const centerY = height / 2;
        const maxRadius = Math.sqrt(centerX * centerX + centerY * centerY);
        
        // Нормализуем deltaTime к базовым 180 FPS (5.56ms)
        const deltaRatio = deltaTime / 5.56;
        const maxDeltaRatio = 6; // Ограничиваем максимум 6-кратным скачком
        const clampedDeltaRatio = Math.min(deltaRatio, maxDeltaRatio);
        
        function createEdgeVignette(intensity, color) {
            const gradient = ctx.createRadialGradient(
                centerX, centerY, 0,
                centerX, centerY, maxRadius
            );
            gradient.addColorStop(0, `rgba(${color}, 0)`);
            gradient.addColorStop(0.7, `rgba(${color}, 0)`);
            gradient.addColorStop(1, `rgba(${color}, ${intensity})`);
            return gradient;
        }
        
        function createDirectionalVignette(intensity, angle) {
            const centerX_circle = centerX + Math.sin(angle) * width * 1.2;
            const centerY_circle = centerY - Math.cos(angle) * height * 1.2;
            
            const distances = [
                Math.sqrt((0 - centerX_circle) ** 2 + (0 - centerY_circle) ** 2),
                Math.sqrt((width - centerX_circle) ** 2 + (0 - centerY_circle) ** 2),
                Math.sqrt((0 - centerX_circle) ** 2 + (height - centerY_circle) ** 2),
                Math.sqrt((width - centerX_circle) ** 2 + (height - centerY_circle) ** 2)
            ];
            const maxDistance = Math.max(...distances);
            const radius = maxDistance * 0.75;

            const gradient = ctx.createRadialGradient(centerX_circle, centerY_circle, 0, centerX_circle, centerY_circle, radius);

            gradient.addColorStop(0, `rgba(255, 0, 0, 1.0)`);
            gradient.addColorStop(0.2, `rgba(255, 0, 0, ${intensity * 0.8})`);
            gradient.addColorStop(0.5, `rgba(200, 0, 0, ${intensity * 0.4})`);
            gradient.addColorStop(1, `rgba(0, 0, 0, 0)`);

            return gradient;
        }
        
        // Обновление виньеток (с учётом deltaTime)
        // Темная виньетка
        if (this.vignette.hit.active) {
            this.vignette.hit.intensity -= this.vignette.hit.fadeSpeed * clampedDeltaRatio;
            if (this.vignette.hit.intensity <= 0) {
                this.vignette.hit.intensity = 0;
                this.vignette.hit.active = false;
            }
        }
        
        // Темно-красная виньетка низкого здоровья - обновляется динамически
        if (player && player.health <= this.vignette.lowHealth.minHealthThreshold) {
            this.vignette.lowHealth.active = true;
            this.vignette.lowHealth.intensity = Math.max(0, 1 - player.health / this.vignette.lowHealth.minHealthThreshold);
        } else {
            this.vignette.lowHealth.active = false;
            this.vignette.lowHealth.intensity = Math.max(0, this.vignette.lowHealth.intensity - 0.02 * clampedDeltaRatio);
        }
        
        // Направленная виньетка
        if (this.vignette.directional.active) {
            this.vignette.directional.intensity -= this.vignette.directional.fadeSpeed * clampedDeltaRatio;
            if (this.vignette.directional.intensity <= 0) {
                this.vignette.directional.intensity = 0;
                this.vignette.directional.active = false;
            }
        }
        
        // Отрисовка виньеток
        if (this.vignette.hit.active && this.vignette.hit.intensity > 0) {
            ctx.fillStyle = createEdgeVignette(this.vignette.hit.intensity, '0, 0, 0');
            ctx.fillRect(0, 0, width, height);
        }
        
        if (this.vignette.lowHealth.active && this.vignette.lowHealth.intensity > 0) {
            ctx.fillStyle = createEdgeVignette(this.vignette.lowHealth.intensity * 0.8, '100, 0, 0');
            ctx.fillRect(0, 0, width, height);
        }
        
        if (this.vignette.directional.active && this.vignette.directional.intensity > 0) {
            let relativeAngle = this.vignette.directional.absoluteAngle - player.angle;
            while (relativeAngle < -Math.PI) relativeAngle += Math.PI * 2;
            while (relativeAngle > Math.PI) relativeAngle -= Math.PI * 2;
            ctx.fillStyle = createDirectionalVignette(this.vignette.directional.intensity, relativeAngle);
            ctx.fillRect(0, 0, width, height);
        }
    }
    
    activateHitVignette() {
        this.vignette.hit.active = true;
        this.vignette.hit.intensity = this.vignette.hit.maxIntensity;
    }
    
    activateDirectionalVignette(absoluteAttackAngle) {
        this.vignette.directional.active = true;
        this.vignette.directional.intensity = this.vignette.directional.maxIntensity;
        this.vignette.directional.absoluteAngle = absoluteAttackAngle;
    }
    
    activateLowHealthVignette(intensity) {
        this.vignette.lowHealth.active = true;
        this.vignette.lowHealth.intensity = intensity;
    }

    activateDamageShake(duration = 300, maxOffset = 30, attackAngle = null) {
        this.damageShake.active = true;
        this.damageShake.duration = duration;
        this.damageShake.totalDuration = duration;
        this.damageShake.maxOffset = maxOffset;
        this.damageShake.attackAngle = attackAngle;
        
        if (attackAngle !== null) {
            // Вычисляем смещение на основе угла атаки относительно направления взгляда игрока
            // Этот метод будет вызываться с абсолютным углом врага
            // Но getDamageShakeOffset получает смещение относительно камеры
            this.damageShake.absoluteAttackAngle = attackAngle;
        } else {
            this.damageShake.absoluteAttackAngle = null;
        }
        console.log(`📷 Damage Shake Activated: duration=${duration}ms, maxOffset=${maxOffset}, absoluteAttackAngle=${attackAngle}`);
    }

    updateDamageShake(deltaTime) {
        if (this.damageShake.active) {
            const deltaRatio = deltaTime / 5.56;
            const clampedDeltaRatio = Math.min(deltaRatio, 6);
            this.damageShake.duration -= clampedDeltaRatio * 5.56;
            
            if (this.damageShake.duration <= 0) {
                this.damageShake.duration = 0;
                this.damageShake.active = false;
                this.damageShake.offsetX = 0;
                this.damageShake.offsetY = 0;
                this.damageShake.maxOffsetX = 0;
                this.damageShake.maxOffsetY = 0;
            }
        }
    }

    getDamageShakeOffset(player = null) {
        if (!this.damageShake.active) {
            return { x: 0, y: 0 };
        }

        // Вычисляем базовое смещение на основе направления атаки
        let offsetX = 0;
        let offsetY = 0;
        
        if (this.damageShake.absoluteAttackAngle !== null && player !== null) {
            // Вычисляем относительный угол атаки (угол врага относительно направления взгляда игрока)
            let relativeAngle = this.damageShake.absoluteAttackAngle - player.angle;
            while (relativeAngle < -Math.PI) relativeAngle += Math.PI * 2;
            while (relativeAngle > Math.PI) relativeAngle -= Math.PI * 2;
            
            // Смещение камеры в сторону противоположную атаке:
            // - Если атака спереди (relativeAngle ≈ 0), камера смещается вверх (отрицательный Y)
            // - Если атака сзади (relativeAngle ≈ ±π), камера смещается вниз (положительный Y)
            // - Если атака справа (relativeAngle ≈ π/2), камера смещается вправо (положительный X)
            // - Если атака слева (relativeAngle ≈ -π/2), камера смещается влево (отрицательный X)
            
            // cos(relativeAngle) = 1 спереди, -1 сзади
            // sin(relativeAngle) = 1 справа, -1 слева
            
            // Смещение по X: вправо при атаке справа, влево при атаке слева
            offsetX = Math.sin(relativeAngle) * this.damageShake.maxOffset;
            // Смещение по Y: вверх при атаке спереди, вниз при атаке сзади
            offsetY = -Math.cos(relativeAngle) * this.damageShake.maxOffset;
        }
        
        // Вычисляем прогресс (0 = начало, 1 = конец эффекта)
        const progress = 1 - (this.damageShake.duration / this.damageShake.totalDuration);
        
        // Основное смещение камеры с экспоненциальным затуханием
        const decayFactor = Math.exp(-3 * progress);
        const shakeX = offsetX * decayFactor;
        const shakeY = offsetY * decayFactor;
        
        // Боковая тряска (перпендикулярна направлению смещения камеры)
        // Вектор смещения: (offsetX, offsetY)
        // Перпендикулярный вектор (90 градусов): (-offsetY, offsetX)
        // Нормализуем и умножаем на амплитуду боковой тряски
        const magnitude = Math.sqrt(offsetX * offsetX + offsetY * offsetY);
        let sideShakeX = 0;
        let sideShakeY = 0;
        
        if (magnitude > 0) {
            // Нормализованный перпендикулярный вектор
            const perpX = -offsetY / magnitude;
            const perpY = offsetX / magnitude;
            
            // Боковая тряска: максимальна в начале, быстро затухает
            // Используем аналогичную формулу как у тряски от шагов, но с прогрессом
            const sideShakeIntensity = Math.exp(-10 * progress); // Более быстрое затухание для боковой тряски
            const sideShakeFrequency = 10; // Частота боковой тряски
            const sideShakeAmplitude = 8; // Амплитуда боковой тряски (пиксели)
            
            // Синусоидальная боковая тряска
            const sideShakeValue = Math.sin(progress * sideShakeFrequency * Math.PI * 2) * sideShakeAmplitude * sideShakeIntensity;
            
            sideShakeX = perpX * sideShakeValue;
            sideShakeY = perpY * sideShakeValue;
        }
        
        return {
            x: shakeX + sideShakeX,
            y: shakeY + sideShakeY
        };
    }
    
    // --- Методы для полноэкранной вспышки ---
    
    activateScreenFlash(durationMs, rgb) {
        this.screenFlash.active = true;
        this.screenFlash.remaining = durationMs;
        this.screenFlash.duration = durationMs;
        this.screenFlash.rgb = rgb;
    }
    
    updateScreenFlash(deltaTime) {
        if (this.screenFlash.active) {
            this.screenFlash.remaining -= deltaTime;
            if (this.screenFlash.remaining <= 0) {
                this.screenFlash.active = false;
                this.screenFlash.remaining = 0;
            }
        }
    }
    
    drawScreenFlash(ctx, width, height) {
        if (!this.screenFlash.active || this.screenFlash.duration <= 0) return;
        
        const t = Math.max(0, this.screenFlash.remaining / this.screenFlash.duration);
        const intensity = 0.35 * t;
        const centerX = width / 2;
        const centerY = height / 2;
        const maxRadius = Math.sqrt(centerX * centerX + centerY * centerY);
        
        const gradient = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, maxRadius);
        gradient.addColorStop(0, `rgba(${this.screenFlash.rgb}, ${intensity})`);
        gradient.addColorStop(1, `rgba(${this.screenFlash.rgb}, 0)`);
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, width, height);
    }
    
    // --- Методы для тряски от отдачи оружия ---
    
    activateWeaponRecoilShake(duration = 180, maxOffset = 55) {
        this.weaponShake.active = true;
        this.weaponShake.duration = duration;
        this.weaponShake.totalDuration = duration;
        this.weaponShake.maxOffset = maxOffset;
        // console.log(`🔫 Weapon Recoil Shake Activated: duration=${duration}ms, maxOffset=${maxOffset}`);
    }
    
    updateWeaponShake(deltaTime) {
        if (this.weaponShake.active) {
            const deltaRatio = deltaTime / 5.56;
            const clampedDeltaRatio = Math.min(deltaRatio, 6);
            this.weaponShake.duration -= clampedDeltaRatio * 5.56;
            
            if (this.weaponShake.duration <= 0) {
                this.weaponShake.duration = 0;
                this.weaponShake.active = false;
            }
        }
    }
    
    getWeaponShakeOffset() {
        if (!this.weaponShake.active) {
            return { x: 0, y: 0 };
        }
        
        // Для отдачи оружия: смещение строго вверх (отрицательный Y)
        // Угол направления смещения = 0 относительно взгляда игрока (вперёд-вверх)
        const offsetY = this.weaponShake.maxOffset; // Строго вверх
        
        // Вычисляем прогресс (0 = начало, 1 = конец эффекта)
        const progress = 1 - (this.weaponShake.duration / this.weaponShake.totalDuration);
        
        // Основное смещение камеры с экспоненциальным затуханием
        // Используем более быстрое затухание (коэффициент 5 вместо 3) для более резкого эффекта отдачи
        const decayFactor = Math.exp(-5 * progress);
        const shakeY = offsetY * decayFactor;
        
        // Небольшая боковая тряска (меньше чем у damageShake)
        // Для отдачи — боковая тряска очень небольшая, почти незаметная
        const sideShakeAmplitude = 6; // Значительно меньше, чем у damageShake (8)
        const sideShakeFrequency = 15;
        const sideShakeIntensity = Math.exp(-80 * progress); // Более быстрое затухание
        
        const sideShakeX = Math.sin(progress * sideShakeFrequency * Math.PI * 2) * sideShakeAmplitude * sideShakeIntensity;
        
        return {
            x: sideShakeX,
            y: shakeY
        };
    }
    
    // --- Методы для тряски при перезарядке ---
    
    activateReloadShake(duration = 1500, maxOffset = 4) {
        this.reloadShake.active = true;
        this.reloadShake.duration = duration;
        this.reloadShake.totalDuration = duration;
        this.reloadShake.maxOffset = maxOffset;
        this.reloadShake.isFinishBurst = false;
        this.reloadShake.phase = 0;
        console.log(`🔄 Reload Shake Activated: duration=${duration}ms, maxOffset=${maxOffset}`);
    }
    
    activateReloadFinishShake(duration = 200, maxOffset = 10) {
        this.reloadShake.isFinishBurst = true;
        this.reloadShake.finishBurstDuration = duration;
        this.reloadShake.finishBurstTotalDuration = duration;
        this.reloadShake.finishBurstMaxOffset = maxOffset;
        console.log(`🔄 Reload Finish Burst: duration=${duration}ms, maxOffset=${maxOffset}`);
    }
    
    updateReloadShake(deltaTime) {
        // Обновляем основное покачивание
        if (this.reloadShake.active && !this.reloadShake.isFinishBurst) {
            const deltaRatio = deltaTime / 5.56;
            const clampedDeltaRatio = Math.min(deltaRatio, 6);
            this.reloadShake.duration -= clampedDeltaRatio * 5.56;
            
            if (this.reloadShake.duration <= 0) {
                this.reloadShake.duration = 0;
                this.reloadShake.active = false;
            }
        }
        
        // Обновляем финишную вспышку
        if (this.reloadShake.isFinishBurst) {
            const deltaRatio = deltaTime / 5.56;
            const clampedDeltaRatio = Math.min(deltaRatio, 6);
            this.reloadShake.finishBurstDuration -= clampedDeltaRatio * 5.56;
            
            if (this.reloadShake.finishBurstDuration <= 0) {
                this.reloadShake.finishBurstDuration = 0;
                this.reloadShake.isFinishBurst = false;
            }
        }
    }
    
    getReloadShakeOffset() {
        let offsetX = 0;
        let offsetY = 0;
        
        // Основное покачивание при перезарядке (синусоидальное)
        if (this.reloadShake.active && !this.reloadShake.isFinishBurst && this.reloadShake.duration > 0) {
            const phase = ((Date.now() % 1000) / 1000) * Math.PI * 2 * 3; // 3 цикла за секунду
            offsetX = Math.sin(phase) * this.reloadShake.maxOffset;
            offsetY = Math.cos(phase * 0.7) * this.reloadShake.maxOffset * 0.5;
        }
        
        // Финишная вспышка при завершении перезарядки
        if (this.reloadShake.isFinishBurst && this.reloadShake.finishBurstDuration > 0) {
            const progress = 1 - (this.reloadShake.finishBurstDuration / this.reloadShake.finishBurstTotalDuration);
            const decayFactor = Math.exp(-4 * progress);
            
            // Резкий импульс вверх (как щелчок магазина)
            offsetY += this.reloadShake.finishBurstMaxOffset * decayFactor;
            
            // Небольшая случайная компонента по X для реалистичности
            offsetX += Math.sin(progress * 25) * this.reloadShake.finishBurstMaxOffset * 0.5 * decayFactor;
        }
        
        return { x: offsetX, y: offsetY };
    }
    
    renderScore(ctx, width, coinsCollected) {
        const margin = 20;
        const padX = 14;
        const padY = 12;

        const text = `Монеты: ${coinsCollected}`;
        ctx.font = this.hudFont(16);
        const tm = this.measureHudText(ctx, text);

        const w = Math.ceil(tm.width) + padX * 2;
        const h = Math.ceil(tm.height) + padY * 2;
        const px = width - margin - w;
        const py = margin;

        this.drawPanel(ctx, px, py, w, h);

        ctx.fillStyle = '#ffd257';
        ctx.textAlign = 'left';
        ctx.fillText(text, px + padX, py + padY + tm.asc);

        ctx.textAlign = 'left';
    }
    
    renderLevel(ctx, width, currentLevel) {
        const margin = 20;
        const padX = 14;
        const padY = 12;

        const text = `Уровень: ${currentLevel}`;
        ctx.font = this.hudFont(16);
        const tm = this.measureHudText(ctx, text);

        const scoreHeight = Math.ceil(this.measureHudText(ctx, 'Монеты: 10').height) + padY * 2;

        const w = Math.ceil(tm.width) + padX * 2;
        const h = Math.ceil(tm.height) + padY * 2;
        const px = width - margin - w;
        const py = margin + scoreHeight + 14;

        this.drawPanel(ctx, px, py, w, h);

        ctx.fillStyle = '#e8d5a3';
        ctx.textAlign = 'left';
        ctx.fillText(text, px + padX, py + padY + tm.asc);

        ctx.textAlign = 'left';
    }
    
    renderHealth(ctx, height, health, maxHealth) {
        const margin = 20;
        const x = margin;
        const y = height - margin;
        const pw = 150;
        const ph = 45;
        const px = x;
        const py = y - 35;

        this.drawPanel(ctx, px, py, pw, ph);

        const text = `HP: ${Math.floor(health)}/${Math.floor(maxHealth)}`;
        ctx.font = this.hudFont(12);
        const tm = this.measureHudText(ctx, text);

        const crossSize = 20;
        const gap = 10;
        const startX = px + (pw - (crossSize + gap + Math.ceil(tm.width))) / 2;
        const centerY = py + ph / 2;
        const cx = startX + crossSize / 2;

        ctx.fillStyle = '#d63a30';
        ctx.fillRect(cx - 3, centerY - 10, 6, 20);
        ctx.fillRect(cx - 10, centerY - 3, 20, 6);

        ctx.fillStyle = '#e05545';
        ctx.textAlign = 'left';
        ctx.fillText(text, startX + crossSize + gap, centerY + (tm.asc - tm.desc) / 2);

        ctx.textAlign = 'left';
    }
    
    renderAmmo(ctx, width, height, weapon) {
        const margin = 20;
        const x = width - margin;
        const y = height - margin;
        const pw = 110;
        const ph = 45;
        const px = x - 100;
        const py = y - 35;

        this.drawPanel(ctx, px, py, pw, ph);

        const def = weapon.def;
        const isLimited = def && def.limitedAmmo;

        let ammoText = isLimited ? `${weapon.ammo}/${weapon.maxAmmo}` : `${weapon.ammo}/∞`;

        if (weapon.isReloading) {
            ammoText = isLimited ? `-${weapon.maxAmmo}` : '-/∞';
        }

        // Название нового оружия над панелью патронов
        if (def && def.id !== 'pistol') {
            ctx.font = this.hudFont(10);
            ctx.fillStyle = '#e6c66a';
            ctx.textAlign = 'right';
            ctx.fillText(def.name.toUpperCase(), px + pw, py - 6);
            ctx.textAlign = 'left';
        }

        ctx.font = this.hudFont(13);
        const tm = this.measureHudText(ctx, ammoText);

        const iconW = 15;
        const iconH = 23;
        const gap = 10;
        const startX = px + (pw - (iconW + gap + Math.ceil(tm.width))) / 2;
        const centerY = py + ph / 2;
        const bx = startX;
        const by = centerY - iconH / 2;

        ctx.fillStyle = '#d8bd6e';
        ctx.beginPath();
        ctx.moveTo(bx + 5, by + 9);
        ctx.lineTo(bx + 13, by + 9);
        ctx.lineTo(bx + 9, by);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#c9a24a';
        ctx.fillRect(bx + 5, by + 9, 8, 11);
        ctx.fillStyle = '#8a6f33';
        ctx.fillRect(bx + 3, by + 20, 12, 3);

        ctx.fillStyle = '#e6c66a';
        ctx.textAlign = 'left';
        ctx.fillText(ammoText, startX + iconW + gap, centerY + (tm.asc - tm.desc) / 2);

        ctx.textAlign = 'left';
    }
    
    renderGameOver(ctx, width, height, isVictory, coinsCollected, enemiesKilled, currentLevel) {
        ctx.fillStyle = 'rgba(10, 8, 6, 0.85)';
        ctx.fillRect(0, 0, width, height);

        ctx.save();
        ctx.textAlign = 'center';

        const lineY = height / 2 - 140;
        ctx.strokeStyle = 'rgba(176, 148, 84, 0.8)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(width / 2 - 200, lineY);
        ctx.lineTo(width / 2 - 12, lineY);
        ctx.moveTo(width / 2 + 12, lineY);
        ctx.lineTo(width / 2 + 200, lineY);
        ctx.stroke();
        ctx.fillStyle = 'rgba(176, 148, 84, 0.9)';
        ctx.beginPath();
        ctx.moveTo(width / 2, lineY - 7);
        ctx.lineTo(width / 2 + 7, lineY);
        ctx.lineTo(width / 2, lineY + 7);
        ctx.lineTo(width / 2 - 7, lineY);
        ctx.closePath();
        ctx.fill();

        ctx.shadowColor = 'rgba(0, 0, 0, 0.9)';
        ctx.shadowBlur = 8;
        ctx.shadowOffsetY = 3;

        if (isVictory) {
            if (currentLevel >= 10) {
                ctx.fillStyle = '#ffd257';
                ctx.font = this.hudFont(26);
                ctx.fillText('ПОЛНАЯ ПОБЕДА!', width / 2, height / 2 - 100);

                ctx.fillStyle = '#e8e2d0';
                ctx.font = this.hudFont(15);
                ctx.fillText('Вы прошли все 10 уровней!', width / 2, height / 2 - 50);
                ctx.fillText('Игра пройдена!', width / 2, height / 2 - 10);
            } else {
                ctx.fillStyle = '#ffd257';
                ctx.font = this.hudFont(26);
                ctx.fillText(`VICTORY!`, width / 2, height / 2 - 100);

                ctx.fillStyle = '#e8e2d0';
                ctx.font = this.hudFont(15);
                ctx.fillText(`Уровень ${currentLevel} пройден!`, width / 2, height / 2 - 50);

                ctx.font = this.hudFont(14);
                ctx.fillText(`Собранные монеты: ${coinsCollected}`, width / 2, height / 2);
                ctx.fillText(`Убито врагов: ${enemiesKilled}`, width / 2, height / 2 + 30);
            }
        } else {
            ctx.fillStyle = '#d64541';
            ctx.font = this.hudFont(26);
            ctx.fillText('GAME OVER', width / 2, height / 2 - 80);

            ctx.fillStyle = '#e8e2d0';
            ctx.font = this.hudFont(14);
            ctx.fillText(`Уровень: ${currentLevel}`, width / 2, height / 2 - 30);
            ctx.fillText(`Собранные монеты: ${coinsCollected}`, width / 2, height / 2 + 10);
            ctx.fillText(`Убито врагов: ${enemiesKilled}`, width / 2, height / 2 + 40);
        }

        ctx.restore();
    }

    // ===================== МЕНЮ (стартовый экран / пауза) =====================

    /**
     * Отрисовка меню: громкость эффектов и музыки, подсказки по управлению,
     * кнопка «Начать» / «Продолжить»
     * @param {string} kind - 'start', 'pause' или 'resuming'
     * @param {Object} data - { sfxVolume, musicVolume, focus, hover, resumeError, layout }
     */
    renderMenu(ctx, width, height, kind, data) {
        const L = data.layout;
        const s = L.s;
        const isResuming = kind === 'resuming';

        // Тёмный фон поверх игрового мира
        ctx.fillStyle = 'rgba(8, 6, 4, 0.88)';
        ctx.fillRect(0, 0, width, height);

        // Панель в стилистике HUD
        this.drawPanel(ctx, L.panel.x, L.panel.y, L.panel.w, L.panel.h);

        // Заголовок
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        ctx.shadowColor = 'rgba(0, 0, 0, 0.9)';
        ctx.shadowBlur = 8;
        ctx.shadowOffsetY = 3;

        if (kind === 'start') {
            ctx.fillStyle = '#ffd257';
            ctx.font = this.hudFont(Math.max(8, 20 * s));
            ctx.fillText('WOLFENSTEIN CLONE', width / 2, L.titleY);
            ctx.shadowBlur = 0;
            ctx.shadowOffsetY = 0;
            ctx.fillStyle = '#a89a6a';
            ctx.font = this.hudFont(Math.max(6, 9 * s));
            ctx.fillText('RAYCASTER · 10 УРОВНЕЙ', width / 2, L.subtitleY);
        } else {
            ctx.fillStyle = '#ffd257';
            ctx.font = this.hudFont(Math.max(10, 24 * s));
            ctx.fillText(isResuming ? 'ВОЗВРАТ В ИГРУ...' : 'ПАУЗА', width / 2, L.titleY);
        }
        ctx.restore();

        // Секция «Звук»
        this.drawSectionHeading(ctx, 'ЗВУК', L.labelX, L.soundHeadingY,
            L.panel.w - 64 * s, s);

        // Слайдеры громкости
        this.drawMenuSlider(ctx, L.sliders[0], data.sfxVolume,
            data.focus === 1, data.hover === 1, 'ЭФФЕКТЫ', L, s);
        this.drawMenuSlider(ctx, L.sliders[1], data.musicVolume,
            data.focus === 2, data.hover === 2, 'МУЗЫКА', L, s);

        // Секция «Управление»
        this.drawSectionHeading(ctx, 'УПРАВЛЕНИЕ', L.labelX, L.controlsHeadingY,
            L.panel.w - 64 * s, s);

        // Подсказки: клавиатура/мышь и геймпад/тач
        const leftHints = [
            ['W A S D', '— ДВИЖЕНИЕ'],
            ['SHIFT', '— БЕГ'],
            ['МЫШЬ', '— ОБЗОР'],
            ['ЛКМ / 1', '— ОГОНЬ'],
            ['R', '— ПЕРЕЗАРЯДКА'],
            ['ESC', '— ПАУЗА']
        ];
        const rightHints = [
            ['СТИКИ', '— ДВИЖЕНИЕ'],
            ['LB / RT', '— БЕГ / ОГОНЬ'],
            ['B', '— ПЕРЕЗАРЯДКА'],
            ['A', '— РЕСПАУН'],
            ['ТАП', '— ВЫСТРЕЛ'],
            ['КЛИК', '— ЗАХВАТ МЫШИ']
        ];

        for (let i = 0; i < leftHints.length; i++) {
            this.drawHint(ctx, L.labelX, L.hintY0 + i * L.hintStep,
                leftHints[i][0], leftHints[i][1], s);
        }
        for (let i = 0; i < rightHints.length; i++) {
            this.drawHint(ctx, L.hintCol2X, L.hintY0 + i * L.hintStep,
                rightHints[i][0], rightHints[i][1], s);
        }

        // Кнопка «Начать / Продолжить»
        const b = L.button;
        const isFocus = !isResuming && data.focus === 0;
        const isHover = !isResuming && data.hover === 0;

        ctx.save();
        this.roundedRectPath(ctx, b.x, b.y, b.w, b.h, 4 * s);
        if (isFocus || isHover) {
            ctx.fillStyle = isFocus ? 'rgba(255, 210, 87, 0.20)' : 'rgba(146, 120, 62, 0.18)';
            ctx.fill();
        }
        const pulse = isFocus ? 0.7 + 0.3 * Math.sin(Date.now() / 250) : 0.85;
        ctx.lineWidth = 2;
        ctx.strokeStyle = `rgba(255, 210, 87, ${pulse.toFixed(2)})`;
        ctx.stroke();

        const buttonText = kind === 'start' ? 'НАЧАТЬ ИГРУ (ENTER)' :
            isResuming ? 'ВОЗВРАТ В ИГРУ...' : 'ПРОДОЛЖИТЬ (ПРОБЕЛ / КЛИК)';
        ctx.fillStyle = '#ffd257';
        ctx.font = this.hudFont(Math.max(8, 12 * s));
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(buttonText, b.x + b.w / 2, b.y + b.h / 2 + 1);
        ctx.restore();

        // Подсказка по навигации и повторном захвате курсора
        let footerText = 'TAB — ВЫБОР    СТРЕЛКИ — ГРОМКОСТЬ    ENTER — ОК';
        if (isResuming) {
            footerText = 'ПОДОЖДИТЕ: ЗАХВАТ КУРСОРА...';
        } else if (kind === 'pause' && data.resumeError) {
            footerText = 'КЛИКНИТЕ ЕЩЕ РАЗ ДЛЯ ВОЗВРАТА';
        } else if (kind === 'pause') {
            footerText = 'ПРОБЕЛ / ENTER / E / КЛИК — ПРОДОЛЖИТЬ';
        }
        ctx.save();
        ctx.fillStyle = kind === 'pause' && data.resumeError ? '#ffd257' : '#8a7c58';
        ctx.font = this.hudFont(Math.max(6, 8 * s));
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        ctx.fillText(footerText, width / 2, L.footerY);
        ctx.restore();
    }

    /**
     * Заголовок секции с декоративной линией
     */
    drawSectionHeading(ctx, text, x, y, lineW, s) {
        ctx.save();
        ctx.font = this.hudFont(Math.max(7, 11 * s));
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.fillStyle = '#b39a5e';
        ctx.fillText(text, x, y);
        const tw = ctx.measureText(text).width;
        ctx.strokeStyle = 'rgba(146, 120, 62, 0.5)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x + tw + 10 * s, y - 4 * s);
        ctx.lineTo(x + lineW, y - 4 * s);
        ctx.stroke();
        ctx.restore();
    }

    /**
     * Слайдер громкости: метка, дорожка, заполнение, ручка, процент
     */
    drawMenuSlider(ctx, sl, value, focused, hovered, label, L, s) {
        const cy = sl.y + sl.h / 2;

        ctx.save();

        // Метка
        ctx.font = this.hudFont(Math.max(6, 10 * s));
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = focused ? '#ffd257' : '#e8d5a3';
        ctx.fillText(label, L.labelX, cy);

        // Рамка области выбора (видна под фокусом)
        if (focused) {
            this.roundedRectPath(ctx, sl.x - 6 * s, sl.y - 12 * s, sl.w + 12 * s, sl.h + 24 * s, 6 * s);
            ctx.lineWidth = 2;
            ctx.strokeStyle = 'rgba(255, 210, 87, 0.95)';
            ctx.stroke();
        }

        // Дорожка
        this.roundedRectPath(ctx, sl.x, sl.y, sl.w, sl.h, sl.h / 2);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = focused ? 'rgba(255, 210, 87, 0.7)' :
            (hovered ? 'rgba(176, 148, 84, 0.9)' : 'rgba(146, 120, 62, 0.6)');
        ctx.stroke();

        // Заполнение
        const fillW = Math.max(sl.h, sl.w * value);
        if (value > 0.004) {
            const grad = ctx.createLinearGradient(sl.x, 0, sl.x + sl.w, 0);
            grad.addColorStop(0, '#8a6f33');
            grad.addColorStop(1, '#ffd257');
            this.roundedRectPath(ctx, sl.x, sl.y, fillW, sl.h, sl.h / 2);
            ctx.fillStyle = grad;
            ctx.fill();
        }

        // Ручка
        const handleX = sl.x + sl.w * value;
        ctx.beginPath();
        ctx.arc(handleX, cy, sl.h * 0.95, 0, Math.PI * 2);
        ctx.fillStyle = focused ? '#fff3c0' : '#ffd257';
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.6)';
        ctx.stroke();

        // Процент
        ctx.font = this.hudFont(Math.max(6, 10 * s));
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#ffd257';
        ctx.fillText(`${Math.round(value * 100)}%`, L.pctX, cy);

        ctx.restore();
    }

    /**
     * Подсказка управления: клавиша (золото) + описание (светлое)
     */
    drawHint(ctx, x, y, keyPart, descPart, s) {
        ctx.save();
        ctx.font = this.hudFont(Math.max(6, 9 * s));
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.fillStyle = '#d8bd6e';
        ctx.fillText(keyPart, x, y);
        const w = ctx.measureText(keyPart).width;
        ctx.fillStyle = '#b7ab8c';
        ctx.fillText(descPart, x + w + 6 * s, y);
        ctx.restore();
    }
}
