
(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const invitationId = params.get("id");

  let pageFlip = null;
  let zoomLevel = 1;

  /* =========================================
     1. HIỂN THỊ LỖI
  ========================================= */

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

  /* =========================================
     2. ĐƯỜNG DẪN TÀI NGUYÊN
  ========================================= */

  function assetUrl(path) {
    return new URL(path, new URL("./", location.href)).href;
  }

  /* =========================================
     3. TẢI CÁC TRANG ẢNH
  ========================================= */

  async function loadImagePages(paths) {
    const pages = [];

    for (const path of paths) {
      const page = document.createElement("div");
      page.className = "page";

      const image = document.createElement("img");
      image.alt = "Trang thư mời";
      image.loading = "eager";

      await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = () => {
          reject(
            new Error("Không tìm thấy ảnh trang thư mời: " + path)
          );
        };

        image.src = assetUrl(path);
      });

      page.appendChild(image);
      pages.push(page);
    }

    return pages;
  }

  /* =========================================
     4. TẢI PDF VÀ CHUYỂN THÀNH ẢNH
  ========================================= */

  async function loadPdfPages(path) {
    if (!window.pdfjsLib) {
      throw new Error(
        "Thư viện đọc PDF chưa tải được. Hãy tải lại trang."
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

  /* =========================================
     5. TÍNH TỈ LỆ TRANG
  ========================================= */

  function getPageRatio(page) {
    const media = page.querySelector("img, canvas");

    if (!media) return 0.707;

    const width = media.naturalWidth || media.width;
    const height = media.naturalHeight || media.height;

    return width && height ? width / height : 0.707;
  }

  /* =========================================
     6. ZOOM VÀ ĐIỀU KHIỂN CUỘN
  ========================================= */

function setupZoom() {
  const bookElement = $("book");
  const bookFrame = document.querySelector(".book-frame");
  const zoomStage = document.querySelector(".book-zoom-stage");

  const zoomIn = $("zoomIn");
  const zoomOut = $("zoomOut");
  const zoomReset = $("zoomReset");

  if (!bookElement || !bookFrame || !zoomStage) {
    throw new Error("Không tìm thấy thành phần hiển thị sách.");
  }

  const clampZoom = (value) =>
    Math.max(0.6, Math.min(2.5, value));

  const flipRoot = bookElement.querySelector(".stf__parent");

  const baseWidth =
    flipRoot?.offsetWidth || bookElement.offsetWidth || 300;

  const baseHeight =
    flipRoot?.offsetHeight || bookElement.offsetHeight || 450;

  // Cho phép cuộn cả ngang và dọc khi phóng to
  bookFrame.style.overflowX = "auto";
  bookFrame.style.overflowY = "auto";
  bookFrame.style.touchAction = "none";
  bookElement.style.touchAction = "none";

  function updateZoom() {
    const width = Math.ceil(baseWidth * zoomLevel);
    const height = Math.ceil(baseHeight * zoomLevel);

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
      zoomReset.textContent =
        Math.round(zoomLevel * 100) + "%";
    }
  }

  if (zoomIn) {
    zoomIn.onclick = () => {
      zoomLevel = clampZoom(zoomLevel + 0.1);
      updateZoom();
    };
  }

  if (zoomOut) {
    zoomOut.onclick = () => {
      zoomLevel = clampZoom(zoomLevel - 0.1);
      updateZoom();
    };
  }

  if (zoomReset) {
    zoomReset.onclick = () => {
      zoomLevel = 1;
      updateZoom();

      bookFrame.scrollTo({
        top: 0,
        left: 0,
        behavior: "smooth"
      });
    };
  }

  function getTouchDistance(touches) {
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return Math.hypot(dx, dy);
  }

  let pinchStartDistance = 0;
  let pinchStartZoom = 1;

  let touchStartX = 0;
  let touchStartY = 0;

  let startScrollTop = 0;
  let startScrollLeft = 0;

  let gestureDirection = null;

  // Bắt đầu chạm
  bookFrame.addEventListener("touchstart", (event) => {
    if (event.touches.length === 2) {
      event.preventDefault();
      event.stopPropagation();

      pinchStartDistance = getTouchDistance(event.touches);
      pinchStartZoom = zoomLevel;
      gestureDirection = "pinch";
      return;
    }

    if (event.touches.length === 1) {
      const touch = event.touches[0];

      touchStartX = touch.clientX;
      touchStartY = touch.clientY;

      startScrollTop = bookFrame.scrollTop;
      startScrollLeft = bookFrame.scrollLeft;

      gestureDirection = null;
    }
  }, { passive: false, capture: true });

  // Di chuyển ngón tay
  bookFrame.addEventListener("touchmove", (event) => {

    // Hai ngón: phóng to / thu nhỏ
    if (
      event.touches.length === 2 &&
      pinchStartDistance > 0
    ) {
      event.preventDefault();
      event.stopPropagation();

      const currentDistance = getTouchDistance(event.touches);

      zoomLevel = clampZoom(
        pinchStartZoom * currentDistance / pinchStartDistance
      );

      updateZoom();
      return;
    }

    if (event.touches.length !== 1) return;

    const touch = event.touches[0];

    const deltaX = touch.clientX - touchStartX;
    const deltaY = touch.clientY - touchStartY;

    const absX = Math.abs(deltaX);
    const absY = Math.abs(deltaY);

    // Nhận diện hướng vuốt
    if (!gestureDirection) {
      if (Math.max(absX, absY) < 8) return;

      if (absY > absX * 1.15) {
        gestureDirection = "vertical";
      } else if (absX > absY * 1.15) {
        gestureDirection = "horizontal";
      } else {
        return;
      }
    }

    // KHI ĐÃ PHÓNG TO: KÉO NỘI DUNG THEO CHIỀU DỌC
    if (gestureDirection === "vertical" && zoomLevel > 1) {
      event.preventDefault();
      event.stopPropagation();

      bookFrame.scrollTop = startScrollTop - deltaY;
      return;
    }

    // KHI ĐÃ PHÓNG TO: KÉO NỘI DUNG THEO CHIỀU NGANG
    if (gestureDirection === "horizontal" && zoomLevel > 1) {
      event.preventDefault();
      event.stopPropagation();

      bookFrame.scrollLeft = startScrollLeft - deltaX;
      return;
    }

    // Khi chưa phóng to, cho PageFlip xử lý vuốt ngang
    if (gestureDirection === "horizontal" && zoomLevel <= 1) {
      return;
    }

  }, { passive: false, capture: true });

  // Kết thúc chạm
  bookFrame.addEventListener("touchend", (event) => {
    if (
      gestureDirection === "vertical" ||
      (gestureDirection === "horizontal" && zoomLevel > 1)
    ) {
      event.stopPropagation();
    }

    if (event.touches.length < 2) {
      pinchStartDistance = 0;
    }

    if (event.touches.length === 0) {
      gestureDirection = null;
    }
  }, { passive: false, capture: true });

  // Hủy thao tác cảm ứng
  bookFrame.addEventListener("touchcancel", () => {
    pinchStartDistance = 0;
    gestureDirection = null;
  }, { passive: true, capture: true });

  updateZoom();
}


    /* LẤY KÍCH THƯỚC GỐC CỦA SÁCH */

    const flipRoot = bookElement.querySelector(".stf__parent");

    const baseWidth =
      flipRoot?.offsetWidth ||
      bookElement.offsetWidth ||
      300;

    const baseHeight =
      flipRoot?.offsetHeight ||
      bookElement.offsetHeight ||
      450;

    /* CẬP NHẬT KÍCH THƯỚC KHI ZOOM */

    function updateZoom() {
      const width = Math.ceil(baseWidth * zoomLevel);
      const height = Math.ceil(baseHeight * zoomLevel);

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
        zoomReset.textContent =
          Math.round(zoomLevel * 100) + "%";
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

        bookFrame.scrollTo({
          top: 0,
          left: 0,
          behavior: "smooth"
        });
      };
    }

    /* TÍNH KHOẢNG CÁCH HAI NGÓN */

    function getTouchDistance(touches) {
      const dx = touches[0].clientX - touches[1].clientX;
      const dy = touches[0].clientY - touches[1].clientY;

      return Math.hypot(dx, dy);
    }

    /* =====================================
       XỬ LÝ CẢM ỨNG ĐIỆN THOẠI

       - Hai ngón: phóng to / thu nhỏ
       - Một ngón vuốt dọc: cuộn nội dung
       - Một ngón vuốt ngang: lật trang
    ===================================== */

    let pinchStartDistance = 0;
    let pinchStartZoom = 1;

    let touchStartX = 0;
    let touchStartY = 0;
    let startScrollTop = 0;

    let gestureDirection = null;

    /*
      Tắt thao tác cuộn mặc định của trình duyệt
      để tự điều khiển thao tác cảm ứng.
    */

    bookFrame.style.touchAction = "none";
    bookElement.style.touchAction = "none";

    /* BẮT ĐẦU CHẠM */

    bookFrame.addEventListener(
      "touchstart",
      (event) => {
        if (event.touches.length === 2) {
          event.preventDefault();
          event.stopPropagation();

          pinchStartDistance = getTouchDistance(event.touches);
          pinchStartZoom = zoomLevel;

          gestureDirection = "pinch";
          return;
        }

        if (event.touches.length === 1) {
          const touch = event.touches[0];

          touchStartX = touch.clientX;
          touchStartY = touch.clientY;

          startScrollTop = bookFrame.scrollTop;
          gestureDirection = null;
        }
      },
      {
        passive: false,
        capture: true
      }
    );

    /* DI CHUYỂN NGÓN TAY */

    bookFrame.addEventListener(
      "touchmove",
      (event) => {
        /* XỬ LÝ PHÓNG TO BẰNG HAI NGÓN */

        if (
          event.touches.length === 2 &&
          pinchStartDistance > 0
        ) {
          event.preventDefault();
          event.stopPropagation();

          const currentDistance = getTouchDistance(event.touches);

          zoomLevel = clampZoom(
            pinchStartZoom *
            currentDistance /
            pinchStartDistance
          );

          updateZoom();
          return;
        }

        /* CHỈ XỬ LÝ MỘT NGÓN */

        if (event.touches.length !== 1) return;

        const touch = event.touches[0];

        const deltaX = touch.clientX - touchStartX;
        const deltaY = touch.clientY - touchStartY;

        const absX = Math.abs(deltaX);
        const absY = Math.abs(deltaY);

        /* CHỜ NGÓN TAY DI CHUYỂN ĐỦ XA */

        if (!gestureDirection) {
          if (Math.max(absX, absY) < 8) return;

          if (absY > absX * 1.15) {
            gestureDirection = "vertical";
          } else if (absX > absY * 1.15) {
            gestureDirection = "horizontal";
          } else {
            return;
          }
        }

        /* VUỐT DỌC: CUỘN NỘI DUNG */

        if (gestureDirection === "vertical") {
          event.preventDefault();
          event.stopPropagation();

          if (zoomLevel > 1) {
            bookFrame.scrollTop =
              startScrollTop - deltaY;
          }

          return;
        }

        /* VUỐT NGANG: ĐỂ PAGEFLIP XỬ LÝ */

        if (gestureDirection === "horizontal") {
          return;
        }
      },
      {
        passive: false,
        capture: true
      }
    );

    /* KẾT THÚC CHẠM */

    bookFrame.addEventListener(
      "touchend",
      (event) => {
        if (gestureDirection === "vertical") {
          event.stopPropagation();
        }

        if (event.touches.length < 2) {
          pinchStartDistance = 0;
        }

        if (event.touches.length === 0) {
          gestureDirection = null;
        }
      },
      {
        passive: false,
        capture: true
      }
    );

    /* HỦY CẢM ỨNG */

    bookFrame.addEventListener(
      "touchcancel",
      () => {
        pinchStartDistance = 0;
        gestureDirection = null;
      },
      {
        passive: true,
        capture: true
      }
    );

    updateZoom();
  }

  /* =========================================
     7. KHỞI TẠO SÁCH LẬT
  ========================================= */

  async function startBook(pages) {
    if (!window.St || !window.St.PageFlip) {
      throw new Error(
        "Hiệu ứng lật sách chưa tải được. Hãy kiểm tra kết nối Internet."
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

    zoomLevel = 1;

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

      /* CHO PHÉP HỖ TRỢ CUỘN TRÊN ĐIỆN THOẠI */
      mobileScrollSupport: true,

      autoSize: true
    });

    pageFlip.loadFromHTML(pages);

    /*
      ĐỢI PAGEFLIP DỰNG XONG KÍCH THƯỚC
      TRƯỚC KHI KÍCH HOẠT ZOOM
    */

    await new Promise((resolve) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(resolve);
      });
    });

    setupZoom();

    /* CẬP NHẬT SỐ TRANG */

    const updateCount = () => {
      const current = pageFlip.getCurrentPageIndex();
      const total = pageFlip.getPageCount();

      if ($("pageCount")) {
        $("pageCount").textContent =
          `${current + 1} / ${total}`;
      }

      if ($("previous")) {
        $("previous").disabled = current <= 0;
      }

      if ($("next")) {
        $("next").disabled = current >= total - 1;
      }
    };

    pageFlip.on("flip", updateCount);

    updateCount();

    /* NÚT TRANG TRƯỚC */

    if ($("previous")) {
      $("previous").onclick = () => {
        if (pageFlip) pageFlip.flipPrev();
      };
    }

    /* NÚT TRANG SAU */

    if ($("next")) {
      $("next").onclick = () => {
        if (pageFlip) pageFlip.flipNext();
      };
    }

    /* TOÀN MÀN HÌNH */

    if ($("fullscreen")) {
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
  }

  /* =========================================
     8. TẢI DỮ LIỆU THƯ MỜI
  ========================================= */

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

    /* =====================================
       ẢNH BÌA
    ===================================== */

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

    /* =====================================
       TẢI PDF HOẶC ẢNH TRANG
    ===================================== */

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

    /* =====================================
       NHẠC NỀN
    ===================================== */

    if (data.music) {
      const audio = $("backgroundMusic");
      const soundToggle = $("soundToggle");

      if (audio) {
        audio.src = assetUrl(data.music);
      }

      if (soundToggle) {
        soundToggle.hidden = false;

        soundToggle.onclick = async () => {
          if (!audio) return;

          if (audio.paused) {
            try {
              await audio.play();

              soundToggle.innerHTML =
                "♫ <span>TẮT NHẠC</span>";
            } catch {
              console.warn("Không phát được nhạc nền.");
            }
          } else {
            audio.pause();

            soundToggle.innerHTML =
              "♫ <span>BẬT NHẠC</span>";
          }
        };
      }
    }

    /* =====================================
       HIỂN THỊ BÌA THƯ MỜI
    ===================================== */

    if ($("loading")) {
      $("loading").hidden = true;
    }

    if ($("intro")) {
      $("intro").hidden = false;
    }

    /* =====================================
       NÚT MỞ THƯ MỜI
    ===================================== */

    if ($("openInvitation")) {
      $("openInvitation").onclick = async () => {
        $("intro").hidden = true;
        $("reader").hidden = false;

        try {
          await startBook(pages);

          if (data.music && $("backgroundMusic")) {
            $("backgroundMusic")
              .play()
              .then(() => {
                if ($("soundToggle")) {
                  $("soundToggle").innerHTML =
                    "♫ <span>TẮT NHẠC</span>";
                }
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
  }

  /* =========================================
     9. NÚT TẢI LẠI
  ========================================= */

  if ($("retryLoad")) {
    $("retryLoad").onclick = () => {
      location.reload();
    };
  }

  /* =========================================
     10. CHẠY CHƯƠNG TRÌNH
  ========================================= */

  boot().catch((error) => {
    showError(
      error.message || "Không thể tải thư mời. Vui lòng thử lại."
    );
  });

})();
