import { useCallback, useEffect, useState } from "react";

interface Route {
  path: string;
  query: URLSearchParams;
}

export interface Router extends Route {
  navigate: (path: string, params?: Record<string, string>) => void;
}

function parseHash(hash: string): Route {
  const [path, query] = hash.replace(/^#/, "").split("?");
  return { path: path || "/", query: new URLSearchParams(query) };
}

/** The page in the address, after the "#". The app has a flat set of pages, so it needs no router library. */
export function useRoute(): Router {
  const [route, setRoute] = useState(() => parseHash(window.location.hash));

  useEffect(() => {
    const onHashChange = () => {
      setRoute(parseHash(window.location.hash));
    };
    window.addEventListener("hashchange", onHashChange);
    return () => {
      window.removeEventListener("hashchange", onHashChange);
    };
  }, []);

  const navigate = useCallback((path: string, params?: Record<string, string>) => {
    const query = new URLSearchParams(params);
    const text = query.toString();
    window.location.hash = text ? `${path}?${text}` : path;
    setRoute({ path, query });
  }, []);

  return { ...route, navigate };
}
