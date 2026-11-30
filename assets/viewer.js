
(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const invitationId = params.get("id");

  let pageFlip = null;
  let zoomLevel = 1;

  /* HIỂN THỊ LỖI */
  function showError(message) {
    if ($("loading")) $("loading").hidden = true;
    if ($("intro")) $("intro").hidden = true;
    if ($("reader")) $("reader").hidden = true;

    if ($("errorMessage")) {
      $("errorMessage").textContent = message;
    }

    if ($("errorBox")) {
      $("errorBox").hidden = false;
    }
  }

  /* ĐƯỜNG DẪN TÀI NGUYÊN */
  function assetUrl(path) {
    return new URL(path, new URL("./", location.href)).href;
  }

  /* TẢI CÁC TRANG ẢNH */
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
        image.onerror = () => {
          reject(new Error("Không tìm thấy ảnh trang thư mời: " + path));
        };
      });

      page.appendChild(image);
      pages.push(page);
    }

    return pages;
  }

  /* TẢI VÀ CHUYỂN PDF THÀNH ẢNH */
  async function loadPdfPages(path) {
    if (!window.pdfjsLib) {
      throw new Error(
        "Thư viện đọc PDF chưa tải được. Hãy tải lại trang hoặc thử trình duyệt khác."
      );
    }

    pdfjsLib.GlobalWorkerOptions.workerSrc =
      "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

    const loadingTask = pdfjsLib.getDocument({
      url: assetUrl(path)
    });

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

      const context = canvas.getContext("2d", {
        alpha: false
      });

      await pdfPage.render({
        canvasContext: context,
        viewport
      }).promise;

      const wrapper = document.createElement("div");
      wrapper.className = "page";
      wrapper.appendChild(canvas);

      pages.push(wrapper);
    }

    return pages;
  }

  /* TỈ LỆ TRANG THƯ MỜI */
  function getPageRatio(page) {
    const media = page.querySelector("img, canvas");

    if (!media) return 0.707;

    const width = media.naturalWidth || media.width;
    const height = media.naturalHeight || media.height;

    return width && height ? width / height : 0.707;
  }

  /* PHÓNG TO - THU NHỎ */

  /* PHÓNG TO - THU NHỎ VÀ CUỘN NỘI DUNG */
  function setupZoom() {
    const bookElement = $("book");
    const bookFrame = document.querySelector(".book-frame");
    const zoomStage = document.querySelector(".book-zoom-stage");

    const zoomIn = $("zoomIn");
    const zoomOut = $("zoomOut");
    const zoomReset = $("zoomReset");

    if (!bookElement || !bookFrame || !zoomStage) {
      console.error("Thiếu book-frame hoặc book-zoom-stage trong HTML.");
      return;
    }

    const clampZoom = (value) => {
      return Math.max(0.6, Math.min(2, value));
    };

    /* LẤY KÍCH THƯỚC GỐC CỦA SÁCH */
    const getBookSize = () => {
      const page = bookElement.querySelector(".stf__parent");

      return {
        width: page?.offsetWidth || bookElement.offsetWidth || 300,
        height: page?.offsetHeight || bookElement.offsetHeight || 450
      };
    };

    const baseSize = getBookSize();

    /* CẬP NHẬT KÍCH THƯỚC KHUNG THEO MỨC ZOOM */
    function updateZoom() {
      const width = Math.ceil(baseSize.width * zoomLevel);
      const height = Math.ceil(baseSize.height * zoomLevel);

      zoomStage.style.position = "relative";
      zoomStage.style.width = width + "px";
      zoomStage.style.height = height + "px";
      zoomStage.style.minWidth = width + "px";
      zoomStage.style.minHeight = height + "px";

      bookElement.style.position = "absolute";
      bookElement.style.left = "0";
      bookElement.style.top = "0";
      bookElement.style.transformOrigin = "top left";
      bookElement.style.transform = `scale(${zoomLevel})`;

      if (zoomReset) {
        zoomReset.textContent = Math.round(zoomLevel * 100) + "%";
      }
    }

    /* NÚT PHÓNG TO */
    if (zoomIn) {
      zoomIn.onclick = () => {
        zoomLevel = clampZoom(zoomLevel + 0.1);
        updateZoom();
      };
    }

    /* NÚT THU NHỎ */
    if (zoomOut) {
      zoomOut.onclick = () => {
        zoomLevel = clampZoom(zoomLevel - 0.1);
        updateZoom();
      };
    }

    /* TRỞ VỀ 100% */
    if (zoomReset) {
      zoomReset.onclick = () => {
        zoomLevel = 1;
        updateZoom();
        bookFrame.scrollTo({ top: 0, left: 0, behavior: "smooth" });
      };
    }

    /* TÍNH KHOẢNG CÁCH HAI NGÓN TAY */
    function getTouchDistance(touches) {
      const dx = touches[0].clientX - touches[1].clientX;
      const dy = touches[0].clientY - touches[1].clientY;
      return Math.hypot(dx, dy);
    }

    /* PHÓNG TO BẰNG HAI NGÓN TAY */
    let pinchStartDistance = 0;
    let pinchStartZoom = 1;

    bookFrame.addEventListener("touchstart", (event) => {
      if (event.touches.length === 2) {
        pinchStartDistance = getTouchDistance(event.touches);
        pinchStartZoom = zoomLevel;
      }
    }, { passive: true });

    bookFrame.addEventListener("touchmove", (event) => {
      if (event.touches.length === 2 && pinchStartDistance > 0) {
        event.preventDefault();

        const currentDistance = getTouchDistance(event.touches);

        zoomLevel = clampZoom(
          pinchStartZoom * currentDistance / pinchStartDistance
        );

        updateZoom();
      }
    }, { passive: false });

    bookFrame.addEventListener("touchend", (event) => {
      if (event.touches.length < 2) {
        pinchStartDistance = 0;
      }
    });

    bookFrame.addEventListener("touchcancel", () => {
      pinchStartDistance = 0;
    });

    updateZoom();
  }

  /* KHỞI TẠO SÁCH LẬT */
  function startBook(pages) {
    if (!window.St || !window.St.PageFlip) {
      throw new Error(
        "Hiệu ứng lật sách chưa tải được. Hãy kiểm tra kết nối Internet rồi tải lại trang."
      );
    }

    const mobile = window.innerWidth <= 760;
    const ratio = Math.max(
      0.5,
      Math.min(1.5, getPageRatio(pages[0]))
    );

    const availableHeight = Math.max(
      360,
      window.innerHeight - (mobile ? 190 : 150)
    );

    let height = Math.min(
      mobile ? 650 : 900,
      availableHeight
    );

    let width = height * ratio;

    if (mobile) {
      width = Math.min(
        width,
        window.innerWidth - 24
      );

      height = width / ratio;
    } else {
      width = Math.min(
        width,
        720,
        (window.innerWidth - 90) / 2
      );

      height = width / ratio;
      height = Math.min(height, availableHeight);
      width = height * ratio;
    }

    width = Math.max(240, Math.floor(width));
    height = Math.max(340, Math.floor(height));

    const book = $("book");
    book.innerHTML = "";
    book.style.transform = "scale(1)";

    pageFlip = new St.PageFlip(book, {
      width: width,
      height: height,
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

    /* KÍCH HOẠT ZOOM */
    setupZoom();

    /* CẬP NHẬT SỐ TRANG */
    const updateCount = () => {
      const current = pageFlip.getCurrentPageIndex();
      const total = pageFlip.getPageCount();

      $("pageCount").textContent =
        `${current + 1} / ${total}`;

      $("previous").disabled = current <= 0;
      $("next").disabled = current >= total - 1;
    };

    pageFlip.on("flip", updateCount);
    updateCount();

    /* CHUYỂN TRANG */
    $("previous").onclick = () => {
      if (pageFlip) pageFlip.flipPrev();
    };

    $("next").onclick = () => {
      if (pageFlip) pageFlip.flipNext();
    };

    /* TOÀN MÀN HÌNH */
    $("fullscreen").onclick = async () => {
      try {
        if (!document.fullscreenElement) {
          await $("reader").requestFullscreen();
        } else {
          await document.exitFullscreen();
        }
      } catch {
        $("reader").classList.toggle("reader-expanded");
      }
    };
  }

  /* TẢI DỮ LIỆU THƯ MỜI */
  async function boot() {
    if (!invitationId) {
      throw new Error(
        "Đường link chưa có mã thư mời. Vui lòng kiểm tra phần ?id= ở cuối đường link."
      );
    }

    const dataUrl = assetUrl(
      "data/invitations/" +
      encodeURIComponent(invitationId) +
      ".json"
    );

    const response = await fetch(dataUrl, {
      cache: "no-store"
    });

    if (!response.ok) {
      throw new Error(
        `Không tìm thấy dữ liệu thư mời (HTTP ${response.status}). Kiểm tra file JSON trên GitHub.`
      );
    }

    const data = await response.json();

    if (data.id && data.id !== invitationId) {
      throw new Error(
        "Mã thư mời trong file dữ liệu không khớp với đường link."
      );
    }

    /* HIỂN THỊ ẢNH BÌA RIÊNG */
    const cover = $("introCover");
    const placeholder = $("coverPlaceholder");
    const coverInner = document.querySelector(
      ".cover-image-inner"
    );

    if (cover && data.cover) {
      cover.hidden = true;

      cover.onload = () => {
        cover.hidden = false;

        if (placeholder) {
          placeholder.hidden = true;
        }

        if (coverInner) {
          coverInner.classList.add("has-image");
        }
      };

      cover.onerror = () => {
        cover.hidden = true;

        if (placeholder) {
          placeholder.hidden = false;
        }

        console.error(
          "Không tải được ảnh bìa:",
          data.cover
        );
      };

      cover.src = assetUrl(data.cover);
    }

    /* TẢI TRANG PDF HOẶC ẢNH */
    let pages = [];
    let pdfError = null;

    if (data.pdf) {
      try {
        pages = await loadPdfPages(data.pdf);
      } catch (error) {
        pdfError = error;
      }
    }

    if (
      !pages.length &&
      Array.isArray(data.pages) &&
      data.pages.length
    ) {
      pages = await loadImagePages(data.pages);
    }

    if (!pages.length) {
      if (pdfError) {
        throw new Error(
          "Không tải được file PDF: " + pdfError.message
        );
      }

      throw new Error(
        "Thư mời chưa có PDF hoặc ảnh trang thư mời. Hãy kiểm tra trường pdf/pages trong file JSON."
      );
    }

    /* NHẠC NỀN */
    if (data.music) {
      $("backgroundMusic").src = assetUrl(data.music);
      $("soundToggle").hidden = false;

      $("soundToggle").onclick = async () => {
        const audio = $("backgroundMusic");

        if (audio.paused) {
          try {
            await audio.play();

            $("soundToggle").innerHTML =
              "♫ <span>TẮT NHẠC</span>";
          } catch {
            console.warn("Không phát được nhạc nền.");
          }
        } else {
          audio.pause();

          $("soundToggle").innerHTML =
            "♫ <span>BẬT NHẠC</span>";
        }
      };
    }

    /* HIỂN THỊ BÌA THƯ MỜI */
    $("loading").hidden = true;
    $("intro").hidden = false;

    /* NÚT MỞ THƯ MỜI */
    $("openInvitation").onclick = async () => {
      $("intro").hidden = true;
      $("reader").hidden = false;

      try {
        startBook(pages);

        if (data.music) {
          $("backgroundMusic")
            .play()
            .then(() => {
              $("soundToggle").innerHTML =
                "♫ <span>TẮT NHẠC</span>";
            })
            .catch(() => {});
        }
      } catch (error) {
        showError(
          error.message || "Không thể mở thư mời."
        );
      }
    };
  }

  /* NÚT TẢI LẠI */
  if ($("retryLoad")) {
    $("retryLoad").onclick = () => {
      location.reload();
    };
  }

  /* CHẠY CHƯƠNG TRÌNH */
  boot().catch((error) => {
    showError(
      error.message || "Không thể tải thư mời. Vui lòng thử lại."
    );
  });
})();
