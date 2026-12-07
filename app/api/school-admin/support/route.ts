import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getPrimaryRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const ctx = await getPrimaryRole();
  if (ctx.role !== "school_admin" || !ctx.schoolId) return NextResponse.json({ error: "School Admin access required." }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "A valid JSON request body is required." }, { status: 400 });

  const subject = String(body.subject || "").trim();
  const description = String(body.description || "").trim();
  const category = String(body.category || "technical");
  const priority = String(body.priority || "normal");
  if (!subject || subject.length > 180 || !description || description.length > 10000) {
    return NextResponse.json({ error: "A subject and issue description of up to 10,000 characters are required." }, { status: 400 });
  }
  if (!["technical", "billing", "account", "academic", "other"].includes(category) ||
      !["low", "normal", "medium", "high", "urgent"].includes(priority)) {
    return NextResponse.json({ error: "Invalid support category or priority." }, { status: 400 });
  }

  const supabase = await createClient();
  const ticketNumber = `ES-${new Date().getUTCFullYear()}-${randomUUID().slice(0, 8).toUpperCase()}`;
  const payload = {
    school_id: ctx.schoolId,
    created_by: ctx.user.id,
    ticket_number: ticketNumber,
    subject,
    category,
    priority,
    description,
    status: "open"
  };
  const { data: created, error } = await supabase.from("support_tickets").insert(payload)
    .select("id,ticket_number").single();
  if (error || !created) return NextResponse.json({ error: "Unable to create support ticket." }, { status: 400 });

  const { error: auditError } = await supabase.from("audit_logs").insert({
    school_id: ctx.schoolId,
    user_id: ctx.user.id,
    action: "school_support_ticket_created",
    entity_type: "support_ticket",
    entity_id: created.id,
    new_values: { ticket_number: ticketNumber, subject, category, priority }
  });
  if (auditError) {
    const rollback = await supabase.from("support_tickets").delete().eq("id", created.id).eq("school_id", ctx.schoolId);
    return NextResponse.json({ error: rollback.error ? "Support ticket audit failed and rollback requires reconciliation." : "Support ticket was rolled back because audit logging failed." }, { status: 500 });
  }

  return NextResponse.json(created);
}

export async function PATCH(request: Request) {
  const ctx = await getPrimaryRole();
  if (ctx.role !== "school_admin" || !ctx.schoolId) return NextResponse.json({ error: "School Admin access required." }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || !body.ticket_id) {
    return NextResponse.json({ error: "Support ticket is required." }, { status: 400 });
  }

  const message = String(body.message || "").trim();
  if (!message || message.length > 10000) {
    return NextResponse.json({ error: "Reply must contain between 1 and 10,000 characters." }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: ticket, error: ticketError } = await supabase.from("support_tickets")
    .select("id,status,last_response_at,updated_at")
    .eq("id", body.ticket_id)
    .eq("school_id", ctx.schoolId)
    .maybeSingle();
  if (ticketError) return NextResponse.json({ error: "Unable to load support ticket." }, { status: 500 });
  if (!ticket) return NextResponse.json({ error: "Support ticket not found." }, { status: 404 });
  if (ticket.status === "closed") return NextResponse.json({ error: "Closed tickets cannot receive new replies." }, { status: 409 });

  const { data: createdMessage, error: messageError } = await supabase.from("support_ticket_messages")
    .insert({ ticket_id: ticket.id, sender_id: ctx.user.id, sender_role: "school_admin", message })
    .select("id").single();
  if (messageError || !createdMessage) return NextResponse.json({ error: "Unable to save support reply." }, { status: 400 });

  const now = new Date().toISOString();
  const nextStatus = ticket.status === "waiting_on_school" ? "in_progress" : ticket.status;
  const { data: changed, error: updateError } = await supabase.from("support_tickets")
    .update({ status: nextStatus, last_response_at: now, updated_at: now })
    .eq("id", ticket.id)
    .eq("status", ticket.status)
    .select("id").maybeSingle();
  if (updateError || !changed) {
    const cleanup = await supabase.from("support_ticket_messages").delete().eq("id", createdMessage.id);
    return NextResponse.json({ error: cleanup.error ? "Ticket reply failed and message cleanup requires reconciliation." : "Ticket changed concurrently; reply was removed. Refresh and retry." }, { status: 409 });
  }

  const { error: auditError } = await supabase.from("audit_logs").insert({
    school_id: ctx.schoolId,
    user_id: ctx.user.id,
    action: "school_support_ticket_reply",
    entity_type: "support_ticket",
    entity_id: ticket.id,
    new_values: { message_id: createdMessage.id, status: nextStatus }
  });
  if (auditError) {
    const messageCleanup = await supabase.from("support_ticket_messages").delete().eq("id", createdMessage.id);
    const ticketCleanup = await supabase.from("support_tickets").update({
      status: ticket.status, last_response_at: ticket.last_response_at, updated_at: ticket.updated_at
    }).eq("id", ticket.id).eq("status", nextStatus);
    if (messageCleanup.error || ticketCleanup.error) {
      return NextResponse.json({ error: "Support reply audit failed and rollback requires reconciliation." }, { status: 500 });
    }
    return NextResponse.json({ error: "Support reply was rolled back because audit logging failed." }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
