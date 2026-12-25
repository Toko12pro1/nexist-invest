"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatDateTime } from "@/lib/utils";
import { formatPhone } from "@/lib/phone";
import { EmptyState, Spinner } from "../_components/ui";

export default function AdminAuditLogPage() {
  const [logs, setLogs] = useState<any[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => { load(); }, []);

  async function load() {
    const supabase = createClient();
    const { data } = await supabase
      .from("audit_logs")
      .select("*, profiles:admin_id(full_name, phone)")
      .order("created_at", { ascending: false })
      .limit(200);
    setLogs(data || []);
    setLoading(false);
  }

  const filtered = logs.filter(
    (l) =>
      l.action?.toLowerCase().includes(search.toLowerCase()) ||
      l.target_table?.toLowerCase().includes(search.toLowerCase()) ||
      l.reason?.toLowerCase().includes(search.toLowerCase())
  );

  if (loading) return <Spinner />;

  return (
    <div>
      <div className="page-header">
        <h1>Audit Log</h1>
        <p>Every admin action is recorded here for accountability.</p>
      </div>

      <div className="mb-6 flex flex-wrap items-center gap-3">
        <label htmlFor="audit-search" className="sr-only">Search the audit log</label>
        <input
          id="audit-search"
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="input-field py-2.5 text-sm max-w-md flex-1 min-w-56"
          placeholder="Search actions, tables, or reasons..."
        />
        <span className="text-xs font-medium text-metal-500 tabular-nums">
          {filtered.length} of {logs.length} entries (last 200)
        </span>
      </div>

      {filtered.length === 0 ? (
        <EmptyState>No audit logs found.</EmptyState>
      ) : (
        <div className="card p-0! table-container">
          <table>
            <thead>
              <tr><th>Date</th><th>Admin</th><th>Action</th><th>Table</th><th>Target</th><th>Reason</th></tr>
            </thead>
            <tbody>
              {filtered.map((l) => (
                <tr key={l.id}>
                  <td className="whitespace-nowrap text-metal-600">{formatDateTime(l.created_at)}</td>
                  <td>
                    {l.profiles ? (
                      <>
                        <div className="text-metal-900 font-medium">{l.profiles.full_name || "Admin"}</div>
                        {l.profiles.phone && <div className="text-xs text-metal-500 tabular-nums whitespace-nowrap">{formatPhone(l.profiles.phone)}</div>}
                      </>
                    ) : (
                      <span className="badge-neutral">System</span>
                    )}
                  </td>
                  <td className="text-metal-900 font-medium whitespace-nowrap">{l.action}</td>
                  <td className="text-metal-600 whitespace-nowrap">{l.target_table}</td>
                  <td className="font-mono text-xs text-metal-500">{l.target_id || "—"}</td>
                  <td className="text-metal-700">{l.reason || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
