// Server helpers for maintenance requests. Same approach as lib/rules-server.ts.
import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";

import { getAuthPayload } from "@/lib/auth";
import { connectToDatabase } from "@/lib/mongodb";
import { STATUS_LABEL, type MaintRequest, type MaintStatus } from "@/lib/maintenance";
import { MaintenanceRequest, type IMaintenanceRequest } from "@/models/MaintenanceRequest";
import { User } from "@/models/User";

export class MaintError extends Error {
  constructor(message: string, readonly status: number, readonly field?: string) {
    super(message);
  }
}

export const CHANGED = "This request was changed by someone else. Review its latest status and try again.";

export interface Actor {
  id: string;
  name: string;
  role: "student" | "warden";
  registerNumber: string | null;
  hostelBlock: string | null;
  roomNumber: string | null;
}

/**
 * The signed-in user, read from the DATABASE (never from the request body), and
 * only if their role matches. Wardens: any block. Super Admins: 403.
 */
export async function requireRole(request: NextRequest, role: "student" | "warden"): Promise<Actor> {
  const payload = getAuthPayload(request);
  if (!payload || !Types.ObjectId.isValid(payload.userId)) throw new MaintError("Not authenticated.", 401);
  await connectToDatabase();
  const user = await User.findById(payload.userId).select("role fullName registerNumber hostelBlock roomNumber").lean();
  if (!user) throw new MaintError("Not authenticated.", 401);
  if (user.role !== role) throw new MaintError(role === "warden" ? "Only a Warden can manage maintenance requests." : "Students only.", 403);
  await MaintenanceRequest.init(); // unique indexes must exist before the first write
  return {
    id: String(user._id),
    name: user.fullName,
    role,
    registerNumber: user.registerNumber?.trim() || null,
    hostelBlock: user.hostelBlock?.trim() || null,
    roomNumber: user.roomNumber?.trim() || null,
  };
}

export function requestRef(id: string) {
  if (!/^MR-\d{1,9}$/.test(id)) throw new MaintError("Invalid request ID.", 400);
  return id;
}

type Doc = IMaintenanceRequest & { _id: Types.ObjectId };

export const toRequest = (d: Doc): MaintRequest => ({
  id: d.requestId,
  title: d.title,
  category: d.category,
  description: d.description,
  priority: d.priority,
  status: d.status,
  block: d.block,
  room: d.room ?? null,
  createdBy: { kind: d.creatorRole, name: d.creatorName, registerNumber: d.creatorRegisterNumber ?? null },
  createdAt: d.createdAt.toISOString(),
  updatedAt: d.updatedAt.toISOString(),
  completedAt: d.completedAt ? d.completedAt.toISOString() : null,
  remarks: d.remarks ?? null,
  rejectionReason: d.rejectionReason ?? null,
  resolutionNote: d.resolutionNote ?? null,
  history: d.history.map((h) => ({ kind: h.action, status: h.to, at: h.at.toISOString(), by: h.byName, ...(h.note ? { note: h.note } : {}) })),
  version: d.version,
});

export function maintResponse(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export function maintFailure(error: unknown) {
  if (error instanceof MaintError) {
    return maintResponse({ message: error.message, ...(error.field ? { field: error.field } : {}) }, error.status);
  }
  console.error("Maintenance error:", error);
  return maintResponse({ message: "Something went wrong. Please try again." }, 500);
}

export async function readJson<T>(request: NextRequest, schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false; error: { issues: { message: string; path: (string | number)[] }[] } } }) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new MaintError(issue?.message ?? "Invalid request.", 400, issue?.path[0] !== undefined ? String(issue.path[0]) : undefined);
  }
  return parsed.data;
}

/** Creates a request with the next free number, retrying if two are created at once. */
export async function createRequest(
  actor: Actor,
  data: { title: string; category: string; description: string; priority: string; block: string; room: string | null; clientToken?: string }
) {
  const now = new Date();
  for (let attempt = 0; attempt < 6; attempt += 1) {
    if (data.clientToken) {
      const first = await MaintenanceRequest.findOne({ createdBy: actor.id, clientToken: data.clientToken }).lean();
      if (first) return { doc: first as Doc, duplicate: true };
    }
    const last = await MaintenanceRequest.findOne().sort({ seq: -1 }).select("seq").lean();
    const seq = Math.max(1000, last?.seq ?? 0) + 1;
    try {
      const doc = await MaintenanceRequest.create({
        seq,
        requestId: `MR-${seq}`,
        title: data.title,
        category: data.category,
        description: data.description,
        priority: data.priority,
        block: data.block,
        room: data.room,
        status: "submitted",
        createdBy: actor.id,
        creatorRole: actor.role,
        student: actor.role === "student" ? actor.id : null,
        creatorName: actor.name,
        creatorRegisterNumber: actor.role === "student" ? actor.registerNumber : null,
        lastUpdatedBy: actor.id,
        history: [{ action: "created", from: null, to: "submitted", by: actor.id, byName: actor.name, byRole: actor.role, at: now }],
        ...(data.clientToken ? { clientToken: data.clientToken } : {}),
      });
      return { doc: doc.toObject() as Doc, duplicate: false };
    } catch (error) {
      if ((error as { code?: number }).code !== 11000) throw error;
      // seq taken by someone else, or a repeated submit: try again
    }
  }
  throw new MaintError("The system is busy. Please try again.", 409);
}

interface Change {
  /** Statuses the request may be in for this change. */
  allowedFrom: MaintStatus[];
  to: MaintStatus;
  action: "status" | "remarks";
  set?: Record<string, unknown>;
  note?: string;
  /** When given, only this creator's request can be changed (a Student's own). */
  ownedBy?: string;
}

/**
 * One atomic, version-checked change. The write requires the exact status and
 * version that were just validated, so two simultaneous changes cannot both succeed.
 */
export async function applyChange(ref: string, version: number | undefined, actor: Actor, change: Change) {
  const now = new Date();
  const final = !["submitted", "in_progress"].includes(change.to);

  // Not found, or someone else's request, looks the same to a Student.
  const current = await MaintenanceRequest.findOne({ requestId: ref, ...(change.ownedBy ? { createdBy: change.ownedBy } : {}) })
    .select("status version")
    .lean();
  if (!current) throw new MaintError("This request no longer exists.", 404);
  if (!change.allowedFrom.includes(current.status)) {
    throw new MaintError(`This request is ${STATUS_LABEL[current.status]} and cannot be changed this way.`, 409);
  }
  if (version !== undefined && version !== current.version) throw new MaintError(CHANGED, 409);

  const doc = await MaintenanceRequest.findOneAndUpdate(
    { _id: current._id, status: current.status, version: current.version },
    {
      $set: {
        ...(change.action === "status" ? { status: change.to } : {}),
        ...(change.action === "status" && final ? { completedAt: now } : {}),
        ...change.set,
        lastUpdatedBy: actor.id,
      },
      $push: {
        history: {
          action: change.action,
          from: current.status,
          to: change.to,
          by: actor.id,
          byName: actor.name,
          byRole: actor.role,
          ...(change.note ? { note: change.note } : {}),
          at: now,
        },
      },
      $inc: { version: 1 },
    },
    { new: true, runValidators: true }
  ).lean();
  if (!doc) throw new MaintError(CHANGED, 409); // lost a race with another change
  return doc as Doc;
}
