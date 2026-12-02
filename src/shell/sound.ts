import type { HapticKind } from '../platform/types';

/**
 * Звуки синтезируются прямо в браузере (Web Audio) — без звуковых файлов.
 * На iPhone такие звуки сами молчат, когда включён беззвучный режим.
 */

let audio: AudioContext | null = null;

function context(): AudioContext | null {
  if (!audio) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    audio = new Ctor();
  }
  // Браузеры «будят» звук только после касания — звуки и так звучат в ответ на касания
  if (audio.state === 'suspended') void audio.resume();
  return audio;
}

/** Одна нота с мягкой атакой и быстрым затуханием. */
function note(ctx: AudioContext, freq: number, start: number, length: number, volume: number, type: OscillatorType): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(volume, start + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
  osc.connect(gain).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + length + 0.02);
}

export function playSound(kind: HapticKind): void {
  const ctx = context();
  if (!ctx) return;
  const t = ctx.currentTime + 0.005;
  if (kind === 'tap') {
    // Короткий мягкий щелчок; чуть разная высота, чтобы не звучало механически
    note(ctx, 1150 + Math.random() * 120, t, 0.045, 0.06, 'triangle');
  } else if (kind === 'success') {
    // Восходящее арпеджио до-мажор
    [1047, 1319, 1568, 2093].forEach((f, i) => note(ctx, f, t + i * 0.075, 0.28, 0.07, 'sine'));
  } else {
    // Два низких «бу-бу»
    note(ctx, 233, t, 0.12, 0.08, 'triangle');
    note(ctx, 185, t + 0.1, 0.16, 0.08, 'triangle');
  }
}
