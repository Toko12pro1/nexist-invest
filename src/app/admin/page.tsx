import { Suspense } from "react";
import LaunchChecklist, { LaunchChecklistSkeleton } from "./_components/LaunchChecklist";
import OverviewKpis from "./_components/OverviewKpis";

// The launch checklist reads the session cookie and this server's settings on every visit.
export const dynamic = "force-dynamic";

export default function AdminOverviewPage() {
  return (
    <div>
      <div className="page-header">
        <h1>Admin Overview</h1>
        <p>Launch readiness, platform health and key performance indicators.</p>
      </div>

      <Suspense fallback={<LaunchChecklistSkeleton />}>
        <LaunchChecklist />
      </Suspense>

      <OverviewKpis />
    </div>
  );
}
