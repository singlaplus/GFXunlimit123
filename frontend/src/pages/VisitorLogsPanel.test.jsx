import { fireEvent, render, screen, within } from "@testing-library/react";
import axios from "axios";
import VisitorLogsPanel from "./VisitorLogsPanel";
import { getIndiaDateKey } from "../utils/indiaTime";

jest.mock("axios");

describe("VisitorLogsPanel location details", () => {
  beforeEach(() => {
    axios.get.mockImplementation((url) => {
      if (url.includes(`/admin/visitor-logs/${getIndiaDateKey()}?`)) {
        return Promise.resolve({
          data: {
            date: getIndiaDateKey(),
            logs: [{
              visitedAt: "2026-12-13T04:00:00.000Z",
              visitedUrl: "http://localhost:3000/",
              country: "India",
              state: "Karnataka",
              city: "Bengaluru",
              visitCount: 1,
            }],
            totalVisits: 1,
            page: 1,
            pageSize: 100,
          },
        });
      }

      return Promise.resolve({
        data: {
          rows: [{ date: getIndiaDateKey(), visits: 1, previousVisits: 0 }],
          totalVisits: 1,
          totalUniqueUrls: 1,
          totalUniqueVisitors: 1,
          totalMonths: 1,
          page: 1,
          pageSize: 100,
        },
      });
    });
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it("shows visitor country, state/province, and city after the time column", async () => {
    render(<VisitorLogsPanel filters={{ range: "30d" }} />);

    fireEvent.click(await screen.findByRole("button", { name: /Show visits for/ }));

    const dialog = await screen.findByRole("dialog", { name: /Visitor logs for/ });
    const headers = Array.from(dialog.querySelectorAll("thead th"))
      .map((header) => header.textContent.replace(/[↑↓↕]/g, "").trim());

    expect(headers).toEqual([
      "Sr No",
      "Date",
      "Time (IST)",
      "Country",
      "State/Province",
      "City",
      "Visited URL",
      "Visit Count",
    ]);
    expect(dialog).toHaveTextContent("India");
    expect(dialog).toHaveTextContent("Karnataka");
    expect(dialog).toHaveTextContent("Bengaluru");
    for (const column of ["Date", "Country", "State/Province", "City"]) {
      fireEvent.click(within(dialog).getByRole("button", { name: new RegExp(column) }));
      expect(within(dialog).getByRole("columnheader", { name: new RegExp(column) }))
        .toHaveAttribute("aria-sort", "ascending");
    }
    expect(screen.getByRole("link", { name: "http://localhost:3000/" }))
      .toHaveAttribute("title", "http://localhost:3000/");
  });
});
