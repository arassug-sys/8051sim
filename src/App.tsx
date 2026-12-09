import { useCallback, useEffect, useMemo, useState } from 'react';
import { EditorView } from './components/EditorView';
import { LabsView, SavedProgram } from './components/LabsView';
import { PeripheralsView } from './components/PeripheralsView';
import { AppRoute, Shell } from './components/Shell';
import { SimulatorView } from './components/SimulatorView';
import { AssembleResult, assemble8051 } from './sim/assembler';
import {
  Cpu8051State,
  SFR_ADDR,
  cloneCpuState,
  createInitialCpuState,
  stepCpu,
  writeSfr,
} from './sim/cpu8051';
import { LAB_EXPERIMENTS, LabExperiment } from './sim/labs';

const SAVED_STORAGE_KEY = '8051_labsim_saved_programs_v1';

const VIEW_TITLES: Record<AppRoute, string> = {
  simulator: 'Live Simulator',
  editor: 'Assembly Editor',
  peripherals: 'Virtual Peripherals',
  labs: 'Lab Experiments',
};

function loadSavedPrograms(): SavedProgram[] {
  try {
    const raw = localStorage.getItem(SAVED_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function buildBootCpu(assembled: AssembleResult): Cpu8051State {
  const state = createInitialCpuState(assembled.rom, assembled.startAddress);
  // Friendly initial port showcase values matching 8051 LabSim hardware defaults
  writeSfr(state, SFR_ADDR.P1, 0x55);
  writeSfr(state, SFR_ADDR.P2, 0x7f);
  return state;
}

export default function App() {
  const initialLab = LAB_EXPERIMENTS[0];
  const [route, setRoute] = useState<AppRoute>('simulator');
  const [activeLabId, setActiveLabId] = useState<string>(initialLab.id);
  const [programTitle, setProgramTitle] = useState<string>(initialLab.title);
  const [filename, setFilename] = useState<string>(initialLab.filename);
  const [source, setSource] = useState<string>(initialLab.source);
  const [untitledCounter, setUntitledCounter] = useState<number>(1);
  const [savedPrograms, setSavedPrograms] = useState<SavedProgram[]>(loadSavedPrograms);

  const assembled = useMemo(() => assemble8051(source), [source]);
  const [committedRom, setCommittedRom] = useState<AssembleResult>(() =>
    assemble8051(initialLab.source)
  );
  const [cpu, setCpu] = useState<Cpu8051State>(() => buildBootCpu(assemble8051(initialLab.source)));
  const [isRunning, setIsRunning] = useState<boolean>(false);

  // Persist saved programs
  useEffect(() => {
    try {
      localStorage.setItem(SAVED_STORAGE_KEY, JSON.stringify(savedPrograms));
    } catch {
      // Ignore storage quota errors
    }
  }, [savedPrograms]);

  // Continuous execution loop when Run is active
  useEffect(() => {
    if (!isRunning) return;
    const timer = window.setInterval(() => {
      setCpu((prev) => {
        if (prev.halted) {
          setIsRunning(false);
          return prev;
        }
        const next = stepCpu(prev);
        if (next.halted) {
          setIsRunning(false);
        }
        return next;
      });
    }, 220);
    return () => window.clearInterval(timer);
  }, [isRunning]);

  const loadIntoSimulator = useCallback(
    (nextSource: string, nextTitle: string, nextFilename: string, labId: string) => {
      setIsRunning(false);
      setActiveLabId(labId);
      setProgramTitle(nextTitle);
      setFilename(nextFilename);
      setSource(nextSource);
      const res = assemble8051(nextSource);
      setCommittedRom(res);
      setCpu(createInitialCpuState(res.rom, res.startAddress));
    },
    []
  );

  const handleStep = () => {
    setIsRunning(false);
    setCpu((prev) => stepCpu(prev));
  };

  const handleToggleRun = () => {
    if (cpu.halted) {
      const fresh = createInitialCpuState(committedRom.rom, committedRom.startAddress);
      setCpu(fresh);
      setIsRunning(true);
      return;
    }
    setIsRunning((r) => !r);
  };

  const handleReset = () => {
    setIsRunning(false);
    setCpu(createInitialCpuState(committedRom.rom, committedRom.startAddress));
  };

  const handleWriteIram = (addr: number, val: number) => {
    setCpu((prev) => {
      const next = cloneCpuState(prev);
      next.iram[addr & 0x7f] = val & 0xff;
      return next;
    });
  };

  const handleWriteXram = (addr: number, val: number) => {
    setCpu((prev) => {
      const next = cloneCpuState(prev);
      next.xram[addr & 0xffff] = val & 0xff;
      return next;
    });
  };

  const handleWriteSfr = (addr: number, val: number) => {
    setCpu((prev) => {
      const next = cloneCpuState(prev);
      writeSfr(next, addr, val);
      return next;
    });
  };

  const handleJumpPc = (pc: number) => {
    setIsRunning(false);
    setCpu((prev) => {
      const next = cloneCpuState(prev);
      next.pc = pc & 0xffff;
      next.halted = false;
      return next;
    });
  };

  const handleAssemble = () => {
    const res = assemble8051(source);
    if (res.success) {
      setIsRunning(false);
      setCommittedRom(res);
      setCpu(createInitialCpuState(res.rom, res.startAddress));
    }
  };

  const handleNewProgram = () => {
    const nextName = `untitled_${untitledCounter}.asm`;
    setUntitledCounter((c) => c + 1);
    const template = `; New 8051 Program
ORG 0000H
MOV A, #00H
SJMP $
END`;
    loadIntoSimulator(template, nextName, nextName, 'custom');
  };

  const handleSaveProgram = (customFilename?: string): string => {
    const targetName = (customFilename ?? filename).trim() || 'untitled.asm';
    if (targetName !== filename) {
      setFilename(targetName);
    }
    const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    let savedId = '';
    setSavedPrograms((prev) => {
      const existingIdx = prev.findIndex((p) => p.filename === targetName);
      savedId = existingIdx >= 0 ? prev[existingIdx].id : `prog_${Date.now()}`;
      const entry: SavedProgram = {
        id: savedId,
        filename: targetName,
        source,
        updatedAt: now,
      };
      if (existingIdx >= 0) {
        const copy = [...prev];
        copy[existingIdx] = entry;
        return copy;
      }
      return [entry, ...prev];
    });
    setProgramTitle(targetName);
    return `Saved ${targetName} to Lab Projects.`;
  };

  const handleDeleteProgram = (): string => {
    const deleted = filename;
    setSavedPrograms((prev) => prev.filter((p) => p.filename !== deleted && p.id !== activeLabId));
    const blank = `; Empty workspace
ORG 0000H
END`;
    loadIntoSimulator(blank, 'untitled.asm', 'untitled.asm', 'custom');
    return `Deleted ${deleted}.`;
  };

  const handleLoadLab = (lab: LabExperiment) => {
    loadIntoSimulator(lab.source, lab.title, lab.filename, lab.id);
    setRoute(lab.targetRoute);
  };

  const handleEditLab = (lab: LabExperiment) => {
    loadIntoSimulator(lab.source, lab.title, lab.filename, lab.id);
    setRoute('editor');
  };

  const handleLoadSavedProgram = (prog: SavedProgram) => {
    loadIntoSimulator(prog.source, prog.filename, prog.filename, prog.id);
    setRoute('editor');
  };

  const handleRunSavedProgram = (prog: SavedProgram) => {
    loadIntoSimulator(prog.source, prog.filename, prog.filename, prog.id);
    setRoute('simulator');
  };

  const handleDeleteSavedProgram = (id: string) => {
    setSavedPrograms((prev) => prev.filter((p) => p.id !== id));
  };

  return (
    <Shell
      activeRoute={route}
      onNavigate={setRoute}
      title={VIEW_TITLES[route]}
      isRunning={isRunning}
    >
      {route === 'simulator' && (
        <SimulatorView
          programName={filename}
          programTitle={programTitle}
          assembled={committedRom}
          cpu={cpu}
          isRunning={isRunning}
          onStep={handleStep}
          onToggleRun={handleToggleRun}
          onReset={handleReset}
          onWriteIram={handleWriteIram}
          onWriteXram={handleWriteXram}
          onJumpPc={handleJumpPc}
        />
      )}

      {route === 'editor' && (
        <EditorView
          filename={filename}
          source={source}
          assembled={assembled}
          onFilenameChange={setFilename}
          onSourceChange={setSource}
          onAssemble={handleAssemble}
          onNewProgram={handleNewProgram}
          onSaveProgram={handleSaveProgram}
          onDeleteProgram={handleDeleteProgram}
          onOpenSimulator={() => {
            handleAssemble();
            setRoute('simulator');
          }}
        />
      )}

      {route === 'peripherals' && (
        <PeripheralsView cpu={cpu} onWriteSfr={handleWriteSfr} />
      )}

      {route === 'labs' && (
        <LabsView
          activeLabId={activeLabId}
          currentFilename={filename}
          savedPrograms={savedPrograms}
          onLoadLab={handleLoadLab}
          onEditLab={handleEditLab}
          onLoadSavedProgram={handleLoadSavedProgram}
          onRunSavedProgram={handleRunSavedProgram}
          onDeleteSavedProgram={handleDeleteSavedProgram}
          onNewProgram={() => {
            handleNewProgram();
            setRoute('editor');
          }}
          onSaveCurrentProgram={handleSaveProgram}
          onDeleteCurrentProgram={handleDeleteProgram}
        />
      )}
    </Shell>
  );
}
