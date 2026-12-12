"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatDateTime } from "@/lib/utils";

export default function AdminAuditLogPage() {
  const [logs, setLogs] = useState<any[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => { load(); }, []);

  async function load() {
    const supabase = createClient();
    const { data } = await supabase
      .from("audit_logs")
      .select("*, profiles:admin_id(email)")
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

  if (loading) return <div className="flex items-center justify-center h-64"><div className="w-8 h-8 border-2 border-gold-500 border-t-transparent rounded-full animate-spin" /></div>;

  return (
    <div>
      <div className="page-header">
        <h1>Audit Log</h1>
        <p>Every admin action is recorded here for accountability.</p>
      </div>

      <input
        type="text"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="input-field mb-6 max-w-md"
        placeholder="Search actions, tables, or reasons..."
      />

      {filtered.length === 0 ? (
        <div className="card"><p className="text-sm text-navy-400">No audit logs found.</p></div>
      ) : (
        <div className="card !p-0 table-container">
          <table>
            <thead><tr><th>Date</th><th>Admin</th><th>Action</th><th>Table</th><th>Target</th><th>Reason</th></tr></thead>
            <tbody>
              {filtered.map((l) => (
                <tr key={l.id}>
                  <td className="whitespace-nowrap">{formatDateTime(l.created_at)}</td>
                  <td className="text-navy-200">{l.profiles?.email || "System"}</td>
                  <td className="text-white font-medium">{l.action}</td>
                  <td className="text-navy-300">{l.target_table}</td>
                  <td className="font-mono text-xs text-navy-400">{l.target_id || "—"}</td>
                  <td className="text-navy-300">{l.reason || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
