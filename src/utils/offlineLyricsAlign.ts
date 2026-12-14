import type { Track } from '../types/music';
import { getOfflineTrackBlob } from './offlineScanner';

export interface OfflineLyricsAlignResult {
  vocalStartSec: number;
  timestamps: number[];
  usedAudioAnalysis: boolean;
}

interface AnalyzedVocalProfile {
  durationSec: number;
  hopSec: number;
  vocalActivity: Float32Array;
  phraseEnvelope: Float32Array;
  vocalFlux: Float32Array;
  vocalStartSec: number;
  vocalEndSec: number;
  segments: Array<{ start: number; end: number }>;
  onsetPeaks: Array<{ time: number; strength: number }>;
}

const analysisCache = new Map<string, AnalyzedVocalProfile>();
const MAX_CACHE_ENTRIES = 3;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function roundTwo(v: number): number {
  return Math.round(v * 100) / 100;
}

/**
 * In-place radix-2 Cooley-Tukey FFT on real/imag arrays of power-of-2 length N.
 */
function fftInPlace(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  let j = 0;
  for (let i = 1; i < n; i += 1) {
    let bit = n >> 1;
    while (j & bit) {
      j ^= bit;
      bit >>= 1;
    }
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }

  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const angleStep = (-2 * Math.PI) / len;
    const wCosStep = Math.cos(angleStep);
    const wSinStep = Math.sin(angleStep);
    for (let start = 0; start < n; start += len) {
      let wRe = 1;
      let wIm = 0;
      for (let k = 0; k < half; k += 1) {
        const evenIdx = start + k;
        const oddIdx = evenIdx + half;
        const tRe = wRe * re[oddIdx] - wIm * im[oddIdx];
        const tIm = wRe * im[oddIdx] + wIm * re[oddIdx];
        re[oddIdx] = re[evenIdx] - tRe;
        im[oddIdx] = im[evenIdx] - tIm;
        re[evenIdx] += tRe;
        im[evenIdx] += tIm;
        const nextWRe = wRe * wCosStep - wIm * wSinStep;
        wIm = wRe * wSinStep + wIm * wCosStep;
        wRe = nextWRe;
      }
    }
  }
}

function percentile(values: Float32Array, p: number): number {
  if (values.length === 0) return 0;
  const copy = Float32Array.from(values);
  copy.sort();
  const idx = clamp(Math.floor(p * (copy.length - 1)), 0, copy.length - 1);
  return copy[idx];
}

function buildVocalProfileFromBuffer(audioBuffer: AudioBuffer): AnalyzedVocalProfile {
  const durationSec = Math.max(1, audioBuffer.duration);
  const srcRate = audioBuffer.sampleRate;
  const srcLen = audioBuffer.length;
  const numChannels = Math.max(1, Math.min(2, audioBuffer.numberOfChannels));
  const ch0 = audioBuffer.getChannelData(0);
  const ch1 = numChannels > 1 ? audioBuffer.getChannelData(1) : null;

  // Downsample mono to 8000 Hz (Nyquist 4000 Hz covers full singing fundamental & formants)
  const targetRate = 8000;
  const monoLen = Math.max(256, Math.floor(durationSec * targetRate));
  const mono = new Float32Array(monoLen);
  const stepRatio = srcRate / targetRate;

  for (let i = 0; i < monoLen; i += 1) {
    const startIdx = Math.min(srcLen - 1, Math.floor(i * stepRatio));
    const endIdx = Math.min(srcLen, Math.max(startIdx + 1, Math.floor((i + 1) * stepRatio)));
    let sum = 0;
    for (let s = startIdx; s < endIdx; s += 1) {
      sum += ch1 ? (ch0[s] + ch1[s]) * 0.5 : ch0[s];
    }
    mono[i] = sum / Math.max(1, endIdx - startIdx);
  }

  const fftSize = 256; // 31.25 Hz/bin at 8000 Hz
  const hopSize = 160; // 20 ms hop (50 fps)
  const hopSec = hopSize / targetRate;
  const frameCount = Math.max(1, Math.floor((monoLen - fftSize) / hopSize) + 1);

  const hann = new Float32Array(fftSize);
  for (let n = 0; n < fftSize; n += 1) {
    hann[n] = 0.5 * (1 - Math.cos((2 * Math.PI * n) / (fftSize - 1)));
  }

  const re = new Float32Array(fftSize);
  const im = new Float32Array(fftSize);
  const prevVocalMag = new Float32Array(96);

  const rawVocalScore = new Float32Array(frameCount);
  const vocalFlux = new Float32Array(frameCount);

  for (let f = 0; f < frameCount; f += 1) {
    const offset = f * hopSize;
    for (let n = 0; n < fftSize; n += 1) {
      re[n] = mono[offset + n] * hann[n];
      im[n] = 0;
    }
    fftInPlace(re, im);

    let bassE = 0; // bins 2..7 (~62..218 Hz)
    let lowVocalE = 0; // bins 8..20 (~250..625 Hz)
    let midVocalE = 0; // bins 21..83 (~656..2593 Hz)
    let highE = 0; // bins 90..127 (~2812..3968 Hz)
    let logGeoSum = 0;
    let arithSum = 0;
    let flux = 0;
    const vocalBinsCount = 83 - 8 + 1;

    for (let b = 2; b < 128; b += 1) {
      const mag = Math.hypot(re[b], im[b]);
      const power = mag * mag;

      if (b <= 7) {
        bassE += power;
      } else if (b <= 83) {
        if (b <= 20) lowVocalE += power;
        else midVocalE += power;
        const safeMag = mag + 1e-6;
        logGeoSum += Math.log(safeMag);
        arithSum += safeMag;
      } else if (b >= 90) {
        highE += power;
      }

      if (b >= 10 && b <= 89) {
        const diff = mag - prevVocalMag[b];
        if (diff > 0) flux += diff;
        prevVocalMag[b] = prevVocalMag[b] * 0.45 + mag * 0.55;
      }
    }

    const geomMean = Math.exp(logGeoSum / vocalBinsCount);
    const arithMean = arithSum / vocalBinsCount + 1e-8;
    const flatness = clamp(geomMean / arithMean, 0, 1);
    const tonality = 1 - flatness; // higher for voiced harmonic singing vs percussive noise

    const vocalE = lowVocalE * 0.45 + midVocalE * 1.15;
    const vocalRms = Math.sqrt(vocalE / vocalBinsCount);
    const nonVocalRms = Math.sqrt((bassE * 0.8 + highE * 0.65) / 44 + 1e-9);
    const ratioBoost = clamp(vocalRms / (nonVocalRms + 0.02), 0.35, 1.8);

    const logVocal = Math.log1p(vocalRms * 18);
    rawVocalScore[f] = logVocal * (0.42 + 0.58 * tonality) * (0.55 + 0.45 * ratioBoost);
    vocalFlux[f] = Math.log1p(flux * 0.25);
  }

  // Normalize & smooth curves
  const vocalActivity = new Float32Array(frameCount);
  for (let f = 0; f < frameCount; f += 1) {
    let sum = 0;
    let cnt = 0;
    for (let k = -2; k <= 2; k += 1) {
      const idx = f + k;
      if (idx >= 0 && idx < frameCount) {
        sum += rawVocalScore[idx];
        cnt += 1;
      }
    }
    vocalActivity[f] = sum / Math.max(1, cnt);
  }

  const phraseEnvelope = new Float32Array(frameCount);
  for (let f = 0; f < frameCount; f += 1) {
    let sum = 0;
    let cnt = 0;
    for (let k = -12; k <= 12; k += 1) {
      const idx = f + k;
      if (idx >= 0 && idx < frameCount) {
        sum += vocalActivity[idx];
        cnt += 1;
      }
    }
    phraseEnvelope[f] = sum / Math.max(1, cnt);
  }

  // Syllabic cadence score: local modulation of flux over ~0.7s window
  const syllableMod = new Float32Array(frameCount);
  for (let f = 0; f < frameCount; f += 1) {
    let sum = 0;
    let cnt = 0;
    for (let k = -17; k <= 17; k += 1) {
      const idx = f + k;
      if (idx >= 0 && idx < frameCount) {
        sum += vocalFlux[idx];
        cnt += 1;
      }
    }
    syllableMod[f] = sum / Math.max(1, cnt);
  }

  const floorP15 = percentile(phraseEnvelope, 0.15);
  const singingP72 = percentile(phraseEnvelope, 0.72);
  const dynamicRange = Math.max(0.05, singingP72 - floorP15);
  const entryThreshold = floorP15 + dynamicRange * 0.36;
  const activeThreshold = floorP15 + dynamicRange * 0.27;
  const syllableFloor = percentile(syllableMod, 0.2);

  // Detect vocalStartSec (avoid triggering early on quiet/steady instrumental intros)
  let vocalStartFrame = 0;
  const minSustainFrames = Math.min(frameCount, Math.round(0.48 / hopSec));
  const maxIntroFrames = Math.min(frameCount - 1, Math.floor((durationSec * 0.52) / hopSec));

  // If the very opening already has full-strength vocal energy + syllabic motion, don't force an intro skip
  const openingEnd = Math.min(frameCount, Math.round(1.4 / hopSec));
  let openingAvg = 0;
  let openingSyll = 0;
  for (let f = 0; f < openingEnd; f += 1) {
    openingAvg += phraseEnvelope[f];
    openingSyll += syllableMod[f];
  }
  openingAvg /= Math.max(1, openingEnd);
  openingSyll /= Math.max(1, openingEnd);

  if (
    openingAvg >= floorP15 + dynamicRange * 0.65 &&
    openingSyll >= syllableFloor * 1.05
  ) {
    vocalStartFrame = Math.min(frameCount - 1, Math.round(0.25 / hopSec));
  } else {
    let foundStart = false;
    for (let f = 0; f <= maxIntroFrames - minSustainFrames; f += 1) {
      if (phraseEnvelope[f] < entryThreshold) continue;
      let aboveCount = 0;
      let avgSyll = 0;
      for (let k = 0; k < minSustainFrames; k += 1) {
        if (phraseEnvelope[f + k] >= entryThreshold * 0.85) aboveCount += 1;
        avgSyll += syllableMod[f + k];
      }
      avgSyll /= minSustainFrames;
      if (aboveCount >= Math.floor(minSustainFrames * 0.78) && avgSyll >= syllableFloor * 0.92) {
        vocalStartFrame = f;
        foundStart = true;
        break;
      }
    }
    if (!foundStart) {
      vocalStartFrame = Math.min(frameCount - 1, Math.round(Math.min(4, durationSec * 0.06) / hopSec));
    }
  }

  // Refine vocalStartFrame slightly backward to exact rising flux onset
  const lookBackStart = Math.max(0, vocalStartFrame - Math.round(0.36 / hopSec));
  let bestRiseFrame = vocalStartFrame;
  let bestRiseScore = -Infinity;
  for (let f = lookBackStart; f <= Math.min(frameCount - 1, vocalStartFrame + 5); f += 1) {
    const score = vocalFlux[f] * 1.3 + (vocalActivity[f] - floorP15);
    if (score > bestRiseScore && vocalActivity[f] >= activeThreshold * 0.8) {
      bestRiseScore = score;
      bestRiseFrame = f;
    }
  }
  const vocalStartSec = clamp(bestRiseFrame * hopSec, 0.15, Math.max(0.5, durationSec * 0.6));

  // Detect vocalEndSec
  let vocalEndFrame = frameCount - 1;
  for (let f = frameCount - 1; f > vocalStartFrame; f -= 1) {
    if (phraseEnvelope[f] >= activeThreshold) {
      vocalEndFrame = Math.min(frameCount - 1, f + Math.round(0.4 / hopSec));
      break;
    }
  }
  const vocalEndSec = clamp(
    vocalEndFrame * hopSec,
    Math.min(durationSec - 0.3, vocalStartSec + 1),
    Math.max(vocalStartSec + 1, durationSec - 0.3)
  );

  // Build active singing segments (merge brief breath pauses < 0.7s, keep interludes >= 1.25s)
  const rawActive = new Uint8Array(frameCount);
  for (let f = Math.floor(vocalStartSec / hopSec); f <= Math.ceil(vocalEndSec / hopSec); f += 1) {
    if (f >= 0 && f < frameCount && phraseEnvelope[f] >= activeThreshold) {
      rawActive[f] = 1;
    }
  }

  const minGapFrames = Math.round(0.75 / hopSec);
  const minSegFrames = Math.round(0.45 / hopSec);
  const segments: Array<{ start: number; end: number }> = [];
  let segStart = -1;
  let lastOn = -1;

  for (let f = 0; f < frameCount; f += 1) {
    if (rawActive[f]) {
      if (segStart < 0) segStart = f;
      lastOn = f;
    } else if (segStart >= 0 && f - lastOn >= minGapFrames) {
      if (lastOn - segStart >= minSegFrames) {
        segments.push({
          start: Math.max(vocalStartSec, segStart * hopSec),
          end: Math.min(vocalEndSec, lastOn * hopSec),
        });
      }
      segStart = -1;
    }
  }
  if (segStart >= 0 && lastOn - segStart >= minSegFrames) {
    segments.push({
      start: Math.max(vocalStartSec, segStart * hopSec),
      end: Math.min(vocalEndSec, lastOn * hopSec),
    });
  }

  if (segments.length === 0) {
    segments.push({ start: vocalStartSec, end: vocalEndSec });
  } else {
    segments[0].start = Math.min(segments[0].start, vocalStartSec);
  }

  // Extract vocal phrase onset peaks (strong local maxima of flux + energy rise)
  const onsetPeaks: Array<{ time: number; strength: number }> = [];
  const fluxP55 = percentile(vocalFlux, 0.55);
  const minPeakDistFrames = Math.round(0.28 / hopSec);
  let lastPeakFrame = -minPeakDistFrames;

  for (let f = 2; f < frameCount - 2; f += 1) {
    const cur = vocalFlux[f];
    if (
      cur >= fluxP55 &&
      cur >= vocalFlux[f - 1] &&
      cur >= vocalFlux[f + 1] &&
      cur >= vocalFlux[f - 2] &&
      cur >= vocalFlux[f + 2] &&
      vocalActivity[f] >= activeThreshold * 0.72
    ) {
      const dipBefore = Math.max(0, vocalActivity[f] - vocalActivity[Math.max(0, f - 6)]);
      const strength = cur + dipBefore * 1.4;
      if (f - lastPeakFrame >= minPeakDistFrames) {
        onsetPeaks.push({ time: f * hopSec, strength });
        lastPeakFrame = f;
      } else if (
        onsetPeaks.length > 0 &&
        strength > onsetPeaks[onsetPeaks.length - 1].strength
      ) {
        onsetPeaks[onsetPeaks.length - 1] = { time: f * hopSec, strength };
        lastPeakFrame = f;
      }
    }
  }

  return {
    durationSec,
    hopSec,
    vocalActivity,
    phraseEnvelope,
    vocalFlux,
    vocalStartSec,
    vocalEndSec,
    segments,
    onsetPeaks,
  };
}

function estimateLineSyllableWeight(line: string): number {
  const cleaned = line.trim();
  if (!cleaned) return 1;
  const words = cleaned.split(/\s+/).filter(Boolean);
  let weight = 0;
  for (const w of words) {
    // Longer English/multi-syllable words take longer to sing than 1-syllable Vietnamese words
    const alphaLen = w.replace(/[^a-zA-ZÀ-ỹ]/g, '').length;
    weight += alphaLen >= 7 ? 1.8 : alphaLen >= 5 ? 1.25 : 1;
  }
  if (/[,;，、]$/.test(cleaned)) weight += 0.7;
  if (/[.!?…。]$/.test(cleaned) || /\.\.\.$/.test(cleaned)) weight += 1.2;
  return Math.max(1.5, weight);
}

function mapVocalProgressToTime(
  targetVocalTime: number,
  segments: Array<{ start: number; end: number }>
): number {
  let acc = 0;
  for (const seg of segments) {
    const segLen = Math.max(0.2, seg.end - seg.start);
    if (acc + segLen >= targetVocalTime) {
      return seg.start + (targetVocalTime - acc);
    }
    acc += segLen;
  }
  return segments[segments.length - 1].end;
}

function alignLinesToProfile(
  lines: string[],
  profile: AnalyzedVocalProfile
): { vocalStartSec: number; timestamps: number[] } {
  const n = lines.length;
  if (n === 0) return { vocalStartSec: profile.vocalStartSec, timestamps: [] };
  if (n === 1) {
    return {
      vocalStartSec: roundTwo(profile.vocalStartSec),
      timestamps: [roundTwo(profile.vocalStartSec)],
    };
  }

  const totalActiveSec = profile.segments.reduce(
    (sum, seg) => sum + Math.max(0.2, seg.end - seg.start),
    0
  );
  const weights = lines.map(estimateLineSyllableWeight);
  const totalWeight = weights.reduce((a, b) => a + b, 0);

  // Reserve tail duration for the final line to be sung
  const lastWeightShare = weights[n - 1] / Math.max(1, totalWeight);
  const usableActiveSpan = Math.max(
    1,
    totalActiveSec * (1 - clamp(lastWeightShare, 0.02, 0.14))
  );

  // Build cumulative target vocal times for each line
  const rawTargets: number[] = [];
  let cumW = 0;
  for (let i = 0; i < n; i += 1) {
    const vocalOffset = (cumW / Math.max(1, totalWeight - weights[n - 1])) * usableActiveSpan;
    rawTargets.push(mapVocalProgressToTime(vocalOffset, profile.segments));
    cumW += weights[i];
  }

  // Snap each target (except line 0, which anchors on vocalStartSec) to nearby strong vocal onset
  const avgActivePerLine = totalActiveSec / n;
  const minLineGap = clamp(avgActivePerLine * 0.28, 0.45, 1.15);
  const searchRadius = clamp(avgActivePerLine * 0.55, 0.7, 1.75);
  const timestamps: number[] = new Array(n);

  timestamps[0] = roundTwo(profile.vocalStartSec);

  for (let i = 1; i < n; i += 1) {
    const target = Math.max(timestamps[i - 1] + minLineGap, rawTargets[i]);
    const remainingMin = (n - 1 - i) * minLineGap;
    const hardMax = Math.max(target, profile.vocalEndSec - remainingMin - 0.35);

    const winLow = Math.max(timestamps[i - 1] + minLineGap, target - searchRadius);
    const winHigh = Math.min(hardMax, target + searchRadius);

    let bestTime = clamp(target, timestamps[i - 1] + minLineGap, hardMax);
    let bestScore = -Infinity;

    for (const peak of profile.onsetPeaks) {
      if (peak.time < winLow || peak.time > winHigh) continue;
      const distPenalty = Math.abs(peak.time - target) / Math.max(0.4, searchRadius);
      const score = peak.strength - distPenalty * 0.65;
      if (score > bestScore) {
        bestScore = score;
        bestTime = peak.time;
      }
    }

    timestamps[i] = roundTwo(clamp(bestTime, timestamps[i - 1] + minLineGap, hardMax));
  }

  return {
    vocalStartSec: timestamps[0],
    timestamps,
  };
}

export function estimateOfflineTimestampsWithoutAudio(
  lines: string[],
  durationSec: number
): OfflineLyricsAlignResult {
  const n = lines.length;
  if (n === 0) return { vocalStartSec: 0, timestamps: [], usedAudioAnalysis: false };

  const safeDuration =
    Number.isFinite(durationSec) && durationSec > 5 ? durationSec : Math.max(24, n * 3.4 + 8);
  const introSec = clamp(safeDuration * 0.07, 1.5, Math.min(9, safeDuration * 0.22));
  const outroSec = clamp(safeDuration * 0.06, 1.5, 8);
  const span = Math.max(n * 0.8, safeDuration - introSec - outroSec);

  const weights = lines.map(estimateLineSyllableWeight);
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  const lastShare = weights[n - 1] / Math.max(1, totalWeight);
  const usableSpan = Math.max(1, span * (1 - clamp(lastShare, 0.02, 0.14)));

  const timestamps: number[] = [];
  let cumW = 0;
  const denom = Math.max(1, totalWeight - weights[n - 1]);
  for (let i = 0; i < n; i += 1) {
    const t = introSec + (cumW / denom) * usableSpan;
    const prev = i > 0 ? timestamps[i - 1] + 0.45 : 0;
    timestamps.push(roundTwo(Math.max(prev, t)));
    cumW += weights[i];
  }

  return {
    vocalStartSec: timestamps[0],
    timestamps,
    usedAudioAnalysis: false,
  };
}

async function decodeTrackVocalProfile(params: {
  track: Track;
  resolveAudioUrl?: (track: Track) => Promise<string>;
  signal?: AbortSignal;
}): Promise<AnalyzedVocalProfile | null> {
  const { track, resolveAudioUrl, signal } = params;
  const cached = analysisCache.get(track.id);
  if (cached) return cached;

  let arrayBuffer: ArrayBuffer | null = null;

  // 1. Try direct IndexedDB blob for offline scanned tracks first (fastest, works 100% offline)
  if (track.source === 'offline') {
    try {
      const idbBlob = await getOfflineTrackBlob(track);
      if (idbBlob && idbBlob.size > 0) {
        arrayBuffer = await idbBlob.arrayBuffer();
      }
    } catch {
      // Fall back to stream URL below
    }
  }

  // 2. Try playable URL (blob:, local proxy URL, or cached track URL)
  if (!arrayBuffer) {
    const audioUrl = resolveAudioUrl
      ? await resolveAudioUrl(track).catch(() => '')
      : track.localObjectUrl || track.fallbackObjectUrl || track.remoteStreamUrl || '';

    if (audioUrl) {
      try {
        const res = await fetch(audioUrl, { signal });
        if (res.ok) {
          const buf = await res.arrayBuffer();
          if (buf.byteLength > 0) {
            arrayBuffer = buf;
          }
        }
      } catch (err) {
        if (signal?.aborted) throw err;
      }
    }
  }

  if (!arrayBuffer || signal?.aborted) return null;

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  const ctx = new AudioCtx();
  try {
    const decoded = await ctx.decodeAudioData(arrayBuffer);
    if (signal?.aborted) return null;
    const profile = buildVocalProfileFromBuffer(decoded);
    if (analysisCache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = analysisCache.keys().next().value;
      if (oldestKey) analysisCache.delete(oldestKey);
    }
    analysisCache.set(track.id, profile);
    return profile;
  } finally {
    ctx.close().catch(() => {});
  }
}

export async function alignLyricsOffline(params: {
  track: Track;
  lines: string[];
  duration?: number;
  resolveAudioUrl?: (track: Track) => Promise<string>;
  signal?: AbortSignal;
}): Promise<OfflineLyricsAlignResult> {
  const { track, lines, duration = 0, resolveAudioUrl, signal } = params;
  if (lines.length === 0) {
    throw new Error('Cần ít nhất 1 dòng lời để bắt nhịp.');
  }

  const profile = await decodeTrackVocalProfile({ track, resolveAudioUrl, signal });
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  if (profile) {
    const aligned = alignLinesToProfile(lines, profile);
    return {
      vocalStartSec: aligned.vocalStartSec,
      timestamps: aligned.timestamps,
      usedAudioAnalysis: true,
    };
  }

  const safeDur = Number.isFinite(duration) && duration > 0 ? duration : track.duration || 0;
  return estimateOfflineTimestampsWithoutAudio(lines, safeDur);
}

/**
 * Detect vocal phrase entry timestamps directly from the audio track (100% offline, no text required)
 * so users can generate a ready-made timed lyric template when starting from scratch.
 */
export async function detectVocalPhraseTimestampsOffline(params: {
  track: Track;
  duration?: number;
  resolveAudioUrl?: (track: Track) => Promise<string>;
  signal?: AbortSignal;
}): Promise<{ timestamps: number[]; usedAudioAnalysis: boolean }> {
  const { track, duration = 0, resolveAudioUrl, signal } = params;
  const profile = await decodeTrackVocalProfile({ track, resolveAudioUrl, signal });
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  if (!profile) {
    const safeDur = Number.isFinite(duration) && duration > 5 ? duration : track.duration || 120;
    const intro = clamp(safeDur * 0.08, 2, 10);
    const step = clamp((safeDur - intro - 4) / 14, 3, 6.5);
    const fallback: number[] = [];
    for (let t = intro; t < safeDur - 3 && fallback.length < 24; t += step) {
      fallback.push(roundTwo(t));
    }
    return { timestamps: fallback, usedAudioAnalysis: false };
  }

  const phrases: number[] = [];
  const minPhraseSpacing = 2.6;

  // Seed with segment starts and prominent internal vocal onset peaks
  for (const seg of profile.segments) {
    if (phrases.length === 0 || seg.start - phrases[phrases.length - 1] >= minPhraseSpacing) {
      phrases.push(roundTwo(seg.start));
    }
    for (const peak of profile.onsetPeaks) {
      if (peak.time <= seg.start + 1.4 || peak.time >= seg.end - 0.8) continue;
      if (peak.time - phrases[phrases.length - 1] >= 3.2) {
        phrases.push(roundTwo(peak.time));
      }
    }
  }

  if (phrases.length === 0) {
    phrases.push(roundTwo(profile.vocalStartSec));
  }

  return {
    timestamps: phrases.slice(0, 60),
    usedAudioAnalysis: true,
  };
}
