import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import axios from "axios";
import AdminCustomerCreditsPage from "./AdminCustomerCreditsPage";

jest.mock("axios");

beforeEach(() => {
  axios.get.mockReset();
  axios.get.mockResolvedValue({ data: [] });
});

test("shows a valid empty users response after loading completes", async () => {
  render(<AdminCustomerCreditsPage />);

  expect(await screen.findByText("No users found.")).toBeInTheDocument();
  expect(axios.get).toHaveBeenCalledTimes(1);
});

test("keeps customer details and delete action available in responsive table rows", async () => {
  axios.get.mockResolvedValueOnce({
    data: [{
      id: 12,
      full_name: "Test Customer",
      username: "testcustomer",
      email: "customer@example.com",
      role: "customer",
      credits: 250
    }]
  });
  render(<AdminCustomerCreditsPage />);

  const name = await screen.findByText("Test Customer");
  const table = name.closest("table");

  expect(name.closest("td")).toHaveAttribute("data-label", "Name");
  expect(within(table).getByText("customer@example.com")).toBeInTheDocument();
  fireEvent.click(within(table).getByRole("button", { name: "Delete Credits" }));

  expect(await screen.findByText(/Enter the credits to delete from testcustomer/)).toBeInTheDocument();
});

test("sorts customer fields and orders available credits numerically", async () => {
  axios.get.mockResolvedValueOnce({
    data: [
      { id: 1, full_name: "Zoe", username: "zoe", email: "zoe@example.com", role: "customer", credits: 10 },
      { id: 2, full_name: "amy", username: "amy", email: "amy@example.com", role: "admin", credits: 2 },
      { id: 3, full_name: "Ben", username: "ben", email: "ben@example.com", role: "contributor", credits: 100 }
    ]
  });
  const { container } = render(<AdminCustomerCreditsPage />);
  await screen.findByText("Zoe");
  const table = container.querySelector("table");
  const getNames = () => [...table.querySelectorAll("tbody tr")].map((row) => row.cells[0].textContent);
  const getCredits = () => [...table.querySelectorAll("tbody tr")].map((row) => row.cells[4].textContent.trim());
  const getColumnValues = (index) => [...table.querySelectorAll("tbody tr")].map((row) => row.cells[index].textContent);

  fireEvent.click(screen.getByRole("button", { name: "Sort by Name" }));
  expect(getNames()).toEqual(["amy", "Ben", "Zoe"]);
  expect(table.querySelector("th[aria-sort='ascending']")).toHaveTextContent("Name");

  fireEvent.click(screen.getByRole("button", { name: "Sort by Name" }));
  expect(getNames()).toEqual(["Zoe", "Ben", "amy"]);

  fireEvent.change(screen.getByRole("combobox", { name: "Sort by" }), { target: { value: "credits" } });
  expect(getCredits()).toEqual(["2", "10", "100"]);

  fireEvent.click(screen.getByRole("button", { name: "Switch to descending order" }));
  expect(getCredits()).toEqual(["100", "10", "2"]);

  for (const { label, index, values } of [
    { label: "Username", index: 1, values: ["amy", "ben", "zoe"] },
    { label: "Email", index: 2, values: ["amy@example.com", "ben@example.com", "zoe@example.com"] },
    { label: "Role", index: 3, values: ["admin", "contributor", "customer"] }
  ]) {
    fireEvent.click(screen.getByRole("button", { name: `Sort by ${label}` }));
    expect(getColumnValues(index)).toEqual(values);
  }
});

test("rejects malformed customer-credit responses and retries only the GET", async () => {
  axios.get.mockResolvedValueOnce({ data: { users: [] } });
  render(<AdminCustomerCreditsPage />);

  expect(await screen.findByRole("alert")).toHaveTextContent("Customer credits response was invalid.");
  expect(screen.queryByText("No users found.")).not.toBeInTheDocument();

  axios.get.mockResolvedValueOnce({ data: [] });
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));

  await waitFor(() => {
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText("No users found.")).toBeInTheDocument();
  });
  expect(axios.get).toHaveBeenCalledTimes(2);
  expect(axios.post).not.toHaveBeenCalled();
  expect(axios.put).not.toHaveBeenCalled();
  expect(axios.delete).not.toHaveBeenCalled();
});
