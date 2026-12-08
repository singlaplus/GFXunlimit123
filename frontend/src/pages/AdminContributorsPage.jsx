import { API_BASE_URL } from "../utils/apiBaseUrl.js";
import { useEffect, useState } from "react";
import axios from "axios";
import { buildAuthHeaders } from "../utils/authSession";
import Pagination from "../components/Pagination";
import LoginSecurityDetailsModal from "../components/LoginSecurityDetailsModal";
import { useStartupReadiness } from "../startup/StartupReadinessProvider";
import "./AdminContributorsPage.css";

const PAGE_SIZE = 10;

const columns = [
  ["id", "ID"],
  ["full_name", "Full name"],
  ["username", "Username"],
  ["email", "Email"],
  ["role", "Role"],
  ["identity_number", "Identity number"],
  ["credits", "Credits"],
  ["status", "Status"],
  ["otp_enabled", "OTP enabled"],
  ["bulk_upload", "Bulk upload"],
  ["upload_limit", "Upload limit"],
  ["created_at", "Joining date"],
  ["total_uploads", "Uploads"],
  ["total_downloads", "Downloads"],
  ["total_likes", "Likes"],
  ["total_views", "Views"],
  ["total_earnings", "Earnings"],
  ["unpaid_earnings", "Unpaid earnings"],
  ["tax_form_submitted", "Tax submitted"],
  ["tax_form_status", "Tax status"],
  ["tax_form_type", "Tax type"],
  ["tax_form_submitted_at", "Tax submitted at"],
  ["reputation_score", "Reputation"],
  ["approved", "Approved"],
  ["pending", "Pending"],
  ["rejected", "Rejected"],
  ["orders", "Order count"],
  ["loyalty_points", "Loyalty points"],
  ["login_monitoring_active", "Monitoring active"],
  ["login_monitoring_until", "Monitoring expiry timer"],
  ["support_message_count", "Support messages received"]
];

const formatValue = (value) => {
  if (value === null || value === undefined || value === "") return "-";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
};

const formatJoiningDate = (value) => {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return formatValue(value);
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${day}-${month}-${date.getFullYear()}`;
};

const formatPermissionValue = (contributor, key) => {
  const permissions = contributor.custom_permissions && typeof contributor.custom_permissions === "object"
    ? contributor.custom_permissions
    : {};
  if (key === "bulk_upload") return permissions.bulk_upload ? "Yes" : "No";
  const hasConfiguredLimit = permissions.upload_limit_value != null || permissions.upload_limit_unit;
  return hasConfiguredLimit
    ? `${permissions.upload_limit_value ?? 20} ${String(permissions.upload_limit_unit || "MB").toUpperCase()}`
    : "20 MB";
};

const isMonitoringActive = (contributor, now) => {
  const expiresAt = Date.parse(contributor.login_monitoring_until || "");
  return Boolean(contributor.login_monitoring_active) && Number.isFinite(expiresAt) && expiresAt > now;
};

const formatMonitoringExpiry = (value, now) => {
  const expiresAt = Date.parse(value || "");
  if (!Number.isFinite(expiresAt)) return "—";
  const remainingSeconds = Math.ceil((expiresAt - now) / 1000);
  if (remainingSeconds <= 0) return "Expired";
  const days = Math.floor(remainingSeconds / 86400);
  const hours = Math.floor((remainingSeconds % 86400) / 3600);
  const minutes = Math.floor((remainingSeconds % 3600) / 60);
  const seconds = remainingSeconds % 60;
  return `${days}d ${String(hours).padStart(2, "0")}h ${String(minutes).padStart(2, "0")}m ${String(seconds).padStart(2, "0")}s remaining`;
};

const formatContributorValue = (contributor, key, now) => {
  if (key === "login_monitoring_active") return isMonitoringActive(contributor, now) ? "Active" : "Inactive";
  if (key === "login_monitoring_until") return formatMonitoringExpiry(contributor[key], now);
  if (key === "support_message_count") return Number(contributor[key] || 0).toLocaleString();
  if (key === "created_at" || key === "tax_form_submitted_at") return formatJoiningDate(contributor[key]);
  if (key === "bulk_upload" || key === "upload_limit") return formatPermissionValue(contributor, key);
  return formatValue(contributor[key]);
};

const matchesContributorSearch = (contributor, searchTerm) => {
  const query = searchTerm.trim().toLowerCase();
  if (!query) return true;
  const searchableValues = [
    contributor.full_name,
    contributor.username,
    contributor.email,
    contributor.role,
    contributor.identity_number,
    formatPermissionValue(contributor, "upload_limit"),
    contributor.created_at,
    formatJoiningDate(contributor.created_at),
    contributor.total_uploads,
    contributor.total_downloads,
    contributor.total_likes,
    contributor.total_views,
    contributor.total_earnings,
    contributor.unpaid_earnings
  ];
  return searchableValues.some((value) => value != null && String(value).toLowerCase().includes(query));
};

const getSortableValue = (contributor, key) => {
  if (key === "bulk_upload") return contributor.custom_permissions?.bulk_upload ? 1 : 0;
  if (key === "upload_limit") return formatPermissionValue(contributor, key);
  if (key === "login_monitoring_active") return isMonitoringActive(contributor, Date.now()) ? 1 : 0;
  if (key === "login_monitoring_until") {
    const expiresAt = Date.parse(contributor[key] || "");
    return Number.isFinite(expiresAt) ? expiresAt : null;
  }
  if (key === "support_message_count") return Number(contributor[key] || 0);
  return contributor[key];
};

const sortContributors = (contributors, key, direction) => [...contributors].sort((first, second) => {
  const firstValue = getSortableValue(first, key);
  const secondValue = getSortableValue(second, key);
  const firstEmpty = firstValue === null || firstValue === undefined || firstValue === "";
  const secondEmpty = secondValue === null || secondValue === undefined || secondValue === "";
  if (firstEmpty || secondEmpty) {
    if (firstEmpty && secondEmpty) return 0;
    return firstEmpty ? 1 : -1;
  }

  const firstNumber = Number(firstValue);
  const secondNumber = Number(secondValue);
  const bothNumeric = !Number.isNaN(firstNumber) && !Number.isNaN(secondNumber) && typeof firstValue !== "boolean" && typeof secondValue !== "boolean";
  const comparison = bothNumeric
    ? firstNumber - secondNumber
    : String(firstValue).localeCompare(String(secondValue), undefined, { numeric: true, sensitivity: "base" });
  return direction === "asc" ? comparison : -comparison;
});

export default function AdminContributorsPage({ darkMode = false }) {
  const { reportResource, retryKey, routeId } = useStartupReadiness();
  const [contributors, setContributors] = useState([]);
  const [state, setState] = useState("loading");
  const [sortConfig, setSortConfig] = useState({ key: null, direction: "asc" });
  const [currentPage, setCurrentPage] = useState(1);
  const [searchTerm, setSearchTerm] = useState("");
  const [now, setNow] = useState(Date.now);
  const [securityContributor, setSecurityContributor] = useState(null);
  const [securityDetails, setSecurityDetails] = useState(null);
  const [securityLoading, setSecurityLoading] = useState(false);
  const [securityUnlocking, setSecurityUnlocking] = useState(false);

  useEffect(() => {
    let mounted = true;
    setState("loading");
    axios.get(`${API_BASE_URL}/admin/users`, { headers: buildAuthHeaders() })
      .then((response) => {
        if (!mounted) return;
        if (!Array.isArray(response.data) ||
            response.data.some((user) => !user || typeof user !== "object" || typeof user.role !== "string")) {
          throw new Error("Administrator user response was invalid.");
        }
        const users = response.data;
        setContributors(users.filter((user) => String(user.role || "").toLowerCase() === "contributor"));
        setState("ready");
      })
      .catch((error) => {
        console.error("Unable to load administrator contributors", error);
        if (mounted) setState("error");
      });
    return () => { mounted = false; };
  }, [retryKey]);

  useEffect(() => {
    reportResource(
      "adminContributors",
      state,
      state === "error" ? "Unable to load contributors. Please retry." : "",
      routeId
    );
  }, [reportResource, routeId, state]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const filteredContributors = contributors.filter((contributor) => matchesContributorSearch(contributor, searchTerm));
  const sortedContributors = sortConfig.key
    ? sortContributors(filteredContributors, sortConfig.key, sortConfig.direction)
    : filteredContributors;
  const totalPages = Math.max(1, Math.ceil(sortedContributors.length / PAGE_SIZE));
  const visibleContributors = sortedContributors.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const handleSort = (key) => {
    setCurrentPage(1);
    setSortConfig((current) => ({
      key,
      direction: current.key === key && current.direction === "asc" ? "desc" : "asc"
    }));
  };

  const handleSortColumnChange = (key) => {
    setCurrentPage(1);
    setSortConfig((current) => ({
      key: key || null,
      direction: key && current.key === key ? current.direction : "asc"
    }));
  };

  const handleSortDirectionToggle = () => {
    if (!sortConfig.key) return;
    setCurrentPage(1);
    setSortConfig((current) => ({
      ...current,
      direction: current.direction === "asc" ? "desc" : "asc"
    }));
  };

  const openSecurityDetails = async (contributor) => {
    setSecurityContributor(contributor);
    setSecurityDetails(null);
    setSecurityLoading(true);
    try {
      const response = await axios.get(`${API_BASE_URL}/admin/users/${contributor.id}/login-security`, {
        headers: buildAuthHeaders()
      });
      setSecurityDetails(response.data);
    } catch (error) {
      console.error("Unable to load contributor login attempts", error);
      window.alert(error.response?.data?.error || "Unable to load login attempt details.");
    } finally {
      setSecurityLoading(false);
    }
  };

  const unlockSecurity = async () => {
    if (!securityContributor) return;
    setSecurityUnlocking(true);
    try {
      await axios.post(`${API_BASE_URL}/admin/users/${securityContributor.id}/login-security/unlock`, {}, {
        headers: buildAuthHeaders()
      });
      await openSecurityDetails(securityContributor);
    } catch (error) {
      console.error("Unable to unblock contributor login", error);
      window.alert(error.response?.data?.error || "Unable to unblock contributor login.");
    } finally {
      setSecurityUnlocking(false);
    }
  };

  return (
    <main className={`admin-contributors-page${darkMode ? " is-dark" : ""}`} aria-label="Contributors">
      <div className="admin-contributors-sort-controls">
        <label>
          <span>Sort by</span>
          <select
            aria-label="Sort contributors by"
            value={sortConfig.key || ""}
            onChange={(event) => handleSortColumnChange(event.target.value)}
          >
            <option value="">Select a column</option>
            {columns.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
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
      <div className="admin-contributors-table-panel">
        <div className="admin-contributors-table-toolbar">
          <h2 id="admin-contributors-table-title">Contributors</h2>
          <input
            type="search"
            aria-label="Search contributors"
            placeholder="Search contributors..."
            value={searchTerm}
            onChange={(event) => {
              setSearchTerm(event.target.value);
              setCurrentPage(1);
            }}
          />
        </div>
        <div className="admin-contributors-table-scroll">
          <table className="admin-contributors-table" aria-labelledby="admin-contributors-table-title">
            <caption className="admin-contributors-table__accessible-caption">Contributors</caption>
            <thead>
              <tr>
                <th scope="col">Sr. No.</th>
                {columns.map(([key, label]) => {
                  const isActive = sortConfig.key === key;
                  return (
                    <th key={label} scope="col" aria-sort={isActive ? (sortConfig.direction === "asc" ? "ascending" : "descending") : "none"}>
                      <button type="button" className="admin-contributors-sort-button" onClick={() => handleSort(key)}>
                        <span>{label}</span>
                        <span className={`admin-contributors-sort-arrow${isActive ? " is-active" : ""}`} aria-hidden="true">{isActive ? (sortConfig.direction === "asc" ? "↑" : "↓") : "↕"}</span>
                      </button>
                    </th>
                  );
                })}
                <th scope="col">Details</th>
              </tr>
            </thead>
            <tbody>
              {state === "loading" && (
                <tr><td className="admin-contributors-table__message" colSpan={columns.length + 2}>Loading contributors...</td></tr>
              )}
              {state === "error" && (
                <tr><td className="admin-contributors-table__message" colSpan={columns.length + 2}>Unable to load contributors.</td></tr>
              )}
              {state === "ready" && contributors.length === 0 && (
                <tr><td className="admin-contributors-table__message" colSpan={columns.length + 2}>No contributors found.</td></tr>
              )}
              {state === "ready" && contributors.length > 0 && filteredContributors.length === 0 && (
                <tr><td className="admin-contributors-table__message" colSpan={columns.length + 2}>No contributors match your search.</td></tr>
              )}
              {visibleContributors.map((contributor, index) => (
                <tr key={contributor.id}>
                  <td data-label="Sr. No.">{(currentPage - 1) * PAGE_SIZE + index + 1}</td>
                  {columns.map(([key, label]) => (
                    <td key={key} data-label={label}>{formatContributorValue(contributor, key, now)}</td>
                  ))}
                  <td data-label="Details">
                    <button className="admin-customer-directory__details-button" type="button" onClick={() => openSecurityDetails(contributor)}>
                      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                        <path d="M10 2.5 16 5v4.3c0 3.5-2.4 6.3-6 8.2-3.6-1.9-6-4.7-6-8.2V5l6-2.5Z" />
                        <path d="m7.5 9.8 1.7 1.7 3.4-3.6" />
                      </svg>
                      <span>Details</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {state === "ready" && contributors.length > 0 && (
        <Pagination currentPage={currentPage} totalPages={totalPages} totalImages={sortedContributors.length} setCurrentPage={setCurrentPage} darkMode={darkMode} totalLabel="Total Contributors" />
      )}
      <LoginSecurityDetailsModal
        user={securityContributor}
        details={securityDetails}
        loading={securityLoading}
        unlocking={securityUnlocking}
        onClose={() => setSecurityContributor(null)}
        onUnblock={unlockSecurity}
        darkMode={darkMode}
        accountType="Contributor"
      />
    </main>
  );
}