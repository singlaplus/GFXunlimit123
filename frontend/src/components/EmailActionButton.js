import React from "react";

export default function EmailActionButton({ icon, label, color, onClick, className = "" }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`admin-panel-email-button ${className}`.trim()}
      title={label}
      aria-label={label}
      style={{
        width: "100%",
        padding: "10px 12px",
        borderRadius: "12px",
        background: color,
        color: "white",
        border: "none",
        cursor: "pointer",
        display: "flex",
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: "4px",
        fontWeight: 600,
        fontSize: "0.8rem",
        lineHeight: 1.2,
        whiteSpace: "normal",
        textAlign: "center",
        minHeight: "42px"
      }}
    >
      <span style={{ fontSize: "1.1rem", lineHeight: 1 }}>{icon}</span>
      <span>{label}</span>
    </button>
  );
}
