import { useLocation, useNavigate } from "react-router-dom";

function Pagination(props) {
  const {
    currentPage,
    totalPages,
    totalImages,
    setCurrentPage,
    darkMode,
    totalLabel = "Total Assets",
    scrollToTop = true,
    search = "",
    className = "",
  } = props;
  const location = useLocation();
  const navigate = useNavigate();

  const goToPage = (page, event) => {
    setCurrentPage(page);

    const isExplorePagination = /^\/explore(?:\/\d+)?$/.test(location.pathname);
    if (scrollToTop && typeof window !== "undefined") {
      if (isExplorePagination && event?.detail > 0) {
        event.currentTarget.blur();
      }
      window.scrollTo(0, 0);
    }

    if (!isExplorePagination) return;

    const targetPath = page <= 1 ? "/explore" : `/explore/${page}`;
    const params = new URLSearchParams(location.search);
    const searchTerm = search.trim();
    if (searchTerm) {
      params.set("type", searchTerm);
    } else {
      params.delete("type");
    }
    const query = params.toString();
    navigate(`${targetPath}${query ? `?${query}` : ""}`, { replace: false });
  };

  const baseButtonStyle = {
    minWidth: "42px",
    height: "38px",
    padding: "0 14px",
    borderRadius: "999px",
    border: darkMode ? "1px solid rgba(255,255,255,0.12)" : "1px solid rgba(15,23,42,0.12)",
    background: darkMode ? "rgba(25, 30, 38, 0.9)" : "rgba(255,255,255,0.8)",
    color: darkMode ? "#f8fafc" : "#0f172a",
    fontSize: "0.82rem",
    fontWeight: 600,
    letterSpacing: "0.01em",
    cursor: "pointer",
    transition: "all 0.2s ease",
    boxShadow: darkMode ? "0 8px 18px rgba(0,0,0,0.28)" : "0 8px 18px rgba(15,23,42,0.08)",
    backdropFilter: "blur(8px)",
  };

  const navButtonStyle = {
    ...baseButtonStyle,
    opacity: currentPage === 1 ? 0.5 : 1,
    cursor: currentPage === 1 ? "not-allowed" : "pointer",
  };

  const activePageStyle = {
    ...baseButtonStyle,
    background: "linear-gradient(135deg, #2563eb 0%, #7c3aed 100%)",
    border: "1px solid transparent",
    color: "#fff",
    boxShadow: "0 10px 20px rgba(37, 99, 235, 0.35)",
  };

  const pageItems = (() => {
    if (totalPages <= 6) {
      return Array.from({ length: totalPages }, (_, index) => index + 1);
    }

    const visiblePages = currentPage === 1
      ? [1, 2]
      : [currentPage - 1, currentPage, currentPage + 1];
    const pages = [...new Set(visiblePages.filter((page) => page > 0 && page <= totalPages))];

    if (pages[pages.length - 1] < totalPages - 2) {
      pages.push("ellipsis-end");
    }

    if (!pages.includes(totalPages - 1)) {
      pages.push(totalPages - 1);
    }
    if (!pages.includes(totalPages)) {
      pages.push(totalPages);
    }
    return pages;
  })();

  return (
    <div
      className={className}
      style={{
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        gap: "10px",
        marginTop: "30px",
        flexWrap: "wrap",
        padding: "18px 20px",
        borderRadius: "24px",
        background: darkMode ? "rgba(15, 23, 42, 0.82)" : "rgba(248, 250, 252, 0.9)",
        border: darkMode ? "1px solid rgba(148,163,184,0.2)" : "1px solid rgba(148,163,184,0.25)",
        boxShadow: darkMode ? "0 16px 38px rgba(2, 6, 23, 0.32)" : "0 16px 38px rgba(15, 23, 42, 0.09)",
      }}
    >
      <button
        disabled={currentPage === 1}
        onClick={(event) => goToPage(1, event)}
        style={{
          ...navButtonStyle,
          padding: "0 12px",
        }}
      >
        ⏮ First
      </button>

      <button
        disabled={currentPage === 1}
        onClick={(event) => goToPage(currentPage - 1, event)}
        style={{
          ...navButtonStyle,
          padding: "0 12px",
        }}
      >
        ◀ Prev
      </button>

      {pageItems.map((page, index) => {
        if (typeof page !== "number") {
          return (
            <span
              key={page}
              aria-hidden="true"
              style={{
                minWidth: "40px",
                textAlign: "center",
                color: darkMode ? "#cbd5e1" : "#475569",
                fontWeight: 700,
              }}
            >
              ..
            </span>
          );
        }

        const isCurrent = currentPage === page;

        return (
          <button
            key={page}
            className={isCurrent ? "pagination-active" : undefined}
            onClick={(event) => goToPage(page, event)}
            style={
              isCurrent
                ? {
                    ...activePageStyle,
                    minWidth: "40px",
                    padding: "0 12px",
                  }
                : {
                    ...baseButtonStyle,
                    minWidth: "40px",
                    padding: "0 12px",
                    opacity: 0.9,
                  }
            }
          >
            {page}
          </button>
        );
      })}

      <button
        disabled={currentPage === totalPages}
        onClick={(event) => goToPage(currentPage + 1, event)}
        style={{
          ...navButtonStyle,
          opacity: currentPage === totalPages ? 0.5 : 1,
          cursor: currentPage === totalPages ? "not-allowed" : "pointer",
          padding: "0 12px",
        }}
      >
        Next ▶
      </button>

      <button
        disabled={currentPage === totalPages}
        onClick={(event) => goToPage(totalPages, event)}
        style={{
          ...navButtonStyle,
          opacity: currentPage === totalPages ? 0.5 : 1,
          cursor: currentPage === totalPages ? "not-allowed" : "pointer",
          padding: "0 12px",
        }}
      >
        Last ⏭
      </button>

      <p
        style={{
          marginTop: "12px",
          marginBottom: "0",
          textAlign: "center",
          fontWeight: "700",
          width: "100%",
          letterSpacing: "0.04em",
          color: darkMode ? "#f8fafc" : "#0f172a",
          fontSize: "0.82rem",
          textTransform: "uppercase",
        }}
      >
        Page {currentPage} of {totalPages}
      </p>

      <p
        style={{
          margin: "0",
          textAlign: "center",
          width: "100%",
          color: darkMode ? "#cbd5e1" : "#475569",
          fontSize: "0.8rem",
        }}
      >
        {totalLabel}: {totalImages}
      </p>
    </div>
  );
}

export default Pagination;