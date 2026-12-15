import { NextResponse } from "next/server";
import { getPrimaryRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(req: Request) {
  const ctx = await getPrimaryRole();
  if (ctx.role !== "school_admin" || !ctx.schoolId) {
    return NextResponse.json({ error: "School Admin access required." }, { status: 403 });
  }

  const body = await req.json();
  const subject = String(body.subject || "").trim();
  const description = String(body.description || "").trim();
  const category = String(body.category || "other").trim();
  const priority = ["normal", "high", "urgent"].includes(body.priority) ? body.priority : "normal";
  if (!subject || !description) {
    return NextResponse.json({ error: "Subject and issue details are required." }, { status: 400 });
  }
  if (subject.length > 160 || description.length > 8000) {
    return NextResponse.json({ error: "Subject or issue details are too long." }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data, error } = await admin.from("support_tickets").insert({
    school_id: ctx.schoolId,
    user_id: ctx.user.id,
    created_by: ctx.user.id,
    subject,
    category,
    priority,
    description,
    status: "open"
  }).select("id,ticket_number").single();

  if (error || !data) {
    return NextResponse.json({ error: error?.message || "Unable to create support ticket." }, { status: 400 });
  }
  return NextResponse.json(data);
}

export async function PATCH(req: Request) {
  const ctx = await getPrimaryRole();
  if (ctx.role !== "school_admin" || !ctx.schoolId) {
    return NextResponse.json({ error: "School Admin access required." }, { status: 403 });
  }

  const body = await req.json();
  const ticketId = String(body.ticket_id || "");
  const message = String(body.message || "").trim();
  if (!ticketId || !message) {
    return NextResponse.json({ error: "Ticket and reply are required." }, { status: 400 });
  }
  if (message.length > 8000) {
    return NextResponse.json({ error: "Reply is too long." }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: ticket } = await admin.from("support_tickets")
    .select("id,status").eq("id", ticketId).eq("school_id", ctx.schoolId).maybeSingle();
  if (!ticket) return NextResponse.json({ error: "Support ticket not found." }, { status: 404 });
  if (ticket.status === "closed") {
    return NextResponse.json({ error: "Closed tickets cannot receive new replies." }, { status: 409 });
  }

  const { error: messageError } = await admin.from("support_ticket_messages").insert({
    ticket_id: ticket.id,
    sender_id: ctx.user.id,
    sender_role: "school_admin",
    message,
    is_internal: false
  });
  if (messageError) return NextResponse.json({ error: messageError.message }, { status: 400 });

  const now = new Date().toISOString();
  const { error: updateError } = await admin.from("support_tickets").update({
    status: "in_progress",
    last_response_at: now,
    updated_at: now,
    resolved_at: null
  }).eq("id", ticket.id).eq("school_id", ctx.schoolId);
  if (updateError) return NextResponse.json({ error: updateError.message }, { status: 400 });

  return NextResponse.json({ ok: true });
}
