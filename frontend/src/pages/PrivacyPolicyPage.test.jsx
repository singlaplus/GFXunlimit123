import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import axios from "axios";
import PrivacyPolicyPage from "./PrivacyPolicyPage";
import { copyPrivacyPolicyContent } from "./privacyPolicyContent";

jest.mock("axios");

describe("PrivacyPolicyPage", () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem("token", "admin-token");
    axios.get.mockReset();
    axios.put.mockReset();
    axios.post.mockReset();
    axios.delete.mockReset();
    axios.get.mockResolvedValue({ data: { content: null } });
    axios.put.mockImplementation((_url, content) => Promise.resolve({ data: { content } }));
    axios.post.mockImplementation(async (_url, formData) => {
      const field = [...formData.keys()][0];
      return { data: { [field]: `/api/files/branding/${formData.get(field).name}` } };
    });
    axios.delete.mockResolvedValue({ data: { deleted: true } });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("shows page customization controls only to an admin", async () => {
    const { rerender } = render(<PrivacyPolicyPage isAdmin={false} />);

    expect(await screen.findByRole("navigation", { name: "Privacy Policy sections" })).toBeInTheDocument();
    expect(screen.queryByRole("complementary", { name: "Privacy Policy customization" })).not.toBeInTheDocument();

    rerender(<PrivacyPolicyPage isAdmin />);

    expect(await screen.findByRole("complementary", { name: "Privacy Policy customization" })).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Page customization menu" })).toBeInTheDocument();
  });

  it("previews admin edits and saves them for all visitors", async () => {
    render(<PrivacyPolicyPage isAdmin />);

    const titleInput = await screen.findByLabelText("Page title");
    fireEvent.change(titleInput, { target: { value: "Updated Privacy Policy" } });
    expect(screen.getByRole("heading", { name: "Updated Privacy Policy" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Save for all visitors" }));

    await waitFor(() => {
      expect(axios.put).toHaveBeenCalledWith(
        expect.stringContaining("/admin/privacy-policy/content"),
        expect.objectContaining({ hero: expect.objectContaining({ title: "Updated Privacy Policy" }) }),
        expect.objectContaining({ headers: { Authorization: "Bearer admin-token" } })
      );
    });
    expect(await screen.findByRole("status")).toHaveTextContent("Published. All visitors will see these changes.");
  });

  it("lets admins choose a last-updated date from the styled calendar", async () => {
    render(<PrivacyPolicyPage isAdmin />);

    fireEvent.click(await screen.findByRole("button", { name: "Last updated: November 28, 2026" }));

    expect(screen.getByRole("dialog", { name: "Choose last updated date" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "November 2026" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Next month" }));
    expect(screen.getByRole("heading", { name: "December 2026" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Previous month" }));
    fireEvent.click(screen.getByRole("button", { name: "November 29, 2026" }));

    expect(screen.getByText("November 29, 2026", { selector: "time" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Last updated: November 29, 2026" })).toBeInTheDocument();
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
  });

  it("previews and publishes an uploaded PNG card icon", async () => {
    const { container } = render(<PrivacyPolicyPage isAdmin />);
    const file = new File([
      Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/yL8AAAAASUVORK5CYII=",
        "base64"
      )
    ], "privacy-icon.png", { type: "image/png" });

    const fileInput = await screen.findByLabelText("Upload card icon image");
    expect(fileInput).toHaveAttribute("accept", "image/png,image/jpeg");
    fireEvent.change(fileInput, { target: { files: [file] } });

    const preview = await screen.findByRole("img", { name: "Card icon preview" });
    expect(preview).toHaveAttribute("src", "/api/files/branding/privacy-icon.png");
    expect(container.querySelector(".privacy-policy-hero-card-icon img").getAttribute("src"))
      .toBe(preview.getAttribute("src"));

    fireEvent.click(screen.getByRole("button", { name: "Save for all visitors" }));
    await waitFor(() => {
      expect(axios.put).toHaveBeenCalledWith(
        expect.stringContaining("/admin/privacy-policy/content"),
        expect.objectContaining({
          hero: expect.objectContaining({
            cardIconImage: "/api/files/branding/privacy-icon.png"
          })
        }),
        expect.objectContaining({ headers: { Authorization: "Bearer admin-token" } })
      );
    });
  });

  it.each(["privacy-icon.jpg", "privacy-icon.jpeg"])("previews and publishes JPEG card icon %s", async (fileName) => {
    render(<PrivacyPolicyPage isAdmin />);
    const file = new File(["jpeg image"], fileName, { type: "image/jpeg" });

    fireEvent.change(await screen.findByLabelText("Upload card icon image"), { target: { files: [file] } });

    const preview = await screen.findByRole("img", { name: "Card icon preview" });
    expect(preview).toHaveAttribute("src", `/api/files/branding/${fileName}`);

    fireEvent.click(screen.getByRole("button", { name: "Save for all visitors" }));
    await waitFor(() => {
      expect(axios.put).toHaveBeenCalledWith(
        expect.stringContaining("/admin/privacy-policy/content"),
        expect.objectContaining({
          hero: expect.objectContaining({
            cardIconImage: `/api/files/branding/${fileName}`
          })
        }),
        expect.objectContaining({ headers: { Authorization: "Bearer admin-token" } })
      );
    });
  });

  it("rejects unsupported card icon uploads", async () => {
    render(<PrivacyPolicyPage isAdmin />);
    const file = new File(["not an image"], "privacy-icon.gif", { type: "image/gif" });

    fireEvent.change(await screen.findByLabelText("Upload card icon image"), { target: { files: [file] } });

    expect(await screen.findByRole("alert")).toHaveTextContent("Choose a JPG or PNG image for the card icon.");
  });

  it("previews and publishes a hero background image without changing its colors", async () => {
    const file = new File([
      Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/yL8AAAAASUVORK5CYII=",
        "base64"
      )
    ], "hero-background.png", { type: "image/png" });
    const { container } = render(<PrivacyPolicyPage isAdmin />);

    fireEvent.change(await screen.findByLabelText("Upload hero background image"), { target: { files: [file] } });

    const preview = await screen.findByRole("img", { name: "Hero background preview" });
    expect(preview).toHaveAttribute("src", "/api/files/branding/hero-background.png");
    expect(container.querySelector(".privacy-policy-hero-background").getAttribute("src"))
      .toBe(preview.getAttribute("src"));

    fireEvent.click(screen.getByRole("button", { name: "Appearance" }));
    expect(container.querySelector(".privacy-policy-editor-color input")).toHaveValue("#081a2b");
    fireEvent.click(screen.getByRole("button", { name: "Hero header" }));
    fireEvent.click(screen.getByRole("button", { name: "Save for all visitors" }));

    await waitFor(() => {
      expect(axios.put).toHaveBeenCalledWith(
        expect.stringContaining("/admin/privacy-policy/content"),
        expect.objectContaining({
          hero: expect.objectContaining({
            backgroundImage: "/api/files/branding/hero-background.png"
          }),
          appearance: expect.objectContaining({ heroStart: "#081a2b" })
        }),
        expect.objectContaining({ headers: { Authorization: "Bearer admin-token" } })
      );
    });
  });

  it("moves previously saved data URL images into shared branding storage for admins", async () => {
    const savedContent = copyPrivacyPolicyContent();
    const imageBytes = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/yL8AAAAASUVORK5CYII=",
      "base64"
    );
    savedContent.hero.backgroundImage = `data:image/png;base64,${imageBytes.toString("base64")}`;
    axios.get.mockResolvedValue({ data: { content: savedContent } });
    render(<PrivacyPolicyPage isAdmin />);

    await waitFor(() => {
      expect(axios.put).toHaveBeenCalledWith(
        expect.stringContaining("/admin/privacy-policy/content"),
        expect.objectContaining({
          hero: expect.objectContaining({
            backgroundImage: "/api/files/branding/privacy-policy-backgroundImage.png"
          })
        }),
        expect.objectContaining({ headers: { Authorization: "Bearer admin-token" } })
      );
    });
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Existing images moved to the shared branding folder."
    );
  });

  it("deletes a replaced branding image after the new content is published", async () => {
    const savedContent = copyPrivacyPolicyContent();
    savedContent.hero.cardIconImage = "/api/files/branding/old-card-icon.jpg";
    axios.get.mockResolvedValue({ data: { content: savedContent } });
    render(<PrivacyPolicyPage isAdmin />);

    fireEvent.click(await screen.findByRole("button", { name: "Remove image" }));
    fireEvent.click(screen.getByRole("button", { name: "Save for all visitors" }));

    await waitFor(() => {
      expect(axios.delete).toHaveBeenCalledWith(
        expect.stringContaining("/admin/branding/page-content-image/privacy-policy/cardIconImage"),
        expect.objectContaining({ data: { imageUrl: savedContent.hero.cardIconImage } })
      );
    });
  });

  it("deletes a published hero image when restoring defaults", async () => {
    const savedContent = copyPrivacyPolicyContent();
    savedContent.hero.title = "Custom published policy";
    savedContent.hero.backgroundImage = "/api/files/branding/policy-hero.png";
    axios.get.mockResolvedValue({ data: { content: savedContent } });
    jest.spyOn(window, "confirm").mockReturnValue(true);
    const { container } = render(<PrivacyPolicyPage isAdmin />);

    await waitFor(() => expect(screen.getByLabelText("Page title")).toHaveValue("Custom published policy"));
    expect(container.querySelector(".privacy-policy-hero-background")).toHaveAttribute(
      "src",
      savedContent.hero.backgroundImage
    );
    fireEvent.click(screen.getByRole("button", { name: "Restore defaults" }));

    await waitFor(() => {
      expect(axios.put).toHaveBeenCalledWith(
        expect.stringContaining("/admin/privacy-policy/content"),
        expect.objectContaining({
          hero: expect.objectContaining({
            title: "Custom published policy",
            backgroundImage: ""
          })
        }),
        expect.objectContaining({ headers: { Authorization: "Bearer admin-token" } })
      );
      expect(screen.getByLabelText("Page title")).toHaveValue("Privacy Policy");
      expect(container.querySelector(".privacy-policy-hero-background")).not.toBeInTheDocument();
    });
    expect(window.confirm).toHaveBeenCalledWith(
      "Reset this page and permanently delete its uploaded hero and card icon images?"
    );
    expect(axios.delete).toHaveBeenCalledWith(
      expect.stringContaining("/admin/branding/page-content-image/privacy-policy/backgroundImage"),
      expect.objectContaining({ data: { imageUrl: savedContent.hero.backgroundImage } })
    );
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Default content restored and uploaded images deleted. Save to apply the content."
    );
  });

  it("keeps the published hero image when deleting it during reset fails", async () => {
    const savedContent = copyPrivacyPolicyContent();
    savedContent.hero.backgroundImage = "/api/files/branding/policy-hero.png";
    axios.get.mockResolvedValue({ data: { content: savedContent } });
    axios.put.mockRejectedValue(new Error("network unavailable"));
    jest.spyOn(window, "confirm").mockReturnValue(true);
    jest.spyOn(console, "error").mockImplementation(() => {});
    const { container } = render(<PrivacyPolicyPage isAdmin />);

    await waitFor(() => {
      expect(container.querySelector(".privacy-policy-hero-background")).toHaveAttribute(
        "src",
        savedContent.hero.backgroundImage
      );
    });
    fireEvent.click(screen.getByRole("button", { name: "Restore defaults" }));

    await waitFor(() => expect(axios.put).toHaveBeenCalled());
    expect(await screen.findByRole("alert")).toHaveTextContent("network unavailable");
    await waitFor(() => {
      expect(container.querySelector(".privacy-policy-hero-background")).toHaveAttribute(
        "src",
        savedContent.hero.backgroundImage
      );
    });
  });
});
