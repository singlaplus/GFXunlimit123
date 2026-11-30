import { fireEvent, render, screen, waitFor } from "@testing-library/react";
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
    const sortColumn = screen.getByLabelText("Sort contributors by");
    expect(sortColumn.options).toHaveLength(29);

    fireEvent.change(sortColumn, { target: { value: "full_name" } });
    const contributorNames = () => Array.from(
      document.querySelectorAll(".admin-contributors-table tbody tr td[data-label='Full name']"),
      (cell) => cell.textContent
    );
    expect(contributorNames()).toEqual(["Amy", "Zed"]);

    fireEvent.click(screen.getByRole("button", { name: "Switch to descending order" }));
    expect(contributorNames()).toEqual(["Zed", "Amy"]);
  });
});
