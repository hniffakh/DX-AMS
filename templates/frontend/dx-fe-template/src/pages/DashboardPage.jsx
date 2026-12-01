import { useEffect, useMemo, useState } from "react";
import { RefreshCw, ArrowRightFromLine, ArrowLeftToLine } from "lucide-react";
import { getDashboardApi } from "../api/dashboardApi.js";

const COLORS = [
  "#2563eb", "#f59e0b", "#8b5cf6", "#10b981", "#ef4444",
  "#06b6d4", "#ec4899", "#84cc16", "#f97316", "#64748b",
];

const BAR_SERIES = [
  { key: "in_use", label: "In Use", color: "#2563eb" },
  { key: "rusak", label: "Broken", color: "#ef4444" },
  { key: "available", label: "Available", color: "#10b981" },
];

const errMessage = (err, fallback) =>
  err?.response?.data?.message || err?.message || fallback;

// DIAGRAM PIE
function OpoqDonut({ items }) {
  const [hover, setHover] = useState(null);
  const total = items.reduce((sum, it) => sum + it.value, 0);

  const r = 70;
  const c = 2 * Math.PI * r;
  let offset = 0;

  const active = hover !== null ? items[hover] : null;

  return (
    <div className="db-donut-wrap">
      <svg viewBox="0 0 200 200" className="db-donut" role="img" aria-label="Diagram stok OPOQ">
        <circle cx="100" cy="100" r={r} fill="none" stroke="#e2e8f0" strokeWidth="30" />
        {total > 0 &&
          items.map((it, i) => {
            if (!it.value) return null;
            const len = (it.value / total) * c;
            const seg = (
              <circle
                key={it.name}
                cx="100"
                cy="100"
                r={r}
                fill="none"
                stroke={it.color}
                strokeWidth={hover === i ? 36 : 30}
                strokeDasharray={`${Math.max(len - 2, 0.5)} ${c - Math.max(len - 2, 0.5)}`}
                strokeDashoffset={-offset}
                transform="rotate(-90 100 100)"
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
                style={{ cursor: "pointer", transition: "stroke-width .15s" }}
              >
                <title>{`${it.name}: ${it.value} unit`}</title>
              </circle>
            );
            offset += len;
            return seg;
          })}
        <text x="100" y="94" textAnchor="middle" className="db-donut-value">
          {active ? active.value : total}
        </text>
        <text x="100" y="116" textAnchor="middle" className="db-donut-label">
          {active ? active.name : "unit in Warehouse"}
        </text>
      </svg>

      <div className="db-legend db-legend-opoq">
        {items.map((it, i) => (
          <div
            key={it.name}
            className={`db-legend-row ${hover === i ? "is-active" : ""}`}
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
          >
            <span className="db-dot" style={{ background: it.color }} />
            <span className="db-legend-name">{it.name}</span>
            <span className="db-legend-value">{it.value}</span>
            <span className={`db-chip ${it.urgent ? "db-chip-red" : "db-chip-green"}`}>
              {it.urgent ? `Buy ${it.orderQty}` : "Safe"}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

// DIAGRAM BATANG PER LINE
function LineBars({ lines }) {
  const max = Math.max(1, ...lines.flatMap((l) => BAR_SERIES.map((s) => Number(l[s.key]) || 0)));
  const step = max <= 5 ? 1 : max <= 10 ? 2 : max <= 25 ? 5 : max <= 50 ? 10 : Math.ceil(max / 5 / 10) * 10;
  const top = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = 0; v <= top; v += step) ticks.push(v);

  const H = 200; // tinggi area batang
  const left = 36;
  const minWidth = 560; // lebar minimum 
  const groupW = Math.max(110, (minWidth - left - 10) / Math.max(lines.length, 1));
  const barW = Math.min(28, (groupW - 20) / BAR_SERIES.length - 6);
  const width = left + Math.max(lines.length, 1) * groupW + 10;

  return (
    <div className="db-bars-scroll">
      <svg viewBox={`0 0 ${width} ${H + 40}`} className="db-bars" style={{ minWidth: Math.min(width, 900) }}>
        {ticks.map((t) => {
          const y = 10 + H - (t / top) * H;
          return (
            <g key={t}>
              <line x1={left} x2={width} y1={y} y2={y} stroke="#e2e8f0" strokeDasharray={t ? "4 4" : ""} />
              <text x={left - 8} y={y + 4} textAnchor="end" className="db-axis">{t}</text>
            </g>
          );
        })}
        {lines.map((l, gi) => {
          const gx = left + gi * groupW + (groupW - barW * BAR_SERIES.length - 6 * 2) / 2;
          return (
            <g key={l.line_code}>
              {BAR_SERIES.map((s, si) => {
                const v = Number(l[s.key]) || 0;
                const h = (v / top) * H;
                const x = gx + si * (barW + 6);
                return (
                  <g key={s.key}>
                    <rect x={x} y={10 + H - h} width={barW} height={h} rx="3" fill={s.color}>
                      <title>{`${l.line_name} - ${s.label}: ${v}`}</title>
                    </rect>
                    {v > 0 && (
                      <text x={x + barW / 2} y={10 + H - h - 4} textAnchor="middle" className="db-bar-value">
                        {v}
                      </text>
                    )}
                  </g>
                );
              })}
              <text x={left + gi * groupW + groupW / 2} y={H + 30} textAnchor="middle" className="db-axis db-axis-x">
                {l.line_name.length > 14 ? `${l.line_name.slice(0, 13)}…` : l.line_name}
                <title>{l.line_name}</title>
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

// PAGE
export default function DashboardPage() {
  const [data, setData] = useState({ opoq: [], lines: [], recent: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await getDashboardApi(10);
      if (res.success) setData(res.data || { opoq: [], lines: [], recent: [] });
      else setError(res.message || "Failed to retrieve dashboard data");
    } catch (err) {
      setError(errMessage(err, "Failed to retrieve dashboard data"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const opoqItems = useMemo(
    () =>
      (data.opoq || []).map((o, i) => {
        const value = Number(o.current_stock) || 0;
        const op = Number(o.order_point) || 0;
        return {
          name: o.item_name,
          value,
          color: COLORS[i % COLORS.length],
          urgent: value <= op,
          orderQty: Number(o.order_qty) || 0,
        };
      }),
    [data.opoq]
  );

  const urgentCount = opoqItems.filter((it) => it.urgent).length;

  return (
    <div className="page-wrapper db-page">
      <div className="page-container">
        <div className="db-heading">
          <div>
            <h1 className="db-title">Dashboard Overview</h1>
            <p className="db-subtitle">OPOQ stock summary, asset position by line, and latest OUT/IN transactions.</p>
          </div>
          <button type="button" className="btn btn-secondary" onClick={load} disabled={loading}>
            <RefreshCw size={16} className={loading ? "db-spin" : ""} />
            Refresh
          </button>
        </div>

        {error && <div className="alert alert-error">{error}</div>}

        <div className="db-grid">
          {/* OPOQ */}
          <section className="card db-card">
            <div className="db-card-head">
              <div>
                <h3 className="card-title">Stock OPOQ</h3>
                <p className="card-description">Actual stock in the warehouse, by item (from Transaction Asset).</p>
              </div>
              {opoqItems.length > 0 && (
                <span className={`db-chip ${urgentCount ? "db-chip-red" : "db-chip-green"}`}>
                  {urgentCount ? `${urgentCount} Buy this item now` : "All safe"}
                </span>
              )}
            </div>
            {loading ? (
              <p className="db-empty">Loading data...</p>
            ) : opoqItems.length === 0 ? (
              <p className="db-empty">No OPOQ items yet.</p>
            ) : (
              <OpoqDonut items={opoqItems} />
            )}
          </section>

          {/* LINE */}
          <section className="card db-card">
            <div className="db-card-head">
              <div>
                <h3 className="card-title">Device Status by Location</h3>
                <p className="card-description">Quantity of assets in use, damaged, and available in the warehouse and at each line.</p>
              </div>
            </div>
            {loading ? (
              <p className="db-empty">Loading data...</p>
            ) : (data.lines || []).length === 0 ? (
              <p className="db-empty">No Asset items yet.</p>
            ) : (
              <>
                <LineBars lines={data.lines} />
                <div className="db-legend db-legend-inline">
                  {BAR_SERIES.map((s) => (
                    <span key={s.key} className="db-legend-item">
                      <span className="db-dot" style={{ background: s.color }} />
                      {s.label}
                    </span>
                  ))}
                </div>
              </>
            )}
          </section>
        </div>

        {/* OUT / IN TERBARU */}
        <section className="card db-card">
          <div className="db-card-head">
            <div>
              <h3 className="card-title">Latest OUT / IN Transactions</h3>
              <p className="card-description">10 most recent device check-in/check-out activities from Asset History.</p>
            </div>
          </div>

          <div className="table-wrapper">
            <table className="table">
              <thead>
                <tr>
                  <th>ID Asset</th>
                  <th>Device</th>
                  <th>Spesification</th>
                  <th>Action</th>
                  <th>Location</th>
                  <th>Status</th>
                  <th>Date</th>
                  <th>By</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={8} className="db-empty">Loading data...</td>
                  </tr>
                ) : (data.recent || []).length === 0 ? (
                  <tr>
                    <td colSpan={8} className="db-empty">No OUT / IN transactions yet.</td>
                  </tr>
                ) : (
                  data.recent.map((r) => {
                    const isOut = r.action_type === "ASSET_OUT";
                    const ng = String(r.condition_sts || "").toUpperCase() === "NG";
                    const spec = [r.brand, r.spec_name].filter(Boolean).join(" ");
                    return (
                      <tr key={r.history_id}>
                        <td className="db-id">{r.asset_id || "-"}</td>
                        <td>{r.device_name || "-"}</td>
                        <td>{spec || <span className="db-muted">Not yet regulated</span>}</td>
                        <td>
                          <span className={`db-chip ${isOut ? "db-chip-blue" : "db-chip-green"}`}>
                            {isOut ? <ArrowRightFromLine size={12} /> : <ArrowLeftToLine size={12} />}
                            {isOut ? "OUT" : "IN"}
                          </span>
                        </td>
                        <td>{r.location}</td>
                        <td>
                          {r.condition_sts ? (
                            <span className={`db-chip ${ng ? "db-chip-red" : "db-chip-green"}`}>
                              {ng ? "△ NG" : "○ OK"}
                            </span>
                          ) : (
                            "-"
                          )}
                        </td>
                        <td className="db-nowrap">{r.action_date}</td>
                        <td>{r.action_by || "-"}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}