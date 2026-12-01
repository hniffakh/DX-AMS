import { useEffect, useMemo, useState } from "react";
import { Plus, Search, X, Check, Info, ArrowLeftRight } from "lucide-react";
import { getReplacementOptions, getReplacements, createReplacement, progressReplacement, closeReplacement, cancelReplacement} from "../api/replacementApi.js";

const STATUS = {
  OPEN: { label: "Open", sub: "Request", cls: "rr-status-pending" },
  ON_PROGRESS: { label: "On Progress", sub: "Check", cls: "rr-status-progress" },
  CLOSE: { label: "Close", sub: "Solved", cls: "rr-status-approved" },
  CANCEL: { label: "Cancel", sub: "Tidak jadi", cls: "rr-status-cancelled" },
};

const ACTION_TEXT = {
  progress: {
    title: "On Progress (Check)",
    desc: "The submission is being reviewed by the PIC..",
    noteLabel: "PIC Notes (opsional)",
    button: "Set On Progress",
    btnCls: "btn-primary",
  },
  close: {
    title: "Close (Solved)",
    desc: "The submission has been processed..",
    noteLabel: "PIC action (wajib): actions taken",
    button: "Close",
    btnCls: "btn-success",
  },
  cancel: {
    title: "Cancel",
    desc: "Submission cancelled.",
    noteLabel: "Reason for cancellation (opsional)",
    button: "Cancel Submission",
    btnCls: "btn-danger",
  },
};

const EMPTY_FORM = { asset_id: "", line_code: "", reason: "" };
const reqCode = (id) => `REQ-${String(id).padStart(3, "0")}`;
const specLabel = (x) => [x?.brand, x?.spec_name].filter(Boolean).join(" ").trim();
const norm = (v) => String(v || "").trim().toLowerCase();
const errMessage = (err, fallback) => err.response?.data?.message || err.message || fallback;

export default function ReplacementRequestPage() {
  const isAdmin = norm(sessionStorage.getItem("role")) === "admin";
  const username = (sessionStorage.getItem("username") || "").trim();
  const [rows, setRows] = useState([]);
  const [options, setOptions] = useState({ assets: [], lines: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [action, setAction] = useState(null);
  const [note, setNote] = useState("");
  const [modalError, setModalError] = useState("");
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await getReplacements();
      if (res.success) setRows(res.data || []);
      else setError(res.message || "Failed to retrieve submission data");
    } catch (err) {
      setError(errMessage(err, "Failed to retrieve submission data"));
    } finally {
      setLoading(false);
    }
  };

  const loadOptions = async () => {
    try {
      const res = await getReplacementOptions();
      if (res.success) setOptions({ assets: res.data?.assets || [], lines: res.data?.lines || [] });
    } catch (err) {
      setError(errMessage(err, "Failed to retrieve the list of assets and lines"));
    }
  };

  useEffect(() => {
    load();
    loadOptions();
  }, []);

  const summary = useMemo(() => {
    const count = (s) => rows.filter((r) => r.status === s).length;
    return {
      all: rows.length,
      OPEN: count("OPEN"),
      ON_PROGRESS: count("ON_PROGRESS"),
      CLOSE: count("CLOSE"),
      CANCEL: count("CANCEL"),
    };
  }, [rows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (!q) return true;
      return [
        reqCode(r.request_id), r.asset_id, r.device_name, specLabel(r),
        r.line_name, r.line_code, r.reason, r.requested_by, r.pic_by, r.pic_action,
      ].some((v) => String(v || "").toLowerCase().includes(q));
    });
  }, [rows, search, statusFilter]);

  const flash = (msg) => {
    setNotice(msg);
    setTimeout(() => setNotice(""), 4000);
  };

  // Aset yang dipilih di form
  const selectedAsset = options.assets.find((a) => norm(a.asset_id) === norm(form.asset_id));

  const pickAsset = (value) => {
    const asset = options.assets.find((a) => norm(a.asset_id) === norm(value));
    setForm((prev) => ({
      ...prev,
      asset_id: asset ? asset.asset_id : value,
      line_code: asset?.line_code ? asset.line_code : prev.line_code,
    }));
  };

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setModalError("");
    setShowCreate(true);
  };

  const closeModals = () => {
    if (saving) return;
    setShowCreate(false);
    setAction(null);
    setNote("");
    setModalError("");
  };

  const handleCreate = async (e) => {
    e.preventDefault();

    if (!selectedAsset) return setModalError("Select an asset ID from the list (or scan the asset QR code)");
    if (form.reason.trim().length < 3) return setModalError("Reason must be at least 3 characters long");

    setSaving(true);
    setModalError("");
    try {
      const res = await createReplacement({
        asset_id: selectedAsset.asset_id,
        line_code: form.line_code || null,
        reason: form.reason.trim(),
      });
      setShowCreate(false);
      flash(`Pengajuan ${res.data?.req_code || ""} successfully created with a status of Open.`);
      await load();
    } catch (err) {
      setModalError(errMessage(err, "Failed to create submission"));
    } finally {
      setSaving(false);
    }
  };

  const openAction = (row, type) => {
    setAction({ row, type });
    setNote("");
    setModalError("");
  };

  const handleAction = async (e) => {
    e.preventDefault();
    const { row, type } = action;
    const text = note.trim();

    if (type === "close" && text.length < 3) {
      return setModalError("The PIC action field must be filled in (minimum 3 characters)");
    }

    setSaving(true);
    setModalError("");
    try {
      const payload = { note: text || null };
      if (type === "progress") await progressReplacement(row.request_id, payload);
      if (type === "close") await closeReplacement(row.request_id, payload);
      if (type === "cancel") await cancelReplacement(row.request_id, payload);

      setAction(null);
      flash(`${reqCode(row.request_id)}: ${ACTION_TEXT[type].title}.`);
      await load();
    } catch (err) {
      setModalError(errMessage(err, "Failed to change the submission status"));
    } finally {
      setSaving(false);
    }
  };

  const colCount = isAdmin ? 9 : 8;

  return (
    <div className="page-wrapper rr-page">
      <div className="page-container">
        {error && <div className="alert alert-error rr-alert">{error}</div>}
        {notice && <div className="alert alert-success rr-alert">{notice}</div>}

        {/* RINGKASAN */}
        <div className="rr-stats">
          <div className="card rr-stat">
            <span className="rr-stat-label">Open (Request)</span>
            <span className="rr-stat-value rr-text-pending">{summary.OPEN}</span>
          </div>
          <div className="card rr-stat">
            <span className="rr-stat-label">On Progress (Check)</span>
            <span className="rr-stat-value rr-text-progress">{summary.ON_PROGRESS}</span>
          </div>
          <div className="card rr-stat">
            <span className="rr-stat-label">Close (Solved)</span>
            <span className="rr-stat-value rr-text-approved">{summary.CLOSE}</span>
          </div>
          <div className="card rr-stat">
            <span className="rr-stat-label">Cancel</span>
            <span className="rr-stat-value rr-text-cancelled">{summary.CANCEL}</span>
          </div>
        </div>

        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Replacement Request</h2>
              <p className="card-description">
                {isAdmin
                  ? "Review, complete, or cancel an asset replacement request."
                  : "Submit an asset replacement request and track the status of your request."}
              </p>
            </div>
            <div className="rr-total">
              <span className={`rr-role-badge ${isAdmin ? "rr-role-admin" : ""}`}>
                {isAdmin ? "Admin" : "User"}
              </span>
              <ArrowLeftRight size={16} />
              <span>{filtered.length} Submission</span>
            </div>
          </div>

          <div className="rr-toolbar">
            <div className="rr-search">
              <Search size={18} className="rr-search-icon" />
              <input
                type="text"
                className="form-control"
                placeholder="Search ID req, ID asset, line, reason..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <div className="rr-toolbar-actions">
              <button type="button" className="btn btn-primary" onClick={openCreate}>
                <Plus size={18} />
                Add Request
              </button>
              <select
                className="form-control rr-filter"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="all">All ({summary.all})</option>
                <option value="OPEN">Open ({summary.OPEN})</option>
                <option value="ON_PROGRESS">On Progress ({summary.ON_PROGRESS})</option>
                <option value="CLOSE">Close ({summary.CLOSE})</option>
                <option value="CANCEL">Cancel ({summary.CANCEL})</option>
              </select>
            </div>
          </div>

          <div className="table-wrapper">
            <table className="table">
              <thead>
                <tr>
                  <th>ID Req</th>
                  <th>ID Asset</th>
                  <th>Line</th>
                  <th>Reason</th>
                  <th>Status Doc</th>
                  <th>PIC Action</th>
                  <th>Date</th>
                  {isAdmin && <th>Applicant</th>}
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={colCount} className="rr-table-message">Loading submission...</td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={colCount} className="rr-table-message">
                      <div className="empty-state">
                        <ArrowLeftRight size={32} />
                        <h3>No submissions yet</h3>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filtered.map((r) => {
                    const st = STATUS[r.status] || { label: r.status, sub: "", cls: "rr-status-cancelled" };
                    const isOwner = String(r.requested_by || "").trim() === username;
                    const active = r.status === "OPEN" || r.status === "ON_PROGRESS";
                    const canProgress = isAdmin && r.status === "OPEN";
                    const canClose = isAdmin && active;
                    const canCancel = (isAdmin && active) || (isOwner && r.status === "OPEN");

                    return (
                      <tr key={r.request_id}>
                        <td><span className="rr-no">{reqCode(r.request_id)}</span></td>
                        <td>
                          <span className="rr-name">{r.asset_id || "-"}</span>
                          <div className="rr-sub">
                            {[r.device_name, specLabel(r)].filter(Boolean).join(" - ")}
                          </div>
                        </td>
                        <td>{r.line_name || r.line_code || <span className="rr-muted">-</span>}</td>
                        <td className="rr-reason">{r.reason}</td>
                        <td>
                          <span className={`rr-status ${st.cls}`}>{st.label}</span>
                          {st.sub && <div className="rr-sub">{st.sub}</div>}
                        </td>
                        <td className="rr-reason">
                          {r.pic_action || (r.pic_by ? "" : <span className="rr-muted">-</span>)}
                          {r.pic_by && (
                            <div className="rr-sub">
                              PIC: {r.pic_by}
                              {r.pic_date ? `, ${r.pic_date}` : ""}
                            </div>
                          )}
                        </td>
                        <td>{r.request_date}</td>
                        {isAdmin && <td>{r.requested_by}</td>}
                        <td>
                          {canProgress || canClose || canCancel ? (
                            <div className="table-actions">
                              {canProgress && (
                                <button
                                  type="button"
                                  className="btn-icon rr-action-progress"
                                  onClick={() => openAction(r, "progress")}
                                  title="On Progress (Check)"
                                  aria-label="On Progress">
                                  <Info size={16} />
                                </button>
                              )}
                              {canClose && (
                                <button
                                  type="button"
                                  className="btn-icon rr-action-approve"
                                  onClick={() => openAction(r, "close")}
                                  title="Close (Solved)"
                                  aria-label="Close">
                                  <Check size={16} />
                                </button>
                              )}
                              {canCancel && (
                                <button
                                  type="button"
                                  className="btn-icon rr-action-reject"
                                  onClick={() => openAction(r, "cancel")}
                                  title="Cancel"
                                  aria-label="Cancel">
                                  <X size={16} />
                                </button>
                              )}
                            </div>
                          ) : (
                            <span className="rr-muted">-</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="rr-table-footer">
            <span>Showing {filtered.length} of {rows.length} submission</span>
          </div>
        </section>
      </div>

      {/* MODAL: BUAT REQUEST (OPEN) */}
      {showCreate && (
        <div className="modal-overlay" onClick={closeModals}>
          <div className="modal rr-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2 className="modal-title">Create a Replacement Request</h2>
                <p className="rr-modal-description">The submission will have an 'Open' status. (Request).</p>
              </div>
              <button type="button" className="btn-icon" onClick={closeModals} disabled={saving} aria-label="Close modal">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreate}>
              <div className="modal-body">
                {modalError && <div className="alert alert-error">{modalError}</div>}

                <div className="form-group">
                  <label htmlFor="rr_asset">ID Asset</label>
                  <input
                    id="rr_asset"
                    type="text"
                    className="form-control"
                    list="rr-asset-options"
                    placeholder="Type in or scan the asset QR code, example: DV0008-00001"
                    value={form.asset_id}
                    onChange={(e) => pickAsset(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        const m = e.currentTarget.value.match(/asset\s*id\s*[:=]\s*([^|\s]+)/i);
                        if (m) pickAsset(m[1]);
                      }
                    }}
                    autoFocus
                    required
                  />
                  <datalist id="rr-asset-options">
                    {options.assets.map((a) => (
                      <option key={a.asset_id} value={a.asset_id}>
                        {[a.device_name, specLabel(a), a.line_name || (a.line_code ? a.line_code : "Warehouse")]
                          .filter(Boolean)
                          .join(" - ")}
                      </option>
                    ))}
                  </datalist>
                  {selectedAsset ? (
                    <span className="form-hint">
                      {[selectedAsset.device_name, specLabel(selectedAsset)].filter(Boolean).join(" - ")}
                      {" | "}
                      Lokasi: {selectedAsset.line_name || selectedAsset.line_code || "Warehouse"}
                    </span>
                  ) : (
                    form.asset_id && <span className="form-hint">Asset not found; please select from the list.</span>
                  )}
                </div>

                <div className="form-group">
                  <label htmlFor="rr_line">Line</label>
                  <select
                    id="rr_line"
                    className="form-control"
                    value={form.line_code}
                    onChange={(e) => setForm({ ...form, line_code: e.target.value })}>
                    <option value="">-- Choose line --</option>
                    {options.lines.map((l) => (
                      <option key={l.line_code} value={l.line_code}>
                        {l.line_name} ({l.line_code})
                      </option>
                    ))}
                  </select>
                  <span className="form-hint">Automatically populated if the asset is currently in use on the line.</span>
                </div>

                <div className="form-group">
                  <label htmlFor="rr_reason">Reason</label>
                  <textarea
                    id="rr_reason"
                    className="form-control"
                    rows={3}
                    maxLength={500}
                    placeholder="Example: damaged, screen with lines"
                    value={form.reason}
                    onChange={(e) => setForm({ ...form, reason: e.target.value })}
                    required
                  />
                </div>
              </div>

              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={closeModals} disabled={saving}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? "Send..." : "Send Request"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ON PROGRESS / CLOSE / CANCEL */}
      {action && (
        <div className="modal-overlay" onClick={closeModals}>
          <div className="modal rr-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2 className="modal-title">
                  {ACTION_TEXT[action.type].title}: {reqCode(action.row.request_id)}
                </h2>
                <p className="rr-modal-description">{ACTION_TEXT[action.type].desc}</p>
              </div>
              <button type="button" className="btn-icon" onClick={closeModals} disabled={saving} aria-label="Close modal">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleAction}>
              <div className="modal-body">
                {modalError && <div className="alert alert-error">{modalError}</div>}

                <dl className="rr-detail">
                  <dt>ID Asset</dt>
                  <dd>{action.row.asset_id || "-"}</dd>
                  <dt>Device</dt>
                  <dd>{[action.row.device_name, specLabel(action.row)].filter(Boolean).join(" - ") || "-"}</dd>
                  <dt>Line</dt>
                  <dd>{action.row.line_name || action.row.line_code || "-"}</dd>
                  <dt>Reason</dt>
                  <dd>{action.row.reason}</dd>
                  <dt>Pemohon</dt>
                  <dd>{action.row.requested_by}</dd>
                </dl>

                <div className="form-group">
                  <label htmlFor="rr_note">{ACTION_TEXT[action.type].noteLabel}</label>
                  <textarea
                    id="rr_note"
                    className="form-control"
                    rows={3}
                    maxLength={500}
                    placeholder={
                      action.type === "close"
                        ? "Example: replaced with DV0008-00010; the old unit is logged as 'IN' with an 'NG' (not good/defective) status."
                        : ""
                    }
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    required={action.type === "close"}
                  />
                </div>
              </div>

              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={closeModals} disabled={saving}>
                  Back
                </button>
                <button type="submit" className={`btn ${ACTION_TEXT[action.type].btnCls}`} disabled={saving}>
                  {saving ? "Processing..." : ACTION_TEXT[action.type].button}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}