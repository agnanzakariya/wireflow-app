// Save and Open for project files (Save in the header, Ctrl+S).
//
// Where the browser has the File System Access API (Chromium, and so the
// Electron desktop app) the user picks a file once and later Saves write it in
// place; Open file remembers the file it opened the same way. Elsewhere Save
// downloads the file and Open uses the file input, as Export JSON always has.

type Picker = { description: string; accept: Record<string, string[]> }[];
type WritableHandle = FileSystemFileHandle & {
  createWritable(): Promise<{ write(data: Blob | string): Promise<void>; close(): Promise<void> }>;
};
type FsWindow = Window & {
  showSaveFilePicker?: (o: { suggestedName?: string; types?: Picker }) => Promise<WritableHandle>;
  showOpenFilePicker?: (o: { types?: Picker; multiple?: boolean }) => Promise<WritableHandle[]>;
};

export type ProjectHandle = WritableHandle;

const TYPES: Picker = [{ description: "Wireflow project", accept: { "application/json": [".json"] } }];

export const canPickFiles = () => typeof window !== "undefined" && "showSaveFilePicker" in window;

const isAbort = (err: unknown) => err instanceof DOMException && err.name === "AbortError";

export type SaveResult = { name: string; handle: ProjectHandle | null } | null;

/**
 * Write the project. With a handle (a file saved or opened before) and not
 * `saveAs`, it overwrites that file; otherwise it asks where to save. Returns
 * null if the user cancelled the dialog.
 */
export async function saveProject(
  text: string,
  { handle, saveAs, suggestedName }: { handle: ProjectHandle | null; saveAs?: boolean; suggestedName: string }
): Promise<SaveResult> {
  const w = window as FsWindow;
  const blob = new Blob([text], { type: "application/json" });
  if (w.showSaveFilePicker) {
    let target = saveAs ? null : handle;
    if (!target) {
      try {
        target = await w.showSaveFilePicker({ suggestedName: handle?.name ?? suggestedName, types: TYPES });
      } catch (err) {
        if (isAbort(err)) return null;
        throw err;
      }
    }
    const out = await target.createWritable();
    await out.write(blob);
    await out.close();
    return { name: target.name, handle: target };
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = suggestedName;
  a.click();
  // Revoking at once can cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
  return { name: suggestedName, handle: null };
}

/** Pick a project file to open, keeping its handle for Save. Null if cancelled. */
export async function pickProject(): Promise<{ file: File; handle: ProjectHandle } | null> {
  const w = window as FsWindow;
  try {
    const [handle] = await w.showOpenFilePicker!({ types: TYPES, multiple: false });
    return { file: await handle.getFile(), handle };
  } catch (err) {
    if (isAbort(err)) return null;
    throw err;
  }
}
