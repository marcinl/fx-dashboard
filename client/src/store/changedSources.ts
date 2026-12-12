import type { DataSourceCredentials } from "../types";

type Sources = Record<string, DataSourceCredentials>;

/**
 * Only the credential fields the user actually edited. Sending the whole form back could
 * overwrite a key that was changed in credentials.json after the page was loaded.
 */
export function changedSources(loaded: Sources, edited: Sources): Sources {
  const changes: Sources = {};
  for (const [id, fields] of Object.entries(edited)) {
    for (const [field, value] of Object.entries(fields) as Array<[keyof DataSourceCredentials, string]>) {
      if (value !== loaded[id]?.[field]) changes[id] = { ...changes[id], [field]: value };
    }
  }
  return changes;
}
