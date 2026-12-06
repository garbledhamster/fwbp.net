// Original synthesized cues. Pulse entries are delay, pitch, decay, and peak gain.
const sounds = {
  jig: [[0, 370, .045, .17]],
  bite: [[0, 480, .073, .31]],
  hook: [[0, 1000, .075, .40], [.125, 830, .085, .36]],
  hooked: [[0, 310, .14, .27]],
  reel: [[0, 670, .032, .22], [.049, 560, .04, .18]],
  slack: [[0, 290, .17, .27]],
  balanced: [[0, 540, .11, .24]],
  tight: [[0, 735, .11, .29], [.125, 735, .11, .27], [.25, 735, .12, .28]],
  lift: [[0, 420, .09, .24], [.14, 670, .16, .28]],
  miss: [[0, 356, .11, .22], [.15, 258, .18, .22]],
  snap: [[0, 1850, .082, .34]],
  landed: [[0, 245, .65, .48], [.1, 330, .45, .23]],
  'drill-chip': [[0, 510, .065, .28], [.018, 260, .055, .12]],
  'drill-cut': [[0, 119, .21, .27]],
  'drill-strain': [[0, 168, .24, .32], [.043, 242, .12, .12]],
  'drill-splash': [[0, 218, .33, .31], [.03, 100, .22, .23]],
};

const rate = 16000;
function noise(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2147483648 - 1;
  };
}

function makeCue(context, key) {
  const pulses = sounds[key];
  const length = Math.ceil(rate * Math.max(...pulses.map(([at, , duration]) => at + duration)));
  const clip = context.createBuffer(1, length, rate);
  const samples = clip.getChannelData(0);
  const random = noise(41);
  let water = 0;
  const splash = key === 'landed' || key === 'drill-splash';
  const cutting = !splash && key.startsWith('drill-');
  for (const [at, pitch, duration, volume] of pulses) {
    const start = Math.round(at * rate);
    for (let i = start; i < length && i - start < duration * rate; i++) {
      const t = (i - start) / rate;
      const a = Math.sin(t * pitch * Math.PI * 2);
      const envelope = Math.min(1, t / .004) * (1 - t / duration) ** 2;
      const grain = random();
      water += (grain - water) * .14;
      const tone = splash ? water * 2 + grain * .22
        : cutting ? a * .34 + water * .55 + grain * .55
        : a * .85 + grain * .15;
      samples[i] += tone * envelope * volume;
    }
  }
  return clip;
}

function makeLake(context) {
  const clip = context.createBuffer(1, rate * 10, rate);
  const samples = clip.getChannelData(0);
  const random = noise(463);
  let slow = 0;
  let water = 0;
  for (let i = 0; i < samples.length; i++) {
    const n = random();
    slow += (n - slow) * .045;
    water += (n - water) * .22;
    const angle = i / samples.length * Math.PI * 2;
    const edge = Math.min(1, i / 800, (samples.length - 1 - i) / 800);
    samples[i] = edge * ((.43 + .16 * Math.sin(3 * angle)) * slow +
      (.12 + .057 * Math.sin(7 * angle)) * water);
  }
  return clip;
}

export function createTutorialAudio(preferences) {
  let context, master, lakeGain, lakeLoop, foreground;
  let priorityUntil = 0;
  const buffers = new Map();

  function configure() {
    if (!context) return;
    master.gain.setTargetAtTime(preferences.sound ? .8 : 0, context.currentTime, .015);
    lakeGain.gain.setTargetAtTime({ off: 0, quiet: .12, standard: .32 }[preferences.ambience],
      context.currentTime, .025);
    if (!preferences.sound) stop();
  }

  async function unlock() {
    if (!preferences.sound) return false;
    try {
      if (!context) {
        const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext;
        if (!Audio) return false;
        context = new Audio();
        master = context.createGain();
        master.connect(context.destination);
        lakeGain = context.createGain();
        lakeGain.connect(master);
        configure();
      }
      if (context.state !== 'running') await context.resume();
      return context.state === 'running';
    } catch {
      return false;
    }
  }

  function stopCue() {
    foreground?.stop();
    foreground = undefined;
    priorityUntil = 0;
  }

  function stop() {
    stopCue();
    lakeLoop?.stop();
    lakeLoop = undefined;
  }

  function startLake() {
    if (!preferences.sound || context?.state !== 'running' || document.hidden || lakeLoop) return;
    if (!buffers.has('lake')) buffers.set('lake', makeLake(context));
    lakeLoop = context.createBufferSource();
    lakeLoop.buffer = buffers.get('lake');
    lakeLoop.loop = true;
    lakeLoop.connect(lakeGain);
    lakeLoop.start();
  }

  function play(key, { preview = false } = {}) {
    if (!preferences.sound || context?.state !== 'running' || document.hidden) return;
    // Timing, tension, and outcomes can interrupt mechanical cues, and have room to finish.
    const mechanical = key.startsWith('drill-') || ['jig', 'reel', 'hooked'].includes(key);
    if (mechanical && !preview && context.currentTime < priorityUntil) return;
    stopCue();
    if (!buffers.has(key)) buffers.set(key, makeCue(context, key));
    const source = context.createBufferSource();
    source.buffer = buffers.get(key);
    source.connect(master);
    source.onended = () => { if (foreground === source) foreground = undefined; };
    foreground = source;
    if (!mechanical) priorityUntil = context.currentTime + source.buffer.duration;
    source.start();
  }

  return { configure, play, ready: () => context?.state === 'running', startLake, stop, stopCue, unlock };
}
