/**
 * Getting the exported JSON out of the app.
 *
 * - Inside the Tauri app, a real "save as" dialog is used (tauri-plugin-dialog) and the file
 *   is written with tauri-plugin-fs. The Android webview ignores normal browser downloads,
 *   so this is the only way to produce a file there.
 *   The dialog creates an EMPTY file as soon as a place is chosen, and the content is
 *   written afterwards: if that second step silently goes wrong, an empty file is left
 *   behind. So the file is read back and its size is checked.
 * - In a regular browser (`npm run dev`), a normal download is started.
 */

export type SaveResult =
  | {
      kind: "saved"; // written through the native dialog
      bytes: number; // size that was written
      /** False when the file could not be read back to check it */
      verified: boolean;
    }
  | { kind: "downloaded" } // browser download started
  | { kind: "cancelled" } // the person closed the dialog
  | { kind: "failed"; message: string };

const insideTauri = () =>
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export async function saveJsonFile(filename: string, text: string): Promise<SaveResult> {
  if (insideTauri()) {
    try {
      // Loaded only here, so the browser version never touches the native plugins
      const { save } = await import("@tauri-apps/plugin-dialog");
      const { writeFile, readFile } = await import("@tauri-apps/plugin-fs");

      const path = await save({
        defaultPath: filename,
        filters: [{ name: "JSON", extensions: ["json"] }],
      });
      if (!path) return { kind: "cancelled" };

      const data = new TextEncoder().encode(text);
      await writeFile(path, data);

      // Read it back: an empty or short file means the write did not really happen
      let verified = false;
      try {
        const back = await readFile(path);
        if (back.length !== data.length) {
          return {
            kind: "failed",
            message: `le fichier est vide ou incomplet (${back.length} octet${
              back.length > 1 ? "s" : ""
            } sur ${data.length}). Supprimez-le de vos Téléchargements`,
          };
        }
        verified = true;
      } catch {
        // Reading this location back is not possible: the file is kept, but unchecked
      }

      return { kind: "saved", bytes: data.length, verified };
    } catch (e) {
      // Tauri rejects with plain strings (for example a missing permission or plugin)
      const message = e instanceof Error ? e.message : String(e);
      return { kind: "failed", message };
    }
  }

  const blob = new Blob([text], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return { kind: "downloaded" };
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older webviews: select a hidden field and use the legacy command
    const field = document.createElement("textarea");
    field.value = text;
    field.setAttribute("readonly", "");
    field.style.position = "fixed";
    field.style.opacity = "0";
    document.body.appendChild(field);
    field.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    field.remove();
    return ok;
  }
}

/** True when the system share sheet is available (not in every webview). */
export function canShare(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.share === "function";
}

/** Opens the share sheet with the file (or the text, if files can't be shared). */
export async function shareJson(filename: string, text: string): Promise<boolean> {
  try {
    const file = new File([text], filename, { type: "application/json" });
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: filename });
    } else {
      await navigator.share({ title: filename, text });
    }
    return true;
  } catch (e) {
    // Closing the share sheet is not an error
    return (e as DOMException)?.name === "AbortError";
  }
}