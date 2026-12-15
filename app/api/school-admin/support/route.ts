import { NextResponse } from "next/server";
import { getPrimaryRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  const ctx = await getPrimaryRole();
  if (ctx.role !== "school_admin" || !ctx.schoolId) return NextResponse.json({ error: "School Admin access required." }, { status: 403 });
  const body = await request.json();
  const subject = String(body.subject || "").trim();
  const description = String(body.description || "").trim();
  if (!subject || !description) return NextResponse.json({ error: "Subject and issue details are required." }, { status: 400 });
  const admin = createAdminClient();
  const ticketNumber = "ES-" + new Date().getFullYear() + "-" + Math.random().toString(36).slice(2, 8).toUpperCase();
  const { data, error } = await admin.from("support_tickets").insert({
    school_id: ctx.schoolId, user_id: ctx.user.id, created_by: ctx.user.id, ticket_number: ticketNumber,
    subject, category: String(body.category || "technical"),
    priority: ["low", "normal", "high", "urgent"].includes(body.priority) ? body.priority : "normal",
    description, status: "open"
  }).select("id,ticket_number").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json(data);
}

export async function PATCH(request: Request) {
  const ctx = await getPrimaryRole();
  if (ctx.role !== "school_admin" || !ctx.schoolId) return NextResponse.json({ error: "School Admin access required." }, { status: 403 });
  const body = await request.json();
  const message = String(body.message || "").trim();
  if (!body.ticket_id || !message) return NextResponse.json({ error: "Ticket and reply are required." }, { status: 400 });
  const admin = createAdminClient();
  const { data: ticket } = await admin.from("support_tickets").select("id,status")
    .eq("id", body.ticket_id).eq("school_id", ctx.schoolId).eq("user_id", ctx.user.id).maybeSingle();
  if (!ticket) return NextResponse.json({ error: "Support ticket not found." }, { status: 404 });
  if (ticket.status === "closed") return NextResponse.json({ error: "Closed tickets cannot receive new replies." }, { status: 400 });
  const { error } = await admin.from("support_ticket_messages").insert({
    ticket_id: ticket.id, sender_id: ctx.user.id, sender_role: "school_admin", message
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  const now = new Date().toISOString();
  const { error: updateError } = await admin.from("support_tickets").update({
    status: ticket.status === "waiting_on_school" ? "in_progress" : ticket.status,
    last_response_at: now, updated_at: now
  }).eq("id", ticket.id).eq("school_id", ctx.schoolId);
  if (updateError) return NextResponse.json({ error: updateError.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
