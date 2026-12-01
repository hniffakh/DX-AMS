import { useEffect, useMemo, useState } from "react";
import { Pencil, Trash2, Plus, Search, X, Layers } from "lucide-react";
import { getOpoqApi, createOpoqApi, updateOpoqApi, deleteOpoqApi} from "../api/opoqApi";
import { getDevicesApi } from "../api/deviceApi";

const EMPTY_FORM = { item_name: "", device_id: "", current_stock: 0, order_point: 0, order_qty: 0 };
const RANK = { buy: 0, ok: 1 };
const errMessage = (err, fallback) =>
  err.response?.data?.message || err.message || fallback;

const getInfo = (r) => {
  const left = Number(r.current_stock) || 0;
  const op = Number(r.order_point) || 0;
  const oq = Number(r.order_qty) || 0;
  const level = left <= op ? "buy" : "ok";

  return {
    left,
    op,
    oq,
    level,
    shortage: Math.max(0, op - left),
  };
};

export default function OpoqPage() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [devices, setDevices] = useState([]);
  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await getOpoqApi();
      const body = res && res.success !== undefined ? res : res?.data;
      if (body?.success) setRows(Array.isArray(body.data) ? body.data : []);
      else setError(body?.message || "Failed to retrieve OPOQ data");
    } catch (err) {
      setError(errMessage(err, "Failed to retrieve OPOQ data"));
    } finally {
      setLoading(false);
    }
  };

  const loadDevices = async () => {
    try {
      const res = await getDevicesApi();
      const body = res && res.success !== undefined ? res : res?.data;
      if (body?.success) setDevices(Array.isArray(body.data) ? body.data : []);
    } catch {
      /* daftar device gagal diambil, halaman tetap bisa dibuka */
    }
  };

  useEffect(() => { load(); loadDevices(); }, []);

  const summary = useMemo(() => {
    const infos = rows.map(getInfo);
    const count = (lv) => infos.filter((s) => s.level === lv).length;

    return {
      all: rows.length,
      buy: count("buy"),
      ok: count("ok"),
      totalToOrder: infos
        .filter((s) => s.level === "buy")
        .reduce((a, s) => a + s.oq, 0),
    };
  }, [rows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();

    return rows
      .filter((r) => {
        if (!(r.item_name || "").toLowerCase().includes(q)) return false;
        return filter === "all" || getInfo(r).level === filter;
      })
      .sort((a, b) => {
        const ia = getInfo(a), ib = getInfo(b);
        if (RANK[ia.level] !== RANK[ib.level]) {
          return RANK[ia.level] - RANK[ib.level];
        }
        return ia.left - ib.left;
      });
  }, [rows, search, filter]);

  const handleAdd = () => {
    setError("");
    setEditing(null);
    setForm(EMPTY_FORM);
    setShowModal(true);
  };

  const handleEdit = (r) => {
    setError("");
    setEditing(r);
    setForm({
      item_name: r.item_name || "",
      device_id: r.device_id ? String(r.device_id) : "",
      current_stock: Number(r.current_stock) || 0,
      order_point: Number(r.order_point) || 0,
      order_qty: Number(r.order_qty) || 0,
    });
    setShowModal(true);
  };

  const handleClose = () => {
    if (saving) return;
    setShowModal(false);
    setEditing(null);
    setError("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const name = form.item_name.trim();

    if (!name) {
      setError("Nama item wajib diisi");
      return;
    }

    if (!form.device_id) {
      setError("Device wajib dipilih");
      return;
    }

    setSaving(true);
    setError("");

    try {
      const payload = {
        item_name: name,
        device_id: Number(form.device_id),
        order_point: Number(form.order_point),
        order_qty: Number(form.order_qty),
      };

      if (editing) {
        await updateOpoqApi(editing.opoq_item_id, payload);
      } else {
        await createOpoqApi(payload);
      }

      setShowModal(false);
      setEditing(null);
      await load();
    } catch (err) {
      setError(errMessage(err, "Gagal menyimpan data OPOQ"));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (r) => {
    if (!window.confirm(`Hapus "${r.item_name}"?`)) return;

    setError("");

    try {
      await deleteOpoqApi(r.opoq_item_id);
      await load();
    } catch (err) {
      setError(errMessage(err, "Gagal menghapus data OPOQ"));
    }
  };

  const setNum = (key) => (e) =>
    setForm({ ...form, [key]: e.target.value });

  return (
    <div className="page-wrapper opoq-page">
      <div className="page-container">

        {error && !showModal && (
          <div className="alert alert-error opoq-alert">{error}</div>
        )}

        <div className="opoq-stats">
          <div className="card opoq-stat">
            <span className="opoq-stat-label">Item to Be Purchased Immediately</span>
            <span className={"opoq-stat-value" + (summary.buy > 0 ? " opoq-stat-danger" : "")}>
              {summary.buy}
            </span>
          </div>

          <div className="card opoq-stat">
            <span className="opoq-stat-label">Total Units to Be Purchased</span>
            <span className="opoq-stat-value">{summary.totalToOrder}</span>
          </div>

          <div className="card opoq-stat">
            <span className="opoq-stat-label">Item Safe</span>
            <span className="opoq-stat-value opoq-stat-safe">{summary.ok}</span>
          </div>
        </div>

        <section className="card opoq-card">
          <div className="card-header opoq-card-header">
            <div>
              <h2 className="card-title">OPOQ Management</h2>
              <p className="card-description">
                Stock levels are calculated automatically based on asset transactions (assets available in the warehouse). Set the order point and the number of units that need to be purchased..
              </p>
            </div>

            <div className="opoq-total">
              <Layers size={16} />
              <span>{filtered.length} Items</span>
            </div>
          </div>

          <div className="opoq-toolbar">
            <div className="opoq-search">
              <Search size={18} className="opoq-search-icon" />
              <input
                type="text"
                className="form-control"
                placeholder="Search for item name..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <div className="opoq-toolbar-actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleAdd}>
                <Plus size={18} />
                Add OPOQ
              </button>

              <select
                className="form-control opoq-filter"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}>
                <option value="all">All ({summary.all})</option>
                <option value="buy">Purchase Immediately ({summary.buy})</option>
                <option value="ok">Safe ({summary.ok})</option>
              </select>
            </div>
          </div>

          <div className="table-wrapper opoq-table-wrapper">
            <table className="table opoq-table">
              <thead>
                <tr>
                  <th className="opoq-id-column">ID</th>
                  <th>Item name</th>
                  <th>Current Stock</th>
                  <th>Order Point</th>
                  <th>Order Quantity</th>
                  <th>Status</th>
                  <th className="opoq-action-column">Action</th>
                </tr>
              </thead>

              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={7} className="opoq-table-message">
                      Loading OPOQ...
                    </td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="opoq-table-message">
                      <div className="empty-state">
                        <Layers size={32} />
                        <h3>No OPOQ data found</h3>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filtered.map((r) => {
                    const s = getInfo(r);

                    return (
                      <tr
                        key={r.opoq_item_id}
                        className={s.level === "buy" ? "opoq-row-urgent" : ""}>
                        <td>
                          <span className="opoq-id">{r.opoq_item_id}</span>
                        </td>

                        <td>
                          <span className="opoq-name">{r.item_name}</span>
                          <span className="opoq-device-sub">
                            {r.device_id ? `Device: ${r.device_name || r.device_id}` : "Device not yet selected (stock 0)"}
                          </span>
                        </td>

                        <td>
                          <span className={`opoq-stock ${s.level === "buy" ? "opoq-stock-low" : "opoq-stock-ok"}`}>
                            {s.left}
                          </span>
                        </td>

                        <td>{s.op}</td>

                        <td>{s.oq}</td>

                        <td>
                          {s.level === "buy" ? (
                            <>
                              <span className="opoq-status opoq-status-buy">
                                Purchase Immediately
                              </span>
                              <div className="opoq-sub opoq-sub-danger">
                                Not enough {s.shortage} unit
                                {s.oq > 0 ? ` · beli ${s.oq} unit` : ""}
                              </div>
                            </>
                          ) : (
                            <span className="opoq-status opoq-status-safe">
                              Safe
                            </span>
                          )}
                        </td>

                        <td>
                          <div className="table-actions">
                            <button
                              type="button"
                              className="btn-icon opoq-action-edit"
                              onClick={() => handleEdit(r)}
                              title="Edit OPOQ"
                              aria-label="Edit OPOQ">
                              <Pencil size={16} />
                            </button>

                            <button
                              type="button"
                              className="btn-icon opoq-action-delete"
                              onClick={() => handleDelete(r)}
                              title="Delete OPOQ"
                              aria-label="Delete OPOQ">
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="opoq-table-footer">
            <span>Showing {filtered.length} of {rows.length} items</span>
          </div>
        </section>
      </div>

      {showModal && (
        <div className="modal-overlay" onClick={handleClose}>
          <div
            className="modal opoq-modal"
            onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2 className="modal-title">
                  {editing ? "Edit OPOQ" : "Add OPOQ"}
                </h2>
                <p className="opoq-modal-description">
                  Current stock is calculated automatically from asset transactions.
                </p>
              </div>

              <button
                type="button"
                className="btn-icon"
                onClick={handleClose}
                disabled={saving}
                aria-label="Close modal">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSubmit}>
              <div className="modal-body">
                {error && (
                  <div className="alert alert-error opoq-modal-alert">
                    {error}
                  </div>
                )}

                <div className="form-group">
                  <label htmlFor="item_name">Item Name</label>
                  <input
                    id="item_name"
                    type="text"
                    className="form-control"
                    value={form.item_name}
                    onChange={(e) =>
                      setForm({ ...form, item_name: e.target.value })
                    }
                    placeholder="Example: Monitor"
                    maxLength={100}
                    required
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="device_id">Device</label>
                  <select
                    id="device_id"
                    className="form-control"
                    value={form.device_id}
                    onChange={(e) => {
                      const d = devices.find((x) => String(x.device_id) === e.target.value);
                      setForm({
                        ...form,
                        device_id: e.target.value,
                        item_name: form.item_name.trim() ? form.item_name : (d?.device_name || "").trim(),
                      });
                    }}
                    required>
                    <option value="">-- Choose device --</option>
                    {devices.map((d) => (
                      <option key={d.device_id} value={String(d.device_id)}>
                        {d.device_name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label htmlFor="current_stock">Current Stock</label>
                  <input
                    id="current_stock"
                    type="text"
                    className="form-control opoq-readonly"
                    value={
                      editing && String(editing.device_id || "") === String(form.device_id)
                        ? `${Number(editing.current_stock) || 0} unit`
                        : "Calculated automatically after saving"
                    }
                    readOnly
                    tabIndex={-1}
                  />
                  <span className="form-hint">
                    Cannot be edited. Increases upon 'Add Asset' / 'IN' (OK); decreases upon 'OUT', 'Damaged', or 'Scrap'..
                  </span>
                </div>

                <div className="form-group">
                  <label htmlFor="order_point">Order Point (OP)</label>
                  <input
                    id="order_point"
                    type="number"
                    min={0}
                    className="form-control"
                    value={form.order_point}
                    onChange={setNum("order_point")}
                    required
                  />
                  <span className="form-hint">
                    If the stock is less than or equal to the Order Point,
                    the status will change to "Purchase Immediately".
                  </span>
                </div>

                <div className="form-group">
                  <label htmlFor="order_qty">Order Quantity (OQ)</label>
                  <input
                    id="order_qty"
                    type="number"
                    min={0}
                    className="form-control"
                    value={form.order_qty}
                    onChange={setNum("order_qty")}
                    required
                  />
                  <span className="form-hint">
                    Enter the number of units you wish to purchase manually.
                  </span>
                </div>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleClose}
                  disabled={saving}>
                  Cancel
                </button>

                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={saving}>
                  {saving
                    ? "Saving..."
                    : editing
                      ? "Update OPOQ"
                      : "Save OPOQ"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}