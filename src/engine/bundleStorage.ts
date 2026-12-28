import JSZip from "jszip";
import type { StudioProject } from "../types/studio";
import { loadMediaFile, saveMediaFile } from "./mediaStorage";
import { uid } from "./poseDefaults";

interface BundleManifest {
  version: 1;
  projectFile: string;
  audioEntry?: string | null;
  audioName?: string | null;
  audioType?: string | null;
  videoEntry?: string | null;
  videoName?: string | null;
  videoType?: string | null;
}

function sanitizePart(name: string): string {
  return name.trim().replace(/[^a-zA-Z0-9._-]+/g, "_") || "media";
}

function dataUrlToBlob(dataUrl: string): Blob | null {
  try {
    const parts = dataUrl.split(",");
    if (parts.length < 2) return null;
    const mimeMatch = parts[0].match(/:(.*?);/);
    const mime = mimeMatch ? mimeMatch[1] : "application/octet-stream";
    const bin = atob(parts[1]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  } catch {
    return null;
  }
}

export async function exportProjectZipBundle(project: StudioProject): Promise<{
  blob: Blob;
  filename: string;
  includedAudio: boolean;
  includedVideo: boolean;
}> {
  const zip = new JSZip();
  const manifest: BundleManifest = {
    version: 1,
    projectFile: "project.json",
  };

  let includedAudio = false;
  let includedVideo = false;
  let exportedVideoId: string | null = null;

  // 1. Include reference video if stored in browser storage
  if (project.referenceVideo?.storageId) {
    const rec = await loadMediaFile(project.referenceVideo.storageId);
    if (rec) {
      const entry = `media/video_${sanitizePart(rec.name || project.referenceVideo.name)}`;
      zip.file(entry, rec.blob);
      manifest.videoEntry = entry;
      manifest.videoName = rec.name || project.referenceVideo.name;
      manifest.videoType = rec.type || rec.blob.type || "video/mp4";
      exportedVideoId = project.referenceVideo.storageId;
      includedVideo = true;
    }
  }

  // 2. Include audio track if distinct from video (or fallback to dataUrl)
  if (project.audio) {
    const sameAsVideo =
      Boolean(exportedVideoId) &&
      project.audio.storageId === exportedVideoId &&
      Boolean(manifest.videoEntry);

    if (sameAsVideo) {
      manifest.audioEntry = manifest.videoEntry;
      manifest.audioName = project.audio.name;
      manifest.audioType = manifest.videoType;
      includedAudio = true;
    } else if (project.audio.storageId) {
      const rec = await loadMediaFile(project.audio.storageId);
      if (rec) {
        const entry = `media/audio_${sanitizePart(rec.name || project.audio.name)}`;
        zip.file(entry, rec.blob);
        manifest.audioEntry = entry;
        manifest.audioName = rec.name || project.audio.name;
        manifest.audioType = rec.type || rec.blob.type || "audio/mpeg";
        includedAudio = true;
      }
    } else if (project.audio.dataUrl) {
      const blob = dataUrlToBlob(project.audio.dataUrl);
      if (blob) {
        const entry = `media/audio_${sanitizePart(project.audio.name)}`;
        zip.file(entry, blob);
        manifest.audioEntry = entry;
        manifest.audioName = project.audio.name;
        manifest.audioType = blob.type || "audio/mpeg";
        includedAudio = true;
      }
    }
  }

  // Strip bulky inline audio dataUrl from the zipped project.json since audio is bundled as a binary file
  const slimProject: StudioProject = {
    ...project,
    audio: project.audio
      ? { ...project.audio, dataUrl: includedAudio ? null : project.audio.dataUrl }
      : project.audio,
  };

  zip.file("project.json", JSON.stringify(slimProject, null, 2));
  zip.file("manifest.json", JSON.stringify(manifest, null, 2));

  const blob = await zip.generateAsync({ type: "blob" });
  const safeName =
    project.name.trim().toLowerCase().replace(/[^a-z0-9-_]+/g, "-") || "cutout-project";
  return {
    blob,
    filename: `${safeName}.zip`,
    includedAudio,
    includedVideo,
  };
}

export async function importProjectZipBundle(file: File): Promise<{
  project: StudioProject;
  restoredAudio: boolean;
  restoredVideo: boolean;
}> {
  const zip = await JSZip.loadAsync(file);
  const projectFile = zip.file("project.json");
  if (!projectFile) {
    throw new Error("This ZIP bundle does not contain a project.json file.");
  }

  const rawJson = await projectFile.async("string");
  const parsed = JSON.parse(rawJson) as StudioProject;
  if (!parsed || !Array.isArray(parsed.frames) || parsed.frames.length === 0) {
    throw new Error("Invalid project.json inside bundle.");
  }

  let manifest: BundleManifest | null = null;
  const manifestFile = zip.file("manifest.json");
  if (manifestFile) {
    try {
      manifest = JSON.parse(await manifestFile.async("string")) as BundleManifest;
    } catch {
      manifest = null;
    }
  }

  let restoredVideo = false;
  let restoredAudio = false;
  let videoStorageId: string | null = null;
  let audioStorageId: string | null = null;

  if (manifest?.videoEntry) {
    const entry = zip.file(manifest.videoEntry);
    if (entry) {
      const ab = await entry.async("arraybuffer");
      const type = manifest.videoType || "video/mp4";
      const blob = new Blob([ab], { type });
      const vidId = uid("vid");
      const saved = await saveMediaFile(vidId, blob, {
        name: manifest.videoName || parsed.referenceVideo?.name || "reference.mp4",
        type,
        kind: "video",
      });
      if (saved) {
        videoStorageId = vidId;
        restoredVideo = true;
      }
    }
  }

  if (manifest?.audioEntry) {
    if (manifest.audioEntry === manifest.videoEntry && videoStorageId) {
      audioStorageId = videoStorageId;
      restoredAudio = true;
    } else {
      const entry = zip.file(manifest.audioEntry);
      if (entry) {
        const ab = await entry.async("arraybuffer");
        const type = manifest.audioType || "audio/mpeg";
        const blob = new Blob([ab], { type });
        const audId = uid("aud");
        const saved = await saveMediaFile(audId, blob, {
          name: manifest.audioName || parsed.audio?.name || "audio.mp3",
          type,
          kind: "audio",
        });
        if (saved) {
          audioStorageId = audId;
          restoredAudio = true;
        }
      }
    }
  }

  const hydrated: StudioProject = {
    ...parsed,
    referenceVideo: parsed.referenceVideo
      ? {
          ...parsed.referenceVideo,
          storageId: videoStorageId ?? parsed.referenceVideo.storageId ?? null,
        }
      : null,
    audio: parsed.audio
      ? {
          ...parsed.audio,
          storageId: audioStorageId ?? parsed.audio.storageId ?? null,
        }
      : null,
  };

  return {
    project: hydrated,
    restoredAudio,
    restoredVideo,
  };
}
