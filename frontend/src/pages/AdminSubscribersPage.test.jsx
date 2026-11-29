import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import axios from "axios";
import AdminSubscribersPage from "./AdminSubscribersPage";

jest.mock("axios");

beforeEach(() => {
  axios.get.mockReset();
  axios.get.mockImplementation(() => Promise.resolve({ data: [] }));
});

test("shows the valid empty subscriber state after loading succeeds", async () => {
  render(<AdminSubscribersPage />);

  expect(await screen.findByText("No subscribed customers found.")).toBeInTheDocument();
  expect(axios.get.mock.calls.filter(([url]) => url.includes("/admin/custom-subscriptions"))).toHaveLength(1);
});

test("shows subscriber load failures and retries only the essential GET", async () => {
  axios.get.mockImplementation((url) => (
    url.includes("/admin/custom-subscriptions")
      ? Promise.reject(new Error("Unavailable"))
      : Promise.resolve({ data: [] })
  ));
  render(<AdminSubscribersPage />);

  expect(await screen.findByRole("alert")).toHaveTextContent("Unavailable");
  expect(screen.queryByText("No subscribed customers found.")).not.toBeInTheDocument();

  axios.get.mockImplementation(() => Promise.resolve({ data: [] }));
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));

  await waitFor(() => {
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText("No subscribed customers found.")).toBeInTheDocument();
  });
  expect(axios.get.mock.calls.filter(([url]) => url.includes("/admin/custom-subscriptions"))).toHaveLength(2);
  expect(axios.post).not.toHaveBeenCalled();
  expect(axios.put).not.toHaveBeenCalled();
  expect(axios.delete).not.toHaveBeenCalled();
});

test("rejects malformed subscriber responses instead of showing an empty state", async () => {
  axios.get.mockImplementation((url) => (
    url.includes("/admin/custom-subscriptions")
      ? Promise.resolve({ data: { subscribers: [] } })
      : Promise.resolve({ data: [] })
  ));
  render(<AdminSubscribersPage />);

  expect(await screen.findByRole("alert")).toHaveTextContent("Subscribers response was invalid.");
  expect(screen.queryByText("No subscribed customers found.")).not.toBeInTheDocument();
});

test("renders labeled subscriber cells for the responsive card layout", async () => {
  axios.get.mockImplementation((url) => (
    url.includes("/admin/custom-subscriptions")
      ? Promise.resolve({
        data: [{
          id: 12,
          customer_name: "Mira",
          customer_email: "mira@example.com",
          base_plan: "Personal",
          status: "pending",
          created_at: "2026-10-03T00:00:00.000Z",
          custom_end_date: "2026-11-02T00:00:00.000Z",
          remaining_downloads: 5,
        }]
      })
      : Promise.resolve({ data: [] })
  ));
  render(<AdminSubscribersPage />);

  await screen.findByText("Mira");
  const subscriberRow = screen.getByText("Mira").closest("tr");
  expect(subscriberRow.querySelector('[data-label="Customer"]')).toBeInTheDocument();
  expect(subscriberRow.querySelector('[data-label="Remaining Downloads"]')).toHaveTextContent("5");
  expect(subscriberRow.querySelector('[data-label="Actions"]')).toHaveTextContent("Approve");
});

test("formats the submitted timestamp in IST in subscriber details", async () => {
  const submittedAt = "2026-10-03T06:04:38.679Z";
  axios.get.mockImplementation((url) => {
    if (url.includes("/details")) {
      return Promise.resolve({
        data: {
          subscription: {
            id: 12,
            customer_name: "Mira",
            customer_email: "mira@example.com",
            base_plan: "Personal",
            status: "pending",
            custom_end_date: "2026-11-02T00:00:00.000Z",
            custom_pricing: { submitted_at: submittedAt },
          },
          order: null,
          payments: [],
        },
      });
    }
    return Promise.resolve({
      data: url.includes("/admin/custom-subscriptions")
        ? [{ id: 12, customer_name: "Mira", customer_email: "mira@example.com", status: "pending" }]
        : [],
    });
  });
  render(<AdminSubscribersPage />);

  await screen.findByText("Mira");
  fireEvent.click(screen.getByRole("button", { name: "Details" }));

  expect(await screen.findByText(/11:34\s*AM.*IST/i)).toBeInTheDocument();
  expect(screen.queryByText(submittedAt)).not.toBeInTheDocument();
});
