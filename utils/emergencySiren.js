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
 * Generates a loud dual-tone emergency siren WAV audio file in pure JS
 * (no external asset files required).
 */
export const generateSirenWavBase64 = ({
  sampleRate = 16000,
  durationSec = 1.4,
} = {}) => {
  const numSamples = Math.floor(sampleRate * durationSec);
  const dataSize = numSamples * 2; // 16-bit mono PCM
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeString = (offset, str) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  // Standard RIFF/WAVE header
  writeString(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeString(36, "data");
  view.setUint32(40, dataSize, true);

  // Sweep smoothly between 880 Hz and 1480 Hz for maximum audibility
  let phase = 0;
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const sweep = 0.5 - 0.5 * Math.cos((2 * Math.PI * t) / durationSec);
    const freq = 880 + sweep * 600;
    phase += (2 * Math.PI * freq) / sampleRate;
    const sample = Math.sin(phase) * 0.92;
    view.setInt16(44 + i * 2, Math.round(sample * 32767), true);
  }

  return bytesToBase64(new Uint8Array(buffer));
};

let activeSound = null;
let cachedSirenUri = null;

const getSirenDataUri = () => {
  if (!cachedSirenUri) {
    cachedSirenUri = `data:audio/wav;base64,${generateSirenWavBase64()}`;
  }
  return cachedSirenUri;
};

/**
 * Starts looping the maximum-volume emergency siren (even on iOS silent mode).
 */
export const startEmergencySiren = async () => {
  if (!Audio || Platform.OS === "web") {
    return false;
  }

  try {
    await stopEmergencySiren();

    await Audio.setAudioModeAsync({
      allowsRecordingIOS: false,
      playsInSilentModeIOS: true,
      staysActiveInBackground: true,
      shouldDuckAndroid: false,
      playThroughEarpieceAndroid: false,
    });

    const { sound } = await Audio.Sound.createAsync(
      { uri: getSirenDataUri() },
      {
        shouldPlay: true,
        isLooping: true,
        volume: 1.0,
      }
    );

    activeSound = sound;
    return true;
  } catch (error) {
    console.log("Emergency siren playback fallback:", error?.message);
    return false;
  }
};

/**
 * Stops and unloads the active emergency siren sound.
 */
export const stopEmergencySiren = async () => {
  if (!activeSound) return;
  try {
    await activeSound.stopAsync();
    await activeSound.unloadAsync();
  } catch (error) {
    // ignore cleanup error
  } finally {
    activeSound = null;
  }
};
