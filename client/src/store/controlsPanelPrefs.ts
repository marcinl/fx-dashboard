const KEY = "fx-dashboard.controlsOpen";

/** The panel starts hidden; storage that is unavailable or blocked just means it is not remembered. */
export function loadControlsOpen(storage: Pick<Storage, "getItem"> | undefined = globalThis.localStorage): boolean {
  try {
    return storage?.getItem(KEY) === "true";
  } catch {
    return false;
  }
}

export function saveControlsOpen(
  open: boolean,
  storage: Pick<Storage, "setItem"> | undefined = globalThis.localStorage,
): void {
  try {
    storage?.setItem(KEY, String(open));
  } catch {
    // not remembered
  }
}
