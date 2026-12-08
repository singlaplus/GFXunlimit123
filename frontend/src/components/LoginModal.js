import { useState } from "react";
import Login from "./Login";

function LoginModal({ show, onClose }) {
  const [horizontalLayout, setHorizontalLayout] = useState(false);
  if (!show) return null;

  const closeModal = () => {
    setHorizontalLayout(false);
    onClose();
  };

  return (
    <div
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        width: "100%",
        height: "100%",
        boxSizing: "border-box",
        padding: "16px",
        background: "rgba(0,0,0,0.6)",
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        overflowY: "auto",
        zIndex: 9999,
      }}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Login"
        style={{
          background: "#111827",
          color: "#f9fafb",
          padding: "30px",
          borderRadius: "12px",
          width: horizontalLayout
            ? "min(900px, calc(100vw - 32px))"
            : "min(450px, calc(100vw - 32px))",
          maxHeight: "calc(100vh - 32px)",
          overflowY: "auto",
          overscrollBehavior: "contain",
          boxSizing: "border-box",
          position: "relative",
          boxShadow: "0 20px 60px rgba(0, 0, 0, 0.35)",
        }}
      >
        <button
          onClick={closeModal}
          style={{
            position: "absolute",
            top: "10px",
            right: "15px",
            border: "none",
            background: "transparent",
            fontSize: "20px",
            cursor: "pointer",
            color: "#f9fafb",
          }}
        >
          ✖
        </button>

        <Login
          onSuccess={closeModal}
          onClose={closeModal}
          onHorizontalLayoutChange={setHorizontalLayout}
        />
      </div>
    </div>
  );
}

export default LoginModal;