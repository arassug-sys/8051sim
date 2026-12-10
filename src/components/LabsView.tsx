import React, { useState } from 'react';
import { LAB_EXPERIMENTS, LabCategory, LabExperiment } from '../sim/labs';

export interface SavedProgram {
  id: string;
  filename: string;
  source: string;
  updatedAt: string;
}

interface LabsViewProps {
  activeLabId: string;
  currentFilename: string;
  savedPrograms: SavedProgram[];
  isSignedIn: boolean;
  userName?: string | null;
  onSignIn: () => void;
  onLoadLab: (lab: LabExperiment) => void;
  onEditLab: (lab: LabExperiment) => void;
  onLoadSavedProgram: (prog: SavedProgram) => void;
  onRunSavedProgram: (prog: SavedProgram) => void;
  onDeleteSavedProgram: (id: string) => Promise<void> | void;
  onNewProgram: () => void;
  onSaveCurrentProgram: (customFilename?: string) => Promise<string> | string;
  onDeleteCurrentProgram: () => Promise<string> | string;
}

type FilterKey = 'all' | LabCategory | 'saved';

export const LabsView: React.FC<LabsViewProps> = ({
  activeLabId,
  currentFilename,
  savedPrograms,
  isSignedIn,
  userName,
  onSignIn,
  onLoadLab,
  onEditLab,
  onLoadSavedProgram,
  onRunSavedProgram,
  onDeleteSavedProgram,
  onNewProgram,
  onSaveCurrentProgram,
  onDeleteCurrentProgram,
}) => {
  const [filter, setFilter] = useState<FilterKey>('all');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [saveAsName, setSaveAsName] = useState<string>(currentFilename);
  const [showSaveBar, setShowSaveBar] = useState<boolean>(false);

  const filters: { id: FilterKey; label: string }[] = [
    { id: 'all', label: `All (${LAB_EXPERIMENTS.length})` },
    { id: 'arithmetic', label: 'Arithmetic' },
    { id: 'timers', label: 'Timers' },
    { id: 'interfacing', label: 'Unit 5 Interfacing' },
    { id: 'saved', label: `Saved (${savedPrograms.length})` },
  ];

  const visibleLabs =
    filter === 'saved'
      ? []
      : LAB_EXPERIMENTS.filter((lab) => filter === 'all' || lab.category === filter);

  const handleSaveClick = () => {
    setSaveAsName(currentFilename);
    setShowSaveBar((v) => !v);
  };

  const handleConfirmSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const msg = await onSaveCurrentProgram(saveAsName);
      setStatusMsg(msg);
      setShowSaveBar(false);
      setFilter('saved');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to save program.');
    }
  };

  const handleDeleteClick = async () => {
    try {
      const msg = await onDeleteCurrentProgram();
      setStatusMsg(msg);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to delete program.');
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Project File Actions Bar: New / Save / Delete */}
      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-3 md:p-4 flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="font-body text-[11px] font-semibold tracking-[0.3px] text-light-primary uppercase block">
              {isSignedIn ? `CLOUD WORKSPACE • ${userName || 'SIGNED IN'}` : 'LOCAL WORKSPACE'}
            </span>
            <span className="font-mono text-[13px] font-semibold text-light-on-surface truncate block">
              {currentFilename}
            </span>
            {!isSignedIn && (
              <button
                type="button"
                onClick={onSignIn}
                className="mt-1 font-body text-[12px] font-semibold text-light-primary hover:underline"
              >
                Sign in with Google to sync saved projects to Firebase
              </button>
            )}
          </div>

          <div className="grid grid-cols-3 gap-1.5 w-full sm:w-auto">
            <button
              type="button"
              onClick={onNewProgram}
              className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded bg-light-secondary-container text-light-on-secondary-container border border-light-outline-variant hover:bg-light-surface-container-high transition-colors duration-100"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                note_add
              </span>
              <span className="font-body text-[12px] font-semibold">New</span>
            </button>

            <button
              type="button"
              onClick={handleSaveClick}
              className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors duration-100"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                save
              </span>
              <span className="font-body text-[12px] font-semibold">Save</span>
            </button>

            <button
              type="button"
              onClick={handleDeleteClick}
              className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded bg-light-error-container text-light-on-error-container border border-light-outline-variant hover:opacity-90 transition-colors duration-100"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                delete
              </span>
              <span className="font-body text-[12px] font-semibold">Delete</span>
            </button>
          </div>
        </div>

        {showSaveBar && (
          <form
            onSubmit={handleConfirmSave}
            className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-light-outline-variant"
          >
            <input
              type="text"
              value={saveAsName}
              onChange={(e) => setSaveAsName(e.target.value)}
              aria-label="Save project filename"
              placeholder="program_name.asm"
              className="flex-1 font-mono text-[12px] text-light-on-surface bg-light-surface-container-low border border-light-outline-variant rounded-sm px-2.5 py-1.5 focus:border-light-primary focus:outline-none"
            />
            <div className="flex items-center gap-1.5">
              <button
                type="submit"
                className="px-3 py-1.5 rounded-sm bg-light-primary text-light-on-primary font-body text-[12px] font-semibold"
              >
                Save Project
              </button>
              <button
                type="button"
                onClick={() => setShowSaveBar(false)}
                className="px-3 py-1.5 rounded-sm bg-light-surface-container text-light-on-surface font-body text-[12px] font-semibold"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {statusMsg && (
          <p className="font-body text-[12px] text-on-success-container bg-success-container px-2.5 py-1.5 rounded-sm">
            {statusMsg}
          </p>
        )}
      </section>

      {/* Category Filter Chips */}
      <section aria-label="Filter experiments" className="flex items-center gap-2 overflow-x-auto pb-1">
        {filters.map((f) => {
          const active = filter === f.id;
          return (
            <button
              key={f.id}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(f.id)}
              className={`shrink-0 px-3 py-1.5 rounded-full font-body text-[12px] font-semibold transition-colors whitespace-nowrap ${
                active
                  ? 'bg-light-primary text-light-on-primary'
                  : 'bg-light-surface-container text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-high'
              }`}
            >
              {f.label}
            </button>
          );
        })}
      </section>

      {/* Saved User Programs */}
      {filter === 'saved' && (
        <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {savedPrograms.length === 0 ? (
            <div className="col-span-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-6 text-center flex flex-col items-center gap-3">
              <p className="font-body text-[14px] text-light-on-surface-variant">
                No saved projects yet. Save your active program or create a new one.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onNewProgram}
                  className="px-3 py-1.5 rounded bg-light-secondary-container text-light-on-secondary-container font-body text-[12px] font-semibold"
                >
                  New Program
                </button>
                <button
                  type="button"
                  onClick={handleSaveClick}
                  className="px-3 py-1.5 rounded bg-light-primary text-light-on-primary font-body text-[12px] font-semibold"
                >
                  Save Current
                </button>
              </div>
            </div>
          ) : (
            savedPrograms.map((prog) => (
              <article
                key={prog.id}
                className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-3 md:p-4 flex flex-col justify-between gap-3"
              >
                <div>
                  <header className="flex items-center justify-between gap-2 mb-1">
                    <h2 className="font-mono text-[14px] font-semibold text-light-on-surface truncate">
                      {prog.filename}
                    </h2>
                    <span className="font-body text-[11px] font-semibold text-light-primary shrink-0">
                      Saved
                    </span>
                  </header>
                  <p className="font-body text-[12px] text-light-on-surface-variant">
                    Saved {prog.updatedAt}
                  </p>
                </div>
                <footer className="flex items-center justify-between gap-2 pt-2 border-t border-light-outline-variant">
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteSavedProgram(prog.id);
                      setStatusMsg(`Deleted ${prog.filename}.`);
                    }}
                    className="px-2.5 py-1.5 rounded bg-light-error-container text-light-on-error-container font-body text-[12px] font-semibold"
                  >
                    Delete
                  </button>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onLoadSavedProgram(prog)}
                      className="px-2.5 py-1.5 rounded bg-light-secondary-container text-light-on-secondary-container font-body text-[12px] font-semibold"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => onRunSavedProgram(prog)}
                      className="px-3 py-1.5 rounded bg-light-primary text-light-on-primary font-body text-[12px] font-semibold"
                    >
                      Load Lab
                    </button>
                  </div>
                </footer>
              </article>
            ))
          )}
        </section>
      )}

      {/* Syllabus Experiments List */}
      {filter !== 'saved' && (
        <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {visibleLabs.map((lab) => {
            const isActive = lab.id === activeLabId;
            return (
              <article
                key={lab.id}
                className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-3 md:p-4 flex flex-col justify-between gap-3"
              >
                <div className="flex flex-col gap-1.5">
                  <header className="flex items-center justify-between gap-2">
                    <h2 className="font-headline text-[16px] leading-[22px] font-semibold text-light-on-surface">
                      {lab.title}
                    </h2>
                    <span
                      className={`font-body text-[11px] font-semibold shrink-0 ${
                        lab.category === 'timers' ? 'text-light-tertiary' : 'text-light-primary'
                      }`}
                    >
                      {lab.categoryLabel}
                    </span>
                  </header>
                  <p className="font-body text-[12px] leading-4 text-light-on-surface-variant">
                    {lab.description}
                  </p>
                </div>

                <footer className="flex items-center justify-between gap-2 pt-2 border-t border-light-outline-variant">
                  <button
                    type="button"
                    onClick={() => onEditLab(lab)}
                    className="px-2.5 py-1.5 rounded text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container font-body text-[12px] font-semibold transition-colors"
                  >
                    Edit Code
                  </button>
                  <button
                    type="button"
                    onClick={() => onLoadLab(lab)}
                    className={`px-3 py-1.5 rounded font-body text-[12px] font-semibold transition-colors ${
                      isActive
                        ? 'bg-light-primary text-light-on-primary hover:bg-light-primary-container'
                        : 'bg-light-secondary-container text-light-on-secondary-container hover:bg-light-surface-container-high'
                    }`}
                  >
                    {lab.ctaLabel}
                  </button>
                </footer>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
};
