import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import axios from "axios";
import CompanyPage from "./CompanyPage";

jest.mock("axios");
jest.mock("../startup/StartupReadinessProvider", () => ({
  useStartupReadiness: () => ({
    reportResource: jest.fn(),
    retryKey: 0,
    routeId: ""
  })
}));

const HERO_URL = "/api/files/branding/aboutHero-test.png";

beforeEach(() => {
  axios.get.mockReset();
  axios.post.mockReset();
  axios.delete.mockReset();
  localStorage.clear();
  document.cookie = "authToken=; Max-Age=0; path=/";
  document.cookie = "session_id=; Max-Age=0; path=/";
});

afterEach(() => {
  jest.restoreAllMocks();
});

test("renders the saved company-page hero image from the branding config", async () => {
  axios.get.mockResolvedValue({ data: { aboutHero: HERO_URL } });

  render(<CompanyPage slug="about" />);

  expect(await screen.findByRole("img", { name: "About page hero" })).toHaveAttribute("src", HERO_URL);
  expect(screen.queryByRole("button", { name: "Delete uploaded image" })).not.toBeInTheDocument();
});

test("uploads the company-page hero with admin auth and saves its server URL", async () => {
  localStorage.setItem("token", "admin-session-token");
  localStorage.setItem("userRole", "admin");
  axios.get.mockResolvedValue({ data: {} });
  axios.post.mockResolvedValue({ data: { aboutHero: HERO_URL } });

  const { container } = render(<CompanyPage slug="about" />);
  const fileInput = container.querySelector('input[type="file"]');
  const imageFile = new File(["hero image"], "about-hero.png", { type: "image/png" });

  fireEvent.change(fileInput, { target: { files: [imageFile] } });

  await waitFor(() => expect(axios.post).toHaveBeenCalledTimes(1));
  expect(axios.post).toHaveBeenCalledWith(
    expect.stringContaining("/admin/branding"),
    expect.any(FormData),
    expect.objectContaining({
      headers: { Authorization: "Bearer admin-session-token" },
      withCredentials: true
    })
  );
  expect(axios.post.mock.calls[0][1].get("aboutHero").name).toBe("about-hero.png");
  expect(await screen.findByRole("img", { name: "About page hero" })).toHaveAttribute("src", HERO_URL);
  expect(screen.getByRole("button", { name: "Delete uploaded image" })).toBeEnabled();

  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => {
    const saved = JSON.parse(localStorage.getItem("company-page-content"));
    expect(saved.about.heroImage).toBe(HERO_URL);
  });
});

test("allows admins to delete the hero image and restore the default artwork", async () => {
  localStorage.setItem("token", "admin-session-token");
  localStorage.setItem("userRole", "admin");
  axios.get.mockResolvedValue({ data: { aboutHero: HERO_URL } });
  axios.delete.mockResolvedValue({ data: {} });
  jest.spyOn(window, "confirm").mockReturnValue(true);

  render(<CompanyPage slug="about" />);
  await screen.findByRole("img", { name: "About page hero" });
  const deleteButton = screen.getByRole("button", { name: "Delete uploaded image" });
  expect(deleteButton).toBeEnabled();
  fireEvent.click(deleteButton);

  await waitFor(() => {
    expect(axios.delete).toHaveBeenCalledWith(
      expect.stringContaining("/admin/branding/company-page-hero/about"),
      expect.objectContaining({
        headers: { Authorization: "Bearer admin-session-token" },
        withCredentials: true
      })
    );
    expect(screen.queryByRole("img", { name: "About page hero" })).not.toBeInTheDocument();
  });
  expect(document.querySelector(".company-page-about-art")).toBeInTheDocument();
  expect(JSON.parse(localStorage.getItem("company-page-content")).about.heroImage).toBeNull();
});
