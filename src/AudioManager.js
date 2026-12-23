import { MusicEngine } from './MusicEngine.js';

/**
 * Класс для управления звуком:
 * - звуковые эффекты (шина sfxBus, отдельная громкость)
 * - тематическая музыка (шина musicBus, отдельная громкость)
 */
export class AudioManager {
    constructor() {
        this.audioContext = null;
        this.sfxBus = null;   // GainNode — общая шина звуковых эффектов
        this.musicBus = null; // GainNode — общая шина музыки
        this.music = new MusicEngine();

        // Громкости (0..1), с сохранением в localStorage
        const storedSfx = parseFloat(localStorage.getItem('wcl_sfx_volume'));
        const storedMusic = parseFloat(localStorage.getItem('wcl_music_volume'));
        this.sfxVolume = Number.isFinite(storedSfx) ? Math.min(1, Math.max(0, storedSfx)) : 0.8;
        this.musicVolume = Number.isFinite(storedMusic) ? Math.min(1, Math.max(0, storedMusic)) : 0.6;
    }

    /**
     * Инициализация аудио контекста (должна вызываться после взаимодействия пользователя)
     */
    init() {
        if (!this.audioContext) {
            this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
            // Шина звуковых эффектов
            this.sfxBus = this.audioContext.createGain();
            this.sfxBus.gain.value = this.sfxVolume;
            this.sfxBus.connect(this.audioContext.destination);
            // Шина тематической музыки
            this.musicBus = this.audioContext.createGain();
            this.musicBus.gain.value = this.musicVolume;
            this.musicBus.connect(this.audioContext.destination);
            // Привязываем движок музыки
            this.music.attach(this.audioContext, this.musicBus);
        }
        if (this.audioContext.state === 'suspended') {
            this.audioContext.resume();
        }
    }

    /**
     * Громкость звуковых эффектов (0..1)
     */
    setSfxVolume(v) {
        this.sfxVolume = Math.min(1, Math.max(0, v));
        try {
            localStorage.setItem('wcl_sfx_volume', String(this.sfxVolume));
        } catch (e) { /* приватный режим и т.п. */ }
        if (this.sfxBus) {
            this.sfxBus.gain.setTargetAtTime(this.sfxVolume, this.audioContext.currentTime, 0.02);
        }
    }

    /**
     * Громкость музыки (0..1)
     */
    setMusicVolume(v) {
        this.musicVolume = Math.min(1, Math.max(0, v));
        try {
            localStorage.setItem('wcl_music_volume', String(this.musicVolume));
        } catch (e) { /* приватный режим и т.п. */ }
        if (this.musicBus) {
            this.musicBus.gain.setTargetAtTime(this.musicVolume, this.audioContext.currentTime, 0.02);
        }
    }

    /**
     * Приостановить всё аудио (контекст), например при паузе
     */
    suspend() {
        if (this.audioContext && this.audioContext.state === 'running') {
            this.audioContext.suspend();
        }
    }

    /**
     * Возобновить аудио после паузы
     */
    resume() {
        if (this.audioContext && this.audioContext.state === 'suspended') {
            this.audioContext.resume();
        }
    }

    /**
     * Запустить тему указанного уровня (перезапускает луп)
     */
    startMusic(level) {
        this.music.play(level);
    }

    /**
     * Гарантировать, что играет тема уровня (без перезапуска, если уже играет)
     */
    ensureMusicPlaying(level) {
        this.music.ensurePlaying(level);
    }
    
    /**
     * Буфер белого шума заданной длительности (для процедурных эффектов)
     */
    createNoiseBuffer(duration) {
        const sampleRate = this.audioContext.sampleRate;
        const length = Math.max(1, Math.floor(sampleRate * duration));
        const buffer = this.audioContext.createBuffer(1, length, sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < length; i++) {
            data[i] = Math.random() * 2 - 1;
        }
        return buffer;
    }
    
    /**
     * Воспроизведение звука выстрела (синтезированный звук)
     */
    playShootSound() {
        if (!this.audioContext) {
            this.init();
        }
        
        if (!this.audioContext) return;
        
        // Создаем осциллятор для звука выстрела
        const oscillator = this.audioContext.createOscillator();
        const gainNode = this.audioContext.createGain();
        
        oscillator.connect(gainNode);
        gainNode.connect(this.sfxBus);
        
        // Настройка звука выстрела (быстрый спад частоты)
        const now = this.audioContext.currentTime;
        oscillator.frequency.setValueAtTime(800, now);
        oscillator.frequency.exponentialRampToValueAtTime(100, now + 0.1);
        
        // Громкость с быстрым затуханием
        gainNode.gain.setValueAtTime(0.3, now);
        gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.1);
        
        oscillator.start(now);
        oscillator.stop(now + 0.1);
    }
    
    /**
     * Воспроизведение звука попадания во врага
     */
    playHitSound() {
        if (!this.audioContext) {
            this.init();
        }
        
        if (!this.audioContext) return;
        
        const now = this.audioContext.currentTime;
        
        // Основной низкочастотный звук (удар)
        const oscillator1 = this.audioContext.createOscillator();
        const gainNode1 = this.audioContext.createGain();
        
        oscillator1.connect(gainNode1);
        gainNode1.connect(this.sfxBus);
        
        oscillator1.type = 'sawtooth';
        oscillator1.frequency.setValueAtTime(150, now);
        oscillator1.frequency.exponentialRampToValueAtTime(40, now + 0.15);
        
        gainNode1.gain.setValueAtTime(0.8, now);
        gainNode1.gain.exponentialRampToValueAtTime(0.01, now + 0.15);
        
        oscillator1.start(now);
        oscillator1.stop(now + 0.15);
        
        // Дополнительный осциллятор для "мясистости" звука
        const oscillator2 = this.audioContext.createOscillator();
        const gainNode2 = this.audioContext.createGain();
        
        oscillator2.connect(gainNode2);
        gainNode2.connect(this.sfxBus);
        
        oscillator2.type = 'square';
        oscillator2.frequency.setValueAtTime(100, now);
        oscillator2.frequency.exponentialRampToValueAtTime(30, now + 0.12);
        
        gainNode2.gain.setValueAtTime(0.5, now);
        gainNode2.gain.exponentialRampToValueAtTime(0.01, now + 0.12);
        
        oscillator2.start(now);
        oscillator2.stop(now + 0.12);
    }
    
    /**
     * Воспроизведение звука выстрела врага
     */
    playEnemyShootSound() {
        if (!this.audioContext) {
            this.init();
        }
        
        if (!this.audioContext) return;
        
        const now = this.audioContext.currentTime;
        
        // Звук выстрела врага (более низкий, чем у игрока)
        const oscillator = this.audioContext.createOscillator();
        const gainNode = this.audioContext.createGain();
        
        oscillator.connect(gainNode);
        gainNode.connect(this.sfxBus);
        
        oscillator.type = 'sawtooth';
        oscillator.frequency.setValueAtTime(400, now);
        oscillator.frequency.exponentialRampToValueAtTime(80, now + 0.15);
        
        gainNode.gain.setValueAtTime(0.25, now);
        gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.15);
        
        oscillator.start(now);
        oscillator.stop(now + 0.15);
    }
    
    /**
     * Воспроизведение звука запуска ракеты: низкий басовый «пук» + шумовой всплеск
     */
    playRocketLaunchSound() {
        if (!this.audioContext) {
            this.init();
        }
        
        if (!this.audioContext) return;
        
        const now = this.audioContext.currentTime;
        
        // Низкий басовый «пук»
        const oscillator = this.audioContext.createOscillator();
        const gainNode = this.audioContext.createGain();
        
        oscillator.connect(gainNode);
        gainNode.connect(this.sfxBus);
        
        oscillator.type = 'sawtooth';
        oscillator.frequency.setValueAtTime(160, now);
        oscillator.frequency.exponentialRampToValueAtTime(45, now + 0.25);
        
        gainNode.gain.setValueAtTime(0.5, now);
        gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.3);
        
        oscillator.start(now);
        oscillator.stop(now + 0.3);
        
        // Шумовой всплеск (свист пролёта ракеты)
        const noise = this.audioContext.createBufferSource();
        noise.buffer = this.createNoiseBuffer(0.3);
        
        const filter = this.audioContext.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(2500, now);
        filter.frequency.exponentialRampToValueAtTime(300, now + 0.3);
        
        const noiseGain = this.audioContext.createGain();
        noiseGain.gain.setValueAtTime(0.35, now);
        noiseGain.gain.exponentialRampToValueAtTime(0.01, now + 0.3);
        
        noise.connect(filter);
        filter.connect(noiseGain);
        noiseGain.connect(this.sfxBus);
        
        noise.start(now);
        noise.stop(now + 0.3);
    }
    
    /**
     * Воспроизведение звука взрыва: шумовой всплеск с низкочастотным ударом
     */
    playExplosionSound() {
        if (!this.audioContext) {
            this.init();
        }
        
        if (!this.audioContext) return;
        
        const now = this.audioContext.currentTime;
        const pitch = 0.9 + Math.random() * 0.2;
        
        // Низкочастотный удар
        const oscillator = this.audioContext.createOscillator();
        const gainNode = this.audioContext.createGain();
        
        oscillator.connect(gainNode);
        gainNode.connect(this.sfxBus);
        
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(120 * pitch, now);
        oscillator.frequency.exponentialRampToValueAtTime(30, now + 0.5);
        
        gainNode.gain.setValueAtTime(0.7, now);
        gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.6);
        
        oscillator.start(now);
        oscillator.stop(now + 0.6);
        
        // Шумовой взрыв
        const noise = this.audioContext.createBufferSource();
        noise.buffer = this.createNoiseBuffer(0.6);
        
        const filter = this.audioContext.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(3000 * pitch, now);
        filter.frequency.exponentialRampToValueAtTime(150, now + 0.6);
        
        const noiseGain = this.audioContext.createGain();
        noiseGain.gain.setValueAtTime(0.55, now);
        noiseGain.gain.exponentialRampToValueAtTime(0.01, now + 0.6);
        
        noise.connect(filter);
        filter.connect(noiseGain);
        noiseGain.connect(this.sfxBus);
        
        noise.start(now);
        noise.stop(now + 0.6);
    }
    
    /**
     * Воспроизведение звука получения урона
     */
    playDamageSound() {
        if (!this.audioContext) {
            this.init();
        }
        
        if (!this.audioContext) return;
        
        const now = this.audioContext.currentTime;
        
        // Резкий звук урона
        const oscillator = this.audioContext.createOscillator();
        const gainNode = this.audioContext.createGain();
        
        oscillator.connect(gainNode);
        gainNode.connect(this.sfxBus);
        
        oscillator.type = 'square';
        oscillator.frequency.setValueAtTime(200, now);
        oscillator.frequency.exponentialRampToValueAtTime(50, now + 0.1);
        
        gainNode.gain.setValueAtTime(0.4, now);
        gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.1);
        
        oscillator.start(now);
        oscillator.stop(now + 0.1);
    }
    
    /**
     * Воспроизведение звука подбора аптечки
     */
    playPickupSound() {
        if (!this.audioContext) {
            this.init();
        }
        
        if (!this.audioContext) return;
        
        const now = this.audioContext.currentTime;
        
        // Приятный звук подбора (высокий тон)
        const oscillator = this.audioContext.createOscillator();
        const gainNode = this.audioContext.createGain();
        
        oscillator.connect(gainNode);
        gainNode.connect(this.sfxBus);
        
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(600, now);
        oscillator.frequency.linearRampToValueAtTime(1000, now + 0.05);
        
        gainNode.gain.setValueAtTime(0.3, now);
        gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.1);
        
        oscillator.start(now);
        oscillator.stop(now + 0.1);
    }
    
    /**
     * Воспроизведение звука подбора монеты (синтезированный звук)
     */
    playCoinPickupSound() {
        if (!this.audioContext) {
            this.init();
        }
        
        if (!this.audioContext) return;
        
        // Создаем осциллятор для звука монеты
        const oscillator = this.audioContext.createOscillator();
        const gainNode = this.audioContext.createGain();
        
        oscillator.connect(gainNode);
        gainNode.connect(this.sfxBus);
        
        // Звук монеты: высокий тон с быстрым повышением частоты
        const now = this.audioContext.currentTime;
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(1200, now);
        oscillator.frequency.linearRampToValueAtTime(1800, now + 0.05);
        
        // Громкость с быстрым затуханием
        gainNode.gain.setValueAtTime(0.3, now);
        gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.1);
        
        oscillator.start(now);
        oscillator.stop(now + 0.1);
    }
    
    /**
     * Воспроизведение звука начала авторегенерации
     */
    playRegenStartSound() {
        if (!this.audioContext) {
            this.init();
        }
        
        if (!this.audioContext) return;
        
        const now = this.audioContext.currentTime;
        
        // Мягкий нарастающий звук начала регенерации
        const oscillator = this.audioContext.createOscillator();
        const gainNode = this.audioContext.createGain();
        
        oscillator.connect(gainNode);
        gainNode.connect(this.sfxBus);
        
        oscillator.type = 'sine';
        // Плавное повышение частоты для "приятного" эффекта
        oscillator.frequency.setValueAtTime(500, now);
        oscillator.frequency.linearRampToValueAtTime(800, now + 0.1);
        
        // Громкость с плавным нарастанием и затуханием
        gainNode.gain.setValueAtTime(0, now);
        gainNode.gain.linearRampToValueAtTime(0.25, now + 0.05);
        gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.15);
        
        oscillator.start(now);
        oscillator.stop(now + 0.15);
    }
    
    /**
     * Воспроизведение звука шагов
     * @param {boolean} isRunning - флаг бега (для изменения звука)
     */
    playFootstepSound(isRunning = false) {
        if (!this.audioContext) {
            this.init();
        }
        
        if (!this.audioContext) return;
        
        const now = this.audioContext.currentTime;
        
        // Основной звук шага (низкочастотный шум/удар)
        const oscillator = this.audioContext.createOscillator();
        const gainNode = this.audioContext.createGain();
        
        oscillator.connect(gainNode);
        gainNode.connect(this.sfxBus);
        
        // Тип волны для звука шага
        oscillator.type = 'triangle';
        
        // Частота зависит от типа движения (ходьба/бег)
        const baseFrequency = isRunning ? 100 : 60;
        oscillator.frequency.setValueAtTime(baseFrequency, now);
        oscillator.frequency.exponentialRampToValueAtTime(baseFrequency * 0.5, now + 0.08);
        
        // Громкость зависит от типа движения
        const maxVolume = isRunning ? 0.45 : 0.30;
        gainNode.gain.setValueAtTime(maxVolume, now);
        gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.08);
        
        oscillator.start(now);
        oscillator.stop(now + 0.08);
    }
    
    /**
     * Воспроизведение звука начала перезарядки
     */
    playReloadStartSound() {
        if (!this.audioContext) {
            this.init();
        }
        
        if (!this.audioContext) return;
        
        const now = this.audioContext.currentTime;
        
        // Звук извлечения магазина (металлический щелчок)
        const oscillator1 = this.audioContext.createOscillator();
        const gainNode1 = this.audioContext.createGain();
        
        oscillator1.connect(gainNode1);
        gainNode1.connect(this.sfxBus);
        
        oscillator1.type = 'square';
        oscillator1.frequency.setValueAtTime(400, now);
        oscillator1.frequency.exponentialRampToValueAtTime(200, now + 0.05);
        
        gainNode1.gain.setValueAtTime(0.3, now);
        gainNode1.gain.exponentialRampToValueAtTime(0.01, now + 0.05);
        
        oscillator1.start(now);
        oscillator1.stop(now + 0.05);
        
        // Звук опускания магазина (низкий скользящий звук)
        const oscillator2 = this.audioContext.createOscillator();
        const gainNode2 = this.audioContext.createGain();
        
        oscillator2.connect(gainNode2);
        gainNode2.connect(this.sfxBus);
        
        oscillator2.type = 'triangle';
        oscillator2.frequency.setValueAtTime(150, now + 0.03);
        oscillator2.frequency.exponentialRampToValueAtTime(80, now + 0.15);
        
        gainNode2.gain.setValueAtTime(0, now);
        gainNode2.gain.linearRampToValueAtTime(0.25, now + 0.03);
        gainNode2.gain.exponentialRampToValueAtTime(0.01, now + 0.15);
        
        oscillator2.start(now + 0.03);
        oscillator2.stop(now + 0.15);
    }
    
    /**
     * Воспроизведение циклического звука во время перезарядки
     */
    playReloadLoopSound() {
        if (!this.audioContext || !this.sfxBus) return;
        
        const now = this.audioContext.currentTime;
        
        // Звук вставки патрона (металлический клик)
        const oscillator = this.audioContext.createOscillator();
        const gainNode = this.audioContext.createGain();
        
        oscillator.connect(gainNode);
        gainNode.connect(this.sfxBus);
        
        oscillator.type = 'square';
        oscillator.frequency.setValueAtTime(600, now);
        oscillator.frequency.exponentialRampToValueAtTime(300, now + 0.03);
        
        gainNode.gain.setValueAtTime(0.2, now);
        gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.03);
        
        oscillator.start(now);
        oscillator.stop(now + 0.03);
    }
    
    /**
     * Воспроизведение звука окончания перезарядки
     */
    playReloadEndSound() {
        if (!this.audioContext || !this.sfxBus) return;
        
        const now = this.audioContext.currentTime;
        
        // Звук защелкивания магазина (резкий металлический звук)
        const oscillator1 = this.audioContext.createOscillator();
        const gainNode1 = this.audioContext.createGain();
        
        oscillator1.connect(gainNode1);
        gainNode1.connect(this.sfxBus);
        
        oscillator1.type = 'square';
        oscillator1.frequency.setValueAtTime(800, now);
        oscillator1.frequency.exponentialRampToValueAtTime(400, now + 0.08);
        
        gainNode1.gain.setValueAtTime(0.35, now);
        gainNode1.gain.exponentialRampToValueAtTime(0.01, now + 0.08);
        
        oscillator1.start(now);
        oscillator1.stop(now + 0.08);
        
        // Дополнительный звук взвода затвора
        const oscillator2 = this.audioContext.createOscillator();
        const gainNode2 = this.audioContext.createGain();
        
        oscillator2.connect(gainNode2);
        gainNode2.connect(this.sfxBus);
        
        oscillator2.type = 'sawtooth';
        oscillator2.frequency.setValueAtTime(300, now + 0.05);
        oscillator2.frequency.exponentialRampToValueAtTime(150, now + 0.15);
        
        gainNode2.gain.setValueAtTime(0, now);
        gainNode2.gain.linearRampToValueAtTime(0.25, now + 0.05);
        gainNode2.gain.exponentialRampToValueAtTime(0.01, now + 0.15);
        
        oscillator2.start(now + 0.05);
        oscillator2.stop(now + 0.15);
    }
    
    /**
     * Проверка, инициализирован ли аудио контекст
     * @returns {boolean} true если контекст инициализирован
     */
    isInitialized() {
        return this.audioContext !== null;
    }
}
