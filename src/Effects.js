/**
 * Менеджер визуальных эффектов: частицы для эффектов ракетницы
 *
 * - Экранно-пространственные частицы (дым от ствола): spawnMuzzleSmoke(x, y),
 *   рисуются поверх сцены в экранных координатах.
 * - Мировые частицы (искры/дым в точке попадания): spawnImpactBurst(worldX, worldY, big),
 *   проецируются как спрайты врагов с проверкой zBuffer (стены перекрывают частицы).
 *
 * Мировая система координат частиц: (x, y) — позиция на плоскости (пиксели карты),
 * h — высота над полом в «мировых единицах» (враг имеет высоту ~50).
 * Проекция по образцу врагов: screenY = horizonY + (height / dist) * (32 - h),
 * где 32 — смещение уровня пола относительно горизонта.
 */
export class EffectsManager {
    constructor() {
        this.worldParticles = [];
        this.screenParticles = [];
    }

    /**
     * Полная очистка (смена уровня / респаун / рестарт)
     */
    reset() {
        this.worldParticles = [];
        this.screenParticles = [];
    }

    /**
     * Дым от ствола (экранные координаты дульного среза)
     */
    spawnMuzzleSmoke(x, y) {
        const count = 6 + Math.floor(Math.random() * 5);
        for (let i = 0; i < count; i++) {
            const life = 400 + Math.random() * 200;
            this.screenParticles.push({
                x: x + (Math.random() - 0.5) * 24,
                y: y + (Math.random() - 0.5) * 12,
                vx: (Math.random() - 0.5) * 50,
                vy: -40 - Math.random() * 60,
                size: 8 + Math.random() * 14,
                life,
                maxLife: life,
                orange: Math.random() < 0.4,
                shade: 110 + Math.floor(Math.random() * 70)
            });
        }
    }

    /**
     * Всплеск искр и дыма в мировой точке попадания
     * @param {boolean} big - крупный всплеск (убийство)
     */
    spawnImpactBurst(worldX, worldY, big) {
        const sparkCount = big ? 22 + Math.floor(Math.random() * 6) : 15 + Math.floor(Math.random() * 5);
        const speedScale = big ? 1.6 : 1;

        for (let i = 0; i < sparkCount; i++) {
            const angle = Math.random() * Math.PI * 2;
            const speed = (60 + Math.random() * 160) * speedScale;
            const life = 350 + Math.random() * 350;
            this.worldParticles.push({
                type: 'spark',
                x: worldX,
                y: worldY,
                h: 20 + Math.random() * 15,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                vh: 20 + Math.random() * 50,
                size: (big ? 2.5 : 1.5) + Math.random() * 1.5,
                life,
                maxLife: life,
                color: Math.random() < 0.5 ? '255,210,80' : '255,140,40'
            });
        }

        const smokeCount = big ? 5 : 3;
        for (let i = 0; i < smokeCount; i++) {
            const life = 550 + Math.random() * 350;
            this.worldParticles.push({
                type: 'smoke',
                x: worldX + (Math.random() - 0.5) * 24,
                y: worldY + (Math.random() - 0.5) * 24,
                h: 15 + Math.random() * 20,
                vx: (Math.random() - 0.5) * 24,
                vy: (Math.random() - 0.5) * 24,
                vh: 12 + Math.random() * 18,
                size: (big ? 12 : 7) + Math.random() * 8,
                life,
                maxLife: life,
                shade: 40 + Math.floor(Math.random() * 40)
            });
        }
    }

    /**
     * Движение и затухание частиц
     */
    update(deltaTimeMs) {
        const dt = deltaTimeMs / 1000;

        for (let i = this.worldParticles.length - 1; i >= 0; i--) {
            const p = this.worldParticles[i];
            p.life -= deltaTimeMs;
            if (p.life <= 0) {
                this.worldParticles.splice(i, 1);
                continue;
            }
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.h += p.vh * dt;
            if (p.type === 'spark') {
                p.vx *= 0.94;
                p.vy *= 0.94;
                p.vh -= 120 * dt;
                if (p.h < 0) {
                    p.h = 0;
                    p.vh = 0;
                }
            } else {
                p.vh *= 0.98;
            }
        }

        for (let i = this.screenParticles.length - 1; i >= 0; i--) {
            const p = this.screenParticles[i];
            p.life -= deltaTimeMs;
            if (p.life <= 0) {
                this.screenParticles.splice(i, 1);
                continue;
            }
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.vy -= 30 * dt;
        }
    }

    /**
     * Мировые частицы (искры/дым): проекция как у врагов, zBuffer перекрывает стенами
     */
    renderWorld(ctx, player, zBuffer, horizonY, cameraBobX, width, height) {
        for (const p of this.worldParticles) {
            const dx = p.x - player.x;
            const dy = p.y - player.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            if (dist < 1 || dist > 1400) continue;

            const angleToP = Math.atan2(dy, dx);
            let angleDiff = angleToP - player.angle;
            while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
            while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
            if (Math.abs(angleDiff) >= player.fov / 2) continue;

            const screenX = (0.5 * (angleDiff / (player.fov / 2)) + 0.5) * width + cameraBobX;
            const ix = Math.floor(screenX);
            if (ix < 0 || ix >= width) continue;
            if (dist >= zBuffer[ix] * 64) continue;

            const scale = height / dist;
            const screenY = horizonY + scale * (32 - p.h);
            const size = Math.max(1, p.size * scale);
            const alpha = Math.max(0, Math.min(1, p.life / p.maxLife));

            if (p.type === 'spark') {
                ctx.fillStyle = `rgba(${p.color}, ${alpha.toFixed(3)})`;
                ctx.beginPath();
                ctx.arc(screenX, screenY, size, 0, Math.PI * 2);
                ctx.fill();
            } else {
                const grown = p.size * (1 + (1 - alpha) * 1.5);
                ctx.fillStyle = `rgba(${p.shade}, ${p.shade}, ${p.shade}, ${(alpha * 0.45).toFixed(3)})`;
                ctx.beginPath();
                ctx.arc(screenX, screenY, Math.max(1, grown * scale), 0, Math.PI * 2);
                ctx.fill();
            }
        }
    }

    /**
     * Экранно-пространственные частицы (дым от ствола) поверх сцены
     */
    renderScreen(ctx, width, height) {
        for (const p of this.screenParticles) {
            const alpha = Math.max(0, Math.min(1, p.life / p.maxLife));
            const grown = p.size * (1 + (1 - alpha) * 1.2);
            const rgb = p.orange ? '255,150,60' : `${p.shade},${p.shade},${p.shade}`;
            ctx.fillStyle = `rgba(${rgb}, ${(alpha * 0.5).toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(p.x, p.y, grown, 0, Math.PI * 2);
            ctx.fill();
        }
    }
}