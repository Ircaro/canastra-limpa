export type SoundName = 'select' | 'deselect' | 'draw' | 'discard' | 'meld' | 'add' | 'morto' | 'bater' | 'turn' | 'error' | 'deal' | 'lixo' | 'canastraLimpa' | 'canastraSuja' | 'mortoVoa' | 'mortoMonte' | 'brilho';

const KEY = 'canastra-limpa:som';

let context: AudioContext | null = null;
let master: GainNode | null = null;
let enabled = load();

function load(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
}

function ensure(): AudioContext | null {
  if (context) return context;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  context = new Ctor();
  master = context.createGain();
  master.gain.value = 0.7;
  const compressor = context.createDynamicsCompressor();
  master.connect(compressor).connect(context.destination);
  void decodeAll(context);
  return context;
}

const SOUNDS: Record<SoundName, readonly (readonly [file: string, gain: number])[]> = {
  select: [['select-a1', 0.187], ['select-a2', 0.195]],
  deselect: [['deselect-a1', 0.152]],
  draw: [['draw-b1', 0.229], ['draw-b2', 0.234], ['draw-b3', 0.249], ['draw-b4', 0.256]],
  discard: [['discard-b1', 0.378], ['discard-b2', 0.335]],
  lixo: [['draw-b1', 0.229], ['draw-b2', 0.234], ['draw-b3', 0.249], ['draw-b4', 0.256]],
  meld: [['draw-b1', 0.229], ['draw-b2', 0.234], ['draw-b3', 0.249], ['draw-b4', 0.256]],
  add: [['draw-b1', 0.229], ['draw-b2', 0.234], ['draw-b3', 0.249], ['draw-b4', 0.256]],
  deal: [['deal-a1', 0.101], ['deal-a2', 0.101]],
  turn: [['turn-a1', 0.754]],
  error: [['error-a1', 0.286]],
  morto: [['morto-d1', 0.275]],
  mortoVoa: [['mortoVoa-a1', 0.381]],
  mortoMonte: [['mortoMonte-b1', 0.225]],
  brilho: [['brilho-a1', 0.308]],
  canastraLimpa: [['canastraLimpa-a1', 0.29]],
  canastraSuja: [['canastraSuja-a1', 0.279]],
  bater: [['bater-a1', 0.259]],
};
const VARIED = new Set<SoundName>(['draw', 'discard', 'lixo', 'meld', 'add', 'select', 'deselect']);

const urls = import.meta.glob<string>('./sons/*.mp3', { eager: true, query: '?url', import: 'default' });
const files = new Map(Object.entries(urls).map(([path, url]) => [path.slice('./sons/'.length, -'.mp3'.length), fetch(url).then((response) => (response.ok ? response.arrayBuffer() : null)).catch(() => null)]));
const buffers = new Map<string, AudioBuffer>();
const lastTake = new Map<SoundName, number>();

async function decodeAll(audio: AudioContext): Promise<void> {
  await Promise.all([...files].map(async ([name, file]) => {
    const bytes = await file;
    if (!bytes) return;
    audio.decodeAudioData(bytes, (buffer) => buffers.set(name, buffer), () => undefined);
  }));
}

function playTake(audio: AudioContext, name: SoundName): void {
  const takes = SOUNDS[name];
  let index = Math.floor(Math.random() * takes.length);
  if (takes.length > 1 && index === lastTake.get(name)) index = (index + 1) % takes.length;
  lastTake.set(name, index);
  const [file, gain] = takes[index];
  const buffer = buffers.get(file);
  if (!buffer || !master) return;
  const source = audio.createBufferSource();
  source.buffer = buffer;
  if (VARIED.has(name)) source.playbackRate.value = 0.97 + Math.random() * 0.06;
  const volume = audio.createGain();
  volume.gain.value = gain;
  source.connect(volume).connect(master);
  source.start();
}

export const sound = {
  get enabled(): boolean {
    return enabled;
  },
  unlock(): void {
    const audio = ensure();
    if (audio?.state === 'suspended') void audio.resume();
  },
  play(name: SoundName): void {
    if (!enabled) return;
    const audio = ensure();
    if (!audio || audio.state !== 'running') return;
    playTake(audio, name);
  },
  toggle(): boolean {
    enabled = !enabled;
    try {
      localStorage.setItem(KEY, enabled ? 'on' : 'off');
    } catch {
      return enabled;
    }
    return enabled;
  },
};
