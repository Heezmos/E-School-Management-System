import { NextResponse } from "next/server";
import { getPrimaryRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  const ctx = await getPrimaryRole();
  const supabase = await createClient();
  const now = new Date().toISOString();

  const { data, error } = await supabase
    .from("announcement_notifications")
    .select("id,read_at,created_at,announcements!inner(id,title,body,priority,status,publish_at,expires_at)")
    .eq("user_id", ctx.user.id)
    .eq("announcements.status", "published")
    .lte("announcements.publish_at", now)
    .or(`expires_at.is.null,expires_at.gt.${now}`, { referencedTable: "announcements" })
    .order("created_at", { ascending: false })
    .limit(8);

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  const items = (data || []).map((item: any) => ({
    id: item.id,
    read_at: item.read_at,
    created_at: item.created_at,
    announcement_id: item.announcements?.id,
    title: item.announcements?.title,
    message: item.announcements?.body,
    priority: item.announcements?.priority,
  }));

  return NextResponse.json({
    items,
    unread: items.filter((item: any) => !item.read_at).length,
  });
}
