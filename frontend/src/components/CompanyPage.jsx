import { API_BASE_URL } from "../utils/apiBaseUrl.js";
import { useEffect, useRef, useState } from "react";
import axios from "axios";
import { buildAuthHeaders, hasActiveSession } from "../utils/authSession";
import { getIndiaDateKey } from "../utils/indiaTime";
import { useStartupReadiness } from "../startup/StartupReadinessProvider";
import "./CompanyPage.css";

const createDefaultButtons = () => [
  {
    id: "default-button",
    label: "Explore Assets",
    link: "/explore",
    textColor: "#0f1724",
    backgroundColor: "#ffffff"
  }
];

const PLAN_DURATION_ORDER = ["monthly", "3_months", "6_months", "1_year", "yearly", "limited"];
const PLAN_DURATION_LABELS = {
  monthly: "Month",
  "3_months": "3 Months",
  "6_months": "6 Months",
  "1_year": "Yearly",
  yearly: "Yearly",
  limited: "Limited time"
};

const pageContent = {
  about: {
    title: "About GFXunlimit",
    eyebrow: "Trusted by creators, agencies, and global brands",
    intro:
      "GFXunlimit is a premium digital marketplace built for teams that need striking visuals, fast delivery, and reliable licensing. We combine curated content with a polished contributor experience so every asset feels professional and production-ready.",
    highlights: [
      "Curated collections for marketing, web, editorial, and product storytelling",
      "A global contributor network with strict quality standards",
      "Flexible access for businesses that need consistent visual output"
    ],
    stats: [
      { label: "Assets curated", value: "50K+" },
      { label: "Active contributors", value: "2.5K" },
      { label: "Global clients", value: "1.2K" }
    ],
    footerTitle: "Built for ambitious brands",
    heroImage: null,
    buttons: createDefaultButtons()
  },
  pricing: {
    title: "Simple pricing for every team",
    eyebrow: "Choose a plan that grows with your workflow",
    intro:
      "Whether you are a solo creator or a large marketing team, our pricing is designed to stay transparent, flexible, and simple. Start small and scale without friction.",
    highlights: [
      "Starter access for independent creators and freelancers",
      "Team plans with shared libraries and prioritized support",
      "Enterprise licensing for high-volume campaigns and multi-brand use"
    ],
    stats: [
      { label: "Starter", value: "$19/mo" },
      { label: "Team", value: "$99/mo" },
      { label: "Enterprise", value: "Custom" }
    ],
    footerTitle: "No hidden fees. No surprises.",
    heroImage: null,
    buttons: createDefaultButtons()
  },
  careers: {
    title: "Join the team at GFXunlimit",
    eyebrow: "Build the next generation of creative infrastructure",
    intro:
      "We are hiring world-class designers, developers, operations specialists, and community builders who want to shape the future of digital content creation.",
    highlights: [
      "Remote-first culture with global collaboration",
      "High-impact roles across product, engineering, and content",
      "Competitive compensation, mentorship, and growth opportunities"
    ],
    stats: [
      { label: "Open roles", value: "18" },
      { label: "Remote teams", value: "8" },
      { label: "Growth path", value: "Fast" }
    ],
    footerTitle: "Bring your talent to a company that scales with purpose.",
    heroImage: null,
    buttons: createDefaultButtons()
  },
  contact: {
    title: "Contact GFXunlimit",
    eyebrow: "Let's talk about your next creative launch",
    intro:
      "Need help choosing a plan, onboarding your team, or learning more about our marketplace? Reach out to our team and we will guide you through the right next step.",
    highlights: [
      "Email: hello@gfxunlimit.com",
      "Phone: +1 (800) 555-0148",
      "Hours: Mon–Fri, 1:30 PM to 11:30 PM IST"
    ],
    stats: [
      { label: "Response time", value: "< 1 hr" },
      { label: "Support channels", value: "Email + Chat" },
      { label: "Coverage", value: "24/7" }
    ],
    footerTitle: "We are ready when you are.",
    heroImage: null,
    buttons: createDefaultButtons()
  }
};

const COMPANY_PAGE_HERO_FIELDS = {
  about: "aboutHero",
  pricing: "pricingHero",
  careers: "careersHero",
  contact: "contactHero"
};

const getCompanyPageHeroField = (slug) => COMPANY_PAGE_HERO_FIELDS[slug] || null;

const cloneContent = (source) => ({
  ...source,
  highlights: [...(source.highlights || [])],
  stats: (source.stats || []).map((item) => ({ ...item })),
  buttons: (source.buttons || []).map((button) => ({ ...button }))
});

const getStoredPageContent = (slug) => {
  try {
    const raw = localStorage.getItem("company-page-content");
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.[slug] || null;
  } catch (err) {
    console.error("Failed to load company page content", err);
    return null;
  }
};

const buildContentState = (slug, savedContent = getStoredPageContent(slug)) => {
  const baseContent = pageContent[slug] || pageContent.about;
  const merged = savedContent ? { ...baseContent, ...savedContent } : baseContent;
  return cloneContent({
    ...merged,
    highlights: savedContent?.highlights || baseContent.highlights || [],
    stats: savedContent?.stats || baseContent.stats || [],
    buttons: savedContent?.buttons || baseContent.buttons || createDefaultButtons(),
    heroImage: savedContent?.heroImage || baseContent.heroImage || null
  });
};

const buildDefaultContentState = (slug) => cloneContent(pageContent[slug] || pageContent.about);

export default function CompanyPage({ slug = "about" }) {
  const { reportResource, retryKey, routeId } = useStartupReadiness();
  const [content, setContent] = useState(() => buildContentState(slug));
  const [subscriptionPlans, setSubscriptionPlans] = useState([]);
  const [selectedPlanDurations, setSelectedPlanDurations] = useState({});
  const [selectedCurrency, setSelectedCurrency] = useState("INR");
  const [saveMessage, setSaveMessage] = useState("");
  const [serverHeroImage, setServerHeroImage] = useState("");
  const [serverHeroImageLoaded, setServerHeroImageLoaded] = useState(false);
  const [heroImageUploadError, setHeroImageUploadError] = useState("");
  const [isUploadingHeroImage, setIsUploadingHeroImage] = useState(false);
  const [isDeletingHeroImage, setIsDeletingHeroImage] = useState(false);
  const heroImageRequestId = useRef(0);
  const [showCustomPlansModal, setShowCustomPlansModal] = useState(false);
  const [customPlanForm, setCustomPlanForm] = useState({
    name: "",
    mobileNumber: "",
    email: "",
    assetsPerMonth: "",
    assetPrice: "",
    teamSize: "",
    planDuration: "1_month"
  });
  const [otpCode, setOtpCode] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [otpVerified, setOtpVerified] = useState(false);
  const [otpMessage, setOtpMessage] = useState("");
  const [otpVerificationToken, setOtpVerificationToken] = useState("");
  const isLoggedIn = hasActiveSession();
  const storedRole = String(
    typeof window !== "undefined" ? localStorage.getItem("userRole") || "" : ""
  ).toLowerCase();
  const isContributor = Boolean(isLoggedIn && storedRole === "contributor");
  const visibleButtons = (content.buttons || []).filter((button) => {
    const label = String(button.label || "").toLowerCase();
    const isExploreButton = button.link === "/explore" || label.includes("explore");
    return !isContributor || !isExploreButton;
  });
  const heroImageForDisplay = serverHeroImage || (serverHeroImageLoaded ? null : content.heroImage);
  const hasSideHeroImage = (slug === "careers" || slug === "contact") && Boolean(heroImageForDisplay);
  const isAdmin = isLoggedIn && String(localStorage.getItem("userRole") || "").toLowerCase() === "admin";

  useEffect(() => {
    setContent(buildContentState(slug));
  }, [slug]);

  useEffect(() => {
    let active = true;
    const requestId = ++heroImageRequestId.current;
    const heroField = getCompanyPageHeroField(slug);
    setServerHeroImage("");
    setServerHeroImageLoaded(false);
    if (!heroField) {
      setServerHeroImageLoaded(true);
      return () => { active = false; };
    }

    axios.get(`${API_BASE_URL}/branding`)
      .then((response) => {
        if (!active || requestId !== heroImageRequestId.current) return;
        const imageUrl = response.data?.[heroField];
        setServerHeroImage(typeof imageUrl === "string" ? imageUrl : "");
        setServerHeroImageLoaded(true);
      })
      .catch((error) => {
        if (!active) return;
        console.error(`Failed to load the ${slug} hero image`, error);
      });

    return () => { active = false; };
  }, [slug]);

  useEffect(() => {
    let active = true;
    const cachedContent = getStoredPageContent(slug);
    axios.get(`${API_BASE_URL}/company-pages/${encodeURIComponent(slug)}/content`)
      .then(async (response) => {
        if (!active) return;
        const savedContent = response.data?.content;
        if (savedContent && typeof savedContent === "object" && !Array.isArray(savedContent)) {
          setContent(buildContentState(slug, savedContent));
          return;
        }
        if (!isAdmin || !cachedContent) {
          setContent(buildContentState(slug, null));
          return;
        }

        try {
          const migrationContent = buildContentState(slug, cachedContent);
          const migration = await axios.post(
            `${API_BASE_URL}/admin/company-pages/${encodeURIComponent(slug)}/content/migrate`,
            migrationContent,
            { headers: buildAuthHeaders(), withCredentials: true }
          );
          if (!active) return;
          setContent(buildContentState(slug, migration.data?.content || migrationContent));
        } catch (error) {
          if (!active) return;
          console.error(`Failed to sync saved ${slug} page content`, error);
          setSaveMessage(error.response?.data?.error || "Could not sync saved page content across browsers.");
          setContent(buildContentState(slug, cachedContent));
        }
      })
      .catch((error) => {
        if (!active) return;
        console.error(`Failed to load saved ${slug} page content`, error);
        setContent(buildContentState(slug, cachedContent));
      });

    return () => { active = false; };
  }, [slug, isAdmin]);

  useEffect(() => {
    if (slug !== "pricing") return;
    let active = true;
    reportResource("subscriptionPlans", "loading", "", routeId);
    axios.get(`${API_BASE_URL}/subscription-plans`)
      .then((response) => {
        if (!Array.isArray(response.data)) {
          throw new Error("Subscription plans response was invalid.");
        }
        if (!active) return;
        const plans = response.data;
        setSubscriptionPlans(plans);
        const availableCurrencies = [...new Set(plans.flatMap((plan) => Object.keys(plan.pricing?.currency_prices || {}).concat(plan.pricing?.currency || [])))];
        setSelectedCurrency((previous) => availableCurrencies.includes(previous) ? previous : (availableCurrencies[0] || "INR"));
        setSelectedPlanDurations((previous) => Object.fromEntries(plans.map((plan) => {
          const durations = Object.keys(plan.plan_settings?.durations || {});
          return [plan.id, previous[plan.id] || durations[0] || plan.plan_settings?.duration || "monthly"];
        })));
        reportResource("subscriptionPlans", "ready", "", routeId);
      })
      .catch((err) => {
        if (!active) return;
        console.error("Failed to load subscription plans", err);
        reportResource("subscriptionPlans", "error", "Unable to load subscription plans. Please retry.", routeId);
      });
    return () => { active = false; };
  }, [slug, reportResource, retryKey, routeId]);

  const handleFieldChange = (field, value) => {
    setContent((prev) => ({ ...prev, [field]: value }));
  };

  const handleHighlightsChange = (value) => {
    const nextHighlights = value
      .split("\n")
      .map((item) => item.trim())
      .filter(Boolean);

    setContent((prev) => ({ ...prev, highlights: nextHighlights }));
  };

  const handleStatChange = (index, field, value) => {
    setContent((prev) => ({
      ...prev,
      stats: prev.stats.map((item, itemIndex) => (itemIndex === index ? { ...item, [field]: value } : item))
    }));
  };

  const handleButtonChange = (index, field, value) => {
    setContent((prev) => ({
      ...prev,
      buttons: prev.buttons.map((button, buttonIndex) => (buttonIndex === index ? { ...button, [field]: value } : button))
    }));
  };

  const addButton = () => {
    setContent((prev) => ({
      ...prev,
      buttons: [
        ...prev.buttons,
        {
          id: `button-${Date.now()}`,
          label: "New Button",
          link: "/",
          textColor: "#ffffff",
          backgroundColor: "#2563eb"
        }
      ]
    }));
  };

  const removeButton = (index) => {
    setContent((prev) => ({
      ...prev,
      buttons: prev.buttons.filter((_, buttonIndex) => buttonIndex !== index)
    }));
  };

  const uploadCompanyPageHero = async (file) => {
    const heroField = getCompanyPageHeroField(slug);
    if (!heroField) {
      throw new Error("Hero image upload is not available for this page.");
    }

    const formData = new FormData();
    formData.append(heroField, file);
    const response = await axios.post(`${API_BASE_URL}/admin/branding`, formData, {
      headers: buildAuthHeaders(),
      withCredentials: true
    });
    const imageUrl = response.data?.[heroField];
    if (typeof imageUrl !== "string" || !imageUrl.startsWith("/api/files/branding/")) {
      throw new Error("The server did not return a valid hero image URL.");
    }
    return imageUrl;
  };

  const handleImageUpload = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setHeroImageUploadError("");
    if (!file.type.startsWith("image/")) {
      setHeroImageUploadError("Choose an image file for the hero.");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setHeroImageUploadError("The hero image must be 2 MB or smaller.");
      return;
    }

    setIsUploadingHeroImage(true);
    try {
      const imageUrl = await uploadCompanyPageHero(file);
      heroImageRequestId.current += 1;
      setServerHeroImage(imageUrl);
      setServerHeroImageLoaded(true);
      setContent((prev) => ({ ...prev, heroImage: imageUrl }));
      setSaveMessage("Hero image uploaded to the shared branding folder.");
    } catch (error) {
      console.error("Failed to upload company page hero image", error);
      setHeroImageUploadError(error.response?.data?.error || error.message || "Hero image upload failed.");
    } finally {
      setIsUploadingHeroImage(false);
    }
  };

  const applyHeroImageDeletion = () => {
    const raw = localStorage.getItem("company-page-content");
    const parsed = raw ? JSON.parse(raw) : {};
    parsed[slug] = { ...(parsed[slug] || {}), heroImage: null };
    localStorage.setItem("company-page-content", JSON.stringify(parsed));
    heroImageRequestId.current += 1;
    setServerHeroImage("");
    setServerHeroImageLoaded(true);
    setContent((previous) => ({ ...previous, heroImage: null }));
  };

  const handleDeleteHeroImage = async () => {
    if (!window.confirm("Delete the uploaded hero image from the shared branding folder?")) {
      return;
    }

    setHeroImageUploadError("");
    setIsDeletingHeroImage(true);
    try {
      await axios.delete(`${API_BASE_URL}/admin/branding/company-page-hero/${encodeURIComponent(slug)}`, {
        headers: buildAuthHeaders(),
        withCredentials: true
      });

      applyHeroImageDeletion();
      setSaveMessage("Hero image deleted. Default artwork restored.");
      setTimeout(() => setSaveMessage(""), 1800);
    } catch (error) {
      console.error("Failed to delete company page hero image", error);
      setHeroImageUploadError(error.response?.data?.error || error.message || "Hero image deletion failed.");
    } finally {
      setIsDeletingHeroImage(false);
    }
  };

  const handleHeroImageLoadError = (imageUrl) => {
    console.error(`Failed to load the ${slug} hero image`, imageUrl);
    if (serverHeroImageLoaded && serverHeroImage === imageUrl) {
      heroImageRequestId.current += 1;
      setServerHeroImage("");
      setServerHeroImageLoaded(true);
    }
    setContent((previous) => previous.heroImage === imageUrl
      ? { ...previous, heroImage: null }
      : previous);
  };

  const saveContent = async () => {
    try {
      let nextContent = content;
      if (typeof content.heroImage === "string" && content.heroImage.startsWith("data:image/")) {
        setSaveMessage("Moving the saved hero image to the shared branding folder...");
        const imageResponse = await fetch(content.heroImage);
        const imageBlob = await imageResponse.blob();
        if (imageBlob.size > 2 * 1024 * 1024) {
          throw new Error("The hero image must be 2 MB or smaller to upload to the shared folder.");
        }
        const extension = imageBlob.type.split("/")[1]?.replace(/[^a-z0-9]/gi, "") || "png";
        const imageFile = new File([imageBlob], `${slug}-hero.${extension}`, { type: imageBlob.type });
        const imageUrl = await uploadCompanyPageHero(imageFile);
        nextContent = { ...content, heroImage: imageUrl };
        setContent(nextContent);
        heroImageRequestId.current += 1;
        setServerHeroImage(imageUrl);
        setServerHeroImageLoaded(true);
        setHeroImageUploadError("");
      }

      const response = await axios.put(
        `${API_BASE_URL}/admin/company-pages/${encodeURIComponent(slug)}/content`,
        nextContent,
        { headers: buildAuthHeaders(), withCredentials: true }
      );
      const savedContent = response.data?.content;
      if (!savedContent || typeof savedContent !== "object" || Array.isArray(savedContent)) {
        throw new Error("The server did not return valid saved page content.");
      }

      const persistedContent = { ...savedContent, heroImage: nextContent.heroImage || null };
      const raw = localStorage.getItem("company-page-content");
      const parsed = raw ? JSON.parse(raw) : {};
      parsed[slug] = cloneContent(persistedContent);
      localStorage.setItem("company-page-content", JSON.stringify(parsed));
      setContent(buildContentState(slug, persistedContent));
      setSaveMessage("Page content saved.");
      setTimeout(() => setSaveMessage(""), 1800);
    } catch (err) {
      console.error("Failed to save company page content", err);
      setSaveMessage(err.response?.data?.error || err.message || "Could not save changes.");
    }
  };

  const resetContent = async () => {
    const mayHaveHeroImage = Boolean(heroImageForDisplay) || !serverHeroImageLoaded;
    if (
      mayHaveHeroImage &&
      !window.confirm("Reset this page and permanently delete its uploaded hero image?")
    ) {
      return;
    }

    setHeroImageUploadError("");
    setIsDeletingHeroImage(true);
    try {
      if (mayHaveHeroImage) {
        await axios.delete(`${API_BASE_URL}/admin/branding/company-page-hero/${encodeURIComponent(slug)}`, {
          headers: buildAuthHeaders(),
          withCredentials: true
        });
        applyHeroImageDeletion();
      }
      setContent(buildDefaultContentState(slug));
      setSaveMessage(mayHaveHeroImage
        ? "Default content restored and hero image deleted. Save to apply the content."
        : "Default content restored. Save to apply it.");
      setTimeout(() => setSaveMessage(""), 1800);
    } catch (error) {
      console.error(`Failed to reset ${slug} page content`, error);
      setHeroImageUploadError(error.response?.data?.error || error.message || "Could not reset this page.");
    } finally {
      setIsDeletingHeroImage(false);
    }
  };

  const handleCustomPlanChange = (field, value) => {
    setCustomPlanForm((previous) => ({ ...previous, [field]: value }));
  };

  const handleSendOtp = async () => {
    if (!customPlanForm.email.trim()) {
      setOtpMessage("Please enter your email address first.");
      return;
    }

    try {
      await axios.post(`${API_BASE_URL}/custom-subscriptions/otp/send`, { email: customPlanForm.email, name: customPlanForm.name }, { withCredentials: true });
      setOtpSent(true);
      setOtpVerified(false);
      setOtpVerificationToken("");
      setOtpMessage("Verification code sent to your email. Please enter it below.");
    } catch (error) {
      setOtpMessage(error.response?.data?.error || "Unable to send the verification email.");
    }
  };

  const handleVerifyOtp = async () => {
    if (!otpCode.trim()) {
      setOtpMessage("Please enter the OTP sent to your email.");
      return;
    }

    try {
      const response = await axios.post(`${API_BASE_URL}/custom-subscriptions/otp/verify`, { email: customPlanForm.email, code: otpCode }, { withCredentials: true });
      setOtpVerified(true);
      setOtpVerificationToken(response.data.verification_token || "");
      setOtpMessage("Email verified successfully.");
    } catch (error) {
      setOtpVerified(false);
      setOtpMessage(error.response?.data?.error || "Unable to verify the code.");
    }
  };

  const handleCustomPlanSubmit = (event) => {
    event.preventDefault();

    if (!otpVerified) {
      setOtpMessage("Please verify your email before submitting the form.");
      return;
    }

    const payload = {
      customer_name: customPlanForm.name,
      customer_email: customPlanForm.email,
      customer_phone: customPlanForm.mobileNumber,
      base_plan: "Custom Subscription",
      custom_duration: customPlanForm.planDuration,
      custom_start_date: getIndiaDateKey(),
      custom_end_date: null,
      custom_pricing: {
        requested_assets_per_month: Number(customPlanForm.assetsPerMonth) || 0,
        requested_asset_price: Number(customPlanForm.assetPrice) || 0,
        team_size: Number(customPlanForm.teamSize) || 0,
        mobile_number: customPlanForm.mobileNumber,
        source: "pricing_page",
        submitted_at: new Date().toISOString()
      },
      custom_permissions: {
        download_limit: null,
        note: "Submitted via pricing page custom subscription request"
      },
      status: "pending",
      admin_notes: {
        remarks: "Submitted via pricing page custom plan request",
        source: "website"
      },
      activity_log: [{
        event: "custom_subscription_requested",
        submitted_at: new Date().toISOString(),
        source: "pricing_page"
      }],
      verification_token: otpVerificationToken
    };

    axios.post(
      `${API_BASE_URL}/custom-subscriptions`,
      payload,
      { withCredentials: true }
    )
      .then(() => {
        setShowCustomPlansModal(false);
        setCustomPlanForm({
          name: "",
          mobileNumber: "",
          email: "",
          assetsPerMonth: "",
          assetPrice: "",
          teamSize: "",
          planDuration: "1_month"
        });
        setOtpCode("");
        setOtpSent(false);
        setOtpVerified(false);
        setOtpVerificationToken("");
        setOtpMessage("Request sent successfully. Our team will review it shortly.");
      })
      .catch((error) => {
        console.error("Failed to create custom subscription request", error);
        setOtpMessage(error.response?.data?.error || "Unable to submit your request right now. Please try again.");
      });
  };

  const closeCustomPlanModal = () => {
    setShowCustomPlansModal(false);
    setOtpCode("");
    setOtpSent(false);
    setOtpVerified(false);
    setOtpVerificationToken("");
    setOtpMessage("");
  };

  return (
    <div
      className={`company-page-shell${
        slug === "about" ? " company-page-shell--about" : ""
      }${slug === "pricing" ? " company-page-shell--pricing" : ""}${
        slug === "careers" ? " company-page-shell--careers" : ""
      }${slug === "contact" ? " company-page-shell--contact" : ""}`}
    >
      <div className={`company-page-grid${isAdmin ? " admin-layout" : ""}`}>
        {isAdmin && (
          <aside className="company-page-sidebar">
            <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "12px" }}>
              <div style={{ width: "34px", height: "34px", borderRadius: "10px", background: "linear-gradient(135deg, #2563eb, #4f46e5)", display: "flex", alignItems: "center", justifyContent: "center", color: "white", fontWeight: 800 }}>✦</div>
              <div>
                <div style={{ fontSize: "0.75rem", fontWeight: 800, letterSpacing: "0.16em", textTransform: "uppercase", color: "#2563eb" }}>Page Editor</div>
                <h2 style={{ margin: "2px 0 0", fontSize: "1.05rem", color: "#0f1724" }}>{content.title}</h2>
              </div>
            </div>
            <p style={{ margin: "0 0 16px", color: "#64748b", fontSize: "0.92rem", lineHeight: 1.5 }}>Edit this page only. Changes appear instantly in the live preview.</p>

            <div className="company-page-editor-fields" style={{ display: "grid", gap: "12px" }}>
              <div style={{ padding: "12px", borderRadius: "14px", background: "#f8fafc", border: "1px solid #e2e8f0" }}>
                <label style={{ display: "grid", gap: "6px" }}>
                  <span style={{ fontWeight: 700, fontSize: "0.85rem", color: "#334155" }}>Title</span>
                  <input value={content.title} onChange={(e) => handleFieldChange("title", e.target.value)} style={{ padding: "10px 12px", borderRadius: "10px", border: "1px solid #cbd5e1", background: "white" }} />
                </label>
              </div>

              <div style={{ padding: "12px", borderRadius: "14px", background: "#f8fafc", border: "1px solid #e2e8f0" }}>
                <label style={{ display: "grid", gap: "6px" }}>
                  <span style={{ fontWeight: 700, fontSize: "0.85rem", color: "#334155" }}>Eyebrow</span>
                  <input value={content.eyebrow} onChange={(e) => handleFieldChange("eyebrow", e.target.value)} style={{ padding: "10px 12px", borderRadius: "10px", border: "1px solid #cbd5e1", background: "white" }} />
                </label>
              </div>

              <div style={{ padding: "12px", borderRadius: "14px", background: "#f8fafc", border: "1px solid #e2e8f0" }}>
                <label style={{ display: "grid", gap: "6px" }}>
                  <span style={{ fontWeight: 700, fontSize: "0.85rem", color: "#334155" }}>Intro</span>
                  <textarea value={content.intro} onChange={(e) => handleFieldChange("intro", e.target.value)} rows={4} style={{ padding: "10px 12px", borderRadius: "10px", border: "1px solid #cbd5e1", resize: "vertical", background: "white" }} />
                </label>
              </div>

              <div style={{ padding: "12px", borderRadius: "14px", background: "#f8fafc", border: "1px solid #e2e8f0" }}>
                <label style={{ display: "grid", gap: "6px" }}>
                  <span style={{ fontWeight: 700, fontSize: "0.85rem", color: "#334155" }}>Highlights</span>
                  <textarea value={content.highlights.join("\n")} onChange={(e) => handleHighlightsChange(e.target.value)} rows={6} style={{ padding: "10px 12px", borderRadius: "10px", border: "1px solid #cbd5e1", resize: "vertical", background: "white" }} />
                </label>
              </div>

              <div style={{ padding: "12px", borderRadius: "14px", background: "#f8fafc", border: "1px solid #e2e8f0" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                  <span style={{ fontWeight: 700, fontSize: "0.85rem", color: "#334155" }}>Stats</span>
                </div>
                <div style={{ display: "grid", gap: "8px" }}>
                  {content.stats.map((stat, index) => (
                    <div key={`${stat.label}-${index}`} style={{ display: "grid", gap: "6px" }}>
                      <input value={stat.label} onChange={(e) => handleStatChange(index, "label", e.target.value)} placeholder="Label" style={{ padding: "10px 12px", borderRadius: "10px", border: "1px solid #cbd5e1", background: "white" }} />
                      <input value={stat.value} onChange={(e) => handleStatChange(index, "value", e.target.value)} placeholder="Value" style={{ padding: "10px 12px", borderRadius: "10px", border: "1px solid #cbd5e1", background: "white" }} />
                    </div>
                  ))}
                </div>
              </div>

              <div style={{ padding: "12px", borderRadius: "14px", background: "#f8fafc", border: "1px solid #e2e8f0" }}>
                <label style={{ display: "grid", gap: "6px" }}>
                  <span style={{ fontWeight: 700, fontSize: "0.85rem", color: "#334155" }}>Footer Message</span>
                  <input value={content.footerTitle} onChange={(e) => handleFieldChange("footerTitle", e.target.value)} style={{ padding: "10px 12px", borderRadius: "10px", border: "1px solid #cbd5e1", background: "white" }} />
                </label>
              </div>

              <div style={{ padding: "12px", borderRadius: "14px", background: "#f8fafc", border: "1px solid #e2e8f0" }}>
                <label style={{ display: "grid", gap: "6px" }}>
                  <span style={{ fontWeight: 700, fontSize: "0.85rem", color: "#334155" }}>Hero Image</span>
                  <input className="company-page-hero-image-input" type="file" accept="image/*" onChange={handleImageUpload} disabled={isUploadingHeroImage || isDeletingHeroImage} style={{ padding: "8px 0" }} />
                  <span style={{ color: "#64748b", fontSize: "0.78rem" }}>Uploads to the shared branding folder.</span>
                  {isUploadingHeroImage ? <span role="status" style={{ color: "#2563eb", fontSize: "0.82rem" }}>Uploading hero image...</span> : null}
                  {heroImageUploadError ? <span role="alert" style={{ color: "#b91c1c", fontSize: "0.82rem" }}>{heroImageUploadError}</span> : null}
                  {heroImageForDisplay ? <img src={heroImageForDisplay} alt="Hero preview" onError={() => handleHeroImageLoadError(heroImageForDisplay)} style={{ width: "100%", borderRadius: "10px", border: "1px solid #e2e8f0", objectFit: "cover", maxHeight: "140px" }} /> : null}
                </label>
                {isAdmin && heroImageForDisplay ? (
                  <button
                    type="button"
                    onClick={handleDeleteHeroImage}
                    disabled={isDeletingHeroImage || isUploadingHeroImage}
                    style={{
                      marginTop: "10px",
                      background: "#b91c1c",
                      color: "white",
                      border: "none",
                      padding: "9px 12px",
                      borderRadius: "9px",
                      cursor: isDeletingHeroImage ? "wait" : "pointer",
                      fontWeight: 700,
                      opacity: isDeletingHeroImage ? 0.7 : 1
                    }}
                  >
                    {isDeletingHeroImage ? "Deleting image..." : "Delete uploaded image"}
                  </button>
                ) : null}
              </div>

              <div style={{ padding: "12px", borderRadius: "14px", background: "#f8fafc", border: "1px solid #e2e8f0" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                  <span style={{ fontWeight: 700, fontSize: "0.85rem", color: "#334155" }}>Buttons</span>
                  <button type="button" onClick={addButton} style={{ background: "#2563eb", color: "white", border: "none", padding: "8px 10px", borderRadius: "8px", cursor: "pointer", fontWeight: 700 }}>Add</button>
                </div>
                <div style={{ display: "grid", gap: "8px" }}>
                  {(content.buttons || []).map((button, index) => (
                    <div key={button.id || index} style={{ border: "1px solid #e2e8f0", borderRadius: "10px", padding: "10px", display: "grid", gap: "8px", background: "white" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <strong style={{ fontSize: "0.9rem", color: "#0f1724" }}>Button {index + 1}</strong>
                        {(content.buttons || []).length > 1 ? <button type="button" onClick={() => removeButton(index)} style={{ background: "#ef4444", color: "white", border: "none", padding: "6px 8px", borderRadius: "8px", cursor: "pointer" }}>Remove</button> : null}
                      </div>
                      <input value={button.label} onChange={(e) => handleButtonChange(index, "label", e.target.value)} placeholder="Button label" style={{ padding: "10px 12px", borderRadius: "10px", border: "1px solid #cbd5e1" }} />
                      <input value={button.link} onChange={(e) => handleButtonChange(index, "link", e.target.value)} placeholder="Button link" style={{ padding: "10px 12px", borderRadius: "10px", border: "1px solid #cbd5e1" }} />
                      <div style={{ display: "grid", gap: "6px" }}>
                        <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                          <span style={{ fontSize: "0.85rem", color: "#475569" }}>Text color</span>
                          <input type="color" value={button.textColor || "#ffffff"} onChange={(e) => handleButtonChange(index, "textColor", e.target.value)} />
                        </label>
                        <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                          <span style={{ fontSize: "0.85rem", color: "#475569" }}>Background</span>
                          <input type="color" value={button.backgroundColor || "#2563eb"} onChange={(e) => handleButtonChange(index, "backgroundColor", e.target.value)} />
                        </label>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                <button type="button" onClick={saveContent} disabled={isUploadingHeroImage || isDeletingHeroImage} style={{ background: "linear-gradient(135deg, #2563eb, #4f46e5)", color: "white", border: "none", padding: "10px 14px", borderRadius: "10px", cursor: isUploadingHeroImage || isDeletingHeroImage ? "wait" : "pointer", fontWeight: 700, opacity: isUploadingHeroImage || isDeletingHeroImage ? 0.7 : 1 }}>Save</button>
                <button type="button" className="company-page-reset-button" onClick={resetContent} disabled={isUploadingHeroImage || isDeletingHeroImage} style={{ background: "#e2e8f0", color: "#0f1724", border: "none", padding: "10px 14px", borderRadius: "10px", cursor: isUploadingHeroImage || isDeletingHeroImage ? "wait" : "pointer", fontWeight: 700, opacity: isUploadingHeroImage || isDeletingHeroImage ? 0.7 : 1 }}>Reset</button>
              </div>
              {saveMessage ? <div style={{ color: "#2563eb", fontSize: "0.9rem", fontWeight: 600 }}>{saveMessage}</div> : null}
            </div>
          </aside>
        )}

        <div className="company-page-main">
          <section className={`company-page-hero${slug === "pricing" && heroImageForDisplay ? " company-page-hero--with-pricing-image" : ""}${hasSideHeroImage ? " company-page-hero--with-side-image" : ""}`}>
            {slug === "about" && heroImageForDisplay ? (
              <div className="company-page-about-hero-image">
                <img src={heroImageForDisplay} alt="About page hero" onError={() => handleHeroImageLoadError(heroImageForDisplay)} />
              </div>
            ) : null}
            {slug === "pricing" && heroImageForDisplay ? (
              <div className="company-page-pricing-hero-image">
                <img src={heroImageForDisplay} alt="Pricing page hero" onError={() => handleHeroImageLoadError(heroImageForDisplay)} />
              </div>
            ) : null}
            {hasSideHeroImage ? (
              <div className="company-page-side-hero-image">
                <img
                  src={heroImageForDisplay}
                  alt={`${slug === "careers" ? "Careers" : "Contact"} page hero`}
                  onError={() => handleHeroImageLoadError(heroImageForDisplay)}
                />
              </div>
            ) : null}
            {slug === "about" && !heroImageForDisplay && (
              <div className="company-page-about-art" aria-hidden="true">
                <div className="company-page-about-art-card">
                  <span className="company-page-about-art-label">GFXUNLIMIT · 2026</span>
                  <strong>Ideas<br />in motion.</strong>
                  <span className="company-page-about-art-mark">✦</span>
                  <span className="company-page-about-art-caption">CURATED FOR CREATORS</span>
                </div>
                <span className="company-page-about-art-orbit" />
                <span className="company-page-about-art-spark">✦</span>
              </div>
            )}
            <div className="company-page-hero-row">
              <div className="company-page-hero-copy">
                <div style={{ display: "inline-block", padding: "8px 12px", borderRadius: "999px", background: "rgba(255,255,255,0.16)", fontSize: "0.85rem", fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: "12px" }}>
                  {content.eyebrow}
                </div>
                <h1 className="company-page-hero-title" style={{ margin: "0 0 12px", lineHeight: 1.15 }}>{content.title}</h1>
                <p style={{ fontSize: "1.05rem", lineHeight: 1.7, margin: 0, opacity: 0.95 }}>{content.intro}</p>
              </div>
              {visibleButtons.length > 0 ? (
                <div className="company-page-hero-actions">
                  {visibleButtons.map((button, index) => (
                    <a
                      key={button.id || index}
                      href={button.link || "/"}
                      style={{
                        "--company-page-action-text": button.textColor || "#0f1724",
                        background: button.backgroundColor || "#ffffff",
                        color: button.textColor || "#0f1724",
                        textDecoration: "none",
                        padding: "12px 18px",
                        borderRadius: "999px",
                        fontWeight: 700,
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center"
                      }}
                    >
                      {button.label || "Button"}
                    </a>
                  ))}
                </div>
              ) : null}
            </div>
          </section>

          <section className="company-page-stats">
            {content.stats.map((item) => (
              <div key={item.label} className="company-page-stat-card">
                <div style={{ fontSize: "1.8rem", fontWeight: 800, color: "#1d4ed8", marginBottom: "6px" }}>{item.value}</div>
                <div style={{ color: "#475569", fontWeight: 600 }}>{item.label}</div>
              </div>
            ))}
          </section>

          {slug === "pricing" && subscriptionPlans.length > 0 ? (
            <>
            <div className="company-page-currency-control">
              <label htmlFor="pricing-currency">Display currency</label>
              <select id="pricing-currency" value={selectedCurrency} onChange={(event) => setSelectedCurrency(event.target.value)}>
                {[...new Set(subscriptionPlans.flatMap((plan) => Object.keys(plan.pricing?.currency_prices || {}).concat(plan.pricing?.currency || [])))].map((currency) => <option key={currency} value={currency}>{currency}</option>)}
              </select>
            </div>
            <section className="company-page-plans" aria-label="Subscription plans">
              {subscriptionPlans.map((plan) => {
                const prices = plan.pricing?.prices || {};
                const configuredDurations = Object.keys(plan.plan_settings?.durations || {});
                const durations = PLAN_DURATION_ORDER.filter((duration) => configuredDurations.includes(duration));
                const visibleDurations = durations.length > 0 ? durations : [plan.plan_settings?.duration || "monthly"];
                const selectedDuration = selectedPlanDurations[plan.id] || visibleDurations[0];
                const currencyPrices = plan.pricing?.currency_prices?.[selectedCurrency] || {};
                const selectedPrice = currencyPrices[selectedDuration] ?? (selectedCurrency === (plan.pricing?.currency || "USD") ? prices[selectedDuration] : null);
                return (
                  <div key={plan.id} className="company-page-plan-offer">
                  <article className="company-page-plan-card">
                    <div className="company-page-plan-heading">
                      <h2>{plan.name}</h2>
                      {plan.recommended ? <span>Most Popular</span> : null}
                    </div>
                    <div className="company-page-plan-duration-toggle" role="group" aria-label={`${plan.name} duration`}>
                      {visibleDurations.map((duration) => (
                        <button key={duration} type="button" className={selectedDuration === duration ? "is-selected" : ""} onClick={() => setSelectedPlanDurations((previous) => ({ ...previous, [plan.id]: duration }))}>
                          {PLAN_DURATION_LABELS[duration] || duration.replace("_", " ")}
                        </button>
                      ))}
                    </div>
                    <div className="company-page-plan-prices">
                      <div className="company-page-plan-selected-price">
                        <span>{PLAN_DURATION_LABELS[selectedDuration] || selectedDuration.replace("_", " ")}</span>
                        <strong>{selectedPrice != null ? `${selectedPrice} ${selectedCurrency}` : "Price not available"}</strong>
                      </div>
                    </div>
                    <div className="company-page-plan-meta">
                      {plan.download_limits?.downloads != null ? `${plan.download_limits.downloads} downloads` : "Downloads included"}
                    </div>
                    {plan.short_description ? <ul className="company-page-plan-description">{String(plan.short_description).split(/\r?\n|\s*•\s*/).map((item) => item.trim()).filter(Boolean).map((item, index) => <li key={`${plan.id}-description-${index}`}>{item.replace(/^[-*]\s*/, "")}</li>)}</ul> : <p>Flexible access for your creative workflow.</p>}
                  </article>
                    <a className="company-page-plan-buy" href={`/checkout/subscription?plan=${encodeURIComponent(plan.id)}&duration=${encodeURIComponent(selectedDuration)}&currency=${encodeURIComponent(selectedCurrency)}`}>
                      Buy this plan
                    </a>
                  </div>
                );
              })}
            </section>
            </>
          ) : null}

          <section className="company-page-cta-banner" aria-label="Pricing banner">
            <button type="button" className="company-page-cta-button" onClick={() => setShowCustomPlansModal(true)}>
              Need Custom Plans?
            </button>
          </section>

          {showCustomPlansModal ? (
            <div className="company-page-cta-modal-backdrop" onClick={closeCustomPlanModal} role="presentation">
              <div className="company-page-cta-modal" role="dialog" aria-modal="true" aria-labelledby="custom-plans-title" onClick={(event) => event.stopPropagation()}>
                <button type="button" className="company-page-cta-modal-close" aria-label="Close custom plans modal" onClick={closeCustomPlanModal}>
                  ×
                </button>
                <h3 id="custom-plans-title">Need a custom plan?</h3>
                <p className="company-page-cta-modal-subtitle">Tell us about your team, usage, and asset needs. We will help you build a pricing plan that matches your workflow.</p>

                <form className="company-page-custom-form" onSubmit={handleCustomPlanSubmit}>
                  <div className="company-page-custom-form-grid">
                    <label>
                      <span>Name</span>
                      <input type="text" value={customPlanForm.name} onChange={(event) => handleCustomPlanChange("name", event.target.value)} required />
                    </label>

                    <label>
                      <span>Mobile Number</span>
                      <input type="tel" value={customPlanForm.mobileNumber} onChange={(event) => handleCustomPlanChange("mobileNumber", event.target.value)} required />
                    </label>

                    <label className="company-page-form-email-field">
                      <span>Email ID</span>
                      <div className="company-page-email-row">
                        <input type="email" value={customPlanForm.email} onChange={(event) => handleCustomPlanChange("email", event.target.value)} required />
                        <button type="button" className="company-page-otp-button" onClick={handleSendOtp}>
                          {otpSent ? "Resend OTP" : "Send OTP"}
                        </button>
                      </div>
                    </label>

                    {otpSent ? (
                      <label className="company-page-form-otp-field">
                        <span>OTP Verification</span>
                        <div className="company-page-email-row">
                          <input type="text" inputMode="numeric" value={otpCode} onChange={(event) => setOtpCode(event.target.value)} placeholder="Enter OTP" />
                          <button type="button" className="company-page-otp-button" onClick={handleVerifyOtp}>
                            {otpVerified ? "Verified" : "Verify"}
                          </button>
                        </div>
                      </label>
                    ) : null}

                    <label>
                      <span>Assets required per month</span>
                      <input type="number" min="1" value={customPlanForm.assetsPerMonth} onChange={(event) => handleCustomPlanChange("assetsPerMonth", event.target.value)} required />
                    </label>

                    <label>
                      <span>Per asset price want</span>
                      <input type="number" min="0" step="0.01" value={customPlanForm.assetPrice} onChange={(event) => handleCustomPlanChange("assetPrice", event.target.value)} required />
                    </label>

                    <label>
                      <span>Team Size</span>
                      <input type="number" min="1" value={customPlanForm.teamSize} onChange={(event) => handleCustomPlanChange("teamSize", event.target.value)} required />
                    </label>

                    <label>
                      <span>How long plan they want</span>
                      <select value={customPlanForm.planDuration} onChange={(event) => handleCustomPlanChange("planDuration", event.target.value)}>
                        <option value="1_month">1 month</option>
                        <option value="3_month">3 months</option>
                        <option value="6_month">6 months</option>
                        <option value="1_year">1 year</option>
                        <option value="2_year">2 year</option>
                        <option value="5_year">5 year</option>
                        <option value="10_year">10 year</option>
                      </select>
                    </label>
                  </div>

                  {otpMessage ? <div className={`company-page-otp-status ${otpVerified ? "is-verified" : ""}`}>{otpMessage}</div> : null}

                  <div className="company-page-cta-modal-actions">
                    <button type="button" className="company-page-form-cancel" onClick={closeCustomPlanModal}>Cancel</button>
                    <button type="submit" className="company-page-form-submit">Submit</button>
                  </div>
                </form>
              </div>
            </div>
          ) : null}

          <section className="company-page-features">
            <div className="company-page-highlight-card">
              <h2 style={{ margin: "0 0 12px", fontSize: "1.25rem" }}>Why teams choose us</h2>
              <ul style={{ margin: 0, paddingLeft: "18px", color: "#334155", display: "grid", gap: "10px", lineHeight: 1.7 }}>
                {content.highlights.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>

            <div className="company-page-promise-card">
              <h2 style={{ margin: "0 0 10px", fontSize: "1.25rem" }}>Company promise</h2>
              <p style={{ margin: 0, lineHeight: 1.7, opacity: 0.9 }}>{content.footerTitle}</p>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
