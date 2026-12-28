import { Archive, Download, FolderOpen } from "lucide-react";

interface StudioHeaderProps {
  onNewProject: () => void;
  onOpenProjects: () => void;
  onSaveJson: () => void;
  onExportBundle: () => void;
  onLoadJson: () => void;
  onOpenShortcuts: () => void;
  onOpenExport: () => void;
}

export function StudioHeader({
  onNewProject,
  onOpenProjects,
  onSaveJson,
  onExportBundle,
  onLoadJson,
  onOpenShortcuts,
  onOpenExport,
}: StudioHeaderProps) {
  return (
    <header className="h-12 shrink-0 px-4 sm:px-5 flex items-center justify-between gap-4 bg-white border-b border-neutral-200 z-20">
      <span className="font-display text-[15px] font-semibold tracking-tight text-neutral-950 whitespace-nowrap shrink-0">
        Cutout Studio
      </span>

      <nav className="flex items-center gap-3.5 sm:gap-5 text-[13px] font-medium text-neutral-500 overflow-x-auto">
        <button
          type="button"
          onClick={onOpenProjects}
          className="inline-flex items-center gap-1.5 hover:text-neutral-950 transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:underline"
        >
          <FolderOpen className="w-3.5 h-3.5" />
          Projects
        </button>
        <button
          type="button"
          onClick={onNewProject}
          className="hover:text-neutral-950 transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:underline"
        >
          New
        </button>
        <button
          type="button"
          onClick={onSaveJson}
          className="hover:text-neutral-950 transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:underline"
          title="Download project JSON"
        >
          Save
        </button>
        <button
          type="button"
          onClick={onExportBundle}
          className="hidden md:inline-flex items-center gap-1 hover:text-neutral-950 transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:underline"
          title="Export portable ZIP bundle with audio & reference video"
        >
          <Archive className="w-3.5 h-3.5" />
          Bundle
        </button>
        <button
          type="button"
          onClick={onLoadJson}
          className="hover:text-neutral-950 transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:underline"
          title="Open saved .json or .zip bundle"
        >
          Open
        </button>
        <button
          type="button"
          onClick={onOpenShortcuts}
          className="hidden sm:inline hover:text-neutral-950 transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:underline"
        >
          Shortcuts
        </button>
      </nav>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenExport}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[13px] font-medium text-white bg-neutral-950 hover:bg-neutral-800 rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 focus-visible:ring-offset-1"
        >
          <Download className="w-3.5 h-3.5" />
          Export
        </button>
      </div>
    </header>
  );
}
