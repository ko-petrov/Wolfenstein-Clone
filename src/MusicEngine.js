/**
 * Процедурная тематическая музыка: у каждого уровня (1-10) — свой уникальный
 * чип-тюн мотив. Все темы синтезируются через Web Audio API (без файлов):
 * луп (~8 долей) рендерится один раз офлайн в AudioBuffer и зацикливается.
 */

// Детерминированный ГПСЧ (mulberry32) — мелодии стабильны от запуска к запуску
function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
        a |= 0; a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// Лады (ступени в полутонах от тоники)
const SCALES = {
    minor:      [0, 2, 3, 5, 7, 8, 10],
    phrygian:   [0, 1, 3, 5, 7, 8, 10],
    dorian:     [0, 2, 3, 5, 7, 9, 10],
    harmonic:   [0, 2, 3, 5, 7, 8, 11],
    mixolydian: [0, 2, 4, 5, 7, 9, 10],
    lydian:     [0, 2, 4, 6, 7, 9, 11],
    phrydom:    [0, 1, 4, 5, 7, 8, 10],
    neapolitan: [0, 1, 3, 4, 6, 7, 10]
};

// Тематика 10 уровней: своё настроение, темп, лад, характер ударных
export const LEVEL_THEMES = [
    { title: 'Казарма',    bpm: 92,  root: 45, scale: 'minor',      drums: 'march',  lead: 'square',   seed: 11 },
    { title: 'Коридоры',   bpm: 104, root: 43, scale: 'phrygian',   drums: 'steady', lead: 'triangle', seed: 23 },
    { title: 'Подземелье', bpm: 96,  root: 41, scale: 'dorian',     drums: 'none',   lead: 'triangle', seed: 37 },
    { title: 'Казематы',   bpm: 112, root: 45, scale: 'harmonic',   drums: 'steady', lead: 'square',   seed: 41 },
    { title: 'Логово',     bpm: 100, root: 43, scale: 'minor',      drums: 'steady', lead: 'sawtooth', seed: 53 },
    { title: 'Механика',   bpm: 120, root: 41, scale: 'neapolitan', drums: 'fast',   lead: 'square',   seed: 67 },
    { title: 'Котёл',      bpm: 126, root: 40, scale: 'phrydom',    drums: 'march',  lead: 'sawtooth', seed: 79 },
    { title: 'Бункер',     bpm: 108, root: 43, scale: 'dorian',     drums: 'steady', lead: 'square',   seed: 97 },
    { title: 'Штурм',      bpm: 132, root: 45, scale: 'dorian',     drums: 'fast',   lead: 'square',   seed: 113 },
    { title: 'Финал',      bpm: 140, root: 47, scale: 'mixolydian', drums: 'march',  lead: 'triangle', seed: 131 }
];

// Аккордовое движение (ступени лада) — одно движение на лад
const PROGRESSIONS = {
    minor:      [0, 5, 3, 4],
    phrygian:   [0, 3, 0, 1],
    dorian:     [0, 3, 5, 4],
    harmonic:   [0, 3, 4, 3],
    mixolydian: [0, 4, 3, 0],
    lydian:     [0, 4, 5, 3],
    phrydom:    [0, 3, 0, 7],
    neapolitan: [0, 1, 4, 5]
};

// Ритм басовых (в долях внутри 2-долевой группы аккорда)
const BASS_RHYTHMS = {
    march:  [0, 1],
    steady: [0, 1],
    fast:   [0, 0.5, 1, 1.5],
    none:   [0, 2]
};

// Ударные: позиции в долях (0..8)
const DRUM_PATTERNS = {
    march:  { kick: [0, 4], snare: [2, 6], hat: [0.5, 1.5, 2.5, 3.5, 4.5, 5.5, 6.5, 7.5] },
    steady: { kick: [0, 4], snare: [2, 6], hat: [0, 1, 2, 3, 4, 5, 6, 7] },
    fast:   { kick: [0, 2, 4, 6], snare: [2, 6], hat: [0.5, 1.5, 2.5, 3.5, 4.5, 5.5, 6.5, 7.5] },
    none:   { kick: [], snare: [], hat: [] }
};

function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
}

// Ступень лада (может выходить за пределы первой октавы) -> сдвиг в полутонах
function scaleOffset(scale, degree) {
    const oct = Math.floor(degree / scale.length);
    const idx = ((degree % scale.length) + scale.length) % scale.length;
    return scale[idx] + oct * 12;
}

/**
 * Рендер темы уровня в зацикливаемый AudioBuffer (стерео)
 * @param {Object} theme - описание темы
 * @param {number} level - номер уровня (для вариативности)
 * @returns {Promise<AudioBuffer>}
 */
export function renderThemeBuffer(theme, level) {
    return new Promise((resolve, reject) => {
        const AC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
        if (!AC) { reject(new Error('OfflineAudioContext не поддерживается')); return; }

        const sampleRate = 44100;
        const beat = 60 / theme.bpm;              // длительность доли, с
        const loopBeats = 8;
        const loopSeconds = loopBeats * beat;
        const length = Math.ceil(loopSeconds * sampleRate);

        const offline = new AC(2, length, sampleRate);
        const t0 = 0.03; // небольшой старт, чтобы не было клика
        const rng = mulberry32(theme.seed * 7919 + level * 104729);

        const scale = SCALES[theme.scale] || SCALES.minor;
        const root = theme.root;                  // MIDI-тоника (бас)
        const prog = PROGRESSIONS[theme.scale] || PROGRESSIONS.minor;

        // --- Шина: мастер -> компрессор (склейка) ---
        const master = offline.createGain();
        master.gain.value = 0.85;
        const comp = offline.createDynamicsCompressor();
        comp.threshold.value = -16;
        comp.knee.value = 18;
        comp.ratio.value = 5;
        comp.attack.value = 0.005;
        comp.release.value = 0.2;
        master.connect(comp);
        comp.connect(offline.destination);

        // Шина задержки для "размаха" мелодии
        const delay = offline.createDelay(1.5);
        delay.delayTime.value = beat * 0.75;
        const delayFb = offline.createGain();
        delayFb.gain.value = 0.25;
        const delayMix = offline.createGain();
        delayMix.gain.value = 0.18;
        delay.connect(delayFb);
        delayFb.connect(delay);
        delay.connect(delayMix);
        delayMix.connect(master);

        // --- Инструменты ---
        function kick(time, gain) {
            const osc = offline.createOscillator();
            const g = offline.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(130, time);
            osc.frequency.exponentialRampToValueAtTime(45, time + 0.12);
            g.gain.setValueAtTime(gain, time);
            g.gain.exponentialRampToValueAtTime(0.001, time + 0.15);
            osc.connect(g);
            g.connect(master);
            osc.start(time);
            osc.stop(time + 0.16);
        }

        function noiseBurst(time, dur, filterType, filterFreq, gain, pan = 0) {
            const buf = offline.createBuffer(1, Math.ceil(dur * sampleRate), sampleRate);
            const data = buf.getChannelData(0);
            for (let i = 0; i < data.length; i++) {
                data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
            }
            const src = offline.createBufferSource();
            src.buffer = buf;
            const f = offline.createBiquadFilter();
            f.type = filterType;
            f.frequency.value = filterFreq;
            f.Q.value = 0.8;
            const g = offline.createGain();
            g.gain.setValueAtTime(gain, time);
            g.gain.exponentialRampToValueAtTime(0.001, time + dur);
            src.connect(f);
            f.connect(g);
            const panNode = offline.createStereoPanner();
            panNode.pan.value = pan;
            g.connect(panNode);
            panNode.connect(master);
            src.start(time);
        }

        function snare(time, gain) {
            noiseBurst(time, 0.18, 'bandpass', 1900, gain, (rng() - 0.5) * 0.3);
        }

        function hat(time, gain) {
            noiseBurst(time, 0.05, 'highpass', 6500, gain, (rng() - 0.5) * 0.5);
        }

        function bassNote(time, midi, dur, gain) {
            const osc = offline.createOscillator();
            const g = offline.createGain();
            const f = offline.createBiquadFilter();
            osc.type = 'triangle';
            osc.frequency.value = midiToFreq(midi);
            f.type = 'lowpass';
            f.frequency.value = 500;
            const t = time;
            g.gain.setValueAtTime(0.0001, t);
            g.gain.linearRampToValueAtTime(gain, t + 0.012);
            g.gain.setValueAtTime(gain, t + dur * 0.6);
            g.gain.exponentialRampToValueAtTime(0.001, t + dur);
            osc.connect(f);
            f.connect(g);
            g.connect(master);
            osc.start(t);
            osc.stop(t + dur + 0.02);
        }

        function leadNote(time, midi, dur, gain, pan) {
            const osc = offline.createOscillator();
            const g = offline.createGain();
            const f = offline.createBiquadFilter();
            osc.type = theme.lead || 'square';
            osc.frequency.value = midiToFreq(midi);
            f.type = 'lowpass';
            f.frequency.value = 2400;
            g.gain.setValueAtTime(0.0001, time);
            g.gain.linearRampToValueAtTime(gain, time + 0.008);
            g.gain.setValueAtTime(gain * 0.8, time + dur * 0.55);
            g.gain.exponentialRampToValueAtTime(0.001, time + dur);
            const panNode = offline.createStereoPanner();
            panNode.pan.value = pan;
            osc.connect(f);
            f.connect(g);
            g.connect(panNode);
            panNode.connect(master);
            panNode.connect(delay); // лёгкая эхо-задержка
            osc.start(time);
            osc.stop(time + dur + 0.02);
        }

        function padChord(time, midis, dur) {
            for (const midi of midis) {
                for (const detune of [-4, 4]) {
                    const osc = offline.createOscillator();
                    const g = offline.createGain();
                    osc.type = 'sine';
                    osc.frequency.value = midiToFreq(midi);
                    osc.detune.value = detune;
                    const t = time;
                    g.gain.setValueAtTime(0.0001, t);
                    g.gain.linearRampToValueAtTime(0.04, t + 0.35);
                    g.gain.setValueAtTime(0.04, t + dur - 0.3);
                    g.gain.linearRampToValueAtTime(0.0001, t + dur);
                    osc.connect(g);
                    g.connect(master);
                    osc.start(t);
                    osc.stop(t + dur + 0.05);
                }
            }
        }

        // --- Ударные ---
        const dp = DRUM_PATTERNS[theme.drums] || DRUM_PATTERNS.steady;
        for (const b of dp.kick) kick(t0 + b * beat, 0.5);
        for (const b of dp.snare) snare(t0 + b * beat, 0.22);
        for (let e = 0; e < 16; e++) {
            const pos = e * 0.5;
            if (dp.hat.includes(pos)) {
                hat(t0 + pos * beat, 0.06 + (e % 2 ? 0.03 : 0));
            }
        }

        // --- Аккорды, бас, пэды, мелодия ---
        const bassRhythm = BASS_RHYTHMS[theme.drums] || BASS_RHYTHMS.steady;
        const leadDur = beat * 0.45;

        // Генерация мелодии: 16 восьмых на луп, "прогулка" по ладу с опорой на аккорд
        let degree = 7; // старт в середине лада
        const melody = [];
        for (let slot = 0; slot < 16; slot++) {
            const chordIdx = Math.floor(slot / 4); // аккорд меняется каждые 2 доли
            const chordBase = prog[chordIdx];
            if (rng() < 0.18) {
                melody.push(null); // пауза
                continue;
            }
            if (rng() < 0.45) {
                // Опора на тоновый ряд аккорда (триада: 0, +2, +4 ступени)
                const chordTones = [chordBase, chordBase + 2, chordBase + 4, chordBase + 7];
                degree = chordTones[Math.floor(rng() * chordTones.length)];
            } else {
                const stepChoices = [-2, -1, -1, 1, 1, 2];
                degree += stepChoices[Math.floor(rng() * stepChoices.length)];
            }
            degree = Math.max(0, Math.min(14, degree));
            melody.push(degree);
        }

        for (let chordIdx = 0; chordIdx < 4; chordIdx++) {
            const chordStart = t0 + chordIdx * 2 * beat;
            const chordDeg = prog[chordIdx];
            const chordRootMidi = root - 12 + scaleOffset(scale, chordDeg);

            // Пэд: триада на протяжении всего аккорда
            padChord(chordStart, [
                root + scaleOffset(scale, chordDeg),
                root + scaleOffset(scale, chordDeg + 2),
                root + scaleOffset(scale, chordDeg + 4)
            ], 2 * beat + 0.3);

            // Бас
            for (const off of bassRhythm) {
                const midi = chordRootMidi + (off > 1 ? 7 : 0);
                bassNote(chordStart + off * beat, midi, Math.max(0.15, beat * 0.55), 0.3);
            }

            // Мелодия (восьмые внутри аккорда)
            for (let s = 0; s < 4; s++) {
                const slot = chordIdx * 4 + s;
                const d = melody[slot];
                if (d === null) continue;
                const midi = root + 12 + scaleOffset(scale, d);
                const pan = (rng() - 0.5) * 0.5;
                leadNote(chordStart + s * (beat / 2), midi, leadDur, 0.13, pan);
            }
        }

        offline.startRendering()
            .then((buffer) => resolve(buffer))
            .catch((err) => reject(err));
    });
}

/**
 * Движок воспроизведения тематической музыки
 * Луп рендерится один раз (кэшируется), дальше — бесшовный цикл.
 */
export class MusicEngine {
    constructor() {
        this.ctx = null;           // AudioContext (живой)
        this.bus = null;           // GainNode шины музыки
        this.buffers = new Map();  // level -> AudioBuffer
        this.source = null;
        this.currentLevel = -1;
        this.pendingLevel = -1;    // луп, который ещё рендерится
    }

    /**
     * Привязка к аудио-контексту (вызывается при инициализации AudioManager)
     */
    attach(ctx, bus) {
        this.ctx = ctx;
        this.bus = bus;
    }

    /**
     * Воспроизведение темы уровня (1..N).
     * Повторные вызовы для той же темы (включая период рендера) игнорируются.
     */
    play(level) {
        if (!this.ctx || !this.bus) return;
        if (this.currentLevel === level && (this.source || this.pendingLevel === level)) return;
        this.stop();
        this.currentLevel = level;
        this.pendingLevel = level;
        this.ensureBuffer(level).then((buffer) => {
            // Тема уже сменилась — старый рендер не актуален
            if (this.currentLevel !== level || this.pendingLevel !== level) return;
            this.pendingLevel = -1;
            const src = this.ctx.createBufferSource();
            src.buffer = buffer;
            src.loop = true;
            src.connect(this.bus);
            src.start();
            this.source = src;
        }).catch((err) => {
            console.warn('Не удалось сгенерировать музыку:', err);
            this.currentLevel = -1;
            this.pendingLevel = -1;
        });
    }

    /**
     * Гарантирует, что играет тема уровня (без перезапуска, если уже играет)
     */
    ensurePlaying(level) {
        this.play(level);
    }

    stop() {
        if (this.source) {
            try {
                this.source.onended = null;
                this.source.stop();
            } catch (e) { /* уже остановлен */ }
            this.source.disconnect();
            this.source = null;
        }
    }

    async ensureBuffer(level) {
        const idx = ((level - 1) % LEVEL_THEMES.length + LEVEL_THEMES.length) % LEVEL_THEMES.length;
        const key = idx;
        if (this.buffers.has(key)) return this.buffers.get(key);
        const theme = LEVEL_THEMES[idx];
        const buffer = await renderThemeBuffer(theme, level);
        this.buffers.set(key, buffer);
        return buffer;
    }
}
