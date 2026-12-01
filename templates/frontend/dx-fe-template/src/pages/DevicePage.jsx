import { useEffect, useMemo, useState } from "react";
import { Pencil, Plus, Search, X, Monitor} from "lucide-react";
import { getDevicesApi, createDeviceApi, updateDeviceApi} from "../api/deviceApi";

// DEVICE PAGE
const errMessage = (err, fallback) =>
  err.response?.data?.message || err.message || fallback;

// DX-DEV-001
const formatCode = (id) =>
  id ? `DX-DEV-${String(id).padStart(3, "0")}` : "-";

export default function DevicePage() {
  const [devices, setDevices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const [showModal, setShowModal] = useState(false);
  const [editingDevice, setEditingDevice] = useState(null);

  const [form, setForm] = useState({
    device_name: "",
    active_flag: 1,
  });

  const [saving, setSaving] = useState(false);

  // FETCH DEVICES
  const fetchDevices = async () => {
    setLoading(true);
    setError("");

    try {
      const res = await getDevicesApi();
      const body = res && res.success !== undefined ? res : res?.data;

      if (body?.success) {
        setDevices(Array.isArray(body.data) ? body.data : []);
      } else {
        setError(body?.message || "Gagal mengambil data device");
      }
    } catch (err) {
      setError(errMessage(err, "Gagal mengambil data device"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDevices();
  }, []);

  // SEARCH & FILTER
  const filteredDevices = useMemo(() => {
    const keyword = search.toLowerCase().trim();

    return devices
      .filter((device) => {
        const deviceName = String(device.device_name || "")
          .trim()
          .toLowerCase();

        const deviceId = String(device.device_id || "")
          .trim()
          .toLowerCase();

        const status = Number(device.active_flag);

        const matchSearch =
          deviceName.includes(keyword) ||
          deviceId.includes(keyword);

        const matchStatus =
          statusFilter === "all" ||
          (statusFilter === "active" && status === 1) ||
          (statusFilter === "inactive" && status === 0);

        return matchSearch && matchStatus;
      })
      .sort((a, b) => {
        // Active ditampilkan terlebih dahulu
        const statusA = Number(a.active_flag) === 1 ? 0 : 1;
        const statusB = Number(b.active_flag) === 1 ? 0 : 1;

        if (statusA !== statusB) {
          return statusA - statusB;
        }

        // Urutkan berdasarkan Device ID
        return String(a.device_id || "").localeCompare(
          String(b.device_id || ""),
          undefined,
          { numeric: true, sensitivity: "base" }
        );
      });
  }, [devices, search, statusFilter]);

  // OPEN ADD MODAL
  const handleAdd = () => {
    setError("");
    setEditingDevice(null);
    setForm({
      device_name: "",
      active_flag: 1,
    });
    setShowModal(true);
  };

  // OPEN EDIT MODAL
  const handleEdit = (device) => {
    setError("");
    setEditingDevice(device);

    setForm({
      device_name: device.device_name || "",
      active_flag: Number(device.active_flag),
    });
    setShowModal(true);
  };

  // HANDLE FORM INPUT
  const handleChange = (e) => {
    const { name, value } = e.target;

    setForm((prev) => ({
      ...prev,
      [name]: name === "active_flag" ? Number(value) : value,
    }));
  };

  // SAVE DEVICE
  const handleSubmit = async (e) => {
    e.preventDefault();

    const deviceName = form.device_name.trim();

    if (!deviceName) {
      setError("Nama device wajib diisi");
      return;
    }

    setSaving(true);
    setError("");

    try {
      const payload = {
        device_name: deviceName,
        active_flag: Number(form.active_flag),
      };

      if (editingDevice) {
        await updateDeviceApi(editingDevice.device_id, payload);
      } else {
        await createDeviceApi(payload);
      }
      setShowModal(false);
      setEditingDevice(null);

      await fetchDevices();
    } catch (err) {
      setError(errMessage(err, "Gagal menyimpan device"));
    } finally {
      setSaving(false);
    }
  };

  // CLOSE MODAL
  const handleCloseModal = () => {
    if (saving) return;
    setShowModal(false);
    setEditingDevice(null);
    setError("");
  };

  // RENDER PAGE
  return (
    <div className="page-wrapper device-page">
      <div className="page-container">

        {/* ERROR */}
        {error && !showModal && (
          <div className="alert alert-error device-alert">
            {error}
          </div>
        )}

        {/* DEVICE CARD */}
        <div className="card device-table-card">

          {/* CARD HEADER */}
          <div className="card-header">
            <div>
              <h3 className="card-title">
                Device List
              </h3>

              <p className="card-description">
                Manage asset devices.
              </p>
            </div>

            <div className="device-total">
              <Monitor size={16} />
              <span>
                {filteredDevices.length} Devices
              </span>
            </div>
          </div>

          {/* TOOLBAR */}
          <div className="device-toolbar">

            {/* SEARCH */}
            <div className="device-search">
              <Search
                size={18}
                className="device-search-icon"/>

              <input
                type="text"
                className="form-control"
                placeholder="Search device..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}/>
            </div>

            {/* ACTIONS */}
            <div className="device-toolbar-actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleAdd}>
                <Plus size={18} />
                Add Device
              </button>

              <select
                className="form-control device-status-filter"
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
                  <th className="device-id-column">
                    ID Device
                  </th>

                  <th>
                    Device Name
                  </th>

                  <th>
                    Status
                  </th>

                  <th className="device-action-column">
                    Action
                  </th>
                </tr>
              </thead>

              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={4} className="device-table-message">
                      <div className="empty-state">
                        <p>Loading devices...</p>
                      </div>
                    </td>
                  </tr>
                ) : filteredDevices.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="device-table-message">
                      <div className="empty-state">
                        <Monitor size={32} />
                        <p>No device data found</p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredDevices.map((device) => {
                    const isActive =
                      Number(device.active_flag) === 1;

                    return (
                      <tr key={device.device_id}>

                        {/* ID DEVICE */}
                        <td>
                          <span className="device-id">
                            {formatCode(device.device_id)}
                          </span>
                        </td>

                        {/* DEVICE NAME */}
                        <td>
                          <span className="device-name">
                            {device.device_name}
                          </span>
                        </td>

                        {/* STATUS */}
                        <td>
                          <span
                            className={`device-status-badge ${isActive
                              ? "device-status-active"
                              : "device-status-inactive"
                              }`}>
                            {isActive ? "Active" : "Inactive"}
                          </span>
                        </td>

                        {/* ACTION */}
                        <td>
                          <div className="table-actions">
                            <button
                              type="button"
                              className="btn-icon device-action-edit"
                              onClick={() => handleEdit(device)}
                              title="Edit">
                              <Pencil size={16} />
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
          <div className="device-table-footer">
            <span>
              Showing {filteredDevices.length} of {devices.length} devices
            </span>
          </div>
        </div>

        {/* ADD / EDIT MODAL */}
        {showModal && (
          <div
            className="modal-overlay"
            onClick={handleCloseModal}>
            <div
              className="modal device-modal"
              onClick={(e) => e.stopPropagation()}>

              {/* MODAL HEADER */}
              <div className="modal-header">
                <div>
                  <h2 className="modal-title">
                    {editingDevice ? "Edit Device" : "Add Device"}
                  </h2>

                  <p className="device-modal-description">
                    {editingDevice
                      ? "Update the device information."
                      : "Add a new device to the system."}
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
                    <div className="alert alert-error device-modal-alert">
                      {error}
                    </div>
                  )}

                  {/* DEVICE NAME */}
                  <div className="form-group">
                    <label htmlFor="device_name">
                      Device Name
                    </label>

                    <input
                      id="device_name"
                      name="device_name"
                      type="text"
                      className="form-control"
                      value={form.device_name}
                      onChange={handleChange}
                      placeholder="Enter device name"
                      maxLength={100}
                      required
                    />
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
                      : editingDevice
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