import { API_BASE_URL } from "./utils/apiBaseUrl.js";
import { useState, useEffect, useRef } from "react";
import axios from "axios";
import { toast } from "react-toastify";
import { limitWords, formatKeywords } from "./utils/uploadInputLimits";
import { buildAuthHeaders } from "./utils/authSession";
import "./Upload.css";
import {
  DEFAULT_WATCH_CONFIG,
  WATCH_CONFIG_STORAGE_KEY,
  WATCH_COUNTRY_OPTIONS
} from "./utils/watchConfigOptions";
import { getBrowserUploadLocation } from "./utils/uploadLocation";

const CATEGORY_STORAGE_KEY = "asset-categories";
const COLLECTION_STORAGE_KEY = "asset-collections";
const DEFAULT_CATEGORY_OPTIONS = [
  { id: "default-images", name: "Images" },
  { id: "default-vector", name: "Vector/illustrations" },
  { id: "default-psd", name: "PSD" },
  { id: "default-videos", name: "Videos" },
  { id: "default-templates", name: "Templates" }
];
const SERVER_MAX_UPLOAD_BYTES = 2 * 1024 ** 3;

function createUploadRequestId() {
  if (window.crypto?.randomUUID) return window.crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (character) => {
    const random = Math.floor(Math.random() * 16);
    return (character === "x" ? random : (random & 0x3) | 0x8).toString(16);
  });
}

function formatUploadLimit(bytes) {
  if (bytes >= 1024 ** 3 && bytes % (1024 ** 3) === 0) {
    return `${bytes / (1024 ** 3)} GB`;
  }
  return `${Math.round(bytes / (1024 * 1024))} MB`;
}

async function uploadFileInChunks({
  file,
  uploadRequestId,
  fieldName,
  formFields = {},
  parentUploadId = null,
  progress
}) {
  const headers = { ...buildAuthHeaders(), "Idempotency-Key": uploadRequestId };
  const initResponse = await axios.post(
    `${API_BASE_URL}/upload/chunked/init`,
    {
      filename: file.name,
      mime_type: file.type,
      file_size: file.size,
      fieldname: fieldName,
      form_fields: formFields,
      parent_upload_id: parentUploadId,
      preSubmission: false
    },
    { headers, skipGlobalLoading: true }
  );
  const session = initResponse.data;
  const uploadId = session?.upload_id;
  const chunkSize = Number(session?.chunk_size);
  const totalChunks = Number(session?.total_chunks);
  if (
    typeof uploadId !== "string" ||
    !uploadId ||
    session.file_size !== file.size ||
    !Number.isSafeInteger(chunkSize) ||
    chunkSize <= 0 ||
    !Number.isSafeInteger(totalChunks) ||
    totalChunks !== Math.ceil(file.size / chunkSize) ||
    !Array.isArray(session.received_chunks)
  ) {
    throw new Error("The server returned invalid chunked upload details.");
  }

  const receivedChunks = new Set(
    session.received_chunks.filter((index) => (
      Number.isSafeInteger(index) && index >= 0 && index < totalChunks
    ))
  );
  for (const index of receivedChunks) {
    progress.completedBytes += Math.min(chunkSize, file.size - index * chunkSize);
  }
  const reportProgress = (bytesInCurrentChunk = 0) => {
    const percent = Math.min(
      99,
      Math.round(((progress.completedBytes + bytesInCurrentChunk) * 100) / progress.totalBytes)
    );
    progress.onProgress(percent);
  };
  reportProgress();

  for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex += 1) {
    if (receivedChunks.has(chunkIndex)) continue;
    const start = chunkIndex * chunkSize;
    const end = Math.min(start + chunkSize, file.size);
    const chunk = file.slice(start, end);
    await axios.put(
      `${API_BASE_URL}/upload/chunked/${encodeURIComponent(uploadId)}/parts/${chunkIndex}`,
      chunk,
      {
        headers: { ...headers, "Content-Type": "application/octet-stream" },
        skipGlobalLoading: true,
        onUploadProgress: (event) => {
          const loaded = Math.min(end - start, Number(event.loaded) || 0);
          const total = Number(event.total) || 0;
          reportProgress(total > 0 ? Math.min(loaded, total) : loaded);
        }
      }
    );
    progress.completedBytes += end - start;
    reportProgress();
  }
  return uploadId;
}

function Upload({ fetchImages, darkMode, editingAsset = null, onSaved }) {
  const [title, setTitle] = useState(editingAsset?.title || "");
  const [category, setCategory] = useState(
    String(editingAsset?.category || "").split(",").map((value) => value.trim()).filter(Boolean).slice(0, 2)
  );
  const [availableCategories, setAvailableCategories] = useState([]);
  const [collection, setCollection] = useState(editingAsset?.collection || "");
  const [availableCollections, setAvailableCollections] = useState([]);
  const [keywords, setKeywords] = useState(editingAsset?.keywords || "");
  const [description, setDescription] = useState(editingAsset?.description || "");
  const [type, setType] = useState(editingAsset?.type || "");
  const [image, setImage] = useState(null);
  const [thumbnail, setThumbnail] = useState(null);
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const uploadRequestRef = useRef(null);

  const storedPermissions = (() => {
    try {
      return JSON.parse(localStorage.getItem("userPermissions") || "{}") || {};
    } catch (err) {
      return {};
    }
  })();
  const currentUserRole = typeof window !== "undefined" ? (localStorage.getItem("userRole") || "").toLowerCase() : "";
  const currentUploadLimitConfig = (() => {
    const value = Number(storedPermissions.upload_limit_value ?? 20);
    const unit = String(storedPermissions.upload_limit_unit || "MB").toUpperCase();
    const safeValue = [1, 5, 10, 20, 100].includes(value) ? value : 20;
    const safeUnit = ["MB", "GB"].includes(unit) ? unit : "MB";
    const configuredBytes = safeValue * (safeUnit === "GB" ? 1024 ** 3 : 1024 ** 2);
    const effectiveBytes = Math.min(configuredBytes, SERVER_MAX_UPLOAD_BYTES);
    return {
      value: safeValue,
      unit: safeUnit,
      bytes: effectiveBytes,
      label: effectiveBytes < configuredBytes
        ? `${formatUploadLimit(effectiveBytes)} (system maximum; admin setting: ${safeValue} ${safeUnit})`
        : `${safeValue} ${safeUnit}`
    };
  })();
  const requiresTemplateThumbnail = !editingAsset && collection.trim().toLowerCase() === "templates";

  const fieldStyle = {
    width: "100%",
    padding: "10px",
    borderRadius: "8px",
    border: `1px solid ${darkMode ? "#4b5563" : "#ccc"}`,
    background: darkMode ? "#2a2a2a" : "#fff",
    color: darkMode ? "#f5f5f5" : "#111",
  };

  const fieldLabelStyle = {
    display: "block",
    marginBottom: "6px",
    fontWeight: "600",
  };
  const requiredMarkerStyle = {
    color: "#dc2626",
    fontSize: "0.75em",
    marginLeft: "3px",
  };

  const isDisabled = editingAsset
    ? !title.trim() || !description.trim() || category.length === 0 || !collection ||
      !keywords.trim() || !type.trim() || loading
    : !title.trim() || !description.trim() || category.length === 0 || !keywords.trim() ||
      !type.trim() || !image || (requiresTemplateThumbnail && !thumbnail) || loading;

  const buttonStyle = {
    padding: "12px 24px",
    background: isDisabled ? "gray" : darkMode ? "#f5f5f5" : "#111",
    color: isDisabled ? "white" : darkMode ? "#111" : "white",
    border: "none",
    borderRadius: "12px",
    cursor: isDisabled ? "not-allowed" : "pointer",
    marginTop: "20px",
    fontWeight: "700",
  };

  // 🧠 cleanup preview URL to avoid memory leak
  useEffect(() => {
    return () => {
      if (preview) {
        URL.revokeObjectURL(preview);
      }
    };
  }, [preview]);

  useEffect(() => {
    const getStoredCategories = () => {
      try {
        const cachedCategories = localStorage.getItem(CATEGORY_STORAGE_KEY);
        if (cachedCategories) {
          const parsed = JSON.parse(cachedCategories);
          if (Array.isArray(parsed) && parsed.length > 0) {
            return parsed;
          }
        }
      } catch (err) {
        console.error("Invalid cached categories", err);
      }
      return DEFAULT_CATEGORY_OPTIONS;
    };

    const loadCategories = async () => {
      const fallbackCategories = getStoredCategories();
      setAvailableCategories(fallbackCategories);

      try {
        const res = await axios.get(
          `${API_BASE_URL}/categories`
        );
        const categories = Array.isArray(res.data) && res.data.length > 0 ? res.data : fallbackCategories;
        setAvailableCategories(categories);
        localStorage.setItem(CATEGORY_STORAGE_KEY, JSON.stringify(categories));
      } catch (err) {
        console.error("Failed to load categories", err);
        setAvailableCategories(fallbackCategories);
      }
    };

    const loadCollections = async () => {
      try {
        const res = await axios.get(
          `${API_BASE_URL}/collections`
        );
        const collections = Array.isArray(res.data) ? res.data : [];
        setAvailableCollections(collections);
        localStorage.setItem(COLLECTION_STORAGE_KEY, JSON.stringify(collections));
      } catch (err) {
        console.error("Failed to load collections", err);
        try {
          const cachedCollections = localStorage.getItem(COLLECTION_STORAGE_KEY);
          if (cachedCollections) {
            const parsed = JSON.parse(cachedCollections);
            if (Array.isArray(parsed)) {
              setAvailableCollections(parsed);
            }
          }
        } catch (cacheErr) {
          console.error("Invalid cached collections", cacheErr);
        }
      }
    };

    loadCategories();
    loadCollections();

    const handleCategoryUpdate = () => {
      loadCategories();
    };

    const handleCollectionUpdate = () => {
      loadCollections();
    };

    const handleStorageUpdate = (event) => {
      if (event.key === CATEGORY_STORAGE_KEY) {
        loadCategories();
      }
    };

    window.addEventListener("asset-categories-updated", handleCategoryUpdate);
    window.addEventListener("asset-collections-updated", handleCollectionUpdate);
    window.addEventListener("storage", handleStorageUpdate);

    return () => {
      window.removeEventListener("asset-categories-updated", handleCategoryUpdate);
      window.removeEventListener("asset-collections-updated", handleCollectionUpdate);
      window.removeEventListener("storage", handleStorageUpdate);
    };
  }, []);

  const handleUpload = async (e) => {
    e.preventDefault();

    const token = localStorage.getItem("token");

    if (!token) {
      alert("Please login first");
      return;
    }

    const trimmedTitle = limitWords(title, 5);
    const trimmedDescription = limitWords(description, 10);
    const trimmedKeywords = formatKeywords(keywords, 14);

    if (requiresTemplateThumbnail && !thumbnail) {
      toast.error("A thumbnail is required for the Templates collection.");
      return;
    }

    if (!trimmedTitle || !trimmedDescription || category.length === 0 || !trimmedKeywords ||
        !type.trim() || (!editingAsset && !image) ||
        (editingAsset && !collection.trim())) {
      alert("All fields are required");
      return;
    }
    const effectiveUploadLimitBytes = currentUserRole === "contributor"
      ? currentUploadLimitConfig.bytes
      : SERVER_MAX_UPLOAD_BYTES;
    if (!editingAsset && image && image.size > effectiveUploadLimitBytes) {
      toast.error(`File exceeds your ${formatUploadLimit(effectiveUploadLimitBytes)} upload limit.`);
      return;
    }
    if (!editingAsset && image) {
      const allowedExtensions = new Set([
        ".jpg", ".jpeg", ".png", ".webp", ".gif", ".svg", ".psd", ".psb", ".ai", ".eps", ".pdf",
        ".zip", ".mp4", ".avi", ".mkv", ".mov", ".webm", ".aep", ".prproj"
      ]);
      const extension = image.name.slice(image.name.lastIndexOf(".")).toLowerCase();
      if (!allowedExtensions.has(extension)) {
        toast.error("Only supported image, design, document, video, and project files are allowed.");
        return;
      }
    }

    if (editingAsset) {
      try {
        setLoading(true);
        const response = await axios.put(
          `${API_BASE_URL}/images/${editingAsset.id}`,
          {
            title: trimmedTitle,
            category: category.join(","),
            collection,
            keywords: trimmedKeywords,
            description: trimmedDescription,
            type
          },
          { headers: buildAuthHeaders() }
        );
        toast.success("Asset metadata saved.");
        onSaved?.(response.data);
      } catch (err) {
        console.error(err);
        toast.error(err?.response?.data?.error || err?.response?.data || "Unable to save asset metadata.");
      } finally {
        setLoading(false);
      }
      return;
    }

    const fingerprint = JSON.stringify([
      image.name,
      image.size,
      image.lastModified,
      trimmedTitle,
      category.join(","),
      collection,
      trimmedKeywords,
      trimmedDescription,
      type,
      thumbnail?.name || "",
      thumbnail?.size || 0,
      thumbnail?.lastModified || 0
    ]);
    if (!uploadRequestRef.current || uploadRequestRef.current.fingerprint !== fingerprint) {
      uploadRequestRef.current = {
        fingerprint,
        id: createUploadRequestId(),
        thumbnailId: thumbnail ? createUploadRequestId() : null
      };
    }
    const uploadRequest = uploadRequestRef.current;

    try {
      setLoading(true);
      setUploadProgress(0);
      const uploadLocation = currentUserRole === "contributor"
        ? await getBrowserUploadLocation()
        : null;
      const progress = {
        completedBytes: 0,
        totalBytes: image.size + (thumbnail?.size || 0),
        onProgress: setUploadProgress
      };
      const uploadId = await uploadFileInChunks({
        file: image,
        uploadRequestId: uploadRequest.id,
        fieldName: "image",
        formFields: {
          title: trimmedTitle,
          category: category.join(","),
          collection,
          keywords: trimmedKeywords,
          description: trimmedDescription,
          type,
          ...(uploadLocation || {})
        },
        progress
      });
      const thumbnailUploadId = thumbnail
        ? await uploadFileInChunks({
            file: thumbnail,
            uploadRequestId: uploadRequest.thumbnailId,
            fieldName: "thumbnail",
            parentUploadId: uploadId,
            progress
          })
        : null;
      const res = await axios.post(
        `${API_BASE_URL}/upload/chunked/${encodeURIComponent(uploadId)}/complete`,
        { thumbnail_upload_id: thumbnailUploadId },
        {
          headers: { ...buildAuthHeaders(), "Idempotency-Key": uploadRequest.id },
          skipGlobalLoading: true
        }
      );

      if (
        res.data?.upload_complete !== true ||
        res.data?.finalized !== true ||
        !Number.isSafeInteger(res.data?.id) ||
        res.data.id <= 0 ||
        res.data.file_size !== image.size
      ) {
        throw new Error("The server did not confirm that the original file was saved.");
      }
      uploadRequestRef.current = null;
setUploadProgress(100);
      if (String(res.data?.thumbnail_processing_status || "").toUpperCase() === "FAILED") {
        toast.warning("Original file saved, but thumbnail processing failed. Retry it from your uploads.");
      } else {
        toast.success("Original file saved. Thumbnail processing is continuing.");
      }

      fetchImages();

      // reset form safely
      setTitle("");
      setCategory([]);
      setCollection("");
      setType("");
      setDescription("");
      setKeywords("");
      setImage(null);
      setThumbnail(null);

      if (preview) {
        URL.revokeObjectURL(preview);
      }
      setPreview(null);

    } catch (err) {
      console.error(err);
      const errorData = err?.response?.data;
      toast.error(
        errorData?.error ||
        (typeof errorData === "string" ? errorData : null) ||
        err?.message ||
        "Upload failed"
      );
    } finally {

  setLoading(false);

  setTimeout(() => {
    setUploadProgress(0);
  }, 1500);

}
  };

  const handleCategorySelection = (index, value) => {
    setCategory((prev) => {
      const next = [...prev];
      next[index] = value;
      return next.filter(Boolean);
    });
  };

  const getCategoryOptions = (index) => {
    const selectedInOtherField = index === 0 ? category[1] : category[0];
    return availableCategories.filter((option) => option.name !== selectedInOtherField);
  };

  const handleTitleChange = (e) => {
    setTitle(limitWords(e.target.value, 5));
  };

  const handleDescriptionChange = (e) => {
    setDescription(limitWords(e.target.value, 10));
  };

  const handleKeywordChange = (e) => {
    setKeywords(e.target.value);
  };

  const handleKeywordKeyDown = (e) => {
    if (e.key === "Tab") {
      e.preventDefault();
      const formatted = formatKeywords(keywords, 14);
      setKeywords(formatted);
    }
  };

  return (
    <>
      <div style={editingAsset ? {
        position: "fixed",
        inset: 0,
        zIndex: 10000,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "20px",
        overflowY: "auto",
        background: "rgba(0,0,0,0.7)"
      } : undefined} className={editingAsset ? "upload-edit-overlay" : undefined}>
      <div className={`upload-surface${darkMode ? " upload-surface--dark" : ""}${editingAsset ? " upload-surface--editing" : ""}`} style={editingAsset ? {
        width: "min(760px, 100%)",
        maxHeight: "90vh",
        overflowY: "auto"
      } : undefined}>
        <header className="upload-card-header">
          <div className="upload-card-eyebrow">
            <span className="upload-card-eyebrow-dot" aria-hidden="true" />
            CREATOR STUDIO
          </div>
          <h2>{editingAsset ? "Edit Not Submitted Asset" : "Upload Image"}</h2>
          <p>Prepare your creative asset with clear details so it can be reviewed and discovered.</p>
        </header>
        {editingAsset?.extension && (
          <p className="upload-file-type">File type: {String(editingAsset.extension).replace(/^\./, "").toUpperCase()}</p>
        )}

      <form className="upload-form" onSubmit={handleUpload}>

        <div className="upload-form-grid upload-metadata-fields">
          <div className="upload-field">
            <label className="upload-field-label" htmlFor="upload-title" style={fieldLabelStyle}>
              Title <span aria-hidden="true" style={requiredMarkerStyle}>*</span>
            </label>
            <input
              id="upload-title"
              type="text"
              placeholder="Title (max 5 words)"
              required
              value={title}
              onChange={handleTitleChange}
              style={{ ...fieldStyle }}
            />
          </div>
          <div className="upload-field">
            <label className="upload-field-label" htmlFor="upload-description" style={fieldLabelStyle}>
              Description <span aria-hidden="true" style={requiredMarkerStyle}>*</span>
            </label>
            <textarea
              id="upload-description"
              placeholder="Description (max 10 words)"
              required
              value={description}
              onChange={handleDescriptionChange}
              rows={1}
              style={{ ...fieldStyle, minHeight: "42px", resize: "vertical" }}
            />
          </div>
          <div className="upload-field">
            <label className="upload-field-label" htmlFor="upload-keywords" style={fieldLabelStyle}>
              Keywords <span aria-hidden="true" style={requiredMarkerStyle}>*</span>
            </label>
            <input
              id="upload-keywords"
              type="text"
              placeholder="Keywords (max 14 words, Press Tab key to set Auto - format)"
              required
              value={keywords}
              onChange={handleKeywordChange}
              onKeyDown={handleKeywordKeyDown}
              style={{ ...fieldStyle }}
            />
          </div>
        </div>

        <label
          className="upload-section-label"
          style={{
            display: "block",
            marginBottom: "6px",
            fontWeight: "600",
          }}
        >
          Category <span>(1 required, 2 max)</span>
        </label>
        <div className="upload-form-grid upload-category-fields">
          <div className="upload-field">
            <select
              value={category[0] || ""}
              onChange={(e) => handleCategorySelection(0, e.target.value)}
              style={{ ...fieldStyle }}
            >
              <option value="">Select primary category</option>
              {getCategoryOptions(0).map((categoryOption) => (
                <option key={categoryOption.id} value={categoryOption.name}>
                  {categoryOption.name}
                </option>
              ))}
            </select>
          </div>
          <div className="upload-field">
            <select
              value={category[1] || ""}
              onChange={(e) => handleCategorySelection(1, e.target.value)}
              style={{ ...fieldStyle }}
            >
              <option value="">Select optional category</option>
              {getCategoryOptions(1).map((categoryOption) => (
                <option key={categoryOption.id} value={categoryOption.name}>
                  {categoryOption.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="upload-form-grid upload-collection-fields">
          <div className="upload-field">
            <label
              className="upload-field-label"
              style={{
                display: "block",
                marginBottom: "6px",
                fontWeight: "600",
              }}
            >
              Collection
            </label>
            <select
              value={collection}
              onChange={(e) => setCollection(e.target.value)}
              style={{ ...fieldStyle }}
            >
              <option value="">Select Collection</option>
              {availableCollections.map((collectionOption) => (
                <option key={collectionOption.id || collectionOption.name} value={collectionOption.name}>
                  {collectionOption.name}
                </option>
              ))}
            </select>
          </div>
          <div className="upload-field">
            <label className="upload-field-label" htmlFor="upload-type" style={fieldLabelStyle}>
              Type <span aria-hidden="true" style={requiredMarkerStyle}>*</span>
            </label>
            <select
              id="upload-type"
              value={type}
              required
              onChange={(e) => setType(e.target.value)}
              style={{ ...fieldStyle }}
            >
              <option value="">Select Type</option>
              <option value="commercial">Commercial</option>
              <option value="editorial">Editorial</option>
            </select>
          </div>
        </div>

        {!editingAsset && <div className="upload-file-section">
          <label className="upload-field-label" htmlFor="upload-asset-file" style={fieldLabelStyle}>
            Asset file
            <span aria-hidden="true" style={requiredMarkerStyle}>*</span>
          </label>
          {currentUserRole === "contributor" && (
            <p style={{ margin: "0 0 8px", fontSize: "12px", color: darkMode ? "#d1d5db" : "#666" }}>
              Active upload limit: {currentUploadLimitConfig.label} (default: 20 MB)
            </p>
          )}
          <input
            id="upload-asset-file"
            type="file"
            accept=".jpg,.jpeg,.png,.webp,.gif,.svg,.psd,.psb,.ai,.eps,.pdf,.zip,.mp4,.avi,.mkv,.mov,.webm,.aep,.prproj"
            required
            onChange={(e) => {
              const file = e.target.files[0];

              if (!file) return;

              if (preview) URL.revokeObjectURL(preview);
              uploadRequestRef.current = null;
              setImage(file);

              const url = URL.createObjectURL(file);

              setPreview(url);
            }}
            className="upload-file-input"
            style={{
              ...fieldStyle,
              width: "100%",
              padding: "12px 10px",
            }}
          />
        </div>}

        {!editingAsset && <div className="upload-file-section">
          <label className="upload-field-label" style={{ display: "block", marginBottom: "6px", fontWeight: "600" }}>
            {requiresTemplateThumbnail ? "Thumbnail (required for Templates)" : "Optional thumbnail (recommended)"}
          </label>
          <input
            type="file"
            accept="image/*"
            required={requiresTemplateThumbnail}
            onChange={(e) => setThumbnail(e.target.files?.[0] || null)}
            className="upload-file-input"
            style={{
              ...fieldStyle,
              width: "100%",
              padding: "12px 10px",
            }}
          />
          <p style={{ marginTop: "4px", fontSize: "12px", color: "#999", marginBottom: "0" }}>
            {requiresTemplateThumbnail ? "A thumbnail is required for the Templates collection." : "optional thumbnail"}
          </p>
        </div>}

        {preview && (
          <div style={{ marginBottom: "20px" }}>
            <img
              className="upload-preview"
              src={preview}
              alt="Preview"
              width="300"
              style={{ borderRadius: "10px" }}
            />
          </div>
        )}
{loading && (

  <div
    style={{
      marginBottom: "20px",
    }}
  >

    <div
      style={{
        width: "100%",
        height: "20px",
        background: "#ddd",
        borderRadius: "20px",
        overflow: "hidden",
      }}
    >

      <div
        style={{
          width: `${uploadProgress}%`,
          height: "100%",
          background: "#4caf50",
          transition: "0.3s",
        }}
      />

    </div>

    <p
      style={{
        marginTop: "8px",
        fontWeight: "bold",
      }}
    >
      Uploading...
      {" "}
      {uploadProgress}%
    </p>

  </div>

)}
        <div className="upload-actions">
          {!editingAsset && currentUserRole === "contributor" && (
            <p style={{ flexBasis: "100%", margin: 0, fontSize: "12px", color: darkMode ? "#d1d5db" : "#667085" }}>
              Your browser may ask for location permission to estimate the upload city. Declining will not block uploads; we will estimate from your IP instead. We save only approximate location, not precise GPS coordinates or your IP address.
            </p>
          )}
          <button
            className="upload-submit-button"
            type="submit"
            disabled={isDisabled}
            style={buttonStyle}
          >
            {loading ? (editingAsset ? "Saving..." : "Uploading...") : (editingAsset ? "Save Metadata" : "Upload")}
          </button>
          {editingAsset && (
            <button className="upload-cancel-button" type="button" onClick={() => onSaved?.(null)}>
              Cancel
            </button>
          )}
        </div>

      </form>
      </div>
      </div>
    </>
  );
}

export default Upload;