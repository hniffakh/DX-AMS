import { useEffect, useMemo, useState } from "react";
import { Pencil, Trash2, Plus, Search, X, SlidersHorizontal} from "lucide-react";
import { getSpecs, createSpec, updateSpec, deleteSpec} from "../api/specApi.js";
import { getDevicesApi } from "../api/deviceApi";

// DX-SPEC-001, DX-DEV-001
const formatCode = (prefix, id) =>
  id ? `${prefix}-${String(id).padStart(3, "0")}` : "-";

const EMPTY_FORM = {
  device_id: "",
  brand: "",
  spec_name: "",
  lifetime_year: "",
  order_point: 0,
  order_qty: 0,
  active_flag: 1,
};

export default function SpecPage() {
  const [specs, setSpecs] = useState([]);
  const [devices, setDevices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [showModal, setShowModal] = useState(false);
  const [editingSpec, setEditingSpec] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  // FETCH SPECS
  const fetchSpecs = async () => {
    setLoading(true);
    setError("");

    try {
      const response = await getSpecs();

      if (response.success) {
        setSpecs(response.data);
      } else {
        setError(
          response.message ||
          "Failed to retrieve specification data"
        );
      }
    } catch (err) {
      setError(
        err.response?.data?.message ||
        err.message ||
        "Failed to retrieve specification data"
      );
    } finally {
      setLoading(false);
    }
  };

  // FETCH DEVICES (untuk pilihan Device di form)
  const fetchDevices = async () => {
    try {
      const res = await getDevicesApi();
      const body = res && res.success !== undefined ? res : res?.data;
      if (body?.success) {
        setDevices(Array.isArray(body.data) ? body.data : []);
      }
    } catch {
      /* daftar device gagal diambil, form tetap bisa dibuka */
    }
  };

  useEffect(() => {
    fetchSpecs();
    fetchDevices();
  }, []);

  // SEARCH & FILTER
  const filteredSpecs = useMemo(() => {
    return specs
      .filter((spec) => {
        const keyword = search.toLowerCase().trim();

        const matchesSearch =
          String(spec.spec_id || "")
            .toLowerCase()
            .includes(keyword) ||

          String(spec.spec_name || "")
            .toLowerCase()
            .includes(keyword) ||

          String(spec.brand || "")
            .toLowerCase()
            .includes(keyword) ||

          String(spec.device_name || "")
            .toLowerCase()
            .includes(keyword) ||

          formatCode("DX-SPEC", spec.spec_id)
            .toLowerCase()
            .includes(keyword) ||

          formatCode("DX-DEV", spec.device_id)
            .toLowerCase()
            .includes(keyword);

        const matchesStatus =
          statusFilter === "all" ||
          String(spec.active_flag) === statusFilter;

        return matchesSearch && matchesStatus;
      })
      .sort((a, b) => {
        // Active ditampilkan terlebih dahulu
        const statusA = Number(a.active_flag) === 1 ? 0 : 1;
        const statusB = Number(b.active_flag) === 1 ? 0 : 1;

        if (statusA !== statusB) {
          return statusA - statusB;
        }

        // Urutkan berdasarkan Spec ID
        return String(a.spec_id || "").localeCompare(
          String(b.spec_id || ""),
          undefined,
          { numeric: true, sensitivity: "base" }
        );
      });
  }, [specs, search, statusFilter]);

  // OPEN ADD MODAL
  const handleAdd = () => {
    setEditingSpec(null);

    setForm(EMPTY_FORM);

    setError("");
    setShowModal(true);
  };

  // OPEN EDIT MODAL
  const handleEdit = (spec) => {
    setEditingSpec(spec);

    setForm({
      device_id: spec.device_id ? String(spec.device_id) : "",
      brand: spec.brand || "",
      spec_name: spec.spec_name || "",
      lifetime_year:
        spec.lifetime_year === null || spec.lifetime_year === undefined
          ? ""
          : String(spec.lifetime_year),
      order_point: Number(spec.order_point) || 0,
      order_qty: Number(spec.order_qty) || 0,
      active_flag: Number(spec.active_flag),
    });

    setError("");
    setShowModal(true);
  };

  // HANDLE FORM INPUT
  const handleChange = (e) => {
    const { name, value } = e.target;

    setForm((prev) => ({
      ...prev,
      [name]:
        name === "active_flag"
          ? Number(value)
          : value,
    }));
  };

  // SAVE SPEC
  const handleSubmit = async (e) => {
    e.preventDefault();

    const specName = form.spec_name.trim();
    const brand = form.brand.trim();
    const lifetimeYear = Number(form.lifetime_year);
    const orderPoint = Number(form.order_point);
    const orderQty = Number(form.order_qty);

    if (!form.device_id) {
      setError("A device must be selected");
      return;
    }

    if (!brand) {
      setError("Brand must be filled in");
      return;
    }

    if (!specName) {
      setError("The specification type/name must be filled in.");
      return;
    }

    if (!Number.isInteger(lifetimeYear) || lifetimeYear < 1 || lifetimeYear > 50) {
      setError("Lifetime must be entered as a value between 1 and 50 years.");
      return;
    }

    if (
      !Number.isInteger(orderPoint) || orderPoint < 0 ||
      !Number.isInteger(orderQty) || orderQty < 0
    ) {
      setError("OP and OQ must be whole numbers greater than or equal to 0.");
      return;
    }

    setSaving(true);
    setError("");

    try {
      const payload = {
        device_id: Number(form.device_id),
        brand,
        spec_name: specName,
        lifetime_year: lifetimeYear,
        order_point: orderPoint,
        order_qty: orderQty,
        active_flag: Number(form.active_flag),
      };

      if (editingSpec) {
        await updateSpec(
          editingSpec.spec_id,
          payload
        );
      } else {
        await createSpec(payload);
      }

      setShowModal(false);
      setEditingSpec(null);

      await fetchSpecs();
    } catch (err) {
      setError(
        err.response?.data?.message ||
        err.message ||
        "Failed to save specifications"
      );
    } finally {
      setSaving(false);
    }
  };

  // DELETE / DEACTIVATE SPEC
  const handleDelete = async (spec) => {
    const confirmed = window.confirm(
      `Nonaktifkan spesifikasi "${spec.spec_name}"?`
    );

    if (!confirmed) return;

    setError("");

    try {
      await deleteSpec(spec.spec_id);

      await fetchSpecs();
    } catch (err) {
      setError(
        err.response?.data?.message ||
        err.message ||
        "Gagal menonaktifkan spesifikasi"
      );
    }
  };

  // CLOSE MODAL
  const handleCloseModal = () => {
    if (saving) return;

    setShowModal(false);
    setEditingSpec(null);
    setError("");
  };

  // RENDER
  return (
    <div className="page-wrapper spec-page">
      <div className="page-container">

        {/* ERROR */}
        {error && !showModal && (
          <div className="alert alert-error spec-alert">
            {error}
          </div>
        )}

        {/* SPEC CARD */}
        <div className="card spec-table-card">

          {/* CARD HEADER */}
          <div className="card-header">
            <div>
              <h3 className="card-title">
                Specification List
              </h3>

              <p className="card-description">
                Device specifications, lifetime, OP/OQ, and actual stock from Asset Transactions.
              </p>
            </div>

            <div className="spec-total">
              <SlidersHorizontal size={16} />
              <span>
                {filteredSpecs.length} Specifications
              </span>
            </div>
          </div>

          {/* TOOLBAR */}
          <div className="spec-toolbar">

            {/* SEARCH */}
            <div className="spec-search">
              <Search
                size={18}
                className="spec-search-icon"/>

              <input
                type="text"
                className="form-control"
                placeholder="Search specification..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            {/* ACTIONS */}
            <div className="spec-toolbar-actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleAdd}>
                <Plus size={18} />
                Add Spec
              </button>

              <select
                className="form-control spec-status-filter"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="all">All Status</option>
                <option value="1">Active</option>
                <option value="0">Inactive</option>
              </select>
            </div>
          </div>

          {/* TABLE */}
          <div className="table-wrapper">
            <table className="table">
              <thead>
                <tr>
                  <th className="spec-id-column">
                    ID Spec
                  </th>

                  <th>ID Dev</th>
                  <th>Spec</th>
                  <th>Lifetime</th>
                  <th title="Order Point">OP</th>
                  <th title="Order Quantity">OQ</th>
                  <th>Stock</th>
                  <th>Status</th>

                  <th className="spec-action-column">
                    Action
                  </th>
                </tr>
              </thead>

              <tbody>
                {loading ? (
                  <tr>
                    <td
                      colSpan={9}
                      className="spec-table-message">
                      <div className="empty-state">
                        <p>Loading specifications...</p>
                      </div>
                    </td>
                  </tr>
                ) : filteredSpecs.length === 0 ? (
                  <tr>
                    <td
                      colSpan={9}
                      className="spec-table-message">
                      <div className="empty-state">
                        <SlidersHorizontal size={32} />

                        <p>
                          No specification data found
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredSpecs.map((spec) => {
                    const isActive =
                      Number(spec.active_flag) === 1;

                    return (
                      <tr key={spec.spec_id}>

                        {/* ID SPEC */}
                        <td>
                          <span className="spec-id">
                            {formatCode("DX-SPEC", spec.spec_id)}
                          </span>
                        </td>

                        {/* ID DEV */}
                        <td>
                          {spec.device_id ? (
                            <>
                              <span className="spec-code">{formatCode("DX-DEV", spec.device_id)}</span>
                              <span className="spec-sub">{spec.device_name}</span>
                            </>
                          ) : (
                            <span style={{ color: "var(--text-muted)" }}>Not yet regulated</span>
                          )}
                        </td>

                        {/* SPEC (merk + tipe) */}
                        <td>
                          <span className="spec-name">
                            {spec.spec_name}
                          </span>
                          {spec.brand && <span className="spec-sub">{spec.brand}</span>}
                        </td>

                        {/* LIFETIME */}
                        <td>
                          <span className="spec-lifetime">
                            {spec.lifetime_year ? `${spec.lifetime_year} tahun` : "-"}
                          </span>
                        </td>

                        {/* OP */}
                        <td>{Number(spec.order_point) || 0}</td>

                        {/* OQ */}
                        <td>{Number(spec.order_qty) || 0}</td>

                        {/* STOCK (otomatis) */}
                        <td>
                          <span
                            className={`spec-stock ${Number(spec.stock) <= Number(spec.order_point)
                                ? "spec-stock-low"
                                : "spec-stock-ok"
                              }`}
                            title={
                              Number(spec.stock) <= Number(spec.order_point)
                                ? `Stock below/same as OP, buy ${Number(spec.order_qty) || 0} unit`
                                : "Stock is secure"
                            }>
                            {Number(spec.stock) || 0}
                          </span>
                        </td>

                        {/* STATUS */}
                        <td>
                          <span
                            className={`spec-status-badge ${isActive
                                ? "spec-status-active"
                                : "spec-status-inactive"
                              }`}>
                            {isActive ? "Active" : "Inactive"}
                          </span>
                        </td>

                        {/* ACTION */}
                        <td>
                          <div className="table-actions">
                            <button
                              type="button"
                              className="btn-icon spec-action-edit"
                              onClick={() => handleEdit(spec)}
                              title="Edit">
                              <Pencil size={16} />
                            </button>

                            <button
                              type="button"
                              className="btn-icon spec-action-delete"
                              onClick={() => handleDelete(spec)}
                              title="Deactivate">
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

          {/* TABLE FOOTER */}
          <div className="spec-table-footer">
            <span>
              Showing {filteredSpecs.length} of {specs.length} specifications
            </span>
          </div>
        </div>

        {/* ADD / EDIT MODAL */}
        {showModal && (
          <div
            className="modal-overlay"
            onClick={handleCloseModal}>
            <div
              className="modal spec-modal"
              onClick={(e) => e.stopPropagation()}>

              {/* MODAL HEADER */}
              <div className="modal-header">
                <div>
                  <h2 className="modal-title">
                    {editingSpec
                      ? "Edit Spec"
                      : "Add Spec"}
                  </h2>

                  <p className="spec-modal-description">
                    {editingSpec
                      ? "Update the specification information."
                      : "Add a new device specification to the system."}
                  </p>
                </div>

                <button
                  type="button"
                  className="btn-icon"
                  onClick={handleCloseModal}
                  disabled={saving}
                  title="Close">
                  <X size={20} />
                </button>
              </div>

              {/* MODAL FORM */}
              <form onSubmit={handleSubmit}>
                <div className="modal-body">

                  {/* ERROR */}
                  {error && (
                    <div className="alert alert-error spec-modal-alert">
                      {error}
                    </div>
                  )}

                  {/* DEVICE */}
                  <div className="form-group">
                    <label htmlFor="device_id">
                      Device
                    </label>

                    <select
                      id="device_id"
                      name="device_id"
                      className="form-control"
                      value={form.device_id}
                      onChange={handleChange}
                      required>
                      <option value="">-- Select device --</option>
                      {devices.map((d) => (
                        <option key={d.device_id} value={String(d.device_id)}>
                          {d.device_name}
                          {Number(d.active_flag) === 1 ? "" : " (Inactive)"}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* BRAND */}
                  <div className="form-group">
                    <label htmlFor="brand">
                      Brand
                    </label>

                    <input
                      id="brand"
                      name="brand"
                      type="text"
                      className="form-control"
                      value={form.brand}
                      onChange={handleChange}
                      placeholder="Example: Beelink, Oumax, Lenovo, LG, Dahua, Hikvision"
                      maxLength={50}
                      list="brand-options"
                      required
                    />

                    <datalist id="brand-options">
                      {[...new Set(specs.map((sp) => sp.brand).filter(Boolean))].map((b) => (
                        <option key={b} value={b} />
                      ))}
                    </datalist>
                  </div>

                  {/* SPEC NAME */}
                  <div className="form-group">
                    <label htmlFor="spec_name">
                      Type / Spec
                    </label>

                    <input
                      id="spec_name"
                      name="spec_name"
                      type="text"
                      className="form-control"
                      value={form.spec_name}
                      onChange={handleChange}
                      placeholder="Example: T4 PRO 256GB, S12"
                      maxLength={100}
                      required
                    />
                  </div>

                  {/* LIFETIME (TAHUN) */}
                  <div className="form-group">
                    <label htmlFor="lifetime_year">
                      Lifetime (year)
                    </label>

                    <input
                      id="lifetime_year"
                      name="lifetime_year"
                      type="number"
                      min={1}
                      max={50}
                      className="form-control"
                      value={form.lifetime_year}
                      onChange={handleChange}
                      placeholder="Example: 6"
                      required
                    />
                  </div>

                  {/* OP & OQ */}
                  <div className="spec-form-row">
                    <div className="form-group">
                      <label htmlFor="order_point">
                        OP (Order Point)
                      </label>

                      <input
                        id="order_point"
                        name="order_point"
                        type="number"
                        min={0}
                        className="form-control"
                        value={form.order_point}
                        onChange={handleChange}
                        required
                      />
                    </div>

                    <div className="form-group">
                      <label htmlFor="order_qty">
                        OQ (Order Quantity)
                      </label>

                      <input
                        id="order_qty"
                        name="order_qty"
                        type="number"
                        min={0}
                        className="form-control"
                        value={form.order_qty}
                        onChange={handleChange}
                        required
                      />
                    </div>
                  </div>

                  {/* STOCK (hanya info) */}
                  <div className="form-group">
                    <label>Stock</label>
                    <input
                      type="text"
                      className="form-control spec-readonly"
                      value={
                        editingSpec
                          ? `${Number(editingSpec.stock) || 0} unit`
                          : "Automatically calculated from Asset Transactions"
                      }
                      readOnly
                      tabIndex={-1}
                    />
                    <span className="form-hint">
                      Cannot be edited: the quantity of assets with this spec that are available in the warehouse.
                    </span>
                  </div>

                  {/* STATUS */}
                  <div className="form-group">
                    <label htmlFor="active_flag">
                      Status
                    </label>

                    <select
                      id="active_flag"
                      name="active_flag"
                      className="form-control"
                      value={form.active_flag}
                      onChange={handleChange}>
                      <option value={1}>Active</option>
                      <option value={0}>Inactive</option>
                    </select>
                  </div>
                </div>

                {/* MODAL FOOTER */}
                <div className="modal-footer">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={handleCloseModal}
                    disabled={saving}>
                    Cancel
                  </button>

                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={saving}>
                    {saving
                      ? "Saving..."
                      : editingSpec
                        ? "Update"
                        : "Save"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}