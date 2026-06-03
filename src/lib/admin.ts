// Admin helpers (frontend). The edge-function source lives in
// supabase/functions/admin-action/index.ts — do not place server code here.
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

const ADMIN_CODE_KEY = "pt_admin_code";
const CHANGED_EVENT = "pt-admin-changed";

export function getAdminCode(): string | null {
  try {
    return localStorage.getItem(ADMIN_CODE_KEY);
  } catch {
    return null;
  }
}

export function setAdminCode(code: string | null) {
  try {
    if (code) localStorage.setItem(ADMIN_CODE_KEY, code);
    else localStorage.removeItem(ADMIN_CODE_KEY);
    window.dispatchEvent(new Event(CHANGED_EVENT));
  } catch {
    /* noop */
  }
}

export function useIsAdmin() {
  const [isAdmin, setIsAdmin] = useState<boolean>(() => !!getAdminCode());
  useEffect(() => {
    const refresh = () => setIsAdmin(!!getAdminCode());
    window.addEventListener("storage", refresh);
    window.addEventListener(CHANGED_EVENT, refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener(CHANGED_EVENT, refresh);
    };
  }, []);
  return { isAdmin };
}

export async function callAdmin<T = any>(
  typeOrArgs: string | { type: string; payload?: Record<string, unknown> },
  payloadArg: Record<string, unknown> = {},
): Promise<T> {
  const type = typeof typeOrArgs === "string" ? typeOrArgs : typeOrArgs.type;
  const payload = typeof typeOrArgs === "string" ? payloadArg : typeOrArgs.payload ?? {};
  const code = getAdminCode();
  const { data, error } = await supabase.functions.invoke("admin-action", {
    body: { type, payload },
    headers: code ? { "x-admin-code": code } : {},
  });

  if (error) {
    const ctx = (error as any).context;
    if (ctx && typeof ctx.json === "function") {
      try {
        const body = await ctx.json();
        if (body?.error) throw new Error(body.error);
      } catch (inner) {
        if (inner instanceof Error && inner.message && inner.message !== "Unexpected end of JSON input") {
          throw inner;
        }
      }
    }
    throw new Error(error.message || "Server Error");
  }

  if (data && typeof data === "object" && (data as any).error) {
    throw new Error((data as any).error);
  }
  return data as T;
}
