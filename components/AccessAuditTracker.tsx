"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export function AccessAuditTracker() {
  const pathname = usePathname();

  useEffect(() => {
    if (!pathname || pathname === "/login" || pathname === "/apply") return;
    let active = true;
    const record = async () => {
      const supabase = createClient();
      const { data: { user }, error } = await supabase.auth.getUser();
      if (!active || error || !user) return;
      try {
        await fetch("/api/security-events", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "access_activity", route: pathname }),
          cache: "no-store"
        });
      } catch (auditError) {
        console.warn("E-School route activity could not be sent to the Executive Hub.", auditError);
      }
    };
    void record();
    return () => { active = false; };
  }, [pathname]);

  return null;
}
