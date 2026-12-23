/**
 * Реестр оружия Wolfenstein Clone
 *
 * Чтобы добавить новое оружие:
 * 1. Добавить описание в WEAPONS (см. формат ниже).
 * 2. Добавить id в WEAPON_ORDER (порядок переключения клавишами Digit2..Digit9).
 * 3. При необходимости — добавить спрайт-функцию renderXxxSprite в GameRenderer
 *    и связать его через weapon.def.id в renderWeapon().
 *
 * Поля описания оружия:
 * - id:                  уникальный идентификатор
 * - name:                отображаемое имя
 * - maxAmmo:             размер магазина
 * - fireDuration:        длительность анимации/блокировки выстрела (кадры ~180 FPS)
 * - recoil:              начальный recoil (px), затухает recoilDecay-ом
 * - recoilDecay:         множитель затухания recoil за кадр
 * - damage:              урон за попадание
 * - aimTolerance:        допуск угла попадания (радианы)
 * - reloadTime:          длительность перезарядки (кадры ~180 FPS)
 * - autoReloadOnEmpty:   автоматическая перезарядка при пустом магазине
 * - soundTriggerDuration: длительность звукового триггера для ИИ врагов (мс)
 * - shake:               тряска камеры при выстреле [duration мс, maxOffset px]
 * - reloadStartShake:    тряска камеры при начале перезарядки [duration мс, maxOffset px]
 * - reloadFinishShake:   тряска камеры при окончании перезарядки [duration мс, maxOffset px]
 * - limitedAmmo:         ограниченные патроны: без перезарядки, оружие исчезает
 *                        после последнего патрона (игрок возвращается к пистолету)
 * - droppable:           может выпадать из убитых врагов
 * - fullAuto:            автоматический огонь по удержанию ЛКМ
 *                        (без поля — полуавтомат: один клик = один выстрел)
 */

export const WEAPONS = {
    pistol: {
        id: 'pistol',
        name: 'Пистолет',
        maxAmmo: 12,
        fireDuration: 15,
        recoil: 20,
        recoilDecay: 0.8,
        damage: 1,
        aimTolerance: 0.1,
        reloadTime: 300,
        autoReloadOnEmpty: true,
        soundTriggerDuration: 2000,
        shake: [1000, 15],
        reloadStartShake: [1665, 4],
        reloadFinishShake: [200, 10]
    },
    rifle: {
        id: 'rifle',
        name: 'Автомат',
        maxAmmo: 30,
        fireDuration: 8,
        recoil: 12,
        recoilDecay: 0.85,
        damage: 1,
        aimTolerance: 0.12,
        reloadTime: 350,
        autoReloadOnEmpty: false,
        limitedAmmo: true,
        droppable: true,
        fullAuto: true,
        soundTriggerDuration: 1500,
        shake: [800, 12],
        reloadStartShake: [1665, 4],
        reloadFinishShake: [200, 10]
    },
    rocketLauncher: {
        id: 'rocketLauncher',
        name: 'Ракетница',
        maxAmmo: 3,
        fireDuration: 40,
        recoil: 45,
        recoilDecay: 0.9,
        damage: 3,
        aimTolerance: 0.08,
        reloadTime: 500,
        autoReloadOnEmpty: false,
        limitedAmmo: true,
        droppable: true,
        soundTriggerDuration: 2500,
        shake: [1500, 30],
        reloadStartShake: [2000, 6],
        reloadFinishShake: [300, 20]
    }
};

export const WEAPON_ORDER = ['pistol', 'rifle', 'rocketLauncher'];

export const DEFAULT_WEAPON_ID = 'pistol';

// Оружие, которое может выпадать из убитых врагов (первым — более частое)
export const DROPPABLE_WEAPONS = ['rifle', 'rocketLauncher'];

// Шанс дропа оружия с убитого врага
export const WEAPON_DROP_CHANCE = 0.15;

// Минимальный интервал между дропами оружия (мс) — «периодичность»
export const WEAPON_DROP_COOLDOWN_MS = 15000;

export function getWeaponDef(id) {
    const def = WEAPONS[id];
    if (!def) {
        console.warn(`⚠️ Оружие "${id}" не найдено, используется "${DEFAULT_WEAPON_ID}"`);
        return WEAPONS[DEFAULT_WEAPON_ID];
    }
    return def;
}

export function createWeaponState(id = DEFAULT_WEAPON_ID) {
    const def = getWeaponDef(id);
    return {
        def,
        isShooting: false,
        shootTimer: 0,
        recoil: 0,
        ammo: def.maxAmmo,
        maxAmmo: def.maxAmmo,
        isReloading: false,
        reloadTimer: 0
    };
}

export function resetWeaponState(weapon) {
    weapon.isShooting = false;
    weapon.shootTimer = 0;
    weapon.recoil = 0;
    weapon.ammo = weapon.maxAmmo;
    weapon.isReloading = false;
    weapon.reloadTimer = 0;
}