// Makes the soundtrack from a story's score. Everything is synthesized here,
// so there are no samples or songs to license.

const RATE = 44100;
const TAU = Math.PI * 2;
const BEAT = 0.5; // seconds, so 120 beats per minute
const hz = (note) => 440 * 2 ** ((note - 69) / 12);

/** Builds a sound of `seconds` from sample(t), with soft edges to avoid clicks. */
function tone(seconds, sample) {
  const n = Math.floor(seconds * RATE);
  return Float32Array.from({ length: n }, (_, i) =>
    sample(i / RATE) * Math.min(1, i / 200, (n - i) / 900));
}
/** A tone whose pitch moves over time. */
function sweep(seconds, pitch, decay) {
  let phase = 0;
  return tone(seconds, (t) => {
    phase += (TAU * pitch(t)) / RATE;
    return Math.sin(phase) * Math.exp(-decay * t);
  });
}
// Repeatable noise, so the same story always gives the same file.
function noise() {
  let state = 7;
  return () => {
    state = (state * 16807) % 2147483647;
    return (state / 2147483647) * 2 - 1;
  };
}
const pluck = (note, seconds, decay = 4) => {
  const f = hz(note);
  return tone(seconds, (t) =>
    (Math.sin(TAU * f * t) + 0.3 * Math.sin(TAU * 2 * f * t) + 0.12 * Math.sin(TAU * 3 * f * t)) * Math.exp(-decay * t));
};

const SOUNDS = {
  pop: () => sweep(0.08, (t) => 420 + 10000 * t, 8),
  boing: () => sweep(0.45, (t) => 190 + 240 * t + 130 * Math.sin(TAU * 9 * t) * Math.exp(-4 * t), 5),
  ding: () => pluck(88, 0.9, 5),
  buzz: () => tone(0.5, (t) => 0.4 * (Math.sign(Math.sin(TAU * 98 * t)) + Math.sign(Math.sin(TAU * 104 * t)))),
  whoosh: () => {
    const next = noise();
    let low = 0;
    return tone(0.8, (t) => {
      low += (next() - low) * 0.08;
      return low * 4 * Math.sin((Math.PI * t) / 0.8) ** 2;
    });
  },
  tada: () => {
    const notes = [60, 64, 67, 72, 76].map((n) => pluck(n, 1.4, 2.5));
    return notes[0].map((_, i) => notes.reduce((sum, n) => sum + n[i], 0) * 0.35);
  },
};

// Chords as MIDI notes, one per two beats, and which chord notes the melody plays.
const MUSIC = {
  happy: { chords: [[60, 64, 67], [57, 60, 64], [65, 69, 72], [67, 71, 74]], melody: [0, 2, 1, 2], drums: true },
  tense: { chords: [[57, 60, 64], [56, 59, 64], [57, 60, 64], [53, 57, 60]], melody: [0, 1, 0, 2], drums: false },
  win: { chords: [[65, 69, 72], [67, 71, 74], [60, 64, 67], [60, 64, 67]], melody: [2, 1, 2, 0], drums: true },
};

/** Returns a mono 16-bit WAV file for a story's score. */
export function soundtrack(score, duration) {
  const mix = new Float32Array(Math.ceil(duration * RATE));
  const add = (when, sound, gain) => {
    const at = Math.round(when * RATE);
    for (let i = 0; i < sound.length && at + i < mix.length; i++) mix[at + i] += sound[i] * gain;
  };
  const kick = sweep(0.18, (t) => 50 + 70 * Math.exp(-30 * t), 16);
  const hiss = noise();
  const hat = tone(0.05, (t) => hiss() * Math.exp(-75 * t));

  for (const scene of score) {
    if (scene.music !== "none") {
      const style = MUSIC[scene.music];
      if (!style) throw new Error(`Unknown music "${scene.music}". Use ${Object.keys(MUSIC).join(", ")} or none.`);
      for (let beat = 0; beat * BEAT < scene.length; beat++) {
        const when = scene.start + beat * BEAT;
        const chord = style.chords[Math.floor(beat / 2) % style.chords.length];
        add(when, pluck(chord[0] - 24, 0.45), 0.4);
        add(when, pluck(chord[style.melody[beat % 4]] + 12, 0.45), 0.2);
        add(when + BEAT / 2, pluck(chord[(beat + 1) % 3] + 12, 0.24), 0.1);
        if (style.drums) {
          if (beat % 2 === 0) add(when, kick, 0.5);
          add(when + BEAT / 2, hat, 0.12);
        }
      }
    }
    for (const [when, name] of scene.sounds) {
      if (!SOUNDS[name]) throw new Error(`Unknown sound "${name}". Use ${Object.keys(SOUNDS).join(", ")}.`);
      add(scene.start + when, SOUNDS[name](), 0.3);
    }
  }

  const peak = mix.reduce((most, x) => Math.max(most, Math.abs(x)), 1e-9);
  const file = Buffer.alloc(44 + mix.length * 2);
  file.write("RIFF", 0);
  file.writeUInt32LE(36 + mix.length * 2, 4);
  file.write("WAVEfmt ", 8);
  file.writeUInt32LE(16, 16);
  file.writeUInt16LE(1, 20); // PCM
  file.writeUInt16LE(1, 22); // mono
  file.writeUInt32LE(RATE, 24);
  file.writeUInt32LE(RATE * 2, 28);
  file.writeUInt16LE(2, 32);
  file.writeUInt16LE(16, 34);
  file.write("data", 36);
  file.writeUInt32LE(mix.length * 2, 40);
  mix.forEach((x, i) => {
    const fadeOut = Math.min(1, (mix.length - i) / (RATE * 0.5));
    file.writeInt16LE(Math.round((x / peak) * 0.8 * fadeOut * 32767), 44 + i * 2);
  });
  return file;
}
