declare module 'zzfx' {
  export function zzfx(...parameters: (number | undefined)[]): AudioBufferSourceNode | undefined;
  export const ZZFX: {
    volume: number;
    sampleRate: number;
    audioContext: AudioContext;
    play: (...parameters: (number | undefined)[]) => AudioBufferSourceNode | undefined;
    getNote: (semitoneOffset?: number, rootNoteFrequency?: number) => number;
  };
  export class ZZFXSound {
    constructor(zzfxSound?: (number | undefined)[]);
    play: (
      volume?: number,
      pitch?: number,
      randomnessScale?: number,
      pan?: number,
      loop?: boolean
    ) => AudioBufferSourceNode | undefined;
  }
}
