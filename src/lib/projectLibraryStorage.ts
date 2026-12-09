import type { BoardVersion, SavedProject, ScreenplayWorkflow, Storyboard } from "../types";

export const SAVED_PROJECTS_STORAGE_KEY = "mm-storyboard-saved-projects";
export const SAVED_PROJECTS_OVERFLOW_KEY = "mm-storyboard-saved-overflow";
export const CURRENT_PROJECT_STORAGE_KEY = "mm-storyboard-current";

const LIBRARY_DB_NAME = "mm-storyboard-project-library";
const LIBRARY_STORE_NAME = "library";
const LIBRARY_RECORD_KEY = "saved-projects";

export type CompactionLevel = "light" | "medium" | "heavy";

export function isQuotaExceededError(error: unknown): boolean {
  if (!error) return false;
  if (error instanceof DOMException) {
    return error.name === "QuotaExceededError" || error.name === "NS_ERROR_DOM_QUOTA_REACHED";
  }
  const errObj = error as { name?: unknown; message?: unknown; code?: unknown };
  if (errObj.name === "QuotaExceededError" || errObj.name === "NS_ERROR_DOM_QUOTA_REACHED") return true;
  if (errObj.code === 22 || errObj.code === 1014) return true;
  if (typeof errObj.message === "string") {
    return /exceeded.*quota|quota.*exceeded|storage.*full|NS_ERROR_DOM_QUOTA_REACHED/i.test(errObj.message);
  }
  return false;
}

function compactStoryboard(board: Storyboard, dropDerivedPrompts: boolean): Storyboard {
  if (!dropDerivedPrompts) return board;
  return {
    ...board,
    englishJson: undefined,
    englishSource: undefined,
    scenes: board.scenes.map((scene) => {
      if (
        scene.fullImagePrompt === undefined
        && scene.fullVideoPrompt === undefined
        && scene.fullPromptSource === undefined
      ) {
        return scene;
      }
      return {
        ...scene,
        fullImagePrompt: undefined,
        fullVideoPrompt: undefined,
        fullPromptSource: undefined,
      };
    }),
  };
}

function compactScreenplay(
  screenplay: ScreenplayWorkflow | undefined,
  maxScriptVersions: number,
  dropApprovedSnapshots: boolean,
): ScreenplayWorkflow | undefined {
  if (!screenplay) return undefined;
  return {
    ...screenplay,
    ...(dropApprovedSnapshots ? { approvedScript: undefined, approvedInventory: undefined } : {}),
    choices: screenplay.choices.map((choice) => ({
      ...choice,
      polishCandidate: undefined,
      polishFor: undefined,
      versions: maxScriptVersions > 0 ? choice.versions.slice(0, maxScriptVersions) : [],
    })),
  };
}

export function compactHistoryEntries(
  history: BoardVersion[] | undefined,
  options: { maxCount: number; dropScreenplayClone: boolean; dropDerivedPrompts: boolean },
): BoardVersion[] | undefined {
  if (!history || options.maxCount <= 0) return [];
  return history.slice(0, options.maxCount).map((entry) => ({
    ...entry,
    ...(options.dropScreenplayClone ? { screenplay: undefined } : {}),
    storyboard: compactStoryboard(entry.storyboard, options.dropDerivedPrompts),
  }));
}

export function compactSavedProject(project: SavedProject, level: CompactionLevel): SavedProject {
  if (level === "light") {
    return {
      ...project,
      screenplay: compactScreenplay(project.screenplay, 3, false),
      history: compactHistoryEntries(project.history, {
        maxCount: 4,
        dropScreenplayClone: true,
        dropDerivedPrompts: true,
      }),
    };
  }
  if (level === "medium") {
    return {
      ...project,
      storyboard: project.storyboard ? compactStoryboard(project.storyboard, true) : null,
      screenplay: compactScreenplay(project.screenplay, 0, true),
      history: compactHistoryEntries(project.history, {
        maxCount: 2,
        dropScreenplayClone: true,
        dropDerivedPrompts: true,
      }),
    };
  }
  return {
    ...project,
    storyboard: project.storyboard ? compactStoryboard(project.storyboard, true) : null,
    screenplay: compactScreenplay(project.screenplay, 0, true),
    history: [],
  };
}

function openLibraryDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const request = indexedDB.open(LIBRARY_DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(LIBRARY_STORE_NAME)) {
        request.result.createObjectStore(LIBRARY_STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Could not open library storage."));
  });
}

export async function saveProjectsToIdb(projects: SavedProject[]): Promise<boolean> {
  try {
    const db = await openLibraryDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(LIBRARY_STORE_NAME, "readwrite");
        tx.objectStore(LIBRARY_STORE_NAME).put(projects, LIBRARY_RECORD_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = tx.onabort = () => reject(tx.error || new Error("IndexedDB library save failed."));
      });
      return true;
    } finally {
      db.close();
    }
  } catch {
    return false;
  }
}

export async function loadProjectsFromIdb(): Promise<SavedProject[]> {
  try {
    const db = await openLibraryDb();
    try {
      return await new Promise<SavedProject[]>((resolve, reject) => {
        const request = db.transaction(LIBRARY_STORE_NAME, "readonly").objectStore(LIBRARY_STORE_NAME).get(LIBRARY_RECORD_KEY);
        request.onsuccess = () => resolve(Array.isArray(request.result) ? (request.result as SavedProject[]) : []);
        request.onerror = () => reject(request.error);
      });
    } finally {
      db.close();
    }
  } catch {
    if (localStorage.getItem(SAVED_PROJECTS_OVERFLOW_KEY) === "1") throw new Error("Could not recover the complete project library.");
    return [];
  }
}

export function mergeSavedProjectLists(primary: SavedProject[], secondary: SavedProject[]): SavedProject[] {
  const byId = new Map<string, SavedProject>();
  const recordWeight = (p: SavedProject): number =>
    (p.history?.length ?? 0) * 10 + (p.storyboard?.scenes.length ?? 0) + (p.screenplay?.choices.length ?? 0);

  for (const item of [...secondary, ...primary]) {
    if (!item || typeof item.id !== "string") continue;
    const existing = byId.get(item.id);
    if (!existing) {
      byId.set(item.id, item);
      continue;
    }
    const existingTime = Date.parse(existing.savedAt || "") || 0;
    const itemTime = Date.parse(item.savedAt || "") || 0;
    if (itemTime > existingTime || (itemTime === existingTime && recordWeight(item) >= recordWeight(existing))) {
      byId.set(item.id, item);
    }
  }
  return [...byId.values()].sort((a, b) => (Date.parse(b.savedAt || "") || 0) - (Date.parse(a.savedAt || "") || 0));
}

export type LocalPersistResult = {
  storedFullInLocal: boolean;
  mirroredCount: number;
  compacted: boolean;
};

export function hasSavedProjectsOverflow(): boolean {
  try {
    return localStorage.getItem(SAVED_PROJECTS_OVERFLOW_KEY) === "1" || localStorage.getItem(SAVED_PROJECTS_STORAGE_KEY) === null;
  } catch {
    return true;
  }
}

function setOverflowMarker(overflow: boolean): void {
  try {
    if (overflow) localStorage.setItem(SAVED_PROJECTS_OVERFLOW_KEY, "1");
    else localStorage.removeItem(SAVED_PROJECTS_OVERFLOW_KEY);
  } catch {
    /* ignore storage marker errors */
  }
}

export function persistSavedProjectsToLocalStorage(
  projects: SavedProject[],
  storageKey = SAVED_PROJECTS_STORAGE_KEY,
): LocalPersistResult {
  try {
    localStorage.setItem(storageKey, JSON.stringify(projects));
    if (storageKey === SAVED_PROJECTS_STORAGE_KEY) setOverflowMarker(false);
    return { storedFullInLocal: true, mirroredCount: projects.length, compacted: false };
  } catch (firstError) {
    if (!isQuotaExceededError(firstError)) {
      throw firstError;
    }
  }

  // Try progressive compaction before trimming older projects from the localStorage mirror.
  for (const level of ["light", "medium", "heavy"] as const) {
    const compactedList = projects.map((project) => compactSavedProject(project, level));
    try {
      localStorage.setItem(storageKey, JSON.stringify(compactedList));
      if (storageKey === SAVED_PROJECTS_STORAGE_KEY) setOverflowMarker(true);
      return { storedFullInLocal: false, mirroredCount: compactedList.length, compacted: true };
    } catch (err) {
      if (!isQuotaExceededError(err)) throw err;
    }
  }

  // Still too large for localStorage (~5MB): store as many newest heavily compacted entries as fit.
  const heavyList = projects.map((project) => compactSavedProject(project, "heavy"));
  for (let count = heavyList.length - 1; count >= 1; count--) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(heavyList.slice(0, count)));
      if (storageKey === SAVED_PROJECTS_STORAGE_KEY) setOverflowMarker(true);
      return { storedFullInLocal: false, mirroredCount: count, compacted: true };
    } catch (err) {
      if (!isQuotaExceededError(err)) throw err;
    }
  }

  // Distinguish storage completely full/blocked (even "[]" throws) vs single entry too big for remaining quota.
  localStorage.setItem(storageKey, "[]");
  if (storageKey === SAVED_PROJECTS_STORAGE_KEY) setOverflowMarker(true);
  return { storedFullInLocal: false, mirroredCount: 0, compacted: true };
}

export type CurrentProjectSlot = {
  projectId: string;
  history: BoardVersion[];
  form: SavedProject["form"];
  concepts: SavedProject["concepts"];
  selectedConceptId: string;
  storyboard: Storyboard | null;
  screenplay?: ScreenplayWorkflow;
};

export function persistCurrentProjectToLocalStorage(
  slot: CurrentProjectSlot,
  storageKey = CURRENT_PROJECT_STORAGE_KEY,
): { compacted: boolean } {
  try {
    localStorage.setItem(storageKey, JSON.stringify(slot));
    return { compacted: false };
  } catch (firstError) {
    if (!isQuotaExceededError(firstError)) {
      throw firstError;
    }
  }

  const attempts: CurrentProjectSlot[] = [
    {
      ...slot,
      history: compactHistoryEntries(slot.history, { maxCount: 6, dropScreenplayClone: true, dropDerivedPrompts: true }) ?? [],
    },
    {
      ...slot,
      screenplay: compactScreenplay(slot.screenplay, 2, false),
      history: compactHistoryEntries(slot.history, { maxCount: 2, dropScreenplayClone: true, dropDerivedPrompts: true }) ?? [],
    },
    {
      ...slot,
      storyboard: slot.storyboard ? compactStoryboard(slot.storyboard, true) : null,
      screenplay: compactScreenplay(slot.screenplay, 0, true),
      history: [],
    },
  ];

  for (const candidate of attempts) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(candidate));
      return { compacted: true };
    } catch (err) {
      if (!isQuotaExceededError(err)) throw err;
    }
  }

  throw new DOMException("Browser storage is full.", "QuotaExceededError");
}
