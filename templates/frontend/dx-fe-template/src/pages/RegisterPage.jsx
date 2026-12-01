import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { registerApi } from "../api/authApi";
import { Layers, IdCard, UserRound, Building2, LockKeyhole, Eye, EyeOff, UserPlus, AlertCircle, CheckCircle2} from "lucide-react";

const labelStyle = {
  display: "block",
  fontSize: "12px",
  fontWeight: "600",
  color: "#374151",
  marginBottom: "9px",
};

const inputWrapperStyle = {
  display: "flex",
  alignItems: "center",
  border: "1px solid #d1d5db",
  borderRadius: "9px",
  padding: "0 13px",
  backgroundColor: "#ffffff",
};

const inputStyle = {
  width: "100%",
  border: "none",
  outline: "none",
  padding: "13px 10px",
  fontSize: "13px",
  color: "#1f2937",
  backgroundColor: "transparent",
  boxSizing: "border-box",
};

const messageStyle = (type) => ({
  display: "flex",
  alignItems: "flex-start",
  gap: "9px",
  padding: "11px 12px",
  marginBottom: "18px",
  borderRadius: "8px",
  fontSize: "12px",
  lineHeight: "1.5",
  backgroundColor: type === "error" ? "#fef2f2" : "#ecfdf5",
  border: `1px solid ${type === "error" ? "#fecaca" : "#a7f3d0"}`,
  color: type === "error" ? "#dc2626" : "#047857",
});

const RegisterPage = () => {
  const navigate = useNavigate();

  const [form, setForm] = useState({
    npk: "",
    username: "",
    department: "",
    password: "",
    confirmPassword: "",
  });

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    if (error) setError("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");

    if (form.password !== form.confirmPassword) {
      setError("Password confirmation does not match.");
      return;
    }

    setLoading(true);

    try {
      const data = await registerApi({
        npk: form.npk,
        username: form.username,
        department: form.department,
        password: form.password,
      });

      if (data.success) {
        setSuccess(data.message || "Registration successful, please log in.");
        setTimeout(() => navigate("/login", { replace: true }), 1500);
      } else {
        setError(data.message || "Registration failed.");
      }
    } catch (err) {
      setError(
        err.response?.data?.message ||
          err.response?.data?.error ||
          err.message ||
          "An error occurred during registration."
      );
    } finally {
      setLoading(false);
    }
  };

  const renderField = ({ name, label, icon: Icon, type = "text", placeholder, autoComplete, inputMode }) => (
    <div style={{ marginBottom: "17px" }}>
      <label htmlFor={name} style={labelStyle}>
        {label}
      </label>
      <div style={inputWrapperStyle}>
        <Icon size={17} color="#94a3b8" />
        <input
          id={name}
          name={name}
          type={type}
          inputMode={inputMode}
          value={form[name]}
          onChange={handleChange}
          placeholder={placeholder}
          autoComplete={autoComplete}
          required
          disabled={loading}
          style={inputStyle}
        />
        {(name === "password" || name === "confirmPassword") && (
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            title={showPassword ? "Hide password" : "Show password"}
            style={{
              border: "none",
              background: "transparent",
              padding: "5px",
              cursor: "pointer",
              display: "flex",
              color: "#94a3b8",
            }}>
            {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
          </button>
        )}
      </div>
    </div>
  );

  const passwordType = showPassword ? "text" : "password";

  return (
    <div
      style={{
        minHeight: "100vh",
        width: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "25px",
        boxSizing: "border-box",
        backgroundColor: "#f3f4f6",
        fontFamily: "sans-serif",
      }}>
      <div
        style={{
          width: "100%",
          maxWidth: "420px",
          backgroundColor: "#ffffff",
          borderRadius: "15px",
          overflow: "hidden",
          boxShadow: "0 10px 35px rgba(15, 23, 42, 0.10)",
          border: "1px solid #e5e7eb",
        }}>
        {/* HEADER / BRANDING */}
        <div
          style={{
            backgroundColor: "#17243a",
            padding: "30px",
            textAlign: "center",
            color: "#ffffff",
          }}>
          <div
            style={{
              width: "58px",
              height: "58px",
              margin: "0 auto 15px",
              borderRadius: "14px",
              backgroundColor: "#2563eb",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}>
            <Layers size={31} color="#ffffff" />
          </div>
          <h1 style={{ fontSize: "24px", fontWeight: "700", letterSpacing: "1px", margin: "0 0 7px" }}>
            DX AMS
          </h1>
          <p style={{ fontSize: "11px", color: "#94a3b8", letterSpacing: "1.5px", margin: 0 }}>
            ASSET MANAGEMENT SYSTEM
          </p>
        </div>

        {/* REGISTER FORM */}
        <div style={{ padding: "30px" }}>
          <div style={{ marginBottom: "24px" }}>
            <h2 style={{ fontSize: "21px", color: "#17243a", fontWeight: "700", margin: "0 0 8px" }}>
              Register
            </h2>
            <p style={{ fontSize: "13px", color: "#64748b", margin: 0, lineHeight: "1.5" }}>
              Create a DX AMS account to access the asset management dashboard.
            </p>
          </div>

          <form onSubmit={handleSubmit}>
            {renderField({
              name: "npk",
              label: "NPK",
              icon: IdCard,
              placeholder: "Nomor Pokok Karyawan",
              inputMode: "numeric",
            })}
            {renderField({
              name: "username",
              label: "Username",
              icon: UserRound,
              placeholder: "Insert Name",
              autoComplete: "username",
            })}
            {renderField({
              name: "department",
              label: "Department",
              icon: Building2,
              placeholder: "Example: MMC",
            })}
            {renderField({
              name: "password",
              label: "Password",
              icon: LockKeyhole,
              type: passwordType,
              placeholder: "Minimum 8 characters",
              autoComplete: "new-password",
            })}
            {renderField({
              name: "confirmPassword",
              label: "Confirm Password",
              icon: LockKeyhole,
              type: passwordType,
              placeholder: "Repeat password",
              autoComplete: "new-password",
            })}

            {error && (
              <div style={messageStyle("error")}>
                <AlertCircle size={17} style={{ flexShrink: 0, marginTop: "1px" }} />
                <span>{error}</span>
              </div>
            )}

            {success && (
              <div style={messageStyle("success")}>
                <CheckCircle2 size={17} style={{ flexShrink: 0, marginTop: "1px" }} />
                <span>{success}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              style={{
                width: "100%",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "9px",
                padding: "13px",
                border: "none",
                borderRadius: "9px",
                backgroundColor: loading ? "#64748b" : "#2563eb",
                color: "#ffffff",
                fontSize: "13px",
                fontWeight: "600",
                cursor: loading ? "not-allowed" : "pointer",
              }}>
              <UserPlus size={17} />
              {loading ? "Register..." : "Register"}
            </button>
          </form>

          <p className="auth-switch">
            Already have an account? <Link to="/login">Login</Link>
          </p>

          <div
            style={{
              borderTop: "1px solid #e5e7eb",
              marginTop: "22px",
              paddingTop: "18px",
              textAlign: "center",
            }}
          >
            <p style={{ fontSize: "11px", color: "#94a3b8", margin: 0 }}>
              © 2026 DX AMS. All rights reserved.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default RegisterPage;