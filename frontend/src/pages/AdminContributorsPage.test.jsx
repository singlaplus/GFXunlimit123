import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import axios from "axios";
import AdminContributorsPage from "./AdminContributorsPage";
import { useStartupReadiness } from "../startup/StartupReadinessProvider";

jest.mock("axios");
jest.mock("../startup/StartupReadinessProvider", () => ({
  useStartupReadiness: jest.fn(),
}));

describe("AdminContributorsPage startup readiness", () => {
  const reportResource = jest.fn();
  let retryKey;

  beforeEach(() => {
    jest.clearAllMocks();
    retryKey = 0;
    useStartupReadiness.mockImplementation(() => ({
      reportResource,
      retryKey,
      routeId: "admin-contributors-route",
    }));
    axios.get.mockResolvedValue({ data: [] });
  });

  it("treats a valid empty response as ready", async () => {
    render(<AdminContributorsPage />);

    await waitFor(() => {
      expect(reportResource).toHaveBeenCalledWith(
        "adminContributors",
        "ready",
        "",
        "admin-contributors-route"
      );
    });
    expect(screen.getByText("No contributors found.")).toBeInTheDocument();
  });

  it("applies the dark theme class when dark mode is enabled", async () => {
    render(<AdminContributorsPage darkMode />);

    expect(await screen.findByRole("main", { name: "Contributors" })).toHaveClass("is-dark");
  });

  it("rejects malformed responses and retries the existing GET", async () => {
    axios.get.mockResolvedValueOnce({ data: { users: [] } });
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => {});
    const view = render(<AdminContributorsPage />);

    await waitFor(() => {
      expect(reportResource).toHaveBeenCalledWith(
        "adminContributors",
        "error",
        "Unable to load contributors. Please retry.",
        "admin-contributors-route"
      );
    });
    expect(screen.queryByText("No contributors found.")).not.toBeInTheDocument();

    axios.get.mockResolvedValueOnce({ data: [] });
    retryKey = 1;
    view.rerender(<AdminContributorsPage />);
    await waitFor(() => {
      expect(reportResource).toHaveBeenCalledWith(
        "adminContributors",
        "ready",
        "",
        "admin-contributors-route"
      );
    });
    expect(axios.get).toHaveBeenCalledTimes(2);
    consoleError.mockRestore();
  });

  it("supports choosing and reversing a sort column from the compact controls", async () => {
    axios.get.mockResolvedValueOnce({
      data: [
        { id: 2, full_name: "Zed", role: "contributor" },
        { id: 1, full_name: "Amy", role: "contributor" },
      ],
    });
    render(<AdminContributorsPage />);

    await screen.findByText("Zed");
    expect(screen.getByText("Total Contributors: 2")).toBeInTheDocument();
    expect(screen.queryByText("Total Assets: 2")).not.toBeInTheDocument();
    expect(screen.getAllByRole("columnheader")[0]).toHaveTextContent("Sr. No.");
    const sortColumn = screen.getByLabelText("Sort contributors by");
    expect(sortColumn.options).toHaveLength(32);

    fireEvent.change(sortColumn, { target: { value: "full_name" } });
    const contributorNames = () => Array.from(
      document.querySelectorAll(".admin-contributors-table tbody tr td[data-label='Full name']"),
      (cell) => cell.textContent
    );
    const serialNumbers = () => Array.from(
      document.querySelectorAll(".admin-contributors-table tbody tr td[data-label='Sr. No.']"),
      (cell) => cell.textContent
    );
    expect(contributorNames()).toEqual(["Amy", "Zed"]);
    expect(serialNumbers()).toEqual(["1", "2"]);

    fireEvent.click(screen.getByRole("button", { name: "Switch to descending order" }));
    expect(contributorNames()).toEqual(["Zed", "Amy"]);
    expect(serialNumbers()).toEqual(["1", "2"]);
  });

  it("shows monitoring status, expiry countdown, and support message counts", async () => {
    axios.get.mockResolvedValueOnce({
      data: [
        {
          id: 2,
          username: "monitored",
          role: "contributor",
          login_monitoring_active: true,
          login_monitoring_until: new Date(Date.now() + 2 * 86400_000).toISOString(),
          support_message_count: 3,
        },
        {
          id: 1,
          username: "unmonitored",
          role: "contributor",
          login_monitoring_active: false,
          login_monitoring_until: null,
          support_message_count: 0,
        },
      ],
    });

    render(<AdminContributorsPage />);

    expect(await screen.findByRole("columnheader", { name: "Monitoring active" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Monitoring expiry timer" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Support messages received" })).toBeInTheDocument();

    const monitoredRow = (await screen.findByText("monitored")).closest("tr");
    const unmonitoredRow = (await screen.findByText("unmonitored")).closest("tr");
    expect(within(monitoredRow).getByText("Active")).toBeInTheDocument();
    expect(within(monitoredRow).getByText(/remaining$/)).toBeInTheDocument();
    expect(within(monitoredRow).getByText("3")).toBeInTheDocument();
    expect(within(unmonitoredRow).getByText("Inactive")).toBeInTheDocument();
    expect(within(unmonitoredRow).getByText("—")).toBeInTheDocument();
    expect(within(unmonitoredRow).getByText("0")).toBeInTheDocument();
  });

  it("searches the requested contributor columns and filters the table", async () => {
    axios.get.mockResolvedValueOnce({
      data: [
        {
          id: 1,
          full_name: "Harper Search",
          username: "harper",
          email: "harper@example.com",
          role: "contributor",
          identity_number: "ID-42",
          custom_permissions: { upload_limit_value: 5, upload_limit_unit: "GB" },
          created_at: "2026-07-26",
          total_uploads: 36,
          total_downloads: 33,
          total_likes: 27,
          total_views: 541,
          total_earnings: 5.5,
          unpaid_earnings: 104.6,
        },
        {
          id: 2,
          full_name: "Other User",
          username: "other-user",
          email: "other@example.com",
          role: "contributor",
        },
      ],
    });

    render(<AdminContributorsPage />);
    const search = screen.getByRole("searchbox", { name: "Search contributors" });
    await screen.findByText("Harper Search");

    for (const query of [
      "Harper Search",
      "harper",
      "harper@example.com",
      "ID-42",
      "5 GB",
      "2026-07-26",
      "36",
      "33",
      "27",
      "541",
      "5.5",
      "104.6",
    ]) {
      fireEvent.change(search, { target: { value: query } });
      expect(screen.getByText("Harper Search")).toBeInTheDocument();
      expect(screen.queryByText("Other User")).not.toBeInTheDocument();
    }

    fireEvent.change(search, { target: { value: "contributor" } });
    expect(screen.getByText("Other User")).toBeInTheDocument();

    fireEvent.change(search, { target: { value: "no matching contributor" } });
    expect(screen.getByText("No contributors match your search.")).toBeInTheDocument();
  });

  it("opens the polished login security audit from the final table column", async () => {
    axios.get
      .mockResolvedValueOnce({ data: [{ id: 2, full_name: "Zed", username: "zed", role: "contributor" }] })
      .mockResolvedValueOnce({
        data: {
          user: { id: 2, username: "zed", role: "contributor" },
          state: {
            stage: "locked_30m",
            lock_until: "2026-12-06T12:00:00.000Z",
            cycle_started_at: "2026-12-06T11:00:00.000Z",
          },
          monitoring: {
            active: true,
            monitoringUntil: new Date(Date.now() + 2 * 86400_000).toISOString(),
          },
          attempts: [{
            id: 10,
            attempted_at: "2026-12-06T11:00:00.000Z",
            ip_address: "203.0.113.10",
            ip_geo_location: "Example City",
            ip_geo_map_url: "https://maps.example/attempt",
            browser_latitude: null,
            browser_longitude: null,
          }],
          messages: [],
        },
      });

    render(<AdminContributorsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Details" }));

    const dialog = await screen.findByRole("dialog", { name: "Login security details for zed" });
    expect(dialog).toHaveClass("login-security-modal");
    expect(await screen.findByText("CONTRIBUTOR SECURITY AUDIT")).toBeInTheDocument();
    expect(within(dialog).getByText("30-minute lock")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Monitoring time remaining")).toHaveTextContent(
      /Monitoring time left: \d+d \d{2}h \d{2}m \d{2}s/
    );
    expect(within(dialog).getByText("IP4 203.0.113.10")).toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: /Open IP map/ })).toHaveAttribute(
      "href",
      "https://maps.example/attempt"
    );
    expect(within(dialog).getByRole("button", { name: "Unblock login" })).toBeInTheDocument();
  });
});
