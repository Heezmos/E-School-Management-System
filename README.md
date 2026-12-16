# E-School Management System

E-School is a multi-tenant education management SaaS platform built with Next.js, TypeScript, and Supabase. It is designed to connect platform administrators, schools, teachers, parents/guardians, and students through secure role-based portals.

## Current build

The repository contains the integrated v3 application source, including:

- Supabase authentication and session handling
- Backend-controlled role routing
- Multi-school tenant-aware access
- Premium responsive School Admin interface
- Student records and student creation
- Teacher records
- Classes and subjects
- Assessments and grading foundation
- Attendance sessions
- Results and report cards
- Parent, Student, Teacher, School Admin, and Super Admin portal foundations
- Admin-controlled user creation foundation

## Tech stack

- Next.js
- React
- TypeScript
- Supabase Auth
- Supabase PostgreSQL
- Supabase Row Level Security

## Environment variables

Copy `.env.example` to `.env.local` for local development and configure:

```env
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
SUPABASE_SERVICE_ROLE_KEY=
```

Never commit `.env.local` or the Supabase service-role key.

## Local development

```bash
npm install
npm run dev
```

Then open `http://localhost:3000`.

## Security model

Users do not choose their own role. Supabase authenticates the user, the backend reads the active role and school assignment, and the application automatically routes the user to the permitted portal. Row Level Security provides the database-level tenant and role boundary.

## Project status

This is an active MVP build. Core backend foundations are connected, while remaining production workflows and UI modules will continue to be refined before launch.

## Current backend alignment and release gate

The production backend for E-School is the DVL Projects Supabase project `dadjxxjqqprzlroltpra`, using the isolated `eschool` schema. The Management Hub receives E-School reporting events through the outbox; it is not the E-School operational database.

The generated TypeScript schema at `types/database.ts` is refreshed from the live `eschool` schema. Do not hand-edit generated table definitions; regenerate them after migrations are applied.

**Release is currently blocked by schema/application drift.** The current live schema exposes the core academic, attendance, fee, student, teacher, role, subscription and reporting tables. The application still contains API routes and screens that reference additional or differently shaped records (including school applications, support workflows, plan attributes and other legacy fields). The CI typecheck surfaces these mismatches. Do not bypass the typecheck with `any`, `ignoreBuildErrors`, or by inventing database records.

Before promoting E-School:
1. Reconcile every API route and page query with the current `eschool` schema.
2. Decide which missing workflows are still required and create reviewed, versioned migrations for those real requirements.
3. Ensure every migration exists in this repository and is applied to DVL Projects in the correct order.
4. Regenerate `types/database.ts` from the live schema.
5. Resolve the strict TypeScript errors and pass `npx tsc --noEmit`.
6. Pass the Next.js production build and verify authentication, super-admin access, school onboarding and tenant isolation against the deployed environment.

The CI workflow intentionally keeps the typecheck and production build as release gates. A failing check is a blocker, not a reason to disable validation.

## Integrated digital library

The Library is a native E-School module under the existing E-School login and role system. It uses the `eschool` schema and supports school-scoped and platform-wide resource records, catalogue search and filters, resource details, external learning links, rights evidence review, publication lifecycle, private document storage, saved resources, and learner progress tracking.

The library migration files are intentionally separate from the active production database until their SQL/RLS policies have been validated in a safe non-production environment. The private `eschool-library` bucket is created by the migration; document delivery uses short-lived signed URLs and requires an approved rights/access decision. Do not expose copyrighted or restricted files without documented permission.

EduBridge source work is retained in its repository for reference, but E-School is the active product and the Library is not a separately deployed service.
