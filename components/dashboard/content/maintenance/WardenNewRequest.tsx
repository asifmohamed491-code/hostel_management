"use client";

// A Warden creates a request for ANY block (or Hostel-wide). It joins the same
// global list every Warden sees.
import { useState } from "react";
import Link from "next/link";
import { CheckCircle2 } from "lucide-react";

import { DashboardCard } from "@/components/dashboard/content/DashboardCard";
import { GLASS, PRIMARY, PageHeader } from "@/components/dashboard/content/maintenance/MaintenanceParts";
import { RequestForm } from "@/components/dashboard/content/maintenance/RequestForm";
import { ListSkeleton } from "@/components/dashboard/content/rules/RulesParts";
import { DashboardReveal, DashboardSwap } from "@/components/dashboard/motion/DashboardMotion";
import { createWardenRequest, useMaintenanceBlocks } from "@/hooks/useMaintenance";

export function WardenNewRequest() {
  const blocks = useMaintenanceBlocks();
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [formKey, setFormKey] = useState(0);

  if (!blocks) {
    return (
      <div className="flex w-full flex-col gap-4 pt-4 xl:pt-5">
        <ListSkeleton />
      </div>
    );
  }

  return (
    <DashboardReveal className="flex w-full flex-col gap-4 pt-4 xl:pt-5">
      <PageHeader home="/dashboard/warden" title="New Maintenance Request" subtitle="Create a request for any hostel block, or the whole hostel." crumb="New Request" />
      <DashboardSwap id={createdId ?? `form-${formKey}`}>
      {createdId ? (
        <DashboardCard className="sa-dashboard-card sa-dashboard-card--pearl" bodyClassName="flex flex-col items-center gap-3 px-4 py-12 text-center">
          <CheckCircle2 className="h-8 w-8 text-emerald-600" aria-hidden />
          <p className="text-[16px] font-semibold text-heading">Request {createdId} created.</p>
          <p className="text-[12.5px] font-medium text-heading/55">It is now visible to every Warden under Open Requests.</p>
          <div className="flex flex-wrap justify-center gap-2.5">
            <Link href="/dashboard/warden/maintenance/open-requests" className={PRIMARY}>
              View Open Requests
            </Link>
            <button
              type="button"
              className={GLASS}
              onClick={() => {
                setCreatedId(null);
                setFormKey((k) => k + 1);
              }}
            >
              Create Another
            </button>
          </div>
        </DashboardCard>
      ) : (
        <DashboardCard title="Request Details" className="sa-dashboard-card sa-dashboard-card--pearl" bodyClassName="px-[15px] py-4 sm:px-[19px] sm:py-5 max-w-3xl">
          <RequestForm
            key={formKey}
            blocks={blocks}
            submitLabel="Create Request"
            onSubmit={async (values) => {
              const { failure, request } = await createWardenRequest(values);
              if (failure || !request) return failure?.message ?? "Something went wrong. Please try again.";
              setCreatedId(request.id);
              return null;
            }}
          />
        </DashboardCard>
      )}
      </DashboardSwap>
    </DashboardReveal>
  );
}
