import { Platform } from "react-native";

let Audio = null;
try {
  Audio = require("expo-av").Audio;
} catch (error) {
  Audio = null;
}

const BASE64_CHARS =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

const bytesToBase64 = (bytes) => {
  let output = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b1 = bytes[i];
    const b2 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b3 = i + 2 < bytes.length ? bytes[i + 2] : 0;

    const enc1 = b1 >> 2;
    const enc2 = ((b1 & 3) << 4) | (b2 >> 4);
    const enc3 = ((b2 & 15) << 2) | (b3 >> 6);
    const enc4 = b3 & 63;

    output += BASE64_CHARS[enc1] + BASE64_CHARS[enc2];
    output += i + 1 < bytes.length ? BASE64_CHARS[enc3] : "=";
    output += i + 2 < bytes.length ? BASE64_CHARS[enc4] : "=";
  }
  return output;
};

/**
 * Generates a realistic classic dual-tone smartphone ringtone WAV in pure JS
 * (melodic chime pattern with natural pause, seamless 2.6s loop).
 */
export const generateRingtoneWavBase64 = ({
  sampleRate = 16000,
  durationSec = 2.6,
} = {}) => {
  const numSamples = Math.floor(sampleRate * durationSec);
  const dataSize = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeString = (offset, str) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, "data");
  view.setUint32(40, dataSize, true);

  // Soft melodic phone chime (two short bursts + realistic silence gap)
  const notes = [
    { start: 0.0, end: 0.22, f1: 587.33, f2: 880.0 },
    { start: 0.24, end: 0.46, f1: 659.25, f2: 987.77 },
    { start: 0.48, end: 0.72, f1: 783.99, f2: 1174.66 },
    { start: 0.78, end: 1.05, f1: 659.25, f2: 987.77 },
    { start: 1.08, end: 1.4, f1: 587.33, f2: 880.0 },
  ];

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    let sample = 0;

    for (const note of notes) {
      if (t >= note.start && t <= note.end) {
        const localT = t - note.start;
        const len = note.end - note.start;
        const attack = Math.min(1, localT / 0.02);
        const release = Math.min(1, (len - localT) / 0.05);
        const env = attack * release;
        sample =
          env *
          0.42 *
          (0.65 * Math.sin(2 * Math.PI * note.f1 * localT) +
            0.35 * Math.sin(2 * Math.PI * note.f2 * localT));
        break;
      }
    }

    view.setInt16(44 + i * 2, Math.round(sample * 32767), true);
  }

  return bytesToBase64(new Uint8Array(buffer));
};

let ringtoneSound = null;
let cachedRingtoneUri = null;

export const startFakeRingtone = async () => {
  if (!Audio || Platform.OS === "web") return false;
  try {
    await stopFakeRingtone();
    await Audio.setAudioModeAsync({
      allowsRecordingIOS: false,
      playsInSilentModeIOS: true,
      staysActiveInBackground: false,
      shouldDuckAndroid: false,
      playThroughEarpieceAndroid: false,
    });

    if (!cachedRingtoneUri) {
      cachedRingtoneUri = `data:audio/wav;base64,${generateRingtoneWavBase64()}`;
    }

    const { sound } = await Audio.Sound.createAsync(
      { uri: cachedRingtoneUri },
      { shouldPlay: true, isLooping: true, volume: 0.85 }
    );
    ringtoneSound = sound;
    return true;
  } catch (err) {
    console.log("Fake ringtone fallback:", err?.message);
    return false;
  }
};

export const stopFakeRingtone = async () => {
  if (!ringtoneSound) return;
  try {
    await ringtoneSound.stopAsync();
    await ringtoneSound.unloadAsync();
  } catch (err) {
    // ignore
  } finally {
    ringtoneSound = null;
  }
};
