const imageInput = document.getElementById("imageInput");
const API_URL = "http://32.200.155.237/api/images";
const uploadBtn = document.getElementById("uploadBtn");
const loadingText = document.getElementById("loadingText");
const errorMessage = document.getElementById("errorMessage");
const gallery = document.getElementById("gallery");
const emptyMessage = document.getElementById("emptyMessage");
const fileNameDisplay = document.getElementById("fileNameDisplay");
const previewRow = document.getElementById("previewRow");
const previewThumbs = document.getElementById("previewThumbs");
const previewName = document.getElementById("previewName");
const imageCount = document.getElementById("imageCount");

const lightbox = document.getElementById("lightbox");
const lightboxImg = document.getElementById("lightboxImg");
const lightboxClose = document.getElementById("lightboxClose");

const DEFAULT_HINT = "PNG, JPG, GIF or WEBP · max 5 MB";
const MAX_SIZE = 5 * 1024 * 1024;
const ALLOWED_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];

let imageTotal = 0;
let allImages = [];
let visibleImages = [];
let uploading = false;
let previewUrls = [];
let selectedFiles = [];
let errorTimer = null;

const dropzone = document.getElementById("dropzone");
const searchInput = document.getElementById("searchInput");
const sortOrder = document.getElementById("sortOrder");
const noResults = document.getElementById("noResults");
const themeToggle = document.getElementById("themeToggle");

// ===== Bulk Delete Variables =====

const bulkActions = document.getElementById("bulkActions");
const selectAll = document.getElementById("selectAll");
const selectedCount = document.getElementById("selectedCount");
const bulkDeleteBtn = document.getElementById("bulkDeleteBtn");

const selectedImages = new Set();
let bulkDeleting = false;

// ===== Dark Mode =====

function applyTheme(dark) {
  document.documentElement.dataset.theme = dark ? "dark" : "light";

  themeToggle.textContent = dark ? "☀ Light mode" : "☾ Dark mode";

  themeToggle.setAttribute("aria-pressed", String(dark));
}

try {
  applyTheme(localStorage.getItem("cloudgallery-theme") === "dark");
} catch {
  applyTheme(false);
}

themeToggle.addEventListener("click", () => {
  const dark = document.documentElement.dataset.theme !== "dark";

  applyTheme(dark);

  try {
    localStorage.setItem("cloudgallery-theme", dark ? "dark" : "light");
  } catch {}
});

// ===== Image Filename and Timestamp =====

function displayName(filename) {
  return filename.replace(/^\d{13}-/, "");
}

function imageTime(image) {
  const prefix = image.filename.match(/^(\d{13})-/);

  return prefix
    ? Number(prefix[1])
    : (Date.parse(image.lastModified || image.LastModified || "") || 0);
}

// ===== Search and Sorting =====

function renderGallery() {
  const query = searchInput.value.trim().toLowerCase();

  visibleImages = allImages.filter(image =>
    image.filename.toLowerCase().includes(query)
  );

  visibleImages.sort((a, b) => {
    const name = displayName(a.filename).localeCompare(
      displayName(b.filename),
      undefined,
      { sensitivity: "base" }
    );

    if (sortOrder.value === "az") return name;

    if (sortOrder.value === "za") return -name;

    return (
      sortOrder.value === "oldest"
        ? imageTime(a) - imageTime(b)
        : imageTime(b) - imageTime(a)
    ) || name;
  });

  // Deselect hidden images to prevent accidental deletion

  const visibleKeys = new Set(
    visibleImages.map(image => image.filename)
  );

  for (const key of selectedImages) {
    if (!visibleKeys.has(key)) {
      selectedImages.delete(key);
    }
  }

  gallery.replaceChildren();

  imageTotal = allImages.length;

  visibleImages.forEach(image => {
    renderImageCard(image.url, image.filename);
  });

  emptyMessage.classList.toggle(
    "hidden",
    imageTotal !== 0
  );

  noResults.classList.toggle(
    "hidden",
    imageTotal === 0 || visibleImages.length !== 0
  );

  updateImageCount();
}

searchInput.addEventListener("input", renderGallery);
sortOrder.addEventListener("change", renderGallery);

// ===== Error Banner =====

function showError(message) {
  errorMessage.textContent = message;
  errorMessage.classList.remove("hidden");

  clearTimeout(errorTimer);

  errorTimer = setTimeout(hideError, 8000);
}

function hideError() {
  errorMessage.classList.add("hidden");
  errorMessage.textContent = "";
}

async function getServerError(response, fallback) {
  try {
    const data = await response.json();

    return data.error || fallback;
  } catch {
    return fallback;
  }
}

// ===== Lightbox =====

function openLightbox(src) {
  lightboxImg.src = src;
  lightbox.classList.remove("hidden");
}

function closeLightbox() {
  lightbox.classList.add("hidden");
  lightboxImg.src = "";
}

lightboxClose.addEventListener("click", closeLightbox);

lightbox.addEventListener("click", (e) => {
  if (e.target === lightbox) {
    closeLightbox();
  }
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    closeLightbox();
  }
});

// ===== Load Gallery from AWS =====

async function loadGallery() {
  try {
    const response = await fetch(API_URL);

    if (!response.ok) {
      throw new Error(
        await getServerError(response, "Could not load images")
      );
    }

    const images = await response.json();

    allImages = images;

    selectedImages.clear();

    renderGallery();

  } catch (error) {
    console.error("Failed to load images:", error);

    showError(
      "Could not load your gallery. Check your connection and refresh."
    );
  }
}

// ===== Normal File Selection =====

imageInput.addEventListener("change", () => {
  chooseFiles(Array.from(imageInput.files));
});

// ===== Drag and Drop Upload =====

dropzone.addEventListener("keydown", e => {
  if ((e.key === "Enter" || e.key === " ") && !uploading) {
    e.preventDefault();
    imageInput.click();
  }
});

for (const event of ["dragenter", "dragover"]) {
  dropzone.addEventListener(event, e => {
    e.preventDefault();

    if (!uploading) {
      dropzone.classList.add("drag-active");
    }
  });
}

dropzone.addEventListener("dragleave", e => {
  if (!dropzone.contains(e.relatedTarget)) {
    dropzone.classList.remove("drag-active");
  }
});

dropzone.addEventListener("drop", e => {
  e.preventDefault();

  dropzone.classList.remove("drag-active");

  if (!uploading) {
    chooseFiles(Array.from(e.dataTransfer.files));
  }
});

// Prevent browser from opening dropped files

for (const event of ["dragover", "drop"]) {
  window.addEventListener(event, e => {
    if (
      Array.from(e.dataTransfer?.types || []).includes("Files")
    ) {
      e.preventDefault();
    }
  });
}

// ===== File Validation =====

function chooseFiles(chosen) {
  if (uploading) return;

  hideError();

  imageInput.value = "";

  if (chosen.length === 0) return;

  const problems = [];

  selectedFiles = chosen.filter(file => {

    if (!ALLOWED_TYPES.includes(file.type)) {
      problems.push(
        `${file.name}: only PNG, JPG, GIF and WEBP are allowed`
      );

      return false;
    }

    if (file.size > MAX_SIZE) {
      problems.push(`${file.name}: larger than 5 MB`);

      return false;
    }

    return true;
  });

  if (problems.length > 0) {
    showError("Skipped: " + problems.join("; "));
  }

  if (selectedFiles.length === 0) {
    renderPreviewThumbs();

    previewRow.classList.add("hidden");

    fileNameDisplay.textContent = DEFAULT_HINT;

    imageInput.value = "";

    return;
  }

  renderPreviewThumbs();

  previewRow.classList.remove("hidden");

  fileNameDisplay.textContent = "Selected — ready to upload";
}

// ===== Image Preview Before Upload =====

function renderPreviewThumbs() {

  previewUrls.forEach(url => URL.revokeObjectURL(url));

  previewUrls = [];

  previewThumbs.innerHTML = "";

  selectedFiles.forEach((file, index) => {

    const wrapper = document.createElement("div");

    wrapper.className = "preview-thumb-wrapper";

    const thumb = document.createElement("img");

    thumb.src = URL.createObjectURL(file);

    previewUrls.push(thumb.src);

    thumb.alt = file.name;

    const removeBtn = document.createElement("button");

    removeBtn.className = "preview-thumb-remove";

    removeBtn.textContent = "✕";

    removeBtn.addEventListener("click", () => {

      if (uploading) return;

      selectedFiles.splice(index, 1);

      renderPreviewThumbs();

      if (selectedFiles.length === 0) {

        previewRow.classList.add("hidden");

        fileNameDisplay.textContent = DEFAULT_HINT;

        imageInput.value = "";
      }
    });

    wrapper.appendChild(thumb);

    wrapper.appendChild(removeBtn);

    previewThumbs.appendChild(wrapper);
  });

  previewName.textContent =
    `${selectedFiles.length} image${selectedFiles.length === 1 ? "" : "s"} selected`;
}

// ===== Multiple Image Upload =====

uploadBtn.addEventListener("click", async () => {

  if (selectedFiles.length === 0) {

    showError("Please choose at least one image first.");

    return;
  }

  hideError();

  uploading = true;

  imageInput.disabled = true;

  dropzone.classList.add("busy");

  uploadBtn.disabled = true;

  uploadBtn.textContent = "Uploading…";

  loadingText.classList.remove("hidden");

  const failures = [];

  for (const file of selectedFiles) {

    try {

      const formData = new FormData();

      formData.append("image", file);

      const response = await fetch(API_URL, {
        method: "POST",
        body: formData
      });

      if (!response.ok) {

        const message = await getServerError(
          response,
          "Upload failed"
        );

        failures.push(`${file.name}: ${message}`);
      }

    } catch (error) {

      console.error("Upload error:", error);

      failures.push(
        `${file.name}: could not reach the server`
      );
    }
  }

  await loadGallery();

  if (failures.length > 0) {
    showError(failures.join(" | "));
  }

  uploading = false;

  imageInput.disabled = false;

  dropzone.classList.remove("busy");

  uploadBtn.disabled = false;

  uploadBtn.textContent = "Upload Images";

  loadingText.classList.add("hidden");

  previewRow.classList.add("hidden");

  previewThumbs.innerHTML = "";

  fileNameDisplay.textContent = DEFAULT_HINT;

  imageInput.value = "";

  selectedFiles = [];

  renderPreviewThumbs();
});

// ===== Render Image Cards =====

function renderImageCard(imageURL, filename) {

  const card = document.createElement("div");

  card.className = "image-card";

  // Checkbox for bulk selection

  const checkbox = document.createElement("input");

  checkbox.type = "checkbox";

  checkbox.checked = selectedImages.has(filename);

  card.classList.toggle("selected", checkbox.checked);

  checkbox.className = "image-checkbox";

  checkbox.setAttribute(
    "aria-label",
    `Select ${filename}`
  );

  checkbox.addEventListener("click", e => {
    e.stopPropagation();
  });

  checkbox.addEventListener("change", () => {

    if (checkbox.checked) {

      selectedImages.add(filename);

      card.classList.add("selected");

    } else {

      selectedImages.delete(filename);

      card.classList.remove("selected");
    }

    updateBulkControls();
  });

  card.appendChild(checkbox);

  // Image

  const img = document.createElement("img");

  img.src = imageURL;

  img.alt = displayName(filename);

  img.loading = "lazy";

  card.addEventListener("click", () => {
    openLightbox(img.src);
  });

  // Delete button

  const overlay = document.createElement("div");

  overlay.className = "image-overlay";

  const deleteBtn = document.createElement("button");

  deleteBtn.className = "delete-btn";

  deleteBtn.textContent = "Remove";

  deleteBtn.addEventListener("click", async e => {

    e.stopPropagation();

    await deleteImage(filename, card);
  });

  overlay.appendChild(deleteBtn);

  card.appendChild(img);

  card.appendChild(overlay);

  // Display original filename

  const name = document.createElement("div");

  name.className = "image-filename";

  name.textContent = displayName(filename);

  name.title = filename;

  card.appendChild(name);

  gallery.appendChild(card);
}

// ===== Image Counter =====

function updateImageCount() {

  imageCount.textContent =
    visibleImages.length === imageTotal
      ? `${imageTotal} image${imageTotal === 1 ? "" : "s"}`
      : `${visibleImages.length} of ${imageTotal} images`;

  updateBulkControls();
}

// ===== Single Image Deletion =====

async function deleteImage(filename, card) {

  try {

    const response = await fetch(
      `${API_URL}/${encodeURIComponent(filename)}`,
      {
        method: "DELETE"
      }
    );

    if (!response.ok) {

      throw new Error(
        await getServerError(response, "Delete failed")
      );
    }

    selectedImages.delete(filename);

    allImages = allImages.filter(
      image => image.filename !== filename
    );

    renderGallery();

  } catch (error) {

    console.error("Failed to delete image:", error);

    showError(
      "Could not delete the image. Please try again."
    );
  }
}

// ===== Bulk Delete Controls =====

function updateBulkControls() {

  const count = selectedImages.size;

  bulkActions.classList.toggle(
    "hidden",
    visibleImages.length === 0
  );

  selectedCount.textContent = `${count} selected`;

  bulkDeleteBtn.textContent = bulkDeleting
    ? "Deleting..."
    : `Delete Selected (${count})`;

  bulkDeleteBtn.disabled = count === 0 || bulkDeleting;

  selectAll.checked =
    visibleImages.length > 0 &&
    count === visibleImages.length;

  selectAll.indeterminate =
    count > 0 && count < visibleImages.length;

  selectAll.disabled = bulkDeleting;

  searchInput.disabled = bulkDeleting;

  sortOrder.disabled = bulkDeleting;

  gallery.querySelectorAll(".image-checkbox")
    .forEach(checkbox => {
      checkbox.disabled = bulkDeleting;
    });

  gallery.querySelectorAll(".delete-btn")
    .forEach(button => {
      button.disabled = bulkDeleting;
    });
}

// ===== Select All / Deselect All =====

selectAll.addEventListener("change", () => {

  const checked = selectAll.checked;

  gallery.querySelectorAll(".image-checkbox")
    .forEach(checkbox => {

      checkbox.checked = checked;

      checkbox.dispatchEvent(new Event("change"));
    });

  updateBulkControls();
});

// ===== Multiple Image Deletion =====

bulkDeleteBtn.addEventListener("click", async () => {

  if (selectedImages.size === 0 || bulkDeleting) return;

  if (selectedImages.size > 1000) {

    showError("Select at most 1000 images at a time.");

    return;
  }

  const filenames = [...selectedImages];

  const confirmed = confirm(
    `Are you sure you want to delete ${filenames.length} selected image(s)?`
  );

  if (!confirmed) return;

  hideError();

  bulkDeleting = true;

  updateBulkControls();

  try {

    const response = await fetch(`${API_URL}/bulk`, {

      method: "DELETE",

      headers: {
        "Content-Type": "application/json"
      },

      body: JSON.stringify({ filenames })
    });

    if (!response.ok) {

      throw new Error(
        await getServerError(
          response,
          "Bulk deletion failed"
        )
      );
    }

    const result = await response.json();

    await loadGallery();

    if (result.failedCount > 0) {

      showError(
        `${result.deletedCount} deleted, ${result.failedCount} failed.`
      );
    }

  } catch (error) {

    console.error("Bulk delete error:", error);

    showError(
      error.message || "Could not delete selected images."
    );

  } finally {

    bulkDeleting = false;

    updateBulkControls();
  }
});

// ===== Load Gallery When Website Opens =====

loadGallery();