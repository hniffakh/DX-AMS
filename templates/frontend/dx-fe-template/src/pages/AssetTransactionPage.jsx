import { useEffect, useMemo, useRef, useState } from "react";
import { Search, X, Boxes, LogOut, LogIn, QrCode, ScanLine, Camera, Printer, Pencil, Plus } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { Html5Qrcode } from "html5-qrcode";
import { getAssetsApi, getAssetTransactionOptionsApi, createAssetTransactionApi, updateAssetDetailApi, createAssetsManualApi} from "../api/AssetTransactionApi.js";

const norm = (v) => String(v || "").trim().toLowerCase();

const STATUS = {
  available: { label: "Available", cls: "rr-status-approved" },
  "in use": { label: "In Use", cls: "rr-status-pending" },
  rusak: { label: "Rusak", cls: "rr-status-rejected" },
  scrap: { label: "Scrap", cls: "rr-status-cancelled" },
  repair: { label: "Repair", cls: "rr-status-progress" },
};

// Nama merk + tipe, contoh "Beelink T4 Pro"
const specLabel = (item) =>
  [item?.brand, item?.spec_name].filter(Boolean).join(" ").trim();

// Kolom detail aset (sesuai papan tulis)
const DETAIL_FIELDS = [
  { key: "serial_number", label: "Serial Number (SN)", max: 100, placeholder: "SN supplied by the vendor" },
  { key: "fu_code", label: "FU Code", max: 50, placeholder: "Code from the PE division supervisor" },
  { key: "helpdesk_no", label: "Helpdesk No", max: 50 },
  { key: "surat_jalan_no", label: "Travel document", max: 50 },
  { key: "po_no", label: "PO (Purchase Order)", max: 50 },
  { key: "pr_no", label: "PR (Purchase Request)", max: 50 },
  { key: "rfi_no", label: "RFI", max: 50 },
];

// TEKS QR
// Membuat teks QR untuk satu aset (satu baris, aman untuk scanner USB)
const buildQrText = (asset) =>
  [
    "DX AMS",
    `Asset ID: ${asset.asset_id}`,
    asset.device_name ? `Device: ${asset.device_name}` : null,
    specLabel(asset) ? `Merk: ${specLabel(asset)}` : null,
    asset.serial_number ? `SN: ${asset.serial_number}` : null,
    asset.registration_date ? `Registrasi: ${String(asset.registration_date).slice(0, 10)}` : null,
  ]
    .filter(Boolean)
    .join(" | ");

// Mengambil Asset ID dari hasil scan.
const parseQrText = (raw) => {
  const text = String(raw || "").trim();
  const match = text.match(/asset\s*id\s*[:=]\s*([^|\s]+)/i);
  return match ? match[1].trim() : text;
};

// Status = kondisi fisik aset (sesuai papan tulis): ○ OK / △ NG (rusak)
const stsInfo = (status) => {
  const s = norm(status);
  if (s === "rusak" || s === "scrap" || s === "repair") {
    return { symbol: "△", label: "NG", cls: "tx-sts-ng" };
  }
  return { symbol: "○", label: "OK", cls: "tx-sts-ok" };
};

// Jenis transaksi yang tersedia untuk sebuah aset: "OUT", "IN", atau null
const txnTypeFor = (asset) => {
  const s = norm(asset?.current_status);
  if (s === "available") return "OUT";
  if (s === "in use") return "IN";
  if (s === "scrap" || s === "rusak" || Number(asset?.scrap_flag) === 1) {
    return asset?.line_code ? "IN" : "OUT"; // aset scrap / rusak (NG) tetap bisa dipindah
  }
  return null;
};

const statusInfo = (s) => STATUS[norm(s)] || { label: s || "-", cls: "rr-status-cancelled" };

const errMessage = (err, fallback) =>
  err.response?.data?.message || err.message || fallback;

// CETAK LABEL QR (membuka jendela print)
const printLabels = (labelsHtml) => {
  const w = window.open("", "_blank", "width=900,height=650");
  if (!w) return false;

  w.document.write(`<!DOCTYPE html>
<html>
<head>
  <title>Label QR Aset</title>
  <style>
    body { font-family: sans-serif; margin: 16px; }
    .qrl-grid { display: flex; flex-wrap: wrap; gap: 12px; }
    .qrl-label { width: 180px; padding: 10px; border: 1px dashed #999; text-align: center; page-break-inside: avoid; }
    .qrl-label svg { width: 140px; height: 140px; }
    .qrl-id { margin-top: 6px; font-size: 13px; font-weight: 700; }
    .qrl-dev { font-size: 11px; color: #555; }
  </style>
</head>
<body>
  <div class="qrl-grid">${labelsHtml}</div>
</body>
</html>`);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 300);
  return true;
};

const QrLabel = ({ asset }) => (
  <div className="qrl-label">
    <QRCodeSVG value={buildQrText(asset)} size={140} level="M" includeMargin />
    <div className="qrl-id">{asset.asset_id}</div>
    <div className="qrl-dev">
      {[asset.device_name, specLabel(asset)].filter(Boolean).join(" - ")}
    </div>
  </div>
);

// SCAN PAKAI KAMERA
function CameraScanner({ onResult, onClose }) {
  const [elementId] = useState(() => `qr-reader-${Math.random().toString(36).slice(2)}`);
  const [camError, setCamError] = useState("");
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;

  useEffect(() => {
    const scanner = new Html5Qrcode(elementId);
    let finished = false;

    const stop = async () => {
      try {
        await scanner.stop();
      } catch {
        /* kamera belum / sudah berhenti */
      }
      try {
        scanner.clear();
      } catch {
        /* abaikan */
      }
    };

    const started = scanner
      .start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        (text) => {
          if (finished) return;
          finished = true;
          stop().then(() => onResultRef.current(text));
        },
        () => {
          /* belum ada QR terbaca, abaikan */
        }
      )
      .catch((err) => {
        setCamError(
          `The camera cannot be opened. Ensure that camera permissions have been granted.. (${err?.message || err})`
        );
      });

    return () => {
      finished = true;
      started.then(stop);
    };
  }, [elementId]);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal rr-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 className="modal-title">Scan QR with Camera</h2>
            <p className="rr-modal-description">Point the camera at the asset's QR label.</p>
          </div>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Close modal">
            <X size={18} />
          </button>
        </div>
        <div className="modal-body">
          {camError && <div className="alert alert-error">{camError}</div>}
          <div id={elementId} className="tx-camera" />
        </div>
      </div>
    </div>
  );
}

// PAGE
export default function AssetTransactionPage() {
  const isAdmin = norm(sessionStorage.getItem("role")) === "admin";
  const [assets, setAssets] = useState([]);
  const [lines, setLines] = useState([]);
  const [specs, setSpecs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [brandFilter, setBrandFilter] = useState("all");
  const [stsFilter, setStsFilter] = useState("all");
  const [scanValue, setScanValue] = useState("");
  const [showCamera, setShowCamera] = useState(false);
  const scanInputRef = useRef(null);
  const [qrAsset, setQrAsset] = useState(null);
  const qrPreviewRef = useRef(null);
  const [bulkPrint, setBulkPrint] = useState(false);
  const bulkRef = useRef(null);
  const [detailAsset, setDetailAsset] = useState(null);
  const [detailForm, setDetailForm] = useState({});

  // Tambah aset manual (barang datang dari supplier)
  const [devices, setDevices] = useState([]);
  const [addOpen, setAddOpen] = useState(false);
  const [addForm, setAddForm] = useState({});
  const [snInput, setSnInput] = useState("");
  const [txn, setTxn] = useState(null); // { asset, type: "OUT" | "IN" }
  const [form, setForm] = useState({ line_code: "", condition: "OK", remarks: "" });
  const [modalError, setModalError] = useState("");
  const [saving, setSaving] = useState(false);
  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await getAssetsApi();
      if (res.success) setAssets(res.data || []);
      else setError(res.message || "Gagal mengambil data aset");
    } catch (err) {
      setError(errMessage(err, "Gagal mengambil data aset"));
    } finally {
      setLoading(false);
    }
  };

  const loadOptions = async () => {
    try {
      const res = await getAssetTransactionOptionsApi();
      if (res.success) {
        setLines(res.data?.lines || []);
        setSpecs(res.data?.specs || []);
        setDevices(res.data?.devices || []);
      }
    } catch (err) {
      setError(errMessage(err, "Gagal mengambil daftar line"));
    }
  };

  useEffect(() => {
    load();
    loadOptions();
  }, []);

  const summary = useMemo(() => {
    const count = (s) => assets.filter((a) => norm(a.current_status) === s).length;
    return {
      all: assets.length,
      available: count("available"),
      inUse: count("in use"),
      rusak: count("rusak"),
      scrap: count("scrap"),
      repair: assets.filter((a) => Number(a.repair_flag) === 1).length,
      ok: assets.filter((a) => stsInfo(a.current_status).label === "OK").length,
      ng: assets.filter((a) => stsInfo(a.current_status).label === "NG").length,
    };
  }, [assets]);

  const brands = useMemo(
    () =>
      [...new Set(assets.map((a) => a.brand).filter(Boolean))].sort(
        (a, b) => a.localeCompare(b)
      ),
    [assets]
  );


  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assets.filter((a) => {
      if (statusFilter === "repair") {
        if (Number(a.repair_flag) !== 1) return false;
      } else if (statusFilter !== "all" && norm(a.current_status) !== statusFilter) {
        return false;
      }
      if (stsFilter !== "all" && stsInfo(a.current_status).label !== stsFilter) return false;
      if (brandFilter === "none" && a.brand) return false;
      if (brandFilter !== "all" && brandFilter !== "none" && a.brand !== brandFilter) return false;
      if (!q) return true;
      return [
        a.asset_id, a.device_name, a.current_status, a.line_name, a.line_code,
        a.brand, a.spec_name, a.serial_number, a.fu_code, a.helpdesk_no,
        a.surat_jalan_no, a.po_no, a.pr_no, a.rfi_no, a.remarks,
      ].some((v) => String(v || "").toLowerCase().includes(q));
    });
  }, [assets, search, statusFilter, brandFilter, stsFilter]);

  const flash = (msg) => {
    setNotice(msg);
    setTimeout(() => setNotice(""), 4000);
  };

  const focusScan = () => {
    setTimeout(() => scanInputRef.current?.focus(), 50);
  };

  // ---------- TAMBAH ASET MANUAL ----------
  const ADD_EMPTY = {
    device_id: "",
    spec_id: "",
    quantity: 1,
    serials: [],
    registration_date: "",
    fu_code: "",
    helpdesk_no: "",
    surat_jalan_no: "",
    po_no: "",
    pr_no: "",
    rfi_no: "",
    remarks: "",
  };

  const openAdd = () => {
    setAddForm(ADD_EMPTY);
    setSnInput("");
    setModalError("");
    setAddOpen(true);
  };

  const closeAdd = () => {
    if (saving) return;
    setAddOpen(false);
    setModalError("");
    focusScan();
  };

  // SN dari scanner USB: scanner mengetik SN lalu Enter -> SN masuk daftar
  const addSerial = (raw) => {
    const sn = String(raw || "").trim();
    setSnInput("");
    if (!sn) return;
    if (addForm.serials.some((x) => norm(x) === norm(sn))) {
      setModalError(`SN "${sn}" already on the list.`);
      return;
    }
    if (assets.some((a) => norm(a.serial_number) === norm(sn))) {
      setModalError(`SN "${sn}" already registered under another asset.`);
      return;
    }
    setModalError("");
    setAddForm((f) => ({ ...f, serials: [...f.serials, sn] }));
  };

  const removeSerial = (sn) =>
    setAddForm((f) => ({ ...f, serials: f.serials.filter((x) => x !== sn) }));

  const handleSaveAdd = async (e) => {
    e.preventDefault();
    if (!addForm.device_id) {
      setModalError("A device must be selected");
      return;
    }
    const qty = addForm.serials.length || Number(addForm.quantity);
    if (!Number.isInteger(qty) || qty < 1 || qty > 100) {
      setModalError("The number of units must be between 1 and 100.");
      return;
    }

    setSaving(true);
    setModalError("");
    try {
      const payload = {
        device_id: Number(addForm.device_id),
        spec_id: addForm.spec_id ? Number(addForm.spec_id) : null,
        quantity: qty,
        serial_numbers: addForm.serials,
        registration_date: addForm.registration_date || null,
      };
      ["fu_code", "helpdesk_no", "surat_jalan_no", "po_no", "pr_no", "rfi_no", "remarks"].forEach((k) => {
        payload[k] = String(addForm[k] || "").trim() || null;
      });

      const res = await createAssetsManualApi(payload);
      const ids = res.data?.asset_ids || [];
      setAddOpen(false);
      flash(
        `${ids.length} New assets have arrived at the warehouse` +
        (ids.length ? `: ${ids[0]}${ids.length > 1 ? ` s/d ${ids[ids.length - 1]}` : ""}` : "") +
        ". OPOQ stock also increases."
      );
      await load();
      focusScan();
    } catch (err) {
      setModalError(errMessage(err, "Failed to add asset"));
    } finally {
      setSaving(false);
    }
  };

  // Pilihan merk/tipe sesuai device yang dipilih di form Tambah Aset
  const addSpecOptions = addForm.device_id
    ? specs.filter((sp) => !sp.device_id || Number(sp.device_id) === Number(addForm.device_id))
    : [];

  // ---------- TRANSAKSI ----------
  const openTxn = (asset, type) => {
    setTxn({ asset, type });
    setForm({ line_code: "", condition: "OK", remarks: "" });
    setModalError("");
  };

  const closeTxn = () => {
    if (saving) return;
    setTxn(null);
    setModalError("");
    focusScan();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const { asset, type } = txn;
    if (type === "OUT" && !form.line_code) {
      setModalError("A destination line must be selected");
      return;
    }

    setSaving(true);
    setModalError("");

    try {
      const res = await createAssetTransactionApi({
        asset_id: asset.asset_id,
        trans_type: type,
        line_code: type === "OUT" ? form.line_code : null,
        condition: type === "IN" ? (txnIsScrap ? "NG" : form.condition) : null,
        remarks: form.remarks.trim() || null,
      });
      setTxn(null);
      flash(`${type} ${asset.asset_id} Successfully recorded. Current status: ${res.data?.new_status}.`);
      await load();
      focusScan();
    } catch (err) {
      setModalError(errMessage(err, "Failed to record transaction"));
    } finally {
      setSaving(false);
    }
  };

  // ---------- DETAIL ASET ----------
  const openDetail = (asset) => {
    const f = {
      spec_id: asset.spec_id ? String(asset.spec_id) : "",
      remarks: asset.remarks || "",
      scrap_flag: Number(asset.scrap_flag) === 1,
      scrap_date: asset.scrap_date || "",
      scrap_reason: asset.scrap_reason || "",
      line_code: asset.line_code || "",
      repair_flag: Number(asset.repair_flag) === 1,
      repair_date: asset.repair_date || "",
      repair_note: asset.repair_note || "",
      condition_sts: stsInfo(asset.current_status).label,
    };
    DETAIL_FIELDS.forEach((d) => {
      f[d.key] = asset[d.key] || "";
    });
    setDetailForm(f);
    setDetailAsset(asset);
    setModalError("");
  };

  const closeDetail = () => {
    if (saving) return;
    setDetailAsset(null);
    setModalError("");
  };

  const handleSaveDetail = async (e) => {
    e.preventDefault();
    setSaving(true);
    setModalError("");
    try {
      const payload = { spec_id: detailForm.spec_id ? Number(detailForm.spec_id) : null };
      [...DETAIL_FIELDS.map((d) => d.key), "remarks"].forEach((k) => {
        payload[k] = String(detailForm[k] || "").trim() || null;
      });
      if (lineEditable) {
        payload.line_code = detailForm.line_code || null;
      }
      payload.repair_flag = detailForm.repair_flag ? 1 : 0;
      payload.repair_date = detailForm.repair_flag ? detailForm.repair_date || null : null;
      payload.repair_note = detailForm.repair_flag
        ? String(detailForm.repair_note || "").trim() || null
        : null;
      payload.condition_sts = detailForm.scrap_flag ? "NG" : detailForm.condition_sts || "OK";
      payload.scrap_flag = detailForm.scrap_flag ? 1 : 0;
      payload.scrap_date = detailForm.scrap_flag ? detailForm.scrap_date || null : null;
      payload.scrap_reason = detailForm.scrap_flag
        ? String(detailForm.scrap_reason || "").trim() || null
        : null;

      await updateAssetDetailApi(detailAsset.asset_id, payload);

      setDetailAsset(null);
      flash(`Detail aset ${detailAsset.asset_id} successfully saved.`);
      await load();
    } catch (err) {
      setModalError(errMessage(err, "Failed to save asset details"));
    } finally {
      setSaving(false);
    }
  };

  // Status aset setelah disimpan (memperhitungkan centang Scrap)
  const detailEffStatus = !detailAsset
    ? ""
    : detailForm.scrap_flag
      ? "scrap"
      : Number(detailAsset.scrap_flag) === 1
        ? detailForm.condition_sts === "NG" ? "rusak" : "available"
        : (() => {
          // perhitungan perubahan status OK / NG
          const cur = norm(detailAsset.current_status);
          if (detailForm.condition_sts === "NG" && (cur === "available" || cur === "in use")) return "rusak";
          if (detailForm.condition_sts === "OK" && cur === "rusak") {
            return detailForm.line_code ? "in use" : "available";
          }
          return cur;
        })();

  // Line / lokasi bisa diedit untuk aset In Use (pindah line) dan Scrap
  const lineEditable =
    detailEffStatus === "in use" ||
    detailEffStatus === "scrap" ||
    detailEffStatus === "repair" ||
    detailEffStatus === "rusak" ||
    // aset Rusak di line yang diubah ke OK tetap boleh atur line
    (norm(detailAsset?.current_status) === "rusak" && Number(detailAsset?.scrap_flag) !== 1);

  // Pilihan merk/tipe sesuai device aset
  const specOptions = detailAsset
    ? specs.filter(
      (sp) =>
        !sp.device_id ||
        !detailAsset.device_id ||
        Number(sp.device_id) === Number(detailAsset.device_id)
    )
    : [];

  // ---------- SCAN QR ----------
  const handleScan = (raw) => {
    const code = parseQrText(raw);
    setScanValue("");
    if (!code) return;

    const asset =
      assets.find((a) => norm(a.asset_id) === norm(code)) ||
      // cadangan: cari Asset ID yang tercantum di dalam teks hasil scan
      assets.find((a) => norm(raw).includes(norm(a.asset_id)));
    if (!asset) {
      setError(`Asset with code "${code}" not found.`);
      focusScan();
      return;
    }

    setError("");

    if (!isAdmin) {
      setStatusFilter("all");
      setSearch(asset.asset_id);
      return;
    }

    const t = txnTypeFor(asset);
    if (t) {
      openTxn(asset, t);
    } else {
      setStatusFilter("all");
      setSearch(asset.asset_id);
      setError(`Aset ${asset.asset_id} having the status of "${asset.current_status}" so that it cannot be transacted.`);
    }
  };

  const handleCameraResult = (text) => {
    setShowCamera(false);
    handleScan(text);
  };

  // ---------- CETAK QR ----------
  const handlePrintOne = () => {
    if (!qrPreviewRef.current) return;
    if (!printLabels(qrPreviewRef.current.innerHTML)) {
      setError("The print window was blocked by the browser. Please allow pop-ups for this page.");
    }
  };

  useEffect(() => {
    if (!bulkPrint || !bulkRef.current) return;
    if (!printLabels(bulkRef.current.innerHTML)) {
      setError("The print window was blocked by the browser. Please allow pop-ups for this page.");
    }
    setBulkPrint(false);
  }, [bulkPrint]);

  const colCount = isAdmin ? 16 : 15;

  // Transaksi repair: OUT aset Rusak (kirim ke repair) / IN aset Repair (kembali dari repair)
  const txnStatus = txn ? norm(txn.asset.current_status) : "";
  const txnIsBroken = !!txn && txnStatus === "broken" && Number(txn.asset.scrap_flag) !== 1;

  // Transaksi yang sedang dibuka untuk aset scrap?
  const txnIsScrap =
    !!txn &&
    (norm(txn.asset.current_status) === "scrap" || Number(txn.asset.scrap_flag) === 1);

  // Teks sel kosong
  const dash = <span className="rr-muted">-</span>;
  const cell = (v) => (v ? v : dash);

  return (
    <div className="page-wrapper rr-page">
      <div className="page-container">
        {error && <div className="alert alert-error rr-alert">{error}</div>}
        {notice && <div className="alert alert-success rr-alert">{notice}</div>}

        {/* RINGKASAN */}
        <div className="rr-stats">
          <div className="card rr-stat">
            <span className="rr-stat-label">Total Assets</span>
            <span className="rr-stat-value">{summary.all}</span>
          </div>
          <div className="card rr-stat">
            <span className="rr-stat-label">Available (in warehouse)</span>
            <span className="rr-stat-value rr-text-approved">{summary.available}</span>
          </div>
          <div className="card rr-stat">
            <span className="rr-stat-label">In Use (in line)</span>
            <span className="rr-stat-value rr-text-pending">{summary.inUse}</span>
          </div>
          <div className="card rr-stat">
            <span className="rr-stat-label">NG (Broken / Scrap) / Repair</span>
            <span className="rr-stat-value rr-text-rejected">
              {summary.ng}
              <span className="tx-stat-sub"> / {summary.repair} repair</span>
            </span>
          </div>
        </div>

        {/* SCAN QR */}
        <section className="card tx-scan-card">
          <div className="tx-scan-row">
            <div className="tx-scan-input">
              <ScanLine size={20} className="tx-scan-icon" />
              <input
                ref={scanInputRef}
                type="text"
                className="form-control"
                placeholder="Scan the asset QR code here (using a USB scanner) or enter the Asset ID and press Enter."
                value={scanValue}
                onChange={(e) => setScanValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleScan(scanValue);
                  }
                }}
                autoFocus
              />
            </div>
            <button type="button" className="btn btn-secondary" onClick={() => setShowCamera(true)}>
              <Camera size={18} />
              Scan using the camera
            </button>
          </div>
          <p className="tx-scan-hint">
            {isAdmin
              ? "Once the QR code is scanned, the OUT form (for 'Available' assets) or the IN form (for 'In Use' assets) opens automatically."
              : "Once the QR code is scanned, the asset data is immediately displayed in the table."}
          </p>
        </section>

        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Transaction Aset</h2>
              <p className="card-description">
                {isAdmin
                  ? "Record assets leaving (OUT) the line and assets returning (IN), along with their condition.."
                  : "Monitor the status of each asset."}
              </p>
            </div>
            <div className="rr-total">
              <Boxes size={16} />
              <span>{filtered.length} Asset</span>
            </div>
          </div>

          <div className="rr-toolbar">
            <div className="rr-search">
              <Search size={18} className="rr-search-icon" />
              <input
                type="text"
                className="form-control"
                placeholder="Search asset ID, merk, SN, PO, line..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="rr-toolbar-actions">
              {isAdmin && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={openAdd}
                  title="Add new assets coming from suppliers"
                >
                  <Plus size={18} />
                  Add Asset
                </button>
              )}
              {isAdmin && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setBulkPrint(true)}
                  disabled={filtered.length === 0}
                  title="Print QR labels for all currently displayed assets"
                >
                  <Printer size={18} />
                  Print QR ({filtered.length})
                </button>
              )}
              <select
                className="form-control rr-filter"
                value={stsFilter}
                onChange={(e) => setStsFilter(e.target.value)}
              >
                <option value="all">All Status</option>
                <option value="OK">○ OK ({summary.ok})</option>
                <option value="NG">△ NG ({summary.ng})</option>
              </select>
              <select
                className="form-control rr-filter"
                value={brandFilter}
                onChange={(e) => setBrandFilter(e.target.value)}
              >
                <option value="all">All Brand</option>
                {brands.map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
                <option value="none">Brand not yet set</option>
              </select>
              <select
                className="form-control rr-filter"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="all">All ({summary.all})</option>
                <option value="available">Available ({summary.available})</option>
                <option value="in use">In Use ({summary.inUse})</option>
                <option value="rusak">Broken ({summary.rusak})</option>
                <option value="repair">Repair ({summary.repair})</option>
                <option value="scrap">Scrap ({summary.scrap})</option>
              </select>
            </div>
          </div>

          <div className="table-wrapper">
            <table className="table">
              <thead>
                <tr>
                  <th>No</th>
                  <th>ID</th>
                  <th>Date</th>
                  <th>Spec Code</th>
                  <th>Line</th>
                  <th>Scrap</th>
                  <th>SN</th>
                  <th>FU</th>
                  <th>Helpdesk No</th>
                  <th>Travel document</th>
                  <th>PO</th>
                  <th>PR</th>
                  <th>RFI</th>
                  <th>Status</th>
                  <th>Remark</th>
                  {isAdmin && <th>Action</th>}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={colCount} className="rr-table-message">Loading asset...</td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={colCount} className="rr-table-message">
                      <div className="empty-state">
                        <Boxes size={32} />
                        <h3>No asset data</h3>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filtered.map((a, index) => {
                    const s = norm(a.current_status);

                    return (
                      <tr key={a.asset_id} className="tx-row">
                        <td><span className="rr-no">{index + 1}</span></td>

                        {/* ID */}
                        <td><span className="rr-name">{a.asset_id}</span></td>

                        {/* DATE */}
                        <td>{cell(a.registration_date ? String(a.registration_date).slice(0, 10) : "")}</td>

                        {/* SPEC CODE */}
                        <td>
                          {specLabel(a) || <span className="rr-muted">Not yet regulated</span>}
                          {a.device_name && <div className="rr-sub">{a.device_name}</div>}
                        </td>

                        {/* LINE */}
                        <td>
                          {a.line_code
                            ? `${a.line_name || a.line_code}`
                            : <span className="rr-muted">Warehouse</span>}
                        </td>

                        {/* SCRAP */}
                        <td>
                          {Number(a.scrap_flag) === 1 ? (
                            <>
                              <span className="tx-sts tx-sts-ng">Scrap</span>
                              {a.scrap_date && <div className="rr-sub">{a.scrap_date}</div>}
                            </>
                          ) : (
                            dash
                          )}
                        </td>

                        {/* SN, FU, HELPDESK, SURAT JALAN, PO, PR, RFI */}
                        <td>{cell(a.serial_number)}</td>
                        <td>{cell(a.fu_code)}</td>
                        <td>{cell(a.helpdesk_no)}</td>
                        <td>{cell(a.surat_jalan_no)}</td>
                        <td>{cell(a.po_no)}</td>
                        <td>{cell(a.pr_no)}</td>
                        <td>{cell(a.rfi_no)}</td>

                        {/* Status */}
                        <td>
                          {(() => {
                            const sts = stsInfo(a.current_status);
                            return (
                              <span className={`tx-sts ${sts.cls}`} title={sts.label === "OK" ? "OK" : "NG (broken)"}>
                                <span className="tx-sts-symbol">{sts.symbol}</span>
                                {sts.label}
                              </span>
                            );
                          })()}
                          {s === "rusak" && <div className="rr-sub">Broken</div>}
                          {Number(a.repair_flag) === 1 && (
                            <div className="rr-sub tx-repair-sub">
                              Repair{a.repair_date ? `: ${a.repair_date}` : ""}
                            </div>
                          )}
                        </td>

                        {/* REMARK */}
                        <td className="tx-remark">{cell(a.remarks)}</td>

                        {isAdmin && (
                          <td>
                            <div className="table-actions">
                              <button
                                type="button"
                                className="btn-icon"
                                onClick={() => openDetail(a)}
                                title="Detail asset (brand, SN, PO, PR, dll)"
                                aria-label="Edit detail aset"
                              >
                                <Pencil size={16} />
                              </button>
                              <button
                                type="button"
                                className="btn-icon"
                                onClick={() => setQrAsset(a)}
                                title="View / print QR"
                                aria-label="View QR"
                              >
                                <QrCode size={16} />
                              </button>
                              {txnTypeFor(a) === "OUT" ? (
                                <button type="button" className="btn btn-sm btn-primary" onClick={() => openTxn(a, "OUT")}>
                                  <LogOut size={14} />
                                  OUT
                                </button>
                              ) : txnTypeFor(a) === "IN" ? (
                                <button type="button" className="btn btn-sm btn-success" onClick={() => openTxn(a, "IN")}>
                                  <LogIn size={14} />
                                  IN
                                </button>
                              ) : null}
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="rr-table-footer">
            <span>Showing {filtered.length} of {assets.length} asset</span>
          </div>
        </section>
      </div>

      {/* LABEL QR TERSEMBUNYI UNTUK CETAK MASSAL */}
      {bulkPrint && (
        <div ref={bulkRef} className="tx-hidden">
          {filtered.map((a) => (
            <QrLabel key={a.asset_id} asset={a} />
          ))}
        </div>
      )}

      {/* MODAL TAMBAH ASET MANUAL */}
      {addOpen && (
        <div className="modal-overlay" onClick={closeAdd}>
          <div className="modal rr-modal modal-lg" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2 className="modal-title">Add Aset (Goods from Supplier)</h2>
                <p className="rr-modal-description">
                  New assets are added directly to the warehouse (Available, ○ OK). OPOQ stock also increases automatically.
                </p>
              </div>
              <button type="button" className="btn-icon" onClick={closeAdd} disabled={saving} aria-label="Close modal">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveAdd}>
              <div className="modal-body">
                {modalError && <div className="alert alert-error">{modalError}</div>}

                <div className="tx-detail-grid">
                  <div className="form-group">
                    <label htmlFor="add_device">Device</label>
                    <select
                      id="add_device"
                      className="form-control"
                      value={addForm.device_id}
                      onChange={(e) => setAddForm({ ...addForm, device_id: e.target.value, spec_id: "" })}
                      required
                      autoFocus
                    >
                      <option value="">-- Choose device --</option>
                      {devices.map((d) => (
                        <option key={d.device_id} value={String(d.device_id)}>
                          {d.device_name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="form-group">
                    <label htmlFor="add_spec">Brand / Type</label>
                    <select
                      id="add_spec"
                      className="form-control"
                      value={addForm.spec_id}
                      onChange={(e) => setAddForm({ ...addForm, spec_id: e.target.value })}
                      disabled={!addForm.device_id}
                    >
                      <option value="">-- Not yet regulated --</option>
                      {addSpecOptions.map((sp) => (
                        <option key={sp.spec_id} value={String(sp.spec_id)}>
                          {specLabel(sp) || `Spec #${sp.spec_id}`}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="form-group">
                  <label htmlFor="add_sn">Serial Number (scan one by one)</label>
                  <input
                    id="add_sn"
                    type="text"
                    className="form-control"
                    placeholder="Scan the SN using a USB scanner, or type the SN and press Enter."
                    value={snInput}
                    maxLength={100}
                    onChange={(e) => setSnInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault(); // Enter dari scanner tidak menyimpan form
                        addSerial(snInput);
                      }
                    }}
                  />
                  {addForm.serials.length > 0 ? (
                    <div className="tx-sn-list">
                      {addForm.serials.map((sn, i) => (
                        <span className="tx-sn-chip" key={sn}>
                          {i + 1}. {sn}
                          <button type="button" onClick={() => removeSerial(sn)} aria-label={`Delete SN ${sn}`}>
                            <X size={12} />
                          </button>
                        </span>
                      ))}
                    </div>
                  ) : null}
                  <span className="form-hint">
                    {addForm.serials.length > 0
                      ? `${addForm.serials.length} SN ter-scan = ${addForm.serials.length} unit aset baru.`
                      : " Leave blank if the item does not have an SN, then enter the Number of Units below."}
                  </span>
                </div>

                <div className="tx-detail-grid">
                  <div className="form-group">
                    <label htmlFor="add_qty">Number of Units</label>
                    <input
                      id="add_qty"
                      type="number"
                      min={1}
                      max={100}
                      className="form-control"
                      value={addForm.serials.length || addForm.quantity}
                      disabled={addForm.serials.length > 0}
                      onChange={(e) => setAddForm({ ...addForm, quantity: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="add_date">Date In</label>
                    <input
                      id="add_date"
                      type="date"
                      className="form-control"
                      value={addForm.registration_date}
                      onChange={(e) => setAddForm({ ...addForm, registration_date: e.target.value })}
                    />
                    <span className="form-hint">Leave blank to use today's date.</span>
                  </div>

                  {DETAIL_FIELDS.filter((d) => d.key !== "serial_number").map((d) => (
                    <div className="form-group" key={d.key}>
                      <label htmlFor={`add_${d.key}`}>{d.label}</label>
                      <input
                        id={`add_${d.key}`}
                        type="text"
                        className="form-control"
                        maxLength={d.max}
                        placeholder={d.placeholder || ""}
                        value={addForm[d.key] || ""}
                        onChange={(e) => setAddForm({ ...addForm, [d.key]: e.target.value })}
                      />
                    </div>
                  ))}
                </div>

                <div className="form-group">
                  <label htmlFor="add_remarks">Remark</label>
                  <textarea
                    id="add_remarks"
                    className="form-control"
                    rows={2}
                    maxLength={500}
                    value={addForm.remarks || ""}
                    onChange={(e) => setAddForm({ ...addForm, remarks: e.target.value })}
                  />
                  <span className="form-hint">PO, PR, delivery notes, etc., apply to all added units.</span>
                </div>
              </div>

              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={closeAdd} disabled={saving}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving
                    ? "Saving..."
                    : `Save ${addForm.serials.length || addForm.quantity || 0} Aset`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL DETAIL ASET */}
      {detailAsset && (
        <div className="modal-overlay" onClick={closeDetail}>
          <div className="modal rr-modal modal-lg" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2 className="modal-title">Detail Asset {detailAsset.asset_id}</h2>
                <p className="rr-modal-description">
                  Device: <strong>{detailAsset.device_name || "-"}</strong>
                </p>
              </div>
              <button type="button" className="btn-icon" onClick={closeDetail} disabled={saving} aria-label="Close modal">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveDetail}>
              <div className="modal-body">
                {modalError && <div className="alert alert-error">{modalError}</div>}

                <div className="form-group">
                  <label htmlFor="det_spec">Brand / Type</label>
                  <select
                    id="det_spec"
                    className="form-control"
                    value={detailForm.spec_id || ""}
                    onChange={(e) => setDetailForm({ ...detailForm, spec_id: e.target.value })}
                  >
                    <option value="">-- Not yet regulated --</option>
                    {specOptions.map((sp) => (
                      <option key={sp.spec_id} value={String(sp.spec_id)}>
                        {specLabel(sp) || `Spec #${sp.spec_id}`}
                        {Number(sp.active_flag) === 1 ? "" : " (Inactive)"}
                      </option>
                    ))}
                  </select>
                  {specOptions.length === 0 && (
                    <span className="form-hint">
                      There is no brand/model for this device yet. Please add it first on the Spec page..
                    </span>
                  )}
                </div>

                <div className="form-group">
                  <label htmlFor="det_sts">Status (Condition)</label>
                  <select
                    id="det_sts"
                    className="form-control"
                    value={detailForm.scrap_flag ? "NG" : detailForm.condition_sts || "OK"}
                    disabled={Boolean(detailForm.scrap_flag)}
                    onChange={(e) => setDetailForm({ ...detailForm, condition_sts: e.target.value })}
                  >
                    <option value="OK">○ OK (can be used)</option>
                    <option value="NG">△ NG (broken)</option>
                  </select>
                  <span className="form-hint">
                    {detailForm.scrap_flag
                      ? "Scrap assets are always △ NG."
                      : "NG → status Broken. OK → Damaged assets are returned to 'Available' (in the warehouse) or 'In Use' (on the line) status."}
                  </span>
                </div>

                <div className="form-group">
                  <label htmlFor="det_line">Line / Location</label>
                  <select
                    id="det_line"
                    className="form-control"
                    value={lineEditable ? detailForm.line_code || "" : ""}
                    disabled={!lineEditable}
                    onChange={(e) => setDetailForm({ ...detailForm, line_code: e.target.value })}
                  >
                    {(detailEffStatus !== "in use" || norm(detailAsset.current_status) === "rusak") && (
                      <option value="">Warehouse</option>
                    )}
                    {detailEffStatus === "in use" && norm(detailAsset.current_status) !== "rusak" && !detailForm.line_code && (
                      <option value="">-- Choose line --</option>
                    )}
                    {lines.map((l) => (
                      <option key={l.line_code} value={l.line_code}>
                        {l.line_name} ({l.line_code})
                      </option>
                    ))}
                  </select>
                  <span className="form-hint">
                    {detailEffStatus === "in use"
                      ? "Move the asset to another line. To return it to the warehouse, use the IN transaction."
                      : detailEffStatus === "scrap"
                        ? "Scrap asset storage location: Warehouse or specific line."
                        : detailEffStatus === "rusak"
                          ? "Location of damaged assets: Specific warehouse or line."
                          : lineEditable
                            ? "Select 'Line' if the asset is located on a line (status becomes 'In Use'), or 'Warehouse' (status becomes 'Available')."
                            : "Available assets are always in the warehouse. Use an OUT transaction to send them to the line.."}
                  </span>
                </div>

                <div className="tx-detail-grid">
                  {DETAIL_FIELDS.map((d) => (
                    <div className="form-group" key={d.key}>
                      <label htmlFor={`det_${d.key}`}>{d.label}</label>
                      <input
                        id={`det_${d.key}`}
                        type="text"
                        className="form-control"
                        maxLength={d.max}
                        placeholder={d.placeholder || ""}
                        value={detailForm[d.key] || ""}
                        onChange={(e) => setDetailForm({ ...detailForm, [d.key]: e.target.value })}
                      />
                    </div>
                  ))}
                </div>

                <span className="form-hint">
                  SN = serial number bawaan supplier. FU Code = kode yang didapat dari atasan divisi
                  Production Engineering (PE).
                </span>

                <div className="form-group">
                  <label htmlFor="det_remarks">Remark</label>
                  <textarea
                    id="det_remarks"
                    className="form-control"
                    rows={2}
                    maxLength={500}
                    value={detailForm.remarks || ""}
                    onChange={(e) => setDetailForm({ ...detailForm, remarks: e.target.value })}
                  />
                </div>

                {/* REPAIR: penanda saja, tidak mengubah status / OUT-IN */}
                <div className="tx-repair-box">
                  <label className="tx-repair-check">
                    <input
                      type="checkbox"
                      checked={Boolean(detailForm.repair_flag)}
                      onChange={(e) => setDetailForm({ ...detailForm, repair_flag: e.target.checked })}
                    />
                    <span>Repair (The asset is being repaired.)</span>
                  </label>

                  {detailForm.repair_flag && (
                    <div className="tx-detail-grid">
                      <div className="form-group">
                        <label htmlFor="det_repair_date">Repair Date</label>
                        <input
                          id="det_repair_date"
                          type="date"
                          className="form-control"
                          value={detailForm.repair_date || ""}
                          onChange={(e) => setDetailForm({ ...detailForm, repair_date: e.target.value })}
                        />
                        <span className="form-hint">Leave blank to use today's date.</span>
                      </div>
                      <div className="form-group">
                        <label htmlFor="det_repair_note">Repair Notes</label>
                        <input
                          id="det_repair_note"
                          type="text"
                          className="form-control"
                          maxLength={300}
                          placeholder="Example: send to vendor, replace power supply"
                          value={detailForm.repair_note || ""}
                          onChange={(e) => setDetailForm({ ...detailForm, repair_note: e.target.value })}
                        />
                      </div>
                    </div>
                  )}

                  {!detailForm.repair_flag && Number(detailAsset.repair_flag) === 1 && (
                    <span className="form-hint">Checkmark removed: repair considered complete.</span>
                  )}
                </div>

                {/* SCRAP */}
                <div className="tx-scrap-box">
                  <label className="tx-scrap-check">
                    <input
                      type="checkbox"
                      checked={Boolean(detailForm.scrap_flag)}
                      disabled={norm(detailAsset.current_status) === "in use"}
                      onChange={(e) => setDetailForm({ ...detailForm, scrap_flag: e.target.checked })}
                    />
                    <span>Scrap (aset dibuang / afkir)</span>
                  </label>

                  {norm(detailAsset.current_status) === "in use" && (
                    <span className="form-hint">
                      The asset is still on the line. Perform an IN transaction first before scrapping it.
                    </span>
                  )}

                  {detailForm.scrap_flag && (
                    <div className="tx-detail-grid">
                      <div className="form-group">
                        <label htmlFor="det_scrap_date">Tanggal Scrap</label>
                        <input
                          id="det_scrap_date"
                          type="date"
                          className="form-control"
                          value={detailForm.scrap_date || ""}
                          onChange={(e) => setDetailForm({ ...detailForm, scrap_date: e.target.value })}
                        />
                        <span className="form-hint">Leave blank to use today's date.</span>
                      </div>
                      <div className="form-group">
                        <label htmlFor="det_scrap_reason">Reason Scrap</label>
                        <input
                          id="det_scrap_reason"
                          type="text"
                          className="form-control"
                          maxLength={300}
                          placeholder="Example: motherboard damaged, cannot be repaired"
                          value={detailForm.scrap_reason || ""}
                          onChange={(e) => setDetailForm({ ...detailForm, scrap_reason: e.target.value })}
                        />
                      </div>
                    </div>
                  )}

                  {!detailForm.scrap_flag && Number(detailAsset.scrap_flag) === 1 && (
                    <span className="form-hint">
                      Checkmark removed: asset status will revert to Available.
                    </span>
                  )}
                </div>
              </div>

              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={closeDetail} disabled={saving}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? "Saving..." : "Simpan Detail"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL KAMERA */}
      {showCamera && (
        <CameraScanner onResult={handleCameraResult} onClose={() => { setShowCamera(false); focusScan(); }} />
      )}

      {/* MODAL QR SATU ASET */}
      {qrAsset && (
        <div className="modal-overlay" onClick={() => setQrAsset(null)}>
          <div className="modal rr-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2 className="modal-title">QR Code Aset</h2>
                <p className="rr-modal-description">Print this label and affix it to the physical asset.</p>
              </div>
              <button type="button" className="btn-icon" onClick={() => setQrAsset(null)} aria-label="Close modal">
                <X size={18} />
              </button>
            </div>
            <div className="modal-body">
              <div ref={qrPreviewRef} className="tx-qr-preview">
                <QrLabel asset={qrAsset} />
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setQrAsset(null)}>
                Tutup
              </button>
              <button type="button" className="btn btn-primary" onClick={handlePrintOne}>
                <Printer size={18} />
                Cetak
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL TRANSAKSI */}
      {txn && (
        <div className="modal-overlay" onClick={closeTxn}>
          <div className="modal rr-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2 className="modal-title">
                  {txn.type === "OUT" ? "Aset Keluar (OUT)" : "Aset Masuk (IN)"}
                  {txnIsScrap ? " - Scrap" : txnIsBroken ? " - Rusak (NG)" : ""}
                </h2>
                <p className="rr-modal-description">
                  {txnIsBroken
                    ? txn.type === "OUT"
                      ? "Damaged assets are sent to the destination location. The status remains Damaged (△ NG)."
                      : "Damaged assets are returned to the warehouse. Items in OK condition become available, while those in NG condition remain Damaged."
                    : txnIsScrap
                      ? txn.type === "OUT"
                        ? "Scrap assets are sent to the destination location. The status remains Scrap (△ NG)."
                        : "Scrap assets returned to the warehouse. The status remains Scrap (△ NG)."
                      : txn.type === "OUT"
                        ? "The asset is sent to the line, and its status becomes In Use."
                        : "Asset return. Items in OK condition become available, while those in NG condition remain Damaged."}
                </p>
              </div>
              <button type="button" className="btn-icon" onClick={closeTxn} disabled={saving} aria-label="Close modal">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSubmit}>
              <div className="modal-body">
                {modalError && <div className="alert alert-error">{modalError}</div>}

                <dl className="rr-detail">
                  <dt>Asset ID</dt>
                  <dd>{txn.asset.asset_id}</dd>
                  <dt>Device</dt>
                  <dd>{txn.asset.device_name || "-"}</dd>
                  <dt>Merk / Tipe</dt>
                  <dd>{specLabel(txn.asset) || "-"}</dd>
                  <dt>Status</dt>
                  <dd>
                    {statusInfo(txn.asset.current_status).label} (STS{" "}
                    {stsInfo(txn.asset.current_status).symbol} {stsInfo(txn.asset.current_status).label})
                  </dd>
                  {txn.type === "IN" && (
                    <>
                      <dt>Line</dt>
                      <dd>{txn.asset.line_name || txn.asset.line_code || "-"}</dd>
                    </>
                  )}
                </dl>

                {txn.type === "OUT" ? (
                  <div className="form-group">
                    <label htmlFor="tx_line">
                      {txnIsScrap ? "Scrap destination location" : txnIsBroken ? "Destination location (asset broken)" : "destination Location"}
                    </label>
                    <select
                      id="tx_line"
                      className="form-control"
                      value={form.line_code}
                      onChange={(e) => setForm({ ...form, line_code: e.target.value })}
                      required
                      autoFocus
                    >
                      <option value="">
                        -- Choose line --
                      </option>
                      {lines.map((l) => (
                        <option key={l.line_code} value={l.line_code}>
                          {l.line_name} ({l.line_code})
                        </option>
                      ))}
                    </select>
                  </div>
                ) : txnIsScrap ? (
                  <div className="form-group">
                    <label>Condition asset</label>
                    <div className="form-hint">△ NG (asset scrap)</div>
                  </div>
                ) : (
                  <div className="form-group">
                    <label htmlFor="tx_condition">Condition asset</label>
                    <select
                      id="tx_condition"
                      className="form-control"
                      value={form.condition}
                      onChange={(e) => setForm({ ...form, condition: e.target.value })}
                      autoFocus
                    >
                      <option value="OK">
                        ○ OK (can be used again)
                      </option>
                      <option value="NG">
                        △ NG (broken)
                      </option>
                    </select>
                  </div>
                )}

                <div className="form-group">
                  <label htmlFor="tx_remarks">Notes (opsional)</label>
                  <textarea
                    id="tx_remarks"
                    className="form-control"
                    rows={2}
                    maxLength={300}
                    placeholder="Example: delivery note number, helpdesk number"
                    value={form.remarks}
                    onChange={(e) => setForm({ ...form, remarks: e.target.value })}
                  />
                </div>
              </div>

              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={closeTxn} disabled={saving}>
                  Cancel
                </button>
                <button
                  type="submit"
                  className={`btn ${txn.type === "OUT" ? "btn-primary" : "btn-success"}`}
                  disabled={saving}
                >
                  {saving ? "Menyimpan..." : `Simpan ${txn.type}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}