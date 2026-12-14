import { Platform } from "react-native";

let Audio = null;
try {
  Audio = require("expo-av").Audio;
} catch (error) {
  Audio = null;
}

let activeRecording = null;
let recordingStartedAt = null;
let playbackSound = null;

export const isAudioRecordingSupported = () =>
  Boolean(Audio?.Recording) && Platform.OS !== "web";

/**
 * Requests microphone permission and begins recording audio evidence (.m4a).
 */
export const startEvidenceRecording = async () => {
  if (!isAudioRecordingSupported()) {
    return { started: false, reason: "Audio recording is unavailable on this device" };
  }

  try {
    if (activeRecording) {
      return { started: true, alreadyRecording: true };
    }

    const permission = await Audio.requestPermissionsAsync();
    if (permission.status !== "granted") {
      return { started: false, reason: "Microphone permission was denied" };
    }

    await Audio.setAudioModeAsync({
      allowsRecordingIOS: true,
      playsInSilentModeIOS: true,
      staysActiveInBackground: true,
      shouldDuckAndroid: true,
    });

    const { recording } = await Audio.Recording.createAsync(
      Audio.RecordingOptionsPresets.HIGH_QUALITY
    );

    activeRecording = recording;
    recordingStartedAt = Date.now();
    return { started: true };
  } catch (error) {
    console.log("Failed to start evidence recording:", error?.message);
    activeRecording = null;
    recordingStartedAt = null;
    return { started: false, reason: error?.message || "Recording error" };
  }
};

/**
 * Stops the active audio evidence recording and returns the local file URI
 * along with its duration in seconds.
 */
export const stopEvidenceRecording = async () => {
  if (!activeRecording) {
    return null;
  }

  const recordingRef = activeRecording;
  const startedAt = recordingStartedAt;
  activeRecording = null;
  recordingStartedAt = null;

  try {
    const status = await recordingRef.getStatusAsync().catch(() => null);
    await recordingRef.stopAndUnloadAsync();
    const uri = recordingRef.getURI();

    const durationSeconds =
      status?.durationMillis != null
        ? Math.max(1, Math.round(status.durationMillis / 1000))
        : startedAt
        ? Math.max(1, Math.round((Date.now() - startedAt) / 1000))
        : 0;

    if (Audio?.setAudioModeAsync) {
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: false,
        playsInSilentModeIOS: true,
      }).catch(() => {});
    }

    return uri ? { uri, durationSeconds } : null;
  } catch (error) {
    console.log("Failed to stop evidence recording:", error?.message);
    return null;
  }
};

export const playEvidenceAudio = async (uri, onFinished) => {
  if (!Audio || !uri) return false;
  try {
    await stopEvidencePlayback();
    await Audio.setAudioModeAsync({
      allowsRecordingIOS: false,
      playsInSilentModeIOS: true,
    });

    const { sound } = await Audio.Sound.createAsync(
      { uri },
      { shouldPlay: true, volume: 1.0 }
    );
    playbackSound = sound;
    sound.setOnPlaybackStatusUpdate((status) => {
      if (status.didJustFinish) {
        stopEvidencePlayback();
        onFinished?.();
      }
    });
    return true;
  } catch (error) {
    console.log("Evidence playback failed:", error?.message);
    return false;
  }
};

export const stopEvidencePlayback = async () => {
  if (!playbackSound) return;
  try {
    await playbackSound.stopAsync();
    await playbackSound.unloadAsync();
  } catch (error) {
    // ignore
  } finally {
    playbackSound = null;
  }
};
