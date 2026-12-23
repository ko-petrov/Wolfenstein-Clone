/**
 * Основной класс игры Wolfenstein Clone
 * Интегрирует всю рабочую логику из main.js
 */
import { MapGenerator } from './MapGenerator.js';
import { AudioManager } from './AudioManager.js';
import { Player } from './Player.js';
import { Enemy } from './Enemy.js';
import { GameRenderer } from './GameRenderer.js';
import { TouchController } from './TouchController.js';
import { EffectsManager } from './Effects.js';
import { WEAPONS, WEAPON_ORDER, DEFAULT_WEAPON_ID, getWeaponDef, createWeaponState, DROPPABLE_WEAPONS, WEAPON_DROP_CHANCE, WEAPON_DROP_COOLDOWN_MS } from './Weapons.js';

// Константы
const TILE_SIZE = 64;
const MAP_WIDTH = 40;
const MAP_HEIGHT = 40;
const GAME_OVER_DELAY = 2000;
const MAX_LEVEL = 10;
const ESCAPE_COOLDOWN_MS = 1500;

export class Game {
    constructor(canvas) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.width = canvas.width;
        this.height = canvas.height;
        
        // Инициализация модулей
        this.mapGenerator = new MapGenerator();
        this.audioManager = new AudioManager();
        this.player = new Player();
        this.renderer = new GameRenderer(canvas, this.width, this.height);
        this.effects = new EffectsManager();
        
        // Состояние игры
        this.isGameOver = false;
        this.gameOverTime = 0;
        this.gameOverIsWin = false;
        this.coinsCollected = 0;
        this.enemiesKilled = 0;

        // Машинная состояний: 'menu' | 'playing' | 'paused' | 'resuming' | 'gameover'
        this.state = 'menu';

        // Состояние меню (стартовый экран и пауза):
        // focus: 0 = кнопка, 1 = слайдер эффектов, 2 = слайдер музыки
        this.menu = {
            focus: 0,
            hover: -1,
            drag: -1
        };

        // Запрос Pointer Lock ожидает подтверждения браузера
        this._pointerLockPending = false;
        this.isProgrammaticUnlock = false;
        this.lastEscapeUnlockTime = 0;
        this.resumeTimeout = null;
        this.resumeError = false;

        // Момент последнего действия в меню — короткий интервал после него
        // клик не захватывает мышь (например, клик по кнопке «Начать»)
        this._menuActionTime = 0;
        
        // Уровень
        this.currentLevel = 1;
        
        // Оружие
        this.weapon = createWeaponState(DEFAULT_WEAPON_ID);
        // Найденное оружие: id -> состояние (сохраняет остаток патронов)
        this.weaponStates = { [DEFAULT_WEAPON_ID]: this.weapon };
        // Оружие, выпавшее из врагов и лежащее на карте
        this.weaponPickups = [];
        // Момент последнего дропа оружия (для кулдауна)
        this.lastWeaponDropTime = 0;
        
        // Переменные для звука перезарядки
        this.lastReloadLoopTime = 0;
        
        // Враги, лут, монеты
        this.enemies = [];
        this.loot = [];
        this.coins = [];
        
        // Карта
        this.MAP = null;
        this.rooms = [];
        
        // Управление
        this.keys = {};
        this.mouseFireHeld = false;
        
        // Pointer Lock
        this.isPointerLocked = false;
        
        // Touch Controller
        this.touchController = new TouchController(canvas);
        this.lastTouchShoot = false;
        this.lastTouchReload = false;
        
        // Gamepad
        this.controllerData = {
            connected: false,
            leftStickX: 0,
            leftStickY: 0,
            rightStickX: 0,
            rightStickY: 0,
            runButton: false,      // LB (кнопка 4 или 6)
            triggerButton: false,  // RT (кнопка 5 или 7)
            aButton: false,         // A (кнопка 0)
            bButton: false,         // B (кнопка 1)
            lastShoot: false,       // Для отслеживания нажатия (debounce)
            lastReload: false,      // Для отслеживания нажатия (debounce)
            lastRestart: false,     // Для отслеживания нажатия (debounce)
            lastRunDebug: false     // Для отладки кнопки бега
        };
        this.controllerConnectedMessageShown = false;
        
        // Таймер неуязвимости игрока после спавна
        this.safeDuration = 3000; // 3 секунды неуязвимости
        this.safeTimer = this.safeDuration; // Инициализация в конструкторе
        
        // Таймер авторегенерации (со сбросом при получении урона)
        this.regenDelay = 5000; // задержка перед началом регена (мс)
        this.regenInterval = 1000; // интервал между регенами (мс)
        this.regenStarted = false; // флаг, был ли уже сыгран звук начала регена
        
        // Delta time для игрового цикла
        this.lastTime = 0;
        this.deltaTime = 0;
        
        // Результат генерации уровня (для респауна)
        this.spawnResult = null;
        
        // Триггер звука для ИИ врагов
        this.soundTrigger = null;
        this.soundTriggerTimer = 0;
        
        // Настройка слушателей событий
        this.setupEventListeners();
    }
    
    /**
     * Настройка слушателей событий
     */
    setupEventListeners() {
        const self = this;
        
        window.addEventListener('resize', () => self.resizeCanvas());
        
        window.addEventListener('keydown', (e) => {
            self.keys[e.code] = true;
            if (e.code === 'Escape' && e.repeat) return;
            
            // Инициализация аудио при первом нажатии
            if (!self.audioManager.isInitialized()) {
                self.audioManager.init();
                self.onAudioFirstInit();
            }
            
            // Стартовый экран
            if (self.state === 'menu') {
                self.handleMenuKey(e, false);
                return;
            }
            
            // Меню паузы
            if (self.state === 'paused') {
                self.handleMenuKey(e, true);
                return;
            }
            
            // Во время ожидания захвата повторные действия заблокированы
            if (self.state === 'resuming') {
                e.preventDefault();
                return;
            }

            // Респаун/рестарт/переход (только когда Game Over)
            if (self.isGameOver) {
                const timeSinceDeath = Date.now() - self.gameOverTime;
                if (timeSinceDeath >= GAME_OVER_DELAY) {
                    if (e.code === 'Enter' || e.code === 'Space' || e.code === 'Digit1') {
                        if (self.gameOverIsWin) {
                            // При победе - следующий уровень
                            self.nextLevel();
                        } else {
                            // При смерти - респаун на том же уровне
                            self.respawnPlayer();
                        }
                    }
                }
                return;
            }
            
            // Пауза (ESC)
            if (e.code === 'Escape') {
                self.pauseGame();
                return;
            }
            
            // Перезарядка (только когда не Game Over)
            if (e.code === 'KeyR') {
                self.reloadWeapon();
            }
            
            // Стрельба (только когда не Game Over)
            if (e.code === 'Digit1') {
                self.shoot();
            }
            
            // Переключение оружия: Digit2..Digit9 -> WEAPON_ORDER[1..7]
            const digitMatch = e.code.match(/^Digit([2-9])$/);
            if (digitMatch) {
                const weaponId = WEAPON_ORDER[parseInt(digitMatch[1]) - 1];
                if (weaponId) self.switchWeapon(weaponId);
            }
        });
        
        window.addEventListener('keyup', (e) => {
            self.keys[e.code] = false;
        });
        
        // Движение мыши: слайдеры меню + поворот камеры
        window.addEventListener('mousemove', (e) => {
            self.handleMenuPointer('move', e);
        });
        
        window.addEventListener('mouseup', () => {
            self.mouseFireHeld = false;
            self.handleMenuPointer('up', null);
        });
        
        window.addEventListener('blur', () => {
            self.mouseFireHeld = false;
        });
        
        this.canvas.addEventListener('click', () => {
            // Не обрабатываем click, следующий за действием в меню
            if (Date.now() - self._menuActionTime < 400) return;
            if (self.state === 'playing' && !self.isPointerLocked && !self.isGameOver) {
                self.pauseGame();
            }
        });
        
        document.addEventListener('pointerlockchange', () => {
            self.isPointerLocked = document.pointerLockElement === self.canvas;

            if (self.isPointerLocked) {
                if (self._pointerLockPending || self.state === 'resuming') {
                    self.completePointerLockEntry();
                }
                return;
            }

            const wasProgrammaticUnlock = self.isProgrammaticUnlock;
            self.isProgrammaticUnlock = false;
            self.lastEscapeUnlockTime = wasProgrammaticUnlock ? 0 : performance.now();
            self._pointerLockPending = false;

            // Системный ESC может снять захват без keydown
            if (self.state === 'playing' && !self.isGameOver) self.pauseGame();
        });

        document.addEventListener('pointerlockerror', (e) => {
            self.handlePointerLockError(e);
        });
        
        this.canvas.addEventListener('mousemove', (e) => {
            if (self.isPointerLocked && !self.isGameOver && self.state === 'playing') {
                self.player.rotateCamera(e.movementX);
            }
        });
        
        this.canvas.addEventListener('mousedown', (e) => {
            if (!self.audioManager.isInitialized()) {
                self.audioManager.init();
                self.onAudioFirstInit();
            }
            
            // Стартовый экран / пауза — работа с меню
            if (self.state === 'menu' || self.state === 'paused') {
                self.handleMenuPointer('down', e);
                return;
            }
            
            if (e.button === 0) {
                if (self.isGameOver) {
                    const timeSinceDeath = Date.now() - self.gameOverTime;
                    if (timeSinceDeath >= GAME_OVER_DELAY) {
                        if (self.gameOverIsWin) {
                            // При победе - следующий уровень
                            self.nextLevel();
                        } else {
                            // При смерти - респаун на том же уровне
                            self.respawnPlayer();
                        }
                    }
                } else {
                    self.mouseFireHeld = true;
                    self.shoot();
                }
            }
        });
        
        // Тач-взаимодействие с меню (стартовый экран / пауза)
        this.canvas.addEventListener('touchstart', (e) => {
            if (self.state === 'menu' || self.state === 'paused') {
                e.preventDefault();
                const t = e.changedTouches[0];
                self.handleMenuPointer('down', { clientX: t.clientX, clientY: t.clientY });
                self.touchController.clearShootTrigger();
            }
        }, { passive: false });
        
        this.canvas.addEventListener('touchmove', (e) => {
            if ((self.state === 'menu' || self.state === 'paused') && self.menu.drag > 0) {
                e.preventDefault();
                const t = e.changedTouches[0];
                self.handleMenuPointer('move', { clientX: t.clientX, clientY: t.clientY });
            }
        }, { passive: false });
        
        this.canvas.addEventListener('touchend', () => {
            self.handleMenuPointer('up', null);
        });
        
        this.canvas.addEventListener('touchcancel', () => {
            self.handleMenuPointer('up', null);
        });
    }
    
    /**
     * Вызывается при первом инициализировании аудио
     * (после первого жеста пользователя)
     */
    onAudioFirstInit() {
        // На стартовом экране запускаем превью темы текущего уровня
        if (this.state === 'menu') {
            this.audioManager.startMusic(this.currentLevel);
        }
    }
    
    /**
     * Запуск игры со стартового экрана
     */
    startGame() {
        if (this.state !== 'menu') return;
        this.audioManager.init();
        this._menuActionTime = Date.now();
        if (this.isPointerLocked) {
            this.completePointerLockEntry();
            return;
        }
        this.requestPointerLockAndPlay();
    }
    
    /**
     * Пауза (ESC): замораживает мир и аудио
     */
    pauseGame() {
        if (this.state !== 'playing' || this.isGameOver) return;
        this.state = 'paused';
        this.mouseFireHeld = false;
        this._pointerLockPending = false;
        this.resumeError = false;
        this.menu.focus = 0;
        this.menu.hover = -1;
        this.menu.drag = -1;
        
        if (document.pointerLockElement === this.canvas) {
            this.isProgrammaticUnlock = false;
            document.exitPointerLock();
        }
        
        this.touchController.clearShootTrigger();
        this.audioManager.suspend();
        console.log('⏸️ Пауза');
    }
    
    /**
     * Возобновление игры из паузы с учётом кулдауна после системного ESC
     */
    resumeGame() {
        if (this.state !== 'paused') return;

        const remainingMs = this.lastEscapeUnlockTime === 0 ? 0 : Math.max(0,
            ESCAPE_COOLDOWN_MS - (performance.now() - this.lastEscapeUnlockTime));

        this.menu.drag = -1;
        this.touchController.clearShootTrigger();
        this._menuActionTime = Date.now();
        this.resumeError = false;
        this.state = 'resuming';

        if (remainingMs > 0) {
            this.resumeTimeout = setTimeout(() => {
                this.resumeTimeout = null;
                this.requestPointerLockAndPlay();
            }, remainingMs);
        } else {
            this.requestPointerLockAndPlay();
        }
    }

    async requestPointerLockAndPlay() {
        if (this._pointerLockPending) return;
        if (this.state !== 'menu' && this.state !== 'resuming') return;

        if (typeof this.canvas.requestPointerLock !== 'function') {
            this.completePointerLockEntry();
            return;
        }

        this._pointerLockPending = true;
        try {
            await this.canvas.requestPointerLock();
        } catch (error) {
            this.handlePointerLockError(error);
        }
    }

    completePointerLockEntry() {
        this._pointerLockPending = false;
        this.resumeError = false;
        if (this.resumeTimeout !== null) {
            clearTimeout(this.resumeTimeout);
            this.resumeTimeout = null;
        }

        if (this.state === 'menu') {
            this.state = 'playing';
            this.audioManager.startMusic(this.currentLevel);
            console.log('▶️ Игра начата!');
        } else if (this.state === 'resuming') {
            this.state = 'playing';
            this.audioManager.resume();
            console.log('▶️ Продолжаем!');
        }
    }

    handlePointerLockError(error) {
        const wasResuming = this.state === 'resuming';
        this._pointerLockPending = false;
        this.isPointerLocked = document.pointerLockElement === this.canvas;
        if (this.resumeTimeout !== null) {
            clearTimeout(this.resumeTimeout);
            this.resumeTimeout = null;
        }

        if (wasResuming) {
            this.state = 'paused';
            this.lastEscapeUnlockTime = 0;
            this.resumeError = true;
            this.menu.focus = 0;
            this.menu.hover = -1;
            this.menu.drag = -1;
        } else if (this.state === 'playing' && !this.isPointerLocked && !this.isGameOver) {
            this.pauseGame();
        }
        console.warn('Не удалось захватить курсор:', error);
    }
    
    /**
     * Обработка клавиш в меню (стартовый экран / пауза)
     * focus: 0 = кнопка, 1 = громкость эффектов, 2 = громкость музыки
     */
    handleMenuKey(e, isPaused) {
        const step = e.shiftKey ? 0.1 : 0.05;
        
        // Подтверждение: кнопка «Продолжить / Начать»
        if (e.code === 'Enter' || e.code === 'Space' || (isPaused && e.code === 'KeyE')) {
            e.preventDefault();
            if (isPaused || this.menu.focus === 0) this.activateMenuButton();
            return;
        }
        
        // ESC не даёт Transient User Activation для повторного захвата
        if (e.code === 'Escape') return;
        
        // Tab — переключение фокуса
        if (e.code === 'Tab') {
            e.preventDefault();
            this.menu.focus = (this.menu.focus + (e.shiftKey ? 2 : 1)) % 3;
            return;
        }
        
        // Стрелки — громкость слайдера под фокусом
        if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.code)) {
            e.preventDefault();
            const dir = (e.code === 'ArrowLeft' || e.code === 'ArrowDown') ? -1 : 1;
            if (this.menu.focus === 1) {
                this.audioManager.setSfxVolume(this.audioManager.sfxVolume + dir * step);
            } else if (this.menu.focus === 2) {
                this.audioManager.setMusicVolume(this.audioManager.musicVolume + dir * step);
            }
        }
    }
    
    /**
     * Раскладка элементов меню (одна для стартового экрана и паузы)
     */
    getMenuLayout() {
        const w = this.width;
        const h = this.height;
        const s = Math.min(1, (w - 24) / 680, (h - 24) / 520);
        const panelW = 660 * s;
        const panelH = 500 * s;
        const px = (w - panelW) / 2;
        const py = (h - panelH) / 2;
        const padX = 32 * s;
        const contentX = px + padX;
        const contentW = panelW - padX * 2;
        const labelW = 130 * s;
        const pctW = 60 * s;
        const sliderX = contentX + labelW;
        const sliderW = Math.max(40 * s, contentW - labelW - pctW - 12 * s);
        const sliderH = 10 * s;
        
        return {
            s,
            panel: { x: px, y: py, w: panelW, h: panelH },
            titleY: py + 50 * s,
            subtitleY: py + 80 * s,
            labelX: contentX,
            soundHeadingY: py + 120 * s,
            sliders: [
                { x: sliderX, y: py + 144 * s, w: sliderW, h: sliderH },
                { x: sliderX, y: py + 192 * s, w: sliderW, h: sliderH }
            ],
            pctX: sliderX + sliderW + 10 * s,
            controlsHeadingY: py + 246 * s,
            hintY0: py + 276 * s,
            hintStep: 26 * s,
            hintCol2X: contentX + contentW / 2,
            button: { x: contentX, y: py + 420 * s, w: contentW, h: 42 * s },
            footerY: py + 486 * s
        };
    }
    
    /**
     * Hit-test элементов меню: 0 = кнопка, 1 = эффекты, 2 = музыка, -1 = мимо
     */
    menuHitTest(mx, my) {
        const L = this.getMenuLayout();
        const padY = 12 * L.s;
        
        for (let i = 0; i < 2; i++) {
            const sl = L.sliders[i];
            if (mx >= sl.x - 6 * L.s && mx <= sl.x + sl.w + 6 * L.s &&
                my >= sl.y - padY && my <= sl.y + sl.h + padY) {
                return i + 1;
            }
        }
        
        const b = L.button;
        if (mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h) {
            return 0;
        }
        return -1;
    }
    
    /**
     * Обработка указателя (мышь/тач) в меню
     */
    handleMenuPointer(type, e) {
        if (this.state !== 'menu' && this.state !== 'paused') return;
        
        if (type === 'up' || !e) {
            this.menu.drag = -1;
            return;
        }
        
        const rect = this.canvas.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return;
        const mx = (e.clientX - rect.left) * (this.width / rect.width);
        const my = (e.clientY - rect.top) * (this.height / rect.height);
        
        if (type === 'down') {
            const hit = this.menuHitTest(mx, my);
            if (hit === 1 || hit === 2) {
                this.menu.drag = hit;
                this.menu.focus = hit;
                this.applySliderFromX(hit, mx);
            } else if (hit === 0 || (this.state === 'paused' && hit === -1)) {
                this.activateMenuButton();
            }
        } else if (type === 'move') {
            this.menu.hover = this.menuHitTest(mx, my);
            if (this.menu.drag === 1 || this.menu.drag === 2) {
                this.applySliderFromX(this.menu.drag, mx);
            }
        }
    }
    
    /**
     * Установка громкости по позиции указателя на слайдере
     */
    applySliderFromX(which, mx) {
        const L = this.getMenuLayout();
        const sl = L.sliders[which === 1 ? 0 : 1];
        let t = (mx - sl.x) / sl.w;
        t = Math.min(1, Math.max(0, t));
        if (which === 1) {
            this.audioManager.setSfxVolume(t);
        } else {
            this.audioManager.setMusicVolume(t);
        }
    }
    
    /**
     * Активация кнопки меню («Начать» / «Продолжить»)
     */
    activateMenuButton() {
        if (this.state === 'menu') {
            this.startGame();
        } else if (this.state === 'paused') {
            this.resumeGame();
        }
    }
    
    /**
     * Изменение размера canvas
     */
    resizeCanvas() {
        this.canvas.width = window.innerWidth;
        this.canvas.height = window.innerHeight;
        this.width = this.canvas.width;
        this.height = this.canvas.height;
        
        // Обновляем размер рендерера
        if (this.renderer) {
            this.renderer.width = this.width;
            this.renderer.height = this.height;
        }
    }
    
    /**
     * Расчет количества комнат для текущего уровня
     */
    getRoomCountForLevel(level) {
        // Уровень 1: 5 комнат,Level 10: 22 комнаты (максимум)
        const minRooms = 5;
        const maxRooms = 22;
        const roomIncrease = Math.min(level, Math.floor((maxRooms - minRooms) / 2));
        return minRooms + roomIncrease;
    }
    
    /**
     * Расчет количества врагов на комнату для текущего уровня
     */
    getEnemiesPerRoomForLevel(level) {
        // Уровень 1: 1-2 врага, Уровень 10: 5-6 врагов
        const minEnemies = 1;
        const maxEnemies = 6;
        const enemyIncrease = Math.min(level - 1, Math.floor((maxEnemies - minEnemies) / 2));
        return minEnemies + enemyIncrease;
    }
    
    /**
     * Инициализация и генерация уровня с учетом текущего уровня сложности
     */
    generateLevel() {
        const result = this.mapGenerator.generateLevel(this.player.radius, this.currentLevel);
        this.MAP = this.mapGenerator.getMap();
        this.rooms = this.mapGenerator.getRooms();
        
        // Сохраняем результат для респауна
        this.spawnResult = result;
        
        // Устанавливаем позицию игрока
        this.player.x = result.spawnPos.x;
        this.player.y = result.spawnPos.y;
        
        // Устанавливаем таймер неуязвимости при генерации уровня
        this.safeTimer = this.safeDuration;
        this.lastDamageTime = Date.now(); // Сброс времени урона при генерации уровня (start game)
        this.regenTimer = 0;
        this.regenStarted = false;
        console.log(`Таймер неуязвимости установлен: ${this.safeTimer}ms`);
        
        // Спавним врагов, лут и монеты
        this.spawnEntities();
        
        console.log(`Уровень ${this.currentLevel}: сгенерировано ${this.rooms.length} комнат`);
    }
    
    /**
     * Спавн врагов, лута и монет
     */
    spawnEntities() {
        this.enemies = [];
        this.loot = [];
        this.coins = [];
        
        // Спавн врагов (количество зависит от уровня, кроме первой комнаты)
        // Уровень 1: 1-2 врага, Уровень 10: 5-6 врагов на комнату
        const enemiesPerRoom = this.getEnemiesPerRoomForLevel(this.currentLevel);
        for (let i = 1; i < this.rooms.length; i++) {
            const room = this.rooms[i];
            const numEnemies = Math.floor(Math.random() * 2) + enemiesPerRoom;
            
            for (let j = 0; j < numEnemies; j++) {
                const pos = this.findRandomPositionInRoom(room);
                // Увеличена минимальная дистанция до TILE_SIZE * 5 для безопасности спавна
                if (pos && pos.distToPlayer > TILE_SIZE * 5) {
                    // Распределение: 50% normal, 30% coward, 20% assault
                    const rand = Math.random();
                    let type;
                    if (rand < 0.5) {
                        type = 'normal';
                    } else if (rand < 0.8) {
                        type = 'coward';
                    } else {
                        type = 'assault';
                    }
                    const enemy = new Enemy(pos.x, pos.y, type);
                    this.enemies.push(enemy);
                }
            }
        }
        
        // Спавн лута
        for (let i = 1; i < this.rooms.length; i++) {
            if (Math.random() < 0.4) {
                const room = this.rooms[i];
                const pos = this.findRandomPositionInRoom(room, 0);
                if (pos) {
                    const isLarge = Math.random() < 0.3;
                    this.loot.push({
                        x: pos.x,
                        y: pos.y,
                        radius: isLarge ? 20 : 15,
                        type: isLarge ? 'big_medkit' : 'medkit',
                        value: isLarge ? 5 : 1
                    });
                }
            }
        }
        
        // Спавн монет
        for (let i = 0; i < this.rooms.length; i++) {
            const room = this.rooms[i];
            const numCoins = Math.floor(Math.random() * 2) + 1;
            
            for (let j = 0; j < numCoins; j++) {
                const pos = this.findRandomPositionInRoom(room, 0);
                if (pos) {
                    // Для первой комнаты проверяем дистанцию от спавна игрока
                    if (i === 0 && pos.distToPlayer < TILE_SIZE * 2) {
                        continue;
                    }
                    this.coins.push({
                        x: pos.x,
                        y: pos.y,
                        radius: 12,
                        value: 1
                    });
                }
            }
        }
        
        console.log(`Спавн: ${this.enemies.length} врагов, ${this.loot.length} аптечек, ${this.coins.length} монет`);
    }
    
    /**
     * Поиск случайной позиции в комнате
     */
    findRandomPositionInRoom(room, minDistToEnemy = TILE_SIZE * 2) {
        for (let attempt = 0; attempt < 50; attempt++) {
            const x = (room.x + room.width / 2 + (Math.random() - 0.5) * room.width * 0.6) * TILE_SIZE;
            const y = (room.y + room.height / 2 + (Math.random() - 0.5) * room.height * 0.6) * TILE_SIZE;
            
            const gridX = Math.floor(x / TILE_SIZE);
            const gridY = Math.floor(y / TILE_SIZE);
            
            if (gridX >= 0 && gridX < MAP_WIDTH && gridY >= 0 && gridY < MAP_HEIGHT && this.MAP[gridY][gridX] === 0) {
                // Проверяем дистанцию до уже существующих врагов
                let tooCloseToEnemy = false;
                for (const enemy of this.enemies) {
                    const edx = x - enemy.x;
                    const edy = y - enemy.y;
                    const distToEnemy = Math.sqrt(edx * edx + edy * edy);
                    if (distToEnemy < minDistToEnemy) {
                        tooCloseToEnemy = true;
                        break;
                    }
                }
                if (tooCloseToEnemy) continue;
                
                const dx = x - this.player.x;
                const dy = y - this.player.y;
                const distToPlayer = Math.sqrt(dx * dx + dy * dy);
                return { x, y, distToPlayer };
            }
        }
        return null;
    }
    
    /**
     * Проверка стены между точками
     */
    isWallBetween(x1, y1, x2, y2) {
        const dist = Math.sqrt((x2 - x1) ** 2 + (y2 - y1) ** 2);
        const steps = Math.max(20, Math.min(100, Math.floor(dist / 5)));
        const dx = (x2 - x1) / steps;
        const dy = (y2 - y1) / steps;
        
        for (let i = 1; i < steps; i++) {
            const checkX = x1 + dx * i;
            const checkY = y1 + dy * i;
            const gridX = Math.floor(checkX / TILE_SIZE);
            const gridY = Math.floor(checkY / TILE_SIZE);
            
            if (gridY >= 0 && gridY < MAP_HEIGHT && gridX >= 0 && gridX < MAP_WIDTH) {
                if (this.MAP[gridY][gridX] === 1) return true;
            }
        }
        return false;
    }
    
    /**
     * Проверяет коллизию для новой позиции
     */
    checkCollision(newX, newY) {
        const r = this.player.radius;
        const points = [
            { dx: r, dy: r }, { dx: -r, dy: r }, { dx: r, dy: -r }, { dx: -r, dy: -r },
            { dx: 0, dy: 0 }, { dx: r, dy: 0 }, { dx: -r, dy: 0 }, { dx: 0, dy: r }, { dx: 0, dy: -r }
        ];

        for (const p of points) {
            const checkX = Math.floor((newX + p.dx) / TILE_SIZE);
            const checkY = Math.floor((newY + p.dy) / TILE_SIZE);

            if (checkY < 0 || checkY >= MAP_HEIGHT || checkX < 0 || checkX >= MAP_WIDTH || this.MAP[checkY][checkX] === 1) {
                return true;
            }
        }
        return false;
    }
    
    /**
     * Стрельба
     */
    shoot() {
        if (this.state !== 'playing') return;
        
        const def = this.weapon.def;
        
        if (this.isGameOver || this.weapon.isShooting || this.weapon.isReloading || this.weapon.ammo <= 0) {
            if (this.weapon.ammo <= 0 && !this.weapon.isReloading) {
                this.reloadWeapon();
            }
            return;
        }
        
        // Ракетница: отдельный звук запуска + визуальные эффекты
        if (def.id === 'rocketLauncher') {
            this.audioManager.playRocketLaunchSound();
            const scale = Math.min(this.width, this.height) / 800;
            this.effects.spawnMuzzleSmoke(this.width / 2, this.height - 120 * scale);
            this.renderer.activateScreenFlash(150, '255,150,50');
        } else {
            this.audioManager.playShootSound();
        }
        this.weapon.ammo--;
        
        if (this.weapon.ammo === 0 && def.autoReloadOnEmpty) {
            this.reloadWeapon();
        } else if (this.weapon.ammo === 0 && def.limitedAmmo) {
            this.scheduleLimitedWeaponExpire(def.id);
        }
        
        this.weapon.isShooting = true;
        this.weapon.shootTimer = def.fireDuration;
        this.weapon.recoil = def.recoil;
        
        // Активация тряски камеры для отдачи оружия
        this.renderer.activateWeaponRecoilShake(def.shake[0], def.shake[1]);

        // Триггер звука для ИИ врагов
        this.soundTrigger = { x: this.player.x, y: this.player.y };
        this.soundTriggerTimer = def.soundTriggerDuration; // Звук слышен в течение заданного времени
        
        // Поиск ближайшего врага
        this.checkShootHit();
    }
    
    /**
     * Получение номера комнаты, в которой находится точка
     */
    getRoomIndexForPosition(x, y) {
        for (let i = 0; i < this.rooms.length; i++) {
            const room = this.rooms[i];
            const roomLeft = room.x * TILE_SIZE;
            const roomRight = (room.x + room.width) * TILE_SIZE;
            const roomTop = room.y * TILE_SIZE;
            const roomBottom = (room.y + room.height) * TILE_SIZE;
            
            if (x >= roomLeft && x <= roomRight && y >= roomTop && y <= roomBottom) {
                return i;
            }
        }
        return -1;
    }
    
    /**
     * Вычисляет расстояние от точки до центра комнаты
     */
    getRoomDistance(x, y, room) {
        const roomCenterX = (room.x + room.width / 2) * TILE_SIZE;
        const roomCenterY = (room.y + room.height / 2) * TILE_SIZE;
        const dx = roomCenterX - x;
        const dy = roomCenterY - y;
        return Math.sqrt(dx * dx + dy * dy);
    }
    
    /**
     * Получает список номеров ближайших комнат к позиции игрока
     * @param {number} count - количество комнат для возврата
     * @returns {number[]} - массив номеров комнат от ближайших к далёким
     */
    getNearestRoomIndices(count) {
        const roomDistances = this.rooms.map((room, index) => ({
            index,
            distance: this.getRoomDistance(this.player.x, this.player.y, room)
        }));
        
        roomDistances.sort((a, b) => a.distance - b.distance);
        
        return roomDistances.slice(0, count).map(r => r.index);
    }
    
    /**
     * Проверяет, находится ли комната "за спиной" игрока
     * комната считается за спиной, если угол между направлением взгляда
     * и вектором к комнате больше 90 градусов (PI/2)
     */
    isRoomBehindPlayer(room) {
        const roomCenterX = (room.x + room.width / 2) * TILE_SIZE;
        const roomCenterY = (room.y + room.height / 2) * TILE_SIZE;
        
        const dx = roomCenterX - this.player.x;
        const dy = roomCenterY - this.player.y;
        const angleToRoom = Math.atan2(dy, dx);
        
        let angleDiff = angleToRoom - this.player.angle;
        while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
        while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
        
        // Если угол больше 90 градусов (PI/2), комната за спиной
        return Math.abs(angleDiff) > Math.PI / 2;
    }
    
    /**
     * Получает индекс подходящей комнаты для спавна врага
     * Исключает: комнату игрока, две ближайшие, и комнаты за спиной
     */
    getValidSpawnRoomIndex() {
        if (this.rooms.length <= 3) {
            // Если комнат меньше или равно 3, спавним в любой кроме первой
            if (this.rooms.length > 1) {
                const roomIndex = 1 + Math.floor(Math.random() * (this.rooms.length - 1));
                return roomIndex;
            }
            return -1;
        }
        
        // Получаем текущую комнату игрока и две ближайшие
        const currentRoomIndex = this.getRoomIndexForPosition(this.player.x, this.player.y);
        const nearestRoomIndices = this.getNearestRoomIndices(2);
        
        // Создаём список недопустимых комнат
        const invalidRoomIndices = new Set();
        
        // Добавляем текущую комнату игрока
        if (currentRoomIndex !== -1) {
            invalidRoomIndices.add(currentRoomIndex);
        }
        
        // Добавляем две ближайшие комнаты
        for (const idx of nearestRoomIndices) {
            invalidRoomIndices.add(idx);
        }
        
        // // Добавляем комнаты за спиной игрока
        // for (let i = 0; i < this.rooms.length; i++) {
        //     if (this.isRoomBehindPlayer(this.rooms[i])) {
        //         invalidRoomIndices.add(i);
        //     }
        // }
        
        // Собираем все допустимые комнаты
        const validRoomIndices = [];
        for (let i = 1; i < this.rooms.length; i++) { // Пропускаем первую комнату
            if (!invalidRoomIndices.has(i)) {
                validRoomIndices.push(i);
            }
        }
        
        if (validRoomIndices.length > 0) {
            // Возвращаем случайную комнату из допустимых
            const randomIndex = Math.floor(Math.random() * validRoomIndices.length);
            return validRoomIndices[randomIndex];
        }
        
        // Если все комнаты недопустимы, выбираем самую далёкую
        return this.rooms.length - 1;
    }
    
    /**
     * Проверка попадания при стрельбе
     */
    checkShootHit() {
        let closestEnemy = null;
        let closestDist = Infinity;
        const aimTolerance = this.weapon.def.aimTolerance;

        for (let enemy of this.enemies) {
            if (enemy.isDead) continue;

            const dx = enemy.x - this.player.x;
            const dy = enemy.y - this.player.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            
            const angleToEnemy = Math.atan2(dy, dx);
            let angleDiff = angleToEnemy - this.player.angle;
            
            while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
            while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;

            if (Math.abs(angleDiff) < aimTolerance) {
                if (!this.isWallBetween(this.player.x, this.player.y, enemy.x, enemy.y)) {
                    if (dist < closestDist) {
                        closestDist = dist;
                        closestEnemy = enemy;
                    }
                }
            }
        }

        if (closestEnemy) {
            const isRocketHit = this.weapon.def.id === 'rocketLauncher';
            
            closestEnemy.health -= this.weapon.def.damage;
            closestEnemy.isHit = true;
            closestEnemy.hitTimer = 10;
            
            if (isRocketHit) {
                this.effects.spawnImpactBurst(closestEnemy.x, closestEnemy.y, false);
                this.audioManager.playExplosionSound();
            }
            
            this.audioManager.playHitSound();
            
            if (closestEnemy.health <= 0) {
                // Крупный второй всплеск при убийстве ракетницей
                if (isRocketHit) {
                    this.effects.spawnImpactBurst(closestEnemy.x, closestEnemy.y, true);
                }
                closestEnemy.isDead = true;
                this.enemiesKilled++;
                
                // Шанс выпадения аптечки
                if (Math.random() < 0.05) {
                    this.loot.push({
                        x: closestEnemy.x + (Math.random() - 0.5) * 40,
                        y: closestEnemy.y + (Math.random() - 0.5) * 40,
                        type: 'big_medkit',
                        value: 5,
                        radius: 13
                    });
                } else {
                    const r = Math.random();
                    let numMedkits = 0;
                    if (r < 0.6) numMedkits = 0;
                    else if (r < 0.95) numMedkits = 1;
                    else if (r < 0.98) numMedkits = 2;
                    else numMedkits = 3;
                    
                    for (let i = 0; i < numMedkits; i++) {
                        this.loot.push({
                            x: closestEnemy.x + (Math.random() - 0.5) * 40,
                            y: closestEnemy.y + (Math.random() - 0.5) * 40,
                            type: 'medkit',
                            value: 1,
                            radius: 10
                        });
                    }
                }
                
                // Шанс дропа оружия (автомат / ракетница)
                this.maybeDropWeapon(closestEnemy.x, closestEnemy.y);
                
                // Переспаун врага
                setTimeout(() => {
                    this.enemies = this.enemies.filter(e => e !== closestEnemy);
                    // Найти подходящую комнату для нового врага
                    const validRoomIndex = this.getValidSpawnRoomIndex();
                    if (validRoomIndex !== -1) {
                        const pos = this.findRandomPositionInRoom(this.rooms[validRoomIndex]);
                        if (pos) {
                            // Спавним врага случайного типа
                            const types = ['normal', 'normal', 'normal', 'coward', 'assault'];
                            const type = types[Math.floor(Math.random() * types.length)];
                            this.enemies.push(new Enemy(pos.x, pos.y, type));
                        }
                    }
                }, 1000);
            }
        }
    }
    
    /**
     * Респаун игрока после смерти на том же уровне
     * Сохраняет геометрию комнат, но заново расставляет врагов, монеты и аптечки
     */
    respawnPlayer() {
        console.log(`🔄 Респаун игрока на уровне ${this.currentLevel}...`);
        
        // Очищаем всех текущих врагов, лут и монеты (старие объекты удаляются)
        this.enemies = [];
        this.loot = [];
        this.coins = [];
        
        // Восстанавливаем позицию игрока на спавн
        if (this.spawnResult) {
            this.player.x = this.spawnResult.spawnPos.x;
            this.player.y = this.spawnResult.spawnPos.y;
        }
        
        // Восстанавливаем угол обзора
        this.player.angle = 0;
        
        // Полный сброс состояния игрока
        this.player.reset();
        
        // Восстанавливаем HP до максимума
        this.player.health = this.player.maxHealth;
        
        // Восстанавливаем патроны и сбрасываем оружие к пистолету
        this.resetToDefaultWeapon();
        
        // Сбрасываем частицы эффектов
        this.effects.reset();
        
        // Устанавливаем таймер неуязвимости
        this.safeTimer = this.safeDuration;
        
        // Сбрасываем таймер авторегенерации
        this.regenTimer = 0;
        this.lastDamageTime = Date.now();
        this.regenStarted = false;
        
        // Сбрасываем счетчики
        this.coinsCollected = 0;
        this.enemiesKilled = 0;
        
        // Снимаем экран Game Over
        this.isGameOver = false;
        this.gameOverTime = 0;
        this.gameOverIsWin = false;
        this.state = 'resuming';
        
        // Переспаиваем все объекты на карте
        this.spawnEntities();
        
        // Музыка текущего уровня продолжает играть (без перезапуска, если уже играет)
        this.audioManager.ensureMusicPlaying(this.currentLevel);
        this.requestPointerLockAndPlay();
        
        console.log(`✅ Респаун завершён! Врагов: ${this.enemies.length}, аптечек: ${this.loot.length}, монет: ${this.coins.length}`);
    }
    
    /**
     * Перезарядка оружия
     */
    reloadWeapon() {
        if (this.state !== 'playing') return;
        if (this.weapon.def.limitedAmmo) return;
        if (this.weapon.isReloading || this.weapon.ammo === this.weapon.maxAmmo) return;
        
        const def = this.weapon.def;
        
        this.weapon.isReloading = true;
        this.weapon.reloadTimer = def.reloadTime;
        this.lastReloadLoopTime = 0;
        
        this.audioManager.playReloadStartSound();
        this.renderer.activateReloadShake(def.reloadStartShake[0], def.reloadStartShake[1]);
        console.log('Перезарядка...');
    }
    
    /**
     * Переключение оружия (клавиши Digit2..Digit9).
     * Доступно только оружие, найденное игроком (выпавшее из врагов).
     * @param {string} id - идентификатор оружия из реестра WEAPONS
     */
    switchWeapon(id) {
        if (!WEAPONS[id] || id === this.weapon.def.id) return;
        
        if (!this.weaponStates[id]) {
            console.log(`🔫 Оружие "${WEAPONS[id].name}" ещё не найдено`);
            return;
        }
        
        this.weapon = this.weaponStates[id];
        console.log(`🔫 Переключение на оружие: ${this.weapon.def.name}`);
    }
    
    /**
     * Подбор оружия: экипируется и сохраняется в weaponStates
     * (повторный подбор создаёт свежее состояние с полным магазином)
     */
    acquireWeapon(id) {
        if (!WEAPONS[id]) return;
        
        this.weaponStates[id] = createWeaponState(id);
        this.weapon = this.weaponStates[id];
        console.log(`🔫 Подобрано оружие: ${this.weapon.def.name} (патронов: ${this.weapon.ammo})`);
    }
    
    /**
     * Полный сброс оружия к пистолету: вызывается при респауне,
     * переходе на уровень и рестарте игры
     */
    resetToDefaultWeapon() {
        this.weapon = createWeaponState(DEFAULT_WEAPON_ID);
        this.weaponStates = { [DEFAULT_WEAPON_ID]: this.weapon };
        this.weaponPickups = [];
        this.lastWeaponDropTime = 0;
    }
    
    /**
     * Шанс дропа оружия с убитого врага (с кулдауном — «периодически»)
     */
    maybeDropWeapon(x, y) {
        const now = Date.now();
        if (now - this.lastWeaponDropTime < WEAPON_DROP_COOLDOWN_MS) return;
        if (Math.random() >= WEAPON_DROP_CHANCE) return;
        
        // Автомат выпадает чаще ракетницы
        const weaponId = Math.random() < 0.7 ? DROPPABLE_WEAPONS[0] : DROPPABLE_WEAPONS[1];
        
        this.weaponPickups.push({
            x: x + (Math.random() - 0.5) * 40,
            y: y + (Math.random() - 0.5) * 40,
            weaponId,
            radius: 18
        });
        this.lastWeaponDropTime = now;
        console.log(`💧 Враг выбросил оружие: ${WEAPONS[weaponId].name}`);
    }
    
    /**
     * Ограниченное оружие исчезает после последнего патрона:
     * игрок возвращается к пистолету (с небольшой задержкой)
     */
    scheduleLimitedWeaponExpire(weaponId) {
        setTimeout(() => {
            if (this.weapon.def.id !== weaponId || this.weapon.ammo > 0 || this.weapon.isReloading) {
                return;
            }
            
            delete this.weaponStates[weaponId];
            this.weapon = this.weaponStates[DEFAULT_WEAPON_ID];
            console.log(`💥 ${WEAPONS[weaponId].name} израсходован — оружие исчезло`);
        }, 350);
    }
    
    /**
     * Рестарт игры
     */
    restartGame() {
        this.state = 'playing';
        this.player.reset();
        this.player.health = this.player.maxHealth;
        this.player.angle = 0;
        
        this.resetToDefaultWeapon();
        this.effects.reset();
        
        this.isGameOver = false;
        this.gameOverTime = 0;
        this.gameOverIsWin = false;
        this.coinsCollected = 0;
        this.enemiesKilled = 0;
        
        // Сброс таймера неуязвимости при рестарте
        this.safeTimer = this.safeDuration;
        
        // Сброс таймера авторегенерации
        this.regenTimer = 0;
        this.lastDamageTime = Date.now();
        this.regenStarted = false;
        
        this.renderer.reset();
        
        this.generateLevel();
        
        console.log('Игра перезапущена!');
    }
    
    /**
     * Игра окончена
     */
    gameOver() {
        this.isGameOver = true;
        this.gameOverTime = Date.now();
        this.gameOverIsWin = false;
        this.state = 'gameover';
        this.mouseFireHeld = false;
        
        // Остановка тряски камеры
        this.renderer.damageShake.active = false;
        this.renderer.weaponShake.active = false;
        this.renderer.damageShake.offsetX = 0;
        this.renderer.damageShake.offsetY = 0;
        this.renderer.weaponShake.offsetX = 0;
        this.renderer.weaponShake.offsetY = 0;
        
        if (document.pointerLockElement === this.canvas) {
            this.isProgrammaticUnlock = true;
            document.exitPointerLock();
        }
    }
    
    /**
     * Победа / Переход на следующий уровень
     */
    gameOverWin() {
        this.isGameOver = true;
        this.gameOverTime = Date.now();
        this.gameOverIsWin = true;
        this.state = 'gameover';
        
        // Остановка тряски камеры
        this.renderer.damageShake.active = false;
        this.renderer.weaponShake.active = false;
        this.renderer.damageShake.offsetX = 0;
        this.renderer.damageShake.offsetY = 0;
        this.renderer.weaponShake.offsetX = 0;
        this.renderer.weaponShake.offsetY = 0;
        
        if (document.pointerLockElement === this.canvas) {
            this.isProgrammaticUnlock = true;
            document.exitPointerLock();
        }
        
        if (this.currentLevel >= MAX_LEVEL) {
            console.log(`🏆 ПОЛНАЯ ПОБЕДА! Пройдено уровней: ${this.currentLevel}!`);
        } else {
            console.log(`✅ Уровень ${this.currentLevel} пройден!`);
        }
    }
    
    /**
     * Чтение данных от геймпада
     */
    updateControllerData() {
        const gamepads = navigator.getGamepads ? navigator.getGamepads() : null;
        if (!gamepads) return;

        // Пробуем все доступные геймпады — на Android контроллер может быть не на индексе 0
        let gamepad = null;
        for (let i = 0; i < gamepads.length; i++) {
            if (gamepads[i]) {
                gamepad = gamepads[i];
                break;
            }
        }

        if (gamepad) {
            if (!this.controllerData.connected && !this.controllerConnectedMessageShown) {
                console.log(`🎮 Контроллер подключен: ${gamepad.id}`);
                console.log(`🎮 Осей: ${gamepad.axes.length}, Кнопок: ${gamepad.buttons.length}`);
                this.controllerConnectedMessageShown = true;
            }

            this.controllerData.connected = true;

            // Определяем тип маппинга: XInput или DirectInput
            // XInput: axes = [LSX, LS_Y, RS_X, RS_Y]
            // DirectInput: порядок осей отличается, часто [LSX, LS_Y, RZ, RS_X, RS_Y, X] и т.д.
            const isXInput = gamepad.mapping === 'standard' || gamepad.axes.length <= 4;
            const axes = gamepad.axes;

            if (isXInput) {
                // Стандартный XInput маппинг
                this.controllerData.leftStickX = axes[0] || 0;
                this.controllerData.leftStickY = axes[1] || 0;
                this.controllerData.rightStickX = axes[2] || 0;
                this.controllerData.rightStickY = axes[3] || 0;
            } else {
                // DirectInput маппинг — ищем стики по размеру значений
                // На Android DirectInput контроллеры могут иметь 6+ осей
                // Типичные раскладки DI:
                //   [0]=LS_X, [1]=LS_Y, [2]=Z/руль, [3]=RS_X, [4]=RS_Y, [5]=RX
                //   Иногда: [0]=X, [1]=Y, [2]=RX, [3]=RY, [4]=Z, [5]=RZ
                // Ищем пару осей с наибольшими значениями для левого и правого стика
                const leftX = axes[0] || 0;
                const leftY = axes[1] || 0;

                // Правый стик в DirectInput обычно на позициях [3],[4] или [4],[5]
                let rightX = 0, rightY = 0;
                if (axes.length >= 5) {
                    // Проверяем, похоже ли [3],[4] на стик (значения близки к -1..1)
                    if (Math.abs(axes[3]) > 0.01 || Math.abs(axes[4]) > 0.01) {
                        rightX = axes[3] || 0;
                        rightY = axes[4] || 0;
                    } else if (axes.length >= 6 && (Math.abs(axes[4]) > 0.01 || Math.abs(axes[5]) > 0.01)) {
                        rightX = axes[4] || 0;
                        rightY = axes[5] || 0;
                    } else {
                        // Fallback: берём [3],[4]
                        rightX = axes[3] || 0;
                        rightY = axes[4] || 0;
                    }
                } else if (axes.length >= 4) {
                    rightX = axes[2] || 0;
                    rightY = axes[3] || 0;
                }

                this.controllerData.leftStickX = leftX;
                this.controllerData.leftStickY = leftY;
                this.controllerData.rightStickX = rightX;
                this.controllerData.rightStickY = rightY;
            }

            // Кнопки — пробуются все известные раскладки
            const btns = gamepad.buttons;

            // LB (Left Bumper) - бег
            // XInput: btn[4], DirectInput: btn[4] или btn[9]
            const runPressed = (btns[4]?.pressed || false) || (btns[6]?.pressed || false) || (btns[9]?.pressed || false);
            this.controllerData.runButton = runPressed;

            // RT (Right Trigger) - огонь
            // XInput: btn[5] или btn[7], DirectInput: btn[5] или btn[10]
            let rtValue = 0;
            for (const idx of [5, 7, 10]) {
                if (btns[idx]?.value !== undefined && btns[idx]?.value > 0) {
                    rtValue = Math.max(rtValue, btns[idx].value);
                }
            }
            const triggerPressed = rtValue > 0.5 || btns[5]?.pressed || btns[7]?.pressed || btns[10]?.pressed;

            // A (кнопка 0) — рестарт
            // XInput: [0], DirectInput: [0] или [12]
            const aPressed = (btns[0]?.pressed || false) || (btns[12]?.pressed || false);
            this.controllerData.aButton = aPressed;

            // B (кнопка 1) — перезарядка
            // XInput: [1], DirectInput: [1] или [13]
            const bPressed = (btns[1]?.pressed || false) || (btns[13]?.pressed || false);
            this.controllerData.bButton = bPressed;

            // Отладочный вывод при нажатии LB
            if (runPressed && !this.controllerData.lastRunDebug) {
                console.log(`🎮 LB нажат`);
                console.log(`🎮 All buttons:`, Array.from(btns).map((b, i) => `${i}:${b.pressed ? 'ON' : ('v=' + b.value?.toFixed(2) || 0)}`).join(', '));
                console.log(`🎮 All axes:`, axes.map((a, i) => `${i}:${a.toFixed(3)}`).join(', '));
                this.controllerData.lastRunDebug = true;
            } else if (!runPressed) {
                this.controllerData.lastRunDebug = false;
            }

            // Обработка стрельбы от RT (только при нажатии, не при удержании)
            if (triggerPressed && !this.controllerData.lastShoot) {
                this.controllerData.triggerButton = true;
                this.shoot();
            }
            this.controllerData.lastShoot = triggerPressed;

            // Обработка перезарядки от B (только при нажатии)
            if (this.controllerData.bButton && !this.controllerData.lastReload) {
                this.reloadWeapon();
            }
            this.controllerData.lastReload = this.controllerData.bButton;

            // Обработка перехода/респауна от A (в меню Game Over)
            if (this.isGameOver && this.controllerData.aButton && !this.controllerData.lastRestart) {
                const timeSinceDeath = Date.now() - this.gameOverTime;
                if (timeSinceDeath >= GAME_OVER_DELAY) {
                    if (this.gameOverIsWin) {
                        this.nextLevel();
                    } else {
                        this.respawnPlayer();
                    }
                }
            }
            this.controllerData.lastRestart = this.controllerData.aButton;
        } else {
            this.controllerData.connected = false;
            this.controllerData.leftStickX = 0;
            this.controllerData.leftStickY = 0;
            this.controllerData.rightStickX = 0;
            this.controllerData.rightStickY = 0;
            this.controllerData.runButton = false;
            this.controllerData.triggerButton = false;
            this.controllerData.aButton = false;
            this.controllerData.bButton = false;
            this.controllerData.lastShoot = false;
            this.controllerData.lastReload = false;
            this.controllerData.lastRestart = false;
        }
    }
    
    /**
     * Обработка тач-контроллера
     */
    updateTouchController() {
        const touchData = this.touchController.getControllerData();
        if (!touchData.connected) {
            this.touchController.clearShootTrigger();
            return;
        }
        
        // Стрельба (только при тапе — triggerButton = true один кадр)
        if (touchData.triggerButton && !this.lastTouchShoot) {
            if (!this.isGameOver) {
                this.shoot();
            } else {
                const timeSinceDeath = Date.now() - this.gameOverTime;
                if (timeSinceDeath >= GAME_OVER_DELAY) {
                    if (this.gameOverIsWin) this.nextLevel();
                    else this.respawnPlayer();
                }
            }
        }
        this.lastTouchShoot = touchData.triggerButton;
        
        // Перезарядка (только при нажатии)
        if (touchData.bButton && !this.lastTouchReload) {
            if (!this.isGameOver) this.reloadWeapon();
        }
        this.lastTouchReload = touchData.bButton;
        
        // Сброс триггера выстрела для след. кадра
        this.touchController.clearShootTrigger();
    }

    /**
     * Обновление игры
     */
    update(deltaTime) {
        const clampedDeltaTime = Math.min(deltaTime, 100);
        
        // Контроллеры: в игре и на Game Over (кнопка A — респаун),
        // но не в меню и не во время ожидания Pointer Lock
        if (this.state === 'playing' || this.state === 'gameover') {
            this.updateControllerData();
            this.updateTouchController();
        }
        
        if (this.isGameOver) return;
        
        // Меню и ожидание Pointer Lock: игровой мир заморожен
        if (this.state !== 'playing') return;
        
        const touchData = this.touchController.getControllerData();
        const effectiveController = touchData.connected ? touchData : this.controllerData;
        
        const movement = this.player.update(this.keys, (newX, newY) => this.checkCollision(newX, newY), clampedDeltaTime, effectiveController);
        
        // Обновление bobbing и звука шагов
        this.player.bobbing.isMoving = movement.isMoving;
        if (movement.shouldPlayFootstep) {
            this.audioManager.playFootstepSound(movement.isRunning);
        }
        
        // Обновление оружия (используем deltaTime для 180 FPS)
        if (this.weapon.isShooting) {
            const shootFrameTime = 5.56; // ~180 FPS
            this.weapon.shootTimer -= clampedDeltaTime / shootFrameTime;
            this.weapon.recoil *= this.weapon.def.recoilDecay;
            if (this.weapon.shootTimer <= 0) {
                this.weapon.isShooting = false;
            }
        }
        
        // Автоматический огонь: удержание ЛКМ стреляет непрерывно
        // (темп ограничен fireDuration через weapon.isShooting в shoot())
        if (this.mouseFireHeld && this.weapon.def.fullAuto && this.state === 'playing' && !this.isGameOver) {
            this.shoot();
        }
        
        // Обновление визуальных эффектов (частицы)
        this.effects.update(clampedDeltaTime);
        
        // Обновление перезарядки (используем deltaTime для 180 FPS)
        if (this.weapon.isReloading) {
            const reloadFrameTime = 5.56; // ~180 FPS
            this.weapon.reloadTimer -= clampedDeltaTime / reloadFrameTime;
            
            const currentTime = Date.now();
            if (currentTime - this.lastReloadLoopTime >= 500) {
                this.audioManager.playReloadLoopSound();
                this.lastReloadLoopTime = currentTime;
            }
            
            if (this.weapon.reloadTimer <= 0) {
                this.weapon.isReloading = false;
                this.weapon.ammo = this.weapon.maxAmmo;
                this.audioManager.playReloadEndSound();
                const finishShake = this.weapon.def.reloadFinishShake;
                this.renderer.activateReloadFinishShake(finishShake[0], finishShake[1]);
                console.log('Перезарядка завершена!');
            }
        }

        // Обновление таймера неуязвимости (используем deltaTime)
        if (this.safeTimer > 0) {
            this.safeTimer -= clampedDeltaTime;
            if (this.safeTimer < 0) {
                this.safeTimer = 0;
            }
            // Отладочный вывод каждые 500ms
            if (Math.floor(this.safeTimer) % 500 < 50) {
                console.log(`🛡️ Неуязвимость: ${(this.safeTimer / 1000).toFixed(1)}s`);
            }
            // Во время неуязвимости сбрасываем lastDamageTime
            this.lastDamageTime = 0;
        }
        
        // Авторегенерация здоровья по 1 HP до 3 (используем deltaTime)
        const timeSinceLastDamage = Date.now() - this.lastDamageTime;
        if (timeSinceLastDamage >= this.regenDelay) {
            // Прошло время задержки - можно регенить
            // Воспроизводим звук начала регена один раз
            if (!this.regenStarted) {
                if (this.audioManager.isInitialized() && this.player.health < 3) {
                    this.audioManager.playRegenStartSound();
                }
                this.regenTimer = this.regenInterval;
                this.regenStarted = true;
                console.log('✨ Начался автореген');
            }
            this.regenTimer += clampedDeltaTime;
            if (this.regenTimer >= this.regenInterval) {
                this.regenTimer = 0;
                if (this.player.health < 3) {
                    this.player.health++;
                    console.log(`❤️ Автореген: ${this.player.health} HP`);
                }
            }
        }
        else {
            this.regenTimer = 0;
            this.regenStarted = false; // сбрасываем флаг при получении урона
        }
        
        // Обновление таймера триггера звука (ИИ)
        if (this.soundTriggerTimer > 0) {
            this.soundTriggerTimer -= deltaTime;
            if (this.soundTriggerTimer <= 0) {
                this.soundTrigger = null;
            }
        }
        
        // Обновление врагов (с учётом deltaTime для 180 FPS)
        const frameTime = 5.56; // ~180 FPS
        
        // Обновление ИИ врагов
        for (let enemy of this.enemies) {
            if (enemy.isDead) continue;
            enemy.updateAI(deltaTime, this);
        }
        
        // Проверка на NaN для отладки
        if (!Number.isFinite(this.safeTimer)) {
            // console.error(`🛡️ ERROR: safeTimer is ${this.safeTimer} (type: ${typeof this.safeTimer})`);
        }
        // console.log(`🛡️ safeTimer: ${typeof this.safeTimer === 'number' ? this.safeTimer.toFixed(0) : 'NaN/undefined'}ms, enemies count: ${this.enemies.length}, deltaTime: ${deltaTime}`);
        for (let enemy of this.enemies) {
            if (enemy.isDead) continue;
            
            const dx = this.player.x - enemy.x;
            const dy = this.player.y - enemy.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            const shootT = typeof enemy.shootTimer === 'number' ? enemy.shootTimer.toFixed(0) : 'NaN/undefined';
            const aimT = typeof enemy.aimingTimer === 'number' ? enemy.aimingTimer.toFixed(0) : 'NaN/undefined';
            // console.log(`👾 Враг: dist=${parseFloat(dist.toFixed(0))}, sshootTimer=${shootT}, aimingTimer=${aimT}, isAiming=${enemy.isAiming}`);
            
            // Эффект попадания (используем deltaTime)
            if (enemy.isHit) {
                enemy.hitTimer -= clampedDeltaTime / frameTime;
                if (enemy.hitTimer <= 0) {
                    enemy.isHit = false;
                }
            }

            // Вспышка выстрела врага (отдельный спрайт), мс — не зависит от FPS
            if (enemy.shootFlashTime > 0) {
                enemy.shootFlashTime -= clampedDeltaTime;
                if (enemy.shootFlashTime <= 0) {
                    enemy.shootFlashTime = 0;
                }
            }
            
            // Таймер стрельбы врага (используем deltaTime)
            enemy.shootTimer -= clampedDeltaTime / frameTime;
            
            const angleToPlayer = Math.atan2(dy, dx);
            let angleDiff = angleToPlayer - enemy.angle;
            while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
            while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
            
            const turnSpeed = 0.1;
            if (Math.abs(angleDiff) < Math.PI) {
                enemy.angle += Math.sign(angleDiff) * Math.min(turnSpeed, Math.abs(angleDiff));
            }
            
            const canSeePlayer = enemy.shootTimer <= 0 && Math.abs(angleDiff) < 1.0 && dist < 1400 && !this.isWallBetween(enemy.x, enemy.y, this.player.x, this.player.y);
            
            if (canSeePlayer) {
                if (!enemy.isAiming) {
                    enemy.isAiming = true;
                    enemy.aimingTimer = enemy.aimingDelay;
                }
                
                // Таймер прицеливания (используем deltaTime)
                enemy.aimingTimer -= clampedDeltaTime / frameTime;
                
                if (enemy.aimingTimer <= 0) {
                    // Проверяем неуязвимость игрока
                    if (this.safeTimer > 0) {
                        // Игрок неуязвим - пропускаем выстрел, но сбрасываем таймеры врага
                        console.log(`⚡ Враг выстрелил, но игрок неуязвим! Осталось: ${(this.safeTimer / 1000).toFixed(1)}s`);
                        enemy.shootTimer = enemy.shootInterval;
                        enemy.isAiming = false;
                        enemy.aimingTimer = 0;
                        enemy.shootFlashTime = 300;
                    } else {
                        this.audioManager.playEnemyShootSound();
                        this.player.health--;
                        this.lastDamageTime = Date.now(); // Сброс таймера регена при получении урона
                        
                        // Триггер звука для ИИ врагов (выстрел врага тоже слышен)
                        this.soundTrigger = { x: enemy.x, y: enemy.y };
                        this.soundTriggerTimer = 2000;
                        this.audioManager.playDamageSound();
                        
                        const angleToEnemy = Math.atan2(-dy, -dx);
                        this.renderer.activateHitVignette();
                        this.renderer.activateDirectionalVignette(angleToEnemy);
                        
                        // Активация виньетки низкого здоровья
                        if (this.player.health <= this.renderer.vignette.lowHealth.minHealthThreshold) {
                            this.renderer.activateLowHealthVignette(Math.max(0, 1 - this.player.health / this.renderer.vignette.lowHealth.minHealthThreshold));
                        }
                        
                        // Активация тряски камеры при получении урона
                        // Смещение камеры происходит в сторону противоположной источнику урона
                        this.renderer.activateDamageShake(500, 35, angleToEnemy);
                        
                        enemy.shootTimer = enemy.shootInterval;
                        enemy.isAiming = false;
                        enemy.aimingTimer = 0;
                        enemy.shootFlashTime = 300;
                    }
                }
            } else {
                enemy.isAiming = false;
                enemy.aimingTimer = 0;
            }
        }
        
        // Сбор лута
        for (let i = this.loot.length - 1; i >= 0; i--) {
            const item = this.loot[i];
            const dist = Math.sqrt((this.player.x - item.x) ** 2 + (this.player.y - item.y) ** 2);
            if (dist < this.player.radius + item.radius) {
                this.player.health = Math.min(this.player.maxHealth, this.player.health + item.value);
                this.audioManager.playPickupSound();
                this.loot.splice(i, 1);
            }
        }
        
        // Сбор монет
        for (let i = this.coins.length - 1; i >= 0; i--) {
            const coin = this.coins[i];
            const dist = Math.sqrt((this.player.x - coin.x) ** 2 + (this.player.y - coin.y) ** 2);
            if (dist < this.player.radius + coin.radius) {
                this.coinsCollected += coin.value;
                this.audioManager.playCoinPickupSound();
                this.coins.splice(i, 1);
                
                if (this.coins.length === 0) {
                    this.gameOverWin();
                }
            }
        }
        
        // Сбор выпавшего оружия (автомат / ракетница)
        for (let i = this.weaponPickups.length - 1; i >= 0; i--) {
            const pickup = this.weaponPickups[i];
            const dist = Math.sqrt((this.player.x - pickup.x) ** 2 + (this.player.y - pickup.y) ** 2);
            if (dist < this.player.radius + pickup.radius) {
                this.audioManager.playPickupSound();
                this.weaponPickups.splice(i, 1);
                this.acquireWeapon(pickup.weaponId);
            }
        }
        
        // Проверка смерти игрока
        if (this.player.health <= 0 && !this.isGameOver) {
            this.gameOver();
        }
    }
    
    /**
     * Переход на следующий уровень
     */
    nextLevel() {
        this.currentLevel++;
        
        // СБРОС СОСТОЯНИЯ GAME OVER - это КРИТИЧНО важно!
        this.isGameOver = false;
        this.gameOverTime = 0;
        this.gameOverIsWin = false;
        this.state = 'resuming';
        
        // Сброс состояний
        this.coinsCollected = 0;
        this.enemiesKilled = 0;
        
        // Полная пересетка игрока
        this.player.reset();
        this.player.health = this.player.maxHealth;
        this.player.angle = 0;
        
        // Оружие остаётся с текущим остатком патронов;
        // пикапы со старой карты невалидны
        this.weaponPickups = [];
        this.lastWeaponDropTime = 0;
        
        // Пустое ограниченное оружие исчезает при переходе
        // (консистентно с scheduleLimitedWeaponExpire)
        const weaponDef = this.weapon.def;
        if (weaponDef.limitedAmmo && this.weapon.ammo === 0) {
            delete this.weaponStates[weaponDef.id];
            this.weapon = this.weaponStates[DEFAULT_WEAPON_ID];
        }
        
        // Сбрасываем частицы эффектов
        this.effects.reset();
        
        // Сброс таймеров
        this.safeTimer = this.safeDuration;
        this.regenTimer = 0;
        this.lastDamageTime = Date.now();
        this.regenStarted = false;
        
        this.renderer.reset();
        
        // Генерация нового уровня
        this.generateLevel();
        
        // Новая тематическая музыка для нового уровня
        this.audioManager.startMusic(this.currentLevel);
        this.requestPointerLockAndPlay();
        
        console.log(`➡️ Переход на уровень ${this.currentLevel}...`);
    }
    
    /**
     * Рестарт игры
     */
    restartGame() {
        this.currentLevel = 1;
        this.state = 'playing';
        
        this.player.reset();
        this.player.health = this.player.maxHealth;
        this.player.angle = 0;
        
        this.resetToDefaultWeapon();
        this.effects.reset();
        
        this.isGameOver = false;
        this.gameOverTime = 0;
        this.gameOverIsWin = false;
        this.coinsCollected = 0;
        this.enemiesKilled = 0;
        
        // Сброс таймера неуязвимости при рестарте
        this.safeTimer = this.safeDuration;
        
        // Сброс таймера авторегенерации
        this.regenTimer = 0;
        this.lastDamageTime = Date.now();
        this.regenStarted = false;
        
        this.renderer.reset();
        this.touchController.reset();
        
        this.generateLevel();
        
        // Снова тема уровня 1
        this.audioManager.startMusic(1);
        
        console.log('Игра перезапущена!');
    }
    
    /**
     * Игровой цикл
     */
    gameLoop(timestamp) {
        // Вычисление deltaTime в миллисекундах
        if (this.lastTime) {
            this.deltaTime = timestamp - this.lastTime;
        } else {
            this.deltaTime = 16.67; // Дефолтное значение ~60 FPS
        }
        this.lastTime = timestamp;
        
        // Ограничение deltaTime максимум 100мс
        const clampedDeltaTime = Math.min(this.deltaTime, 100);
        
        // Обновление игры
        this.update(clampedDeltaTime);
        
        // Отрисовка
        this.render();
        
        // Запрос следующего кадра
        requestAnimationFrame((ts) => this.gameLoop(ts));
    }
    
    /**
     * Отрисовка текущего кадра
     */
    render() {
        this.renderer.render(
            this.canvas, this.ctx, this.width, this.height, this.keys, this.player, this.weapon,
            this.MAP, TILE_SIZE, MAP_WIDTH, MAP_HEIGHT, this.enemies, this.loot, this.coins, this.weaponPickups,
            this.coinsCollected, 0, this.player.health, this.isGameOver, this.gameOverTime, this.gameOverIsWin, this.enemiesKilled, this.currentLevel, this.deltaTime,
            this.effects
        );
        
        // Отрисовка тач-контроллера (джойстики и кнопки поверх игры)
        this.touchController.render(this.ctx, this.width, this.height);
        
        // Меню: стартовый экран / пауза / ожидание Pointer Lock
        if (this.state === 'menu' || this.state === 'paused' || this.state === 'resuming') {
            this.renderer.renderMenu(this.ctx, this.width, this.height,
                this.state === 'menu' ? 'start' : this.state === 'resuming' ? 'resuming' : 'pause', {
                    sfxVolume: this.audioManager.sfxVolume,
                    musicVolume: this.audioManager.musicVolume,
                    focus: this.menu.focus,
                    hover: this.menu.hover,
                    resumeError: this.resumeError,
                    layout: this.getMenuLayout()
                });
        }
    }
    
    /**
     * Запуск игры
     */
    start() {
        this.resizeCanvas();
        this.generateLevel();
        this.lastTime = 0;
        this.deltaTime = 16.67;
        requestAnimationFrame((ts) => this.gameLoop(ts));
        console.log('Игра инициализирована!');
    }
}
