import { useEffect, useMemo, useState } from "react";
import { Search, History } from "lucide-react";
import { getAssetHistory } from "../api/replacementApi.js";

const ACTION = {
  REQUEST: { label: "Submission", cls: "rr-status-pending" },
  APPROVE: { label: "Approved", cls: "rr-status-approved" },
  REJECT: { label: "Rejected", cls: "rr-status-rejected" },
  CANCEL: { label: "Canceled", cls: "rr-status-cancelled" },
  REQ_OPEN: { label: "Request Open", cls: "rr-status-pending" },
  REQ_PROGRESS: { label: "Request On Progress", cls: "rr-status-progress" },
  REQ_CLOSE: { label: "Request Close", cls: "rr-status-approved" },
  REQ_CANCEL: { label: "Request Cancel", cls: "rr-status-cancelled" },
  ASSET_OUT: { label: "Asset OUT", cls: "rr-status-pending" },
  ASSET_IN: { label: "Asset IN", cls: "rr-status-approved" },
  ASSET_SCRAP: { label: "Scrap", cls: "rr-status-rejected" },
  ASSET_MOVE: { label: "Relocating", cls: "rr-status-progress" },
  ASSET_REPAIR: { label: "Repair", cls: "rr-status-progress" },
  ASSET_REPAIRED: { label: "Repair Complete", cls: "rr-status-approved" },
  ASSET_ADD: { label: "New Asset", cls: "rr-status-approved" },
  ASSET_STS_OK: { label: "Status → OK", cls: "rr-status-approved" },
  ASSET_STS_NG: { label: "Status → NG", cls: "rr-status-rejected" },
  ASSET_UNSCRAP: { label: "Cancel Scrap", cls: "rr-status-cancelled" },
};

// STS = kondisi aset: ○ OK / △ NG (rusak)
const STS = {
  OK: { symbol: "○", label: "OK", cls: "tx-sts-ok" },
  NG: { symbol: "△", label: "NG", cls: "tx-sts-ng" },
};

const errMessage = (err, fallback) => err.response?.data?.message || err.message || fallback;

export default function AssetHistoryPage() {
  const isAdmin = (sessionStorage.getItem("role") || "").trim().toLowerCase() === "admin";

  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [actionFilter, setActionFilter] = useState("all");
  const [stsFilter, setStsFilter] = useState("all");

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const res = await getAssetHistory();
        if (res.success) setRows(res.data || []);
        else setError(res.message || "Failed to retrieve asset history");
      } catch (err) {
        setError(errMessage(err, "GFailed to retrieve asset history"));
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const stsOf = (r) => STS[String(r.condition_sts || "").trim().toUpperCase()] || null;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (actionFilter !== "all" && r.action_type !== actionFilter) return false;
      if (stsFilter !== "all" && String(r.condition_sts || "").trim().toUpperCase() !== stsFilter) return false;
      if (!q) return true;
      return [r.device_name, r.description, r.action_by, r.requested_by]
        .some((v) => String(v || "").toLowerCase().includes(q));
    });
  }, [rows, search, actionFilter, stsFilter]);

  const count = (a) => rows.filter((r) => r.action_type === a).length;
  const countSts = (s) => rows.filter((r) => String(r.condition_sts || "").trim().toUpperCase() === s).length;
  const hasStock = rows.some((r) => r.stock_before !== null && r.stock_before !== undefined);
  const colCount = hasStock ? 9 : 8;

  return (
    <div className="page-wrapper rr-page">
      <div className="page-container">
        {error && <div className="alert alert-error rr-alert">{error}</div>}

        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Asset History</h2>
              <p className="card-description">
                {isAdmin
                  ? "History of all asset activities: submission, OUT/IN transactions, and scrap."
                  : "Activity history for your device replacement request."}
              </p>
            </div>
            <div className="rr-total">
              <History size={16} />
              <span>{filtered.length} Activity</span>
            </div>
          </div>

          <div className="rr-toolbar">
            <div className="rr-search">
              <Search size={18} className="rr-search-icon" />
              <input
                type="text"
                className="form-control"
                placeholder="Search device, asset ID, information, user..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="rr-toolbar-actions">
              <select
                className="form-control rr-filter"
                value={stsFilter}
                onChange={(e) => setStsFilter(e.target.value)}
              >
                <option value="all">STATUS</option>
                <option value="OK">○ OK ({countSts("OK")})</option>
                <option value="NG">△ NG ({countSts("NG")})</option>
              </select>
              <select
                className="form-control rr-filter"
                value={actionFilter}
                onChange={(e) => setActionFilter(e.target.value)}
              >
                <option value="all">ACTION ({rows.length})</option>
                {Object.entries(ACTION).map(([key, a]) =>
                  count(key) > 0 ? (
                    <option key={key} value={key}>
                      {a.label} ({count(key)})
                    </option>
                  ) : null
                )}
              </select>
            </div>
          </div>

          <div className="table-wrapper">
            <table className="table">
              <thead>
                <tr>
                  <th>No</th>
                  <th>Date</th>
                  <th>Action</th>
                  <th>Status</th>
                  <th>Device</th>
                  <th>Information</th>
                  <th>Amount</th>
                  {hasStock && <th>Stock OPOQ</th>}
                  <th>By</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={colCount} className="rr-table-message">Loading history...</td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={colCount} className="rr-table-message">
                      <div className="empty-state">
                        <History size={32} />
                        <h3>No history yet</h3>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filtered.map((r, index) => {
                    const act = ACTION[r.action_type] || { label: r.action_type, cls: "rr-status-cancelled" };
                    const sts = stsOf(r);
                    return (
                      <tr key={r.history_id}>
                        <td><span className="rr-no">{index + 1}</span></td>
                        <td>{r.action_date}</td>
                        <td><span className={`rr-status ${act.cls}`}>{act.label}</span></td>
                        <td>
                          {sts ? (
                            <span className={`tx-sts ${sts.cls}`}>
                              <span className="tx-sts-symbol">{sts.symbol}</span>
                              {sts.label}
                            </span>
                          ) : (
                            <span className="rr-muted">-</span>
                          )}
                        </td>
                        <td><span className="rr-name">{r.device_name}</span></td>
                        <td className="rr-reason">{r.description}</td>
                        <td>{r.quantity ?? <span className="rr-muted">-</span>}</td>
                        {hasStock && (
                          <td>
                            {r.stock_before !== null && r.stock_before !== undefined
                              ? `${r.stock_before} → ${r.stock_after}`
                              : <span className="rr-muted">-</span>}
                          </td>
                        )}
                        <td>{r.action_by}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="rr-table-footer">
            <span>Showing {filtered.length} of {rows.length} activity</span>
          </div>
        </section>
      </div>
    </div>
  );
}