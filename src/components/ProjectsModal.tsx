import { useCallback, useEffect, useState } from "react";
import {
  Archive,
  Copy,
  Film,
  FolderOpen,
  HardDrive,
  Music,
  Plus,
  Save,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  deleteMediaFile,
  deleteProjectRecord,
  formatBytes,
  listMediaFiles,
  listProjectRecords,
  type SavedProjectRecord,
  type StoredMediaSummary,
} from "../engine/mediaStorage";
import type { StudioProject } from "../types/studio";

interface ProjectsModalProps {
  open: boolean;
  initialTab?: "projects" | "storage";
  currentProject: StudioProject;
  onClose: () => void;
  onSaveCurrentToLibrary: () => Promise<void>;
  onOpenLibraryProject: (record: SavedProjectRecord) => void;
  onDuplicateLibraryProject: (record: SavedProjectRecord) => Promise<void>;
  onNewProject: () => void;
  onImportFile: () => void;
  onExportZip: () => void;
}

export function ProjectsModal({
  open,
  initialTab = "projects",
  currentProject,
  onClose,
  onSaveCurrentToLibrary,
  onOpenLibraryProject,
  onDuplicateLibraryProject,
  onNewProject,
  onImportFile,
  onExportZip,
}: ProjectsModalProps) {
  const [tab, setTab] = useState<"projects" | "storage">(initialTab);
  const [projects, setProjects] = useState<SavedProjectRecord[]>([]);
  const [mediaFiles, setMediaFiles] = useState<StoredMediaSummary[]>([]);
  const [loading, setLoading] = useState(false);

  const refreshAll = useCallback(async () => {
    setLoading(true);
    const [p, m] = await Promise.all([listProjectRecords(), listMediaFiles()]);
    setProjects(p);
    setMediaFiles(m);
    setLoading(false);
  }, []);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      void refreshAll();
    }
  }, [open, initialTab, refreshAll]);

  if (!open) return null;

  // Determine which media IDs are actively referenced by current or saved projects
  const referencedIds = new Set<string>();
  if (currentProject.audio?.storageId) referencedIds.add(currentProject.audio.storageId);
  if (currentProject.referenceVideo?.storageId) {
    referencedIds.add(currentProject.referenceVideo.storageId);
  }
  for (const rec of projects) {
    if (rec.project.audio?.storageId) referencedIds.add(rec.project.audio.storageId);
    if (rec.project.referenceVideo?.storageId) {
      referencedIds.add(rec.project.referenceVideo.storageId);
    }
  }

  const totalBytes = mediaFiles.reduce((sum, f) => sum + f.size, 0);
  const unusedFiles = mediaFiles.filter((f) => !referencedIds.has(f.id));
  const unusedBytes = unusedFiles.reduce((sum, f) => sum + f.size, 0);

  return (
    <div
      className="fixed inset-0 z-50 bg-neutral-950/50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[82vh] flex flex-col rounded-xl bg-white border border-neutral-200 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-neutral-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTab("projects")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                tab === "projects"
                  ? "bg-neutral-950 text-white"
                  : "text-neutral-600 hover:bg-neutral-100"
              }`}
            >
              <FolderOpen className="w-3.5 h-3.5" />
              Projects ({projects.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("storage")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                tab === "storage"
                  ? "bg-neutral-950 text-white"
                  : "text-neutral-600 hover:bg-neutral-100"
              }`}
            >
              <HardDrive className="w-3.5 h-3.5" />
              Storage ({formatBytes(totalBytes)})
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-neutral-500 hover:text-neutral-950 cursor-pointer"
            aria-label="Close projects dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {tab === "projects" ? (
          <>
            <div className="px-4 py-2.5 border-b border-neutral-100 bg-neutral-50 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={async () => {
                    await onSaveCurrentToLibrary();
                    await refreshAll();
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium bg-neutral-950 text-white hover:bg-neutral-800 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  Save Current
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onNewProject();
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium bg-white border border-neutral-200 text-neutral-800 hover:border-neutral-400 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New Skit
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onImportFile();
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium bg-white border border-neutral-200 text-neutral-800 hover:border-neutral-400 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Import .json / .zip
                </button>
                <button
                  type="button"
                  onClick={() => onExportZip()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium bg-white border border-neutral-200 text-neutral-800 hover:border-neutral-400 cursor-pointer"
                  title="Bundle project, audio, and reference video into a portable ZIP file"
                >
                  <Archive className="w-3.5 h-3.5" />
                  Export .zip Bundle
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              {loading ? (
                <div className="py-12 text-center text-xs text-neutral-500">
                  Loading saved projects...
                </div>
              ) : projects.length === 0 ? (
                <div className="py-12 text-center space-y-2">
                  <p className="text-sm font-medium text-neutral-800">
                    No saved projects in your library yet
                  </p>
                  <p className="text-xs text-neutral-500">
                    Click <span className="font-medium text-neutral-900">Save Current</span> to keep snapshots of your skits with thumbnails right inside the app.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {projects.map((rec) => {
                    const isActive = currentProject.id && currentProject.id === rec.id;
                    return (
                      <div
                        key={rec.id}
                        className={`rounded-lg border overflow-hidden bg-white flex flex-col ${
                          isActive ? "border-neutral-950 ring-1 ring-neutral-950" : "border-neutral-200"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onOpenLibraryProject(rec);
                            onClose();
                          }}
                          className="aspect-video w-full bg-neutral-100 overflow-hidden cursor-pointer relative group"
                        >
                          {rec.thumbnailDataUrl ? (
                            <img
                              src={rec.thumbnailDataUrl}
                              alt={rec.name}
                              className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-xs text-neutral-400">
                              No Preview
                            </div>
                          )}
                          {isActive && (
                            <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-neutral-950/90 text-white text-[10px] font-medium">
                              Current
                            </span>
                          )}
                        </button>
                        <div className="p-2.5 flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-neutral-950 truncate" title={rec.name}>
                              {rec.name}
                            </div>
                            <div className="text-[10px] text-neutral-500 font-mono-num">
                              {rec.frameCount}f · {rec.fps}fps · {rec.totalDurationSec.toFixed(1)}s
                            </div>
                            <div className="text-[10px] text-neutral-400 mt-0.5">
                              {new Date(rec.updatedAt).toLocaleString()}
                            </div>
                          </div>
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={async () => {
                                await onDuplicateLibraryProject(rec);
                                await refreshAll();
                              }}
                              className="p-1 rounded text-neutral-400 hover:text-neutral-950 hover:bg-neutral-100 cursor-pointer"
                              title="Duplicate project"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await deleteProjectRecord(rec.id);
                                await refreshAll();
                              }}
                              className="p-1 rounded text-neutral-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                              title="Delete from library"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        ) : (
          <>
            <div className="px-4 py-2.5 border-b border-neutral-100 bg-neutral-50 flex items-center justify-between gap-2 shrink-0">
              <div className="text-xs text-neutral-600">
                <span className="font-mono-num font-semibold text-neutral-950">
                  {mediaFiles.length}
                </span>{" "}
                stored file{mediaFiles.length === 1 ? "" : "s"} ·{" "}
                <span className="font-mono-num font-semibold text-neutral-950">
                  {formatBytes(totalBytes)}
                </span>{" "}
                total
              </div>
              {unusedFiles.length > 0 && (
                <button
                  type="button"
                  onClick={async () => {
                    for (const f of unusedFiles) {
                      await deleteMediaFile(f.id);
                    }
                    await refreshAll();
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-white border border-neutral-200 text-neutral-800 hover:border-red-400 hover:text-red-600 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  Clear Unused ({formatBytes(unusedBytes)})
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              {loading ? (
                <div className="py-12 text-center text-xs text-neutral-500">
                  Checking browser storage...
                </div>
              ) : mediaFiles.length === 0 ? (
                <div className="py-12 text-center text-xs text-neutral-500">
                  No audio or video files stored in your browser yet.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {mediaFiles.map((file) => {
                    const isUsed = referencedIds.has(file.id);
                    return (
                      <div
                        key={file.id}
                        className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg border border-neutral-200 bg-white"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {file.kind === "video" ? (
                            <Film className="w-4 h-4 text-neutral-600 shrink-0" />
                          ) : (
                            <Music className="w-4 h-4 text-neutral-600 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-neutral-950 truncate" title={file.name}>
                              {file.name}
                            </div>
                            <div className="text-[10px] text-neutral-500 font-mono-num">
                              {formatBytes(file.size)} · {new Date(file.updatedAt).toLocaleDateString()} ·{" "}
                              <span className={isUsed ? "text-emerald-700" : "text-amber-700"}>
                                {isUsed ? "In use" : "Unused"}
                              </span>
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteMediaFile(file.id);
                            await refreshAll();
                          }}
                          className="p-1.5 rounded text-neutral-400 hover:text-red-600 hover:bg-red-50 cursor-pointer shrink-0"
                          title="Delete from browser storage"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
