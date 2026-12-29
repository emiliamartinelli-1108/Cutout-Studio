import { Archive, Download, FilePlus2, FolderOpen, HelpCircle, Save, Upload } from "lucide-react";

interface StudioHeaderProps {
  projectName?: string;
  onNewProject: () => void;
  onOpenProjects: () => void;
  onSaveJson: () => void;
  onExportBundle: () => void;
  onLoadJson: () => void;
  onOpenShortcuts: () => void;
  onOpenExport: () => void;
}

export function StudioHeader({
  projectName,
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
      {/* Zone 1: Brand + Active Project */}
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="font-display text-[15px] font-semibold tracking-tight text-neutral-950 whitespace-nowrap shrink-0">
          Cutout Studio
        </span>
        {projectName && (
          <>
            <span className="text-neutral-300 hidden sm:inline shrink-0" aria-hidden="true">
              /
            </span>
            <span
              className="hidden sm:inline text-[13px] font-medium text-neutral-500 truncate max-w-[180px] lg:max-w-[260px]"
              title={projectName}
            >
              {projectName}
            </span>
          </>
        )}
      </div>

      {/* Zone 2: Grouped Project & Utility Navigation */}
      <nav
        aria-label="Workspace actions"
        className="flex items-center gap-1.5 sm:gap-2 text-[12px] font-medium text-neutral-600 overflow-x-auto"
      >
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={onOpenProjects}
            className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md hover:text-neutral-950 hover:bg-neutral-100 transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-neutral-950"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            Projects
          </button>
          <button
            type="button"
            onClick={onNewProject}
            className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md hover:text-neutral-950 hover:bg-neutral-100 transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-neutral-950"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            New
          </button>
        </div>

        <span className="h-4 w-px bg-neutral-200 shrink-0" aria-hidden="true" />

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={onLoadJson}
            className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md hover:text-neutral-950 hover:bg-neutral-100 transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-neutral-950"
            title="Open saved .json or .zip bundle"
          >
            <Upload className="w-3.5 h-3.5" />
            Open
          </button>
          <button
            type="button"
            onClick={onSaveJson}
            className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md hover:text-neutral-950 hover:bg-neutral-100 transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-neutral-950"
            title="Download project JSON"
          >
            <Save className="w-3.5 h-3.5" />
            Save
          </button>
          <button
            type="button"
            onClick={onExportBundle}
            className="hidden md:inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md hover:text-neutral-950 hover:bg-neutral-100 transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-neutral-950"
            title="Export portable ZIP bundle with audio & reference video"
          >
            <Archive className="w-3.5 h-3.5" />
            Bundle
          </button>
        </div>

        <span className="h-4 w-px bg-neutral-200 hidden sm:inline-block shrink-0" aria-hidden="true" />

        <button
          type="button"
          onClick={onOpenShortcuts}
          className="hidden sm:inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md hover:text-neutral-950 hover:bg-neutral-100 transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-neutral-950"
        >
          <HelpCircle className="w-3.5 h-3.5" />
          Shortcuts
        </button>
      </nav>

      {/* Zone 3: Primary Export CTA */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenExport}
          className="inline-flex items-center gap-1.5 h-8 px-3.5 text-[12px] font-medium text-white bg-neutral-950 hover:bg-neutral-800 rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 focus-visible:ring-offset-1"
        >
          <Download className="w-3.5 h-3.5" />
          Export
        </button>
      </div>
    </header>
  );
}
