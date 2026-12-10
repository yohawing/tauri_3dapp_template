import { useCallback, useEffect, useRef, useState } from "react";
import type { AssetDataSource, AssetEntry } from "./core/assetSource";

export type AssetListing =
  | { status: "loading" }
  | { status: "ready"; entries: AssetEntry[] }
  | { status: "error"; message: string };

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Folder listings of one data source, loaded on demand and kept for the
 * life of the component: the contents pane asks for the current folder, the
 * folder tree for every opened folder and the ancestors of the current one.
 * A change notification from the source reloads the affected listings in
 * place (the old entries stay up until the new ones arrive). A reply that
 * arrives after a newer request for the same folder, or after the source
 * changed, is dropped.
 */
export function useAssetListings(source: AssetDataSource | null) {
  const [listings, setListings] = useState<ReadonlyMap<string, AssetListing>>(() => new Map());
  const requests = useRef(new Map<string, number>());
  const generation = useRef(0);
  const sourceRef = useRef(source);

  if (sourceRef.current !== source) {
    // A new source invalidates everything; reset during render so no frame
    // shows the old source's folders.
    sourceRef.current = source;
    requests.current = new Map();
    if (listings.size > 0) setListings(new Map());
  }

  const load = useCallback((path: string, refresh = false) => {
    const current = sourceRef.current;
    if (!current) return;
    if (!refresh && requests.current.has(path)) return;
    const request = ++generation.current;
    requests.current.set(path, request);
    if (!refresh) {
      setListings((previous) => new Map(previous).set(path, { status: "loading" }));
    }
    const settle = (listing: AssetListing) => {
      if (sourceRef.current !== current || requests.current.get(path) !== request) return;
      setListings((previous) => new Map(previous).set(path, listing));
    };
    current.list(path).then(
      (entries) => settle({ status: "ready", entries }),
      (error: unknown) => settle({ status: "error", message: errorText(error) }),
    );
  }, []);

  /** Loads `path` unless it was already requested. */
  const ensure = useCallback((path: string) => load(path, false), [load]);

  useEffect(() => {
    if (!source?.subscribe) return;
    return source.subscribe((path) => {
      const paths = path === undefined ? [...requests.current.keys()] : [path];
      for (const changed of paths) {
        if (requests.current.has(changed)) load(changed, true);
      }
    });
  }, [source, load]);

  return { listings, ensure };
}
