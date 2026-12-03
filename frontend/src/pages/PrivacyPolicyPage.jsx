import { useEffect, useMemo, useState } from "react";
import axios from "axios";
import { API_BASE_URL } from "../utils/apiBaseUrl.js";
import { buildAuthHeaders } from "../utils/authSession";
import PrivacyPolicyEditor from "./PrivacyPolicyEditor";
import { copyPrivacyPolicyContent, DEFAULT_PRIVACY_POLICY_CONTENT } from "./privacyPolicyContent";
import "./PrivacyPolicyPage.css";

const PRIVACY_POLICY_PAGE_CONFIG = {
  pageName: "Privacy Policy",
  contentPath: "privacy-policy",
  sectionLabel: "Policy sections",
  dateLabel: "Last updated",
  datePrefix: "Last updated:",
  summaryCardLabel: "Show privacy summary card",
  defaultContent: DEFAULT_PRIVACY_POLICY_CONTENT,
  copyContent: copyPrivacyPolicyContent
};

const PAGE_IMAGE_KEYS = ["backgroundImage", "cardIconImage"];

function getBrandingImageFields(contentPath) {
  const prefix = contentPath.replace(/-([a-z])/g, (_match, letter) => letter.toUpperCase());
  return {
    backgroundImage: `${prefix}Hero`,
    cardIconImage: `${prefix}CardIcon`
  };
}

function isBrandingImageUrl(value) {
  return typeof value === "string" &&
    /^\/api\/files\/branding\/[^/?#\\]+$/.test(value) &&
    ![...value].some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127);
}

function getLegacyImageFile(value, contentPath, imageKey) {
  const match = /^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/]+={0,2})$/.exec(value || "");
  if (!match) return null;
  try {
    const bytes = Uint8Array.from(atob(match[2]), (character) => character.charCodeAt(0));
    const extension = match[1] === "image/jpeg" ? "jpg" : "png";
    return new File([bytes], `${contentPath}-${imageKey}.${extension}`, { type: match[1] });
  } catch {
    return null;
  }
}

async function uploadContentImage(file, imageKey, contentPath, imageFields) {
  const brandingField = imageFields[imageKey];
  if (!brandingField) throw new Error("Image upload is not configured for this page.");

  const formData = new FormData();
  formData.append(brandingField, file);
  const { data } = await axios.post(
    `${API_BASE_URL}/admin/branding`,
    formData,
    { headers: buildAuthHeaders(), withCredentials: true }
  );
  if (!isBrandingImageUrl(data?.[brandingField])) {
    throw new Error("The shared branding folder did not return a valid image URL.");
  }
  return data[brandingField];
}

async function deleteContentImage(contentPath, imageKey, imageUrl) {
  if (!isBrandingImageUrl(imageUrl)) return;
  await axios.delete(
    `${API_BASE_URL}/admin/branding/page-content-image/${contentPath}/${imageKey}`,
    {
      data: { imageUrl },
      headers: buildAuthHeaders(),
      withCredentials: true
    }
  );
}

async function deleteUploadedAssets(contentPath, uploadedAssets) {
  const cleanupErrors = [];
  for (const [imageKey, imageUrl] of uploadedAssets) {
    try {
      await deleteContentImage(contentPath, imageKey, imageUrl);
    } catch (error) {
      cleanupErrors.push(error.response?.data?.error || error.message || "An image file could not be removed.");
    }
  }
  return cleanupErrors;
}

function formatUpdatedAt(value) {
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC"
  }).format(date);
}

export default function PrivacyPolicyPage({ isAdmin = false, pageConfig = PRIVACY_POLICY_PAGE_CONFIG }) {
  const [content, setContent] = useState(() => pageConfig.copyContent());
  const [savedContent, setSavedContent] = useState(() => pageConfig.copyContent());
  const [isLoading, setIsLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [saveMessage, setSaveMessage] = useState("");
  const brandingImageFields = useMemo(
    () => getBrandingImageFields(pageConfig.contentPath),
    [pageConfig.contentPath]
  );
  const visibleSections = useMemo(
    () => content.sections.filter((section) => section.visible),
    [content.sections]
  );
  const isDirty = JSON.stringify(content) !== JSON.stringify(savedContent);

  useEffect(() => {
    const previousTitle = document.title;
    document.title = `${content.hero.title || pageConfig.pageName} | GFXunlimit`;
    return () => {
      document.title = previousTitle;
    };
  }, [content.hero.title, pageConfig.pageName]);

  useEffect(() => {
    let active = true;
    axios.get(`${API_BASE_URL}/${pageConfig.contentPath}/content`)
      .then(async ({ data }) => {
        if (!active) return;
        if (data?.content) {
          const loadedContent = pageConfig.copyContent(data.content);
          setContent(loadedContent);
          setSavedContent(loadedContent);
          const legacyImages = PAGE_IMAGE_KEYS
            .filter((imageKey) => getLegacyImageFile(loadedContent.hero[imageKey], pageConfig.contentPath, imageKey));
          if (isAdmin && legacyImages.length) {
            const uploadedAssets = [];
            setSaving(true);
            setSaveMessage("Moving existing page images to shared branding storage...");
            try {
              const migratedContent = pageConfig.copyContent(loadedContent);
              for (const imageKey of legacyImages) {
                const file = getLegacyImageFile(loadedContent.hero[imageKey], pageConfig.contentPath, imageKey);
                const imageUrl = await uploadContentImage(file, imageKey, pageConfig.contentPath, brandingImageFields);
                uploadedAssets.push([imageKey, imageUrl]);
                migratedContent.hero[imageKey] = imageUrl;
              }
              const { data: saved } = await axios.put(
                `${API_BASE_URL}/admin/${pageConfig.contentPath}/content`,
                migratedContent,
                { headers: buildAuthHeaders() }
              );
              if (!active) return;
              setContent(saved.content);
              setSavedContent(pageConfig.copyContent(saved.content));
              setSaveMessage("Existing images moved to the shared branding folder.");
            } catch (error) {
              const cleanupErrors = await deleteUploadedAssets(
                pageConfig.contentPath,
                uploadedAssets
              );
              console.error(`Failed to move existing ${pageConfig.pageName} images`, error);
              if (active) {
                setSaveError(
                  `${error.response?.data?.error || error.message || "Could not move existing page images."}` +
                  (cleanupErrors.length ? ` Cleanup also failed: ${cleanupErrors.join("; ")}` : "")
                );
                setSaveMessage("");
              }
            } finally {
              if (active) setSaving(false);
            }
          }
        }
        setLoadError("");
      })
      .catch((error) => {
        console.error(`Failed to load published ${pageConfig.pageName} content`, error);
        if (active) setLoadError(`The published page could not be loaded. Showing the built-in ${pageConfig.pageName} version.`);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isAdmin, pageConfig, brandingImageFields]);

  const saveContent = async () => {
    setSaving(true);
    setSaveError("");
    setSaveMessage("");
    const uploadedAssets = [];
    try {
      const contentToSave = pageConfig.copyContent(content);
      for (const imageKey of PAGE_IMAGE_KEYS) {
        const file = getLegacyImageFile(contentToSave.hero[imageKey], pageConfig.contentPath, imageKey);
        if (!file) continue;
        const imageUrl = await uploadContentImage(file, imageKey, pageConfig.contentPath, brandingImageFields);
        uploadedAssets.push([imageKey, imageUrl]);
        contentToSave.hero[imageKey] = imageUrl;
      }
      const { data } = await axios.put(
        `${API_BASE_URL}/admin/${pageConfig.contentPath}/content`,
        contentToSave,
        { headers: buildAuthHeaders() }
      );
      setContent(data.content);
      setSavedContent(pageConfig.copyContent(data.content));
      const cleanupErrors = [];
      for (const imageKey of PAGE_IMAGE_KEYS) {
        const oldImage = savedContent.hero[imageKey];
        const newImage = data.content.hero[imageKey];
        if (oldImage && oldImage !== newImage && isBrandingImageUrl(oldImage)) {
          try {
            await deleteContentImage(pageConfig.contentPath, imageKey, oldImage);
          } catch (error) {
            cleanupErrors.push(error.response?.data?.error || error.message || "An old image file could not be deleted.");
          }
        }
      }
      setSaveMessage("Published. All visitors will see these changes.");
      if (cleanupErrors.length) {
        setSaveError(`Published, but an old image file could not be deleted: ${cleanupErrors.join("; ")}`);
      }
    } catch (error) {
      const cleanupErrors = await deleteUploadedAssets(
        pageConfig.contentPath,
        uploadedAssets
      );
      console.error(`Failed to save ${pageConfig.pageName} content`, error);
      setSaveError(
        `${error.response?.data?.error || error.message || `Could not save ${pageConfig.pageName}. Please try again.`}` +
        (cleanupErrors.length ? ` Cleanup also failed: ${cleanupErrors.join("; ")}` : "")
      );
    } finally {
      setSaving(false);
    }
  };

  const resetToDefaults = async () => {
    const imagesToDelete = PAGE_IMAGE_KEYS.flatMap((imageKey) => [
      [imageKey, content.hero[imageKey]],
      [imageKey, savedContent.hero[imageKey]]
    ]).filter(([imageKey, imageUrl], index, images) => (
      Boolean(imageUrl) && images.findIndex(([candidateKey, candidate]) => (
        candidateKey === imageKey && candidate === imageUrl
      )) === index
    ));
    const hasUploadedImages = imagesToDelete.length > 0;
    if (
      hasUploadedImages
      && !window.confirm("Reset this page and permanently delete its uploaded hero and card icon images?")
    ) {
      return;
    }

    setSaving(true);
    setSaveError("");
    setSaveMessage("");
    try {
      if (PAGE_IMAGE_KEYS.some((imageKey) => savedContent.hero[imageKey])) {
        const contentWithoutImages = pageConfig.copyContent(savedContent);
        PAGE_IMAGE_KEYS.forEach((imageKey) => {
          contentWithoutImages.hero[imageKey] = "";
        });
        const { data } = await axios.put(
          `${API_BASE_URL}/admin/${pageConfig.contentPath}/content`,
          contentWithoutImages,
          { headers: buildAuthHeaders() }
        );
        if (!data?.content || typeof data.content !== "object" || Array.isArray(data.content)) {
          throw new Error("The server did not return valid saved page content.");
        }
        setSavedContent(pageConfig.copyContent(data.content));
      }

      const cleanupErrors = await deleteUploadedAssets(
        pageConfig.contentPath,
        imagesToDelete
      );
      setContent(pageConfig.copyContent(pageConfig.defaultContent));
      setSaveMessage(hasUploadedImages
        ? "Default content restored and uploaded images deleted. Save to apply the content."
        : "Default content restored. Save to apply it.");
      if (cleanupErrors.length) {
        setSaveError(`Default content restored, but an image file could not be deleted: ${cleanupErrors.join("; ")}`);
      }
    } catch (error) {
      console.error(`Failed to reset ${pageConfig.pageName}`, error);
      setSaveError(error.response?.data?.error || error.message || `Could not reset ${pageConfig.pageName}. Please try again.`);
    } finally {
      setSaving(false);
    }
  };

  const discardChanges = () => {
    setContent(pageConfig.copyContent(savedContent));
    setSaveError("");
    setSaveMessage("");
  };

  return (
    <main
      className={`privacy-policy-page privacy-policy-page--${content.appearance.density} privacy-policy-page--${pageConfig.contentPath}`}
      style={{
        "--privacy-policy-hero-start": content.appearance.heroStart,
        "--privacy-policy-hero-end": content.appearance.heroEnd,
        "--privacy-policy-accent": content.appearance.accent,
        "--privacy-policy-surface": content.appearance.surface
      }}
    >
      {loadError ? <p className="privacy-policy-load-error" role="status">{loadError}</p> : null}
      <header className={`privacy-policy-hero${content.hero.backgroundImage ? " privacy-policy-hero--with-image" : ""}`}>
        {content.hero.backgroundImage ? (
          <img className="privacy-policy-hero-background" src={content.hero.backgroundImage} alt="" aria-hidden="true" />
        ) : null}
        <div className="privacy-policy-hero-copy">
          <span className="privacy-policy-eyebrow">{content.hero.eyebrow}</span>
          <h1>{content.hero.title}</h1>
          <p>{content.hero.description}</p>
          <div className="privacy-policy-meta">
            <span>
              {pageConfig.datePrefix} <time dateTime={content.hero.updatedAt}>{formatUpdatedAt(content.hero.updatedAt)}</time>
            </span>
            <a href={`mailto:${content.hero.contactEmail}`}>{content.hero.contactLabel}</a>
          </div>
        </div>
        {content.hero.cardVisible ? (
          <div className="privacy-policy-hero-card" aria-hidden="true">
            <span className="privacy-policy-hero-card-icon">
              {content.hero.cardIconImage ? (
                <img src={content.hero.cardIconImage} alt="" />
              ) : content.hero.cardIcon}
            </span>
            <strong>{content.hero.cardTitle}</strong>
            <span>{content.hero.cardDescription}</span>
          </div>
        ) : null}
      </header>

      <div className={`privacy-policy-layout${isAdmin ? " privacy-policy-layout--admin" : content.appearance.showTableOfContents ? "" : " privacy-policy-layout--no-toc"}`}>
        {isAdmin ? (
          <PrivacyPolicyEditor
            content={content}
            onChange={(nextContent) => {
              setContent(nextContent);
              setSaveMessage("");
              setSaveError("");
            }}
            onSave={saveContent}
            onResetToDefaults={resetToDefaults}
            onDiscard={discardChanges}
            onUploadImage={(file, imageKey) => uploadContentImage(
              file,
              imageKey,
              pageConfig.contentPath,
              brandingImageFields
            )}
            isDirty={isDirty}
            saving={saving}
            saveMessage={saveMessage}
            saveError={saveError}
            pageTitle={pageConfig.pageName}
            sectionLabel={pageConfig.sectionLabel}
            dateLabel={pageConfig.dateLabel}
            summaryCardLabel={pageConfig.summaryCardLabel}
          />
        ) : content.appearance.showTableOfContents ? (
          <nav className="privacy-policy-toc" aria-label={`${pageConfig.pageName} sections`}>
            <h2>On this page</h2>
            <a href="#overview">Overview</a>
            {visibleSections.map((section) => (
              <a href={`#${section.id}`} key={section.id}>{section.title}</a>
            ))}
            <a href="#contact">{content.contact.title}</a>
          </nav>
        ) : null}

        <article className="privacy-policy-article">
          <section id="overview" className="privacy-policy-overview">
            <span className="privacy-policy-section-label">{content.overview.label}</span>
            <h2>{content.overview.title}</h2>
            <p>{content.overview.body}</p>
          </section>

          {visibleSections.map((section, index) => (
            <section className="privacy-policy-section" id={section.id} key={section.id}>
              <span className="privacy-policy-section-number">{String(index + 1).padStart(2, "0")}</span>
              <div>
                <h2>{section.title}</h2>
                {section.paragraphs.map((paragraph, paragraphIndex) => (
                  paragraph ? <p key={`${section.id}-paragraph-${paragraphIndex}`}>{paragraph}</p> : null
                ))}
                {section.points.length > 0 ? (
                  <ul>
                    {section.points.map((point, pointIndex) => (
                      point ? <li key={`${section.id}-point-${pointIndex}`}>{point}</li> : null
                    ))}
                  </ul>
                ) : null}
                {section.closing ? <p>{section.closing}</p> : null}
              </div>
            </section>
          ))}

          <section id="contact" className="privacy-policy-contact">
            <span className="privacy-policy-section-label">{content.contact.label}</span>
            <h2>{content.contact.title}</h2>
            <p>{content.contact.body}</p>
            <a href={`mailto:${content.contact.email}`}>{content.contact.email}</a>
          </section>
        </article>
      </div>
      {isAdmin && isLoading ? <span className="privacy-policy-loading" role="status">Loading published settings…</span> : null}
    </main>
  );
}
