(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const invitationId = params.get("id");
  let pageFlip = null;

  function showError(message) {
    $("loading").hidden = true;
    $("intro").hidden = true;
    $("reader").hidden = true;
    $("errorMessage").textContent = message;
    $("errorBox").hidden = false;
  }

  function assetUrl(path) {
    return new URL(path, new URL("./", location.href)).href;
  }

  async function loadImagePages(paths) {
    const pages = [];
    for (const path of paths) {
      const page = document.createElement("div");
      page.className = "page";
      const image = document.createElement("img");
      image.alt = "Trang thư mời";
      image.loading = "eager";
      image.src = assetUrl(path);
      await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = () => reject(new Error("Không tìm thấy ảnh trang thư mời: " + path));
      });
      page.appendChild(image);
      pages.push(page);
    }
    return pages;
  }

  async function loadPdfPages(path) {
    if (!window.pdfjsLib) throw new Error("Thư viện đọc PDF chưa tải được. Hãy tải lại trang hoặc thử trình duyệt khác.");
    pdfjsLib.GlobalWorkerOptions.workerSrc =
      "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

    const loadingTask = pdfjsLib.getDocument({ url: assetUrl(path) });
    const pdf = await loadingTask.promise;
    const pages = [];

    for (let number = 1; number <= pdf.numPages; number++) {
      const pdfPage = await pdf.getPage(number);
      const original = pdfPage.getViewport({ scale: 1 });
      const scale = Math.min(2, 1500 / original.width);
      const viewport = pdfPage.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const context = canvas.getContext("2d", { alpha: false });
      await pdfPage.render({ canvasContext: context, viewport }).promise;
      const wrapper = document.createElement("div");
      wrapper.className = "page";
      wrapper.appendChild(canvas);
      pages.push(wrapper);
    }
    return pages;
  }

  function getPageRatio(page) {
    const media = page.querySelector("img, canvas");
    if (!media) return 0.707;
    const width = media.naturalWidth || media.width;
    const height = media.naturalHeight || media.height;
    return width && height ? width / height : 0.707;
  }

  function startBook(pages) {
    if (!window.St || !window.St.PageFlip) {
      throw new Error("Hiệu ứng lật sách chưa tải được. Hãy kiểm tra kết nối Internet rồi tải lại trang.");
    }

    const mobile = window.innerWidth <= 760;
    const ratio = Math.max(0.5, Math.min(1.5, getPageRatio(pages[0])));
    const availableHeight = Math.max(360, window.innerHeight - (mobile ? 190 : 150));
    let height = Math.min(mobile ? 650 : 900, availableHeight);
    let width = height * ratio;

    if (mobile) {
      width = Math.min(width, window.innerWidth - 24);
      height = width / ratio;
    } else {
      width = Math.min(width, 720, (window.innerWidth - 90) / 2);
      height = width / ratio;
      height = Math.min(height, availableHeight);
      width = height * ratio;
    }

    width = Math.max(240, Math.floor(width));
    height = Math.max(340, Math.floor(height));

    const book = $("book");
    book.innerHTML = "";
    pageFlip = new St.PageFlip(book, {
      width,
      height,
      size: "fixed",
      minWidth: 240,
      maxWidth: 720,
      minHeight: 340,
      maxHeight: 1000,
      showCover: false,
      usePortrait: true,
      drawShadow: true,
      maxShadowOpacity: 0.28,
      flippingTime: 850,
      mobileScrollSupport: false,
      autoSize: true
    });

    pageFlip.loadFromHTML(pages);
    
/* PHÓNG TO - THU NHỎ NỘI DUNG THIỆP */



/* =========================================
   ZOOM BANG NUT VA HAI NGON TAY
========================================= */

let zoomLevel = 1;
let pinchStartDistance = 0;
let pinchStartZoom = 1;

const bookElement = $("book");
const bookFrame = document.querySelector(".book-frame");
const zoomReset = $("zoomReset");

const limitZoom = value => Math.max(0.6, Math.min(2, value));

function updateZoom() {
  bookElement.style.transform = `scale(${zoomLevel})`;
  bookElement.style.transformOrigin = "top center";
  zoomReset.textContent = Math.round(zoomLevel * 100) + "%";
}

function touchDistance(touches) {
  const x = touches[0].clientX - touches[1].clientX;
  const y = touches[0].clientY - touches[1].clientY;
  return Math.sqrt(x * x + y * y);
}

/* NUT PHONG TO */
$("zoomIn").onclick = () => {
  zoomLevel = limitZoom(zoomLevel + 0.1);
  updateZoom();
};

/* NUT THU NHO */
$("zoomOut").onclick = () => {
  zoomLevel = limitZoom(zoomLevel - 0.1);
  updateZoom();
};

/* TRO VE 100% */
zoomReset.onclick = () => {
  zoomLevel = 1;
  updateZoom();
};

/* BAT THAO TAC HAI NGON TAY TREN KHUNG SACH */
bookFrame.addEventListener("touchstart", event => {
  if (event.touches.length === 2) {
    event.preventDefault();
    event.stopImmediatePropagation();

    pinchStartDistance = touchDistance(event.touches);
    pinchStartZoom = zoomLevel;
  }
}, { passive: false, capture: true });

bookFrame.addEventListener("touchmove", event => {
  if (event.touches.length === 2 && pinchStartDistance > 0) {
    event.preventDefault();
    event.stopImmediatePropagation();

    const currentDistance = touchDistance(event.touches);

    zoomLevel = limitZoom(
      pinchStartZoom * currentDistance / pinchStartDistance
    );

    updateZoom();
  }
}, { passive: false, capture: true });

bookFrame.addEventListener("touchend", event => {
  if (event.touches.length < 2) {
    pinchStartDistance = 0;
  }
}, { passive: false, capture: true });

bookFrame.addEventListener("touchcancel", () => {
  pinchStartDistance = 0;
}, { passive: false, capture: true });

updateZoom();


/* CẢM ỨNG HAI NGÓN TAY TRÊN ĐIỆN THOẠI */

let startDistance = 0;
let startZoom = 1;

const getTouchDistance = touches => {
  const dx = touches[0].clientX - touches[1].clientX;
  const dy = touches[0].clientY - touches[1].clientY;
  return Math.hypot(dx, dy);
};

bookElement.addEventListener("touchstart", event => {
  if (event.touches.length === 2) {
    event.preventDefault();
    event.stopPropagation();

    startDistance = getTouchDistance(event.touches);
    startZoom = zoomLevel;
  }
}, { passive: false, capture: true });

bookElement.addEventListener("touchmove", event => {
  if (event.touches.length === 2 && startDistance > 0) {
    event.preventDefault();
    event.stopPropagation();

    const currentDistance = getTouchDistance(event.touches);
    zoomLevel = clampZoom(
      startZoom * currentDistance / startDistance
    );

    updateZoom();
  }
}, { passive: false, capture: true });

bookElement.addEventListener("touchend", event => {
  if (event.touches.length < 2) {
    startDistance = 0;
  }
}, { passive: false, capture: true });

updateZoom();


$("zoomIn").onclick = () => {
  zoomLevel = Math.min(1.6, zoomLevel + 0.1);
  updateZoom();
};

$("zoomOut").onclick = () => {
  zoomLevel = Math.max(0.6, zoomLevel - 0.1);
  updateZoom();
};

$("zoomReset").onclick = () => {
  zoomLevel = 1;
  updateZoom();
};

updateZoom();


    const updateCount = () => {
      $("pageCount").textContent = `${pageFlip.getCurrentPageIndex() + 1} / ${pageFlip.getPageCount()}`;
      $("previous").disabled = pageFlip.getCurrentPageIndex() <= 0;
      $("next").disabled = pageFlip.getCurrentPageIndex() >= pageFlip.getPageCount() - 1;
    };

    pageFlip.on("flip", updateCount);
    updateCount();

    $("previous").onclick = () => pageFlip && pageFlip.flipPrev();
    $("next").onclick = () => pageFlip && pageFlip.flipNext();
    $("fullscreen").onclick = async () => {
      try {
        if (!document.fullscreenElement) await $("reader").requestFullscreen();
        else await document.exitFullscreen();
      } catch {
        $("reader").classList.toggle("reader-expanded");
      }
    };
  }

  async function boot() {
    if (!invitationId) throw new Error("Đường link chưa có mã thư mời. Vui lòng kiểm tra phần ?id= ở cuối đường link.");

    const dataUrl = assetUrl("data/invitations/" + encodeURIComponent(invitationId) + ".json");
    const response = await fetch(dataUrl, { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`Không tìm thấy dữ liệu thư mời (HTTP ${response.status}). Kiểm tra file data/invitations/${invitationId}.json trên GitHub.`);
    }

    const data = await response.json();
    if (data.id && data.id !== invitationId) {
      throw new Error("Mã thư mời trong file dữ liệu không khớp với đường link.");
    }

    
/* HIỂN THỊ ẢNH BÌA THIẾT KẾ RIÊNG */

const cover = $("introCover");
const placeholder = $("coverPlaceholder");
const coverInner = document.querySelector(".cover-image-inner");

if (data.cover) {
    cover.src = assetUrl(data.cover);

    cover.onload = () => {
        cover.hidden = false;
        placeholder.hidden = true;
        coverInner.classList.add("has-image");
    };

    cover.onerror = () => {
        cover.hidden = true;
        placeholder.hidden = false;
        console.error("Không tải được ảnh bìa:", data.cover);
    };
}


    let pages = [];
    let pdfError = null;

    if (data.pdf) {
      try {
        pages = await loadPdfPages(data.pdf);
      } catch (error) {
        pdfError = error;
      }
    }

    if (!pages.length && Array.isArray(data.pages) && data.pages.length) {
      pages = await loadImagePages(data.pages);
    }

    if (!pages.length) {
      if (pdfError) throw new Error("Không tải được file PDF: " + pdfError.message);
      throw new Error("File dữ liệu đã mở được nhưng chưa có PDF hoặc ảnh trang thư mời. Hãy kiểm tra trường pdf/pages trong file JSON.");
    }

    if (data.music) {
      $("backgroundMusic").src = assetUrl(data.music);
      $("soundToggle").hidden = false;
      $("soundToggle").addEventListener("click", async () => {
        const audio = $("backgroundMusic");
        if (audio.paused) {
          try {
            await audio.play();
            $("soundToggle").innerHTML = "♫ <span>TẮT NHẠC</span>";
          } catch {
            showError("Không phát được nhạc nền. Bạn vẫn có thể xem thư mời bình thường.");
          }
        } else {
          audio.pause();
          $("soundToggle").innerHTML = "♫ <span>BẬT NHẠC</span>";
        }
      });
    }

    $("loading").hidden = true;
    $("intro").hidden = false;

    $("openInvitation").addEventListener("click", async () => {
      $("intro").hidden = true;
      $("reader").hidden = false;
      try {
        startBook(pages);
        if (data.music) {
          $("backgroundMusic").play().then(() => {
            $("soundToggle").innerHTML = "♫ <span>TẮT NHẠC</span>";
          }).catch(() => {});
        }
      } catch (error) {
        showError(error.message);
      }
    });
  }

  $("retryLoad").addEventListener("click", () => location.reload());

  boot().catch((error) => showError(error.message || "Không thể tải thư mời. Vui lòng thử lại."));
})();
