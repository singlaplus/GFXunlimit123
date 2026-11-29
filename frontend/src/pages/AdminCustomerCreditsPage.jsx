import { API_BASE_URL } from "../utils/apiBaseUrl.js";
import { useEffect, useMemo, useState } from "react";
import axios from "axios";
import { getEffectiveAuthToken } from "../utils/authSession";
import Pagination from "../components/Pagination";
import "./AdminCustomerCreditsPage.css";

const getIsDarkMode = () => typeof document !== "undefined" && document.body.classList.contains("dark-mode");

const LIGHT_THEME = {
  pageBg: "#f8fafc",
  surface: "#ffffff",
  border: "#e2e8f0",
  text: "#0f172a",
  muted: "#64748b",
  accent: "#ed2224",
  rowBg: "#f8fafc"
};

const DARK_THEME = {
  pageBg: "#0f172a",
  surface: "#111827",
  border: "#374151",
  text: "#f8fafc",
  muted: "#94a3b8",
  accent: "#ed2224",
  rowBg: "#1f2937"
};

const SORTABLE_COLUMNS = [
  { key: "name", label: "Name", field: "full_name" },
  { key: "username", label: "Username", field: "username" },
  { key: "email", label: "Email", field: "email" },
  { key: "role", label: "Role", field: "role" },
  { key: "credits", label: "Available Credits", field: "credits", numeric: true }
];

export default function AdminCustomerCreditsPage() {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [error, setError] = useState("");
  const [isDarkMode, setIsDarkMode] = useState(getIsDarkMode);
  const [currentPage, setCurrentPage] = useState(1);
  const [sortConfig, setSortConfig] = useState({ key: "", direction: "asc" });
  const [deleteUser, setDeleteUser] = useState(null);
  const [deleteAmount, setDeleteAmount] = useState("");
  const [isDeletingCredits, setIsDeletingCredits] = useState(false);
  const [filters, setFilters] = useState({ name: "", username: "", email: "", role: "" });

  useEffect(() => {
    if (typeof document === "undefined") return undefined;

    const syncTheme = () => setIsDarkMode(getIsDarkMode());
    const observer = new MutationObserver(syncTheme);
    observer.observe(document.body, { attributes: true, attributeFilter: ["class"] });
    syncTheme();
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const loadUsers = async () => {
      try {
        setLoading(true);
        setError("");
        setLoadError("");
        const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
        const response = await axios.get(`${API_BASE_URL}/admin/users`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {}
        });
        if (!Array.isArray(response.data)) {
          throw new Error("Customer credits response was invalid.");
        }
        setUsers(response.data);
      } catch (err) {
        console.error("Failed to load customer credits", err);
        setLoadError(err.message || "Unable to load customer credits right now.");
        setUsers([]);
      } finally {
        setLoading(false);
      }
    };

    loadUsers();
  }, [loadAttempt]);

  const theme = isDarkMode ? DARK_THEME : LIGHT_THEME;
  const pageSize = 50;
  const filteredUsers = useMemo(() => {
    const name = filters.name.trim().toLowerCase();
    const username = filters.username.trim().toLowerCase();
    const email = filters.email.trim().toLowerCase();

    return users.filter((user) => (
      (!name || String(user.full_name || "").toLowerCase().includes(name)) &&
      (!username || String(user.username || "").toLowerCase().includes(username)) &&
      (!email || String(user.email || "").toLowerCase().includes(email)) &&
      (!filters.role || String(user.role || "") === filters.role)
    ));
  }, [filters, users]);
  const sortedUsers = useMemo(() => {
    if (!sortConfig.key) return filteredUsers;

    const column = SORTABLE_COLUMNS.find(({ key }) => key === sortConfig.key);
    if (!column) return filteredUsers;

    return [...filteredUsers].sort((left, right) => {
      let comparison;
      if (column.numeric) {
        const leftValue = Number(left[column.field] || 0);
        const rightValue = Number(right[column.field] || 0);
        comparison = (Number.isFinite(leftValue) ? leftValue : 0) - (Number.isFinite(rightValue) ? rightValue : 0);
      } else {
        comparison = String(left[column.field] || "").localeCompare(
          String(right[column.field] || ""),
          undefined,
          { numeric: true, sensitivity: "base" }
        );
      }

      return sortConfig.direction === "asc" ? comparison : -comparison;
    });
  }, [filteredUsers, sortConfig]);
  const roles = useMemo(() => [...new Set(users.map((user) => user.role).filter(Boolean))].sort(), [users]);
  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / pageSize));
  const pageUsers = sortedUsers.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const handleSort = (key) => {
    setSortConfig((current) => ({
      key,
      direction: current.key === key && current.direction === "asc" ? "desc" : "asc"
    }));
    setCurrentPage(1);
  };

  const handleSortDirectionToggle = () => {
    setSortConfig((current) => current.key
      ? { ...current, direction: current.direction === "asc" ? "desc" : "asc" }
      : current);
    setCurrentPage(1);
  };

  const exportCsv = () => {
    const headers = ["name", "username", "email", "role", "available_credits"];
    const rows = filteredUsers.map((user) => [
      user.full_name || "",
      user.username || "",
      user.email || "",
      user.role || "",
      Number(user.credits || 0)
    ]);
    const csv = [headers, ...rows]
      .map((row) => row.map((value) => `"${String(value).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const url = window.URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "customer-credits.csv";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);
  };

  const openDeleteCredits = (user) => {
    setDeleteUser(user);
    setDeleteAmount("");
  };

  const closeDeleteCredits = () => {
    if (!isDeletingCredits) {
      setDeleteUser(null);
      setDeleteAmount("");
    }
  };

  const deleteCredits = async () => {
    const amount = Number(deleteAmount);
    if (!deleteUser || !Number.isFinite(amount) || amount <= 0) return;

    try {
      setIsDeletingCredits(true);
      const token = typeof window !== "undefined" ? getEffectiveAuthToken() : null;
      const response = await axios.delete(`${API_BASE_URL}/admin/users/${deleteUser.id}/credits`, {
        data: { credits: amount },
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      setUsers((previousUsers) => previousUsers.map((user) => user.id === deleteUser.id ? response.data : user));
      closeDeleteCredits();
    } catch (err) {
      console.error("Failed to delete credits", err);
      setError("Unable to delete credits right now.");
    } finally {
      setIsDeletingCredits(false);
    }
  };

  return (
    <main className="admin-customer-credits-page" style={{ minHeight: "100vh", padding: "28px 20px", background: theme.pageBg, color: theme.text }}>
      <div style={{ width: "100%" }}>
        <div style={{ marginBottom: "22px" }}>
          <div className="admin-customer-credits-page__header" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "16px", flexWrap: "wrap" }}>
            <div className="admin-customer-credits-page__heading">
              <span className="admin-customer-credits-page__eyebrow">Credit management</span>
              <h1 style={{ margin: 0, fontSize: "1.7rem" }}>Customer Credits</h1>
              <p style={{ margin: "8px 0 0", color: theme.muted }}>Available credits for all users.</p>
            </div>
            <button className="admin-customer-credits-page__export" type="button" onClick={exportCsv} style={{ background: theme.accent, color: "#fff", border: "none", padding: "10px 16px", borderRadius: "8px", cursor: "pointer", fontWeight: 600 }}>
              Export CSV
            </button>
          </div>
        </div>

        <section className="admin-customer-credits-page__panel" style={{ background: theme.surface, border: `1px solid ${theme.border}`, borderRadius: "12px" }}>
          <div className="admin-customer-credits-page__filters" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "12px", padding: "16px", borderBottom: `1px solid ${theme.border}` }}>
            <input className="admin-customer-credits-page__filter-control" type="search" value={filters.name} onChange={(event) => { setFilters((previous) => ({ ...previous, name: event.target.value })); setCurrentPage(1); }} placeholder="Search name" aria-label="Search name" style={{ minWidth: 0, padding: "10px", borderRadius: "8px", border: `1px solid ${theme.border}`, background: theme.surface, color: theme.text }} />
            <input className="admin-customer-credits-page__filter-control" type="search" value={filters.username} onChange={(event) => { setFilters((previous) => ({ ...previous, username: event.target.value })); setCurrentPage(1); }} placeholder="Search username" aria-label="Search username" style={{ minWidth: 0, padding: "10px", borderRadius: "8px", border: `1px solid ${theme.border}`, background: theme.surface, color: theme.text }} />
            <input className="admin-customer-credits-page__filter-control" type="search" value={filters.email} onChange={(event) => { setFilters((previous) => ({ ...previous, email: event.target.value })); setCurrentPage(1); }} placeholder="Search email" aria-label="Search email" style={{ minWidth: 0, padding: "10px", borderRadius: "8px", border: `1px solid ${theme.border}`, background: theme.surface, color: theme.text }} />
            <select className="admin-customer-credits-page__filter-control" value={filters.role} onChange={(event) => { setFilters((previous) => ({ ...previous, role: event.target.value })); setCurrentPage(1); }} aria-label="Filter by role" style={{ minWidth: 0, padding: "10px", borderRadius: "8px", border: `1px solid ${theme.border}`, background: theme.surface, color: theme.text }}>
              <option value="">All roles</option>
              {roles.map((role) => <option key={role} value={role}>{role}</option>)}
            </select>
          </div>
          <div className="admin-customer-credits-page__sort-controls" style={{ borderBottom: `1px solid ${theme.border}` }}>
            <label>
              <span>Sort by</span>
              <select
                aria-label="Sort by"
                value={sortConfig.key}
                onChange={(event) => handleSort(event.target.value)}
              >
                <option value="">Select a column</option>
                {SORTABLE_COLUMNS.map((column) => (
                  <option key={column.key} value={column.key}>{column.label}</option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={handleSortDirectionToggle}
              disabled={!sortConfig.key}
              aria-label={sortConfig.direction === "asc" ? "Switch to descending order" : "Switch to ascending order"}
            >
              {sortConfig.direction === "asc" ? "Ascending ↑" : "Descending ↓"}
            </button>
          </div>
          {loading ? (
            <p style={{ padding: "22px", margin: 0 }}>Loading users...</p>
          ) : loadError ? (
            <div role="alert" style={{ padding: "22px", color: theme.accent }}>
              <p>{loadError}</p>
              <button type="button" onClick={() => setLoadAttempt((attempt) => attempt + 1)}>Retry</button>
            </div>
          ) : error ? (
            <p role="alert" style={{ padding: "22px", margin: 0, color: theme.accent }}>{error}</p>
          ) : filteredUsers.length === 0 ? (
            <p style={{ padding: "22px", margin: 0 }}>No users found.</p>
          ) : (
            <div className="admin-customer-credits-page__table-wrap">
              <table className="admin-customer-credits-page__table" style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr style={{ background: theme.rowBg, textAlign: "left" }}>
                    {SORTABLE_COLUMNS.map((column) => (
                      <th
                        key={column.key}
                        aria-sort={sortConfig.key === column.key
                          ? sortConfig.direction === "asc" ? "ascending" : "descending"
                          : "none"}
                        style={{
                          padding: "14px 16px",
                          borderBottom: `1px solid ${theme.border}`,
                          textAlign: column.numeric ? "right" : "left"
                        }}
                      >
                        <button
                          type="button"
                          className="admin-customer-credits-page__sort-header"
                          onClick={() => handleSort(column.key)}
                          aria-label={`Sort by ${column.label}`}
                        >
                          <span>{column.label}</span>
                          <span aria-hidden="true">
                            {sortConfig.key === column.key ? sortConfig.direction === "asc" ? "↑" : "↓" : "↕"}
                          </span>
                        </button>
                      </th>
                    ))}
                    <th style={{ padding: "14px 16px", borderBottom: `1px solid ${theme.border}`, textAlign: "right" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {pageUsers.map((user) => (
                    <tr key={user.id}>
                      <td data-label="Name" style={{ padding: "14px 16px", borderBottom: `1px solid ${theme.border}` }}>{user.full_name || "-"}</td>
                      <td data-label="Username" style={{ padding: "14px 16px", borderBottom: `1px solid ${theme.border}` }}>{user.username || "-"}</td>
                      <td data-label="Email" style={{ padding: "14px 16px", borderBottom: `1px solid ${theme.border}` }}>{user.email || "-"}</td>
                      <td data-label="Role" style={{ padding: "14px 16px", borderBottom: `1px solid ${theme.border}` }}>
                        <span className="admin-customer-credits-page__role-pill" data-role={String(user.role || "unknown").toLowerCase()}>{user.role || "-"}</span>
                      </td>
                      <td data-label="Available Credits" style={{ padding: "14px 16px", borderBottom: `1px solid ${theme.border}`, textAlign: "right", fontWeight: 700 }}>
                        <span className="admin-customer-credits-page__credits-value">{Number(user.credits || 0).toLocaleString()}</span>
                      </td>
                      <td data-label="Actions" style={{ padding: "14px 16px", borderBottom: `1px solid ${theme.border}`, textAlign: "right" }}>
                        <button type="button" onClick={() => openDeleteCredits(user)} style={{ background: "transparent", color: theme.accent, border: `1px solid ${theme.accent}`, padding: "7px 11px", borderRadius: "7px", cursor: "pointer" }}>
                          Delete Credits
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {!loading && !error && filteredUsers.length > 0 && (
          <Pagination
            currentPage={currentPage}
            totalPages={totalPages}
            totalImages={filteredUsers.length}
            setCurrentPage={setCurrentPage}
            darkMode={isDarkMode}
          />
        )}
      </div>

      {deleteUser && (
        <div className="admin-customer-credits-page__delete-overlay" onClick={closeDeleteCredits} style={{ position: "fixed", inset: 0, zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px", background: "rgba(15, 23, 42, 0.6)" }}>
          <div className="admin-customer-credits-page__delete-dialog" onClick={(event) => event.stopPropagation()} style={{ width: "100%", maxWidth: "420px", padding: "24px", borderRadius: "12px", background: theme.surface, color: theme.text, border: `1px solid ${theme.border}` }}>
            <h2 style={{ margin: "0 0 8px", fontSize: "1.25rem" }}>Delete Credits</h2>
            <p style={{ margin: "0 0 18px", color: theme.muted }}>Enter the credits to delete from {deleteUser.username || deleteUser.email || "this user"}.</p>
            <input className="admin-customer-credits-page__delete-input" type="number" min="0.01" step="0.01" value={deleteAmount} onChange={(event) => setDeleteAmount(event.target.value)} placeholder="Enter amount" autoFocus style={{ width: "100%", boxSizing: "border-box", padding: "10px", borderRadius: "8px", border: `1px solid ${theme.border}`, background: theme.surface, color: theme.text }} />
            <div className="admin-customer-credits-page__delete-actions" style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "18px" }}>
              <button type="button" onClick={closeDeleteCredits} disabled={isDeletingCredits} style={{ padding: "9px 14px", borderRadius: "7px", border: `1px solid ${theme.border}`, background: "transparent", color: theme.text, cursor: "pointer" }}>Cancel</button>
              <button type="button" onClick={deleteCredits} disabled={isDeletingCredits || Number(deleteAmount) <= 0} style={{ padding: "9px 14px", borderRadius: "7px", border: "none", background: theme.accent, color: "#fff", cursor: "pointer" }}>{isDeletingCredits ? "Deleting..." : "Delete Credits"}</button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
